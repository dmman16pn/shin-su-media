import test from 'node:test'
import assert from 'node:assert/strict'
import {address,platform,publicV4,LIMIT} from '../server/studio/remote.mjs'
import {videoSettings,sections,mediaStep} from '../server/studio/planner.mjs'
import {modelArgs} from '../server/models.mjs'
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

test('only public HTTPS on the standard port and routable pinned addresses',()=>{
 for(const s of ['file:///etc/hosts','ftp://example.org/movie','http://example.com','https://localhost','https://127.1','https://[::1]/','https://a.local','https://0x7f000001','https://someone:pass@host.org/','https://a.org:4510/','https://media.shinsulab.com/'])
  assert.throws(()=>address(s))
 for(const s of ['::1','169.254.169.254','192.0.2.3','198.18.3.4','192.168.0.1','0.0.0.0','10.0.0.1','127.0.0.1','172.31.0.1','224.0.0.1','100.64.0.2','198.51.100.52','203.0.113.1','255.255.255.255'])
  assert.equal(publicV4(s),false,s)
 assert.equal(publicV4('1.1.1.1'),true)
 assert.equal(address('https://example.org/a.mp4?q=abc#t=1').href,'https://example.org/a.mp4?q=abc')
 assert.equal(LIMIT,2147483648)
})
test('platform extraction only uses canonical typed video IDs, never a user-controlled command',()=>{
 assert.equal(platform(address('https://www.tiktok.com/@example/video/1234567890123456789?from=x')),'https://www.tiktok.com/@example/video/1234567890123456789')
 assert.equal(platform(address('https://youtu.be/ABCDEFGHIJK?list=A')),'https://www.youtube.com/watch?v=ABCDEFGHIJK')
 assert.equal(platform(address('https://youtube.com.example.org/watch?v=ABCDEFGHIJK')),null)
 assert.equal(platform(address('https://example.org/clip.mp4')),null)
})
test('studio validates the local model and pins its supported effort',async()=>{
 const read=async()=>({models:[
  {id:'words',images:false,isDefault:true},
  {id:'blocked',images:true,disabled:true},
  {id:'first',images:true},
  {id:'recommended',images:true,isDefault:true,efforts:['medium','high'],defaultEffort:'medium'}
 ]})
 assert.deepEqual(modelArgs(await videoSettings(read,{SSM_LOCAL:'1'})),['--model','recommended','-c','model_reasoning_effort="medium"'])
 assert.deepEqual(modelArgs(await videoSettings(read,{SSM_LOCAL:'1',SSM_VIDEO_MODEL:'first'})),['--model','first'])
 assert.deepEqual(modelArgs(await videoSettings(read,{SSM_LOCAL:'1',SSM_VIDEO_EFFORT:'high'})),['--model','recommended','-c','model_reasoning_effort="high"'])
 await assert.rejects(videoSettings(read,{SSM_LOCAL:'1',SSM_VIDEO_EFFORT:'max'}),{status:409})
 for(const id of ['words','blocked','missing','--help'])await assert.rejects(videoSettings(read,{SSM_LOCAL:'1',SSM_VIDEO_MODEL:id}),{status:503})
 await assert.rejects(videoSettings(async()=>({models:[]}),{}),{status:503})
})
test('internal deployment retains its existing model and effort',async()=>{
 const read=async()=>({models:[{id:'recommended',images:true,isDefault:true},{id:'gpt-6.3-astra',images:true,efforts:['max']}]})
 assert.deepEqual(modelArgs(await videoSettings(read,{})),['--model','gpt-6.3-astra','-c','model_reasoning_effort="max"'])
})
test('studio keeps independent prompt phases',async()=>{
 assert.equal(new Set(sections).size,10)
 const read=f=>readFile(new URL('../server/studio/prompts/'+f+'.txt',import.meta.url),'utf8')
 const [decode,beauty,edit]=await Promise.all(['decode','beauty','edit'].map(read))
 assert.match(decode,/GIAI ĐOẠN 1/)
 assert.match(beauty,/4\/5/)
 assert.match(beauty,/3\.11\. PRODUCT/)
 assert.doesNotMatch(edit+beauty,/GIAI ĐOẠN 1|3\/5/)
 for(const n of [2,4,5,6,7])assert.ok(edit.includes('GIAI ĐOẠN '+n))
})
test('invalid binary fails before any model call',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ssm-test-'))
 try{
  await writeFile(join(dir,'input'),'not a film')
  await assert.rejects(mediaStep({dir,signal:new AbortController().signal},'analyze'),{status:422})
 }finally{await rm(dir,{force:true,recursive:true})}
})
