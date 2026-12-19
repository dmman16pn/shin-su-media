import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readdir,rm,readFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import express from 'express'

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
 t.mock.method(pool,'query',async()=>assert.fail('No database expected'))
 const app=express(),owner=randomUUID(),other=randomUUID()
 app.use(express.json(),(req,res,next)=>{req.me={id:req.headers.other?other:owner};next()})
 studio(app,{active:new Set(),measured:(_,fn)=>fn()})
 app.use((e,req,res,next)=>res.status(e.status||500).end())
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const url='http://127.0.0.1:'+server.address().port+'/studio/uploads'
 async function start(){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({size:3})})
  assert.equal(r.status,200)
  return (await r.json()).id
 }
 const a=await start(),b=await start()
 assert.notEqual(a,b)
 async function put(key,body){
  const r=await fetch(url+'/'+key+'?offset=0',{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body})
  assert.equal(r.status,200)
  assert.equal(await readFile(join(scratch,key,'input'),'utf8'),body)
 }
 await Promise.all([put(a,'one'),put(b,'two')])
 assert.equal((await fetch(url+'/'+b,{method:'DELETE',headers:{other:'yes'}})).status,404)
 assert.equal((await fetch(url+'/'+a,{method:'DELETE'})).status,200)
 assert.deepEqual(await readdir(scratch),[b])
})
