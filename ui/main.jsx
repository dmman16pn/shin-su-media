import {APP_NAME} from '../shared/brand.mjs'
import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Send,Square,ArrowUp,BookOpen,Folder,Paperclip,Menu,UsersRound,Search,MessageSquare,Plus,Settings as Gear,ChevronLeft,ChevronRight,X,Copy,Download,ThumbsUp,ThumbsDown,SquarePen,Check,FileText,LockKeyhole,ArrowDown,LogOut} from 'lucide-react'
import {api,Brand,Modal,Login,Staff,Settings,time} from './accounts'
import {useModels,ModelButton,Picker,ModelTag} from './models'
import {effortLabel} from '../shared/effort.mjs'
import {Studio,StudioButton} from './studio'
import './style.css'
import {UsageButton,UsageDialog,useUsage} from './usage'

const samples=[
 ['movie','Viết kịch bản','Kịch bản TikTok','Viết kịch bản TikTok 30 giây cho sản phẩm '],
 ['light','Lên ý tưởng','Ý tưởng video Tết','Đề xuất 5 ý tưởng video Tết cho Shin Su, mỗi ý tưởng có câu mở đầu và cảnh quay chính.'],
 ['calendar','Lập kế hoạch','Lịch đăng bài','Lập kế hoạch đăng bài trong 7 ngày cho kênh ']
]
const fileAccept='.png,.jpeg,.jpg,.webp,.txt,.md,.srt,.csv,.vtt,.json,.html,.xml,.js,.ts,.jsx,.py,.css,.yaml,.yml'
function initials(name){return name.trim().split(/\s+/).slice(-2).map(x=>x[0]).join('').toUpperCase()}
function Rule({item,save}){
 const [rule,set]=useState(item.rule),[enabled,enable]=useState(item.enabled)
 const title=item.local_rule?.includes('local:upload:')?'Tải tệp lên':item.local_rule?.includes('local:clone:')?'Phát âm giọng riêng':item.local_rule?.includes('local:drive:')?'Cảnh Drive':item.local_rule?'Cài đặt trên máy':item.shared?'Video chung · '+(item.style_name||'Mẫu gốc')+' · '+item.creator:item.album_key?'Lưu vào Ảnh · iPhone':item.quota_rule?'Hạn mức Codex':'Trò chuyện'
 if(item.canManage===false)return <article className="lesson"><small>{title} · Bài {item.id.slice(0,8)}{item.source?' · Lượt '+item.source.slice(0,8):''} · {time(item.updated)}</small><p>{rule}</p><small>{enabled?'Đang áp dụng':'Đã tắt'} · Chỉ người tạo và quản trị viên được sửa</small></article>
 return <article className="lesson"><small>{title} · Bài {item.id.slice(0,8)}{item.source?' · Lượt '+item.source.slice(0,8):''} · {time(item.updated)}</small>
 {item.album_key||item.quota_rule?<p>{rule}</p>:<textarea aria-label="Nội dung bài học" value={rule} rows={3} maxLength={320} onChange={e=>set(e.target.value)}/>}
 <div className="between"><label className="toggle"><input type="checkbox" checked={enabled} onChange={e=>enable(e.target.checked)}/>Bật bài này</label>
 <button className="primary" onClick={()=>save(item.id,{rule,enabled})}><Check/>Lưu</button></div></article>
}
function Lessons({close}){
 const [data,set]=useState(null),[error,report]=useState(''),[notice,show]=useState('')
 const load=()=>api('/lessons').then(set).catch(e=>report(e.message))
 useEffect(()=>{load()},[])
 async function save(id,body){
  try{report('');await api('/lessons/'+id,'PATCH',body);await load();show('Đã cập nhật bài học.')}catch(e){report(e.message)}
 }
 return <Modal title="Sổ bài học" close={close}>
 {error&&<p className="error">{error}</p>}{notice&&<p className="success">{notice}</p>}
 {data&&<><p className="note">{data.lessons.filter(x=>x.enabled).length} bài đang bật {data.learned?' · Học lần cuối '+time(data.learned):''}</p>
 {!data.lessons.length&&<p>Chọn “Góp ý” dưới câu trả lời và nhập điều bạn muốn Codex ghi nhớ.</p>}
 {data.lessons.map(item=><Rule key={item.id+item.updated} item={item} save={save}/>)}</>}
 </Modal>
}
function Files({files}){
 return files.length?<div className="files">{files.map(f=><a key={f.id} href={'/api/files/'+f.id} download={f.filename}><FileText/><span>{f.filename}</span><Download/></a>)}</div>:null
}
function Answer({value}){
 return <div className="answer">{value.split(/\x60\x60\x60/).map((block,i)=>i%2?<pre key={i}>{block.replace(/^[\w.-]*\n/,'')}</pre>:<React.Fragment key={i}>{block.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g).map((tok,j)=>tok.startsWith('**')&&tok.endsWith('**')?<strong key={j}>{tok.slice(2,-2)}</strong>:tok.startsWith('\x60')&&tok.endsWith('\x60')?<code key={j}>{tok.slice(1,-1)}</code>:tok.replace(/^#{1,6} /gm,'').replace(/^[-*] /gm,'• '))}</React.Fragment>)}</div>
}
function Workspace({me,out}){
 const admin=me.role==='admin'
 const model=useModels()
 const usage=useUsage()
 const [threads,setThreads]=useState([]),[chat,setChat]=useState(null),[draft,setDraft]=useState(''),[files,setFiles]=useState([]),[sending,sendingSet]=useState(false)
 const [panel,open]=useState(()=>location.hash.startsWith('#/p/')?'studio':''),[sidebar,drawer]=useState(false),[collapsed,fold]=useState(false),[snack,toast]=useState(''),[error,report]=useState(''),[readonly,setRead]=useState(false)
 const [selected,select]=useState(null),[results,setResults]=useState([]),[search,query]=useState(''),[alerts,setAlerts]=useState([]),[online,setOnline]=useState(true)
 useEffect(()=>{
  const viewport=window.visualViewport
  if(!viewport)return
  function fit(){
   const box=document.querySelector('.workspace')
   if(!box)return
   const keyboard=window.innerHeight-viewport.height>140&&viewport.scale===1&&window.innerWidth<=820
   box.classList.toggle('keyboard',keyboard)
   box.style.height=keyboard?viewport.height+'px':''
   box.style.top=keyboard?viewport.offsetTop+'px':''
  }
  fit()
  viewport.addEventListener('resize',fit)
  viewport.addEventListener('scroll',fit)
  return()=>{viewport.removeEventListener('resize',fit);viewport.removeEventListener('scroll',fit)}
 },[])
 const current=useRef(''),area=useRef(null),input=useRef(null),picker=useRef(null),timer=useRef(),busy=useRef(false),drafts=useRef(new Map())
 const running=chat?.turns.at(-1)?.status==='running'
 const limited=!usage.stale&&(usage.limited||usage.main?.group==='Codex'&&usage.main.remaining===0)
 const status=!online?'Mất kết nối':running?'Đang xử lý':limited?'Kiểm tra hạn mức':'Codex sẵn sàng'
 const indicator='dot '+(!online?'lost':running?'busy':limited?'lost':'')
 const allFiles=chat?.turns.flatMap(t=>t.files)||[]
 // Preserve the last answer when the keyboard opens or the phone rotates.
 useEffect(()=>{
  const el=area.current
  if(!el||!window.ResizeObserver)return
  let height=el.clientHeight
  let pinned=true
  const watch=()=>{
   if(el.clientHeight===height)pinned=el.scrollHeight-el.scrollTop-height<56
  }
  const observer=new ResizeObserver(()=>{
   height=el.clientHeight
   if(pinned)el.scrollTop=el.scrollHeight
  })
  el.addEventListener('scroll',watch,{passive:true})
  observer.observe(el)
  return()=>{observer.disconnect();el.removeEventListener('scroll',watch)}
 },[chat?.id])
 const load=async()=>{const data=await api('/threads');setThreads(data);return data}
 const refresh=async (key,scroll=false)=>{
  if(!key)return
  const data=await api('/threads/'+key)
  if(key!==current.current)return
  setChat(data)
  if(scroll)requestAnimationFrame(()=>{if(area.current)area.current.scrollTop=area.current.scrollHeight})
  return data
 }
 function message(s){toast(s);clearTimeout(timer.current);timer.current=setTimeout(()=>toast(''),3200)}
 const problem=e=>report(e.message)
 const close=()=>{if(panel==='lessons')usage.refresh();open('');report('')}
 const panelFor=name=>{report('');drawer(false);open(name)}
 function show(name,t){select(t);panelFor(name)}
 async function pick(key=''){
  if(sending)return
  close();drawer(false)
  drafts.current.set(current.current,{draft,files})
  const next=drafts.current.get(key)
  setDraft(next?.draft||'');setFiles(next?.files||[])
  current.current=key
  if(!key){setChat(null);if(window.innerWidth>820)input.current?.focus();return}
  try{await refresh(key,true)}catch(e){message(e.message);current.current='';setChat(null)}
 }
 useEffect(()=>{
  let alive=true
  load().then(data=>{if(alive&&data[0]?.running&&!current.current)pick(data[0].id)}).catch(problem)
  const sync=async()=>{
   if(document.hidden)return
   try{
    const account=await api('/me')
    if(account.id!==me.id){out();return}
    setOnline(true)
    if(admin)setAlerts(await api('/alerts'))
    await load()
   }catch(e){setOnline(false)}
  }
  sync()
  const t=setInterval(sync,30000)
  document.addEventListener('visibilitychange',sync)
  return ()=>{alive=false;clearInterval(t);clearTimeout(timer.current);document.removeEventListener('visibilitychange',sync)}
 },[])
 useEffect(()=>{
  if(!running)return
  const key=chat.id
  let done=false,wait
  async function poll(){
   try{
    const data=await refresh(key)
    if(done||!data)return
    setOnline(true)
    if(data.turns.at(-1).status!=='running'){
     if(data.turns.at(-1).status==='error')model.refresh()
     await load()
     requestAnimationFrame(()=>{if(area.current)area.current.scrollTop=area.current.scrollHeight})
     return
    }
   }catch{setOnline(false)}
   if(!done)wait=setTimeout(poll,1600)
  }
  wait=setTimeout(poll,1000)
  return()=>{done=true;clearTimeout(wait)}
 },[chat?.id,running])
 useEffect(()=>{
  if(panel!=='search')return
  let dead=false
  const t=setTimeout(()=>api('/threads?search='+encodeURIComponent(search)).then(data=>{if(!dead)setResults(data)}).catch(problem),170)
  return()=>{dead=true;clearTimeout(t)}
 },[search,panel])
 async function submit(){
  if(running||busy.current||model.saving)return
  if(!model.ready){model.refresh();panelFor('models');return}
  if(!draft.trim()){input.current?.focus();return message('Hãy nhập yêu cầu cho Codex.')}
  busy.current=true;sendingSet(true);report('')
  try{
   const form=new FormData()
   form.set('model',model.selected);form.set('effort',model.effort)
   form.set('prompt',draft);form.set('thread',current.current);form.set('readonly',String(readonly))
   for(const item of files)form.append('files',item)
   const created=await api('/turns','POST',form)
   drafts.current.delete(current.current)
   current.current=created.thread
   setDraft('');setFiles([]);input.current?.blur()
   await Promise.all([refresh(created.thread,true),load()])
  }catch(e){report(e.message)}finally{sendingSet(false);busy.current=false}
 }
 async function rate(t,rating,note=''){
  try{
   await api('/turns/'+t.id+'/feedback','POST',{rating,note})
   await refresh(current.current);close()
   message(note?'Đã lưu vào Sổ bài học.':'Đã ghi nhận đánh giá.')
  }catch(e){problem(e)}
 }
 function addFiles(event){
  const add=[...event.target.files]
  event.target.value=''
  if(add.length+files.length>4||add.some(x=>x.size>6*1024*1024))return message('Chọn tối đa 4 tệp, mỗi tệp 6 MB.')
  setFiles([...files,...add])
 }
 function sample(i){drawer(false);setDraft(samples[i][3]);input.current?.focus()}
 async function logout(){try{await api('/logout','POST',{});try{localStorage.setItem('auth-updated',Date.now())}catch{};out()}catch(e){message(e.message)}}
 const copy=async value=>{try{await navigator.clipboard.writeText(value);message('Đã sao chép.')}catch{message('Hãy chọn văn bản để sao chép.')}}
 const searching=()=>{query('');setResults(threads);panelFor('search')}
 return <div className={'workspace '+(sidebar?'drawer ':'')+(collapsed?'collapsed ':'')+(chat?'talk':'home')}>
 {sidebar&&<button className="veil" aria-label="Đóng menu" onClick={()=>drawer(false)}/>}
 <aside>
  <div className="between"><Brand/><button className="mobile icon" aria-label="Đóng" onClick={()=>drawer(false)}><X/></button></div>
  <button className="primary new" onClick={()=>pick()}><Plus/>Cuộc trò chuyện mới</button>
  <StudioButton open={()=>panelFor('studio')}/>
  <button className="row" onClick={searching}><Search/>Tìm kiếm</button>
  <h4>{threads.length?'Gần đây':'Gợi ý bắt đầu'}</h4>
  <nav>{threads.length?threads.map(t=><button key={t.id} className={'row '+(t.id===chat?.id?'chosen':'')} onClick={()=>pick(t.id)}><MessageSquare/><span>{t.title}</span>{t.running&&<i className="dot busy"/>}</button>):[1,0,2].map(i=><button key={i} className="row" onClick={()=>sample(i)}><MessageSquare/>{samples[i][2]}</button>)}</nav>
  <footer>
   {admin&&<button className="row" onClick={()=>panelFor('staff')}><UsersRound/>Quản lý nhân viên</button>}
   <button className="row" onClick={()=>panelFor('lessons')}><BookOpen/>Sổ bài học</button>
   <button className="row" onClick={()=>panelFor('settings')}><Gear/>Cài đặt</button>
   <div className="profile"><b>{initials(me.name)}</b><div><strong>{me.name}</strong><small>{admin?'Quản trị viên':'Nhân viên'}</small></div>
   <button className="icon" aria-label="Đăng xuất" title="Đăng xuất" onClick={logout}><LogOut/></button></div>
  </footer>
 </aside>
 <main className="room">
  <div className="sky"><i/><i/></div>
  <header>
   <button aria-label="Mở menu" className="mobile icon topBtn" onClick={()=>drawer(true)}><Menu/></button>
   <button aria-label="Thu gọn thanh bên" className="desktop topBtn" onClick={()=>fold(!collapsed)}>{collapsed?<ChevronRight/>:<ChevronLeft/>}</button>
   {chat?<strong className="title">{chat.title}</strong>:<div className="mobile"><Brand/></div>}
   <UsageButton usage={usage}/>
   <span className="status" title={status}><i className={indicator}/><span>{status}</span></span>
   <div className="mobile quickTop"><StudioButton mini open={()=>panelFor('studio')}/><button className="icon topBtn" onClick={()=>pick()} aria-label="Trò chuyện mới"><SquarePen/></button></div>
  </header>
  {!!alerts.length&&<div className="warning">{alerts.join(' ')} <button onClick={()=>api('/alerts/read','POST',{}).then(()=>setAlerts([])).catch(problem)}>Đã xem</button></div>}
  {!chat?<section className="greet">
   <h1>Chào <span>{me.name.split(' ').at(-1).length>13?'bạn':me.name.split(' ').at(-1)}</span>!</h1>
   <p>Hôm nay bạn muốn Codex làm gì?</p>
   <small className="mobile"><i className={indicator}/>{status}</small>
  </section>:<section className="conversation" ref={area}>
   {chat.turns.map(t=><article key={t.id}>
    <div className="userText">{t.prompt}<Files files={t.files.filter(f=>f.uploaded)}/></div>
    <div className="botText"><b><img src="/logo.svg" alt=""/>Codex<ModelTag turn={t}/></b>
    {t.status==='running'?<p className="processing" role="status">{online?chat.progress||'Codex đang xử lý…':'Đang chờ kết nối lại…'}</p>:<Answer value={t.reply}/>}
    <Files files={t.files.filter(f=>!f.uploaded)}/></div>
    <div className="bar">{t.status==='ok'?<>
     <button aria-label="Sao chép" onClick={()=>copy(t.reply)}><Copy/></button>
     <button aria-label="Đúng ý" className={t.rating===1?'chosen':''} onClick={()=>rate(t,1)}><ThumbsUp/></button>
     <button aria-label="Cần sửa" className={t.rating===-1?'chosen':''} onClick={()=>rate(t,-1)}><ThumbsDown/></button>
     <button onClick={()=>show('feedback',t)}>Góp ý</button>
    </>:t.status!=='running'?<button onClick={()=>setDraft(t.prompt)}>Nhập lại</button>:null}
    <button className="meta" onClick={()=>show('detail',t)}>Đã áp {t.applied.length} bài</button></div>
   </article>)}
  </section>}
  <section className="entry">
   {error&&!panel&&<div className="error" role="alert">{error}<button aria-label="Ẩn lỗi" onClick={()=>report('')}><X/></button></div>}
   <div className="composer">
    {!!files.length&&<div className="files">{files.map((f,i)=><button key={i} onClick={()=>setFiles(files.filter((x,n)=>n!==i))}><span>{f.name}</span><X/></button>)}</div>}
    <textarea ref={input} aria-label="Nhập yêu cầu cho Codex" placeholder="Nhập yêu cầu cho Codex..." rows={2} value={draft} maxLength={16000} disabled={sending} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(pointer:fine)').matches){e.preventDefault();if(!e.repeat)submit()}}}/>
    <div className="tools"><input hidden type="file" accept={fileAccept} multiple ref={picker} onChange={addFiles}/>
     <button className="attach icon" aria-label="Đính kèm tệp" title="Chọn ảnh hoặc văn bản" disabled={sending} onClick={()=>picker.current?.click()}><Paperclip/></button>
     <span className="divider"/><button className="folder" aria-label="Tệp của cuộc trò chuyện" title="Tệp của cuộc trò chuyện" onClick={()=>panelFor('files')}>{(chat?.readonly??readonly)?<LockKeyhole/>:<Folder/>}<span>{(chat?.readonly??readonly)?'Chỉ đọc':chat?'Tệp của tôi ('+allFiles.length+')':APP_NAME}</span><ChevronRight/></button>
     <ModelButton state={model} disabled={sending} open={()=>{model.refresh();panelFor('models')}}/>
     <button className="send primary"  aria-label={running?'Dừng Codex':'Gửi lệnh'} disabled={sending||(!running&&model.saving)} onClick={()=>running?api('/turns/'+chat.turns.at(-1).id+'/stop','POST',{}).catch(problem):submit()}>{running?<Square fill="white"/>:sending?<span className="loader"/>:<ArrowUp strokeWidth={2.6}/>}</button>
    </div>
   </div>
   {!chat&&<div className="suggest">{samples.map(([img,title],i)=><button key={img} onClick={()=>sample(i)}><img alt="" src={'/'+img+'.svg'}/>{title}</button>)}</div>}
  </section>
 </main>
 {panel==='models'&&<Picker state={model} close={close}/>}
 {panel==='studio'&&<Studio close={close} admin={admin} usage={usage}/>}
 {usage.open&&<UsageDialog usage={usage}/>}
 {panel==='staff'&&admin&&<Staff close={close}/>}
 {panel==='settings'&&<Settings me={me} close={close} logout={logout} readonly={readonly} setRead={setRead}/>}
 {panel==='lessons'&&<Lessons close={close}/>}
 {panel==='files'&&<Modal close={close} title="Tệp của cuộc trò chuyện">
 <p className="note">Mỗi cuộc trò chuyện có vùng tệp riêng. Bấm kẹp giấy để gửi ảnh hoặc tệp văn bản. Chọn tệp dưới đây để tải xuống.</p>
 <p className="note">Tối đa 4 tệp mỗi lần gửi. Ảnh PNG, JPEG hoặc WebP tối đa 6 MB. Văn bản UTF-8 tối đa 180 KB.</p>
 {allFiles.length?<Files files={allFiles}/>:<p>Chưa có tệp.</p>}
 <button className="primary full" onClick={()=>{close();picker.current?.click()}}><Paperclip/>Đính kèm tệp</button>
 </Modal>}
 {panel==='search'&&<Modal title="Tìm cuộc trò chuyện" close={close}>
 <label className="box"><Search/><input autoFocus type="search" maxLength={100} value={search} onChange={e=>query(e.target.value)} placeholder="Tìm theo nội dung…"/></label>
 <div className="stack">{results.map(t=><button key={t.id} className="row" onClick={()=>pick(t.id)}><MessageSquare/><span>{t.title}</span></button>)}{!results.length&&<p className="note">Chưa có cuộc trò chuyện phù hợp.</p>}</div>
 </Modal>}
 {panel==='feedback'&&<Modal title="Góp ý để Codex ghi nhớ" close={close}>
 <form onSubmit={e=>{e.preventDefault();rate(selected,+e.nativeEvent.submitter.value,new FormData(e.currentTarget).get('note'))}}>
 <p>Nhập điều bạn muốn Codex áp dụng lần sau. Bạn có thể sửa hoặc tắt trong Sổ bài học.</p>
 <textarea rows={4} name="note" placeholder="Ví dụ, chia kịch bản thành từng cảnh." required maxLength={320}/>
 {error&&<p className="error">{error}</p>}
 <div className="between"><button className="textBtn" value="-1"><ThumbsDown/>Cần sửa</button><button className="primary" value="1"><ThumbsUp/>Đúng ý</button></div>
 </form></Modal>}
 {panel==='detail'&&<Modal title="Chi tiết lượt chạy" close={close}>
 <p>Lượt {selected.id.slice(0,8)} · {time(selected.started)}</p>
 <p className="note">{selected.finished?'Kết thúc '+time(selected.finished):'Đang chạy'} · {selected.bytes} byte</p>
 <p>Model đã chọn · {selected.model_label||'Mặc định Codex (phiên bản cũ)'}</p>
 {selected.effort_choice&&<p>Mức suy luận đã chọn · {effortLabel(selected.effort_choice)}</p>}
 {selected.reported_model&&<p>Model Codex báo · {selected.reported_model}</p>}
 {selected.reported_effort&&<p>Mức suy luận Codex báo · {effortLabel(selected.reported_effort)}</p>}
 <h3>Đã áp {selected.applied.length} bài học</h3>
 {selected.applied.map(l=><p className="lesson" key={l.id}>{l.id.slice(0,8)} · {l.rule}</p>)}
 {selected.note&&<p>Góp ý đã lưu — {selected.note}</p>}
 </Modal>}
 {snack&&<div className="snack" role="status">{snack}</div>}
 </div>
}
function takeSetupToken(){
 const match=/^#setup=([a-f0-9]{64})$/.exec(location.hash)
 if(!match)return ''
 history.replaceState(null,'',location.pathname+location.search)
 return location.hostname==='127.0.0.1'&&location.protocol==='http:'?match[1]:''
}
function App(){
 const [setupToken,clearSetup]=useState(takeSetupToken)
 const [me,set]=useState(undefined),[notice,notify]=useState('')
 function signedIn(me){clearSetup('');set(me)}
 useEffect(()=>{
  const reset=()=>{notify('Phiên đăng nhập đã kết thúc.');set(null)}
  api('/me','GET',undefined,true).then(signedIn).catch(()=>set(null))
  function updated(event){if(event.key==='auth-updated')location.reload()}
  window.addEventListener('storage',updated)
  window.addEventListener('signed-out',reset)
  return()=>{window.removeEventListener('storage',updated);window.removeEventListener('signed-out',reset)}
 },[])
 return me===undefined?<div className="splash"><Brand/></div>:me?<Workspace me={me} out={()=>{notify('');set(null)}}/>:<Login notice={notice} setupToken={setupToken} onLogin={signedIn}/>
}
createRoot(document.getElementById('root')).render(<App/>)
