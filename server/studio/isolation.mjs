import {cli,cliEnv,modelArgs} from '../models.mjs'
import {dirname,join} from 'node:path'
import {realpath} from 'node:fs/promises'
import {disableFeature} from '../codex-bin.mjs'
import {assets,prefixes,python,toolEnv} from './tools.mjs'
const q=JSON.stringify
const override=(key,value)=>['-c',key+'='+value]
const table=obj=>'{'+Object.entries(obj).map(([k,v])=>q(k)+'='+q(v)).join(',')+'}'
const viewer=join(import.meta.dirname,'media-view.mjs')
const blocked=['apps','multi_agent','plugins','hooks','computer_use','browser_use','image_generation','in_app_browser','shell_snapshot','skill_mcp_dependency_install','in_app_local_automation','workspace_dependencies']
export async function profile(dir,readOnly=false){
 const paths=[...prefixes.flatMap(prefix=>['Cellar','opt','lib','bin','etc/fonts','share/fontconfig'].map(path=>join(prefix,path))),
  join(dir,'source')]
 let realPython
 if(readOnly)paths.push(viewer,process.execPath)
 else{
  realPython=await realpath(python).catch(()=>null)
  if(realPython)paths.push(dirname(dirname(realPython)))
  paths.push(dirname(dirname(python)),...Object.values(assets))
 }
 const roots={':minimal':'read',':workspace_roots':readOnly?'read':'write',...Object.fromEntries(paths.map(p=>[p,'read']))}
 const flags=[...override('permissions.film.filesystem',table(roots)),...override('permissions.film.network.enabled','false')]
 const work=join(dir,'artist')
 const env={...toolEnv,HOME:work,TMPDIR:work,PATH:dirname(realPython||python)+':'+toolEnv.PATH,
  PYTHONPATH:join(dirname(dirname(python)),'lib/python3.12/site-packages'),
  PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'2',...assets}
 return {flags,env,work}
}
export async function editorConfig(dir,model){
 const {work,flags,env}=await profile(dir),ro=await profile(dir,true)
 const args=['sandbox','-P','film',...ro.flags,'--',process.execPath,'--openssl-config=/dev/null',viewer]
 const mcp='{command='+q(cli)+',args='+q(args)+',cwd='+q(work)+',env='+table({HOME:join(dir,'source'),CODEX_HOME:join(dir,'source'),LANG:'en_US.UTF-8',PATH:cliEnv.PATH,SSM_VIEWER_PATH:toolEnv.PATH})+',enabled_tools=["inspect_video"],tools={inspect_video={approval_mode="approve"}},tool_timeout_sec=180,startup_timeout_sec=15}'
 return {cwd:work,env:cliEnv,args:['exec','--ephemeral','--ignore-user-config','--skip-git-repo-check','--json',...override('default_permissions','"film"'),...flags,
  ...override('approval_policy','"never"'),...override('web_search','"disabled"'),...override('project_doc_max_bytes','0'),
  ...override('shell_environment_policy.inherit','"none"'),...override('shell_environment_policy.set',table(env)),...override('allow_login_shell','false'),
  ...override('mcp_servers.footage',mcp),...blocked.flatMap(disableFeature),...modelArgs(model),'-']}
}
