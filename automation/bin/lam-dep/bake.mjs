// Điều phối làm đẹp nhân vật: quét người → bake bằng tools/lam-dep/lam_dep.py → cổng kiểm → KHÔNG ĐẠT THÌ DÙNG BẢN GỐC (không làm hỏng job).
// Spec docs/superpowers/specs/2026-12-02-lam-dep-nhan-vat-design.md §7–§10.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import { spawn, spawnSync } from 'node:child_process';
import * as DT from './doi-tuong.mjs';
import { PARAMS, chuaApDung } from './thong-so.mjs';
import { hdrToSdr } from '../hdr.mjs';
import { loadHoc, lessonsFor } from '../hoc.mjs';

const KIT = path.resolve(import.meta.dirname, '../..');
const TOOLS = path.join(KIT, 'tools/lam-dep');
const PY = () => process.env.VK_LAM_DEP_PY || path.join(TOOLS, '.venv/bin/python');
const LOG = () => process.env.VK_LAM_DEP_LOG || path.join(KIT, 'logs/lam-dep.jsonl');
// Cổng (02/12/2026, mặc định theo kế hoạch; chỉnh sau khi đo video thật thì ghi ngày + lý do ở đây)
export const NGUONG = { do_giong: 0.8, ti_le_nhan: 0.6, nhap_nhay_x: 1.5, mau_lech: 3 };
// Ngân sách thời gian: đo thật 02/12/2026 ~8 khung/giây (lấy 6 cho an toàn), tối đa 50 phút; quá thì không làm đẹp (tránh chạy 1 giờ rồi mới rơi về gốc)
export const quaDai = (dur, fps) => !!(dur && fps) && (dur * Math.min(fps, 60)) / 6 > 50 * 60;
function doVideo(f) { try { const o = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate:format=duration', '-of', 'json', f], { encoding: 'utf8' }); const j = JSON.parse(o.stdout); const [a, b] = String(j.streams?.[0]?.avg_frame_rate || '0/1').split('/').map(Number); return { dur: Number(j.format?.duration) || 0, fps: b ? a / b : 0 }; } catch { return { dur: 0, fps: 0 }; } }
const NHOM_A = PARAMS.filter((p) => p.nhom === 'mau').map((p) => p.key);

function chayPy(args, ms = 60 * 60e3, tienDo = null) {
  return new Promise((ok, no) => {
    const p = spawn(PY(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '', du = ''; p.stderr.on('data', (b) => { err = (err + b).slice(-2000); du += b; const ls = du.split('\n'); du = ls.pop(); for (const l of ls) { const m = l.match(/^TIEN_DO (\d+) (\d+)/); if (m && tienDo) try { tienDo(Math.min(1, Number(m[1]) / Math.max(1, Number(m[2])))); } catch {} } });
    const t = setTimeout(() => p.kill('SIGKILL'), ms);
    p.on('error', (e) => { clearTimeout(t); no(e); });
    p.on('close', (c) => { clearTimeout(t); c ? no(Error(`thoát ${c}: ${err.trim().split('\n').pop() || ''}`)) : ok(); });
  });
}

export async function quet(video, { thumbsDir, vf } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-quet-'));
  try {
    const coMat = DT.list().filter((i) => i.mat?.length);
    const mau = coMat.map((i) => ({ id: i.id, anh: i.mat.map((f) => path.join(DT.matDir(i.id), f)) }));
    fs.writeFileSync(path.join(tmp, 'mau.json'), JSON.stringify(mau));
    const v = vf ?? hdrToSdr(video);
    await chayPy([path.join(TOOLS, 'nhan_nguoi.py'), video, path.join(tmp, 'ra.json'), '--mau', path.join(tmp, 'mau.json'), ...(thumbsDir ? ['--thumbs', thumbsDir] : []), ...(v ? ['--vf', v] : [])]);
    const r = JSON.parse(fs.readFileSync(path.join(tmp, 'ra.json'), 'utf8'));
    for (const n of r.nguoi) n.khop = n.khop?.id ? { id: n.khop.id, ten: DT.get(n.khop.id)?.ten ?? n.khop.id, do_giong: n.khop.do_giong } : null;
    return r;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export const chonTuDong = (scan) => ({ bat: true, gan: Object.fromEntries((scan?.nguoi || []).map((n) => [n.track, n.khop?.id ?? null])) });

const thoiGian = () => new Date().toISOString();
// hong = lỗi thật / không đạt cổng (khác với 'không bật' hay 'không có người') — dùng cho cảnh báo 2 lần liền
function boQua(vao, lyDo, them = {}) { return { ap: false, file: vao, bo_qua: lyDo, hong: false, nguoi: [], mau_theo: null, bai_hoc: [], de_xuat: [], luc: thoiGian(), ...them }; }

export async function bakeFile(vao, ra, luaChon, { log = () => {}, hocDir = path.join(KIT, 'hoc'), scan = null, vf = null, tienDo = null } = {}) {
  const t0 = Date.now();
  if (!luaChon?.bat) return boQua(vao, 'không bật làm đẹp');
  let bai = [], de_xuat = [];
  try {
    bai = lessonsFor(loadHoc(hocDir), 'lam-dep').filter((l) => l.tuyen === 'lam-dep');
    for (const l of bai) for (const [k, v] of Object.entries(l.tham_so || {})) de_xuat.push(`đề xuất ${k} ${v > 0 ? '+' : ''}${v} vì: ${l.text} (bài ${l.id})`);
  } catch (e) { log(`⚠ Không đọc được sổ bài học làm đẹp: ${e.message}`); }
  const hoc = { bai_hoc: bai.map((l) => ({ id: l.id, text: l.text })), de_xuat };
  try {
    const dv = doVideo(vao); if (quaDai(dv.dur, dv.fps)) return boQua(vao, `video quá dài để làm đẹp (${Math.round(dv.dur)}s × ${Math.round(dv.fps)} khung/s, giới hạn ~50 phút xử lý)`, hoc);
    const sc = scan || await quet(vao, { vf });
    const nguoi = [];
    for (const n of sc.nguoi || []) {
      const id = luaChon.gan?.[n.track]; if (!id) continue;
      const dt = DT.get(id); if (!dt) { log(`⚠ Đối tượng ${id} không còn — bỏ qua người ${n.track}`); continue; }
      nguoi.push({ track: n.track, ti_le: n.ti_le ?? 0, nhung: n.nhung, doi_tuong: dt.id, ten: dt.ten, revision: dt.revision, thong_so: dt.thong_so, chua_ap_dung: chuaApDung(dt.thong_so) });
    }
    if (!nguoi.length) return boQua(vao, 'không có người nào được chọn làm đẹp', hoc);
    const chinh = [...nguoi].sort((a, b) => b.ti_le - a.ti_le)[0];
    const cfg = { nguoi: nguoi.map((n) => ({ track: n.track, nhung: n.nhung, thong_so: n.thong_so })), mau: Object.fromEntries(NHOM_A.map((k) => [k, chinh.thong_so[k] ?? 0])) };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-lam-dep-'));
    try {
      fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
      const v = vf ?? hdrToSdr(vao);
      log(`✨ Làm đẹp ${nguoi.map((n) => `${n.ten} (${n.track})`).join(', ')}${bai.length ? ` · áp ${bai.length} bài học` : ''}`);
      await chayPy([path.join(TOOLS, 'lam_dep.py'), '--vao', vao, '--ra', ra, '--cau-hinh', path.join(tmp, 'cfg.json'), '--bao-cao', path.join(tmp, 'bc.json'), ...(v ? ['--vf', v] : [])], 60 * 60e3, tienDo);
      const do_ = JSON.parse(fs.readFileSync(path.join(tmp, 'bc.json'), 'utf8'));
      const ve = nguoi.map(({ nhung, ti_le, ...n }) => n);
      const loi = [];
      for (const m of do_.nguoi || []) {
        const ten = nguoi.find((n) => n.track === m.track)?.ten ?? m.track;
        if (m.do_giong_truoc_sau < NGUONG.do_giong) loi.push(`mặt ${ten} sau làm đẹp khác người thật (độ giống ${m.do_giong_truoc_sau})`);
        if (m.ti_le_nhan < NGUONG.ti_le_nhan) loi.push(`chỉ nhận ra ${ten} ở ${Math.round(m.ti_le_nhan * 100)}% số khung (cần ≥60%)`);
        if (m.nhap_nhay > m.nhap_nhay_goc * NGUONG.nhap_nhay_x + 0.5) loi.push(`da ${ten} bị nháy giữa các khung`);
      }
      if ((do_.mau_san_pham?.lech ?? 0) > NGUONG.mau_lech) loi.push(`màu ngoài người bị lệch (ΔE ${do_.mau_san_pham.lech})`);
      if (do_.am_thanh_khop === false) loi.push('tiếng bị thay đổi');
      if (loi.length) { fs.rmSync(ra, { force: true }); log(`⚠ Làm đẹp bị bỏ: ${loi.join('; ')}`); return boQua(vao, loi.join('; '), { ...hoc, hong: true, nguoi: ve, do: do_, giay: (Date.now() - t0) / 1000 }); }
      return { ap: true, file: ra, nguoi: ve, mau_theo: chinh.ten, ...hoc, do: do_, luc: thoiGian(), giay: (Date.now() - t0) / 1000 };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) {
    fs.rmSync(ra, { force: true });
    log(`⚠ Làm đẹp lỗi, dùng bản gốc: ${e.message}`);
    return boQua(vao, `lỗi làm đẹp: ${e.message}`.slice(0, 400), { ...hoc, hong: true, giay: (Date.now() - t0) / 1000 });
  }
}

// Bằng chứng: .lam-dep-applied.json trong dự án + 1 dòng logs/lam-dep.jsonl. Hỏng 2 lần liền (lỗi/không đạt cổng, không tính "không bật") → canh_bao.
export function ghiBangChung(dir, bc) {
  const hong = (x) => x?.hong === true;
  let truoc = null;
  try { const ls = fs.readFileSync(LOG(), 'utf8').trim().split('\n'); truoc = JSON.parse(ls.at(-1)); } catch {}
  const out = { ...bc };
  if (hong(bc) && hong(truoc)) {
    out.canh_bao = `Làm đẹp hỏng 2 lần liền: ${bc.bo_qua}`;
    // luật Sếp: đo/học hỏng 2 lần liền phải BÁO SẾP (hộp tin Tiểu Mỹ), không chỉ ghi log
    try { const cmd = process.env.VK_LAM_DEP_ALERT_CMD || path.join(os.homedir(), 'apps/flow-nhanhieu/tg_send_text.sh'); if (process.env.VK_LAM_DEP_NO_ALERT !== '1' && fs.existsSync(cmd)) spawn(cmd, [`⚠️ Shin Su Media · ✨ Làm đẹp nhân vật hỏng 2 lần liền (dự án ${path.basename(dir)}): ${bc.bo_qua}`.slice(0, 900)], { env: { ...process.env, HOP_TIN_NGUON: 'video-kit-lam-dep' }, stdio: 'ignore', detached: true }).unref(); } catch {}
  }
  fs.writeFileSync(path.join(dir, '.lam-dep-applied.json'), JSON.stringify(out, null, 1));
  fs.mkdirSync(path.dirname(LOG()), { recursive: true });
  fs.appendFileSync(LOG(), JSON.stringify({ project: path.basename(dir), ...out, do: undefined }) + '\n');
  return out;
}

const sha = (f) => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch { return null; } };
// Đọc lựa chọn từ cờ --lam-dep: "auto" | "<tên hoặc id đối tượng>" | <file .json {bat, gan, scan?}> (file do server ghi sau khi quét bản tải lên)
function docLuaChon(arg) {
  if (arg === true || arg === 'auto') return { kieu: 'auto' };
  const s = String(arg);
  if (/\.json$/i.test(s) && fs.existsSync(s)) return { kieu: 'json', ...JSON.parse(fs.readFileSync(s, 'utf8')) };
  const dt = DT.list().find((i) => i.id === s || i.ten.toLowerCase() === s.toLowerCase());
  return dt ? { kieu: 'ten', id: dt.id } : { kieu: 'khong-co', ten: s };
}
// Làm đẹp các file nguồn của 1 dự án TRƯỚC mọi bước cắt/ghép. Không bao giờ ném lỗi: hỏng thì trả lại nguồn gốc.
export async function lamDepNguon(dir, inputs, arg, { log = () => {}, cacheDir = null, lenh = null, tienDo = null } = {}) {
  let dinh = 0; const bao = (f) => { if (!tienDo) return; const v = Math.min(1, f); if (v >= dinh) { dinh = v; tienDo(v); } }; // tiến độ chung mọi clip, chỉ tăng
  const ld = path.join(dir, '.lam-dep'); fs.mkdirSync(ld, { recursive: true });
  // giữ BẢN SAO gốc trong dự án (file tải lên bị dọn sau khi tạo xong) — để "Làm đẹp lại"/"Bản không làm đẹp" còn nguồn
  const goc = cacheDir ? inputs.map((f) => path.resolve(f)) : inputs.map((f, i) => { const g = path.join(ld, `goc-${i}${path.extname(f).toLowerCase()}`); try { fs.rmSync(g, { force: true }); fs.linkSync(f, g); } catch { try { fs.copyFileSync(f, g, fs.constants.COPYFILE_FICLONE); } catch { return path.resolve(f); } } return g; });
  fs.writeFileSync(path.join(ld, 'goc.json'), JSON.stringify(goc));
  if (lenh) fs.writeFileSync(path.join(ld, 'lenh.json'), JSON.stringify({ ...lenh, inputs: inputs.map((f) => path.resolve(f)) }));
  const chon = docLuaChon(arg), out = [], bcs = [];
  for (const [i, f] of inputs.entries()) {
    let bc;
    try {
      if (chon.kieu === 'khong-co') bc = boQua(f, `không có đối tượng tên "${chon.ten}"`);
      else {
        // khoá bộ đệm KHÔNG phụ thuộc lần quét: file + lựa chọn + phiên bản các đối tượng liên quan → lần sau dùng lại khỏi quét/bake
        const revs = (chon.kieu === 'ten' ? [DT.get(chon.id)] : DT.list()).filter(Boolean).map((x) => `${x.id}@${x.revision}:${(x.mat || []).length}`).join(',');
        const khoa = cacheDir && `${sha(f)}|${chon.kieu}|${chon.id || ''}|${JSON.stringify(chon.gan || null)}|${revs}`;
        const daCo = khoa && path.join(cacheDir, crypto.createHash('sha1').update(khoa).digest('hex') + '.json');
        if (daCo && fs.existsSync(daCo)) { const c = JSON.parse(fs.readFileSync(daCo, 'utf8')); if (fs.existsSync(c.file)) { bc = c; log(`✨ Làm đẹp: dùng lại bản đã làm (${path.basename(f)})`); } }
        if (!bc) {
          const th = path.join(ld, 'thumbs', String(i));
          if (chon.kieu === 'json' && i === 0 && chon.thumbs_dir && fs.existsSync(chon.thumbs_dir)) { fs.mkdirSync(th, { recursive: true }); for (const t of fs.readdirSync(chon.thumbs_dir).filter((x) => /^t\d+\.jpg$/.test(x))) fs.copyFileSync(path.join(chon.thumbs_dir, t), path.join(th, t)); }
          const scan = chon.kieu === 'json' && chon.scan && i === 0 ? chon.scan : await quet(f, { thumbsDir: th });
          fs.writeFileSync(path.join(ld, `scan-${i}.json`), JSON.stringify(scan));
          const lc = chon.kieu === 'json' && i === 0 ? { bat: chon.bat !== false, gan: chon.gan || {} }
            : chon.kieu === 'ten' ? { bat: true, gan: Object.fromEntries(scan.nguoi.map((n) => [n.track, chon.id])) } : chonTuDong(scan);
          if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
          bc = await bakeFile(f, path.join(cacheDir || ld, `dep-${cacheDir ? crypto.randomBytes(5).toString('hex') : i}.mp4`), lc, { log, scan, tienDo: (x) => bao((i + x) / inputs.length) });
          if (daCo && bc.ap) fs.writeFileSync(daCo, JSON.stringify(bc));
        }
      }
    } catch (e) { bc = boQua(f, `lỗi làm đẹp: ${e.message}`.slice(0, 400), { hong: true }); }
    bao((i + 1) / inputs.length);
    bcs.push({ nguon: path.basename(f), hash_goc: sha(f), hash_dep: bc.ap ? sha(bc.file) : null, ...bc });
    out.push(bc.file);
  }
  const tong = bcs.length === 1 ? bcs[0] : { ...bcs[0], ap: bcs.some((b) => b.ap), hong: bcs.some((b) => b.hong), nguoi: bcs.flatMap((b) => b.nguoi || []), bo_qua: bcs.filter((b) => !b.ap).map((b) => `${b.nguon}: ${b.bo_qua}`).join(' | ') || undefined, cac_nguon: bcs };
  const ghi = ghiBangChung(dir, tong);
  const snap = { baked: !!ghi.ap, ap: !!ghi.ap, ...(ghi.bo_qua ? { bo_qua: ghi.bo_qua } : {}), ...(ghi.canh_bao ? { canh_bao: ghi.canh_bao } : {}), mau_theo: ghi.mau_theo ?? null,
    nguoi: (ghi.nguoi || []).map(({ track, doi_tuong, ten, revision, thong_so, chua_ap_dung }) => ({ track, doi_tuong, ten, revision, thong_so, chua_ap_dung })),
    bai_hoc: (ghi.bai_hoc || []).map((b) => b.id), hash_goc: bcs.map((b) => b.hash_goc), hash_dep: bcs.map((b) => b.hash_dep), luc: ghi.luc };
  return { inputs: out, bangChung: ghi, snapshot: snap };
}
