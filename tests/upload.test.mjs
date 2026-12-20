import test from 'node:test'
import assert from 'node:assert/strict'
import {transfer} from '../ui/upload.mjs'

const MB=1024**2
const file=new Blob([Buffer.alloc(MB,1),Buffer.alloc(MB,2),Buffer.alloc(17,3)])
const error=status=>Object.assign(Error('HTTP '+status),{status})
const now=async()=>{}
const signal=()=>new AbortController().signal

test('408 rồi mất xác nhận sau khi ghi, chỉ gửi lại đúng phần thiếu',async()=>{
 const sent=[],data=[],info=[]
 let written=0,checks=0
 const send=async(method,path,body)=>{
  if(method==='POST')return {id:'test'}
  if(method==='GET'){
   checks++
   if(checks===1)throw error(502)
   return {written,size:file.size,busy:checks===2}
  }
  assert.equal(method,'PUT')
  assert.equal(path,'/test?offset='+written)
  sent.push(body.size)
  if(sent.length===2)throw error(408)
  data.push(Buffer.from(await body.arrayBuffer()))
  written+=body.size
  if(sent.length===3)throw error(0)
  return {written}
 }
 assert.equal(await transfer(file,p=>info.push(p),signal(),true,send,now),'test')
 assert.equal(checks,4)
 assert.deepEqual(sent.slice(0,4),[MB,MB,MB/2,MB/4])
 assert.deepEqual(Buffer.concat(data),Buffer.from(await file.arrayBuffer()))
 assert.equal(info.at(-1),null)
 assert.ok(info.some(p=>p?.notice))
})

test('Giới hạn số lần thử, dừng ngay khi hết phiên, thiếu dung lượng hoặc người dùng hủy',async()=>{
 for(const status of [401,403,404,507,413,524,'cancel']){
  let puts=0,cleaned=0
  const control=new AbortController()
  const send=async(method,path,body)=>{
   if(method==='POST')return {id:'test'}
   if(method==='GET')return {written:0,size:file.size}
   if(method==='DELETE'){cleaned++;return}
   puts++
   assert.ok(body.size>=128*1024)
   if(status==='cancel')control.abort()
   throw error(status)
  }
  await assert.rejects(transfer(file,()=>{},control.signal,false,send,now),e=>status==='cancel'?e.name==='AbortError':e.status===status)
  assert.equal(puts,[413,524].includes(status)?6:1)
  assert.equal(cleaned,1)
 }
})

test('Áp dụng kích thước đã học, từ chối số byte vượt phần đã gửi',async()=>{
 const lesson={id:'a',bytes:256*1024}
 let cleaned=false
 const send=async(method,path,body)=>{
  if(method==='POST')return {id:'test',lesson}
  if(method==='GET')return {written:file.size,size:file.size}
  if(method==='DELETE'){cleaned=true;return}
  assert.equal(body.size,lesson.bytes)
  return {written:0}
 }
 await assert.rejects(transfer(file,p=>assert.equal(p.lesson,lesson),signal(),false,send,now),/Số byte/)
 assert.ok(cleaned)
})
