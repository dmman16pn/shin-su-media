export function durationName(mins){
 if(!mins)return 'Hạn mức'
 if(mins===10080)return 'Hạn mức tuần'
 if(mins===1440)return 'Hạn mức ngày'
 return mins%1440===0?mins/1440+' ngày':mins%60===0?mins/60+' giờ':mins+' phút'
}
const vn=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23',day:'2-digit',month:'2-digit',year:'numeric'})
export function resetTime(epoch,full=false){
 if(!epoch)return 'Chưa rõ giờ'
 const p=Object.fromEntries(vn.formatToParts(new Date(epoch*1000)).map(x=>[x.type,x.value]))
 return p.hour+':'+p.minute+' '+p.day+'/'+p.month+(full?'/'+p.year:'')
}
export function untilReset(seconds){
 if(seconds<=0)return 'Đang cập nhật'
 if(seconds<60)return 'Chưa tới 1 phút nữa'
 const m=Math.floor(seconds/60),d=Math.floor(m/1440),h=Math.floor(m%1440/60)
 return [d?d+' ngày':'',h?h+' giờ':'',m%60&&!d?m%60+' phút':''].filter(Boolean).join(' ')+' nữa'
}
export const percent=n=>n>0&&n<1?'<1%':Math.floor(n)+'%'
export function viewQuota(data,now){
 const windows=(data?.windows||[]).filter(w=>!w.reset||w.reset>now)
 const main=windows[0]
 const low=!!(main&&data?.pref?.enabled&&main.remaining<=data.pref.threshold)
 return {windows,main,low}
}
