import json, os, subprocess, sys
import cv2
import numpy as np
import pytest
from conftest import KIT, NGUOI_A, _can
from nhan_nguoi import quet
from chung import do_mat

PY = sys.executable
TOOL = os.path.join(os.path.dirname(__file__), "..", "lam_dep.py")
AI = dict(do_sang=4, vung_sang=-14, vung_toi=8, tuong_phan=5, nhiet_do=3, sac_do=2, bao_hoa=3, cam_bao_hoa=-4, cam_do_sang=5, sac_net=8, do_ro=3,
          min_da=20, sang_da=10, quang_tham=15, khuyet_diem=10, sang_mat=8, trang_rang=8, son=18, son_mau="#B5545C", ma_hong=12, tao_khoi=6, long_may=6, mi_ke=7)
MAU_A = [k for k in ("do_sang", "vung_sang", "vung_toi", "tuong_phan", "nhiet_do", "sac_do", "bao_hoa", "cam_bao_hoa", "cam_do_sang", "sac_net", "do_ro")]


def bake(vao, cfg, tmp, vf=None):
    ra, bc, cf = str(tmp / "ra.mp4"), str(tmp / "bc.json"), str(tmp / "cfg.json")
    json.dump(cfg, open(cf, "w"))
    cmd = [PY, TOOL, "--vao", vao, "--ra", ra, "--cau-hinh", cf, "--bao-cao", bc] + (["--vf", vf] if vf else [])
    subprocess.run(cmd, check=True, capture_output=True)
    return ra, json.load(open(bc))


def khung(f, i=10, vf=None):
    loc = (vf + "," if vf else "") + "select=eq(n\\,%d)" % i
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", loc, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
    return cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)


def cfg_cho(video, thong_so, chon=lambda nguoi: nguoi):
    r = quet(video)
    return {"nguoi": [{"track": n["track"], "nhung": n["nhung"], "thong_so": thong_so} for n in chon(r["nguoi"])],
            "mau": {k: thong_so.get(k, 0) for k in MAU_A}}


@pytest.fixture(scope="module")
def chi_hang(tmp_path_factory):
    out = str(tmp_path_factory.mktemp("hang") / "hang.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=540x960:rate=30:duration=2", "-f", "lavfi", "-i", "sine=f=440:duration=2",
                    "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-shortest", out], check=True)
    return out


def test_khong_co_mat_giu_nguyen(chi_hang, tmp_path):
    ra, bc = bake(chi_hang, {"nguoi": [], "mau": {}}, tmp_path)
    assert bc["nguoi"] == [] and bc["am_thanh_khop"] is True
    a, b = khung(chi_hang).astype(int), khung(ra).astype(int)
    assert np.abs((b - a).reshape(-1, 3).mean(0)).max() <= 1.0  # không lệch màu hệ thống
    assert np.abs(b - a).mean() <= 2.0  # chỉ còn nhiễu nén lại


def test_am_thanh_giu_nguyen(mot_nguoi, tmp_path):
    ra, bc = bake(mot_nguoi, cfg_cho(mot_nguoi, AI), tmp_path)
    assert bc["am_thanh_khop"] is True
    assert abs(float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ra], capture_output=True, text=True).stdout) - 4.0) < 0.15


def test_do_giong_cao_voi_muc_de_xuat(mot_nguoi, tmp_path):
    _, bc = bake(mot_nguoi, cfg_cho(mot_nguoi, AI), tmp_path)
    n = bc["nguoi"][0]
    assert n["ti_le_nhan"] >= 0.8
    assert n["do_giong_truoc_sau"] >= 0.8
    assert n["nhap_nhay"] <= n["nhap_nhay_goc"] * 1.5 + 0.5
    assert bc["mau_san_pham"]["lech"] <= 3


def test_chi_ap_nguoi_duoc_gan(hai_nguoi, tmp_path):
    # chỉ gán người bên TRÁI (A); người bên phải (B) phải giữ nguyên
    r = quet(hai_nguoi)
    img = khung(hai_nguoi, 30)
    faces = sorted(do_mat(img), key=lambda x: x[0])
    from chung import nhung_mat, do_giong
    e_trai = nhung_mat(img, faces[0])
    a = max(r["nguoi"], key=lambda n: do_giong(n["nhung"], e_trai))
    ts = dict(min_da=80, son=80)
    cfg = {"nguoi": [{"track": a["track"], "nhung": a["nhung"], "thong_so": ts}], "mau": {}}
    ra, bc = bake(hai_nguoi, cfg, tmp_path)
    sau = khung(ra, 30).astype(int)
    (tmp_path / "0").mkdir()
    goc, _ = bake(hai_nguoi, {"nguoi": [], "mau": {}}, tmp_path / "0")  # cùng nhiễu nén, không làm đẹp
    nen = khung(goc, 30).astype(int)
    x, y, w, h = [int(v) for v in faces[1][:4]]
    assert np.abs(sau[y:y + h, x:x + w] - nen[y:y + h, x:x + w]).mean() <= 1.0  # người không gán: như bản không làm đẹp
    x, y, w, h = [int(v) for v in faces[0][:4]]
    assert np.abs(sau[y:y + h, x:x + w] - nen[y:y + h, x:x + w]).mean() > 2.0


def test_hdr_cung_mau_duong_thuong(tmp_path):
    src = str(tmp_path / "hlg.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "2", "-t", "2", "-i", _can(NGUOI_A), "-vf", "scale=540:-2,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc", "-c:v", "libx264", "-crf", "18",
                    "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-an", src], check=True)
    vf = subprocess.run(["node", "--input-type=module", "-e", f"import('{KIT}/bin/hdr.mjs').then(m=>process.stdout.write(m.hdrToSdr('{src}')))"],
                        capture_output=True, text=True, check=True).stdout.strip(", ")
    if not vf:
        pytest.skip("thiếu LUT HDR")
    ra, _ = bake(src, {"nguoi": [], "mau": {}}, tmp_path, vf=vf)
    a = khung(src, vf=vf)
    b = khung(ra)
    assert np.abs(a.astype(int).reshape(-1, 3).mean(0) - b.astype(int).reshape(-1, 3).mean(0)).max() <= 2
    tags = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", ra], capture_output=True, text=True).stdout
    assert "bt709" in tags


def test_ty_le_khung_vfr_khong_nhan_doi():
    from lam_dep import chon_ty_le
    assert chon_ty_le("500000/8333", "442600/7777")[0] == "500000/8333"   # 60 vs 56.9: giữ danh định
    assert chon_ty_le("120/1", "2523/30")[0] == "2523/30"                  # iPhone VFR 120 vs ~84: dùng trung bình
    assert chon_ty_le("0/0", "30/1")[0] == "30/1"
    assert chon_ty_le("", "")[0] == "30/1"


def test_bao_tien_do_theo_khung(mot_nguoi, tmp_path):
    # bake phải báo tiến độ ra stderr: "TIEN_DO <đã làm> <tổng ước tính>" để app hiện % và thời gian còn lại
    cf, ra, bc = tmp_path / "c.json", tmp_path / "r.mp4", tmp_path / "b.json"
    cf.write_text(json.dumps({"nguoi": [], "mau": {"do_sang": 10}}))
    p = subprocess.run([PY, TOOL, "--vao", mot_nguoi, "--ra", str(ra), "--cau-hinh", str(cf), "--bao-cao", str(bc)], capture_output=True, text=True, check=True)
    dong = [l.split() for l in p.stderr.splitlines() if l.startswith("TIEN_DO ")]
    assert len(dong) >= 2
    assert all(int(d[2]) >= 100 for d in dong) and int(dong[-1][1]) == int(dong[-1][2])
    assert [int(d[1]) for d in dong] == sorted(int(d[1]) for d in dong)
