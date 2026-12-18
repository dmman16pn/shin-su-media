#!/bin/bash
# Cài môi trường làm đẹp nhân vật (idempotent). Chạy từ bất kỳ đâu.
set -euo pipefail
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -q -r requirements.txt
mkdir -p models
[ -s models/face_landmarker.task ] || curl -fsSL -o models/face_landmarker.task https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
[ -s models/face_recognition_sface_2021dec.onnx ] || curl -fsSL -o models/face_recognition_sface_2021dec.onnx https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx
echo "OK cài đặt làm đẹp"
