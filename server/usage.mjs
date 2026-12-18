import {readLimits} from './models.mjs'
import {first,pool,audit,transaction,book,check} from './db.mjs'

const prefix='\nquota:'
const whole=n=>Number.isSafeInteger(n)&&n>0
const safeName=s=>typeof s==='string'&&/^[\p{L}\d][\p{L}\d ._()+/-]{0,63}$/u.test(s)
const secs=()=>Math.floor(Date.now()/1000)

// Publish only usage windows. No login, plan, balance, reset tokens or account identifiers.
export function publicUsage(raw,now=secs()){
 const windows=[]
 const buckets=raw?.rateLimitsByLimitId
 const entries=buckets&&typeof buckets==='object'&&!Array.isArray(buckets)?Object.entries(buckets):[]
 const legacyId=raw?.rateLimits?.limitId||'codex'
 if(raw?.rateLimits&&!entries.some(([id])=>id===legacyId))entries.push([legacyId,raw.rateLimits])
 for(const [id,bucket] of entries){
  const group=id==='codex'?'Codex':safeName(bucket?.limitName)?bucket.limitName:safeName(id)?id:'Hạn mức khác'
  for(const kind of ['primary','secondary']){
   const w=bucket?.[kind]
   if(!w||!Number.isFinite(w.usedPercent))continue
   const reset=whole(w.resetsAt)&&w.resetsAt<253402300800?w.resetsAt:null
   if(reset!==null&&reset<=now)continue
   const remaining=Math.min(100,Math.max(0,100-w.usedPercent))
   windows.push({group,kind,remaining,duration:whole(w.windowDurationMins)?w.windowDurationMins:null,reset})
  }
 }
 if(!windows.length)throw Error('No current usage window')
 windows.sort((a,b)=>Number(b.group==='Codex')-Number(a.group==='Codex')||a.remaining-b.remaining)
 return {windows,limited:raw?.ordinaryUsageAllowed===false||raw?.rateLimits?.spendControlReached===true}
}

// A single request for all active sessions, on demand. Stop showing past windows at reset,
// even if the next read fails. A missing measurement never means the quota is full.
export function usageReader(load,clock=secs){
 let last=null,retry=0,flight=null,stale=false,cooldown=0
 return async function read(owner,manual=false){
  const time=clock()
  if(!flight&&(time>=retry||manual&&time>=cooldown)){
   flight=Promise.resolve().then(()=>load(owner)).then(data=>{
    const at=clock()
    last={...data,checked:at}
    retry=Math.min(at+60,...data.windows.map(w=>w.reset??Infinity))
    cooldown=at+15
    stale=false
   }).catch(()=>{
    const at=clock()
    stale=true
    retry=at+30
    cooldown=at+15
    if(last)for(const w of last.windows)if(w.reset>at)retry=Math.min(retry,w.reset)
   }).finally(()=>{flight=null})
  }
  if(flight)await flight
  const now=clock()
  const windows=last&&now-last.checked<600?last.windows.filter(w=>!w.reset||w.reset>now):[]
  return {windows,checked:last?.checked??null,limited:!!windows.length&&!stale&&last.limited,
   now,stale:stale||!windows.length,next:Math.max(1,retry-now)}
 }
}

async function preference(owner,c=pool){
 const r=await first('SELECT id,norm,enabled,updated FROM lessons WHERE owner=$1 AND starts_with(norm,$2)',[owner,prefix],c)
 return r?{id:r.id,threshold:Number(r.norm.substring(prefix.length)),enabled:r.enabled,updated:r.updated}:null
}
async function save(owner,threshold){
 return transaction(async c=>{
  await c.query('SELECT id FROM members WHERE id=$1 FOR UPDATE',[owner])
  const current=await preference(owner,c)
  if(!threshold&&!current)return null
  const n=threshold||current.threshold
  if(current?.threshold===n&&current.enabled===!!threshold)return current
  const previous=await book(owner,c)
  check(current||previous.length<40,409,'Sổ bài học đã đủ 40 bài. Hãy gộp bớt bài cũ.')
  await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(previous)])
  const rule='Nhắc tôi khi hạn mức Codex dùng chung còn '+n+'% hoặc ít hơn.'
  const params=[owner,prefix+n,rule,!!threshold]
  if(current)await c.query('UPDATE lessons SET norm=$2,rule=$3,enabled=$4,updated=now() WHERE owner=$1 AND id=$5',[...params,current.id])
  else await c.query('INSERT INTO lessons(owner,norm,rule,enabled) VALUES($1,$2,$3,$4)',params)
  await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
  const pref=await preference(owner,c)
  await audit(c,owner,pref.id,'quota-reminder',JSON.stringify({threshold:n,enabled:pref.enabled}))
  return pref
 })
}
export function usageRoutes(api,measured,fetchLimits=readLimits){
 const read=usageReader(owner=>measured('quota-read',async()=>{
  let data
  try{data=publicUsage(await fetchLimits())}
  finally{await audit(pool,owner,null,'quota-read',data?JSON.stringify(data):'unavailable')}
  return data
 }))
 api.get('/usage',async(req,res)=>{
  const [usage,pref]=await Promise.all([read(req.me.id,req.query.refresh==='1'),preference(req.me.id)])
  res.json({...usage,pref})
 })
 api.put('/usage/reminder',async(req,res)=>{
  const n=req.body?.threshold
  check([0,10,20,30].includes(n),400,'Chọn lại mức nhắc.')
  const pref=await measured('quota-learn',()=>save(req.me.id,n))
  res.json({pref})
 })
}
