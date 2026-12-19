import React,{useState} from 'react'
import {ArrowRight,ExternalLink,FileUp,Play,Check} from 'lucide-react'
import {Modal,api} from './accounts'
import './sample.css'

const path=s=>'/api/studio/styles/'+s.id
function SourceLink({url}){
 if(!url?.startsWith('https://'))return null
 return <a className="sampleLink" title={url} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
  <ExternalLink/> Link gốc · {new URL(url).hostname.replace(/^www\./,'')}
 </a>
}
function duration(seconds){
 if(!Number.isFinite(seconds))return ''
 const n=Math.round(seconds)
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}

export function SampleCover({style:s,preview,placeholder}){
 const [broken,setBroken]=useState(false)
 if(!s.has_sample||broken)return placeholder
 return <button type="button" className="sampleCover" aria-label={'Phát mẫu '+s.name} onClick={()=>preview(s.id)}>
  <img src={path(s)+'/cover'} alt="" loading="lazy" onError={()=>setBroken(true)}/><Play fill="currentColor"/>
 </button>
}
export function SampleActions({style:s,preview,attach}){
 return <div className="sampleActions">
  {s.has_sample?<button className="samplePlay" type="button" onClick={()=>preview(s.id)}>
   <Play fill="currentColor"/>Xem video mẫu <span>{duration(s.metrics?.duration)}</span>
  </button>:s.canManage&&attach?<button type="button" className="samplePlay" onClick={()=>attach(s)}>
   <FileUp/>Gắn lại mẫu <span>{duration(s.metrics?.duration)}</span>
  </button>:<small>Chưa lưu video mẫu{!s.canManage?' · Liên hệ người tạo hoặc admin để bổ sung.':''}</small>}
  <SourceLink url={s.sample_url}/>
 </div>
}

export function SamplePlayer({style:s,close,choose}){
 const [failed,error]=useState(false),[note,write]=useState(''),[busy,working]=useState(false),[message,notify]=useState('')
 const save=async e=>{
  e.preventDefault()
  if(!note.trim()||busy)return
  working(true)
  try{
   await api('/studio/styles/'+s.id+'/lesson','POST',{note:note.trim()})
   notify('Đã lưu trong Sổ bài học cho các lần dựng với mẫu này.');write('')
  }catch(e){notify(e.message)}finally{working(false)}
 }
 return <Modal title={s.name} close={close}>
  <div className="samplePlayer">
   {failed?<p role="alert">Không phát được video mẫu. Hãy tải lại trang hoặc mở link gốc nếu có.</p>:
    <video controls autoPlay playsInline preload="metadata" poster={path(s)+'/cover'} src={path(s)+'/sample'}
     aria-label={'Video mẫu '+s.name} onError={()=>error(true)}/>}
   <div className="sampleMeta"><small>{s.creator} · {duration(s.metrics?.duration)} · DNA v{s.version}</small><SourceLink url={s.sample_url}/></div>
   <button className="primary" type="button" onClick={()=>{close();choose(s.id)}}>Dùng phong cách này<ArrowRight/></button>
   <details><summary>Góp ý cho lần dựng sau</summary>
    <form onSubmit={save}><small>Góp ý được áp dụng chung cho mọi người dùng mẫu này.</small>
     <textarea aria-label="Góp ý cho phong cách" rows={2} required maxLength={320} value={note} onChange={e=>{write(e.target.value);notify('')}} placeholder="Ví dụ, giữ nhịp cắt nhanh như mẫu."/>
     <button className="primary" disabled={busy||!note.trim()}><Check/>Lưu góp ý</button>
     {message&&<p role="status">{message}</p>}
    </form>
   </details>
  </div>
 </Modal>
}
