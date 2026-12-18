// Editor preview and server must concatenate exactly the same text.
export const masterKeys=['common','original','saved']
export const maxDefaultBytes=96*1024
export function assembleMaster(parts,mode){
 if(!['original','saved'].includes(mode))throw Error('Chọn lại chế độ dựng.')
 return parts[mode]+'\n'+parts.common
}
