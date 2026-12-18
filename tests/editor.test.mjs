import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,symlink,link,unlink,rm} from 'node:fs/promises'
import {spawnSync,execFileSync} from 'node:child_process'
import {existsSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {editorConfig,profile} from '../server/studio/isolation.mjs'
import {evidence,observe,finishFilm} from '../server/studio/editor.mjs'
import {assignment} from '../server/studio/assignment.mjs'
import {editRequest} from '../server/studio/request.mjs'
import {takeOutput,verifyMovie,inspectInput} from '../server/studio/verified.mjs'
import {cli,cliEnv} from '../server/models.mjs'
import {toolEnv,python} from '../server/studio/tools.mjs'
import {digest} from '../server/db.mjs'
import {address,driveFile} from '../server/studio/remote.mjs'
import {JobProgress} from '../server/studio/progress.mjs'

async function area(t){
 const dir=realpathSync(await mkdtemp(join(tmpdir(),'shin su qa-')))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 await mkdir(join(dir,'artist'));await mkdir(join(dir,'source'))
 return {dir,signal:new AbortController().signal}
}
const model={id:'vision-test',effort:'max',efforts:['max']}
const ffmpeg=toolEnv.PATH.split(':').map(dir=>join(dir,'ffmpeg')).find(path=>existsSync(path))
const sandbox=process.platform==='darwin'&&existsSync(cli)
test('MP4 do AI trực tiếp bàn giao, không giới hạn bằng kế hoạch JSON hoặc ép số giây',async t=>{
 const {dir}=await area(t)
 const packet=await editRequest({reference:true,brief:'Tự chọn cảnh phù hợp.'})
 const body=assignment(packet)
 assert.ok(body.includes('../source/MAU.mp4')&&body.includes('../source/GOC.mp4')&&body.includes(packet.request))
 assert.ok(body.includes('VIDEO_FINAL.mp4')&&!body.includes('plan.json')&&!body.includes('render.py'))
 const {args,cwd}=await editorConfig(dir,model)
 assert.equal(cwd,join(dir,'artist'))
 assert.ok(!args.includes('--output-schema')&&!args.includes('shell_tool')&&!args.includes('view_image'))
 assert.ok(args.includes('--ignore-user-config')&&args.includes(model.id)&&args.includes('model_reasoning_effort="max"'))
 assert.ok(args.includes('permissions.film.network.enabled=false'))
 const rules=args.find(v=>v.startsWith('permissions.film.filesystem='))
 assert.ok(rules.includes('":workspace_roots"="write"')&&rules.includes('/source"="read"'))
 assert.ok(!rules.includes('":root"="write"')&&!rules.includes('":root"="read"'))
})
test('Chỉ đếm khung hình và âm thanh được công cụ trả, không lưu lệnh hoặc media vào bằng chứng',()=>{
 const proof={...evidence({evidence:{},reference:true}),model:model.id,effort:model.effort}
 const ctx={},rec={}
 observe(ctx,{type:'turn.started',model:model.id,reasoning_effort:model.effort},proof,rec)
 assert.ok(!rec.mismatch)
 const receive=(clip,content,status='completed')=>observe(ctx,{type:'item.completed',item:{type:'mcp_tool_call',server:'footage',tool:'inspect_video',arguments:{clip},result:{content},status}},proof,rec)
 const content=[{type:'image',data:'private'},{type:'audio',data:'private'}]
 receive('GOC',content);receive('MAU',[{type:'text',text:JSON.stringify({content})}])
 receive('GOC',content,'failed');receive('GOC',[{type:'text',text:'no audio'}])
 receive('VIDEO_FINAL.mp4',content)
 observe(ctx,{type:'item.completed',item:{type:'command_execution',command:'private',exit_code:0}},proof,rec)
 observe(ctx,{type:'model.rerouted',to_model:'another-model'},proof,rec)
 assert.ok(rec.mismatch)
 assert.equal(proof.commands,1)
 assert.equal(proof.views.MAU.images,1);assert.equal(proof.views.GOC.audio,1);assert.equal(proof.views['VIDEO_FINAL.mp4'].audio,1)
 assert.ok(!JSON.stringify(proof).includes('private'))
})
test('Kiểm tra lỗi gửi lại cho AI, không tự dùng bộ dựng cũ',async()=>{
 const proof={input:{duration:30},attempts:[],views:{}},ctx={signal:new AbortController().signal,proof}
 const actions=[]
 const fake={run:async(c,p,q,r)=>{actions.push(r);proof.attempts.push({})},collect:async()=>digest('new'),verify:async()=>{
  if(actions.length===1)throw Object.assign(Error('Âm thanh bị mất'),{status:422,known:true})
  return {duration:11,frames:330}
 }}
 const result=await finishFilm(ctx,{},async()=>{},fake)
 assert.deepEqual(actions,['','Âm thanh bị mất'])
 assert.equal(result.duration,11);assert.equal(result.passes,2)
 assert.equal(result.confirmed,false)
 assert.equal(proof.firstIssue,actions[1])
})
test('Chỉ xác nhận đã xem mẫu khi có hình hoặc tiếng. Tiến độ không hiện ghi chú riêng hoặc dữ liệu máy',()=>{
 const proof=evidence({evidence:{},reference:true}),ctx={},rec={}
 const send=item=>observe(ctx,{type:'item.completed',item},proof,rec)
 const video={type:'mcp_tool_call',server:'footage',tool:'inspect_video',arguments:{clip:'MAU'},status:'completed'}
 for(const result of [null,{}, {content:[null]},{content:[{type:'text',text:'Cannot read that clip.'}]}])send({...video,result})
 assert.equal(proof.decodedReference,false)
 send({...video,result:{content:[{type:'image'}]}})
 assert.equal(proof.decodedReference,true)
 const update='Đang so màu cảnh cận.'
 send({type:'agent_message',phase:'commentary',text:update})
 send({type:'reasoning',text:'Không hiển thị'})
 send({type:'agent_message',phase:'final_answer',text:'Đã xong'})
 for(const text of ['token ABC','/tmp/out','x'.repeat(341),'Số 0123456789','https://example.com',{}])send({type:'agent_message',phase:'commentary',text})
 assert.equal(ctx.update,update)
 assert.ok(!JSON.stringify(proof).includes(update))
})
test('Báo lỗi nếu AI sửa một lần rồi vẫn hỏng và dừng ngay khi người dùng hủy',async()=>{
 const ac=new AbortController(),ctx={signal:ac.signal,proof:{attempts:[]}}
 const stage=async()=>{}
 let runs=0,checks=0
 const hooks={run:async()=>{runs++},measure:async fn=>{checks++;return fn()},collect:async()=>{throw Object.assign(new Error('Không có tệp'),{status:422,known:true})}}
 await assert.rejects(finishFilm(ctx,{},stage,hooks),/Không có tệp/)
 assert.equal(runs,2)
 assert.equal(checks,2)
 await assert.rejects(finishFilm(ctx,{},stage,{...hooks,run:async()=>ac.abort()}),{name:'AbortError'})
 assert.equal(checks,2)
})
test('Ngăn tệp xuất giả, liên kết cứng, liên kết trỏ ra ngoài và bản sao y nguồn',async t=>{
 const ctx=await area(t)
 const path=join(ctx.dir,'artist','VIDEO_FINAL.mp4'),file=join(ctx.dir,'source','GOC.mp4')
 await writeFile(file,'Source')
 await symlink(file,path);await assert.rejects(takeOutput(ctx),{status:422});await unlink(path)
 await link(file,path);await assert.rejects(takeOutput(ctx),{status:422});await unlink(path)
 await writeFile(path,'Source');await assert.rejects(takeOutput(ctx,[digest('Source')]),{status:422})
 await assert.rejects(verifyMovie(ctx),{status:422})
 assert.equal(await readFile(file,'utf8'),'Source')
})
test('Kiểm tra thật hình và tiếng. Nội dung MP4 qua kiểm tra nguyên vẹn từng byte',{skip:!ffmpeg},async t=>{
 const ctx=await area(t)
 const name=join(ctx.dir,'artist','VIDEO_FINAL.mp4')
 const generate=(sound)=>execFileSync(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=180x320:rate=30','-f','lavfi','-i',sound,'-t','1.8','-c:v','libx264','-c:a','aac','-y',name])
 generate('anullsrc')
 await takeOutput(ctx)
 await assert.rejects(verifyMovie(ctx),/im lặng/)
 generate('sine=frequency=420')
 assert.equal((await inspectInput(ctx,'artist/VIDEO_FINAL.mp4')).h,320)
 const hash=await takeOutput(ctx)
 const qa=await verifyMovie(ctx)
 assert.equal(qa.frames,54)
 assert.equal(qa.audio,'AAC')
 assert.equal(qa.video,'H.264')
 assert.equal(hash,digest(await readFile(name)))
 assert.equal(hash,digest(await readFile(join(ctx.dir,'VIDEO_FINAL.mp4'))))
})
test('Đọc mẫu, chỉ ghi ở vùng dựng và không đọc tệp của công việc khác',{skip:!sandbox||!existsSync(python),timeout:18000},async t=>{
 const {dir}=await area(t),{work,env,flags}=await profile(dir)
 await writeFile(join(dir,'private'),'private')
 await writeFile(join(dir,'source','MAU.mp4'),'sample')
 const r=spawnSync(cli,['sandbox','-P','film',...flags,'--','/bin/sh','-c','cat ../source/MAU.mp4 > local && test ! -r ../private && test ! -w ../source/MAU.mp4 && python3 -c "import cv2,numpy,PIL"'],{cwd:work,env,encoding:'utf8',timeout:14000})
 assert.equal(r.status,0,r.stderr)
 assert.equal(await readFile(join(work,'local'),'utf8'),'sample')
})
test('URL Google Drive chỉ nhận tệp, chỉ giữ tham số cần thiết',()=>{
 const url=driveFile(address('https://drive.google.com/file/d/Abc-0123456789/view?resourcekey=xyz&x=2'))
 assert.equal(url.href,'https://drive.usercontent.google.com/download?id=Abc-0123456789&export=download&confirm=t&resourcekey=xyz')
 assert.throws(()=>driveFile(address('https://drive.google.com/drive/folders/directory')))
 assert.equal(driveFile(address('https://drive.google.com.example.com/file/d/Abc-0123456789/view')),null)
})
test('Công cụ nghe và xem thật chỉ đọc video trong lượt và giới hạn đoạn hợp lệ',{skip:!sandbox||!ffmpeg,timeout:18000},async t=>{
 const {dir}=await area(t),{work,flags}=await profile(dir,true)
 const source=join(dir,'source','GOC.mp4')
 execFileSync(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=240x320:rate=25','-f','lavfi','-i','sine=frequency=470','-t','1','-c:v','libx264','-c:a','aac',source])
 await symlink(source,join(work,'out.mp4'))
 const requests=[{clip:'GOC'},{clip:'../source/GOC.mp4'},{clip:'out.mp4'},{clip:'GOC',seconds:21},{clip:'GOC',frames:13}]
 const input=requests.map((q,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:'inspect_video',arguments:{start:0,seconds:.95,frames:2,audio:true,...q}}})).join('\n')+'\n'
 const script=join(import.meta.dirname,'../server/studio/media-view.mjs')
 const args=['sandbox','-P','film',...flags,'--',process.execPath,'--openssl-config=/dev/null',script]
 const r=spawnSync(cli,args,{cwd:work,env:{HOME:join(dir,'source'),CODEX_HOME:join(dir,'source'),LANG:'en_US.UTF-8',PATH:cliEnv.PATH,SSM_VIEWER_PATH:toolEnv.PATH},encoding:'utf8',timeout:15000,input})
 assert.equal(r.status,0,r.stderr)
 const responses=r.stdout.trim().split('\n').map(row=>JSON.parse(row).result)
 assert.equal(responses.length,requests.length)
 const [valid,...denied]=responses
 assert.equal(valid.content.filter(x=>x.type==='image').length,2)
 const sound=valid.content.find(x=>x.type==='audio')
 assert.equal(Buffer.from(sound.data,'base64').subarray(0,4).toString(),'RIFF')
 assert.ok(denied.every(x=>x.isError===true))
})
test('Tiến độ tự dựng ước tính theo từng lượt, chỉ đạt 100% khi lưu thành công',()=>{
 let t=0
 const p=new JobProgress('edit',true,[],()=>t)
 p.budget.reference=16;p.enter('reference');t+=13;p.enter('fetch');p.units('fetch',10,20)
 p.enter('scan');p.setMedia({duration:20,w:1080,h:1920,fps:30})
 assert.equal(p.base.reference,13)
 p.enter('ai');t+=420;const s=p.snapshot();assert.ok(s.estimated&&s.percent>0&&s.percent<100)
 t+=1200;assert.ok(p.snapshot().slow&&p.snapshot().percent>=s.percent)
 p.enter('save');assert.equal(p.snapshot().percent,99)
})
