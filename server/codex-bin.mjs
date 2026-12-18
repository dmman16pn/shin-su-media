// Keep login with the account running this installation. Never pass arbitrary
// process.env, database credentials or API keys through to Codex or its tools.
import {accessSync,constants,statSync} from 'node:fs'
import {delimiter,dirname,isAbsolute,join} from 'node:path'
import {homedir} from 'node:os'

const absolute=path=>(path||'').split(delimiter).filter(p=>isAbsolute(p))
const executable=file=>{
 try{accessSync(file,constants.X_OK);return statSync(file).isFile()}catch{return false}
}
const bundles=[
 'ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
 'Codex.app/Contents/Resources/codex'
]
const base=['/usr/bin','/bin','/usr/sbin','/sbin','/opt/homebrew/bin','/usr/local/bin']
const searchPath=env=>[...new Set([...absolute(env.PATH),dirname(process.execPath),...base])]
export function resolveCodex(env=process.env,available=executable){
 if(env.SSM_CODEX_BIN){
  if(!isAbsolute(env.SSM_CODEX_BIN))throw Error('SSM_CODEX_BIN cần là đường dẫn tuyệt đối.')
  return env.SSM_CODEX_BIN // A broken override must fail, not switch to another installation.
 }
 const apps=['/Applications',join(homedir(),'Applications')]
 const candidates=[...apps.flatMap(dir=>bundles.map(path=>join(dir,path))),...searchPath(env).map(dir=>join(dir,'codex'))]
 return candidates.find(available)??'codex'
}
export const cli=resolveCodex()
export const cliEnv={HOME:homedir(),LANG:'en_US.UTF-8',PATH:searchPath(process.env).join(delimiter)}
if(process.env.CODEX_HOME&&isAbsolute(process.env.CODEX_HOME))cliEnv.CODEX_HOME=process.env.CODEX_HOME

// Older CLIs reject --disable for features not present yet. The same config
// values are safe to send to both generations. Keep --disable for required gates.
export const disableFeature=key=>['view_image','in_app_local_automation'].includes(key)
 ?['-c','features.'+key+'=false']:['--disable',key]
