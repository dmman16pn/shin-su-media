import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdir,rename,rm,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {check,id,first,pool,audit} from '../db.mjs'
import {toolEnv} from './tools.mjs'

// rclone owns the loopback callback, random state and its public OAuth client.
// Never log subprocess output, pass credentials as arguments or expose a token.
export const grantFile=(root,owner)=>join(root,'links',id(owner)+'.conf')
export const linked=(root,owner)=>existsSync(grantFile(root,owner))
export function readGrant(output){
 for(const line of output.trim().split(/\s+/)){
  try{
   const envelope=JSON.parse(Buffer.from(line,'base64url').toString())
   const data=typeof envelope.token==='string'?JSON.parse(envelope.token):envelope.token
   if(data?.access_token&&data.refresh_token)return JSON.stringify(data)
  }catch{}
 }
 throw Error('Incomplete OAuth response')
}
export function googleLink(router,{root,measured,changed,detach}){
 let pending=null
 const failures=new Set()
 const state=owner=>({linked:linked(root,owner),connecting:pending?.owner===owner,linkFailed:failures.has(owner)})
 router.post('/drive/connect',async(req,res)=>{
  const owner=req.me.id
  check(!pending,409,'Đang có phiên liên kết. Hãy hoàn tất hoặc hủy phiên đó.')
  check(!linked(root,owner),409,'Đã liên kết Drive.')
  const args=['authorize','drive',Buffer.from(JSON.stringify({scope:'drive.readonly'})).toString('base64url'),'--auth-no-open-browser','--config','/dev/null']
  const child=spawn('rclone',args,{cwd:root,env:toolEnv,stdio:['ignore','pipe','pipe']})
  const session={owner,child,cancel:false}
  pending=session;failures.delete(owner)
  let out='',err='',sent=false
  const timer=setTimeout(()=>child.kill(),300000)
  const url=await new Promise(resolve=>{
   child.stdout.on('data',d=>{out+=d;if(out.length>65536)child.kill()})
   child.stderr.on('data',d=>{
    err+=d
    const link=err.match(/http:\/\/127\.0\.0\.1:53682\/auth\?state=[\w%=-]+(?=\s)/)
    if(link&&!sent){sent=true;resolve(link[0])}
    if(err.length>65536)child.kill()
   })
   child.on('error',()=>resolve(null))
   child.on('close',async code=>{
    clearTimeout(timer)
    resolve(null)
    const dest=grantFile(root,owner),tmp=dest+'.'+randomUUID()
    try{
     if(session.cancel)return
     if(code!==0)throw Error('No consent')
     const token=readGrant(out)
     await mkdir(join(root,'links'),{recursive:true,mode:0o700})
     await writeFile(tmp,'[source]\ntype = drive\nscope = drive.readonly\ntoken = '+token+'\n',{mode:0o600,flag:'wx'})
     if(!await first('SELECT 1 FROM sessions WHERE owner=$1 AND digest=$2 AND expires>now()',[owner,req.digest]))return
     if(session.cancel)return
     await rename(tmp,dest)
     if(session.cancel){await rm(dest,{force:true});return}
     await measured('measure',()=>audit(pool,owner,owner,'drive-connect'))
    }catch{failures.add(owner)}
    finally{await rm(tmp,{force:true}).catch(()=>{});pending=null;changed()}
   })
  })
  check(url,503,'Chưa mở được đăng nhập. Kiểm tra rclone và cổng 53682 trên máy chủ.')
  res.json({url})
 })
 router.delete('/drive/connect',async(req,res)=>{
  const owner=req.me.id
  if(pending?.owner===owner){pending.cancel=true;pending.child.kill()}
  failures.delete(owner)
  await detach(owner)
  await rm(grantFile(root,owner),{force:true})
  await audit(pool,owner,owner,'drive-disconnect')
  changed();res.json({ok:true})
 })
 function cancel(owner){
  if(pending&&(!owner||owner===pending.owner)){pending.cancel=true;pending.child.kill()}
 }
 return {state,cancel}
}
