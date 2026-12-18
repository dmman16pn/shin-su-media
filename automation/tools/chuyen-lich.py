#!/usr/bin/python3
"""Chuyển đúng hai lịch sản xuất sang Shin Su Media. Chạy một lần, không cài dịch vụ."""
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from subprocess import run, TimeoutExpired
import json, os, sys

HOME = Path.home()
MEDIA = HOME / "apps/shin-su-media/automation"
OLD = HOME / "Videos/video-kit"
BACKUP = HOME / "apps/backups/shinsu-media-cutover-20261217"
CRON = "/usr/bin/crontab"
TASKS = {"day-drive": "*/10 * * * *", "don-du-an": "15 * * * *"}
FILES = {Path("tools", k + ".mjs") for k in TASKS} | {Path("logs", k + ".cron.log") for k in TASKS}
def require(test, why):
    if not test:
        raise RuntimeError(why)

def read_cron():
    proc = run([CRON, "-l"], capture_output=True, timeout=15)
    require(proc.returncode == 0, "Không đọc được lịch hiện tại.")
    return proc.stdout

def plan(raw):
    lines = raw.decode().splitlines(keepends=True)
    for name, when in TASKS.items():
        ids = [i for i, s in enumerate(lines) if not s.lstrip().startswith("#") and "tools/" + name + ".mjs" in s]
        require(len(ids) == 1, "Số lịch không khớp cho " + name)
        i = ids[0]
        s = lines[i]
        require(s.startswith(when + " cd ") and s.rstrip().endswith(" tools/" + name + ".mjs >> logs/" + name + ".cron.log 2>&1"), "Lịch đã đổi, cần kiểm tra " + name)
        orig = when + " cd " + str(OLD) + " && "
        dest = when + " cd " + str(MEDIA) + " && "
        if s.startswith(orig):
            lines[i] = dest + s[len(orig):]
        require(lines[i].startswith(dest), "Thư mục lịch không khớp.")
    lines = [s.replace("# Video Kit:", "# Shin Su Media:", 1) if s.startswith("# Video Kit: mỗi dự án chỉ giữ trên máy ") else s for s in lines]
    updated = "".join(lines)
    require(str(OLD) not in updated, "Phát hiện lịch khác còn sử dụng đường dẫn cũ.")
    return updated.encode()

def check_files():
    require(OLD.parent.resolve() == OLD.parent and MEDIA.resolve(strict=True) == MEDIA and not OLD.is_symlink(), "Cần kiểm tra thư mục nguồn hoặc đích.")
    for rel in FILES:
        target = MEDIA / rel
        require(target.is_file() and target.resolve(strict=True) == target, "Thiếu tệp trong Shin Su Media.")
    if not OLD.exists():
        return
    require(OLD.is_dir() and {p.name for p in OLD.iterdir()} <= {"tools", "logs"}, "Còn dữ liệu khác. Giữ lại để kiểm tra.")
    for group in ("tools", "logs"):
        folder = OLD / group
        require(not folder.is_symlink(), "Thư mục con là liên kết lạ.")
        if folder.exists():
            for p in folder.iterdir():
                rel = p.relative_to(OLD)
                require(rel in FILES and p.is_symlink() and p.resolve(strict=True) == MEDIA / rel, "Không xóa liên kết hoặc dữ liệu ngoài danh sách.")

def migrate(apply):
    before = read_cron()
    target = plan(before)
    check_files()
    require(OLD.exists() or before == target, "Thư mục cũ không còn nhưng lịch chưa chuyển.")
    print("Đã kiểm đúng lịch Drive mỗi 10 phút và lịch dọn vào phút 15 mỗi giờ.", flush=True)
    if not apply:
        print("Kiểm tra xong, chưa ghi lịch hoặc gỡ liên kết.")
        return
    now = datetime.now(timezone.utc)
    folder = BACKUP / "retirement" / ("cron-" + now.strftime("%Y%m%dT%H%M%S%fZ"))
    folder.mkdir(parents=True, mode=0o700)
    info = dict(id=folder.name, at=now.isoformat(), before=sha256(before).hexdigest(), target=sha256(target).hexdigest(),
                rules=["HANDOFF-001", "HANDOFF-002", "HANDOFF-003", "HANDOFF-010"], removed=[])
    (folder / "before").write_bytes(before)
    try:
        if before != target:
            require(read_cron() == before, "Lịch vừa thay đổi, chưa ghi.")
            print("Nếu macOS hỏi, hãy cho phép đổi lịch. Không cần quyền toàn bộ ổ đĩa.", flush=True)
            proc = run([CRON, "-"], input=target, capture_output=True, timeout=120)
            require(proc.returncode == 0, "macOS chưa cho phép cập nhật lịch.")
        require(read_cron() == target, "Chưa xác nhận được lịch mới, giữ liên kết.")
        check_files()
        for rel in sorted(FILES):
            link = OLD / rel
            if link.is_symlink():
                require(link.resolve(strict=True) == MEDIA / rel, "Liên kết vừa thay đổi.")
                link.unlink()
                info["removed"].append(str(rel))
        for d in (OLD/"tools", OLD/"logs", OLD):
            if d.is_dir():
                d.rmdir()
        require(not OLD.exists() and read_cron() == target, "Cần kiểm tra lại kết quả.")
        info["result"] = "verified"
        print("Đã chuyển 2 lịch sang Shin Su Media, giữ nguyên giờ chạy. Thư mục Video Kit đã gỡ.")
    except Exception as e:
        info["result"] = type(e).__name__
        raise
    finally:
        (folder / "report.json").write_text(json.dumps(info,ensure_ascii=False,indent=2)+"\n")

if __name__ == "__main__":
    os.umask(0o077)
    try:
        require(sys.argv[1:] in (["--kiem"],["--chuyen"]), "Hãy dùng --kiem hoặc --chuyen.")
        migrate(sys.argv[1:] == ["--chuyen"])
    except TimeoutExpired:
        sys.exit("macOS chưa phản hồi, chưa gỡ liên kết khi chưa xác nhận lịch mới.")
    except (OSError,RuntimeError) as error:
        sys.exit(str(error))
