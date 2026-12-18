import {normalizeSourceURL} from './original-source.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
export const review='kim-my-review-v4';
const v3='kim-my-review-v3', previous='kim-my-review-v2';
export const VOICES=[{id:review,name:'Kim Mỹ Review V4',default:true},{id:v3,name:'Kim Mỹ Review V3'},{id:previous,name:'Kim Mỹ Review V2'}];
export function voiceCode(value){
 if(value==null)return review;
 if(typeof value==='string'){
  const alias=value.trim().toLowerCase();
  if(['vo','kim mỹ','kim-my','kim-my-v1','kim mỹ v1','v1',review,'kim mỹ review v4'].includes(alias))return review;
  if([v3,'kim mỹ review v3'].includes(alias))return v3;
  if([previous,'kim mỹ review v2'].includes(alias))return previous;
 }
 throw Error('Giọng đọc chưa hỗ trợ');
}
// The engine hashes these fixed local files. Never open paths supplied by a request or journal.
function profileFiles(code){
 if(code!==review&&code!==v3&&code!==previous)throw Error('Mã giọng chưa chuẩn hóa');
 return ['model.safetensors','config.json','tokenizer.json','tokenizer_config.json'].map(name=>'models/'+code+'/'+name)
  .concat(['mau.wav','loi_mau.txt','giong.pt'].map(name=>'giong/'+code+'/'+name));
}
const reviewKeys=['chu_moi_giay','class_temperature','guidance_scale','so_buoc','nghi_cham','nghi_phay'];
function activeReviewLessons(tts){
 const file=path.join(tts,'hoc','so_bai_hoc.json');
 if(!fs.existsSync(file))return [];
 const {tham_so}=JSON.parse(fs.readFileSync(file,'utf8'));
 if(!Array.isArray(tham_so))return [];
 return tham_so.filter(row=>row?.giong===review&&(row.on===undefined||row.on)&&reviewKeys.includes(row.khoa))
  .map(({id,khoa,gia_tri})=>({id:id??null,khoa,gia_tri}));
}
export function verifyVoiceProfile(code,profile){
 if(profile?.id!==code||profileFiles(code).some(name=>!/^[a-f0-9]{64}$/.test(profile.sha256?.[name]??'')))
  throw Error('Kết quả TTS không khớp hồ sơ giọng đã chọn. Cần tạo yêu cầu mới.');
 if(code===review&&(!Array.isArray(profile.lessons)||reviewKeys.some(key=>!Number.isFinite(profile.settings?.[key]))))
  throw Error('Thiếu thông số giọng Kim Mỹ Review V4. Cần tạo yêu cầu mới.');
}
export async function guardVoiceResume(req,run,tts){
 if(!run||req.input_mode==='original')return;
 if(run.request?.voice!==req.voice)throw Error('Lượt cũ dùng bản giọng khác. Giữ nguyên dự án cũ và tạo request_id cùng tên dự án mới.');
 const prior=run.steps?.tts;
 if(prior?.status!=='complete')return;
 const profile=prior.data?.qa?.voice_profile;
 verifyVoiceProfile(req.voice,profile);
 if(run.status==='complete')return;
 if(req.voice===review&&JSON.stringify(activeReviewLessons(tts))!==JSON.stringify(profile.lessons))
  throw Error('Thông số giọng V4 đã đổi. Giữ nguyên lượt cũ và tạo yêu cầu mới.');
 for(const name of profileFiles(req.voice)){
  const hash=crypto.createHash('sha256');
  for await(const chunk of fs.createReadStream(path.join(tts,name)))hash.update(chunk);
  if(hash.digest('hex')!==profile.sha256[name])throw Error('Hồ sơ giọng đã đổi. Giữ nguyên lượt cũ và tạo yêu cầu mới.');
 }
}
export const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
export const hashFile=f=>sha(fs.readFileSync(f));
export function validateRequest(o){
 if(!o||typeof o!=='object'||Array.isArray(o))throw Error('Yêu cầu phải là JSON object');
 const original=o.input_mode==='original'||o.source_url!==undefined;if(original&&o.script!==undefined&&typeof o.script!=='string')throw Error('Kịch bản phải là văn bản');if(o.input_mode==='script'&&o.source_url!==undefined)throw Error('Chọn kịch bản hoặc link tiếng gốc, không gửi cả hai');if(o.input_mode!==undefined&&!['original','script'].includes(o.input_mode))throw Error('Chế độ đầu vào không hợp lệ');if(original&&o.script?.trim())throw Error('Chọn kịch bản hoặc link tiếng gốc, không gửi cả hai');
 if(!original&&(typeof o.script!=='string'||o.script.includes('\0')))throw Error('Lời thoại phải là chuỗi văn bản không chứa NUL');
 if(typeof o.created_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(o.created_at)||!Number.isFinite(Date.parse(o.created_at)))throw Error('created_at cần timestamp ISO hợp lệ');
 const script=original?'':o.script.replace(/\r\n?/g,'\n').trim();
 if(!original&&(script.length<15||script.length>5000))throw Error('Lời thoại cần15–5000ký tự');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(o.request_id||''))throw Error('request_id không hợp lệ');
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(o.uid||'')||typeof o.owner!=='boolean')throw Error('Danh tính yêu cầu không hợp lệ');
 if(!/^mau-[a-z0-9][a-z0-9-]{1,58}$/.test(o.style_id||'')||!Number.isInteger(o.style_revision)||o.style_revision<1)throw Error('Phong cách/phiên bản không hợp lệ');
 if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(o.name||''))throw Error('Tên dự án không hợp lệ');
 const voice=original?'original':voiceCode(o.voice);
 const topic=o.topic??'auto';if(!['auto','my-pham','hang-tet','gia-dung','an-vat','cua-hang'].includes(topic))throw Error('Chủ đề không hợp lệ');
 if(!original)sentences(script);
 return {...(original?{input_mode:'original',source_url:normalizeSourceURL(o.source_url)}:{}),request_id:o.request_id.toLowerCase(),created_at:o.created_at,uid:o.uid,owner:o.owner,style_id:o.style_id,style_revision:o.style_revision,script,name:o.name,topic,voice,...(typeof o.lam_dep==='string'&&/^[a-z0-9-]{1,40}$/.test(o.lam_dep)?{lam_dep:o.lam_dep}:{})};
}
export function sentences(script){const parts=script.split(/(?<=[.!?…])\s+|\n+/u).map(s=>s.trim()).filter(Boolean);if(parts.join(' ').replace(/\s+/g,' ')!==script.replace(/\s+/g,' '))throw Error('Tách câu làm thay đổi lời thoại');if(parts.some(s=>s.split(/\s+/).length>95))throw Error('Một câu quá dài cho giọng đọc; thêm dấu ngắt câu, không tự cắt/bỏ lời');return parts;}
export function requestLocation(file,root){const base=fs.realpathSync(root),requests=path.join(base,'.script-video-requests');if(!path.isAbsolute(file)||!fs.existsSync(file))throw Error('Cần file yêu cầu riêng hợp lệ');const real=fs.realpathSync(file);if(path.dirname(real)!==requests||path.extname(real)!=='.json'||fs.statSync(real).size>40000)throw Error('File yêu cầu ngoài thư mục được phép');const req=validateRequest(JSON.parse(fs.readFileSync(real,'utf8')));if(path.basename(real)!==req.request_id+'.json')throw Error('Tên file không khớp request_id');return {req,real,base,requests};}
export function write(f,o){fs.mkdirSync(path.dirname(f),{recursive:true});const temp=f+'.'+process.pid+'.tmp';fs.writeFileSync(temp,JSON.stringify(o,null,2),{mode:0o600});fs.renameSync(temp,f);}
export function readRun(file){let f=file;if(file.endsWith('.json')&&!file.endsWith('.run.json'))f=file.slice(0,-5)+'.run.json';try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return null}}

// Built-in, immutable editing brief; no user library/style is overwritten.
export const FREE_STYLE_ID='mau-pro-auto';
export function freeStyle(){return {id:FREE_STYLE_ID,name:'Biên tập tự do · Pro',revision:2,state:'ready',owner:'owner',can_edit:false,assets:[],source:null,profile:{decode_version:3,editing:{summary:'Dựng nhanh theo ý thoại; hình đúng sản phẩm, chữ thoáng và nhãn động, không thẻ đen.',shot_seconds:1.1,zoom:[1,1.045,1.02,1.06],timeline_mode:'relative'},colors:{primary:'#E5FF70',accent:'#A9FFE1'},text:{captions:{enabled:true,style:'pop',font:'Be Vietnam Pro',top:1480,size:56,wordsPerPage:3,uppercase:true,color:'#FFFFFF',activeColor:'#E5FF70'},events:[{from:0,to:2.2,role:'title',template:'{{phrase}}',x:90,y:270,w:840,size:72,color:'#E5FF70',anim:'pop'},{from:7,to:8.6,role:'emphasis',template:'{{phrase}}',x:90,y:310,w:840,size:66,color:'#FFFFFF',anim:'slide'},{from:16,to:17.6,role:'label',template:'{{phrase}}',x:90,y:310,w:840,size:66,color:'#A9FFE1',anim:'pop'},{from:25,to:27,role:'label',template:'{{phrase}}',x:90,y:300,w:840,size:66,color:'#E5FF70',anim:'pop'}]},stickers:{events:[{from:.2,to:1.2,emoji:'✨',box:[.73,.27,.12,.08]},{from:9,to:9.7,emoji:'✨',box:[.12,.4,.1,.07]},{from:20,to:20.8,emoji:'✨',box:[.75,.3,.1,.07]}]},transitions:{events:[]},audio:{music:{enabled:true,library_src:'assets/music/vui-ve-120.m4a',bpm:120,volume:.09},sfx:{events:[{at:.1,kind:'pop',volume:.14},{at:7,kind:'whoosh',volume:.1},{at:16,kind:'ding',volume:.1},{at:25,kind:'pop',volume:.1}]}}}}}

export function voiceSegments(script){
 const groups=[];let pending='';for(const part of sentences(script)){pending+=(pending?' ':'')+part;if(pending.split(/\s+/).length>=10){groups.push(pending);pending=''}}
 if(pending){if(groups.length&&groups.at(-1).split(/\s+/).length+pending.split(/\s+/).length<=95)groups[groups.length-1]+=' '+pending;else groups.push(pending)}
 if(groups.some(s=>s.split(/\s+/).length>95))return sentences(script);
 if(groups.join(' ').replace(/\s+/g,' ')!==script.replace(/\s+/g,' '))throw Error('Ghép ngữ cảnh làm đổi lời thoại');return groups;
}
export function splitFailedVoice(parts,sentence){
 const index=sentence-1;if(!Number.isInteger(sentence)||!parts[index])return null;
 let split=sentences(parts[index]);
 if(split.length<2&&parts[index].split(/\s+/).length>=25){
  const text=parts[index],cuts=[...text.matchAll(/[,;:]\s+/g)].map(m=>m.index+m[0].length).filter(n=>text.slice(0,n).trim().split(/\s+/).length>=8&&text.slice(n).trim().split(/\s+/).length>=8);
  cuts.sort((a,b)=>Math.abs(a-text.length/2)-Math.abs(b-text.length/2));
  if(cuts.length)split=[text.slice(0,cuts[0]).trim(),text.slice(cuts[0]).trim()];
 }
 if(split.length<2||split.some(s=>s.split(/\s+/).length<6))return null;
 const next=[...parts.slice(0,index),...split,...parts.slice(index+1)];if(next.join(' ')!==parts.join(' '))throw Error('Tách ngữ cảnh làm thay đổi kịch bản');return next;
}
export function commandFailure(bin,code,stderr='',stdout=''){
 const lines=(stderr+'\n'+stdout).replace(/\u001b\[[0-9;]*m/g,'').replace(/\r/g,'\n').split('\n').map(s=>s.trim()).filter(Boolean),specific=lines.filter(s=>/^(?:RuntimeError|ValueError|OSError|Error|Exception|TypeError|ReferenceError|SyntaxError):/.test(s));
 const text=(specific.at(-1)||lines.filter(s=>!/Loading weights:|Fetching \d+ files:|\|.*it\/s/.test(s)).slice(-4).join(' | ')||'Tiến trình không trả chi tiết lỗi').replace(/\s+/g,' ').slice(-1400);
 return `${String(bin).split('/').at(-1)} lỗi${code}: ${text}`;
}

// 15/12/2026: NV dán kịch bản chép từ ChatGPT còn **in đậm** -> Kim Mỹ đọc thành "Asterix" (79322cdb câu 7 trượt Whisper 0.65 mãi). Bỏ ký hiệu markdown trước khi đọc/phụ đề; chữ lời thoại giữ nguyên.
export function stripMarkdown(text){return String(text??'').replace(/^[ \t]*#{1,6}[ \t]+/gm,'').replace(/\*{2,}|`+/g,'').replace(/^[ \t]*[*-][ \t]+/gm,'').replace(/(?<!\d)\*|\*(?!\d)/g,'').replace(/(^|\s)_{2,}|_{2,}(?=\s|$)/g,'$1').replace(/[ \t]{2,}/g,' ').replace(/^[ \t]+|[ \t]+$/gm,'')}
