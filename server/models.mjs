import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {homedir} from 'node:os'
import {check} from './db.mjs'
import {knownEffort,levels,preference} from '../shared/effort.mjs'

export const cli='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
export const cliEnv={HOME:homedir(),LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin'}
const valid = name=>typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(name)
export function publicList(entries){
 const models=new Map()
 for(const m of entries){
  const id=m?.model??m?.id
  if(!valid(id)||id==='auto'||m.hidden===true||models.has(id))continue
  const name=typeof m.displayName==='string'&&m.displayName.trim()&&m.displayName.length<=100?m.displayName.trim():id
  const supported=new Set(Array.isArray(m.supportedReasoningEfforts)?m.supportedReasoningEfforts.map(e=>e?.reasoningEffort):[])
  const efforts=Object.keys(levels).filter(e=>supported.has(e))
  const defaultEffort=efforts.includes(m.defaultReasoningEffort)?m.defaultReasoningEffort:null
  models.set(id,{id,name,efforts,defaultEffort,isDefault:m.isDefault===true,images:!Array.isArray(m.inputModalities)||m.inputModalities.includes('image')})
 }
 return [...models.values()]
}

// Each short-lived client is read-only. No thread, chat request or reset is opened.
async function readServer(method,handle){
 const proc=spawn(cli,['app-server','--listen','stdio://','--disable','plugins','--disable','apps'],
  {cwd:homedir(),stdio:['pipe','pipe','ignore'],env:cliEnv})
 const kill=()=>{if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL')}
 const timeout=setTimeout(kill,12000)
 proc.once('error',()=>{})
 proc.stdin.on('error',kill)
 const send=payload=>proc.stdin.write(JSON.stringify(payload)+'\n')
 let seq=1
 const request=params=>send({id:++seq,method,...(params?{params}:{})})
 try{
  send({id:seq,method:'initialize',params:{clientInfo:{name:'shin_su_media',title:'Shin Su Media',version:'5.1.0'}}})
  for await(const line of createInterface({input:proc.stdout,crlfDelay:Infinity})){
   let e
   try{e=JSON.parse(line)}catch{continue}
   if(e?.id!==seq||e.method)continue
   if(e.error||!e.result)break
   if(seq===1){
    send({method:'initialized'})
    request(method==='model/list'?{includeHidden:false,limit:50}:null)
    continue
   }
   const value=handle(e.result,request)
   if(value!==undefined)return value
  }
  throw Error('Codex unavailable')
 }finally{
  clearTimeout(timeout)
  proc.stdin.end()
  if(proc.exitCode===null)proc.kill('SIGTERM')
  setTimeout(kill,1300).unref()
 }
}

export const readLimits=()=>readServer('account/rateLimits/read',data=>data)
export function discover(){
 const pending=new Set(),entries=[]
 return readServer('model/list',(page,next)=>{
  if(!Array.isArray(page.data))throw Error('Model catalog unavailable')
  entries.push(...page.data)
  if(!page.nextCursor){
   const parsed=publicList(entries)
   if(!parsed.length)throw Error('Empty model catalog')
   return parsed
  }
  if(pending.has(page.nextCursor))throw Error('Repeated cursor')
  pending.add(page.nextCursor)
  next({includeHidden:false,limit:50,cursor:page.nextCursor})
 })
}

const blocked=new Map()
export function unavailable(model){
 if(valid(model)&&model!=='auto')blocked.set(model,Date.now()+10*60_000)
}
export function catalogReader(load,clock=Date.now){
 let current=[],retryAt=0,lastGood=0,inFlight=null,stale=false
 return async function read(){
  if(clock()>=retryAt){
   if(!inFlight)inFlight=Promise.resolve().then(load).then(list=>{
    current=list;lastGood=clock();retryAt=lastGood+600000;stale=false
   }).catch(()=>{
    stale=true;retryAt=clock()+30000
    if(clock()-lastGood>=3600000)current=[]
   }).finally(()=>{inFlight=null})
   await inFlight
  }
  return {models:current.map(m=>({...m,disabled:(blocked.get(m.id)??0)>clock()})),stale}
 }
}
export const catalog=catalogReader(discover)
export async function selectModel(value,read=catalog){
 if(value==='auto')return {id:'auto',name:'Mặc định Codex',images:true}
 check(valid(value),400,'Model không hợp lệ. Vui lòng chọn trong danh sách.')
 const {models}=await read()
 check(models.length,503,'Chưa lấy được danh sách model. Hãy thử lại hoặc chọn Mặc định Codex.')
 const selected=models.find(m=>m.id===value)
 check(selected&&!selected.disabled,409,'Model này hiện không dùng được. Vui lòng chọn lại model.')
 return selected
}
function validateEffort(model,effort){
 check(effort==='auto'||knownEffort(effort),400,'Mức độ suy luận không hợp lệ.')
 check(effort==='auto'?!model.defaultEffort:model.id!=='auto'&&model.efforts?.includes(effort),
  409,'Model này không hỗ trợ mức suy luận đã chọn. Hãy chọn lại mức độ.')
}
export async function selectSettings(input,saved={},read=catalog){
 const id=input.model===undefined?saved.preferred_model:input.model
 const model=await selectModel(id,read)
 // 2.0 omitted both fields, 2.1 omitted effort. Never copy a level to a different model.
 const effort=input.effort!==undefined?input.effort:
  id===saved.preferred_model?preference([model],saved).effort:model.defaultEffort??'auto'
 validateEffort(model,effort)
 return {...model,effort}
}
export function modelArgs(model){
 if(!model)return []
 check(valid(model.id),400,'Model không hợp lệ.')
 const args=model.id==='auto'?[]:['--model',model.id]
 if(model.effort!==undefined){
  validateEffort(model,model.effort)
  if(model.effort!=='auto')args.push('-c','model_reasoning_effort='+JSON.stringify(model.effort))
 }
 return args
}
export function reportedEffort(event){
 if(!['turn.started','turn.completed','thread.started'].includes(event.type))return null
 const level=event.reasoning_effort??event.reasoningEffort
 return knownEffort(level)?level:null
}
export function rejectEffort(text){
 return /reasoning[._ ]?effort|unsupported_effort/i.test(text)&&/unsupported|not supported|invalid|not available|not allowed/i.test(text)
}
export function reportedModel(event){
 const name=event.type==='model.rerouted'?event.to_model:
  ['turn.started','turn.completed','thread.started'].includes(event.type)?event.model:null
 return valid(name)?name:null
}
export function rejectModel(text){
 return /model_not_found|model_not_in_accessible_catalog|unsupported_model|model (is )?not supported|does not have access to (?:the )?model/i.test(text)
}
