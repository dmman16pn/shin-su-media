import {readFile} from 'node:fs/promises'
import {check,digest,text} from '../db.mjs'
import {assembleMaster} from '../../shared/master.mjs'
const doc=name=>readFile(new URL('./prompts/'+name+'.txt',import.meta.url),'utf8')
// Preserve the two 4.1 prompts byte for byte. Only the shared ending is new.
export async function factoryMaster(){
 const [master,beautyText,editing,common]=await Promise.all(['master','beauty','edit','sharpness'].map(doc))
 const start=editing.indexOf('GIAI ĐOẠN 4')
 const extra=beautyText.indexOf('NÂNG CẤP CHÂN DUNG SHIN SU MEDIA')
 check(start>0&&extra>0,500,'Thiếu hướng dẫn dựng.')
 const original=master.replaceAll('3/5','4/5')+'\n'+beautyText.substring(extra)
 const saved=editing.substring(0,start)+beautyText+'\n'+editing.substring(start)
 return {version:1,parts:{original,saved,common}}
}
export async function editRequest({reference=false,dna=null,brief='',note='',beauty=4,protect=false,lessons=[],preset}){
 check(Boolean(reference)!==Boolean(dna),400,'Chọn video mẫu hoặc DNA đã lưu.')
 check([0,3,4,5].includes(beauty),400,'Mức làm đẹp chưa hợp lệ.')
 const custom=text(brief,65536,0)
 check(Buffer.byteLength(custom)<=65536,413,'Master prompt tối đa 64 KB.')
 const defaults=custom?null:preset??await factoryMaster()
 const request=custom||assembleMaster(defaults.parts,reference?'original':'saved')
 const settings=protect?'Giữ nguyên gương mặt và màu sản phẩm. Tắt làm đẹp và chỉnh màu.':beauty===0?'Tắt làm đẹp.':(custom&&beauty===4?'Dùng mức làm đẹp ghi trong prompt riêng nếu có.':'Mức làm đẹp do người dùng chọn là '+beauty+'/5.')
 const rules=lessons.filter(l=>l.enabled).map(({id,rule})=>({id,rule}))
 return {request,settings,note:text(note,1200,0),rules,reference:reference?'MAU':null,source:'GOC',dna:dna||null,
  evidence:{prompt:custom?'personal':'default',promptSha256:digest(request),promptBytes:Buffer.byteLength(request),
    ...(defaults?{promptVersion:defaults.version}:{}),sampleMode:reference?'original':'saved',applied:rules.map(l=>l.id)}}
}
