# Cài bộ dựng video cho máy Mac

Sau khi khởi tạo Shin Su Media theo [hướng dẫn cài đặt](INSTALL.md), chạy trong thư mục mã nguồn bằng chính tài khoản macOS đã đăng nhập Codex.

```sh
npm run video
npm run doctor
```

Nếu đã chọn thư mục dữ liệu riêng hoặc cổng khác, giữ nguyên các biến môi trường đó cho mọi lệnh quản lý. Có thể cài lại bằng cùng lệnh nếu quá trình tải bị gián đoạn. Nên chờ tác vụ đang dựng kết thúc trước khi cập nhật.

## Bộ cài tải những gì?

- Homebrew cài các công cụ còn thiếu gồm FFmpeg, FFprobe, [whisper.cpp](https://formulae.brew.sh/formula/whisper.cpp), yt-dlp, uv, Tesseract và rclone.
- Trong `SSM_DATA_DIR/film-tools/venv`, uv tạo môi trường Python 3.12 với NumPy, OpenCV, Pillow và MediaPipe. Các phiên bản trực tiếp được cố định trong [setup-video.sh](scripts/setup-video.sh).
- Trong `film-tools/models` và `film-tools/fonts`, bộ cài kiểm tra SHA-256 cho [Whisper large-v3-turbo q5_0](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3-turbo-q5_0.bin), [Silero VAD](https://huggingface.co/ggml-org/whisper-vad), [Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) và [Be Vietnam Pro](https://github.com/google/fonts/tree/main/ofl/bevietnampro) cùng giấy phép OFL.
- [Bộ cài giọng](scripts/setup-voice.sh) tạo môi trường Python riêng tại `clone-tools/venv`, cài OmniVoice, tải [KhanhTTS-OmniVoice](https://huggingface.co/kjanh/KhanhTTS-OmniVoice) vào bộ nhớ đệm Hugging Face của tài khoản macOS và kiểm tra SHA-256 của hai tệp trọng số. Cần thêm vài GB cho mô hình, thư viện và bộ nhớ đệm. Khi tạo giọng, mô hình chạy cục bộ. Không đưa thư mục dữ liệu hoặc bộ nhớ đệm lên Git.
- Riêng tệp Whisper khoảng 574 MB. Cần thêm dung lượng cho thư viện, dữ liệu tạm và video xuất. Ứng dụng yêu cầu trên 6 GiB trống để bắt đầu xử lý. Bộ cài đã được thử trên Mac Apple Silicon.

## Model và quyền truy cập

Ứng dụng hỏi Codex trên máy chủ về các model hỗ trợ hình ảnh. Ưu tiên model mặc định và mức suy luận đề xuất. Nếu model mặc định chỉ nhận văn bản, ứng dụng chọn model đọc hình đầu tiên khả dụng. Phần dựng hiển thị cấu hình này riêng với phần chat. Mỗi lượt giữ nguyên model và mức đã chọn khi cần sửa bản xuất. Nếu Codex báo đổi model, ứng dụng dừng lượt.

Có thể đặt `SSM_VIDEO_MODEL` và `SSM_VIDEO_EFFORT` khi khởi động máy chủ với đúng mã model và mức tài khoản hỗ trợ. Bỏ cả hai biến để dùng gợi ý của Codex. Dùng `SSM_CODEX_BIN` cho đường dẫn tuyệt đối tới CLI khác khi cần. Sau khi sửa các biến, chạy `npm run stop` rồi `npm start`.

Các tệp lưu trên máy chủ của người cài. Codex có thể nhận khung hình, âm thanh, lời chép, yêu cầu và nội dung phục vụ dựng qua tài khoản của máy chủ. Chỉ gửi dữ liệu được phép xử lý. Công cụ dựng được giới hạn ghi trong thư mục làm việc riêng và tắt mạng của lệnh dựng. Trình tải video sử dụng mạng khi người dùng nhập liên kết công khai.

## Thử sau khi cài

Mở **Dựng video**, học DNA từ một video mẫu ngắn của bạn, rồi chọn DNA và tải lên một video khác để dựng. Kiểm tra trong **Thành phẩm** cả hình, tiếng và thông tin lượt dựng. Thao tác này dùng hạn mức Codex. Có thể dùng liên kết Drive công khai tới từng tệp hoặc tải trực tiếp. Xem [các tích hợp](INTEGRATIONS.md) để biết giới hạn của bản cài riêng.
