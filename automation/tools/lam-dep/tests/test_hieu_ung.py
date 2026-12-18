import subprocess
import cv2
import numpy as np
import pytest
from conftest import NGUOI_A, _can
from hieu_ung import MatTheoDoi, vung, ap_nguoi, ap_mau


def khung(t):
    b = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", _can(NGUOI_A), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
    return cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)


@pytest.fixture(scope="module")
def anh():
    img = khung(2)
    lms = MatTheoDoi().do(img, 0)
    assert len(lms) == 1
    return img, lms[0]


def ts(**k):
    return dict(k)  # khoá thiếu = 0


def lapvar(img, m):
    g = cv2.Laplacian(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32), cv2.CV_32F)
    return float(g[m > 0.5].var())


def test_tat_ca_bang_0_khong_doi(anh):
    img, lm = anh
    assert np.abs(ap_mau(img, ts()).astype(int) - img).max() <= 1
    assert np.abs(ap_nguoi(img, lm, ts()).astype(int) - img).max() <= 1


def test_min_da_giam_chi_tiet_trong_da(anh):
    img, lm = anh
    v = vung(lm, img.shape)
    out = ap_nguoi(img, lm, ts(min_da=60))
    assert lapvar(out, v["da"]) <= lapvar(img, v["da"]) * 0.75
    hop = np.max(np.stack(list(v.values())), 0)
    assert np.abs(out.astype(int) - img)[hop == 0].max() <= 1


def test_mat_moi_van_net(anh):
    img, lm = anh
    v = vung(lm, img.shape)
    out = ap_nguoi(img, lm, ts(min_da=60))
    for k in ("mat", "moi"):
        assert lapvar(out, v[k]) >= lapvar(img, v[k]) * 0.9, k


def _hue(bgr_mean):
    return cv2.cvtColor(np.uint8([[bgr_mean]]), cv2.COLOR_BGR2HSV)[0, 0, 0]


def test_son_doi_mau_moi(anh):
    img, lm = anh
    v = vung(lm, img.shape)
    out = ap_nguoi(img, lm, ts(son=50, son_mau="#B5545C"))
    m = v["moi"] > 0.5
    dich = _hue([0x5C, 0x54, 0xB5])
    d = lambda a, b: min(abs(int(a) - int(b)), 180 - abs(int(a) - int(b)))
    truoc, sau = _hue(img[m].mean(0)), _hue(out[m].mean(0))
    assert d(sau, dich) < d(truoc, dich) or np.abs(out[m].mean(0) - np.array([0x5C, 0x54, 0xB5])).sum() < np.abs(img[m].mean(0) - np.array([0x5C, 0x54, 0xB5])).sum()
    ngoai = (v["moi"] == 0) & (v["da"] == 0)
    assert abs(out[ngoai].astype(float).mean() - img[ngoai].astype(float).mean()) <= 1


def test_trang_rang_mieng_dong():
    mt = MatTheoDoi()
    for t in np.arange(0, 8, 0.25):
        img = khung(float(t))
        lms = mt.do(img, int(t * 1000))
        if not lms:
            continue
        lm = lms[0]
        cao = np.linalg.norm(lm[10] - lm[152])
        if np.linalg.norm(lm[13] - lm[14]) / cao < 0.005:
            v = vung(lm, img.shape)
            assert v["rang"].sum() == 0
            assert np.abs(ap_nguoi(img, lm, ts(trang_rang=80)).astype(int) - img).max() <= 1
            return
    pytest.skip("không tìm thấy khung miệng khép")


def test_khong_landmark_khong_doi(anh):
    img, lm = anh
    den = img.copy()
    x0, y0 = lm.min(0).astype(int)
    x1, y1 = lm.max(0).astype(int)
    den[max(0, y0 - 80):y1 + 80, max(0, x0 - 80):x1 + 80] = 0
    assert MatTheoDoi().do(den, 0) == []


def test_ap_mau_dau(anh):
    img, _ = anh
    y = lambda a: np.percentile(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), 99)
    assert y(ap_mau(img, ts(vung_sang=-50))) < y(img)
    rb = lambda a: float(a[..., 2].astype(float).mean() - a[..., 0].astype(float).mean())
    assert rb(ap_mau(img, ts(nhiet_do=50))) > rb(img)


def test_mat_nho_trong_khung_lon_van_lay_duoc_diem():
    # mặt nhỏ trong khung dọc lớn (như Kim Mỹ ngồi ở kho): MediaPipe toàn khung bỏ sót → phải tìm mặt bằng YuNet rồi cắt vùng mặt
    img = khung(2)
    nen = np.zeros((1920, 1080, 3), np.uint8) + 90
    nho = cv2.resize(img, None, fx=0.45, fy=0.45, interpolation=cv2.INTER_AREA)
    nen[1100:1100 + nho.shape[0], 500:500 + nho.shape[1]] = nho
    lms = MatTheoDoi().do(nen, 0)
    assert len(lms) == 1
    assert 500 <= lms[0][:, 0].mean() <= 500 + nho.shape[1] and 1100 <= lms[0][:, 1].mean() <= 1100 + nho.shape[0]


def test_diem_mat_lech_yunet_thi_bo():
    # che miệng/che mặt: MediaPipe vẫn "đoán" điểm → đối chiếu 5 điểm YuNet (mắt, mũi, khoé miệng); lệch nhiều thì không dùng
    from hieu_ung import khop_yunet
    from chung import do_mat
    img = khung(2)
    row = max(do_mat(img), key=lambda r: r[2] * r[3])
    lm = MatTheoDoi().do(img, 0)[0]
    assert khop_yunet(lm, row) is True
    lech = lm.copy(); lech[[61, 291, 0, 17, 13, 14]] += np.float32([row[2] * 0.45, row[3] * 0.3])
    assert khop_yunet(lech, row) is False
