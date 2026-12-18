import test from 'node:test'
import assert from 'node:assert/strict'
import {homedir} from 'node:os'
import {resolveCodex,cliEnv,disableFeature} from '../server/codex-bin.mjs'
import {workerEnv} from '../server/studio/planner.mjs'

test('Codex discovery honors an explicit binary and skips relative PATH entries',()=>{
 assert.equal(resolveCodex({SSM_CODEX_BIN:'/a b/my codex'},()=>false),'/a b/my codex')
 assert.throws(()=>resolveCodex({SSM_CODEX_BIN:'./codex'}))
 assert.equal(resolveCodex({PATH:'.::bad path:/ok'},file=>!file.startsWith('/')||file==='/ok/codex'),'/ok/codex')
 assert.equal(resolveCodex({PATH:''},file=>file==='/Applications/Codex.app/Contents/Resources/codex'),'/Applications/Codex.app/Contents/Resources/codex')
 assert.equal(resolveCodex({},()=>false),'codex')
})
test('Codex uses installed credentials without exporting the process environment to jobs',()=>{
 assert.equal(cliEnv.HOME,homedir())
 for(const key of Object.keys(cliEnv))assert.ok(['HOME','LANG','PATH','CODEX_HOME'].includes(key))
 for(const key of ['CODEX_HOME','OPENAI_API_KEY','PGPASSWORD'])assert.ok(!(key in workerEnv))
 assert.ok(cliEnv.PATH.split(':').every(dir=>dir.startsWith('/')))
 assert.deepEqual(disableFeature('view_image'),['-c','features.view_image=false'])
 assert.deepEqual(disableFeature('shell_tool'),['--disable','shell_tool'])
})
