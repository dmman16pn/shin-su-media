// Visual-only promotional pace policy. Never changes narration, source time, music or SFX.
const copy=o=>JSON.parse(JSON.stringify(o));
export function snapshot(mode='default'){
 if(!['default','off','manual'].includes(mode))throw Error('Chế độ nhịp dựng không hợp lệ');
 return {schema_version:1,id:'promo-energy-v1',revision:1,mode,enabled:mode==='default',target_shot_seconds:1.2,min_shot_seconds:.8,max_unmotivated_hold_seconds:2,max_scale:1.06,captured_at:new Date().toISOString()};
}
export function captureEnergy(recipe,{hasOutput=false,hasDraft=false,manual=false}={}){
 const rec=copy(recipe);if(!rec.edit_energy&&!hasOutput&&!hasDraft)rec.edit_energy=snapshot(manual?'manual':'default');return rec;
}
export function applyEnergy(recipe,policy){
 const rec=copy(recipe);
 // A saved materialized snapshot is an edit decision, including subsequent human edits.
 if(rec.edit_energy?.materialized===true)return rec;
 const p=copy(policy??rec.edit_energy??snapshot());
 if(p.schema_version!==1||p.id!=='promo-energy-v1'||p.revision!==1)throw Error('Phiên bản nhịp dựng chưa hỗ trợ');
 if(!['default','off','manual'].includes(p.mode)||typeof p.enabled!=='boolean')throw Error('Snapshot nhịp dựng không hợp lệ');
 const warnings=[],applied=[],preserved=[];const videos=(rec.layers||[]).filter(l=>l.type==='video'&&l.enabled!==false);
 const scenes=Array.isArray(rec.scenes)?rec.scenes:[];
 for(const s of scenes)if(s.pace_warning)warnings.push({kind:'scene-source-limitation',from:s.from,to:s.to,message:s.pace_warning});
 if(p.enabled&&p.mode==='default')for(const [index,l] of (rec.layers||[]).entries()){
  if(l.type!=='video'||l.enabled===false)continue;
  const manual=l.manual_motion===true||l.motion_manual===true||l.energy_mode==='off'||l.energy_mode==='manual'||Object.keys(l.kf||{}).some(k=>['tx','ty','sc','rot'].includes(k))||(l.zooms?.length&&!['preset-auto','director-auto'].includes(l.motion_source));
  if(manual){preserved.push({layer:index,reason:'Manual/existing motion preserved'});continue;}
  const from=Number(l.from??0),to=Number(l.to??rec.duration);if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)continue;
  const cuts=[...new Set([from,to,...scenes.flatMap(s=>[s.from,s.to]).filter(t=>Number.isFinite(t)&&t>from&&t<to)])].sort((a,b)=>a-b);
  const zs=[];let shotCount=0;
  for(let j=0;j<cuts.length-1;j++){
   const a=cuts[j],b=cuts[j+1],s=scenes.find(s=>a>=s.from-.001&&a<s.to)||{};
   if((l.motivated_hold===true&&l.hold_reason?.trim())||(s.motivated_hold===true&&s.hold_reason?.trim())){preserved.push({layer:index,from:a,to:b,reason:'Motivated hold: '+(s.hold_reason||l.hold_reason)});continue;}
   shotCount++;
   const d=b-a,n=Math.max(1,Math.ceil(d/1.2));let prev=j%2?1.045:1;
   for(let k=0;k<n;k++){
    const start=a+d*k/n,end=a+d*(k+1)/n;
    const next=n===1?(j%2?1.015:1.045):[1.03,1.06,1.03,1][k%4];
    zs.push({from:start,to:end,scale:prev,scaleEnd:next,x:.5,y:.5});prev=next;
   }
   if(d>2)warnings.push({layer:index,from:a,to:b,kind:'long-source-with-motion',message:'Movement/reframe only; this is not a new real cut. Supply semantically matched footage for faster montage.'});
  }
  l.zooms=zs;l.motion_source='edit-energy-v1';l.edit_energy_generated=true;
  applied.push({layer:index,shots:shotCount,motion_segments:zs.length,scale_range:[1,1.06],kind:'bounded-continuous-image-motion'});
 }
 if(scenes.length>1&&scenes.every(s=>s.clip)&&new Set(scenes.map(s=>s.clip)).size===1)warnings.push({kind:'same-source-scenes',message:'Scene segments use one source; segmentation/motion is not proof of new footage angles or real cuts.'});
 if(p.enabled&&p.mode==='default'&&videos.length===1&&scenes.length<2)warnings.push({kind:'single-continuous-input',message:'One continuous source: no new footage cuts were created; audio and source timing are unchanged.'});
 rec.edit_energy={...p,materialized:true,applied_at:new Date().toISOString(),applied,preserved,warnings,audio_policy:'unchanged: no retime/drop/additional SFX or music',source_segment_count:scenes.length||videos.length,real_cuts_verified:false};
 return rec;
}
