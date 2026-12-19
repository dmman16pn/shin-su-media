// One clock per job. Never estimate from clock time alone when a tool reports work units.
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
const sum=values=>values.reduce((a,b)=>a+b,0)
const order=['queue','reference','fetch','hash','scan','speech','ai','render','mix','verify','save']
const partialLabels={speech:'Đang phân tích âm thanh và chép lời',render:'Đang dựng hình và làm đẹp',mix:'Đang phối âm và ghép video',verify:'Đang kiểm tra MP4 và đồng bộ âm thanh',save:'Đang lưu kết quả'}
const round=x=>Math.round(x*1000)/1000

// Seconds for a cold start. Scale pixel work separately from the amount of video sent to the planner.
export function baseline(kind,remote,media={}){
 const {duration:d=30,w=1080,h=1920,fps=30,audio=true}=media
 const mp=w*h/1e6, frames=d*fps
 const edit=kind==='edit'
 // Initial ETA only. Even the short QA clip needed over 16 minutes for a
 // self-directed edit. The 76.74 s source took 1255 s. Personal timings
 // supersede these estimates and are never sent to the editor.
 if(edit)return {fetch:remote?25:0,hash:.6,scan:1,speech:0,ai:1050+Math.min(d,120)+2*d,
  render:0,mix:0,verify:.5+frames*.002,save:.4}
 return {fetch:remote?25:0,hash:.5,scan:1+d*(.08+.025*mp),speech:audio?2+d*.18:0,
  ai:76+1.65*Math.min(60,d)+.24*d,render:0,mix:0,verify:0,save:.2}
}
function calibrate(base,history,provider,parallel){
 const adjusted={...base},applied=new Set()
 for(const phase of ['fetch','scan','speech','ai','render','mix','verify']){
  if(!base[phase])continue
  // Normalize each phase by workload. Skip unrelated sizes and use the median to damp outliers.
  const available=[],matching=[]
  for(const {id,timing:t} of history){
   if(t?.version!==1||!t.enabled)continue
   if(phase==='fetch'&&(!provider||t.provider!==provider))continue
   const unit=t.base?.[phase],actual=t.seconds?.[phase]
   if(!Number.isFinite(actual)||!(actual>0&&unit>0&&base[phase]/unit>=.3&&base[phase]/unit<=3.33))continue
   const sample={id,ratio:clamp(actual/unit,.2,5)}
   available.push(sample)
   if((t.parallel??1)===parallel)matching.push(sample)
  }
  // Prefer observed runs under the same load; fall back to comparable work.
  const chosen=matching.length?matching:available
  const factors=chosen.map(sample=>sample.ratio)
  for(const sample of chosen)applied.add(sample.id)
  if(!factors.length)continue
  factors.sort((a,b)=>a-b)
  const n=factors.length,mid=(factors[Math.floor(n/2)]+factors[Math.floor((n-1)/2)])/2
  adjusted[phase]=round(base[phase]*(1+n*mid)/(1+n))
 }
 return {budget:adjusted,used:[...applied]}
}
export class JobProgress{
 constructor(kind,remote=false,history=[],clock=()=>performance.now()/1000){
  this.kind=kind;this.remote=remote;this.history=history;this.clock=clock
  this.created=this.since=clock();this.phase='queue';this.seconds={};this.percent=0;this.parallel=1
  this.setMedia()
 }
 setTikTok(){
  // Estimate the public download step only from successful TikTok transfers.
  this.provider='tiktok'
  this.setMedia()
 }
 setMedia(media){
  this.base=baseline(this.kind,this.remote,media)
  if(this.seconds.reference>0)this.base.reference=this.seconds.reference
  this.adjust()
 }
 observeLoad(count){
  if(count<=this.parallel)return
  this.parallel=count
  this.adjust()
 }
 adjust(){
  const {budget,used}=calibrate(this.base,this.history,this.provider,this.parallel)
  this.budget=budget;this.used=used
 }
 enter(phase){
  if(order.indexOf(phase)<=order.indexOf(this.phase))return
  const now=this.clock()
  this.seconds[this.phase]=round(now-this.since)
  this.since=now;this.phase=phase;this.work=null
 }
 units(phase,done,total){
  if(!Number.isFinite(done)||!Number.isFinite(total)||done<0||total<=0||done>total)return
  this.enter(phase)
  if(phase!==this.phase||this.work&&done/total<this.work.fraction)return
  this.work={done,total,fraction:done/total}
 }
 // Child stdout is a stream. Accept only a small vocabulary and numeric metadata, never transcripts.
 event(line){
  const [type,...parts]=line.trim().split(/\s+/)
  const [n,total,h,fps,audio]=parts.map(Number)
  if(type==='media'&&[n,total,h,fps].every(v=>Number.isFinite(v)&&v>0)&&[0,1].includes(audio)){
   this.setMedia({duration:n,w:total,h,fps,audio:!!audio})
  }else if(type==='frame')this.units('render',n,total)
  else if(['scan','speech','mix','verify'].includes(type)){
   if(!parts.length)this.enter(type)
   else this.units(type,n,total)
  }
 }
 snapshot(){
  const now=this.clock(),elapsed=Math.max(0,now-this.created),age=Math.max(0,now-this.since)
  const phase=this.phase,idx=order.indexOf(phase),expected=this.budget[phase]||0
  const variable=['ai','speech','fetch','reference'].includes(phase)
  const total=sum(Object.values(this.budget))
  const prior=sum(order.filter((_,i)=>i<idx).map(k=>this.budget[k]||0))
  let part=0,left=0,rateBased=false
  if(phase!=='queue'){
   // No live counter for the planner. Keep an uncertainty reserve as a long call overruns.
   left=Math.max(expected-age,expected*.2+.12*Math.max(0,age-expected))
   part=this.work?this.work.fraction:Math.min(.94,age/Math.max(.1,age+left))
   if(this.work&&part>0&&['scan','render','verify','fetch','hash'].includes(phase)){
    const projected=age*(1-part)/part
    // Decoder and face tracking initialization can dominate the first few frames.
    const confidence=clamp(Math.min((part-.05)*6,age/1.8),0,1)
    left=projected*confidence+(1-confidence)*expected*(1-part)
    rateBased=confidence>.4
   }else if(this.work)left=Math.max(.2,expected*(1-part))
   const pct=Math.floor(100*(prior+part*expected)/total)
   this.percent=Math.min(99,Math.max(this.percent,1,pct))
  }
  return {phase,label:partialLabels[phase],percent:this.percent,elapsedSeconds:Math.floor(elapsed),
   remainingSeconds:Math.max(1,Math.ceil(total-prior-expected+left)),
   slow:variable&&!this.work&&age>expected*1.2,estimated:!this.work,
   samples:this.used.length,rateBased,done:this.work?.done,total:this.work?.total}
 }
 record(){
  return {version:1,enabled:true,parallel:this.parallel,provider:this.provider,seconds:{...this.seconds,[this.phase]:round(this.clock()-this.since)},
   base:this.base,sources:this.used,predicted:Math.round(sum(Object.values(this.budget))),actual:round(this.clock()-this.created-(this.seconds.queue||0))}
 }
}
export function currentProgress(ctx,queue){
 const result=ctx.tracker.snapshot()
 if(result.phase==='queue'&&queue.position){
  result.position=queue.position(ctx)
  result.ahead=Math.max(0,result.position-1)
  result.remainingSeconds+=queue.estimate(ctx,j=>j.tracker.snapshot().remainingSeconds)
  if(result.position)result.label='Đang chờ · thứ '+result.position+' trong hàng '+(ctx.kind==='learn'?'học mẫu':'dựng video')
 }else if(result.phase==='queue'){
  result.ahead=0
  for(const earlier of queue){
   if(earlier===ctx)break
   if(earlier.signal.aborted)continue
   result.ahead++;result.remainingSeconds+=earlier.tracker.snapshot().remainingSeconds
  }
 }
 return result
}
