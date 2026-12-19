import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {check} from '../db.mjs'

const origin='https://www.tiktok.com/'
const unavailable='Không lấy được video từ TikTok. Hãy kiểm tra link công khai hoặc tải lên tệp video mẫu.'
const guestNames=new Set(['ttwid','tt_chain_token'])

// Read only the public playback cookies created by this extraction. No browser
// cookies, account data, response headers or caller-supplied headers are used.
export function playbackHeaders(url,session){
 if(!session||url.protocol!=='https:'||url.port||!url.hostname.endsWith('.tiktok.com'))return {}
 const headers={Referer:origin}
 if(/^[\x20-\x7e]{1,512}$/.test(session.agent||''))headers['User-Agent']=session.agent
 const cookies=new Map()
 for(const raw of session.jar.split(/\r?\n/)){
  const [domain,subdomains,path,secure,expires,name,value]=raw.replace(/^#HttpOnly_/,'').split('\t')
  if(domain!=='.tiktok.com'||subdomains!=='TRUE'||path!=='/'||secure!=='TRUE')continue
  if(expires!=='0'&&!(Number(expires)>Date.now()/1000))continue
  if(guestNames.has(name)&&value&&/^[\x21-\x7e]{1,4096}$/.test(value)&&!/[;,]/.test(value))cookies.set(name,value)
 }
 if(cookies.size)headers.Cookie=Array.from(cookies,([k,v])=>k+'='+v).join('; ')
 return headers
}

export async function extractTikTok(canonical,ctx,run){
 const home=await mkdtemp(join(ctx.dir,'guest-'))
 try{
  const jar=join(home,'playback.txt')
  const output=await run(['--force-ipv4','--cookies',jar,'--print','%(.{id,url,http_headers})j'],home)
  const info=JSON.parse(output)
  check(String(info.id)===canonical.split('/').at(-1)&&typeof info.url==='string',422,unavailable)
  const cookies=await readFile(jar,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})
  return {url:info.url,agent:info.http_headers?.['User-Agent'],jar:cookies}
 }catch(e){
  ctx.signal.throwIfAborted()
  check(false,422,unavailable)
 }finally{
  await rm(home,{recursive:true,force:true})
 }
}
