import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {recoverSources} from './source-recovery.mjs';
// 15/12/2026: lượt tiếng gốc fffbbdb0 đã tiêu hết 3 lượt từ 03/12 → mỗi lần bấm Thử lại vòng for bị bỏ qua, báo "thiếu cảnh: ." ngay (57 lần liền)
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sr-rounds-'));
const old={version:2,coverage_policy_version:5,states:{'261128-aaaaaa':{id:'261128-aaaaaa',usable:false,reason:'sai hàng'}},rounds:[{round:1,io_error:'rateLimitExceeded'},{round:2,error:'Chưa có nguồn minh họa đủ nội dung'},{round:3,error:'Chưa có nguồn minh họa đủ nội dung'}]};
fs.writeFileSync(path.join(tmp,'source-recovery.json'),JSON.stringify(old));
let calls=0;
const err=await recoverSources({parts:['x'],catalog:[],candidates:[],metadata:[],work:tmp,dest:tmp,exec:async()=>{throw Error('stop')},probe:async()=>{},vision:async()=>{calls++;return {sentences:[],missing:['x']}},stage:()=>{},lessons:[],KHO:tmp,maxRounds:3}).catch(e=>e);
assert.equal(calls,3,'lượt thử lại mới phải được chọn lại đủ 3 lượt');
assert.match(err.message,/Chưa có nguồn minh họa/,'lý do lỗi không được rỗng');
const h=JSON.parse(fs.readFileSync(path.join(tmp,'source-recovery.json')));
assert.equal(h.retry_history.length,1);assert.equal(h.retry_history[0].rounds.length,3,'giữ bằng chứng 3 lượt cũ');
assert.equal(h.states['261128-aaaaaa'].usable,false,'giữ phán quyết clip đã kiểm');
assert.ok(fs.readdirSync(tmp).some(f=>f.startsWith('source-recovery.json.before-retry-')),'có bản sao lưu');
console.log('PASS hết lượt cũ thì lần thử lại có 3 lượt mới, giữ bằng chứng + phán quyết clip');
// Hết lượt vì thiếu cảnh THẬT (không có lỗi Drive) thì không cấp lượt mới, nhưng lý do không được rỗng
const tmp2=fs.mkdtempSync(path.join(os.tmpdir(),'sr-rounds2-'));
fs.writeFileSync(path.join(tmp2,'source-recovery.json'),JSON.stringify({...old,rounds:old.rounds.slice(1).concat([{round:3,error:'Thiếu cảnh hoa mai'}])}));
let calls2=0;const err2=await recoverSources({parts:['x'],catalog:[],candidates:[],metadata:[],work:tmp2,dest:tmp2,exec:async()=>{},probe:async()=>{},vision:async()=>{calls2++;return {}},stage:()=>{},lessons:[],KHO:tmp2,maxRounds:3}).catch(e=>e);
assert.equal(calls2,0);assert.match(err2.message,/Thiếu cảnh hoa mai.*hết 3 lượt/);
console.log('PASS hết lượt vì thiếu cảnh thật thì giữ khoá, có lý do rõ');
