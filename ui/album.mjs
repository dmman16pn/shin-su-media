// Only the Share sheet receives a File. Never substitute a URL (which may
// share the website itself) or automatically navigate to a download.
export function platform(nav){
 const ua=nav.userAgent||''
 if(/iPad|iPhone|iPod/i.test(ua)||(/Mac/.test(nav.platform||ua)&&nav.maxTouchPoints>1))return 'ios'
 if(/Android|Mobile/i.test(ua)||nav.userAgentData?.mobile)return 'android'
 return 'desktop'
}
export function browserId(){
 const key='shin-su-album-id'
 let device
 try{device=localStorage.getItem(key)}catch{}
 if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(device||'')){
  device=crypto.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,x=>{
   const n=crypto.getRandomValues(new Uint8Array(1))[0]%16
   return (x==='x'?n:(n&3)|8).toString(16)
  })
  try{localStorage.setItem(key,device)}catch{}
 }
 return device
}
export const installer='/api/studio/album/shortcut'
export function shortcutURL(ticket){
 if(!/^[a-f0-9]{64}$/.test(ticket))throw Error('Hãy yêu cầu lại video.')
 return 'shortcuts://run-shortcut?name=Shin%20Su%20Album&input=text&text='+ticket
}
export function canShareMP4(nav,file){
 try{
  if(typeof nav.share!=='function'||typeof File==='undefined')return false
  const files=[file||new File(['mp4'],'ShinSu.mp4',{type:'video/mp4'})]
  return typeof nav.canShare==='function'&&nav.canShare({files})
 }catch{return false}
}
export async function loadMovie(job,signal,request=fetch){
 const res=await request('/api/studio/jobs/'+job.id+'/file',{credentials:'same-origin',cache:'no-store',signal})
 if(res.status===401)throw Error('Phiên đã hết. Hãy đăng nhập lại.')
 if(res.status!==200||res.headers.get('Content-Type')?.split(';')[0]?.toLowerCase()!=='video/mp4')throw Error('Chưa lấy được video. Hãy mở lại Thành phẩm.')
 const blob=await res.blob()
 signal.throwIfAborted()
 if(!blob.size||Number(job.result_bytes)>0&&blob.size!==Number(job.result_bytes))throw Error('Video chưa tải đủ. Vui lòng thử lại.')
 return new File([blob],'ShinSu-'+job.id.substring(0,8)+'.mp4',{type:'video/mp4'})
}
export async function showMovie(nav,file,canWait=true){
 if(!canShareMP4(nav,file))return 'unsupported'
 if(canWait&&nav.userActivation?.isActive===false)return 'ready'
 try{
  await nav.share({files:[file]})
  return 'handed'
 }catch(err){
  if(err?.name==='AbortError')return 'cancel'
  if(canWait&&err?.name==='NotAllowedError')return 'ready'
  return 'unsupported'
 }
}
