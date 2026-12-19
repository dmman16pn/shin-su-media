"""Offline reference encoder and Vietnamese narration. Only work in a per-job directory."""
import json, re, sys, subprocess, os
from pathlib import Path
import numpy as np
import soundfile as sf

def run(*args):
    subprocess.run(args,check=True,stdout=subprocess.DEVNULL,timeout=300)

def hear(file):
    run('ffmpeg','-nostdin','-v','error','-i',file,'-ac','1','-ar','16000','-y','check.wav')
    run('whisper-cli','-ng','-t','4','-l','vi','-m',os.environ['WHISPER_MODEL'],'-f','check.wav','-otxt','-of','heard')
    return Path('heard.txt').read_text().strip()

def reference():
    # Strict demuxers exclude playlists, external references and network inputs.
    run('ffmpeg','-nostdin','-v','error','-protocol_whitelist','file,pipe','-format_whitelist',
        'mov,matroska,webm,mp3,wav,flac,ogg,aac,aiff,asf,amr,ape,au,caf,ac3,wv,tta,dsf,w64,mpc,mpc8,dts,flv,avi,mpeg,mpegts,opus,oma,spdif,aac_latm',
        '-i','input','-map','0:a:0','-vn','-t','300','-ar','24000','-ac','1','-af','highpass=f=65','audio.wav')
    x,sr=sf.read('audio.wav',dtype='float32')
    frames=len(x)//1200
    if frames<60:raise ValueError('short')
    chunks=x[:frames*1200].reshape(-1,1200)
    e=np.sqrt((chunks**2).mean(axis=1))
    peak=np.max(np.abs(chunks),axis=1)
    voiced=e>max(.002,np.percentile(e,90)*.14)
    # Score overlapping 50 ms frames; prefer full phrases ending on a pause.
    width=min(200,frames)
    best=None
    for start in range(frames-width+1):
        end=start+width
        a=voiced[start:end]
        if a.sum()<48:continue
        score=a.mean()-np.mean(peak[start:end]>.995)*.7-.1*(int(a[0])+int(a[-1]))
        if best is None or score>best[0]:best=(score,start,end)
    if not best:raise ValueError('no speech')
    _,start,end=best
    y=chunks[start:end].flatten()
    y*=min(10,.88/max(abs(y)))
    sf.write('ref.wav',y,sr)
    text=hear('ref.wav')
    if len(text.split())<4 or text.startswith('['):raise ValueError('transcript')
    return y,text,dict(seconds=round(len(x)/sr,2),start=start/20,length=len(y)/sr)

def parts(script):
    for line in re.split(r'(?<=[.!?…])\s+|\n+',script):
        while len(line)>220:
            pos=max(line.rfind(sep,80,220) for sep in [',',' ',';'])
            if pos<0:pos=219
            yield line[:pos+1].strip()
            line=line[pos+1:]
        if line.strip():yield line.strip()

mode,home,profile=sys.argv[1:]
request=json.load(sys.stdin)
if mode=='encode':audio,text,report=reference()
import torch
from omnivoice import OmniVoice,VoiceClonePrompt
device='mps' if torch.backends.mps.is_available() else 'cpu'
torch.set_num_threads(4)
model=OmniVoice.from_pretrained((Path(home)/'model.path').read_text().strip(),device_map=device,dtype=torch.float16 if device=='mps' else torch.float32)
if mode=='encode':
    prompt=model.create_voice_clone_prompt(ref_audio=(audio,24000),ref_text=text)
    prompt.save(profile)
    print(json.dumps(report))
else:
    from num2words import num2words
    import difflib
    prompt=VoiceClonePrompt.load(profile)
    script=request['script']
    for a,b in request['replacements']:
        script=script.replace(a,b)
        if len(script)>12000:raise ValueError("corrections too long")
    if request['convert']:
        script=re.sub(r'(?<!\w)\d{1,12}(?!\w)',lambda m:num2words(int(m[0]),lang='vi'),script)
    if len(script)>12000:raise ValueError('too long')
    torch.manual_seed(request['seed'])
    rate=model.sampling_rate
    with sf.SoundFile('voice.wav','w',rate,1,subtype='PCM_16') as out:
        for phrase in parts(script):
            if not phrase:continue
            x=np.asarray(model.generate(text=phrase,voice_clone_prompt=prompt,language='vi',speed=request['speed'])[0]).flatten()
            if not np.isfinite(x).all() or np.std(x)<.0005:raise ValueError('silent')
            out.write(x*min(1.,.95/np.max(abs(x))))
            out.write(np.zeros(int(.17*rate)))
            if out.tell()>rate*1800:raise ValueError('duration')
        seconds=out.tell()/rate
    del model
    heard=hear('voice.wav')
    norm=lambda s:re.findall(r'\w+',s.lower())
    score=difflib.SequenceMatcher(None,norm(script),norm(heard),autojunk=False).ratio()
    print(json.dumps(dict(spoken=script,heard=heard,seconds=round(seconds,3),warnings=int(score<.85),wordMatch=round(score,3))))
