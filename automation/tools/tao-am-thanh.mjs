#!/usr/bin/env node
// Tự tổng hợp hiệu ứng âm thanh + nhạc nền (không bản quyền, không cần tải gì) -> assets/sfx/*.wav, assets/music/*.m4a + assets/music/nhac.json (bpm để cắt cảnh theo nhịp)
// Chạy: node tools/tao-am-thanh.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SR = 48000;
const TAU = Math.PI * 2;

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const buf = (sec) => [new Float32Array(Math.ceil(sec * SR)), new Float32Array(Math.ceil(sec * SR))];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// bộ lọc biquad (RBJ), đổi tần số theo từng mẫu được
function biquad(type) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
  const set = (f, q) => {
    const w = (TAU * Math.min(f, SR * 0.45)) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    let n0, n1, n2;
    if (type === "lp") { n0 = (1 - c) / 2; n1 = 1 - c; n2 = n0; }
    else if (type === "hp") { n0 = (1 + c) / 2; n1 = -(1 + c); n2 = n0; }
    else { n0 = al; n1 = 0; n2 = -al; }
    const d = 1 + al; b0 = n0 / d; b1 = n1 / d; b2 = n2 / d; a1 = (-2 * c) / d; a2 = (1 - al) / d;
  };
  return { set, run: (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; } };
}

function save(file, [L, R], { gain = 1, m4a = false, lufs = null } = {}) {
  let peak = 1e-9;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const k = (0.89 / peak) * gain, inter = new Float32Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { inter[2 * i] = Math.tanh(L[i] * k * 1.1) / 1.1; inter[2 * i + 1] = Math.tanh(R[i] * k * 1.1) / 1.1; }
  const af = lufs ? ["-af", `loudnorm=I=${lufs}:TP=-1.5:LRA=9`] : [];
  const out = m4a ? ["-c:a", "aac", "-b:a", "192k"] : ["-c:a", "pcm_s16le"];
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", "-", ...af, "-ar", String(SR), ...out, file], { input: Buffer.from(inter.buffer) });
  if (r.status) throw new Error(String(r.stderr));
  console.log("•", path.relative(KIT, file), (L.length / SR).toFixed(2) + "s");
}
const add = (B, i, l, r = l) => { if (i >= 0 && i < B[0].length) { B[0][i] += l; B[1][i] += r; } };

// vang Schroeder (4 comb + 2 allpass) — cho tiếng có không gian, đỡ "khô" kiểu máy
function reverb([L, R], { mix = 0.25, size = 1, damp = 0.35, tail = 0.8 } = {}) {
  const ext = Math.round(tail * SR), n = L.length + ext;
  const out = [new Float32Array(n), new Float32Array(n)];
  [L, R].forEach((src, ch) => {
    const combs = [1116, 1188, 1277, 1356].map((d) => Math.round(d * size * (SR / 44100)) + ch * 23);
    const wet = new Float32Array(n);
    for (const d of combs) {
      const b = new Float32Array(d); let idx = 0, lp = 0;
      for (let i = 0; i < n; i++) { const x = i < src.length ? src[i] : 0; const y = b[idx]; lp = y * (1 - damp) + lp * damp; b[idx] = x + lp * 0.8; idx = (idx + 1) % d; wet[i] += y * 0.25; }
    }
    for (const d of [556, 441].map((x) => Math.round(x * (SR / 44100)))) {
      const b = new Float32Array(d); let idx = 0;
      for (let i = 0; i < n; i++) { const bo = b[idx]; const y = -wet[i] + bo; b[idx] = wet[i] + bo * 0.5; idx = (idx + 1) % d; wet[i] = y; }
    }
    for (let i = 0; i < n; i++) out[ch][i] = (i < src.length ? src[i] : 0) * (1 - mix * 0.5) + wet[i] * mix;
  });
  return out;
}
const mixInto = (A, B, g = 1, off = 0) => { const s0 = Math.round(off * SR); for (let i = 0; i < B[0].length && s0 + i < A[0].length; i++) { A[0][s0 + i] += B[0][i] * g; A[1][s0 + i] += B[1][i] * g; } return A; };

// ================= HIỆU ỨNG ÂM THANH =================
function whoosh(sec, f0, f1, f2, seed = 1, panFrom = -0.8, panTo = 0.8) {
  const B = buf(sec), rnd = rng(seed), bp = biquad("bp"), lp = biquad("lp"), n = B[0].length;
  for (let i = 0; i < n; i++) {
    const x = i / n;
    const f = x < 0.6 ? f0 * (f1 / f0) ** (x / 0.6) : f1 * (f2 / f1) ** ((x - 0.6) / 0.4);
    if (i % 16 === 0) { bp.set(f, 1.4); lp.set(f * 2.2, 0.7); }
    const env = x < 0.6 ? (x / 0.6) ** 2.2 : (1 - (x - 0.6) / 0.4) ** 1.6;
    const v = lp.run(bp.run(rnd() * 2 - 1)) * env;
    const p = panFrom + (panTo - panFrom) * x;
    add(B, i, v * (1 - p) * 0.7, v * (1 + p) * 0.7);
  }
  return B;
}
function pop() {
  const B = buf(0.16), n = B[0].length;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = 320 + 900 * Math.exp(-t * 60);
    ph += (TAU * f) / SR;
    add(B, i, Math.sin(ph) * Math.exp(-t * 38) * Math.min(1, t * 2000));
  }
  return B;
}
function bell(B, at, f, amp, decay, ratios = [1, 2.76, 5.4, 8.93], amps = [1, 0.5, 0.25, 0.12], pan = 0) {
  const s0 = Math.round(at * SR), n = Math.round(decay * 5 * SR);
  ratios.forEach((r, k) => {
    const d = decay / (1 + k * 0.8);
    for (let i = 0; i < n; i++) { const t = i / SR, v = Math.sin(TAU * f * r * t) * amps[k] * amp * Math.exp(-t / d) * Math.min(1, t * 3000); add(B, s0 + i, v * (1 - pan * 0.6), v * (1 + pan * 0.6)); }
  });
}
function noiseBurst(B, at, sec, f, q, amp, seed, type = "bp") {
  const rnd = rng(seed), bq = biquad(type); bq.set(f, q);
  const s0 = Math.round(at * SR), n = Math.round(sec * SR);
  for (let i = 0; i < n; i++) add(B, s0 + i, bq.run(rnd() * 2 - 1) * amp * Math.exp((-i / n) * 5));
}
function ding() { const B = buf(1.6); bell(B, 0, 1568, 1, 0.45); bell(B, 0.004, 2093, 0.35, 0.3); return B; }
function cash() {
  const B = buf(1.1);
  noiseBurst(B, 0, 0.03, 3000, 0.8, 1.2, 3);
  noiseBurst(B, 0.02, 0.05, 1200, 1.2, 0.8, 4);
  bell(B, 0.07, 2637, 0.9, 0.28, [1, 1.5, 2.3, 3.9], [1, 0.6, 0.35, 0.2], -0.3);
  bell(B, 0.15, 3136, 0.8, 0.32, [1, 1.5, 2.3, 3.9], [1, 0.6, 0.35, 0.2], 0.3);
  const rnd = rng(9);
  for (let k = 0; k < 9; k++) bell(B, 0.18 + rnd() * 0.4, 3500 + rnd() * 3000, 0.18, 0.05, [1, 2.4], [1, 0.3], rnd() * 2 - 1);
  return B;
}
function riser(sec = 1.6) {
  const B = buf(sec), rnd = rng(5), bp = biquad("bp"), n = B[0].length;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, f = 300 * 20 ** x;
    if (i % 16 === 0) bp.set(f, 2);
    ph += (TAU * (180 * 6 ** x)) / SR;
    const env = x ** 2.4 * (x > 0.97 ? (1 - x) / 0.03 : 1);
    const v = (bp.run(rnd() * 2 - 1) * 1.4 + Math.sin(ph) * 0.25 + Math.sin(ph * 1.5) * 0.12) * env;
    add(B, i, v * (1 + 0.3 * Math.sin(x * 40)), v * (1 - 0.3 * Math.sin(x * 40)));
  }
  return B;
}
// impact điện ảnh: thump trầm + tiếng nổ giòn + sub tụt + đuôi vang
function cineImpact() {
  const B = buf(2.2), rnd = rng(17), lp = biquad("lp"), hp = biquad("hp");
  lp.set(260, 0.7); hp.set(1800, 0.7);
  let ph = 0, ph2 = 0;
  for (let i = 0; i < B[0].length; i++) {
    const t = i / SR;
    ph += (TAU * (32 + 70 * Math.exp(-t * 14))) / SR; ph2 += (TAU * (55 + 160 * Math.exp(-t * 40))) / SR;
    const sub = Math.tanh(Math.sin(ph) * 2.5) * Math.exp(-t * 2.2);
    const thump = Math.sin(ph2) * Math.exp(-t * 18) * 0.8;
    const n0 = rnd() * 2 - 1;
    const body = lp.run(n0) * Math.exp(-t * 9) * 1.4, crack = hp.run(n0) * Math.exp(-t * 45) * 0.7;
    add(B, i, sub + thump + body + crack, sub + thump + body * 0.9 + crack * 1.1);
  }
  return reverb(B, { mix: 0.35, size: 1.3, tail: 1.2 });
}
function impact() {
  const B = buf(1.4), n = B[0].length, rnd = rng(7), lp = biquad("lp");
  lp.set(900, 0.7);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = 38 + 90 * Math.exp(-t * 18);
    ph += (TAU * f) / SR;
    const v = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 3.2) + lp.run(rnd() * 2 - 1) * Math.exp(-t * 28) * 0.9;
    add(B, i, v);
  }
  return B;
}
function sparkle() {
  const B = buf(1.2), rnd = rng(11);
  for (let k = 0; k < 16; k++) bell(B, k * 0.045 + rnd() * 0.03, 3000 + rnd() * 5000, 0.35 * (1 - k / 20), 0.07, [1, 2.01], [1, 0.25], rnd() * 2 - 1);
  return B;
}
function shutter() { const B = buf(0.3); noiseBurst(B, 0, 0.025, 2500, 1, 1, 12); noiseBurst(B, 0.07, 0.035, 1800, 1, 0.8, 13); return B; }
function boing() {
  const B = buf(0.6), n = B[0].length;
  let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, f = 220 + 160 * Math.sin(t * 38) * Math.exp(-t * 5) + 120 * Math.exp(-t * 8); ph += (TAU * f) / SR; add(B, i, Math.sin(ph) * Math.exp(-t * 6)); }
  return B;
}

// ================= NHẠC NỀN =================
function track({ bpm, bars, prog, seed, swing = 0, style }) {
  const beat = 60 / bpm, bar = beat * 4, sec = bars * bar + 2;
  const B = buf(sec), rnd = rng(seed);
  const kicks = [];
  // --- trống ---
  const kick = (at, amp = 1) => {
    kicks.push(at);
    const s0 = Math.round(at * SR), n = Math.round(0.4 * SR); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; ph += (TAU * (45 + 120 * Math.exp(-t * 32))) / SR; add(B, s0 + i, Math.tanh(Math.sin(ph) * 1.8) * Math.exp(-t * 8.5) * amp * 0.95); }
  };
  const clap = (at, amp = 1) => { for (let k = 0; k < 3; k++) noiseBurst(B, at + k * 0.011, 0.14, 1400, 0.9, 0.55 * amp, seed + at * 1000 + k); };
  const snare = (at, amp = 1) => {
    noiseBurst(B, at, 0.18, 2200, 0.7, 0.5 * amp, seed + at * 997);
    const s0 = Math.round(at * SR); for (let i = 0; i < 0.12 * SR; i++) { const t = i / SR; add(B, s0 + i, Math.sin(TAU * 190 * t) * Math.exp(-t * 30) * 0.45 * amp); }
  };
  const hat = (at, amp = 1, open = false) => {
    const hp = biquad("hp"); hp.set(7000, 0.7); const r = rng(Math.round(at * 7919)), s0 = Math.round(at * SR), n = Math.round((open ? 0.22 : 0.05) * SR);
    for (let i = 0; i < n; i++) { const v = hp.run(r() * 2 - 1) * Math.exp((-i / n) * 5) * 0.22 * amp; add(B, s0 + i, v * 0.8, v); }
  };
  // --- nhạc cụ có cao độ (cộng hoà âm) ---
  const tone = (at, len, note, amp, { harm = [1, 0.4, 0.2], dec = 0.3, att = 0.004, pan = 0, trem = 0 } = {}) => {
    const f = midi(note), s0 = Math.round(at * SR), n = Math.round((len + dec * 3) * SR);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = Math.min(1, t / att) * (t < len ? Math.exp(-t / (dec * 4)) : Math.exp(-len / (dec * 4)) * Math.exp(-(t - len) / dec));
      let v = 0; for (let h = 0; h < harm.length; h++) v += Math.sin(TAU * f * (h + 1) * t) * harm[h];
      v *= env * amp * (trem ? 1 - trem * (0.5 + 0.5 * Math.sin(TAU * 5 * t)) : 1);
      add(B, s0 + i, v * (1 - pan) * 0.5, v * (1 + pan) * 0.5);
    }
  };
  const chordOf = (sym) => { const root = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 }[sym[0]]; const minor = /m(?!aj)/.test(sym); const seven = /7/.test(sym); return [root, root + (minor ? 3 : 4), root + 7, ...(seven ? [root + (/maj/.test(sym) ? 11 : 10)] : [])]; };
  const motif = Array.from({ length: 8 }, () => ({ step: Math.floor(rnd() * 5), on: rnd() > 0.3 }));
  const penta = [0, 2, 4, 7, 9, 12, 14];
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, ch = chordOf(prog[b % prog.length]), root = ch[0] - 24;
    const full = b >= 2 && !(b % 16 === 15 && style !== "chill"); // ô nhịp cuối mỗi 16 ô: nghỉ trống tạo điểm nhấn
    for (let q = 0; q < 4; q++) {
      const t = t0 + q * beat;
      if (style === "chill") {
        if (full && (q === 0 || q === 2)) kick(t + (q === 2 ? beat * 0.5 : 0), 0.85);
        if (full && (q === 1 || q === 3)) snare(t, 0.8);
        for (let e = 0; e < 2; e++) hat(t + e * beat * (0.5 + (e ? swing : 0)), 0.7);
      } else {
        if (full) kick(t);
        if (full && (q === 1 || q === 3)) clap(t);
        hat(t + beat * 0.5, 1, q === 3 && b % 2 === 1);
        if (full) hat(t + beat * 0.25, 0.45), hat(t + beat * 0.75, 0.45);
      }
    }
    if (style === "chill") {
      ch.forEach((nt, k) => tone(t0, bar * 0.95, nt, 0.16, { harm: [1, 0.15, 0.05], dec: 0.6, att: 0.02, pan: (k - 1.5) * 0.3, trem: 0.25 }));
      tone(t0, beat * 1.5, root, 0.55, { harm: [1, 0.2], dec: 0.35, att: 0.01 });
      tone(t0 + beat * 2.5, beat, root + 7, 0.4, { harm: [1, 0.2], dec: 0.3, att: 0.01 });
    } else {
      // bass 8 phách đơn, nhảy quãng 8 (house) hoặc đều (pop)
      for (let e = 0; e < 8; e++) {
        const nt = style === "house" ? (e % 2 ? root + 12 : root) : e === 3 || e === 7 ? root + 7 : root;
        if (style === "house" && e % 2 === 0 && full) continue; // house: bass rơi vào phách nghịch
        tone(t0 + e * beat * 0.5, beat * 0.42, nt, 0.5, { harm: [1, 0.5, 0.3, 0.18, 0.1], dec: 0.08, att: 0.003 });
      }
      // hợp âm gảy (stab) nhịp nghịch
      for (const at of [0.5, 1.5, 2.5, 3.25]) ch.slice(0, 3).forEach((nt, k) => tone(t0 + at * beat, beat * 0.2, nt + 12, 0.13, { harm: [1, 0.45, 0.25, 0.1], dec: 0.09, pan: (k - 1) * 0.4 }));
      // đệm pad mỏng
      ch.forEach((nt, k) => tone(t0, bar, nt, 0.05, { harm: [1, 0.3], dec: 0.5, att: 0.25, pan: (k - 1.5) * 0.5 }));
    }
    // giai điệu marimba: lặp mô-típ mỗi 2 ô nhịp, đổi theo hợp âm
    if (b >= 4 && (b % 16) < 12) {
      motif.forEach((m, i) => {
        if (!m.on) return;
        const at = t0 + i * beat * 0.5;
        const nt = ch[0] + 12 + penta[(m.step + (b % 2) * 2) % penta.length];
        tone(at, beat * 0.3, nt, style === "chill" ? 0.1 : 0.16, { harm: [1, 0, 0, 0.35], dec: 0.12, pan: i % 2 ? 0.35 : -0.35 });
      });
    }
  }
  // nén theo kick (sidechain) cho nhạc "thở"
  if (style !== "chill") {
    const g = new Float32Array(B[0].length).fill(1);
    for (const k of kicks) { const s0 = Math.round(k * SR); for (let i = 0; i < 0.3 * SR && s0 + i < g.length; i++) g[s0 + i] = Math.min(g[s0 + i], 1 - 0.45 * Math.exp((-i / SR) * 9)); }
    // trống đã cộng vào cùng bus — giảm nhẹ toàn bus vẫn giữ cảm giác bơm
    for (let i = 0; i < g.length; i++) { B[0][i] *= 0.7 + 0.3 * g[i]; B[1][i] *= 0.7 + 0.3 * g[i]; }
  }
  // vang ping-pong
  const d = Math.round(beat * 0.75 * SR);
  for (let i = d; i < B[0].length; i++) { B[0][i] += B[1][i - d] * 0.18; B[1][i] += B[0][i - d] * 0.18; }
  if (style === "chill") { const r = rng(99); for (let i = 0; i < B[0].length; i++) if (r() < 0.0004) add(B, i, (r() - 0.5) * 0.25); }
  // mở/khép nhẹ
  const n = B[0].length;
  for (let i = 0; i < n; i++) { const t = i / SR, f = Math.min(1, t / 0.05, (sec - t) / 1.8); B[0][i] *= f; B[1][i] *= f; }
  return B;
}

// bản tổng hợp; tools/sfx-kenney.mjs ghép bản dùng thật vào assets/sfx
const sfxDir = path.join(KIT, "assets/sfx/tonghop"), musDir = path.join(KIT, "assets/music");
fs.mkdirSync(sfxDir, { recursive: true }); fs.mkdirSync(musDir, { recursive: true });
// whoosh 2 lớp (gió trầm + rít cao) + vang ngắn
const wh = whoosh(0.6, 180, 1800, 500, 1);
mixInto(wh, whoosh(0.5, 900, 6000, 2500, 8), 0.45, 0.08);
save(path.join(sfxDir, "whoosh.wav"), reverb(wh, { mix: 0.22, size: 0.8, tail: 0.5 }), { gain: 0.9 });
save(path.join(sfxDir, "swoosh.wav"), reverb(whoosh(0.3, 600, 4500, 1500, 2, 0.7, -0.7), { mix: 0.18, size: 0.6, tail: 0.3 }), { gain: 0.85 });
save(path.join(sfxDir, "pop.wav"), reverb(pop(), { mix: 0.12, size: 0.5, tail: 0.2 }), { gain: 0.9 });
save(path.join(sfxDir, "ding.wav"), reverb(ding(), { mix: 0.3, size: 1.1, tail: 0.8 }), { gain: 0.8 });
save(path.join(sfxDir, "cash.wav"), reverb(cash(), { mix: 0.2, size: 0.7, tail: 0.5 }), { gain: 0.9 });
save(path.join(sfxDir, "riser.wav"), reverb(riser(1.6), { mix: 0.25, size: 1.2, tail: 0.4 }), { gain: 0.85 });
save(path.join(sfxDir, "impact.wav"), cineImpact(), { gain: 1 });
save(path.join(sfxDir, "boom.wav"), impact(), { gain: 1 });
save(path.join(sfxDir, "sparkle.wav"), sparkle(), { gain: 0.75 });
save(path.join(sfxDir, "shutter.wav"), shutter(), { gain: 0.8 });
save(path.join(sfxDir, "boing.wav"), boing(), { gain: 0.8 });
const songs = [
  { file: "vui-ve-120.m4a", bpm: 120, bars: 48, prog: ["C", "G", "Am", "F"], seed: 21, style: "pop", mood: "vui tươi, mua sắm, review" },
  { file: "soi-dong-124.m4a", bpm: 124, bars: 48, prog: ["Am", "F", "C", "G"], seed: 33, style: "house", mood: "sôi động, khuyến mãi, flash sale" },
  { file: "nhe-nhang-92.m4a", bpm: 92, bars: 32, prog: ["Fmaj7", "Em7", "Dm7", "Cmaj7"], seed: 45, swing: 0.08, style: "chill", mood: "nhẹ nhàng, kể chuyện, chia sẻ" },
];
const index = {};
for (const s of songs) {
  save(path.join(musDir, s.file), track(s), { m4a: true, lufs: -16 });
  index[s.file] = { bpm: s.bpm, mood: s.mood };
}
const idxFile = path.join(musDir, "nhac.json");
const old = fs.existsSync(idxFile) ? JSON.parse(fs.readFileSync(idxFile, "utf8")) : {};
fs.writeFileSync(idxFile, JSON.stringify({ ...old, ...index }, null, 2));
console.log("✓ xong");
