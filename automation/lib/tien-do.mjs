// % chung + thời gian còn lại cho 1 lượt tạo video (Sếp 02/12/2026: làm đẹp + edit là 1 quá trình, hiện % và thời gian còn lại ở trang Dự án).
// Có làm đẹp: bước làm đẹp tốn phần lớn thời gian (video 40s gần 4K ~35 phút) → chiếm 4→78% thanh; các bước dựng (15→100) dồn vào 78→100%.
export function tienDoChung(p, { lamDep = false, lamDepTiLe = null } = {}) {
  if (!lamDep) return Math.round(p);
  if (lamDepTiLe != null) return Math.round(4 + Math.max(0, Math.min(1, lamDepTiLe)) * 74);
  return Math.round(p <= 15 ? 78 * p / 15 : 78 + (p - 15) * 22 / 85);
}
// còn lại (giây) = đã chạy × (100−p)/p; dưới 3% chưa đủ số liệu để đoán
export function uocTinhCon(j, now = Date.now()) {
  if (j?.status !== 'running' || j.queued || !(j.progress >= 3) || j.progress >= 100 || j.started == null) return null;
  return Math.round((now - j.started) / 1000 * (100 - j.progress) / j.progress);
}
// "còn ~…": làm tròn theo phút (tối thiểu 1), quá 1 giờ thì "x giờ y phút"
export function fmtCon(s) { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`; }
