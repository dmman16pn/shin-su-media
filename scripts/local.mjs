import {spawn,spawnSync} from 'node:child_process'
import {randomBytes,randomUUID} from 'node:crypto'
import {existsSync as has,readFileSync,writeFileSync,mkdirSync,lstatSync,realpathSync,appendFileSync,openSync,closeSync,rmSync,unlinkSync,readdirSync} from 'node:fs'
import {isAbsolute,join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {createServer} from 'node:net'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {checkSource,checkBuild} from './check-brand.mjs'
import {startRun} from './local-log.mjs'
import {cli,cliEnv} from '../server/codex-bin.mjs'

process.umask(0o077)
const action=process.argv[2],root=fileURLToPath(new URL('../',import.meta.url))
const dir=process.env.SSM_DATA_DIR,pgBin=process.env.SSM_PG_BIN
const read=p=>readFileSync(p,'utf8').trim()
const put=(p,text)=>writeFileSync(p,text+'\n',{mode:0o600})
function requireOK(ok,message){if(!ok)throw Error(message)}
function run(command,args,options={}){
 const result=spawnSync(command,args,{encoding:'utf8',stdio:'inherit',...options})
 if(result.status!==0)throw Error('Lỗi '+command+' ('+(result.error?.code||result.status||result.signal)+').')
 return result.stdout?.trim()
}
const output=(cmd,args,opts={})=>run(cmd,args,{stdio:['ignore','pipe','inherit'],...opts})
const git=(...args)=>output('git',args)
function rejectLinks(path){
 const info=lstatSync(path,{throwIfNoEntry:false})
 requireOK(!info?.isSymbolicLink(),'Không dùng liên kết thay cho '+path+'.')
}
function alive(pid){
 if(!Number.isSafeInteger(pid)||pid<2)return false
 try{process.kill(pid,0);return true}catch(err){return err.code!=='ESRCH'}
}
function lockFile(path){
 if(has(path)){
  const prior=Number(read(path))
  requireOK(prior&&!alive(prior),'Một lệnh quản lý khác đang chạy.')
  unlinkSync(path)
 }
 writeFileSync(path,String(process.pid),{flag:'wx'})
 process.on('exit',()=>{if(has(path)&&read(path)===String(process.pid))unlinkSync(path)})
}

async function main(){
 requireOK(process.env.SSM_LOCAL==='1'&&isAbsolute(dir)&&isAbsolute(pgBin)&&process.getuid()!==0,'Chạy bash scripts/local.sh bằng tài khoản thường.')
 requireOK(!/[\r\n,]/.test(dir)&&Buffer.byteLength(join(dir,'pg','.s.PGSQL.5432'))<103,'Chọn SSM_DATA_DIR ngắn hơn, không có dấu phẩy hoặc xuống dòng.')
 const config=join(dir,'installation.json'),pgdir=join(dir,'pg'),setupFile=join(dir,'setup.token'),pidFile=join(dir,'server.pid')
 for(const path of ['dist','node_modules','.local-build',dir,config,pgdir,setupFile,pidFile])rejectLinks(path)
 const fresh=!has(config)
 const built=join(root,'.local-build')
 requireOK(has(built)?!fresh:action==='setup'&&!has('dist')&&!has('node_modules'),'Cần thư mục mã nguồn mới hoặc đúng SSM_DATA_DIR của bản cài trước. Không ghi đè dữ liệu.')
 if(fresh){
  requireOK(action==='setup','Chưa cài. Hãy chạy bash scripts/local.sh setup.')
  mkdirSync(dir,{recursive:true,mode:0o700})
  requireOK(readdirSync(dir).length===0,'Thư mục dữ liệu không trống. Hãy đặt SSM_DATA_DIR trỏ đến một thư mục mới.')
 }
 const st=lstatSync(dir)
 requireOK(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077)&&realpathSync(dir)!==realpathSync(homedir())&&realpathSync(dir)!==realpathSync(root)&&!realpathSync(dir).startsWith(realpathSync(root)+'/')&&!realpathSync(root).startsWith(realpathSync(dir)+'/'),'Chọn thư mục riêng ngoài mã nguồn, thuộc người dùng hiện tại và có quyền 700.')
 lockFile(join(dir,'local.lock'))
 const saved=fresh?{id:randomUUID(),port:4511}:JSON.parse(read(config))
 requireOK(/^[0-9a-f-]{36}$/.test(saved.id),'Sai định dạng installation.json.')
 process.env.SSM_PORT=String(process.env.SSM_PORT||saved.port)
 const {installation}=await import('../server/local.mjs')
 const {port,host}=installation,url='http://'+host
 if(has(built))requireOK(read(built)===saved.id,'Thư mục mã nguồn đang thuộc một bản cài khác.')
 if(fresh)put(config,JSON.stringify({...saved,port}))
 if(!has(built))writeFileSync(built,saved.id+'\n',{flag:'wx'})
 const marker='--ssm-instance='+saved.id
 const result=startRun(dir,action,port)
 const pgEnv={HOME:homedir(),PATH:process.env.PATH,LANG:'C',LC_ALL:'C'}
 const pg=(tool,args)=>output(join(pgBin,tool),args,{env:pgEnv,timeout:120000})
 const ctl=(...args)=>pg('pg_ctl',['-D',pgdir,...args])
 function isPG(){
  if(!has(join(pgdir,'PG_VERSION')))return false
  requireOK(lstatSync(pgdir).isDirectory()&&read(join(pgdir,'PG_VERSION'))==='16','Chỉ mở được kho PostgreSQL 16 riêng.')
  const status=spawnSync(join(pgBin,'pg_ctl'),['-D',pgdir,'status'],{env:pgEnv,stdio:'ignore'}).status
  requireOK(status===0||status===3,'Không xác định được trạng thái PostgreSQL.')
  return status===0
 }
 function postgres(){
  result.check('database')
  requireOK(/PostgreSQL\) 16\./.test(pg('pg_ctl',['--version'])),'Cần PostgreSQL 16.')
  if(!has(join(pgdir,'PG_VERSION'))){
   requireOK(action==='setup'&&!has(pgdir),'Chưa có kho dữ liệu hợp lệ. Không ghi đè kho cũ.')
   pg('initdb',['-D',pgdir,'-U','ssm_owner','--auth-local=trust','--auth-host=reject','--locale=C','--encoding=UTF8'])
   appendFileSync(join(pgdir,'postgresql.conf'),"\nlisten_addresses = ''\nunix_socket_directories = '.'\nunix_socket_permissions = 0700\nport = 5432\n")
  }
  if(!isPG())ctl('-l',join(dir,'postgres.log'),'-o',"-c listen_addresses='' -c unix_socket_directories=. -c unix_socket_permissions=0700 -p 5432",'-w','-t','45','start')
  const asOwner=['-h',pgdir,'-p','5432','-U','ssm_owner']
  const sql=q=>pg('psql',[...asOwner,'-d','postgres','-XAt','-v','ON_ERROR_STOP=1','-c',q])
  requireOK(realpathSync(sql('SHOW data_directory'))===realpathSync(pgdir)&&sql('SHOW listen_addresses')==='','PostgreSQL sai thư mục hoặc không phải bản riêng.')
  if(action==='setup'){
   if(!sql("SELECT 1 FROM pg_roles WHERE rolname='ssm_app'"))pg('createuser',[...asOwner,'--no-createdb','--no-createrole','--no-superuser','ssm_app'])
   if(!sql("SELECT 1 FROM pg_database WHERE datname='ssm_local'"))pg('createdb',[...asOwner,'-O','ssm_app','ssm_local'])
  }
 }
 function getServer(){
  const pid=has(pidFile)?Number(read(pidFile)):0
  if(!alive(pid))return 0
  const command=output('ps',['-p',String(pid),'-o','command='])
  requireOK(command.endsWith(' '+marker)&&command.includes('server/main.mjs'),'Tiến trình không thuộc bản cài này. Hãy kiểm tra server.pid.')
  return pid
 }
 async function health(pid){
  try{
   const response=await fetch(url+'/healthz',{signal:AbortSignal.timeout(2000),redirect:'error'})
   const data=await response.json()
   return response.ok&&data.app==='shin-su-media'&&data.ok&&data.local&&data.pid===pid
  }catch{return false}
 }
 async function stopServer(pid){
  if(!pid)return
  requireOK(pid===getServer(),'Máy chủ vừa thay đổi. Hãy thử lại.')
  const busy=pg('psql',['-h',pgdir,'-p','5432','-U','ssm_app','-d','ssm_local','-XAt','-c',"SELECT 1 FROM turns WHERE status='running' UNION SELECT 1 FROM studio_jobs WHERE status='running'"])
  requireOK(!busy,'Còn tác vụ đang chạy. Hãy đợi hoàn tất hoặc dừng tác vụ trong ứng dụng.')
  process.kill(pid,'SIGTERM')
  for(let i=0;i<75&&alive(pid);i++)await wait(200)
  requireOK(!alive(pid),'Máy chủ đang dừng. Hãy kiểm tra lại trước khi tiếp tục.')
  unlinkSync(pidFile)
 }
 let db,ok=false,stopPG=false
 try{
  let pid=getServer()
  if(action==='stop'||action==='uninstall'){
   result.check('server')
   await stopServer(pid)
   stopPG=true
   if(action==='uninstall'){
    for(const sub of ['dist','node_modules'])rmSync(join(root,sub),{recursive:true,force:true})
    unlinkSync(join(root,'.local-build'))
    console.log('Đã gỡ bản chạy. Giữ mã nguồn và dữ liệu tại',dir)
   }
   ok=true;return
  }
  if(action==='update'){
   result.check('update')
   requireOK(git('branch','--show-current')==='main'&&!git('status','--porcelain'),'Cần nhánh main sạch. Giữ nguyên thay đổi chưa lưu.')
   requireOK(/^(?:git@github\.com:|https:\/\/github\.com\/)dmman16pn\/shin-su-media(?:\.git)?$/.test(git('remote','get-url','origin')),'Kiểm tra nguồn GitHub trước khi cập nhật.')
   run('git',['fetch','origin','main'])
   git('merge-base','--is-ancestor','HEAD','FETCH_HEAD')
   if(git('rev-parse','HEAD')!==git('rev-parse','FETCH_HEAD')){
    postgres()
    result.check('update')
    await stopServer(pid)
    const backup=join(dir,'before-'+Date.now()+'.dump')
    pg('pg_dump',['-h',pgdir,'-p','5432','-U','ssm_app','-Fc','-f',backup,'ssm_local'])
    pg('pg_restore',['--list',backup])
    run('git',['merge','--ff-only','FETCH_HEAD'])
    console.log('Bản sao PostgreSQL',backup)
    ok=true
    process.exitCode=42
    return
   }
   console.log('Đã ở bản mới nhất.')
  }
  result.check('brand')
  checkSource()
  if(pid)requireOK(port===saved.port,'Dừng bản đang chạy bằng stop trước khi đổi cổng.')
  if(!pid&&['start','setup','update'].includes(action)){
   result.check('port')
   const server=createServer()
   await new Promise((resolve,reject)=>server.once('error',()=>reject(Error('Cổng bận. Đặt SSM_PORT khác rồi thử lại.'))).listen(port,'127.0.0.1',()=>server.close(resolve)))
  }
  if(!pid&&action==='setup'){
   result.check('packages')
   run('npm',['ci','--include=dev','--no-fund','--no-audit'])
   result.check('build')
   run('npm',['run','build'])
  }
  requireOK(has(join(root,'dist/index.html'))&&has(join(root,'node_modules/pg')),'Thiếu bản dựng. Hãy chạy setup.')
  postgres()
  db=await import('../server/db.mjs')
  if(!pid)await db.schema()
  await result.load(db)
  result.check('brand')
  checkBuild()
  if(action==='video'){
   result.check('video')
   run('bash',['scripts/setup-video.sh'])
   run('bash',['scripts/setup-video.sh','--check'])
   run('bash',['scripts/setup-voice.sh'])
   ok=true;return
  }
  result.check('codex')
  const codex=args=>spawnSync(cli,args,{env:cliEnv,cwd:homedir(),stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:15000})
  requireOK(codex(['--version']).status===0,'Thiếu Codex CLI. Cài Codex hoặc đặt SSM_CODEX_BIN.')
  requireOK(codex(['login','status']).status===0,'Hãy đăng nhập Codex bằng tài khoản của máy này (codex login), sau đó chạy lại.')
  requireOK(codex(['exec','--help']).stdout?.includes('--ignore-user-config')&&codex(['sandbox','--help']).stdout?.includes('-P,'),'CLI chưa có cấu hình cách ly cần thiết. Cập nhật Codex.')
  const {discover}=await import('../server/models.mjs')
  const models=await discover()
  console.log('Codex sẵn sàng ·',models.length,'model ·',models.find(m=>m.isDefault)?.name||'mặc định theo Codex')
  result.check('server')
  if(action==='doctor'){
   result.check('video')
   const optional=spawnSync('bash',['scripts/setup-video.sh','--check'],{stdio:'ignore'})
   const clone=spawnSync('bash',['scripts/setup-voice.sh','--check'],{stdio:'ignore'})
   console.log('Giọng riêng và Drive',clone.status===0?'đã sẵn sàng':'chưa đủ · chạy bash scripts/local.sh video')
   console.log('Công cụ dựng video',optional.status===0?'đã sẵn sàng':'chưa đủ · chạy bash scripts/local.sh video')
   result.check('server')
   requireOK(pid&&await health(pid),'Máy chủ chưa sẵn sàng. Chạy bash scripts/local.sh start.')
   console.log('PostgreSQL riêng và máy chủ hoạt động tại',url)
   ok=true;return
  }
  if(!pid){
   put(config,JSON.stringify({...saved,port}))
   const fd=openSync(join(dir,'server.log'),'a',0o600)
   const child=spawn(process.execPath,[join(root,'server/main.mjs'),marker],{detached:true,stdio:['ignore',fd,fd]})
   closeSync(fd);child.unref()
   pid=child.pid
   put(pidFile,String(pid))
   for(let i=0;i<100&&alive(pid);i++){
    if(await health(pid))break
    await wait(200)
   }
  }
  requireOK(pid&&await health(pid),'Không mở được máy chủ. Xem server.log trong thư mục dữ liệu.')
  const firstAdmin=!(await db.first("SELECT 1 FROM members WHERE role='admin'"))
  if(firstAdmin&&!has(setupFile))writeFileSync(setupFile,randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'})
  console.log('Shin Su Media ·',url,firstAdmin&&process.env.SSM_NO_OPEN!=='1'?'· Tạo quản trị viên tại cửa sổ vừa mở':'')
  if(process.env.SSM_NO_OPEN!=='1'){
   const opened=spawnSync('/usr/bin/open',[url+'/'+(firstAdmin?'#setup='+read(setupFile):'')],{stdio:'ignore'})
   requireOK(opened.status===0,'Không mở được trình duyệt. Chạy lại start trong phiên macOS có màn hình.')
  }
  ok=true
 }finally{
  try{await result.finish(ok)}finally{
   await db?.pool.end()
   if(stopPG&&isPG())ctl('-m','fast','-w','stop')
  }
 }
}
main().catch(err=>{console.error('Shin Su Media ·',err.message);process.exitCode=1})
