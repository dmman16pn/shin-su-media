import crypto from 'node:crypto';
import {voiceCode} from './request.mjs';
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
export function planVoiceRecovery(run,error,parts=run.voice_parts){
 const match=String(error).match(/Câu (\d+) chưa đạt Whisper QA/);if(!match||!Array.isArray(parts))return null;
 const index=+match[1],text=parts[index-1];if(!text)return null;
 const digest=sha(text),history=run.voice_tuning||[],prior=history.filter(r=>r.fragment_sha256===digest),brand=/Shin\s*Su/i.test(text);
 const referenced=history.some(r=>r.params?.reference_id&&(r.fragment_sha256===digest||r.original_fragment_sha256===digest));
 if(history.length>=8||history.some(r=>r.params?.brand_spelling==='vietnamese'&&r.fragment_sha256===digest)||(!brand&&prior.length>=2))return null;
 if(brand&&referenced)return {sentence:index,fragment_sha256:digest,fragment:text,round:4,params:{toc_do:[5.3,4.7],nguong:.02,seed_moi_muc:3,brand_spelling:'vietnamese',seed_offset:4000},reason:String(error),original_script_unchanged:true,threshold_unchanged:.02};
 if(brand&&prior.length>=2){const canMerge=text.split(/\s+/).length<14&&parts[index]&&(text+' '+parts[index]).split(/\s+/).length<=45,fragment=canMerge?text+' '+parts[index]:text;return {sentence:index,fragment_sha256:sha(fragment),original_fragment_sha256:digest,fragment,merge_next:!!canMerge,round:3,params:{toc_do:[5,4.5],nguong:.02,seed_moi_muc:3,brand_spelling:'trained',reference_id:voiceCode(run.request?.voice),seed_offset:3000},reason:String(error),original_script_unchanged:true,threshold_unchanged:.02}}
 return {sentence:index,fragment_sha256:digest,fragment:text,round:prior.length+1,params:{toc_do:prior.length?[3.8,3.4]:[4.2,3.8],nguong:.02,seed_moi_muc:3,brand_pause:brand,seed_offset:1000*(prior.length+1),...(prior.length?{guidance_scale:3.5}:{})},reason:String(error),original_script_unchanged:true,threshold_unchanged:.02};
}
