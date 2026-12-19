import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {extractTikTok,playbackHeaders} from '../server/studio/tiktok.mjs'
import {platform,address} from '../server/studio/remote.mjs'
import {JobProgress} from '../server/studio/progress.mjs'

const id='1234567890123456789'
const page=platform(address('https://www.tiktok.com/@sample.shop/video/'+id+'?tracking=ignore'))
const media=new URL('https://v19-webapp-prime.tiktok.com/video/sample.mp4')
const row=(name,value,domain='.tiktok.com',expires='0')=>[domain,'TRUE','/','TRUE',expires,name,value].join('\t')
const jar=[row('ttwid','guest'),row('unrelated','ignored'),row('tt_chain_token','other','other.test'),
 '#HttpOnly_'+row('tt_chain_token','playback'),row('ttwid','expired','.tiktok.com','1')].join('\n')

test('Public TikTok playback carries only the temporary playback pair, scoped per hop',()=>{
 const session={jar,agent:'Example/1.0'}
 const headers=playbackHeaders(media,session)
 assert.deepEqual(headers,{Referer:'https://www.tiktok.com/','User-Agent':'Example/1.0',Cookie:'ttwid=guest; tt_chain_token=playback'})
 for(const target of ['https://example.org/','https://not-tiktok.com/','https://tiktok.com.example.org/','http://cdn.tiktok.com/','https://cdn.tiktok.com:8080/'])
  assert.deepEqual(playbackHeaders(new URL(target),session),{})
 assert.deepEqual(playbackHeaders(media),{})
 assert.deepEqual(playbackHeaders(media,{jar:row('ttwid','bad;token=x'),agent:'x\r\ny'}),{Referer:'https://www.tiktok.com/'})
})
test('Fresh guest state is isolated and cleaned on success, failure, ID mismatch and cancellation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ssm-guest-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const controller=new AbortController()
 const ctx={dir,signal:controller.signal}
 const homes=new Set()
 const run=mode=>extractTikTok(page,ctx,async (args,home)=>{
  homes.add(home)
  const file=args[args.indexOf('--cookies')+1]
  assert.equal(file,join(home,'playback.txt'))
  await writeFile(file,jar)
  if(mode==='error')throw Error('private link')
  if(mode==='stop'){controller.abort();throw Error('interrupted')}
  return JSON.stringify({id:mode==='wrong'?'000':id,url:media.href,http_headers:{'User-Agent':'Web',Cookie:'unrelated'}})
 })
 const [a,b]=await Promise.all([run(),run()])
 assert.equal(a.url,media.href)
 assert.equal(b.agent,'Web')
 assert.equal(homes.size,2)
 assert.equal(playbackHeaders(media,a).Cookie,'ttwid=guest; tt_chain_token=playback')
 for(const mode of ['error','wrong'])await assert.rejects(run(mode),e=>e.status===422&&!e.message.includes('private'))
 await assert.rejects(run('stop'),{name:'AbortError'})
 assert.deepEqual(await readdir(dir),[])
})
test('TikTok ETA only reuses enabled TikTok fetch measurements',()=>{
 let time=0
 const first=new JobProgress('learn',true,[],()=>time)
 first.enter('fetch');first.setTikTok()
 time=4;first.enter('hash')
 const timing=first.record()
 assert.equal(timing.seconds.fetch,4)
 const history=[{id:'a',timing},{id:'b',timing:{...timing,enabled:false}},{id:'c',timing:{...timing,provider:undefined}}]
 const next=new JobProgress('learn',true,history,()=>time)
 assert.deepEqual(next.used,[])
 next.setTikTok()
 assert.ok(next.budget.fetch<first.budget.fetch)
 assert.deepEqual(next.record().sources,['a'])
 assert.ok(!JSON.stringify(timing).includes('https'))
})
