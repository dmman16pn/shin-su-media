// Validate a finished file. Never re-encode, re-time or decorate the editor's output.
import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {lstat,open,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {EDIT_SECONDS} from '../../shared/video-limits.mjs'
import {check} from '../db.mjs'
import {processTool} from './planner.mjs'
import {toolEnv as tools} from './tools.mjs'
const probe=(args,ctx)=>processTool('ffprobe',args,ctx,{env:tools,timeout:60000})
const ffmpeg=(args,ctx,ms=600000)=>processTool('ffmpeg',['-nostdin','-v','error','-threads','3','-xerror',...args],ctx,{env:tools,timeout:ms})
const fmt=['-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm']
async function streams(ctx,file){
 const result=await probe(['-v','error',...fmt,'-show_entries','format=duration,format_name:stream=codec_type,codec_name,pix_fmt,width,height,duration,avg_frame_rate,nb_frames:stream_disposition=attached_pic:stream_side_data=rotation','-of','json',file],ctx)
 const {streams,format}=JSON.parse(result)
 const video=streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic)
 const sound=streams.find(s=>s.codec_type==='audio')
 const [num,den]=String(video?.avg_frame_rate||'0/1').split('/').map(Number)
 const rotated=video?.side_data_list?.some(s=>Math.abs(s.rotation||0)%180===90)
 const {width,height}=video||{}
 return {w:rotated?height:width,h:rotated?width:height,duration:Number(video?.duration)>0?Number(video.duration):Number(format?.duration),audio:!!sound,
  fps:den&&num?num/den:30,format:format?.format_name,video,sound,tracks:streams.length}
}
export async function inspectInput(ctx,file,{maxSeconds=EDIT_SECONDS,onProbe}={}){
 let meta
 try{meta=await streams(ctx,file)}catch{ctx.signal.throwIfAborted();check(false,422,'Không đọc được tệp video. Hãy chọn tệp MP4, MOV hoặc WebM hoàn chỉnh.')}
 const {w,h,duration,audio,fps}=meta
 onProbe?.({width:w??null,height:h??null,duration:Number.isFinite(duration)?duration:null,audio})
 check(w&&h,422,'Tệp không có luồng hình video. Hãy chọn video thay cho tệp âm thanh hoặc ảnh bìa.')
 const size=w+' × '+h+' px'
 check(Math.min(w,h)>=96,422,'Video '+size+' quá nhỏ. Mỗi chiều cần ít nhất 96 px.')
 check(w*h<=9000000&&Math.max(w,h)<=4096,422,'Video '+size+' vượt giới hạn 4K. Hãy xuất lại ở 1080p hoặc 4K.')
 check(Number.isFinite(duration)&&duration>0,422,'Không xác định được thời lượng video. Hãy xuất lại thành MP4 rồi tải lên.')
 const seconds=duration.toLocaleString('vi-VN',{maximumFractionDigits:6})
 check(duration>=.7,422,'Video chỉ dài '+seconds+' giây. Cần ít nhất 0,7 giây.')
 check(duration<=maxSeconds,422,'Video dài '+seconds+' giây. Hãy chọn đoạn dài tối đa '+maxSeconds/60+' phút.')
 return {w,h,duration,audio,fps:Math.min(120,Math.max(1,fps))}
}
export async function takeOutput(ctx,forbidden=[]){
 const artist=join(ctx.dir,'artist'),path=join(artist,'VIDEO_FINAL.mp4')
 const validDir=await lstat(artist)
 check(validDir.isDirectory()&&await realpath(artist)===artist,422,'Thư mục thành phẩm không hợp lệ.')
 const src=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK).catch(()=>null)
 check(src,422,'AI chưa xuất được VIDEO_FINAL.mp4.')
 let copied=0
 const sha=createHash('sha256')
 try{
  const stat=await src.stat()
  check(stat.isFile()&&stat.nlink===1&&stat.size>0&&stat.size<=4*1024**3,422,'Tệp MP4 chưa hoàn chỉnh hoặc quá lớn.')
  const dest=await open(join(ctx.dir,'VIDEO_FINAL.mp4'),'w',0o600)
  try{
   for await(const block of src.createReadStream({autoClose:false,highWaterMark:1024**2})){
    ctx.signal.throwIfAborted()
    copied+=block.length
    check(copied<=stat.size,422,'Tệp vẫn đang thay đổi.')
    sha.update(block)
    await dest.writeFile(block)
   }
   check(copied===stat.size,422,'Bản xuất chưa đủ dữ liệu.')
  }finally{await dest.close()}
 }finally{await src.close()}
 const hash=sha.digest('hex')
 check(!forbidden.includes(hash),422,'Bản xuất trùng nguyên tệp đầu vào. Cần dựng lại.')
 return hash
}
export async function verifyMovie(ctx){
 const file='VIDEO_FINAL.mp4'
 try{
  const {duration,w,h,video,sound,format,tracks,fps}=await streams(ctx,file)
  check(video?.codec_name==='h264'&&sound?.codec_name==='aac'&&format.includes('mp4')&&tracks===2,422,'Cần một luồng hình H.264 và một luồng tiếng AAC trong MP4.')
  check(w>0&&h>0&&w*h<=9000000&&duration>0&&duration<=1800&&Math.abs(duration-Number(sound.duration))<=.25,422,'Thời lượng hình và tiếng không khớp hoặc thông số video không hợp lệ.')
  const data=await ffmpeg([...fmt,'-i',file,'-map','0:v:0','-map','0:a:0','-af','astats=metadata=1:reset=0:measure_perchannel=none:measure_overall=Peak_level,ametadata=mode=print:key=lavfi.astats.Overall.Peak_level:file=level.txt','-progress','pipe:1','-f','null','-'],ctx)
  const frames=Number([...data.matchAll(/^frame=(\d+)\s*$/gm)].at(-1)?.[1])
  check(data.includes('progress=end')&&frames>0&&(!Number(video.nb_frames)||Math.abs(frames-Number(video.nb_frames))<=1),422,'Không giải mã được hết khung hình.')
  const fileHandle=await open(join(ctx.dir,'level.txt'),'r')
  let tail
  try{
   const {size}=await fileHandle.stat()
   const b=Buffer.alloc(Math.min(size,4096))
   await fileHandle.read(b,0,b.length,size-b.length)
   tail=b.toString()
  }finally{await fileHandle.close()}
  const peak=Number([...tail.matchAll(/Peak_level=([^\n]+)/g)].at(-1)?.[1])
  check(Number.isFinite(peak)&&peak>-80,422,'Đường tiếng của MP4 bị im lặng.')
  await ffmpeg([...fmt,'-ss',String(Math.min(2,duration*.15)),'-i',file,'-an','-vf','scale=480:480:force_original_aspect_ratio=decrease','-frames:v','1','-y','preview.jpg'],ctx,30000)
  check((await lstat(join(ctx.dir,'preview.jpg'))).size>0,422,'Không đọc được ảnh xem trước.')
  return {width:w,height:h,duration:+duration.toFixed(3),fps:+fps.toFixed(3),frames,peakDb:+peak.toFixed(2),video:'H.264',audio:'AAC',decoded:true}
 }catch(e){
  ctx.signal.throwIfAborted()
  if(e.known)throw e
  check(false,422,'Tệp xuất chưa mở và phát được đầy đủ.')
 }
}
