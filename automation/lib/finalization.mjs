import {verifiedInput} from '../bin/script-video/original-source.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
const json=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return null}};
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
export const canonicalRecipeHash=x=>crypto.createHash('sha256').update(JSON.stringify(ordered(x))).digest('hex');
const cache=new Map(),stamp=s=>[s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
export function outputInfo(file){
 const stat=fs.statSync(file),key=stamp(stat),old=cache.get(file);if(old?.key===key)return old;
 const hash=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),buf=Buffer.allocUnsafe(1048576);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n))}finally{fs.closeSync(fd)}
 const p=spawnSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file],{encoding:'utf8',timeout:20000,maxBuffer:1000000});if(p.status!==0||stamp(fs.statSync(file))!==key)throw Error('Bản video đang thay đổi hoặc không đọc được');const media=JSON.parse(p.stdout),video=media.streams?.find(s=>s.codec_type==='video');if(!video||!(+media.format?.duration>0))throw Error('File không có hình video hợp lệ');
 const result={key,sha:hash.digest('hex'),size:stat.size,mtime:stat.mtimeMs,width:video.width,height:video.height,duration:+media.format.duration,audio:media.streams.some(s=>s.codec_type==='audio')};cache.set(file,result);if(cache.size>500)cache.delete(cache.keys().next().value);return result;
}
export function inspectFinalization({dir,project,jobs=[],workerReady=true}){
 const editFile=path.join(dir,'edit.json'),edit=json(editFile),base={available:true,state:'blocked',recipe_hash:null,edit_time:fs.existsSync(editFile)?fs.statSync(editFile).mtimeMs:0};if(!edit||!Array.isArray(edit.layers)||!(edit.duration>0))return {...base,reason:'Dữ liệu chỉnh sửa chưa hợp lệ'};
 base.recipe_hash=canonicalRecipeHash(edit);
 const active=jobs.find(j=>j.status==='running'&&j.project===project&&['finalize','render','script-video','new','ai','append','srt','relisten','prep','tuyen','scenes','manhinh','anhnhac','cut','style'].includes(j.kind));if(active)return {...base,state:'running',job:active,reason:'Đang cập nhật bản hoàn chỉnh'};
 const original=json(path.join(dir,'script-video-request.json')),script=json(path.join(dir,'script-video-result.json'));
 const scriptComplete=!original||(script?.ok===true&&script.project===project&&script.request_id===original.request_id&&script.style_id===original.style_id&&script.style_revision===original.style_revision&&verifiedInput(original,script,dir)&&script.visual?.ok===true&&Array.isArray(script.visual.critical)&&!script.visual.critical.length&&script.qc?.at&&Array.isArray(script.qc.block)&&!script.qc.block.length);
 if(!scriptComplete)return {...base,reason:'Video tạo từ kịch bản chưa qua kiểm tra; tiếp tục lượt tạo trước khi tải bản hoàn chỉnh'};
 if(fs.existsSync(path.join(dir,'style-apply-error.json'))&&!json(path.join(dir,'style-apply-result.json'))?.ok)return {...base,reason:'Video theo phong cách chưa qua kiểm tra'};
 const out=path.join(dir,'out.mp4');if(!fs.existsSync(out))return {...base,state:workerReady?'missing':'blocked',reason:workerReady?'Chưa có bản hoàn chỉnh':'Chức năng cập nhật video đang được chuẩn bị'};
 let info;try{info=outputInfo(out)}catch(e){return {...base,reason:e.message}}
 const audioRequired=edit.layers.some(l=>l.enabled!==false&&['audio','music','sfx','voice'].includes(l.type)&&l.volume!==0);if(audioRequired&&!info.audio)return {...base,reason:'Bản hoàn chỉnh đang thiếu tiếng'};
 const proof=json(path.join(dir,'.finalization-proof.json')),qc=json(path.join(dir,'.qc.json'));
 const manual=proof?.ok!==false&&proof?.project===project&&proof?.recipe_hash===base.recipe_hash&&proof.render_recipe_hash===base.recipe_hash&&proof?.output_sha256===info.sha&&proof?.qc?.at&&Array.isArray(proof.qc.block)&&!proof.qc.block.length&&Date.parse(proof.finished_at)>=info.mtime-1000;
 const current=info.mtime+0.5>=base.edit_time;
 if(!manual&&(!current||(original&&script.output_sha256!==info.sha)))return {...base,state:workerReady?'stale':'blocked',reason:workerReady?'Có chỉnh sửa mới, cần cập nhật bản hoàn chỉnh':'Chức năng cập nhật video đang được chuẩn bị'};
 if(!manual&&qc?.block?.length)return {...base,reason:'Bản video còn lỗi kiểm tra chất lượng'};
 const download='/api/project/'+encodeURIComponent(project)+'/download';return {...base,state:'fresh',output_hash:info.sha,size:info.size,width:info.width,height:info.height,duration:info.duration,source:manual?'saved-edit':original?'script-video':'existing-original',feedback:manual?(proof.feedback||null):null,download_url:download+'?v='+info.sha,play_url:download+'?inline=1&v='+info.sha};
}
export function validFinalizationProof(dir,project,recipeHash){const p=json(path.join(dir,'.finalization-proof.json'));return !!(p?.project===project&&p.recipe_hash===recipeHash&&p.render_recipe_hash===recipeHash&&p.qc?.at&&Array.isArray(p.qc.block)&&!p.qc.block.length&&p.output_sha256===outputInfo(path.join(dir,'out.mp4')).sha);}
