#!/usr/bin/env node
// VIDEO-KIT — công cụ dựng video local bằng Remotion.
// Lệnh: new | render | studio | still | check | list | presets   (xem docs/HUONG-DAN.md)
import {deleting} from "../tools/project-deletion.mjs";
import {gateAudioSource} from "./script-video/gate-audio.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { snapshot as colorSnapshot } from "./color-grade.mjs";
import { LUT, hdrKind, hdrToSdr } from "./hdr.mjs";
import { snapshot as energySnapshot, captureEnergy, applyEnergy } from "./edit-energy.mjs";
import { applyProFloor, chamDauRa, danChu, cumSanPham, nhacNgheThay } from "./san-pro.mjs";
import { lapKeHoach, duyetKeHoach, ghiKeHoach } from "./ke-hoach.mjs";
import { pagesForSmart } from "./avs/ngat-dong.mjs";
import { styleNotes } from "./avs/style-notes.mjs";
import { baoXong, baoLoi } from "./avs/thong-bao.mjs";
import { AI_RULES, claudeBin, claudeArgs, claudeEnv, loadHoc, lessonsFor, lessonsBlock, markRepeat, editorOS, compactEdit, restoreEdit, jsonBlock, APPLY_TASK } from "./hoc.mjs";
import { askDirector, dropRanges, cutAudio, shiftTime, applyFix, planScenes, proLayers, pickMusic, fillerDrops, hookEndOf, musicSync, prependTeaser, gapRanges, mergeRanges, reviewGate, aiReview, askTalkingDirector } from "./daodien.mjs";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// VK_PROJECTS: thư mục dự án riêng (mỗi tài khoản khách 1 thư mục). VK_PUBLIC=1: chạy cho khách — không đẩy Drive của chủ, không sửa tên riêng Shin Su
const PROJECTS = process.env.VK_PROJECTS ? path.resolve(process.env.VK_PROJECTS) : path.join(KIT, "projects");
const PUBLIC = process.env.VK_PUBLIC === "1";
const PRESETS = path.join(KIT, "presets");
const CONFIG = (() => { try { return JSON.parse(fs.readFileSync(path.join(KIT, "config.json"), "utf8")); } catch { return {}; } })();
// sổ bài học rút từ góp ý (xem bin/hoc.mjs). VK_HOC_AI=0: không gọi AI tự soát (khách chưa mở AI)
const HOC_DIR = process.env.VK_HOC ? path.resolve(process.env.VK_HOC) : PUBLIC ? null : path.join(KIT, "hoc");
const HOC = HOC_DIR ? loadHoc(HOC_DIR) : { lessons: [], fixPhrases: [] };
const WHISPER_MODEL = path.join(os.homedir(), ".cache/whisper/ggml-large-v3-turbo-q5_0.bin");
const VAD_MODEL = path.join(os.homedir(), ".cache/whisper/ggml-silero-v5.1.2.bin");
const W = 1080, H = 1920, FPS = 30;

const log = (...a) => console.log("•", ...a);
const die = (m) => { console.error("✖ " + m); process.exit(1); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28, ...opts }).toString();
const r2 = (n) => Math.round(n * 100) / 100;

function parseArgs(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (k.startsWith("no-")) o[k.slice(3)] = false;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) o[k] = argv[++i];
      else o[k] = true;
    } else pos.push(a);
  }
  return { pos, o };
}

const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
  .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40) || "video";

function probe(file) {
  const j = JSON.parse(run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  let w = v?.width, h = v?.height;
  const rot = Math.abs(Number(v?.tags?.rotate ?? v?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0));
  if (rot === 90 || rot === 270) [w, h] = [h, w];
  return { w, h, dur: Number(j.format.duration), hasAudio: !!a };
}

function projDir(name) {
  const d = path.join(PROJECTS, name);
  if (!fs.existsSync(d)) die(`Không thấy project "${name}". Gõ: vk list`);
  return d;
}

// ---------------- Bước 1: xử lý video gốc ----------------
function silences(file, db, minDur) {
  const r = spawnSync("ffmpeg", ["-i", file, "-af", `silencedetect=n=${db}dB:d=${minDur}`, "-f", "null", "-"], { encoding: "utf8" });
  const out = [];
  let s = null;
  for (const line of r.stderr.split("\n")) {
    const a = line.match(/silence_start: ([\d.]+)/); if (a) s = Number(a[1]);
    const b = line.match(/silence_end: ([\d.]+)/); if (b && s !== null) { out.push([s, Number(b[1])]); s = null; }
  }
  return out;
}

function keepRanges(input, opt, info) {
  let keep = [[0, info.dur]];
  if (opt.cutSilence && info.hasAudio) {
    const pad = 0.12;
    const sil = silences(input, opt.silenceDb ?? -35, opt.minSilence ?? 0.45);
    keep = [];
    let cur = 0;
    for (const [a, b] of sil) {
      const end = Math.min(info.dur, a + pad);
      if (end - cur > 0.15) keep.push([cur, end]);
      cur = Math.max(cur, b - pad);
    }
    if (info.dur - cur > 0.15) keep.push([cur, info.dur]);
    const cut = info.dur - keep.reduce((t, [a, b]) => t + b - a, 0);
    log(`Cắt ${sil.length} khoảng lặng (bớt ${cut.toFixed(1)}s)`);
  }
  return keep;
}

// VIDEO HDR (iPhone HLG / PQ, gam BT.2020): phải chuyển sang SDR BT.709 trước mọi bước, không thì hình bạc màu, sáng bệch, "lóa"
const SDR_TAGS = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];

function prepare(input, outFile, opt, info) {
  const speed = Number(opt.speed ?? 1);
  const keep = keepRanges(input, opt, info);
  const fit = opt.fit === "auto" || !opt.fit ? (info.w / info.h > 0.62 ? "blur" : "cover") : opt.fit;
  const parts = [];
  const n = keep.length;
  keep.forEach(([a, b], i) => {
    parts.push(`[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${i}]`);
    if (info.hasAudio) parts.push(`[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS[a${i}]`);
  });
  const ins = keep.map((_, i) => `[v${i}]` + (info.hasAudio ? `[a${i}]` : "")).join("");
  parts.push(`${ins}concat=n=${n}:v=1:a=${info.hasAudio ? 1 : 0}[vc]` + (info.hasAudio ? "[ac]" : ""));
  const sp = (speed !== 1 ? `setpts=PTS/${speed},` : "") + hdrToSdr(input);
  if (hdrKind(input)) log(`🌈 Video gốc quay HDR (${hdrKind(input).toUpperCase()}) — chuyển sang SDR BT.709 để hình không bạc màu/lóa`);
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`;
  // độ phân giải thật của nguồn: số điểm ảnh nguồn / 1 điểm ảnh khung ra (<1 = phải phóng to → zoom thêm là vỡ nét)
  {
    const heso = r2(fit === "blur" ? info.w / W : 1 / Math.max(W / info.w, H / info.h));
    const nf = path.join(path.dirname(outFile), ".nguon.json");
    let cu = null; try { cu = JSON.parse(fs.readFileSync(nf, "utf8")); } catch {}
    fs.writeFileSync(nf, JSON.stringify({ heso: Math.min(heso, cu?.heso ?? heso), w: info.w, h: info.h, fit }));
  }
  if (fit === "blur") {
    parts.push(`[vc]${sp}split[b0][f0]`);
    parts.push(`[b0]${cover},boxblur=40:3,eq=brightness=-0.1[bg]`);
    parts.push(`[f0]scale=${W}:-2:flags=lanczos[fg]`);
    parts.push(`[bg][fg]overlay=(W-w)/2:(H-h)/2,unsharp=5:5:0.5,eq=contrast=1.04:saturation=1.08,fps=${FPS},format=yuv420p[v]`);
  } else {
    parts.push(`[vc]${sp}${cover},unsharp=5:5:0.6,eq=contrast=1.04:saturation=1.08,fps=${FPS},format=yuv420p[v]`);
  }
  if (info.hasAudio) {
    let at = "";
    let s = speed;
    while (s > 2) { at += "atempo=2,"; s /= 2; }
    while (s < 0.5) { at += "atempo=0.5,"; s /= 0.5; }
    if (s !== 1) at += `atempo=${s},`;
    parts.push(`[ac]highpass=f=80,afftdn=nf=-30,equalizer=f=3000:t=q:w=1:g=2.5,${at}acompressor=threshold=-20dB:ratio=3:attack=5:release=80,deesser=i=0.4,loudnorm=I=-14:TP=-1.5:LRA=7,alimiter=limit=0.89:level=false,aresample=48000[a]`);
  }
  const args = ["-v", "error", "-y", "-i", input];
  if (!info.hasAudio) args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"); // video câm: thêm tiếng im lặng để ghép được
  args.push("-filter_complex", parts.join(";"), "-map", "[v]");
  if (info.hasAudio) args.push("-map", "[a]"); else args.push("-map", "1:a", "-shortest");
  args.push("-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2", "-c:v", "libx264", "-crf", "15", "-preset", "medium", ...SDR_TAGS, "-movflags", "+faststart", outFile);
  run("ffmpeg", args);
  return { fit, keep, speed };
}

// đổi 1 mốc giờ của video gốc -> giờ trên video đã cắt lặng + tăng tốc
const mapTime = (tm, t) => {
  let acc = 0;
  for (const [a, b] of tm.keep) {
    if (t < a) return acc / tm.speed;
    if (t <= b) return (acc + t - a) / tm.speed;
    acc += b - a;
  }
  return acc / tm.speed;
};

// ---------------- Ghép nhiều clip có chuyển cảnh (ffmpeg xfade) ----------------
export const TRANSITIONS = ["none", "fade", "fadeblack", "fadewhite", "dissolve", "slideleft", "slideright", "slideup", "slidedown", "wipeleft", "wiperight", "wipeup", "smoothleft", "smoothup", "circleopen", "circleclose", "radial", "zoomin", "pixelize", "hblur", "squeezeh", "coverleft", "revealup", "diagtl", "horzopen", "vertopen"];
function joinClips(files, outFile, transition = "fade", tdur = 0.5) {
  const durs = files.map((f) => probe(f).dur);
  const t = TRANSITIONS.includes(transition) ? transition : "fade";
  const parts = [];
  if (t === "none" || tdur <= 0) {
    parts.push(files.map((_, i) => `[${i}:v][${i}:a]`).join("") + `concat=n=${files.length}:v=1:a=1[v][a]`);
  } else {
    let lv = "0:v", la = "0:a", off = 0;
    for (let i = 1; i < files.length; i++) {
      off += durs[i - 1] - tdur;
      const ov = i === files.length - 1 ? "v" : `v${i}`, oa = i === files.length - 1 ? "a" : `a${i}`;
      parts.push(`[${lv}][${i}:v]xfade=transition=${t}:duration=${tdur}:offset=${r2(off)}[${ov}]`);
      parts.push(`[${la}][${i}:a]acrossfade=d=${tdur}[${oa}]`);
      lv = ov; la = oa;
    }
  }
  run("ffmpeg", ["-v", "error", "-y", ...files.flatMap((f) => ["-i", f]), "-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", outFile]);
  // vị trí từng clip trên video đã ghép
  const step = t === "none" ? 0 : tdur;
  let at = 0;
  return durs.map((d, i) => { const c = { start: r2(at), end: r2(at + d) }; at += d - step; return c; });
}

// ---------------- Phụ đề từ file SRT ----------------
function parseSrt(txt) {
  const toS = (x) => { const m = x.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : 0; };
  return txt.replace(/\r/g, "").split(/\n\s*\n/).map((b) => {
    const lines = b.trim().split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) return null;
    const [a, c] = lines[i].split("-->");
    return { s: toS(a), e: toS(c), text: lines.slice(i + 1).join(" ").replace(/<[^>]+>/g, "").trim() };
  }).filter((x) => x && x.text);
}
/** cue SRT -> danh sách chữ, chia đều thời gian trong mỗi câu; mapT đổi giờ gốc -> giờ đã xử lý */
function srtWords(cues, mapT = (t) => t) {
  const words = [];
  for (const c of cues) {
    const ws = c.text.split(/\s+/).filter(Boolean);
    const s = mapT(c.s), e = Math.max(mapT(c.e), s + 0.1);
    const step = (e - s) / ws.length;
    ws.forEach((w, i) => words.push({ w: i === 0 && w[0] === w[0].toLowerCase() ? w : w, s: r2(s + i * step), e: r2(s + (i + 1) * step) }));
  }
  return words;
}

// ---------------- Khuôn mặt (Vision macOS) + bản xem trước nhẹ ----------------
const FACES_BIN = path.join(KIT, "tools/faces");
function detectFaces(dir) {
  if (!fs.existsSync(FACES_BIN)) run("swiftc", ["-O", path.join(KIT, "tools/faces.swift"), "-o", FACES_BIN]);
  const out = run(FACES_BIN, [path.join(dir, "main.mp4"), "0.25"]);
  fs.writeFileSync(path.join(dir, "faces.json"), out);
  const j = JSON.parse(out);
  return j.frames.filter((f) => f.faces.length).length / Math.max(1, j.frames.length);
}
// proxy.mp4: bản 540p rất nhẹ của main.mp4 để xem trước trực tiếp trên web (Player)
function makeProxy(dir) {
  run("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "main.mp4"), "-vf", "scale=540:-2", "-c:v", "libx264", "-crf", "30", "-preset", "veryfast", "-g", "15", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", path.join(dir, "proxy.mp4")]);
}

// ---------------- Bước 2: bóc lời ----------------
function transcribe(dir, lang, src = path.join(dir, "main.mp4"), hint = "") {
  if (!fs.existsSync(WHISPER_MODEL)) die(`Thiếu model Whisper: ${WHISPER_MODEL}`);
  const wav = path.join(dir, ".a16.wav");
  run("ffmpeg", ["-v", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", wav]);
  // --vad: chỉ nghe đoạn có giọng người (bỏ nhạc nền) — chống Whisper "bịa" câu kiểu "Hãy subscribe cho kênh…"
  // -mc 0: không mang ngữ cảnh câu trước (chống lặp/bịa); --prompt: tên riêng hay gặp để nghe đúng
  const args = ["-m", WHISPER_MODEL, "-f", wav, "-l", lang, "-ojf", "-of", path.join(dir, ".transcript"), "-ml", "1", "-sow", "-np", "-mc", "0", "-sns"];
  if (fs.existsSync(VAD_MODEL)) args.push("--vad", "-vm", VAD_MODEL);
  // tên sản phẩm trong bảng -> gợi ý cho Whisper viết đúng (khách: không gợi ý tên riêng của Shin Su)
  const base = PUBLIC ? "" : CONFIG.whisperPrompt ?? "Kho Sỉ Shin Su, Shin Su, Minh Mẫn, Mẹo Shin Su, Trùm Mẹo, Kim My.";
  const prompt = [base, hint].filter(Boolean).join(" ").slice(0, 600);
  if (lang === "vi" && prompt) args.push("--prompt", prompt);
  run("whisper-cli", args);
  fs.unlinkSync(wav);
  const raw = JSON.parse(fs.readFileSync(path.join(dir, ".transcript.json"), "utf8"));
  let words = [];
  for (const t of raw.transcription) {
    const w = t.text.trim();
    if (!w || /^[\[(].*[\])]$/.test(w) || /^[-♪.…,]+$/.test(w)) continue;
    words.push({ w, s: r2(t.offsets.from / 1000), e: r2(t.offsets.to / 1000) });
  }
  return fixPhrases(dropHallucination(words));
}

// Whisper hay GỘP 2 lần nói giống nhau (nói hỏng rồi nói lại) thành 1 câu và kéo dài 1 chữ để lấp chỗ (vd "đầy" dài 0,96s vắt qua khoảng nghỉ).
// Dò chữ dài bất thường vắt qua khoảng lặng -> tách các đoạn nói quanh đó, nghe lại TỪNG đoạn riêng -> thay chữ vùng đó bằng chữ nghe lại;
// đoạn trước trùng phần đầu đoạn sau = lần nói hỏng -> trả về để cắt. Trả { words, retakes: [{a, b, text, again}] }
// khoảng nghỉ theo độ to của chính giọng (ngưỡng = mức nói to 90% − 14 dB): bắt được chỗ ngắt ngắn mà silencedetect ngưỡng cố định bỏ sót
function quietSpans(src, minDur = 0.18) {
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", src, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const a = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2)), win = 400; // 25ms
  const db = [];
  for (let i = 0; i + win <= a.length; i += win) { let q = 0; for (let k = i; k < i + win; k++) q += a[k] * a[k]; db.push(10 * Math.log10(q / win / 32768 / 32768 + 1e-10)); }
  const sorted = [...db].sort((x, y) => x - y), thr = sorted[Math.floor(sorted.length * 0.9)] - 14;
  const out = []; let st = null;
  db.forEach((d, i) => { const t = (i * win) / 16000; if (d < thr) { if (st === null) st = t; } else if (st !== null) { if (t - st >= minDur) out.push([r2(st), r2(t)]); st = null; } });
  return out;
}
// ĐO GIỌNG THẬT (không tin giờ của Whisper — Whisper hay bịa chữ vào đoạn ồn nền và ghi giờ lệch):
// Silero VAD tìm đoạn có giọng; đoạn nhỏ hơn mức nói to ≥ 8 dB thì nghe lại riêng — rỗng/câu bịa ("subscribe…") = ồn nền, loại.
function speechSegments(src) {
  const wav = path.join(os.tmpdir(), `vk-vad-${process.pid}.wav`);
  run("ffmpeg", ["-v", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", wav]);
  try {
    const r = spawnSync("whisper-vad-speech-segments", ["-vm", VAD_MODEL, "-f", wav, "-vsd", "150", "-vp", "40"], { encoding: "utf8" });
    // chỉ đọc dòng kết quả "Speech segment N: start = X, end = Y" (đơn vị 1/100 giây)
    let segs = [...String(r.stdout).matchAll(/Speech segment \d+: start = ([\d.]+), end = ([\d.]+)/g)].map((m) => [r2(Number(m[1]) / 100), r2(Number(m[2]) / 100)]);
    const pcm = fs.readFileSync(wav).subarray(44), a = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
    const dbOf = (x, y) => { let q = 0, n = 0; for (let i = Math.floor(x * 16000); i < Math.min(a.length, y * 16000); i++) { q += a[i] * a[i]; n++; } return 10 * Math.log10(q / Math.max(1, n) / 32768 / 32768 + 1e-10); };
    const frames = []; for (let t = 0; t + 0.05 < a.length / 16000; t += 0.05) frames.push(dbOf(t, t + 0.05));
    const loud = [...frames].sort((x, y) => x - y)[Math.floor(frames.length * 0.9)];
    segs = segs.filter(([x, y]) => {
      if (dbOf(x, y) >= loud - 8) return true;
      // đoạn nhỏ tiếng: nghe lại riêng xem có lời thật không
      const cw = path.join(os.tmpdir(), `vk-vadc-${process.pid}.wav`);
      run("ffmpeg", ["-v", "error", "-y", "-ss", String(x), "-t", String(y - x), "-i", wav, "-af", "apad=pad_dur=0.4", cw]);
      const t = spawnSync("whisper-cli", ["-m", WHISPER_MODEL, "-f", cw, "-l", "vi", "-np", "-nt"], { encoding: "utf8" }).stdout.trim();
      fs.rmSync(cw, { force: true });
      const real = t.replace(/[\s.…,!?\-♪]/g, "").length >= 2 && !JUNK.test(t);
      if (!real) log(`🔇 Bỏ đoạn ${x.toFixed(2)}–${y.toFixed(2)}s: tiếng ồn nền (máy nghe lời bịa "${t.slice(0, 40)}")`);
      return real;
    });
    // VAD bỏ sót lời nằm dưới nhạc nền (sự cố 02/12/2026 clone-1796143920317: nói liền 39s, VAD chỉ thấy 8s đầu → cắt lặng còn 6s).
    // Khe "lặng" ≥1s mà vẫn to (gần mức lời) thì Whisper nghe lại khe đó (không VAD); có lời thật → giữ cả khe.
    const total = a.length / 16000, gaps = [];
    let prev = 0; for (const [x, y] of segs) { if (x - prev >= 1) gaps.push([prev, x]); prev = Math.max(prev, y); }
    if (total - prev >= 1) gaps.push([prev, total]);
    for (const [gx, gy] of gaps) {
      if (dbOf(gx, gy) < loud - 12) { log(`🔇 Khe ${gx.toFixed(2)}–${gy.toFixed(2)}s nhỏ tiếng (${dbOf(gx, gy).toFixed(1)} dB) → lặng thật`); continue; }
      // nghe từng khúc ≤8s: Whisper nghe khe dài toàn nhạc+lời hay bịa nguyên câu "đăng ký kênh"
      for (let x = gx; x < gy - 0.3; x += 8) {
        const y = Math.min(gy, x + 8), cw = path.join(os.tmpdir(), `vk-vadg-${process.pid}.wav`);
        run("ffmpeg", ["-v", "error", "-y", "-ss", String(x), "-t", String(y - x), "-i", wav, "-af", "apad=pad_dur=0.4", cw]);
        const t = spawnSync("whisper-cli", ["-m", WHISPER_MODEL, "-f", cw, "-l", "vi", "-np", "-nt"], { encoding: "utf8" }).stdout.trim();
        fs.rmSync(cw, { force: true });
        const that = t.split(/(?<=[.!?…])\s+/).filter((c) => !JUNK.test(c)).join(" "), chu = that.replace(/[\s.…,!?\-♪]/g, "").length;
        if (chu >= Math.max(6, (y - x) * 3)) { log(`👂 Nghe lại ${x.toFixed(2)}–${y.toFixed(2)}s: CÓ LỜI dưới nhạc ("${that.slice(0, 40)}") → giữ`); segs.push([r2(x), r2(y)]); }
      }
    }
    segs.sort((p, q) => p[0] - q[0]);
    return segs;
  } finally { fs.rmSync(wav, { force: true }); }
}
// voice gọn: bỏ ồn đầu/cuối + giữa, khoảng nghỉ giữa 2 đoạn nói > 0,35s rút còn 0,25s. Trả số giây sau khi gọn
function tightenVoice(file) {
  const segs = speechSegments(file), dur = probe(file).dur;
  if (!segs.length) return dur;
  const keep = [];
  segs.forEach(([x, y], i) => {
    const a = Math.max(0, x - 0.06), b = Math.min(dur, y + 0.08);
    const l = keep[keep.length - 1];
    if (l && a - l[1] < 0.25) l[1] = b; else keep.push([a, b]);
  });
  const cuts = [];
  let t = 0;
  for (const [a, b] of keep) { const gap = a - t; if (gap > (t === 0 ? 0.06 : 0.35)) cuts.push([r2(t === 0 ? 0 : t + 0.12), r2(t === 0 ? a : a - 0.12)]); t = b; }
  if (dur - t > 0.3) cuts.push([r2(t + 0.15), r2(dur)]);
  const real = cuts.filter(([a, b]) => b - a > 0.05);
  if (!real.length) return dur;
  const lost = real.reduce((t, [a, b]) => t + b - a, 0);
  if (lost > dur * 0.4) { log(`⚠ Đo giọng thật định cắt ${lost.toFixed(1)}/${dur.toFixed(1)}s — bất thường, giữ nguyên voice`); return dur; }
  log(`⏱️ Đo giọng thật: cắt ${real.length} đoạn ồn/lặng (${real.reduce((s, [a, b]) => s + b - a, 0).toFixed(1)}s), lời bắt đầu ngay giây đầu`);
  return r2(cutAudio(file, real, dur));
}

// VIDEO CÓ THOẠI (mọi template): đo giọng thật trên main.mp4 rồi cắt CẢ HÌNH LẪN TIẾNG: ồn đầu/cuối, khoảng chết, lần nói hỏng, chữ lặp do vấp, chữ đệm.
const FILLER_W = new Set(["ờ", "ơ", "ừm", "ừ", "ậm", "uhm", "um", "hmm", "ờm", "ừa"]);
function tightenTalking(dir, words, lang) {
  const src = path.join(dir, "main.mp4"), dur = probe(src).dur;
  const fk = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const rt = retakeScan(dir, src, words, lang);
  words = rt.words;
  for (const x of rt.retakes) log(`🔁 Phát hiện nói lại: "${x.text}" → "${x.again.slice(0, 60)}" (${x.a.toFixed(1)}–${x.b.toFixed(1)}s) — cắt lần đầu`);
  const cuts = rt.retakes.map((x) => [r2(Math.max(0, x.a - 0.05)), r2(x.b + 0.05)]);
  const drop = new Set(words.map((w, i) => (rt.retakes.some((x) => w.s >= x.a - 0.02 && w.e <= x.b + 0.02) ? i : -1)).filter((i) => i >= 0));
  // chữ lặp liền nhau do vấp ("gì gì gì gì", "cái cái") giữ chữ cuối; chữ đệm ờ/ừm bỏ
  for (let i = 0; i < words.length; i++) {
    const w = words[i], n = words[i + 1];
    const filler = FILLER_W.has(w.w.toLowerCase().replace(/[.,!?…]/g, ""));
    // lặp ≥ 3 lần = vấp chắc chắn; lặp 2 lần chỉ cắt khi có ngắt (từ láy như "từ từ", "nhanh nhanh" nói liền mạch thì giữ)
    let run_ = 1; while (words[i + run_] && fk(words[i + run_].w) === fk(w.w)) run_++;
    const rep = n && fk(w.w) && fk(w.w) === fk(n.w) && n.s - w.e < 0.5 && (run_ >= 3 || n.s - w.e >= 0.12 || (words[i - 1] && fk(words[i - 1].w) === fk(w.w)));
    if (!filler && !rep) continue;
    drop.add(i);
    cuts.push([r2(Math.max(0, w.s - 0.03)), r2(n ? Math.min(n.s - 0.02, w.e + 0.08) : w.e + 0.08)]);
    log(`✂️ ${filler ? "Chữ đệm" : "Chữ lặp do vấp"}: "${w.w}" lúc ${w.s.toFixed(1)}s`);
  }
  // khoảng chết theo giọng thật
  const segs = speechSegments(src);
  if (segs.length) {
    if (segs[0][0] > 0.2) cuts.push([0, r2(segs[0][0] - 0.06)]);
    for (let i = 1; i < segs.length; i++) if (segs[i][0] - segs[i - 1][1] > 0.45) cuts.push([r2(segs[i - 1][1] + 0.12), r2(segs[i][0] - 0.12)]);
    const last = segs[segs.length - 1][1];
    if (dur - last > 0.8) cuts.push([r2(last + 0.5), r2(dur)]);
  }
  const r = cuts.filter(([a, b]) => b - a > 0.04).sort((x, y) => x[0] - y[0]), ranges = [];
  for (const [a, b] of r) { const l = ranges[ranges.length - 1]; if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b); else ranges.push([a, b]); }
  const lost = ranges.reduce((t, [a, b]) => t + b - a, 0);
  if (!ranges.length) return { words, end: dur };
  if (lost > dur * 0.4) { log(`⚠ Định cắt ${lost.toFixed(1)}/${dur.toFixed(1)}s — bất thường, giữ nguyên video`); return { words, end: dur }; }
  cutMainVideo(dir, ranges, dur);
  const sh = (x) => { let d = 0; for (const [a, b] of ranges) { if (x >= b) d += b - a; else if (x > a) return a - d; } return x - d; };
  const out = words.filter((w, i) => !drop.has(i) && !ranges.some(([a, b]) => w.s >= a - 0.01 && w.e <= b + 0.01)).map((w) => ({ ...w, s: r2(sh(w.s)), e: r2(sh(w.e)) }));
  log(`⏱️ Đo giọng thật: cắt ${ranges.length} đoạn (${lost.toFixed(1)}s ồn/khoảng chết/nói hỏng/vấp) — cắt cả hình lẫn tiếng`);
  return { words: out, end: r2(probe(src).dur) };
}
// CẮT KHOẢNG CHẾT khi phụ đề có sẵn (SRT chuẩn — video Family, 06/11/2026: 8/8 video bị review trừ "khe lặng 0,5–1,5s").
// Máy đo giọng (VAD) hay bỏ sót giọng bi bô của bé → CHỈ cắt chỗ mà CẢ phụ đề lẫn VAD cùng im, chừa 0,15s mỗi bên, chỉ khe > 0,55s.
// 07/11/2026 (6 video Family kho 61–71đ, review vẫn trừ "im 1,1s trước câu chốt", "giọng bắt đầu 1,5s"): bản cũ chặn cắt khi mốc câu phụ đề
// nằm trong ±0,1s của khe VAD đệm 0,15s -> phụ đề lệch VAD vài chục ms là khe không bao giờ được cắt (MF-0020: 0 khe cắt). Nay:
// khe = chỗ CẢ 3 cùng im: VAD, phụ đề (trọn câu), độ to (quietSpans — giữ tiếng cười/phản ứng không lời). Khe > 0,45s rút còn 0,3s (chừa 0,15s mỗi bên).
// Đầu video: lặng > 0,45s trước tiếng/câu đầu thì cắt còn 0,15s (cổng onset family 0,9s). Đuôi giữ nguyên (phản ứng sau câu chốt).
function tightenSrtGaps(dir, words) {
  const src = path.join(dir, "main.mp4"), dur = probe(src).dur;
  const segs = speechSegments(src);
  if (!segs.length && !words.length) return { words, end: dur };
  const cau = [];
  for (let i = 0, st = null; i < words.length; i++) {
    if (st === null) st = words[i].s;
    if (/[.!?…]$/.test(words[i].w) || i === words.length - 1) { cau.push([st, words[i].e]); st = null; }
  }
  const qs = quietSpans(src, 0.2), on = [];   // đoạn có tiếng to (không im) = phần bù của quietSpans
  { let t = 0; for (const [a, b] of qs) { if (a - t > 0.02) on.push([t, a]); t = b; } if (dur - t > 0.02) on.push([t, dur]); }
  const ban = [...segs, ...cau, ...on].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]), hop = [];
  for (const [a, b] of ban) { const l = hop[hop.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else hop.push([a, b]); }
  if (!hop.length) return { words, end: dur };
  const cand = [];
  if (hop[0][0] > 0.45) cand.push([0, r2(hop[0][0] - 0.15)]);
  for (let i = 1; i < hop.length; i++) { const g = hop[i][0] - hop[i - 1][1]; if (g > 0.45) cand.push([r2(hop[i - 1][1] + 0.15), r2(hop[i][0] - 0.15)]); }
  // trần 15% thời lượng: ưu tiên khe dài nhất
  let ranges = [], tong = 0;
  for (const c of [...cand].sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))) if (tong + c[1] - c[0] <= dur * 0.15) { ranges.push(c); tong += c[1] - c[0]; }
  ranges = ranges.filter(([a, b]) => b - a > 0.08).sort((x, y) => x[0] - y[0]);
  const lost = ranges.reduce((t, [a, b]) => t + b - a, 0);
  if (!ranges.length) { log("⏱️ Khoảng chết: không có khe nào chắc chắn im (giọng đo + phụ đề + độ to) — giữ nguyên"); return { words, end: dur }; }
  cutMainVideo(dir, ranges, dur);
  const sh = (x) => { let d = 0; for (const [a, b] of ranges) { if (x >= b) d += b - a; else if (x > a) return a - d; } return x - d; };
  log(`⏱️ Cắt ${ranges.length} khoảng chết (giọng đo + phụ đề cùng im, ${lost.toFixed(1)}s): ${ranges.map(([a, b]) => `${a.toFixed(1)}–${b.toFixed(1)}s`).join(", ")}`);
  return { words: words.map((w) => ({ ...w, s: r2(sh(w.s)), e: r2(sh(w.e)) })), end: r2(probe(src).dur) };
}
// cắt các khoảng khỏi main.mp4 (hình + tiếng cùng lúc)
function cutMainVideo(dir, ranges, dur) {
  const src = path.join(dir, "main.mp4");
  const keep = []; let t = 0;
  for (const [a, b] of ranges) { if (a - t > 0.04) keep.push([t, a]); t = b; }
  if (dur - t > 0.04) keep.push([t, dur]);
  const parts = keep.flatMap(([a, b], i) => [`[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${i}]`, `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${r2(Math.max(0, b - a - 0.012))}:d=0.012[a${i}]`]);
  parts.push(keep.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${keep.length}:v=1:a=1[v][a]`);
  fs.writeFileSync(path.join(dir, ".tight-filter.txt"), parts.join(";\n"));
  const tmp = path.join(dir, ".main-tight.mp4");
  run("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex_script", path.join(dir, ".tight-filter.txt"), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp]);
  fs.rmSync(path.join(dir, ".tight-filter.txt"), { force: true });
  fs.renameSync(tmp, src);
  fs.rmSync(path.join(dir, ".timemap.json"), { force: true }); // giờ gốc không còn khớp
  return r2(probe(src).dur);
}
// câu đắt nhất phát trước ở 0s (cả hình lẫn tiếng), câu gốc vẫn ở chỗ cũ. Trả số giây thêm vào đầu
function prependTeaserVideo(dir, a, b) {
  const src = path.join(dir, "main.mp4"), tmp = path.join(dir, ".main-teaser.mp4");
  run("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex",
    `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[tv];[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=out:st=${r2(b - a - 0.04)}:d=0.04[ta];[0:v]setpts=PTS-STARTPTS[mv];[0:a]asetpts=PTS-STARTPTS[ma];[tv][ta][mv][ma]concat=n=2:v=1:a=1[v][a]`,
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp]);
  fs.renameSync(tmp, src);
  fs.rmSync(path.join(dir, ".timemap.json"), { force: true });
  return r2(b - a);
}

// NẮN GIỜ CHỮ THEO ÂM THANH THẬT: chữ Whisper ghi bắt đầu giữa chỗ ngắt hơi -> dời tới lúc giọng vào lại (phụ đề/chữ nhấn không chạy trước giọng)
function alignWords(words, src) {
  if (!words.length || !fs.existsSync(src)) return words;
  const pauses = quietSpans(src, 0.12);
  let n = 0;
  for (const w of words) {
    const p = pauses.find(([a, b]) => w.s >= a - 0.02 && w.s < b - 0.03);
    if (p && w.e > p[1] + 0.03) { w.s = r2(p[1]); n++; }
    const q = pauses.find(([a, b]) => w.e > a + 0.03 && w.e <= b + 0.02 && w.s < a);
    if (q) w.e = r2(q[0]);
  }
  if (n) log(`🎯 Nắn giờ ${n} chữ theo âm thanh thật (máy nghe lời ghi sớm hơn giọng)`);
  return words;
}
// điểm cắt bám chỗ ngắt hơi gần nhất (không cắt giữa chữ): dir -1 = lấy cuối chỗ ngắt trước t, +1 = đầu chỗ ngắt sau t
function snapPause(t, src, dir, win = 0.9) {
  const ps = quietSpans(src, 0.08);
  const c = ps.filter(([a, b]) => (dir < 0 ? b <= t + win && b >= t - win : a >= t - win && a <= t + win));
  if (!c.length) return t;
  const best = c.reduce((x, y) => (Math.abs((dir < 0 ? y[1] : y[0]) - t) < Math.abs((dir < 0 ? x[1] : x[0]) - t) ? y : x));
  return r2(dir < 0 ? Math.max(0, best[1] - 0.04) : best[0] + 0.06);
}

function retakeScan(dir, src, words, lang) {
  const sil = quietSpans(src);
  const total = probe(src).dur;
  const chunks = []; let t = 0;
  for (const [a, b] of sil) { if (a - t > 0.15) chunks.push([t, a]); t = b; }
  if (total - t > 0.15) chunks.push([t, total]);
  const sus = words.filter((w) => w.e - w.s > 0.6 && !/[.!?…]$/.test(w.w) && sil.some(([a, b]) => Math.min(b, w.e) - Math.max(a, w.s) >= 0.2));
  const fk = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const listen = (a, b) => {
    const wav = path.join(dir, ".chunk.wav");
    run("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, a - 0.05)), "-t", String(b - a + 0.1), "-i", src, "-ac", "1", "-ar", "16000", "-af", "apad=pad_dur=0.3", wav]);
    run("whisper-cli", ["-m", WHISPER_MODEL, "-f", wav, "-l", lang, "-ojf", "-of", path.join(dir, ".chunk"), "-ml", "1", "-sow", "-np", "-mc", "0"]);
    const raw = JSON.parse(fs.readFileSync(path.join(dir, ".chunk.json"), "utf8"));
    fs.rmSync(wav, { force: true }); fs.rmSync(path.join(dir, ".chunk.json"), { force: true });
    return raw.transcription.map((x) => ({ w: x.text.trim(), s: r2(a - 0.05 + x.offsets.from / 1000), e: r2(a - 0.05 + x.offsets.to / 1000) })).filter((x) => x.w && !/^[\[(]/.test(x.w))
      .map((x) => ({ ...x, s: Math.max(a, x.s), e: Math.min(b, Math.max(x.e, x.s + 0.05)) }));
  };
  const retakes = [];
  let out = words;
  // cách 1 (chắc nhất): theo các đoạn GIỌNG THẬT đo được — đoạn ngắn (≤ 2,5s) mà đoạn kế mở đầu y hệt = lần nói hỏng
  // đoạn giọng = tách theo CẢ bộ dò giọng (Silero) lẫn độ to: Silero hay gộp 2 lần nói khi chỗ ngắt có tiếng thở, đo độ to thì tách được
  let vs = speechSegments(src);
  for (const [qa, qb] of sil) vs = vs.flatMap(([a, b]) => (qa > a + 0.3 && qb < b - 0.3 ? [[a, r2(qa)], [r2(qb), b]] : [[a, b]]));
  for (let k = 0; k + 1 < vs.length; k++) {
    const [a1, b1] = vs[k], [a2, b2] = vs[k + 1];
    if (b1 - a1 > 2.5 || a2 - b1 > 1.5) continue;
    const h1 = listen(a1, b1), h2 = listen(a2, Math.min(b2, a2 + 3.5));
    const A = h1.map((x) => fk(x.w)), B = h2.map((x) => fk(x.w));
    const n = Math.min(A.length, 3);
    if (n >= 2 && A.slice(0, n).every((x, j) => x === B[j])) {
      retakes.push({ a: a1, b: b1, text: h1.map((x) => x.w).join(" "), again: h2.map((x) => x.w).join(" ") });
      const e2 = Math.min(b2, a2 + 3.5);
      out = [...out.filter((x) => x.e <= a1 - 0.1 || x.s >= e2 + 0.05), ...h1, ...h2.filter((x) => x.e <= e2)].sort((p, q) => p.s - q.s);
    }
  }
  if (retakes.length) return { words: out, retakes };
  for (const w of sus) {
    // các đoạn nói phủ quanh chữ nghi (cả đoạn ngay trước nó)
    const idx = chunks.map((c, i) => [c, i]).filter(([c]) => c[1] > w.s + 0.05 && c[0] < w.e + 0.2).map(([, i]) => i);
    if (idx.length < 2) continue;
    const region = idx.map((i) => chunks[i]);
    const a = region[0][0], b = region[region.length - 1][1];
    const heard = region.map(([x, y]) => listen(x, y));
    if (heard.some((h) => !h.length)) continue;
    // thay chữ vùng [a,b] bằng chữ nghe lại từng đoạn
    out = [...out.filter((x) => x.e <= a - 0.1 || x.s >= b + 0.1), ...heard.flat()].sort((p, q) => p.s - q.s);
    for (let k = 0; k + 1 < heard.length; k++) {
      const A = heard[k].map((x) => fk(x.w)), B = heard[k + 1].map((x) => fk(x.w));
      const n = Math.min(A.length, 3);
      if (A.length >= 2 && n >= 2 && A.slice(0, n).every((x, j) => x === B[j])) retakes.push({ a: region[k][0], b: region[k][1], text: heard[k].map((x) => x.w).join(" "), again: heard[k + 1].map((x) => x.w).join(" ") });
    }
  }
  return { words: out, retakes };
}

// Sửa tên riêng hay nghe sai (config.json -> fixPhrases: [["kho sĩ sisu", "Kho Sỉ Shin Su"], …]) — giữ số chữ & giờ
function fixPhrases(words) {
  const norm = (w) => w.toLowerCase().replace(/[.,!?…:;]+$/, "");
  for (const [from, to] of [...(PUBLIC ? [] : CONFIG.fixPhrases ?? []), ...HOC.fixPhrases]) {
    const f = from.toLowerCase().split(/\s+/), t = to.split(/\s+/);
    for (let i = 0; i + f.length <= words.length; i++) {
      if (!f.every((x, j) => norm(words[i + j].w) === x)) continue;
      const tail = words[i + f.length - 1].w.match(/[.,!?…:;]+$/)?.[0] ?? "";
      f.forEach((_, j) => { words[i + j].w = j < f.length - 1 ? t[j] ?? "" : t.slice(j).join(" ") + tail; words[i + j].fixed = true; });
      // chữ thay rỗng (cụm mới ngắn hơn) -> gộp giờ vào chữ kế
      for (let j = f.length - 2; j >= 0; j--) if (!words[i + j].w) { words[i + j + 1].s = words[i + j].s; words.splice(i + j, 1); }
    }
  }
  return words;
}

// Whisper hay "bịa" câu rác khi chỉ có nhạc: câu YouTube quen thuộc, hoặc 1 chữ kéo dài vài giây.
let junkSecs = 0; // số giây câu bịa của lần bóc lời gần nhất
const JUNK = /(subscribe|đăng ký kênh|đăng kí kênh|ghiền mì gõ|like và share|cảm ơn các bạn đã (theo dõi|xem)|hẹn gặp lại các bạn|la la school|nhấn chuông|bấm chuông|kênh youtube)/i;
function dropHallucination(words) {
  const sents = sentences(words);
  const keep = sents.filter((st) => {
    const avg = (st.end - st.start) / st.words.length;
    const longest = Math.max(...st.words.map((w) => w.e - w.s));
    return !JUNK.test(st.text) && avg < 1.2 && longest < 2.5;
  });
  const dropped = sents.length - keep.length;
  junkSecs = sents.filter((st) => !keep.includes(st)).reduce((t, st) => t + st.end - st.start, 0);
  if (dropped) log(`⚠ Bỏ ${dropped} câu nghi Whisper bịa (nhạc / không có lời rõ)`);
  return keep.flatMap((st) => st.words);
}

function sentences(words) {
  const out = [];
  let cur = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    // chữ hoa = đầu câu mới, trừ tên riêng đã sửa (Kho Sỉ Shin Su…) hoặc chữ hoa nằm liền mạch giữa câu
    const upper = w.w[0] !== w.w[0].toLowerCase() && !w.fixed && !(prev?.fixed);
    if (cur.length && (upper || /[.!?…]$/.test(prev.w) || w.s - prev.e > 0.6)) { out.push(cur); cur = []; }
    cur.push(w);
  });
  if (cur.length) out.push(cur);
  return out.map((ws) => ({ words: ws, start: ws[0].s, end: ws[ws.length - 1].e, text: ws.map((x) => x.w).join(" ").replace(/[,.]$/, "") }));
}

const STOPW = new Set(["là", "của", "và", "mà", "thì", "có", "các", "những", "cái", "tại", "ở", "với", "cho", "để", "nào", "rất", "vô", "đồ", "một", "1", "được", "cũng"]);
// phụ đề NGẮT DÒNG THÔNG MINH (AI Video Studio captions.py, MIT © Nguyễn Tất Kiểm): không cắt đôi từ ghép ("chúng | ta"),
// ưu tiên dấu câu/khoảng nghỉ — 28 dự án thật: cắt đôi từ ghép 8 → 0. Lỗi thì quay về cách cũ.
function pagesFor(sents, per, maxChars = 20) {
  try { const r = pagesForSmart(sents, per, maxChars); if (Array.isArray(r) && r.length) return r; } catch (e) { log(`⚠ ngắt dòng thông minh lỗi (${e.message}) — dùng cách cũ`); }
  return pagesForCu(sents, per, maxChars);
}
function pagesForCu(sents, per, maxChars = 20) {
  const pages = [];
  for (const s of sents) {
    let chunk = [];
    const flush = () => { if (chunk.length) pages.push(chunk.length); chunk = []; };
    for (const w of s.words) {
      const len = [...chunk, w].map((x) => x.w).join(" ").length;
      if (chunk.length >= per || (chunk.length && len > maxChars)) {
        // không để trang kết thúc bằng chữ nối (là, của, và, thì…) -> chuyển chữ đó sang trang sau cho tròn cụm nghĩa
        const lastW = chunk[chunk.length - 1];
        if (chunk.length > 1 && lastW && STOPW.has(lastW.w.toLowerCase().replace(/[.,!?…]/g, ""))) { chunk.pop(); flush(); chunk.push(lastW); }
        else flush();
      }
      chunk.push(w);
    }
    // tránh trang lẻ 1 chữ: mượn 1 chữ của trang trước (3+1 -> 2+2)
    if (chunk.length === 1 && s.words.length > 2 && pages[pages.length - 1] > 2) { pages[pages.length - 1] -= 1; chunk = [null, null]; }
    flush();
    chunk = [];
  }
  return pages;
}

// ---------------- Bước 3: dựng edit.json từ công thức tuyến ----------------
function resolveTokens(val, ctx) {
  if (Array.isArray(val)) return val.map((v) => resolveTokens(v, ctx));
  if (val && typeof val === "object") return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, resolveTokens(v, ctx)]));
  if (typeof val !== "string") return val;
  const m = val.match(/^\$(end|s(\d+)\.(start|end)|[\d.]+)([+-][\d.]+)?$/);
  if (m) {
    let base;
    if (m[1] === "end") base = ctx.end;
    else if (m[2]) { const s = ctx.sents[Number(m[2]) - 1]; base = s ? s[m[3]] : (m[3] === "start" ? 0 : Math.min(2, ctx.end)); }
    else base = Number(m[1]);
    return r2(Math.max(0, Math.min(ctx.end, base + Number(m[4] ?? 0))));
  }
  return val.replace(/\{\{s(\d+)(\.upper)?(\.short)?\}\}/g, (_, n, up, sh) => {
    const s = ctx.sents[Number(n) - 1];
    let t = s ? s.text : "";
    if (sh) { const ws = t.split(/\s+/); if (ws.length > 6) t = ws.slice(0, 6).join(" ").replace(/[,.]$/, "") + "…"; t = t.toUpperCase(); }
    return up ? t.toUpperCase() : t;
  });
}

function buildRecipe(preset, ctx) {
  const o = preset.options ?? {};
  const layers = [];
  for (const l of preset.layers) {
    if (l.type === "$video") {
      const zooms = [];
      const scales = o.autoZoom ?? [];
      const zStart = resolveTokens(o.zoomStart ?? "$0", ctx);
      if (scales.length) {
        const cuts = ctx.sents.map((s) => s.start).filter((t) => t >= zStart - 0.01);
        const pts = [zStart, ...cuts.filter((t) => t > zStart + 0.3), ctx.end];
        for (let i = 0; i < pts.length - 1; i++) {
          const sc = scales[i % scales.length];
          zooms.push({ from: r2(pts[i]), to: r2(pts[i + 1]), scale: sc, scaleEnd: r2(sc * 1.03), x: 0.5, y: o.zoomY ?? 0.45 });
        }
      }
      const { type: _t, ...extra } = l; // thuộc tính thêm của tuyến (look, vignette…) giữ lại
      layers.push({ type: "video", note: "video chính (đã cắt lặng/tăng tốc)", ...extra, src: "main.mp4", from: 0, to: r2(ctx.end), zooms, motion_source: "preset-auto", shakes: [] });
    } else if (l.type === "$products") {
      layers.push(...productLayers(l, ctx));
    } else if (l.type === "$captions") {
      if (!ctx.words.length) continue;
      const c = o.captions ?? {};
      layers.push({ type: "captions", note: "phụ đề — sửa chữ ở 'w', từ khoá thêm \"k\": true", ...(c.style ? { style: c.style } : {}), top: c.top ?? 1130, size: c.size ?? 86, uppercase: c.uppercase ?? true,
        pages: pagesFor(ctx.sents, c.wordsPerPage ?? 3, c.maxChars ?? Math.floor(1000 / ((c.size ?? 86) * 0.8))), words: ctx.words.map(({ fixed, ...w }) => w) });
    } else {
      // lớp gắn với câu thứ N mà video không đủ câu -> tắt (tránh dồn hết về 0–2s đè lên hook)
      const need = Math.max(0, ...[...JSON.stringify(l).matchAll(/\$s(\d+)\.|\{\{s(\d+)/g)].map((m) => Number(m[1] ?? m[2])));
      const r = resolveTokens(l, ctx);
      if (need > ctx.sents.length && r.enabled !== false) { r.enabled = false; r.note = `${r.note ? r.note + " · " : ""}tự tắt: video chỉ có ${ctx.sents.length} câu, lớp này cần câu ${need}`; }
      layers.push(r);
    }
  }
  // hook không quá 3 giây (câu đầu dài thì hook vẫn ngắn gọn)
  for (const l of layers) if (l.type === "hook" && typeof l.to === "number") l.to = r2(Math.min(l.to, 3));
  // chữ mẫu "✏️" (chờ chủ điền) không bao giờ lên video: hook bỏ dòng mẫu, lớp khác tắt sẵn kèm ghi chú
  for (const l of layers) {
    const { note, ...body } = l;
    if (l.enabled === false || !JSON.stringify(body).includes("✏️")) continue;
    if (l.type === "hook") { for (const k of ["line1", "line2"]) if (String(l[k] ?? "").includes("✏️")) delete l[k]; if (l.line1 || l.line2) continue; }
    l.enabled = false;
    l.note = `${note ? note + " · " : ""}TẮT SẴN: còn chữ mẫu ✏️ — điền chữ thật rồi bật`;
  }
  const spec = preset.layers.find((l) => l.type === "$products");
  return { edit_energy:energySnapshot(), tuyen: preset.name, format: { width: W, height: H, fps: FPS }, duration: r2(ctx.end), theme: preset.theme ?? {},
    ...(spec ? { products: ctx.products ?? [], productSpec: (({ type, ...x }) => x)(spec) } : {}), layers };
}

// ---------------- Review cửa hàng: sản phẩm theo lời + cảnh theo voice ----------------
// bỏ dấu + ký tự lạ để so khớp (Whisper hay sai dấu: "nồi chiên" / "nồi chiến")
const fold = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Whisper hay lẫn phụ âm/vần gần nhau: x/s, d/gi/r/v, tr/ch, ngh/ng, gh/g, k/q/c, y/i -> quy về 1 dạng khi so
const phon = (tok) => tok.replace(/^tr/, "ch").replace(/^gi/, "d").replace(/^[rv]/, "d").replace(/^x/, "s").replace(/^ngh/, "ng").replace(/^gh/, "g").replace(/^[kq]/, "c").replace(/y/g, "i");
const phonKey = (k) => k.split(" ").map(phon).join(" ");
// cách gọi: tên + cách gọi anh điền + tên bỏ thông số (5L, 3 đáy…) — khớp theo dạng đã quy âm
const productKeys = (p) => [...new Set([p.name, p.name.replace(/\S*\d\S*.*$/, ""), ...(p.aliases ?? [])].map(fold).filter((k) => k.length >= 2))];
// thêm 2 chữ đầu của tên làm cách gọi nếu không trùng món khác (vd "máy xay" của "Máy xay sinh tố")
function withShortKeys(products) {
  const head = (p) => p.name.trim().split(/\s+/).slice(0, 2).join(" ");
  const cnt = {};
  products.forEach((p) => { const h = fold(head(p)); if (h.includes(" ")) cnt[h] = (cnt[h] ?? 0) + 1; });
  return products.map((p) => (cnt[fold(head(p))] === 1 ? { ...p, aliases: [...new Set([...(p.aliases ?? []), head(p)])] } : p));
}
// phụ đề: chữ Whisper nghe sai tên món ("mái sai" -> "máy xay") sửa theo đúng tên trong bảng; số chữ không đổi nên giờ + trang giữ nguyên
function fixProductWords(words, products) {
  const keys = withShortKeys(products).flatMap((p) => [p.name, p.name.replace(/\S*\d\S*.*$/, ""), ...(p.aliases ?? [])])
    .map((o) => o.trim()).filter(Boolean).map((o) => ({ orig: o.split(/\s+/), toks: phonKey(fold(o)).split(" ") }))
    .filter((k) => k.toks[0] && k.orig.length === k.toks.length).sort((a, b) => b.toks.length - a.toks.length);
  const fw = words.map((w) => phonKey(fold(w.w)));
  const used = new Array(words.length).fill(false);
  let n = 0;
  for (const k of keys) for (let i = 0; i + k.toks.length <= words.length; i++) {
    if (k.toks.some((t, j) => used[i + j] || fw[i + j] !== t)) continue;
    k.toks.forEach((_, j) => {
      const w = words[i + j], tail = w.w.match(/[.,!?…:;]+$/)?.[0] ?? "", core = w.w.slice(0, w.w.length - tail.length);
      let to = k.orig[j].replace(/[.,!?…:;]+$/, "");
      to = core[0] && core[0] !== core[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to.toLowerCase();
      if (to !== core) { w.w = to + tail; n++; }
      used[i + j] = true;
    });
  }
  if (n) log(`Sửa ${n} chữ phụ đề theo tên sản phẩm (Whisper nghe sai)`);
  return words;
}
const productHint = (products) => products.flatMap((p) => [p.name, ...(p.aliases ?? [])]).join(", ");
// "890000" -> "890.000đ"; chữ khác ("890k", "Liên hệ") giữ nguyên
const fmtPrice = (v) => { const t = String(v ?? "").trim(); return /^\d{4,}$/.test(t) ? Number(t).toLocaleString("vi-VN") + "đ" : t; };
// đọc bảng sản phẩm: JSON [{name, price, aliases}] hoặc CSV/TSV "tên, giá, cách gọi 1; cách gọi 2"
function readProducts(file) {
  const txt = fs.readFileSync(file, "utf8").trim();
  if (txt.startsWith("[")) return normProducts(JSON.parse(txt));
  return normProducts(txt.split(/\r?\n/).map((l) => l.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.replace(/^"|"$/g, "").trim()))
    .filter((c) => c[0] && !/^(t[eê]n|name)$/i.test(c[0])).map(([name, price, aliases]) => ({ name, price, aliases: (aliases ?? "").split(/[;|]/) })));
}
const normProducts = (list) => (Array.isArray(list) ? list : []).map((p) => ({
  name: String(p.name ?? "").trim().slice(0, 80), price: String(p.price ?? "").trim().slice(0, 30),
  aliases: (Array.isArray(p.aliases) ? p.aliases : String(p.aliases ?? "").split(/[;|,]/)).map((a) => String(a).trim()).filter(Boolean).slice(0, 12),
  ...(p.clips ? { clips: p.clips } : {}),
})).filter((p) => p.name).slice(0, 60);
// mọi lần nhắc tới sản phẩm trong lời: [{pi, s, e}] theo thời gian (cụm dài khớp trước, 1 chữ không thuộc 2 sản phẩm)
function productHits(words, products) {
  const fw = words.flatMap((w) => [phonKey(fold(w.w))]);
  const keys = withShortKeys(products).flatMap((p, pi) => productKeys(p).map((k) => ({ pi, toks: phonKey(k).split(" ") }))).sort((a, b) => b.toks.length - a.toks.length);
  const used = new Array(words.length).fill(false), hits = [];
  for (const { pi, toks } of keys) {
    for (let i = 0; i + toks.length <= fw.length; i++) {
      if (toks.some((t, j) => used[i + j] || fw[i + j] !== t)) continue;
      toks.forEach((_, j) => (used[i + j] = true));
      hits.push({ pi, s: words[i].s, e: words[i + toks.length - 1].e });
    }
  }
  return hits.sort((a, b) => a.s - b.s);
}
// thẻ tên + giá đúng lúc nói tới từng sản phẩm (lần đầu nhắc), kèm tem giá + tiếng "pop"
function productLayers(spec, ctx) {
  const prods = ctx.products ?? [];
  if (!prods.length || !ctx.words.length) return [];
  const seen = new Set(), first = [];
  for (const h of productHits(ctx.words, prods)) if (!seen.has(h.pi)) { seen.add(h.pi); first.push(h); }
  const n = first.length, out = [];
  first.forEach((h, i) => {
    const p = prods[h.pi], price = fmtPrice(p.price);
    const next = first[i + 1]?.s ?? ctx.end;
    const from = r2(Math.max(0, h.s - 0.1));
    const to = r2(Math.min(ctx.end, Math.max(from + 1.5, Math.min(from + (spec.dur ?? 3.2), next - 0.15))));
    const role = [spec.count !== false && n > 1 ? `Món ${i + 1}/${n}` : "", price].filter(Boolean).join(" · ");
    out.push({ type: "lowerThird", auto: "product", note: `Sản phẩm "${p.name}" — tự gắn lúc nói tới`, ...(spec.card ?? {}), name: p.name, role, from, to });
    if (price && spec.tag) out.push({ type: "priceTag", auto: "product", note: `Tem giá ${p.name}`, ...spec.tag, text: price, from, to });
    if (spec.sfx) out.push({ type: "sfx", auto: "product", at: from, src: spec.sfx, volume: spec.sfxVolume ?? 0.5 });
  });
  const miss = prods.filter((_, pi) => !seen.has(pi)).map((p) => p.name);
  if (miss.length) log(`⚠ Không nghe thấy tên: ${miss.join(", ")} — thêm "cách gọi" trong bảng sản phẩm rồi bấm Gắn lại`);
  return out;
}

// ---- chế độ lồng voice: clip đặt tên theo sản phẩm (noi-chien.mp4, noi-chien-2.mp4…), clip chung-*.mp4 cho đoạn không nói sản phẩm ----
const CLIP_DIR = "clips";
function clipCatalog(dir) {
  const d = path.join(dir, CLIP_DIR);
  return fs.readdirSync(d).filter((f) => /\.(mp4|mov|qt|m4v|webm|mkv|3gp|3g2|avi|mts|m2ts|hevc|mpg|mpeg)$/i.test(f)).sort().map((f) => {
    const i = probe(path.join(d, f));
    const key = slug(path.basename(f, path.extname(f))).replace(/-\d+$/, "");
    return { file: f, key, general: /^(chung|tong-quan|canh-chung)/.test(key), dur: i.dur, w: i.w, h: i.h, hasAudio: i.hasAudio };
  });
}
// tên file kiểu máy quay/điện thoại (IMG_1234, VID_2026…, DSC…, mã số) -> không mang nghĩa sản phẩm
const cameraName = (key) => /^(img|vid|dsc|dscn|mvi|pxl|gopr|dji|mov|video|clip|screen|screenrecording|rpreplay|ghi-man-hinh|snapchat|zalo|fb|facebook|tiktok|capcut|z\d|\d)/.test(key) || !/[a-z]{3}/.test(key.replace(/\d+/g, ""));
// thứ tự món được nhắc lần đầu trong lời
const mentionOrder = (words, products) => { const seen = new Set(), order = []; for (const h of productHits(words, products)) if (!seen.has(h.pi)) { seen.add(h.pi); order.push({ pi: h.pi, s: h.s }); } return order; };

// AI nhìn 3 khung hình mỗi clip -> clip quay món nào (1 lần gọi cho mọi clip). Khách chỉ dùng khi có API key riêng.
function aiLabelClips(dir, clips, products) {
  if (!clips.length || !products.length) return {};
  if (PUBLIC && !process.env.VK_USER_ANTHROPIC_API_KEY) return {};
  const bin = process.env.CLAUDE_BIN || [path.join(os.homedir(), ".local/bin/claude"), "/opt/homebrew/bin/claude"].find((f) => fs.existsSync(f));
  if (!bin) return {};
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-label-"));
  try {
    const content = [];
    clips.forEach((c, i) => {
      const f = path.join(tmp, `${i}.jpg`), src = path.join(dir, CLIP_DIR, c.file);
      const at = [0.2, 0.5, 0.8].map((x) => String(r2(c.dur * x)));
      spawnSync("ffmpeg", ["-v", "error", "-y", ...at.flatMap((t) => ["-ss", t, "-i", src]), "-filter_complex", "[0:v]scale=240:-2,setsar=1[a];[1:v]scale=240:-2,setsar=1[b];[2:v]scale=240:-2,setsar=1[c];[a][b][c]hstack=3", "-frames:v", "1", "-q:v", "5", f]);
      if (!fs.existsSync(f)) return;
      content.push({ type: "text", text: `Clip ${i + 1}:` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(f).toString("base64") } });
    });
    content.push({ type: "text", text: `Danh sách sản phẩm của cửa hàng:\n${products.map((p, j) => `${j + 1}. ${p.name}`).join("\n")}\n\nMỗi clip ở trên (3 khung hình cạnh nhau) đang quay CHỦ YẾU sản phẩm nào trong danh sách? Ghi số thứ tự sản phẩm. Cảnh chung (mặt tiền, toàn cảnh tiệm, kệ nhiều món, người đứng nói) hoặc không chắc chắn thì ghi 0. Chỉ trả về đúng 1 JSON, vd {"1": 2, "2": 0}` });
    const env = { ...process.env };
    if (PUBLIC) { delete env.CLAUDE_CODE_OAUTH_TOKEN; env.ANTHROPIC_API_KEY = process.env.VK_USER_ANTHROPIC_API_KEY; }
    const r = spawnSync(bin, ["-p", "--model", process.env.VK_VISION_MODEL || "sonnet", "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "", "--no-session-persistence",
      "--system-prompt", "Bạn nhận diện sản phẩm gia dụng trong ảnh cửa hàng. Chỉ trả lời JSON.", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
      { input: JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n", encoding: "utf8", env, cwd: tmp, timeout: 180e3, maxBuffer: 1 << 26 });
    let res = null;
    for (const l of String(r.stdout || "").split("\n")) { try { const j = JSON.parse(l); if (j.type === "result") res = j; } catch {} }
    if (!res || res.is_error) { log(`⚠ AI nhận clip không chạy được — đoán theo thứ tự quay`); return {}; }
    const m = JSON.parse(String(res.result).match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    const out = {};
    clips.forEach((c, i) => { const v = Number(m[i + 1] ?? m[String(i + 1)]); if (v === 0) out[c.file] = "chung"; else if (products[v - 1]) out[c.file] = products[v - 1].name; });
    log(`AI xem ${clips.length} clip → nhận ra ${Object.values(out).filter((x) => x !== "chung").length} clip sản phẩm${res.total_cost_usd ? ` (~${res.total_cost_usd.toFixed(3)} USD)` : ""}`);
    return out;
  } catch (e) { log(`⚠ AI nhận clip lỗi: ${e.message}`); return {}; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// Gán clip -> món. Ưu tiên: chọn tay > tên file > AI xem hình > đoán theo thứ tự quay. Trả { products (kèm clips), labels: {file: {label, by}} }
function linkClips(products, catalog, { map = {}, cached = {}, words = [], ai = true, dir = null } = {}) {
  const prods = products.map((p) => ({ ...p, clips: [] }));
  const find = (nm) => prods.findIndex((p) => fold(p.name) === fold(nm));
  const labels = {};
  for (const c of catalog) {
    const m = map[c.file];
    if (m && (m === "chung" || find(m) >= 0)) { labels[c.file] = { label: m, by: "tay" }; continue; }
    if (c.general) { labels[c.file] = { label: "chung", by: "ten-file" }; continue; }
    if (!cameraName(c.key)) {
      const k = fold(c.key.replace(/-/g, " "));
      let pi = prods.findIndex((p) => productKeys(p).some((x) => x === k || x.includes(k) || k.includes(x)));
      if (pi < 0) { prods.push({ name: k.replace(/^./, (x) => x.toUpperCase()), price: "", aliases: [], clips: [] }); pi = prods.length - 1; log(`Thêm sản phẩm theo tên clip: "${prods[pi].name}" (sửa tên/giá trong tab 🛒 Sản phẩm)`); }
      labels[c.file] = { label: prods[pi].name, by: "ten-file" }; continue;
    }
    const old = cached[c.file];
    if (old?.by === "ai" && (old.label === "chung" || find(old.label) >= 0)) labels[c.file] = old; // đã hỏi AI lần trước, khỏi tốn lại
  }
  // AI xem hình các clip chưa rõ
  let un = catalog.filter((c) => !labels[c.file]);
  if (un.length && prods.length && ai && dir) for (const [f, lb] of Object.entries(aiLabelClips(dir, un, prods))) labels[f] = { label: lb, by: "ai" };
  // còn lại: đoán theo thứ tự quay (tên file máy quay tăng dần) ~ thứ tự món được nói
  un = catalog.filter((c) => !labels[c.file]);
  if (un.length) {
    const has = new Set(Object.values(labels).map((x) => x.label));
    const order = mentionOrder(words, prods).filter((o) => !has.has(prods[o.pi].name));
    const slots = [...(!has.has("chung") && (order[0]?.s ?? 0) > 2.5 && un.length > order.length ? ["chung"] : []), ...order.map((o) => prods[o.pi].name)];
    if (!slots.length) un.forEach((c) => (labels[c.file] = { label: "chung", by: "thu-tu" }));
    else un.forEach((c, i) => (labels[c.file] = { label: slots[Math.min(slots.length - 1, Math.floor((i * slots.length) / un.length))], by: "thu-tu" }));
    log(`Đoán ${un.length} clip theo thứ tự quay — kiểm tra ở tab 🎬 Cảnh`);
  }
  for (const c of catalog) { const lb = labels[c.file]?.label; const pi = lb && lb !== "chung" ? find(lb) : -1; if (pi >= 0) prods[pi].clips.push(c.file); }
  return { products: prods, labels };
}
// xếp cảnh: mỗi câu nói tới sản phẩm nào -> clip sản phẩm đó; câu không nhắc -> tiếp sản phẩm đang nói, đầu video -> clip chung.
// Câu dài chia thành nhiều cảnh ≤ maxShot giây, dùng lần lượt các clip/đoạn khác nhau cho đỡ lặp.
function assignScenes({ sents, words, end, products, catalog, labels = null, maxShot = 3.5 }) {
  const byFile = Object.fromEntries(catalog.map((c) => [c.file, c]));
  const group = (pi) => (pi == null ? general : (products[pi]?.clips ?? []).map((f) => byFile[f]).filter(Boolean));
  const all = catalog;
  const cursor = new Map(), rr = new Map();
  const general = catalog.filter((c) => (labels?.[c.file]?.label ?? (c.general ? "chung" : null)) === "chung");
  const shot = (g, key, need) => {
    const list = g.length ? g : general.length ? general : all; // món chưa có clip -> cảnh chung
    let idx = rr.get(key) ?? 0, out = [], left = need, guard = 0;
    while (left > 0.05 && guard++ < 60) {
      const c = list[idx % list.length];
      let ss = cursor.get(c.file) ?? Math.min(0.3, c.dur * 0.1);
      if (c.dur - ss < 0.8) ss = Math.min(0.3, c.dur * 0.1); // dùng hết clip -> quay lại đầu
      let d = Math.min(left, c.dur - ss, maxShot);
      if (left - d > 0 && left - d < 1 && c.dur - ss >= left) d = left; // không để lại mẩu < 1s
      out.push({ clip: c.file, ss: r2(ss), dur: r2(d) });
      cursor.set(c.file, ss + d); left -= d; idx++;
    }
    rr.set(key, idx);
    return out;
  };
  const hits = productHits(words, products);
  // mỗi câu thuộc món nào; câu nhắc nhiều món ("…máy xay…, còn món này là quạt…") thì cắt ngay đầu vế nhắc món sau
  const clauseStart = (t, floor) => {
    let s0 = Math.max(floor, t - 0.25);
    for (let i = words.length - 1; i > 0; i--) if (words[i].s <= t && words[i].s > floor && /[,;:]$/.test(words[i - 1].w)) { s0 = words[i].s; break; }
    return s0;
  };
  const spans = [];
  let cur = null;
  const base = sents.length ? sents.map((st, i) => ({ from: i ? st.start : 0, to: sents[i + 1]?.start ?? end, st })) : [{ from: 0, to: end, st: null }];
  for (const sp of base) {
    const hs = sp.st ? hits.filter((x) => x.s >= sp.st.start - 0.05 && x.s <= sp.st.end + 0.05) : [];
    let piece = { ...sp, pi: hs.length ? hs[0].pi : cur };
    for (const h of hs.slice(1)) {
      if (h.pi === piece.pi) continue;
      const cut = clauseStart(h.s, piece.from + 0.8);
      if (cut <= piece.from + 0.5) { piece.pi = h.pi; continue; }
      spans.push({ ...piece, to: cut });
      piece = { from: cut, to: sp.to, st: sp.st, pi: h.pi };
    }
    spans.push(piece);
    cur = piece.pi;
  }
  // gộp các câu liền nhau cùng món -> 1 đoạn
  const runs = [];
  for (const sp of spans) {
    const last = runs[runs.length - 1];
    if (last && last.pi === sp.pi) { last.to = sp.to; last.lines.push(sp.st?.text ?? ""); }
    else runs.push({ from: sp.from, to: sp.to, pi: sp.pi, lines: [sp.st?.text ?? ""] });
  }
  const scenes = [];
  for (const r of runs) {
    let t = r.from;
    for (const seg of shot(group(r.pi), r.pi ?? "chung", r.to - r.from)) {
      scenes.push({ from: r2(t), to: r2(Math.min(r.to, t + seg.dur)), clip: seg.clip, ss: seg.ss, product: r.pi != null ? products[r.pi].name : null, line: r.lines.join(" ").slice(0, 90) });
      t += seg.dur;
    }
  }
  if (scenes.length) scenes[scenes.length - 1].to = r2(end);
  return scenes;
}
// đo clip: sáng TB, vùng tối/sáng (10%/90%), ám màu, độ bão hoà
function clipLook(file) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `select='not(mod(n\\,15))',${hdrToSdr(file)}scale=160:-2,signalstats,metadata=print:file=-`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 24 });
  const avg = (k) => { const v = [...String(r.stdout + r.stderr).matchAll(new RegExp(`${k}=([\\d.]+)`, "g"))].map((m) => Number(m[1])); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return { y: avg("YAVG"), lo: avg("YLOW"), hi: avg("YHIGH"), u: avg("UAVG"), v: avg("VAVG"), sat: avg("SATAVG") };
}
// chỉnh màu từng clip theo thứ tự: phơi sáng → cân trắng → vùng sáng/tối → tương phản → bão hoà → khử nhiễu (clip tối) ; làm nét chung ở bước ghép
// mục tiêu: sáng ~118/255, dải 10–90% ~ 30→215, không ám màu, bão hoà vừa (giữ màu sản phẩm thật), các shot đồng nhất
// fy = sáng mặt nhân vật (0..1, faceLuma) — có mặt thì PHƠI SÁNG THEO MẶT (~60%) như editor chuyên nghiệp, không theo nền (06/11/2026)
function colorFix(l, fy = null) {
  if (!l?.y) return "";
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const g = fy != null && fy > 0.05 && fy < 0.98
    ? cl(1 + 0.6 * (Math.log(fy) / Math.log(0.6) - 1), 0.9, 1.15) // nhẹ tay: đi 60% quãng tới chuẩn, tối đa ±15% (mạnh hơn là bệt, nhạt da)
    : cl(1 + 0.6 * (Math.log(l.y / 255) / Math.log(118 / 255) - 1), 0.85, 1.35);
  // cân trắng kiểu "trung bình xám" dễ sai khi khung nhiều gỗ/da (kéo da sang xanh lạnh) → chỉ sửa khi ám màu rõ (> 10), nhẹ tay
  const wb = (d) => (Math.abs(d) > 10 ? cl((d - Math.sign(d) * 10) * 0.6, -6, 6) : 0);
  const du = wb(128 - l.u), dv = wb(128 - l.v);
  const spread = (l.hi ?? 215) - (l.lo ?? 30);
  const con = cl(1 + 0.5 * (185 / Math.max(60, spread) - 1), 0.95, 1.18);
  const sat = cl(1 + 0.5 * ((l.sat ? 32 / l.sat : 1) - 1), 0.95, 1.25);
  const curve = [(l.lo ?? 30) < 18 ? "0/0.03 0.25/0.27" : "0/0 0.25/0.25", "0.5/0.5", (l.hi ?? 215) > 205 || g > 1.05 ? "0.75/0.75 0.9/0.87 1/0.97" : "1/1"].join(" ");
  const dn = l.y < 90 ? "hqdn3d=2:1.5:4:3," : "";
  return `${dn}eq=gamma=${g.toFixed(3)}:contrast=${con.toFixed(3)}:saturation=${sat.toFixed(3)},lutyuv=u='clip(val+${du.toFixed(1)},16,240)':v='clip(val+${dv.toFixed(1)},16,240)',curves=all='${curve}',`;
}
// CHỐNG CHÁY SÁNG (05/11/2026, Sếp: video sau edit cháy sáng nhiều): lớp video trong edit.json được chỉnh màu bằng CSS filter
// (look + brightness + contrast) CHỒNG lên main.mp4 đã sửa màu → dễ đẩy vùng sáng (áo trắng, tường) lên 255.
// Đo 10% điểm sáng nhất của nguồn, mô phỏng filter, hạ contrast rồi brightness tới khi vùng sáng ≤ 0.90 (≈ 230/255).
const LOOK_BC = { warm: [1.03, 1.05], cool: [1.02, 1.05], vivid: [1, 1.12], bw: [1, 1.15], vintage: [1.05, 0.95], cinema: [0.95, 1.18], bright: [1.06, 1.03], dim: [0.85, 1.1] };
const HI_MAX = 0.9;
// multicam: tools/avs/multicam.py → {doan:[{from,to,cam}]} → 1 file chuyển góc (tiếng = trộn mic mọi máy, chuẩn hoá sau ở bước prep)
function multicamJoin(cams) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-multicam-")), plan = path.join(tmp, "doan.json");
  avsRun("multicam.py", [...cams, plan]);
  const { doan } = JSON.parse(fs.readFileSync(plan, "utf8"));
  const out = path.join(tmp, "multicam.mp4"), N = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p";
  const parts = doan.map((d, i) => `[${d.cam === "both" ? 0 : d.cam}:v]trim=start=${d.from}:end=${d.to},setpts=PTS-STARTPTS,${N}[v${i}]`);
  parts.push(doan.map((_, i) => `[v${i}]`).join("") + `concat=n=${doan.length}:v=1:a=0[v]`);
  parts.push(cams.map((_, i) => `[${i}:a]`).join("") + `amix=inputs=${cams.length}:normalize=0[a]`);
  fs.writeFileSync(path.join(tmp, "f.txt"), parts.join(";\n"));
  run("ffmpeg", ["-v", "error", "-y", ...cams.flatMap((c) => ["-i", c]), "-filter_complex_script", path.join(tmp, "f.txt"), "-map", "[v]", "-map", "[a]", "-shortest", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-c:a", "aac", "-b:a", "256k", out]);
  log(`🎥 Multicam: ${cams.length} máy, ${doan.length} đoạn chuyển góc theo người nói`);
  return out;
}
// bộ giải mã style viral (docs/style-bible, AI Video Studio): tuyến có options.style = "hype-cam" | "bubble" | "slate" → số đo chuẩn vào prompt AI đạo diễn
const styleBible = (preset) => { try { const st = preset?.options?.style; return st ? "\n\n# STYLE CHUẨN (" + st + ")\n" + styleNotes(st) : ""; } catch { return ""; } };
// ---------- AI Video Studio (MIT, © Nguyễn Tất Kiểm) → Video Kit: công cụ Python offline ở tools/avs (docs/TICH-HOP-AVS.md) ----------
const AVS = path.join(KIT, "tools/avs"), AVS_PY = path.join(AVS, ".venv/bin/python");
const avsRun = (tool, args) => run(AVS_PY, [path.join(AVS, tool), ...args.map(String)]);
const CUT_TYPES = new Set(["behindText", "popOut", "bgSwap", "magazine"]);
// Trước khi dựng: lớp cần NGƯỜI TÁCH NỀN mà chưa có ảnh → tự tách đúng đoạn [from,to]; sticker có ảnh gốc → tự cắt viền.
function avsPrep(dir, rec) {
  const ch = [];
  if (!fs.existsSync(AVS_PY)) return ch;
  // GIẢM ỒN bật/tắt từ Studio (lớp video chính denoise:true): làm sạch giọng main.mp4 1 lần, giữ tiếng gốc để tắt là trả lại
  {
    const mf = path.join(dir, "main.mp4"), mark = path.join(dir, ".giong-sach.json"), goc = path.join(dir, ".main-goc-tieng.m4a");
    const mains = (rec.layers ?? []).filter((l) => l.type === "video" && l.src === "main.mp4" && l.enabled !== false);
    const want = mains.some((l) => l.denoise === true), daSach = fs.existsSync(mark);
    const remux = (audio, chep = false) => { const tmp = path.join(dir, ".main-dn.mp4"); run("ffmpeg", ["-v", "error", "-y", "-i", mf, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", ...(chep ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "256k", "-ar", "48000"]), "-shortest", "-movflags", "+faststart", tmp]); fs.renameSync(tmp, mf); };
    try {
      if (want && !daSach && fs.existsSync(mf) && probe(mf).hasAudio) {
        if (!fs.existsSync(goc)) run("ffmpeg", ["-v", "error", "-y", "-i", mf, "-vn", "-c:a", "copy", goc]);
        const wav = path.join(dir, ".giong-sach.wav"); avsRun("lam_sach_giong.py", [mf, wav, "--muc", Number(CONFIG.lamSachGiong ?? 3) || 3, "--lufs", -14]);
        remux(wav); fs.rmSync(wav, { force: true });
        fs.writeFileSync(mark, JSON.stringify({ at: Date.now(), nguon: "studio" })); ch.push("giảm ồn giọng video chính (bật trong Studio)");
      } else if (!want && daSach && fs.existsSync(goc) && JSON.parse(fs.readFileSync(mark, "utf8")).nguon === "studio" && mains.some((l) => l.denoise === false)) {
        remux(goc, true); fs.rmSync(mark, { force: true }); ch.push("tắt giảm ồn — trả lại tiếng gốc video chính");
      }
    } catch (e) { ch.push(`giảm ồn lỗi: ${e.message} — giữ tiếng hiện tại`); }
  }
  const mv = (rec.layers ?? []).find((l) => l.type === "video" && l.src === "main.mp4") ?? { from: 0, start: 0 };
  (rec.layers ?? []).forEach((l, i) => {
    if (l.enabled === false) return;
    if (CUT_TYPES.has(l.type) && !l.chroma && (!l.cutout || l.cutout === "auto" || !fs.existsSync(path.join(dir, l.cutout, "meta.json")))) {
      const from = Number(l.from ?? 0), to = Number(l.to ?? from + 3);
      const a = Math.max(0, from - (mv.from ?? 0) + (mv.start ?? 0)), b = a + (to - from);
      const id = `cutouts/${l.type}-${i}-${a.toFixed(2)}-${b.toFixed(2)}`, out = path.join(dir, id);
      if (!fs.existsSync(path.join(out, "meta.json"))) avsRun("tach_nguoi.py", [path.join(dir, "main.mp4"), out, "--fps", 15, "--w", 540, "--from", a.toFixed(2), "--to", b.toFixed(2)]);
      const m = JSON.parse(fs.readFileSync(path.join(out, "meta.json"), "utf8"));
      Object.assign(l, { cutout: id, cutFps: m.fps, cutFrom: from, cutCount: m.n });
      ch.push(`tách người cho lớp ${l.type} ${from.toFixed(1)}–${to.toFixed(1)}s (${m.n} ảnh, ${m.giay_xu_ly ?? "?"}s)`);
    }
    if (l.type === "sticker" && l.nguon && (!l.src || !fs.existsSync(path.join(dir, l.src)))) {
      const id = `stickers/${crypto.createHash("md5").update(l.nguon + JSON.stringify([l.vien, l.nen])).digest("hex").slice(0, 10)}.png`;
      fs.mkdirSync(path.join(dir, "stickers"), { recursive: true });
      avsRun("sticker.py", [path.join(dir, l.nguon), path.join(dir, id), ...(l.vien ? ["--vien", l.vien] : []), ...(l.nen ? ["--nen", l.nen] : [])]);
      l.src = id; ch.push(`cắt viền sticker từ ${l.nguon}`);
    }
  });
  return ch;
}
// sáng của MẶT nhân vật (faces.json, 0..1 dải TV) — editor chuyên nghiệp phơi sáng theo mặt, không theo cả khung
function faceLuma(dir, file) {
  let fr = [];
  try { fr = JSON.parse(fs.readFileSync(path.join(dir, "faces.json"), "utf8")).frames.filter((f) => f.faces.length); } catch { return null; }
  if (!fr.length) return null;
  const pick = Array.from({ length: Math.min(8, fr.length) }, (_, k) => fr[Math.floor((k + 0.5) * fr.length / Math.min(8, fr.length))]);
  const v = [];
  for (const f of pick) {
    const [x1, y1, x2, y2] = f.faces.reduce((a, b) => ((b[2] - b[0]) * (b[3] - b[1]) > (a[2] - a[0]) * (a[3] - a[1]) ? b : a));
    // lấy phần giữa mặt (bỏ tóc/nền ở mép khung)
    const w = Math.round((x2 - x1) * 0.6), h = Math.round((y2 - y1) * 0.6), x = Math.round(x1 + (x2 - x1) * 0.2), y = Math.round(y1 + (y2 - y1) * 0.25);
    if (w < 16 || h < 16) continue;
    const r = spawnSync("ffmpeg", ["-v", "error", "-ss", String(f.t), "-i", file, "-frames:v", "1", "-vf", `scale=${W}:${H},crop=${w}:${h}:${x}:${y},signalstats,metadata=print:file=-`, "-f", "null", "-"], { encoding: "utf8" });
    const m = String(r.stdout + r.stderr).match(/YAVG=([\d.]+)/);
    if (m) v.push((Number(m[1]) - 16) / 219);
  }
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
const MAT_MIN = 0.5, MAT_MUC = 0.58, MAT_MAX = 0.78, MAT_MUC_NHE = 0.5, MAT_NHE_GAM = 0.82; // giữ màu: mặt tối → nâng nhẹ tới ~50%, gamma không dưới 0,82 // sáng mặt chuẩn (da người ~ 55–70% IRE)
function chongChay(dir, rec) {
  const changes = [];
  if (rec.matSang) delete rec.matSang.gam;
  // ZOOM THEO ĐỘ PHÂN GIẢI NGUỒN (06/11/2026): nguồn 720p phóng lên 1080 rồi zoom 1,18 là mặt mờ — giữ ≥ 0,6 điểm ảnh nguồn / điểm ảnh ra
  let heso = null; try { heso = JSON.parse(fs.readFileSync(path.join(dir, ".nguon.json"), "utf8")).heso; } catch {}
  if (heso) {
    const tran = r2(Math.max(1.06, heso / 0.6));
    for (const l of rec.layers ?? []) {
      if (l.type !== "video" || !Array.isArray(l.zooms)) continue;
      let n = 0;
      for (const z of l.zooms) for (const k of ["scale", "scaleEnd"]) if (z[k] > tran) { z[k] = tran; n++; }
      if (n) changes.push(`zoom ${l.src}: nguồn chỉ ${Math.round(heso * 100)}% độ phân giải khung → hạ ${n} mức zoom về tối đa ${tran} để mặt không vỡ nét`);
    }
  }
  for (const l of rec.layers ?? []) {
    if (!["video", "freeze"].includes(l.type) || !l.src || l.enabled === false) continue;
    const f = path.join(dir, l.src);
    if (!fs.existsSync(f)) continue;
    const m = clipLook(f);
    if (m?.hi == null) continue;
    const h = Math.min(1, Math.max(0, (m.hi - 16) / 219));
    const [lb, lc] = LOOK_BC[l.look] ?? [1, 1];
    const pred = (b, c) => ((((h * lb - 0.5) * lc + 0.5) * b) - 0.5) * c + 0.5; // look (sáng→tương phản) rồi brightness rồi contrast của lớp
    let b0 = l.brightness ?? 1, c0 = l.contrast ?? 1;
    // SÁNG THEO MẶT: mặt tối/chói quá thì đưa về ~58% (giữ màu gốc thì chỉ được hạ, không được làm sáng thêm)
    const fy = l.type === "video" ? faceLuma(dir, f) : null;
    if (fy != null) {
      const pf = (b) => ((((fy * lb - 0.5) * lc + 0.5) * b) - 0.5) * c0 + 0.5;
      const now = pf(b0);
      let want = null;
      // giữ màu gốc (Family/Flow, 11/11/2026 Sếp: "không cần sáng quá, vừa tầm"): mặt tối thì chỉ nâng NHẸ — gamma tới ~50%
      if (now < MAT_MIN) want = rec.giuMau ? MAT_MUC_NHE : MAT_MUC; else if (now > MAT_MAX) want = MAT_MAX - 0.04;
      if (want != null) {
        let lo = 0.85, hi = 1.3; for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (pf(mid) < want) lo = mid; else hi = mid; }
        let nb = r2(lo);
        if (rec.giuMau && want > now) { // giữ màu: nâng mặt bằng GAMMA vùng trung (đen/trắng giữ nguyên → nền sáng không cháy thêm), mức nhẹ
          const gam = r2(Math.max(MAT_NHE_GAM, Math.log(want) / Math.log(Math.max(0.05, now))));
          if (gam < 0.99 && !l.mauTay) { l.adj = { ...(l.adj ?? {}), gam }; const sau = now ** gam; changes.push(`sáng mặt nhẹ ${l.src}: ${Math.round(now * 100)}% → ${Math.round(sau * 100)}% (gamma ${gam}, giữ màu gốc)`); rec.matSang = { truoc: r2(now), sau: r2(sau), gam }; }
          nb = b0; // không đụng brightness (chống cháy bên dưới vẫn chạy)
        }
        if (nb > b0) { let lo2 = b0, hi2 = nb; if (pred(nb, c0) > HI_MAX) { for (let k = 0; k < 20; k++) { const mid = (lo2 + hi2) / 2; if (pred(mid, c0) > HI_MAX) hi2 = mid; else lo2 = mid; } nb = r2(lo2); } } // làm sáng mặt nhưng không để vùng sáng cháy
        if (Math.abs(nb - b0) >= 0.01) {
          changes.push(`sáng mặt ${l.src}: ${Math.round(now * 100)}% → ${Math.round(pf(nb) * 100)}% (brightness ${b0}→${nb})`);
          b0 = nb; if (nb === 1) delete l.brightness; else l.brightness = nb;
        }
      }
      if (!rec.matSang?.gam) rec.matSang = { truoc: r2(now), sau: r2(pf(b0)) };
    }
    if (pred(b0, c0) <= HI_MAX) continue;
    let b = b0, c = Math.min(c0, 1.05);
    if (pred(b, c) > HI_MAX) { let lo = 0.85, hi = b; for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; if (pred(mid, c) > HI_MAX) hi = mid; else lo = mid; } b = Math.max(0.85, lo); }
    b = r2(b); c = r2(c);
    changes.push(`${l.src}${l.look ? ` (look ${l.look})` : ""}: sáng nguồn ${m.hi.toFixed(0)} → dự báo ${(pred(b0, c0) * 255).toFixed(0)}/255, hạ brightness ${b0}→${b}, contrast ${c0}→${c} (còn ${(pred(b, c) * 255).toFixed(0)})`);
    if (b === 1) delete l.brightness; else l.brightness = b;
    if (c === 1) delete l.contrast; else l.contrast = c;
    if (fy != null) rec.matSang.sau = r2(((((fy * lb - 0.5) * lc + 0.5) * b) - 0.5) * c + 0.5); // sáng mặt sau khi đã chống cháy
  }
  return changes;
}
// reframe: phóng to quanh tâm chủ thể (AI chỉ), bỏ mái/tường/vật thừa
const reframe = (s) => (s.zoom > 1.02 ? `crop=w=iw/${s.zoom}:h=ih/${s.zoom}:x=min(max(${s.cx ?? 0.5}*iw-ow/2\\,0)\\,iw-ow):y=min(max(${s.cy ?? 0.5}*ih-oh/2\\,0)\\,ih-oh),` : "");
// ghép main.mp4 từ danh sách cảnh + voice (tiếng clip gốc nhỏ làm nền)
function renderScenes(dir, scenes, o = {}) {
  const cat = Object.fromEntries(clipCatalog(dir).map((c) => [c.file, c]));
  const miss = scenes.filter((s) => !cat[s.clip]).map((s) => s.clip);
  if (miss.length) die(`Không thấy clip: ${[...new Set(miss)].join(", ")}`);
  const vol = Number(o.clipVolume ?? 0.12);
  const args = ["-v", "error", "-y"], parts = [];
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`;
  const looks = {};
  for (const f of new Set(scenes.map((s) => s.clip))) looks[f] = colorFix(clipLook(path.join(dir, CLIP_DIR, f)));
  scenes.forEach((s, i) => {
    const d = r2(s.to - s.from);
    args.push("-ss", String(s.ss), "-t", String(d + 0.2), "-i", path.join(dir, CLIP_DIR, s.clip));
    const c = cat[s.clip];
    const pad = `tpad=stop_mode=clone:stop_duration=${d},trim=duration=${d},setpts=PTS-STARTPTS`;
    if (c.w / c.h > 0.62) parts.push(`[${i}:v]${hdrToSdr(path.join(dir, CLIP_DIR, s.clip))}${looks[s.clip]}${reframe(s)}split[b${i}][f${i}];[b${i}]${cover},boxblur=40:3,eq=brightness=-0.1[bg${i}];[f${i}]scale=${W}:-2:flags=lanczos[fg${i}];[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,fps=${FPS},${pad},setsar=1,format=yuv420p[v${i}]`);
    else if (s.card) parts.push(`[${i}:v]${hdrToSdr(path.join(dir, CLIP_DIR, s.clip))}${looks[s.clip]}${cover},boxblur=28:2,eq=brightness=-0.18:saturation=0.8,fps=${FPS},${pad},setsar=1,format=yuv420p[v${i}]`);
    else parts.push(`[${i}:v]${hdrToSdr(path.join(dir, CLIP_DIR, s.clip))}${s.stab ? "deshake=rx=32:ry=32:edge=mirror," : ""}${looks[s.clip]}${reframe(s)}${cover},fps=${FPS},${pad},setsar=1,format=yuv420p[v${i}]`);
    parts.push(c.hasAudio && vol > 0 ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]` : `anullsrc=r=48000:cl=stereo,atrim=duration=${d}[a${i}]`);
  });
  const n = scenes.length;
  args.push("-i", path.join(dir, "voice.m4a"));
  parts.push(scenes.map((_, i) => `[v${i}][a${i}]`).join("") + `concat=n=${n}:v=1:a=1[vc][ca]`);
  parts.push(`[vc]unsharp=5:5:0.5,eq=contrast=1.04:saturation=1.08[v]`);
  parts.push(`[ca]volume=${vol}[amb];[${n}:a]aresample=48000,aformat=channel_layouts=stereo[vo];[vo][amb]amix=inputs=2:duration=first:normalize=0[a]`);
  fs.writeFileSync(path.join(dir, ".scenes-filter.txt"), parts.join(";\n"));
  args.push("-filter_complex_script", path.join(dir, ".scenes-filter.txt"), "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-crf", "15", "-preset", "medium", ...SDR_TAGS, "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", path.join(dir, "main.mp4"));
  log(`Ghép ${n} cảnh theo voice…`);
  run("ffmpeg", args);
  fs.rmSync(path.join(dir, ".scenes-filter.txt"), { force: true });
}
// voice: cắt lặng + lọc ồn + chuẩn hoá âm lượng -> voice.m4a
function prepareVoice(input, outFile, opt) {
  const info = probe(input);
  if (!info.hasAudio) die("File voice không có tiếng");
  const keep = keepRanges(input, opt, info);
  const parts = keep.map(([a, b], i) => `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS[a${i}]`);
  parts.push(keep.map((_, i) => `[a${i}]`).join("") + `concat=n=${keep.length}:v=0:a=1[ac]`);
  const sp = Number(opt.speed ?? 1);
  const at = sp !== 1 && sp >= 0.5 && sp <= 2 ? `atempo=${sp},` : "";
  parts.push(`[ac]highpass=f=80,afftdn=nf=-30,equalizer=f=3000:t=q:w=1:g=2.5,${at}acompressor=threshold=-20dB:ratio=3:attack=5:release=80,deesser=i=0.4,loudnorm=I=-14:TP=-1.5:LRA=7,alimiter=limit=0.89:level=false,aresample=48000[a]`);
  run("ffmpeg", ["-v", "error", "-y", "-i", input, "-filter_complex", parts.join(";"), "-map", "[a]", "-vn", "-c:a", "aac", "-b:a", "256k", "-ac", "2", outFile]);
  // bản "thô" cùng nhịp cắt/tốc độ nhưng không lọc ồn/nén: Whisper đôi khi bịa câu trên bản đã lọc -> nghe lại bằng bản này
  parts[parts.length - 1] = `[ac]${at}aresample=16000[a]`;
  run("ffmpeg", ["-v", "error", "-y", "-i", input, "-filter_complex", parts.join(";"), "-map", "[a]", "-vn", "-ac", "1", path.join(path.dirname(outFile), ".voice-tho.wav")]);
  return probe(outFile).dur;
}

function copyAssets(dir) {
  fs.cpSync(path.join(KIT, "assets"), path.join(dir, "assets"), { recursive: true });
  linkShared(dir);
}
// thư viện dùng chung KHÔNG chép vào từng dự án: khối HyperFrames (~22 MB) → symlink (Remotion --public-dir đi theo symlink)
function linkShared(dir) {
  for (const n of ["hf", "thuvien"]) { const to = path.join(KIT, n), at = path.join(dir, n); try { if (fs.existsSync(to) && !fs.existsSync(at)) fs.symlinkSync(to, at); } catch {} }
}

function loadPreset(name) {
  const f = path.join(PRESETS, `${name}.json`);
  if (!fs.existsSync(f)) die(`Không có tuyến "${name}". Các tuyến: ${listPresets().join(", ")}`);
  return JSON.parse(fs.readFileSync(f, "utf8"));
}
const listPresets = () => fs.readdirSync(PRESETS).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));

// ---------------- Kiểm tra edit.json ----------------
// Danh sách type lấy thẳng từ REGISTRY trong src/Video.tsx (thêm khối mới chỉ cần khai báo ở đó)
const KNOWN = [
  ...[...fs.readFileSync(path.join(KIT, "src/Video.tsx"), "utf8").match(/const REGISTRY[^{]*\{([\s\S]*?)\};/)[1].matchAll(/(\w+):\s*(?:B2?\.|HfBlock)/g)].map((m) => m[1]),
  // khối AI Video Studio: đọc từ src/avs/index.ts (AVS_REGISTRY)
  ...[...(fs.readFileSync(path.join(KIT, "src/avs/index.ts"), "utf8").match(/const AVS_REGISTRY[^{]*\{([\s\S]*?)\};/)?.[1] ?? "").matchAll(/(\w+):\s*\w+Block/g)].map((m) => m[1]),
];
function validate(dir) {
  const f = path.join(dir, "edit.json");
  let txt = fs.readFileSync(f, "utf8");
  let r;
  try { r = JSON.parse(txt); } catch (e) {
    const m = String(e.message).match(/position (\d+)/);
    let where = "";
    if (m) { const p = Number(m[1]); where = ` (dòng ${txt.slice(0, p).split("\n").length})`; }
    die(`edit.json bị lỗi cú pháp${where}: ${e.message}\n  → Thường do thiếu dấu phẩy, thừa dấu phẩy cuối, hoặc ngoặc kép “ ” thay vì " ".`);
  }
  if (!Array.isArray(r.layers)) die("edit.json thiếu mục \"layers\"");
  if (!(r.duration > 0)) die("edit.json thiếu \"duration\" (số giây)");
  const warn = [];
  r.layers.forEach((l, i) => {
    if (l.enabled === false) return;
    if (!KNOWN.includes(l.type)) warn.push(`layer #${i} type "${l.type}" không có — sẽ bị bỏ qua`);
    for (const k of ["src", "image", "before", "after"]) {
      const v = l[k];
      if (typeof v === "string" && !/^https?:/.test(v) && !fs.existsSync(path.join(dir, v))) warn.push(`layer #${i} (${l.type}): không thấy file "${v}" trong thư mục project`);
    }
    if (l.broll?.src && !fs.existsSync(path.join(dir, l.broll.src))) warn.push(`layer #${i} hook: không thấy file broll "${l.broll.src}"`);
  });
  r.layers.forEach((l, i) => { if (l.enabled !== false && JSON.stringify(l).includes("✏️")) warn.push(`layer #${i} (${l.type}) còn chữ mẫu ✏️ — sửa nội dung thật hoặc đặt "enabled": false`); });
  warn.forEach((w) => console.warn("⚠ " + w));
  return r;
}

function remotion(args) {
  const r = spawnSync("npx", ["remotion", ...args], { cwd: KIT, stdio: "inherit" });
  if (r.status !== 0) die("Remotion báo lỗi (xem phía trên).");
}

// Lời của nguồn (đo trên ÂM THANH THẬT, không dựa lớp phụ đề) — 01/12/2026 sàn pro v1 từng tắt mất giọng vì mẫu tắt phụ đề.
function nguonLoi(dir, rec) {
  const main = path.join(dir, "main.mp4"), v = (rec.layers ?? []).find((l) => l.type === "video" && l.src === "main.mp4");
  let words = null; try { words = JSON.parse(fs.readFileSync(path.join(dir, ".style-analysis/words.json"), "utf8")); } catch {}
  const cap = (rec.layers ?? []).find((l) => l.type === "captions" && l.words?.length);
  if (!words?.length && cap) words = cap.words;
  if (!v || !fs.existsSync(main)) return { segs: null, words };
  const has = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", main], { encoding: "utf8" }).stdout.trim();
  if (!has) return { segs: [], words };
  try {
    const segs = speechSegments(main);
    // Lời đã ghi (Whisper cả file, có mốc giờ) là bằng chứng có lời: chỗ nào có chữ thì KHÔNG được coi là lặng (sự cố 02/12/2026: VAD bỏ sót lời dưới nhạc → 39s còn 6s)
    if (Array.isArray(words) && words.length) {
      const phu = (s, e) => segs.some(([a, b]) => s >= a - 0.05 && e <= b + 0.05), them = [];
      for (const w of words) { const s = Number(w.s), e = Number(w.e); if (!(e > s) || phu(s, e)) continue; if (them.length && s - them.at(-1)[1] < 0.6) them.at(-1)[1] = Math.max(them.at(-1)[1], e); else them.push([s, e]); }
      if (them.length) { log(`👂 Lời đã ghi có ${them.length} đoạn VAD bỏ sót (${them.reduce((n, [a, b]) => n + b - a, 0).toFixed(1)}s) → giữ`); segs.push(...them.map(([a, b]) => [r2(a), r2(b)])); segs.sort((p, q) => p[0] - q[0]); }
    }
    const tong = segs.reduce((n, [a, b]) => n + b - a, 0);
    log(`👂 Nghe nguồn: ${segs.length} đoạn có lời, tổng ${tong.toFixed(1)}s`);
    let voice = null;
    if (tong > 2) { // xử lý giọng như editor: lọc ù/ồn, nén, nâng chuẩn -16 LUFS (giọng gốc thường nhỏ, bị nhạc lấn)
      const vf = path.join(dir, "voice-pro.wav");
      try { run("ffmpeg", ["-v", "error", "-y", "-i", main, "-vn", "-ac", "1", "-ar", "48000", "-af", "highpass=f=80,lowpass=f=12000,afftdn=nf=-25,acompressor=threshold=-24dB:ratio=3:attack=5:release=80:makeup=2,loudnorm=I=-16:TP=-2:LRA=7", vf]); voice = "voice-pro.wav"; log("🎙 Xử lý giọng: lọc ồn + nén + chuẩn -16 LUFS → voice-pro.wav"); } catch (e) { log(`⚠ Không xử lý được giọng (${e.message.slice(0, 80)}) → dùng tiếng gốc`); }
    }
    // ĐỔI CẢNH THẬT (Sếp 01/12: hiệu ứng chuyển cảnh chỉ khi sang cảnh khác) + khuôn mặt để chữ né
    let scenes = [];
    try { const o = spawnSync("ffmpeg", ["-hide_banner", "-i", main, "-an", "-vf", "scale=270:-2,select='gt(scene,0.32)',showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }); scenes = [...String(o.stderr).matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])); } catch {}
    let faces = null;
    try { if (!fs.existsSync(path.join(dir, "faces.json"))) detectFaces(dir); faces = JSON.parse(fs.readFileSync(path.join(dir, "faces.json"), "utf8")); } catch {}
    log(`🎞 Đổi cảnh thật trong nguồn: ${scenes.length ? scenes.map((t) => t.toFixed(1) + "s").join(", ") : "không có (cảnh quay liên tục)"} · mặt người: ${faces ? faces.frames.filter((x) => x.faces.length).length + " khung có mặt" : "không dò được"}`);
    let broll = null; if (tong > 2 && words?.length) try { broll = timBroll(dir, words); } catch (e) { log(`⚠ B-roll lỗi: ${e.message.slice(0, 100)}`); }
    return { segs, words, voice, scenes, faces, broll };
  } catch (e) { log(`⚠ Không đo được lời nguồn (${e.message}) → coi như CÓ lời để giữ giọng`); return { segs: null, words }; }
}
// B-ROLL (Sếp 01/12/2026: "dùng dữ liệu video nguồn để chèn B-roll nếu nguồn có"): AI xem lưới khung hình nguồn (1 khung/giây, có số giây)
// → với mỗi sản phẩm được nhắc, chọn đoạn 1.5–2.5s quay RÕ sản phẩm đó. Không có trong nguồn → Kho cảnh quay (đúng món, cảnh cận).
const FF_FULL = fs.existsSync("/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg") ? "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg" : "ffmpeg"; // ffmpeg mặc định không có drawtext
function timBroll(dir, words) {
  const cache = path.join(dir, ".broll", "ai.json");
  try { return JSON.parse(fs.readFileSync(cache, "utf8")); } catch {}
  const sp = cumSanPham(words); if (!sp.length) return { nguon: [], kho: [], san_pham: [] };
  const bd = path.join(dir, ".broll"); fs.mkdirSync(bd, { recursive: true });
  const main = path.join(dir, "main.mp4"), sheets = [];
  try {
    run(FF_FULL, ["-v", "error", "-y", "-i", main, "-vf", "fps=1,scale=240:-2,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial Bold.ttf:text='%{eif\\:t\\:d}s':x=8:y=8:fontsize=34:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=6x4", path.join(bd, "luoi-%02d.jpg")]);
    for (const f of fs.readdirSync(bd)) if (/^luoi-\d+\.jpg$/.test(f)) sheets.push(path.join(bd, f));
  } catch (e) { log(`⚠ B-roll: không tạo được lưới khung (${e.message.slice(0, 80)})`); }
  let nguon = [];
  if (sheets.length) {
    const prompt = `Bạn là editor video. Các ảnh là lưới khung hình của MỘT video (mỗi ô 1 giây, số giây ghi góc trái, đọc trái→phải, trên→dưới, ảnh sau nối tiếp ảnh trước). Sản phẩm được nhắc trong lời: ${JSON.stringify(sp.map((x) => x.ten))}. Với TỪNG sản phẩm, chọn 1 đoạn liên tục 1.5–2.5 giây mà sản phẩm đó hiện RÕ và TO nhất (cận cảnh hoặc chính diện, thấy rõ hộp/sản phẩm). Chỉ chọn khi thật sự thấy đúng sản phẩm; không đoán. Trả JSON duy nhất: {"broll":[{"san_pham":"<đúng tên trong danh sách>","tu":<giây>,"den":<giây>,"ro":<1-5>,"ly_do":"<ngắn>"}]}`;
    const out = path.join(bd, "vision.json"), env = {}; for (const k of ["PATH", "HOME", "USER", "LANG", "TMPDIR", "TZ", "CODEX_HOME"]) if (process.env[k] !== undefined) env[k] = process.env[k];
    const r = spawnSync("codex", ["exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "multi_agent", "-c", 'web_search="disabled"', "--sandbox", "read-only", "--cd", bd, "--output-last-message", out, ...sheets.flatMap((f) => ["--image", f]), "--", prompt], { encoding: "utf8", env, timeout: 300e3 });
    try { const t = fs.readFileSync(out, "utf8"), j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); nguon = (j.broll || []).filter((b) => Number.isFinite(+b.tu) && +b.den - +b.tu >= 1.2 && (+b.ro || 0) >= 3); } catch { log(`⚠ B-roll: AI xem hình không trả được kết quả (${String(r.stderr || "").slice(0, 80)})`); }
  }
  // Kho cảnh quay: món khớp đúng tên, cảnh cận — chỉ cho sản phẩm nguồn không có
  const kho = [];
  try {
    const ml = JSON.parse(fs.readFileSync(path.join(os.homedir(), "apps/kho-canh-quay/du-lieu/muc-luc.json"), "utf8")).doan || [];
    for (const x of sp) {
      if (nguon.some((b) => b.san_pham === x.ten)) continue;
      const hit = ml.filter((d) => ["can-san-pham", "tay-cam-can"].includes(d.kieu_canh) && (d.net || 0) >= 4 && String(d.mon || "").toLowerCase() === x.ten.toLowerCase()).sort((a, b) => (a.da_dung || 0) - (b.da_dung || 0))[0];
      if (!hit) continue;
      const toi = path.join(dir, "assets", "broll"); fs.mkdirSync(toi, { recursive: true });
      const k = spawnSync(process.execPath, [path.join(os.homedir(), "apps/kho-canh-quay/kho.js"), "lay", hit.id, "--toi", toi], { encoding: "utf8", timeout: 300e3 });
      const f = fs.readdirSync(toi).find((n) => n.includes(hit.id) || n.startsWith(hit.id));
      if (f) kho.push({ san_pham: x.ten, file: path.join("assets", "broll", f), giay: hit.giay, id: hit.id }); else log(`⚠ B-roll kho: không lấy được ${hit.id} (${String(k.stderr || k.stdout).slice(0, 80)})`);
    }
  } catch {}
  const kq = { at: new Date().toISOString(), san_pham: sp, nguon, kho };
  fs.writeFileSync(cache, JSON.stringify(kq, null, 1));
  log(`🎬 B-roll: ${sp.length} sản phẩm được nhắc · nguồn có cảnh rõ: ${nguon.map((b) => `${b.san_pham} ${b.tu}–${b.den}s`).join(", ") || "không"} · kho cảnh quay: ${kho.map((k) => k.san_pham).join(", ") || "không"}`);
  return kq;
}
function ngheLai(file) {
  // nghe TỪNG ĐOẠN 8s, chế độ có mốc thời gian: Whisper nghe nguyên file có nhạc dễ kẹt và bịa "subscribe Ghiền Mì Gõ" cả bài (sự cố 01/12/2026)
  const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0, parts = [];
  const wav = path.join(os.tmpdir(), `vk-nghe-${process.pid}.wav`);
  try {
    for (let t = 0; t < dur - 0.3; t += 8) {
      run("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-t", "8.4", "-i", file, "-ac", "1", "-ar", "16000", "-af", "apad=pad_dur=0.4", wav]);
      const o = spawnSync("whisper-cli", ["-m", WHISPER_MODEL, "-f", wav, "-l", "vi"], { encoding: "utf8", maxBuffer: 1 << 24 }).stdout || "";
      parts.push(o.split("\n").map((x) => x.replace(/^\s*\[[^\]]*\]\s*/, "").trim()).filter((x) => x && !/ghiền mì gõ|subscribe/i.test(x)).join(" "));
    }
    return parts.join(" ");
  } catch { return parts.join(" "); } finally { fs.rmSync(wav, { force: true }); }
}
// CỔNG TỰ CHẤM ĐẦU RA (Sếp 01/12/2026): nghe + đo file MP4 thật; thiếu yếu tố bắt buộc thì tự sửa 1 lần, vẫn thiếu thì KHÔNG giao.
function kiemPro(dir, out, o) {
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  if (!rec.san_pro?.materialized) return { dat: true, bo_qua: "không qua sàn pro" };
  const qc = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, ".qc.json"), "utf8")); } catch { return {}; } })();
  let nguon = ""; try { nguon = JSON.parse(fs.readFileSync(path.join(dir, ".style-analysis/words.json"), "utf8")).map((w) => w.w).join(" "); } catch {}
  if (!nguon) nguon = ((rec.layers ?? []).find((l) => l.type === "captions" && l.words?.length)?.words ?? []).map((w) => w.w).join(" ");
  const ra = rec.san_pro.co_loi ? ngheLai(out) : "";
  // NHẠC CÓ NGHE THẤY KHÔNG: dải trầm (<150Hz) của file ra phải to hơn rõ so với chỉ giọng
  const thap = (f) => { const t = spawnSync("ffmpeg", ["-hide_banner", "-i", f, "-vn", "-af", "lowpass=f=150,volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr; const m = String(t).match(/mean_volume: (-?[\d.]+)/); return m ? Number(m[1]) : null; };
  const giongBand = (f) => { const t = spawnSync("ffmpeg", ["-hide_banner", "-i", f, "-vn", "-af", "highpass=f=300,lowpass=f=3400,volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr; const m = String(t).match(/mean_volume: (-?[\d.]+)/); return m ? Number(m[1]) : null; };
  // 15/12/2026: video từ kịch bản không có voice-pro.wav mà giọng nằm ở lớp audio (voice.m4a/voice.wav) → trước đây rơi về so chữ Whisper (không hiểu "30"="ba mươi", "vỏ"/"giỏ") và báo nhầm MẤT GIỌNG (79322cdb 45%). Dùng đúng file giọng của lớp tiếng.
  const vf = [path.join(dir, "voice-pro.wav"), ...(rec.layers ?? []).filter((l) => l.type === "audio" && l.src && l.vai !== "nhac" && (l.volume ?? 1) > 0).map((l) => path.resolve(dir, l.src)), path.join(dir, "voice.wav")].find((f) => fs.existsSync(f)) || path.join(dir, "voice-pro.wav"), outLow = thap(out), voiceLow = fs.existsSync(vf) ? thap(vf) : null;
  const giongDo = fs.existsSync(vf) ? { out: giongBand(out), voice: giongBand(vf) } : null;
  const nhacNghe = nhacNgheThay({ coLopNhac: (rec.layers ?? []).some((l) => l.type === "music"), outLow, voiceLow, voiceBand: giongDo?.voice ?? null }); // nguồn có nhạc sẵn: ngưỡng khác (san-pro.mjs)
  const kq = chamDauRa(rec, { nguonLoi: rec.san_pro.co_loi ? nguon : "", raLoi: ra, lufs: qc.lufs ?? null, net: qc.net ?? null, dur: qc.dur ?? rec.duration, nguonDur: (() => { try { return probe(path.join(dir, "main.mp4")).dur; } catch { return null; } })(), nhacNghe, nhacDo: { outLow, voiceLow }, giongDo });
  const xem = aiXemBoCuc(dir, out);
  if (xem === null) log("⚠ AI tự xem bố cục không chạy được — chỉ dựa số đo");
  else if (xem.length) { const nang = xem.filter((x) => /chu-de-chu|che-mat|nhan-co-chu|hong-hinh/.test(x.kieu)); if (nang.length) { kq.loi.push(...nang.map((x) => `ĐÈ/LỖI HÌNH ${x.giay}s (${x.kieu}): ${x.mo_ta}`)); kq.bat_buoc.push(`AI xem lại thấy ${nang.length} lỗi bố cục: ${nang.slice(0, 4).map((x) => x.giay + "s " + x.kieu).join(", ")}`); kq.dat = false; } }
  kq.ai_xem_lai = xem;
  const ghi = { at: new Date().toISOString(), lan: o["lan-sua"] ? 2 : 1, ...kq, nghe_lai: ra.slice(0, 400) };
  fs.writeFileSync(path.join(dir, ".kiem-pro.json"), JSON.stringify(ghi, null, 1));
  try { fs.appendFileSync(path.join(KIT, "logs/kiem-pro.jsonl"), JSON.stringify({ project: path.basename(dir), ...ghi }) + "\n"); } catch {}
  log(`🧑‍🎨 Tự chấm như editor: ${kq.diem}/100 ${kq.dat ? "ĐẠT" : "CHƯA ĐẠT"} · giữ lời ${(kq.giu_loi * 100).toFixed(0)}% · ${kq.shot_tb}s/shot${kq.loi.length ? " · thiếu: " + kq.loi.join("; ") : ""}`);
  return kq;
}
// EDITOR TỰ XEM file ra (Sếp 01/12/2026: lỗi chữ đè phụ đề lọt qua vì chỉ xem vài khung) — lưới khung mỗi 0.5s, AI soi lỗi bố cục
function aiXemBoCuc(dir, out) {
  const bd = path.join(dir, ".xem-lai"); fs.rmSync(bd, { recursive: true, force: true }); fs.mkdirSync(bd, { recursive: true });
  try { run(FF_FULL, ["-v", "error", "-y", "-i", out, "-vf", "fps=2,scale=200:-2,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial Bold.ttf:text='%{eif\\:t*10\\:d}':x=6:y=6:fontsize=26:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=8x4", path.join(bd, "x-%02d.jpg")]); } catch { return null; }
  const imgs = fs.readdirSync(bd).filter((f) => /^x-\d+\.jpg$/.test(f)).map((f) => path.join(bd, f));
  const prompt = `Bạn là editor video khó tính, soát bản dựng dọc 9:16. Ảnh là lưới khung hình MỖI 0.5 GIÂY (số ở góc = thời điểm ×10, ví dụ 125 = 12.5s). Chỉ báo LỖI THẬT nhìn thấy rõ: (1) chữ đè/chồng lên chữ khác (nhãn chữ đè phụ đề, 2 dòng chữ chồng nhau, chữ bị che dở); (2) chữ hoặc nhãn dán che mặt người; (3) NHÃN DÁN HÌNH (hình minh hoạ: lửa, tim, sao, mũi tên, thùng hàng… đặt cạnh người) mà bên trong có chữ — LƯU Ý: thanh chữ nền màu bo tròn ở phía trên là NHÃN CHỮ đúng thiết kế, phụ đề trắng/vàng phía dưới là PHỤ ĐỀ đúng thiết kế, KHÔNG báo hai loại này; (4) khung đen/hỏng hình, hình giật cục. Không báo chuyện thẩm mỹ mơ hồ. Trả JSON duy nhất: {"loi":[{"giay":<số giây>,"kieu":"chu-de-chu|che-mat|nhan-co-chu|hong-hinh","mo_ta":"<ngắn>"}]} — không lỗi thì {"loi":[]}.`;
  const o = path.join(bd, "ket-qua.json"), env = {}; for (const k of ["PATH", "HOME", "USER", "LANG", "TMPDIR", "TZ", "CODEX_HOME"]) if (process.env[k] !== undefined) env[k] = process.env[k];
  spawnSync("codex", ["exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "multi_agent", "-c", 'web_search="disabled"', "--sandbox", "read-only", "--cd", bd, "--output-last-message", o, ...imgs.flatMap((f) => ["--image", f]), "--", prompt], { encoding: "utf8", env, timeout: 300e3 });
  try { const t = fs.readFileSync(o, "utf8"); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).loi || []; } catch { return null; }
}
function suaTheoCham(dir, kq) {
  const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8")), sua = [];
  if (kq.loi.some((x) => /MẤT GIỌNG/.test(x))) {
    const coVoice = rec.layers.some((l) => l.type === "audio" && l.enabled !== false);
    if (!coVoice) for (const l of rec.layers) if (l.type === "video" && l.src === "main.mp4") { l.muted = false; l.volume = 1; sua.push("bật lại tiếng video"); }
    for (const l of rec.layers) if (l.type === "music") { l.volume = Math.max(0.35, (l.volume ?? 0.45) * 0.8); l.duck = Math.max(0.22, (l.duck ?? 0.3) * 0.75); sua.push("hạ nhạc nền một chút cho giọng nổi (vẫn nghe thấy nhạc)"); }
    for (const l of rec.layers) if (l.type === "sfx") l.volume = Math.max(0.2, (l.volume ?? 0.3) * 0.8);
  }
  if (kq.loi.some((x) => /NHẠC NỀN KHÔNG NGHE/.test(x))) for (const l of rec.layers) if (l.type === "music") { l.volume = Math.min(0.6, (l.volume ?? 0.45) * 1.4); l.duck = Math.min(0.45, (l.duck ?? 0.3) * 1.4); sua.push("tăng nhạc nền cho nghe rõ"); }
  if (kq.loi.some((x) => /không có nhạc nền|tiếng hiệu ứng|chuyển cảnh|phụ đề|nhịp chậm|nhãn dán|phông/.test(x))) { delete rec.san_pro.materialized; sua.push("áp lại sàn pro"); }
  if (kq.loi.some((x) => /đè nhau/.test(x))) { danChu(rec.layers); sua.push("dàn lại chữ đè nhau"); }
  fs.writeFileSync(ef, JSON.stringify(rec, null, 2));
  return [...new Set(sua)];
}

function render(name, o = {}) {
  const dir = projDir(name);
  validate(dir);
  linkShared(dir);
  // Finalize a saved manual edit as-is. Technical output checks below still run.
  if (!o["saved-edit"]) {
  { const f=path.join(dir,'edit.json'), r=JSON.parse(fs.readFileSync(f,'utf8'));if(!r.color_grade&&!fs.existsSync(path.join(dir,'out.mp4'))&&!fs.existsSync(path.join(dir,'draft.mp4'))){r.color_grade=colorSnapshot();fs.writeFileSync(f,JSON.stringify(r,null,2));} }
  { const f=path.join(dir,'edit.json'),r=JSON.parse(fs.readFileSync(f,'utf8')),next=captureEnergy(r,{hasOutput:fs.existsSync(path.join(dir,'out.mp4')),hasDraft:fs.existsSync(path.join(dir,'draft.mp4')),manual:o['tu-sua']===false});if(JSON.stringify(next)!==JSON.stringify(r))fs.writeFileSync(f,JSON.stringify(next,null,2)); }
  linkShared(dir); // dự án cũ chưa có symlink hf
  if (o["tu-sua"] !== false) { const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8")); const d = giuStyleMau(rec); if (d.length) { fs.writeFileSync(ef, JSON.stringify(rec, null, 2)); log(`🧬 Giữ style tuyến mẫu ${rec.tuyen}: ${d.join(", ").slice(0, 200)}`); } }
  // CỔNG ĐO THẬT ngay trước khi dựng (sau mọi bước AI tự soát / sửa tay): chữ hiện trước giọng thì tự dời, khoảng chết thì chặn
  if (!o.draft && !o["bo-qua-review"]) {
    const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8"));
    const src = gateAudioSource(dir,rec);
    if ((rec.layers ?? []).some((l) => l.type === "captions" && l.words?.length) && fs.existsSync(path.join(dir, src))) {
      // Studio (--no-tu-sua): NGƯỜI DÙNG là đạo diễn — cổng chỉ ĐO + BÁO, không tự dời chữ/đổi âm lượng người đã đặt (nghiệm thu 11/11/2026: chữ 4,5s bị dời 5,38s)
      const chiBao = o["tu-sua"] === false;
      const g = reviewGate(chiBao ? JSON.parse(JSON.stringify(rec)) : rec, speechSegments(path.join(dir, src)));
      for (const x of g.fixed) log(chiBao ? `💡 Gợi ý (không tự sửa — bản người dựng trong Studio): ${x}` : `🔧 Tự sửa trước khi dựng: ${x}`);
      if (chiBao && o.review === false && g.block.length) { for (const x of g.block) log(`⚠ Cổng đo (đã tắt review khi xuất): ${x}`); g.block = []; }
      const hits = [...g.fixed.filter((x) => /^zoom:/.test(x)).map((why) => ({ kw: /zoom chỉ đổi|ZOOM/i, why })), ...g.fixed.filter((x) => /khi chưa có giọng|trước khi nói/.test(x)).map((why) => ({ kw: /xuất hiện đúng lúc lời nói|chạy trước thoại/i, why })), ...g.block.filter((x) => /khoảng chết|im /.test(x)).map((why) => ({ kw: /khoảng chết/i, why }))];
      if (!chiBao && markRepeat(HOC_DIR, hits, name).length) log("📕 Ghi tái phạm bài học (lỗi đo được) — video sau AI ưu tiên số 1"); // bản người dựng: không tính tái phạm cho AI
      rec.gate = { fixed: chiBao ? [] : g.fixed, ...(chiBao ? { goiY: g.fixed } : {}), bad: g.bad, block: g.block };
      fs.writeFileSync(ef, JSON.stringify(rec, null, 2));
      if (g.block.length) { for (const x of g.block) log(`⛔ Lỗi chặn xuất (đo âm thanh thật): ${x}`); log(`⛔ Không dựng. Sửa rồi dựng lại (hoặc vk render ${name} --bo-qua-review).`); return; }
    }
  }
  // giữ màu gốc: gỡ mọi chỉnh màu trên lớp video ngay trước khi dựng (AI tự soát / tự sửa sau review có thể đã thêm lại)
  {
    const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8"));
    const pf = path.join(PRESETS, `${rec.tuyen || "meo"}.json`);   // không gọi loadPreset: tuyến cũ đã xoá thì nó die()
    if (rec.giuMau || (fs.existsSync(pf) && JSON.parse(fs.readFileSync(pf, "utf8")).options?.giuMau)) {
      let n = 0;
      for (const l of rec.layers ?? []) if (["video", "freeze", "image"].includes(l.type) && !l.mauTay) for (const k of ["look", "brightness", "contrast", "saturate", "vignette"]) if (l[k] != null) { delete l[k]; n++; } // mauTay: màu NGƯỜI chọn trong Studio — giữ
      if (n) { fs.writeFileSync(ef, JSON.stringify(rec, null, 2)); log(`🎨 Giữ màu gốc: gỡ ${n} chỉnh màu trên lớp video`); }
    }
  }
  // chống cháy sáng trước khi dựng (bất kể AI tự soát / tự sửa đã thêm brightness/contrast gì)
  {
    const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8"));
    const ch = [...avsPrep(dir, rec), ...chongChay(dir, rec)];
    // VÙNG AN TOÀN Reels/TikTok (06/11/2026, review MF-0011: hook ở 190px bị thanh trên che, CTA "Thả tim" bị cắt + lấn cột nút like):
    // khối chữ không lên trên 280px; CTA không vượt quá lề phải 140px
    for (const l of rec.layers ?? []) {
      if (["hook", "chip", "kinetic"].includes(l.type) && typeof l.top === "number" && l.top < 220) { ch.push(`vùng an toàn: ${l.type} top ${l.top}→240`); l.top = 240; }
      if (l.type === "cta" && typeof l.left === "number" && l.left > 500) { ch.push(`vùng an toàn: cta left ${l.left}→470`); l.left = 470; }
    }
    if (ch.length) { rec.chongChay = { at: Date.now(), changes: ch }; for (const x of ch) log(`🌤 Chất lượng hình: ${x}`); }
    if (ch.length || rec.matSang) fs.writeFileSync(ef, JSON.stringify(rec, null, 2)); // bằng chứng: lần dựng này chỉnh gì, sáng mặt trước/sau
  }
  // Materialize visual pace after legacy zoom normalization, before render. Never auto-patch old outputs.
  { const ef=path.join(dir,'edit.json'),before=JSON.parse(fs.readFileSync(ef,'utf8'));if(before.edit_energy){const rec=applyEnergy(before);if(JSON.stringify(rec)!==JSON.stringify(before))fs.writeFileSync(ef,JSON.stringify(rec,null,2));fs.writeFileSync(path.join(dir,'.edit-energy-applied.json'),JSON.stringify(rec.edit_energy,null,2));for(const w of rec.edit_energy.warnings||[])log('⚠ Nhịp dựng: '+w.message);}else fs.writeFileSync(path.join(dir,'.edit-energy-applied.json'),JSON.stringify({applied:[],warnings:[{kind:'legacy-preserved',message:'Existing output/manual snapshot retained; no automatic pace mutation.'}]},null,2)); }
  // SÀN EDITOR CHUYÊN NGHIỆP (Sếp 01/12/2026): nhạc nền, SFX khi chữ/nhãn hiện + khi chuyển cảnh, hiệu ứng chuyển cảnh, nhịp nhanh. Không áp cho bản sửa tay Studio.
  if ((o["tu-sua"] !== false || o["san-pro"]) && !o.draft) { const ef=path.join(dir,'edit.json'),before=JSON.parse(fs.readFileSync(ef,'utf8')),sp=before.san_pro?.materialized?null:nguonLoi(dir,before),rec=applyProFloor(before,{dir,kit:KIT,log,speech:sp?.segs??null,words:sp?.words??null,voice:sp?.voice??null,scenes:sp?.scenes??null,faces:sp?.faces??null,broll:sp?.broll??null});if(JSON.stringify(rec)!==JSON.stringify(before)){fs.writeFileSync(path.join(dir,'.edit.truoc-san-pro.json'),JSON.stringify(before,null,2));fs.writeFileSync(ef,JSON.stringify(rec,null,2));fs.writeFileSync(path.join(dir,'.san-pro-applied.json'),JSON.stringify(rec.san_pro,null,2));} }
  // KẾ HOẠCH DỰNG + DUYỆT (Sếp 01/12/2026): chưa duyệt thì KHÔNG dựng
  if ((o["tu-sua"] !== false || o["san-pro"]) && !o.draft) { const rec=JSON.parse(fs.readFileSync(path.join(dir,'edit.json'),'utf8'));if(rec.san_pro?.materialized){const k=lapKeHoach(rec),d=duyetKeHoach(k);ghiKeHoach(dir,k,d);if(!d.duyet){for(const x of d.loi)log(`⛔ Kế hoạch: ${x}`);die(`Kế hoạch dựng CHƯA ĐƯỢC DUYỆT (${d.loi.length} lỗi) — không dựng. Xem KE-HOACH-DUNG.md`)}log(`📋 Kế hoạch dựng ĐÃ DUYỆT: ${k.nhip_do.so_shot} shot ${k.nhip_do.giay_moi_shot}s/shot · nhạc ${k.nhac_nen.map(m=>path.basename(m.file)).join(',')} · ${k.chu.length} chữ · ${k.nhan_dan.length} nhãn dán · ${k.hieu_ung_am_thanh.length} SFX · ${k.hieu_ung_hinh.length} chuyển cảnh`)} }
  } else log("Xuất đúng bản chỉnh sửa đã lưu; giữ vị trí chữ, màu và nhịp người dùng chọn.");
  const out = path.join(dir, o.draft ? "draft.mp4" : "out.mp4");
  const t = Date.now();
  const args = ["render", "src/index.ts", "Video", out, `--props=${path.join(dir, "edit.json")}`, `--public-dir=${dir}`, "--color-space=bt709"]; // bt709 dải TV, gắn nhãn chuẩn (mặc định Remotion ra yuvj420p dải full không nhãn → máy phát hiểu sai, sáng gắt)
  if (o.draft) args.push("--scale=0.5", "--crf=26"); else args.push(`--crf=${CONFIG.render?.crf ?? 16}`, `--jpeg-quality=${CONFIG.render?.jpegQuality ?? 100}`, `--x264-preset=${CONFIG.render?.x264Preset ?? "slow"}`, "--audio-bitrate=192k"); // 06/11/2026 Sếp: video edit mờ hơn gốc — khung JPEG 80 + crf 21 làm mất nét
  // hộp Xuất của Studio (11/11/2026): --crf N, --res 720|1080 (hoặc --scale), --fps 24|25|30|60 → dựng thẳng theo lựa chọn, không mã hoá lại
  if (!o.draft) {
    const set = (k, v) => { const i = args.findIndex((a) => a.startsWith(`--${k}=`)); if (i >= 0) args.splice(i, 1); args.push(`--${k}=${v}`); };
    if (o.crf != null && Number(o.crf) >= 10 && Number(o.crf) <= 40) set("crf", Math.round(Number(o.crf)));
    const sc = o.scale != null ? Number(o.scale) : o.res ? Number(o.res) / W : null;
    if (sc && sc > 0 && sc <= 2) set("scale", +sc.toFixed(4));
  }
  if (o.fps && [24, 25, 30, 60].includes(Number(o.fps))) {
    const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
    rec.format = { ...(rec.format ?? {}), fps: Number(o.fps) };
    const pf = path.join(dir, ".render-props.json"); fs.writeFileSync(pf, JSON.stringify(rec));
    args[4] = `--props=${pf}`;
  }
  log(o.draft ? "Render nháp (540x960)…" : `Render bản chính ${o.res ? `${Math.round(H * Number(o.res) / W)}p` : "1080x1920"}${o.fps ? ` · ${o.fps} fps` : ""}…`);
  remotion(args);
  log(`Dựng xong sau ${((Date.now() - t) / 1000).toFixed(0)}s (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
  // chặn đỉnh tiếng (voice + nhạc + SFX cộng lại dễ chạm 0 dBFS -> vỡ trên điện thoại); hình giữ nguyên
  if (!o.draft) {
    const lim = out.replace(/\.mp4$/, ".lim.mp4");
    const audioRecipe = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
    const native = audioRecipe.style?.original_audio_mode && audioRecipe.style?.original_audio_file === "original-audio.m4a";
    if (native) {
      const af = path.join(dir, "original-audio.m4a");
      if (!fs.existsSync(af)) die("Thiếu luồng tiếng gốc; không xuất bản bị mất tiếng");
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", out, "-i", af, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", lim]);
      if (r.status || !fs.existsSync(lim)) die("Không ghép được đầy đủ luồng tiếng gốc; dừng xuất");
      fs.renameSync(lim, out);
      log("Giữ luồng tiếng gốc đầy đủ, không limiter hoặc encode lại; đo QA trên bản cuối.");
    } else {
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", out, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.84:level=false:attack=3:release=60", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", lim]);
      if (!r.status && fs.existsSync(lim)) fs.renameSync(lim, out);
    }
  }
  let pass = true;
  if (!o.draft) {
    const qb = qcVideo(dir, out);
    giongMau(dir, out);
    if (qb.length && !o["bo-qua-review"]) { for (const x of qb) log(`⛔ Lỗi hình chặn xuất: ${x}`); markRepeat(HOC_DIR, qb.map((why) => ({ kw: /lóa|HDR/i, why })), name); pass = false; }
    else pass = reviewVideo(dir, out, o);
    if (pass !== false && (o["tu-sua"] !== false || o["san-pro"])) {
      const kq = kiemPro(dir, out, o);
      if (!kq.dat) {
        if (!o["lan-sua"]) { const sua = suaTheoCham(dir, kq); log(`🔁 Video chưa đủ chuẩn editor → tự sửa (${sua.join(", ") || "đo lại"}) và dựng lại 1 lần`); return render(name, { ...o, "lan-sua": true }); }
        const qf = path.join(dir, ".qc.json"); try { const q = JSON.parse(fs.readFileSync(qf, "utf8")); q.block = [...(q.block ?? []), ...kq.bat_buoc.map((x) => "chuẩn editor: " + x), ...(kq.bat_buoc.length ? [] : [`chuẩn editor: điểm ${kq.diem}/100 < 85`])]; fs.writeFileSync(qf, JSON.stringify(q, null, 1)); } catch {}
        log(`⛔ Không giao: video vẫn chưa đạt chuẩn editor sau khi tự sửa (${kq.loi.join("; ")})`); pass = false;
      }
    }
  }
  { const r=JSON.parse(fs.readFileSync(path.join(dir,'edit.json'),'utf8')); const evidence={id:crypto.randomUUID(),project:name,at:new Date().toISOString(),input:'edit.json',output:path.basename(out),color_grade:r.color_grade??null,applied:!!(r.color_grade?.enabled&&!r.color_grade?.baked&&r.color_grade?.mode!=='off'&&r.color_grade?.strength>0),baked:!!r.color_grade?.baked,lesson_ids:r.color_grade?.lesson_ids??[],qc:!o.draft?JSON.parse(fs.readFileSync(path.join(dir,'.qc.json'),'utf8')):null,passed:pass,draft:!!o.draft};fs.writeFileSync(path.join(dir,'.color-grade-applied.json'),JSON.stringify(evidence,null,2));fs.mkdirSync(path.join(KIT,'logs'),{recursive:true});fs.appendFileSync(path.join(KIT,'logs/color-grade-renders.jsonl'),JSON.stringify(evidence)+'\n'); }
  if (!pass) {
    // PASS 7 – FIX: tự sửa theo đúng danh sách lỗi của review rồi dựng + chấm lại (tối đa 2 vòng)
    const round = Number(o.vong ?? 0);
    if (round < 2 && o["tu-sua"] !== false && fixFromReview(dir, round + 1)) { log(`🔁 Vòng tự sửa ${round + 1}/2: dựng lại + review lại…`); return render(name, { ...o, vong: round + 1 }); }
    log(`⛔ Video CHƯA ĐẠT review (< 90 điểm) — không đẩy Drive. Xem .review.json (lỗi loại "nguon" = do footage, cần quay bổ sung). Bỏ qua khẩn: vk render ${name} --bo-qua-review`);
    baoLoi("⛔ Video Kit: video chưa đạt", `${name} — xem .review.json`);
    return;
  }
  // xuất kèm (AI Video Studio, MIT © Nguyễn Tất Kiểm): phụ đề .srt + ảnh bìa cover.jpg (khung mặt to, nét) — không bao giờ làm hỏng bước dựng
  if (!o.draft) {
    const xk = spawnSync(process.execPath, [path.join(KIT, "bin/avs/xuat-kem.mjs"), dir, ...(o.dang ? ["--dang"] : [])], { encoding: "utf8", env: { ...process.env, VK_PROJECTS: PROJECTS }, timeout: 300e3 });
    if (xk.status === 0) log(`📎 Xuất kèm: out.srt + cover.jpg${o.dang ? " + dang.json (caption đăng)" : ""}`); else log(`⚠ Xuất kèm lỗi: ${String(xk.stderr || "").trim().slice(0, 160)}`);
    baoXong("🎬 Video Kit dựng xong", `${name}${pass ? "" : " — chưa đạt review, xem lại"}`);
  }
  if (!o.draft && !PUBLIC && CONFIG.drive?.enabled && o.drive !== false) upload(name);
  else if (!o.draft) log(`File: ${out}`);
}

// AI sửa bản dựng theo kết quả review (giờ chữ, khung/crop từng cảnh, tem giá, emoji, chữ phụ đề sai). Trả true nếu có thay đổi
function fixFromReview(dir, round) {
  if (process.env.VK_HOC_AI === "0" || (PUBLIC && !process.env.VK_USER_ANTHROPIC_API_KEY)) return false;
  const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8"));
  let rv = null; try { rv = JSON.parse(fs.readFileSync(path.join(dir, ".review.json"), "utf8")); } catch { return false; }
  const loi = (rv.loi ?? []).filter((x) => x.loai !== "nguon");
  if (!loi.length) { log("Các lỗi còn lại đều do footage gốc — không tự sửa được"); return false; }
  const words = rec.layers.find((l) => l.type === "captions")?.words ?? [];
  const speech = []; for (const w of words) { const l = speech[speech.length - 1]; if (l && w.s - l.e < 0.5) { l.e = w.e; l.t += " " + w.w; } else speech.push({ s: w.s, e: w.e, t: w.w }); }
  const c = compactEdit(rec); if (c.daodien) c.daodien = { hookEnd: rec.daodien.hookEnd, thieu: rec.daodien.plan?.thieu };
  const prompt = `## edit.json hiện tại\n\`\`\`json\n${JSON.stringify(c, null, 1)}\n\`\`\`\n\n## Lời nói theo giờ (đã nắn theo âm thanh thật)\n${speech.map((x) => `${x.s.toFixed(2)}–${x.e.toFixed(2)}: ${x.t}`).join("\n")}\n\n## KẾT QUẢ REVIEW (${rv.tong}/100) — SỬA TỪNG LỖI SAU\n${loi.map((x) => `- ${x.t}s [${x.loai}] ${x.mo_ta} → ${x.sua}`).join("\n")}\n${(rv.bai_hoc_vi_pham ?? []).length ? `\nLỖI CŨ TÁI DIỄN (bắt buộc hết):\n${rv.bai_hoc_vi_pham.map((x) => `- ${x}`).join("\n")}` : ""}

## YÊU CẦU
Sửa edit.json để hết các lỗi trên trong phạm vi sửa được bằng edit.json:
- giờ hiện/tắt của chữ, hook (delay2 = giây dòng 2 hiện sau dòng 1), tem giá, emoji, SFX (bám đúng giờ lời nói ở trên);
- "scenes" (nếu có): đổi "zoom" (1.0–1.9), "cx"/"cy" (tâm 0–1) để crop bỏ mái/tường/vật thừa, đổi "clip"/"ss" để khớp lời — KHÔNG đổi from/to của cảnh;
- "video".zooms (punch-in), thêm priceTag khi lời nói rõ giá, bỏ lớp thừa;
- chữ phụ đề sai: ghi vào khoá gốc "sua_chu": [["chữ sai đúng như trong lời", "chữ đúng"]] (cùng số chữ).
Không đổi "duration", không đụng mảng phụ đề rút gọn. Lỗi cần footage mới thì bỏ qua.
Dưới khối json: mỗi điều đã sửa 1 dòng "- …".`;
  log(`🛠️ Vòng tự sửa ${round}: AI sửa ${loi.length} lỗi theo review…`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-fix-"));
  try {
    const stMau = /^mau-/.test(rec.tuyen ?? "") ? `${styleBible({ options: { style: rec.tuyen } })}\n(Tuyến MẪU Sếp chọn: GIỮ đúng kiểu/cỡ/vị trí/màu phụ đề và kiểu hook của style này — sửa lỗi giờ chữ, khung, âm thanh nhưng không đổi style.)` : "";
    const r = spawnSync(claudeBin(), claudeArgs(`${AI_RULES}\n\n${editorOS()}\n\n${lessonsBlock(lessonsFor(HOC, rec.tuyen ?? ""))}${stMau}\n\n# HƯỚNG DẪN ĐỊNH DẠNG edit.json\n${fs.readFileSync(path.join(KIT, "docs/CHATGPT.md"), "utf8")}`), { input: prompt, encoding: "utf8", env: claudeEnv(PUBLIC), cwd: tmp, timeout: 300e3, maxBuffer: 1 << 26 });
    let res = null; try { res = JSON.parse(r.stdout); } catch {}
    if (!res || res.is_error || !res.result) { log("⚠ AI tự sửa không chạy được"); return false; }
    const { json, notes } = jsonBlock(res.result);
    if (!Array.isArray(json.layers) || !json.layers.length) return false;
    const newScenes = Array.isArray(json.scenes) ? json.scenes : null, suaChu = json.sua_chu;
    delete json.sua_chu;
    const out = restoreEdit(rec, json);
    if (out.daodien) out.daodien = rec.daodien;
    // sửa chữ phụ đề
    const cap = out.layers.find((l) => l.type === "captions");
    const fk = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
    for (const [a, b] of Array.isArray(suaChu) ? suaChu : []) {
      const A = String(a).split(/\s+/), B = String(b).split(/\s+/);
      if (!cap?.words || A.length !== B.length) continue;
      for (let i = 0; i + A.length <= cap.words.length; i++) if (A.every((x, k) => fk(cap.words[i + k].w) === fk(x))) { B.forEach((x, k) => (cap.words[i + k].w = x)); break; }
    }
    // khung/crop/clip từng cảnh (giữ nguyên giờ) -> dựng lại video nền
    let reScenes = false;
    if (newScenes && rec.scenes?.length && newScenes.length === rec.scenes.length) {
      out.scenes = rec.scenes.map((x, i) => { const n = newScenes[i] ?? {}; const y = { ...x };
        if (Number(n.zoom) >= 1 && Number(n.zoom) <= 1.9) { y.zoom = Number(n.zoom); y.cx = Math.min(1, Math.max(0, Number(n.cx ?? x.cx ?? 0.5))); y.cy = Math.min(1, Math.max(0, Number(n.cy ?? x.cy ?? 0.5))); }
        if (n.clip && fs.existsSync(path.join(dir, CLIP_DIR, n.clip))) y.clip = n.clip;
        if (Number(n.ss) >= 0) y.ss = Number(n.ss);
        const cd = probe(path.join(dir, CLIP_DIR, y.clip)).dur; // giây bắt đầu phải nằm trong clip
        y.ss = r2(Math.max(0, Math.min(y.ss ?? 0, cd - 0.4)));
        return y; });
      reScenes = JSON.stringify(out.scenes) !== JSON.stringify(rec.scenes);
    }
    const changed = JSON.stringify(out) !== JSON.stringify(rec);
    if (!changed) { log("AI tự sửa: không đổi được gì thêm"); return false; }
    // dựng lại video nền trước; lỗi thì giữ nguyên bản cũ (main.mp4 + edit.json)
    if (reScenes) {
      const bak = path.join(dir, ".main.truoc-tu-sua.mp4");
      fs.copyFileSync(path.join(dir, "main.mp4"), bak);
      try { renderScenes(dir, out.scenes, { clipVolume: out.voice?.clipVolume }); makeProxy(dir); }
      catch (e) { fs.renameSync(bak, path.join(dir, "main.mp4")); log(`⚠ Dựng lại cảnh lỗi — giữ cảnh cũ, chỉ sửa lớp chữ/âm`); out.scenes = rec.scenes; }
      fs.rmSync(bak, { force: true });
    }
    fs.copyFileSync(ef, path.join(dir, `.edit.truoc-tu-sua-${round}.json`));
    fs.writeFileSync(ef, JSON.stringify(out, null, 2));
    const done = notes.split("\n").filter((x) => /^\s*[-•*]\s+/.test(x)).map((x) => x.replace(/^\s*[-•*]\s+/, "").trim()).slice(0, 12);
    log(`🛠️ Đã sửa: ${done.join(" · ").slice(0, 400)}`);
    return true;
  } catch (e) { log(`⚠ AI tự sửa lỗi: ${e.message}`); return false; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// AI review video đã dựng (dự án AI đạo diễn): chấm 100 điểm theo sổ bài học, < 90 thì chặn xuất
function reviewVideo(dir, out, o = {}) {
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  if (o.review === false || o["bo-qua-review"]) return true;
  // mọi video (kể cả không lời) đều qua AI review
  if (process.env.VK_HOC_AI === "0" || (PUBLIC && !process.env.VK_USER_ANTHROPIC_API_KEY)) return true;
  const rv = aiReview({ file: out, rec, segs: speechSegments(path.join(dir, fs.existsSync(path.join(dir, "voice.m4a")) ? "voice.m4a" : "main.mp4")), lessons: lessonsBlock(lessonsFor(HOC, rec.tuyen ?? "")) + (/^mau-/.test(rec.tuyen ?? "") ? styleBible({ options: { style: rec.tuyen } }) + "\n(Tuyến MẪU Sếp chọn: kiểu/cỡ/vị trí/màu phụ đề theo style này là ĐÚNG ý chủ kênh, không coi là lỗi.)" : ""), model: process.env.VK_DIRECTOR_MODEL || "opus", isUser: PUBLIC, log });
  if (!rv) { log("⚠ AI review không chạy được — cho qua"); return true; }
  fs.writeFileSync(path.join(dir, ".review.json"), JSON.stringify({ at: Date.now(), ...rv }, null, 1));
  log(`🔎 AI review: ${rv.tong}/100 — ${rv.ket_luan ?? ""}`);
  const ls = lessonsFor(HOC, rec.tuyen ?? "");
  const hits = (rv.bai_hoc_vi_pham ?? []).map((v) => { const k = String(v).toLowerCase(); const l = ls.find((x) => k.includes(x.text.toLowerCase().slice(0, 25)) || x.text.toLowerCase().includes(k.slice(0, 25))); return l ? { id: l.id, why: v } : null; }).filter(Boolean);
  const rep = markRepeat(HOC_DIR, hits, path.basename(dir));
  if (rep.length) log(`📕 AI review: ${rep.length} bài học bị tái phạm — đã ghi, video sau ưu tiên số 1`);
  for (const x of (rv.loi ?? []).slice(0, 10)) log(`   • ${x.t ?? "?"}s [${x.loai}] ${x.mo_ta} → ${x.sua}`);
  // ERROR MEMORY: lỗi cũ (đã có trong sổ bài học) tái diễn -> DỪNG XUẤT dù điểm cao
  if ((rv.bai_hoc_vi_pham ?? []).length) { log(`⛔ Lỗi cũ tái diễn (${rv.bai_hoc_vi_pham.length}): ${rv.bai_hoc_vi_pham.map((x) => String(x).slice(0, 60)).join(" | ")}`); return false; }
  const t = Number(rv.tong);
  if (t >= 90 && t < 95) log(`🔁 ${t}/100: đạt nhưng nên review lại (≥ 95 mới là professional-ready)`);
  if (t >= 95) log(`🏆 ${t}/100: professional-ready`);
  return t >= 90;
}
// QC kỹ thuật sau khi dựng: khung đen, độ lớn tiếng (chuẩn mạng xã hội ~ -14 LUFS), tiếng bị vỡ, khổ hình -> .qc.json
function qcVideo(dir, file) {
  try {
    const i = probe(file);
    const r = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-vf", "scale=270:-2,blackdetect=d=0.15:pix_th=0.06", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
    const err = String(r.stderr);
    const black = [...err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const lufs = Number(err.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0]);
    const peak = Number(err.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.pop()?.match(/-?[\d.]+/)?.[0]);
    const bad = [];
    if (i.w !== W || i.h !== H) bad.push(`khổ ${i.w}x${i.h}`);
    if (black.length) bad.push(`khung đen ${black.map(([a, b]) => `${a.toFixed(1)}–${b.toFixed(1)}s`).join(", ")}`);
    if (!(lufs > -17 && lufs < -11)) bad.push(`độ lớn ${lufs} LUFS (nên -14)`);
    if (peak > -0.5) bad.push(`tiếng chạm ${peak} dBFS (dễ vỡ)`);
    // HÌNH LÓA / BẠC MÀU / CHÁY SÁNG (bài học 27/10: video iPhone HDR không chuyển SDR -> lóa)
    const block = [];
    const mainF = path.join(dir, "main.mp4");
    if (fs.existsSync(mainF) && hdrKind(mainF)) block.push(`video nền còn là HDR (${hdrKind(mainF)}) chưa chuyển SDR — hình sẽ bạc màu, lóa`);
    const st = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "select='not(mod(n\\,30))',scale=270:-2,signalstats,metadata=print:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
    const vals = (k) => [...String(st.stdout + st.stderr).matchAll(new RegExp(`${k}=([\\d.]+)`, "g"))].map((m) => Number(m[1]));
    const sat = vals("SATAVG"), yhi = vals("YHIGH"), yav = vals("YAVG");
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const satM = mean(sat), yavM = mean(yav), burn = yhi.length ? yhi.filter((v) => v >= 240).length / yhi.length : 0;
    // 11/11/2026: chỉ CHẶN khi bản dựng bạc hơn hẳn nguồn (lỗi HDR/lọc màu); cảnh vốn ít màu (tường trắng, áo trắng) chỉ cảnh báo
    let satNguon = null;
    if (satM != null && satM < 12 && fs.existsSync(mainF)) {
      const sn = spawnSync("ffmpeg", ["-v", "error", "-i", mainF, "-vf", "select='not(mod(n\\,30))',scale=270:-2,signalstats,metadata=print:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
      satNguon = mean([...String(sn.stdout + sn.stderr).matchAll(/SATAVG=([\d.]+)/g)].map((m) => Number(m[1])));
    }
    // 11/11/2026 (nghiệm thu Studio): màu do NGƯỜI chọn trong Studio (lớp mauTay: bộ lọc đen trắng/cổ điển, bão hoà, sáng…) là ý đồ, không phải lỗi HDR → chỉ cảnh báo
    let mauTay = false;
    try { mauTay = (JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8")).layers ?? []).some((l) => l.mauTay && l.enabled !== false && ["look", "brightness", "contrast", "saturate"].some((k) => l[k] != null)); } catch {}
    if (satM != null && satM < 12) {
      const msg = `hình bạc màu (độ bão hoà TB ${satM.toFixed(0)}${satNguon != null ? `, nguồn ${satNguon.toFixed(0)}` : ""}, chuẩn 20–40)`;
      if (mauTay) bad.push(msg + " — do bộ lọc/màu người chọn trong Studio, không chặn");
      else if (satNguon == null || satM < satNguon * 0.8) block.push(msg + " — cảm giác lóa"); else bad.push(msg + " — do cảnh quay vốn ít màu, không chặn");
    }
    if (burn > 0.35) (mauTay ? bad : block).push(`cháy sáng: ${(burn * 100).toFixed(0)}% khung có 10% điểm ảnh sáng nhất ≥ 240${mauTay ? " — có chỉnh màu tay trong Studio, không chặn" : ""}`);
    if (yavM != null && yavM > 160) (mauTay ? bad : block).push(`hình quá sáng (độ sáng TB ${yavM.toFixed(0)}/255)${mauTay ? " — có chỉnh màu tay trong Studio, không chặn" : ""}`);
    bad.push(...block);
    // CHỈ SỐ NHƯ EDITOR CHUYÊN NGHIỆP (06/11/2026): độ nét so với nguồn, sáng mặt nhân vật, bitrate
    const mo = (f) => { const r = spawnSync("ffmpeg", ["-v", "error", "-i", f, "-vf", "select='not(mod(n\\,15))',scale=720:1280:flags=area,format=gray,blurdetect=block_width=32:block_height=32,metadata=print:file=-", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }); return mean([...String(r.stdout + r.stderr).matchAll(/blur=([\d.]+)/g)].map((m) => Number(m[1]))); };
    const moOut = mo(file), moNguon = fs.existsSync(mainF) ? mo(mainF) : null;
    const net = moOut && moNguon ? r2(moOut / moNguon) : null; // 1.00 = nét như nguồn; > 1 = mờ hơn
    const mat = faceLuma(dir, file);
    const mbps = i.dur ? r2(fs.statSync(file).size * 8 / i.dur / 1e6) : null;
    // 01/12/2026: clone-1796103929145 mờ hơn nguồn 240% (lớp blur mẫu Combo trà sữa) vẫn giao vì chỉ cảnh báo → mờ >60% là CHẶN, trừ khi người dùng tự thêm hiệu ứng mờ trong Studio.
    let moTay = false;
    try { moTay = (JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8")).layers ?? []).some((l) => l.type === "effect" && l.mauTay && ["blur", "zoomblur", "pixelate"].includes(l.kind)); } catch {}
    if (net != null && net > 1.6 && !moTay) { const m = `mờ hơn nguồn ${Math.round((net - 1) * 100)}% — hình nhoè, không giao`; block.push(m); bad.push(m); }
    else if (net != null && net > 1.08) bad.push(`mờ hơn nguồn ${Math.round((net - 1) * 100)}% (zoom quá tay / nén mạnh)${moTay ? " — có hiệu ứng mờ người chọn trong Studio, không chặn" : ""}`);
    if (mat != null && mat < 0.42) bad.push(`mặt nhân vật tối (${Math.round(mat * 100)}%, chuẩn 50–75%)`);
    if (mat != null && mat > 0.82) bad.push(`mặt nhân vật chói (${Math.round(mat * 100)}%, chuẩn 50–75%)`);
    if (mbps != null && mbps < 6) bad.push(`bitrate thấp ${mbps} Mbps (chuẩn ≥ 6 cho 1080p)`);
    fs.writeFileSync(path.join(dir, ".qc.json"), JSON.stringify({ at: Date.now(), w: i.w, h: i.h, dur: i.dur, lufs, peak, black, sat: satM, yavg: yavM, burn, net, mat: mat == null ? null : r2(mat), mbps, bad, block }, null, 1));
    log(bad.length ? `⚠ QC: ${bad.join(" · ")}` : `✅ QC kỹ thuật: ${i.w}x${i.h}, ${lufs} LUFS, đỉnh ${peak} dBFS, không khung đen, màu ổn (bão hoà ${satM?.toFixed(0)}, sáng ${yavM?.toFixed(0)})`);
    log(`📏 Chỉ số hình: nét ${net == null ? "?" : net <= 1.03 ? "như nguồn" : `kém nguồn ${Math.round((net - 1) * 100)}%`} · sáng mặt ${mat == null ? "không có mặt" : Math.round(mat * 100) + "%"} · ${mbps} Mbps · cháy sáng ${Math.round(burn * 100)}% khung`);
    return block;
  } catch (e) { log(`⚠ QC lỗi: ${e.message}`); return []; }
}

// 🧬 GIỮ STYLE TUYẾN MẪU (12/11/2026, kiểm đường thật: AI tự sửa theo review đổi kiểu/vị trí/cỡ phụ đề, có lần tắt luôn phụ đề → video không còn
// giống mẫu Sếp chọn). Tuyến mau-*: trước mỗi lần dựng, đưa lớp phụ đề về đúng kiểu của tuyến (kiểu, cỡ, vị trí, font, màu, viết hoa, bật).
// Vị trí vẫn được máy né mặt lúc dựng (luật chất lượng); chữ phụ đề/giờ chữ người sửa giữ nguyên.
function giuStyleMau(rec) {
  const t = String(rec.tuyen ?? "");
  if (!/^mau-[a-z0-9-]+$/.test(t)) return [];
  let p = null; try { p = JSON.parse(fs.readFileSync(path.join(PRESETS, `${t}.json`), "utf8")); } catch { return []; }
  const c = p.options?.captions ?? {}, doi = [];
  for (const l of rec.layers ?? []) {
    if (l.type !== "captions" || l.mauTay) continue;
    if (l.enabled === false) { l.enabled = true; doi.push("bật lại phụ đề"); }
    for (const k of ["style", "top", "size", "uppercase", "font", "color", "activeColor"]) if (c[k] != null && JSON.stringify(l[k]) !== JSON.stringify(c[k])) { doi.push(`${k} ${JSON.stringify(l[k] ?? null)}→${JSON.stringify(c[k])}`); l[k] = c[k]; }
  }
  for (const k of ["primary", "accent"]) if (p.theme?.[k] && rec.theme && rec.theme[k] !== p.theme[k]) { doi.push(`theme.${k}`); rec.theme[k] = p.theme[k]; }
  return doi;
}

// 🧬 VÒNG PHẢN HỒI tuyến mẫu (12/11/2026): video dựng bằng tuyến mau-* → đo lại + chấm ĐỘ GIỐNG MẪU, ghi vào .qc.json (giongMau) — không chặn xuất
function giongMau(dir, out) {
  try {
    if (process.env.VK_MAU_KHONG_CHAM === "1") return;
    const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
    const t = String(rec.tuyen ?? "");
    if (!/^mau-[a-z0-9-]+$/.test(t) || !fs.existsSync(path.join(KIT, "mau", t, "mau", "analysis.json"))) return;
    const wf = path.join(os.tmpdir(), `vk-gm-${process.pid}.json`);
    fs.writeFileSync(wf, JSON.stringify((rec.layers.find((l) => l.type === "captions")?.words ?? []).map(({ w, s, e }) => ({ w, s, e }))));
    const r = spawnSync(process.execPath, [path.join(KIT, "bin/mau.mjs"), "cham", t, out, "--words", wf, "--edit", path.join(dir, "edit.json"), "--json"], { encoding: "utf8", timeout: 240e3 });
    fs.rmSync(wf, { force: true });
    const j = JSON.parse(String(r.stdout).split("\n").find((l) => l.startsWith("JSON:"))?.slice(5) ?? "null");
    if (!j) return log(`⚠ Chấm giống mẫu lỗi: ${String(r.stderr).trim().slice(-160)}`);
    const qf = path.join(dir, ".qc.json"), qc = JSON.parse(fs.readFileSync(qf, "utf8"));
    qc.giongMau = { tuyen: t, tong: j.tong, muc: j.muc, at: Date.now() };
    fs.writeFileSync(qf, JSON.stringify(qc, null, 1));
    log(`🧬 Giống mẫu ${t}: ${j.tong}/100${j.tong < 60 ? " — thấp, xem .qc.json (giongMau) để biết lệch chỗ nào" : ""}`);
  } catch (e) { log(`⚠ Chấm giống mẫu lỗi: ${e.message}`); }
}

// Khổ xuất thêm ngoài 9:16
const KHUNG = { "1:1": [1080, 1080], "4:5": [1080, 1350], "16:9": [1920, 1080] };

// Bản xem nhanh 540p rất nhẹ (~1–2 MB/15s) giữ trên máy để phát ngay trên web — bản đầy đủ chỉ nằm trên Drive
function makePreview(dir, src) {
  run("ffmpeg", ["-v", "error", "-y", "-i", src, "-vf", "scale=540:-2", "-c:v", "libx264", "-crf", "30", "-preset", "veryfast", "-c:a", "aac", "-b:a", "80k", "-ac", "1", "-movflags", "+faststart", path.join(dir, "preview.mp4")]);
  return fs.statSync(path.join(dir, "preview.mp4")).size;
}

// Đẩy out.mp4 lên Google Drive (rclone), ghi drive.json, xoá bản trên máy nếu keepLocal=false
function upload(name) {
  const dir = projDir(name);
  if (deleting(dir)) die("Dự án đang được xử lý xoá.");
  const previousDrive = fs.existsSync(path.join(dir,"drive.json")) ? JSON.parse(fs.readFileSync(path.join(dir,"drive.json"),"utf8")) : {};
  const out = path.join(dir, "out.mp4");
  if (!fs.existsSync(out)) die("Chưa có out.mp4 để đẩy lên Drive. Chạy: vk render " + name);
  const d = CONFIG.drive;
  const remoteName = `${name}.mp4`;
  const base = [`--drive-root-folder-id=${d.folderId}`];
  log("Đang đẩy lên Drive…");
  const t = Date.now();
  const r = spawnSync("rclone", ["copyto", out, `${d.remote}${remoteName}`, ...base, "--stats=2s", "--stats-one-line", "-v", "--retries=3", "--low-level-retries=10", "--checksum"], { encoding: "utf8", stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) die(`Đẩy lên Drive thất bại — video vẫn giữ ở ${out}. Thử lại: vk upload ${name}`);
  const ls = JSON.parse(run("rclone", ["lsjson", d.remote, ...base, "--files-only", "--include", remoteName]) || "[]");
  const f = ls.find((x) => x.Name === remoteName);
  if (!f || f.Size !== fs.statSync(out).size) die(`Drive báo sai dung lượng — giữ lại ${out}. Thử lại: vk upload ${name}`);
  const info = { variants: previousDrive.variants || {}, id: f.ID, name: remoteName, size: f.Size, link: `https://drive.google.com/file/d/${f.ID}/view`, folder: `https://drive.google.com/drive/folders/${d.folderId}`, uploadedAt: Date.now() };
  fs.writeFileSync(path.join(dir, "drive.json"), JSON.stringify(info, null, 2));
  const pv = makePreview(dir, out);
  log(`Bản xem nhanh: ${(pv / 1e6).toFixed(1)} MB`);
  // khổ phụ (vuông / 4:5 / ngang): video dọc đặt giữa, 2 bên nền mờ — đẩy Drive cùng thư mục
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  // Keep receipts for older aspect ratios until their Drive files are deleted.
  for (const k of rec.exports ?? []) {
    const sz = KHUNG[k]; if (!sz) continue;
    const vf = path.join(dir, `.out-${k.replace(":", "x")}.mp4`);
    const [w, h] = sz;
    run("ffmpeg", ["-v", "error", "-y", "-i", out, "-filter_complex",
      `[0:v]split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=40:3,eq=brightness=-0.12[bg];[b]scale=-2:${h}[fg];[bg][fg]overlay=(W-w)/2:0,format=yuv420p[v]`,
      "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-crf", String(CONFIG.render?.crf ?? 21), "-preset", "medium", "-c:a", "copy", "-movflags", "+faststart", vf]);
    const rn = `${name}-${k.replace(":", "x")}.mp4`;
    log(`Đẩy khổ ${k} lên Drive…`);
    const rv = spawnSync("rclone", ["copyto", vf, `${d.remote}${rn}`, ...base, "--retries=3", "--checksum"], { stdio: ["ignore", "inherit", "inherit"] });
    if (rv.status === 0) {
      const lv = JSON.parse(run("rclone", ["lsjson", d.remote, ...base, "--files-only", "--include", rn]) || "[]").find((x) => x.Name === rn);
      if (lv) { info.variants[k] = { id: lv.ID, name: rn, link: `https://drive.google.com/file/d/${lv.ID}/view` }; fs.writeFileSync(path.join(dir,"drive.json"),JSON.stringify(info,null,2)); }
      fs.rmSync(vf, { force: true });
    } else log(`⚠ Không đẩy được khổ ${k} — giữ file ${vf}`);
  }
  fs.writeFileSync(path.join(dir, "drive.json"), JSON.stringify(info, null, 2));
  if (!d.keepLocal) fs.unlinkSync(out);
  log(`Đã lên Drive sau ${((Date.now() - t) / 1000).toFixed(0)}s: ${info.link}${d.keepLocal ? "" : " (đã xoá bản trên máy)"}`);
}

// ---------------- Lệnh ----------------
const { pos, o } = parseArgs(process.argv.slice(2));
// AI tự soát bản dựng mới theo sổ bài học (góp ý các video trước) -> chủ không phải nhắc lại. Lỗi thì giữ bản máy dựng.
function applyLessons(dir, rec) {
  const list = lessonsFor(HOC, rec.tuyen ?? "");
  if (!list.length) return;
  if (process.env.VK_HOC_AI === "0" || (PUBLIC && !process.env.VK_USER_ANTHROPIC_API_KEY)) return;
  log(`🧠 AI tự soát theo ${list.length} bài học từ góp ý trước…`);
  const guide = fs.readFileSync(path.join(KIT, "docs/CHATGPT.md"), "utf8");
  const lt = fs.existsSync(path.join(dir, "loi-thoai.txt")) ? fs.readFileSync(path.join(dir, "loi-thoai.txt"), "utf8") : "";
  const prompt = `## edit.json hiện tại\n\`\`\`json\n${JSON.stringify(compactEdit(rec), null, 1)}\n\`\`\`\n\n## loi-thoai.txt\n\`\`\`\n${lt}\`\`\`\n\n${APPLY_TASK}\n`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-ap-"));
  try {
    const r = spawnSync(claudeBin(), claudeArgs(`${AI_RULES}\n\n${editorOS()}\n\n${lessonsBlock(list)}\n\n# HƯỚNG DẪN ĐỊNH DẠNG edit.json\n${guide}`), { input: prompt, encoding: "utf8", env: claudeEnv(PUBLIC), cwd: tmp, timeout: 240e3, maxBuffer: 1 << 26 });
    let res = null; try { res = JSON.parse(r.stdout); } catch {}
    if (!res || res.is_error || !res.result) return log(`⚠ AI tự soát theo bài học không chạy được — giữ bản máy dựng`);
    const { json, notes } = jsonBlock(res.result);
    if (!Array.isArray(json.layers) || !json.layers.length) return log(`⚠ AI tự soát trả bản thiếu lớp — giữ bản máy dựng`);
    const out = restoreEdit(rec, json);
    // AI đổi cỡ chữ phụ đề -> chia trang lại cho vừa dòng (như lúc máy dựng)
    out.layers.filter((l) => l.type === "captions" && l.pages).forEach((l, i) => {
      const o = rec.layers.filter((x) => x.type === "captions")[i];
      if (o && (o.size ?? 86) !== (l.size ?? 86) && !l.maxChars) l.pages = pagesFor(sentences(l.words), l.wordsPerPage ?? 3, Math.floor(1000 / ((l.size ?? 86) * 0.8)));
    });
    const changed = JSON.stringify(out) !== JSON.stringify(rec);
    if (changed) {
      fs.writeFileSync(path.join(dir, ".edit.truoc-bai-hoc.json"), JSON.stringify(rec, null, 2));
      fs.copyFileSync(path.join(dir, ".edit.truoc-bai-hoc.json"), path.join(dir, ".edit.prev.json")); // nút hoàn tác về bản máy dựng
      fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(out, null, 2));
    }
    const applied = changed ? notes.split("\n").filter((x) => /^\s*[-•*]\s+/.test(x)).map((x) => x.replace(/^\s*[-•*]\s+/, "").trim()).filter(Boolean).slice(0, 12) : [];
    fs.writeFileSync(path.join(dir, ".bai-hoc-da-ap.json"), JSON.stringify({ at: Date.now(), soBai: list.length, lessons: list.map(({ id, text }) => ({ id, text })), applied, cost: res.total_cost_usd ?? null }, null, 1));
    log(`🧠 Đã tự áp bài học: ${applied.length ? applied.join(" · ").slice(0, 240) : "không có bài nào cần đổi"}`);
  } catch (e) { log(`⚠ AI tự soát lỗi: ${e.message} — giữ bản máy dựng`); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

const cmd = pos[0];

// Xử lý 1 hoặc nhiều video nguồn thành main.mp4 (nhiều video -> ghép có chuyển cảnh). Trả { fit, clips, timemap }
function buildMain(inputs, dir, opt, transition, tdur) {
  const infos = inputs.map((f) => probe(f));
  if (inputs.length === 1) {
    const r = prepare(inputs[0], path.join(dir, "main.mp4"), opt, infos[0]);
    return { fit: r.fit, clips: [{ file: path.basename(inputs[0]), start: 0, end: r2(probe(path.join(dir, "main.mp4")).dur) }], timemap: { keep: r.keep, speed: r.speed } };
  }
  const tmp = inputs.map((_, i) => path.join(dir, `.clip-${i}.mp4`));
  let fit;
  inputs.forEach((f, i) => { log(`Xử lý clip ${i + 1}/${inputs.length}: ${path.basename(f)}`); fit = prepare(f, tmp[i], opt, infos[i]).fit; });
  log(`Ghép ${inputs.length} clip, chuyển cảnh "${transition}" ${tdur}s`);
  const pos = joinClips(tmp, path.join(dir, "main.mp4"), transition, tdur);
  tmp.forEach((f) => fs.rmSync(f, { force: true }));
  return { fit, clips: pos.map((c, i) => ({ file: path.basename(inputs[i]), ...c })), timemap: null };
}

if (cmd === "new") {
  let inputs = pos.slice(1);
  // MULTICAM (AI Video Studio, MIT © Nguyễn Tất Kiểm): 2–3 máy quay cùng lúc, mỗi máy 1 mic → tự chuyển góc theo người đang nói
  if (o.multicam && inputs.length >= 2 && inputs.length <= 3 && inputs.every((f) => fs.existsSync(f))) inputs = [multicamJoin(inputs)];
  if (!inputs.length || inputs.some((f) => !fs.existsSync(f))) die("Cách dùng: vk new <video> [video2 video3…] --tuyen <tuyến> [--name ten] [--speed 1.1] [--fit cover|blur|auto] [--no-cut] [--transition fade] [--tdur 0.5] [--srt phude.srt] [--no-render]\n  Không thấy: " + inputs.filter((f) => !fs.existsSync(f)).join(", "));
  const preset = loadPreset(o.tuyen ?? "meo");
  const opt = { ...(preset.options ?? {}) };
  if (o.speed) opt.speed = Number(o.speed);
  if (o.fit) opt.fit = o.fit;
  if (o.cut === false) opt.cutSilence = false;
  const transition = o.transition || "fade", tdur = o.tdur != null ? Number(o.tdur) : 0.5;
  const input = inputs[0];
  let name = o.name ? slug(o.name) : `${new Date().toISOString().slice(5, 10)}-${slug(path.basename(input, path.extname(input)).replace(/^FSave\.com_Reels_/i, ""))}`;
  let dir = path.join(PROJECTS, name);
  if (fs.existsSync(path.join(dir, "edit.json")) && !o.force) die(`Project "${name}" đã có. Đặt --name khác hoặc thêm --force để làm lại từ đầu.`);
  fs.mkdirSync(dir, { recursive: true });
  // 07/11/2026: .nguon.json lấy MIN với bản cũ (để nhiều clip trong 1 lượt) -> làm lại --force bằng nguồn 1080p vẫn dính hệ số 0,67 của lần 720p
  // trước, zoom bị hạ về 1,12 (MF-0020 dựng lại 1080p: "bé quá nhỏ"). Lượt new mới = đo lại từ đầu.
  fs.rmSync(path.join(dir, ".nguon.json"), { force: true });
  // ✨ LÀM ĐẸP NHÂN VẬT (02/12/2026): bake nguồn TRƯỚC mọi bước cắt/ghép; hỏng thì tự dùng bản gốc (bin/lam-dep/bake.mjs)
  let lamDep = null, lamDepGoc = null, lamDepTu = {};
  if (o["lam-dep"]) {
    const { lamDepNguon } = await import("./lam-dep/bake.mjs");
    const r = await lamDepNguon(dir, inputs, o["lam-dep"], { log, lenh: { flow: "new", args: process.argv.slice(2) } });
    lamDepGoc = inputs; lamDepTu = Object.fromEntries(inputs.map((f, i) => [path.resolve(f), r.inputs[i]])); // lồng voice: tên clip + bảng clip→món theo file gốc
    inputs = r.inputs; lamDep = r.snapshot;
  }
  const t = Date.now();
  for (const f of inputs) { const i = probe(f); log(`Video gốc: ${path.basename(f)} — ${i.w}x${i.h}, ${i.dur.toFixed(1)}s, ${i.hasAudio ? "có tiếng" : "KHÔNG có tiếng"}`); }
  log(`Tuyến "${preset.name}"`);
  let products = o.products ? readProducts(o.products) : [];
  if (products.length) log(`Bảng sản phẩm: ${products.length} món`);
  let built, words = [], scenes = null, clipLabels = null, director = null;
  if (o.voice) {
    // ---- lồng voice: voice làm xương sống, clip đặt theo lời ----
    if (!fs.existsSync(o.voice)) die("Không thấy file voice: " + o.voice);
    const cd = path.join(dir, CLIP_DIR);
    fs.rmSync(cd, { recursive: true, force: true }); // làm lại (--force): không giữ clip cũ
    fs.mkdirSync(cd, { recursive: true });
    const srcToClip = {};
    for (const f of lamDepGoc ?? inputs) {
      let base = path.basename(f, path.extname(f));
      // giao diện web lưu file tải lên thành "<mã>-<tên gốc>" trong thư mục uploads -> bỏ mã để còn tên sản phẩm
      if (o["strip-upload-prefix"] && path.resolve(path.dirname(f)) === path.resolve(String(o["strip-upload-prefix"]))) base = base.replace(/^[a-z0-9]{8,}-/i, "");
      let fn = slug(base) + path.extname(f).toLowerCase(), k = 2;
      while (fs.existsSync(path.join(cd, fn))) fn = `${slug(base)}-${k++}${path.extname(f).toLowerCase()}`;
      fs.copyFileSync(lamDepTu[path.resolve(f)] ?? f, path.join(cd, fn), fs.constants.COPYFILE_FICLONE);
      srcToClip[path.resolve(f)] = fn;
    }
    // --clipmap: {"<đường dẫn clip gốc>": "<tên món>" | "chung"} — chọn tay trên giao diện
    const rawMap = o.clipmap ? JSON.parse(fs.readFileSync(o.clipmap, "utf8")) : {};
    const clipMap = Object.fromEntries(Object.entries(rawMap).map(([k, v]) => [srcToClip[path.resolve(k)], String(v)]).filter(([k, v]) => k && v && v !== "auto"));
    let vdur = prepareVoice(o.voice, path.join(dir, "voice.m4a"), opt);
    vdur = tightenVoice(path.join(dir, "voice.m4a"));
    run("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "voice.m4a"), "-ac", "1", "-ar", "16000", path.join(dir, ".voice-tho.wav")]); // khớp nhịp với voice đã gọn
    log(`Voice đã xử lý: ${vdur.toFixed(1)}s`);
    const hint = productHint([...products, ...clipCatalog(dir).filter((c) => !c.general && !cameraName(c.key)).map((c) => ({ name: c.key.replace(/-/g, " ") }))]);
    words = transcribe(dir, o.lang ?? opt.lang ?? "vi", path.join(dir, "voice.m4a"), hint);
    const tho = path.join(dir, ".voice-tho.wav");
    if (junkSecs > 3 && fs.existsSync(tho)) {
      log(`Whisper nghe hỏng ${junkSecs.toFixed(0)}s — nghe lại bằng bản voice chưa lọc…`);
      const w2 = transcribe(dir, o.lang ?? opt.lang ?? "vi", tho, hint);
      if (w2.length > words.length) words = w2;
    }
    fs.rmSync(tho, { force: true });
    // dò lần nói hỏng mà Whisper đã gộp mất (nghe lại từng đoạn quanh chữ bị kéo dài)
    const rt = retakeScan(dir, path.join(dir, "voice.m4a"), words, o.lang ?? opt.lang ?? "vi");
    words = rt.words; var retakes = rt.retakes;
    for (const x of retakes) log(`🔁 Phát hiện nói lại: "${x.text}" → "${x.again}" (${x.a.toFixed(1)}–${x.b.toFixed(1)}s) — sẽ cắt lần đầu`);
    log(words.length ? `Bóc lời voice: ${words.length} chữ` : "⚠ Không nghe thấy lời trong voice");
    if (products.length) fixProductWords(words, products);
    const catalog = clipCatalog(dir);
    // AI đạo diễn: xem hình clip + đọc lời -> cắt câu vấp/nói lại, sửa chữ, chọn clip đúng nội dung, gợi ý chữ/tem giá/sticker
    const canAI = o.ai !== false && o.daodien !== false && words.length && (!PUBLIC || process.env.VK_USER_ANTHROPIC_API_KEY);
    const dd = canAI ? askDirector({ dir, catalog, sents: sentences(words), products, clipDir: CLIP_DIR, model: process.env.VK_DIRECTOR_MODEL || "opus", isUser: PUBLIC, lessons: lessonsBlock(lessonsFor(HOC, preset.name)) + styleBible(preset), log }) : null;
    if (dd) {
      const sents0 = sentences(words);
      dd.drop = [...fillerDrops(sents0), ...(dd.drop ?? [])];
      // câu không có hình minh chứng (khop=false) -> bỏ luôn lời thoại đó (không làm thẻ chữ nền mờ)
      for (const p of dd.plan ?? []) if (p.khop === false && sents0[p.s]) { dd.drop.push({ s: p.s, why: "không có hình minh chứng" }); }
      const dr = dropRanges(sents0, words, dd.drop, vdur), cut = dr.cut;
      // lần nói hỏng máy dò được: bỏ chữ trong đoạn đó
      words.forEach((w, i) => { if ((retakes ?? []).some((x) => w.s >= x.a - 0.02 && w.e <= x.b + 0.02)) cut.add(i); });
      for (const x of retakes ?? []) dr.ranges.push([r2(Math.max(0, x.a - 0.05)), r2(x.b + 0.05)]);
      const gaps = gapRanges(words, cut, vdur);
      const ranges = mergeRanges([...dr.ranges, ...gaps]);
      if (gaps.length) log(`⏱️ Cắt ${gaps.length} khoảng lặng/khoảng chết (${gaps.reduce((t, [a, b]) => t + b - a, 0).toFixed(1)}s)`);
      const pos = new Map(words.map((w, i) => [w, i]));
      const keptIdx = [], kept = [];
      sents0.forEach((s, i) => {
        const ws = s.words.filter((w) => !cut.has(pos.get(w)));
        if (!ws.length) return;
        const st = { words: ws };
        if (dd.fix?.[i] ?? dd.fix?.[String(i)]) applyFix(st, dd.fix[i] ?? dd.fix[String(i)]);
        keptIdx.push(i); kept.push(st);
      });
      const sh = shiftTime(ranges);
      for (const st of kept) { for (const w of st.words) { w.s = r2(sh(w.s)); w.e = r2(sh(w.e)); } Object.assign(st, { start: st.words[0].s, end: st.words[st.words.length - 1].e, text: st.words.map((x) => x.w).join(" ").replace(/[,.]$/, "") }); }
      if (ranges.length) {
        fs.copyFileSync(path.join(dir, "voice.m4a"), path.join(dir, ".voice-truoc-cat.m4a"));
        vdur = r2(cutAudio(path.join(dir, "voice.m4a"), ranges, vdur));
        log(`✂️ Cắt ${dr.ranges.length} chỗ nói vấp / nói lại / không có hình (${dr.ranges.reduce((s, [a, b]) => s + b - a, 0).toFixed(1)}s): ${[...(dd.drop ?? []).map((d) => `"${(d.text || sents0[d.s]?.text || "").slice(0, 40)}"${d.why === "không có hình minh chứng" ? " (không có hình)" : ""}`), ...(retakes ?? []).map((x) => `"${x.text}" (nói lại)`)].join(", ")}`);
      }
      // teaser: câu đắt nhất phát trước làm hook (result first), câu gốc vẫn ở chỗ cũ
      const tk = dd.teaser && typeof dd.teaser === "object" ? keptIdx.indexOf(Number(dd.teaser.s)) : -1;
      let teaser = false;
      if (tk >= 0 && kept[tk].end - kept[tk].start <= 4.5 && kept[tk].end - kept[tk].start >= 0.8) {
        const st = kept[tk];
        if (!fs.existsSync(path.join(dir, ".voice-truoc-cat.m4a"))) fs.copyFileSync(path.join(dir, "voice.m4a"), path.join(dir, ".voice-truoc-cat.m4a"));
        const { shift, a } = prependTeaser(path.join(dir, "voice.m4a"), st, vdur);
        const tw = st.words.map((w) => ({ ...w, s: r2(w.s - a), e: r2(w.e - a) }));
        for (const x of kept) for (const w of x.words) { w.s = r2(w.s + shift); w.e = r2(w.e + shift); }
        for (const x of kept) { x.start = x.words[0].s; x.end = x.words[x.words.length - 1].e; }
        kept.unshift({ words: tw, start: tw[0].s, end: tw[tw.length - 1].e, text: st.text, teaser: true });
        keptIdx.unshift(keptIdx[tk]);
        vdur = r2(vdur + shift);
        teaser = true;
        log(`🪝 Đưa câu "${st.text.slice(0, 50)}" lên đầu làm hook (${shift.toFixed(1)}s)`);
      }
      words = kept.flatMap((st) => st.words);
      const music = pickMusic(dd.music);
      const hookEnd = hookEndOf(kept, teaser);
      const sync = musicSync(music, hookEnd);
      scenes = planScenes({ plan: dd, sents: kept, keptIdx, catalog, end: vdur, beats: sync.beat, phase: sync.phase, hookEnd });
      clipLabels = Object.fromEntries(catalog.map((c, i) => [c.file, { label: "chung", by: "ai", desc: String(dd.clips?.[i + 1] ?? dd.clips?.[String(i + 1)] ?? "") }]));
      director = { plan: dd, kept, keptIdx, music, hookEnd, sync };
      log(`🎬 AI đạo diễn: ${scenes.length} cảnh, ${dd.plan.filter((p) => p.title).length} món, ${dd.plan.filter((p) => p.price).length} tem giá${dd.cost ? ` (~${dd.cost.toFixed(2)} USD)` : ""}`);
      if (dd.thieu?.length) log(`📹 Thiếu clip cho: ${dd.thieu.join(", ")} — quay thêm rồi bấm ⬆️ Thêm clip + 🔄 AI xếp lại để video khớp hơn`);
    } else {
      if (canAI) log("⚠ AI đạo diễn không chạy được — xếp cảnh theo bảng sản phẩm/thứ tự");
      const linked = linkClips(products, catalog, { map: clipMap, words, dir, ai: o.ai !== false });
      products = linked.products; clipLabels = linked.labels;
      log(`${catalog.length} clip: ${Object.values(clipLabels).filter((x) => x.label === "chung").length} cảnh chung, ${products.filter((p) => p.clips?.length).length} sản phẩm có clip`);
      scenes = assignScenes({ sents: sentences(words), words, end: vdur, products, catalog, labels: clipLabels, maxShot: opt.maxShot ?? 3.5 });
    }
    renderScenes(dir, scenes, { clipVolume: o.clipVolume ?? opt.clipVolume });
    built = { fit: "cover", clips: [], timemap: null };
  } else built = buildMain(inputs, dir, opt, transition, tdur);
  let end = probe(path.join(dir, "main.mp4")).dur;
  // LÀM SẠCH GIỌNG (AI Video Studio voice_clean, MIT © Nguyễn Tất Kiểm; đo 10/11/2026: chuỗi lọc cũ kéo ồn lúc nghỉ lên — SNR 11,7 → 5,9 dB,
  // mức 3 đạt 26,3 dB, Whisper đọc rõ ngang nhau, 0/18 lần sập). Tắt: config.json "lamSachGiong": 0 · tuyến giữ màu gốc (Flow) không áp.
  {
    const muc = Number(CONFIG.lamSachGiong ?? 3), mf = path.join(dir, "main.mp4");
    if (muc > 0 && !o.voice && !opt.giuMau && fs.existsSync(AVS_PY) && probe(mf).hasAudio) {
      try {
        const wav = path.join(dir, ".giong-sach.wav"), tmp = path.join(dir, ".main-giong.mp4");
        avsRun("lam_sach_giong.py", [mf, wav, "--muc", muc, "--lufs", -14]);
        run("ffmpeg", ["-v", "error", "-y", "-i", mf, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-shortest", "-movflags", "+faststart", tmp]);
        fs.renameSync(tmp, mf); fs.rmSync(wav, { force: true });
        fs.writeFileSync(path.join(dir, ".giong-sach.json"), JSON.stringify({ at: Date.now(), nguon: "vk new", muc }));
        log(`🎙️ Làm sạch giọng mức ${muc} (khử ồn theo độ ồn đo được, -14 LUFS)`);
      } catch (e) { log(`⚠ Làm sạch giọng lỗi: ${e.message} — giữ tiếng cũ`); }
    }
  }
  log(o.voice ? `Đã xử lý: ${end.toFixed(1)}s theo voice, tốc độ voice ${opt.speed ?? 1}x` : `Đã xử lý: ${end.toFixed(1)}s, khung ${built.fit === "blur" ? "ngang → dọc nền mờ" : "dọc phủ kín"}, tốc độ ${opt.speed ?? 1}x`);
  if (built.timemap) fs.writeFileSync(path.join(dir, ".timemap.json"), JSON.stringify(built.timemap));
  if (o.voice) { /* lời đã bóc từ voice */ }
  else if (o.srt) {
    if (!fs.existsSync(o.srt)) die("Không thấy file SRT: " + o.srt);
    if (!built.timemap) die("Phụ đề SRT chỉ dùng được khi tạo từ 1 video (SRT theo giờ của video gốc).");
    words = srtWords(parseSrt(fs.readFileSync(o.srt, "utf8")), (x) => mapTime(built.timemap, x));
    log(`Phụ đề từ SRT: ${words.length} chữ`);
    if (words.length && o.tight !== false && opt.tightSrt) { const tt = tightenSrtGaps(dir, words); words = tt.words; end = tt.end; }
  } else if (opt.transcribe !== false) {
    words = transcribe(dir, o.lang ?? opt.lang ?? "vi", undefined, productHint(products));
    if (products.length) fixProductWords(words, products);
    log(words.length ? `Bóc lời: ${words.length} chữ` : "⚠ Không nghe thấy lời nói rõ (chỉ có nhạc?) — không tạo phụ đề. Có thể tải phụ đề SRT hoặc tự thêm chữ.");
    // đo giọng thật + cắt nói hỏng/vấp/khoảng chết (cả hình lẫn tiếng) — áp cho MỌI template có thoại. --no-tight để tắt
    if (words.length && o.tight !== false) { const tt = tightenTalking(dir, words, o.lang ?? opt.lang ?? "vi"); words = tt.words; end = tt.end; }
    // AI ĐẠO DIỄN video có thoại: câu đắt nhất lên đầu làm hook, cắt câu thừa, chữ nhấn + SFX + nhịp zoom theo lời, bỏ hiệu ứng che mặt. --no-daodien để tắt
    const canT = o.ai !== false && o.daodien !== false && words.length >= 8 && (!PUBLIC || process.env.VK_USER_ANTHROPIC_API_KEY);
    const dt = canT ? askTalkingDirector({ file: path.join(dir, "main.mp4"), sents: sentences(words), products, model: process.env.VK_DIRECTOR_MODEL || "opus", isUser: PUBLIC, lessons: lessonsBlock(lessonsFor(HOC, preset.name)) + styleBible(preset), log }) : null;
    if (dt) {
      const sents0 = sentences(words);
      dt.drop = [...fillerDrops(sents0), ...(dt.drop ?? [])];
      const dr = dropRanges(sents0, words, dt.drop, end);
      const pos = new Map(words.map((w, i) => [w, i]));
      const keptIdx = [], kept = [];
      sents0.forEach((st0, i) => {
        const ws = st0.words.filter((w) => !dr.cut.has(pos.get(w)));
        if (!ws.length) return;
        const st = { words: ws };
        const fx = dt.fix?.[i] ?? dt.fix?.[String(i)];
        if (fx) applyFix(st, fx);
        keptIdx.push(i); kept.push(st);
      });
      const ranges = mergeRanges(dr.ranges);
      if (ranges.length) {
        end = cutMainVideo(dir, ranges, end);
        log(`✂️ AI cắt ${ranges.length} chỗ (${ranges.reduce((t, [a, b]) => t + b - a, 0).toFixed(1)}s): ${(dt.drop ?? []).map((d) => `"${(d.text || sents0[d.s]?.text || "").slice(0, 36)}" (${d.why ?? ""})`).join(", ")}`);
      }
      const sh = shiftTime(ranges);
      for (const st of kept) { for (const w of st.words) { w.s = r2(sh(w.s)); w.e = r2(sh(w.e)); } Object.assign(st, { start: st.words[0].s, end: st.words[st.words.length - 1].e, text: st.words.map((x) => x.w).join(" ").replace(/[,.]$/, "") }); }
      // câu đắt nhất phát trước làm hook (cả hình lẫn tiếng)
      const tk = dt.teaser && typeof dt.teaser === "object" ? keptIdx.indexOf(Number(dt.teaser.s)) : -1;
      let teaser = false;
      if (tk >= 0 && kept[tk].end - kept[tk].start >= 1 && kept[tk].end - kept[tk].start <= 5) {
        const st = kept[tk];
        // chỉ lấy CỤM đắt nhất AI chỉ (bỏ phần dẫn), không có thì cả câu
        let tws = st.words;
        const want = String(dt.teaser.text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
        const fw = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
        for (let i = 0; want.length >= 2 && i + want.length <= st.words.length; i++) if (want.every((x, k) => fw(st.words[i + k].w) === x)) { tws = st.words.slice(i, i + want.length); break; }
        const mainF = path.join(dir, "main.mp4");
        const a = snapPause(tws[0].s, mainF, -1), b = r2(Math.min(end, snapPause(tws[tws.length - 1].e, mainF, 1)));
        // chữ teaser theo đúng khoảng đã cắt (giờ máy nghe có thể lệch)
        if (tws[0].s < a) tws = tws.map((w, i) => (i ? w : { ...w, s: a + 0.02 }));
        // CHUYỂN cụm đắt nhất lên đầu (cắt khỏi chỗ cũ) — phát lại nguyên văn 2 lần dễ bị coi là lỗi lặp
        const moved = new Set(tws);
        st.words = st.words.filter((w) => !moved.has(w));
        const shift = prependTeaserVideo(dir, a, b);
        cutMainVideo(dir, [[r2(a + shift), r2(b + shift)]], probe(path.join(dir, "main.mp4")).dur);
        const tw = tws.map((w) => ({ ...w, s: r2(w.s - a), e: r2(w.e - a) }));
        // chữ trước đoạn chuyển: + shift; chữ sau đoạn chuyển: không đổi (thêm shift ở đầu, bớt đúng shift ở giữa)
        for (const x of kept) for (const w of x.words) if (w.s < a) { w.s = r2(w.s + shift); w.e = r2(w.e + shift); }
        for (let k = kept.length - 1; k >= 0; k--) if (!kept[k].words.length) { kept.splice(k, 1); keptIdx.splice(k, 1); }
        for (const x of kept) { x.start = x.words[0].s; x.end = x.words[x.words.length - 1].e; x.text = x.words.map((w) => w.w).join(" ").replace(/[,.]$/, ""); }
        kept.unshift({ words: tw, start: tw[0].s, end: tw[tw.length - 1].e, text: tw.map((x) => x.w).join(" "), teaser: true });
        keptIdx.unshift(Number(dt.teaser.s));
        end = r2(probe(path.join(dir, "main.mp4")).dur);
        teaser = true;
        log(`🪝 Đưa câu đắt nhất lên đầu làm hook: "${st.text.slice(0, 60)}" (${shift.toFixed(1)}s)`);
      }
      words = kept.flatMap((st) => st.words);
      // PASS 2/5: chống rung (nếu AI thấy rung) + sửa màu theo đo đạc (phơi sáng, cân trắng, tương phản, bão hoà, khử nhiễu khi tối)
      {
        // opt.giuMau (03/11/2026, Sếp: video Flow màu đã đẹp, chỉ thêm hiệu ứng edit): không sửa màu, không làm nét — chỉ chống rung nếu cần
        const mf = path.join(dir, "main.mp4");
        let fy = null;
        if (!opt.giuMau) { try { detectFaces(dir); fy = faceLuma(dir, mf); } catch {} } // phơi sáng theo mặt (faces.json được quét lại ở bước sau)
        const look = opt.giuMau ? "" : colorFix(clipLook(mf), fy), stab = dt.rung ? "deshake=rx=32:ry=32:edge=mirror," : "";
        if (fy != null) log(`🙂 Sáng mặt nhân vật trước sửa: ${Math.round(fy * 100)}% → phơi sáng theo mặt (chuẩn ~60%), nén vùng sáng nền`);
        if (look || stab) {
          run("ffmpeg", ["-v", "error", "-y", "-i", mf, "-vf", `${stab}${look}${opt.giuMau ? "" : "unsharp=5:5:0.3,"}format=yuv420p`, "-c:v", "libx264", "-crf", "15", "-preset", "medium", ...SDR_TAGS, "-c:a", "copy", "-movflags", "+faststart", path.join(dir, ".main-polish.mp4")]);
          fs.renameSync(path.join(dir, ".main-polish.mp4"), mf);
          log(`🎨 Polish hình: ${dt.rung ? "chống rung" : ""}${opt.giuMau ? " (giữ màu gốc)" : `${dt.rung ? " + " : ""}sửa màu theo đo đạc`}`);
        }
      }
      const music = pickMusic(dt.music), hookEnd = hookEndOf(kept, teaser), sync = musicSync(music, hookEnd);
      const tscenes = kept.map((st, k) => ({ from: k ? st.start : 0, to: kept[k + 1]?.start ?? end, s: keptIdx[k], ...(st.teaser ? { teaser: true } : {}) }));
      director = { plan: dt, kept, keptIdx, music, hookEnd, sync, talking: true, tscenes };
      log(`🎬 AI đạo diễn: ${dt.plan.filter((p) => p.title).length} chữ nhấn, ${dt.plan.filter((p) => p.nhan).length} câu phóng mặt${dt.cost ? ` (~${dt.cost.toFixed(2)} USD)` : ""}`);
    }
  }
  // không đặt --name: đổi tên thư mục theo câu nói đầu (dễ tìm hơn mã file tải về)
  if (!o.name && words.length) {
    const first = sentences(words)[0]?.text ?? "";
    const base = `${new Date().toISOString().slice(5, 10)}-${slug(first.split(/\s+/).slice(0, 7).join(" "))}`;
    let nn = base, k = 2;
    while (fs.existsSync(path.join(PROJECTS, nn))) nn = `${base}-${k++}`;
    if (slug(first) !== "video") { fs.renameSync(dir, path.join(PROJECTS, nn)); dir = path.join(PROJECTS, nn); name = nn; log(`Đặt tên dự án theo câu đầu: ${nn}`); }
  }
  const faceRate = detectFaces(dir);
  log(`Quét khuôn mặt: ${(faceRate * 100).toFixed(0)}% khung hình có mặt người (chữ sẽ tự né)`);
  makeProxy(dir);
  // nắn giờ chữ theo giọng thật trên file cuối (voice lồng tiếng hoặc tiếng video chính)
  if (words.length) alignWords(words, path.join(dir, fs.existsSync(path.join(dir, "voice.m4a")) ? "voice.m4a" : "main.mp4"));
  if (director) for (const st of director.kept) { st.start = st.words[0].s; st.end = st.words[st.words.length - 1].e; }
  if (director?.talking) director.tscenes = director.kept.map((st, k) => ({ from: k ? st.start : 0, to: director.kept[k + 1]?.start ?? end, s: director.keptIdx[k], ...(st.teaser ? { teaser: true } : {}) }));
  const sents = director ? director.kept : sentences(words);
  fs.writeFileSync(path.join(dir, "loi-thoai.txt"), sents.map((s) => `[${s.start.toFixed(2)}–${s.end.toFixed(2)}] ${s.text}`).join("\n") + "\n");
  copyAssets(dir);
  // bộ edit chuyên nghiệp của AI đạo diễn (đặt chữ k vào phụ đề trước khi dựng công thức)
  // tâm khuôn mặt (để phóng/zoom vào người nói)
  const faceFocus = () => { try { const f = JSON.parse(fs.readFileSync(path.join(dir, "faces.json"), "utf8")).frames.flatMap((x) => x.faces.slice(0, 1)); if (!f.length) return null; const m = (k) => f.reduce((t, b) => t + b[k], 0) / f.length; return { x: r2((m(0) + m(2)) / 2 / W), y: r2((m(1) + m(3)) / 2 / H) }; } catch { return null; } };
  const pro = director ? proLayers({ plan: director.plan, scenes: director.talking ? director.tscenes : scenes, sents, keptIdx: director.keptIdx, words, end, hookEnd: director.hookEnd, talking: director.talking ? { focus: faceFocus() ?? { x: 0.5, y: 0.4 }, faces: (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, "faces.json"), "utf8")).frames; } catch { return []; } })() } : null }) : null;
  const recipe = buildRecipe(preset, { end, sents, words, products });
  // ngưỡng cổng khoảng im theo tuyến (12/11/2026 — 🧬 tuyến mẫu, nhịp diễn có khoảng im như mẫu): preset.gate {onset, im, theoPhuDe}
  // theoPhuDe chỉ khi lời lấy từ SRT chuẩn (VAD bỏ sót giọng bi bô của bé — như flow-family/edit.sh đặt cho tuyến family)
  // imSrt: ngưỡng khi lời lấy từ SRT chuẩn (video diễn Flow có nhạc nền + nhịp im phản ứng — như flow-family/edit.sh: 0,9 / 2,5)
  if (preset.gate) { const g = preset.gate; if (g.onset != null) recipe.gateOnset = Number(g.onset); const im = o.srt && g.imSrt != null ? g.imSrt : g.im; if (im != null) recipe.gateIm = Number(im); if (g.theoPhuDe && o.srt) recipe.gateTheoPhuDe = true; }
  if (pro) {
    // AI đạo diễn chỉ THAY phần trang trí của template (hook, chữ nhảy, SFX, chuyển cảnh, vệt sáng che mặt, emoji…);
    // GIỮ khối nội dung đặc trưng của template (thẻ bước, xếp hạng, bảng đúng-sai, checklist, trước/sau, biểu đồ, bình luận, thẻ tên…)
    const DROP = new Set(["hook", "kinetic", "sfx", "audio", "transition", "flash", "lightLeak", "effect", "emoji", "gif", "lottie"]);
    if (director.plan.plan.some((p) => p.cta)) DROP.add("cta"); // AI đã viết CTA theo lời
    recipe.layers = recipe.layers.filter((l) => !DROP.has(l.type) && !(l.auto === "product"));
    // chữ nhấn của AI không chồng lên khối chữ của template đang hiện
    const tplText = recipe.layers.filter((l) => !["video", "captions", "music", "progress", "logo", "image"].includes(l.type) && l.enabled !== false && typeof l.from === "number");
    const busy = (a, b) => tplText.some((l) => a < (l.to ?? recipe.duration) && b > l.from);
    const nOld = pro.layers.length;
    pro.layers = pro.layers.filter((l) => !(l.type === "kinetic" && /Tên món|Kêu gọi/.test(l.note ?? "") && busy(l.from, l.to ?? l.from + 2)));
    if (pro.layers.length < nOld) log(`🧩 Giữ khối riêng của template, bớt ${nOld - pro.layers.length} chữ nhấn AI bị chồng`);
    const v = recipe.layers.find((l) => l.type === "video");
    if (v) Object.assign(v, {motion_source:"director-auto"}, opt.giuMau ? { zooms: pro.zooms } : { zooms: pro.zooms, vignette: v.vignette ?? 0.18 }); // 05/11/2026: bỏ look "bright" mặc định — main.mp4 đã sửa màu theo đo đạc (sáng ~118), chồng thêm +15% là cháy trắng
    const cap = recipe.layers.findIndex((l) => l.type === "captions");
    if (cap >= 0 && director.plan.hook) recipe.layers[cap].from = director.hookEnd; // 0–3s: chỉ 1 khối chữ hook, không chồng phụ đề
    if (cap >= 0) recipe.layers[cap].hide = pro.hide;
    if (cap >= 0 && director.talking && ["typewriter"].includes(recipe.layers[cap].style)) delete recipe.layers[cap].style; // phụ đề gõ chữ hay trễ thoại -> karaoke theo từng chữ
    recipe.layers.splice(cap >= 0 ? cap : recipe.layers.length, 0, ...pro.layers);
    const mus = recipe.layers.find((l) => l.type === "music");
    if (director.music) {
      const m = { type: "music", note: `Nhạc nền ${director.music.bpm} BPM (máy tự tổng hợp, không bản quyền) — TỰ HẠ khi có lời; cảnh cắt theo nhịp nhạc`, src: director.music.src, from: 0, to: r2(end), start: director.sync.start, volume: 0.6, duck: 0.15, fadeIn: 0.05, fadeOut: 1.5 };
      if (mus) Object.assign(mus, m); else recipe.layers.push(m);
    }
    recipe.daodien = { model: process.env.VK_DIRECTOR_MODEL || "opus", ...(director.talking ? { talking: true } : {}), clips: director.talking ? [] : clipCatalog(dir).map((c) => c.file), plan: director.plan, keptIdx: director.keptIdx, sents: sents.map((s) => ({ start: s.start, end: s.end, text: s.text, ...(s.teaser ? { teaser: true } : {}) })), music: director.music, hookEnd: director.hookEnd };
  }
  recipe.clips = built.clips;
  recipe.prep = { ...opt, transition, tdur, ...(o.voice ? { mode: "voice" } : {}) };
  if (products.length && !recipe.products) recipe.products = products;
  if (scenes) { recipe.scenes = scenes; recipe.clipLabels = clipLabels; recipe.voice = { src: "voice.m4a", clipVolume: Number(o.clipVolume ?? opt.clipVolume ?? 0.12) }; }
  if (recipe.daodien || words.length) {
    // cổng review cho MỌI dự án có lời: đo giọng thật (voice lồng tiếng hoặc tiếng của video chính)
    const g = reviewGate(recipe, speechSegments(path.join(dir, fs.existsSync(path.join(dir, "voice.m4a")) ? "voice.m4a" : "main.mp4")));
    for (const x of g.fixed) log(`🔧 Tự sửa: ${x}`);
    for (const x of g.bad) log(`⚠ Review máy: ${x}`);
    // lỗi đo được trùng bài học cũ -> ghi tái phạm (kể cả lỗi máy đã tự sửa: nghĩa là AI dựng vẫn mắc, phải nhớ kỹ hơn)
    const hits = [...g.fixed.filter((x) => /^zoom:/.test(x)).map((why) => ({ kw: /zoom chỉ đổi|ZOOM/i, why })), ...g.fixed.filter((x) => /khi chưa có giọng|trước khi nói/.test(x)).map((why) => ({ kw: /xuất hiện đúng lúc lời nói|chạy trước thoại/i, why })),
      ...g.block.filter((x) => /khoảng chết|im /.test(x)).map((why) => ({ kw: /khoảng chết/i, why }))];
    const rep = markRepeat(HOC_DIR, hits, name);
    if (rep.length) log(`📕 Ghi tái phạm ${rep.length} bài học — video sau AI ưu tiên số 1`);
    recipe.gate = g;
  }
  recipe.color_grade ??= colorSnapshot();
  if (lamDep) recipe.lam_dep = lamDep;
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(recipe, null, 2));
  log(`Đã tạo ${path.join(dir, "edit.json")} (${((Date.now() - t) / 1000).toFixed(0)}s)`);
  if (o.hoc !== false) applyLessons(dir, recipe);
  // bản MÁY DỰNG (sau khi AI áp sổ bài học) → mốc để học từ chỉnh sửa tay của người (bin/avs/hoc-chinh-tay.mjs)
  try { fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.may-dung.json")); } catch {}
  if (o.render !== false) render(name);
  console.log(`\nProject: ${name}\n  Sửa:   ${path.join(dir, "edit.json")}\n  Lời:   ${path.join(dir, "loi-thoai.txt")}\n  Render lại: vk render ${name}`);
} else if (cmd === "batch") {
  // Dựng hàng loạt từ Excel/CSV: mỗi dòng = 1 video. Cột: video, tuyen, ten, hook, dong1, ten_sp, gia, gia_goc, nhan, mo_ta, anh, the1, the2, the3, chuyen_canh, toc_do
  const file = pos[1];
  if (!file || !fs.existsSync(file)) die("Cách dùng: vk batch <file.xlsx|.csv> [--no-render]   (mẫu: docs/mau-hang-loat.xlsx)");
  const { createRequire } = await import("node:module");
  const XLSX = createRequire(import.meta.url)("xlsx");
  const wb = XLSX.readFile(file, { raw: false });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  const norm = (k) => k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").replace(/_(\d)$/, "$1");
  const baseDir = path.dirname(path.resolve(file));
  const findFile = (f) => {
    if (!f) return null;
    const c = [f, path.join(baseDir, f), path.join(os.homedir(), "Downloads", f), path.join(os.homedir(), "Movies", f), path.join(KIT, "uploads", "batch", f), path.join(KIT, "uploads", f)].map((x) => x.replace(/^~/, os.homedir()));
    return c.find((x) => fs.existsSync(x) && fs.statSync(x).isFile()) ?? null;
  };
  const results = [];
  const list = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), String(v).trim()]))).filter((r) => r.video);
  log(`Bảng có ${list.length} dòng video`);
  for (const [i, r] of list.entries()) {
    const tag = `[${i + 1}/${list.length}]`;
    const vids = r.video.split(/[;|\n]+/).map((x) => x.trim()).filter(Boolean).map((v) => findFile(v) ?? v);
    const miss = vids.filter((v) => !fs.existsSync(v));
    if (miss.length) { log(`${tag} ✖ bỏ qua — không thấy video: ${miss.join(", ")}`); results.push({ row: i + 1, ok: false, why: "không thấy video" }); continue; }
    const tuyen = r.tuyen || "meo";
    if (!listPresets().includes(tuyen)) { log(`${tag} ✖ bỏ qua — tuyến "${tuyen}" không có`); results.push({ row: i + 1, ok: false, why: "sai tuyến" }); continue; }
    const pname = slug(r.ten || `${new Date().toISOString().slice(5, 10)}-${path.basename(vids[0], path.extname(vids[0]))}`);
    const args = [path.join(KIT, "bin/vk.mjs"), "new", ...vids, "--tuyen", tuyen, "--name", pname, "--no-render", "--force"];
    if (r.chuyen_canh) args.push("--transition", r.chuyen_canh);
    if (r.toc_do) args.push("--speed", r.toc_do.replace(",", "."));
    log(`${tag} Tạo "${pname}" (tuyến ${tuyen}, ${vids.length} video)…`);
    const rr = spawnSync(process.execPath, args, { cwd: KIT, encoding: "utf8" });
    if (rr.status !== 0) { log(`${tag} ✖ lỗi tạo: ${(rr.stderr || rr.stdout).trim().split("\n").pop()}`); results.push({ row: i + 1, ok: false, why: "lỗi tạo" }); continue; }
    // điền thông tin từ bảng vào các lớp
    const dir = path.join(PROJECTS, pname);
    const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
    for (const l of rec.layers) {
      if (l.type === "hook") { if (r.hook) l.line2 = r.hook; if (r.dong1) l.line1 = r.dong1; }
      if (l.type === "product") {
        if (r.ten_sp) l.name = r.ten_sp; if (r.gia) l.price = r.gia; if (r.gia_goc) l.oldPrice = r.gia_goc; if (r.nhan) l.badge = r.nhan; if (r.mo_ta) l.desc = r.mo_ta;
        const img = findFile(r.anh); if (img) { const fn = "sanpham" + path.extname(img).toLowerCase(); fs.copyFileSync(img, path.join(dir, fn)); l.image = fn; }
        if (!r.ten_sp && !r.gia && JSON.stringify(l).includes("✏️")) l.enabled = false; // không có thông tin thật -> tắt thẻ giá
      }
    }
    const chips = rec.layers.filter((l) => l.type === "chip");
    ["the1", "the2", "the3"].forEach((k, j) => { if (r[k] && chips[j]) { chips[j].text = r[k]; delete chips[j].enabled; } });
    fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
    if (o.render !== false) {
      log(`${tag} Dựng "${pname}"…`);
      const rd = spawnSync(process.execPath, [path.join(KIT, "bin/vk.mjs"), "render", pname], { cwd: KIT, encoding: "utf8" });
      const drive = rd.stdout.match(/Đã lên Drive[^\n]*/)?.[0] ?? "";
      if (rd.status !== 0) { log(`${tag} ✖ lỗi dựng`); results.push({ row: i + 1, ok: false, why: "lỗi dựng", name: pname }); continue; }
      log(`${tag} ✓ ${pname} ${drive}`);
    } else log(`${tag} ✓ đã tạo ${pname} (chưa dựng)`);
    results.push({ row: i + 1, ok: true, name: pname });
  }
  const ok = results.filter((x) => x.ok).length;
  log(`Xong hàng loạt: ${ok}/${list.length} video thành công${ok < list.length ? " — dòng lỗi: " + results.filter((x) => !x.ok).map((x) => `${x.row} (${x.why})`).join(", ") : ""}`);
} else if (cmd === "append") {
  // Ghép thêm 1 video vào cuối dự án có sẵn (có chuyển cảnh), bóc lời phần mới và nối vào phụ đề
  const name = pos[1], input = pos[2];
  const dir = projDir(name ?? die("Cách dùng: vk append <tên-project> <video> [--transition fade] [--tdur 0.5]"));
  if (!input || !fs.existsSync(input)) die("Không thấy video: " + input);
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  const opt = { ...(rec.prep ?? loadPreset(rec.tuyen || "meo").options ?? {}) };
  const transition = o.transition || opt.transition || "fade", tdur = o.tdur != null ? Number(o.tdur) : (opt.tdur ?? 0.5);
  fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.truoc-ghep.json"));
  const clip = path.join(dir, ".clip-new.mp4"), joined = path.join(dir, ".main-joined.mp4");
  log(`Xử lý video mới: ${path.basename(input)}`);
  prepare(input, clip, opt, probe(input));
  const oldDur = probe(path.join(dir, "main.mp4")).dur;
  const pos2 = joinClips([path.join(dir, "main.mp4"), clip], joined, transition, tdur);
  fs.renameSync(joined, path.join(dir, "main.mp4"));
  const newDur = probe(path.join(dir, "main.mp4")).dur;
  const offset = pos2[1].start;
  // bóc lời riêng phần mới rồi dời giờ
  let words = [];
  if (opt.transcribe !== false) {
    const sub = path.join(dir, ".sub"); fs.mkdirSync(sub, { recursive: true });
    fs.renameSync(clip, path.join(sub, "main.mp4"));
    words = transcribe(sub, o.lang ?? opt.lang ?? "vi").map((w) => ({ ...w, s: r2(w.s + offset), e: r2(w.e + offset) }));
    fs.rmSync(sub, { recursive: true, force: true });
  } else fs.rmSync(clip, { force: true });
  const delta = r2(newDur - rec.duration);
  for (const l of rec.layers) {
    if (l.type === "video" && l.src === "main.mp4") {
      l.to = r2(newDur);
      const last = (l.zooms || []).at(-1);
      if (last) last.to = r2(offset);
      // zoom xen kẽ cho các câu mới
      const ns = sentences(words), sc = [1.12, 1.0];
      ns.forEach((st, i) => l.zooms.push({ from: st.start, to: r2(ns[i + 1]?.start ?? newDur), scale: sc[i % 2], scaleEnd: r2(sc[i % 2] * 1.03), x: 0.5, y: 0.5 }));
      continue;
    }
    if (l.type === "captions") {
      const ps = pagesFor(sentences(words), 3, Math.floor(1000 / ((l.size ?? 86) * 0.8)));
      if (l.pages) l.pages = [...l.pages, ...ps];
      l.words = [...l.words, ...words];
      continue;
    }
    // lớp gắn với cuối video (thẻ giá, CTA, banner kết…) dời theo cuối mới; lớp chạy hết video kéo dài theo
    const from = l.at ?? l.from;
    if (typeof from === "number" && from >= rec.duration - 6) {
      for (const k of ["from", "to", "at"]) if (typeof l[k] === "number") l[k] = r2(l[k] + delta);
      (l.items || []).forEach((it) => { if (typeof it.at === "number") it.at = r2(it.at + delta); });
    } else if (typeof l.to === "number" && Math.abs(l.to - rec.duration) < 0.05) l.to = r2(newDur);
  }
  rec.duration = r2(newDur);
  rec.clips = [...(rec.clips ?? [{ file: "main.mp4", start: 0, end: r2(oldDur) }]), { file: path.basename(input), start: r2(offset), end: r2(newDur) }];
  rec.prep = { ...opt, transition, tdur };
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  const lt = path.join(dir, "loi-thoai.txt");
  fs.appendFileSync(lt, sentences(words).map((st) => `[${st.start.toFixed(2)}–${st.end.toFixed(2)}] ${st.text}`).join("\n") + "\n");
  fs.rmSync(path.join(dir, ".timemap.json"), { force: true });
  detectFaces(dir); makeProxy(dir);
  ["draft.mp4", "preview.mp4"].forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
  log(`Đã ghép thêm "${path.basename(input)}" (chuyển cảnh ${transition}). Video dài ${rec.duration}s, thêm ${words.length} chữ phụ đề.`);
} else if (cmd === "srt") {
  // Thay phụ đề bằng file SRT (giờ theo video gốc ban đầu — chỉ dự án tạo từ 1 video và chưa cắt đoạn)
  const name = pos[1], file = pos[2];
  const dir = projDir(name ?? die("Cách dùng: vk srt <tên-project> <file.srt> [--processed]"));
  if (!file || !fs.existsSync(file)) die("Không thấy file SRT: " + file);
  const tmf = path.join(dir, ".timemap.json");
  let mapT = (x) => x;
  if (!o.processed) {
    if (!fs.existsSync(tmf)) die("Dự án này không còn bản đồ giờ của video gốc (đã ghép/cắt hoặc tạo trước 03/10). Nếu SRT làm theo video đã xử lý thì thêm --processed.");
    const tm = JSON.parse(fs.readFileSync(tmf, "utf8")); mapT = (x) => mapTime(tm, x);
  }
  const words = srtWords(parseSrt(fs.readFileSync(file, "utf8")), mapT);
  if (!words.length) die("File SRT không có câu nào đọc được.");
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.truoc-srt.json"));
  let cap = rec.layers.find((l) => l.type === "captions");
  if (!cap) { cap = { type: "captions", top: 1130, size: 86, uppercase: true }; const vi = rec.layers.findIndex((l) => l.type === "video"); rec.layers.splice(vi + 1, 0, cap); }
  cap.words = words;
  cap.pages = pagesFor(sentences(words), 3, Math.floor(1000 / ((cap.size ?? 86) * 0.8)));
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  fs.writeFileSync(path.join(dir, "loi-thoai.txt"), sentences(words).map((st) => `[${st.start.toFixed(2)}–${st.end.toFixed(2)}] ${st.text}`).join("\n") + "\n");
  log(`Đã thay phụ đề bằng SRT: ${words.length} chữ. Bản cũ: .edit.truoc-srt.json`);
} else if (cmd === "render") {
  if (!pos[1]) die("Cách dùng: vk render <tên-project> [--draft]");
  render(pos[1], o);
} else if (cmd === "review") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk review <tên-project>"));
  const ok = reviewVideo(dir, path.join(dir, "out.mp4"), {});
  log(ok ? "✅ Đạt review" : "⛔ Chưa đạt review");
} else if (cmd === "faces") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk faces <tên-project>"));
  log(`Quét khuôn mặt: ${(detectFaces(dir) * 100).toFixed(0)}% khung hình có mặt người`);
} else if (cmd === "relisten") {
  // Nghe lại lời (Whisper + lọc giọng) cho dự án đã có: thay phụ đề + lời thoại, sửa hook nếu đang là câu cũ
  const name = pos[1];
  const dir = projDir(name ?? die("Cách dùng: vk relisten <tên-project>"));
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.truoc-nghe-lai.json"));
  const cap = rec.layers.find((l) => l.type === "captions");
  const oldS1 = cap ? sentences(cap.words)[0]?.text?.toUpperCase() : null;
  const words = transcribe(dir, o.lang ?? rec.prep?.lang ?? "vi");
  const sents = sentences(words);
  if (cap) {
    cap.words = words.map(({ fixed, ...w }) => w);
    cap.pages = pagesFor(sents, 3, Math.floor(1000 / ((cap.size ?? 86) * 0.8)));
  }
  const oldEnd = cap ? sentences(rec.layers.find((l) => l.type === "captions")?.words ?? [])[0]?.end : null;
  const short = (t) => { const ws = (t || "").split(/\s+/); return (ws.length > 6 ? ws.slice(0, 6).join(" ").replace(/[,.]$/, "") + "…" : t || "").toUpperCase(); };
  for (const l of rec.layers) {
    if (l.type === "hook" && oldS1 && (l.line2 === oldS1 || l.line2 === short(oldS1))) { l.line2 = short(sents[0]?.text); l.to = r2(Math.min(sents[0]?.end ?? 3, 3)); }
    if (l.type === "title" && oldS1 && l.text === oldS1) l.text = sents[0]?.text.toUpperCase() ?? "";
  }
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  fs.writeFileSync(path.join(dir, "loi-thoai.txt"), sents.map((st) => `[${st.start.toFixed(2)}–${st.end.toFixed(2)}] ${st.text}`).join("\n") + "\n");
  log(`Nghe lại: ${words.length} chữ, ${sents.length} câu${words.length ? "" : " — KHÔNG nghe thấy lời nói (chỉ có nhạc?)"}. Bản cũ: .edit.truoc-nghe-lai.json`);
} else if (cmd === "tuyen") {
  // Đổi tuyến cho dự án có sẵn: dựng lại edit.json theo công thức tuyến mới (giữ lời đã bóc + chữ đã sửa)
  const name = pos[1], t = pos[2];
  const dir = projDir(name ?? die("Cách dùng: vk tuyen <tên-project> <tuyến>"));
  const preset = loadPreset(t ?? die("Thiếu tên tuyến. Các tuyến: " + listPresets().join(", ")));
  const old = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  const words = (old.layers.find((l) => l.type === "captions")?.words ?? []).map((w) => ({ ...w }));
  const end = probe(path.join(dir, "main.mp4")).dur;
  fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.truoc-doi-tuyen.json"));
  const rec = buildRecipe(preset, { end, sents: sentences(words), words, products: old.products ?? [] });
  // giữ thông tin dựng gốc + bảng sản phẩm + cảnh lồng voice (không thuộc tuyến)
  for (const k of ["clips", "prep", "scenes", "voice", "gateOnset", "gateIm", "gateTheoPhuDe", "giuMau"]) if (old[k] != null) rec[k] = old[k];
  if (preset.gate) { if (preset.gate.onset != null) rec.gateOnset = Math.max(Number(preset.gate.onset), rec.gateOnset ?? 0); if (preset.gate.im != null) rec.gateIm = Math.max(Number(preset.gate.im), rec.gateIm ?? 0); }
  if (old.products?.length && !rec.products) rec.products = old.products;
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  log(`Đã đổi "${name}" sang tuyến "${t}". Bản cũ: .edit.truoc-doi-tuyen.json`);
} else if (cmd === "products") {
  // gắn lại thẻ sản phẩm theo lời (sau khi sửa bảng sản phẩm / chữ phụ đề)
  const name = pos[1], dir = projDir(name), f = path.join(dir, "edit.json");
  const rec = JSON.parse(fs.readFileSync(f, "utf8"));
  if (o.products) rec.products = readProducts(o.products);
  rec.products = normProducts(rec.products ?? []);
  const words = rec.layers.find((l) => l.type === "captions")?.words ?? [];
  fixProductWords(words, rec.products.filter((p) => /[^\x00-\x7f]/.test(p.name) || p.aliases?.length));
  const spec = rec.productSpec ?? { card: { top: 1010 }, tag: { shape: "burst", x: 780, y: 300, size: 230, rotate: 8 }, sfx: "assets/sfx/pop.wav", dur: 3.2 };
  fs.copyFileSync(f, path.join(dir, ".edit.prev.json"));
  const keep = rec.layers.filter((l) => l.auto !== "product");
  const added = productLayers(spec, { words, end: rec.duration, products: rec.products });
  const at = Math.max(0, keep.findIndex((l) => l.type === "captions"));
  keep.splice(at, 0, ...added);
  rec.layers = keep; rec.productSpec = spec;
  fs.writeFileSync(f, JSON.stringify(rec, null, 2));
  log(`Đã gắn ${added.filter((l) => l.type === "lowerThird").length}/${rec.products.length} thẻ sản phẩm theo lời`);
} else if (cmd === "scenes") {
  // dựng lại video nền từ danh sách cảnh (đã sửa tay), hoặc --auto: tự xếp lại theo bảng sản phẩm + lời
  const name = pos[1], dir = projDir(name), f = path.join(dir, "edit.json");
  const rec = JSON.parse(fs.readFileSync(f, "utf8"));
  if (!fs.existsSync(path.join(dir, "voice.m4a")) || !fs.existsSync(path.join(dir, CLIP_DIR))) die("Dự án này không làm ở chế độ lồng voice");
  fs.copyFileSync(f, path.join(dir, ".edit.prev.json"));
  const catalog = clipCatalog(dir);
  if (o.auto && rec.daodien?.plan) {
    // dự án AI đạo diễn: AI xem lại mọi clip (cả clip mới thêm) và xếp lại cảnh + chữ/tem giá/chuyển cảnh; lời đã cắt giữ nguyên
    const cap = rec.layers.find((l) => l.type === "captions");
    const words = cap?.words ?? [];
    const sents = rec.daodien.sents.map((x) => ({ ...x, words: words.filter((w) => w.s >= x.start - 0.01 && w.e <= x.end + 0.01) })).filter((x) => x.words.length);
    let { plan, keptIdx, clips: order = [] } = rec.daodien;
    const canAI = o.ai !== false && (!PUBLIC || process.env.VK_USER_ANTHROPIC_API_KEY);
    const fresh = canAI ? askDirector({ dir, catalog, sents, products: normProducts(rec.products ?? []), clipDir: CLIP_DIR, model: process.env.VK_DIRECTOR_MODEL || "opus", isUser: PUBLIC, lessons: lessonsBlock(lessonsFor(HOC, rec.tuyen ?? "")), log }) : null;
    if (fresh) { plan = { ...fresh, drop: [], fix: {} }; keptIdx = sents.map((_, i) => i); order = catalog.map((c) => c.file); }
    else log(canAI ? "⚠ AI không chạy được — xếp lại theo kế hoạch cũ" : "Xếp lại theo kế hoạch AI đã lập");
    const cat = [...order.map((f) => catalog.find((c) => c.file === f)).filter(Boolean), ...catalog.filter((c) => !order.includes(c.file))];
    const hookEnd = rec.daodien.hookEnd ?? hookEndOf(sents, false), sync = musicSync(rec.daodien.music, hookEnd);
    rec.scenes = planScenes({ plan, sents, keptIdx, catalog: cat, end: rec.duration, beats: sync.beat, phase: sync.phase, hookEnd });
    const pro = proLayers({ plan, scenes: rec.scenes, sents, keptIdx, words, end: rec.duration, hookEnd });
    rec.layers = rec.layers.filter((l) => l.auto !== "daodien");
    const v = rec.layers.find((l) => l.type === "video");
    if (v) {v.zooms = pro.zooms;v.motion_source="director-auto";}
    const ci = rec.layers.findIndex((l) => l.type === "captions");
    if (ci >= 0) { rec.layers[ci].hide = pro.hide; if (plan.hook) rec.layers[ci].from = hookEnd; }
    rec.layers.splice(ci >= 0 ? ci : rec.layers.length, 0, ...pro.layers);
    rec.clipLabels = Object.fromEntries(cat.map((c, i) => [c.file, { label: "chung", by: "ai", desc: String(plan.clips?.[i + 1] ?? plan.clips?.[String(i + 1)] ?? rec.clipLabels?.[c.file]?.desc ?? "") }]));
    rec.daodien = { ...rec.daodien, plan, keptIdx, sents: sents.map(({ words: _w, ...x }) => x), clips: cat.map((c) => c.file) };
    log(`🎬 AI đạo diễn xếp lại ${rec.scenes.length} cảnh${plan.thieu?.length ? ` · 📹 còn thiếu clip: ${plan.thieu.join(", ")}` : ""}`);
  } else if (o.auto || !rec.scenes?.length) {
    const words = rec.layers.find((l) => l.type === "captions")?.words ?? [];
    const manual = Object.fromEntries(Object.entries(rec.clipLabels ?? {}).filter(([, v]) => v?.by === "tay").map(([k, v]) => [k, v.label]));
    const linked = linkClips(normProducts(rec.products ?? []), catalog, { map: manual, cached: rec.clipLabels ?? {}, words, dir, ai: o.ai !== false });
    rec.products = linked.products; rec.clipLabels = linked.labels;
    rec.scenes = assignScenes({ sents: sentences(words), words, end: rec.duration, products: rec.products, catalog, labels: rec.clipLabels, maxShot: rec.prep?.maxShot ?? 3.5 });
    log(`Tự xếp ${rec.scenes.length} cảnh theo lời`);
  }
  // cảnh liền nhau, phủ kín 0 → hết voice
  rec.scenes = rec.scenes.filter((x) => x.to > x.from + 0.05).sort((a, b) => a.from - b.from);
  rec.scenes.forEach((x, i) => { x.from = i ? rec.scenes[i - 1].to : 0; x.ss = Math.max(0, Number(x.ss) || 0); });
  rec.scenes[rec.scenes.length - 1].to = rec.duration;
  renderScenes(dir, rec.scenes, { clipVolume: rec.voice?.clipVolume });
  detectFaces(dir); makeProxy(dir);
  fs.writeFileSync(f, JSON.stringify(rec, null, 2));
  log("Đã dựng lại video nền theo cảnh — bấm 🎬 Dựng video để ra bản cuối");
} else if (cmd === "prep") {
  // dự án cũ: quét mặt + tạo bản xem trước nhẹ
  const dir = projDir(pos[1] ?? die("Cách dùng: vk prep <tên-project>"));
  log(`Quét khuôn mặt: ${(detectFaces(dir) * 100).toFixed(0)}% khung hình có mặt người`);
  makeProxy(dir); log("Đã tạo bản xem trước (proxy.mp4)");
} else if (cmd === "proxy") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk proxy <tên-project>"));
  makeProxy(dir); log("Đã tạo proxy.mp4");
} else if (cmd === "cut") {
  // Cắt bỏ đoạn [a, b] giây khỏi main.mp4 và dời mọi mốc giờ trong edit.json theo
  const name = pos[1], a = Number(pos[2]), b = Number(pos[3]);
  const dir = projDir(name ?? die("Cách dùng: vk cut <tên-project> <từ giây> <tới giây>"));
  if (!(b > a && a >= 0)) die("Giây không hợp lệ: cần 0 ≤ từ < tới");
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  if (b > rec.duration) die(`Video chỉ dài ${rec.duration}s`);
  const cut = b - a;
  const main = path.join(dir, "main.mp4"), tmp = path.join(dir, ".main-cut.mp4");
  fs.copyFileSync(path.join(dir, "edit.json"), path.join(dir, ".edit.truoc-cat.json"));
  run("ffmpeg", ["-v", "error", "-y", "-i", main, "-filter_complex",
    `[0:v]trim=0:${a},setpts=PTS-STARTPTS[v0];[0:v]trim=${b},setpts=PTS-STARTPTS[v1];[0:a]atrim=0:${a},asetpts=PTS-STARTPTS[a0];[0:a]atrim=${b},asetpts=PTS-STARTPTS[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`,
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", tmp]);
  fs.renameSync(tmp, main);
  // dời giờ: mốc trong đoạn bị cắt dồn về điểm cắt, mốc sau dời lùi
  const mv = (t) => (typeof t !== "number" ? t : t <= a ? t : t >= b ? r2(t - cut) : a);
  const TIME_KEYS = ["from", "to", "at", "s", "e", "frameAt"];
  const walk = (o) => { if (Array.isArray(o)) return o.forEach(walk); if (o && typeof o === "object") for (const k of Object.keys(o)) { if (TIME_KEYS.includes(k)) o[k] = mv(o[k]); else walk(o[k]); } };
  for (const l of rec.layers) {
    if (l.type === "video" && l.src === "main.mp4") { l.to = mv(l.to ?? rec.duration); (l.zooms || []).forEach((z) => { z.from = mv(z.from); z.to = mv(z.to); }); l.shakes = (l.shakes || []).filter((t) => t <= a || t >= b).map(mv); continue; }
    if (l.type === "captions") { l.words = l.words.filter((w) => w.e <= a || w.s >= b); l.words.forEach((w) => { w.s = mv(w.s); w.e = mv(w.e); }); delete l.pages; continue; }
    if (l.broll?.start != null) l.broll.start = mv(l.broll.start);
    walk(l);
  }
  rec.layers = rec.layers.filter((l) => !(l.from != null && l.to != null && l.to - l.from <= 0.05)); // bỏ lớp nằm trọn trong đoạn bị cắt
  rec.duration = r2(rec.duration - cut);
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  const lt = path.join(dir, "loi-thoai.txt");
  if (fs.existsSync(lt)) fs.writeFileSync(lt, fs.readFileSync(lt, "utf8").split("\n").filter((line) => { const m = line.match(/^\[([\d.]+)–([\d.]+)\]/); return !m || !(Number(m[1]) >= a && Number(m[2]) <= b); }).map((line) => line.replace(/^\[([\d.]+)–([\d.]+)\]/, (m, x, y) => `[${mv(Number(x)).toFixed(2)}–${mv(Number(y)).toFixed(2)}]`)).join("\n"));
  fs.rmSync(path.join(dir, ".timemap.json"), { force: true });
  detectFaces(dir); makeProxy(dir);
  ["draft.mp4", "preview.mp4"].forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));
  log(`Đã cắt ${cut.toFixed(2)}s (${a}s → ${b}s). Video còn ${rec.duration}s. Bản cũ của edit.json: .edit.truoc-cat.json`);
} else if (cmd === "preview") {
  // tạo lại bản xem nhanh (lấy out.mp4 trên máy, không có thì tải tạm từ Drive rồi xoá)
  const dir = projDir(pos[1] ?? die("Cách dùng: vk preview <tên-project>"));
  let src = path.join(dir, "out.mp4"), tmp = null;
  if (!fs.existsSync(src)) {
    const dr = JSON.parse(fs.readFileSync(path.join(dir, "drive.json"), "utf8"));
    tmp = path.join(os.tmpdir(), `vk-${Date.now()}.mp4`);
    log("Tải tạm bản trên Drive…");
    run("rclone", ["copyto", `${CONFIG.drive.remote}${dr.name}`, tmp, `--drive-root-folder-id=${CONFIG.drive.folderId}`]);
    src = tmp;
  }
  const pv = makePreview(dir, src);
  if (tmp) fs.unlinkSync(tmp);
  log(`Bản xem nhanh: ${(pv / 1e6).toFixed(1)} MB`);
} else if (cmd === "upload") {
  upload(pos[1] ?? die("Cách dùng: vk upload <tên-project>"));
} else if (cmd === "validate") {
  validate(projDir(pos[1] ?? die("Cách dùng: vk validate <tên-project>")));
  console.log("OK");
} else if (cmd === "studio") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk studio <tên-project>"));
  validate(dir);
  remotion(["studio", "src/index.ts", `--props=${path.join(dir, "edit.json")}`, `--public-dir=${dir}`]);
} else if (cmd === "manhinh") {
  // QUAY MÀN HÌNH tự zoom/lia tới chỗ đang thao tác + con trỏ & vòng click (AI Video Studio screen_focus, MIT © Nguyễn Tất Kiểm)
  const name = pos[1], dir = projDir(name ?? die("Cách dùng: vk manhinh <dự án>  (dự án tạo từ video quay màn hình, nên --fit blur)"));
  const ef = path.join(dir, "edit.json"), rec = JSON.parse(fs.readFileSync(ef, "utf8"));
  const v = rec.layers.find((l) => l.type === "video" && l.src === "main.mp4") ?? die("Không có lớp video main.mp4");
  let ng = {}; try { ng = JSON.parse(fs.readFileSync(path.join(dir, ".nguon.json"), "utf8")); } catch {}
  const sw = ng.w || 1920, sh = ng.h || 1080, blur = (ng.fit ?? "blur") === "blur" && sw / sh > 0.62;
  const sc = blur ? W / sw : Math.max(W / sw, H / sh), fw = sw * sc, fh = sh * sc, ox = (W - fw) / 2, oy = (H - fh) / 2;
  // dò trên đúng vùng màn hình trong main.mp4 (bỏ nền mờ) → toạ độ & giờ khớp video đã dựng
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-mh-")), crop = path.join(tmp, "man.mp4"), js = path.join(tmp, "man.json");
  run("ffmpeg", ["-v", "error", "-y", "-i", path.join(dir, "main.mp4"), "-vf", `crop=${Math.round(Math.min(W, fw))}:${Math.round(Math.min(H, fh))}:${Math.round(Math.max(0, ox))}:${Math.round(Math.max(0, oy))}`, "-an", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", crop]);
  avsRun("man_hinh.py", [crop, js]);
  const m = JSON.parse(fs.readFileSync(js, "utf8"));
  const X = (x) => r2((Math.max(0, ox) + x * Math.min(W, fw)) / W), Y = (y) => r2((Math.max(0, oy) + y * Math.min(H, fh)) / H);
  const base = blur ? Math.min(2.2, H / fh * 0.62) : 1; // khung ngang trong video dọc: phóng sẵn cho màn hình to hơn
  const S = (z) => r2(Math.min(2.8, z <= 1.01 ? Math.max(1, base) : z * Math.max(1, base) * 0.9));
  const k = m.keys ?? [], end = rec.duration;
  v.zooms = k.map((a, i) => { const b = k[i + 1] ?? { ...a, t: end }; return { from: r2(a.t), to: r2(Math.min(end, b.t)), scale: S(a.zoom), scaleEnd: S(b.zoom), x: X(b.x), y: Y(b.y) }; }).filter((z) => z.to - z.from > 0.05);
  rec.layers = rec.layers.filter((l) => l.type !== "cursor");
  rec.layers.push({ type: "cursor", from: 0, to: end, note: "Con trỏ + vòng click tự dò từ video quay màn hình (vk manhinh)", clicks: (m.clicks ?? []).map((c) => ({ t: c.t, x: X(c.x), y: Y(c.y) })), keys: (m.cursor ?? []).filter((_, i) => i % 3 === 0).map((c) => ({ t: c.t, x: X(c.x), y: Y(c.y) })) });
  fs.copyFileSync(ef, path.join(dir, ".edit.prev.json"));
  fs.writeFileSync(ef, JSON.stringify(rec, null, 2));
  log(`🖥️ Quay màn hình: ${v.zooms.length} đoạn zoom/lia, ${(m.clicks ?? []).length} chỗ bấm — dựng lại: vk render ${name}`);
} else if (cmd === "anhnhac") {
  // ẢNH + NHẠC → video theo nhịp (AI Video Studio beatslide, MIT © Nguyễn Tất Kiểm): vk anhnhac <ảnh1 ảnh2… | thư mục> --nhac <file> [--name] [--title] [--style slide|collage|mix] [--dur 15]
  const IMG = /\.(jpe?g|png|webp|heic)$/i;
  const photos = pos.slice(1).flatMap((p) => fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => IMG.test(f)).sort().map((f) => path.join(p, f)) : [p]).filter((p) => IMG.test(p));
  if (photos.length < 2 || !o.nhac || !fs.existsSync(o.nhac)) die("Cách dùng: vk anhnhac <ảnh… | thư mục ảnh> --nhac <nhạc.mp3> [--name ten] [--title 'Tiêu đề'] [--style mix] [--dur 15]");
  const name = slug(o.name || `${new Date().toISOString().slice(5, 10)}-anh-nhac-${path.basename(path.dirname(photos[0]))}`), dir = path.join(PROJECTS, name);
  if (fs.existsSync(path.join(dir, "edit.json")) && !o.force) die(`Dự án "${name}" đã có (--force để làm lại)`);
  fs.mkdirSync(path.join(dir, "media"), { recursive: true });
  const nb = path.join(dir, ".nhip.json"); avsRun("nhip.py", [o.nhac, nb]);
  const nh = JSON.parse(fs.readFileSync(nb, "utf8"));
  const dur = r2(Math.min(nh.dur, Number(o.dur || Math.max(8, Math.min(60, photos.length * 60 / Math.max(60, nh.bpm) * 2 + 2)))));
  const imgs = photos.map((p, i) => { const f = `media/anh-${String(i + 1).padStart(2, "0")}.jpg`; run("ffmpeg", ["-v", "error", "-y", "-i", p, "-vf", "scale='min(1600,iw)':-2", "-q:v", "2", path.join(dir, f)]); return f; });
  run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:r=${FPS}:d=${dur}`, "-i", o.nhac, "-t", String(dur), "-af", `afade=t=out:st=${Math.max(0, dur - 1.2)}:d=1.2,loudnorm=I=-14:TP=-1.5`, "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-shortest", ...SDR_TAGS, path.join(dir, "main.mp4")]);
  const rec = { edit_energy:energySnapshot(), color_grade: colorSnapshot(), tuyen: "anhnhac", format: { width: W, height: H, fps: FPS }, duration: dur, theme: {}, layers: [
    { type: "video", src: "main.mp4", from: 0, to: dur, start: 0, muted: false, volume: 1 },
    { type: "photoBeat", from: 0, to: dur, photos: imgs, beats: nh.beats.filter((b) => b < dur), title: o.title || "", style: o.style || "mix", note: `Ảnh theo nhịp nhạc ${Math.round(nh.bpm)} BPM` },
  ] };
  copyAssets(dir);
  fs.writeFileSync(path.join(dir, "faces.json"), JSON.stringify({ frames: [] }));
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(rec, null, 2));
  makeProxy(dir);
  log(`🖼️ Ảnh + nhạc: ${imgs.length} ảnh, nhạc ${Math.round(nh.bpm)} BPM, ${dur}s → dự án ${name}`);
  console.log(`Project: ${name}`);
  if (o.render !== false) render(name, { ...o, "bo-qua-review": true });
} else if (cmd === "still") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk still <tên-project> <giây> [giây…]"));
  linkShared(dir); // 12/11/2026: bản sao dự án (kiem-template) thiếu symlink thuvien → nhạc/SFX thư viện báo 404, chụp khung lỗi
  validate(dir);
  const secs = pos.slice(2).length ? pos.slice(2).map(Number) : [1];
  const files = [];
  for (const s of secs) {
    const f = path.join(dir, `.still-${s}.png`);
    remotion(["still", "src/index.ts", "Video", f, `--props=${path.join(dir, "edit.json")}`, `--public-dir=${dir}`, `--frame=${Math.round(s * FPS)}`, "--scale=0.4", "--log=error"]);
    files.push(f);
  }
  const out = path.join(dir, "still.png");
  run("ffmpeg", ["-v", "error", "-y", ...files.flatMap((f) => ["-i", f]), "-filter_complex", files.length > 1 ? `hstack=${files.length}` : "null", out]);
  files.forEach((f) => fs.unlinkSync(f));
  log(`Ảnh xem nhanh: ${out}`);
} else if (cmd === "check") {
  const dir = projDir(pos[1] ?? die("Cách dùng: vk check <tên-project>"));
  const v = ["out.mp4", "draft.mp4"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!v) die("Chưa có bản dựng trên máy (bản chính đã lên Drive). Chạy: vk render " + pos[1] + " --draft");
  const out = path.join(dir, "timeline.jpg");
  run("ffmpeg", ["-v", "error", "-y", "-i", v, "-vf", "fps=2,scale=200:-1,tile=8x5", "-frames:v", "1", out]);
  log(`Ảnh timeline (2 khung/giây): ${out}`);
} else if (cmd === "list") {
  for (const n of fs.readdirSync(PROJECTS).filter((d) => fs.existsSync(path.join(PROJECTS, d, "edit.json")))) {
    const r = JSON.parse(fs.readFileSync(path.join(PROJECTS, n, "edit.json"), "utf8"));
    console.log(`${n.padEnd(46)} ${String(r.tuyen ?? "").padEnd(10)} ${r.duration}s ${fs.existsSync(path.join(PROJECTS, n, "drive.json")) ? "☁️ đã lên Drive" : fs.existsSync(path.join(PROJECTS, n, "out.mp4")) ? "✓ đã render" : ""}`);
  }
} else if (cmd === "presets") {
  for (const n of listPresets()) console.log(`${n.padEnd(12)} ${loadPreset(n).description ?? ""}`);
} else if (cmd === "mau") {
  // 🧬 CLONE MẪU EDIT (12/11/2026): học cách edit của 1 video mẫu → tuyến mới presets/mau-<tên>.json (bin/mau.mjs)
  const r = spawnSync(process.execPath, [path.join(KIT, "bin/mau.mjs"), ...process.argv.slice(3)], { stdio: "inherit", env: process.env });
  process.exit(r.status ?? 1);
} else {
  console.log(`VIDEO-KIT — dựng video local bằng Remotion
  vk new <video> --tuyen <tên>   tạo project mới (tự cắt lặng, bóc lời, tạo edit.json, render)
  vk render <project> [--draft]  render lại sau khi sửa edit.json, tự đẩy lên Drive (--draft: nhanh, nhỏ, giữ trên máy để xem thử)
  vk upload <project>            đẩy lại out.mp4 lên Drive (khi lần trước lỗi mạng)
  vk studio <project>            mở Remotion Studio để tua xem từng khung
  vk still <project> 1.5 6 12    chụp nhanh vài khung (giây) để kiểm
  vk check <project>             ảnh tổng hợp timeline bản đã render
  vk list                        danh sách project
  vk batch <bang.xlsx>           dựng hàng loạt từ Excel/CSV (mẫu: docs/mau-hang-loat.xlsx)
  vk append <project> <video>    ghép thêm video vào cuối (--transition fade --tdur 0.5)
  vk srt <project> <file.srt>    thay phụ đề bằng file SRT
  vk relisten <project>          nghe lại lời (lọc giọng), thay phụ đề sai
  vk new <clip…> --voice v.m4a --products sp.csv --tuyen reviewcuahang   lồng voice: tự đặt clip (tên file = sản phẩm) theo lời
  vk products <project>          gắn lại thẻ tên + giá theo lời (sau khi sửa bảng sản phẩm)
  vk scenes <project> [--auto]   dựng lại video nền theo cảnh (lồng voice); --auto = tự xếp lại
  vk presets                     danh sách tuyến nội dung
  vk mau <video|link> [--ten "…"]  🧬 Clone mẫu edit: học cách edit của video mẫu → tuyến mau-<tên> (đo độ giống, chỉ cài khi đạt)
  vk mau list | xoa <id> | ap <id> <project> | cham <id> <video>
Hướng dẫn đầy đủ: ${path.join(KIT, "docs/HUONG-DAN.md")}`);
}
