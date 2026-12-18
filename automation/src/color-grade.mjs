// Pure shared transfer math: SVG sRGB and FFmpeg RGB LUT use the same curve.
export const active = s => !!(s?.enabled && !s.baked && s.mode !== 'off' && s.strength > 0);
export function parameters(s) { const a=Math.max(0,Math.min(1,Number(s?.strength)||0)),f=s?.filter||{};return {tone_version:s?.tone_version===2?2:1,b:1+(Number(f.brightness??1)-1)*a,c:1+(Number(f.contrast??1)-1)*a,s:1+(Number(f.saturation??1)-1)*a}; }
// Soft shoulder protects white products; endpoint 0.99 avoids channel clipping.
export function tone(x,p){let y=(x*p.b-.5)*p.c+.5;const start=p.tone_version===2?.97:.9,span=p.tone_version===2?.025:.09;return Math.max(0,y>start?start+span*(1-Math.exp(-(y-start)/span)):y);}
export function table(s){const p=parameters(s);return Array.from({length:256},(_,i)=>tone(i/255,p));}
export function cssGrade(s){return active(s)?`url(#${s.filter_id||'vk-global-color'})`:undefined;}
