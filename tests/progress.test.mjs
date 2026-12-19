import {test} from 'node:test'
import assert from 'node:assert/strict'
import {JobProgress,currentProgress,baseline} from '../server/studio/progress.mjs'

function simulate(kind='edit',remote=false,history=[]){
 let seconds=0
 const tracker=new JobProgress(kind,remote,history,()=>seconds)
 return {tracker,signal:{aborted:false},tick:n=>{seconds+=n}}
}
test('Thời gian chờ tính các lượt trước, bỏ qua lượt đã hủy, tách riêng khi học',()=>{
 const a=simulate(),b=simulate('learn'),c=simulate(),d=simulate()
 a.tracker.enter('ai')
 b.signal.aborted=true
 c.tick(8)
 const wait=currentProgress(c,[a,b,c,d])
 assert.equal(wait.percent,0)
 assert.equal(wait.ahead,1)
 assert.equal(wait.remainingSeconds,c.tracker.snapshot().remainingSeconds+a.tracker.snapshot().remainingSeconds)
 c.tracker.enter('hash')
 c.tick(10)
 assert.equal(c.tracker.snapshot().elapsedSeconds,18)
 assert.equal(c.tracker.record().actual,10)
 assert.equal(c.tracker.record().seconds.queue,8)
})
test('Tiến độ toàn lượt theo khung hình, không lùi hay báo xong trước khi lưu',()=>{
 const {tracker:t,tick}=simulate('edit',true)
 let percent=0
 t.units('fetch',40,100)
 t.enter('hash')
 t.enter('scan')
 for(const event of ['media 20 1080 1920 30 1','scan 120 240','speech','speech 52 100','ai','frame 0 600','frame 360 600','frame 600 600','mix 1 4','verify 510 600','save']){
  tick(2)
  if(['ai','save'].includes(event))t.enter(event)
  else t.event(event)
  const s=t.snapshot()
  assert.ok(s.percent>=percent&&s.percent>=1&&s.percent<100,event)
  assert.ok(s.remainingSeconds>=1&&Number.isFinite(s.remainingSeconds))
  percent=s.percent
 }
 assert.equal(percent,99)
 assert.equal(t.snapshot().phase,'save')
})
test('Đo tốc độ dựng thật và bỏ qua dữ liệu lỗi, cũ hay đến trễ',()=>{
 const {tracker:t,tick}=simulate()
 t.event('media 10 1080 1920 30 0')
 assert.equal(t.base.speech,0)
 t.event('media Infinity 720 1280 30 1')
 t.event('frame 0 300')
 tick(20)
 t.event('frame 150 300')
 const half=t.snapshot()
 assert.ok(half.rateBased&&!half.estimated)
 assert.equal(half.remainingSeconds,Math.ceil(20+t.base.mix+t.base.verify+t.base.save))
 for(const event of ['speech 90 100','frame 5 300','frame NaN 300','frame 100 0','frame 310 300','frame -1 300','transcript nội dung'])t.event(event)
 assert.deepEqual(t.snapshot(),half)
})
test('Học mẫu không có các bước xuất MP4. Astra chạy lâu vẫn là ước tính',()=>{
 const {tracker:t,tick}=simulate('learn')
 t.event('media 30 1080 1920 30 1')
 assert.equal(t.budget.render+t.budget.mix+t.budget.verify,0)
 t.enter('ai')
 tick(30)
 const before=t.snapshot()
 assert.ok(before.estimated&&!before.slow)
 tick(600)
 const after=t.snapshot()
 assert.ok(after.slow&&after.percent>=before.percent&&after.percent<100&&after.remainingSeconds>0)
})
test('Hiệu chỉnh bằng trung vị các lượt đủ tương đồng, không lấy mẫu đã tắt hay khác phiên bản',()=>{
 const base=baseline('edit',false)
 const sample=(id,ratio,overrides={})=>({id,timing:{enabled:true,version:1,base,seconds:{ai:base.ai*ratio},...overrides}})
 const history=[sample('a',2),sample('b',1.5),sample('c',20),sample('old',1,{version:0}),sample('off',.1,{enabled:false}),sample('tiny',1,{base:{ai:1}})]
 const {tracker:t}=simulate('edit',false,history)
 assert.equal(t.budget.ai,base.ai*1.75)
 assert.deepEqual(t.record().sources,['a','b','c'])
 assert.equal(t.snapshot().samples,3)
 assert.ok(t.record().predicted>0)
})
test('Ước tính theo số lượt chạy song song và giữ bằng chứng đã áp dụng',()=>{
 const base=baseline('edit',false)
 const sample=(id,parallel,ratio,enabled=true)=>({id,timing:{version:1,enabled,parallel,base,seconds:{ai:base.ai*ratio}}})
 const {tracker}=simulate('edit',false,[sample('single',1,1),sample('parallel',2,2),sample('off',2,4,false)])
 assert.deepEqual(tracker.record().sources,['single'])
 tracker.observeLoad(2)
 tracker.setMedia()
 assert.deepEqual(tracker.record().sources,['parallel'])
 assert.equal(tracker.record().parallel,2)
 assert.equal(tracker.budget.ai,base.ai*1.5)
})
