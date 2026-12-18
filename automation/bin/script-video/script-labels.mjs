import fs from 'node:fs';import path from 'node:path';import {mapDeepEvents} from '../style-deep.mjs';
const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export async function planScriptLabels(profile,{duration,reference,title,words,vision,dir}){
 const base=JSON.parse(JSON.stringify(profile)),events=mapDeepEvents(base.text?.events,reference,duration);if(!events.length)return base;
 fs.mkdirSync(dir,{recursive:true});let error='';
 for(let attempt=1;attempt<=2;attempt++){
  const folder=path.join(dir,'wordspan-'+attempt);fs.mkdirSync(folder,{recursive:true});
  const answer=await vision('Chọn NHÃN NGẮN bằng CHỈ SỐ WORDSPAN trong lời gốc, không tự viết lại câu. Mỗi index sự kiện trả đúng1 dòng {index,start_word,end_word,reason}, hoặc {index,omit:true,reason}. start/end là i trong transcript (bao gồm cả2đầu), tốiđa7từ liên tiếp, chọn cụm2–5từ có nghĩa và giữ phủ định. Không nối từ xa nhau, không bỏ từ ở giữa cụm. Các nhãn theo thứ tự thời gian phải dùng các wordspan tăng dần không chồng nhau. Ưu tiên mốc nói gần thời gian sự kiện; title mở đầu dưới1s phải chọn từ đầu câu để hook ngay. Không bịa giá/claim/địa chỉ; đầu ra KHÔNG cần text. Trả {labels:[...]}. Lỗi cần sửa từ lượt trước:'+error+'\nTitle:'+JSON.stringify(title)+'\nSự kiện:'+JSON.stringify(events.map((e,index)=>({index,from:e.from,to:e.to,role:e.role})))+'\nLời gốc có chỉ số:'+JSON.stringify(words.map((w,i)=>({i,...w}))),[],folder);
  try{
   if(!Array.isArray(answer.labels)||answer.labels.length!==events.length)throw Error('Thiếu/thừa nhãn');
   const rows=new Map();for(const row of answer.labels){if(!Number.isInteger(row.index)||row.index<0||row.index>=events.length||rows.has(row.index))throw Error('Sai/trùng index nhãn');rows.set(row.index,row)}
   let end=-1,count=0;const p=JSON.parse(JSON.stringify(base)),applied=[];
   for(const {e,index}of events.map((e,index)=>({e,index})).sort((a,b)=>a.e.from-b.e.from||a.index-b.index)){
    const row=rows.get(index);if(row.omit===true){if(count===0&&e.role==='title'&&e.from<1)throw Error('Không bỏ hook mở đầu');p.text.events[index].output_text='';applied.push({index,omitted:true,reason:row.reason});continue}
    const {start_word:a,end_word:b}=row;if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<a||b>=words.length||b-a+1>7||a<=end)throw Error('Wordspan nhãn sai/ngoài lời/chồng hoặc quá7từ ở index'+index);
    if(/^(khong|hong|chua|chang|dung)$/.test(fold(words[a-1]?.w||'')))throw Error('Nhãn bỏ mất phủ định trước cụm ở index'+index);
    if(count===0&&e.role==='title'&&e.from<1&&a>2)throw Error('Hook phải bắt đầu ở đầu lời');
    const text=words.slice(a,b+1).map(w=>w.w).join(' ');if(text.length>100)throw Error('Nhãn quá100ký tự');p.text.events[index].output_text=text;applied.push({...row,text,from:words[a].s,to:words[b].e});end=b;count++;
   }
   if(!count)throw Error('Không có nhãn hữu ích');fs.writeFileSync(path.join(dir,'label-plan.json'),JSON.stringify({at:new Date().toISOString(),method:'Validated original-word spans; no freeform abbreviated text',attempt,labels:applied},null,2));return p;
  }catch(e){error=e.message;fs.writeFileSync(path.join(folder,'validation-error.json'),JSON.stringify({error,answer},null,2));}
 }
 throw Error('Nhãn chưa chọn được wordspan hợp lệ sau2lượt: '+error);
}
