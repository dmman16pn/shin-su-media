import test from 'node:test'
import assert from 'node:assert/strict'
import {encode,verify,phone} from '../server/db.mjs'
import {upload,template} from '../server/engine.mjs'
import {randomBytes} from 'node:crypto'
test('phone normalization',()=>{
 assert.equal(phone('+84 900 000 001'),'0900000001')
 assert.throws(()=>phone('1234'))
})
test('password validation, salts and verification',async()=>{
 const value=randomBytes(18).toString('hex')
 const a=await encode(value),b=await encode(value)
 assert.notEqual(a,b);assert(!a.includes(value));assert(await verify(value,a));assert(!await verify(value+'x',a))
 await assert.rejects(encode('short'))
})
test('file names and binary validation',async()=>{
 const content=Buffer.from('Test')
 const part=originalname=>({originalname,size:content.length,buffer:content})
 const file=await upload(part('../draft.txt'))
 assert(!file.filename.includes('/'));assert(!file.filename.startsWith('.'))
 await assert.rejects(upload(part('data.bin')))
 await assert.rejects(upload(part('fake.png')))
})
test('staff context and no silent truncation',()=>{
 const input={user:{role:'staff'},history:[{prompt:'test',reply:'ok'}],applied:Array.from({length:40},(_,n)=>({rule:'Mẫu '+n})),context:[{filename:'draft.txt',content:Buffer.from('đính kèm')}],files:[],prompt:'Viết',readonly:true}
 const prompt=template(input)
 assert(prompt.includes('Mẫu 39'));assert(prompt.includes('đính kèm'));assert(prompt.includes('Chỉ đọc'))
 assert.throws(()=>template({...input,prompt:'a'.repeat(280001)}))
})
