import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogReader,publicList,selectModel,modelArgs,reportedModel,rejectModel,unavailable} from '../server/models.mjs'

const entries=publicList([
 {model:'gpt-example',displayName:'GPT Example',isDefault:true,inputModalities:['text']},
 {model:'same-slug',displayName:'Image'},
 {model:'gpt-example'},{model:'hidden',hidden:true},{model:'--help'},{model:'../bad'},{id:'auto'}
])
const read=async()=>({models:entries})
test('list removes hidden/duplicate entries and exposes picker fields only',()=>{
 assert.deepEqual(entries.map(m=>m.id),['gpt-example','same-slug'])
 assert.equal(entries[0].images,false)
 assert.equal(entries[1].images,true)
})
test('model selection uses separate CLI arguments, default keeps old behavior',async()=>{
 assert.deepEqual(modelArgs(await selectModel('gpt-example',read)),['--model','gpt-example'])
 assert.deepEqual(modelArgs(await selectModel('auto',async()=>{throw Error()})),[])
 for(const input of ['other','hidden','','--model','a b',null,['gpt-example'],{id:'gpt-example'}])
  await assert.rejects(selectModel(input,read))
 await assert.rejects(selectModel('gpt-example',async()=>({models:[{...entries[0],disabled:true}]})))
})
test('catalog request is shared, refresh on expiry, stale data expires',async()=>{
 let now=0,count=0
 const read=catalogReader(async()=>{if(++count>1)throw Error();return entries},()=>now)
 await Promise.all([read(),read(),read()])
 assert.equal(count,1)
 now=610000
 assert.equal((await read()).stale,true)
 assert.equal((await read()).models.length,2)
 now=3600001
 assert.equal((await read()).models.length,0)
 assert.equal(count,3)
})
test('explicit model rejection suppresses retry, quota errors do not',async()=>{
 assert(rejectModel('model_not_in_accessible_catalog'))
 assert(!rejectModel('capacity limit'))
 const read=catalogReader(async()=>entries)
 unavailable('same-slug')
 assert.equal((await read()).models[1].disabled,true)
 assert.equal((await read()).models[0].disabled,false)
})
test('only CLI metadata can report the resolved model',()=>{
 assert.equal(reportedModel({type:'turn.started',model:'gpt-example'}),'gpt-example')
 assert.equal(reportedModel({type:'model.rerouted',to_model:'next'}),'next')
 assert.equal(reportedModel({type:'item.completed',model:'fake'}),null)
})
