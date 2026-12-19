import {APP_NAME} from '../shared/brand.mjs'
import React,{useEffect,useState} from 'react'
import {Mic,Cloud,Trash2,Check,RefreshCw,Plus} from 'lucide-react'
import {api} from './accounts'
import {isClone,defaultVoice} from '../shared/voice.mjs'

export function MyVoices({s,standalone}){
 const {profiles,loadProfiles,form,write,kim}=s
 const list=profiles?.list||[]
 const [open,toggle]=useState(false),[name,rename]=useState(''),[file,setFile]=useState(null)
 const [agreed,consent]=useState(false),[message,tell]=useState(''),[busy,wait]=useState(false)
 const [wanted,pick]=useState(null)
 const select=voiceModel=>write(v=>({...v,voiceModel}))
 useEffect(()=>{
  if(!wanted)return
  const p=list.find(x=>x.id===wanted)
  if(p&&p.state!=='running'){
   if(p.state==='ok'){select('clone:'+wanted);tell('Đã chọn '+p.name+'. Hãy nhập lời và nghe thử.')}
   else tell('Chưa tạo được giọng. Hãy thử mẫu rõ hơn.')
   pick(null)
  }
 },[profiles,wanted])
 async function enroll(){
  if(!file||!name.trim()||!agreed||busy)return
  wait(true);tell('Đang tải lên…')
  let upload
  try{
   upload=await s.transfer(file,p=>{if(p)tell('Đã tải '+p.percent+'%')},new AbortController().signal,true)
   const result=await api('/studio/profiles','POST',{upload,name,consent:agreed})
   upload=null
   pick(result.id);tell('Máy đang phân tích giọng. Có thể đóng cửa sổ này.');toggle(false)
   setFile(null);rename('');consent(false);loadProfiles()
  }catch(e){tell(e.message)}finally{
   if(upload)await api('/studio/uploads/'+upload,'DELETE').catch(()=>{})
   wait(false)
  }
 }
 async function forget(p){
  if(!confirm('Xóa hồ sơ '+p.name+'? Các bản WAV đã tạo vẫn ở trong kho chung.'))return
  try{
   await api('/studio/profiles/'+p.id,'DELETE')
   if(form.voiceModel==='clone:'+p.id)select(kim?defaultVoice:'')
   tell('Đã xóa hồ sơ giọng.');loadProfiles()
  }catch(e){tell(e.message)}
 }
 return <section className="connection">
  <div className="connectionTitle"><b><Mic/> Giọng của tôi</b>
   <button className="audioBtn" type="button" onClick={()=>toggle(!open)}>{!open&&<Plus/>}{open?'Thu gọn':'Clone giọng'}</button>
  </div>
  <small>Chỉ bạn dùng được mẫu giọng. Bản đọc và kịch bản tạo ra sẽ dùng chung.</small>
  {s.profileError&&<small role="alert">{s.profileError}</small>}
  {profiles&&!profiles.ready&&<small role="alert">Máy chủ chưa cài đủ bộ tạo giọng. Hãy chạy lại bộ cài video và giọng.</small>}
  {list.map(p=><div className="profileLine" key={p.id}>
   <button className="audioBtn" type="button" disabled={p.state!=='ok'} aria-pressed={form.voiceModel==='clone:'+p.id} onClick={()=>select('clone:'+p.id)}>
    {p.state==='running'?<RefreshCw className="spinning"/>:form.voiceModel==='clone:'+p.id&&<Check/>}
    {p.name} · {p.state==='ok'?p.info.length+' giây':p.state==='running'?'Đang phân tích':'Lỗi mẫu'}
   </button>
   {p.state!=='running'&&<button className="icon" type="button" aria-label={'Xóa giọng '+p.name} onClick={()=>forget(p)}><Trash2/></button>}
  </div>)}
  {open&&<div className="scriptBox">
   <label>Tên giọng<input value={name} maxLength={60} onChange={e=>rename(e.target.value)} placeholder="Ví dụ, Giọng review của tôi"/></label>
   <label className="audioPick">{file?.name||'Chọn bản ghi âm'}<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.opus,.flac,.aiff,.wma,.amr,.webm,.caf" onChange={e=>setFile(e.target.files[0]||null)}/></label>
   <small>Ưu tiên 10–30 giây tiếng Việt, một người nói, không nhạc. Máy chọn đoạn rõ trong 5 phút đầu, mã hóa giọng và dọn tệp gốc.</small>
   <label className="vCheck"><input type="checkbox" checked={agreed} onChange={e=>consent(e.target.checked)}/>Đây là giọng của tôi hoặc tôi đã được phép tạo và dùng giọng này.</label>
   <button className="primary" type="button" disabled={busy||!agreed||!name.trim()||!file||!profiles?.ready} onClick={enroll}>Phân tích và tạo giọng</button>
  </div>}
  {message&&<small role="status">{message}</small>}
  {kim&&isClone(form.voiceModel)&&<button type="button" className="vText" onClick={()=>select(defaultVoice)}>Chuyển về Kim Mỹ</button>}
 </section>
}
export function Connection({drive,refresh}){
 const [error,tell]=useState(''),[busy,wait]=useState(false),[url,link]=useState('')
 const pending=drive?.connecting
 useEffect(()=>{
  if(!pending)return
  const t=setInterval(refresh,2200)
  return ()=>clearInterval(t)
 },[pending])
 async function change(){
  const disconnect=drive.linked||pending
  if(drive.linked&&!confirm('Ngắt kết nối trên máy chủ và tạm dừng các thư mục của bạn? Cảnh đã cắt vẫn còn trong kho chung.'))return
  const win=!disconnect&&window.open('about:blank','_blank')
  if(win)win.opener=null
  wait(true);tell('');link('')
  try{
   const data=await api('/studio/drive/connect',disconnect?'DELETE':'POST',{})
   if(data.url){link(data.url);if(win)win.location.replace(data.url)}
   refresh()
  }catch(e){if(win)win.close();tell(e.message)}finally{wait(false)}
 }
 if(!drive)return null
 return <section className="connection">
  <div className="connectionTitle"><b><Cloud/>{drive.linked?'Đã liên kết Drive':pending?'Chờ Google xác nhận':'Google Drive của tôi'}</b>
   <button type="button" className="audioBtn" disabled={busy} onClick={change}>{drive.linked?'Ngắt liên kết':pending?'Hủy liên kết':'Liên kết Drive'}</button></div>
  <small>{drive.linked?'Thêm thư mục để tự quét. Cảnh cắt từ các thư mục bạn thêm sẽ vào kho chung.': 'Trên máy Mac chạy '+APP_NAME+', đăng nhập Google và cấp quyền chỉ đọc cho rclone. Tài khoản khác không dùng được kết nối này.'}</small>
  {pending&&url&&<a href={url} target="_blank" rel="noreferrer">Mở trang cấp quyền trên máy chủ</a>}
  {(error||drive.linkFailed)&&<small role="alert">{error||'Chưa liên kết xong. Kiểm tra máy chủ và thử lại.'}</small>}
 </section>
}
