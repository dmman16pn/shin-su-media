import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {once} from 'node:events'
import {pool} from '../server/db.mjs'
import {voiceRoutes} from '../server/studio/voices.mjs'
import {studio} from '../server/studio/routes.mjs'
import {defaultVoice,voiceModels,legacyVoice} from '../shared/voice.mjs'

const key='3e29730d-d8f5-4cbb-9898-b8285feab02a'
const me={role:'staff',id:'bedc0f61-0ab1-4e96-90ef-a8b1d00dd092'}
const measured=(stage,run)=>run()
const script='Mấy bà ơi, màu này xinh quá!'
function isolated(t){
 // These routes may not reach the real speech service, database or media library.
 t.mock.method(pool,'query',async()=>assert.fail('Unexpected query'))
 t.mock.method(pool,'connect',async()=>assert.fail('Unexpected transaction'))
 const handlers={}
 const routes=Object.fromEntries(['get','post','patch','delete'].map(method=>[method,(path,fn)=>{handlers[method+path]=fn}]))
 const api=voiceRoutes(routes,{root:'/unused',active:new Set(),measured,changed(){}})
 return {api,handlers}
}
test('Refuse V1 in standalone synthesis and Drive narration before touching a job or service',async t=>{
 isolated(t)
 const app=express()
 app.use(express.json(),(req,res,next)=>{req.me=me;next()})
 studio(app,{active:new Set(),measured})
 app.use((e,req,res,next)=>res.status(e.status||500).end())
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 for(const voiceModel of [legacyVoice,'vo']){
  for(const [path,body] of [
   ['/voices',{script,voiceModel}],
   ['/jobs',{kind:'edit',style:key,track:{mode:'kim',script,voiceModel}}],
   ['/jobs',{kind:'edit',style:key,track:{mode:'kim',voice:key,voiceModel}}]
  ]){
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/studio'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   assert.equal(response.status,400)
  }
 }
 assert.equal(pool.query.mock.callCount(),0)
 assert.equal(pool.connect.mock.callCount(),0)
})
test('Reuse WAVs without synthesis. Variants migrate only archived scripts to V4 and retain the original speed and quota.',async t=>{
 const {handlers,api}=isolated(t)
 const req={me,params:{id:key},body:{}}
 const mockStop=Error('Stop at the mocked insert')
 let saved,quota=0
 pool.connect.mock.mockImplementation(async()=>({
  release(){},
  async query(q,args){
   if(q.startsWith('SELECT id FROM members'))return {rows:[me]}
   if(q.startsWith('SELECT count'))return {rows:[{n:quota}]}
   if(q.startsWith('INSERT INTO studio_voices')){saved=args;throw mockStop}
   assert.ok(['BEGIN','ROLLBACK'].includes(q))
  }
 }))
 const variant=handlers['post/voices/:id/variant']
 for(const [model,expected] of [[legacyVoice,defaultVoice],[null,defaultVoice],...voiceModels.map(id=>[id,id])]){
  pool.query.mock.mockImplementation(async q=>{
   assert.match(q,/status='ok' AND NOT removed/)
   return {rows:[{key,script,model,speed:1.12,title:'Mẫu',convert:false}]}
  })
  const wav=await api.get(key)
  assert.equal(wav.model,model??legacyVoice)
  assert.ok(wav.path.endsWith('/'+key+'.wav'))
  await assert.rejects(variant(req),e=>e===mockStop)
  assert.deepEqual(saved,[me.id,script,1.12,false,'Mẫu',{model:expected}])
  await assert.rejects(variant({...req,body:{voiceModel:legacyVoice}}),{status:400})
 }
 quota=24
 await assert.rejects(variant(req),{status:429})
 pool.query.mock.mockImplementation(async()=>({rows:[]}))
 await assert.rejects(variant(req),{status:404})
 await assert.rejects(api.get(key),{status:404})
})
test('Retain historical reviews but only show active voice lessons and shared rules to staff',async t=>{
 const {handlers}=isolated(t)
 const req={me,params:{id:key},body:{rating:1}}
 const review={segments:[{heard:script}]}
 pool.query.mock.mockImplementation(async()=>({rows:[{code:'archived',model:legacyVoice,report:{review}}]}))
 const data={tham_so:['vo',legacyVoice,...voiceModels,'other','*'].map((giong,i)=>({giong,id:String(i),khoa:'speed',gia_tri:1}))}
 const call=t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.ok(url.includes('/trang_thai_hoc'))
  return options.method==='POST'?Response.json({event_id:'mock'}):new Response('event: complete\ndata: '+JSON.stringify([data])+'\n')
 })
 await handlers['get/voices/:id/review'](req,{json:value=>assert.deepEqual(value,review)})
 await assert.rejects(handlers['post/voices/:id/feedback'](req),{status:409})
 await assert.rejects(handlers['patch/voice-rules/:key'](req),{status:403})
 assert.equal(call.mock.callCount(),0)
 let rules
 await handlers['get/voice-rules'](req,{json:data=>{rules=data.items}})
 assert.deepEqual(rules.map(r=>r.version),['Review V4','Review V3','Review V2','Dùng chung'])
 assert.deepEqual(rules.map(r=>r.id),['2','3','4','6'])
})
