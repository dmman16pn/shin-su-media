import {installation} from '../local.mjs'
import {isClone} from '../../shared/voice.mjs'
import {homedir} from 'node:os'
import {toolEnv} from './tools.mjs'
import {join,dirname} from 'node:path'
import {lstat,open,readFile,realpath,copyFile,mkdtemp,rm} from 'node:fs/promises'
import {constants} from 'node:fs'
import {check,id,text,digest} from '../db.mjs'
import {processTool} from './planner.mjs'
import {defaultVoice,legacyVoice,voiceModels,voiceLabel,archivedVoice} from '../../shared/voice.mjs'

const available=voiceModels.map(voiceLabel).join(', ')
export function voiceProfile(model=defaultVoice){
 check(voiceModels.includes(model),400,'Hãy chọn một trong các giọng Kim Mỹ đang hỗ trợ ('+available+').')
 return {model,code:model}
}
// Read-only lookup for archived Voice V1, never used for a new render.
export function recordedProfile(model){
 return archivedVoice(model)?{model:legacyVoice,code:'vo'}:voiceProfile(model)
}
export function voiceMatches(record,key,profile){
 return record?.file==='shinsu_'+id(key)+'.wav'&&record.giong===profile.code&&record.model===join(speech,'models',profile.model)
}
const speech=join(homedir(),'apps/tao-loi-thoai')
const service='http://127.0.0.1:7861/gradio_api/call/'
const unavailable='Không kết nối được máy tạo giọng Kim Mỹ. Vui lòng thử lại.'
export function cleanScript(value){
 const script=text(value,5000).normalize('NFC').replace(/^\s{0,3}#{1,6}\s+/gm,'').replace(/\*\*|__|[~\x60*]/g,'').trim()
 check(/[\p{L}\p{N}]/u.test(script),400,'Hãy dán kịch bản cần đọc.')
 return script
}
export function voiceInput(body){
 const script=cleanScript(body?.script),speed=body.speed??1
 check(typeof speed==='number'&&Number.isFinite(speed)&&speed>=.7&&speed<=1.3,400,'Tốc độ đọc từ 0,7 đến 1,3 lần.')
 check(!installation||isClone(body.voiceModel),400,'Hãy tạo và chọn giọng riêng trước.')
 const profile=isClone(body.voiceModel)?{model:body.voiceModel}:voiceProfile(body.voiceModel)
 return {script,speed,voiceModel:profile.model,convert:body.convert!==false,title:text((typeof body.title==='string'?body.title.trim():'')||script.split(/\s+/).slice(0,10).join(' ').substring(0,100),110)}
}
export async function callVoice(op,data,signal,ms=30000){
 const wait=AbortSignal.timeout(ms)
 const options={signal:signal?AbortSignal.any([signal,wait]):wait,redirect:'error'}
 try{
  const start=await fetch(service+op,{...options,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({data})})
  if(!start.ok)throw Error()
  const {event_id:key}=await start.json()
  if(!/^[a-z0-9-]+$/i.test(key))throw Error()
  const stream=await fetch(service+op+'/'+key,options)
  if(!stream.ok)throw Error()
  const payload=await stream.text()
  const done=payload.match(/^event: complete\r?\ndata: (.*)$/m)
  check(done,502,op==='tao_loi_thoai'?'Máy tạo giọng chưa trả được âm thanh. Hãy thử lại hoặc chia kịch bản thành đoạn ngắn hơn.':'Chưa ghi nhận được góp ý giọng đọc.')
  return JSON.parse(done[1])
 }catch(e){signal?.throwIfAborted();if(e.known)throw e;check(false,503,unavailable)}
}
async function speechReport(code,profile){
 const file=await open(join(speech,'nhat_ky.jsonl'),'r')
 try{
  const {size}=await file.stat(),n=Math.min(size,4*1024*1024),buf=Buffer.alloc(n)
  await file.read(buf,0,n,size-n)
  for(const line of buf.toString().trim().split('\n').reverse()){
   let r
   try{r=JSON.parse(line)}catch{continue}
   if(r.id===code&&r.giong===profile.code)return r
  }
 }finally{await file.close()}
}
// A score from ASR measures word agreement only. Drop superseded takes and never
// publish a backend error, local path, or the contents of another speaker's log.
export function reviewVoice(record){
 const out=(record.nghe_lai||[]).filter(s=>s&&!s.chia_doi)
 const info=record.shinsu_web||{}
 return {attenuated:Number.isFinite(info.gain)&&info.gain>0&&info.gain<1,
  segments:out.map((s,i)=>{
   const meta=info.segments?.length===out.length?info.segments[i]:null
   const measured=Number.isFinite(s.sai)&&typeof s.nghe==='string'&&s.nghe.trim()&&!s.nghe.startsWith('(lỗi nghe')
   return {index:i+1,heard:measured?s.nghe:null,warning:!measured||s.sai>.02,
    start:Number.isFinite(meta?.start)&&meta.start>=0?meta.start:null,line:typeof meta?.line==='string'?meta.line:null}
  })}
}
export async function readReview(key,report){
 if(report?.review)return report.review
 if(!report?.code)return {segments:[]}
 const profile=recordedProfile(report.model)
 const record=await speechReport(report.code,profile)
 if(!voiceMatches(record,key,profile))return {segments:[]}
 return reviewVoice(record)
}
export async function speak(key,params,dest,signal){
 const profile=voiceProfile(params.voiceModel)
 const voice=JSON.parse(await readFile(join(speech,'giong/model_rieng.json'),'utf8'))[profile.code]
 check(voice?.model==='models/'+profile.model,503,'Chưa có phiên bản giọng Kim Mỹ đã chọn.')
 const weights=join(speech,voice.model,'model.safetensors')
 check((await lstat(weights)).isFile()&&await realpath(weights)===weights,503,'Chưa tải được mô hình Kim Mỹ.')
 const name='shinsu_'+id(key)
 const dir=await mkdtemp(join(dirname(dirname(dest)),'scratch','voice-'))
 try{
  const path=join(dir,name+'.wav')
  const output=await processTool(join(speech,'.venv/bin/python'),['-IB',join(import.meta.dirname,'kim-worker.py'),dir],
   {dir:speech,signal},{env:{...toolEnv,HOME:homedir(),TMPDIR:dir,GRADIO_ANALYTICS_ENABLED:'False',HF_HUB_OFFLINE:'1',OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'1'},
    input:JSON.stringify([params.script,params.speed,params.seed??1,params.convert,name,profile.code]),timeout:3600000})
  const [spoken,code]=JSON.parse(output.trim().split('\n').at(-1))
  check(code,502,'Chưa có tệp đọc từ giọng Kim Mỹ.')
  const stat=await lstat(path)
  check(stat.isFile()&&stat.size>44&&stat.size<200*1024*1024&&await realpath(path)===path,422,'Tệp giọng không hợp lệ.')
  const record=await speechReport(code,profile)
  check(voiceMatches(record,key,profile),502,'Chưa xác nhận được đúng giọng Kim Mỹ đã huấn luyện.')
  const info=await processTool('/opt/homebrew/bin/ffprobe',['-v','error','-format_whitelist','wav','-show_entries','format=duration','-of','csv=p=0',path],{dir:homedir(),signal})
  const seconds=Number(info)
  check(seconds>0&&Number.isFinite(seconds),422,'Đoạn đọc chưa có âm thanh.')
  const hash=digest(await readFile(path))
  signal.throwIfAborted()
  await copyFile(path,dest,constants.COPYFILE_EXCL)
  check(digest(await readFile(dest))===hash,500,'Chưa lưu đủ tệp giọng.')
  const review=reviewVoice(record)
  const errors=(record.nghe_lai||[]).filter(x=>!x.chia_doi&&x.sai!=null)
  return {code,spoken:String(spoken||record.van_ban_doc||params.script),seconds,bytes:stat.size,hash,model:profile.model,
   lessons:record.bai_ap||[],checked:errors.length,warnings:review.segments.filter(s=>s.warning).length,
   similarity:record.giong_nhau,review,seed:record.seed,variantOf:params.variantOf||null}
 }finally{await rm(dir,{recursive:true,force:true})}
}
