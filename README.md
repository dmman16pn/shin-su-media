# Shin Su Media 5.3

Chat với Codex, học phong cách từ video mẫu và dựng MP4 ngay trên máy Mac của bạn. Muốn dựng nhiều video cùng kiểu, hãy lưu **DNA phong cách** một lần rồi chọn lại ở những lượt sau.

## Tên ứng dụng đã khóa

Tên hiển thị cố định là **Shin Su Media** trên web và khi cài lên màn hình chính. Áp dụng cho cả quản trị viên. AI và người đóng góp không được đổi tên ứng dụng hay bỏ kiểm tra tên. Tên tệp, giọng đọc, phong cách và dự án vẫn do người dùng đặt.

Kiểm tra mã nguồn bằng `npm run check:brand`. Lệnh `npm run build` kiểm tra trước và sau khi dựng. Máy chủ từ chối khởi động bản sai tên hoặc tệp giao diện đã bị sửa sau khi dựng. Khi cập nhật thủ công, hãy dựng lại giao diện trước khi mở máy chủ.

## Cài bằng một câu lệnh trong Codex

Mở Codex có quyền làm việc trên máy Mac, dán đoạn sau và cho phép cài các thành phần còn thiếu khi được hỏi.

> Hãy cài Shin Su Media từ https://github.com/dmman16pn/shin-su-media trên máy Mac này. Đọc AGENTS.md và INSTALL.md, dùng tài khoản Codex hiện tại, cài đầy đủ bộ dựng video, mô hình giọng tiếng Việt và kết nối Drive, kiểm tra bằng doctor rồi mở ứng dụng cho tôi tự tạo quản trị viên. Giữ nguyên dữ liệu nếu máy đã cài.

Nếu tự dùng Terminal, chạy trong thư mục bạn muốn đặt mã nguồn.

```sh
git clone https://github.com/dmman16pn/shin-su-media.git
cd shin-su-media
bash scripts/install.sh
```

Cần macOS, Git, [Homebrew](https://brew.sh/) và [Codex đã đăng nhập](https://developers.openai.com/codex/auth/). Đã thử trên Mac Apple Silicon. Chưa có bộ cài cho Windows hoặc Linux.

**Lần đầu**, nhập tên, số điện thoại và mật khẩu quản trị trong cửa sổ ứng dụng vừa mở. Đây là tài khoản riêng của bản cài này. Không gửi mật khẩu hoặc đường dẫn thiết lập cho người khác. Nếu đóng nhầm tab, chạy `bash scripts/local.sh start` để mở lại. Địa chỉ mặc định là `http://127.0.0.1:4511`.

## Bắt đầu sử dụng

- **Chat** cho phép chọn model và mức suy luận được tài khoản hỗ trợ. Mỗi tài khoản Shin Su Media có lịch sử và tệp chat riêng.
- **Dựng video** nhận video gốc cùng video mẫu hoặc DNA đã lưu. Có thể tùy chỉnh làm đẹp, dùng prompt riêng, theo dõi tiến độ, đánh giá và tải thành phẩm.
- **Phong cách** cho xem lại video mẫu hoặc mở liên kết gốc. Người tạo hoặc quản trị viên có thể bổ sung mẫu cũ nếu còn giữ bản gốc.
- **Tạo voice → Clone giọng** phân tích bản ghi được phép sử dụng và lưu hồ sơ riêng trên máy chủ. Dán kịch bản, nghe thử, đối chiếu lời đọc, góp ý phát âm và dùng WAV để dựng.
- **Drive → Liên kết Drive** mở trang cấp quyền Google trên máy Mac chạy app. Thêm liên kết thư mục để quét cả thư mục con, cắt cảnh, lập kho chung và tìm cảnh cho giọng đọc hoặc tiếng gốc.
- **Quản lý nhân viên** dành cho quản trị viên. Tài khoản trên cùng máy chủ dùng chung kho dựng, nhưng chỉ người tạo và quản trị viên được quản lý tài nguyên của lượt đó.
- **Sổ bài học** lưu góp ý và hướng dẫn xử lý lỗi. Có thể xem, chỉnh hoặc tắt bài. Góp ý video áp dụng theo mẫu, tách riêng với chat.

## Làm nhiều việc cùng lúc

Khi máy chủ nhận xong tệp, vào **Thành phẩm** và chọn **Dựng thêm video** hoặc **Học thêm mẫu**. Ở mục **Tạo voice**, gửi tiếp kịch bản khi bản trước vẫn đang chạy. Mỗi lượt có trạng thái riêng. Dừng một lượt không dừng những lượt khác. Nếu giọng được tạo trong quá trình dựng, hãy dừng ở video tương ứng.

- Máy có từ 16 GB RAM và 6 CPU logic chạy tối đa hai lượt cho mỗi nhóm gồm dựng video, học mẫu, xử lý giọng và quét thư mục Drive. Máy nhỏ hơn chạy một lượt mỗi nhóm. Mỗi nhóm có hàng chờ riêng dùng chung cho cả máy.
- Mỗi tài khoản có thể gửi tới 12 lượt dựng và học mẫu cộng lại, cùng 12 lượt tạo giọng độc lập đang chạy hoặc chờ. Mỗi hàng video và giọng nhận tối đa 24 lượt cho cả máy. Giới hạn theo giờ vẫn áp dụng. Giọng được tạo trong lượt dựng dùng chung tài nguyên xử lý giọng.
- Trong **Thành phẩm → Thời gian xử lý**, xem thời gian chờ và bật hoặc tắt việc dùng số đo để dự báo. Hệ thống ưu tiên các lượt tương tự có cùng mức chạy song song. Hàng chờ chỉ tồn tại khi máy chủ đang chạy. Nếu máy chủ khởi động lại, cần gửi lại các lượt bị dừng.
- Chat nhận tối đa 4 lượt trên các cuộc trò chuyện khác nhau cho cả máy. Mỗi cuộc trò chuyện xử lý từng tin theo thứ tự.

## Dữ liệu và AI

Máy cài tự chạy máy chủ web và PostgreSQL riêng. Tài khoản, lịch sử, video và bài học bắt đầu trống. Không cần tài khoản Shin Su của nhà phát triển. Các lượt gọi Codex của một bản cài dùng phiên Codex của người chạy máy chủ và cùng tiêu thụ hạn mức của phiên đó. Khi thực hiện tác vụ, Codex có thể nhận nội dung yêu cầu, tệp, hình ảnh hoặc âm thanh cần phân tích. Hãy dùng dữ liệu bạn có quyền xử lý.

Mô hình giọng tải tự động khi cài bản đầy đủ. Giọng Kim Mỹ, dữ liệu huấn luyện, tài khoản Drive nội bộ, các kênh tự động và Phím tắt iPhone nội bộ không được kết nối trong bản cài cá nhân. Có thể tải lên video trên máy hoặc dùng đường dẫn video được phép truy cập.

[Cài đặt, mở lại, cập nhật và gỡ](INSTALL.md) · [Bộ dựng video](VIDEO.md) · [Tạo giọng và kết nối Drive](INTEGRATIONS.md)
