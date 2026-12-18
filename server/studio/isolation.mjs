import {cli,cliEnv,modelArgs} from '../models.mjs'
import {dirname,join} from 'node:path'
import {realpath} from 'node:fs/promises'
import {homedir} from 'node:os'
import {python} from './planner.mjs'
const q=JSON.stringify
const override=(key,value)=>['-c',key+'='+value]
const table=obj=>'{'+Object.entries(obj).map(([k,v])=>q(k)+'='+q(v)).join(',')+'}'
const viewer=join(import.meta.dirname,'media-view.mjs')
const blocked=['apps','multi_agent','plugins','hooks','computer_use','browser_use','image_generation','in_app_browser','shell_snapshot','skill_mcp_dependency_install','in_app_local_automation','workspace_dependencies']
export async function profile(dir,readOnly=false){
 const realPython=await realpath(python), envDir=dirname(dirname(python))
 const paths=['/opt/homebrew/Cellar','/opt/homebrew/opt','/opt/homebrew/lib','/opt/homebrew/bin','/opt/homebrew/etc/fonts','/opt/homebrew/share/fontconfig',
  join(dir,'source'),...(readOnly?[viewer]:[dirname(dirname(realPython)),envDir,join(homedir(),'.cache/whisper/ggml-large-v3-turbo-q5_0.bin'),join(homedir(),'.cache/whisper/ggml-silero-v5.1.2.bin'),join(homedir(),'apps/shin-su-media/automation/tools/lam-dep/models'),join(homedir(),'apps/shin-su-media/automation/assets/fonts')])]
 const roots={':minimal':'read',':workspace_roots':readOnly?'read':'write',...Object.fromEntries(paths.map(p=>[p,'read']))}
 const flags=[...override('permissions.film.filesystem',table(roots)),...override('permissions.film.network.enabled','false')]
 const work=join(dir,'artist')
 const env={HOME:work,TMPDIR:work,LANG:'en_US.UTF-8',PATH:dirname(realPython)+':/opt/homebrew/opt/ffmpeg-full/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin',
  PYTHONPATH:join(envDir,'lib/python3.12/site-packages'),PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'2',
  WHISPER_MODEL:join(homedir(),'.cache/whisper/ggml-large-v3-turbo-q5_0.bin'),WHISPER_VAD:join(homedir(),'.cache/whisper/ggml-silero-v5.1.2.bin'),
  FACE_MODEL:join(homedir(),'apps/shin-su-media/automation/tools/lam-dep/models/face_landmarker.task'),FONTS:join(homedir(),'apps/shin-su-media/automation/assets/fonts')}
 return {flags,env,work}
}
export async function editorConfig(dir,model){
 const {work,flags,env}=await profile(dir),ro=await profile(dir,true)
 const args=['sandbox','-P','film',...ro.flags,'--',process.execPath,'--openssl-config=/dev/null',viewer]
 const mcp='{command='+q(cli)+',args='+q(args)+',cwd='+q(work)+',env='+table({HOME:join(dir,'source'),CODEX_HOME:join(dir,'source'),LANG:'en_US.UTF-8',PATH:cliEnv.PATH})+',enabled_tools=["inspect_video"],tools={inspect_video={approval_mode="approve"}},tool_timeout_sec=180,startup_timeout_sec=15}'
 return {cwd:work,env:cliEnv,args:['exec','--ephemeral','--ignore-user-config','--skip-git-repo-check','--json',...override('default_permissions','"film"'),...flags,
  ...override('approval_policy','"never"'),...override('web_search','"disabled"'),...override('project_doc_max_bytes','0'),
  ...override('shell_environment_policy.inherit','"none"'),...override('shell_environment_policy.set',table(env)),...override('allow_login_shell','false'),
  ...override('mcp_servers.footage',mcp),...blocked.flatMap(name=>['--disable',name]),...modelArgs(model),'-']}
}
