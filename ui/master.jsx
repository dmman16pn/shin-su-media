import React,{useState,useEffect,useRef} from 'react'
import {ShieldCheck,Save,History,Eye,Pencil,Check,RotateCcw,X,ChevronDown} from 'lucide-react'
import {api,time} from './accounts'
import {masterKeys,maxDefaultBytes,assembleMaster} from '../shared/master.mjs'
import './master.css'

const labels={common:'Dùng chung',original:'Video mẫu',saved:'DNA đã lưu'}
const uri='/studio/master-prompt'
const bytes=value=>new TextEncoder().encode(value).length
const format=n=>n.toLocaleString('vi-VN')

export function MasterEditor({close}){
 const ref=useRef(null),lock=useRef(false)
 const [data,setData]=useState(null),[draft,setDraft]=useState(null)
 const [part,choose]=useState('common'),[preview,view]=useState(false)
 const [busy,setBusy]=useState(false),[error,warn]=useState(''),[notice,tell]=useState('')
 const [review,confirmSave]=useState(false)
 const previous=data&&data.current!==data.version
 const changes=draft?masterKeys.filter(key=>draft[key]!==data.parts[key]):[]
 const dirty=changes.length>0
 const invalid=draft&&masterKeys.some(k=>!draft[k].trim())
 const oversize=draft&&['original','saved'].some(k=>bytes(assembleMaster(draft,k))>maxDefaultBytes)
 const selected=data?.history.find(row=>row.version===data.version)
 const value=draft?(preview?assembleMaster(draft,part):draft[part]):''
 const discard=()=>!dirty||window.confirm('Bỏ các thay đổi chưa lưu trong Master prompt?')
 async function sync(version,body){
  if(lock.current||(!body&&!discard()))return
  lock.current=true
  setBusy(true);warn('');tell('');confirmSave(false)
  try{
   const result=await api(uri+(version?'?version='+version:''),body?'PUT':'GET',body)
   setData(result);setDraft(result.parts);view(false)
   if(body)tell(result.current===body.version?'Nội dung trùng bản đang dùng.':'Đã lưu bản '+result.current+' cho các lượt dựng tiếp theo.')
  }catch(e){warn(e.message)}
  finally{setBusy(false);lock.current=false}
 }
 useEffect(()=>{
  const dialog=ref.current
  dialog.showModal()
  sync()
  return ()=>dialog.close()
 },[])
 useEffect(()=>{
  if(!dirty)return
  const prevent=e=>{e.preventDefault();e.returnValue=true}
  window.addEventListener('beforeunload',prevent)
  return ()=>window.removeEventListener('beforeunload',prevent)
 },[dirty])
 const exit=()=>{if(!lock.current&&discard())close()}
 function save(){
  const payload=previous?{restore:data.version}:{parts:draft}
  sync(null,{version:data.current,...payload})
 }
 const warning=changes.some(key=>draft[key].length<data.parts[key].length/2)
 return <dialog className="masterEditor" aria-labelledby="master-heading" ref={ref} onCancel={e=>{e.preventDefault();if(review)confirmSave(false);else exit()}}>
  <div className="masterContent">
   <div className="masterHeading">
    <span className="masterBadge"><ShieldCheck/></span>
    <div><h2 id="master-heading">Master prompt mặc định</h2><small>Quản trị viên · Áp dụng cho mọi tài khoản</small></div>
    <button type="button" className="icon" aria-label="Đóng Master prompt" disabled={busy} onClick={exit}><X/></button>
   </div>
   {data&&<>
    <div className="masterHistory">
     <label><History/>
      <select aria-label="Lịch sử phiên bản" value={data.version} disabled={busy||review} onChange={e=>sync(Number(e.target.value))}>
       {data.history.map(v=><option key={v.version} value={v.version}>{'Bản '+v.version+' · '+(v.version===data.current?'Đang dùng':v.version===1?'Bản gốc':time(v.created))}</option>)}
      </select><ChevronDown/>
     </label>
     <small className="masterTime">{time(selected.created)}</small>
     <small>{selected.total} video · {selected.positive} đúng ý · {selected.negative} cần sửa</small>
    </div>
    <div className="vSwitch masterTabs" role="group" aria-label="Phần của Master prompt">
     {masterKeys.map(k=><button key={k} type="button" disabled={busy||review} aria-pressed={part===k} onClick={()=>{choose(k);view(false)}}>{labels[k]}{changes.includes(k)&&<i aria-label="Đã sửa"/>}</button>)}
    </div>
    <div className="masterTip">
     <small>{part==='common'?'Phần này được thêm vào cuối cả hai bản Video mẫu và DNA đã lưu.':preview?'Bản đầy đủ gồm '+labels[part]+' và phần Dùng chung.':'Chỉ áp dụng khi dựng bằng '+labels[part]+'.'}</small>
     {part!=='common'&&<button type="button" disabled={busy||review} onClick={()=>view(!preview)}>{preview?<><Pencil/>Về từng phần</>:<><Eye/>Xem đầy đủ</>}</button>}
    </div>
    <textarea key={data.version+part+preview} aria-label={preview?'Bản đầy đủ':'Nội dung '+labels[part]} readOnly={!!previous||preview||busy||review} spellCheck="false" autoCorrect="off" autoCapitalize="off" value={value}
     onChange={e=>{setDraft({...draft,[part]:e.target.value});tell('');warn('')}}/>
    <div className="masterMeta">
     <small>{previous?'Đang xem lại bản '+data.version:preview?'Chỉ xem':dirty?'Đang sửa · '+changes.map(k=>labels[k]).join(', '):'Có thể chỉnh sửa trực tiếp'}</small>
     <small>{format(value.length)} ký tự</small>
    </div>
   </>}
   {busy&&!data&&<p role="status">Đang mở Master prompt…</p>}
   {(error||invalid||oversize)&&<div role="alert" className="masterProblem">{error||(invalid?'Hãy điền đủ cả ba phần.':'Bản đầy đủ vượt quá 96 KB. Hãy rút gọn trước khi lưu.')}
    {error&&<button type="button" onClick={()=>sync()} disabled={busy}>Tải lại</button>}
   </div>}
   {notice&&<div role="status" className="masterNotice"><Check/>{notice}</div>}
   {data&&<div className="masterFooter">
    {review?<><span className={warning?'masterRisk':''}>{warning?'Một phần đã bị rút ngắn quá nửa. ':''}{previous?'Dùng lại bản '+data.version:'Lưu thay đổi'} cho mọi tài khoản từ lượt dựng tiếp theo?</span>
     <div><button type="button" onClick={()=>confirmSave(false)}>Quay lại</button>
     <button className="primary" type="button" onClick={save}><Check/>Xác nhận</button></div></>:
    <><small>{selected.restored_from?'Khôi phục từ bản '+selected.restored_from:previous?'Khôi phục sẽ tạo bản mới.':selected.version===1?'Bản gốc luôn được giữ lại.':'Đã cập nhật · '+selected.changed.map(k=>labels[k]).join(', ')}</small>
     <div><button type="button" disabled={busy} onClick={exit}>{dirty?'Hủy':'Đóng'}</button>
     <button type="button" className="primary" disabled={busy||(!previous&&!dirty)||invalid||oversize} onClick={()=>confirmSave(true)}>
      {previous?<RotateCcw/>:<Save/>}{busy?'Đang xử lý…':previous?'Khôi phục bản '+data.version:'Lưu thay đổi'}
     </button></div></>}
   </div>}
  </div>
 </dialog>
}
