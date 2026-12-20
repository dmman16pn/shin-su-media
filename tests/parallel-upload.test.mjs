import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readdir,rm,readFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import express from 'express'
import {UPLOAD_VERSION} from '../shared/upload-protocol.mjs'

test('Không ghi đè tệp của cùng tài khoản ở hai cửa sổ khi tải đồng thời',async t=>{
 const root=await mkdtemp(join(tmpdir(),'ssm-multi-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 process.env.SSM_LOCAL='1'
 process.env.SSM_DATA_DIR=root
 process.env.SSM_PORT='4511'
 process.env.SSM_CODEX_BIN=join(root,'no-codex')
 const {pool}=await import('../server/db.mjs')
 const {studio}=await import('../server/studio/routes.mjs')
 const scratch=join(root,'studio','scratch')
 await mkdir(scratch,{recursive:true})
 const audit=[]
 t.mock.method(pool,'query',async(sql,args)=>{
  if(sql.startsWith('INSERT INTO audit'))audit.push(JSON.parse(args[3]))
  else assert.match(sql,/^SELECT id,rule,updated FROM lessons/)
  return {rows:[]}
 })
 const app=express(),owner=randomUUID(),other=randomUUID()
 app.use(express.json(),(req,res,next)=>{req.me={id:req.headers.other?other:owner};next()})
 studio(app,{active:new Set(),measured:(_,fn)=>fn()})
 app.use((e,req,res,next)=>res.status(e.status||500).json({message:e.message}))
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const url='http://127.0.0.1:'+server.address().port+'/studio/uploads'
 for(const uploadVersion of [undefined,UPLOAD_VERSION-1]){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({size:335730557,uploadVersion})})
  assert.equal(r.status,412)
  assert.match((await r.json()).message,/Ctrl \+ Shift \+ R/)
  assert.deepEqual(await readdir(scratch),[])
 }
 async function start(){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({size:3,uploadVersion:UPLOAD_VERSION})})
  assert.equal(r.status,200)
  return (await r.json()).id
 }
 const a=await start(),b=await start()
 assert.notEqual(a,b)
 assert.equal((await fetch(url+'/'+a,{headers:{other:'yes'}})).status,404)
 const status=await fetch(url+'/'+a)
 assert.equal(status.headers.get('cache-control'),'no-store')
 assert.deepEqual(await status.json(),{size:3,written:0,busy:false})
 async function put(key,body){
  const r=await fetch(url+'/'+key+'?offset=0',{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body})
  assert.equal(r.status,200)
  assert.equal(await readFile(join(scratch,key,'input'),'utf8'),body)
 }
 await Promise.all([put(a,'one'),put(b,'two')])
 assert.equal(audit.length,2)
 assert.ok(audit.every(r=>r.written===3&&r.outcome==='complete'))
 assert.deepEqual(await (await fetch(url+'/'+a)).json(),{size:3,written:3,busy:false})
 const headers={'Content-Type':'application/octet-stream'}
 assert.equal((await fetch(url+'/'+a+'?offset=0',{method:'PUT',headers,body:'bad'})).status,409)
 assert.equal(await readFile(join(scratch,a,'input'),'utf8'),'one')
 const c=await start()
 const send=(offset,body)=>fetch(url+'/'+c+'?offset='+offset,{method:'PUT',headers,body})
 assert.equal((await send(0,'x')).status,200)
 assert.equal((await send(1,'yyy')).status,400)
 assert.equal((await (await fetch(url+'/'+c)).json()).written,1)
 assert.equal((await send(1,'yz')).status,200)
 assert.equal(await readFile(join(scratch,c,'input'),'utf8'),'xyz')
 assert.equal((await fetch(url+'/'+c,{method:'DELETE'})).status,200)
 assert.equal((await fetch(url+'/'+c)).status,404)
 assert.equal((await fetch(url+'/'+b,{method:'DELETE',headers:{other:'yes'}})).status,404)
 assert.equal((await fetch(url+'/'+a,{method:'DELETE'})).status,200)
 assert.deepEqual(await readdir(scratch),[b])
})
