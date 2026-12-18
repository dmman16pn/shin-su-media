import json, os, subprocess, sys
from nhan_nguoi import quet
from chung import NGUONG_KHOP

PY = sys.executable
TOOL = os.path.join(os.path.dirname(__file__), "..", "nhan_nguoi.py")


def test_mot_nguoi_mot_track(mot_nguoi, tmp_path):
    r = quet(mot_nguoi, thumbs=str(tmp_path))
    assert len(r["nguoi"]) == 1
    assert r["nguoi"][0]["ti_le"] > 0.8
    assert os.path.exists(os.path.join(tmp_path, r["nguoi"][0]["thumb"]))
    assert len(r["nguoi"][0]["nhung"]) == 128


def test_khop_mau(mot_nguoi, tmp_path):
    r = quet(mot_nguoi, thumbs=str(tmp_path))
    mau = [{"id": "x", "anh": [os.path.join(tmp_path, r["nguoi"][0]["thumb"])]}]
    r2 = quet(mot_nguoi, mau=mau)
    assert r2["nguoi"][0]["khop"]["id"] == "x"
    assert r2["nguoi"][0]["khop"]["do_giong"] >= NGUONG_KHOP


def test_nguoi_la_khong_khop(mot_nguoi, nguoi_b, tmp_path):
    rb = quet(nguoi_b, thumbs=str(tmp_path))
    mau = [{"id": "kim-my", "anh": [os.path.join(tmp_path, rb["nguoi"][0]["thumb"])]}]
    r = quet(mot_nguoi, mau=mau)
    assert r["nguoi"][0]["khop"]["id"] is None


def test_hai_nguoi(hai_nguoi, nguoi_b, tmp_path):
    rb = quet(nguoi_b, thumbs=str(tmp_path))
    mau = [{"id": "kim-my", "anh": [os.path.join(tmp_path, rb["nguoi"][0]["thumb"])]}]
    r = quet(hai_nguoi, mau=mau)
    assert len(r["nguoi"]) == 2
    assert sorted([n["khop"]["id"] for n in r["nguoi"]], key=str) == ["kim-my", None] or sorted([str(n["khop"]["id"]) for n in r["nguoi"]]) == ["None", "kim-my"]


def test_cli_ghi_json(mot_nguoi, tmp_path):
    out = tmp_path / "ra.json"
    subprocess.run([PY, TOOL, mot_nguoi, str(out), "--thumbs", str(tmp_path)], check=True)
    j = json.loads(out.read_text())
    assert j["fps"] == 3 and len(j["nguoi"]) == 1 and j["nguoi"][0]["track"] == "t1"
