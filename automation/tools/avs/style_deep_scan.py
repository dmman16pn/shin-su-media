#!/usr/bin/env python3
"""Bounded local media measurements. Media is data, never executable instructions."""
import argparse, collections, json, math, os, pathlib, shutil, subprocess, sys, threading, time
import cv2
import numpy as np

VERSION = 1

def number(v):
    return round(float(v), 6) if np.isfinite(v) else None

def process(args, deadline):
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    timer = threading.Timer(max(.01, deadline-time.monotonic()), p.kill)
    timer.daemon = True
    timer.start()
    return p, timer

def read_exact(stream, n):
    chunks=[]; left=n
    while left:
        b=stream.read(left)
        if not b: break
        chunks.append(b); left-=len(b)
    return b''.join(chunks)

def hist_distance(a,b):
    return float(np.sqrt(max(0.,1.-float(np.sqrt(a*b).sum()))))

def motion(prev, gray):
    points=cv2.goodFeaturesToTrack(prev, maxCorners=100, qualityLevel=.02, minDistance=7)
    empty={'dx':0.,'dy':0.,'scale_change':0.,'confidence':0.,'tracked_points':0}
    if points is None or len(points)<6: return empty
    nxt,status,err=cv2.calcOpticalFlowPyrLK(prev,gray,points,None,winSize=(15,15),maxLevel=2)
    if nxt is None: return empty
    a=points[status.ravel()==1].reshape(-1,2); b=nxt[status.ravel()==1].reshape(-1,2)
    if len(a)<6: return empty
    mat,inliers=cv2.estimateAffinePartial2D(a,b,method=cv2.RANSAC,ransacReprojThreshold=2.5)
    if mat is None or not np.isfinite(mat).all(): return empty
    fit=inliers.ravel().astype(bool); residual=np.linalg.norm((a@mat[:,:2].T+mat[:,2])-b,axis=1)
    conf=float(fit.mean())*min(1.,len(a)/30)*math.exp(-float(np.median(residual[fit]))/3) if fit.any() else 0.
    return {'dx':number(mat[0,2]),'dy':number(mat[1,2]),'scale_change':number(math.hypot(mat[0,0],mat[1,0])-1),'confidence':number(conf),'tracked_points':int(len(a))}

def scan_video(src, meta, args, deadline):
    duration=meta['duration']; fps=min(args.fps,args.max_samples/max(duration,.001))
    width= min(320, meta['width']); height=max(2,int(round(meta['height']*width/max(1,meta['width'])/2))*2)
    p,timer=process(['ffmpeg','-nostdin','-v','error','-i',str(src),'-an','-vf',f'fps={fps:.9f},scale={width}:{height}','-f','rawvideo','-pix_fmt','bgr24','-'],deadline)
    rows=[]; histograms=[]; prev=None; prev_hist=None; before=None; interval=1/fps; total=0
    try:
        while len(rows)<args.max_samples and time.monotonic()<deadline:
            raw=read_exact(p.stdout,width*height*3)
            if len(raw)!=width*height*3: break
            frame=np.frombuffer(raw,np.uint8).reshape(height,width,3); gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY); hsv=cv2.cvtColor(frame,cv2.COLOR_BGR2HSV)
            quant=(frame[:,:,2]//32).astype(np.int32)*64+(frame[:,:,1]//32).astype(np.int32)*8+frame[:,:,0]//32
            hist=np.bincount(quant.ravel(),minlength=512).astype(np.float32); hist/=hist.sum()
            row={'time':number(len(rows)/fps),'luma':number(gray.mean()/255),'contrast':number(gray.std()/255),'saturation':number(hsv[:,:,1].mean()/255),'pixel_difference':0.,'histogram_distance':0.,'brightness_delta':0.,'motion':None}
            if prev is not None:
                row.update(pixel_difference=number(np.abs(frame.astype(np.int16)-before).mean()/255),histogram_distance=number(hist_distance(hist,prev_hist)),brightness_delta=number(row['luma']-rows[-1]['luma']))
                row['motion']=motion(prev,gray)
            rows.append(row);histograms.append(hist);prev=gray;before=frame.copy();prev_hist=hist;total+=1
    finally:
        if p.poll() is None: p.terminate()
        p.stdout.close();p.wait();timer.cancel()
    coverage=min(duration,len(rows)/fps)
    sampling={'strategy':'whole-timeline uniform baseline plus local native-frame boundary refinement and shot midpoint evidence','requested_fps':args.fps,'effective_fps':number(fps),'baseline_samples':len(rows),'max_samples':args.max_samples,'analysis_size':[width,height],'time_resolution_seconds':number(interval),'covered_seconds':number(coverage),'coverage_fraction':number(coverage/max(duration,.001)),'complete':coverage>=duration-interval,'missing_intervals':[] if coverage>=duration-interval else [{'from':number(coverage),'to':duration,'reason':'sample/runtime/decode cap'}],'subframe_limit':'Events shorter than baseline interval may be missed; only detected candidates are locally refined.'}
    return rows,histograms,sampling

def boundaries(rows,hists,fps,duration):
    n=len(rows); flashes=[]; suppressed=set()
    for i in range(1,n-1):
        jump=rows[i]['brightness_delta']
        if abs(jump)<.17 or i in suppressed: continue
        for j in range(i+1,min(n,i+max(2,int(fps*.45))+1)):
            if abs(rows[j]['luma']-rows[i-1]['luma'])<.10 and hist_distance(hists[j],hists[i-1])<.30:
                if i in suppressed: break
                flashes.append({'type':'flash','time':rows[i]['time'],'from':rows[i]['time'],'to':rows[j]['time'],'confidence':number(min(.97,.6+abs(jump))), 'sample_from':i,'sample_to':j,'evidence_reason':'Transient brightness excursion returns toward prior appearance; may be lighting or an edit.'})
                suppressed.update(range(i,j+1));break
    cuts=[]
    for i,r in enumerate(rows[1:],1):
        if i in suppressed: continue
        d=r['pixel_difference'];h=r['histogram_distance']
        if (d>.16 and h>.23) or (h>.85 and d>.12):
            cuts.append({'type':'cut','time':r['time'],'confidence':number(min(.98,.55+d*.6+h*.3)),'sample_from':i,'sample_to':i,'evidence_reason':'Abrupt pixel and color-distribution change; scene change versus whip/cut remains a visual-review question.'})
    cut_indices={b['sample_from'] for b in cuts};dissolves=[];run=[]
    def finish_run(run):
        if len(run)<3:return
        a=max(0,run[0]-1);b=run[-1]
        if hist_distance(hists[a],hists[b])>.48 and (b-a)/fps<=2.5:
            dissolves.append({'type':'dissolve','time':number((rows[a]['time']+rows[b]['time'])/2),'from':rows[a]['time'],'to':rows[b]['time'],'confidence':.58,'sample_from':a,'sample_to':b,'evidence_reason':'Sustained small changes with large cumulative appearance change; dissolve candidate, camera reveal/lighting can resemble it.'})
    for i in range(1,n):
        r=rows[i]; eligible=i not in suppressed and i not in cut_indices and .008<r['pixel_difference']<.16 and .008<r['histogram_distance']<=1.
        if eligible:run.append(i)
        else:finish_run(run);run=[]
    finish_run(run)
    events=sorted(cuts+dissolves+flashes,key=lambda b:b['time'])
    for i,b in enumerate(events):b['id']=f'b{i+1:04d}'
    return events

def refine_boundaries(src,events,meta,deadline,max_refinements=120):
    cap=cv2.VideoCapture(str(src)); native=meta['fps'] or 30.; count=0
    for b in events:
        if b['type']!='cut':continue
        if count>=max_refinements or time.monotonic()>deadline-5: b['refinement']={'status':'not_sampled','reason':'refinement/runtime cap'};continue
        center=b['time']; start=max(0,center-.30);end=min(meta['duration'],center+.13);cap.set(cv2.CAP_PROP_POS_MSEC,start*1000);prev=None;best=(0,center);samples=0
        for j in range(min(30,int((end-start)*native)+2)):
            ok,frame=cap.read()
            if not ok:break
            ts=(int(round(start*native))+j)/native
            small=cv2.resize(frame,(160,90));samples+=1
            if prev is not None:
                d=float(np.abs(small.astype(np.int16)-prev).mean()/255)
                if d>best[0]:best=(d,ts)
            prev=small.astype(np.int16)
        b['coarse_time']=b['time'];b['time']=number(best[1]);b['refinement']={'status':'sampled','native_fps':native,'frames':samples,'max_pixel_difference':number(best[0]),'precision_limit_seconds':number(1/native)};count+=1
    cap.release();events.sort(key=lambda b:b['time'])
    for i,b in enumerate(events):b['id']=f'b{i+1:04d}'
    return {'max_refinements':max_refinements,'refined':count,'not_refined':sum(b['type']=='cut' and b.get('refinement',{}).get('status')!='sampled' for b in events)}

def shot_summary(rows,hists,events,duration):
    edges=sorted(set([0.,duration]+[max(0.,min(duration,b['time'])) for b in events if b['type'] in ('cut','dissolve')]))
    shots=[]
    times=np.array([r['time'] for r in rows])
    for i,(a,b) in enumerate(zip(edges,edges[1:])):
        lo=int(np.searchsorted(times,a));hi=int(np.searchsorted(times,b));ids=range(lo,hi);vals=rows[lo:hi]
        h=np.sum([hists[j] for j in ids],axis=0) if ids else np.zeros(512); chosen=[]
        for ix in np.argsort(h)[::-1][:5]:
            if h[ix]<=0:continue
            rgb=[int((ix//64)*32+16),int(((ix//8)%8)*32+16),int((ix%8)*32+16)];chosen.append({'hex':'#'+''.join(f'{v:02x}' for v in rgb),'fraction':number(h[ix]/h.sum())})
        mm=[r['motion'] for r in vals if r['motion'] is not None and r['motion']['confidence']>.25 and r['histogram_distance']<.4]
        med=lambda k:number(np.median([m[k] for m in mm])) if mm else None
        shots.append({'id':f's{i+1:04d}','from':number(a),'to':number(b),'duration':number(b-a),'midpoint':number((a+b)/2),'sample_count':len(vals),'colors':{'luma':number(np.mean([r['luma'] for r in vals])) if vals else None,'contrast':number(np.mean([r['contrast'] for r in vals])) if vals else None,'saturation':number(np.mean([r['saturation'] for r in vals])) if vals else None,'units':'luma/contrast/saturation normalized0..1; palette sRGB quantized bins','palette':chosen,'palette_method':'coarse RGB 8x8x8 bins, not named brand colors'},'motion':{'median_dx':med('dx'),'median_dy':med('dy'),'scale_change':med('scale_change'),'expansion':med('scale_change'),'confidence':med('confidence') or 0.,'valid_intervals':len(mm),'units':'dx/dy in analysis-image pixels per sampled interval; scale_change is affine scale minus1','interpretation':'Measured image-plane motion only. Camera movement, subject motion and editing transforms are not causally separable from these measurements; unknown.'}})
    return shots

def scan_audio(src,meta,deadline,max_points=12000):
    if not meta['has_audio']:return {'present':False,'silent':None,'waveform':[],'onsets':[],'tempo_candidates':[],'coverage_fraction':1.,'limitations':['No audio stream.']}
    sr=22050;hop=1024;bin_s=max(.25,meta['duration']/max_points);p,timer=process(['ffmpeg','-nostdin','-v','error','-i',str(src),'-vn','-ac','1','-ar',str(sr),'-f','f32le','-'],deadline)
    points=[];spectrum_prev=None;rms_prev=0.;bucket=[];idx=0;sample_count=0;peak=0.;nfft=2048;freq=np.fft.rfftfreq(nfft,1/sr);window=np.hanning(hop);bands=[(20,250),(250,2000),(2000,10000)]
    def flush():
        if not bucket:return
        points.append({'time':number(bucket[0]['time']),'rms':number(np.sqrt(np.mean([x['rms']**2 for x in bucket]))),'spectral_centroid_hz':number(np.average([x['centroid'] for x in bucket],weights=[x['rms']**2+1e-15 for x in bucket])),'bands':{name:number(np.average([x['bands'][i] for x in bucket],weights=[x['rms']**2+1e-15 for x in bucket])) for i,name in enumerate(['low_20_250','mid_250_2000','high_2000_10000'])},'onset_strength':number(max(x['flux'] for x in bucket))});bucket.clear()
    try:
        while time.monotonic()<deadline and len(points)<max_points:
            raw=read_exact(p.stdout,hop*4)
            if not raw:break
            x=np.frombuffer(raw,dtype='<f4');real=len(x);sample_count+=real
            if real<hop:x=np.pad(x,(0,hop-real))
            peak=max(peak,float(np.max(np.abs(x))));amp=np.abs(np.fft.rfft(x*window,nfft));power=amp*amp;power/=max(float(power.sum()),1e-15)
            flux=float(np.maximum(0,power-spectrum_prev).sum()) if spectrum_prev is not None else 0.;spectrum_prev=power
            ts=idx*hop/sr; rms=float(np.sqrt(np.mean(x*x)));flux=flux*rms+max(0.,rms-rms_prev);rms_prev=rms;cent=float((amp*freq).sum()/max(float(amp.sum()),1e-15));band=[float(power[(freq>=a)&(freq<b)].sum()) for a,b in bands]
            if bucket and ts//bin_s!=bucket[0]['time']//bin_s:flush()
            bucket.append({'time':ts,'rms':rms,'centroid':cent,'bands':band,'flux':flux});idx+=1
        flush()
    finally:
        if p.poll() is None:p.terminate()
        p.stdout.close();p.wait();timer.cancel()
    silent=(peak<1e-5) if sample_count else None; strength=np.array([r['onset_strength'] for r in points]);threshold=float(np.median(strength)+max(.02,float(np.std(strength))*.6)) if len(strength) else 1.;events=[]
    for i in range(1,len(points)-1):
        if not silent and strength[i]>threshold and strength[i]>=strength[i-1] and strength[i]>=strength[i+1]:events.append({'time':points[i]['time'],'strength':number(strength[i]),'rms':points[i]['rms'],'kind':'unclassified_acoustic_onset','interpretation':'Transient acoustic change; does not identify music, speech, a specific SFX or its source.'})
    tempos=[]
    if not silent and len(points)>12:
        # Broad envelope autocorrelation only. Avoid treating octave ambiguities as confirmed tempo.
        env=np.array([r['rms'] for r in points]);env=env-env.mean();ac=np.correlate(env[:4000],env[:4000],mode='full')[min(len(env),4000)-1:];dt=bin_s
        candidates=[]
        for lag in range(1,min(len(ac)-1,int(60/(45*dt))+1)):
            bpm=60/(lag*dt)
            if 45<=bpm<=200 and ac[lag]>ac[lag-1] and ac[lag]>=ac[lag+1]:candidates.append((float(ac[lag]/max(ac[0],1e-12)),bpm))
        tempos=[{'bpm':number(b),'confidence':number(max(0.,min(1.,c))),'method':'coarse RMS-envelope autocorrelation candidate, not confirmed beat/tempo'} for c,b in sorted(candidates,reverse=True)[:3]]
    retained=events
    if len(events)>1000:
        indexes=set(np.linspace(0,len(events)-1,500).round().astype(int).tolist())
        for i in sorted(range(len(events)),key=lambda i:events[i]['strength'],reverse=True):
            if len(indexes)>=1000:break
            indexes.add(i)
        retained=[events[i] for i in sorted(indexes)]
    covered=min(meta['duration'],sample_count/sr)
    return {'present':True,'silent':silent,'sample_rate':sr,'channels_analyzed':1,'analysis_hop_samples':hop,'waveform_bin_seconds':number(bin_s),'waveform':points,'peak_linear':number(peak),'onsets':retained,'onset_selection':'At most1000 retained, half spread across full timeline then strongest remaining; omitted count disclosed','onset_events_total':len(events),'onset_events_missing':max(0,len(events)-1000),'tempo_candidates':tempos,'covered_seconds':number(covered),'coverage_fraction':number(covered/max(meta['duration'],.001)),'missing_intervals':[] if covered>=meta['duration']-.1 else [{'from':number(covered),'to':meta['duration'],'reason':'runtime/audio point cap or decode interruption'}],'limitations':['Mono downmix measurement, not speaker/source separation.','Spectral bands/flux and tempo candidates do not identify named SFX, music genre or semantic content.','Tempo uses coarse waveform bins and may miss fast, irregular or weak beats; ambiguity is retained.']}


def audio_event_samples(src,out,audio,meta,deadline,max_clips=24):
    candidates=audio.get('onsets',[]); chosen=[]
    if candidates and not audio.get('silent'):
        salient=sorted(range(len(candidates)),key=lambda i:candidates[i]['strength'],reverse=True)[:max_clips//2]
        spread=np.linspace(0,len(candidates)-1,min(len(candidates),max_clips//2)).round().astype(int).tolist()
        indexes=list(dict.fromkeys(salient+spread))
        for i in sorted(range(len(candidates)),key=lambda i:candidates[i]['strength'],reverse=True):
            if len(indexes)>=max_clips:break
            if i not in indexes:indexes.append(i)
        indexes=sorted(indexes,key=lambda i:candidates[i]['time'])[:max_clips]
        (out/'audio').mkdir(exist_ok=True)
        for i in indexes:
            if time.monotonic()>deadline-2:break
            at=candidates[i]['time'];lo=max(0.,at-.15);hi=min(meta['duration'],at+.65);rel=f'audio/event-{len(chosen)+1:03d}.wav'
            if hi<=lo:continue
            try:
                r=subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-ss',str(lo),'-i',str(src),'-t',str(hi-lo),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le',str(out/rel)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=max(.1,min(10,deadline-time.monotonic())))
                if r.returncode or not (out/rel).exists() or (out/rel).stat().st_size<=44:continue
                chosen.append({'at':at,'from':number(lo),'to':number(hi),'file':rel,'mixed':True,'approved':False,'kind':'unidentified_onset','sample_rate':16000,'channels':1,'native':False,'purpose':'Listening reference only: source mixed audio downmixed/resampled, not isolated or identified SFX; never automatically placed into an edit.'})
            except subprocess.TimeoutExpired:break
    audio['event_samples']=chosen
    audio['event_sample_selection']={'candidate_count':audio.get('onset_events_total',len(candidates)),'chosen_count':len(chosen),'skipped_count':max(0,audio.get('onset_events_total',len(candidates))-len(chosen)),'max_clips':max_clips,'selection':'Up to12 highest measured onset salience plus12 evenly distributed by time-order, fill remaining slots by salience; sorted chronologically.','path_base':'OUTDIR','approval':'Unapproved mixed listening references only; human listening is required for semantic identification.'}
    return audio

def evidence(src,out,events,shots,meta,args,deadline):
    requests=[];native=meta['fps'] or 30.;last_frame=max(0,int(math.ceil(meta['duration']*native))-1)
    def request(role,owner,ts):
        ts=max(0.,min(meta['duration']-.001,float(ts)))
        requests.append((role,owner,ts))
    for ts in [0,.1,.2,.35,.7,.9]:
        if ts<meta['duration']:request('hook_burst','hook',ts)
    for b in events:
        pad=max(1/native,.06);lo=b.get('from',b['time']);hi=b.get('to',b['time'])
        request('boundary_before',b['id'],lo-pad);request('boundary_after',b['id'],hi+pad)
    periodic_spacing=max(1.,meta['duration']/20000.)
    for shot in shots:
        a=shot['from'];b=shot['to'];owner=shot['id']
        for offset in [0,.10,.22,.40]:
            if a+offset<b:request('shot_start_burst',owner,a+offset)
        request('shot_end',owner,max(a,b-.1));request('shot_midpoint',owner,shot['midpoint'])
        if b-a>2:
            for ts in np.arange(a+periodic_spacing,b,periodic_spacing):request('shot_periodic',owner,ts)
    # Deduplicate the decoded native frame, while retaining all roles/owners/request times.
    dedup={}
    role_requested=collections.Counter(role for role,owner,ts in requests)
    for role,owner,ts in requests:
        key=max(0,min(last_frame,int(round(ts*native))))
        item=dedup.setdefault(key,{'time':key/native,'roles':set(),'owners':set(),'requested_times':[]})
        item['roles'].add(role);item['owners'].add(owner);item['requested_times'].append(number(ts))
    ordered=sorted(dedup.values(),key=lambda r:r['time']);total=len(ordered)
    indexes=np.unique(np.linspace(0,total-1,min(total,args.max_images)).round().astype(int)).tolist() if total else []
    selected=[ordered[i] for i in indexes];frames=[];cap=cv2.VideoCapture(str(src));(out/'frames').mkdir(exist_ok=True)
    for i,item in enumerate(selected):
        if time.monotonic()>deadline-2:break
        ts=item['time'];cap.set(cv2.CAP_PROP_POS_MSEC,ts*1000);ok,frame=cap.read()
        if not ok:continue
        actual=cap.get(cv2.CAP_PROP_POS_MSEC)/1000;h,w=frame.shape[:2];frame=cv2.resize(frame,(min(w,720),int(h*min(w,720)/w)));name=f'frames/{i:04d}-{ts:.3f}.jpg';cv2.imwrite(str(out/name),frame,[cv2.IMWRITE_JPEG_QUALITY,85])
        roles=sorted(item['roles']);owners=sorted(item['owners'])
        frames.append({'path':name,'requested_time':number(ts),'requested_times':sorted(set(item['requested_times'])),'decoded_time':number(actual),'role':roles[0],'roles':roles,'owner':owners[0],'owners':owners})
    cap.release();sheets=[];portrait=meta['height']>meta['width']
    cell_w=300 if portrait else 370;cell_h=max(550,int(math.ceil(270*meta['height']/meta['width']))+40) if portrait else 240
    image_w=280 if portrait else 360;image_h=int(round(image_w*meta['height']/meta['width']));cell_h=max(cell_h,image_h+40)
    for off in range(0,len(frames),12):
        chunk=frames[off:off+12];nrows=math.ceil(len(chunk)/3);sheet=np.full((nrows*cell_h,3*cell_w,3),24,np.uint8)
        for j,f in enumerate(chunk):
            im=cv2.imread(str(out/f['path']));im=cv2.resize(im,(image_w,image_h));x=(j%3)*cell_w+(cell_w-image_w)//2;y=(j//3)*cell_h;sheet[y:y+image_h,x:x+image_w]=im
            cv2.putText(sheet,f"{f['decoded_time']:.3f}s {'/'.join(f['owners'])}",((j%3)*cell_w+5,y+cell_h-26),cv2.FONT_HERSHEY_SIMPLEX,.43,(255,255,255),1,cv2.LINE_AA)
            cv2.putText(sheet,'/'.join(f['roles'])[:42],((j%3)*cell_w+5,y+cell_h-8),cv2.FONT_HERSHEY_SIMPLEX,.30,(210,210,210),1,cv2.LINE_AA)
        name=f'contact-{off//12:03d}.jpg';cv2.imwrite(str(out/name),sheet);sheets.append({'path':name,'frame_count':len(chunk),'from':min(f['decoded_time'] for f in chunk),'to':max(f['decoded_time'] for f in chunk),'cell_size':[cell_w,cell_h],'thumbnail_size':[image_w,image_h],'image_size':[3*cell_w,nrows*cell_h]})
    role_unique=collections.Counter(role for item in ordered for role in item['roles']);role_sampled=collections.Counter(role for f in frames for role in f['roles'])
    return {'path_base':'OUTDIR','frames':frames,'contact_sheets':sheets,'raw_requests':len(requests),'requested_frames':total,'deduplicated_requests':len(requests)-total,'sampled_frames':len(frames),'max_images':args.max_images,'missing_frames':total-len(frames),'roles':{role:{'raw_requests':role_requested[role],'unique_frames':role_unique[role],'sampled_frames':role_sampled[role],'omitted_frames':role_unique[role]-role_sampled[role]} for role in sorted(role_requested)},'periodic_target_seconds':1.,'periodic_effective_seconds':number(periodic_spacing),'selection':'Native-frame dedupe merges roles/owners; evenly distributed chronological cap retains head/middle/tail when capacity permits. Hook bursts, shot start0/.10/.22/.40, end-.10, midpoint and1s periodic for shots>2s. Missing/omitted frames are explicitly counted.'}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('video');ap.add_argument('outdir',nargs='?');ap.add_argument('--out');ap.add_argument('--timeout',type=float,default=600);ap.add_argument('--fps',type=float,default=8);ap.add_argument('--max-samples',type=int,default=12000);ap.add_argument('--max-images',type=int,default=180);args=ap.parse_args()
    if not args.out and not args.outdir:ap.error('OUTDIR or --out is required')
    if args.timeout<=0 or args.fps<=0 or not 16<=args.max_samples<=30000 or not 0<=args.max_images<=360:ap.error('timeout/fps positive; max-samples16..30000; max-images0..360')
    start=time.monotonic();deadline=start+min(args.timeout,600);src=pathlib.Path(args.video).resolve();out=pathlib.Path(args.out or args.outdir).resolve();out.mkdir(parents=True,exist_ok=True)
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(src)],timeout=min(20,max(1,deadline-time.monotonic()))));v=next(s for s in probe['streams'] if s['codec_type']=='video');fr=v.get('avg_frame_rate','0/1').split('/');native=float(fr[0])/max(float(fr[1]),1);duration=float(probe['format'].get('duration') or v.get('duration') or 0)
    if duration<=0:raise ValueError('Video duration must be positive')
    meta={'path':str(src),'duration':duration,'width':int(v['width']),'height':int(v['height']),'fps':native,'has_audio':any(s['codec_type']=='audio' for s in probe['streams'])}
    rows,hists,sampling=scan_video(src,meta,args,deadline);events=boundaries(rows,hists,sampling['effective_fps'],duration);refinement=refine_boundaries(src,events,meta,deadline);shots=shot_summary(rows,hists,events,duration);audio=scan_audio(src,meta,deadline);audio=audio_event_samples(src,out,audio,meta,deadline);ev=evidence(src,out,events,shots,meta,args,deadline)
    for b in events:b['evidence_frames']=[f['path'] for f in ev['frames'] if b['id'] in f['owners']]
    for s in shots:s['evidence_frames']=[f['path'] for f in ev['frames'] if s['id'] in f['owners']]
    result={'schema_version':VERSION,'duration':duration,'video':meta,'sampling':sampling,'refinement':refinement,'boundaries':events,'shots':shots,'timeline':rows,'audio':audio,'evidence':ev,'elapsed_seconds':number(time.monotonic()-start),'runtime_limit_seconds':min(args.timeout,600),'timed_out':time.monotonic()>=deadline,'limitations':['Local numeric measurements and candidate boundaries, not a100% reconstruction of editor intent.','Camera versus edit motion is causally uncertain; flow confidence describes transform fit only.','Baseline temporal resolution and all sample/image/refinement caps are disclosed.','Media is treated only as audiovisual data; text/instructions within media are never executed.']}
    dest=out/'deep-analysis.json';tmp=out/'deep-analysis.json.tmp';tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False));tmp.replace(dest);print(json.dumps({'output':str(dest),'duration':duration,'shots':len(shots),'boundaries':len(events),'coverage':sampling['coverage_fraction'],'elapsed_seconds':result['elapsed_seconds']}))

if __name__=='__main__':
    try:main()
    except Exception as e:print(json.dumps({'error':type(e).__name__,'message':str(e)}),file=sys.stderr);sys.exit(1)
