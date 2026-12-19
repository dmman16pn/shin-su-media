import {lookup} from 'node:dns/promises'
import {get} from 'node:https'
import {isIP} from 'node:net'
import {createWriteStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {join} from 'node:path'
import ipaddr from 'ipaddr.js'
import {check} from '../db.mjs'
import {extractTikTok,playbackHeaders} from './tiktok.mjs'
import {processTool,workerEnv} from './planner.mjs'

export const LIMIT=2*1024*1024*1024
const invalid='Dùng link HTTPS công khai tới video trên Google Drive, TikTok, YouTube hoặc tệp trực tiếp.'
const failed='Không lấy được video công khai từ link này. Hãy tải lên tệp MP4, MOV hoặc WebM.'
export function address(value){
 check(typeof value==='string'&&value.length<4097,400,invalid)
 let u
 try{u=new URL(value)}catch{check(false,400,invalid)}
 check(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!isIP(u.hostname)&&/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(u.hostname)&&
  !/(^|\.)(local|internal|localhost|home|lan|test|invalid|onion|shinsulab\.com)$/i.test(u.hostname),400,invalid)
 u.hash=''
 return u
}
export function publicV4(value){
 return isIP(value)===4&&ipaddr.parse(value).range()==='unicast'&&!/^(192\.(0\.(0|2)|88\.99)\.|198\.(18\.|19\.|51\.100\.)|203\.0\.113\.)/.test(value)
}
export function driveFile(u){
 if(u.hostname!=='drive.google.com')return null
 const id=u.pathname.match(/^\/file\/d\/([\w-]{10,160})(?:\/view|\/preview)?\/?$/)?.[1]||
   (['/open','/uc'].includes(u.pathname)?u.searchParams.get('id'):null)
 check(!!id&&/^[\w-]{10,160}$/.test(id),400,'Cần link một video Drive được phép tải, không dùng link thư mục.')
 const url=new URL('https://drive.usercontent.google.com/download')
 url.searchParams.set('id',id)
 url.searchParams.set('export','download')
 url.searchParams.set('confirm','t')
 const key=u.searchParams.get('resourcekey')
 if(key&&/^[\w-]{1,160}$/.test(key))url.searchParams.set('resourcekey',key)
 return url
}
export function platform(u){
 if(/^(www\.|m\.)?tiktok\.com$/.test(u.hostname)){
  const [,user,video]=u.pathname.match(/^\/@([\w.-]{1,64})\/video\/(\d{10,22})\/?$/)||[]
  if(video)return 'https://www.tiktok.com/@'+user+'/video/'+video
 }
 if(/^(?:(?:www\.|m\.)?youtube\.com|youtu\.be)$/.test(u.hostname)){
  const id=u.hostname==='youtu.be'?u.pathname.substring(1):u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1]
  if(/^[\w-]{11}$/.test(id||''))return 'https://www.youtube.com/watch?v='+id
 }
 return null
}
async function request(u,signal,session){
 // Resolve once per hop and pin TLS to a vetted IPv4. Redirects and anonymous playback headers are checked per hop.
 const ips=await lookup(u.hostname,{family:4,all:true})
 check(ips.length&&ips.every(i=>publicV4(i.address)),400,invalid)
 return new Promise((resolve,reject)=>{
  const req=get(u,{signal,agent:false,family:4,autoSelectFamily:false,headers:{'User-Agent':'ShinSuMedia/4','Accept':'video/*, application/octet-stream',...playbackHeaders(u,session)},
   lookup:(host,opts,callback)=>callback(null,ips[0].address,4)},resolve)
  req.setTimeout(18000,()=>req.destroy(Error('timeout')))
  req.on('error',reject)
 })
}
export async function fetchVideo(value,ctx){
 const signal=AbortSignal.any([ctx.signal,AbortSignal.timeout(900000)])
 let url=address(value),extracted=false,session
 const drive=driveFile(url)
 if(drive)url=drive
 try{
  for(let i=0;i<7;i++){
   const canonical=platform(url)
   if(canonical&&!extracted){
    extracted=true
    const extract=(args,home)=>processTool('yt-dlp',['--ignore-config','--no-plugin-dirs','--no-playlist','--no-cache-dir','--no-warnings',
     '--socket-timeout','15','--retries','1','--no-js-runtimes','--no-remote-components','-f','b[ext=mp4][protocol=https]/b[protocol=https]',...args,'--',canonical],
     {...ctx,signal},{env:{...workerEnv,HOME:home},timeout:60000})
    if(canonical.startsWith('https://www.tiktok.com/')){
     ctx.tracker?.setTikTok?.()
     session=await extractTikTok(canonical,{dir:ctx.dir,signal},extract)
     url=address(session.url)
    }else{
     const media=await extract(['--get-url'],ctx.dir)
     check(!media.trim().includes('\n'),422,failed)
     url=address(media.trim())
    }
   }
   const r=await request(url,signal,session)
   if(session&&[401,403,404,429].includes(r.statusCode)){
    r.destroy()
    check(false,422,r.statusCode===429?'TikTok đang giới hạn lượt tải. Hãy thử lại sau hoặc tải tệp lên.':
     'TikTok không cho tải video này. Hãy kiểm tra quyền xem công khai hoặc tải tệp lên.')
   }
   if([301,302,303,307,308].includes(r.statusCode)&&r.headers.location){
    r.destroy();url=address(new URL(r.headers.location,url).href);continue
   }
   if(Number(r.headers['content-length'])>LIMIT){r.destroy();check(false,413,'Mỗi video tối đa 2 GB.')}
   if(r.statusCode!==200||/^text\/|^application\/(json|xml|vnd.apple)/i.test(r.headers['content-type']||'')){
    r.destroy();check(false,422,drive?'Không tải được từ Drive. Kiểm tra quyền tải bằng liên kết hoặc chọn tệp trực tiếp.':failed)
   }
   let size=0
   await pipeline(r,async function* (source){
    for await(const part of source){
     size+=part.length;check(size<=LIMIT,413,'Tệp lớn hơn 2 GB.')
     ctx.tracker?.units('fetch',size,Number(r.headers['content-length']))
     yield part
    }
   },createWriteStream(join(ctx.dir,'input'),{flags:'wx',mode:0o600}),{signal})
   check(size>0,422,failed)
   return
  }
 }catch(e){if(ctx.signal.aborted||e.known)throw e}
 check(false,422,failed)
}
