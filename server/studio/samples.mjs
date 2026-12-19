import {join} from 'node:path'
import {mkdir,rename,rm,stat} from 'node:fs/promises'
import {check,id,first,pool,transaction,text,saveRule,audit} from '../db.mjs'
import {address,driveFile,platform} from './remote.mjs'
import {processTool} from './planner.mjs'
import {LEARN_SECONDS} from '../../shared/video-limits.mjs'
import {inspectInput} from './verified.mjs'
import {requireManager} from './library.mjs'

// Use only the original public URL. Never expose redirect targets, signed CDN
// URLs, tracking parameters or access keys to the rest of the workspace.
export function sharedLink(value){
 if(!value)return null
 const url=address(value)
 const canonical=platform(url)
 if(canonical)return canonical
 const drive=driveFile(url)
 if(drive)return url.searchParams.has('resourcekey')?null:'https://drive.google.com/file/d/'+drive.searchParams.get('id')+'/view'
 for(const key of [...url.searchParams.keys()]){
  if(/^(utm_.*|fbclid|gclid|igsh|share_app_id|is_from_webapp)$/i.test(key))url.searchParams.delete(key)
  else return null
 }
 return url.href
}
const file=(root,key,ext)=>join(root,'samples',id(key)+'.'+ext)
export async function discardSample(root,key){
 await Promise.all(['mp4','jpg'].map(ext=>rm(file(root,key,ext),{force:true})))
}
export async function makeSample(root,ctx){
 const {key,dir,signal}=ctx
 await mkdir(join(root,'samples'),{recursive:true,mode:0o700})
 const meta=await inspectInput(ctx,'input',{maxSeconds:LEARN_SECONDS,onProbe:input=>{ctx.sampleInput=input}})
 ctx.tracker?.setMedia(meta)
 const options={env:{PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',LANG:'en_US.UTF-8'},timeout:Math.max(240000,Math.ceil(meta.duration*1000))}
 const ff=args=>processTool('ffmpeg',['-nostdin','-v','error','-threads','3','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm',...args],ctx,options)
 try{
  await ff(['-i','input','-map','0:V:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
   '-vf',"scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
   '-fpsmax','30','-c:v','libx264','-preset','veryfast','-threads','3','-crf','22','-pix_fmt','yuv420p',
   '-c:a','aac','-ac','2','-b:a','128k','-t',String(LEARN_SECONDS),'-movflags','+faststart','-n','sample.mp4'])
  const saved=await inspectInput(ctx,'sample.mp4',{maxSeconds:LEARN_SECONDS})
  check(Math.abs(saved.duration-meta.duration)<.6&&(!meta.audio||saved.audio),422,'Bản xem trước chưa đủ hình hoặc tiếng.')
  await ff(['-ss',String(Math.min(1,meta.duration*.25)),'-i','sample.mp4','-an','-frames:v','1',
    '-vf','scale=400:400:force_original_aspect_ratio=decrease','-q:v','3','-n','sample.jpg'])
  for(const ext of ['mp4','jpg']){
   const part=join(dir,'sample.'+ext)
   check((await stat(part)).size>0,422,'Không tạo được hình xem trước.')
   signal.throwIfAborted()
   await rename(part,file(root,key,ext))
  }
 }catch(e){
  await discardSample(root,key)
  signal.throwIfAborted()
  if(e.known)throw e
  check(!e.expired,422,'Tạo bản xem trước mất quá lâu. Hãy giảm độ phân giải hoặc chọn đoạn ngắn hơn.')
  check(false,422,'Chưa tạo được bản xem trước. Kiểm tra tệp và công cụ FFmpeg.')
 }
}
export function matchOriginal(item,me,fingerprint){
 check(item,404,'Không tìm thấy phong cách.')
 requireManager(me,item.owner)
 check(item.fingerprint===fingerprint,409,'Video không khớp mẫu đã học. Hãy chọn đúng tệp gốc. DNA vẫn được giữ nguyên.')
}
export function sampleRoutes(router,{root,measured,changed}){
 router.get(['/styles/:id/sample','/styles/:id/cover'],async(req,res)=>{
  const key=id(req.params.id)
  const item=await first('SELECT sample_key FROM studio_styles WHERE id=$1',[key])
  check(item?.sample_key,404,'Phong cách chưa có video mẫu.')
  const cover=req.path.endsWith('/cover')
  if(!cover&&req.method==='GET'&&(!req.headers.range||/^bytes=0-/.test(req.headers.range)))res.once('finish',()=>{
   if([200,206].includes(res.statusCode))measured('studio-transfer',()=>audit(pool,req.me.id,key,'style-preview',String(res.statusCode))).catch(()=>{})
  })
  res.set('Content-Disposition','inline')
  res.type(cover?'image/jpeg':'video/mp4')
  await new Promise((resolve,reject)=>res.sendFile(file(root,item.sample_key,cover?'jpg':'mp4'),{cacheControl:false,lastModified:false},e=>{
   if(!e||res.headersSent||e.code==='ECONNABORTED')return resolve()
   if(e.code==='ENOENT'||e.status===416){res.sendStatus(e.status===416?416:404);resolve();return}
   reject(e)
  }))
 })
 // A style survives hiding a learning job. Feedback still belongs to its DNA.
 router.post('/styles/:id/lesson',async(req,res)=>{
  const key=id(req.params.id),note=text(req.body?.note,320)
  await measured('learn',()=>transaction(async c=>{
   const job=await first("SELECT id FROM studio_jobs WHERE style_id=$1 AND kind='learn' AND status='ok' ORDER BY reused,created LIMIT 1",[key],c)
   check(job,404,'Không tìm thấy lượt học mẫu.')
   await saveRule(c,req.me.id,job.id,note,null,true,key)
   await audit(c,req.me.id,key,'style-preview-lesson')
  }))
  changed()
  res.json({ok:true})
 })
}
