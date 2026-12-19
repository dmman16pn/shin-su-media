"""One managed narration per process: do not share Torch state or seeds."""
import fcntl
import json
from pathlib import Path
import sys

# The working directory is the trusted, fixed installation, never an upload.
sys.path.insert(0, str(Path.cwd()))
import app

app.THU_MUC_XUAT = Path(sys.argv[1])
# The renderer keeps a shared pronunciation book. Serialize only finalization
# (WAV + journal + counters), not synthesis or speech recognition.
export = app._xuat

def finish(*args, **kwargs):
    with open(app.FILE_NHAT_KY, 'a', encoding='utf8') as journal:
        fcntl.flock(journal, fcntl.LOCK_EX)
        return export(*args, **kwargs)

app._xuat = finish
_, _, spoken, code = app.tao_loi_thoai(*json.load(sys.stdin))
print(json.dumps([spoken, code], ensure_ascii=True), flush=True)
