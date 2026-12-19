import {APP_NAME} from '../shared/brand.mjs'
import React,{useState,useEffect,useRef} from 'react'
import {Phone,LockKeyhole,Eye,EyeOff,ArrowRight,UserRound,UserPlus,Plus,KeyRound,Lock,LockOpen,ShieldCheck,Check,LogOut,X,ArrowLeft,Search,UserRoundCheck} from 'lucide-react'
export async function api(path,method='GET',body,silent=false){
 const form=body instanceof FormData
 let r
 try{
  r=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'X-Shin-Su':'media',...(!form&&body?{'Content-Type':'application/json'}:{})},body:form?body:body?JSON.stringify(body):undefined})
 }catch{throw Error('Mất kết nối. Vui lòng kiểm tra mạng.')}
 const data=await r.json().catch(()=>null)
 if(!r.ok||!data){
  if(!silent&&r.status===401&&path!=='/login')window.dispatchEvent(new Event('signed-out'))
  throw Error(data?.message||'Chưa kết nối được máy chủ. Hãy thử lại.')
 }
 return data
}
export const time=iso=>iso?new Date(iso).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'}):'Chưa đăng nhập'
export function Brand(){return <div className="brand"><img src="/logo.svg" alt=""/>{APP_NAME}</div>}
export function Modal({title,close,children,wide=false}){
 const ref=useRef(null)
 useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[])
 return <dialog ref={ref} className={wide?'wide':''} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><section className="modalContent"><div className="modalHead"><h2>{title}</h2><button className="icon" onClick={close} aria-label="Đóng"><X/></button></div>{children}</section></dialog>
}
export function Password({label='Mật khẩu',field='password',fresh=false}){
 const [visible,set]=useState(false)
 return <label className="field">{label}<span className="box"><LockKeyhole/><input type={visible?'text':'password'} name={field} required minLength={fresh?10:1} maxLength={128} autoComplete={fresh?'new-password':'current-password'} placeholder={fresh?'Ít nhất 10 ký tự':'Nhập mật khẩu'}/><button type="button" aria-label={visible?'Ẩn mật khẩu':'Hiện mật khẩu'} onClick={()=>set(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span></label>
}
function Tel({login=false}){return <label className="field">Số điện thoại<span className="box"><Phone/><input name="phone" type="tel" inputMode="tel" maxLength={20} autoComplete={login?'username':'off'} required placeholder="Nhập số điện thoại"/></span></label>}
export function Login({onLogin,notice,setupToken}){
 const setup=!!setupToken
 const [error,set]=useState(notice),[busy,setBusy]=useState(false)
 async function submit(e){
  e.preventDefault()
  const data=Object.fromEntries(new FormData(e.currentTarget))
  if(setup){
   if(data.password!==data.confirm)return set('Hai mật khẩu chưa trùng khớp.')
   delete data.confirm
   data.token=setupToken
  }
  setBusy(true);set('')
  try{const member=await api(setup?'/setup':'/login','POST',data);onLogin(member);try{localStorage.setItem('auth-updated',Date.now())}catch{}}catch(e){set(e.message)}finally{setBusy(false)}
 }
 return <main className={setup?'login setup':'login'}>
  <div className="loginScene"><Brand/><div className="hello"><h1>{setup?<>Xin <span>chào!</span></>:<>Chào mừng <span>trở lại!</span></>}</h1><p>Cùng Codex biến ý tưởng thành hiện thực.</p></div></div>
  <div className="loginPane"><form className="loginCard" onSubmit={submit}>
   <div className="loginTitle"><span className="loginBadge"><ShieldCheck/></span><h1>{setup?'Thiết lập ban đầu':'Đăng nhập'}</h1></div>
   <p className="lead">{setup?'Tạo quản trị viên cho máy này.':'Dùng tài khoản '+APP_NAME+' của bạn.'}</p>
   {setup&&<label className="field">Họ và tên<span className="box"><UserRound/><input name="name" placeholder="Nhập tên của bạn" maxLength={60} autoComplete="name" required/></span></label>}
   <Tel login/><Password fresh={setup}/>
   {setup&&<Password fresh field="confirm" label="Nhập lại mật khẩu"/>}
   {error&&<p className="error" role="alert">{error}</p>}
   <button className="primary full" disabled={busy}>{setup?(busy?'Đang tạo…':'Tạo quản trị viên'):(busy?'Đang đăng nhập…':'Đăng nhập')} <ArrowRight/></button>
   <small>{setup?'Đặt mật khẩu riêng cho ứng dụng. Codex dùng phiên đăng nhập trên máy.':'Chưa có tài khoản? Liên hệ quản trị viên để được cấp quyền.'}</small>
  </form></div>
 </main>
}
export function Staff({close}){
 const [list,setList]=useState([]),[action,setAction]=useState(null),[error,setError]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[term,setTerm]=useState(''),[loaded,setLoaded]=useState(false)
 const load=()=>api('/staff').then(data=>{setList(data);setLoaded(true)}).catch(e=>setError(e.message))
 useEffect(()=>{load()},[])
 function change(next){setAction(next);setError('');setMsg('')}
 async function submit(e){
  e.preventDefault()
  if(busy)return
  setBusy(true);setError('')
  try{
   const fields=Object.fromEntries(new FormData(e.currentTarget))
   if(action.type==='create')await api('/staff','POST',fields)
   else await api('/staff/'+action.id,'PATCH',{...fields,action:action.type})
   change(null);setTerm('');setMsg({create:'Đã tạo tài khoản nhân viên.',disable:'Đã khóa tài khoản và đăng xuất mọi thiết bị.',enable:'Đã mở khóa tài khoản.',reset:'Đã thay mật khẩu và đăng xuất mọi thiết bị.'}[action.type])
   await load()
  }catch(err){setError(err.message)}finally{setBusy(false)}
 }
 const filtered=list.filter(m=>(m.name+' '+m.phone).toLowerCase().includes(term.trim().toLowerCase()))
 return <Modal title="Quản lý nhân viên" close={close} wide>
 {action?<form onSubmit={submit}>
  <button type="button" className="textBtn" onClick={()=>change(null)}><ArrowLeft/>Danh sách nhân viên</button>
  <h3>{{create:'Tạo tài khoản nhân viên',reset:'Đặt lại mật khẩu',disable:'Khóa tài khoản?',enable:'Mở khóa tài khoản?'}[action.type]}</h3>
  {action.type==='create'?<>
   <label className="field">Họ và tên<span className="box"><UserRound/><input name="name" placeholder="Nhập họ tên nhân viên" maxLength={60} autoComplete="off" required/></span></label><Tel/>
  </>:<p>{action.name} · {action.phone}</p>}
  {['create','reset'].includes(action.type)&&<Password fresh label={action.type==='create'?'Mật khẩu đăng nhập':'Mật khẩu mới'}/>}
  <p className="note">{{create:'Nhân viên có lịch sử, tệp và sổ bài học riêng. Hãy chuyển mật khẩu cho nhân viên qua kênh riêng.',reset:'Mọi phiên đang đăng nhập của nhân viên sẽ hết hiệu lực.',disable:'Nhân viên sẽ bị đăng xuất và tác vụ đang chạy sẽ dừng. Lịch sử vẫn được giữ.',enable:'Nhân viên sẽ đăng nhập lại được bằng mật khẩu hiện tại.'}[action.type]}</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <button className="primary full" disabled={busy}><Check/>{busy?'Đang lưu…':{create:'Tạo tài khoản',reset:'Đặt lại mật khẩu',disable:'Khóa tài khoản',enable:'Mở khóa'}[action.type]}</button>
 </form>:<>
  <div className="between staffTop"><p>{list.length} nhân viên</p><button className="primary" onClick={()=>change({type:'create'})}><UserPlus/>Thêm nhân viên</button></div>
  {list.length>0&&<label className="box"><Search/><input aria-label="Tìm nhân viên" value={term} onChange={e=>setTerm(e.target.value)} placeholder="Tìm tên hoặc số điện thoại"/></label>}
  {msg&&<p role="status" className="success">{msg}</p>}
  {error&&<p role="alert" className="error">{error}</p>}
  {!loaded&&!error&&<p>Đang tải…</p>}
  {loaded&&!filtered.length&&<div className="empty"><UserRoundCheck/><h3>{term?'Không tìm thấy nhân viên':'Chưa có nhân viên'}</h3><p>{term?'Hãy thử từ khóa khác.':'Bấm “Thêm nhân viên” để cấp tài khoản đầu tiên.'}</p></div>}
  {filtered.map(m=><article className="staffRow" key={m.id}>
   <div className="between"><b>{m.name}</b><small className={m.enabled?'green':'muted'}>{m.enabled?'Đang hoạt động':'Đã khóa'}</small></div>
   <p>{m.phone}</p><small>{m.last_login?'Đăng nhập lần cuối '+time(m.last_login):'Chưa đăng nhập'}</small>
   <div className="bar"><button onClick={()=>change({...m,type:'reset'})}><KeyRound/>Đặt lại mật khẩu</button><button onClick={()=>change({...m,type:m.enabled?'disable':'enable'})}>{m.enabled?<><Lock/>Khóa</>:<><LockOpen/>Mở khóa</>}</button></div>
  </article>)}
 </>}
 </Modal>
}
export function Settings({me,close,logout,readonly,setRead}){
 const [edit,setEdit]=useState(false),[busy,busySet]=useState(false),[notice,setNotice]=useState('')
 async function reset(e){
  e.preventDefault();busySet(true);setNotice('')
  try{await api('/password','POST',Object.fromEntries(new FormData(e.currentTarget)));setEdit(false);setNotice('Đã đổi mật khẩu.') }catch(e){setNotice(e.message)}finally{busySet(false)}
 }
 return <Modal title="Cài đặt" close={close}>
 <h3>{me.name}</h3><p>{me.phone} · {me.role==='admin'?'Quản trị viên':'Nhân viên'}</p>
 {edit?<form onSubmit={reset}>
 <Password field="old" label="Mật khẩu hiện tại"/><Password label="Mật khẩu mới" fresh/>
 <p className="note">Các thiết bị khác sẽ phải đăng nhập lại.</p>
 {notice&&<p className="error">{notice}</p>}
 <div className="between"><button type="button" className="textBtn" onClick={()=>{setEdit(false);setNotice('')}}>Hủy</button><button className="primary" disabled={busy}>Lưu mật khẩu</button></div>
 </form>:<>
 <div className="stack">
 <button className="row" onClick={()=>{setEdit(true);setNotice('')}}><KeyRound/>Đổi mật khẩu</button>
 {notice&&<p className="success">{notice}</p>}
 <label className="toggle"><input type="checkbox" checked={readonly} onChange={e=>setRead(e.target.checked)}/>Chỉ đọc cho cuộc trò chuyện mới</label>
 <p className="note">{me.role==='admin'?'Codex chỉ thao tác trong vùng tệp riêng của cuộc trò chuyện.':'Nhân viên có thể chat, gửi ảnh, đọc và tạo tệp văn bản. Không có quyền chạy lệnh hệ thống.'}</p>
 <button className="row danger" onClick={logout}><LogOut/>Đăng xuất</button></div></>}
 </Modal>
}
