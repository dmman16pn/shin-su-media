import fs from 'node:fs';import path from 'node:path';
// The montage is silent when narration is a separate stem. Measure that real stem.
export function gateAudioSource(dir,recipe){
 if(recipe.style?.original_audio_mode&&recipe.style?.original_audio_file==='original-audio.m4a'){if(!fs.existsSync(path.join(dir,'original-audio.m4a')))throw Error('Thiếu luồng âm thanh gốc để đo trước dựng');return 'original-audio.m4a'}
 if(recipe.style?.narration_mode==='tts'&&recipe.layers?.some(l=>l.enabled!==false&&l.type==='audio'&&l.src==='voice.wav')){if(!fs.existsSync(path.join(dir,'voice.wav')))throw Error('Thiếu luồng giọng đọc để đo trước dựng');return 'voice.wav'}
 return fs.existsSync(path.join(dir,'voice.m4a'))?'voice.m4a':'main.mp4';
}
