import {UPLOAD_VERSION,RELOAD_UPLOAD} from '../../shared/upload-protocol.mjs'
import {uploadLesson,recordUpload} from './upload-feedback.mjs'
import {WorkPool,keyed} from './parallel.mjs'
import express from 'express'
import {randomUUID,createHash} from 'node:crypto'
import {createReadStream,constants} from 'node:fs'
import {mkdir,open,rm,rename,stat,statfs,readdir,copyFile} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {installation} from '../local.mjs'
import {pool,rows,first,transaction,id,text,check,saveRule,studioLessons,audit} from '../db.mjs'
import {library,styleFor,renameStyle,requireManager,guardName,availableMovie} from './library.mjs'
import {address,fetchVideo,LIMIT,platform} from './remote.mjs'
import {learnStyle,mediaStep,VERSION,videoSettings} from './planner.mjs'
import {EDITOR_VERSION,evidence,finishFilm} from './editor.mjs'
import {editRequest} from './request.mjs'
import {EDIT_SECONDS,LEARN_SECONDS} from '../../shared/video-limits.mjs'
import {inspectInput} from './verified.mjs'
import {JobProgress,currentProgress} from './progress.mjs'
import {albumRoutes} from './album.mjs'
import {activeMaster,masterRoutes,seedMaster} from './master.mjs'
import {voiceRoutes} from './voices.mjs'
import {voiceInput} from './kim-my.mjs'
import {filters,driveRoutes} from './drive.mjs'
import {prepareMontage} from './montage.mjs'
import {discardSample,makeSample,matchOriginal,sampleRoutes,sharedLink} from './samples.mjs'
import {projectRoutes} from './projects.mjs'

// In a self-hosted install none of the private services or the signed iOS
// shortcut belong to this server. Gate both route registration and queued jobs.
const internal=!installation
const features=Object.freeze({drive:true,voices:true,kim:internal,channelProjects:internal,shortcut:internal})
const storage=installation?.root??join(homedir(),'Library','Application Support','Shin Su Media Web')
const root=join(storage,'studio')
const scratch=join(root,'scratch'),outputs=join(root,'outputs')
const pathFor=key=>join(outputs,id(key)+'.mp4')
const posterFor=key=>join(outputs,id(key)+'.jpg')
const removeOutput=key=>Promise.all([trash(pathFor(key)),trash(posterFor(key))])
const trash=p=>rm(p,{recursive:true,force:true})
async function checksum(file,tracker){
 const hash=createHash('sha256')
 const {size}=await stat(file)
 let bytes=0
 for await(const part of createReadStream(file)){
  hash.update(part);bytes+=part.length;tracker?.units('hash',bytes,size)
 }
 return hash.digest('hex')
}
async function capacity(){
 const s=await statfs(root)
 check(s.bavail*s.bsize>6*1024**3,507,'Máy chủ còn ít dung lượng. Hãy dọn các thành phẩm không dùng.')
}
function synopsis(scan){
 return {duration:scan.duration,width:scan.w,height:scan.h,framesMeasured:scan.images.framesMeasured,framesShown:scan.images.framesShown,
  audio:scan.sound.signal,speechSegments:scan.sound.speech.length}
}
export function studio(api,{measured,active,app}){
 const router=express.Router(),jobs=new Map(),uploads=new Map()
 api.use('/studio',router)
 masterRoutes(router,measured)
 if(app)albumRoutes(app,router,{measured,pathFor,shortcut:features.shortcut})
 const lanes={learn:new WorkPool(),edit:new WorkPool()}
 const withSample=keyed()
 let revision=randomUUID()
 const changed=()=>{revision=randomUUID()}
 sampleRoutes(router,{root,measured,changed})
 const voices=features.voices?voiceRoutes(router,{root,measured,active,changed,takeUpload(owner,key){
  const item=ownUpload(owner,key)
  check(!item.busy&&item.size===item.written,400,'Chờ tải lên hoàn tất.')
  uploads.delete(item.key);return item.dir
 }}):null
 const drive=driveRoutes(router,measured,{root,active,changed})
 if(features.channelProjects)projectRoutes(app,router,measured)
 const cancel=owner=>{drive.cancel(owner);for(const job of jobs.values())if(job.owner===owner)job.controller.abort();voices?.cancel(owner)}
 const cancelAll=()=>{drive.cancelAll();for(const job of jobs.values())job.controller.abort();voices?.cancelAll()}

 async function recover(){
  await seedMaster()
  await voices?.recover()
  await mkdir(scratch,{recursive:true,mode:0o700})
  await mkdir(outputs,{recursive:true,mode:0o700})
  await pool.query("UPDATE studio_jobs SET status='stopped',stage='Máy chủ vừa khởi động lại. Vui lòng gửi lại video.',finished=now() WHERE status='running'")
  for(const key of await readdir(scratch))if(/^(?:[a-f0-9-]{36}|(?:voice|cut)-[a-zA-Z0-9]{6})$/.test(key))await trash(join(scratch,key))
  await drive.recover()
 }
 async function persist(fn){
  for(let i=0;i<2;i++){
   try{return await measured('measure',()=>transaction(fn))}
   catch(e){if(i||e.known||e.code==='23505')throw e}
  }
 }
 async function stage(ctx,phase,label){
  ctx.signal.throwIfAborted()
  ctx.tracker.enter(phase)
  ctx.label=label
  const allowed=await first('SELECT id FROM members WHERE id=$1 AND enabled',[ctx.owner])
  check(allowed,403,'Tài khoản đã bị khóa.')
  await pool.query('UPDATE studio_jobs SET stage=$2 WHERE id=$1',[ctx.key,label])
 }
 async function execute(ctx){
  const {key,owner,kind,dir,url,style,title,note,beauty,protect,signal}=ctx
  const learn=kind==='learn'
  let moved=false,complete=false,sampleSaved=false
  try{
   signal.throwIfAborted()
   await capacity()
   if(ctx.reference){
    await stage(ctx,'reference','Đang nhận video mẫu cho AI')
    if(ctx.reference.url)await fetchVideo(ctx.reference.url,{dir:ctx.reference.dir,signal})
    ctx.reference.fingerprint=await checksum(join(ctx.reference.dir,'input'))
   }
   if(url){await stage(ctx,'fetch','Đang tải video từ link');await fetchVideo(url,ctx)}
   let narration
   if(ctx.track?.mode==='kim'){
    await stage(ctx,'fetch',ctx.track.voice?'Đang lấy bản đọc đã chọn':'Đang tạo giọng và kiểm tra lời')
    narration=ctx.track.voice?await voices.get(ctx.track.voice):await (await voices.create(owner,ctx.track.params,signal,key)).work
    await copyFile(narration.path,join(dir,'input'),constants.COPYFILE_EXCL)
   }
   await stage(ctx,'hash',ctx.track?'Đang kiểm tra nguồn âm thanh':'Đang kiểm tra video')
   const fingerprint=await checksum(join(dir,'input'),ctx.tracker)
   signal.throwIfAborted()
   await pool.query('UPDATE studio_jobs SET fingerprint=$2 WHERE id=$1',[key,fingerprint])
   if(learn){
    ctx.label='Đang kiểm tra mẫu đã học trong kho'
    await withSample(fingerprint,signal,async()=>{
     const fields='SELECT id,name,owner,fingerprint,sample_key FROM studio_styles'
     const cached=ctx.repair?await first(fields+' WHERE id=$1',[ctx.repair]):
      await first(fields+' WHERE fingerprint=$1 ORDER BY created,id LIMIT 1',[fingerprint])
     if(ctx.repair)matchOriginal(cached,ctx.me,fingerprint)
     const attach=cached&&!cached.sample_key&&(cached.owner===owner||ctx.me.role==='admin')
     if(!cached){
      const dup=await first('SELECT id FROM studio_styles WHERE lower(name)=lower($1)',[title])
      check(!dup,409,'Tên phong cách đã có trong kho chung. Hãy chọn tên mới.')
     }
     const link=sharedLink(url)
     if(!cached||attach){
      await stage(ctx,'scan','Đang tạo bản xem trước video mẫu')
      await measured('sample-check',()=>makeSample(root,ctx))
      sampleSaved=true
     }
     if(cached){
      await persist(async c=>{
       signal.throwIfAborted()
       if(attach){
        const updated=await first('UPDATE studio_styles SET sample_key=$2,sample_url=$3 WHERE id=$1 AND fingerprint=$4 AND sample_key IS NULL RETURNING id',[cached.id,key,link,fingerprint],c)
        check(updated,409,'Đã có người gắn video cho phong cách này.')
        await audit(c,owner,cached.id,'style-attach',key)
       }
       await c.query("UPDATE studio_jobs SET status='ok',finished=now(),stage=$4,style_id=$2,reused=true,proof=$3 WHERE id=$1",
        [key,cached.id,JSON.stringify({decodedReference:false,reused:true}),attach?'Đã gắn video mẫu, giữ nguyên DNA':'Đã có DNA trong kho chung · không phân tích lại'])
       await audit(c,owner,key,'studio-reuse',cached.id)
      })
      complete=true;return
     }
     await stage(ctx,'scan','Đang đo nhịp và đọc hình video mẫu')
     const scan=await measured('sample-analyze',()=>mediaStep(ctx,'analyze'))
     await stage(ctx,'ai','Codex đang phân tích 10 nhóm phong cách')
     const {value,proof}=await measured('sample-learn',()=>learnStyle(ctx,scan))
     proof.input=synopsis(scan)
     signal.throwIfAborted()
     ctx.tracker.enter('save')
     proof.timing=ctx.tracker.record()
     await persist(async c=>{
      await guardName(c,title)
      const item=await first('INSERT INTO studio_styles(owner,name,fingerprint,dna,version,evidence,sample_key,sample_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [owner,title,fingerprint,value,VERSION,proof,key,link],c)
      await c.query("UPDATE studio_jobs SET status='ok',stage='Đã lưu DNA',finished=now(),style_id=$2,proof=$3 WHERE id=$1",[key,item.id,proof])
      await audit(c,owner,key,'studio-learn',item.id)
     })
    })
   }else{
    const ref=ctx.reference
    const referenceHash=ref?.fingerprint||style.fingerprint
    check(ctx.track||referenceHash!==fingerprint,409,'Đây là video mẫu. Hãy chọn một video gốc khác để dựng.')
    await stage(ctx,'scan','Đang kiểm tra tệp đầu vào')
    const folder=join(dir,'source')
    await mkdir(folder,{mode:0o700})
    await mkdir(join(dir,'artist'),{mode:0o700})
    let raw
    if(ctx.track){
     ctx.montage=await measured('drive-edit',()=>prepareMontage(ctx,stage,narration?.script))
     raw={duration:ctx.montage.seconds,audio:true}
    }else{
     await rename(join(dir,'input'),join(folder,'GOC.mp4'))
     raw=await inspectInput(ctx,'source/GOC.mp4')
     ctx.tracker.setMedia(raw)
    }
    let sampleInfo=null
    if(ref){
     await rename(join(ref.dir,'input'),join(folder,'MAU.mp4'))
     sampleInfo=await inspectInput(ctx,'source/MAU.mp4')
     await trash(ref.dir)
    }
    // The direct path never substitutes a cached recipe for the user's reference.
    const applied=await measured('studio-library',()=>studioLessons(referenceHash))
    const packet=await editRequest({reference:!!ref,dna:style?.dna,brief:ctx.brief,note,beauty,protect,lessons:applied,preset:ctx.preset})
    const proof=ctx.proof={...evidence(packet),sourceHash:fingerprint,referenceHash,styleVersion:style?.version,input:raw,sample:sampleInfo}
    if(ctx.montage){
     packet.montage=ctx.montage
     proof.track={mode:ctx.track.mode,voice:narration?.key,voiceModel:narration?.model,audioHash:ctx.montage.hash,filter:ctx.track.filter,scenes:ctx.montage.list.map(c=>c.id)}
    }
    await persist(c=>c.query('UPDATE studio_jobs SET applied=$2,proof=$3 WHERE id=$1',[key,JSON.stringify(applied),proof]))
    const qa=await finishFilm(ctx,packet,stage,{measure:fn=>measured('video-check',fn)})
    if(qa.track&&narration)qa.track.voiceModel=narration.model
    await stage(ctx,'save','Đang lưu thành phẩm từ AI')
    const file=join(dir,'VIDEO_FINAL.mp4'),info=await stat(file)
    check(info.size>0&&info.isFile(),422,'Không có tệp xuất.')
    signal.throwIfAborted()
    await rename(file,pathFor(key));moved=true
    await rename(join(dir,'preview.jpg'),posterFor(key))
    proof.timing=ctx.tracker.record()
    await persist(async c=>{
     await c.query("UPDATE studio_jobs SET status='ok',stage='Đã kiểm tra MP4',finished=now(),qa=$2,result_bytes=$3,proof=$4 WHERE id=$1",
       [key,qa,info.size,proof])
     await audit(c,owner,key,'studio-render',style?.id||'autonomous')
    })
   }
   complete=true
  }catch(e){
   const stopped=signal.aborted
   const label=stopped?'Đã dừng theo yêu cầu.':e.known?e.message:e.code==='23505'?'Tên phong cách đã tồn tại.':'Chưa xử lý được video. Hãy kiểm tra lại tệp hoặc kết nối.'
   if(!stopped)console.error('studio',key,e.code||e.name)
   // Only a canonical public TikTok permalink is eligible for a manual retry.
   const permalink=learn&&!stopped&&!ctx.repair&&url?platform(new URL(url)):null
   const retryUrl=permalink?.startsWith('https://www.tiktok.com/')?permalink:undefined
   const failure=learn?{input:ctx.sampleInput,retryUrl}:ctx.proof
   await persist(c=>c.query("UPDATE studio_jobs SET status=$2,stage=$3,finished=now(),proof=coalesce($4::jsonb,proof) WHERE id=$1 AND status='running'",[key,stopped?'stopped':'error',label,failure||null]))
  }finally{
   if(sampleSaved&&!complete)await discardSample(root,key)
   if(moved&&!complete)await removeOutput(key)
   if(ctx.reference)await trash(ctx.reference.dir)
   await trash(dir)
  }
 }
 function runningInfo(ctx,viewer){
  const progress=currentProgress(ctx,lanes[ctx.kind])
  if(ctx.proof){
   progress.commands=ctx.proof.commands
   progress.views=Object.values(ctx.proof.views).reduce((n,item)=>n+item.views,0)
   if(progress.phase==='ai'&&ctx.update&&viewer===ctx.owner)progress.update=ctx.update
  }
  if(ctx.track&&['fetch','scan','speech'].includes(progress.phase)){progress.label=ctx.label;progress.scenes=progress.phase==='speech'}
  return {id:ctx.key,status:'running',stage:progress.label||ctx.label||'Chờ xử lý',progress}
 }
 // One lightweight poll keeps every active render up to date, including the queue.
 const byKey=key=>jobs.get(key)
 router.get('/sync',(req,res)=>{
  res.json({uploadVersion:UPLOAD_VERSION,revision,running:[...jobs.values()].map(ctx=>runningInfo(ctx,req.me.id))})
 })
 router.get('/jobs/:id/progress',(req,res)=>{
  const current=byKey(id(req.params.id))
  if(!current)return res.json({refresh:true})
  res.json(runningInfo(current,req.me.id))
 })
 router.get('/',async(req,res)=>{
  const snapshot=revision
  const data=await measured('studio-library',()=>library(req.me))
  for(const job of data.jobs)if(job.status==='running'){
   const ctx=byKey(job.id)
   if(ctx)Object.assign(job,runningInfo(ctx,req.me.id))
  }
  const model=await videoSettings().catch(()=>null)
  res.json({...data,uploadVersion:UPLOAD_VERSION,revision:snapshot,features,model:model?.id??null,effort:model?.effort??null})
 })
 router.patch('/styles/:id',async(req,res)=>{
  const key=id(req.params.id),name=text(req.body?.name,64)
  try{await renameStyle(req.me,key,name);changed()}
  catch(e){check(e.code!=='23505',409,'Tên phong cách này đã được dùng.');throw e}
  res.json({ok:true})
 })
 // Distinct tokens even across tabs of the same account. Only expire idle uploads.
 router.post('/uploads',async(req,res)=>{
  const owner=req.me.id,from=req.body?.result===undefined?null:id(req.body.result)
  // Legacy tabs send 8 MiB PUTs and cannot recover a lost acknowledgement.
  // Reject during the small JSON handshake, before reserving disk or sending bytes.
  if(!from)check(req.body?.uploadVersion===UPLOAD_VERSION,412,RELOAD_UPLOAD)
  const movie=from&&await first('SELECT j.result_bytes,j.qa FROM studio_jobs j WHERE '+availableMovie,[from])
  check(!from||movie,404,'Video này không còn trong kho chung.')
  const maxSeconds=req.body?.learning===true?LEARN_SECONDS:EDIT_SECONDS
  check(!movie||movie.qa?.duration<=maxSeconds,400,'Chỉ chọn video dài tối đa '+maxSeconds/60+' phút.')
  const size=movie?Number(movie.result_bytes):req.body?.size
  const slot=req.body?.sample===true?'sample':'source'
  check(Number.isSafeInteger(size)&&size>0&&size<=LIMIT,413,'Mỗi video tối đa 2 GB.')
  await capacity()
  const lesson=from?null:await uploadLesson(owner,measured)
  for(const [uid,s] of uploads){
   if(!s.busy&&Date.now()-s.updated>3600000){uploads.delete(uid);await trash(s.dir);if(s.written<s.size)await recordUpload(s,'expired',measured)}
  }
  check(uploads.size<24&&[...uploads.values()].filter(s=>s.owner===owner).length<12,429,'Đang có nhiều lượt tải lên. Vui lòng thử lại sau.')
  const key=randomUUID(),dir=join(scratch,key)
  const item={key,dir,owner,slot,size,version:req.body.uploadVersion,maxPart:0,parts:0,written:0,busy:true,updated:Date.now(),started:Date.now(),lesson,slow:0,interrupted:0,checks:0}
  uploads.set(key,item)
  try{
   await mkdir(dir,{mode:0o700})
   if(from){
    // Copy into the viewer's isolated upload slot, never edit the shared file.
    await copyFile(pathFor(from),join(dir,'input'),constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
    check((await stat(join(dir,'input'))).size===size,409,'Không lấy được toàn bộ video.')
    item.written=size
    await measured('studio-transfer',()=>audit(pool,owner,from,'studio-copy',slot))
   }
   item.busy=false
  }catch(e){
   uploads.delete(key);await trash(dir)
   check(e.code!=='ENOENT',404,'Video này không còn trong kho chung.')
   throw e
  }
  res.json({id:key,lesson})
 })
 function ownUpload(owner,key){
  const item=uploads.get(id(key))
  check(item&&item.owner===owner,404,'Phiên tải lên đã hết hạn. Vui lòng chọn lại tệp.')
  return item
 }
 router.get('/uploads/:id',(req,res)=>{
  const item=ownUpload(req.me.id,req.params.id)
  item.checks++
  const {size,written,busy}=item
  res.set('Cache-Control','no-store').json({size,written,busy})
 })
 const rawPart=express.raw({type:'application/octet-stream',limit:'8mb',inflate:false})
 router.put('/uploads/:id',async(req,res)=>{
  const item=ownUpload(req.me.id,req.params.id)
  check(!item.busy&&Number(req.query.offset)===item.written,409,'Thứ tự tải lên không khớp.')
  const start=Date.now()
  item.busy=true
  try{
   await new Promise((resolve,reject)=>rawPart(req,res,e=>e?reject(e):resolve()))
   check(Buffer.isBuffer(req.body)&&req.body.length&&req.body.length+item.written<=item.size,400,'Dung lượng không khớp.')
   if(Date.now()-start>12000)item.slow++
   const path=join(item.dir,'input')
   const f=await open(path,item.written?'r+':'wx',0o600)
   try{
    let n=0
    while(n<req.body.length){
     const {bytesWritten}=await f.write(req.body,n,req.body.length-n,item.written+n)
     check(bytesWritten>0,507,'Không lưu được phần tệp vừa tải.')
     n+=bytesWritten
    }
   }catch(e){
    if(!item.written)await trash(path)
    throw e
   }finally{await f.close()}
   item.parts++;item.maxPart=Math.max(item.maxPart,req.body.length)
   item.written+=req.body.length
   if(item.written===item.size)await recordUpload(item,'complete',measured)
   res.json({written:item.written})
  }catch(e){
   if(e.type==='request.aborted'||(req.aborted&&e.code==='ECONNABORTED')){
    item.interrupted++
    await recordUpload(item,'aborted-part',measured)
    return
   }
   check(e.type!=='entity.too.large',413,'Mỗi phần tải lên tối đa 8 MB.')
   check(!['ENOSPC','EDQUOT'].includes(e.code),507,'Máy chủ không đủ dung lượng để lưu tệp.')
   throw e
  }finally{
   item.updated=Date.now();item.busy=false
   if(item.discard)await trash(item.dir)
  }
 })
 router.delete('/uploads/:id',async(req,res)=>{
  const item=ownUpload(req.me.id,req.params.id)
  uploads.delete(item.key)
  if(item.busy)item.discard=true
  else await trash(item.dir)
  if(item.written<item.size){
   const status=String(req.body?.status)
   await recordUpload(item,/^(?:cancelled|0|[245]\d\d)$/.test(status)?status:'discarded',measured)
  }
  res.json({ok:true})
 })
 router.post('/jobs',async(req,res)=>{
  const owner=req.me.id,body=req.body||{},kind=body.kind,learn=kind==='learn'
  check(learn||kind==='edit',400,'Chọn học mẫu hoặc dựng video.')
  const repair=body.repair==null?null:id(body.repair)
  if(repair){
   check(learn,400,'Chỉ gắn video cho DNA đã lưu.')
   const existing=await first('SELECT owner,sample_key FROM studio_styles WHERE id=$1',[repair])
   check(existing,404,'Không tìm thấy phong cách.')
   requireManager(req.me,existing.owner)
   check(!existing.sample_key,409,'Phong cách đã có video mẫu.')
  }
  let track=null
  if(body.track!=null){
   check(features.drive,400,'Kho cảnh Drive chưa được kết nối trên máy này. Hãy chọn video gốc.')
   const t=body.track
   check(!learn&&!body.reference&&body.style&&['kim','voice','original'].includes(t.mode),400,'Chọn DNA và nguồn âm thanh để dựng từ Drive.')
   track={mode:t.mode,filter:filters(t.filter)}
   if(t.mode==='kim'){
    check(features.voices,400,'Chưa kết nối dịch vụ tạo giọng trên máy này.')
    check(!body.url&&!body.upload,400,'Chọn một nguồn tiếng duy nhất.')
    if(t.voice){
     check(t.voiceModel===undefined,400,'Chọn bản WAV đã lưu hoặc tạo một bản đọc mới.')
     track.voice=(await voices.get(t.voice)).key
    }else track.params=voiceInput(t)
   }else if(t.mode==='voice')check(body.upload&&!body.url,400,'Hãy tải tệp giọng đọc.')
  }
  check(track?.mode==='kim'||!!body.upload!==!!body.url,400,'Chọn một tệp hoặc một link video.')
  const url=body.url?address(body.url).href:null
  let reference=null
  if(body.reference){
   const ref=body.reference
   check(!learn&&!body.style&&!!ref.upload!==!!ref.url,400,'Chọn một mẫu mới hoặc một phong cách đã lưu.')
   reference={url:ref.url?address(ref.url).href:null}
  }
  const style=learn||reference?null:await styleFor(body.style)
  const title=learn?text(body.name,64):text(body.title||style?.name||'Dựng theo mẫu',110)
  const note=learn?'':text(body.note??'',1200,0)
  const brief=learn?'':text(body.brief??'',65536,0)
  check(Buffer.byteLength(brief)<=65536,400,'Master prompt tối đa 64 KB.')
  const protect=!learn&&body.protect===true,beauty=learn?null:protect?0:(body.beauty??4)
  check(learn||[0,3,4,5].includes(beauty),400,'Chọn lại mức làm đẹp.')
  const history=await rows("SELECT id,proof->'timing' AS timing FROM studio_jobs WHERE kind=$1 AND status='ok' AND NOT removed AND NOT reused AND proof->>'master'=$2 AND proof#>>'{timing,enabled}'='true' ORDER BY finished DESC LIMIT 40",[kind,String(learn?VERSION:EDITOR_VERSION)])
  check(jobs.size<24&&[...jobs.values()].filter(j=>j.owner===owner).length<12,429,'Tối đa 12 lượt video mỗi tài khoản và 24 lượt toàn máy. Hãy chờ một lượt hoàn tất.')
  const item=body.upload?ownUpload(owner,body.upload):null
  const sample=reference&&body.reference.upload?ownUpload(owner,body.reference.upload):null
  check(!sample||sample!==item,400,'Hãy chọn hai video khác nhau.')
  for(const f of [item,sample])check(!f||(!f.busy&&f.written===f.size),400,'Chưa tải lên hết video.')
  if(reference)reference.dir=sample?.dir||join(scratch,randomUUID())
  const key=randomUUID(),dir=item?.dir||join(scratch,key),controller=new AbortController()
  const ctx={owner,kind,dir,key,repair,me:{id:owner,role:req.me.role},title,note,brief,reference,beauty,protect,url,style,controller,signal:controller.signal,tracker:new JobProgress(kind,!!url,history)}
  ctx.track=track
  if(track?.params)ctx.tracker.budget.fetch=20+track.params.script.length*.2
  if(reference)ctx.tracker.budget.reference=reference.url?25:1
  jobs.set(key,ctx)
  if(item)uploads.delete(item.key)
  if(sample)uploads.delete(sample.key)
  try{
   if(reference&&!sample)await mkdir(reference.dir,{mode:0o700})
   if(!item)await mkdir(dir,{mode:0o700})
   await persist(async c=>{
    const member=await first('SELECT id FROM members WHERE id=$1 AND enabled FOR UPDATE',[owner],c)
    check(member,403,'Tài khoản đã bị khóa.')
    const recent=await first("SELECT count(*)::int AS total FROM studio_jobs WHERE owner=$1 AND created>now()-interval '1 hour'",[owner],c)
    check(recent.total<(req.me.role==='admin'?80:24),429,'Đã đạt số tác vụ video mỗi giờ.')
    if(!learn&&!brief)ctx.preset=await activeMaster(c)
    const proof=ctx.preset?{prompt:'default',promptVersion:ctx.preset.version}:null
    const source=track?{...(proof||{prompt:'personal'}),track:{mode:track.mode,voice:track.voice,filter:track.filter}}:proof
    await c.query("INSERT INTO studio_jobs(id,owner,kind,style_id,title,note,beauty,protect,stage,proof) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Chờ xử lý',$9)",
     [key,owner,kind,style?.id||null,title,note,beauty,protect,source])
   })
  }catch(e){jobs.delete(key);await trash(dir);if(reference)await trash(reference.dir);throw e}
  changed()
  // Even a queued cancellation must record the stop and release its own uploads.
  const run=()=>{
   const running=lanes[kind].running
   if(!ctx.signal.aborted)for(const item of running)item.tracker.observeLoad(running.size)
   return execute(ctx)
  }
  const work=lanes[kind].run(ctx,ctx.signal,run,run).catch(e=>console.error('studio-finish',key,e.code||e.name))
    .finally(()=>{jobs.delete(key);active.delete(work);changed()})
  active.add(work)
  res.status(202).json({id:key})
 })
 async function managed(c,key,me){
  const row=await first('SELECT owner,kind,status FROM studio_jobs WHERE id=$1 AND NOT removed FOR UPDATE',[key],c)
  check(row,404,'Lượt này không còn trong kho chung.')
  requireManager(me,row.owner)
  return row
 }
 router.patch('/jobs/:id/timing',async(req,res)=>{
  const enabled=req.body?.enabled,key=id(req.params.id)
  check(typeof enabled==='boolean',400,'Cần chọn trạng thái.')
  await measured('learn',()=>transaction(async c=>{
   await managed(c,key,req.me)
   const item=await first("UPDATE studio_jobs SET proof=jsonb_set(proof,'{timing,enabled}',to_jsonb($2::boolean)) WHERE id=$1 AND status='ok' AND NOT removed AND proof ? 'timing' RETURNING id",[key,enabled],c)
   check(item,404,'Không tìm thấy số đo.')
   await audit(c,req.me.id,key,'studio-timing',String(enabled))
  }))
  changed()
  res.json({ok:true})
 })
 router.post('/jobs/:id/stop',async(req,res)=>{
  const ctx=byKey(id(req.params.id))
  check(ctx,404,'Lượt này đã kết thúc.')
  requireManager(req.me,ctx.owner)
  ctx.controller.abort()
  await measured('measure',()=>audit(pool,req.me.id,ctx.key,'studio-stop'))
  res.json({ok:true})
 })
 router.get(['/jobs/:id/file','/jobs/:id/poster'],async(req,res)=>{
  const key=id(req.params.id)
  const file=await first('SELECT j.id FROM studio_jobs j WHERE '+availableMovie,[key])
  check(file,404,'Không tìm thấy thành phẩm.')
  if(req.path.endsWith('/poster'))return res.type('image/jpeg').sendFile(posterFor(key),{cacheControl:false,lastModified:false})
  const download=req.query.download==='1'
  if(req.method==='GET'&&(download||!req.headers.range||/^bytes=0-/.test(req.headers.range)))res.once('finish',()=>{
   if([200,206].includes(res.statusCode))measured('studio-transfer',()=>audit(pool,req.me.id,key,download?'studio-download':'studio-view',String(res.statusCode))).catch(()=>{})
  })
  res.set('Content-Disposition',(download?'attachment':'inline')+'; filename="VIDEO_FINAL.mp4"')
  res.type('video/mp4').sendFile(pathFor(key),{cacheControl:false,lastModified:false})
 })
 router.delete('/jobs/:id',async(req,res)=>{
  const key=id(req.params.id)
  await transaction(async c=>{
   const item=await managed(c,key,req.me)
   check(item.status!=='running',409,'Vui lòng dừng tác vụ trước khi xóa.')
   await c.query('UPDATE studio_jobs SET removed=true WHERE id=$1',[key])
   await audit(c,req.me.id,key,'remove-studio-output')
   if(item.kind==='edit')await removeOutput(key)
  })
  changed()
  res.json({ok:true})
 })
 router.post('/jobs/:id/feedback',async(req,res)=>{
  const key=id(req.params.id),owner=req.me.id,rating=req.body?.rating,note=text(req.body?.note??'',320,0)
  check([-1,1].includes(rating),400,'Đánh giá không hợp lệ.')
  await measured('learn',()=>transaction(async c=>{
   const j=await first("SELECT owner,style_id,proof->>'referenceHash' AS reference_hash FROM studio_jobs WHERE id=$1 AND status='ok' AND NOT removed FOR UPDATE",[key],c)
   check(j,404,'Không tìm thấy lượt.')
   await c.query(`INSERT INTO studio_reviews(job,author,rating,feedback) VALUES($1,$2,$3,$4)
    ON CONFLICT(job,author) DO UPDATE SET rating=excluded.rating,feedback=coalesce(nullif(excluded.feedback,''),studio_reviews.feedback),updated=now()`,[key,owner,rating,note])
   if(j.owner===owner)await c.query("UPDATE studio_jobs SET rating=$1,feedback=coalesce(nullif($2,''),feedback) WHERE id=$3",[rating,note,key])
   if(note){
    check(j.style_id||j.reference_hash,409,'Chưa có mẫu gắn với lượt này.')
    await saveRule(c,owner,key,note,null,true,j.style_id,j.reference_hash)
   }
   await audit(c,owner,key,note?'studio-lesson':'studio-rating',String(rating))
  }))
  changed()
  res.json({ok:true})
 })
 return {recover,cancel,cancelAll}
}
