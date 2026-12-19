import {UsageButton} from './usage'
import {useSound,VideoModes,SoundInput,Voices,Drive,Scenes,ChannelProjects} from './sound'
import {Cloud,Mic} from 'lucide-react'
import React,{useState,useRef,useEffect} from 'react'
import {Clapperboard,Layers,Film,Plus,CloudUpload,Link2,ArrowRight,ArrowLeft,ChevronDown,Check,X,Video,Sparkles,ScanFace,FileVideo2,FileText,ThumbsUp,ThumbsDown,Pencil,Trash2,WandSparkles,FolderOpen,RefreshCw,ShieldCheck,UsersRound,UserRound,Search} from 'lucide-react'
import {api,time} from './accounts'
import {Progress,ProgressSummary,UploadMeter} from './progress'
import {useAlbum,SaveMovie} from './album.jsx'
import {MasterEditor} from './master.jsx'
import {EDIT_SECONDS,LEARN_SECONDS} from '../shared/video-limits.mjs'
import {voiceLabel} from '../shared/voice.mjs'
import {effortLabel} from '../shared/effort.mjs'
import './studio.css'
import {SampleActions,SampleCover,SamplePlayer} from './sample'

const call=(path='',method,body)=>api('/studio'+path,method,body)
const labels={rhythm:'Nhịp dựng',hook:'Mở đầu',camera:'Chuyển động',effects:'Hiệu ứng',typography:'Chữ và phụ đề',stickers:'Sticker',sound:'Âm thanh',music:'Nhạc nền',color:'Màu và ánh sáng',story:'Cách kể chuyện'}
const MB=1024*1024
const modelLabel=info=>[info?.model||'Codex',effortLabel(info?.effort)].filter(Boolean).join(' · ')
const size=v=>v>=MB?(v/MB).toFixed(1)+' MB':Math.ceil(v/1024)+' KB'
const blank=()=>({file:null,url:'',mode:'file'})
const color=(v,d)=>/^#[\da-f]{6}$/i.test(v)?v:d
export function StudioButton({mini,open}){
 return <button aria-label="Dựng video" title="Dựng video" className={mini?'icon topBtn studioQuick':'row studioLaunch'} onClick={open}>
  <Clapperboard/>{!mini&&<>Dựng video<Sparkles/></>}
 </button>
}
function Author({item}){
 return <small className="vAuthor"><UserRound/>{item.creator}{item.mine&&' · Bạn'}</small>
}
function Shelf({items,styles,children}){
 const [my,filter]=useState(false),[query,type]=useState('')
 const search=query.trim().toLocaleLowerCase('vi')
 const filtered=items.filter(item=>(!my||item.mine)&&[item.creator,item.title,item.name,styles?.find(s=>s.id===item.style_id)?.name].some(value=>value?.toLocaleLowerCase('vi').includes(search)))
 return <>
  <div className="shelfBar">
   <div className="vSwitch">
    <button type="button" aria-pressed={!my} onClick={()=>filter(false)}><UsersRound/>Kho chung</button>
    <button type="button" aria-pressed={my} onClick={()=>filter(true)}><UserRound/>Của tôi</button>
   </div>
   <label><Search/><input type="search" value={query} onChange={e=>type(e.target.value)} placeholder="Tìm theo tên hoặc người tạo" aria-label="Tìm trong kho"/></label>
  </div>
  {filtered.length?children(filtered):<div className="vEmpty"><FolderOpen/><strong>Chưa có mục phù hợp.</strong>
   <button className="vText" onClick={()=>{filter(false);type('')}}>Xem cả kho</button></div>}
 </>
}
function Upload({source,set,learn,movies,maxSeconds=EDIT_SECONDS}){
 const ref=useRef(null)
 const [hover,over]=useState(false)
 const file=source.file
 const pick=f=>{if(f)set({...source,file:f,mode:'file'})}
 return <div className="videoSource">
  <div className="vSwitch pickSource">
   <button type="button" onClick={()=>set({...source,mode:'file'})} aria-pressed={source.mode==='file'}><CloudUpload/>Tải tệp lên</button>
   <button type="button" onClick={()=>set({...source,mode:'url'})} aria-pressed={source.mode==='url'}><Link2/>Dán link</button>
   {movies.length>0&&<button type="button" onClick={()=>set({...source,mode:'shared'})} aria-pressed={source.mode==='shared'}><FolderOpen/>Kho chung</button>}
  </div>
  <input ref={ref} hidden type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v" onChange={e=>{pick(e.target.files[0]);e.target.value=''}}/>
  {source.mode==='file'?<button type="button" className={'dropVideo'+(hover?' over':'')} onClick={()=>ref.current.click()}
   onDragOver={e=>{e.preventDefault();over(true)}} onDragLeave={()=>over(false)}
   onDrop={e=>{e.preventDefault();over(false);pick(e.dataTransfer.files[0])}}>
   {file?<><FileVideo2/><strong>{file.name}</strong><small>{size(file.size)} · Chọn tệp khác</small></>:<>
    <span className="filmStack"><Video/></span><strong>Chọn video {learn?'mẫu':'gốc'}</strong>
    <small>Hoặc kéo và thả tệp vào đây</small>
   </>}
  </button>:source.mode==='shared'?<div className="sharedSource">
   <label><span className="vSelect">
    <select aria-label={learn?'Video mẫu từ kho':'Video gốc từ kho'} required value={movies.some(m=>m.id===source.result)?source.result:''} onChange={e=>set({...source,result:e.target.value})}>
     <option value="">Chọn thành phẩm trong kho</option>
     {movies.map(m=><option value={m.id} key={m.id} disabled={m.qa?.duration>maxSeconds||Number(m.result_bytes)>2*1024**3}>{m.title} · {m.creator} · {time(m.created)}</option>)}
    </select><ChevronDown/>
   </span></label>
   <small>Dùng bản sao trong kho. Thành phẩm đã lưu vẫn giữ nguyên.</small>
   {!movies.length&&<small>Video không còn trong kho. Hãy chọn nguồn khác.</small>}
  </div>:<div className="vLink"><input type="url" required aria-label={learn?'Link video mẫu':'Link video gốc'} placeholder="https://…" value={source.url} onChange={e=>set({...source,url:e.target.value})}/>
   <small>Google Drive cho phép tải bằng link, TikTok, YouTube hoặc tệp HTTPS. Nếu không tải được, hãy chọn tệp.</small></div>}
  <small className="vLimits">MP4, MOV, WebM · Tối đa 2 GB, 4K và {maxSeconds/60} phút mỗi tệp</small>
 </div>
}
function Poster({style}){
 const look=style.dna.look
 return <div className="vPoster" style={{'--v1':color(look.panel,'#163cbe'),'--v2':color(look.accent,'#59e4ff')}} aria-hidden="true">
  <div><Clapperboard/></div><i/><i/><i/>
 </div>
}
function Card({style:s,use,action,preview,attach}){
 const [edit,change]=useState(false),[value,set]=useState(s.name)
 return <article className="styleCard">
  <div className="styleIntro"><SampleCover style={s} preview={preview} placeholder={<Poster style={s}/>}/><div>
   {edit?<form className="vInline" onSubmit={async e=>{e.preventDefault();if(await action('/styles/'+s.id,'PATCH',{name:value}))change(false)}}>
    <input maxLength={64} required value={value} aria-label="Đổi tên phong cách" onChange={e=>set(e.target.value)}/><button aria-label="Lưu tên"><Check/></button>
   </form>:<div className="vTitle"><b>{s.name}</b>{s.canManage&&<button onClick={()=>{set(s.name);change(true)}} aria-label="Đổi tên"><Pencil/></button>}</div>}
   <Author item={s}/>
   <small>Đã dùng {s.uses} lần · DNA v{s.version}</small>
  </div></div>
  <p>{s.dna.summary}</p>
  <div className="vChips"><span>{Math.round(s.dna.look.bpm)} BPM</span><span>{Number(s.dna.look.shotSeconds.toFixed(1))} giây/cảnh</span><span>10 nhóm</span></div>
  <SampleActions style={s} preview={preview} attach={attach}/>
  <details><summary>Xem DNA phong cách</summary>
   <small>Học lúc {time(s.created)}{s.metrics?.duration!=null&&' · '+s.metrics.duration+' giây mẫu'}</small>
   {Object.entries(s.dna.traits).map(([id,item])=><p key={id}><b>{labels[id]}</b> · {item.rule} {item.basis!=='observed'&&<small>{item.basis==='unknown'?'Chưa rõ':'Ước tính'}</small>}</p>)}
  </details>
  <button className="primary" onClick={()=>use(s.id)}>Dùng phong cách này<ArrowRight/></button>
 </article>
}
function Result({job:j,style,action,use,album,retry}){
 const base='/jobs/'+j.id
 const [note,write]=useState(''),[confirm,ask]=useState(false),[notice,flash]=useState('')
 const rate=async(rating,rule='')=>{if(await action(base+'/feedback','POST',{note:rule,rating})){write('');flash(rule?'Đã lưu vào Sổ bài học dùng chung của mẫu này.':'Đã ghi nhận đánh giá.')}}
 const rendered=j.kind==='edit'&&j.status==='ok',qa=j.qa
 return <article className={'vResult '+j.status}>
  {rendered&&<video controls playsInline preload="none" poster={'/api/studio'+base+'/poster'} src={'/api/studio'+base+'/file'}/>}
  <div className="vOutcome">
   <div className="vTitle"><b>{j.reused?style?.name:j.title}</b>
    {j.status!=='running'&&j.canManage&&<button aria-label="Xóa khỏi danh sách" onClick={()=>ask(!confirm)}><Trash2/></button>}
   </div>
   <Author item={j}/>
   <small>{j.kind==='learn'?'Học mẫu':style?.name||'Dựng theo mẫu'} · {time(j.created)}</small>
   {confirm&&<div className="confirmVideo">{rendered?'Xóa vĩnh viễn MP4 này khỏi kho của tất cả tài khoản?':'Ẩn lượt này với tất cả tài khoản? Phong cách đã lưu vẫn còn.'}
    <button onClick={()=>action(base,'DELETE')}>Xác nhận</button><button onClick={()=>ask(false)}>Giữ lại</button>
   </div>}
   <Progress job={j} action={action}/>
   {j.retry_url&&<button className="vText" onClick={()=>retry(j)}><RefreshCw/>Mở lại link để học mẫu</button>}
   {j.status==='running'&&<><small>Có thể đóng cửa sổ này và xem lại ở Thành phẩm.</small>{j.canManage&&<button className="vText" onClick={()=>{if(j.mine||window.confirm('Dừng lượt xử lý của '+j.creator+'?'))action(base+'/stop','POST',{})}}>Dừng tác vụ</button>}</>}
   {rendered&&<>
    <div className="vChips"><span>{qa.width} × {qa.height}</span><span>{qa.duration} giây</span><span>{size(Number(j.result_bytes))}</span></div>
    {qa.track&&<details className="audioReceipt"><summary>{{kim:'Giọng đọc'+(qa.track.voiceModel?' '+voiceLabel(qa.track.voiceModel):''),voice:'Voice tải lên',original:'Tiếng gốc'}[qa.track.type]} · {qa.track.used.length} cảnh Drive</summary>
     <p>Đã đối chiếu {qa.track.duration} giây tiếng với nguồn. AI đã chọn {qa.track.used.length}/{qa.track.offered} cảnh.</p>
     <small>{qa.track.used.join(' · ')}</small>
    </details>}
    <SaveMovie job={j} album={album}/>
    <details><summary>{qa.engine==='autonomous'?'AI tự dựng':'Bộ dựng cũ'} · Đã áp {j.applied.length} bài</summary>
     {qa.engine==='autonomous'?<>
      <p>{qa.confirmed?'Đã xác nhận':'Đã yêu cầu'} {modelLabel(qa)}. {qa.mode==='original'?'Đã giao video mẫu gốc.':'Đã giao DNA lưu sẵn.'} Master prompt {qa.prompt==='personal'?'riêng của lượt này':'mặc định'+(qa.promptVersion?' · Bản '+qa.promptVersion:'')}.</p>
      {Object.entries(qa.views).map(([key,v])=><p key={key}>{{'GOC':'Video gốc','MAU':'Video mẫu','draft':'Bản nháp','VIDEO_FINAL.mp4':'Thành phẩm',TIENG:'Âm thanh'}[key]||key} · {v.views} lượt AI xem · {v.images} ảnh · {v.audio} đoạn tiếng</p>)}
      <p>{qa.commands} thao tác xử lý thành công. {qa.passes>1?'AI đã nhận lại bản xuất để sửa lỗi kỹ thuật.':''}</p>
      <p>Đã kiểm tra {qa.frames} khung hình · H.264 và AAC · Đỉnh âm {qa.peakDb} dBFS.</p>
     </>:<>
      <p>Phiên bản cũ dùng AI lập kế hoạch theo DNA. Bộ dựng có sẵn của app thực hiện kế hoạch và xuất MP4.</p>
      <p>{j.beauty?'Làm đẹp '+j.beauty+'/5':'Tắt làm đẹp'} · Đã chỉnh {qa.portrait.retouchedFrames}/{qa.frames} khung hình. {qa.portrait.protectedFrames>0?'Bảo vệ '+qa.portrait.protectedFrames+' khung hình.':''}</p>
      <p>{qa.captions} cụm phụ đề · {qa.stickersSeen} sticker · {qa.matchedSounds} âm thanh khớp · Thiếu {qa.missingSounds}</p>
     </>}
     {j.applied.map(l=><p key={l.id}>Bài {l.id.substring(0,8)}{l.creator&&' · '+l.creator} · {l.rule}</p>)}
    </details>
   </>}
   {j.kind==='learn'&&j.status==='ok'&&style&&<button className="vText" onClick={()=>use(style.id)}>Dựng với phong cách này<ArrowRight/></button>}
   {j.status==='ok'&&<details className="vFeedback"><summary>Đánh giá và góp ý {j.rating?' · Đã đánh giá':''}</summary>
    <small>{j.positive} đúng ý · {j.negative} cần sửa · Mỗi người có một đánh giá.</small>
    <small>Góp ý bằng chữ được dùng chung và áp dụng cho các lượt dựng cùng mẫu hoặc DNA.</small>
    <textarea rows="2" maxLength={320} placeholder="Ví dụ, giảm âm lượng nhạc nền" value={note} onChange={e=>write(e.target.value)}/>
    <div className="vInline"><button aria-pressed={j.rating===1} onClick={()=>rate(1,note)}><ThumbsUp/>Đúng ý</button>
    <button aria-pressed={j.rating===-1} onClick={()=>rate(-1,note)}><ThumbsDown/>Cần sửa</button></div>
    {(notice||j.feedback)&&<small role="status">{notice||j.feedback}</small>}
   </details>}
  </div>
 </article>
}
function sendPart(id,offset,blob,update,signal){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const req=new XMLHttpRequest()
  const abort=()=>req.abort()
  req.open('PUT','/api/studio/uploads/'+id+'?offset='+offset)
  req.setRequestHeader('X-Shin-Su','media')
  req.setRequestHeader('Content-Type','application/octet-stream')
  req.responseType='json'
  req.upload.onprogress=e=>update(offset+e.loaded)
  req.onload=()=>req.status===200&&req.response?.written===offset+blob.size?resolve(req.response.written):reject(Error(req.response?.message||'Không tải được video.'))
  req.onerror=()=>reject(Error('Mất kết nối khi tải video.'))
  req.onabort=()=>reject(new DOMException('Đã hủy','AbortError'))
  req.onloadend=()=>signal.removeEventListener('abort',abort)
  signal.addEventListener('abort',abort,{once:true})
  req.send(blob)
 })
}
async function transfer(file,progress,signal,sample=false){
 if(!file||!file.size||file.size>2048*MB)throw Error('Chọn một tệp có dung lượng tối đa 2 GB.')
 const {id}=await call('/uploads','POST',{size:file.size,sample})
 try{
  let offset=0
  const start=performance.now()
  const update=bytes=>{
   const elapsed=(performance.now()-start)/1000
   progress({percent:Math.min(99,Math.floor(bytes*100/file.size)),remainingSeconds:bytes&&elapsed>.25?Math.ceil((file.size-bytes)*elapsed/bytes):null})
  }
  while(offset<file.size){
   offset=await sendPart(id,offset,file.slice(offset,offset+8*MB),update,signal)
   update(offset)
  }
  progress(null)
  return id
 }catch(e){await call('/uploads/'+id,'DELETE').catch(()=>{});throw e}
}
export function Studio({close,admin=false,usage}){
 const [watch,preview]=useState(null)
 const [editingMaster,setEditingMaster]=useState(false)
 const ref=useRef(null),cancel=useRef(),lock=useRef(false)
 const [tab,show]=useState(()=>location.hash.startsWith('#/p/')?'results':'edit'),[data,set]=useState(null),[adding,create]=useState(false)
 const [fresh,usingNew]=useState(true),[brief,extra]=useState(''),[sample,setSample]=useState(blank), [briefName,fileLabel]=useState(''),[reading,read]=useState(false)
 const [pasting,paste]=useState(false)
 const [file,media]=useState(blank),[source,load]=useState(blank),[name,rename]=useState(''),[note,write]=useState('')
 const [chosen,select]=useState(''),[beauty,level]=useState(4),[protect,guard]=useState(false)
 const [error,warn]=useState(''),[busy,sending]=useState(false),[progress,setProgress]=useState(null)
 const styles=data?.styles||[],jobs=data?.jobs||[]
 const features=data?.features
 const album=useAlbum(features?.shortcut)
 const tabs=[['library','Phong cách',Layers],['edit','Dựng video',Film]]
 if(features?.voices)tabs.push(['voices','Tạo voice',Mic])
 if(features?.drive)tabs.push(['drive','Drive',Cloud])
 tabs.push(['results','Thành phẩm',FolderOpen])
 const movies=jobs.filter(j=>j.kind==='edit'&&j.status==='ok')
 const running=jobs.some(j=>j.status==='running'),active=jobs.filter(j=>j.mine&&j.status==='running')
 const queued=active.filter(j=>j.progress?.position).length
 const summary=(active.length-queued)+' đang chạy · '+queued+' đang chờ'
 const selected=styles.find(s=>s.id===chosen)||styles[0]
 const epoch=useRef(0)
 const refresh=async()=>{
  const seq=++epoch.current,result=await call()
  if(seq===epoch.current)set(result)
  return result
 }
 useEffect(()=>{
  const el=ref.current;el.showModal();refresh().catch(e=>warn(e.message))
  return()=>{el.close();cancel.current?.abort()}
 },[])
 useEffect(()=>{
  if(!data?.revision)return
  let live=true,timer,fetching=false
  async function poll(){
   if(!live||fetching)return
   clearTimeout(timer);fetching=true
   try{
    const tick=await call('/sync')
    if(!live)return
    if(tick.revision!==data.revision)await refresh()
    else if(tick.running.length)set(prev=>prev?.revision!==tick.revision?prev:{...prev,jobs:prev.jobs.map(j=>{
     const info=tick.running.find(t=>t.id===j.id)
     return j.status==='running'&&info?{...j,...info}:j
    })})
   }catch(e){if(live)warn(e.message)}
   finally{
    fetching=false
    if(live)timer=setTimeout(poll,document.hidden?15000:running?1500:5000)
   }
  }
  const resume=()=>{if(!document.hidden)poll()}
  document.addEventListener('visibilitychange',resume)
  timer=setTimeout(poll,running?1400:4500)
  return()=>{live=false;clearTimeout(timer);document.removeEventListener('visibilitychange',resume)}
 },[data?.revision,running])
 function open(next){show(next);warn('');ref.current.scrollTop=0}
 function choose(id){usingNew(false);select(id);open('edit')}
 async function action(path,method,body){
  try{warn('');await call(path,method,body);await refresh();return true}catch(e){warn(e.message);return false}
 }
 const learn=tab==='library'
 const addingNow=learn&&(!!adding||!styles.length)
 const repair=learn&&typeof adding==='object'?adding:null
 function retry(job){
  if((file.file||file.url||file.result||name)&&!window.confirm('Thay bản nháp học mẫu bằng link của lượt này?'))return
  media({...blank(),mode:'url',url:job.retry_url});rename(job.title);create(true);open('library')
 }
 function attach(item){
  media(blank());rename(item.name);create(item);open('library')
 }
 function leaveLearn(){
  if(repair){media(blank());rename('')}
  create(false)
 }
 const s=useSound(tab,data?.revision,features?.kim,transfer)
 const themed=tab==='edit'&&s.mode!=='standard',narration=themed&&s.mode==='narration'

 function switchMode(next){
  if(busy)return
  s.change(next);warn('')
  if(next!=='standard'&&selected){usingNew(false);select(selected.id)}
 }
 const direct=!learn&&!themed&&(fresh||!selected)
 async function submit(e){
  e.preventDefault()
  if(lock.current||reading)return
  if(themed&&!selected){warn('Cần chọn DNA đã lưu để dựng từ kho cảnh.');return}
  const skip=narration&&s.type!=='voice'
  const video=learn?file:narration?{mode:'file',file:s.audio}:source
  if(!learn&&new TextEncoder().encode(brief).length>65536){warn('Master prompt tối đa 64 KB.');ref.current?.scrollTo(0,0);return}
  const payload=learn?{kind:'learn',name,repair:repair?.id}:{kind:'edit',style:direct?undefined:selected.id,beauty,protect,note,brief,title:video.mode==='shared'?movies.find(m=>m.id===video.result)?.title:video.mode==='file'?video.file?.name?.replace(/\.[^.]*$/,'').substring(0,100):direct?'Dựng theo mẫu':selected.name}
  if(themed){
   payload.track={mode:narration?s.type==='voice'?'voice':'kim':'original',filter:s.filter}
   if(skip){
    if(s.type==='saved'){
     const voice=s.voices.find(v=>v.id===s.voice&&v.status==='ok')
     if(!voice){warn('Hãy chọn bản đọc.');return}
     payload.track.voice=voice.id;payload.title=voice.title
    }else{
     if(!s.form.voiceModel){warn('Hãy tạo và chọn giọng riêng trước.');return}
     if(!s.form.script.trim()){warn('Hãy dán kịch bản.');return}
     Object.assign(payload.track,s.form)
     payload.title=s.form.title.trim()||'Lời đọc · '+selected.name
    }
   }
  }
  const pending=[]
  cancel.current=new AbortController()
  lock.current=true;sending(true);setProgress(!skip&&video.mode==='file'?{percent:0}:null);warn('')
  try{
   for(const input of (skip?[]:direct?[sample,video]:[video])){
    if(input.mode==='shared'?!movies.some(m=>m.id===input.result):input.mode==='url'?!input.url.trim():!input.file)throw Error('Vui lòng chọn '+(input===sample||learn?'video mẫu.':narration?'tệp giọng đọc.':'video gốc.'))
   }
   const send=async(input,isSample)=>{
    cancel.current.signal.throwIfAborted()
    if(input.mode==='url')return {url:input.url.trim()}
    if(input.mode==='shared'){
     const {id}=await call('/uploads','POST',{result:input.result,sample:isSample,learning:learn})
     pending.push(id)
     return {upload:id}
    }
    const showProgress=p=>setProgress(p?{...p,label:isSample||learn?'Đang tải mẫu':narration?'Đang tải giọng đọc':'Đang tải video gốc'}:null)
    showProgress({percent:0})
    const upload=await transfer(input.file,showProgress,cancel.current.signal,isSample)
    pending.push(upload)
    return {upload}
   }
   if(direct)payload.reference=await send(sample,true)
   if(!skip)Object.assign(payload,await send(video,false))
   cancel.current.signal.throwIfAborted()
   await call('/jobs','POST',payload)
   pending.length=0
   if(learn){media(blank());rename('');create(false)}else{if(narration)s.reset();load(blank());write('');extra('');setSample(blank());fileLabel('');paste(false)}
   await refresh();open('results')
  }catch(e){warn(e.name==='AbortError'?'Đã dừng tải lên.':e.message);ref.current?.scrollTo(0,0)}
  finally{await Promise.allSettled(pending.map(id=>call('/uploads/'+id,'DELETE')));lock.current=false;sending(false)}
 }
 return <><dialog className="studio" aria-label="Dựng video" ref={ref} onCancel={e=>{if(busy)e.preventDefault();else close()}} onClick={e=>{if(e.target===ref.current&&!busy)close()}}>
  <div className="studioBody">
   <div className="vHead">
    <div className="vBrand"><span><Clapperboard/></span><div><h2>Dựng video</h2><small>{modelLabel(data)}</small></div></div>
    {usage&&<UsageButton usage={usage} studio/>}
    <button className="icon" disabled={busy} onClick={close} aria-label="Đóng"><X/></button>
   </div>
   <div className="vTabs">
    {tabs.map(([key,label,Icon])=><button key={key} aria-pressed={tab===key} disabled={busy} onClick={()=>{leaveLearn();open(key)}}><Icon/>{label}{running&&key==='results'&&<i className="dot"/>}</button>)}

   </div>
   <div className="videoInner">
    {error&&<div className="error" role="alert">{error}<button onClick={()=>{warn('');refresh().catch(e=>warn(e.message))}}><RefreshCw/></button></div>}
    {!data&&!error&&<p>Đang mở kho phong cách…</p>}
    {active.length>0&&tab!=='results'&&<button className="vBanner" onClick={()=>open('results')}><RefreshCw className="spinning"/>{active.length===1?<ProgressSummary job={active[0]}/>:<span>Lượt của bạn · {summary}</span>}<ArrowRight/></button>}
    {features?.voices&&tab==='voices'&&<Voices s={s} admin={admin} use={key=>{switchMode('narration');s.useVoice(key);open('edit')}}/>}
    {features?.drive&&tab==='drive'&&<Drive s={s} use={()=>{switchMode(s.mode==='original'?'original':'narration');open('edit')}}/>}
    {data&&learn&&!addingNow&&<>
     <div className="vLead"><div><h3>Kho phong cách</h3><small>{styles.length} DNA dùng chung</small></div>
      <button className="primary" onClick={()=>create(true)}><Plus/>Học mẫu mới</button></div>
     <Shelf items={styles}>{list=><div className="vCards">{list.map(s=><Card key={s.id} style={s} use={choose} action={action} preview={preview} attach={attach}/>)}</div>}</Shelf>
    </>}
    {data&&(addingNow||tab==='edit')&&<form onSubmit={submit}>
     {!learn&&features?.drive&&<VideoModes s={s} set={switchMode}/>}
     {!learn&&<div className="directorLine"><Sparkles/><div><strong>AI tự dựng video</strong><small>{themed?(narration?'AI chọn cảnh từ Drive theo lời đọc, áp DNA và chỉnh hình theo Master prompt.':'Giữ trọn tiếng của video, thay phần hình bằng cảnh Drive theo DNA. Tối đa 5 phút.')+' Thành phẩm dùng chung.':'Mọi tài khoản đều xem và tải được thành phẩm. Bạn có thể dùng prompt mặc định hoặc prompt riêng.'}</small></div></div>}
     {addingNow&&!!styles.length&&<button type="button" className="vText backStyles" onClick={leaveLearn}><ArrowLeft/>Về kho phong cách</button>}
     <fieldset disabled={busy} className="vForm">
      {learn?<div className="learnIntro">
       <span className="vBadge"><Sparkles/>DNA phong cách</span>
       {repair?<><h3>Gắn lại video mẫu</h3><p>Chọn đúng tệp hoặc link ban đầu. Ứng dụng sẽ kiểm tra video và giữ nguyên DNA, không phân tích lại.</p></>:<><h3>Học một lần,<br/>dựng nhiều video</h3>
       <p>Lưu cách cắt cảnh, chuyển động, kiểu chữ, màu sắc và âm thanh từ video mẫu.</p></>}
       <small><ShieldCheck/>Kho chung lưu bản xem trước có tiếng và link công khai nếu có. Tệp tải lên ban đầu sẽ được dọn.</small>
       <div className="vArt" aria-hidden="true"><img src="/movie.svg" alt=""/><i/><i/><i/></div>
      </div>:<div className="editOptions">
       {themed?<strong>DNA đã lưu</strong>:styles.length>0?<div className="vSwitch referenceMode"><button type="button" aria-pressed={direct} onClick={()=>usingNew(true)}>Video mẫu</button><button type="button" aria-pressed={!direct} onClick={()=>choose(selected.id)}>DNA đã lưu</button></div>:<strong>Video mẫu</strong>}
       {direct?<div className="inlineSample">
        <Upload movies={movies} source={sample} set={setSample} learn/>
        <small>Mẫu này chỉ dùng cho lượt dựng hiện tại.</small>
       </div>:!selected?<button type="button" className="audioBtn" onClick={()=>open('library')}>Học phong cách đầu tiên<ArrowRight/></button>:<>
        <label>Phong cách<span className="vSelect"><select value={selected.id} onChange={e=>select(e.target.value)}>{styles.map(s=><option value={s.id} key={s.id}>{s.name} · {s.creator}</option>)}</select><ChevronDown/></span></label>
        <SampleActions style={selected} preview={preview} attach={attach}/>
        <small className="vReuse"><Check/>Dùng DNA đã lưu, bỏ qua bước học mẫu.</small>
       </>}
       <details className="beautyGroup" open={window.innerWidth>690&&window.innerHeight>740}><summary><ScanFace/>Làm đẹp nhân vật · {beauty&&!protect?beauty+'/5':'Tắt'}</summary>
       <div className="beautyPicks">{[[0,'Tắt'],[3,'Tự nhiên'],[4,'Tươi tắn'],[5,'Mạnh']].map(([n,l])=><button type="button" disabled={protect} aria-pressed={n===(protect?0:beauty)} key={n} onClick={()=>level(n)}>{n?n+'/5':'Tắt'}{n>0&&<small>{l}</small>}</button>)}</div>
       <small>{beauty&&!protect?'Cân sáng và làm mịn từng vùng, giữ nét mặt thật.':'Không chỉnh da, mắt, môi hay răng.'}</small>
       <label className="vCheck"><input type="checkbox" checked={protect} onChange={e=>guard(e.target.checked)}/>Giữ nguyên mặt và màu khi thử mỹ phẩm</label>
       {protect&&<small>Tắt làm đẹp và chỉnh màu trên toàn bộ video này.</small>}</details>
       {themed&&<Scenes s={s}/>}
      </div>}
      <div className="vInput">
       {narration?<SoundInput s={s}/>:<>{learn?<label>Tên phong cách<input readOnly={!!repair} required maxLength={64} placeholder="Ví dụ: Review sản phẩm nhịp nhanh" value={name} onChange={e=>rename(e.target.value)}/></label>:<strong>{themed?'Video cần lấy tiếng gốc':'Video gốc cần dựng'}</strong>}
       <Upload movies={movies} source={learn?file:source} set={learn?media:load} learn={learn} maxSeconds={learn?LEARN_SECONDS:EDIT_SECONDS}/></>}
       {!learn&&<div className="promptBox">
        <div className="promptRow"><strong>Master prompt</strong><span>{reading?'Đang đọc…':brief.trim()?'Tùy chỉnh':'Mặc định'}</span>
         <button type="button" disabled={reading} className="pasteBrief" aria-expanded={pasting} onClick={()=>paste(!pasting)}>{pasting?'Ẩn ô nhập':brief?'Xem và sửa':'Dán prompt'}</button>
        </div>
        {admin&&<button type="button" className="masterOpen" aria-haspopup="dialog" disabled={reading} onClick={()=>setEditingMaster(true)}><ShieldCheck/>Xem/sửa Master prompt mặc định<Pencil/></button>}
        {pasting&&<textarea aria-label="Master prompt của bạn" placeholder="Dán prompt ở đây, tối đa 64 KB. Để trống để dùng mặc định." rows={4} value={brief} disabled={reading} onChange={e=>{extra(e.target.value);fileLabel('')}}/>}
        <label className="chooseBrief"><FileText/>{briefName||'Chọn tệp .txt hoặc .md'}
         <input type="file" accept=".txt,.md" aria-label="Chọn master prompt" disabled={reading} onChange={async e=>{
          const t=e.target.files?.[0]
          e.target.value=''
          if(!t)return
          read(true);warn('')
          try{
           if(t.size>65536||!(/\.(txt|md)$/i.test(t.name)))throw Error('Chọn tệp .txt hoặc .md tối đa 64 KB.')
           const contents=new TextDecoder('utf-8',{fatal:true}).decode(await t.arrayBuffer()).trim()
           if(!contents||contents.includes('\0'))throw Error('Tệp hướng dẫn cần có nội dung văn bản.')
           extra(contents);fileLabel(t.name)
          }catch(err){warn(err instanceof TypeError?'Hãy lưu tệp văn bản với bảng mã UTF-8.':err.message)}
          finally{read(false)}
         }}/>
        </label>
        {brief&&<button type="button" className="vText" disabled={reading} onClick={()=>{extra('');fileLabel('');paste(false)}}>Dùng lại prompt mặc định</button>}
        <details className="vExtra" open={!!note}>
         <summary>Ghi chú cho AI <small>(tùy chọn)</small></summary>
         <textarea aria-label="Ghi chú cho AI" placeholder="Ví dụ: Giữ nguyên đoạn giới thiệu giá." rows={2} maxLength={1200} value={note} onChange={e=>write(e.target.value)}/>
        </details>
       </div>}
       {busy&&progress&&<UploadMeter value={progress}/>}
       <button className="primary vSubmit" disabled={busy||reading||(themed&&!selected)||(narration&&s.type==='kim'&&s.busy)}>{busy?<><RefreshCw className="spinning"/>{progress?'Đang tải lên…':'Đang gửi yêu cầu…'}</>:repair?<><Check/>Gắn lại mẫu</>:learn?<><Sparkles/>Học phong cách</>:<><WandSparkles/>Dựng video MP4</>}</button>
      </div>
     </fieldset>
     {busy&&<button className="vText" type="button" onClick={()=>cancel.current?.abort()}>Hủy tải lên</button>}
    </form>}
    {data&&tab==='results'&&<>
     {active.length>0&&<div className="vParallel">
      <strong aria-live="polite">Lượt của bạn · {summary}</strong>
      <button className="vText" onClick={()=>{create(true);open('library')}}><Plus/>Học thêm mẫu</button>
      <button className="vText" onClick={()=>open('edit')}><Plus/>Dựng thêm video</button>
     </div>}
     {features?.channelProjects&&<ChannelProjects/>}
     {!jobs.length&&<div className="vEmpty"><Film/><h3>Chưa có lượt xử lý</h3><p>Video đã dựng và lịch sử học mẫu sẽ hiện ở đây.</p></div>}
     {jobs.length>0&&<Shelf items={[...jobs].sort((a,b)=>Number(b.status==='running')-Number(a.status==='running'))} styles={styles}>{list=>list.map(j=><Result key={j.id} job={j} style={styles.find(s=>s.id===j.style_id)} action={action} use={choose} album={album} retry={retry}/>)}</Shelf>}
    </>}
   </div>
  </div>
 </dialog>
 {styles.filter(item=>item.id===watch).map(item=><SamplePlayer key={item.id} style={item} close={()=>preview(null)} choose={choose}/>)}
 {admin&&editingMaster&&<MasterEditor close={()=>setEditingMaster(false)}/>}</>
}
