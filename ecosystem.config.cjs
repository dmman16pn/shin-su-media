module.exports={apps:[{
 name:'shin-su-media',cwd:__dirname,script:'server/main.mjs',interpreter:'/opt/homebrew/bin/node',
 exec_mode:'fork',instances:1,watch:false,autorestart:true,restart_delay:2500,kill_timeout:12000,
 max_memory_restart:'900M',wait_ready:true,listen_timeout:15000,time:true,
 env:{SSM_INTERNAL:'1',NODE_ENV:'production'}
}]}
