import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {execFile, spawnSync} from "node:child_process";
import {promisify} from "node:util";
import {loadHoc} from "../bin/hoc.mjs";

const run = promisify(execFile);
const kit = path.resolve(import.meta.dirname, "..");
const logs = path.join(kit, "logs");
const read = (p, otherwise) => {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); }
  catch (e) { if (e.code === "ENOENT") return otherwise; throw e; }
};
const conflict = msg => Object.assign(new Error(msg), {code:409});
const folderType = "application/vnd.google-apps.folder";
const validId = id => typeof id === "string" && /^[\w-]{8,}$/.test(id);
const locks = path.join(logs, "project-deletion");
const lockPath = dir => path.join(locks, crypto.createHash("sha256").update(dir).digest("hex") + ".lock");
function held(dir) {
  const p = lockPath(dir);
  try { process.kill(Number(fs.readlinkSync(p)), 0); return true; }
  catch (e) { if (e.code === "ESRCH") fs.unlinkSync(p); else if (e.code !== "ENOENT") throw e; return false; }
}
// The archive worker and UI can both update this shared catalogue.
export function updateArchiveEntry(key, entry, previousLink) {
  const file=path.join(logs,"luu-tru.json");
  const lock=file+".write-lock", deadline=Date.now()+3000;
  for (;;) {
    try { fs.symlinkSync(String(process.pid),lock); break; }
    catch(e) {
      if(e.code!=="EEXIST") throw e;
      try { process.kill(Number(fs.readlinkSync(lock)),0); }
      catch(err) {
        if(err.code==="ESRCH") { try { fs.unlinkSync(lock); } catch {} continue; }
        if(err.code==="ENOENT") continue;
        throw err;
      }
      if(Date.now()>deadline) throw conflict("Sổ lưu trữ đang được cập nhật.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25);
    }
  }
  try {
    const index=read(file,{});
    if(entry) index[key]=entry;
    else {
      if(!index[key]) return;
      if(index[key].link!==previousLink) throw conflict("Bản lưu trữ đã thay đổi trong lúc xoá.");
      delete index[key];
    }
    const tmp=file+"."+crypto.randomUUID();
    fs.writeFileSync(tmp,JSON.stringify(index,null,1));
    fs.renameSync(tmp,file);
  } finally { fs.unlinkSync(lock); }
}
export function pendingDeletion(dir) {
  const receipt=read(lockPath(dir)+".pending",null);
  if (!receipt) return null;
  const current=fs.statSync(dir,{throwIfNoEntry:false});
  return current && receipt.inode===current.ino && receipt.device===current.dev ? receipt : null;
}
export function deleting(dir) {
  return held(dir) || !!pendingDeletion(dir);
}
function activeArchive() {
  const pid = read(path.join(logs, "day-drive.lock"), {})?.pid;
  if (!Number.isInteger(pid)) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function projectOwner(dir) {
  const parts = path.relative(kit, dir).split(path.sep);
  if (parts.at(-1).startsWith(".") || fs.realpathSync(dir) !== dir || !fs.lstatSync(dir).isDirectory()) throw conflict("Thư mục dự án không hợp lệ.");
  if (parts.length === 2 && parts[0] === "projects") return "owner";
  if (parts.length === 4 && parts[0] === "users" && parts[2] === "projects") return parts[1];
  throw conflict("Thư mục nằm ngoài Video Kit.");
}
function driveClient(cfg) {
  const opts = {encoding:"utf8",timeout:35000,stdio:["ignore","pipe","pipe"]};
  let token;
  async function renew() {
    // Let the same authenticated rclone remote refresh OAuth. Keep credentials in memory only.
    try {
      await run("rclone", ["about",cfg.remote,"--json","--retries","1"],opts);
      const line = (await run("rclone",["config","show",cfg.remote],opts)).stdout.match(/^token\s*=\s*(.+)$/m);
      token = JSON.parse(line[1]).access_token;
      if (!token) throw new Error();
    } catch { throw new Error("Không kết nối được tài khoản Drive của Video Kit."); }
  }
  return async (route, params={}, method="GET") => {
    if (!token) await renew();
    const url = new URL("https://www.googleapis.com/drive/v3/"+route);
    url.search = new URLSearchParams(params).toString();
    const send = () => fetch(url,{method,headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(45000)});
    let res = await send();
    if (res.status === 401) { await renew(); res = await send(); }
    if (res.status === 404 && method === "GET") return null;
    if (!res.ok) throw new Error("Google Drive trả về HTTP "+res.status+" khi "+method+".");
    return res.status === 204 ? null : res.json();
  };
}
const fields = "id,name,parents,mimeType,ownedByMe,size,trashed";
async function children(api,parent,q="") {
  const all=[]; let pageToken="";
  do {
    const r = await api("files",{q:"'"+parent+"' in parents"+(q?" and "+q:""),fields:"nextPageToken,files("+fields+")",pageSize:1000,pageToken});
    if (!r) throw new Error("Không đọc được danh sách trên Drive.");
    all.push(...r.files); pageToken=r.nextPageToken;
  } while(pageToken);
  return all;
}
const get = (api,id) => api("files/"+id,{fields,supportsAllDrives:true});
function archiveReceipt(dir,name) {
  const idx=read(path.join(logs,"luu-tru.json"),{});
  const marker=read(path.join(dir,"luu-tru.json"),null), indexed=idx["vk:"+name];
  if (marker && indexed && marker.link !== indexed.link) throw conflict("Hai sổ lưu trữ có mã Drive khác nhau.");
  const entry=marker || indexed;
  if (!entry) return null;
  if (entry.nguon !== dir || entry.drive !== "video-kit/"+name || entry.loai !== "thu-muc") throw conflict("Bản lưu trữ không thuộc thư mục dự án này.");
  const id=entry.link?.match(/^https:\/\/drive\.google\.com\/drive\/folders\/([\w-]+)$/)?.[1];
  if (!validId(id)) throw conflict("Thiếu mã thư mục lưu trữ trên Drive.");
  return {id,entry};
}
function validate(f,parent,name,isFolder) {
  if (f.name !== name || !f.parents?.includes(parent) || !f.ownedByMe || (isFolder ? f.mimeType !== folderType : !/^video\//.test(f.mimeType))) throw conflict("Tên, loại, chủ sở hữu hoặc thư mục cha trên Drive không khớp: "+name);
}
async function plan(dir,owner,api,cfg) {
  const name=path.basename(dir), m=read(path.join(dir,"drive.json"),null);
  // Public employee projects never publish to the owner's remote.
  if (owner !== "owner") {
    if (m || read(path.join(dir,"luu-tru.json"),null)) throw conflict("Cần đối chiếu nguồn Drive của tài khoản nhân viên.");
    return {files:[],archive:null};
  }
  const archive=archiveReceipt(dir,name);
  const files=[];
  if (m || archive) {
    if (!validId(cfg.folderId) || !(await get(api,cfg.folderId))?.ownedByMe) throw conflict("Không xác minh được thư mục Drive của Video Kit.");
  }
  const receipts=m ? [[m,name+".mp4"],...Object.entries(m.variants || {}).map(([k,f])=>{
    if (!/^\d+:\d+$/.test(k)) throw conflict("Khổ video không hợp lệ.");
    return [f,name+"-"+k.replace(":","x")+".mp4"];
  })] : [];
  for (const [r,expected] of receipts) {
    if (!validId(r?.id) || r.name!==expected) throw conflict("Mã hoặc tên video không khớp với dự án.");
    const f=await get(api,r.id);
    if (f) validate(f,cfg.folderId,expected,false);
    files.push({id:r.id,name:expected,exists:!!f,size:Number(f?.size||0),folder:false});
  }
  if (archive) {
    const f=await get(api,archive.id);
    if (f) {
      const mid=f.parents?.length===1 ? await get(api,f.parents[0]) : null;
      const top=mid?.parents?.length===1 ? await get(api,mid.parents[0]) : null;
      if (!mid || !top || mid.name!=="video-kit" || mid.mimeType!==folderType || top.name!==archive.entry.goc || top.mimeType!==folderType || !top.parents?.includes(cfg.folderId)) throw conflict("Đường dẫn bản lưu trữ trên Drive không khớp.");
      validate(f,mid.id,name,true);
    }
    files.push({id:archive.id,name,exists:!!f,folder:true});
  }
  return {files,archive};
}
const journal = event => fs.appendFileSync(path.join(logs,"project-deletion.jsonl"),JSON.stringify({at:new Date().toISOString(),...event})+"\n");
function notifyFailure(msg) {
  const filename=path.join(os.homedir(),"apps/tieu-my-telegram/.env");
  const env=fs.readFileSync(filename,"utf8");
  const value=k=>(env.match(new RegExp("^"+k+"=(.*)$","m"))?.[1]||"").trim().replace(/^"|"$/g,"");
  return fetch("https://api.telegram.org/bot"+value("AIOS_TELEGRAM_BOT_TOKEN")+"/sendMessage",{
    method:"POST",body:new URLSearchParams({chat_id:value("AIOS_TELEGRAM_HOME_CHAT"),text:msg}),signal:AbortSignal.timeout(15000)
  }).then(r=>{if(!r.ok) throw new Error("Telegram HTTP "+r.status);});
}
export async function deleteProject(dir,{trash=false,source="manual",preview=false}={}) {
  const owner=projectOwner(dir), name=path.basename(dir), id=crypto.randomUUID();
  const cfg=read(path.join(kit,"config.json")).drive;
  const lesson=loadHoc(path.join(kit,"hoc")).lessons.find(l=>l.id==="vk-delete-archive-size" && l.on!==false);
  const base={id,owner,name,source,preview,lessons:lesson?[lesson.id]:[]};
  fs.mkdirSync(locks,{recursive:true});
  const lock=lockPath(dir), state=lock+".failures";
  if (held(dir)) throw conflict("Dự án đang được xử lý.");
  try { fs.symlinkSync(String(process.pid),lock); } catch(e) { if(e.code==="EEXIST") throw conflict("Dự án đang được xử lý."); throw e; }
  try {
    if (!preview && owner==="owner" && (activeArchive() || spawnSync("pgrep",["-f","[v]k.mjs .*"+name.replace(/[^a-zA-Z0-9_-]/g,".")]).status===0)) throw conflict("Dự án đang được dựng hoặc Drive đang đồng bộ. Thử lại sau.");
    const saved=pendingDeletion(dir);
    if (saved && (saved.name !== name || saved.owner !== owner)) throw conflict("Biên nhận xoá dở không khớp dự án.");
    const api=driveClient(cfg), {files,archive}=await plan(dir,owner,api,cfg);
    if (saved && saved.files.some(old=>!files.some(f=>f.id===old.id))) throw conflict("Danh sách Drive đã thay đổi từ lần xoá trước.");
    if (lesson && archive && files.find(f=>f.folder)?.exists) {
      const todo=[archive.id]; let bytes=0;
      while(todo.length) for (const f of await children(api,todo.pop())) {
        if (f.mimeType===folderType) todo.push(f.id); else bytes+=Number(f.size||0);
      }
      files.find(f=>f.folder).size=bytes;
    }
    journal({...base,phase:"planned",files});
    if (preview) return {id,files};
    if (files.length) {
      const {ino,dev}=fs.statSync(dir), tmp=lock+".pending."+id;
      fs.writeFileSync(tmp,JSON.stringify({id,owner,name,inode:ino,device:dev,trash:saved?.trash??trash,source:saved?.source||source,createdAt:saved?.createdAt||Date.now(),files}));
      fs.renameSync(tmp,lock+".pending");
    }
    for (const f of files.filter(f=>f.exists)) {
      await api("files/"+f.id,{supportsAllDrives:true},"DELETE");
      if (await get(api,f.id)) throw new Error("Drive vẫn trả về mục vừa xoá: "+f.name);
      journal({...base,phase:"verified-absent",file:f});
    }
    if (archive) updateArchiveEntry("vk:"+name,null,archive.entry.link);
    const destination=(saved?.trash??trash) ? path.join(os.homedir(),".Trash",(owner==="owner"?"":"nv-"+owner+"-")+name+"-"+id) : null;
    if(destination) fs.renameSync(dir,destination); else fs.rmSync(dir,{recursive:true});
    fs.rmSync(lock+".pending",{force:true});
    fs.rmSync(state,{force:true});
    journal({...base,phase:"done",files,local:destination?"mac-trash":"removed"});
    return {ok:true,id,files,trash:destination && path.basename(destination)};
  } catch(e) {
    journal({...base,phase:"error",message:e.message});
    if(e.code!==409 || !/đang được dựng/.test(e.message)) {
      const failures=read(state,0)+1; fs.writeFileSync(state,JSON.stringify(failures));
      if(failures===2) await notifyFailure("Video Kit xử lý xoá dự án "+name+" lỗi hai lượt liền. "+e.message).catch(err=>journal({...base,phase:"alert-error",message:err.message}));
    }
    throw e;
  } finally { fs.unlinkSync(lock); }
}
