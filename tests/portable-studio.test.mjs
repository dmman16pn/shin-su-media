import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readdir,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import express from 'express'

test('Bản cài riêng chỉ dùng kho của máy cài, không mở tích hợp nội bộ hay cấp vé Phím tắt',async t=>{
 const root=await mkdtemp(join(tmpdir(),'ssm-studio-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 process.env.SSM_LOCAL='1'
 process.env.SSM_DATA_DIR=root
 process.env.SSM_PORT='4511'
 process.env.SSM_CODEX_BIN=join(root,'no-codex')
 const {pool}=await import('../server/db.mjs')
 const {studio}=await import('../server/studio/routes.mjs')
 const me={role:'admin',id:randomUUID()},key=randomUUID()
 const app=express()
 app.use(express.json(),(req,res,next)=>{req.me=me;next()})
 const local=studio(app,{app,active:new Set(),measured:(stage,run)=>run()})
 app.use((err,req,res,next)=>res.status(err.status||500).end())
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const send=fetch
 const base='http://127.0.0.1:'+server.address().port
 const call=(path,body)=>send(base+path,body&&{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
 // No live Codex, media service, worker, or database in this test.
 const external=t.mock.method(globalThis,'fetch',async()=>assert.fail('Unexpected external service'))
 const db=t.mock.method(pool,'query',async()=>({rows:[]}))
 const connect=t.mock.method(pool,'connect',async()=>assert.fail('Unexpected transaction'))
 await local.recover()
 assert.deepEqual((await readdir(join(root,'studio'))).sort(),['outputs','scratch','voices'])

 for(const path of ['/studio/voices','/studio/voice-rules','/studio/drive','/studio/scenes','/studio/profiles']){
  const r=await call(path)
  assert.equal(r.status,200,path)
  const data=await r.json()
  if(path.endsWith('/drive')){assert.equal(data.legacy,false);assert.deepEqual(data.roots,[])}
  if(path.endsWith('/profiles')){assert.equal(data.kim,false);assert.deepEqual(data.list,[])}
 }
 const afterRestart=db.mock.callCount()
 for(const path of ['/studio/projects',
  '/internal/production/projects','/studio/album/shortcut','/studio/album/setting','/album/video.mp4']){
  assert.equal((await call(path)).status,404,path)
 }
 assert.equal(db.mock.callCount(),afterRestart)
 for(const path of ['/studio/voices','/studio/drive'])assert.equal((await call(path,{})).status,400,path)
 for(const mode of ['voice','kim','original']){
  const r=await call('/studio/jobs',{kind:'edit',style:key,track:{mode,voice:key}})
  assert.ok([400,404].includes(r.status),mode+' '+r.status)
 }
 const album='/studio/jobs/'+key+'/album'
 const device=randomUUID()
 for(const event of ['start','enable','saved'])assert.equal((await call(album,{device,event,mode:'shortcut'})).status,404)
 assert.equal(connect.mock.callCount(),0)
 assert.equal(external.mock.callCount(),0)
 // The local Web Share path still records the event, without issuing tickets.
 let audit
 connect.mock.mockImplementation(async()=>({
  release(){},
  async query(sql,args){
   if(sql.startsWith('SELECT j.id'))return {rows:[{id:key}]}
   if(sql.startsWith('INSERT INTO audit'))audit=args
   else assert.ok(['BEGIN','COMMIT'].includes(sql))
   return {rows:[]}
  }
 }))
 const saved=await call(album,{device,event:'saved',mode:'share'})
 assert.equal(saved.status,200)
 assert.deepEqual(await saved.json(),{pref:null})
 assert.deepEqual(audit,[me.id,key,'album-saved','share'])
 assert.equal((await call('/studio/sync')).status,200)
 const snapshot=await (await call('/studio')).json()
 assert.deepEqual(snapshot.features,{drive:true,voices:true,kim:false,channelProjects:false,shortcut:false})
 assert.deepEqual(snapshot.jobs,[])
 assert.equal(snapshot.model,null)
 assert.equal(snapshot.effort,null)
 assert.equal(external.mock.callCount(),0)
 local.cancel(me.id)
 local.cancelAll()
})
