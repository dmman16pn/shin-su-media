# Tích hợp trong bản cài trên máy cá nhân

Bản cài riêng chạy với `SSM_LOCAL=1`. Mỗi máy có kho phong cách, video, bài học và tài khoản riêng. Các tài khoản đăng nhập trên cùng máy chủ dùng chung kho dựng video. Người tạo và quản trị viên có quyền quản lý tài nguyên. Trò chuyện và tệp gửi trong trò chuyện thuộc về từng tài khoản.

## Chọn video

Sau khi cài đủ [công cụ xử lý video](VIDEO.md), vào **Dựng video** để tải tệp, chọn thành phẩm có sẵn hoặc dán liên kết HTTPS trực tiếp. Với Google Drive, dùng liên kết của **một tệp video** được phép tải bằng liên kết. Nếu tệp cần đăng nhập, hãy tải về máy rồi chọn **Tải tệp lên**. Chỉ dùng nội dung bạn được phép xử lý.

## Các kết nối riêng

Bản này không tự tìm dịch vụ, tài khoản hoặc dữ liệu của hệ thống vận hành nội bộ.

- **Kho cảnh Drive** cần dịch vụ lập chỉ mục, quyền đọc Drive và kho cảnh của riêng đơn vị triển khai. Bản cài cá nhân chưa hỗ trợ quét cả thư mục hoặc ghép tiếng với cảnh từ kho này.
- **Tạo giọng** cần dịch vụ tổng hợp và bộ dữ liệu giọng được cấp quyền. Bản cài cá nhân không kèm mô hình giọng riêng. Bạn vẫn có thể dựng video gốc đã lồng giọng.
- **Dự án kênh** thuộc hệ thống sản xuất nội bộ. Mục **Thành phẩm** chỉ đọc kho đang cài.
- **Lưu trên iPhone** dùng bảng chia sẻ khi trình duyệt hỗ trợ. Chọn **Lưu video** để thêm vào Ảnh. Máy chủ chỉ nghe trên địa chỉ nội bộ của máy tính nên điện thoại không truy cập trực tiếp được khi cài mặc định. Việc mở truy cập di động qua HTTPS cần cấu hình riêng. Không cài Phím tắt đã ký của hệ thống nội bộ trên máy của bạn.

Giữ nguyên chế độ cài riêng. Đổi biến môi trường để mở giao diện nội bộ sẽ không cài thêm các dịch vụ này.
