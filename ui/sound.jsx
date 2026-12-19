import {MyVoices,Connection} from './connections'
import {isClone} from '../shared/voice.mjs'
import React,{useEffect,useState,useRef} from 'react'
import {AudioLines,Mic,Download,ArrowRight,Trash2,RefreshCw,FolderOpen,Play,Pause,Plus,Check,ThumbsUp,ThumbsDown,Film,Upload,Music2,Cloud,Volume2,BookOpen,Search} from 'lucide-react'
import {api,time} from './accounts'
import './sound.css'
import {defaultVoice,voiceModels,voiceLabel,archivedVoice,reuseVoice} from '../shared/voice.mjs'

const defaultLabel=voiceLabel(defaultVoice)
const versionName=model=>isClone(model)?'Giọng riêng':'Kim Mỹ '+voiceLabel(model)
const route=(path,method,body)=>api('/studio/'+path,method,body)
const count=n=>Number(n||0).toLocaleString('vi-VN')
const groups={'hang-tet':'Hàng Tết','my-pham':'Mỹ phẩm','gia-dung':'Gia dụng','phu-kien':'Phụ kiện','cua-hang':'Cửa hàng','an-vat':'Ăn vặt','do-choi':'Đồ chơi',khac:'Khác'}
const state={xong:'Hoàn tất',cho_tai:'Chờ tải',loi:'Cần thử lại',loi_tai:'Lỗi tải',dang_xu_ly:'Đang xử lý',cho:'Chờ xử lý'}
function useList(path,wait,version){
 const [data,set]=useState(null),[error,warn]=useState(''),[rev,tick]=useState(0)
 useEffect(()=>{
  let live=true,timer
  if(!path)return
  async function refresh(){
   try{const value=await route(path);if(live){set(value);warn('')}}
   catch(e){if(live)warn(e.message)}
   if(live&&wait)timer=setTimeout(refresh,document.hidden?30000:wait)
  }
  refresh()
  return()=>{live=false;clearTimeout(timer)}
 },[path,version,wait,rev])
 return [data,error,()=>tick(v=>v+1)]
}
export function useSound(tab,version,kim,transfer){
 const [mode,change]=useState('standard'),[type,source]=useState('kim')
 const [form,write]=useState({script:'',speed:1,convert:true,title:'',voiceModel:defaultVoice})
 const [voice,choose]=useState(''),[audio,attach]=useState(null),[filter,filterBy]=useState({root:'',query:'',group:'',pins:[]})
 const submitted=useRef(null)
 const [pending,wait]=useState(false),[error,warn]=useState(''),[preview,setPreview]=useState('')
 const on=tab==='voices'||tab==='edit'&&mode==='narration'
 const [profiles,profileError,loadProfiles]=useList(on?'profiles':null,on?5000:0,version)
 useEffect(()=>{
  if(!profiles)return
  const chosen=profiles.list.find(x=>x.state==='ok')
  write(f=>{
   if(isClone(f.voiceModel)&&profiles.list.some(x=>'clone:'+x.id===f.voiceModel)||kim&&!isClone(f.voiceModel)&&f.voiceModel)return f
   const voiceModel=kim?defaultVoice:chosen?'clone:'+chosen.id:''
   return f.voiceModel===voiceModel?f:{...f,voiceModel}
  })
 },[profiles,kim])
 const [voices,voiceError,refresh]=useList(on?'voices':null,on?(preview?1800:8000):0,version)
 const [drive,driveError,scan]=useList(tab==='drive'||tab==='edit'&&mode!=='standard'?'drive':null,tab==='drive'?20000:0)
 const list=voices||[],current=list.find(x=>x.id===preview)
 useEffect(()=>{
  if(!current||!preview||current.status==='running')return
  // Never replace a newer draft or a manually selected take when an older job finishes.
  if(current.status==='ok'&&submitted.current===form&&tab==='edit'&&type==='kim'&&mode==='narration'){
   choose(current.id);source('saved');write({...form,script:'',title:''})
  }else if(current.status!=='ok')warn(current.stage)
  setPreview('')
 },[current?.status,preview])
 async function make(standalone){
  if(pending)return
  wait(true);warn('')
  try{
   if(!form.script.trim())throw Error('Hãy dán kịch bản trước khi tạo giọng.')
   const {id}=await route('voices','POST',form)
   submitted.current=standalone?null:form
   if(standalone)write(f=>f===form?{...f,script:'',title:''}:f)
   setPreview(id);refresh()
  }catch(e){warn(e.message)}finally{wait(false)}
 }
 useEffect(()=>{if(preview&&voices&&!current&&!pending&&!voiceError){
  const timer=setTimeout(()=>{setPreview('');warn('Chưa tìm thấy bản đọc. Hãy mở Tạo voice để cập nhật.')},10000)
  return()=>clearTimeout(timer)
 }},[preview,!!voices,!!current,pending,voiceError])
 const busy=pending
 async function variant(key){
  if(busy)return
  wait(true);warn('')
  try{
   const {id}=await route('voices/'+key+'/variant','POST',{})
   submitted.current=null;setPreview(id);refresh()
  }catch(e){warn(e.message)}finally{wait(false)}
 }
 function useVoice(id){change('narration');choose(id);source('saved');warn('')}
 function reset(){attach(null);if(mode==='narration'&&type==='kim')write({...form,script:'',title:''})}
 return {profiles,profileError,loadProfiles,kim,transfer,mode,change,type,source,form,write,voice,choose,audio,attach,filter,filterBy,voices:list,drive,driveError,scan,
  error:error||voiceError,refresh,warn,busy,make,variant,reset,useVoice}
}
export function VideoModes({s,set}){
 return <div className="videoModes">
  {[[Film,'standard','Video gốc','Chỉnh video có sẵn'],[Mic,'narration','Lồng giọng','Voice + cảnh Drive'],[Volume2,'original','Tiếng gốc','Lấy tiếng từ video']].map(([Icon,id,title,tip])=>
   <button type="button" key={id} aria-pressed={s.mode===id} onClick={()=>set(id)}><Icon/><span>{title}<small>{tip}</small></span></button>)}
 </div>
}
function Script({s,standalone}){
 const {form,write,busy}=s
 return <section className="scriptBox">
  <MyVoices s={s} standalone={standalone}/>
  {s.kim&&!isClone(form.voiceModel)&&<div className="voiceProfiles" role="group" aria-label="Phiên bản giọng Kim Mỹ">
   <b>Chọn giọng Kim Mỹ</b>
   <div className="vSwitch">{voiceModels.map(value=>
    <button key={value} type="button" aria-pressed={form.voiceModel===value} onClick={()=>write({...form,voiceModel:value})}>{voiceLabel(value)}</button>)}</div>
   <small>{form.voiceModel===defaultVoice?'Giọng mặc định. Hãy nghe thử các từ cảm thán trước khi dựng.':'Dùng cùng kịch bản và tốc độ để so sánh với '+defaultLabel+'.'}</small>
  </div>}
  {standalone&&<label>Tên bản đọc <small>(tùy chọn)</small><input maxLength={100} placeholder="Ví dụ, giới thiệu giỏ quà Tết" value={form.title} onChange={e=>write({...form,title:e.target.value})}/></label>}
  <label>Kịch bản đọc<textarea aria-label="Kịch bản đọc" rows={standalone?5:3} maxLength={5000} placeholder="Dán lời cần đọc ở đây…" value={form.script} onChange={e=>write({...form,script:e.target.value})}/></label>
  <small>{count(form.script.length)}/5.000 ký tự · Kịch bản và bản đọc sẽ được chia sẻ trong nhóm.</small>
  <label className="tempo">Tốc độ đọc <input aria-label="Tốc độ đọc" type="range" min="0.7" max="1.3" step="0.01" value={form.speed} onChange={e=>write({...form,speed:+e.target.value})}/><b>{form.speed}×</b></label>
  <label className="vCheck"><input type="checkbox" checked={form.convert} onChange={e=>write({...form,convert:e.target.checked})}/>Tự đổi số thành chữ</label>
  <button type="button" className={standalone?'primary':'audioBtn'} onClick={()=>s.make(standalone)} disabled={busy||!form.voiceModel||!form.script.trim()}>{busy?<RefreshCw className="spinning"/>:<AudioLines/>}{busy?'Đang gửi…':standalone?'Tạo voice '+versionName(form.voiceModel):'Tạo và nghe thử'}</button>
  {!standalone&&<small>Hoặc bấm Dựng video MP4 để tự tạo giọng và ghép cảnh ngay.</small>}
  {s.error&&<div className="error" role="alert">{s.error}</div>}
 </section>
}
export function SoundInput({s}){
 const current=s.voices.find(x=>x.id===s.voice&&x.status==='ok')
 return <section className="soundInput">
  <div className="vSwitch">{[['kim',s.kim?'Kim Mỹ / Riêng':'Giọng riêng'],['voice','Tải tệp'],['saved','Đã tạo']].map(([id,label])=><button type="button" key={id} aria-pressed={s.type===id} onClick={()=>{s.source(id);s.warn('')}}>{label}</button>)}</div>
  {s.type==='kim'?<Script s={s}/>:s.type==='saved'?<>
   <label>Chọn bản đọc<select aria-label="Chọn bản đọc" required value={current?.id||''} onChange={e=>s.choose(e.target.value)}>
    <option value="">Chọn giọng từ kho chung</option>
    {s.voices.filter(v=>v.status==='ok').map(v=><option key={v.id} value={v.id} disabled={v.report.seconds>300}>{v.title} · {versionName(v.report.model)} · {v.creator} · {v.report.seconds.toFixed(1)}s</option>)}
   </select></label>
   {current&&<audio controls preload="none" src={'/api/studio/voices/'+current.id+'/file'}/>}
   {s.error&&<small role="alert">{s.error}</small>}
  </>:<label className="audioPick"><Upload/>{s.audio?.name||'Chọn tệp voice'}<small>WAV, M4A, MP3, AAC, FLAC, OGG · Tối đa 5 phút</small>
   <input type="file" aria-label="Tải tệp voice" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac" onChange={e=>s.attach(e.target.files[0]||null)}/></label>}
 </section>
}
function VoiceReview({v,player}){
 const [open,toggle]=useState(false)
 const [data,error]=useList(open?'voices/'+v.id+'/review':null)
 const [failed,tell]=useState(false)
 async function listen(start){
  const el=player.current
  if(!el)return
  tell(false)
  try{el.currentTime=start;await el.play()}catch{tell(true)}
 }
 return <details className="speechReview" onToggle={e=>toggle(e.currentTarget.open)}>
  <summary>Đối chiếu lời đọc{v.report.warnings?' · '+v.report.warnings+' đoạn cần nghe lại':''}</summary>
  <small>Máy có thể nghe nhầm tiếng địa phương hoặc tên riêng. Hãy nghe bản thu để xác nhận.</small>
  {error&&<small role="alert">{error}</small>}
  {failed&&<small role="status">Hãy bấm phát trên thanh âm thanh rồi chọn lại đoạn.</small>}
  {open&&!data&&!error&&<small>Đang lấy kết quả…</small>}
  {data&&!data.segments.length&&<small>Chưa có kết quả theo từng đoạn cho bản này.</small>}
  {data?.segments.map(part=><section key={part.index} className={part.warning?'qUncertain':''}>
   <div><b>Đoạn {part.index}</b>{part.start!=null&&<button type="button" className="vText" onClick={()=>listen(part.start)}>Nghe từ {part.start.toFixed(1)} giây</button>}</div>
   {part.line&&<p><strong>Lời cần đọc</strong> {part.line}</p>}
   <p><strong>Máy nghe</strong> {part.heard||'Chưa nhận diện được.'}</p>
  </section>)}
  {data?.segments.length>0&&!data.segments[0].line&&<p><strong>Kịch bản đã giao</strong> {v.report.spoken||v.script}</p>}
 </details>
}
function VoiceRow({v,s,use}){
 const player=useRef(null)
 const [note,write]=useState(''),[msg,tell]=useState(''),[busy,wait]=useState(false),[review,watch]=useState(false)
 const url='voices/'+v.id,done=v.status==='ok',live=v.status==='running'
 const personal=isClone(v.report?.model),canRead=!personal||s.profiles?.list.some(x=>'clone:'+x.id===v.report.model&&x.state==='ok')
 const archived=done&&archivedVoice(v.report?.model)
 async function send(method,payload){
  wait(true)
  try{
   if(method==='DELETE'){
    if(!confirm(live?'Dừng tạo bản đọc này?':'Xóa bản đọc này khỏi kho chung của mọi tài khoản?'))return
    await route(url,method)
   }else{
    const r=await route(url+'/feedback',method,payload)
    write('');tell(r.status==='dang_hoc'?'Đã gửi góp ý để học.':r.status==='da_hoc'?'Đã lưu cách đọc cho giọng này.':'Đã ghi nhận đánh giá.');watch(r.status==='dang_hoc')
   }
   s.refresh()
  }catch(e){tell(e.message)}finally{wait(false)}
 }
 const [result]=useList(review?url+'/feedback':null,4000)
 useEffect(()=>{if(result?.status&&result.status!=='dang_hoc'){watch(false);tell(result.status==='loi'?'Chưa học được góp ý. Hãy thử lại.':result.status==='da_hoc'?'Đã học từ góp ý.':'Đã ghi nhận góp ý.')}},[result])
 return <article className="soundCard">
  <div className="vTitle"><b>{v.title}</b>{v.canManage&&(!live||v.standalone)&&<button disabled={busy} type="button" aria-label={live?'Dừng tạo giọng':'Xóa bản đọc'} onClick={()=>send('DELETE')}>{live?'Dừng':<Trash2/>}</button>}</div>
  <small>{v.creator}{v.mine?' · Bạn':''} · {time(v.created)} · {v.speed}×{done||v.report?.model?' · '+(personal?v.report.name||'Giọng riêng':versionName(v.report?.model)):''}{v.report?.variant?' · Bản đọc khác':''}</small>
  {done?<><audio ref={player} preload="none" controls src={'/api/studio/'+url+'/file'}/>
   <small>{v.report.seconds.toFixed(2)} giây · Đã áp {v.report.lessons.length} bài · {v.report.checked?'Đã kiểm '+v.report.checked+' đoạn':'Chưa đo được lời'}</small>
   {v.report.wordMatch!=null&&<small>Đối chiếu lời với kịch bản · {Math.round(v.report.wordMatch*100)}% từ khớp</small>}
   {(v.report.warnings>0||v.report.similarity!=null&&v.report.similarity<.97)&&<small className="warnSound">Nên nghe thử lại {v.report.warnings?'vì có đoạn máy nghe chưa khớp.':'vì giọng có thể khác bản mẫu.'}</small>}
   {v.report.attenuated&&<small>Đã hạ âm lượng ở bản xuất để tránh vỡ tiếng.</small>}
   <VoiceReview v={v} player={player}/>
   <div className="soundActions"><button type="button" className="primary" disabled={v.report.seconds>300} onClick={use}>Dựng video<ArrowRight/></button>
    <a className="vText" href={'/api/studio/'+url+'/file?download=1'} download><Download/>Tải WAV</a></div>
   {v.report.seconds>300&&<small>Bản đọc dài hơn 5 phút. Hãy chia ngắn trước khi dựng.</small>}
   {canRead&&<details className="newReading"><summary>Thử cách đọc khác</summary>
    <small>{archived?'V1 đã ngừng tạo mới. '+defaultLabel+' sẽ đọc lại cùng kịch bản và tốc độ. Bản WAV cũ vẫn còn trong kho.':'Giữ kịch bản, giọng và tốc độ. AI tạo một bản mới để bạn so sánh, bản cũ vẫn còn trong kho.'}</small>
    <button type="button" className="audioBtn" disabled={s.busy} onClick={()=>s.variant(v.id)}><AudioLines/>{archived?'Đọc lại bằng '+defaultLabel:'Tạo bản đọc khác'}</button>
   </details>}
   <details><summary>Kịch bản và đánh giá</summary><p>{v.script}</p>
    {v.report.spoken!==v.script&&<p>Máy đọc “{v.report.spoken}”</p>}
    <small>{versionName(v.report.model)} · {v.report.lessons.length?'Bài đã dùng '+v.report.lessons.join(', '):'Chưa có bài phù hợp'}</small>
    <button type="button" className="vText" onClick={()=>{s.write({title:v.title,script:v.script,speed:v.speed,convert:v.convert!==false,voiceModel:canRead?reuseVoice(v.report.model):s.form.voiceModel});s.source('kim');s.warn('');document.querySelector('.studio')?.scrollTo(0,0)}}>{archived?'Dùng lại kịch bản với '+defaultLabel:'Dùng lại kịch bản'}</button>
    {archived?<small>{v.rating?'Đánh giá đã lưu · '+(v.rating===1?'Đúng ý':'Cần sửa')+(v.feedback?' · '+v.feedback:''):'Đã ngừng nhận đánh giá cho V1.'}</small>:<>
     {personal&&canRead&&<small>Để dạy phát âm, nhập “Shin Su =&gt; Sin Su”. Có thể sửa hoặc tắt trong Sổ bài học.</small>}
    <textarea value={note} maxLength={personal?320:600} onChange={e=>write(e.target.value)} placeholder="Góp ý cách phát âm, ngắt nghỉ…"/>
    <div className="soundActions">{[[1,'Đúng ý',ThumbsUp],[-1,'Cần sửa',ThumbsDown]].map(([k,label,Icon])=><button className="audioBtn" key={k} type="button" aria-pressed={v.rating===k} disabled={busy||review} onClick={()=>send('POST',{rating:k,note})}><Icon/>{label}</button>)}</div>
    </>}
   </details></>:<p className="vStage">{live&&<RefreshCw className="spinning"/>}{live&&v.position?'Đang chờ · thứ '+v.position:v.stage}</p>}
  {msg&&<small role="status">{msg}</small>}
 </article>
}
function Rules({admin}){
 const [open,toggle]=useState(false),[error,warn]=useState('')
 const [data,problem,refresh]=useList(open?'voice-rules':null)
 async function change(b){
  try{await route('voice-rules/'+b.id,'PATCH',{enabled:!b.enabled});refresh()}catch(e){warn(e.message)}
 }
 return <details onToggle={e=>toggle(e.currentTarget.open)}><summary>Bài học giọng Kim Mỹ</summary>
  {(error||problem)&&<small>{error||problem}</small>}
  {data&&<><small>{data.updated?'Cập nhật '+time(data.updated):'Sổ phát âm'}</small>
   {data.items.map(b=><p key={b.id}>{b.version} · {b.label} · {b.id} · {b.used} lần {admin?<button className="vText" onClick={()=>change(b)}>{b.enabled?'Tắt':'Bật'}</button>:b.enabled?'Đang bật':'Đã tắt'}</p>)}</>}
 </details>
}
export function Voices({s,use,admin}){
 const active=s.voices.filter(v=>v.mine&&v.status==='running'),queued=active.filter(v=>v.position).length
 return <div className="voicePage">
  <div className="voiceLeft"><div className="audioHero"><AudioLines/><div><h3>{s.kim?'Kim Mỹ và giọng riêng':'Tạo giọng riêng'}</h3><small>Tổng hợp giọng tiếng Việt ngay trên máy chủ.</small></div></div>
   <Script s={s} standalone/>{s.kim&&<Rules admin={admin}/>}</div>
  <div><div className="vLead"><h3>Bản đọc dùng chung</h3><button className="vText" onClick={s.refresh} aria-label="Làm mới bản đọc"><RefreshCw/></button></div>
   {active.length>0&&<div className="vParallel" role="status"><strong>Bản đọc của bạn · {active.length-queued} đang chạy · {queued} đang chờ</strong>Có thể nhập tiếp kịch bản khác.</div>}
   {s.voices.length?[...s.voices].sort((a,b)=>Number(b.status==='running')-Number(a.status==='running')).map(v=><VoiceRow key={v.id} s={s} v={v} use={()=>use(v.id)}/>):<div className="vEmpty"><Mic/>Các bản đọc sẽ xuất hiện ở đây.</div>}
  </div>
 </div>
}


export function Scenes({s,full=false}){
 const {drive,filter:f,filterBy}=s
 const [page,setPage]=useState(0),[open,toggle]=useState(false),[query,setQuery]=useState(f.query)
 const patch=data=>{filterBy({...f,...data});setPage(0)}
 const [result,problem]=useList(full||open?'scenes?'+new URLSearchParams({group:f.group,query,root:f.root,start:page*18}):null,0,drive?.total)
 useEffect(()=>{const id=setTimeout(()=>setQuery(f.query),350);return()=>clearTimeout(id)},[f.query])
 const select=c=>{
  const pins=f.pins.includes(c.id)?f.pins.filter(i=>i!==c.id):[...f.pins,c.id]
  if(pins.length<=40)filterBy({...f,pins})
 }
 return <section className="scenes">
  <div className="vTitle"><b><Cloud/> Cảnh từ Drive</b><small>{f.pins.length?'Ưu tiên '+f.pins.length+' cảnh':drive?count(drive.total)+' cảnh':'Đang mở kho…'}</small></div>
  {s.driveError&&<small role="alert">{s.driveError}</small>}
  <div className="sourceFields">
   <label>Thư mục<select aria-label="Thư mục Drive" value={f.root} onChange={e=>patch({root:e.target.value,pins:[]})}><option value="">Toàn bộ kho</option>
    {drive?.roots.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   <label>Chủ đề<select aria-label="Chủ đề cảnh" value={f.group} onChange={e=>patch({group:e.target.value,pins:[]})}><option value="">Tất cả</option>
    {Object.keys(drive?.groupTotals||{}).map(g=><option key={g} value={g}>{groups[g]||g}</option>)}</select></label>
  </div>
  <label>Từ khóa cảnh <small>(tùy chọn)</small>
   <input type="search" maxLength={180} placeholder="Ví dụ, giỏ quà Tết" value={f.query} onChange={e=>patch({query:e.target.value})}/></label>
  <small>Để trống để tự tìm cảnh theo lời. AI sẽ xem và chọn hình từ các cảnh phù hợp. Kho tự lọc cảnh có giá cũ.</small>
  {s.filter.pins.length>=40&&<small>Đã chọn tối đa 40 cảnh. Bỏ bớt để chọn cảnh khác.</small>}
  <div className="soundActions">{!full&&<button type="button" className="vText" aria-expanded={open} onClick={()=>toggle(!open)}><Search/>{open?'Thu gọn':'Xem và chọn cảnh'}</button>}
   {!!f.pins.length&&<button className="vText" type="button" onClick={()=>patch({pins:[]})}>Bỏ chọn ({f.pins.length})</button>}</div>
  {(full||open)&&<>
   {problem?<small role="alert">{problem}</small>:!result?<small>Đang tìm cảnh…</small>:<>
    <div className="sceneGrid">{result.items.map(c=><button type="button" key={c.id} aria-pressed={f.pins.includes(c.id)} title={c.about} onClick={()=>select(c)} disabled={!f.pins.includes(c.id)&&f.pins.length>=40}>
     <img src={'/api/studio/scenes/'+c.id+'/thumbnail'} alt="" loading="lazy"/>
     <span>{c.seconds}s</span>{f.pins.includes(c.id)&&<Check/>}
     <b>{c.title}</b>
    </button>)}</div>
    {!result.items.length?<small>Chưa có cảnh phù hợp. Thử bỏ bớt từ khóa.</small>:<div className="soundActions">
     <button className="vText" type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Trước</button>
     <small>{page+1}/{Math.ceil(result.total/18)} · {count(result.total)} cảnh</small>
     <button className="vText" type="button" disabled={(page+1)*18>=result.total} onClick={()=>setPage(page+1)}>Sau</button>
    </div>}
   </>}
  </>}
 </section>
}
export function Drive({s,use}){
 const {drive:d,scan}=s
 const [open,toggle]=useState(false),[busy,wait]=useState(false),[status,tell]=useState('')
 async function run(op,body){
  if(op==='remove'&&!confirm('Gỡ theo dõi thư mục này? Video trên Drive và các cảnh đã có vẫn được giữ.'))return
  wait(true);tell('')
  try{
   await route('drive','POST',{...body,op,personal:op==='add'?!!d?.linked&&body.connection!=='legacy':!!d?.roots.find(r=>r.id===body.id)?.personal})
   if(op==='add')toggle(false)
   if(op==='remove'&&s.filter.root===body.id)s.filterBy({...s.filter,root:'',pins:[]})
   tell(op==='add'?'Đã thêm thư mục. Máy sẽ tự tìm video và xử lý.':op==='scan'?'Đã yêu cầu quét.':'Đã cập nhật nguồn.')
   scan()
  }catch(e){tell(e.message)}finally{wait(false)}
 }
 return <div className="drivePage">
  <Connection drive={d} refresh={scan}/>
  <div className="audioHero"><FolderOpen/><div><h3>Kho cảnh quay</h3>
   <small>{d?count(d.total)+' cảnh đã lưu · Quét mỗi '+Math.round(d.seconds/60)+' phút':'Đang đọc Drive…'}</small></div>
   <button className="vText" onClick={scan} aria-label="Cập nhật Drive"><RefreshCw/></button></div>
  <div className="soundActions">
   <button className="primary" disabled={!d?.linked&&!d?.legacy} onClick={()=>toggle(!open)}><Plus/>{open?'Đóng':'Thêm thư mục'}</button>
   <button className="audioBtn" onClick={use}>Dựng từ kho<ArrowRight/></button>
  </div>
  {open&&<form className="scriptBox" onSubmit={e=>{e.preventDefault();run('add',Object.fromEntries(new FormData(e.currentTarget)))}}>
   {d?.linked&&d?.legacy&&<label>Nguồn kết nối<select name="connection"><option value="mine">Drive của tôi</option><option value="legacy">Kho nội bộ hiện tại</option></select></label>}
   <label>Link thư mục Google Drive<textarea required name="links" rows={3} maxLength={12000} placeholder="Mỗi dòng một link thư mục"/></label>
   <label>Tên nguồn<input name="name" maxLength={100} placeholder="Ví dụ, hàng mới tháng 12"/></label>
   <label>Dặn cách chọn cảnh <small>(tùy chọn)</small><input name="note" maxLength={600} placeholder="Ưu tiên cảnh cận sản phẩm"/></label>
   <small>Thư mục cần cấp quyền đọc cho Drive đã kết nối. Máy tự quét cả thư mục con, bỏ qua video trùng, phân tích và lưu cảnh vào kho chung. Tệp nguồn được giữ nguyên.</small>
   <button className="primary" disabled={busy}>Thêm và tự quét</button>
  </form>}
  {status&&<p role="status">{status}</p>}
  {s.driveError&&<p role="alert">{s.driveError}</p>}
  {d?.pausedUntil&&Date.parse(d.pausedUntil)>Date.now()&&<p>Drive đang giới hạn lượt tải, máy sẽ tự thử lại.</p>}
  {d?.roots.map(r=><article key={r.id} className="soundCard">
   <div className="vTitle"><b>{r.name}{r.personal?' · Drive liên kết':''}</b><span className="vBadge">{r.scanning?'Đang quét':!r.enabled?'Đã dừng':r.failed?'Lỗi quét':'Tự quét'}</span></div>
   <small>{r.creator} · {r.scan?'Quét gần nhất '+time(r.scan):'Đang chờ quét lần đầu'}</small>
   {r.failed&&<small role="alert">Chưa đọc được thư mục. Kiểm tra quyền Drive, liên kết và thử quét lại.</small>}
   <div className="driveStats">{[['found','Video'],['done','Đã xử lý'],['processing','Đang xử lý'],['clips','Cảnh giữ'],['error','Báo lỗi']].map(([k,l])=><div key={k}><b>{count(r.counts[k])}</b><small>{l}</small></div>)}</div>
   <details><summary>Hoạt động và bài học</summary>
    <small>Đã áp {r.lessons.length} bài {r.lessons.join(', ')} {(r.personal?r.learned:d.learned)?' · Học lần cuối '+time(r.personal?r.learned:d.learned):''}</small>
    <small>Chờ tải {count(r.counts.pending)} · Chờ xử lý {count(r.counts.queued)}</small>
    {r.recent.map((v,i)=><p key={i}>{v.name} · {state[v.state]||v.state}{v.provider?' · '+v.provider:''}</p>)}
   </details>
   {r.canManage&&<div className="rootActions">{[['scan','Quét ngay'],[r.enabled?'pause':'resume',r.enabled?'Tạm dừng':'Tiếp tục'],['retry','Thử lại lỗi'],['remove','Gỡ theo dõi']].map(([op,label])=>
    <button disabled={busy||(!r.enabled&&['scan','retry'].includes(op))} className="vText" key={op} onClick={()=>run(op,{id:r.id})}>{label}</button>)}</div>}
  </article>)}
  <Scenes s={s} full/>
  <button className="primary driveSubmit" onClick={use}>Dựng từ kho {s.filter.pins.length?'· '+s.filter.pins.length+' cảnh ưu tiên':''}<ArrowRight/></button>
 </div>
}
export function ChannelProjects(){
 const [list,error,refresh]=useList('projects')
 const [chosen,choose]=useState(()=>location.hash.startsWith('#/p/')?location.hash.substring(4):'')
 if(!chosen&&!error&&!list?.length)return null
 const item=list?.find(p=>p.name===chosen)
 const path=item?'/api/studio/projects/'+item.name+'/':''
 return <details open={!!chosen} className="channelList"><summary>Video từ các kênh · {list?.length||0}</summary>
  {error&&<small>{error}</small>}
  <article className="channelMovie">
   <select aria-label="Dự án của kênh" value={chosen} onChange={e=>choose(e.target.value)}><option value="">Chọn video đã dựng</option>
    {list?.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}
   </select>
   {item?<><b>{item.name}</b>
    {(item.preview||item.local)&&<video controls playsInline preload="metadata" src={path+(item.preview?'preview':'out')+'.mp4'}/>}
    <small>{item.duration>0&&item.duration+' giây · '}{time(new Date(item.mtime).toISOString())}</small>
    {item.local&&<a className="vText" download href={path+'out.mp4?download=1'}><Download/>Tải MP4</a>}
    {item.link&&<a className="vText" href={item.link} target="_blank" rel="noreferrer"><Cloud/>Mở bản lưu trên Drive</a>}
   </>:chosen&&list&&<small>Chưa tìm thấy bản hoàn chỉnh của dự án này.</small>}
   <button className="vText" onClick={refresh}>Cập nhật danh sách</button>
  </article>
 </details>
}
