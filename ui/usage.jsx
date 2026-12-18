import React,{useCallback,useEffect,useRef,useState} from 'react'
import {Bell,ChevronDown,RefreshCw,Clock3,AlertCircle} from 'lucide-react'
import {api,Modal} from './accounts'
import {durationName,resetTime,untilReset,percent,viewQuota} from '../shared/usage.mjs'
import './usage.css'

export function useUsage(){
 const [data,set]=useState(null),[open,show]=useState(false),[busy,working]=useState(false),[failed,fail]=useState(false)
 const [now,tick]=useState(0), offset=useRef(0),timer=useRef(),lock=useRef(false),mounted=useRef(false)
 const refresh=useCallback(async(manual=false)=>{
  if(lock.current||document.hidden||!mounted.current)return
  lock.current=true
  clearTimeout(timer.current)
  working(true)
  let delay=30
  try{
   const value=await api('/usage'+(manual?'?refresh=1':''))
   if(!mounted.current)return
   offset.current=value.now-Date.now()/1000
   set(value);tick(value.now);fail(false)
   delay=Math.max(1,Math.min(60,value.next))
  }catch{if(mounted.current)fail(true)}
  finally{
   lock.current=false
   if(mounted.current){working(false);timer.current=setTimeout(()=>refresh(),delay*1000+120)}
  }
 },[])
 useEffect(()=>{
  mounted.current=true
  function focus(){if(!document.hidden){tick(Math.floor(Date.now()/1000+offset.current));refresh()}}
  focus()
  document.addEventListener('visibilitychange',focus)
  window.addEventListener('online',focus)
  const clock=setInterval(()=>{if(!document.hidden)tick(Math.floor(Date.now()/1000+offset.current))},10000)
  return ()=>{mounted.current=false;clearInterval(clock);clearTimeout(timer.current);document.removeEventListener('visibilitychange',focus);window.removeEventListener('online',focus)}
 },[refresh])
 const fresh=data&&now-data.checked<600?data:null
 const view=viewQuota(fresh,now)
 return {...view,data,now,open,busy,stale:failed||!!data?.stale,limited:fresh?.limited&&!failed,
  updating:!data&&!failed||busy&&!view.main,show,refresh,
  async save(threshold){
   const result=await api('/usage/reminder','PUT',{threshold})
   set(old=>old&&{...old,pref:result.pref})
  }}
}
export function UsageButton({usage:q,studio=false}){
 const {main:w,low,stale,limited,updating}=q
 const label=w?((w.group==='Codex'?'Codex':'Hạn mức')+' còn '+percent(w.remaining)):updating?'Đang cập nhật…':'Chưa rõ hạn mức'
 const date=w?.reset?'Đặt lại '+resetTime(w.reset):w?'Chưa rõ giờ đặt lại':''
 return <button type="button" className={'quotaChip'+(studio?' inStudio':'')+(stale?' outdated':limited||low||w?.remaining===0?' lowQuota':'')}
  aria-label={'Hạn mức Codex · '+label+(stale?' · Chưa cập nhật':'')+(date?' · '+date:'')} onClick={()=>{q.show(true);q.refresh()}}>
  {w&&!stale?<span className="qRing" aria-hidden="true" style={{'--left':w.remaining+'%'}}/>:updating?<RefreshCw className="spinning"/>:<AlertCircle/>}
  <span className="qText"><b>{stale&&w?'Lần trước · '+percent(w.remaining):label}</b>
   {date&&<small>{date}</small>}</span>
  <ChevronDown className="qArrow"/>
 </button>
}
export function UsageDialog({usage:q}){
 const [saving,wait]=useState(false),[notice,tell]=useState('')
 const pref=q.data?.pref
 async function setReminder(n){
  wait(true);tell('')
  try{await q.save(n);tell(n?'Đã lưu mức nhắc cho tài khoản của bạn.':'Đã tắt nhắc hạn mức.')}
  catch(e){tell(e.message)}finally{wait(false)}
 }
 return <Modal title="Hạn mức Codex" close={()=>q.show(false)}>
  <div className="qPanel">
   <p>Hạn mức dùng chung trên Mac mini. Giờ đặt lại theo giờ Việt Nam.</p>
   {q.stale&&q.windows.length>0&&<p className="qHint">Chưa lấy được số mới. Đây là lần đọc thành công gần nhất.</p>}
   {q.limited&&<p className="qHint">Codex đang giới hạn sử dụng.</p>}
   {!q.windows.length&&<p className="qHint">{q.updating?'Đang đọc hạn mức…':'Chưa có số liệu hiện tại. Hệ thống sẽ tự thử lại.'}</p>}
   {q.windows.map((w,i)=><section key={i} className={'qCard'+(w.remaining===0||pref?.enabled&&w.remaining<=pref.threshold?' lowQuota':'')}>
    <div><b>{w.group} · {durationName(w.duration)}</b><strong>{percent(w.remaining)} còn lại</strong></div>
    <progress value={w.remaining} max="100" aria-label={w.group+' · '+durationName(w.duration)}/>
    {w.reset?<><div><Clock3/>Đặt lại lúc {resetTime(w.reset,true)}</div><small>{untilReset(w.reset-q.now)}</small></>:<small>Codex chưa báo giờ đặt lại.</small>}
   </section>)}
   <div className="qUpdate"><small>{q.data?.checked?'Cập nhật '+resetTime(q.data.checked):'Chưa có lần đọc thành công'}</small>
    <button type="button" disabled={q.busy} onClick={()=>q.refresh(true)}><RefreshCw className={q.busy?'spinning':''}/>Làm mới</button></div>
   {q.data&&<div className="qPref">
    <b><Bell/>Nhắc riêng khi còn</b>
    <div>{[0,10,20,30].map(n=><button key={n} type="button" aria-pressed={(pref?.enabled?pref.threshold:0)===n} disabled={saving||q.busy} onClick={()=>setReminder(n)}>{n?n+'%':'Tắt'}</button>)}</div>
    <small>{q.low?'Đã chạm mức nhắc của bạn. ':''}Nhãn hạn mức sẽ đổi màu khi số còn lại bằng hoặc dưới mức đã chọn. Bạn vẫn có thể gửi yêu cầu.</small>
    {pref&&<small>{pref.enabled?'Đang áp dụng':'Đã tắt'} · {resetTime(Date.parse(pref.updated)/1000)} · Sổ bài học</small>}
    {notice&&<small role="status">{notice}</small>}
   </div>}
  </div>
 </Modal>
}
