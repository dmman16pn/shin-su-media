import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {localConfig} from '../server/local.mjs'
import {startRun} from '../scripts/local-log.mjs'

test('Không kết nối nhầm PostgreSQL hay cổng vận hành khi thiếu cấu hình',()=>{
 const example={SSM_LOCAL:'1',SSM_DATA_DIR:'/private/new install',SSM_PORT:'4511'}
 assert.equal(localConfig({}),null)
 assert.deepEqual(localConfig(example),{root:'/private/new install',host:'127.0.0.1:4511',port:4511,
  database:{user:'ssm_app',database:'ssm_local',host:'/private/new install/pg',port:5432,ssl:false}})
 for(const SSM_PORT of [undefined,'0','80','65536','4511/path',' 4511'])assert.throws(()=>localConfig({...example,SSM_PORT}))
 for(const SSM_DATA_DIR of [undefined,'data',''])assert.throws(()=>localConfig({...example,SSM_DATA_DIR}))
})

test('Xếp hàng phép đo trước khi có quản trị viên và nạp đúng bài đã bật theo bước',async t=>{
 const root=mkdtempSync(join(tmpdir(),'ssm-log-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const a=startRun(root,'setup',4511)
 a.check('build')
 await a.finish(false)
 const read=()=>JSON.parse(readFileSync(join(root,'install-runs.json'),'utf8'))
 assert.equal(read().queue.length,1)
 const run=startRun(root,'doctor',4511)
 await run.load({rows:async()=>[{id:'db',norm:'\nlocal:database',rule:'Kiểm tra ổ đĩa'},{id:'login',norm:'\nlocal:codex',rule:'Kiểm tra phiên'}],
  transaction:async()=>undefined})
 run.check('codex')
 await run.finish(true)
 const {queue,last}=read()
 assert.equal(queue.length,2)
 assert.deepEqual(last.applied,['login'])
 assert.notEqual(last.id,queue[0].id)
 assert.equal(queue[0].ok,false)
})
