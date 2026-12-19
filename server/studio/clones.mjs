import {join,dirname} from 'node:path'
import {randomInt} from 'node:crypto'
import {mkdir,readFile,mkdtemp,rm,rename,chmod} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {assets,toolEnv} from './tools.mjs'
import {processTool} from './planner.mjs'
import {audit,check,first,pool,transaction,rows,text,id,digest} from '../db.mjs'
import {rulesFor} from './media-lessons.mjs'
import {isClone} from '../../shared/voice.mjs'
import {installation} from '../local.mjs'

// Only one model resident at once on the Mac. Inputs and generated speaker
// prompts never cross the account boundary. Only completed WAVs are shared.
let tail=Promise.resolve()
function serial(fn){
 const next=tail.then(fn)
 tail=next.catch(()=>{})
 return next
}
export function parseCorrection(s){
 const pair=s.split('=>').map(v=>v.trim())
 return pair.length===2&&pair.every(v=>v.length&&v.length<=90)?pair:null
}
export async function ownedProfile(owner,model){
 check(isClone(model),400,'Chọn giọng đã tạo.')
 const row=await first("SELECT id,name FROM voice_profiles WHERE owner=$1 AND id=$2 AND state='ok'",[owner,model.substring(6)])
 check(row,403,'Chỉ chủ giọng mới có thể tạo lời đọc mới. Hãy chọn giọng của bạn.')
 return row
}
export function cloneRoutes(router,{root,active,measured,changed,takeUpload}){
 const home=join(dirname(root),'clone-tools'),dir=join(root,'profiles'),bin=join(home,'venv/bin/python')
 const ready=()=>existsSync(bin)&&existsSync(join(home,'model.path'))&&existsSync(assets.WHISPER_MODEL)
 const path=key=>join(dir,id(key)+'.pt')
 const pending=new Map()
 const encode=async(mode,work,key,params,signal)=>{
  check(ready(),503,'Cần cài mô hình giọng và Whisper. Chạy bash scripts/local.sh video trên máy chủ bản cá nhân.')
  signal.throwIfAborted()
  const args=['-IB',join(import.meta.dirname,'clone.py'),mode,home,path(key)]
  const out=await processTool(bin,args,{dir:work,signal},{env:{...toolEnv,WHISPER_MODEL:assets.WHISPER_MODEL,HF_HUB_OFFLINE:'1',PYTORCH_ENABLE_MPS_FALLBACK:'1'},input:JSON.stringify(params),timeout:mode==='encode'?600000:3600000})
  return JSON.parse(out.trim().split('\n').at(-1))
 }
 router.get('/profiles',async(req,res)=>{
  const list=await rows('SELECT id,name,state,info,created FROM voice_profiles WHERE owner=$1 ORDER BY created DESC',[req.me.id])
  res.json({list,ready:ready(),kim:!installation})
 })
 router.post('/profiles',async(req,res)=>{
  const name=text(req.body?.name,60),owner=req.me.id
  check(req.body.consent===true,400,'Cần xác nhận quyền sử dụng giọng.')
  check(ready(),503,'Chưa cài bộ tạo giọng trên máy này.')
  check(!pending.has(owner)&&pending.size<4,409,'Đang xử lý mẫu giọng. Thử lại sau.')
  const work=takeUpload(owner,req.body.upload)
  const stop=new AbortController()
  pending.set(owner,stop)
  let key
  try{
   await mkdir(dir,{recursive:true,mode:0o700})
   key=await transaction(async c=>{
    const {n}=await first('SELECT count(*)::int AS n FROM voice_profiles WHERE owner=$1',[owner],c)
    check(n<20,409,'Đã có 20 giọng. Hãy xóa bớt trước khi tạo.')
    const item=await first('INSERT INTO voice_profiles(owner,name) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[owner,name],c)
    check(item,409,'Tên giọng đã tồn tại hoặc có mẫu đang xử lý.')
    await audit(c,owner,item.id,'voice-enroll','consent')
    return item.id
   })
  }catch(e){pending.delete(owner);await rm(work,{recursive:true,force:true});throw e}
  const task=serial(async()=>{
   try{
    const info=await measured('voice-enroll',()=>encode('encode',work,key,{},stop.signal))
    await chmod(path(key),0o600)
    stop.signal.throwIfAborted()
    await measured('measure',()=>transaction(async c=>{
     await c.query("UPDATE voice_profiles SET state='ok',info=$2 WHERE id=$1",[key,info])
     await audit(c,owner,key,'voice-encoded',String(info.length))
    }))
   }catch(e){
    await rm(path(key),{force:true})
    await measured('measure',()=>transaction(async c=>{
     await c.query("UPDATE voice_profiles SET state='error' WHERE id=$1",[key])
     await audit(c,owner,key,'voice-encoded',stop.signal.aborted?'stopped':'failed')
    }))
   }
  }).finally(async()=>{pending.delete(owner);active.delete(task);changed();await rm(work,{recursive:true,force:true})})
  active.add(task);task.catch(()=>{})
  changed();res.status(202).json({id:key})
 })
 router.delete('/profiles/:id',async(req,res)=>{
  const key=id(req.params.id)
  const p=await first("DELETE FROM voice_profiles p WHERE p.id=$1 AND p.owner=$2 AND p.state<>'running' AND NOT EXISTS(SELECT 1 FROM studio_voices v WHERE v.owner=p.owner AND v.status='running' AND v.report->>'model'='clone:'||p.id::text) RETURNING p.id",[key,req.me.id])
  check(p,404,'Không thể xóa giọng này. Nếu đang tạo bản đọc, hãy chờ hoàn tất.')
  await rm(path(key),{force:true})
  await audit(pool,req.me.id,key,'voice-forget')
  changed();res.json({ok:true})
 })
 async function speak(owner,params,file,signal){
  return serial(async()=>{
   const model=params.voiceModel,{id:key,name}=await ownedProfile(owner,model)
   const rules=(await rulesFor(owner,model)).map(r=>({...r,pair:parseCorrection(r.rule)})).filter(r=>r.pair&&params.script.includes(r.pair[0]))
   const work=await mkdtemp(join(root,'scratch','voice-'))
   try{
    const seed=params.seed||randomInt(1,1000000)
    const report=await encode('speak',work,key,{...params,seed,replacements:rules.map(r=>r.pair)},signal)
    const wav=join(work,'voice.wav')
    const hash=digest(await readFile(wav))
    check(report.seconds>0,422,'Không đọc được giọng.')
    await chmod(wav,0o600);await rename(wav,file)
    return {...report,seed,model,name,hash,code:'clone',checked:1,variantOf:params.variantOf,lessons:rules.map(r=>r.id)}
   }finally{await rm(work,{recursive:true,force:true})}
  })
 }
 return {speak,cancel:owner=>pending.get(owner)?.abort(),cancelAll:()=>{for(const op of pending.values())op.abort()},
  recover:()=>pool.query("UPDATE voice_profiles SET state='error' WHERE state='running'")}
}
