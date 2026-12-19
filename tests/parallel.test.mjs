import test from 'node:test'
import assert from 'node:assert/strict'
import {WorkPool,keyed} from '../server/studio/parallel.mjs'
import {currentProgress,JobProgress} from '../server/studio/progress.mjs'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
function deferred(){
 let resolve
 const promise=new Promise(r=>{resolve=r})
 return {resolve,promise}
}
test('independent edit, learn and narration slots overlap even for the same account',async()=>{
 const gates=[new WorkPool(2),new WorkPool(2),new WorkPool(2)]
 const started=[],hold=deferred()
 const results=gates.flatMap((pool,i)=>[0,1,2].map(n=>pool.run({owner:'one',n},new AbortController().signal,async()=>{
  started.push([i,n]);await hold.promise
 })))
 await tick()
 assert.equal(started.length,6)
 for(const pool of gates){assert.equal(pool.running.size,2);assert.equal(pool.waiting.length,1)}
 hold.resolve()
 await Promise.all(results)
 assert.equal(started.length,9)
 assert.ok(gates.every(g=>!g.running.size&&!g.waiting.length))
})
test('cancel by job, estimate the earliest available slot, recover from a failed sibling',async()=>{
 const pool=new WorkPool(2)
 const jobs=Array.from({length:5},(_,i)=>({kind:'edit',tracker:new JobProgress('edit'),ctrl:new AbortController(),gate:deferred(),i}))
 const starts=[]
 const results=jobs.map(j=>pool.run(j,j.ctrl.signal,async()=>{
  starts.push(j.i)
  await j.gate.promise
  if(j.i===1)throw Error('failed')
  return j.i
 },()=>-1))
 await tick()
 assert.equal(currentProgress(jobs[2],pool).position,1)
 assert.equal(pool.estimate(jobs[3],j=>[10,6,2][j.i]),8)
 jobs[2].ctrl.abort()
 assert.equal(await results[2],-1)
 assert.equal(pool.position(jobs[3]),1)
 assert.deepEqual(starts,[0,1])
 jobs[1].gate.resolve()
 await assert.rejects(results[1],/failed/)
 assert.deepEqual(starts,[0,1,3])
 jobs.forEach(j=>j.gate.resolve())
 assert.deepEqual(await Promise.all([results[0],results[3],results[4]]),[0,3,4])
})
test('only identical fingerprints wait for one another; a stopped follower never starts',async()=>{
 const enter=keyed(),first=deferred(),events=[],ctrl=new AbortController()
 const run=(name,key,signal=new AbortController().signal)=>enter(key,signal,async()=>{
  events.push(name)
  if(name==='a')await first.promise
 })
 const a=run('a','same'),b=run('b','same',ctrl.signal),c=run('c','other'),d=run('d','same')
 await c
 ctrl.abort()
 await assert.rejects(b,{name:'AbortError'})
 assert.deepEqual(events,['a','c'])
 first.resolve()
 await Promise.all([a,d])
 assert.deepEqual(events,['a','c','d'])
})
