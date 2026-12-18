import {homedir} from 'node:os'
import {existsSync} from 'node:fs'
import {check} from '../db.mjs'
import {join} from 'node:path'

// Media tools use a fixed search path, separate from the operator's Codex login.
export const prefixes=process.arch==='arm64'?['/opt/homebrew','/usr/local']:['/usr/local','/opt/homebrew']
export const toolEnv={LANG:'en_US.UTF-8',PATH:[...prefixes.flatMap(p=>[p+'/opt/ffmpeg-full/bin',p+'/bin']),'/usr/bin','/bin','/usr/sbin','/sbin'].join(':')}
const local=process.env.SSM_LOCAL==='1'||!!process.env.SSM_DATA_DIR
const storage=process.env.SSM_DATA_DIR||join(homedir(),'Library','Application Support','Shin Su Media Local')
const folder=join(storage,'film-tools')
const automation=join(import.meta.dirname,'../../automation')
const beauty=join(automation,'tools/lam-dep')
const models=local?join(folder,'models'):join(homedir(),'.cache/whisper')
export const python=join(local?join(folder,'venv'):join(beauty,'.venv'),'bin/python')
export const assets={
 WHISPER_MODEL:join(models,'ggml-large-v3-turbo-q5_0.bin'),
 WHISPER_VAD:join(models,'ggml-silero-v5.1.2.bin'),
 FACE_MODEL:join(local?models:join(beauty,'models'),'face_landmarker.task'),
 FONTS:local?join(folder,'fonts'):join(automation,'assets/fonts')
}
export function requireVideoTools(){
 if(!local)return
 const files=[python,assets.FACE_MODEL,assets.WHISPER_MODEL,assets.WHISPER_VAD,
  join(assets.FONTS,'BeVietnamPro-Black.ttf'),join(assets.FONTS,'BeVietnamPro-Bold.ttf')]
 const binaries=['ffmpeg','ffprobe','whisper-cli']
 check(files.every(file=>existsSync(file))&&binaries.every(name=>toolEnv.PATH.split(':').some(dir=>existsSync(join(dir,name)))),
  422,'Máy chủ chưa có đủ công cụ dựng. Chạy npm run video trong thư mục Shin Su Media rồi thử lại.')
}
