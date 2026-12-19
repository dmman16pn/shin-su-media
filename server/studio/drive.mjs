import {copyFile} from 'node:fs/promises'
import {installation} from '../local.mjs'
import {clips,clipPath,sourceRoutes} from './sources.mjs'
const storage=join(installation?.root||join(homedir(),'Library','Application Support','Shin Su Media Web'),'studio')
import {homedir} from 'node:os'
import {join} from 'node:path'
import {stat,readFile} from 'node:fs/promises'
import {audit,check,pool,rows,text} from '../db.mjs'
import {processTool} from './planner.mjs'
const data=join(homedir(),'apps/kho-canh-quay/du-lieu')
const thumb=join(homedir(),'Movies/kho-canh-quay/thumbs')
const ownID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const clipID={test:k=>typeof k==='string'&&(/^\d{6}-[a-f0-9]{6}$/.test(k)||ownID.test(k))}
const rootID=/^root-[a-f0-9]{20}$/
const uid=me=>me.role==='admin'?'chu':'media-'+me.id
const fold=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').replace(/[^a-z0-9]+/g,' ').trim()
const read=async f=>JSON.parse(await readFile(join(data,f+'.json'),'utf8'))
const down='Chưa mở được kho cảnh Drive. Vui lòng thử lại.'
async function request(body){
 try{
  const r=await fetch('http://127.0.0.1:4360/drive'+(body?'':'?owner=1'),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})
  const result=await r.json()
  check(r.ok,r.status===403?403:r.status===400?400:502,r.status===400?'Kiểm tra lại link thư mục, quyền và trạng thái nguồn.':down)
  return result
 }catch(e){if(e.known)throw e;check(false,503,down)}
}
export function driveView(d,me){
 return {seconds:d.poll_seconds,busy:d.busy,learned:d.lessons_updated_at,pausedUntil:d.provider_pause_until,
  roots:d.roots.filter(r=>r.uid==='chu'||/^media-[0-9a-f-]{36}$/i.test(r.uid)).map(r=>({id:r.id,name:r.ten?.startsWith('Thư mục ' +r.folder_id)?'Thư mục Drive '+r.id.slice(-5):r.ten,creator:r.nguoi,
   mine:r.uid===uid(me),canManage:r.uid===uid(me)||me.role==='admin',enabled:r.enabled,scanning:r.scanning,counts:r.counts,
   scan:r.last_scan,failed:!!r.error,lessons:r.applied_lessons||[],recent:(r.recent||[]).map(({name,state,provider})=>({name,state,provider}))}))}
}
let cached
export async function catalogue(){
 const added=await clips(storage)
 if(installation)return added
 return [...await legacyCatalogue(),...added]
}
async function legacyCatalogue(){
 try{
  const file=join(data,'muc-luc.json'),s=await stat(file)
  if(cached?.mtime===s.mtimeMs&&Date.now()-cached.at<60000)return cached.all
  const raw=(await read('muc-luc')).doan
  const roots=new Map()
  for(const f of Object.values((await read('drive-nguon')).files)){
   if(!f.superseded_by)roots.set(f.job_id||f.job_key,f.roots||[])
  }
  const all=raw.filter(x=>clipID.test(x.id)&&x.drive&&!x.cho_day&&x.giay>0&&x.dung_luong>0&&
    typeof x.drive==='string'&&!/[\0\\:]/.test(x.drive)&&x.drive.split('/').every(p=>p&&p!=='.'&&p!=='..')&&/\.mp4$/i.test(x.drive))
   .map(x=>({id:x.id,group:x.nganh,title:x.mon,about:x.mo_ta,shot:x.kieu_canh,seconds:x.giay,quality:+x.net||0,
     price:!!x.co_gia,bytes:+x.dung_luong,drive:x.drive,roots:roots.get(x.viec)||[],uses:x.da_dung?.length||0,
     words:fold([x.mon,x.mo_ta,x.thuong_hieu,x.kieu_canh,x.chu_trong_hinh,x.nganh].join(' ')),job:x.viec}))
  cached={mtime:s.mtimeMs,at:Date.now(),all}
  return all
 }catch{check(false,503,down)}
}
export function filters(v={}){
 check(v&&typeof v==='object'&&!Array.isArray(v),400,'Chọn lại nguồn cảnh.')
 const group=text(v.group||'',60,0),root=text(v.root||'',60,0),query=text(v.query||'',180,0)
 check(!root||rootID.test(root),400,'Chọn lại thư mục.')
 const pins=v.pins??[]
 check(Array.isArray(pins)&&pins.length<=40&&pins.every(i=>typeof i==='string'&&clipID.test(i)),400,'Chọn tối đa 40 cảnh.')
 return {group,root,query,pins:[...new Set(pins)]}
}
const common=new Set('la nay va minh mot cung o em thi cho nhu cua ban nhung cac nhe voi co khi khong mot nhat rat day dang di duoc anh'.split(' '))
const tokens=s=>[...new Set(fold(s).split(' ').filter(x=>x.length>1&&!common.has(x)))]
export function rank(clips,filter,script='',used=new Map()){
 const need=fold(filter.query).split(' ').filter(Boolean)
 const words=tokens(script)
 const sources=clips.filter(c=>(!filter.group||filter.group===c.group)&&(!filter.root||c.roots.includes(filter.root)))
 const pins=new Set(filter.pins)
 const ranked=[]
 for(const c of sources){
  const bag=new Set(c.words.split(' '))
  const pin=pins.has(c.id)
  if(c.price||(!pin&&!need.every(t=>bag.has(t)||c.id.includes(t))))continue
  const matches=words.filter(t=>bag.has(t)).length
  const title=fold(c.title).split(' ').filter(t=>words.includes(t)).length
  const score=matches*3+title*5+c.quality+Math.min(5,c.seconds)*.3-1.5*Math.log2(1+c.uses+(used.get(c.id)||0))-c.bytes/1e8
  ranked.push({c,score,pin})
 }
 check(!pins.size||ranked.filter(x=>x.pin).length===pins.size,409,'Cảnh đã chọn đã thay đổi. Hãy chọn lại trong kho.')
 return ranked.sort((a,b)=>Number(b.pin)-Number(a.pin)||b.score-a.score||b.c.id.localeCompare(a.c.id)).map(v=>v.c)
}
export function chooseClips(ranked,f,seconds){
 const pins=new Set(f.pins),seen=new Set(),chosen=[]
 let time=0,bytes=0
 for(const unique of [true,false])for(const c of ranked){
  if(chosen.includes(c)||(!pins.has(c.id)&&unique&&seen.has(c.job)))continue
  if(!pins.has(c.id)&&(chosen.length>=40||time>=seconds*1.65+2||bytes+c.bytes>2*1024**3))continue
  chosen.push(c);seen.add(c.job);time+=c.seconds;bytes+=c.bytes
 }
 check(bytes<=2*1024**3,413,'Các cảnh đã chọn vượt 2 GB. Hãy chọn ít cảnh hơn.')
 check(time>=seconds,422,'Cảnh phù hợp chưa đủ phủ hết âm thanh. Hãy mở rộng từ khóa hoặc chọn thêm nguồn.')
 return chosen
}
export async function footage(ctx,filter,script,seconds,notify){
 const usage=await rows(`SELECT clip,count(*)::int AS n FROM studio_jobs j CROSS JOIN LATERAL jsonb_array_elements_text(j.qa#>'{track,used}') AS clip WHERE j.status='ok' AND j.created>now()-interval '30 days' GROUP BY clip`)
 const clips=chooseClips(rank(await catalogue(),filter,script,new Map(usage.map(x=>[x.clip,x.n]))),filter,seconds)
 let done=0,idx=0
 const list=new Array(clips.length)
 const controller=new AbortController()
 const signal=AbortSignal.any([ctx.signal,controller.signal])
 const worker=async()=>{
  while(idx<clips.length){
   const i=idx++,c=clips[i],name='CANH_'+String(i+1).padStart(3,'0'),file=join(ctx.dir,'source',name+'.mp4')
   signal.throwIfAborted()
   if(c.local)await copyFile(c.local,file)
   else await processTool('/opt/homebrew/bin/rclone',['copyto','gdrive:Kho Cảnh Quay/'+c.drive,file,'--retries','2','--low-level-retries','4','--timeout','60s','--drive-skip-shortcuts'],{dir:ctx.dir,signal},{env:{HOME:homedir(),PATH:'/opt/homebrew/bin:/usr/bin:/bin',LANG:'en_US.UTF-8'},timeout:300000})
   check((await stat(file)).size===c.bytes,502,'Cảnh Drive đã thay đổi. Cần cập nhật kho.')
   list[i]={name,id:c.id,title:c.title,about:c.about,seconds:c.seconds,priority:filter.pins.includes(c.id)}
   await notify(++done,clips.length)
  }
 }
 try{await Promise.all([worker(),worker(),worker()])}
 catch(e){controller.abort();ctx.signal.throwIfAborted();if(e.known)throw e;check(false,502,'Không tải đủ cảnh từ Drive. Kiểm tra kết nối và quyền đọc rồi thử lại.')}
 return list
}
export function driveRoutes(router,measured,options){
 const personal=sourceRoutes(router,options,measured)
 router.get('/drive',async(req,res)=>{
  const [status,all,own]=await measured('drive-read',()=>Promise.all([installation?{roots:[],poll_seconds:180}:request(),catalogue(),personal.status(req.me)]))
  const groupTotals={}
  for(const c of all)groupTotals[c.group]=(groupTotals[c.group]||0)+1
  const legacy=driveView(status,req.me)
  res.json({...legacy,...own,legacy:!installation,roots:[...own.roots,...legacy.roots],total:all.length,groupTotals})
 })
 router.post('/drive',async(req,res)=>{
  const {op}=req.body||{},me=req.me
  if(installation||req.body?.personal===true){
   await measured('drive-write',()=>personal.update(me,req.body||{}))
   return res.json({ok:true})
  }
  const cmd={op,uid:uid(me),owner:me.role==='admin'}
  if(op==='add'){
   const links=text(req.body.links,12000).split(/\r?\n/).map(v=>v.trim()).filter(Boolean)
   check(links.length<=50&&links.every(s=>/^https:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/[\w-]{10,200}\/?|open\?id=[\w-]{10,200})(?:[?&#][^\s]*)?$/.test(s)),400,'Dán link thư mục Google Drive, mỗi dòng một link.')
   Object.assign(cmd,{links,ten:text(req.body.name||'',100,0),ghi_chu:text(req.body.note||'',600,0),nguoi:me.name})
  }else{
   check(['scan','pause','retry','resume','remove'].includes(op)&&rootID.test(req.body.id),400,'Thao tác không hợp lệ.')
   const root=driveView(await request(),me).roots.find(r=>r.id===req.body.id)
   check(root?.canManage,403,'Chỉ người thêm hoặc quản trị viên được thay đổi nguồn này.')
   cmd.id=root.id
  }
  const result=await measured('drive-write',()=>request(cmd))
  await measured('measure',()=>audit(pool,me.id,null,'media-drive-'+op,JSON.stringify(result.ids||[cmd.id])))
  res.json({ok:true})
 })
 router.get('/scenes',async(req,res)=>{
  const f=filters(req.query),start=Number(req.query.start||0)
  check(Number.isInteger(start)&&start>=0,400,'Vị trí không hợp lệ.')
  const all=rank(await measured('drive-read',catalogue),f)
  res.json({total:all.length,items:all.slice(start,start+18).map(({id,title,group,about,seconds,shot})=>({id,title,group,about,seconds,shot}))})
 })
 router.get('/scenes/:id/thumbnail',async(req,res)=>{
  const key=req.params.id
  check(clipID.test(key)&&(await catalogue()).some(c=>c.id===key),404,'Không tìm thấy cảnh.')
  res.type('image/jpeg').sendFile(ownID.test(key)?clipPath(storage,key,'jpg'):join(thumb,key+'.jpg'),{cacheControl:false})
 })
 return personal
}
