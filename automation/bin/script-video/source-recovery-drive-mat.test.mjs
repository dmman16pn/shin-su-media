// 15/12/2026: tệp nguồn bị xoá/chuyển trên Drive ("directory not found") thì loại clip đó, chọn lại — không làm chết cả việc (79322cdb).
import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {recoverSources} from './source-recovery.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sr-mat-'));fs.mkdirSync(path.join(tmp,'lib'));
fs.writeFileSync(path.join(tmp,'lib/chung.js'),"module.exports={CH:{DRIVE:'gdrive:KHO'}}");
fs.writeFileSync(path.join(tmp,'source-recovery.json'),JSON.stringify({version:2,states:{},coverage_policy_version:5,rounds:[]}));
const id='261201-aaaaaa';let calls=0,seen2=null;
await recoverSources({parts:['Giỏ quà Tết'],catalog:[],candidates:[{id,file:'a.mp4',drive:'x/a.mp4'}],metadata:[{id}],work:tmp,dest:tmp,
 exec:async(cmd,args)=>{if(args[0]==='lsjson')throw Error('rclone lỗi3: NOTICE: Failed to lsjson: directory not found');throw Error('stop')},
 probe:async()=>{},stage:()=>{},lessons:[],KHO:tmp,maxRounds:3,
 vision:async(prompt)=>{calls++;if(calls===1)return {sentences:[{index:0,matched:true,clip_ids:[id]}]};seen2=prompt;throw Error('stop')}}).catch(()=>{});
const h=JSON.parse(fs.readFileSync(path.join(tmp,'source-recovery.json')));
assert.equal(h.states[id]?.usable,false,'clip mất trên Drive phải bị loại');
assert.match(h.rounds[0].io_error,/directory not found/);
assert.equal(h.cache_only,undefined,'không được nhầm thành Drive giới hạn');
console.log('PASS clip mất trên Drive bị loại, việc chọn lại thay vì chết');
