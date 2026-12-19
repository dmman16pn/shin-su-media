import {WorkPool} from './parallel.mjs'
import {cloneRoutes,ownedProfile,parseCorrection} from './clones.mjs'
import {remember} from './media-lessons.mjs'
import {isClone} from '../../shared/voice.mjs'
import {installation} from '../local.mjs'
import {join} from 'node:path'
import {randomInt} from 'node:crypto'
import {mkdir,rm} from 'node:fs/promises'
import {pool,transaction,first,rows,check,text,id,audit} from '../db.mjs'
import {canManage,requireManager} from './library.mjs'
import {callVoice,speak,voiceInput,readReview,voiceProfile} from './kim-my.mjs'
import {defaultVoice,voiceModels,reuseVoice,voiceLabel,archivedVoice,legacyVoice} from '../../shared/voice.mjs'

export function voiceRoutes(router,{root,active,measured,changed,takeUpload}){
 const voices=new WorkPool()
 const profiles=cloneRoutes(router,{root,active,measured,changed,takeUpload,voices})
 const dir=join(root,'voices'),file=key=>join(dir,id(key)+'.wav')
 const tasks=new Set()
 const lookup=key=>[...tasks].find(t=>t.key===key)
 async function recover(){
  await profiles.recover()
  await mkdir(dir,{mode:0o700,recursive:true})
  await pool.query("UPDATE studio_voices SET status='stopped',stage='Máy chủ vừa khởi động lại. Hãy tạo lại giọng.',finished=now() WHERE status='running'")
 }
 const cancel=owner=>{profiles.cancel(owner);for(const t of tasks)if(t.owner===owner)t.control.abort()}
 const cancelAll=()=>{profiles.cancelAll();for(const t of tasks)t.control.abort()}
 async function create(owner,params,signal,parent){
  signal?.throwIfAborted()
  const {script,speed,convert,title}=params
  const model=params.voiceModel
  if(isClone(model))await ownedProfile(owner,model)
  else{check(!installation,400,'Cần chọn giọng cá nhân.');voiceProfile(model)}
  signal?.throwIfAborted()
  // Narrations belonging to accepted edits can always enter the voice queue.
  check(parent||tasks.size<24&&[...tasks].filter(t=>t.owner===owner).length<12,429,'Hàng chờ giọng đã đầy. Hãy chờ một bản đọc hoàn tất.')
  const control=new AbortController()
  const stop=signal?AbortSignal.any([signal,control.signal]):control.signal
  const job={control,parent,owner}
  tasks.add(job)
  try{
   const {id:key}=await transaction(async c=>{
    check(await first('SELECT id FROM members WHERE id=$1 AND enabled FOR UPDATE',[owner],c),403,'Tài khoản đã bị khóa.')
    const limit=await first("SELECT count(*)::int AS n FROM studio_voices WHERE owner=$1 AND created>now()-interval '1 hour'",[owner],c)
    check(limit.n<24,429,'Đã đạt 24 lượt tạo giọng trong một giờ.')
    const r=await first('INSERT INTO studio_voices(owner,script,speed,convert,title,report) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[owner,script,speed,convert,title,{model}],c)
    await audit(c,owner,r.id,'voice-create',parent||params.variantOf||model)
    return r
   })
   job.key=key;changed()
   const run=async()=>{
    try{
     stop.throwIfAborted()
     const started=await pool.query("UPDATE studio_voices SET stage='Đang đọc và kiểm tra lời' WHERE id=$1 AND EXISTS (SELECT 1 FROM members WHERE id=$2 AND enabled)",[key,owner])
     check(started.rowCount,403,'Tài khoản đã bị khóa.')
     changed()
     const report=await measured('voice-make',()=>isClone(model)?profiles.speak(owner,params,file(key),stop):speak(key,params,file(key),stop))
     stop.throwIfAborted()
     await measured('measure',()=>transaction(async c=>{
      await c.query("UPDATE studio_voices SET status='ok',stage='Đã tạo WAV',report=$2,finished=now() WHERE id=$1",[key,report])
      await audit(c,owner,key,'voice-ready',report.hash)
     }))
     return {key,script:report.spoken||script,model:report.model,path:file(key)}
    }catch(e){
     const stopped=stop.aborted
     await rm(file(key),{force:true})
     const msg=stopped?'Đã dừng lượt tạo giọng.':e.known?e.message:'Chưa lưu được giọng đọc. Hãy thử lại.'
     await measured('measure',()=>pool.query('UPDATE studio_voices SET status=$2,stage=$3,finished=now() WHERE id=$1',[key,stopped?'stopped':'error',msg]))
     check(false,stopped?409:502,msg)
    }
   }
   const work=voices.run(job,stop,run,run).finally(()=>{tasks.delete(job);active.delete(work);changed()})
   active.add(work)
   work.catch(()=>{})
   return {key,work}
  }catch(e){tasks.delete(job);throw e}
 }
 async function get(key){
  const v=await first("SELECT id AS key,coalesce(report->>'spoken',script) AS script,report->>'hash' AS hash,report->>'model' AS model FROM studio_voices WHERE id=$1 AND status='ok' AND NOT removed",[id(key)])
  check(v,404,'Không còn bản đọc này trong kho.')
  return {...v,model:v.model??legacyVoice,path:file(v.key)}
 }
 router.get('/voices',async(req,res)=>{
  const data=await rows("SELECT v.id,v.owner,m.name AS creator,v.created,v.finished,v.title,v.script,v.speed,v.convert,v.status,v.stage,v.report,r.rating,r.feedback,r.receipt FROM studio_voices v JOIN members m ON m.id=v.owner LEFT JOIN studio_voice_reviews r ON r.voice=v.id AND r.author=$1 WHERE NOT v.removed ORDER BY v.created DESC",[req.me.id])
  res.json(data.map(({owner,report,...v})=>({...v,...report&&{report:{name:report.name,variant:!!report.variantOf,attenuated:!!report.review?.attenuated,seconds:report.seconds,spoken:report.spoken,model:report.model,lessons:report.lessons,checked:report.checked,warnings:report.warnings,wordMatch:report.wordMatch,similarity:report.similarity}},
   position:voices.position(lookup(v.id)),standalone:!lookup(v.id)?.parent,mine:owner===req.me.id,canManage:canManage(req.me,owner)})))
 })
 router.post('/voices',async(req,res)=>{
  const {key}=await create(req.me.id,voiceInput(req.body))
  res.status(202).json({id:key})
 })
 router.get('/voices/:id/review',async(req,res)=>{
  const key=id(req.params.id)
  const voice=await first("SELECT report FROM studio_voices WHERE id=$1 AND status='ok' AND NOT removed",[key])
  check(voice,404,'Không tìm thấy bản đọc.')
  if(isClone(voice.report.model))return res.json({segments:[{index:1,start:0,line:voice.report.spoken,heard:voice.report.heard,warning:!!voice.report.warnings}]})
  check(!installation,404,'Không có bản đọc.')
  res.json(await measured('voice-review-read',()=>readReview(key,voice.report)))
 })
 router.post('/voices/:id/variant',async(req,res)=>{
  const source=id(req.params.id)
  const v=await first("SELECT title,script,speed,convert,report->>'seed' AS seed,report->>'model' AS model FROM studio_voices WHERE id=$1 AND status='ok' AND NOT removed",[source])
  check(v,404,'Không tìm thấy bản đọc gốc.')
  const voiceModel=reuseVoice(v.model)
  check(req.body?.voiceModel===undefined||req.body.voiceModel===voiceModel,400,'Hãy kiểm tra lại phiên bản giọng đọc.')
  let seed=randomInt(2,1000000)
  if(seed===Number(v.seed))seed++
  const {key}=await create(req.me.id,{...voiceInput({...v,voiceModel}),seed,variantOf:source})
  res.status(202).json({id:key})
 })
 router.get('/voices/:id/file',async(req,res)=>{
  const v=await get(req.params.id)
  res.set('Content-Disposition',(req.query.download==='1'?'attachment':'inline')+'; filename="'+(isClone(v.model)?'Voice-':'Kim-My-')+v.key.substring(0,8)+'.wav"')
  res.type('audio/wav').sendFile(v.path,{cacheControl:false,lastModified:false})
 })
 router.delete('/voices/:id',async(req,res)=>{
  const key=id(req.params.id)
  await transaction(async c=>{
   const row=await first('SELECT owner,status FROM studio_voices WHERE id=$1 AND NOT removed FOR UPDATE',[key],c)
   check(row,404,'Không tìm thấy bản đọc.')
   requireManager(req.me,row.owner)
   if(row.status==='running'){
    const task=lookup(key)
    check(task?.key===key&&!task.parent,409,'Hãy dừng lượt dựng ở Thành phẩm.')
    task.control.abort()
    await audit(c,req.me.id,key,'voice-stop')
   }else{
    await c.query('UPDATE studio_voices SET removed=true WHERE id=$1',[key])
    await rm(file(key),{force:true})
    await audit(c,req.me.id,key,'voice-remove')
   }
  })
  changed()
  res.json({ok:true})
 })
 router.post('/voices/:id/feedback',async(req,res)=>{
  const key=id(req.params.id),author=req.me.id,note=text(req.body?.note||'',600,0),rating=req.body?.rating
  check([-1,1].includes(rating),400,'Chọn đánh giá giọng đọc.')
  const v=await first("SELECT report->>'code' AS code,report->>'model' AS model FROM studio_voices WHERE id=$1 AND status='ok' AND NOT removed",[key])
  check(v?.code,404,'Không tìm thấy bản đọc.')
  check(!archivedVoice(v.model),409,'Bản V1 chỉ còn lưu để nghe lại hoặc dựng video. Hãy tạo bản '+voiceLabel(defaultVoice)+' để góp ý.')
  if(isClone(v.model)){
   const pair=parseCorrection(note)
   if(note.includes('=>'))check(pair,400,'Nhập cụm gốc => cách đọc, tối đa 90 ký tự mỗi bên.')
   const teach=pair&&await first('SELECT id FROM voice_profiles WHERE owner=$1 AND id=$2',[author,v.model.substring(6)])
   await measured('voice-learn',()=>transaction(async c=>{
    if(teach)await remember(c,author,v.model,key,note,pair[0].normalize('NFC'))
    await c.query("INSERT INTO studio_voice_reviews(voice,author,rating,feedback,receipt) VALUES($1,$2,$3,$4,'clone') ON CONFLICT(voice,author) DO UPDATE SET rating=excluded.rating,feedback=excluded.feedback,updated=now()",[key,author,rating,note])
    await audit(c,author,key,'voice-review',teach?'learned':'rated')
   }))
   return res.json({ok:true,status:teach?'da_hoc':'da_ghi'})
  }
  check(!installation,404,'Không có giọng này.')
  voiceProfile(v.model)
  const [r]=await measured('voice-learn',()=>callVoice('gop_y',[v.code,rating===1?'dung':'nham',note]))
  check(r?.id,502,'Chưa lưu được đánh giá.')
  await measured('measure',()=>transaction(async c=>{
   await c.query('INSERT INTO studio_voice_reviews(voice,author,rating,feedback,receipt) VALUES($1,$2,$3,$4,$5) ON CONFLICT(voice,author) DO UPDATE SET rating=excluded.rating,feedback=excluded.feedback,receipt=excluded.receipt,updated=now()',[key,author,rating,note,r.id])
   await audit(c,author,key,'voice-review',r.id)
  }))
  res.json({ok:true,status:r.trang_thai})
 })
 router.get('/voices/:id/feedback',async(req,res)=>{
  const r=await first('SELECT r.receipt FROM studio_voice_reviews r JOIN studio_voices v ON v.id=r.voice WHERE r.voice=$1 AND r.author=$2 AND NOT v.removed',[id(req.params.id),req.me.id])
  check(r,404,'Chưa có góp ý.')
  if(r.receipt==='clone'||installation)return res.json({status:'da_ghi'})
  const [report]=await measured('voice-learn',()=>callVoice('ket_qua_gop_y',[r.receipt]))
  res.json({status:report?.trang_thai||'da_ghi'})
 })
 async function rules(){
  if(installation)return {items:[]}
  const [data]=await callVoice('trang_thai_hoc',[])
  const list=['doc_thay','nghe_nham','tham_so'].flatMap(k=>data[k]||[]).filter(x=>!x.giong||voiceModels.includes(x.giong)||x.giong==='*')
  return {updated:data.cap_nhat,items:list.map(b=>({id:b.id,enabled:b.on!==false,updated:b.ngay,used:b.ap||0,
   version:voiceModels.includes(b.giong)?voiceLabel(b.giong):'Dùng chung',label:b.tu?'Đọc “'+b.tu+'” thành “'+b.doc+'”':b.nghe?'Nhận dạng “'+b.nghe+'” là “'+b.dung+'”':b.khoa+' = '+b.gia_tri}))}
 }
 router.get('/voice-rules',async(req,res)=>res.json(await measured('voice-rules',rules)))
 router.patch('/voice-rules/:key',async(req,res)=>{
  check(req.me.role==='admin',403,'Chỉ quản trị viên được đổi quy tắc giọng.')
  const enabled=req.body?.enabled,key=req.params.key
  check(typeof enabled==='boolean'&&(await rules()).items.some(b=>b.id===key),400,'Không tìm thấy bài giọng đọc.')
  await measured('voice-learn',()=>callVoice('bat_tat_bai',[key,enabled?'1':'0']))
  await audit(pool,req.me.id,null,'voice-rule',key+' '+enabled)
  res.json({ok:true})
 })
 return {recover,create,get,cancel,cancelAll}
}
