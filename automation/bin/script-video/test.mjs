import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync,spawn} from 'node:child_process';import {VOICES,guardVoiceResume,verifyVoiceProfile,validateRequest,sentences,voiceSegments,stripMarkdown,requestLocation,sha,write,readRun,splitFailedVoice,commandFailure} from './request.mjs';import {adaptPresentation,fitLabels} from './presentation.mjs';import {createScriptVideo,errorRate,numericClaimsCheck} from '../script-video.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'script-video-test-')),rid='12345678-1234-4234-8234-123456789abc',script='Bộ mỹ phẩm giá 30k.\r\nGiảm 50% hôm nay!';const req={request_id:rid,created_at:'2026-11-28T00:00:00Z',uid:'owner',owner:true,style_id:'mau-test',style_revision:2,script,name:'script-fixture',topic:'my-pham',voice:'kim-my-v1'};
try{let v=validateRequest(req);
const v4='kim-my-review-v4',v3='kim-my-review-v3',v2='kim-my-review-v2';
assert.deepEqual(VOICES.map(x=>x.id),[v4,v3,v2]);assert.equal(VOICES.filter(x=>x.default).length,1);
for(const voice of [undefined,null,'Kim Mỹ','vo','V1','kim-my-v1','Kim Mỹ V1','Kim Mỹ Review V4',v4])assert.equal(validateRequest({...req,voice}).voice,v4);
for(const voice of ['Kim Mỹ Review V3',v3])assert.equal(validateRequest({...req,voice}).voice,v3);
for(const voice of ['Kim Mỹ Review V2',v2])assert.equal(validateRequest({...req,voice}).voice,v2);
for(const voice of ['unknown',42,'../kim-my-review-v4',['kim-my-v1']])assert.throws(()=>validateRequest({...req,voice}));
const original=validateRequest({...req,script:'',input_mode:'original',source_url:'https://youtu.be/abcdefghijk'});
assert.equal(original.voice,'original');await guardVoiceResume(original,{request:original},tmp);
const sampleSettings={chu_moi_giay:5.3,class_temperature:.9,guidance_scale:2.5,so_buoc:48,nghi_cham:.20,nghi_phay:.11};
const voiceProfile={id:v4,sha256:{},settings:sampleSettings,lessons:[]};
for(const [dir,files] of [['models',['model.safetensors','config.json','tokenizer.json','tokenizer_config.json']],['giong',['giong.pt','mau.wav','loi_mau.txt']]]){
 for(const filename of files){
  const rel=path.join(dir,v4,filename),f=path.join(tmp,rel);
  fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,rel);voiceProfile.sha256[rel]=sha(rel);
 }
}
verifyVoiceProfile(v4,voiceProfile);assert.throws(()=>verifyVoiceProfile(v2,voiceProfile));assert.throws(()=>verifyVoiceProfile(v4,{id:v4}));
const oldStep={status:'complete',data:{qa:{voice_profile:voiceProfile}}},journal={request:v,status:'error',steps:{tts:oldStep}};
await guardVoiceResume(v,journal,tmp);
for(const voice of [v2,v3]){
 await assert.rejects(guardVoiceResume(v,{...journal,request:{...v,voice}},tmp),/bản giọng khác/);
 await assert.rejects(guardVoiceResume({...v,voice},{...journal,request:{...v,voice}},tmp),/không khớp/);
}
const book=path.join(tmp,'hoc','so_bai_hoc.json');
for(const [khoa,gia_tri] of Object.entries(sampleSettings)){
 const row={id:'V4-'+khoa,giong:v4,khoa,gia_tri};
 write(book,{tham_so:[{...row,on:false},{...row,giong:v3}]});
 await guardVoiceResume(v,journal,tmp);
 write(book,{tham_so:[row]});
 await assert.rejects(guardVoiceResume(v,journal,tmp),/Thông số giọng V4 đã đổi/);
 voiceProfile.lessons=[{id:row.id,khoa,gia_tri}];
 write(book,{tham_so:[{...row,ap:89}]});
 await guardVoiceResume(v,journal,tmp);
 voiceProfile.lessons=[];
}
write(book,{tham_so:[]});
const emphasis='**Trời ơi!!** Món này dùng thích quá! Hôm nay giảm 50% nha!';
assert.equal(voiceSegments(stripMarkdown(emphasis)).join(' '),'Trời ơi!! Món này dùng thích quá! Hôm nay giảm 50% nha!');

await assert.rejects(guardVoiceResume(v,{...journal,request:req},tmp),/bản giọng khác/);
await assert.rejects(guardVoiceResume(v,{...journal,steps:{tts:{status:'complete',data:{qa:{}}}}},tmp),/không khớp/);
for(const rel of ['models/'+v4+'/model.safetensors','giong/'+v4+'/mau.wav','giong/'+v4+'/giong.pt']){
 const f=path.join(tmp,rel);fs.writeFileSync(f,'changed');await assert.rejects(guardVoiceResume(v,journal,tmp),/Hồ sơ giọng đã đổi/);fs.writeFileSync(f,rel);
}
assert.equal(v.script,'Bộ mỹ phẩm giá 30k.\nGiảm 50% hôm nay!');assert.equal(v.created_at,req.created_at);assert.equal(sha(v.script),sha(validateRequest({...req,script:v.script}).script));assert.deepEqual(sentences(v.script),['Bộ mỹ phẩm giá 30k.','Giảm 50% hôm nay!']);for(const patch of [{script:{}},{script:'abc\0defghijklmno'},{created_at:'bad'},{created_at:'1'},{script:Array(96).fill('mỹphẩm').join(' ')},{voice:'other'},{name:'../escape'},{script:'x'.repeat(5001)}])assert.throws(()=>validateRequest({...req,...patch}));
const rf=path.join(tmp,'.script-video-requests',rid+'.json');write(rf,v);assert.equal(requestLocation(rf,tmp).req.script,v.script);const wrong=path.join(tmp,'outside.json');write(wrong,v);assert.throws(()=>requestLocation(wrong,tmp));write(rf.slice(0,-5)+'.run.json',{request_id:rid,status:'error'});assert.equal(readRun(rf).request_id,rid);fs.unlinkSync(rf.slice(0,-5)+'.run.json');
// An archived V1 run must stay byte-identical, even when an old request is retried.
for(const status of ['complete','error','cancelled']){
 const runFile=rf.slice(0,-5)+'.run.json',prior={...journal,request:req,status,input_hash:sha(JSON.stringify(req)),error:'old'};
 write(rf,req);write(runFile,prior);const before=fs.readFileSync(runFile);
 await assert.rejects(createScriptVideo(rf,{projectsRoot:tmp}),/bản giọng khác/);
 assert.deepEqual(fs.readFileSync(runFile),before);assert.deepEqual(JSON.parse(fs.readFileSync(rf)),req);fs.unlinkSync(runFile);
}
write(rf,v);
const nf=path.join(tmp,'normalize.json');write(nf,{sentences:sentences(v.script)});const py=path.resolve(import.meta.dirname,'../../tools/avs/.venv/bin/python');const n=spawnSync(py,[path.join(import.meta.dirname,'normalize.py'),nf],{encoding:'utf8'});assert.equal(n.status,0,n.stderr);const normalized=JSON.parse(n.stdout);assert.equal(normalized.sentences[0].original,'Bộ mỹ phẩm giá 30k.');assert.match(normalized.sentences[0].spoken,/ba mươi nghìn/);assert.equal(normalized.sentences[1].spoken,'Giảm năm mươi phần trăm hôm nay!');assert.equal(errorRate('Mỹ phẩm đẹp','Mỹ phẩm đẹp!'),0);assert(numericClaimsCheck(normalized,'Bộ mỹ phẩm giá ba mươi nghìn. Giảm năm mươi phần trăm hôm nay!'));assert.throws(()=>numericClaimsCheck(normalized,'Bộ mỹ phẩm giá hai mươi nghìn. Giảm năm mươi phần trăm hôm nay!'),/số\/giá/);const p=adaptPresentation({text:{events:[{sample:'RAW'},{sample:'EDIT'},{x:.1,y:.2,w:.8,size:.04,output_text:'NHỎ GỌN DỄ MANG THEO'}]},effects:{events:[{kind:'blur'},{kind:'glow'}]}},[{id:'combo-presentation-20261128'}]);assert.equal(p.profile.text.events.length,1);assert.equal(p.profile.text.events[0].x,108);assert.equal(p.profile.text.events[0].w,864);assert(!p.profile.effects.events.some(e=>e.kind==='blur'));fitLabels(p.profile,[{id:'combo-presentation-20261128'}]);assert(p.profile.text.events[0].output_text.split('\n').length<=2);
const check=spawnSync(py,[path.join(import.meta.dirname,'tts-resume.py'),'--check'],{encoding:'utf8'});assert.equal(check.status,0,check.stderr);
const longClause='Hàng hóa có sẵn tại kho, anh chị ở gần cứ ghé lựa trực tiếp, còn ở xa bên em đóng hàng giao đi toàn quốc luôn nghen!';const clauses=['Câu đã đạt.',longClause,'Câu tiếp theo.'],repaired=splitFailedVoice(clauses,2);assert.equal(repaired.join(' '),clauses.join(' '));assert.equal(repaired.length,4);assert.equal(repaired[0],clauses[0]);assert.equal(repaired.at(-1),clauses.at(-1));assert.equal(splitFailedVoice(['Câu ngắn, giữ nguyên.'],1),null);
const fake=spawn(process.execPath,['-e','setInterval(()=>{},1000)',path.resolve(import.meta.dirname,'../script-video.mjs'),'create',rf],{stdio:'ignore'});try{await new Promise(r=>setTimeout(r,100));fs.mkdirSync(rf.slice(0,-5),{recursive:true});write(path.join(rf.slice(0,-5),'worker.lock'),{pid:fake.pid,request_id:rid,input_hash:sha(JSON.stringify(v))});await assert.rejects(createScriptVideo(rf,{projectsRoot:tmp}),/đang được xử lý/)}finally{fake.kill('SIGTERM')}
assert.match(commandFailure('node',1,'','\u001b[31mTypeError: object is not iterable\u001b[0m\n at renderRootSync(...)\n at ReactStack(...)'),/TypeError: object is not iterable/);
console.log('PASS script-video: pure validation/identity/created_at, exact punctuation/newlines, numeric spoken normalization, private roots, journal reads, adapter syntax, verified-process duplicate lock. No model mock presented as product evidence.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
