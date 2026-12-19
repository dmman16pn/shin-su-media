#!/bin/bash
set -euo pipefail
umask 077
root="${SSM_DATA_DIR:-$HOME/Library/Application Support/Shin Su Media Local}/clone-tools"
[[ "$root" == /* && ! -L "$root" && ! -L "$root/venv" && ! -L "$root/model.path" ]] || exit 1
if [[ "${1:-}" != --check ]]; then
 mkdir -p "$root"
 if ! command -v uv >/dev/null; then brew install uv; fi
 if ! command -v rclone >/dev/null; then brew install rclone; fi
 [[ -x "$root/venv/bin/python" ]] || uv venv --python 3.12 "$root/venv"
 uv pip install --python "$root/venv/bin/python" 'omnivoice==0.2.1' 'torch==2.8.0' 'torchaudio==2.8.0' 'transformers==5.3.0' 'soundfile==0.13.1' 'num2words==0.5.14'
fi
command -v rclone >/dev/null
"$root/venv/bin/python" -IB - "$root" "${1:-}" <<'PY'
from huggingface_hub import snapshot_download
from pathlib import Path
import hashlib,sys,omnivoice,soundfile,torch,num2words
root=Path(sys.argv[1])
rev='20d056b8ea5d8d578b4cbaf1f703012fa3798a84'
if sys.argv[2]!='--check':
    args=dict(repo_id='kjanh/KhanhTTS-OmniVoice',revision=rev,allow_patterns=['model.safetensors','*.json','*.jinja','audio_tokenizer/*','README.md'],token=False)
    required=['model.safetensors','audio_tokenizer/model.safetensors','audio_tokenizer/config.json','audio_tokenizer/preprocessor_config.json','tokenizer.json','config.json','tokenizer_config.json']
    try:
        path=Path(snapshot_download(local_files_only=True,**args))
        if not all((path/f).is_file() for f in required):raise FileNotFoundError
    except Exception:
        path=Path(snapshot_download(**args))
    (root/'model.path').write_text(str(path))
path=Path((root/'model.path').read_text())
if path.name!=rev or not all((path/f).is_file() for f in ['model.safetensors','audio_tokenizer/model.safetensors','tokenizer.json','config.json']):sys.exit('Thiếu mô hình giọng. Chạy lại bộ cài giọng.')
for name,expected in [('model.safetensors','73885bb9e9fb33d9925ce551ca63d0c95eb8dd67f0f84f26a57e97ac46bcb820'),('audio_tokenizer/model.safetensors','fe7c5e8785e0a05833e1bfc3e002ec7f55af21e306b2e7154a448c1f54ccfb0d')]:
    with (path/name).open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=expected:sys.exit('Mô hình giọng bị hỏng. Kiểm tra bộ nhớ đệm Hugging Face.')
print('Đã kiểm tra mô hình giọng tiếng Việt và rclone.')
PY
