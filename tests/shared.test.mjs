import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {canManage,requireManager,library,guardName} from '../server/studio/library.mjs'
import {studioLessons} from '../server/db.mjs'

const creator={id:randomUUID(),role:'staff'}
const colleague={id:randomUUID(),role:'staff'}
const admin={id:randomUUID(),role:'admin'}

test('Chỉ người tạo và admin được quản lý, thiếu tài khoản hoặc chủ sở hữu thì từ chối',()=>{
 for(const viewer of [creator,admin])assert.doesNotThrow(()=>requireManager(viewer,creator.id))
 for(const viewer of [colleague,undefined,{role:'admin'}]){
  assert.throws(()=>requireManager(viewer,creator.id),{status:403})
 }
 assert.equal(canManage(admin,undefined),false)
 assert.equal(canManage(creator,admin.id),false)
})

test('Cùng xem kho, phân biệt người tạo với người quản lý và chỉ trả bằng chứng bài học cần thiết',async()=>{
 const style={id:randomUUID(),owner:creator.id,creator:'Lan',name:'Giới thiệu'}
 const lesson={id:randomUUID(),creator:'An',rule:'Giữ rõ tiếng nói'}
 const job={id:randomUUID(),owner:creator.id,creator:'Lan',retry_url:'https://www.tiktok.com/@test/video/123456789012',applied:[{...lesson,source:randomUUID(),owner:colleague.id}]}
 const ratings=new Map([[creator.id,1],[colleague.id,-1]])
 for(const viewer of [creator,colleague,admin]){
  const db={query:async(_,args)=>({rows:args.length?[{...job,rating:ratings.get(args[0])||0}]:[style]})}
  const data=await library(viewer,db)
  for(const record of [data.styles[0],data.jobs[0]]){
   assert.equal(record.mine,viewer===creator)
   assert.equal(record.canManage,viewer!==colleague)
   assert.equal(record.creator,'Lan')
   assert.ok(!('owner' in record))
  }
  assert.equal(data.jobs[0].retry_url,viewer===colleague?null:job.retry_url)
  assert.deepEqual(data.jobs[0].applied,[lesson])
  assert.equal(data.jobs[0].rating,ratings.get(viewer.id)||0)
 }
})

test('Gộp quy tắc trùng giữa các tác giả theo mẫu, giữ đủ bài khác và nguồn áp dụng',async()=>{
 const rules=[{id:'mới',rule:'Giữ  rõ tiếng',creator:'Lan'},{id:'cũ',rule:'GIỮ RÕ TIẾNG'.normalize('NFD'),creator:'An'}]
 for(let i=1;i<=45;i++)rules.push({id:String(i),rule:'Bài riêng '+i})
 const list=await studioLessons('sha256',{query:async(_,args)=>{
  assert.deepEqual(args,['sha256'])
  return {rows:rules.map(r=>({...r,enabled:true,source:'video',owner:'private'}))}
 }})
 assert.equal(list.length,46)
 assert.equal(list[0].creator,'Lan')
 assert.equal(list[0].source,'video')
 assert.equal(list.at(-1).id,'45')
 assert.ok(!list.some(l=>l.id==='cũ'||'owner' in l))
})

test('Tên phong cách đã dùng ở tài khoản khác bị chặn, đổi tên của chính mục vẫn hợp lệ',async()=>{
 const key=randomUUID()
 const db={query:async(_,args)=>({rows:args&&args[1]!==key?[{id:key}]:[]})}
 await assert.rejects(guardName(db,'Mẫu có sẵn'),{status:409})
 await guardName(db,'Mẫu có sẵn',key)
})
