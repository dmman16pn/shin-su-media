import {installation} from './local.mjs'
import express from 'express'
import multer from 'multer'
import {fileURLToPath} from 'node:url'
import {pool,first,rows,schema,transaction,check,id,text,book,saveRule,audit,lessonShelf,lessonOwner} from './db.mjs'
import {usageRoutes} from './usage.mjs'
import {catalog,selectSettings} from './models.mjs'
import {preference} from '../shared/effort.mjs'
import {accounts} from './accounts.mjs'
import {invoke,template,upload,cancel} from './engine.mjs'
import {studio} from './studio/routes.mjs'

import {checkBuild,checkSource} from '../scripts/check-brand.mjs'

checkSource()
checkBuild()
process.umask(0o077)
const app=express(), api=express.Router(), jobs=new Set(), counts=new Map()
const publicPath=fileURLToPath(new URL('../dist/',import.meta.url))
const port=installation?.port??4510
const local='127.0.0.1:'+port, domain=installation?null:'media.shinsulab.com'
const hostOK=req=>req.headers.host===local||!!domain&&req.headers.host===domain
const active=new Set()
const stop=owner=>{for(const job of jobs)if(job.owner===owner)cancel(job)}
const messages={measure:'lưu kết quả',learn:'lưu bài học','video-check':'kiểm tra bản xuất video','album-measure':'ghi nhận lượt lưu vào Ảnh','album-learn':'ghi nhớ cách lưu vào Ảnh'}
messages['master-read']='đọc Master prompt mặc định và các đánh giá'
messages['master-save']='lưu Master prompt mặc định'
messages['sample-check']='kiểm tra và tạo bản xem trước video mẫu'
messages['sample-analyze']='đo hình và tiếng của video mẫu'
messages['sample-learn']='phân tích phong cách video'
messages['studio-library']='đọc kho video chung'
messages['upload-read']='đọc bài học tải tệp'
messages['upload-log']='ghi nhận kết quả tải tệp'
messages['upload-learn']='học từ tốc độ tải tệp'
messages['studio-transfer']='ghi nhận việc dùng video trong kho chung'
Object.assign(messages,{'voice-make':'tạo lời đọc','voice-learn':'học từ góp ý giọng','voice-rules':'đọc bài học giọng','drive-read':'đọc kho cảnh Drive','drive-write':'cập nhật nguồn Drive','drive-edit':'chuẩn bị cảnh và âm thanh'})
messages['voice-review-read']='đối chiếu lời đọc'
messages['local-setup']='kiểm tra bản cài trên máy'
messages['quota-read']='đọc hạn mức Codex'
messages['quota-learn']='ghi nhớ mức nhắc Codex'
const warnings=new Set()
messages['voice-enroll']='phân tích mẫu giọng riêng'
messages['drive-tick']='kiểm tra thư mục đến hạn'
messages['drive-scan']='quét và cắt cảnh Drive'
messages['drive-learn']='ghi nhớ tệp lỗi Drive'
messages['channel-read']='đọc video từ các kênh'
const safeLog=(topic,e)=>console.error(new Date().toISOString(),topic,e.code||e.name||'failed')
async function measured(stage,fn){
 try{
  const value=await fn()
  await pool.query('UPDATE alerts SET consecutive=0 WHERE stage=$1 AND consecutive>0',[stage])
  counts.set(stage,0)
  return value
 }catch(e){
  if(e.name==='AbortError'||(e.known&&e.status<500&&!['video-check','sample-check','sample-analyze','sample-learn'].includes(stage)))throw e
  let n=(counts.get(stage)||0)+1
  try{
   const result=await first('INSERT INTO alerts(stage,consecutive,last_error) VALUES($1,1,now()) ON CONFLICT(stage) DO UPDATE SET consecutive=alerts.consecutive+1,last_error=now(),unseen=alerts.unseen OR alerts.consecutive>=1 RETURNING consecutive',[stage])
   n=Math.max(n,result.consecutive)
  }catch{}
  counts.set(stage,n)
  if(n>=2)warnings.add(stage)
  throw e
 }
}
app.disable('x-powered-by')
app.use((req,res,next)=>{
 res.set({'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'})
 if(req.headers.host===domain)res.set('Strict-Transport-Security','max-age=31536000')
 check(hostOK(req),400,'Địa chỉ không hợp lệ.')
 if(req.headers.host===domain&&req.headers['x-forwarded-proto']!=='https')return res.redirect(308,'https://'+domain+'/')
 next()
})
app.get('/healthz',async(req,res)=>{await pool.query('SELECT 1');res.json({ok:true,app:'shin-su-media',...(installation?{local:true,pid:process.pid}:{} )})})
api.use((req,res,next)=>{
 if(!['GET','HEAD'].includes(req.method)){
  const origin=req.headers.host===domain?'https://'+domain:'http://'+local
  check(req.headers.origin===origin&&req.get('X-Shin-Su')==='media',403,'Phiên gửi không hợp lệ. Hãy tải lại trang.')
 }
 next()
})
api.use('/studio/jobs',express.json({limit:'160kb'}))
api.use('/studio/master-prompt',express.json({limit:'512kb'}))
api.use(express.json({limit:'80kb'}))
accounts(api,owner=>{stop(owner);video.cancel(owner)})
const video=studio(api,{measured,active,app})
usageRoutes(api,measured)
const savedSettings=owner=>first('SELECT preferred_model,preferred_effort FROM members WHERE id=$1',[owner])
api.get('/models',async(req,res)=>{
 const [options,member]=await Promise.all([catalog(),savedSettings(req.me.id)])
 res.json({...options,...preference(options.models,member)})
})
api.put('/model',async(req,res)=>{
 check(req.body?.model!==undefined,400,'Cần chọn model.')
 const model=await selectSettings(req.body,req.body.effort===undefined?await savedSettings(req.me.id):undefined)
 await measured('measure',()=>transaction(async c=>{
  const updated=await first('UPDATE members SET preferred_model=$1,preferred_effort=$4 WHERE id=$2 AND enabled AND EXISTS(SELECT 1 FROM sessions WHERE owner=$2 AND digest=$3 AND expires>now()) RETURNING id',[model.id,req.me.id,req.digest,model.effort],c)
  check(updated,401,'Vui lòng đăng nhập lại.')
  await audit(c,req.me.id,req.me.id,'choose-model',JSON.stringify({model:model.id,effort:model.effort}))
 }))
 res.json({selected:model.id,effort:model.effort})
})
api.get('/alerts',async(req,res)=>{
 if(req.me.role!=='admin')return res.json([])
 const list=await rows('SELECT stage FROM alerts WHERE unseen')
 const issues=new Set([...warnings,...list.map(i=>i.stage)])
 res.json([...issues].map(s=>'Bước '+messages[s]+' đã gặp lỗi ít nhất 2 lần liên tiếp. Vui lòng kiểm tra ngay.'))
})
api.post('/alerts/read',async(req,res)=>{
 check(req.me.role==='admin',403,'Chỉ quản trị viên.')
 await pool.query('UPDATE alerts SET unseen=false')
 warnings.clear()
 res.json({ok:true})
})
api.get('/threads',async(req,res)=>{
 const search=typeof req.query.search==='string'?text(req.query.search,100,0):''
 const threads=await rows("SELECT t.id,t.title,t.readonly,t.updated,EXISTS(SELECT 1 FROM turns WHERE thread=t.id AND status='running') AS running FROM threads t WHERE owner=$1 AND ($2='' OR EXISTS (SELECT 1 FROM turns WHERE thread=t.id AND strpos(lower(prompt||' '||reply),lower($2))>0)) ORDER BY updated DESC",[req.me.id,search])
 res.json(threads)
})
async function getThread(owner,thread,c=pool){
 const row=await first('SELECT id,title,readonly FROM threads WHERE id=$1 AND owner=$2',[id(thread),owner],c)
 check(row,404,'Không tìm thấy cuộc trò chuyện.')
 return row
}
api.get('/threads/:id',async(req,res)=>{
 const thread=await getThread(req.me.id,req.params.id)
 const turns=await rows("SELECT t.*,coalesce((SELECT json_agg(json_build_object('id',m.id,'filename',m.filename,'uploaded',m.uploaded) ORDER BY m.filename) FROM media m WHERE m.turn=t.id),'[]') files FROM turns t WHERE t.thread=$1 ORDER BY started",[thread.id])
 res.json({...thread,turns,progress:[...jobs].find(j=>j.owner===req.me.id&&j.thread===thread.id)?.progress??null})
})
api.get('/files/:id',async(req,res)=>{
 const f=await first('SELECT filename,content FROM media m JOIN turns r ON m.turn=r.id JOIN threads t ON t.id=r.thread WHERE m.id=$1 AND t.owner=$2',[id(req.params.id),req.me.id])
 check(f,404,'Không tìm thấy tệp.')
 res.attachment(f.filename).type('application/octet-stream').send(f.content)
})
const multipart=multer({storage:multer.memoryStorage(),limits:{fileSize:6*1024*1024,files:4,fields:5,fieldSize:65000,parts:11}}).array('files',4)
async function recordFiles(c,turn,files,uploaded){
 for(const f of files)await c.query('INSERT INTO media(turn,filename,content,uploaded) VALUES($1,$2,$3,$4)',[turn,f.filename,f.content,uploaded])
}
async function finish(job,params){
 let result,status='ok'
 try{
  result=await invoke(job,params)
  if(job.cancelled)throw Error('cancelled')
 }catch(e){
  status=job.cancelled==='stopped'?'stopped':'error'
  if(!job.cancelled)safeLog('codex',e)
  result={reply:status==='stopped'?'Đã dừng tác vụ.':job.cancelled==='timeout'?'Tác vụ đã vượt 8 phút. Hãy chia yêu cầu thành từng phần.':e.known?e.message:'Không thể xử lý tác vụ này. Vui lòng thử lại.',outputs:[]}
 }
 const persist=()=>transaction(async c=>{
  await c.query('UPDATE turns SET reply=$2,status=$3,finished=now(),result_code=$4,reported_model=$5,reported_effort=$6 WHERE id=$1',[job.turn,result.reply,status,job.code??null,job.reported??null,job.reportedEffort??null])
  await recordFiles(c,job.turn,result.outputs,false)
  await c.query('UPDATE threads SET updated=now() WHERE id=$1',[job.thread])
 })
 for(let attempt=0;attempt<2;attempt++){
  try{await measured('measure',persist);return}
  catch(e){safeLog('save',e);if(!attempt)await new Promise(r=>setTimeout(r,800))}
 }
 await pool.query("UPDATE turns SET status='error',reply='Không lưu được kết quả. Đã cảnh báo quản trị viên.',finished=now() WHERE id=$1",[job.turn])
}
async function start(req,params){
 const owner=req.me.id, existing=req.body.thread
 const {files,prompt,model}=params
 return transaction(async c=>{
  const user=await first('SELECT id,role FROM members WHERE id=$1 AND enabled AND EXISTS(SELECT 1 FROM sessions WHERE digest=$2 AND owner=$1 AND expires>now()) FOR UPDATE',[owner,req.digest],c)
  check(user,401,'Vui lòng đăng nhập lại.')
  const usage=await first("SELECT count(*)::int total FROM turns r JOIN threads t ON t.id=r.thread WHERE owner=$1 AND started>now()-interval '1 hour'",[owner],c)
  check(usage.total<(user.role==='admin'?150:40),429,'Đã đạt số lượt mỗi giờ. Hãy thử lại sau.')
  const thread=existing?await getThread(owner,existing,c):await first('INSERT INTO threads(owner,title,readonly) VALUES($1,$2,$3) RETURNING id,readonly',[owner,[...prompt.replace(/\s+/g,' ')].slice(0,90).join(''),req.body.readonly==='true'],c)
  if(existing)check(!await first("SELECT id FROM turns WHERE thread=$1 AND status='running'",[thread.id],c),409,'Cuộc trò chuyện này đang xử lý. Hãy mở cuộc trò chuyện mới.')
  const history=await rows("SELECT prompt,reply FROM turns WHERE thread=$1 AND status='ok' ORDER BY started",[thread.id],c)
  const applied=(await book(owner,c)).filter(l=>l.enabled&&!l.shared&&!l.local_rule&&!l.quota_rule&&!l.album_key&&!l.style_id&&!l.sample_hash)
  const contextMap=new Map()
  const prior=await rows('SELECT DISTINCT ON (m.filename) filename,m.content FROM media m JOIN turns t ON t.id=m.turn WHERE t.thread=$1 ORDER BY filename,t.started DESC,m.uploaded ASC',[thread.id],c)
  for(const f of [...prior,...files])contextMap.set(f.filename,f)
  const context=[...contextMap.values()]
  check(context.length<=15&&context.reduce((s,f)=>s+f.content.length,0)<=20*1024*1024,413,'Cuộc trò chuyện vượt 15 tệp hoặc 20 MB. Hãy tạo cuộc trò chuyện mới.')
  check(model.images||!context.some(f=>/\.(jpe?g|png|webp)$/i.test(f.filename)),400,'Cuộc trò chuyện có ảnh. Hãy chọn model hỗ trợ ảnh.')
  const args={user,history,context,applied,prompt,files,readonly:thread.readonly,model}
  const body=template(args)
  const turn=await first('INSERT INTO turns(thread,prompt,applied,bytes,model_choice,model_label,effort_choice) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[thread.id,prompt,JSON.stringify(applied),Buffer.byteLength(body),model.id,model.name,model.effort],c)
  await recordFiles(c,turn.id,files,true)
  await c.query('UPDATE threads SET updated=now() WHERE id=$1',[thread.id])
  return {args:{...args,body},thread:thread.id,turn:turn.id}
 })
}
api.post('/turns',async(req,res)=>{
 const owner=req.me.id
 check(jobs.size<4,429,'Đang có nhiều tác vụ. Vui lòng thử lại sau.')
 const job={owner,progress:'Codex đang xử lý…'}
 jobs.add(job)
 let accepted=false
 try{
  await new Promise((ok,err)=>multipart(req,res,e=>e?err(e):ok()))
  const prompt=text(req.body?.prompt,16000), files=[]
  for(const file of req.files||[])files.push(await upload(file))
  check(new Set(files.map(f=>f.filename)).size===files.length,400,'Các tệp đính kèm cần có tên khác nhau.')
  const saved=req.body.model===undefined||req.body.effort===undefined?await savedSettings(owner):undefined
  const model=await selectSettings(req.body,saved)
  const task=await measured('measure',()=>start(req,{prompt,files,model}))
  job.turn=task.turn;job.thread=task.thread
  const work=finish(job,task.args).catch(e=>safeLog('run',e)).finally(()=>{jobs.delete(job);active.delete(work)})
  active.add(work);accepted=true
  res.status(202).json({thread:job.thread,turn:job.turn})
 }finally{if(!accepted)jobs.delete(job)}
})
api.post('/turns/:id/stop',(req,res)=>{
 const turn=id(req.params.id)
 const job=[...jobs].find(j=>j.owner===req.me.id&&j.turn===turn)
 check(job,404,'Tác vụ đã kết thúc.')
 cancel(job);res.json({ok:true})
})
api.post('/turns/:id/feedback',async(req,res)=>{
 const user=req.me.id, turn=id(req.params.id),rating=req.body?.rating
 check([1,-1].includes(rating),400,'Đánh giá không hợp lệ.')
 const note=text(req.body.note??'',320,0)
 await measured('learn',()=>transaction(async c=>{
  const record=await first("UPDATE turns SET rating=$1,note=COALESCE(NULLIF($2,''),note) WHERE id=$3 AND status='ok' AND thread IN (SELECT id FROM threads WHERE owner=$4) RETURNING id",[rating,note,turn,user],c)
  check(record,404,'Không tìm thấy câu trả lời.')
  if(note)await saveRule(c,user,turn,note)
  await audit(c,user,turn,note?'learn':'rate')
 }))
 res.json({ok:true})
})
api.get('/lessons',async(req,res)=>{
 const lessons=await lessonShelf(req.me)
 res.json({learned:lessons[0]?.updated||req.me.learned,lessons})
})
api.patch('/lessons/:id',async(req,res)=>{
 check(typeof req.body?.enabled==='boolean',400,'Cần chọn trạng thái.')
 const key=id(req.params.id)
 await measured('learn',()=>transaction(async c=>{
  const author=await lessonOwner(c,req.me,key)
  await saveRule(c,author,null,req.body.rule,key,req.body.enabled)
  await audit(c,req.me.id,key,'update-lesson')
 }))
 res.json({ok:true})
})
app.use('/api',api)
app.use(express.static(publicPath,{dotfiles:'deny',etag:false,cacheControl:false,redirect:false}))
app.use((req,res)=>res.status(404).json({message:'Không tìm thấy.'}))
app.use((e,req,res,next)=>{
 if(!e.known)safeLog('http',e)
 if(res.headersSent)return next(e)
 const bad=e instanceof multer.MulterError||e.type==='entity.too.large'
 res.status(bad?413:e.known?e.status:e.status===400?400:500).json({message:bad?'Tối đa 4 tệp, mỗi tệp 6 MB.':e.known?e.message:'Chưa thể thực hiện, vui lòng thử lại.'})
})
if(!installation&&process.env.SSM_INTERNAL!=='1')throw Error('Dùng bash scripts/local.sh setup cho bản cài cá nhân.')
await schema()
const lock=await pool.connect()
if(!(await first("SELECT pg_try_advisory_lock(45102026) AS ok",[],lock)).ok)throw Error('Đã có máy chủ đang chạy.')
lock.on('error',()=>shutdown())
await video.recover()
await pool.query("UPDATE turns SET status='stopped',reply='Tác vụ bị gián đoạn khi khởi động lại. Hãy kiểm tra trước khi gửi lại.',finished=now() WHERE status='running'")
const server=app.listen(port,'127.0.0.1',()=>{console.log('Shin Su Media running');process.send?.('ready')})
server.requestTimeout=60000
let closing=false
async function shutdown(){
 if(closing)return
 closing=true;server.close()
 video.cancelAll()
 for(const job of jobs.values())cancel(job)
 await Promise.allSettled([...active])
 lock.release();await pool.end();process.exit(0)
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,shutdown)
