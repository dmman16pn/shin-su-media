"""Local evidence collection. The planner receives timed sheets and measurements, never an input path."""
import json, os, math, re, subprocess as sp, sys
from pathlib import Path
from fractions import Fraction
import cv2 as cv
import numpy as np

cv.setNumThreads(2)
INPUT=['-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm,avi','-threads','3','-i','input']
FF=['ffmpeg','-v','error','-nostdin','-y','-filter_threads','2']
def dump(name,data):
    Path(name).write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')))
def load(name):
    return json.loads(Path(name).read_text())
def probe():
    raw=sp.check_output(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_type,width,height,duration,avg_frame_rate:stream_disposition=attached_pic:stream_side_data=rotation','-of','json',*INPUT])
    info=json.loads(raw)
    v=next(s for s in info['streams'] if s['codec_type']=='video' and not s.get('disposition',{}).get('attached_pic'))
    w,h=int(v['width']),int(v['height'])
    if any(abs(d.get('rotation',0))%180==90 for d in v.get('side_data_list',[])):w,h=h,w
    try:d=float(v.get('duration',0))
    except (TypeError,ValueError):d=0
    if not d>0:d=float(info['format']['duration'])
    if not 0.7<=d<=int(sys.argv[1]) or w*h>9000000 or min(w,h)<96 or max(w,h)>4096:sys.exit(21)
    try:fps=float(Fraction(v.get('avg_frame_rate','30/1')))
    except (ValueError,ZeroDivisionError):fps=30.
    return dict(w=w,h=h,duration=round(d,3),fps=round(min(60,max(12,fps)),3),audio=any(s['codec_type']=='audio' for s in info['streams']))
def audio(scan):
    if not scan['audio']:return {'speech':[],'signal':False}
    sp.run([*FF,*INPUT,'-vn','-t',str(scan['duration']),'-ac','1','-ar','16000','voice.wav'],check=True)
    import wave
    with wave.open('voice.wav') as f: a=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype('f')/32768
    if len(a)<320:raise ValueError('empty audio')
    bins=a[:(len(a)//320)*320].reshape(-1,320)
    rms=np.sqrt((bins**2).mean(axis=1))
    if rms.max()<.0003:return {'signal':False,'speech':[]}
    # Bound FFT workspace for long samples. Overlap one bin to keep cross-block onsets.
    window=np.hanning(320)
    flux=np.empty(len(bins)-1)
    bass=np.empty(len(bins))
    power=np.empty(len(bins))
    for i in range(0,len(bins),1500):
        start=max(0,i-1)
        end=min(i+1500,len(bins))
        spectrum=np.abs(np.fft.rfft(bins[start:end]*window,axis=1))
        flux[start:end-1]=np.maximum(0,np.diff(spectrum,axis=0)).sum(axis=1)
        bass[start:end]=spectrum[:,:5].sum(axis=1)
        power[start:end]=spectrum.sum(axis=1)
    del bins,a,spectrum
    if len(flux)<44:flux=np.pad(flux,(0,44-len(flux)))
    onsets=np.flatnonzero((flux>np.percentile(flux,90))&(flux>np.roll(flux,1))&(flux>=np.roll(flux,-1)))+1
    env=flux-flux.mean()
    rs=np.fft.irfft(abs(np.fft.rfft(env,2*len(env)))**2)
    lag=17+int(np.argmax(rs[17:44]))
    bpm=round(3000/lag) if len(onsets)>=5 and rs[lag]>max(0,.10*rs[0]) else None
    # Whole-track statistics, in windows of at most 3 seconds.
    windows=[]
    for i in range(0,len(rms),150):
        r=rms[i:i+150]; hits=onsets[(onsets>=i)&(onsets<i+len(r))]
        windows.append([round(i*.02,2),round(20*math.log10(float(r.mean())+1e-6),1),round(float((r<.006).mean()),2),
                        round(float(bass[i:i+len(r)].sum()/(power[i:i+len(r)].sum()+1e-6)),2),[round(int(k)*.02,2) for k in hits]])
    cmd=['whisper-cli','-m',os.environ['WHISPER_MODEL'],'--vad','-vm',os.environ['WHISPER_VAD'],
         '-l','vi','-ml','34','-sow','-oj','-of','words','-t','3','voice.wav']
    # Forward only Whisper's numeric callback. Text is never part of progress.
    with sp.Popen([*cmd[:-1],'-pp',cmd[-1]],stdout=sp.DEVNULL,stderr=sp.PIPE,text=True,errors='replace') as speech:
        for line in speech.stderr:
            m=re.search(r'progress\s*=\s*(\d+)%',line)
            if m:print('speech',int(m.group(1)),100,flush=True)
        if speech.wait():raise ValueError('transcription failed')
    words=[]
    for line in load('words.json')['transcription']:
        t=line['text'].strip()
        a,b=[round(line['offsets'][k]/1000,3) for k in ('from','to')]
        if t and b>a and a<scan['duration']:words.append([a,min(scan['duration'],b),t])
    return {'signal':True,'bpmEstimate':bpm,'windows_t_db_quiet_bass_peaks':windows,'speech':words}
def frames(scan):
    d=scan['duration']
    factor=288/max(scan['w'],scan['h'])
    w,h=[round(scan[k]*factor) for k in ('w','h')]
    rate=min(12,scan['fps'])
    p=sp.Popen([*FF,*INPUT,'-map','0:V:0','-t',str(d),'-an','-vf',f'fps={rate},scale={w}:{h},format=bgr24','-f','rawvideo','pipe:1'],stdout=sp.PIPE)
    # Stratified sampling with one candidate per interval and a second at large changes.
    n=0; prev=None; changes=[]; rows=[]; slots={}; peaks={}; cuts=[]
    step=max(.5,d/60)
    target=max(1,round(d*rate))
    print('scan',0,target,flush=True)
    while True:
        raw=p.stdout.read(w*h*3)
        if not raw:break
        frame=np.frombuffer(raw,np.uint8).reshape(h,w,3)
        t=round(n/rate,3); n+=1
        if n%max(1,target//100)==0:print('scan',min(n,target),target,flush=True)
        tiny=cv.resize(frame,(52,52),interpolation=cv.INTER_AREA)
        delta=0 if prev is None else float(cv.absdiff(tiny,prev).mean())
        prev=tiny
        slot=int(t/step)
        if slot not in slots or abs(t-(slot+.45)*step)<abs(slots[slot][0]-(slot+.45)*step):slots[slot]=(t,frame)
        if delta>32 and (slot not in peaks or delta>peaks[slot][2]):peaks[slot]=(t,frame,delta)
        if delta>32 and (not cuts or t-cuts[-1]>.21):cuts.append(t)
        b,g,r=cv.mean(tiny)[:3]
        changes.append((t,delta,r,g,b,float(tiny.std())))
    if p.wait()!=0 or n<max(1,(d-.3)*rate-1):raise ValueError('incomplete video')
    for i in range(0,n,round(3*rate)):
        z=np.array(changes[i:i+round(3*rate)])
        rows.append([float(z[0,0]),*np.around(z[:,1:].mean(0),1).tolist(),round(float(z[:,1].max()),1)])
    shots={t:f for t,f in slots.values()}
    shots.update({t:f for t,f,_ in peaks.values()})
    shots[t]=frame
    seq=sorted(shots.items())
    cols=5 if h>w else 4
    for idx in range(0,len(seq),cols*4):
        group=seq[idx:idx+cols*4]; stride=h+24
        sheet=np.full((stride*math.ceil(len(group)/cols),w*cols,3),23,dtype=np.uint8)
        for j,(t,f) in enumerate(group):
            y=j//cols*stride; x=j%cols*w
            sheet[y:y+h,x:x+w]=f
            cv.putText(sheet,f'{t:.2f}s',(x+3,y+h+17),cv.FONT_HERSHEY_SIMPLEX,.45,(251,248,200),1,cv.LINE_AA)
        if not cv.imwrite(f'board-{idx//(cols*4):02}.jpg',sheet,[cv.IMWRITE_JPEG_QUALITY,90]):raise IOError('sheet')
    return dict(sampleRate=rate,framesMeasured=n,framesShown=len(seq),cutCandidates=cuts,windows_t_motion_r_g_b_contrast_maxMotion=rows)
if __name__=='__main__':
    scan=probe()
    print('media',scan['duration'],scan['w'],scan['h'],scan['fps'],int(scan['audio']),flush=True)
    scan['images']=frames(scan)
    if scan['audio']:print('speech',flush=True)
    scan['sound']=audio(scan)
    dump('scan.json',scan)
