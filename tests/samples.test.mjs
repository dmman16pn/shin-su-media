import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readdir,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sharedLink,makeSample,discardSample,matchOriginal} from '../server/studio/samples.mjs'

test('Style links keep a public video target without tracking or credentials',()=>{
 assert.equal(sharedLink(null),null)
 assert.equal(sharedLink('https://youtu.be/abcdefghijk?si=secret'),'https://www.youtube.com/watch?v=abcdefghijk')
 assert.equal(sharedLink('https://www.tiktok.com/@test/video/123456789012?is_from_webapp=1'),'https://www.tiktok.com/@test/video/123456789012')
 assert.equal(sharedLink('https://drive.google.com/open?id=abcdefghijk'),'https://drive.google.com/file/d/abcdefghijk/view')
 assert.equal(sharedLink('https://drive.google.com/open?id=abcdefghijk&resourcekey=secret'),null)
 assert.equal(sharedLink('https://media.example.com/video.mp4?utm_campaign=ignored#fragment'),'https://media.example.com/video.mp4')
 assert.equal(sharedLink('https://media.example.com/video.mp4?token=secret'),null)
 for(const url of ['javascript:alert(1)','https://me:secret@example.com/v','http://example.com/sample.mp4'])assert.throws(()=>sharedLink(url))
})

test('A missing preview can be attached only by the owner or admin with the original video',()=>{
 const style={owner:'owner',fingerprint:'original'}
 for(const member of [{id:'owner',role:'staff'},{id:'other',role:'admin'}]){
  matchOriginal(style,member,'original')
  assert.throws(()=>matchOriginal(style,member,'different'),{status:409})
 }
 assert.throws(()=>matchOriginal(style,{id:'other',role:'staff'},'original'),{status:403})
 assert.throws(()=>matchOriginal(null,{id:'owner'},'original'),{status:404})
})

test('A preview keeps the audio and duration, has a cover and can be discarded on failure',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ssm-preview-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const key=randomUUID(),signal=new AbortController().signal
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=blue:s=200x320:r=24','-f','lavfi','-i','sine=frequency=440','-t','1.5','-c:v','libx264','-c:a','aac','-f','mp4','input'],{cwd:dir})
 await makeSample(dir,{dir,key,signal})
 const path=join(dir,'samples',key)
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_name','-of','json',path+'.mp4']))
 assert.deepEqual(info.streams.map(s=>s.codec_name),['h264','aac'])
 assert.ok(Math.abs(Number(info.format.duration)-1.5)<.1)
 assert.ok((await stat(path+'.jpg')).size>0)
 await discardSample(dir,key)
 assert.deepEqual(await readdir(join(dir,'samples')),[])
 assert.ok((await stat(join(dir,'input'))).size>0)
})
