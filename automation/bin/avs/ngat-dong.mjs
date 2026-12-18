// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/captions.py (+ references/captions-accuracy.md mục "Ngắt dòng")
// Ngắt trang phụ đề tiếng Việt bằng quy hoạch động (DP) cho cả đoạn: không cắt đôi từ ghép ("chúng | ta", "lựa | chọn"),
// không để trang kết thúc bằng hư từ ("của", "các", "là"…), ưu tiên ngắt ở dấu câu / chỗ ngừng hơi / từ mở mệnh đề.
// Trả về ĐÚNG định dạng captions.pages của Video Kit: mảng số chữ mỗi trang (tổng = số chữ), xem pagesFor() trong bin/vk.mjs
// và CaptionsBlock trong src/blocks.tsx (words.slice(i, i + pages[k])).

// Từ ghép (gốc captions.py) — giữ nguyên danh sách gốc để so sánh công bằng
export const COMPOUNDS_GOC = new Set(`chúng ta|chúng tôi|các bạn|mọi người|bây giờ|hôm nay|ngày mai|sau đó|trước đó|trước kia|thế thì|vì vậy|cho nên|
tuy nhiên|nhưng mà|có thể|không thể|cần phải|phải làm|tự động|lựa chọn|hiệu ứng|công cụ|thời gian|video clip|đồng hồ|di chuyển|
hình ảnh|phông chữ|âm thanh|nội dung|sản phẩm|khách hàng|doanh nghiệp|công ty|thị trường|kinh doanh|bán hàng|dịch vụ|giá trị|
chất lượng|hướng dẫn|chia sẻ|kinh nghiệm|trải nghiệm|đơn giản|dễ dàng|nhanh chóng|hoàn toàn|thực sự|thật sự|quan trọng|
cảm ơn|cám ơn|tạm biệt|thành công|xin chào|việc làm|làm việc|học tập|kiến thức|khoá học|khóa học|bài học|ví dụ|tiến hoá|tiến hóa|
trí tuệ|nhân tạo|phần mềm|ứng dụng|điện thoại|máy tính|màn hình|tài khoản|mạng xã hội|xã hội|phụ đề|chỉnh sửa|xuất ra|tải về|
bắt đầu|kết thúc|tiếp theo|cuối cùng|đầu tiên|thứ hai|một số|nhiều người|ai cũng|như thế|như vậy|vì sao|tại sao|bao nhiêu|
dành cho|của mình|chính mình|biết rằng|rằng là|đã có|sẽ có|đang có|giúp bạn|giúp mình|bất động|động sản|căn hộ|nhà đất|
mỹ phẩm|làn da|sức khoẻ|sức khỏe|gia đình|cuộc sống|thế giới|việt nam|hà nội|sài gòn|thành phố|đặc biệt|ưu đãi|miễn phí|
giảm giá|liên hệ|đăng ký|theo dõi|bình luận|kéo thả|tiếng đồng`.replace(/\n/g, "").split("|"));

// Bổ sung cho Video Kit (gia đình, bán hàng Shin Su, gia dụng) — gặp từ ghép bị cắt thì thêm vào đây
export const COMPOUNDS_THEM = new Set(`dễ thương|đẹp trai|xinh đẹp|xinh xắn|giơ tay|cả nhà|ngủ nướng|ăn cơm|ăn uống|đi học|đi làm|đi chơi|
con gái|con trai|em bé|ông bà|bố mẹ|ba mẹ|vợ chồng|anh em|chị em|nhà mình|hôm qua|sáng nay|tối nay|buổi sáng|buổi tối|yêu thương|
vui vẻ|hạnh phúc|ngoan ngoãn|giỏi giang|bất ngờ|thích thú|hấp dẫn|ngon lành|sạch sẽ|tiện lợi|gia dụng|đồ dùng|nhà bếp|nấu ăn|
nồi chiên|không dầu|máy xay|sinh tố|chảo chống|chống dính|giá sỉ|giá lẻ|kho sỉ|khuyến mãi|đơn hàng|giao hàng|thanh toán|
mua sắm|mua hàng|đặt hàng|săn sale|hàng hoá|hàng hóa|chính hãng|bảo hành|tiết kiệm|an toàn|tuyệt vời|cực kỳ|vô cùng|
siêu rẻ|ai đó|mỗi ngày|hằng ngày|hàng ngày|mọi thứ|tất cả|thật ra|thật là|quá trời|ghê chưa|biết không|đúng không|phải không|
được không|có không|làm sao|như nào|thế nào|bao giờ|lúc nào|ở đâu|ra sao|chỗ này|cái này|cái kia|bên này|bên kia|lần này|
một chút|một lần|trời ơi|ôi trời|mẹ ơi|ba ơi|con ơi|em ơi|anh ơi|chị ơi`.replace(/\n/g, "").split("|"));

export const COMPOUNDS = new Set([...COMPOUNDS_GOC, ...COMPOUNDS_THEM]);
// Từ mở mệnh đề: ngắt TRƯỚC chúng thì tự nhiên
const OPENERS = new Set(["để", "nhưng", "tuy", "và", "hay", "thì", "khi", "cho", "với", "nếu", "thay", "bây", "tại", "ngày", "ngay", "mà",
  "sau", "trước", "rồi", "vì", "nên", "còn", "hoặc", "từ", "chúc", "chỉ", "thế"]);
// Hư từ bám vào chữ sau: trang không kết thúc bằng chúng (gốc CLINGY + STOPW của vk.mjs)
export const CLINGY = new Set(["các", "những", "một", "của", "cho", "với", "là", "được", "bị", "đã", "sẽ", "đang", "rất", "chưa", "cái",
  "vào", "lên", "xuống", "và", "hay", "thì", "mà", "để", "từ", "khi", "nếu", "như", "tại", "ở", "vô", "đồ", "mấy", "vài", "mỗi"]);
const NUMW = new Set(["một", "hai", "mấy", "vài", "mỗi", "nhiều"]);

export const key = (w) => String(w?.w ?? "").toLowerCase().replace(/^[\s"'“”(]+|[\s,.?!:;"'“”…)]+$/g, "");
const endsSentence = (w) => /[.!?…]["'”)]?$/.test(String(w.w ?? "").trim());
const isUpperStart = (w) => { const c = String(w.w ?? "")[0] ?? ""; return c !== c.toLowerCase() && String(w.w) !== String(w.w).toUpperCase(); };

/**
 * Ngắt trang phụ đề.
 * @param {{w:string,s:number,e:number}[]} words chữ có giờ (giờ tuyệt đối trên video)
 * @param {object} o  min/max/target: số chữ mỗi trang · maxChars: số ký tự tối đa 1 trang (cứng, trừ trang 1 chữ)
 *                    maxDur: giây tối đa 1 trang (mềm) · hardGap: khoảng lặng (s) buộc ngắt · compounds: Set từ ghép
 * @returns {number[]} pages — số chữ mỗi trang, tổng = words.length
 */
export function ngatDong(words, o = {}) {
  const N = words?.length ?? 0;
  if (!N) return [];
  const min = o.min ?? 3, max = Math.max(1, o.max ?? 6), target = o.target ?? (min + max) / 2;
  const maxChars = o.maxChars ?? Infinity, maxDur = o.maxDur ?? 1.6, hardGap = o.hardGap ?? 0.6;
  const CP = o.compounds ?? COMPOUNDS;
  const gap = (i) => (words[i].s ?? 0) - (words[i - 1].e ?? 0);
  // ngắt cứng (giống sentences() của vk.mjs): sau dấu kết câu hoặc lặng > hardGap
  const hard = (i) => i > 0 && (endsSentence(words[i - 1]) || gap(i) > hardGap);
  const brk = (i) => {
    const a = words[i - 1], b = words[i], ka = key(a), kb = key(b);
    let c = -Math.min(Math.max(gap(i), 0), 0.6) * 6;
    if (/[,;:]$/.test(String(a.w).trim())) c -= 3;
    if (isUpperStart(b) && !b.fixed && !a.fixed) c -= 2; // chữ hoa giữa dòng: Whisper hay mở đoạn mới (tên riêng đã sửa thì không)
    if (OPENERS.has(kb)) c -= 1;
    if (CP.has(`${ka} ${kb}`)) c += o.compoundCost ?? 9; // gốc 6 — Video Kit chữ to (maxChars ~14) nên cần phạt nặng hơn
    if (/^\d/.test(ka) || (/^\d/.test(kb) && ["đến", "tới", "từ"].includes(ka))) c += 2.5; // "15 đến 30 phút", "3 bước"
    if (NUMW.has(ka)) c += 1.5; // "hai phiếu", "mấy cái"
    if (i + 1 < N && CP.has(`${kb} ${key(words[i + 1])}`)) c -= 0.5;
    if (CLINGY.has(ka)) c += 2;
    return c;
  };
  const chars = (i, j) => words.slice(i, j).map((w) => w.w).join(" ").length;
  const line = (i, j) => {
    const n = j - i, dur = (words[j - 1].e ?? 0) - (words[i].s ?? 0);
    let c = 0.4 * Math.abs(n - target);
    if (dur > maxDur) c += (dur - maxDur) * 3;
    for (let k = i + 1; k < j; k++) { const g = gap(k); if (g > 0.45) c += (g - 0.45) * 8; }
    if (n < min) c += 2;
    return c;
  };
  const best = new Array(N + 1).fill(Infinity), back = new Array(N + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= N; j++) {
    for (let n = 1; n <= max; n++) {
      const i = j - n;
      if (i < 0 || best[i] === Infinity) break;
      let bad = false;
      for (let k = i + 1; k < j; k++) if (hard(k)) { bad = true; break; } // không vắt qua ngắt cứng
      if (bad) break;
      if (n > 1 && chars(i, j) > maxChars) break; // dài thêm chỉ càng quá
      let c = best[i] + line(i, j) + (i ? brk(i) : 0);
      if (n === 1) {
        const edge = (i === 0 || hard(i)) && (j === N || hard(j));
        if (!edge) c += 4; // trang lẻ 1 chữ chỉ khi câu chỉ có 1 chữ (hoặc chữ quá dài)
      }
      if (c < best[j]) { best[j] = c; back[j] = i; }
    }
    if (best[j] === Infinity) { best[j] = best[j - 1] + 10; back[j] = j - 1; } // an toàn: luôn có lời giải
  }
  const pages = [];
  for (let j = N; j > 0; j = back[j]) pages.push(j - back[j]);
  return pages.reverse();
}

/** Thay thế trực tiếp pagesFor(sents, per, maxChars) của vk.mjs — cùng đầu vào, cùng đầu ra. */
export function pagesForSmart(sents, per = 3, maxChars = 20, o = {}) {
  const words = (sents ?? []).flatMap((s) => s.words ?? []);
  const target = Number(per) || 3;
  return ngatDong(words, { target, min: Math.max(1, target - 1), max: Math.min(8, target + 2), maxChars, ...o });
}

/** Đo chất lượng 1 cách ngắt: số chỗ cắt đôi từ ghép, trang kết bằng hư từ, trang lẻ 1 chữ, trang quá maxChars. */
export function doNgat(words, pages, { compounds = COMPOUNDS, maxChars = Infinity } = {}) {
  const r = { trang: pages.length, catTuGhep: 0, catTuGhepGoc: 0, ketHuTu: 0, le1Chu: 0, quaDai: 0, tbChu: 0, viDu: [] };
  let i = 0;
  pages.forEach((n, pi) => {
    const pg = words.slice(i, i + n);
    i += n;
    const next = words[i];
    if (n === 1) r.le1Chu++;
    if (n > 1 && pg.map((w) => w.w).join(" ").length > maxChars) r.quaDai++;
    if (!next || pi === pages.length - 1) return;
    const last = pg[pg.length - 1], pair = `${key(last)} ${key(next)}`;
    if (compounds.has(pair)) { r.catTuGhep++; if (r.viDu.length < 8) r.viDu.push(`${last.w} | ${next.w}`); }
    if (COMPOUNDS_GOC.has(pair)) r.catTuGhepGoc++;
    if (CLINGY.has(key(last)) && !endsSentence(last)) r.ketHuTu++;
  });
  r.tbChu = pages.length ? Math.round((words.length / pages.length) * 10) / 10 : 0;
  return r;
}
