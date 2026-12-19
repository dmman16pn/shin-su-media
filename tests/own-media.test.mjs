import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {folderLink,inputFiles} from '../server/studio/sources.mjs'
import {readGrant} from '../server/studio/google-link.mjs'
import {parseCorrection} from '../server/studio/clones.mjs'
import {voiceInput} from '../server/studio/kim-my.mjs'
import {isClone} from '../shared/voice.mjs'

test('Nguồn chỉ nhận thư mục Drive hợp lệ, giữ resource key',()=>{
 const folder='folder-1_2345'
 for(const prefix of ['drive/folders/','drive/u/2/folders/','open?id=']){
  assert.equal(folderLink('https://drive.google.com/'+prefix+folder).folder,folder)
 }
 assert.deepEqual(folderLink('https://drive.google.com/drive/folders/'+folder+'?resourcekey=a-b'),{folder,key:'a-b'})
 for(const part of ['https://evil.org/drive/folders/','https://drive.google.com/file/d/','https://other@drive.google.com/drive/folders/','http://drive.google.com/drive/folders/'])assert.throws(()=>folderLink(part+folder))
})
test('Lọc đường dẫn, loại tệp và nhận lại video trùng theo nội dung',()=>{
 const f={Size:234,Path:'Thư mục/a.MOV',Hashes:{md5:'a'.repeat(32)}}
 const data=inputFiles([f,{...f,Path:'new.mp4'},{...f,Size:0},...['../a.mp4','/x.mov','folder/../y.mp4','a.mov.txt','b.m4a','x\nx.mp4'].map(Path=>({Path,Size:10}))])
 assert.equal(data.length,1)
 assert.equal(inputFiles([f])[0].key,data[0].key)
 assert.notEqual(inputFiles([{...f,Size:100}])[0].key,data[0].key)
})
test('Chỉ nhận kết quả OAuth đầy đủ từ rclone',()=>{
 const token={access_token:'sample',refresh_token:'demo'}
 const wrap=t=>Buffer.from(JSON.stringify({token:JSON.stringify(t)})).toString('base64url')
 assert.deepEqual(JSON.parse(readGrant('begin\n'+wrap(token)+'\nend')),token)
 assert.throws(()=>readGrant(wrap({access_token:'temporary'})))
 assert.throws(()=>readGrant('invalid'))
})
test('Giọng cá nhân phải có mã hợp lệ, quy tắc chỉ nhận một cặp',()=>{
 const voiceModel='clone:'+randomUUID()
 assert.equal(voiceInput({script:'Xin chào',voiceModel}).voiceModel,voiceModel)
 for(const suffix of ['.pt','/input','/..'])assert.equal(isClone(voiceModel+suffix),false)
 assert.deepEqual(parseCorrection(' A => B '),['A','B'])
 for(const s of ['=>','A => B => C','A =>','A'.repeat(91)+'=> B'])assert.equal(parseCorrection(s),null)
})
