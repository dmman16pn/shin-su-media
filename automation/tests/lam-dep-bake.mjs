import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vk-lam-dep-bake-'));
process.env.VK_LAM_DEP_DIR=path.join(tmp,'store');process.env.VK_LAM_DEP_LOG=path.join(tmp,'logs/lam-dep.jsonl');
// python giả: nhận lệnh lam_dep.py → chép vào→ra + ghi báo cáo lấy từ FAKE_REPORT; FAKE_EXIT ≠ 0 thì thoát lỗi
const fake=path.join(tmp,'fake-py.mjs');
fs.writeFileSync(fake,`#!/usr/bin/env node
import fs from 'node:fs';const a=process.argv.slice(2);if(process.env.FAKE_EXIT&&process.env.FAKE_EXIT!=='0'){console.error('hỏng giả');process.exit(Number(process.env.FAKE_EXIT));}
if(a[0].endsWith('nhan_nguoi.py')){fs.writeFileSync(a[2],process.env.FAKE_SCAN||'{"fps":3,"nguoi":[]}');process.exit(0)}process.stderr.write(['TIEN_DO 0 100','TIEN_DO 50 100','TIEN_DO 100 100',''].join(String.fromCharCode(10)));const g=(k)=>a[a.indexOf(k)+1];fs.copyFileSync(g('--vao'),g('--ra'));fs.copyFileSync(g('--cau-hinh'),g('--ra')+'.cfg.json');fs.writeFileSync(g('--bao-cao'),process.env.FAKE_REPORT);`);
fs.chmodSync(fake,0o755);process.env.VK_LAM_DEP_PY=fake;
// Chỉ cho phép lệnh ghi tệp giả trong thư mục kiểm thử.
process.env.VK_LAM_DEP_NO_ALERT='1';
process.env.VK_LAM_DEP_ALERT_CMD=path.join(tmp,'disabled');
const DT=await import('../bin/lam-dep/doi-tuong.mjs');
const B=await import('../bin/lam-dep/bake.mjs');
const rp=(o={})=>JSON.stringify({so_khung:10,giay:1,nguoi:[{track:'t1',ti_le_nhan:0.95,do_giong_truoc_sau:0.97,nhap_nhay:0.4,nhap_nhay_goc:0.4,...o}],mau_san_pham:{lech:0.2},am_thanh_khop:true});
try{
  const vao=path.join(tmp,'vao.mp4');fs.writeFileSync(vao,'video');
  const km=DT.nhanBan('ai-de-xuat','Kim Mỹ');
  const scan={nguoi:[{track:'t1',ti_le:0.9,thumb:'t1.jpg',nhung:Array(128).fill(0.1),khop:{id:km.id,ten:'Kim Mỹ',do_giong:0.7}},{track:'t2',ti_le:0.3,thumb:'t2.jpg',nhung:Array(128).fill(0.2),khop:null}]};
  const lc=B.chonTuDong(scan);assert.deepEqual(lc,{bat:true,gan:{t1:km.id,t2:null}});
  const hocDir=path.join(tmp,'hoc');fs.mkdirSync(hocDir);fs.writeFileSync(path.join(hocDir,'bai-hoc.json'),JSON.stringify({lessons:[{id:'ld1',tuyen:'lam-dep',on:true,text:'Da Kim Mỹ còn hơi sần',tham_so:{min_da:5}},{id:'khac',tuyen:'meo',on:true,text:'x'}]}));
  let ra=path.join(tmp,'ra.mp4');process.env.FAKE_REPORT=rp();
  let bc=await B.bakeFile(vao,ra,lc,{scan,hocDir});
  assert.equal(bc.ap,true,JSON.stringify(bc));assert.equal(bc.file,ra);assert.equal(bc.nguoi.length,1);assert.equal(bc.nguoi[0].doi_tuong,km.id);assert.equal(bc.nguoi[0].ten,'Kim Mỹ');
  assert.equal(bc.mau_theo,'Kim Mỹ');assert.ok(bc.nguoi[0].chua_ap_dung.includes('thon_mat'));
  assert.deepEqual(bc.bai_hoc.map(b=>b.id),['ld1']);assert.match(bc.de_xuat[0],/min_da \+5/);assert.equal(bc.nguoi[0].thong_so.min_da,20);
  const cfg=JSON.parse(fs.readFileSync(ra+'.cfg.json','utf8'));assert.equal(cfg.nguoi.length,1);assert.equal(cfg.nguoi[0].thong_so.min_da,20);assert.equal(cfg.mau.vung_sang,-14);assert.ok(!('min_da' in cfg.mau));
  process.env.FAKE_REPORT=rp({do_giong_truoc_sau:0.5});bc=await B.bakeFile(vao,path.join(tmp,'r2.mp4'),lc,{scan});
  assert.equal(bc.ap,false);assert.match(bc.bo_qua,/khác người thật/);assert.equal(bc.file,vao);assert.ok(!fs.existsSync(path.join(tmp,'r2.mp4')));
  process.env.FAKE_REPORT=rp({ti_le_nhan:0.4});bc=await B.bakeFile(vao,path.join(tmp,'r3.mp4'),lc,{scan});assert.equal(bc.ap,false);assert.match(bc.bo_qua,/60%/);
  process.env.FAKE_EXIT='1';bc=await B.bakeFile(vao,path.join(tmp,'r4.mp4'),lc,{scan});assert.equal(bc.ap,false);assert.match(bc.bo_qua,/lỗi/);assert.equal(bc.file,vao);process.env.FAKE_EXIT='0';
  bc=await B.bakeFile(vao,path.join(tmp,'r5.mp4'),{bat:true,gan:{t1:null,t2:null}},{scan});assert.equal(bc.ap,false);assert.equal(bc.file,vao);
  // bằng chứng + cảnh báo 2 lần hỏng liền
  const d=path.join(tmp,'proj');fs.mkdirSync(d);
  process.env.FAKE_REPORT=rp();let ok=B.ghiBangChung(d,await B.bakeFile(vao,path.join(tmp,'r6.mp4'),lc,{scan}));assert.ok(!ok.canh_bao);
  assert.ok(fs.existsSync(path.join(d,'.lam-dep-applied.json')));assert.equal(fs.readFileSync(process.env.VK_LAM_DEP_LOG,'utf8').trim().split('\n').length,1);
  process.env.FAKE_EXIT='1';const h1=B.ghiBangChung(d,await B.bakeFile(vao,path.join(tmp,'r7.mp4'),lc,{scan}));assert.ok(!h1.canh_bao);
  const h2=B.ghiBangChung(d,await B.bakeFile(vao,path.join(tmp,'r8.mp4'),lc,{scan}));assert.match(h2.canh_bao,/Làm đẹp hỏng 2 lần liền/);
  assert.match(JSON.parse(fs.readFileSync(path.join(d,'.lam-dep-applied.json'),'utf8')).canh_bao,/2 lần liền/);process.env.FAKE_EXIT='0';
  // #9: nhiều clip không có người KHÔNG phải hỏng; hỏng thật 2 lần → cảnh báo + gửi hộp tin (lệnh giả)
  const alertLog=path.join(tmp,'alert.txt'),alertCmd=path.join(tmp,'alert.sh');fs.writeFileSync(alertCmd,`#!/bin/sh\necho "$HOP_TIN_NGUON|$1" >> ${alertLog}\n`);fs.chmodSync(alertCmd,0o755);process.env.VK_LAM_DEP_ALERT_CMD=alertCmd;
  process.env.VK_LAM_DEP_NO_ALERT='0';
  fs.writeFileSync(process.env.VK_LAM_DEP_LOG,'');
  for(let i=0;i<2;i++)assert.ok(!B.ghiBangChung(d,{ap:false,file:vao,bo_qua:'a.mp4: không có người nào được chọn làm đẹp | b.mp4: không có người nào được chọn làm đẹp',hong:false,nguoi:[]}).canh_bao);
  process.env.FAKE_EXIT='1';B.ghiBangChung(d,await B.bakeFile(vao,path.join(tmp,'r9.mp4'),lc,{scan}));const h3=B.ghiBangChung(d,await B.bakeFile(vao,path.join(tmp,'r10.mp4'),lc,{scan}));process.env.FAKE_EXIT='0';
  assert.match(h3.canh_bao,/2 lần liền/);for(let i=0;i<150&&!fs.existsSync(alertLog);i++)await new Promise(r=>setTimeout(r,100));
  assert.match(fs.readFileSync(alertLog,'utf8'),/^video-kit-lam-dep\|.*hỏng 2 lần liền/);
  // #8: video quá dài thì không làm đẹp (ngân sách ~6 khung/giây xử lý, tối đa 50 phút)
  assert.equal(B.quaDai(600,60),true);assert.equal(B.quaDai(39,60),false);assert.equal(B.quaDai(39,null),false);
  // #1 + #2/#3: giữ bản sao gốc trong dự án + lưu lệnh tạo + lưu kết quả quét để làm lại đúng từng người
  process.env.FAKE_SCAN=JSON.stringify({fps:3,nguoi:[{track:'t1',ti_le:0.9,thumb:'t1.jpg',nhung:Array(128).fill(0.1),khop:{id:km.id,do_giong:0.7}}]});process.env.FAKE_REPORT=rp();
  const d2=path.join(tmp,'proj2');fs.mkdirSync(d2);const vao2=path.join(tmp,'vao2.mp4');fs.writeFileSync(vao2,'video2');
  const kq=await B.lamDepNguon(d2,[vao2],'auto',{lenh:{flow:'new',args:['new',vao2,'--tuyen','meo','--lam-dep','auto']}});
  const goc=JSON.parse(fs.readFileSync(path.join(d2,'.lam-dep/goc.json'),'utf8'));assert.ok(goc[0].startsWith(path.join(d2,'.lam-dep')));fs.rmSync(vao2);assert.equal(fs.readFileSync(goc[0],'utf8'),'video2');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d2,'.lam-dep/lenh.json'),'utf8')),{flow:'new',args:['new',vao2,'--tuyen','meo','--lam-dep','auto'],inputs:[vao2]});
  assert.equal(JSON.parse(fs.readFileSync(path.join(d2,'.lam-dep/scan-0.json'),'utf8')).nguoi[0].track,'t1');assert.equal(kq.snapshot.ap,true);
  // #4: Clone kịch bản làm đẹp từng clip nguồn qua bộ đệm — thư mục đệm tự tạo, lần 2 dùng lại bản đã làm
  const cache=path.join(tmp,'cache-moi'),c1=path.join(tmp,'c1.mp4');fs.writeFileSync(c1,'clip1');const d3=path.join(tmp,'proj3');fs.mkdirSync(d3);
  const k1=await B.lamDepNguon(d3,[c1],km.id,{cacheDir:cache});assert.equal(k1.snapshot.ap,true,JSON.stringify(k1.bangChung).slice(0,300));assert.ok(k1.inputs[0].startsWith(cache));
  process.env.FAKE_EXIT='1';const k2=await B.lamDepNguon(d3,[c1],km.id,{cacheDir:cache});process.env.FAKE_EXIT='0';assert.equal(k2.inputs[0],k1.inputs[0]);assert.equal(k2.snapshot.ap,true);
  // tiến độ làm đẹp chuyển lên trên để app hiện % + thời gian còn lại (2 clip → 0..0.5 rồi 0.5..1)
  const td=[];const c2=path.join(tmp,'c2.mp4'),c3=path.join(tmp,'c3.mp4');fs.writeFileSync(c2,'x2');fs.writeFileSync(c3,'x3');const d4=path.join(tmp,'proj4');fs.mkdirSync(d4);
  await B.lamDepNguon(d4,[c2,c3],km.id,{tienDo:(f)=>td.push(f)});
  assert.ok(td.length>=4,JSON.stringify(td));assert.equal(td.at(-1),1);assert.ok(td.some(f=>f>0.2&&f<0.3));assert.deepEqual(td,[...td].sort((x,y)=>x-y));
  console.log('PASS lam-dep-bake');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
