// Bảng thông số làm đẹp nhân vật (spec docs/superpowers/specs/2026-12-02-lam-dep-nhan-vat-design.md §5).
// Thang: mục chỉ tăng 0–100; mục hai chiều −100…+100 (0 = giữ nguyên). dot = đợt có hiệu lực (2, 3 = lưu được nhưng chưa áp).
const P = (key, nhom, ten, haiChieu, dot, goi_y) => ({ key, nhom, ten, min: haiChieu ? -100 : 0, max: 100, dot, ...(goi_y ? { goi_y } : {}) });
export const PARAMS = [
  P('do_sang', 'mau', 'Độ sáng', 1, 1, 'Mặt sáng hơn, trán còn chi tiết'),
  P('vung_sang', 'mau', 'Vùng sáng', 1, 1, 'Giảm chói trán, mũi, bao bì bóng'),
  P('vung_toi', 'mau', 'Vùng tối', 1, 1, 'Hốc mắt, bên má'),
  P('tuong_phan', 'mau', 'Tương phản', 1, 1, 'Tóc, đường nét có chiều sâu'),
  P('nhiet_do', 'mau', 'Nhiệt độ', 1, 1, 'Làm ấm da nếu đèn LED lạnh'),
  P('sac_do', 'mau', 'Sắc độ (về hồng là dương)', 1, 1, 'Đối chiếu áo/vật trắng; dùng khi da ám xanh lá'),
  P('bao_hoa', 'mau', 'Độ bão hoà', 1, 1, 'Kiểm bao bì đỏ, hồng, cam'),
  P('cam_bao_hoa', 'mau', 'HSL Cam – bão hoà', 1, 1, 'Khi da quá cam; so lại màu sản phẩm'),
  P('cam_do_sang', 'mau', 'HSL Cam – độ sáng', 1, 1, 'như trên'),
  P('sac_net', 'mau', 'Độ sắc nét', 0, 1, 'Mi mắt, tóc, chữ in trên hộp'),
  P('do_ro', 'mau', 'Độ rõ', 0, 1, 'Hạ về 0 nếu lỗ chân lông/nhiễu nổi rõ'),
  P('min_da', 'da', 'Mịn da', 0, 1), P('sang_da', 'da', 'Sáng da', 0, 1), P('quang_tham', 'da', 'Giảm quầng thâm', 0, 1), P('khuyet_diem', 'da', 'Giảm khuyết điểm', 0, 1),
  P('sang_mat', 'mat', 'Sáng mắt', 0, 1), P('kich_thuoc_mat', 'mat', 'Kích thước mắt', 1, 2), P('khoang_cach_mat', 'mat', 'Khoảng cách mắt', 1, 2),
  P('trang_rang', 'rang', 'Trắng răng', 0, 1),
  P('thon_mat', 'ma_ham', 'Thon mặt', 0, 2), P('gon_ham', 'ma_ham', 'Gọn hàm', 0, 2), P('v_line', 'ma_ham', 'V-line', 0, 2), P('dai_cam', 'ma_ham', 'Chiều dài cằm', 1, 2),
  P('canh_mui', 'mui', 'Thu cánh mũi', 0, 2), P('song_mui', 'mui', 'Sống mũi', 1, 2),
  P('kich_thuoc_moi', 'moi', 'Kích thước môi', 1, 2),
  P('eo', 'dang', 'Eo', 0, 3), P('vai', 'dang', 'Vai', 0, 3), P('keo_chan', 'dang', 'Kéo chân', 0, 3),
  P('son', 'trang_diem', 'Son môi', 0, 1), P('ma_hong', 'trang_diem', 'Má hồng', 0, 1), P('tao_khoi', 'trang_diem', 'Tạo khối', 0, 1),
  P('long_may', 'trang_diem', 'Lông mày', 0, 1), P('mi_ke', 'trang_diem', 'Mi / kẻ mắt', 0, 1),
];
export const MAU_SON = { 'hồng đất': '#B5545C', 'hồng đào': '#E8837E' };
export const AI_DE_XUAT = {
  do_sang: 4, vung_sang: -14, vung_toi: 8, tuong_phan: 5, nhiet_do: 3, sac_do: 2, bao_hoa: 3, cam_bao_hoa: -4, cam_do_sang: 5, sac_net: 8, do_ro: 3,
  min_da: 20, sang_da: 10, quang_tham: 15, khuyet_diem: 10, sang_mat: 8, kich_thuoc_mat: 3, khoang_cach_mat: 0, trang_rang: 8,
  thon_mat: 5, gon_ham: 4, v_line: 0, dai_cam: 0, canh_mui: 3, song_mui: 0, kich_thuoc_moi: 0, eo: 0, vai: 0, keo_chan: 0,
  son: 18, son_mau: MAU_SON['hồng đất'], ma_hong: 12, tao_khoi: 6, long_may: 6, mi_ke: 7, mi_ke_loai: 'mi',
};
export function chuanHoa(ts = {}) {
  const o = {};
  for (const p of PARAMS) { const v = Number(ts?.[p.key]); o[p.key] = Number.isFinite(v) ? Math.round(Math.min(p.max, Math.max(p.min, v))) : 0; }
  o.son_mau = /^#[0-9a-f]{6}$/i.test(String(ts?.son_mau ?? '')) ? String(ts.son_mau).toUpperCase() : AI_DE_XUAT.son_mau;
  o.mi_ke_loai = ts?.mi_ke_loai === 'ke' ? 'ke' : 'mi';
  return o;
}
export const chuaApDung = (ts, dot = 1) => PARAMS.filter((p) => p.dot > dot && Number(ts?.[p.key]) !== 0 && ts?.[p.key] != null).map((p) => p.key);
