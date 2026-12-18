#!/bin/bash
# Chạy thử cả 7 công cụ trên media mẫu → test-out/ (file mới của Video Kit). Dùng: bash test/chay-het.sh
set -e
cd "$(dirname "$0")/.."
P=.venv/bin/python
K=$(cd ../.. && pwd)
V=$K/vendor/ai-video-studio
FAM=$(ls -d $K/projects/family-mf-*/main.mp4 | head -1)
mkdir -p test-out
t() { local s=$(date +%s); "$@"; echo "   ⏱ $(( $(date +%s) - s ))s"; }
echo "1 sticker";        t $P sticker.py $V/sample/video-goc.mov test-out/sticker-goc.png --t 5 --emoji
echo "2 tach_nguoi";     t $P tach_nguoi.py "$FAM" test-out/tach-fam --from 2 --to 12
echo "3 man_hinh";       ffmpeg -v error -y -framerate 30 -i $V/examples/media/sc_demo/%05d.jpg -c:v libx264 -pix_fmt yuv420p test-out/sc_demo.mp4
                         t $P man_hinh.py test-out/sc_demo.mp4 test-out/man-hinh.json
echo "4 multicam";       ffmpeg -v error -y -i $V/sample/video-goc.mov -t 30 -vn -ac 1 -ar 16000 test-out/goc.wav
                         ffmpeg -v error -y -i test-out/goc.wav -af "volume='if(lt(mod(t,10),5),1,0.12)':eval=frame" test-out/cam1.wav
                         ffmpeg -v error -y -i test-out/goc.wav -af "volume='if(lt(mod(t,10),5),0.12,1)':eval=frame" test-out/cam2.wav
                         t $P multicam.py test-out/cam1.wav test-out/cam2.wav test-out/multicam.json
echo "5 lam_sach_giong"; t $P test/so_sanh_giong.py   # độ rõ lời (8 phút): $P test/cham_ro_loi.py
echo "6 nhip";           t $P nhip.py --test
echo "7 bam_mat";        t $P bam_mat.py $V/sample/video-goc.mov test-out/bam-mat-goc.json
$P danh_gia.py tinh-trang
