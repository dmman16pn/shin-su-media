import {book,first,check,rows,audit,text} from '../db.mjs'
export const rulesFor=async(owner,scope)=>rows("SELECT id,rule,updated FROM lessons WHERE owner=$1 AND enabled AND starts_with(norm,chr(10)||'local:'||$2||':') ORDER BY updated DESC",[owner,scope])
export async function remember(c,owner,scope,source,instruction,identity){
 const rule=text(instruction,320)
 await c.query('SELECT id FROM members WHERE id=$1 FOR UPDATE',[owner])
 const previous=await book(owner,c)
 const norm='\nlocal:'+scope+':'+identity
 const old=await first('SELECT id FROM lessons WHERE owner=$1 AND norm=$2',[owner,norm],c)
 check(old||previous.length<40,409,'Sổ đã đủ 40 bài. Hãy gộp bài cũ.')
 await c.query('INSERT INTO lesson_backups(owner,previous) VALUES($1,$2) ON CONFLICT(owner) DO UPDATE SET previous=excluded.previous,created=now()',[owner,JSON.stringify(previous)])
 const item=await first('INSERT INTO lessons(owner,norm,rule) VALUES($1,$2,$3) ON CONFLICT(owner,norm) DO UPDATE SET rule=excluded.rule,enabled=true,updated=now() RETURNING id',[owner,norm,rule],c)
 await audit(c,owner,source,'learn-media',item.id)
 await c.query('UPDATE members SET learned=now() WHERE id=$1',[owner])
 return item
}
