import {first,rows,check,id,audit,transaction,pool} from '../db.mjs'

// Mounted behind the authenticated member middleware. Public fields are an
// allow-list: no account details, upload tokens, raw proof or custom prompts.
export const availableMovie="j.id=$1 AND j.kind='edit' AND j.status='ok' AND NOT j.removed"
export const canManage=(me,owner)=>Boolean(me?.id&&owner&&(me.id===owner||me.role==='admin'))
export function requireManager(me,owner){
 check(canManage(me,owner),403,'Chỉ người tạo và quản trị viên được thực hiện thao tác này.')
}
function present({owner,...item},me){
 return {...item,mine:owner===me.id,canManage:canManage(me,owner)}
}
export async function styleFor(key){
 const s=await first('SELECT id,name,dna,fingerprint,version FROM studio_styles WHERE id=$1',[id(key)])
 check(s,404,'Không tìm thấy phong cách.')
 return s
}
export async function library(me,c=pool){
 const [styles,jobs]=await Promise.all([
  rows(`SELECT s.id,s.owner,m.name AS creator,s.name,s.dna,s.created,s.version,s.evidence->'input' AS metrics,
   s.sample_key IS NOT NULL AS has_sample,s.sample_url,
   (SELECT count(*)::int FROM studio_jobs j WHERE j.kind='edit' AND j.status='ok' AND j.style_id=s.id) AS uses
   FROM studio_styles s JOIN members m ON m.id=s.owner ORDER BY s.created DESC,s.id`,[],c),
  rows(`SELECT j.id,j.owner,m.name AS creator,j.kind,j.title,j.style_id,j.created,j.finished,j.status,j.stage,j.beauty,j.protect,
   CASE WHEN j.kind='learn' AND j.status='error' THEN j.proof->>'retryUrl' END AS retry_url,
   j.qa,j.reused,j.result_bytes,j.applied,coalesce(r.rating,0) AS rating,coalesce(r.feedback,'') AS feedback,
   v.positive,v.negative,j.proof->'decodedReference' AS decoded_reference,
   j.proof#>'{timing,enabled}' AS timing_enabled,j.proof#>'{timing,predicted}' AS predicted,
   j.proof#>'{timing,parallel}' AS parallel,j.proof#>'{timing,seconds,queue}' AS queued_seconds,
   j.proof#>'{timing,actual}' AS actual,jsonb_array_length(j.proof#>'{timing,sources}') AS timing_samples
   FROM studio_jobs j JOIN members m ON m.id=j.owner
   LEFT JOIN studio_reviews r ON r.job=j.id AND r.author=$1
   LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE rating=1)::int AS positive,
    count(*) FILTER(WHERE rating=-1)::int AS negative FROM studio_reviews WHERE job=j.id) v ON true
   WHERE NOT j.removed ORDER BY j.created DESC,j.id`,[me.id],c)
 ])
 return {styles:styles.map(s=>present(s,me)),jobs:jobs.map(job=>present({...job,
  retry_url:canManage(me,job.owner)?job.retry_url:null,
  applied:job.applied.map(({id,rule,creator})=>({id,rule,creator}))},me))}
}
// Old libraries can contain duplicates. Keep every ID and guard new names
// inside the database, including when renames race a long-running analysis.
export async function guardName(c,name,except=null){
 await c.query('SELECT pg_advisory_xact_lock(45104301)')
 const taken=await first('SELECT id FROM studio_styles WHERE lower(name)=lower($1) AND id IS DISTINCT FROM $2::uuid',[name,except],c)
 check(!taken,409,'Tên này đã có trong kho chung. Hãy chọn tên khác.')
}
export async function renameStyle(me,key,name){
 return transaction(async c=>{
  const item=await first('SELECT owner,name FROM studio_styles WHERE id=$1 FOR UPDATE',[key],c)
  check(item,404,'Không tìm thấy phong cách.')
  requireManager(me,item.owner)
  if(item.name===name)return
  await guardName(c,name,key)
  await c.query('UPDATE studio_styles SET name=$1 WHERE id=$2',[name,key])
  await audit(c,me.id,key,'studio-rename',JSON.stringify({before:item.name,after:name}))
 })
}
