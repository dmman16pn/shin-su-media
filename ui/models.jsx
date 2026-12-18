import React,{useCallback,useEffect,useRef,useState} from 'react'
import {Sparkles,Check,ChevronDown,Cpu,AlertCircle,RefreshCw} from 'lucide-react'
import {api,Modal} from './accounts'
import {levels,effortLabel} from '../shared/effort.mjs'

const automatic={id:'auto',name:'Mặc định Codex',efforts:[]}
const descriptions={
 low:'Trả lời nhanh cho việc đơn giản',
 medium:'Cân bằng tốc độ và độ sâu',
 high:'Phân tích vấn đề phức tạp',
 xhigh:'Xem xét kỹ nhiều phương án',
 max:'Suy luận tối đa cho bài toán khó',
 ultra:'Dành cho tác vụ khó, nhiều bước'
}
function compatible(model,effort){
 return !!model&&!model.disabled&&(effort==='auto'?!model.defaultEffort:model.efforts.includes(effort))
}
export function useModels(){
 const [list,store]=useState({models:[],selected:null,effort:'auto',stale:false})
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const seq=useRef(0),writing=useRef(false)
 const refresh=useCallback(async()=>{
  if(writing.current)return
  const key=++seq.current
  try{
   const data=await api('/models')
   if(seq.current===key){store(data);setError('')}
  }catch(e){
   if(seq.current===key){setError(e.message);store(prev=>({...prev,stale:true}))}
  }
 },[])
 useEffect(()=>{
  refresh()
  function visible(){if(!document.hidden)refresh()}
  document.addEventListener('visibilitychange',visible)
  return()=>{seq.current++;document.removeEventListener('visibilitychange',visible)}
 },[refresh])
 async function choose(model,effort){
  if(writing.current)return false
  if(list.selected===model&&list.effort===effort)return true
  writing.current=true
  seq.current++
  setSaving(true);setError('')
  try{
   const saved=await api('/model','PUT',{model,effort})
   store(prev=>({...prev,...saved}))
   return true
  }catch(e){setError(e.message);return false}
  finally{setSaving(false);writing.current=false}
 }
 const current=list.selected==='auto'?automatic:list.models.find(m=>m.id===list.selected)
 return {...list,current,ready:compatible(current,list.effort),refresh,choose,saving,error}
}

export function ModelButton({state,open,disabled}){
 const {selected,current,effort,ready,saving,error}=state
 const warn=(selected&&!ready)||(!selected&&error)
 const name=saving?'Đang lưu…':warn?'Chọn lại model':!selected?'Đang tải…':selected==='auto'?'Model mặc định':current.name
 const level=ready&&!saving&&effort!=='auto'?effortLabel(effort):''
 const label='Chọn model và mức độ, '+name+(level?' · '+level:'')
 return <button className={'modelButton'+(warn?' warn':'')} aria-haspopup="dialog" aria-label={label} title={label}
  disabled={disabled||saving} onClick={open}>
  {warn?<AlertCircle/>:<Sparkles/>}<span className="modelSummary"><span>{name}</span>{level&&<small>{level}</small>}</span><ChevronDown/>
 </button>
}

function Meter({level}){
 const index=Object.keys(levels).indexOf(level)
 return <span className="effortMeter" aria-hidden="true">
  {Object.keys(levels).map((id,i)=><i key={id} className={i<=index?'lit':''}/>)}
 </span>
}

export function Picker({state,close}){
 const {selected,effort,ready,models,choose,saving,stale,error,refresh}=state
 const [draft,setDraft]=useState(null)
 const options=[automatic,...models]
 const active=models.find(m=>m.isDefault&&!m.disabled)
 const model=options.find(m=>m.id===(draft?.id??selected))
 const choice=draft?.effort??effort
 const preview=model===automatic?active:model
 const levelsShown=preview?.efforts??[]
 const level=model===automatic?preview?.defaultEffort:choice
 const valid=compatible(model,choice)
 const message=error||(stale?(models.length?'Đang dùng danh sách đã lưu gần nhất.':'Chưa tải được danh sách. Bạn vẫn có thể dùng mặc định của Codex.'):(selected&&!valid?'Hãy chọn lại model và mức độ đang được hỗ trợ.':''))
 function pickModel(id){
  const next=options.find(m=>m.id===id)
  if(!next||next.disabled)return
  if(next===model&&valid)return
  setDraft({id,effort:id===selected&&ready?effort:next.defaultEffort??'auto'})
 }
 async function apply(){
  if(valid&&await choose(model.id,choice))close()
 }
 return <Modal title="Chọn model và mức độ" close={close} wide>
  {message&&<div className="error" role="alert"><span>{message}</span><button aria-label="Tải lại" onClick={refresh}><RefreshCw/></button></div>}
  <div className="modelLayout">
   <section>
    <h3 className="pickerHeading">Model</h3>
    <div className="modelList" role="group" aria-label="Model">
     {options.map(m=><button key={m.id} type="button" aria-label={m.name} aria-pressed={model===m} disabled={saving||m.disabled} className="modelOption" onClick={()=>pickModel(m.id)}>
      <span className="modelGlyph">{m===automatic?<Sparkles/>:<Cpu/>}</span>
      <span className="modelText">{m.name}
       {m===automatic?<small>{active?'Đề xuất '+active.name:'Để Codex chọn model'}</small>:m.disabled?<small>Tạm thời không khả dụng</small>:!m.images?<small>Chỉ nhận văn bản</small>:null}
      </span>
      {model===m&&<Check className="mark"/>}
     </button>)}
    </div>
    <label className="mobileModels">
     {model===automatic?<Sparkles/>:<Cpu/>}
     <select aria-label="Model" value={model?.id??''} disabled={saving} onChange={e=>pickModel(e.target.value)}>
      {!model&&<option value="" disabled>Chọn model</option>}
      {options.map(m=><option key={m.id} disabled={m.disabled} value={m.id}>{m.name}{m.disabled?' · Tạm ngưng':m.images===false?' · Chỉ văn bản':''}</option>)}
     </select><ChevronDown/>
    </label>
   </section>
   <section className="effortPane">
    <h3 className="pickerHeading">Mức độ suy luận</h3>
    {levelsShown.length>0?<>
     <div className="effortList" role="group" aria-label="Mức độ suy luận">
      {levelsShown.map(id=><button type="button" key={id} className="effortOption" aria-label={levels[id]} aria-pressed={level===id}
       disabled={saving||preview.disabled} onClick={()=>setDraft({id:preview.id,effort:id})}>
        <Meter level={id}/>
        <span className="effortText"><span>{levels[id]}{id===preview.defaultEffort&&<small className="recommended">Đề xuất</small>}</span>
         <small>{descriptions[id]}</small>
        </span>
        <span className="levelMark">{level===id&&<Check/>}</span>
      </button>)}
     </div>
     {model===automatic?<p className="levelNote">Chọn mức cụ thể sẽ dùng {active.name}.</p>:
      <p className="levelNote" aria-live="polite">{descriptions[level]}</p>}
    </>:<p className="note">{!selected&&!error?'Đang lấy danh sách từ Codex…':model&&!model.disabled?'Codex tự chọn mức suy luận cho model này.':'Chọn model để xem các mức hỗ trợ.'}</p>}
   </section>
  </div>
  <div className="modelActions">
   <small>Lưu cho tài khoản của bạn trên mọi thiết bị, áp dụng từ tin nhắn tiếp theo.</small>
   <button className="primary" onClick={apply} disabled={!valid||saving}>{saving?'Đang lưu…':'Áp dụng'}</button>
  </div>
 </Modal>
}

export function ModelTag({turn}){
 if(!turn.model_choice)return null
 const name=turn.reported_model||turn.model_label||turn.model_choice
 const level=effortLabel(turn.reported_effort||turn.effort_choice)
 return <span className="modelTag" title="Xem thông tin đã chọn và thông tin Codex báo trong chi tiết lượt chạy">{name}{level?' · '+level:''}</span>
}
