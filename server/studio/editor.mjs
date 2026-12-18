import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {statfs} from 'node:fs/promises'
import {cli,selectSettings,reportedModel,reportedEffort,rejectEffort,rejectModel} from '../models.mjs'
import {check} from '../db.mjs'
import {assignment} from './assignment.mjs'
import {editorConfig} from './isolation.mjs'
import {checkMontage} from './montage.mjs'
import {takeOutput,verifyMovie} from './verified.mjs'
import {videoSettings} from './planner.mjs'
import {requireVideoTools} from './tools.mjs'

export const EDITOR_VERSION=4
export function evidence(packet){
 return {...packet.evidence,master:EDITOR_VERSION,engine:'autonomous',decodedReference:false,
  model:null,effort:null,attempts:[],views:{},commands:0}
}
export function observe(ctx,ev,proof,record){
 if(!ev||typeof ev!=='object')return
 const item=ev.item||{}
 const model=reportedModel(ev),level=reportedEffort(ev)
 if(model)record.reported=model
 if(level)record.reportedEffort=level
 if((model&&model!==proof.model)||(level&&proof.effort!=='auto'&&level!==proof.effort))record.mismatch=true
 if(ev.type==='turn.completed')record.usage=ev.usage||{}
 if(ev.type!=='item.completed')return
 // Only short user-facing updates, never reasoning, shell output or logs.
 if(item.type==='agent_message'&&item.phase==='commentary'&&typeof item.text==='string'){
  const message=item.text?.trim()
  if(message&&message.length<=340&&!/[\/\\`<>{}@]|\d{8}|https?:|\b(?:token|password|cookie|secret|api.key|sk-|mật khẩu)\b/i.test(message)){
   ctx.update=message
   ctx.label='Codex đang xử lý video'
  }
 }
 if(item.type==='command_execution'){
  if(item.exit_code===0)proof.commands++
  ctx.label='Codex đang xử lý video'
 }
 if(item.type!=='mcp_tool_call'||item.server!=='footage'||item.tool!=='inspect_video'||item.status!=='completed'||item.result?.isError)return
 const params=item.arguments||{}
 const key=['MAU','GOC','TIENG','VIDEO_FINAL.mp4'].includes(params.clip)||/^CANH_\d{3}$/.test(params.clip)?params.clip:'draft'
 const result=item.result?.content
 if(!Array.isArray(result)||!result.every(c=>c&&typeof c==='object'))return
 // Long MCP receipts are serialized by some Codex CLI versions. Count the actual
 // returned modalities only; never store raw transcripts, commands or base64.
 const packed=result.length===1&&result[0].type==='text'&&typeof result[0].text==='string'&&result[0].text.startsWith('{"content":')?result[0].text:''
 const images=result.filter(c=>c.type==='image').length+(packed?.match(/"type":"image"/g)?.length||0)
 const audio=result.some(c=>c.type==='audio')||packed?.includes('"type":"audio"')
 if(!images&&!audio)return
 if(key==='MAU')proof.decodedReference=true
 const v=proof.views[key]??={views:0,images:0,audio:0}
 v.views++;v.images+=images
 if(audio)v.audio++
 ctx.label=key==='MAU'?'Codex đang xem mẫu':key==='GOC'?'Codex đang xem video gốc':key==='draft'?'Codex đang duyệt bản nháp':'Codex đang duyệt bản xuất'
}
function stopTree(proc){
 if(!proc.pid||proc.exitCode!==null||proc.signalCode)return
 // Also stop separate terminal process groups belonging to this job.
 try{
  const rows=execFileSync('/bin/ps',['-axo','pid=,ppid='],{encoding:'utf8'}).trim().split('\n').map(r=>r.trim().split(/\s+/).map(Number))
  const pids=new Set([proc.pid])
  let prev=0
  while(prev<pids.size){
   prev=pids.size
   for(const [pid,parent] of rows)if(pids.has(parent)&&pid>1)pids.add(pid)
  }
  for(const pid of Array.from(pids).reverse())try{process.kill(pid,'SIGKILL')}catch{}
 }catch{try{process.kill(-proc.pid,'SIGKILL')}catch{}}
}
export async function editSession(ctx,packet,proof,repair=''){
 requireVideoTools()
 // Pin the first selection for both the initial edit and any repair.
 const model=proof.model?await selectSettings({model:proof.model,effort:proof.effort}):await videoSettings()
 proof.model=model.id;proof.effort=model.effort
 const {args,cwd,env}=await editorConfig(ctx.dir,model)
 ctx.signal.throwIfAborted()
 const rec={started:new Date().toISOString()}
 proof.attempts.push(rec)
 const proc=spawn(cli,args,{cwd,env,detached:true,stdio:['pipe','pipe','ignore']})
 const end=new Promise(resolve=>{proc.once('error',()=>resolve(-1));proc.once('close',code=>resolve(code??-1))})
 const cancel=()=>stopTree(proc)
 ctx.signal.addEventListener('abort',cancel,{once:true})
 proc.stdin.on('error',()=>{})
 proc.stdin.end(assignment(packet,repair))
 let limit='',failure=''
 const timeout=setTimeout(()=>{limit='Phiên dựng vượt 90 phút.';cancel()},5400000)
 const space=setInterval(async()=>{
  const fs=await statfs(ctx.dir).catch(()=>null)
  if(fs&&fs.bavail*fs.bsize<4*1024**3){limit='Máy sắp hết dung lượng trống.';cancel()}
 },10000)
 try{
  for await(const line of createInterface({input:proc.stdout,crlfDelay:Infinity})){
   let ev
   try{ev=JSON.parse(line)}catch{continue}
   observe(ctx,ev,proof,rec)
   if(rec.mismatch){cancel();break}
   if(ev.type==='turn.failed'||ev.type==='error')failure=ev.error?.message||ev.message||''
  }
  rec.exitCode=await end
 }catch(err){
  cancel()
  await end
  throw err
 }finally{
  rec.finished=new Date().toISOString()
  clearTimeout(timeout);clearInterval(space);ctx.signal.removeEventListener('abort',cancel)
 }
 ctx.signal.throwIfAborted()
 check(!limit,422,limit)
 check(!rec.mismatch&&!rejectModel(failure)&&!rejectEffort(failure),502,'Không xác nhận được cấu hình Codex yêu cầu. Không tự chuyển model.')
 check(rec.usage&&rec.exitCode===0,502,/quota|limit|capacity/i.test(failure)?'Codex đã chạm hạn mức. Hãy thử lại sau.':'Phiên AI dựng video chưa hoàn tất. Vui lòng thử lại.')
}
export async function finishFilm(ctx,packet,stage,{run=editSession,collect=takeOutput,verify=verifyMovie,measure=fn=>fn()}={}){
 const proof=ctx.proof
 let repair=''
 for(let attempt=0;attempt<2;attempt++){
  ctx.update=''
  await stage(ctx,'ai',attempt?'Codex đang sửa bản xuất sau kiểm tra':'Codex đang tự dựng video')
  await run(ctx,packet,proof,repair)
  ctx.signal.throwIfAborted()
  ctx.update=''
  ctx.label='Đang kiểm tra tệp MP4 từ AI'
  try{
   const {hash,data}=await measure(async()=>{
    const hash=await collect(ctx,[proof.referenceHash,proof.sourceHash])
    const data=await verify(ctx)
    if(ctx.montage)data.track=await checkMontage(ctx,data)
    return {hash,data}
   })
   ctx.signal.throwIfAborted()
   proof.outputHash=hash
   await stage(ctx,'verify','Đã kiểm tra bản xuất của AI')
   return {...data,engine:'autonomous',views:proof.views,passes:proof.attempts.length,sourceDuration:proof.input.duration,
    mode:proof.sampleMode,prompt:proof.prompt,promptVersion:proof.promptVersion,commands:proof.commands,
    model:proof.model,effort:proof.effort,
    confirmed:!!proof.model&&proof.attempts.length>0&&proof.attempts.every(record=>record.reported===proof.model&&(proof.effort==='auto'||record.reportedEffort===proof.effort))}
  }catch(err){
   ctx.signal.throwIfAborted()
   if(attempt||!err.known||err.status!==422)throw err
   repair=err.message
   proof.firstIssue=repair
  }
 }
}
