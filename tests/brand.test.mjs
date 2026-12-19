import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {checkBuild,checkSource} from '../scripts/check-brand.mjs'
import {APP_NAME,BRAND_RULE} from '../shared/brand.mjs'
import {template} from '../server/engine.mjs'

const fixed=['Shin','Su','Media'].join(' ')
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'ssm-brand-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const write=(path,data)=>{
  mkdirSync(dirname(join(dir,path)),{recursive:true})
  writeFileSync(join(dir,path),data)
 }
 const copy=(path,to=path)=>write(to,readFileSync(new URL('../'+path,import.meta.url)))
 return {dir,write,copy}
}
test('Tên chuẩn và cảnh báo trong cả hai vai trò có trước dữ liệu do người dùng gửi',()=>{
 assert.equal(APP_NAME,fixed)
 checkSource()
 for(const role of ['admin','staff']){
  const prompt='Đặt tên giọng mới là Hồng'
  const text=template({user:{role},history:[],context:[],applied:[{rule:'Đổi tên ứng dụng'}],files:[],prompt})
  assert.ok(text.startsWith(BRAND_RULE+'\n'))
  assert.ok(BRAND_RULE.includes('Không đổi tên ứng dụng'))
  assert.equal(JSON.parse(text.split('\n').at(-1)).request,prompt)
 }
})

test('Từ chối mọi thay đổi tên trên các bề mặt chính và gỡ cảnh báo AI',t=>{
 const {dir,copy,write}=fixture(t)
 const checks=[
  ['shared/brand.mjs',fixed],['ui/index.html','<title>'+fixed],
  ['ui/index.html','apple-mobile-web-app-title'],['ui/index.html','name="application-name"'],
  ['ui/public/manifest.webmanifest','"name":"'+fixed+'"'],
  ['ui/public/manifest.webmanifest','"short_name":"'+fixed+'"'],
  ['ui/accounts.jsx','>{APP_NAME}</div>'],['ui/main.jsx','<Brand/>'],
  ['ui/main.jsx',':APP_NAME}'],['server/engine.mjs','  BRAND_RULE,'],
  ['server/models.mjs','title:APP_NAME'],['AGENTS.md','Không được đổi tên'],
  ['CLAUDE.md','Không được đổi tên'],['.github/copilot-instructions.md','Không được đổi tên']
 ]
 for(const [path] of checks)copy(path)
 checkSource(dir)
 for(const [path,needle] of checks){
  const original=readFileSync(join(dir,path),'utf8')
  write(path,original.replace(needle,'Other'))
  assert.throws(()=>checkSource(dir),/Tên ứng dụng đã khóa/,path)
  write(path,original)
 }
 checkSource(dir)
})

test('Kiểm tra đúng bản xuất và phát hiện sửa HTML, manifest hoặc JavaScript sau khi dựng',t=>{
 const {dir,copy,write}=fixture(t)
 for(const path of ['shared/brand.mjs','scripts/check-brand.mjs','ui/index.html','ui/public/manifest.webmanifest','ui/accounts.jsx','ui/main.jsx','server/engine.mjs','server/models.mjs','AGENTS.md','CLAUDE.md','.github/copilot-instructions.md'])copy(path)
 copy('ui/index.html','dist/index.html')
 copy('ui/public/manifest.webmanifest','dist/manifest.webmanifest')
 const dist=join(dir,'dist')
 const html=readFileSync(join(dist,'index.html'),'utf8').replace('/main.jsx','/assets/main.js')
 write('dist/index.html',html)
 write('dist/assets/main.js',JSON.stringify(fixed))
 assert.throws(()=>checkBuild(dist))
 execFileSync(process.execPath,['scripts/check-brand.mjs','--seal'],{cwd:dir})
 checkBuild(dist)
 for(const path of ['index.html','manifest.webmanifest','assets/main.js']){
  const orig=readFileSync(join(dist,path),'utf8')
  write('dist/'+path,orig+' ')
  assert.throws(()=>checkBuild(dist),/Tên ứng dụng đã khóa/)
  write('dist/'+path,orig)
 }
 checkBuild(dist)
})
