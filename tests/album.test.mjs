import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {tickets} from '../server/studio/album.mjs'
import {platform,canShareMP4,loadMovie,showMovie,shortcutURL} from '../ui/album.mjs'

test('iPhone, iPad dùng giao diện máy tính và Android dùng nút album, Mac tải tệp như trước',()=>{
 assert.equal(platform({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)'}),'ios')
 assert.equal(platform({userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:5}),'ios')
 assert.equal(platform({userAgent:'Android 14 Mobile'}),'android')
 assert.equal(platform({userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:0}),'desktop')
})
test('Mã chỉ dùng một lần, có thời hạn và được thu hồi riêng theo phiên',()=>{
 let at=0
 const t=tickets(()=>at)
 const a={session:'a',owner:'u',key:'1'},b={...a,session:'b',key:'2'}
 const old=t.issue(a),other=t.issue(b),current=t.issue(a)
 assert.equal(t.take(old),null)
 assert.equal(t.take(current).key,'1')
 assert.equal(t.take(current),null)
 assert.equal(t.take(other).key,'2')
 const exp=t.issue(a)
 at=120000
 assert.equal(t.take(exp),null)
 assert.equal(t.take(undefined),null)
})
test('Phím tắt nhận riêng mã tạm trong input, không kèm URL tải, tên video hay cookie',async()=>{
 const token=tickets().issue({session:'a',owner:'u',key:'1'})
 const u=new URL(shortcutURL(token))
 assert.equal(u.protocol,'shortcuts:')
 assert.equal(u.hostname,'run-shortcut')
 assert.deepEqual(Object.fromEntries(u.searchParams),{name:'Shin Su Album',input:'text',text:token})
 assert.throws(()=>shortcutURL('not-a-ticket'))
 const pkg=await readFile(new URL('../mobile/ios/Shin%20Su%20Album.shortcut',import.meta.url))
 assert.equal(pkg.subarray(0,4).toString(),'AEA1')
})
const mp4=new File([new Uint8Array([1,2,3])],'test.mp4',{type:'video/mp4'})
const nav={share:async()=>{},canShare:({files})=>files[0].type==='video/mp4'}
test('Chia sẻ đúng dữ liệu MP4, không chia sẻ đường dẫn web',async()=>{
 const job={id:randomUUID(),result_bytes:'3'}
 const file=await loadMovie(job,new AbortController().signal,async(url,options)=>{
  assert.equal(url,'/api/studio/jobs/'+job.id+'/file')
  assert.equal(options.credentials,'same-origin')
  return new Response(mp4)
 })
 assert.equal(file.type,'video/mp4')
 assert.match(file.name,/\.mp4$/)
 assert.deepEqual(await file.bytes(),await mp4.bytes())
 let data
 const result=await showMovie({...nav,share:async payload=>{data=payload}},file)
 assert.equal(result,'handed')
 assert.deepEqual(Object.keys(data),['files'])
 assert.equal(data.files[0],file)
})
test('Video chưa đủ, phản hồi HTML, phiên hết hạn hoặc đã hủy không được chuyển sang Ảnh',async()=>{
 const job={id:randomUUID(),result_bytes:3500}
 const ac=new AbortController()
 for(const r of [new Response(mp4),new Response('html'),new Response(null,{status:401}),new Response(null,{status:404}),new Response(mp4,{status:206})]){
  await assert.rejects(loadMovie(job,ac.signal,async()=>r))
 }
 ac.abort()
 await assert.rejects(loadMovie(job,ac.signal,async()=>new Response(mp4)),{name:'AbortError'})
})
test('Mạng chậm có thể chạm lại từ tệp đã chuẩn bị, hủy không chuyển sang tải tệp',async()=>{
 let calls=0
 const inactive={...nav,userActivation:{isActive:false},share:async()=>{calls++}}
 assert.equal(await showMovie(inactive,mp4),'ready')
 assert.equal(calls,0)
 assert.equal(await showMovie(inactive,mp4,false),'handed')
 assert.equal(calls,1)
 const problem=name=>({...nav,share:async()=>{throw new DOMException('Error',name)}})
 assert.equal(await showMovie(problem('NotAllowedError'),mp4),'ready')
 assert.equal(await showMovie(problem('NotAllowedError'),mp4,false),'unsupported')
 assert.equal(await showMovie(problem('AbortError'),mp4),'cancel')
 assert.equal(await showMovie({},mp4),'unsupported')
 assert.equal(canShareMP4({...nav,canShare:()=>false}),false)
})
