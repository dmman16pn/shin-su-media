import {WorkPool,keyed} from './parallel.mjs'
import {randomBytes,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {mkdir,rm,stat,statfs,mkdtemp,rename} from 'node:fs/promises'
import {audit,first,rows,pool,check,id,text,digest,transaction} from '../db.mjs'
import {grantFile,linked,googleLink} from './google-link.mjs'
import {processTool,workerEnv} from './planner.mjs'
import {toolEnv,python,requireVideoTools} from './tools.mjs'
import {requireManager,canManage} from './library.mjs'
import {remember,rulesFor} from './media-lessons.mjs'

export function folderLink(link){
 let u
 try{u=new URL(link)}catch{}
 const bad='Dán link thư mục Google Drive, mỗi dòng một link.'
 check(u?.origin==='https://drive.google.com'&&!u.username&&!u.password,400,bad)
 const folder=u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/)?.[1]||(u.pathname==='/open'?u.searchParams.get('id'):null)
 const key=u.searchParams.get('resourcekey')||''
 check(folder&&/^[\w-]{10,200}$/.test(folder)&&/^[\w-]{0,200}$/.test(key),400,bad)
 return {folder,key}
}
export function inputFiles(entries){
 const unique=new Map()
 for(const f of entries){
  if(f.IsDir||!Number.isSafeInteger(f.Size)||f.Size<1||typeof f.Path!=='string'||!(/\.(mp4|mov|webm|mkv|avi|m4v|ts|flv|mpg|mpeg)$/i.test(f.Path)))continue
  if(/[\x00-\x1f\\]/.test(f.Path)||f.Path.split('/').some(v=>!v||v==='.'||v==='..'))continue
  const hash=f.Hashes?.md5||f.Hashes?.MD5
  const key=digest(hash&&/^[a-f0-9]{32}$/i.test(hash)?hash+'-'+f.Size:JSON.stringify([f.ID||f.Path,f.Size,f.ModTime]))
  unique.set(key,{key,path:f.Path,size:f.Size})
 }
 return [...unique.values()]
}
export const clipPath=(root,key,ext)=>join(root,'clips',id(key)+'.'+ext)
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').replace(/[^a-z0-9 ]/g,' ')
function topic(s){
 for(const [k,re] of [['hang-tet',/\btet\b|gio qua|long den/],['my-pham',/my pham|son moi|serum/],['gia-dung',/gia dung|noi com|bep/],['phu-kien',/phu kien/],['cua-hang',/cua hang/],['an-vat',/an vat|banh keo/],['do-choi',/do choi/]])if(re.test(fold(s)))return k
 return 'khac'
}
export async function clips(root){
 const list=await rows(`SELECT c.id,c.meta,c.fingerprint,array_agg(DISTINCT i.source) AS roots FROM drive_clips c JOIN drive_imports i ON i.fingerprint=c.fingerprint AND i.state='ok' GROUP BY c.id`)
 return list.map(({id:key,meta,roots,fingerprint})=>({...meta,id:key,roots,job:fingerprint,local:clipPath(root,key,'mp4'),uses:0,words:fold([meta.title,meta.about,meta.group].join(' '))}))
}
export async function ingest(root,src,f,signal,download){
 if(await first('SELECT 1 FROM drive_clips WHERE fingerprint=$1',[f.key]))return
 const info=await statfs(root)
 check(f.size<=2147483648&&info.bavail*info.bsize>6*1024**3+f.size*2,422,'Tệp quá lớn hoặc thiếu dung lượng.')
 requireVideoTools()
 const work=await mkdtemp(join(root,'scratch','cut-'))
 const ctx={dir:work,signal}
 const moved=[]
 try{
  await download(ctx)
  check((await stat(join(work,'input'))).size===f.size,409,'Video đã thay đổi.')
  const out=await processTool(python,['-IB',join(import.meta.dirname,'scenes.py')],ctx,{env:workerEnv,capture:true,timeout:3600000})
  const parts=JSON.parse(out)
  check(parts.length>0,422,'Không tìm được cảnh.')
  await mkdir(join(root,'clips'),{recursive:true,mode:0o700})
  await transaction(async c=>{
   for(const [n,p] of parts.entries()){
    signal.throwIfAborted()
    check(/^\d+$/.test(p.file),422,'Cảnh không hợp lệ.')
    const title=f.path.split('/').pop().replace(/\.[^.]+$/,'')+' · '+(n+1)
    const about=[src.name,src.note,f.path,p.ocr].filter(Boolean).join(' · ')
    const {id:key}=await first('INSERT INTO drive_clips(fingerprint,n,meta) VALUES($1,$2,$3) RETURNING id',[f.key,n,{...p,title,about,group:topic(about)}],c)
    for(const ext of ['jpg','mp4']){
     const dst=clipPath(root,key,ext)
     await rename(join(work,p.file+'.'+ext),dst)
     moved.push(dst)
    }
   }
  })
 }catch(e){await Promise.allSettled(moved.map(p=>rm(p,{force:true})));throw e}
 finally{await rm(work,{recursive:true,force:true})}
}
export function sourceRoutes(router,{root,active,changed},measured){
 let timer
 const scans=new WorkPool(),withFile=keyed()
 const scanning=new Map()
 function stop(owner){
  oauth.cancel(owner)
  for(const entry of scanning.values())if(!owner||entry.owner===owner)entry.controller.abort()
 }
 const oauth=googleLink(router,{root,measured,changed,detach:async owner=>{
  stop(owner)
  await pool.query('UPDATE drive_sources SET enabled=false WHERE owner=$1',[owner])
  await Promise.allSettled([...scanning.values()].filter(s=>s.owner===owner).map(s=>s.task))
 }})
 async function scan(src,signal,retry){
  if(!linked(root,src.owner)||signal.aborted)return
  const run=randomUUID()
  const args=['--config',grantFile(root,src.owner),'--drive-root-folder-id',src.folder,'--drive-skip-shortcuts','--drive-skip-gdocs','--retries','2','--low-level-retries','3','--timeout','60s']
  if(src.resource_key)args.push('--drive-resource-key',src.resource_key)
  const command=(ctx,cmd)=>processTool('rclone',[...cmd,...args],ctx,{env:toolEnv,timeout:900000,maxOutput:32_000_000})
  const stats={found:0,done:0,processing:0,clips:0,error:0,queued:0}
  const recent=[],applied=[]
  let learned
  const save=async(failed,final=false)=>{
   const report={stats,recent:recent.slice(-8),applied,run,learned}
   await pool.query('UPDATE drive_sources SET report=$2,failed=$3,scan=CASE WHEN $4 THEN now() ELSE scan END WHERE id=$1',[src.id,report,failed,final])
   if(final)await audit(pool,src.owner,run,'drive-scan',JSON.stringify({root:src.id,stats,applied,failed}))
  }
  try{
   const files=inputFiles(JSON.parse(await command({dir:root,signal},['lsjson','source:','-R','--files-only','--hash-type','MD5'])))
   const known=new Map((await rows('SELECT fingerprint,state FROM drive_imports WHERE source=$1',[src.id])).map(x=>[x.fingerprint,x.state]))
   const scope='drive:'+src.id
   const rules=await rulesFor(src.owner,scope)
   learned=rules[0]?.updated
   stats.found=files.length;stats.queued=files.length
   for(const f of files){
    signal.throwIfAborted()
    stats.queued--
    if(known.get(f.key)==='ok'){stats.done++;continue}
    const hold=rules.find(r=>r.rule.endsWith(f.key))
    if(!retry&&hold){applied.push(hold.id);stats.error++;continue}
    const name=f.path.split('/').pop()
    stats.processing=1
    await save(false)
    let state='ok'
    try{
     await withFile(f.key,signal,()=>ingest(root,src,f,signal,ctx=>command(ctx,['copyto','source:'+f.path,'input','--max-transfer','2G','--cutoff-mode','cautious'])))
     stats.done++
    }catch(e){
     signal.throwIfAborted()
     state='error';stats.error++
     if(known.get(f.key)==='error'&&!hold){
      await measured('drive-learn',async()=>{
       try{
        await transaction(c=>remember(c,src.owner,scope,run,'Tạm bỏ qua video lỗi hai lần ở '+src.name+' · '+name.substring(0,70)+' · '+f.key,f.key))
        learned=new Date()
       }catch{throw Error('Drive learning failed')}
      }).catch(()=>{}) // The incident is counted, continue processing other videos.
     }
    }
    stats.processing=0
    recent.push({name,state:state==='ok'?'xong':'loi'})
    await pool.query('INSERT INTO drive_imports(source,fingerprint,name,state) VALUES($1,$2,$3,$4) ON CONFLICT(source,fingerprint) DO UPDATE SET state=$4,updated=now()',[src.id,f.key,name,state])
   }
   stats.clips=(await first("SELECT count(*)::int AS n FROM drive_clips c JOIN drive_imports i USING(fingerprint) WHERE i.source=$1 AND i.state='ok'",[src.id])).n
   await save(false,true)
  }catch(e){
   if(signal.aborted)return
   await save(true,true);throw e
  }
 }
 function enqueue(src,retry=false){
  if(!src.enabled||src.removed||scanning.has(src.id)||!linked(root,src.owner))return
  const controller=new AbortController()
  const task=scans.run(src.id,controller.signal,()=>measured('drive-scan',()=>scan(src,controller.signal,retry)),()=>{}).finally(()=>{scanning.delete(src.id);active.delete(task);changed()})
  scanning.set(src.id,{owner:src.owner,controller,task});active.add(task);task.catch(()=>{})
 }
 async function tick(){
  const list=await rows("SELECT s.* FROM drive_sources s JOIN members m ON m.id=s.owner WHERE m.enabled AND s.enabled AND NOT s.removed AND (s.scan IS NULL OR s.scan<now()-interval '3 minutes') ORDER BY s.scan NULLS FIRST")
  for(const src of list)enqueue(src)
 }
 async function recover(){
  await measured('drive-scan',tick)
  timer=setInterval(()=>measured('drive-tick',tick).catch(()=>{}),30000)
  timer.unref()
 }
 async function status(me){
  const sources=await rows('SELECT s.*,m.name AS creator FROM drive_sources s JOIN members m ON m.id=s.owner WHERE NOT s.removed ORDER BY s.scan DESC')
  return {...oauth.state(me.id),roots:sources.map(s=>({id:s.id,name:s.name,creator:s.creator,scan:s.scan,canManage:canManage(me,s.owner),mine:me.id===s.owner,enabled:s.enabled,personal:true,
   failed:s.failed,learned:s.report.learned,scanning:scanning.has(s.id),counts:s.report.stats||{},recent:s.report.recent||[],lessons:s.report.applied||[]}))}
 }
 async function update(me,body){
  const {op}=body
  if(op==='add'){
   check(linked(root,me.id),409,'Hãy liên kết Drive trước.')
   const folders=text(body.links,12000).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(folderLink)
   check(folders.length<=50,400,'Tối đa 50 thư mục mỗi lần.')
   const rows=await transaction(async c=>{
    const added=[]
    for(const {folder,key} of folders){
     const name=text(body.name||'Drive · '+folder.slice(-6),100),note=text(body.note||'',600,0)
     const src=await first(`INSERT INTO drive_sources(id,owner,folder,resource_key,name,note) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(owner,folder) DO UPDATE SET enabled=true,removed=false,resource_key=$4,name=$5,note=$6 RETURNING *`,['root-'+randomBytes(10).toString('hex'),me.id,folder,key,name,note],c)
     await audit(c,me.id,null,'drive-add',src.id)
     added.push(src)
    }
    return added
   })
   rows.forEach(r=>enqueue(r))
  }else{
   check(['scan','retry','resume','pause','remove'].includes(op),400,'Chọn lại thao tác.')
   const src=await first('SELECT * FROM drive_sources WHERE id=$1 AND NOT removed',[body.id])
   check(src,404,'Không tìm thấy nguồn.')
   requireManager(me,src.owner)
   if(['pause','remove'].includes(op)){
    scanning.get(src.id)?.controller.abort()
    await pool.query('UPDATE drive_sources SET enabled=false,removed=$2 WHERE id=$1',[src.id,op==='remove'])
   }else{
    check(linked(root,src.owner),409,'Chủ nguồn cần liên kết lại Drive.')
    if(op==='resume'){await pool.query('UPDATE drive_sources SET enabled=true WHERE id=$1',[src.id]);src.enabled=true}
    enqueue(src,op==='retry')
   }
   await audit(pool,me.id,null,'drive-'+op,src.id)
  }
  changed()
 }
 return {recover,status,update,cancel:stop,cancelAll(){clearInterval(timer);stop()}}
}
