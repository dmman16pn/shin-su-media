import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {pool,transaction,first,audit,book,digest,check,id} from '../db.mjs'
import {availableMovie} from './library.mjs'

const installer=fileURLToPath(new URL('../../mobile/ios/Shin%20Su%20Album.shortcut',import.meta.url))
const rule='Dùng Phím tắt Shin Su Album để lưu video vào Ảnh trên iPhone này.'
// The ticket belongs to the authenticated viewer, even for someone else's MP4.
export function tickets(now=Date.now){
 const pending=new Map()
 return {
  issue({owner,key,session}){
   const t=now()
   for(const [hash,item] of pending)if(item.expires<=t||item.session===session)pending.delete(hash)
   const ticket=randomBytes(32).toString('hex')
   pending.set(digest(ticket),{owner,key,session,expires:t+120000})
   return ticket
  },
  take(ticket){
   if(!/^[a-f0-9]{64}$/.test(ticket||''))return null
   const hash=digest(ticket),item=pending.get(hash)
   pending.delete(hash)
   return item&&item.expires>now()?item:null
  }
 }
}
const deviceKey=device=>'\nalbum:'+digest(id(device))
const preference=(owner,norm,c=pool)=>first('SELECT id,enabled,updated FROM lessons WHERE owner=$1 AND norm=$2',[owner,norm],c)
async function setPreference(c,owner,key,norm,enabled){
 await c.query('SELECT id FROM members WHERE id=$1 FOR UPDATE',[owner])
 const prev=await book(owner,c),existing=await preference(owner,norm,c)
 check(existing||prev.length<40,409,'Sổ bài học đã đủ 40 bài. Hãy gộp bớt bài cũ.')
 await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(prev)])
 const saved=await first('INSERT INTO lessons(owner,norm,rule,video_source,enabled) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner,norm) DO UPDATE SET video_source=excluded.video_source,enabled=excluded.enabled,updated=now() RETURNING id,enabled,updated',[owner,norm,rule,key,enabled],c)
 await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
 return saved
}
export function albumRoutes(app,router,{measured,pathFor,shortcut=false}){
 const pending=shortcut?tickets():null
 if(shortcut)router.get('/album/shortcut',(req,res)=>{
  res.set('Content-Disposition','attachment; filename="Shin Su Album.shortcut"')
  res.type('application/x-apple-shortcut').sendFile(installer,{cacheControl:false,lastModified:false})
 })
 if(shortcut)router.get('/album/setting',async(req,res)=>{
  const pref=await preference(req.me.id,deviceKey(req.get('X-Shin-Device')))
  res.json({pref:pref||null})
 })
 router.post('/jobs/:id/album',async(req,res)=>{
  const key=id(req.params.id),owner=req.me.id
  const {device,event,mode}=req.body||{}
  check(['shortcut','share'].includes(mode)&&['start','enable','disable','saved','missing','cancel','failed','handed'].includes(event),400,'Thao tác lưu chưa hợp lệ.')
  const direct=mode==='shortcut'
  check(!direct||shortcut,404,'Máy chủ này hỗ trợ lưu video qua bảng chia sẻ.')
  check(direct||!['enable','disable'].includes(event),400,'Hãy chọn lại cách lưu.')
  const norm=deviceKey(device)
  const change=direct&&['enable','disable','saved','missing'].includes(event)
  const pref=await measured(change?'album-learn':'album-measure',()=>transaction(async c=>{
   check(await first('SELECT j.id FROM studio_jobs j WHERE '+availableMovie,[key],c),404,'Không có video này.')
   const current=shortcut?await preference(owner,norm,c):null
   if(direct&&event==='start')check(current?.enabled,409,'Hãy bật lại Phím tắt hoặc dùng bảng chia sẻ.')
   const next=change?await setPreference(c,owner,key,norm,event==='enable'||event==='saved'):current
   await audit(c,owner,key,'album-'+event,mode+(next?.id?' · '+next.id:''))
   return next
  }))
  const ticket=direct&&event==='start'?pending.issue({owner,key,session:req.digest}):undefined
  res.json({pref:pref||null,ticket})
 })
 if(!shortcut)return
 // Sole endpoint without a browser cookie. Require the secret header, consume
 // it before the first await, then re-check session, account and output.
 app.get('/album/video.mp4',async(req,res)=>{
  const pass=req.method==='GET'&&pending.take(req.get('X-Shin-Album'))
  check(pass,404,'Mã lưu đã hết hiệu lực.')
  const {key,owner,session}=pass
  const job=await first('SELECT j.id FROM studio_jobs j JOIN members m ON m.id=$2 JOIN sessions s ON s.owner=m.id WHERE '+availableMovie+' AND m.enabled AND s.digest=$3 AND s.expires>now()',[key,owner,session])
  check(job,404,'Mã lưu đã hết hiệu lực.')
  res.set('Content-Disposition','inline; filename="ShinSu-'+key.substring(0,8)+'.mp4"')
  res.once('finish',()=>{
   if(res.statusCode===200)measured('album-measure',()=>audit(pool,owner,key,'album-transfer','mp4')).catch(()=>{})
  })
  res.type('video/mp4').sendFile(pathFor(key),{acceptRanges:false,cacheControl:false,lastModified:false})
 })
}
