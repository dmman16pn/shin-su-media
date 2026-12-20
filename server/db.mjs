import {installation} from './local.mjs'
import {Pool} from 'pg'
import {promisify} from 'node:util'
import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
export const pool=new Pool({...(installation?.database??{database:'shin_su_media',user:'shin_su_media',host:'/tmp',port:5432}),max:8,connectionTimeoutMillis:5000})
pool.on('error',e=>console.error('pg',e.code))
export const rows=async (q,a=[],db=pool)=>(await db.query(q,a)).rows
export const first=async (...args)=>(await rows(...args))[0]
export const schema=async()=>pool.query(await readFile(new URL('schema.sql',import.meta.url),'utf8'))
export function fail(status,message){throw Object.assign(new Error(message),{status,known:true})}
export const check=(ok,status,msg)=>{if(!ok)fail(status,msg)}
export const text=(s,max=100,min=1)=>{
 check(typeof s==='string'&&!s.includes('\0')&&s.trim().length>=min&&s.trim().length<=max,400,'Vui lòng kiểm tra nội dung đã nhập.')
 return s.trim()
}
export const id=s=>{check(typeof s==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s),404,'Không tìm thấy.');return s}
export function phone(s){
 const num=text(s,25).replace(/[\s.-]/g,'').replace(/^\+84/,'0')
 check(/^0[0-9]{9}$/.test(num),400,'Số điện thoại cần có 10 chữ số và bắt đầu bằng số 0.')
 return num
}
export const digest=s=>createHash('sha256').update(s).digest('hex')
const derive=(secret,salt)=>promisify(scrypt)(secret,salt,64,{N:131072,r:8,p:1,maxmem:180*1024*1024})
let deriving=0
async function hash(secret,salt){
 check(deriving<3,429,'Máy đang bận, hãy thử lại sau vài giây.')
 deriving++
 try{return await derive(secret,salt)}finally{deriving--}
}
export async function encode(secret){
 check(typeof secret==='string'&&secret.trim().length>=10&&secret.length<=128,400,'Mật khẩu cần từ 10 đến 128 ký tự.')
 const salt=randomBytes(24).toString('hex')
 return salt+':'+(await hash(secret,salt)).toString('hex')
}
export async function verify(secret,stored){
 const [salt,correct]=(stored||'fallback:'+('0'.repeat(128))).split(':')
 const valid=typeof secret==='string'&&secret.length>0&&secret.length<=128
 const result=await hash(valid?secret:'',salt)
 return timingSafeEqual(Buffer.from(correct,'hex'),result)&&valid&&!!stored
}
export async function transaction(fn){
 const c=await pool.connect()
 try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out}
 catch(err){await c.query('ROLLBACK').catch(()=>{});throw err}
 finally{c.release()}
}
export const audit=(c,actor,target,action,result='ok')=>c.query('INSERT INTO audit(actor,target,action,result) VALUES($1,$2,$3,$4)',[actor,target,action,result])
export const profile='id,name,phone,role,enabled,created,last_login,learned'
// A real video lesson has its own source. Per-device album settings only use
// video_source for provenance and must never cross account boundaries.
const videoLesson="l.video_source IS NOT NULL AND NOT starts_with(l.norm,chr(10)||'album:')"
const lessonQuery=`SELECT l.id,l.rule,coalesce(l.source,l.video_source) AS source,l.enabled,l.updated,l.style_id,
 l.owner,m.name AS creator,(${videoLesson}) AS shared,
 CASE WHEN starts_with(l.norm,chr(10)||'album:') THEN l.norm END AS album_key,
 starts_with(l.norm,chr(10)||'quota:') AS quota_rule,
 CASE WHEN starts_with(l.norm,chr(10)||'local:') THEN l.norm END AS local_rule,
 CASE WHEN NOT starts_with(l.norm,chr(10)||'album:') THEN coalesce(s.name,linked.name,CASE WHEN l.video_source IS NOT NULL THEN j.title||' · mẫu '||left(j.proof->>'referenceHash',8) END) END AS style_name,
 CASE WHEN NOT starts_with(l.norm,chr(10)||'album:') THEN coalesce(s.fingerprint,j.proof->>'referenceHash') END AS sample_hash
 FROM lessons l JOIN members m ON m.id=l.owner
 LEFT JOIN studio_styles s ON s.id=l.style_id
 LEFT JOIN studio_jobs j ON j.id=l.video_source
 LEFT JOIN LATERAL (SELECT name FROM studio_styles WHERE fingerprint=j.proof->>'referenceHash'
   ORDER BY created,id LIMIT 1) linked ON true`
export const book=(owner,c=pool)=>rows(lessonQuery+' WHERE l.owner=$1 ORDER BY l.updated DESC',[owner],c)
export async function lessonShelf(me){
 const list=await rows(lessonQuery+` WHERE l.owner=$1 OR (${videoLesson}) ORDER BY l.updated DESC`,[me.id])
 return list.map(({owner,...row})=>({...row,canManage:owner===me.id||me.role==='admin'&&row.shared}))
}
export async function lessonOwner(c,me,key){
 const found=await first(`SELECT l.owner FROM lessons l WHERE l.id=$1 AND (l.owner=$2 OR ($3 AND ${videoLesson}))`,[key,me.id,me.role==='admin'],c)
 check(found,404,'Không tìm thấy bài học có thể sửa.')
 return found.owner
}
const normalize=t=>t.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g,' ').trim()
export async function studioLessons(fingerprint,c=pool){
 const list=await rows(lessonQuery+` WHERE ${videoLesson} AND l.enabled AND coalesce(s.fingerprint,j.proof->>'referenceHash')=$1
   ORDER BY l.updated DESC,l.id`,[fingerprint],c)
 const seen=new Set(),applied=[]
 for(const {id,rule,enabled,creator,updated,source} of list){
  const norm=normalize(rule)
  if(seen.has(norm))continue
  seen.add(norm)
  applied.push({id,rule,enabled,creator,updated,source})
 }
 return applied
}
export async function saveRule(c,owner,source,value,existing=null,enabled=true,style=null,sampleHash=null){
 const rule=text(value,320)
 await c.query('SELECT id FROM members WHERE id=$1 FOR UPDATE',[owner])
 const previous=await book(owner,c)
 if(existing){
  const found=previous.find(l=>l.id===existing)
  check(found,404,'Không tìm thấy bài học.')
  if(found.local_rule){
   if(enabled&&found.local_rule==='\nlocal:upload:slow')check(/\b(128|256|512|1024)\s*KB\b/i.test(rule),400,'Nhập kích thước 128 KB, 256 KB, 512 KB hoặc 1024 KB.')
   await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(previous)])
   await c.query('UPDATE lessons SET enabled=$1,rule=$2,updated=now() WHERE owner=$3 AND id=$4',[enabled,rule,owner,existing])
   await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
   return
  }
  if(found.album_key||found.quota_rule){
   check(rule===found.rule,400,found.quota_rule?'Chỉnh mức nhắc trong Hạn mức Codex.':'Chỉ bật hoặc tắt cách lưu vào Ảnh.')
   await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(previous)])
   await c.query('UPDATE lessons SET enabled=$1,updated=now() WHERE owner=$2 AND id=$3',[enabled,owner,existing])
   await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
   return
  }
  source=found.source
  style=found.style_id;sampleHash=found.sample_hash
 }
 // Normalized text has no line breaks. Keep each style's namespace distinct from chat.
 if(style&&!sampleHash)sampleHash=(await first('SELECT fingerprint FROM studio_styles WHERE id=$1',[style],c))?.fingerprint
 const video=!!(style||sampleHash)
 const norm=(video?'\n'+(sampleHash||style)+'\n':'')+normalize(rule)
 const dupe=previous.find(l=>!l.local_rule&&!l.album_key&&!l.quota_rule&&l.id!==existing&&(l.sample_hash||null)===(sampleHash||null)&&normalize(l.rule)===normalize(rule))
 check(existing||dupe||previous.length<40,409,'Đã đủ 40 bài. Hãy gộp hoặc sửa bài cũ.')
 await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(previous)])
 if(dupe&&existing&&existing!==dupe.id){
  check(previous.length>=2,409,'Không thể gộp bài.')
  await c.query('DELETE FROM lessons WHERE owner=$1 AND id=$2',[owner,existing])
 }
 if(dupe||existing)await c.query('UPDATE lessons SET rule=$1,norm=$2,source=$3,enabled=$4,updated=now(),video_source=$7,style_id=$8 WHERE id=$5 AND owner=$6',[rule,norm,video?null:source,enabled,dupe?.id||existing,owner,video?source:null,style||dupe?.style_id||null])
 else await c.query('INSERT INTO lessons (owner,source,rule,norm,style_id,video_source) VALUES ($1,$2,$3,$4,$5,$6)',[owner,video?null:source,rule,norm,style,video?source:null])
 await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
}
