// Use the existing admin lesson book. Only queue measurements while the DB or
// first account is unavailable. No credentials, commands, prompt text or paths.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

const advice={
 brand:'Tên ứng dụng đã khóa. Khôi phục tên Shin Su Media trong mã nguồn, chạy npm run check:brand rồi npm run build. Giữ nguyên dữ liệu.',
 codex:'Kiểm tra phiên Codex bằng codex login status. Dùng đúng tài khoản macOS đã đăng nhập, rồi chạy doctor.',
 packages:'Kiểm tra Node, npm và kết nối tới npm registry trước khi cài lại thư viện theo package-lock.json.',
 database:'Kiểm tra đường dẫn SSM_PG_BIN, quyền thư mục riêng và PostgreSQL 16. Giữ nguyên dữ liệu khi sửa lỗi.',
 port:'Kiểm tra cổng 127.0.0.1 đang bận. Dùng SSM_PORT cho một cổng trống rồi chạy lại.',
 video:'Kiểm tra dung lượng máy, Homebrew và mạng trước khi cài công cụ dựng bằng lệnh video.',
 build:'Chạy npm run build để xem lỗi giao diện. Không ghi đè thư mục dữ liệu.',
 server:'Kiểm tra server.log trong thư mục dữ liệu riêng và chạy doctor trước khi mở lại.',
 update:'Chỉ cập nhật nhánh main khi không còn thay đổi chưa lưu và đã sao lưu cơ sở dữ liệu.'
}
export function startRun(dir,command,port) {
 const file=join(dir,'install-runs.json')
 const state=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{queue:[],failures:0}
 const event={id:randomUUID(),at:new Date().toISOString(),command,port,checks:[],applied:[]}
 let db,rules=[]
 const save=()=>{
  writeFileSync(file+'.tmp',JSON.stringify(state,null,2)+'\n',{mode:0o600})
  renameSync(file+'.tmp',file)
 }
 return {
  async load(api){
   db=api
   rules=await api.rows("SELECT l.id,l.rule,l.updated,l.norm FROM lessons l JOIN members m ON l.owner=m.id WHERE m.role='admin' AND l.enabled AND starts_with(l.norm,chr(10)||'local:')")
  },
  check(step){
   event.checks.push(step)
   const found=rules.find(it=>it.norm==='\nlocal:'+step)
   if(found&&!event.applied.includes(found.id)){
    console.log('Áp dụng hướng dẫn đã lưu',found.id,found.updated,found.rule)
    event.applied.push(found.id)
   }
  },
  async finish(ok){
   event.ok=ok;event.finished=new Date().toISOString()
   state.queue.push(event)
   state.last=event
   if(!db){save();return}
   try{
    await db.transaction(async c=>{
     const admin=await db.first("SELECT id FROM members WHERE role='admin' FOR UPDATE",[],c)
     if(!admin)return
     for(const run of state.queue){
      const step=run.checks.at(-1),norm='\nlocal:'+step
      const inserted=await db.first("INSERT INTO audit(id,actor,action,result,created) VALUES($1,$2,'local-setup',$3,$4) ON CONFLICT DO NOTHING RETURNING id",[run.id,admin.id,JSON.stringify(run),run.at],c)
      if(!inserted)continue
      if(!run.ok&&Object.hasOwn(advice,step)){
       const previous=await db.book(admin.id,c)
       if(!previous.some(l=>l.local_rule===norm)){
        if(previous.length>=40){console.warn('Sổ bài học đã đầy. Gộp bài trước khi thêm hướng dẫn cài đặt.')}
        else{
         await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[admin.id,JSON.stringify(previous)])
         await c.query("INSERT INTO lessons(owner,norm,rule) VALUES($1,$2,$3)",[admin.id,norm,advice[step]+' Lượt '+run.id+'.'])
         await c.query('UPDATE members SET learned=now() WHERE id=$1',[admin.id])
        }
       }
      }
      await c.query("INSERT INTO alerts(stage,consecutive,last_error) VALUES('local-setup',$1,CASE WHEN $1=1 THEN now() END) ON CONFLICT(stage) DO UPDATE SET consecutive=CASE WHEN $1=0 THEN 0 ELSE alerts.consecutive+1 END,unseen=alerts.unseen OR ($1=1 AND alerts.consecutive>=1), last_error=CASE WHEN $1=1 THEN now() ELSE alerts.last_error END",[run.ok?0:1])
     }
     return true
    }).then(saved=>{if(saved)state.queue=[]})
    state.failures=0
   }catch(e){
    state.failures++
    console.error('Chưa đồng bộ nhật ký cài đặt. Sẽ thử lại.',e.code||e.name)
    if(state.failures>=2)console.error('CẢNH BÁO quản trị viên • Ghi sổ cài đặt lỗi ít nhất hai lần liên tiếp.')
   }
   save()
   console.log('Lượt',event.id,ok?'đạt':'lỗi',event.checks.join(' → '),'· Đã áp',event.applied.length,'bài')
  }
 }
}
