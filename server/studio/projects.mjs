import {lstat,readFile,readdir,realpath} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {timingSafeEqual} from 'node:crypto'
import {check} from '../db.mjs'

// Only the team's production directory is in scope. External accounts have no route here.
const automation=join(homedir(),'apps/shin-su-media/automation')
const projects=join(automation,'projects')
const safe=/^[a-z0-9][a-z0-9_-]{0,100}$/i
async function file(path){
 const st=await lstat(path).catch(()=>null)
 return st?.isFile()&&st.nlink===1?st:null
}
async function json(path){
 const info=await file(path)
 if(info&&info.size<=16*1024*1024)try{return JSON.parse(await readFile(path,'utf8'))}catch{}
}
const exists=path=>lstat(path).then(()=>true,()=>false)
export async function projectInfo(root,name){
 if(!safe.test(name))return null
 const dir=join(root,name)
 if(await realpath(dir).catch(()=>null)!==dir)return null
 const edit=join(dir,'edit.json'),info=await file(edit)
 if(!info)return null
 const recipe=await json(edit)
 const out=await file(join(dir,'out.mp4')),preview=await file(join(dir,'preview.mp4'))
 const remote=await json(join(dir,'drive.json'))
 const link=/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)[\w-]+/.test(remote?.link)?remote.link:null
 const at=Math.max(out?.mtimeMs||0,link?Number(remote.uploadedAt)||0:0)
 const stale=at+.5<info.mtimeMs
 let broken=!recipe||!!recipe.broken||!!(await json(join(dir,'.qc.json')))?.block?.length
 if(await exists(join(dir,'style-apply-error.json'))&&!(await json(join(dir,'style-apply-result.json')))?.ok)broken=true
 if(await exists(join(dir,'script-video-request.json'))){
  // Preserve the renderer's source, recipe, output hash and visual checks.
  try{
   if(!out||!await file(join(dir,'script-video-request.json'))||!await file(join(dir,'script-video-result.json')))broken=true
   else{
    const {inspectFinalization}=await import(pathToFileURL(join(automation,'lib/finalization.mjs')))
    if(inspectFinalization({dir,project:name}).state!=='fresh')broken=true
   }
  }catch{broken=true}
 }
 if(!at||stale||broken)return null
 return {name,duration:Number(recipe.duration)||0,rendered:true,mtime:at,stale:false,broken:false,
  preview:!!preview?.size&&preview.mtimeMs+1000>=info.mtimeMs,local:!!out?.size&&out.mtimeMs+.5>=info.mtimeMs,link}
}
export function projectRoutes(app,router,measured){
 const list=async(req,res)=>{
  const names=await readdir(projects).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const result=[]
  for(const n of names){
   const row=await projectInfo(projects,n)
   if(row&&(row.local||row.link))result.push(row)
  }
  res.json(result.sort((a,b)=>b.mtime-a.mtime))
 }
 const send=async(req,res)=>{
  const {name,asset}=req.params
  const p=await projectInfo(projects,name)
  check(p&&((asset==='preview.mp4'&&p.preview)||(asset==='out.mp4'&&p.local)),404,'Chưa có bản hoàn chỉnh.')
  if(req.query.download==='1')res.attachment(name+'.mp4')
  res.sendFile(join(projects,name,asset),{cacheControl:false,acceptRanges:true})
 }
 router.get('/projects',(req,res)=>measured('channel-read',()=>list(req,res)))
 router.get('/projects/:name/:asset',send)
 if(!app)return
 app.use('/internal/production',async(req,res,next)=>{
  check(req.method==='GET'&&req.socket.remoteAddress==='127.0.0.1'&&req.headers.host==='127.0.0.1:4510'&&
   !Object.keys(req.headers).some(h=>h.startsWith('cf-')||h.startsWith('x-forwarded')||h==='forwarded'||h==='origin'),404,'Không tìm thấy.')
  const token=Buffer.from(req.get('X-Media-Worker')||'')
  const expected=await readFile(join(automation,'.media-internal')).catch(()=>null)
  check(expected?.length===64&&token.length===64&&timingSafeEqual(token,expected),404,'Không tìm thấy.')
  next()
 })
 app.get('/internal/production/projects',list)
 app.get('/internal/production/projects/:name/:asset',send)
}
