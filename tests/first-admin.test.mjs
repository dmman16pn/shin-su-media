import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import express from 'express'
import {accounts} from '../server/accounts.mjs'
import {pool,digest} from '../server/db.mjs'

async function fixture(t,local=true){
 const root=await mkdtemp(join(tmpdir(),'ssm-first-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const app=express(),server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const port=server.address().port,api=express.Router()
 app.use('/api',express.json(),api)
 const env=process.env
 try{
  process.env={...env,SSM_LOCAL:local?'1':'0',SSM_PORT:String(port),SSM_DATA_DIR:root}
  accounts(api,()=>{})
 }finally{process.env=env}
 app.use((e,req,res,next)=>res.status(e.status||500).end())
 const submit=(body,path='setup')=>fetch('http://127.0.0.1:'+port+'/api/'+path,{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
 })
 const file=join(root,'setup.token'),token=randomBytes(32).toString('hex')
 const fields={token,password:randomBytes(20).toString('hex'),phone:'0000000000',name:'Người dùng'}
 const user={id:randomUUID(),role:'admin',name:fields.name,phone:fields.phone,enabled:true}
 const logs=[]
 let created=false,session
 // Never connect to a live installation. Simulate the unique one_admin constraint.
 const query=async(sql,args)=>{
  if(sql.startsWith('INSERT INTO members')){
   assert.match(sql,/ON CONFLICT DO NOTHING/)
   assert.equal(args[0],fields.name)
   assert.equal(args[1],fields.phone)
   assert.notEqual(args[2],fields.password)
   if(created)return {rows:[]}
   created=true
   return {rows:[user]}
  }
  if(sql.startsWith('INSERT INTO sessions'))session=args[0]
  else if(sql.startsWith('INSERT INTO audit'))logs.push(args[2])
  else if(sql.startsWith('SELECT ')&&sql.includes('FROM sessions'))return {rows:session===args[0]?[user]:[]}
  else assert.ok(['BEGIN','COMMIT','ROLLBACK'].includes(sql)||sql.startsWith('DELETE FROM sessions'))
  return {rows:[]}
 }
 t.mock.method(pool,'query',query)
 const connect=t.mock.method(pool,'connect',async()=>({query,release(){}}))
 return {file,fields,submit,connect,user,logs,port,session:()=>session}
}

test('Thiết lập nội bộ cần mã hợp lệ, chỉ tạo một quản trị viên và mở phiên trên cổng riêng',async t=>{
 const {file,fields,submit,connect,user,logs,port,session}=await fixture(t)
 assert.equal((await submit(fields)).status,403)
 await writeFile(file,fields.token,{mode:0o600})
 for(const token of [null,{},'sai',randomBytes(32).toString('hex')])
  assert.equal((await submit({...fields,token})).status,403)
 assert.equal((await submit({...fields,password:'x'})).status,400)
 assert.equal(connect.mock.callCount(),0)
 assert.equal(await readFile(file,'utf8'),fields.token)
 const replies=await Promise.all([submit(fields),submit(fields)])
 const ok=replies.find(r=>r.status===201)
 assert.ok(ok)
 assert.ok([403,409].includes(replies.find(r=>r!==ok).status))
 assert.deepEqual(await ok.json(),user)
 const cookie=ok.headers.get('set-cookie')
 assert.ok(cookie.startsWith('shinsu_local_'+port+'='))
 assert.match(cookie,/; Path=\/api; HttpOnly; SameSite=Strict; Max-Age=43200$/)
 assert.equal(digest(cookie.split(';')[0].split('=')[1]),session())
 assert.deepEqual(logs,['init-admin','login'])
 await assert.rejects(readFile(file),{code:'ENOENT'})
 assert.equal((await submit(fields)).status,403)
 // An interrupted file cleanup must not allow a new admin.
 await writeFile(file,fields.token,{mode:0o600})
 assert.equal((await submit(fields)).status,409)
 assert.deepEqual(logs,['init-admin','login'])
})

test('Máy chủ đã triển khai không đăng ký API mở tài khoản quản trị',async t=>{
 const {file,fields,submit,connect}=await fixture(t,false)
 await writeFile(file,fields.token,{mode:0o600})
 assert.equal((await submit(fields)).status,401)
 assert.equal(connect.mock.callCount(),0)
 assert.equal(await readFile(file,'utf8'),fields.token)
})
