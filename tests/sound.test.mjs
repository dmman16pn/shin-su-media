import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile,symlink,utimes,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir,homedir} from 'node:os'
import {voiceInput,cleanScript,voiceProfile,voiceMatches,recordedProfile,speak} from '../server/studio/kim-my.mjs'
import {defaultVoice,legacyVoice,voiceModels,voiceLabel,reuseVoice} from '../shared/voice.mjs'
import {filters,driveView,rank,chooseClips} from '../server/studio/drive.mjs'
import {assignmentForSound,compareAudio} from '../server/studio/montage.mjs'
import {projectInfo} from '../server/studio/projects.mjs'
const clip=(id,words,other={})=>({id:'261201-'+id,words,title:words,job:id,bytes:4096,seconds:3,roots:[],group:'tet',uses:0,quality:1,...other})
const a=clip('aaaaaa','den long'),b=clip('bbbbbb','trang tri tet'),c=clip('cccccc','trang tri tet',{price:true})
test('Kim Mỹ reads clean text, numbers optional, speed bounded',()=>{
 assert.deepEqual(voiceInput({script:' **Chào** 123!',speed:1.05,convert:false}),{title:'Chào 123!',script:'Chào 123!',speed:1.05,convert:false,voiceModel:'kim-my-review-v4'})
 assert.equal(cleanScript('## Kịch bản\nXin chào!'),'Kịch bản\nXin chào!')
 for(const x of [{script:'**'},{script:'A',speed:1.31},{script:'A',speed:'1'},{script:'1'.repeat(5001)}])assert.throws(()=>voiceInput(x))
})
test('Review V4 is the default. V3 and V2 remain available. Never generate V1, even through the renderer.',async()=>{
 assert.deepEqual(voiceModels,['kim-my-review-v4','kim-my-review-v3','kim-my-review-v2'])
 assert.deepEqual(voiceProfile(),{model:'kim-my-review-v4',code:'kim-my-review-v4'})
 assert.deepEqual(voiceModels.map(voiceLabel),['Review V4','Review V3','Review V2'])
 for(const model of voiceModels){
  assert.equal(voiceProfile(model).code,model)
  assert.equal(voiceInput({script:'Mấy bà ơi!',voiceModel:model}).voiceModel,model)
  assert.equal(reuseVoice(model),model)
 }
 for(const model of [null,42,'kim-my-review-v5','../../kim-my-v1',{},'minh-man','vo','kim-my-v1','__proto__','review','']){
  assert.throws(()=>voiceInput({script:'Mỹ',voiceModel:model}),e=>e.status===400)
  await assert.rejects(speak('unused',{voiceModel:model}),{status:400})
 }
})
test('Keep review interjections and punctuation intact when submitting V4',()=>{
 const script='Trời ơi! Mấy bà ơi, nhìn nè… Ơ, xinh quá ha!'
 const params=voiceInput({script})
 assert.equal(params.voiceModel,'kim-my-review-v4')
 assert.equal(params.script,script)
})
test('V1 archived log reads remain exact, while reusing its script selects V4',()=>{
 const key='3e29730d-d8f5-4cbb-9898-b8285feab02a'
 const old={file:'shinsu_'+key+'.wav',giong:'vo',model:join(homedir(),'apps/tao-loi-thoai/models/kim-my-v1')}
 for(const model of [legacyVoice,undefined,null]){
  assert.equal(voiceLabel(model),'V1 · Bản lưu')
  assert.equal(reuseVoice(model),defaultVoice)
  assert.ok(voiceMatches(old,key,recordedProfile(model)))
  assert.ok(!voiceMatches(old,key,voiceProfile(reuseVoice(model))))
 }
 assert.throws(()=>recordedProfile('other'),{status:400})
 assert.throws(()=>voiceProfile(reuseVoice('other')),{status:400})
})
test('Accept a Kim Mỹ render only for the requested model, speaker and WAV',()=>{
 const key='3e29730d-d8f5-4cbb-9898-b8285feab02a'
 for(const model of voiceModels){
  const profile=voiceProfile(model)
  const record={file:'shinsu_'+key+'.wav',giong:profile.code,model:join(homedir(),'apps/tao-loi-thoai/models',model)}
  assert.ok(voiceMatches(record,key,profile))
  assert.ok(!voiceMatches({...record,model:'/elsewhere/'+model},key,profile))
  assert.ok(!voiceMatches({...record,file:'other.wav'},key,profile))
  assert.ok(!voiceMatches({...record,giong:'other'},key,profile))
  for(const other of voiceModels)if(other!==model)assert.ok(!voiceMatches(record,key,voiceProfile(other)))
  assert.ok(!voiceMatches(null,key,profile))
 }
})
test('Folder authority is derived from session, credentials and external folders never leave service',()=>{
 const id='e445610a-013e-4f4c-837c-4e07e4b2caf6'
 const data={roots:[{uid:'media-'+id,ten:'Team',folder_id:'private',resource_key:'secret',recent:[{name:'abc',path:'private'}]},{uid:'chu',ten:'Owner'},{uid:'external',ten:'External'}]}
 const staff=driveView(data,{role:'staff',id})
 assert.deepEqual(staff.roots.map(x=>x.canManage),[true,false])
 assert.ok(driveView(data,{role:'admin'}).roots.every(r=>r.canManage))
 assert.doesNotMatch(JSON.stringify(staff),/private|secret|External/)
})
test('Search folds Vietnamese and prioritizes pinned relevant shots without stale prices',()=>{
 assert.deepEqual(rank([a,b,c],filters({query:'TRANG trí Tết'})),[b])
 assert.deepEqual(rank([a,b,c],filters(),'Đèn lồng'),[a,b])
 assert.deepEqual(rank([a,b,c],filters({pins:[b.id,b.id]}),'đèn lồng'),[b,a])
 for(const pins of [[c.id],['../path'],['261201-000000']])assert.throws(()=>rank([a,b,c],filters({pins})))
 assert.throws(()=>filters({root:'../path'}))
 assert.throws(()=>filters(null))
})
test('Prefer diverse, less-used footage, reject insufficient length and excessive size',()=>{
 const copy=clip('eeeeee',a.words,{job:a.job})
 const f=filters()
 assert.equal(rank([copy,a],f,'',new Map([[copy.id,4]]))[0].id,a.id)
 assert.deepEqual(chooseClips([a,copy,b],f,2),[a,b])
 assert.throws(()=>chooseClips([a],f,6),/chưa đủ/)
 assert.throws(()=>chooseClips([{...a,bytes:3*1024**3}],filters({pins:[a.id]}),2),/2 GB/)
})
test('Original keeps the whole track, ignores camera sound and asks for scene manifest',()=>{
 const instruction=assignmentForSound({mode:'original',list:[{name:'CANH_001'}],seconds:17,script:'nội dung'})
 for(const word of ['TIENG.wav','17 giây','CANH_001','1.0','used.json','Không trộn nhạc'])assert.ok(instruction.includes(word))
})
test('Corrupted middle of speech is detected despite matching start and end',()=>{
 const signal=Int16Array.from({length:20000},(_,i)=>Math.round(15000*Math.sin(i/17)))
 assert.deepEqual(compareAudio(signal,signal),{score:1,checked:3})
 const muted=signal.slice();muted.fill(0,8000,16000)
 assert.equal(compareAudio(signal,muted).score,0)
 assert.equal(compareAudio(muted.fill(0),signal).checked,0)
})
test('Channel video excludes stale, symlink, private, incomplete and unverified jobs',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ssm-channels-')))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const dir=join(root,'valid');await mkdir(dir)
 const write=(file,s)=>writeFile(join(dir,file),s)
 await write('edit.json','{"duration":13}');await write('out.mp4','movie')
 await write('preview.mp4','movie')
 assert.equal((await projectInfo(root,'valid')).duration,13)
 await symlink(dir,join(root,'alias'))
 for(const name of ['../valid','alias','.private','valid/out.mp4'])assert.equal(await projectInfo(root,name),null)
 await write('script-video-request.json','{}')
 assert.equal(await projectInfo(root,'valid'),null)
 await rm(join(dir,'script-video-request.json'))
 const later=new Date(Date.now()+5000);await utimes(join(dir,'edit.json'),later,later)
 assert.equal(await projectInfo(root,'valid'),null)
})
