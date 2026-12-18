import test from 'node:test'
import assert from 'node:assert/strict'
import {publicList,selectSettings,modelArgs,reportedEffort,rejectEffort} from '../server/models.mjs'
import {preference,effortLabel} from '../shared/effort.mjs'

const all=['low','medium','high','xhigh','max','ultra']
const supports=(...ids)=>ids.map(reasoningEffort=>({reasoningEffort}))
const models=publicList([
 {model:'astra',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:supports(...all,'max','persistent','bad')},
 {model:'luna',defaultReasoningEffort:'low',supportedReasoningEfforts:supports('low','max')},
 {model:'custom',defaultReasoningEffort:'bad',supportedReasoningEfforts:[null,{reasoningEffort:'unknown'}]},
 {model:'legacy'}
])
const read=async()=>({models})
const saved={preferred_model:'astra',preferred_effort:'ultra'}
test('catalog offers exactly the supported interactive levels in order, with a validated suggestion',()=>{
 assert.deepEqual(models[0].efforts,all)
 assert.deepEqual(models[0].efforts.map(effortLabel),['Nhẹ','Vừa','Cao','Chuyên sâu','Max','Ultra'])
 assert.deepEqual(models[1].efforts,['low','max'])
 assert.equal(models[1].defaultEffort,'low')
 assert.equal(models[2].defaultEffort,null)
 assert.deepEqual(models[2].efforts,[])
 assert.deepEqual(models[3].efforts,[])
})
test('each explicit level uses a per-run Codex override with the selected model',async()=>{
 for(const effort of all){
  const model=await selectSettings({model:'astra',effort},saved,read)
  assert.deepEqual(modelArgs(model),['--model','astra','-c','model_reasoning_effort="'+effort+'"'])
 }
 assert.deepEqual(modelArgs(await selectSettings({model:'auto',effort:'auto'},saved,read)),[])
 assert.deepEqual(modelArgs(await selectSettings({model:'legacy'},saved,read)),['--model','legacy'])
})
test('existing accounts and older clients keep preferences and never carry an incompatible level to another model',async()=>{
 assert.deepEqual(preference(models,{preferred_model:'astra',preferred_effort:null}),{selected:'astra',effort:'medium'})
 assert.equal((await selectSettings({},saved,read)).effort,'ultra')
 assert.equal((await selectSettings({model:'astra'},saved,read)).effort,'ultra')
 assert.equal((await selectSettings({model:'luna'},saved,read)).effort,'low')
 assert.equal((await selectSettings({model:'auto'},saved,read)).effort,'auto')
 assert.equal((await selectSettings({model:'astra',effort:'low'},saved,read)).effort,'low')
 assert.equal(saved.preferred_effort,'ultra')
})
test('reject invalid, unavailable or stale levels instead of silently lowering or passing untrusted input',async()=>{
 for(const effort of [null,'','','MAX','max ','persistent','x','-c','low"\nother=true',true,['max'],{id:'low'}])
  await assert.rejects(selectSettings({model:'astra',effort},saved,read),{status:400})
 for(const model of ['auto','luna','legacy','custom'])
  await assert.rejects(selectSettings({model,effort:'ultra'},saved,read),{status:409})
 await assert.rejects(selectSettings({},{preferred_model:'luna',preferred_effort:'ultra'},read),{status:409})
 assert.throws(()=>modelArgs({...models[1],effort:'ultra'}))
 assert.throws(()=>modelArgs({...models[0],effort:'--help'}))
})
test('a level refusal differs from quota or model errors, and message text cannot impersonate CLI telemetry',()=>{
 assert.equal(rejectEffort('reasoning.effort value not supported for this model'),true)
 assert.equal(rejectEffort('invalid model_reasoning_effort'),true)
 assert.equal(rejectEffort('model_not_in_accessible_catalog'),false)
 assert.equal(rejectEffort('capacity exceeded'),false)
 assert.equal(reportedEffort({type:'turn.started',reasoning_effort:'low'}),'low')
 assert.equal(reportedEffort({type:'turn.completed',reasoningEffort:'xhigh'}),'xhigh')
 assert.equal(reportedEffort({type:'turn.completed',reasoning_effort:'unknown'}),null)
 assert.equal(reportedEffort({type:'item.completed',reasoning_effort:'ultra'}),null)
})
