import {readFileSync,writeFileSync} from 'node:fs'
import {APP_NAME,BRAND_RULE} from '../shared/brand.mjs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

const root=fileURLToPath(new URL('../',import.meta.url))
// Keep this independent of the display string so a global search/replace fails.
const expected=['Shin','Su','Media'].join(' ')
function requireBrand(ok,file){
 if(!ok)throw Error('Tên ứng dụng đã khóa ở “'+expected+'”. Kiểm tra '+file+' và dựng lại bằng npm run build. AI không được đổi tên hoặc bỏ kiểm tra này.')
}
function read(dir,file){
 try{return readFileSync(join(dir,file),'utf8')}catch{requireBrand(false,file)}
}
function checkMetadata(dir,manifest){
 const html=read(dir,'index.html')
 const titles=html.match(/<title\b[^>]*>[\s\S]*?<\/title>/gi)||[]
 requireBrand(titles.length===1&&titles[0]==='<title>'+expected+'</title>','index.html')
 for(const key of ['application-name','apple-mobile-web-app-title']){
  const tags=(html.match(/<meta\b[^>]*>/gi)||[]).filter(v=>v.includes('name="'+key+'"'))
  requireBrand(tags.length===1&&tags[0].includes('content="'+expected+'"'),key)
 }
 const links=(html.match(/<link\b[^>]*>/gi)||[]).filter(v=>v.includes('rel="manifest"'))
 requireBrand(links.length===1&&links[0].includes('href="/manifest.webmanifest"'),'manifest link')
 let data
 try{data=JSON.parse(read(dir,manifest))}catch{requireBrand(false,manifest)}
 requireBrand(data?.name===expected&&data.short_name===expected&&!data.name_localized&&!data.short_name_localized,manifest)
}
export function checkSource(dir=root){
 const code=read(dir,'shared/brand.mjs')
 requireBrand(APP_NAME===expected&&BRAND_RULE.includes(expected)&&code.includes("export const APP_NAME='"+expected+"'")&&code.includes('Không đổi tên ứng dụng'),'shared/brand.mjs')
 checkMetadata(join(dir,'ui'),'public/manifest.webmanifest')
 const accounts=read(dir,'ui/accounts.jsx'),main=read(dir,'ui/main.jsx')
 requireBrand(/className="brand">\s*<img\b[^>]*\/>\s*\{APP_NAME\}\s*<\/div>/.test(accounts)&&accounts.includes('<Brand/>')&&accounts.includes("'Dùng tài khoản '+APP_NAME+"),'ui/accounts.jsx')
 requireBrand((main.match(/<Brand\s*\/>/g)||[]).length>=3&&main.includes(':APP_NAME}'),'ui/main.jsx')
 requireBrand(/const body=\[\s*BRAND_RULE,/.test(read(dir,'server/engine.mjs')),'server/engine.mjs')
 requireBrand(read(dir,'server/models.mjs').includes('title:APP_NAME'),'server/models.mjs')
 for(const file of ['AGENTS.md','CLAUDE.md','.github/copilot-instructions.md']){
  requireBrand(read(dir,file).includes('Không được đổi tên ứng dụng “'+expected+'”'),file)
 }
}
// Record the exact files referenced by the generated page, not unrelated old assets.
function fingerprint(dir){
 checkMetadata(dir,'manifest.webmanifest')
 const html=read(dir,'index.html')
 const assets=[...html.matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.(?:js|css))"/g)].map(m=>m[1])
 const hash=createHash('sha256').update(html).update(read(dir,'manifest.webmanifest'))
 let named=false
 for(const file of assets){
  const text=read(dir,file)
  if(file.endsWith('.js')&&text.includes(expected))named=true
  hash.update(file).update(text)
 }
 requireBrand(named,'dist/assets')
 return hash.digest('hex')
}
export function checkBuild(dir=join(root,'dist')){
 requireBrand(fingerprint(dir)===read(dir,'.brand').trim(),'dist')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  checkSource()
  const dir=join(root,'dist')
  if(process.argv[2]==='--seal')writeFileSync(join(dir,'.brand'),fingerprint(dir)+'\n')
  if(process.argv[2]==='--seal'||process.argv[2]==='--dist')checkBuild(dir)
  console.log('Tên ứng dụng đã khóa • '+expected)
 }catch(err){console.error(err.message);process.exitCode=1}
}
