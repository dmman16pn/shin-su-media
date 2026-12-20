import test from 'node:test'
import assert from 'node:assert/strict'
import {UPLOAD_VERSION} from '../shared/upload-protocol.mjs'
import {transfer,nextPart} from '../ui/upload.mjs'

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
 assert.equal(await transfer(file,p=>info.push(p),signal(),true,{send,wait:now}),'test')
 assert.equal(checks,4)
 assert.deepEqual(sent.slice(0,4),[MB/8,MB/4,MB/8,MB/16])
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
   assert.ok(body.size>=32*1024)
   if(status==='cancel')control.abort()
   throw error(status)
  }
  await assert.rejects(transfer(file,()=>{},control.signal,false,{send,wait:now}),e=>status==='cancel'?e.name==='AbortError':e.status===status)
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
 await assert.rejects(transfer(file,p=>assert.equal(p.lesson,lesson),signal(),false,{send,wait:now}),/Số byte/)
 assert.ok(cleaned)
})

test('Chọn phần tải theo đường truyền, bắt đầu nhỏ và giữ trần khi máy chủ giới hạn',()=>{
 assert.equal(nextPart(128*1024,17000,MB),64*1024)
 assert.equal(nextPart(32*1024,40000,MB),32*1024)
 assert.equal(nextPart(128*1024,7500,MB),128*1024)
 assert.equal(nextPart(128*1024,1000,MB),256*1024)
 assert.equal(nextPart(128*1024,1000,128*1024),128*1024)
})

test('Mất mạng lâu vẫn giữ phiên, bấm tiếp tục không tạo mới hoặc ghi trùng',async()=>{
 let created=0,paused=0,written=0,first=true
 const send=async(method,path,body)=>{
  if(method==='POST'){
   assert.equal(body.uploadVersion,UPLOAD_VERSION)
   created++
   return {id:'test'}
  }
  if(method==='GET'){
   if(!paused)throw error(0)
   return {written,size:file.size}
  }
  assert.equal(method,'PUT')
  assert.equal(path,'/test?offset='+written)
  if(first){assert.equal(body.size,128*1024);first=false}
  written+=body.size
  if(!paused)throw error(0)
  return {written}
 }
 const result=await transfer(file,p=>{if(p?.resume){paused++;p.resume()}},signal(),false,{send,wait:now,manualResume:true})
 assert.equal(result,'test')
 assert.deepEqual([created,paused,written],[1,1,file.size])
})

test('Hủy khi đang chờ mạng dọn đúng phiên',async()=>{
 const control=new AbortController()
 let cleaned=0
 const send=async(method,path)=>{
  if(method==='POST')return {id:'test'}
  if(method==='DELETE'){assert.equal(path,'/test');cleaned++;return}
  throw error(524)
 }
 await assert.rejects(transfer(file,p=>{if(p?.resume)control.abort()},control.signal,false,{send,wait:now,manualResume:true}),{name:'AbortError'})
 assert.equal(cleaned,1)
})
