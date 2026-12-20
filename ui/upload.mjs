import {UPLOAD_VERSION} from '../shared/upload-protocol.mjs'
const MB=1024*1024
const maxRetries=5
const minPart=32*1024
const firstPart=128*1024

// Keep ample headroom below the request timeout, even on very slow uplinks.
export function nextPart(bytes,elapsed,limit){
 if(elapsed>12000)return Math.max(minPart,bytes/2)
 if(elapsed<2500)return Math.min(limit,bytes*2)
 return bytes
}

function waitForResume(signal,show){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const timer=setTimeout(()=>finish(Error('Đã tạm dừng quá lâu. Vui lòng chọn lại tệp.')),45*60*1000)
  function cancel(){finish(signal.reason)}
  function finish(error){
   clearTimeout(timer)
   signal.removeEventListener('abort',cancel)
   if(error)reject(error)
   else resolve()
  }
  signal.addEventListener('abort',cancel,{once:true})
  show(()=>finish())
 })
}

function failure(status,message){
 const hint={
  0:'Mất kết nối khi tải tệp. Hãy kiểm tra mạng và thử lại.',
  401:'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
  403:'Không được phép tải lên. Hãy tải lại trang và kiểm tra đăng nhập.',
  404:'Phiên tải lên không còn. Vui lòng gửi lại tệp.',
  408:'Đường truyền quá chậm. Hãy kiểm tra mạng và thử lại.',
  409:'Chưa đồng bộ được phần đã tải. Vui lòng thử lại.',
  413:'Máy chủ từ chối kích thước phần tải lên.',
  429:'Có quá nhiều lượt tải. Vui lòng chờ rồi thử lại.',
  507:'Máy chủ không đủ dung lượng lưu tệp.'
 }
 return Object.assign(Error((message||hint[status]||'Máy chủ không xác nhận được phần tải lên. Hãy thử lại.')+(status?' (HTTP '+status+')':'')),{status})
}

function request(method,path,body,signal,progress){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const req=new XMLHttpRequest()
  const abort=()=>req.abort()
  req.open(method,'/api/studio/uploads'+path)
  req.setRequestHeader('X-Shin-Su','media')
  req.responseType='json'
  req.timeout=method==='PUT'?55000:method==='DELETE'?5000:15000
  if(method==='PUT'){
   req.setRequestHeader('Content-Type','application/octet-stream')
   req.upload.onprogress=e=>progress(e.loaded)
  }else if(body){
   req.setRequestHeader('Content-Type','application/json')
   body=JSON.stringify(body)
  }
  req.onload=()=>{
   if(req.status===401)window.dispatchEvent(new Event('signed-out'))
   if(req.status===200&&req.response)resolve(req.response)
   else reject(failure(req.status,req.response?.message))
  }
  req.onerror=()=>reject(failure(0))
  req.ontimeout=()=>reject(failure(408))
  req.onabort=()=>reject(new DOMException('Đã hủy','AbortError'))
  req.onloadend=()=>signal.removeEventListener('abort',abort)
  signal.addEventListener('abort',abort,{once:true})
  req.send(body)
 })
}
function pause(ms,signal){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},ms)
  function cancel(){clearTimeout(timer);reject(signal.reason)}
  signal.addEventListener('abort',cancel,{once:true})
 })
}

export async function transfer(file,progress,signal,sample=false,{send=request,wait=pause,manualResume=false}={}){
 if(!file||!file.size||file.size>2048*MB)throw Error('Chọn một tệp có dung lượng tối đa 2 GB.')
 const start=performance.now()
 const {id,lesson}=await send('POST','',{size:file.size,sample,uploadVersion:UPLOAD_VERSION},signal)
 if(!id)throw failure(502)
 const path='/'+id
 let limit=lesson?.bytes||MB,chunk=lesson?.bytes||firstPart
 let offset=0,retries=0,checking=false,maxSent=0
 const update=(bytes,notice,resume)=>{
  const elapsed=(performance.now()-start)/1000
  progress({percent:Math.min(99,Math.floor(bytes*100/file.size)),remainingSeconds:!notice&&bytes&&elapsed>.25?Math.ceil((file.size-bytes)*elapsed/bytes):null,
   notice,lesson,chunk,resume,confirmed:offset,total:file.size})
 }
 try{
  while(offset<file.size){
   signal.throwIfAborted()
   try{
    // A missing acknowledgement can mean the server already committed the part.
    if(checking){
     const state=await send('GET',path,null,signal)
     if(state.busy)throw failure(409)
     if(state.size!==file.size||!Number.isSafeInteger(state.written)||state.written<offset||state.written>maxSent)
      throw Error('Số byte máy chủ nhận không khớp. Hãy chọn lại tệp.')
     checking=false
     if(state.written>offset){offset=state.written;retries=0}
     update(offset)
     continue
    }
    const end=Math.min(offset+chunk,file.size)
    maxSent=Math.max(maxSent,end)
    const before=performance.now()
    const result=await send('PUT',path+'?offset='+offset,file.slice(offset,end),signal,n=>update(offset+n))
    if(result.written!==end)throw failure(409)
    chunk=nextPart(chunk,performance.now()-before,limit)
    offset=end
    retries=0
    update(offset)
   }catch(e){
    signal.throwIfAborted()
    if(![0,200,408,409,413,429,500,502,503,504,520,521,522,523,524].includes(e.status))throw e
    if(!checking){
     chunk=Math.max(minPart,chunk/2)
     if(e.status===413)limit=chunk
    }
    checking=true
    if(retries>=maxRetries){
     if(!manualResume||e.status===413)throw e
     await waitForResume(signal,resume=>update(offset,'Tải tệp tạm dừng. Kiểm tra mạng rồi bấm Tiếp tục tải trong 45 phút. Giữ tab này mở.',resume))
     retries=0
     update(offset,'Đang kiểm tra phần đã nhận…')
     continue
    }
    retries++
    update(offset,'Đang kiểm tra phần đã nhận để tải tiếp · '+retries+'/'+maxRetries)
    await wait(500*2**(retries-1),signal)
   }
  }
  signal.throwIfAborted()
  progress(null)
  return id
 }catch(e){
  await send('DELETE',path,{status:signal.aborted?'cancelled':String(e.status??'failed')},new AbortController().signal).catch(()=>{})
  throw e
 }
}
