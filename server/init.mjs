import {schema,transaction,pool,first,encode,phone,text,audit} from './db.mjs'
import {readFileSync} from 'node:fs'
if(process.env.SSM_INTERNAL!=='1')throw Error('Mở bản cài cá nhân bằng bash scripts/local.sh setup để tạo tài khoản.')
try{
 const [tel,secret]=readFileSync(0,'utf8').replace(/\r/g,'').split('\n')
 await schema()
 const password=await encode(secret)
 await transaction(async c=>{
  const u=await first("INSERT INTO members(name,phone,password_hash,role) VALUES($1,$2,$3,'admin') ON CONFLICT DO NOTHING RETURNING id",['Minh Mẫn',phone(tel),password],c)
  if(!u)throw new Error('Đã tồn tại quản trị viên.')
  await audit(c,u.id,u.id,'init-admin')
 })
 console.log('Đã tạo quản trị viên.')
}finally{await pool.end()}
