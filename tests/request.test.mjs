import test from 'node:test'
import assert from 'node:assert/strict'
import {editRequest} from '../server/studio/request.mjs'
test('Cặp video giao đúng thứ tự và không áp thời lượng của bản tham chiếu',async()=>{
 const packet=await editRequest({reference:true})
 assert.equal(packet.reference,'MAU')
 assert.equal(packet.source,'GOC')
 assert.equal(packet.dna,null)
 assert.equal(packet.evidence.sampleMode,'original')
 assert.match(packet.request,/Không ép thời lượng video gốc bằng video mẫu/)
 for(const step of [1,2,3,4,5,6,7])assert.ok(packet.request.includes('GIAI ĐOẠN '+step))
 assert.ok(packet.request.includes('VIDEO_FINAL.mp4'))
 assert.ok(packet.request.includes('NÂNG CẤP CHÂN DUNG'))
 assert.ok(!packet.request.includes('3/5'))
})
test('Prompt tùy chọn giữ nguyên nội dung, không lồng công thức dựng hay chèn thời lượng',async()=>{
 const brief='Phân tích mẫu và chọn cỡ cảnh phù hợp.\nGiữ lời giới thiệu.'
 const q=await editRequest({brief,reference:true})
 assert.equal(q.request,brief)
 assert.equal(q.evidence.promptBytes,Buffer.byteLength(brief))
 await assert.rejects(editRequest({reference:true,brief:'ờ'.repeat(22000)}),{status:413})
 await assert.rejects(editRequest({reference:true,dna:{}}),{status:400})
})
test('Dùng lại DNA thì không chép phân tích mẫu, nạp đủ bài đang bật',async()=>{
 const lessons=Array.from({length:40},(_,i)=>({id:i,enabled:i!==1,rule:'Bài '+i}))
 const q=await editRequest({dna:{look:{}},lessons})
 assert.equal(q.reference,null)
 assert.equal(q.evidence.sampleMode,'saved')
 assert.equal(q.rules.length,39)
 assert.equal(q.rules.at(-1).id,39)
 assert.ok(!q.request.includes('GIAI ĐOẠN 1'))
 assert.ok(q.request.includes('GIAI ĐOẠN 3'))
})
