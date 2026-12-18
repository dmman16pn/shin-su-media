import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
// Atomic hard-link claim: waiters never observe a half-written lock record.
export async function withResource(root,name,{cancelled=()=>false,onWait=()=>{},identity=''},fn){
 if(!/^[a-z-]+$/.test(name))throw Error('Tên tài nguyên không hợp lệ');
 fs.mkdirSync(root,{recursive:true,mode:0o700});const file=path.join(root,name+'.lock'),token=randomUUID(),temp=file+'.'+token;let waited=false,held=false;
 fs.writeFileSync(temp,JSON.stringify({pid:process.pid,token,identity,at:new Date().toISOString()}),{flag:'wx',mode:0o600});
 try{
  while(true){if(cancelled())throw Error('Đã hủy');try{fs.linkSync(temp,file);held=true;break}catch(e){if(e.code!=='EEXIST')throw e;let old;try{old=JSON.parse(fs.readFileSync(file));}catch(e){if(e.code==='ENOENT')continue;throw Error('Khóa tài nguyên không đọc được; cần kiểm tra '+name)}let live=true;try{process.kill(old.pid,0)}catch(e){if(e.code==='ESRCH')live=false}if(!live){try{if(JSON.parse(fs.readFileSync(file)).token===old.token)fs.unlinkSync(file)}catch{}continue}if(!waited){waited=true;onWait()}await new Promise(r=>setTimeout(r,300));}}
  if(cancelled())throw Error('Đã hủy');return await fn();
 }finally{if(held)try{if(JSON.parse(fs.readFileSync(file)).token===token)fs.unlinkSync(file)}catch{}fs.rmSync(temp,{force:true})}
}
