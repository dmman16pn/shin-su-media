# Vòng phản hồi cho tools/avs (file mới của Video Kit, không chuyển từ AI Video Studio).
"""Chấm lượt chạy → rút bài học → các công cụ tự áp lần sau → xem bằng chứng.

  .venv/bin/python danh_gia.py <id lượt> dung|nham ["góp ý"]   chấm 1 lượt (id in ra cuối mỗi lệnh, hoặc 'cuoi' = lượt mới nhất)
  .venv/bin/python danh_gia.py hoc                              rút bài từ các lượt bị chấm 'nham' chưa học
  .venv/bin/python danh_gia.py so                               xem sổ bài học
  .venv/bin/python danh_gia.py tat|bat <id bài>                 tắt / bật 1 bài
  .venv/bin/python danh_gia.py tinh-trang                       bằng chứng vòng: lượt gần đây, bài đã áp, lần học cuối, cảnh báo

Luật rút bài (không dùng AI → không học bừa): chỉ từ lượt bị chấm 'nham'. Góp ý có dạng "--ten-tham-so giá-trị" thì bài mang
'tham_so' (công cụ sẽ dùng làm mặc định mới khi người dùng không tự đặt); góp ý chữ thường → bài ghi chú.
Gộp bài trùng (cùng công cụ + cùng tham số, hoặc cùng câu), tối đa 30 bài/công cụ (bỏ bài cũ nhất đã tắt trước),
sao lưu sổ trước khi ghi, không bao giờ xoá quá nửa sổ trong 1 lần.
Đo tự động: mỗi lượt có số đo (khung trống, % thấy mặt, độ lệch phách…); 2 lượt liền của cùng công cụ vượt ngưỡng → cảnh báo
ghi vào hoc/canh-bao.json (người điều phối Video Kit đọc file này để báo Sếp).
"""
import json
import os
import re
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

HOC = os.path.dirname(_chung.SO_BAI_HOC)
DANH_GIA = os.path.join(HOC, "danh-gia.jsonl")
CANH_BAO = os.path.join(HOC, "canh-bao.json")
TOI_DA = 30
# số đo tự động coi là "hỏng" (bước Đo không cần người)
NGUONG = {
    "tach_nguoi": lambda d: d.get("khung_trong", 0) > 0.1 * max(1, d.get("n", 1)) or d.get("nhay_mat_na", 0) > 0.03,
    "bam_mat": lambda d: d.get("found", 1) < 0.6,
    "nhip": lambda d: d.get("do_lech_phach", 0) > 0.12,
    "multicam": lambda d: d.get("shots", 2) < 2,
    "man_hinh": lambda d: d.get("keys", 2) < 2,
}


def doc_jsonl(p):
    try:
        return [json.loads(x) for x in open(p, encoding="utf-8") if x.strip()]
    except OSError:
        return []


def doc_so():
    try:
        return json.load(open(_chung.SO_BAI_HOC, encoding="utf-8"))
    except (OSError, ValueError):
        return {"bai": [], "hoc_cuoi": None}


def ghi_so(so, cu):
    os.makedirs(HOC, exist_ok=True)
    if os.path.exists(_chung.SO_BAI_HOC):
        shutil.copy(_chung.SO_BAI_HOC, _chung.SO_BAI_HOC + time.strftime(".bak-%Y%m%d-%H%M%S"))
    if len(cu) >= 4 and len(so["bai"]) < len(cu) / 2:
        raise SystemExit("từ chối: lần ghi này xoá quá nửa sổ bài học")
    tmp = _chung.SO_BAI_HOC + ".tmp"
    json.dump(so, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, _chung.SO_BAI_HOC)


def cham(id_, kq, gop_y):
    luot = doc_jsonl(_chung.NHAT_KY)
    if id_ == "cuoi" and luot:
        id_ = luot[-1]["id"]
    l = next((x for x in luot if x["id"] == id_), None)
    if not l:
        raise SystemExit(f"không thấy lượt {id_} trong nhat-ky.jsonl")
    os.makedirs(HOC, exist_ok=True)
    with open(DANH_GIA, "a", encoding="utf-8") as f:
        f.write(json.dumps({"id": id_, "cong_cu": l["cong_cu"], "kq": kq, "gop_y": gop_y, "luc": time.strftime("%Y-%m-%dT%H:%M:%S"),
                            "da_hoc": False}, ensure_ascii=False) + "\n")
    print(f"đã chấm {id_} ({l['cong_cu']}) = {kq}")


def hoc():
    dg = doc_jsonl(DANH_GIA)
    so = doc_so()
    cu = list(so["bai"])
    moi = 0
    for d in dg:
        if d.get("da_hoc") or d["kq"] != "nham" or not d.get("gop_y"):
            continue
        ts = {m[0].replace("-", "_"): (float(m[1]) if re.fullmatch(r"-?\d+(\.\d+)?", m[1]) else m[1])
              for m in re.findall(r"--([a-z][a-z0-9-]*)\s+(\"[^\"]*\"|\S+)", d["gop_y"])}
        ts = {k: (v.strip('"') if isinstance(v, str) else (int(v) if float(v).is_integer() and k not in ("fps", "tau") else v))
              for k, v in ts.items()}
        trung = next((b for b in so["bai"] if b["cong_cu"] == d["cong_cu"] and
                      ((ts and b.get("tham_so") == ts) or (not ts and b["noi_dung"] == d["gop_y"]))), None)
        if trung:
            trung["so_lan"] = trung.get("so_lan", 1) + 1
            trung["nguon"].append(d["id"])
        else:
            so["bai"].append({"id": f"{d['cong_cu']}-{len([b for b in so['bai'] if b['cong_cu'] == d['cong_cu']]) + 1:02d}",
                              "cong_cu": d["cong_cu"], "noi_dung": d["gop_y"], "tham_so": ts or None,
                              "nguon": [d["id"]], "ngay": time.strftime("%Y-%m-%d"), "bat": True, "so_lan": 1})
            moi += 1
        d["da_hoc"] = True
    # giới hạn mỗi công cụ: bỏ bài đã tắt cũ nhất, rồi bài cũ nhất
    for cc in {b["cong_cu"] for b in so["bai"]}:
        ds = [b for b in so["bai"] if b["cong_cu"] == cc]
        while len(ds) > TOI_DA:
            bo = next((b for b in ds if not b["bat"]), ds[0])
            ds.remove(bo)
            so["bai"].remove(bo)
    so["hoc_cuoi"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    ghi_so(so, cu)
    with open(DANH_GIA, "w", encoding="utf-8") as f:
        for d in dg:
            f.write(json.dumps(d, ensure_ascii=False) + "\n")
    print(f"học xong: {moi} bài mới, sổ có {len(so['bai'])} bài")


def bat_tat(id_, bat):
    so = doc_so()
    cu = list(so["bai"])
    b = next((x for x in so["bai"] if x["id"] == id_), None)
    if not b:
        raise SystemExit(f"không có bài {id_}")
    b["bat"] = bat
    ghi_so(so, cu)
    print(f"bài {id_}: {'bật' if bat else 'tắt'}")


def kiem_canh_bao(luot):
    cb = []
    for cc, hong in NGUONG.items():
        ds = [x for x in luot if x["cong_cu"] == cc][-2:]
        if len(ds) == 2 and all(hong(x.get("do", {})) for x in ds):
            cb.append({"cong_cu": cc, "luot": [x["id"] for x in ds], "do": [x.get("do") for x in ds],
                       "luc": time.strftime("%Y-%m-%dT%H:%M:%S"), "noi_dung": f"{cc}: 2 lượt liền số đo xấu — cần xem"})
    os.makedirs(HOC, exist_ok=True)
    json.dump(cb, open(CANH_BAO, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return cb


def tinh_trang():
    luot = doc_jsonl(_chung.NHAT_KY)
    so = doc_so()
    dg = doc_jsonl(DANH_GIA)
    print(f"lượt đã chạy: {len(luot)}   đã chấm: {len(dg)}   bài học: {len(so['bai'])} "
          f"(bật {sum(b['bat'] for b in so['bai'])})   học cuối: {so.get('hoc_cuoi') or 'chưa'}")
    for x in luot[-8:]:
        print(f"  {x['id']} {x['cong_cu']:<15} {x.get('giay', '?')}s  áp {len(x.get('bai_da_ap', []))} bài  đo {json.dumps(x.get('do', {}), ensure_ascii=False)[:110]}")
    for c in kiem_canh_bao(luot):
        print("⚠️ ", c["noi_dung"], c["luot"])


def main(a):
    if not a or a[0] in ("-h", "--help"):
        print(__doc__)
    elif a[0] == "hoc":
        hoc()
    elif a[0] == "so":
        for b in doc_so()["bai"]:
            print(f"{'●' if b['bat'] else '○'} {b['id']:<16} x{b.get('so_lan', 1)} {b['ngay']}  {b['noi_dung']}  {b.get('tham_so') or ''}")
    elif a[0] in ("tat", "bat") and len(a) > 1:
        bat_tat(a[1], a[0] == "bat")
    elif a[0] == "tinh-trang":
        tinh_trang()
    elif len(a) >= 2 and a[1] in ("dung", "nham"):
        cham(a[0], a[1], " ".join(a[2:]))
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
