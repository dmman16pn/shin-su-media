// Local installs have their own cluster. Never fall back to the operator's database.
import {isAbsolute,join} from 'node:path'
export function localConfig(env) {
 if(env.SSM_LOCAL!=='1')return null
 const {SSM_DATA_DIR:root,SSM_PORT:raw}=env,port=Number(raw)
 if(!root||!isAbsolute(root)||!Number.isInteger(port)||port<1024||port>65535||String(port)!==raw)
  throw Error('Chạy bash scripts/local.sh setup để thiết lập thư mục và cổng riêng.')
 return {root,port,host:'127.0.0.1:'+port,
  database:{database:'ssm_local',user:'ssm_app',host:join(root,'pg'),port:5432,ssl:false}}
}
export const installation=localConfig(process.env)
