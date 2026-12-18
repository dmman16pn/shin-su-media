// Kho "Đối tượng làm đẹp": 1 file JSON có revision (giống bin/color-grade.mjs), ảnh mặt mẫu lưu tại máy (không lên git/Drive).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { AI_DE_XUAT, chuanHoa } from './thong-so.mjs';
const DIR = () => process.env.VK_LAM_DEP_DIR || path.resolve(import.meta.dirname, '../../assets/lam-dep');
const FILE = () => path.join(DIR(), 'doi-tuong.json');
const loi = (msg, status) => Object.assign(Error(msg), { status });
const now = () => new Date().toISOString();
function seed() { return { revision: 1, items: [{ id: 'ai-de-xuat', ten: 'AI đề xuất', loai: 'bo', he_thong: true, mat: [], thong_so: chuanHoa(AI_DE_XUAT), revision: 1, sua_luc: now() }] }; }
export function load() {
  try { return JSON.parse(fs.readFileSync(FILE(), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const s = seed(); fs.mkdirSync(DIR(), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(s, null, 2)); return s;
}
function save(s, truoc) {
  // chặn ghi làm mất quá nửa số đối tượng một lần (luật vòng phản hồi)
  if (truoc && s.items.length < Math.ceil(truoc.items.length / 2)) throw loi('Không được xoá quá nửa số đối tượng một lần', 400);
  const f = FILE(); fs.mkdirSync(DIR(), { recursive: true });
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.prev');
  s.revision = (s.revision || 0) + 1; fs.writeFileSync(f + '.tmp', JSON.stringify(s, null, 2)); fs.renameSync(f + '.tmp', f);
}
export const list = () => load().items;
export const get = (id) => load().items.find((i) => i.id === id) ?? null;
export const matDir = (id) => path.join(DIR(), 'mat', String(id).replace(/[^a-z0-9-]/gi, ''));
const tenHopLe = (t) => { const x = String(t ?? '').trim().slice(0, 60); if (!x) throw loi('Chưa đặt tên', 400); return x; };
export function create({ ten, loai = 'nguoi', thong_so } = {}) {
  const s = load(), truoc = structuredClone(s);
  const it = { id: crypto.randomBytes(5).toString('hex'), ten: tenHopLe(ten), loai: loai === 'bo' ? 'bo' : 'nguoi', mat: [], thong_so: chuanHoa(thong_so), revision: 1, sua_luc: now() };
  s.items.push(it); save(s, truoc); return it;
}
export function update(id, { ten, thong_so, revision } = {}) {
  const s = load(), truoc = structuredClone(s), it = s.items.find((i) => i.id === id);
  if (!it) throw loi('Không có đối tượng này', 404);
  if (revision !== it.revision) throw loi('Đối tượng đã đổi; tải lại trang', 409);
  if (ten != null) it.ten = tenHopLe(ten);
  if (thong_so != null) it.thong_so = chuanHoa(thong_so);
  it.revision += 1; it.sua_luc = now(); save(s, truoc); return it;
}
export function remove(id) {
  const s = load(), truoc = structuredClone(s), it = s.items.find((i) => i.id === id);
  if (!it) throw loi('Không có đối tượng này', 404);
  if (it.he_thong) throw loi('Không xoá được bộ có sẵn của hệ thống', 400);
  s.items = s.items.filter((i) => i.id !== id); save(s, truoc);
  fs.rmSync(matDir(id), { recursive: true, force: true });
}
export function nhanBan(id, ten) {
  const g = get(id); if (!g) throw loi('Không có đối tượng này', 404);
  return create({ ten: ten || g.ten + ' (bản sao)', loai: 'nguoi', thong_so: g.thong_so });
}
export function themMat(id, buffer, ext = 'jpg') {
  const s = load(), truoc = structuredClone(s), it = s.items.find((i) => i.id === id);
  if (!it) throw loi('Không có đối tượng này', 404);
  const e = /^(jpe?g|png)$/i.test(ext) ? ext.toLowerCase().replace('jpeg', 'jpg') : null; if (!e) throw loi('Ảnh phải là JPG hoặc PNG', 400);
  const file = crypto.randomBytes(5).toString('hex') + '.' + e; fs.mkdirSync(matDir(id), { recursive: true }); fs.writeFileSync(path.join(matDir(id), file), buffer);
  it.mat = [...(it.mat || []), file]; it.sua_luc = now(); save(s, truoc); return { file };
}
export function xoaMat(id, file) {
  const s = load(), truoc = structuredClone(s), it = s.items.find((i) => i.id === id);
  if (!it) throw loi('Không có đối tượng này', 404);
  const f = path.basename(String(file)); it.mat = (it.mat || []).filter((x) => x !== f);
  fs.rmSync(path.join(matDir(id), f), { force: true }); it.sua_luc = now(); save(s, truoc);
}
