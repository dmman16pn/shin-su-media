"""Read frames once at low resolution; cut near scene changes, splitting long shots."""
import sys, json, re, subprocess
from pathlib import Path
import numpy as np
import cv2
cv2.setNumThreads(2)
def execute(*args):
    return subprocess.check_output(args,timeout=1200)
opts=['-protocol_whitelist','file,pipe','-format_whitelist','mov,webm,matroska,avi,flv,mpegts,mpeg']
info=json.loads(execute('ffprobe','-v','error',*opts,'-select_streams','v:0','-show_entries','stream=width,height,duration:format=duration','-of','json','input'))
v=info['streams'][0]
duration=float(v.get('duration',info['format']['duration']))
if not .7<=duration<=3600 or v['width']*v['height']>9000000:raise ValueError('unsupported')
ff=['ffmpeg','-nostdin','-v','error','-threads','3',*opts,'-i','input','-map','0:v:0','-an','-sn','-dn']
raw=execute(*ff,'-vf','fps=4,scale=96:54','-f','rawvideo','-pix_fmt','gray','-')
frames=np.frombuffer(raw,np.uint8).reshape(-1,54,96)
del raw
cuts=[0.]
for i in range(1,len(frames)):
    t=i/4
    diff=cv2.absdiff(frames[i],frames[i-1]).mean()
    if duration-t>=1 and (t-cuts[-1]>=6 or (diff>32 and t-cuts[-1]>=1.25)):cuts.append(t)
args=['-map_metadata','-1','-map_chapters','-1','-vf',"scale='min(iw,1920)':'min(ih,1920)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30",
      '-c:v','libx264','-preset','veryfast','-threads','3','-crf','19','-pix_fmt','yuv420p']
if len(cuts)>1:
    times=','.join(map(str,cuts[1:]))
    args+=['-force_key_frames',times,'-f','segment','-segment_times',times,'-segment_time_delta','0.017','-reset_timestamps','1','%04d.mp4']
else:args+=['0000.mp4']
execute(*ff,*args)
result=[]
for i,file in enumerate(sorted(Path('.').glob('*.mp4'))):
    cap=cv2.VideoCapture(str(file))
    n=int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if n<12:cap.release();continue
    cap.set(cv2.CAP_PROP_POS_FRAMES,n//2)
    ok,frame=cap.read()
    cap.release()
    if not ok:raise ValueError('frame missing')
    height,width=frame.shape[:2]
    scale=min(1,640/max(height,width))
    frame=cv2.resize(frame,None,fx=scale,fy=scale)
    jpg=file.with_suffix('.jpg')
    if not cv2.imwrite(str(jpg),frame):raise ValueError('missing thumbnail')
    ocr=execute('tesseract',str(jpg),'stdout','--psm','11').decode(errors='replace')
    words=' '.join(ocr.split())[:360]
    price=bool(re.search(r'\d[\d., ]*\s*(?:k\b|đ|vnd|₫|dong\b)|\d+[.,]000\b',words,re.I))
    quality=min(5,round(cv2.Laplacian(frame,cv2.CV_64F).var()/80,2))
    result.append(dict(file=file.stem,seconds=round(n/30,3),bytes=file.stat().st_size,quality=quality,price=price,ocr=words,shot='Dọc' if height>width else 'Ngang'))
if not result:raise ValueError('no usable scenes')
print(json.dumps(result))
