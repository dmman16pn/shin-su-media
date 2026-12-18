import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import express from 'express'
import {digest,fail} from '../server/db.mjs'
import {factoryMaster,editRequest} from '../server/studio/request.mjs'
import {masterRoutes,validateParts} from '../server/studio/master.mjs'
import {assignment} from '../server/studio/assignment.mjs'
import {assembleMaster,maxDefaultBytes} from '../shared/master.mjs'

const v41={
 original:'23e367e8488edd6dd3cc3cdea69000e663edd4bf01bb1044d16892d3d12a97c2',
 saved:'df900485c88fa00314a5c068bc7d6e5874b3ff6b7ad5d6536c21957b2e4c9eda'
}
for(const mode of ['original','saved']){
 test('Giữ nguyên từng byte bản 4.1 và nối đúng một phần kiểm độ nét · '+mode,async()=>{
  const factory=await factoryMaster()
  assert.equal(digest(factory.parts[mode]),v41[mode])
  validateParts(factory.parts)
  const packet=await editRequest(mode==='original'?{reference:true}:{dna:{test:true}})
  assert.equal(packet.request,factory.parts[mode]+'\n'+factory.parts.common)
  assert.equal(packet.evidence.promptVersion,1)
  assert.equal(packet.evidence.promptSha256,digest(packet.request))
  assert.equal(packet.request.split('GIỮ NÉT NHÂN VẬT').length,2)
  for(const text of ['tự nhiên của nhân vật 5/5','Giữ chi tiết da thật 5/5','Chống nhòe khi chuyển động 5/5','Làm đẹp mặc định 4/5','VIDEO_FINAL.mp4','đúng khoảnh khắc','Xuất lại rồi kiểm tra lại'])assert.ok(factory.parts.common.includes(text))
  assert.ok(assignment(packet).includes(packet.request))
 })
}

test('Bản xem trước trùng lệnh AI, tách hai phương thức, giữ lời dặn, thiết lập và bài học',async()=>{
 const preset={version:8,parts:{common:'Cả hai',original:'Chỉ mẫu',saved:'Chỉ DNA'}}
 const lessons=[{id:'a',enabled:true,rule:'Nhẹ màu'},{id:'b',enabled:false,rule:'Bỏ qua'}]
 const sample=await editRequest({reference:true,preset,lessons,beauty:3,note:'Đoạn mở'})
 assert.equal(sample.request,'Chỉ mẫu\nCả hai')
 assert.equal(sample.request,assembleMaster(preset.parts,'original'))
 assert.equal(sample.evidence.promptVersion,8)
 assert.deepEqual(sample.evidence.applied,['a'])
 assert.match(assignment(sample),/3\/5.*Đoạn mở/)
 const saved=await editRequest({dna:{},preset,protect:true})
 assert.equal(saved.request,'Chỉ DNA\nCả hai')
 assert.equal(saved.request,assembleMaster(preset.parts,'saved'))
 assert.match(assignment(saved),/Tắt làm đẹp và chỉnh màu/)
 assert.throws(()=>assembleMaster(preset.parts,'common'))
})

test('Không ghép hoặc gán phiên bản mặc định khi người dùng chọn bản riêng',async()=>{
 for(const config of [{reference:true},{dna:{}}]){
  const q=await editRequest({...config,preset:await factoryMaster(),brief:'Prompt riêng',beauty:0})
  assert.equal(q.request,'Prompt riêng')
  assert.equal(q.evidence.prompt,'personal')
  assert.equal(q.evidence.promptVersion,undefined)
  assert.equal(q.settings,'Tắt làm đẹp.')
 }
})

test('Không nhận phần thiếu, rỗng, Unicode hỏng hoặc quá giới hạn. Không tự cắt khoảng trắng',()=>{
 const valid={original:'  Giữ nguyên dòng \n',saved:'Dữ liệu mẫu',common:'Áp dụng chung\n'}
 assert.deepEqual(validateParts(valid),valid)
 for(const bad of [undefined,null,' ',77,'a\0b','\uD800']){
  assert.throws(()=>validateParts({...valid,saved:bad}),{status:400})
 }
 assert.throws(()=>validateParts({...valid,evil:1}),{status:400})
 for(const key of ['common','original','saved'])assert.throws(()=>validateParts({...valid,[key]:'ớ'.repeat(maxDefaultBytes/3)}),{status:413})
})

test('Từ chối nhân viên, kể cả đổi vai trò trong dữ liệu, đọc lịch sử hoặc yêu cầu phục hồi',async t=>{
 const app=express()
 app.use(express.json(),(req,res,next)=>{req.me={role:'staff'};next()})
 masterRoutes(app,()=>fail(500,'Không được chạm vào dữ liệu'))
 app.use((e,req,res,next)=>res.status(e.status||500).json({message:e.message}))
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await once(server,'listening')
 const url='http://127.0.0.1:'+server.address().port+'/master-prompt'
 for(const [path,body] of [[''],['?version=1'],['/',{role:'admin',version:1,parts:{}}],['',{role:'admin',version:2,restore:1}]]){
  const res=await fetch(url+path,body?{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  assert.equal(res.status,403)
  assert.match(res.headers.get('cache-control'),/no-store/)
  assert.deepEqual(Object.keys(await res.json()),['message'])
 }
})
