import test from 'node:test'
import assert from 'node:assert/strict'
import {publicUsage,usageReader} from '../server/usage.mjs'
import {durationName,resetTime,untilReset,percent,viewQuota} from '../shared/usage.mjs'
import {reviewVoice} from '../server/studio/kim-my.mjs'

const at=1797905755
const main={usedPercent:65,resetsAt:at,windowDurationMins:10080}
const legacy={rateLimits:{primary:main,secondary:null}}
test('publish only remaining quota and reset, in Vietnam time',()=>{
 const payload={...legacy,account:'secret',rateLimitsByLimitId:{codex:{
  primary:{...main,token:'secret'},planType:'secret',credits:{balance:1234},accountId:'secret',limitName:'private'}}}
 const data=publicUsage(payload,at-100)
 assert.deepEqual(data,{windows:[{group:'Codex',kind:'primary',remaining:35,reset:at,duration:10080}],limited:false})
 assert.deepEqual(publicUsage(legacy,at-100),data)
 assert.equal(durationName(data.windows[0].duration),'Hạn mức tuần')
 assert.equal(durationName(300),'5 giờ')
 assert.equal(resetTime(at,true),'09:15 22/12/2026')
 assert.equal(resetTime(at),'09:15 22/12')
 assert.equal(untilReset(86523),'1 ngày nữa')
 assert.equal(untilReset(59),'Chưa tới 1 phút nữa')
 assert.equal(untilReset(0),'Đang cập nhật')
})
test('weekly and short budgets, most constrained Codex first, ignore obsolete windows',()=>{
 const other={primary:{...main,usedPercent:100},limitName:'Fast'}
 const codex={primary:{...main,windowDurationMins:300,usedPercent:20},secondary:main}
 const data=publicUsage({...legacy,rateLimitsByLimitId:{fast:other,codex},ordinaryUsageAllowed:false},at-50)
 assert.deepEqual(data.windows.map(w=>w.remaining),[35,80,0])
 assert.equal(data.limited,true)
 assert.equal(data.windows[0].kind,'secondary')
 assert.deepEqual(publicUsage({...legacy,rateLimitsByLimitId:{fast:other}},at-100).windows.map(w=>w.group),['Codex','Fast'])
 assert.equal(viewQuota(data,at).main,undefined)
 assert.throws(()=>publicUsage(legacy,at))
 assert.throws(()=>publicUsage({rateLimits:{primary:{usedPercent:null}}},at-100))
 assert.throws(()=>publicUsage(null,0))
})
test('unknown reset is not treated as exhaustion and no unknown percentage becomes 100%',()=>{
 const data=publicUsage({rateLimits:{primary:{usedPercent:0},secondary:{usedPercent:100}}},at)
 assert.deepEqual(data.windows.map(w=>[w.remaining,w.reset]),[[0,null],[100,null]])
 assert.equal(percent(.8),'<1%')
 assert.equal(percent(0),'0%')
 assert.equal(resetTime(null),'Chưa rõ giờ')
 assert.equal(viewQuota({...data,pref:{enabled:true,threshold:10}},at).low,true)
 assert.equal(viewQuota({...data,pref:{enabled:false,threshold:10}},at).low,false)
})
test('deduplicate reads, bound forced refresh, expire at reset even on failure',async()=>{
 let t=at-20,calls=0
 const read=usageReader(async()=>{calls++;return publicUsage(legacy,t)},()=>t)
 const [a,b]=await Promise.all([read('a'),read('b',true)])
 assert.deepEqual(a,b)
 assert.equal(calls,1)
 assert.equal(a.next,20)
 t+=14
 await read('a',true)
 assert.equal(calls,1)
 t++
 assert.equal((await read('a',true)).next,5)
 assert.equal(calls,2)
 t=at
 const reset=await read('b')
 assert.equal(calls,3)
 assert.deepEqual(reset.windows,[])
 assert.equal(reset.stale,true)
 assert.equal(reset.next,30)
})
test('temporary failure shows age, never shows stale values after ten minutes, recovers',async()=>{
 let t=100,fail=true
 const read=usageReader(async()=>{if(fail)throw Error('secret');return publicUsage(legacy,t)},()=>t)
 assert.deepEqual((await read('a')).windows,[])
 fail=false;t+=30
 const good=await read('b')
 assert.equal(good.stale,false)
 fail=true;t+=60
 const stale=await read('a')
 assert.equal(stale.stale,true)
 assert.equal(stale.checked,130)
 assert.equal(stale.windows[0].remaining,35)
 t=730
 assert.deepEqual((await read('a')).windows,[])
 fail=false;t+=30
 assert.equal((await read('b')).stale,false)
})
test('voice review keeps final takes in order and hides private errors and superseded recordings',()=>{
 const result=reviewVoice({nghe_lai:[
  {chia_doi:true,sai:1,nghe:'secret'},{sai:0,nghe:'Lồng đèn'},{sai:.04,nghe:'đẹp nha'},
  {sai:.2,nghe:'(lỗi nghe secret)'}],
  shinsu_web:{gain:0.92,segments:[{line:'Lồng đèn',start:.1},{line:'Đẹp lắm nha',start:1.25},{line:'Hẹn gặp lại',start:3}]}})
 assert.equal(result.attenuated,true)
 assert.equal(result.segments.length,3)
 assert.deepEqual(result.segments.map(s=>s.warning),[false,true,true])
 assert.equal(result.segments[1].start,1.25)
 assert.equal(result.segments[2].heard,null)
 assert.ok(!JSON.stringify(result).includes('secret'))
})
test('old voices remain readable and do not invent timings',()=>{
 const record={nghe_lai:[{sai:0,nghe:'Shin Su'}]}
 const {segments}=reviewVoice(record)
 assert.equal(segments[0].start,null)
 assert.equal(segments[0].line,null)
 assert.equal(segments[0].heard,'Shin Su')
 assert.equal(reviewVoice({...record,shinsu_web:{segments:[{start:2},{}]}}).segments[0].start,null)
 assert.deepEqual(reviewVoice({}).segments,[])
})
