import {randomBytes,timingSafeEqual} from 'node:crypto'
import {readFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {localConfig} from './local.mjs'
import {rows,first,transaction,pool,phone,id,text,digest,encode,verify,profile,check,audit} from './db.mjs'

const failures=new Map()
const allowed=(key,limit,seconds)=>{
 const now=Date.now()
 let item=failures.get(key)
 if(!item||item.deadline<now)failures.set(key,item={deadline:now+seconds*1000,count:0})
 if(failures.size>4000)for(const [k,v] of failures)if(v.deadline<now)failures.delete(k)
 check(++item.count<=limit,429,'Đã thử nhiều lần. Vui lòng chờ vài phút rồi thử lại.')
}
async function startSession(c,user,token){
 await c.query('DELETE FROM sessions WHERE expires<=now()')
 await c.query("INSERT INTO sessions(digest,owner,expires) VALUES($1,$2,now()+interval '12 hours')",[digest(token),user.id])
 await audit(c,user.id,user.id,'login')
 return user
}
export function accounts(api,stop){
 const local=localConfig(process.env)
 const COOKIE=local?'shinsu_local_'+local.port:'__Host-shinsu_media'
 const attrs=(local?'; Path=/api':'; Path=/; Secure')+'; HttpOnly; SameSite=Strict'
 const signIn=(res,me,token)=>res.set('Set-Cookie',COOKIE+'='+token+attrs+'; Max-Age=43200').json(me)

 if(local){
  const path=join(local.root,'setup.token')
  const invalid='Liên kết thiết lập đã hết hiệu lực. Mở lại ứng dụng từ máy cài đặt.'
  api.post('/setup',async(req,res)=>{
   check(req.socket.remoteAddress==='127.0.0.1'&&req.headers.host===local.host,403,invalid)
   const supplied=req.body?.token
   check(typeof supplied==='string'&&/^[a-f0-9]{64}$/.test(supplied),403,invalid)
   const expected=await readFile(path,'utf8').then(s=>s.trim()).catch(e=>{if(e.code==='ENOENT')return '';throw e})
   check(/^[a-f0-9]{64}$/.test(expected)&&timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)),403,invalid)
   const name=text(req.body.name,60),tel=phone(req.body.phone),password=await encode(req.body.password)
   const token=randomBytes(32).toString('hex')
   const me=await transaction(async c=>{
    // The unique one_admin index also protects against concurrent redemption.
    const admin=await first("INSERT INTO members(name,phone,password_hash,role,last_login) VALUES($1,$2,$3,'admin',now()) ON CONFLICT DO NOTHING RETURNING "+profile,[name,tel,password],c)
    check(admin,409,'Đã có quản trị viên. Hãy đăng nhập.')
    await audit(c,admin.id,admin.id,'init-admin')
    return startSession(c,admin,token)
   })
   // A rollback must leave the link usable. Even a stale file cannot create a second admin.
   await unlink(path).catch(e=>{if(e.code!=='ENOENT')console.error('setup cleanup',e.code)})
   signIn(res.status(201),me,token)
  })
 }
 api.post('/login',async(req,res)=>{
  const ip=req.headers['cf-connecting-ip']||req.ip
  allowed('ip:'+ip,25,300)
  const tel=phone(req.body?.phone)
  allowed('phone:'+tel,12,300)
  const record=await first('SELECT id,password_hash,enabled,version FROM members WHERE phone=$1',[tel])
  const ok=await verify(req.body?.password,record?.password_hash)
  if(!ok||!record?.enabled){
   if(record)await audit(pool,record.id,record.id,'login','rejected')
   check(false,401,'Số điện thoại hoặc mật khẩu chưa đúng, hoặc tài khoản đã bị khóa.')
  }
  const token=randomBytes(32).toString('hex')
  const me=await transaction(async c=>{
   const current=await first('UPDATE members SET last_login=now() WHERE id=$1 AND enabled AND version=$2 RETURNING '+profile,[record.id,record.version],c)
   check(current,401,'Hãy thử đăng nhập lại.')
   return startSession(c,current,token)
  })
  failures.delete('phone:'+tel)
  signIn(res,me,token)
 })
 api.use(async(req,res,next)=>{
  const token=(req.headers.cookie||'').split(/; */).find(it=>it.startsWith(COOKIE+'='))?.split('=')[1]
  if(token&&/^[a-f0-9]{64}$/.test(token)){
   req.digest=digest(token)
   req.me=await first('SELECT '+profile+' FROM members WHERE enabled AND id=(SELECT owner FROM sessions WHERE digest=$1 AND expires>now())',[req.digest])
  }
  check(req.me,401,'Vui lòng đăng nhập.')
  next()
 })
 api.get('/me',(req,res)=>res.json(req.me))
 api.post('/logout',async(req,res)=>{
  await pool.query('DELETE FROM sessions WHERE digest=$1',[req.digest])
  res.set('Set-Cookie',COOKIE+'='+attrs+'; Max-Age=0').json({ok:true})
 })
 api.post('/password',async(req,res)=>{
  allowed('change:'+req.me.id,8,300)
  const record=await first('SELECT password_hash,version FROM members WHERE id=$1',[req.me.id])
  check(await verify(req.body?.old,record.password_hash),400,'Mật khẩu hiện tại chưa đúng.')
  const hash=await encode(req.body.password)
  await transaction(async c=>{
   const updated=await first('UPDATE members SET password_hash=$1, version=version+1 WHERE id=$2 AND version=$3 AND enabled RETURNING id',[hash,req.me.id,record.version],c)
   check(updated,401,'Hãy đăng nhập lại.')
   await c.query('DELETE FROM sessions WHERE owner=$1 AND digest<>$2',[req.me.id,req.digest])
   await audit(c,req.me.id,req.me.id,'change-password')
  })
  res.json({ok:true})
 })
 api.use('/staff',(req,res,next)=>{
  check(req.me.role==='admin',403,'Chỉ quản trị viên có quyền quản lý nhân viên.')
  next()
 })
 api.get('/staff',async(req,res)=>res.json(await rows("SELECT "+profile+" FROM members WHERE role='staff' ORDER BY created DESC")))
 api.post('/staff',async(req,res)=>{
  const name=text(req.body?.name,60),tel=phone(req.body.phone),password=await encode(req.body.password)
  const member=await transaction(async c=>{
   const m=await first("INSERT INTO members(name,phone,password_hash,role) VALUES($1,$2,$3,'staff') ON CONFLICT DO NOTHING RETURNING "+profile,[name,tel,password],c)
   check(m,409,'Số điện thoại đã được sử dụng.')
   await audit(c,req.me.id,m.id,'create-staff')
   return m
  })
  res.status(201).json(member)
 })
 api.patch('/staff/:id',async(req,res)=>{
  const target=id(req.params.id)
  const change=req.body?.action
  check(['reset','enable','disable'].includes(change),400,'Thao tác không hợp lệ.')
  const pass=change==='reset'?await encode(req.body.password):null
  const result=await transaction(async c=>{
   const m=await first("UPDATE members SET enabled=COALESCE($1,enabled),password_hash=COALESCE($2,password_hash),version=version+1 WHERE id=$3 AND role='staff' RETURNING "+profile,[pass?null:change==='enable',pass,target],c)
   check(m,404,'Không tìm thấy nhân viên.')
   await c.query('DELETE FROM sessions WHERE owner=$1',[target])
   await audit(c,req.me.id,target,change)
   return m
  })
  stop(target)
  res.json(result)
 })
}
