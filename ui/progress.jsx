import React from 'react'
import {Clock3,RefreshCw,Check} from 'lucide-react'
import './progress.css'

function duration(s){
 s=Math.max(0,Math.round(s))
 const h=Math.floor(s/3600),m=Math.floor(s/60)%60,sec=s%60
 if(h)return h+' giờ'+(m?' '+m+' phút':'')
 if(m)return m+' phút'+(sec?' '+sec+' giây':'')
 return s+' giây'
}
export function eta(s){
 if(!Number.isFinite(s))return 'Đang tính thời gian…'
 if(s<=5)return 'Còn vài giây'
 const step=s<60?5:s<180?10:s<600?30:60
 return 'Còn khoảng '+duration(Math.round(s/step)*step)
}
function jobEta(p){
 // The server has no duration or resolution until the source has been probed.
 if(p.phase==='fetch'||p.phase==='hash'||(p.phase==='scan'&&!p.total))return eta(null)
 return eta(p.remainingSeconds)
}
function Meter({value,label}){
 return <div className="timingTrack" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
  <i style={{width:value+'%'}}/>
 </div>
}
export function UploadMeter({value}){
 return <div className="uploadMeter"><div className="timeTop"><b>{value.label||'Đang tải lên'}</b><strong>{value.percent}%</strong></div>
  <Meter value={value.percent} label="Tiến độ tải lên"/><small role="status">{value.notice||eta(value.remainingSeconds)}</small>
  {value.total>0&&<div><small>Đã nhận {(value.confirmed/1048576).toFixed(1)} / {(value.total/1048576).toFixed(1)} MB · {value.chunk/1024} KB/phần</small></div>}
  {value.lesson&&<small>Áp dụng bài {value.lesson.id.slice(0,8)} · {new Date(value.lesson.updated).toLocaleDateString('vi-VN')}</small>}
 </div>
}
function detail(p){
 if(p.scenes)return p.total?'Đã nhận '+p.done+' / '+p.total+' cảnh từ Drive.':'Đang chọn hình theo lời thoại.'
 if(p.position)return 'Tự động bắt đầu khi có chỗ. Thời gian dự kiến đã tính cả lúc chờ.'
 if(p.phase==='reference')return 'Đang chuẩn bị bản mẫu gốc cho AI.'
 if(p.phase==='ai'&&p.commands!=null)return 'AI đã xem '+p.views+' đoạn và thực hiện '+p.commands+' thao tác. '+(p.slow?'Bước này lâu hơn dự kiến. Thời gian còn lại có thể thay đổi.':'Tiến độ là ước tính.')
 if(p.slow)return 'Bước này lâu hơn dự kiến. Thời gian còn lại có thể thay đổi.'
 if(p.phase==='ai')return p.samples?'Ước tính theo video và '+p.samples+' lượt xử lý tương tự.':'Ước tính theo độ dài video và khối lượng xử lý.'
 if(['render','draft','scan','verify'].includes(p.phase)&&p.total)return p.done.toLocaleString('vi-VN')+' / '+p.total.toLocaleString('vi-VN')+' khung hình của bước này'
 if(p.phase==='speech'&&p.total)return 'Chép lời được '+Math.floor(p.done*100/p.total)+'%'
 return ''
}
export function Progress({job:j,action}){
 const p=j.progress
 if(j.status==='running'&&p){
  const info=detail(p)
  return <div className="jobMeter">
   <div className="timeTop"><span><RefreshCw className="spinning"/>{j.stage}</span><strong>{p.percent}%</strong></div>
   <Meter value={p.percent} label="Tiến độ xử lý video"/>
   <div className="timeRow"><b><Clock3/>{jobEta(p)}</b><small>Đã qua {duration(p.elapsedSeconds)}</small></div>
   {info&&<small className="progressInfo">{info}</small>}
   {p.update&&<div className="aiUpdate">{p.update}</div>}
  </div>
 }
 const success=j.status==='ok'
 const spent=j.finished?Math.max(0,Math.round((new Date(j.finished)-new Date(j.created))/1000)):null
 return <>
  <p className="vStage">{success&&<Check/>}{j.stage}{success&&<span className="doneTime">100%{spent!=null?' · '+(spent?duration(spent):'Dưới 1 giây'):''}</span>}</p>
  {success&&j.timing_enabled!=null&&<details className="timeLearn">
   <summary>Thời gian xử lý</summary>
   <small>Ước tính ban đầu {duration(j.predicted)} · Thực tế {duration(j.actual)} (chưa tính lúc chờ).</small>
   {j.parallel!=null&&<small>{j.parallel>1?'Chạy cùng '+(j.parallel-1)+' lượt cùng loại':'Chạy riêng trong nhóm này'} · Chờ {duration(j.queued_seconds||0)}</small>}
   <small>{j.timing_samples?'Đã tham khảo '+j.timing_samples+' lượt tương tự.':'Ước tính ban đầu dựa vào thông số video.'}</small>
   {j.canManage&&<label><input type="checkbox" checked={j.timing_enabled} onChange={e=>action('/jobs/'+j.id+'/timing','PATCH',{enabled:e.target.checked})}/>Dùng số đo này để ước tính cho cả nhóm</label>}
  </details>}
 </>
}
export function ProgressSummary({job}){
 const p=job.progress
 return <span className="progressSummary"><span>{job.stage}</span>{p&&<span>{p.percent}% · {jobEta(p)}</span>}</span>
}
