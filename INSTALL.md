# Cài đặt trên macOS

Đã thử trên Apple Silicon. Dùng tài khoản macOS thông thường có [Codex đã đăng nhập](https://developers.openai.com/codex/auth/), Git và [Homebrew](https://brew.sh/). Nếu máy yêu cầu thiết lập công cụ dòng lệnh của Apple hay cấp quyền cài phần mềm, chủ máy cần xác nhận. Chừa đủ dung lượng cho các công cụ, mô hình và thành phẩm. Trước khi xử lý video, app kiểm tra còn hơn 6 GiB trống.

## Cài lần đầu

Clone bằng HTTPS để sau này cập nhật được. Trong thư mục mã nguồn mới, chạy `bash scripts/install.sh`. Không chạy bằng `sudo`. Script kiểm tra Node.js (từ 22.12), npm và PostgreSQL 16, cài phần thiếu qua Homebrew, dùng `npm ci`, dựng giao diện và khởi tạo kho riêng. Sau khi mở ứng dụng, script cài [công cụ video](VIDEO.md) rồi kiểm tra lại. Cài lần đầu cần Internet. Nếu chưa cần video, dùng `bash scripts/local.sh setup`.

Cửa sổ đầu tiên cho phép tạo quản trị viên. Nhập tên, số điện thoại 10 chữ số bắt đầu bằng 0 và mật khẩu riêng từ 10 đến 128 ký tự. Chỉ bản cài trống mới cấp mã thiết lập. Mã được chuyển qua phần sau dấu # của URL và hết hiệu lực khi tạo xong tài khoản. Không gửi đường dẫn này cho người khác. Nếu không thấy biểu mẫu, chạy lại lệnh `start` dưới đây ngay trên máy cài.

## Các lệnh dùng trong thư mục mã nguồn

| Lệnh | Công dụng |
| --- | --- |
| `bash scripts/local.sh start` | Mở lại ứng dụng. Dùng sau khi khởi động lại Mac. |
| `bash scripts/local.sh doctor` | Kiểm tra PostgreSQL, phiên Codex, danh sách model, bộ video, giọng riêng, rclone và sức khỏe máy chủ. |
| `bash scripts/local.sh video` | Cài bổ sung hoặc kiểm tra lại công cụ dựng, giọng, Drive và mã SHA-256 của tài nguyên. |
| `bash scripts/local.sh stop` | Tắt máy chủ và PostgreSQL của bản cài này. Chờ tác vụ đang chạy hoàn thành trước. |
| `bash scripts/local.sh update` | Cập nhật nhánh main từ kho gốc, chỉ tiến về trước, không xóa chỉnh sửa cục bộ. |
| `bash scripts/local.sh uninstall` | Dừng ứng dụng, gỡ node_modules và dist do bản cài tạo. Giữ mã nguồn, công cụ dùng chung và dữ liệu để cài lại. |

Không có lịch chạy tự động. Bản này chỉ lắng nghe trên `127.0.0.1`. Giữ mặc định này khi dùng cá nhân. Xem [kết nối bên ngoài](INTEGRATIONS.md).

## Cấu hình khi cần

- `SSM_DATA_DIR` mặc định là `~/Library/Application Support/Shin Su Media Local`. Nếu đổi, chọn đường dẫn tuyệt đối ngắn tới thư mục mới, riêng tư và nằm ngoài repo. Giữ nguyên lựa chọn cho mọi lệnh quản lý. Dùng một thư mục mã nguồn riêng cho mỗi bản cài.
- `SSM_PORT` mặc định 4511. Ví dụ khi cổng bận, chạy `SSM_PORT=4812 bash scripts/install.sh`. Cổng được lưu sau khi khởi động. Không dừng tiến trình khác để lấy cổng.
- `SSM_CODEX_BIN` và `SSM_PG_BIN` lần lượt trỏ tới tệp thực thi Codex và thư mục bin của PostgreSQL 16 nếu công cụ được cài ở chỗ khác. `SSM_NO_OPEN=1` dành cho kiểm thử không mở trình duyệt.
- Nếu Codex chưa đăng nhập, dùng `codex login` bằng đúng người dùng macOS. Nếu có nhiều bản CLI, kiểm tra đúng đường dẫn bằng `SSM_CODEX_BIN`. Không sao chép tài khoản từ máy khác.

## Sao lưu và cập nhật

PostgreSQL dùng socket riêng trong `pg/` và không mở cổng TCP. Thư mục `studio/outputs` giữ MP4 và ảnh xem trước. Dừng app rồi sao lưu cả thư mục dữ liệu riêng vào nơi được bảo vệ để giữ đủ tài khoản, lịch sử và video. Không đưa bản sao lên Git. Không thay thế dữ liệu đang mở.

Khi có mã mới, lệnh `update` kiểm tra nhánh, thay đổi cục bộ và nguồn Git, dừng app lúc rảnh, tạo và kiểm tra danh mục bản sao PostgreSQL `before-*.dump` trước khi cập nhật mã. Bản dump chỉ chứa cơ sở dữ liệu. Nếu quá trình cài thư viện hoặc dựng giao diện bị ngắt, khắc phục lỗi rồi chạy lại `bash scripts/local.sh setup` và `bash scripts/local.sh doctor`. Nếu tải ZIP, hãy dùng Git clone vào thư mục sạch sau khi dừng bản cũ, rồi trỏ lại đúng dữ liệu khi cài. Không chạy hai bản trên cùng một thư mục dữ liệu.

## Xử lý lỗi

Kiểm tra `server.log`, `postgres.log` và `install-runs.json` ngay trong thư mục dữ liệu riêng. Nhật ký cài đặt lưu mã lượt, thời điểm, lệnh, cổng, các bước kiểm tra và kết quả. Các lượt trước khi có admin được chuyển vào bảng `audit` khi chạy lệnh kiểm tra tiếp theo sau khi tạo admin. Khi một bước đã biết bị lỗi, hệ thống lưu hướng dẫn tương ứng trong **Sổ bài học** của admin. Có thể sửa hoặc tắt trong ứng dụng. Lần kiểm tra sau hiển thị các bài đang bật đúng bước, không chạy văn bản bài học như lệnh. Hai lỗi liên tiếp sẽ cảnh báo admin.

Nếu chỉ thiếu công cụ video, chat vẫn hoạt động. Chạy `bash scripts/local.sh video` rồi `bash scripts/local.sh doctor`. Không chạy các lệnh dành cho hệ thống nội bộ để sửa bản cá nhân.

## Nâng cấp từ bản 5.2

Sau khi cập nhật, chạy thêm `bash scripts/local.sh video` rồi `bash scripts/local.sh doctor` để bổ sung mô hình giọng và rclone. [Hướng dẫn tạo giọng và liên kết Drive](INTEGRATIONS.md).
