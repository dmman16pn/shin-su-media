import {pool,rows,first,check,transaction,audit} from '../db.mjs'
import {assembleMaster,masterKeys,maxDefaultBytes} from '../../shared/master.mjs'
import {factoryMaster} from './request.mjs'

const maxVersions=40
export function validateParts(parts){
 check(parts&&typeof parts==='object'&&!Array.isArray(parts)&&Object.keys(parts).length===masterKeys.length,400,'Cần đủ ba phần của Master prompt.')
 const clean={}
 for(const key of masterKeys){
  const value=parts[key]
  check(typeof value==='string'&&value.trim()&&!value.includes('\0')&&value.isWellFormed(),400,'Mỗi phần cần có nội dung văn bản hợp lệ.')
  clean[key]=value
 }
 for(const mode of ['original','saved'])check(Buffer.byteLength(assembleMaster(clean,mode))<=maxDefaultBytes,413,'Mỗi bản đầy đủ được dài tối đa 96 KB. Nội dung chưa được lưu.')
 return clean
}

export async function seedMaster(){
 const {parts}=await factoryMaster()
 await pool.query('INSERT INTO studio_prompt_versions(version,parts,changed) VALUES (1,$1,$2) ON CONFLICT(version) DO NOTHING',[validateParts(parts),masterKeys])
}
// Captured once, when a render is accepted. A queued job or retry keeps this snapshot.
export async function activeMaster(c=pool){
 const row=await first('SELECT version,parts FROM studio_prompt_versions ORDER BY version DESC LIMIT 1',[],c)
 check(row,503,'Chưa mở được Master prompt mặc định.')
 return row
}
const validVersion=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647
async function readMaster(c,version=null){
 const history=await rows(`WITH scores AS (
   SELECT proof->>'promptVersion' AS revision,count(DISTINCT j.id)::int AS total,
    count(*) FILTER(WHERE r.rating=1)::int AS positive,count(*) FILTER(WHERE r.rating=-1)::int AS negative
   FROM studio_jobs j LEFT JOIN studio_reviews r ON r.job=j.id
   WHERE kind='edit' AND status='ok' AND NOT removed AND proof->>'prompt'='default' AND proof ? 'promptVersion'
   GROUP BY proof->>'promptVersion'
  )
  SELECT p.version,p.created,p.changed,p.restored_from,
   coalesce(s.total,0) AS total,coalesce(s.positive,0) AS positive,coalesce(s.negative,0) AS negative,
   CASE WHEN version=coalesce($1::int,max(version) OVER ()) THEN p.parts END AS parts
  FROM studio_prompt_versions p LEFT JOIN scores s ON s.revision=p.version::text ORDER BY p.version DESC`,[version],c)
 const selected=history.find(v=>v.parts)
 check(selected,404,'Phiên bản này không còn trong lịch sử. Hãy tải lại.')
 return {version:selected.version,parts:selected.parts,current:history[0].version,history:history.map(({parts,...meta})=>meta)}
}
async function saveMaster(req){
 const {version,parts,restore}=req.body||{}
 check(validVersion(version),400,'Thiếu phiên bản đang sửa.')
 check(restore===undefined||validVersion(restore)&&parts===undefined,400,'Hãy chọn lại phiên bản cần khôi phục.')
 return transaction(async c=>{
  // Serialize the single admin's saves across tabs and recheck the authenticated session.
  const admin=await first(`SELECT id FROM members WHERE id=$1 AND role='admin' AND enabled
   AND EXISTS(SELECT 1 FROM sessions WHERE digest=$2 AND owner=$1 AND expires>now()) FOR UPDATE`,[req.me.id,req.digest],c)
  check(admin,403,'Chỉ quản trị viên được sửa Master prompt mặc định.')
  const active=await activeMaster(c)
  check(version===active.version,409,'Đã có phiên bản mới. Hãy sao chép phần vừa sửa trước khi tải lại. Bản đang dùng vẫn được giữ nguyên.')
  const previous=restore===undefined?null:await first('SELECT parts FROM studio_prompt_versions WHERE version=$1',[restore],c)
  check(restore===undefined||previous,404,'Không tìm thấy phiên bản cần khôi phục.')
  const next=validateParts(previous?previous.parts:parts)
  const changed=masterKeys.filter(key=>next[key]!==active.parts[key])
  if(changed.length){
   const saved=await first('INSERT INTO studio_prompt_versions (version,parts,changed,author,restored_from) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [version+1,next,changed,admin.id,restore??null],c)
   // Always retain the factory version and the most recent changes, including the preceding version.
   await c.query('DELETE FROM studio_prompt_versions WHERE version>1 AND version=$1',[version+2-maxVersions])
   await audit(c,admin.id,saved.id,previous?'master-restore':'master-save',JSON.stringify({from:version,to:version+1,changed,restore}))
  }
  return readMaster(c)
 })
}
export function masterRoutes(router,measured){
 const path='/master-prompt'
 router.use(path,(req,res,next)=>{
  res.set('Cache-Control','private, no-store')
  check(req.me?.role==='admin',403,'Chỉ quản trị viên được xem và sửa Master prompt mặc định.')
  next()
 })
 router.get(path,async(req,res)=>{
  const version=req.query.version===undefined?null:Number(req.query.version)
  check(version===null||validVersion(version),400,'Phiên bản không hợp lệ.')
  res.json(await measured('master-read',()=>readMaster(pool,version)))
 })
 router.put(path,async(req,res)=>res.json(await measured('master-save',()=>saveMaster(req))))
}
