import {audit,first,pool,transaction} from '../db.mjs'
import {remember} from './media-lessons.mjs'

const norm='\nlocal:upload:slow'
export async function uploadLesson(owner,measured){
 return measured('upload-read',async()=>{
  const row=await first('SELECT id,rule,updated FROM lessons WHERE owner=$1 AND norm=$2 AND enabled',[owner,norm])
  const kb=row?.rule.match(/\b(128|256|512|1024)\s*KB\b/i)?.[1]
  return kb?{id:row.id,updated:row.updated,bytes:Number(kb)*1024}:null
 }).catch(()=>null)
}
export async function recordUpload(item,outcome,measured){
 const {owner,key,size,slot,written,started,slow,interrupted,lesson}=item
 const info={size,slot,written,version:item.version,parts:item.parts,maxPart:item.maxPart,elapsed:Date.now()-started,checks:item.checks,slow,interrupted,applied:lesson?.id,bytes:lesson?.bytes,outcome}
 // Keep measurement failures separate from the acknowledgement of committed bytes.
 await measured('upload-log',()=>audit(pool,owner,key,'studio-upload',JSON.stringify(info))).catch(()=>{})
 const unstable=interrupted>=2||slow>=2
 if(lesson||!(unstable||(outcome==='complete'&&interrupted>0)))return
 await measured('upload-learn',()=>transaction(async c=>{
  // Concurrent uploads must not replace manual edits or re-enable a disabled rule.
  await c.query('SELECT id FROM members WHERE id=$1 FOR UPDATE',[owner])
  if(await first('SELECT id FROM lessons WHERE owner=$1 AND norm=$2',[owner,norm],c))return
  await remember(c,owner,'upload',key,'Từng gặp đường truyền chậm hoặc bị ngắt. Giới hạn mỗi phần ở 128 KB.','slow')
 })).catch(()=>{})
}
