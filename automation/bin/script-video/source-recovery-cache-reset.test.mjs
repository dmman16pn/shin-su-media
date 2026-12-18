import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {recoverSources} from './source-recovery.mjs';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sr-reset-'));
const base={version:2,states:{},coverage_policy_version:5,cache_only:true,rounds:[{round:1,selection:[],io_error:'rateLimitExceeded'}]};
for(const [age,expect] of [[60*60e3,false],[60e3,true]]){
  fs.writeFileSync(path.join(tmp,'source-recovery.json'),JSON.stringify({...base,io_failures:[{at:new Date(Date.now()-age).toISOString()}]}));
  await recoverSources({parts:['x'],catalog:[],candidates:[],metadata:[],work:tmp,dest:tmp,exec:async()=>{throw Error('stop')},probe:async()=>{},vision:async()=>{throw Error('stop')},stage:()=>{},lessons:[],KHO:tmp,maxRounds:3}).catch(()=>{});
  const h=JSON.parse(fs.readFileSync(path.join(tmp,'source-recovery.json')));
  assert.equal(!!h.cache_only,expect,`age ${age}`);
}
console.log('PASS cache_only tự hết sau 15 phút, còn mới thì giữ');
