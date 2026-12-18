// Private read-only MCP viewer. It serves only time ranges chosen by the editor.
// This process and its decoders run inside the job's read-only sandbox.
import {createInterface} from 'node:readline'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {lstat,realpath} from 'node:fs/promises'
import {resolve,basename} from 'node:path'
const run=promisify(execFile)
const schema={type:'object',additionalProperties:false,properties:{
 clip:{type:'string',description:'TIENG for sound, CANH_001 etc for shots, MAU for reference, GOC for source, or video filename at work root, e.g. VIDEO_FINAL.mp4'},
 start:{type:'number',minimum:0,description:'Start in seconds'},
 seconds:{type:'number',minimum:.05,maximum:20,description:'Duration up to 20s per call. Repeat to cover more.'},
 frames:{type:'integer',minimum:0,maximum:12,description:'Number of evenly spaced preview frames, or 0 for sound alone'},
 audio:{type:'boolean',description:'Include an audio clip'}
},required:['clip','start','seconds','frames','audio']}
const tool={name:'inspect_video',annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},description:'Watch and listen to a source, draft or final clip. Select a time range, 0–12 frames, and whether to hear sound. More detail is available via your local media tools.',inputSchema:schema}
const msg=text=>({type:'text',text})
async function examine({clip,start,seconds,frames,audio}){
 if(typeof clip!=='string'||!/^(?:MAU|GOC|TIENG|CANH_\d{3}|[a-zA-Z0-9_-]{1,90}\.(?:mp4|mov|mkv|webm|wav|m4a|mp3))$/i.test(clip)||!(Number.isFinite(start)&&start>=0&&start<=1800&&Number.isFinite(seconds)&&seconds>=.05&&seconds<=20&&Number.isInteger(frames)&&frames>=0&&frames<=12&&(frames||audio===true)))throw Error()
 const file=resolve(clip==='TIENG'?'../source/TIENG.wav':/^(MAU|GOC|CANH_\d{3})$/.test(clip)?'../source/'+clip+'.mp4':basename(clip))
 const st=await lstat(file)
 if(!st.isFile()||st.nlink!==1||await realpath(file)!==file)throw Error()
 const ff=async(t,...opts)=>(await run('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm,avi,wav,mp3','-threads','2','-ss',String(t),'-i',file,...opts,'pipe:1'],{env:{PATH:process.env.SSM_VIEWER_PATH||'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',LANG:'en_US.UTF-8'},encoding:'buffer',maxBuffer:2000000,timeout:30000})).stdout
 const content=[msg(clip+' '+start.toFixed(3)+'s to '+(start+seconds).toFixed(3)+'s')]
 if(audio)try{
  const data=await ff(start,'-t',String(seconds),'-vn','-ac','1','-ar','24000','-f','wav')
  if(data.length>100)content.push({type:'audio',data:data.toString('base64'),mimeType:'audio/wav'})
  else content.push(msg('No sound in this range.'))
 }catch{content.push(msg('No decoded audio in this range.'))}
 for(let i=0;i<frames;i++){
  const t=start+seconds*(i+.25)/frames
  const data=await ff(t,'-an','-frames:v','1','-vf','scale=540:540:force_original_aspect_ratio=decrease','-q:v','3','-f','image2pipe','-c:v','mjpeg')
  if(!data.length)break
  content.push(msg(t.toFixed(3)+'s'),{type:'image',data:data.toString('base64'),mimeType:'image/jpeg'})
 }
 return {content}
}
for await (const line of createInterface({input:process.stdin})){
 let req
 try{req=JSON.parse(line)}catch{continue}
 const {method,id,params}=req
 if(id==null)continue
 const send=out=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...out})+'\n')
 try{
  if(method==='initialize')send({result:{protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'footage',version:'1.0'}}})
  else if(method==='tools/list')send({result:{tools:[tool]}})
  else if(method==='ping')send({result:{}})
  else if(method==='tools/call'&&params?.name===tool.name)send({result:await examine(params.arguments)})
  else send({error:{code:-32601,message:'Method unavailable'}})
 }catch{send({result:{isError:true,content:[msg('Cannot read that clip. Use MAU, GOC, or a local video filename in the working directory, with a valid range.')]}})}
}
