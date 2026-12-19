import {totalmem,availableParallelism} from 'node:os'

// Independent pools: an edit waiting for its narration must never hold a voice slot.
export const slots=totalmem()>=16*1024**3&&availableParallelism()>=6?2:1
export class WorkPool {
 constructor(limit=slots){
  this.limit=limit
  this.running=new Set()
  this.waiting=[]
 }
 run(item,signal,run,onCancel=()=>signal.throwIfAborted()){
  return new Promise((resolve,reject)=>{
   const settle=fn=>Promise.resolve().then(fn).then(resolve,reject)
   const cancel=()=>{
    const index=this.waiting.indexOf(entry)
    if(index<0)return
    this.waiting.splice(index,1)
    settle(onCancel)
   }
   const entry={item,start:()=>{
    signal.removeEventListener('abort',cancel)
    this.running.add(item)
    const release=()=>{this.running.delete(item);this.pump()}
    Promise.resolve().then(()=>signal.aborted?onCancel():run()).then(
     result=>{release();resolve(result)},err=>{release();reject(err)})
   }}
   if(signal.aborted){settle(onCancel);return}
   signal.addEventListener('abort',cancel,{once:true})
   this.waiting.push(entry)
   this.pump()
  })
 }
 pump(){
  while(this.running.size<this.limit&&this.waiting.length)this.waiting.shift().start()
 }
 position(item){
  return this.waiting.findIndex(x=>x.item===item)+1
 }
 // Project each waiting task onto the first slot expected to be free.
 estimate(item,remaining){
  const times=Array(this.limit).fill(0)
  let i=0
  for(const job of this.running)times[i++]=remaining(job)
  for(const queued of this.waiting){
   const soonest=Math.min(...times)
   if(queued.item===item)return soonest
   times[times.indexOf(soonest)]+=remaining(queued.item)
  }
  return 0
 }
}

// Re-check the persisted result once the previous import of this exact file ends.
export function keyed(){
 const locks=new Map()
 return (key,signal,fn)=>{
  let lock=locks.get(key)
  if(!lock){lock=new WorkPool(1);locks.set(key,lock)}
  return lock.run({},signal,fn).finally(()=>{
   if(!lock.running.size&&!lock.waiting.length&&locks.get(key)===lock)locks.delete(key)
  })
 }
}
