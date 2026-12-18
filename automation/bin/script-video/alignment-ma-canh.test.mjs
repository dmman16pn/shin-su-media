import assert from 'node:assert';import {validateVisualPlan} from './alignment.mjs';
const words=[{w:'mua',s:0,e:.3},{w:'giỏ',s:.3,e:.6},{w:'quà',s:.6,e:.9}];
const clips=[{id:'261207-aca8ac',actual_visual:'túi quà'},{id:'261207-79d89c',actual_visual:'giỏ quà'}];
const r=validateVisualPlan({spans:[{start_word:0,end_word:2,clip_id:'261205-aca8ac',reason:'x'}]},words,clips,1);
assert.equal(r[0].clip_id,'261207-aca8ac');
assert.throws(()=>validateVisualPlan({spans:[{start_word:0,end_word:2,clip_id:'261205-zzzzzz',reason:'x'}]},words,clips,1),/span 0/);
const dup=[{id:'261207-aca8ac',actual_visual:'a'},{id:'261208-aca8ac',actual_visual:'b'}];
assert.throws(()=>validateVisualPlan({spans:[{start_word:0,end_word:2,clip_id:'261205-aca8ac',reason:'x'}]},words,dup,1),/span 0/);
console.log('PASS alignment-ma-canh');
