import React,{useState,useRef,useEffect} from 'react'
import {Images,Download,RefreshCw,Share,Check,ArrowUpRight,Zap} from 'lucide-react'
import {api,time} from './accounts'
import {browserId,canShareMP4,installer,loadMovie,platform,shortcutURL,showMovie} from './album.mjs'

export function useAlbum(shortcut=false){
 const [os]=useState(()=>platform(navigator))
 const [device]=useState(()=>os==='desktop'?null:browserId())
 const [pref,set]=useState(null)
 useEffect(()=>{
  if(os!=='ios'||!shortcut)return
  let live=true
  fetch('/api/studio/album/setting',{headers:{'X-Shin-Device':device},cache:'no-store',credentials:'same-origin'})
   .then(r=>r.ok?r.json():null).then(data=>{if(live&&data?.pref)set(p=>p??data.pref)}).catch(()=>{})
  return ()=>{live=false}
 },[device,os,shortcut])
 return {device,os,pref,set,shortcut}
}

export function SaveMovie({job,album}){
 const src='/api/studio/jobs/'+job.id+'/file'
 if(album.os==='desktop')return <a className="primary vDownload" download="VIDEO_FINAL.mp4" href={src+'?download=1'}><Download/>Tải VIDEO_FINAL.mp4</a>
 return <MobileSave job={job} album={album} src={src}/>
}

function MobileSave({job,album:{os,device,pref,set,shortcut},src}){
 const ios=os==='ios',canInstall=ios&&shortcut,quick=canInstall&&pref?.enabled
 const [phase,change]=useState('idle'),[info,say]=useState(''),[answer,ask]=useState(''),[open,expand]=useState(false)
 const state=useRef({}),s=state.current
 const canShare=canShareMP4(navigator)
 const busy=phase==='loading'||phase==='working'
 const useLink=phase==='unsupported'||!canShare
 const record=(event,mode)=>api('/studio/jobs/'+job.id+'/album','POST',{device,event,mode})
 const report=(event,mode)=>record(event,mode).catch(()=>{})
 function clear(){
  clearTimeout(s.timer)
  s.file=s.ticket=null
 }
 useEffect(()=>{
  s.live=true
  return ()=>{s.live=false;s.controller?.abort();clear()}
 },[])
 function remember(kind,value){
  clear();s[kind]=value
  s.timer=setTimeout(()=>{
   clear()
   if(s.live){change('idle');say('Đã hết thời gian chờ. Chạm lại để lưu.')}
  },kind==='file'?180000:105000)
 }
 async function update(event,mode='shortcut'){
  if(s.locked)return
  s.locked=true;clear();change('working')
  try{
   const result=await record(event,mode)
   set(result.pref)
   ask('');expand(false)
   if(event==='enable')say('Đã bật lưu nhanh. Chạm “Lưu vào Ảnh” để mở Phím tắt.')
   else if(event==='disable')say('Đã chuyển sang bảng chia sẻ.')
   else if(event==='saved')say('Đã ghi nhận video có trong Ảnh.')
   else if(mode==='shortcut')say('Đã tắt lưu nhanh. Chạm “Lưu vào Ảnh” để thử bằng bảng chia sẻ.')
   else {expand(true);say(canInstall?'Thử lưu bằng Phím tắt hoặc mở video trong Safari.':ios?'Hãy mở video bằng Safari rồi chọn Chia sẻ → Lưu video.':'Hãy mở video bằng trình duyệt của máy.')}
  }catch(e){say(e.message)}
  finally{s.locked=false;change('idle')}
 }
 async function start(mode){
  if(s.locked)return
  s.locked=true
  ask('');say('')
  const direct=mode==='shortcut'
  let phaseAfter='idle'
  try{
   if(direct){
    let url=s.ticket
    if(!url){
     change('loading')
     const result=await record('start','shortcut')
     if(!s.live)return
     url=shortcutURL(result.ticket)
     if(navigator.userActivation?.isActive===false||document.hidden){
      remember('ticket',url);phaseAfter='launch'
      say('Video đã sẵn sàng. Chạm để mở Phím tắt.')
      return
     }
    }
    clear()
    window.location.assign(url)
    ask(mode)
    return
   }
   const fresh=!s.file
   if(fresh){
    clear()
    report('start',mode)
    if(!canShare){phaseAfter='unsupported';return}
    change('loading')
    s.controller=new AbortController()
    const file=await loadMovie(job,s.controller.signal)
    if(!s.live)return
    remember('file',file)
   }
   clearTimeout(s.timer)
   const result=document.hidden?'ready':await showMovie(navigator,s.file,fresh)
   if(!s.live)return
   if(result==='ready'){
    remember('file',s.file);phaseAfter='ready'
    say('Video đã sẵn sàng. Chạm thêm một lần để mở bảng chia sẻ.')
    return
   }
   clear()
   report(result==='unsupported'?'failed':result,mode)
   if(result==='handed')ask(mode)
   if(result==='cancel')say('Đã hủy. Bạn có thể lưu lại khi cần.')
   if(result==='unsupported'){phaseAfter='unsupported';expand(true)}
  }catch(e){
   clear()
   if(s.live){
    if(e.name==='AbortError'){report('cancel',mode);say('Đã dừng chuẩn bị video.')}
    else{report('failed',mode);say(e instanceof TypeError?'Không thể kết nối. Vui lòng thử lại.':e.message)}
   }
  }finally{
   s.controller=null;s.locked=false
   if(s.live)change(phaseAfter)
  }
 }
 const direct=quick&&phase!=='ready'&&phase!=='unsupported'
 const label=phase==='loading'?(direct?'Đang mở Phím tắt…':'Đang chuẩn bị video…'):phase==='working'?'Đang ghi nhớ…':phase==='launch'?'Mở Phím tắt':phase==='ready'?'Mở bảng chia sẻ':'Lưu vào Ảnh'
 const tip=direct?'Mở Shin Su Album và cho phép thêm video vào Ảnh khi iPhone hỏi.':
  ios?'Trong bảng chia sẻ, kéo lên và chọn “Lưu video”.':'Chọn ứng dụng Ảnh hoặc Thư viện nếu máy hỗ trợ lưu video.'
 return <div className="albumSave">
  {useLink&&!direct?<a className="primary vDownload" href={src} target="_blank" rel="noopener"><ArrowUpRight/>Mở video để lưu</a>:
   <button className="primary vDownload" type="button" disabled={busy} onClick={()=>start(direct?'shortcut':'share')}>
    {busy?<RefreshCw className="spinning"/>:direct?<Zap/>:<Images/>}{label}
   </button>}
  <small className="albumTip">{useLink&&!direct?(ios?'Hãy mở bằng Safari rồi chọn Chia sẻ → Lưu video.':'Trình duyệt này chưa chia sẻ được tệp MP4. Hãy mở video và dùng nút chia sẻ của máy.'):tip}</small>
  {phase==='loading'&&!direct&&<button type="button" className="vText" onClick={()=>s.controller?.abort()}>Hủy</button>}
  <div role="status" className="albumNote">{info}</div>
  {answer&&<div className="albumFeedback">
   <strong>Video đã có trong Ảnh chưa?</strong>
   <div className="vInline">
    <button type="button" disabled={busy} onClick={()=>update('saved',answer)}><Check/>Đã lưu</button>
    <button type="button" disabled={busy} onClick={()=>update('missing',answer)}>Chưa lưu được</button>
   </div>
  </div>}
  {canInstall&&<details className="albumHelp" open={open} onToggle={e=>expand(e.currentTarget.open)}>
   <summary>{quick?'Đang dùng Phím tắt · Đổi cách lưu':'Thiết lập lưu nhanh trên iPhone'}</summary>
   {quick?<><small>Shin Su Album · Đã bật trên máy này.</small>
    <button type="button" disabled={busy} className="vText" onClick={()=>update('disable')}><Share/>Dùng bảng chia sẻ</button></>:<>
    <ol><li>Mở <a href={installer}>Shin Su Album <ArrowUpRight/></a> trong Safari. Nếu Safari tải tệp cài đặt, chạm vào tệp đó để mở.</li>
     <li>Chọn <b>Thêm phím tắt</b>, giữ nguyên tên rồi quay lại đây.</li></ol>
    <button type="button" disabled={busy} className="turnOn" onClick={()=>update('enable')}><Zap/>Đã thêm, bật lưu nhanh</button>
    <small>Lần đầu lưu, cho phép Phím tắt kết nối với {location.hostname} và thêm video vào Ảnh.</small>
   </>}
   {pref&&<small className="albumHistory">Bài {pref.id.substring(0,8)} · {pref.enabled?'Đang áp dụng':'Đã tắt'} · {time(pref.updated)}</small>}
  </details>}
  {useLink&&!quick&&canShare&&<button className="vText" type="button" disabled={busy} onClick={()=>start('share')}><Share/>Thử chia sẻ lại</button>}
 </div>
}
