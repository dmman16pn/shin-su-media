# Tích hợp trong bản cài trên máy cá nhân

Bản cài riêng chạy với `SSM_LOCAL=1`. Mỗi máy có kho phong cách, video, bài học và tài khoản riêng. Các tài khoản đăng nhập trên cùng máy chủ dùng chung kho dựng video. Người tạo và quản trị viên có quyền quản lý tài nguyên. Trò chuyện và tệp gửi trong trò chuyện thuộc về từng tài khoản.

## Chọn video

Sau khi cài đủ [công cụ xử lý video](VIDEO.md), vào **Dựng video** để tải tệp, chọn thành phẩm có sẵn hoặc dán liên kết HTTPS trực tiếp. Với Google Drive, dùng liên kết của **một tệp video** được phép tải bằng liên kết. Nếu tệp cần đăng nhập, hãy tải về máy rồi chọn **Tải tệp lên**. Chỉ dùng nội dung bạn được phép xử lý.

## Tạo giọng riêng

1. Trong **Dựng video → Tạo voice → Clone giọng**, nhập tên và chọn bản thu rõ lời một người, tốt nhất 10–30 giây tiếng Việt, không nhạc nền. Hỗ trợ MP3, WAV, M4A, AAC, FLAC, OGG, Opus, AIFF, WMA, AMR, CAF và nhiều định dạng FFmpeg đọc được. Tệp bị khóa, danh sách phát hoặc codec không hỗ trợ sẽ không dùng được.
2. Xác nhận quyền sử dụng và chọn **Phân tích và tạo giọng**. Máy chọn khoảng 3–10 giây trong 5 phút đầu, nhận dạng lời bằng Whisper và tạo hồ sơ từ mẫu. Đây là phương pháp dùng giọng tham chiếu, không huấn luyện lại toàn bộ mô hình. Độ giống phụ thuộc bản thu.
3. Chọn giọng, dán kịch bản và nghe WAV. Đối chiếu lời giúp phát hiện từ sai, không đo độ giống người nói. Chủ giọng có thể góp ý theo mẫu `Shin Su => Sin Su`. Lần sau chỉ áp dụng cho giọng đó khi có cụm gốc. Xem, sửa hoặc tắt trong **Sổ bài học**.

Chỉ tài khoản tạo được dùng hồ sơ để sinh lời mới. Mẫu tải lên được dọn sau khi phân tích. Hồ sơ vẫn chứa dữ liệu giọng nhạy cảm, hãy bảo vệ thư mục dữ liệu máy chủ. Kịch bản và WAV thành phẩm thuộc kho chung, vẫn còn sau khi xóa hồ sơ.

## Liên kết Google Drive

1. Mở **Dựng video → Drive → Liên kết Drive** trong trình duyệt trên **chính máy Mac đang chạy máy chủ**. Đăng nhập Google và cấp quyền đọc cho [rclone](https://rclone.org/drive/). Trình duyệt trả kết quả về cổng 53682 trên máy đó. Chỉ mở một phiên cấp quyền mỗi lần. Không cần nhập mật khẩu Google vào Shin Su Media.
2. Khi hiện **Đã liên kết Drive**, bấm **Thêm thư mục**. Dán liên kết thư mục Google Drive, mỗi dòng một liên kết. Tên và ghi chú là tùy chọn. Bấm **Thêm và tự quét**. Tài khoản Google cần đọc và tải được video trong thư mục đó.
3. Máy quét ngay và kiểm tra lại khoảng 3 phút một lần khi app chạy. Máy đọc cả thư mục con, bỏ qua lối tắt và tệp trùng, xử lý video đến 2 GB và 60 phút mỗi tệp. Máy phát hiện đổi cảnh, chia đoạn dài khoảng 6 giây, tạo ảnh xem trước, đo độ nét, nhận diện chữ và lập chỉ mục theo tên, thư mục, ghi chú và chữ đọc được. Nhận diện giá và chủ đề có thể sai. Video lỗi hai lần được tạm bỏ qua. Có thể thử lại hoặc tắt bài trong sổ.
4. Chọn **Dựng từ kho**, chọn DNA, dùng bản đọc đã lưu, tạo lời mới, tải âm thanh hoặc chọn tiếng gốc của video. Lọc theo nguồn, từ khóa, nhóm hoặc chọn cảnh cụ thể. Cần đủ cảnh để phủ hết đường tiếng.

Quyền Google chỉ đọc áp dụng cho Drive của tài khoản đã chọn. App chỉ quét các thư mục được thêm. Thông tin kết nối lưu riêng theo tài khoản trên máy chủ. Các cảnh cắt được lưu trên máy chủ, dùng chung trong kho và có thể được gửi cho Codex khi dựng. Chỉ người thêm hoặc quản trị viên quản lý nguồn. Gỡ nguồn hoặc ngắt liên kết dừng theo dõi, giữ các cảnh đã cắt và không xóa video trên Google. Có thể thu hồi quyền rclone trong tài khoản Google.

## Các kết nối riêng

- **Dự án kênh** thuộc hệ thống sản xuất nội bộ. Mục **Thành phẩm** chỉ đọc kho đang cài.
- **Lưu trên iPhone** dùng bảng chia sẻ khi trình duyệt hỗ trợ. Chọn **Lưu video** để thêm vào Ảnh. Máy chủ chỉ nghe trên địa chỉ nội bộ của máy tính nên điện thoại không truy cập trực tiếp được khi cài mặc định. Việc mở truy cập di động qua HTTPS cần cấu hình riêng. Không cài Phím tắt đã ký của hệ thống nội bộ trên máy của bạn.

Giữ nguyên chế độ cài riêng. Đổi biến môi trường để mở giao diện nội bộ sẽ không cài thêm các dịch vụ này.
