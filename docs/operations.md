# Ghi chú vận hành hệ thống nội bộ 5.1

> Tài liệu cho đơn vị vận hành hệ thống đã có sẵn. Để cài trên Mac cá nhân, dùng [INSTALL.md](../INSTALL.md). Bản cá nhân không chạy PM2 và không cần truy cập hệ thống này. Khi nâng cấp máy chủ cũ lên 5.2, cần nạp lại cấu hình PM2 từ ecosystem.config.cjs với SSM_INTERNAL=1, khi hàng đợi trống. Không dùng lệnh setup cá nhân trên máy chủ nội bộ.

Truy cập [media.shinsulab.com](https://media.shinsulab.com/) trên máy tính hoặc điện thoại. Thư mục vận hành là `~/apps/shin-su-media`. Bản macOS 1.0 giữ nguyên, có kho dữ liệu riêng.

## Phạm vi mã nguồn và khôi phục

Kho mã nguồn lưu ứng dụng web, mã tạo phím tắt iOS và các công cụ dựng trong `automation/`. Dịch vụ giọng dùng [nhánh Kim Mỹ Review V4](https://github.com/dmman16pn/tao-loi-thoai/tree/kim-my-review-v4-20261218) trong thư mục `~/apps/tao-loi-thoai`. Xem hướng dẫn cấp dữ liệu riêng tại kho đó.

- Để kiểm tra mã web ở thư mục mới, chạy `npm ci`, `npm test` rồi `npm run build`. Trong `automation/`, chạy riêng `npm ci` và `npm run check`.
- Khi chuyển máy, khôi phục riêng cơ sở dữ liệu, kho dự án, tài nguyên, hồ sơ giọng, các sổ bài học và cấu hình truy cập từ bản sao lưu được bảo vệ. Kiểm tra quyền trước khi khởi động các tác vụ tự động.
- Với bộ dựng, cần cấp riêng `automation/config.json`, `protected.json`, `.media-internal`, tài nguyên `assets/`, thư viện mẫu và hiệu ứng `hf/`, các công cụ ngoài và mô hình cục bộ. Kho chỉ lưu danh mục và giấy phép của hiệu ứng. Giữ các tệp xác thực bên ngoài Git. Một số phép thử dựng cần dữ liệu kiểm thử trên máy vận hành.

**Kiểm tra làm đẹp trong lệnh dựng tự động** · Trong thư mục `automation/`, chạy `npm run test:beauty`. Phép thử dùng video mô phỏng và lệnh thông báo ghi ra tệp tạm để kiểm tra tiến độ, xử lý lỗi, chọn bản gốc và cảnh báo khi lỗi hai lần. Cần cấp riêng môi trường Python và các mô hình để dựng video thật.

## Hạn mức Codex

Sau khi đăng nhập, nhìn phần trăm còn lại trên đầu trang hoặc trong **Dựng video**. Chạm vào nhãn để xem từng hạn mức Codex trả về, thời gian còn lại, ngày giờ đặt lại theo giờ Việt Nam và lần cập nhật gần nhất. Các tài khoản trên máy chủ này dùng chung hạn mức. Khi có nhiều giới hạn Codex, nhãn ưu tiên mức còn ít nhất của Codex. App chỉ hiển thị các chu kỳ mà tài khoản có số liệu.

Trong cửa sổ **Hạn mức Codex**, chọn 10%, 20% hoặc 30% để đổi màu nhãn khi chạm ngưỡng. Chọn **Tắt** để bỏ nhắc. Mỗi tài khoản có một quy tắc riêng trong **Sổ bài học**, có thể tắt hoặc bật lại. Quy tắc không đi vào lệnh chat hoặc dựng phim và không chặn gửi yêu cầu.

Máy chủ gọi [Codex App Server](https://learn.chatgpt.com/docs/app-server) bằng `account/rateLimits/read`. Các phiên dùng chung kết quả trong tối đa 60 giây. **Làm mới** cho phép đọc lại sớm sau 15 giây. Khi dịch vụ chưa trả lời, app báo lần đọc gần nhất, hết hạn sau 10 phút hoặc khi tới giờ đặt lại. Không tự suy đoán số mới. Chỉ gửi cho giao diện các thông tin về hạn mức, thời điểm và mức nhắc cá nhân. Lượt kiểm tra lưu ở `audit`. Lỗi lặp hai lượt được báo cho quản trị viên qua `alerts`.

## Giọng Kim Mỹ Review V4

Trong **Tạo voice** hoặc **Dựng video → Lồng giọng → Kim Mỹ**, chọn **Review V4** (mặc định). Dán kịch bản và nghe thử, nhất là các từ cảm thán. Để so sánh, chọn **Review V3** hoặc **Review V2** với cùng lời và tốc độ. **Thử cách đọc khác** giữ phiên bản đang dùng của bản V2, V3 hoặc V4.

**Đọc theo nhịp bản Long Xuyên** · Khi tạo mới bằng Review V4, để tốc độ **1×** và xuống dòng giữa các ý cần nghỉ hơi. Có thể để câu mở đầu, đoạn giới thiệu, phần liệt kê và lời mời cuối ở các dòng riêng. Máy giữ từng đoạn, tự chia đoạn dài và dùng cùng mẫu giọng dẫn xuyên suốt. Máy có thể đọc thử nhiều lần để so lời, tiếng đệm và nhịp. WAV cũ trong **Đã tạo** vẫn giữ nguyên.

Nếu nghe thấy chỗ lệch, vào **Kịch bản và đánh giá**, ghi rõ cụm từ và cách muốn đọc. Trong **Bài học giọng Kim Mỹ**, admin có thể bật hoặc tắt bài `review_theo_doan` của V4. Bài này dùng mẫu dẫn của `nhip_tu_dem`, nên cần bật cả hai.

Đã ngừng tạo V1. Các bản WAV V1 trong kho vẫn nghe, tải xuống, đối chiếu lời và dùng được khi dựng video. Trên thẻ V1, **Đọc lại bằng Review V4** tạo một bản V4 riêng. **Dùng lại kịch bản với Review V4** đưa lời và tốc độ vào biểu mẫu V4. Nhận xét cũ về V1 được giữ để xem lại.

Máy chủ chọn V4 nếu yêu cầu không gửi trường `voiceModel`. Nếu có trường này, chỉ chấp nhận `kim-my-review-v4`, `kim-my-review-v3` hoặc `kim-my-review-v2`. Máy kiểm tra mô hình, mã giọng và tệp trả về cho từng lượt trước khi cho dùng WAV. Nhận xét về tốc độ và ngữ điệu được lưu riêng theo phiên bản. Dùng **Bài học giọng Kim Mỹ** để xem bài của từng phiên bản và bài dùng chung. Chỉ admin có thể bật hoặc tắt bài.

## Nghe lại giọng Kim Mỹ

Vào **Dựng video → Tạo voice**. Có thể chỉnh tốc độ từng 0,01×. Chọn **Đối chiếu lời đọc** để xem lời giao và câu máy nghe được. Chọn **Nghe từ…** trên bản mới có mốc thời gian. Bản cũ còn nhật ký sẽ hiện lời máy nghe, kịch bản và thanh phát. Dấu cảnh báo chỉ gợi ý đoạn cần kiểm tra vì máy có thể nhận nhầm âm địa phương. Hãy nghe lại trước khi kết luận.

**Thử cách đọc khác → Tạo bản đọc khác** giữ nguyên kịch bản, giọng, tốc độ và cách đổi số, thay cách sinh giọng để tạo bản riêng. Bản trước vẫn có trong kho. Lượt này tính vào số lần tạo giọng. Gửi nhận xét cụ thể trong **Kịch bản và đánh giá** để máy học, chẳng hạn vị trí và chữ đọc sai. Bộ tạo giọng hạ đều âm lượng khi đỉnh vượt 0,95 trước khi ghi WAV. Để dùng đúng bản thu thật, chọn **Dựng video → Lồng giọng → Tải tệp**.

## Dùng app

Sử dụng số điện thoại và mật khẩu do quản trị viên cấp. Chọn **Cài đặt → Đổi mật khẩu** để thay mật khẩu của chính mình. Khi đổi thành công, các thiết bị khác phải đăng nhập lại. Mỗi phiên kéo dài tối đa 12 giờ.

Trên điện thoại, chạm nút ☰ ở góc trái để mở thanh bên. Vào **Quản lý nhân viên → Thêm nhân viên**, nhập họ tên, số điện thoại và mật khẩu từ 10 đến 128 ký tự rồi bấm **Tạo tài khoản**. Số điện thoại gồm 10 chữ số và bắt đầu bằng 0. Chỉ quản trị viên có mục này. Gửi mật khẩu cho nhân viên qua kênh riêng. Nhân viên có thể chủ động đổi mật khẩu khi đăng nhập.

Chọn **Khóa** hoặc **Đặt lại mật khẩu** trong danh sách nhân viên để ngắt phiên của tài khoản đó. **Mở khóa** giữ mật khẩu hiện tại. Lịch sử và tệp của nhân viên vẫn được giữ khi khóa.

Lịch sử trò chuyện, tệp trong chat và bài học từ chat của mỗi tài khoản vẫn riêng tư. Bấm kẹp giấy để gửi tối đa 4 tệp mỗi lượt. Ảnh PNG, JPEG, WebP tối đa 6 MB và 24 megapixel được chuyển sang WebP. Tệp văn bản UTF-8 tối đa 180 KB. Bấm **Tệp của tôi** trong cuộc trò chuyện để tải kết quả. Nút vuông dừng tác vụ. Dùng cuộc trò chuyện mới khi hết dung lượng ngữ cảnh.

Quản trị viên có thể chạy tác vụ trong vùng làm việc riêng từng cuộc trò chuyện. Tệp thường ở tầng đầu của vùng này được lưu làm kết quả. Trong ô chat, nhân viên dùng Codex để soạn nội dung, phân tích ảnh, đọc và tạo tệp văn bản, không có quyền chạy lệnh hệ thống. Có chế độ chỉ đọc trong Cài đặt. Dịch vụ dùng phiên Codex của Mac mini, cùng chia sẻ hạn mức. Không nhập mật khẩu hay bí mật vào yêu cầu gửi AI. Tác vụ cần Mac mini có mạng, Codex đã đăng nhập, PostgreSQL, PM2 và đường hầm đang hoạt động.

## Dựng video bằng AI

Vào **Dựng video** ở thanh bên hoặc chạm biểu tượng bảng quay phim trên điện thoại. Ứng dụng yêu cầu GPT-6.3-Astra mức Max cho phiên dựng, độc lập với model đang chọn trong ô chat.

1. Chọn **Video mẫu** và **Video gốc cần dựng**. Mỗi ô cho phép tải tệp, dán link hoặc chọn thành phẩm trong Kho chung. Dùng MP4, MOV hoặc WebM từ 0,7 giây đến 5 phút, tối đa 2 GB và 4K mỗi tệp. Chấp nhận link tải HTTPS công khai, link chia sẻ một tệp Drive được phép tải, một số video TikTok và YouTube công khai. Nếu trang yêu cầu đăng nhập, chặn tải hay chỉ có hình và tiếng tách rời, hãy tải tệp lên trực tiếp.
2. Giữ **Master prompt** mặc định, bấm **Dán prompt** hoặc đính kèm tệp UTF-8 .txt hay .md tối đa 64 KB. Prompt riêng thay thế hướng dẫn mặc định. **Ghi chú cho AI** là yêu cầu bổ sung. Chỉ dùng video bạn có quyền xử lý. Không nhập mật khẩu hoặc khóa truy cập.
3. Ở **Làm đẹp nhân vật**, mặc định 4/5 cho prompt tích hợp. Với prompt riêng có nêu mức khác, giữ mức trong prompt khi đang để 4/5. Chọn Tắt, 3/5 hoặc 5/5 để chỉ định mức cụ thể. Chế độ giữ nguyên mặt và màu khi thử mỹ phẩm yêu cầu AI bỏ làm đẹp và chỉnh màu. Nên xem kỹ những cảnh nhạy cảm với màu sắc, nhận diện, giá và thông tin sản phẩm trước khi sử dụng.
4. Bấm **Dựng video MP4**. Sau khi máy chủ nhận đủ tệp, có thể đóng hộp thoại. Vào **Thành phẩm** để xem, dừng lượt, tải VIDEO_FINAL.mp4 hoặc xóa kết quả. App không tự đăng video.

### Tạo giọng và dựng từ cảnh Drive

- **Tạo voice** dùng giọng Kim Mỹ đã huấn luyện trên Mac mini. Dán tối đa 5.000 ký tự, chọn tốc độ 0,7–1,3 lần rồi tạo. Người trong nhóm được nghe, dùng lại kịch bản và tải WAV. Chỉ người tạo và admin được dừng hoặc xóa. Góp ý phát âm trở về sổ giọng có sẵn của tao-loi-thoai. Xem số đoạn được đo, bài đã áp và cảnh báo ngay trên thẻ. Admin có thể tắt bài.
- **Drive** hiển thị kho đã kết nối và thời gian quét gần nhất. Có thể dán nhiều link thư mục, mỗi link một dòng. Tài khoản Google Drive của máy phải đọc được nguồn. Dịch vụ kho-canh-quay quét cả thư mục con, kiểm trùng, phân tích rồi lưu từng cảnh lên Drive. Thử lại lỗi, tạm dừng hoặc gỡ theo dõi chỉ dành cho người thêm và admin. Gỡ theo dõi vẫn giữ dữ liệu.
- **Dựng video → Lồng giọng** cho phép dán lời để dựng ngay, dùng bản đọc đã tạo hoặc tải tệp âm thanh. **Tiếng gốc** nhận video tải lên, liên kết có thể tải hoặc video đã hoàn thành trong kho. Máy tách trọn tiếng, tốc độ 1×. Chỉ hình lấy từ kho cảnh. Nếu nguồn không có lời, hãy chọn chủ đề, ghim cảnh hoặc mô tả cảnh cần tìm.
- Cả hai cách đều cần **DNA đã lưu**. Chọn làm đẹp và dùng Master prompt mặc định hoặc riêng. Để trống từ khóa để hệ thống dò theo lời, ưu tiên cảnh ít dùng và loại cảnh đã gắn giá. Có thể giới hạn thư mục, chủ đề, từ khóa hoặc chọn cảnh ưu tiên. Nguồn âm thanh từ 0,7 giây đến 5 phút. Máy lấy tối đa 40 cảnh, tổng 2 GB mỗi lượt. Nếu thiếu hình để phủ tiếng, app báo mở rộng nguồn.
- **Thành phẩm** hiển thị tiến độ, bản MP4 đã kiểm tra và các mã cảnh AI báo đã dùng. Máy đối chiếu đường tiếng theo từng giây có tín hiệu và kiểm tra thời lượng, cho AI một lượt sửa nếu cần. Đánh giá bản dựng để bổ sung bài học theo DNA. Khi đo hoặc học lỗi hai lượt liên tục, tài khoản admin nhận cảnh báo.
- Phần **Video từ các kênh** hiện khi có bản sẵn sàng. Liên kết bàn giao có dạng https://media.shinsulab.com/#/p/ten-du-an và yêu cầu đăng nhập. Không có quyền truy cập chéo vào tài khoản cũ ngoài nhóm.

### Vận hành giọng, cảnh và các kênh

Dịch vụ giọng tại 127.0.0.1 cổng 7861, kho cảnh cổng 4360 và cấu hình rclone của máy hoạt động độc lập. Nhật ký trong studio_voices, studio_voice_reviews và studio_jobs. Thành phẩm dùng chung web tách khỏi vòng đời dự án dây chuyền. Góp ý giọng dùng sổ hiện có của tao-loi-thoai. Góp ý cảnh giữ sổ kho-canh-quay, lệnh xem là node ~/apps/kho-canh-quay/kho.js bai-hoc.

Thư mục automation chỉ phục vụ các lệnh dựng, thư viện, lịch lưu Drive và dữ liệu của các kênh. Giữ mã gọi thợ, khóa dòng lịch sử, mã sổ robot và lệnh vk để các lịch đang dùng chạy liên tục. Đích bàn giao video kênh do server/studio/projects.mjs kiểm soát. API nội bộ chỉ nhận yêu cầu loopback đã xác thực. Không công khai automation hoặc khóa máy. Các mục trong protected.json được loại khỏi lịch dọn và chuyển kho. Các tài khoản thử bên ngoài và dữ liệu lịch sử được bảo quản riêng, không dùng để đăng nhập Shin Su Media.


### Kho chung của cả nhóm

- Trong **Phong cách** hoặc **Thành phẩm**, chọn **Kho chung** để xem mọi mục đã lưu, kể cả trước khi cập nhật. Chọn **Của tôi** để lọc theo người tạo. Có thể tìm theo tên video, phong cách hoặc người tạo. Mục đã xóa vẫn ẩn. Khách chưa đăng nhập và tài khoản bị khóa không thể xem kho.
- Mọi tài khoản đang hoạt động đều có thể dùng DNA, xem tiến độ, xem và tải MP4, lưu vào Ảnh, đánh giá và gửi lượt riêng. **Kho chung** trong ô chọn video cho phép chọn thành phẩm làm mẫu hoặc nguồn. Hệ thống tạo bản sao tạm cho lượt mới và giữ nguyên bản trong kho. Tệp đang tải dở thuộc phiên tải của người gửi. Các tệp đầu vào tạm vẫn được dọn sau lượt.
- Chỉ người tạo hoặc quản trị viên được đổi tên phong cách, dừng tác vụ, tắt số đo thời gian hoặc xóa mục. Xóa thành phẩm gỡ MP4 và ảnh xem trước cho cả nhóm. Ẩn lượt học mẫu vẫn giữ DNA. Các bản đã tải về thiết bị vẫn còn. Chỉ quản trị viên được xem, sửa hoặc khôi phục Master prompt mặc định.
- Mỗi người có một đánh giá cho từng lượt. Góp ý bằng chữ là bài học dùng chung. Trong **Sổ bài học**, người viết và quản trị viên có thể sửa hoặc tắt bài học video. Lượt dựng tiếp theo áp dụng các bài đang bật trùng mã tệp mẫu sau khi gộp trùng, kể cả khi đổi tài khoản. **AI tự dựng** trong từng thành phẩm cho biết các bài đã áp. Lịch sử chat, tệp trong chat, bài học chat và tùy chọn iPhone vẫn gắn với từng tài khoản.

### Master prompt mặc định và độ nét nhân vật

Vào **Dựng video → Master prompt → Xem/sửa Master prompt mặc định** bằng tài khoản quản trị viên. Chỉ quản trị viên có thể đọc, sửa, xem lịch sử và khôi phục. Nhân viên vẫn dùng được mặc định hoặc nhập yêu cầu riêng cho từng lượt.

- **Dùng chung** là phần nối cuối cả hai bản. Ban đầu, phần này yêu cầu AI ưu tiên độ nét tự nhiên, chi tiết da và kiểm soát nhòe khi chuyển động ở mức 5/5. AI cần so các vùng mặt ở cùng khoảnh khắc với video gốc, giảm tác động gây nhòe, xuất và kiểm tra lại nếu cần. Làm đẹp vẫn mặc định 4/5 theo lựa chọn hiện có. Độ nét 5/5 là mục tiêu hướng dẫn AI. Kiểm tra kỹ thuật MP4 của máy chủ không chấm điểm độ nét, và nguồn mất nét có thể thiếu chi tiết để phục hồi.
- **Video mẫu** và **DNA đã lưu** cho phép chỉnh riêng nội dung theo cách dựng. Bản gốc giữ nguyên nội dung tương ứng của 4.1. Trong từng phần, nhấn **Xem đầy đủ** để đọc cả phần chung. DNA vẫn bỏ qua bước phân tích lại mẫu.
- Chọn **Lưu thay đổi → Xác nhận** để áp dụng cho mọi tài khoản từ lượt dùng mặc định tiếp theo. Mỗi bản sau khi ghép có giới hạn 96 KB UTF-8. Lượt đang chờ hoặc đang chạy giữ bản đã nhận. Ghi chú, bài học, mức làm đẹp và chế độ bảo vệ có hiệu lực riêng. Không đưa thông tin đăng nhập vào prompt.
- Chọn một phiên bản từ danh sách phía trên để xem lại và **Khôi phục**. Thao tác này tạo phiên bản mới. Nếu một tab khác đã lưu trước, hãy sao chép bản đang sửa rồi tải lại. Lịch sử giữ bản gốc và tối đa 39 bản gần nhất.
- **Thành phẩm → AI tự dựng** ghi phiên bản mặc định của lượt mới. Mỗi phiên bản tổng hợp số video thành công còn trong danh sách và lượt đánh giá Đúng ý hoặc Cần sửa, không hiện tên tài khoản hay nội dung riêng. Góp ý bằng chữ vào Sổ bài học dùng chung theo mẫu.

Máy chủ lưu các phiên bản trong `studio_prompt_versions`. Bản 1 được nạp khi khởi tạo và giữ nguyên khi khởi động lại. Nhật ký `audit` ghi người sửa, thời điểm, phần đã thay đổi và phiên bản khôi phục. Lượt dựng lưu `proof.promptVersion` và `proof.promptSha256`. Lỗi đọc hoặc lưu lặp lại hai lần liên tiếp được báo cho quản trị viên. Máy chủ không gửi văn bản mặc định trong gói giao diện hay dữ liệu danh sách thành phẩm.

### Lưu video vào Ảnh trên iPhone

Trong Safari, mở **Dựng video → Thành phẩm**. Cách lưu áp dụng cho cả video cũ. Trên máy tính nút tải MP4 vẫn giữ nguyên.

- **Lưu ngay**. Chạm **Lưu vào Ảnh**, kéo lên trong bảng chia sẻ và chọn **Lưu video**. Nếu mạng chậm, chạm **Mở bảng chia sẻ** khi tệp đã sẵn sàng. Hủy sẽ dừng thao tác. App không tự chuyển sang tải về Tệp.
- **Thiết lập lưu nhanh một lần**. Mở **Thiết lập lưu nhanh trên iPhone → Shin Su Album**. Nếu Safari tải gói cài đặt, mở gói đó từ danh sách tải về. Chọn **Thêm phím tắt**, giữ tên **Shin Su Album**. Quay lại web và chọn **Đã thêm, bật lưu nhanh**. Từ lần sau, chạm **Lưu vào Ảnh** để iOS chạy Phím tắt. Xác nhận mở và cho phép kết nối với media.shinsulab.com và thêm video vào Ảnh khi iOS hỏi. Chỉ chạy Phím tắt qua nút của app. Xem [cách dùng URL của Phím tắt](https://support.apple.com/guide/shortcuts/apd624386f42/ios) và [quyền trên iPhone](https://support.apple.com/guide/shortcuts/apd961a4fc65/ios).
- Nếu không thấy video trong Ảnh, chọn **Chưa lưu được**. Nếu đang dùng Phím tắt, app sẽ tắt lưu nhanh và chuyển về bảng chia sẻ để bạn thử lại. Mở **Đang dùng Phím tắt · Đổi cách lưu** để chủ động đổi. Cài đặt gắn với tài khoản và trình duyệt trên iPhone. Khi chuyển trình duyệt hoặc xóa dữ liệu trang web, cần bật lại trên máy đó.
- Trên Android, bảng chia sẻ cho phép chọn ứng dụng hỗ trợ nhận video tùy thiết bị. Trình duyệt chưa hỗ trợ chia sẻ MP4 có liên kết mở video. Trang web không được biết đích mà bạn chọn trong [bảng chia sẻ hệ thống](https://www.w3.org/TR/web-share/#share-targets). Nút **Đã lưu** là xác nhận của bạn trong app sau khi đã kiểm tra Ảnh.

Máy chủ cấp mã ngẫu nhiên cho đúng một video trong hai phút. Mã chỉ dùng một lần, được chuyển tới Phím tắt bằng đầu vào văn bản. Phím tắt gửi mã trong tiêu đề yêu cầu đến một địa chỉ cố định và chuyển MP4 đến tác vụ lưu vào Ảnh. Máy chủ kiểm tra lại phiên của người lưu, trạng thái tài khoản và việc video còn trong kho trước khi phản hồi. Gói cài đặt không kèm thông tin đăng nhập. Mã nguồn ở `mobile/ios/build.py`. Chỉ cần chạy lại khi thay đổi Phím tắt. [Apple nhận bản Phím tắt để xác thực khi ký](https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac).

Nhật ký `audit` ghi loại thao tác, tài khoản, video, thời điểm và phản hồi, không ghi mã dùng một lần. Quy tắc lưu nhanh thuộc `lessons`, tách biệt với các bài học dùng trong chat và dựng video. Có thể xem, bật hoặc tắt trong **Sổ bài học**. Lỗi đo hoặc ghi nhớ lặp lại hai lần kích hoạt cảnh báo quản trị viên.

### Dùng lại phong cách

Trong tab **Phong cách**, chọn **Học mẫu mới**, đặt tên rồi **Học phong cách**. Mẫu đã học được nhận diện bằng SHA-256 trong cả kho chung. Khi muốn tiết kiệm bước phân tích này, chọn **DNA đã lưu** và gửi video gốc. Nếu chủ động chọn **Video mẫu**, AI luôn nhận đúng tệp mẫu đó kể cả khi đã có DNA trùng khớp. Lượt trực tiếp không tự tạo bản ghi DNA mới.

### Tiến độ, kiểm tra và phản hồi

- Thanh tải lên tính theo số byte của từng tệp. Phần trăm và thời gian còn lại trong lúc AI làm việc là ước tính. Một phiên có thể tự thử nhiều cách, xem lại nhiều lần và thay đổi độ dài thành phẩm. Chỉ hiển thị 100% khi ứng dụng lưu thành công. Mở **AI tự dựng** để xem số đoạn AI đã mở bằng công cụ xem hình và tiếng cùng số thao tác xử lý thành công. Tệp dựng bằng phiên bản trước được ghi **Bộ dựng cũ**.
- Lần thử với prompt mặc định, mẫu 18 giây và nguồn liễn Tết 76,74 giây mất 20 phút 55 giây. AI tự chọn thời lượng và xuất bản 1080 × 1920 gồm 389 khung hình. Thời gian thực tế và lượng token phụ thuộc vào nội dung, số lần AI tự kiểm tra và mức tải máy. Dùng **DNA đã lưu** tiết kiệm bước phân tích lại mẫu.
- **Thời gian xử lý** so sánh dự kiến với thực tế, có nút tắt việc dùng một mẫu đo. Dự toán xem xét tối đa 40 lượt thành công còn bật cùng loại và cùng phiên bản trong kho chung. Dùng trung vị các tỷ lệ của từng bước có khối lượng tương đồng. **Đánh giá và góp ý** ghi nhận đánh giá và lưu góp ý dạng chữ theo video mẫu. Mở **Sổ bài học** để xem, sửa hoặc tắt. Trong **AI tự dựng** có số bài đã áp và nội dung từng bài.
- Đối với lượt dựng, app đưa nguyên liệu vào thư mục riêng và giao nhiệm vụ cho Codex. Tệp mẫu và gốc được đặt tên MAU.mp4 và GOC.mp4 theo vai trò, giữ nguyên dữ liệu gốc. Khi dựng từ giọng hoặc tiếng gốc, hệ thống chuẩn bị các cảnh phù hợp và lấy thời lượng theo đường tiếng. AI tự chọn cách dựng. AI có thể tự dùng công cụ và viết mã riêng trong lượt đó. Máy chủ kiểm tra MP4 thực tế, mã SHA-256, hình H.264, âm thanh AAC, thời lượng hai luồng, đỉnh tiếng và khả năng giải mã toàn bộ. Một bản lỗi được giao lại cho AI sửa một lần. Nếu vẫn không đạt thì báo lỗi. Kiểm tra kỹ thuật không thay cho đánh giá thẩm mỹ.
- Phiên biên tập dùng [Codex không tương tác](https://developers.openai.com/codex/noninteractive/) và [quyền tách biệt của Codex](https://developers.openai.com/codex/sandboxing/). Chỉ vùng dựng của lượt được phép ghi. Công cụ xem hình và tiếng cục bộ chỉ đọc. Lệnh hậu kỳ không có quyền mạng. Các phần hình, âm thanh, văn bản mà AI cần phân tích được chuyển vào phiên Codex. Tài khoản nhân viên không có giao diện chạy lệnh. Các lượt dùng chung hạn mức Codex của máy chủ.
- Máy Mac cần Codex CLI, FFmpeg, FFprobe, whisper-cli với hai mô hình Whisper và VAD trong ~/.cache/whisper, yt-dlp, môi trường Python tại ~/apps/shin-su-media/automation/tools/lam-dep/.venv, mô hình mặt và bộ phông Be Vietnam Pro. Chạy kiểm thử môi trường sau khi cập nhật CLI hoặc đổi máy. Hàng đợi xử lý tuần tự, mỗi tài khoản tối đa một lượt đang xử lý, toàn dịch vụ tối đa năm lượt kể cả chờ. Giới hạn 90 phút cho mỗi lần gọi trình biên tập. Chỉ nạp lại dịch vụ khi hàng đợi trống và không còn lượt tải tệp.
- PostgreSQL lưu lịch sử và số đo trong studio_jobs, studio_styles và lessons. Mỗi người có một phiếu cho mỗi lượt trong studio_reviews. proof.sampleMode cho biết đã giao mẫu gốc hoặc DNA. proof.attempts ghi yêu cầu và trạng thái từng lần gọi. Chỉ coi model và mức suy luận là được xác nhận khi CLI trả về cả hai. Bài học từ video tách biệt với bài học chat, áp dụng chung theo mã tệp mẫu, gộp bài trùng, tối đa 40 bài mỗi tài khoản và giữ bản sao trước khi cập nhật. Cảnh báo cho quản trị viên sau hai lỗi liên tiếp ở khâu đọc kho, ghi nhận sử dụng thành phẩm, lưu, học hoặc kiểm tra bản xuất.
- Thư mục lưu riêng `~/Library/Application Support/Shin Su Media Web/studio`. Tệp mẫu và gốc của lượt được dọn sau khi kết thúc. Tệp đang tải dở được dọn khi có lượt tải mới sau một giờ hoặc khi khởi động lại. MP4 và ảnh xem trước lưu ngoài vùng web tĩnh đến khi người tạo hoặc quản trị viên xóa. Dùng cookie đăng nhập cho phần tải tệp, xem trước, tải theo khoảng byte và tải về. Các phần tải lên tối đa 8 MB. Áp dụng hướng dẫn [kiểm soát tệp tải lên của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) và [kiểm soát địa chỉ đích của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html). Không lưu link có token vào nhật ký.

## Chọn model và mức độ suy luận trong chat

Bấm **Model mặc định** hoặc tên model bên trái nút gửi. Trên máy tính, chọn model ở cột trái rồi chọn mức ở cột phải. Trên điện thoại, chọn model ở ô phía trên và chạm mức bên dưới. Bấm **Áp dụng** để lưu cho tài khoản này trên mọi thiết bị, kể từ tin nhắn tiếp theo. Có thể đổi riêng mức ngay trong cuộc trò chuyện đang mở. Bấm nút đóng trước khi áp dụng để bỏ thay đổi.

GPT-6.3-Astra hiện có **Nhẹ, Vừa, Cao, Chuyên sâu, Max và Ultra**, đề xuất **Vừa**. Mỗi model chỉ hiện các mức được hỗ trợ. Khi đổi sang model khác, app hiển thị mức đề xuất để người dùng duyệt. Muốn để Codex tự chọn thì chọn **Mặc định Codex → Áp dụng**. Nếu bấm một mức cụ thể khi đang ở chế độ mặc định, app sẽ chọn luôn model đang được đề xuất. Phiên bản này dành cho lệnh tương tác, giới hạn 8 phút một lượt, chưa hỗ trợ tác vụ dài hạn `persistent`. Mức suy luận không thay đổi quyền thực thi, phân quyền nhân viên hay giới hạn thời gian.

App lấy model, mức đề xuất và các mức hỗ trợ từ [model/list của Codex](https://developers.openai.com/codex/app-server/) trên Mac mini. App bỏ qua model ẩn. Danh sách được làm mới theo nhu cầu sau 10 phút. Khi kết nối lỗi, app ghi rõ việc dùng danh sách cũ, giữ tối đa một giờ và thử lại sau 30 giây khi có yêu cầu. Chế độ mặc định vẫn có thể chọn khi không có danh sách. Nếu Codex từ chối quyền truy cập model, app tạm ngưng model đó 10 phút trên tiến trình hiện tại. Nếu chỉ mức suy luận bị từ chối, người dùng có thể chọn mức khác cho cùng model. App không tự hạ mức hoặc tự gửi lại.

Máy chủ kiểm tra cặp model và mức độ cả khi lưu lẫn khi gửi. Mỗi lần chạy dùng [tham số --model của Codex CLI](https://developers.openai.com/codex/cli/reference/) và [cấu hình model_reasoning_effort](https://developers.openai.com/codex/config-reference/) riêng cho tiến trình đó. Các giá trị tương ứng là `low`, `medium`, `high`, `xhigh`, `max`, `ultra`. Chế độ mặc định không truyền hai tham số này. Tài khoản từ bản 2.1 giữ model đã chọn và bắt đầu với mức được đề xuất. App nạp lại tùy chọn khi đăng nhập, tải trang, mở bộ chọn và quay lại thẻ.

Lựa chọn lưu tại `members.preferred_model` và `members.preferred_effort`. Bảng `audit` lưu sự kiện `choose-model` cùng cặp đã chọn. Bảng `turns` lưu `model_choice`, `model_label`, `effort_choice`, kết quả và phản hồi của từng lượt. Nhãn cạnh câu trả lời thể hiện lựa chọn đã gửi, ưu tiên thông tin do Codex trả về nếu có. Bấm **Đã áp N bài** để xem chi tiết. Các trường `reported_model` và `reported_effort` chỉ lưu khi có dữ liệu tương ứng từ CLI. Lượt cũ chưa ghi mức độ sẽ không được gán nhãn hồi tố.

## Vận hành

- React và Vite trong `ui`. Express và PostgreSQL trong `server`. Quy ước mức suy luận dùng chung nằm trong `shared`. Cài lại gói bằng `npm ci` nếu cần, chạy `npm test` rồi `npm run build`. Node trên máy là bản 26. Dùng `ecosystem.config.cjs` để khởi động PM2. Nên đợi các lượt chạy xong trước khi triển khai lại máy chủ.
- PostgreSQL qua socket /tmp cổng 5432. Tên cơ sở dữ liệu, tên vai trò và schema đều là `shin_su_media`. `server/init.mjs` dành cho khởi tạo lần đầu, đọc 2 dòng số điện thoại và mật khẩu từ stdin. Tài khoản hiện đã được khởi tạo. Không lưu thông tin đăng nhập trong mã nguồn. Quản trị viên đặt lại mật khẩu nhân viên trên giao diện.
- Máy chủ chỉ nghe tại 127.0.0.1 cổng 4510. Cloudflare Tunnel định tuyến riêng hostname trước quy tắc wildcard. [Kiểm tra sức khỏe](https://media.shinsulab.com/healthz). Tên trong PM2 và sổ robot là `shin-su-media`, thuộc phòng MKT. Không chạy lịch gửi hoặc đăng bài.
- Tham khảo [OWASP về lưu mật khẩu](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) và [phiên đăng nhập](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). App dùng scrypt với muối ngẫu nhiên, cookie Secure HttpOnly SameSite Strict, kiểm tra nguồn yêu cầu, phân quyền tại API, giới hạn lượt đăng nhập. Hạn mức app hiện tại là một lượt đồng thời mỗi tài khoản, tối đa 4 tác vụ chung, 40 lượt/giờ cho nhân viên và 150 cho quản trị viên. Giới hạn 8 phút mỗi tác vụ chat. Lượt dựng video có thời gian xử lý riêng. Giới hạn này không tăng hạn mức dịch vụ Codex.
- [Quyền Codex](https://developers.openai.com/codex/permissions/) được đặt theo vùng riêng của mỗi lượt, không bật mạng cho lệnh con. Mỗi lượt nhận lịch sử từ PostgreSQL và dùng CLI tạm thời. Máy chủ xóa thư mục làm việc tạm sau lượt. Mỗi cuộc trò chuyện có tối đa 15 tệp trong ngữ cảnh với tổng dung lượng 20 MB. Không tự động cắt mất nội dung. Dữ liệu hội thoại và tệp lưu trong cơ sở dữ liệu, cần đưa vào quy trình sao lưu khi mở rộng.
- Bảng turns lưu đầu vào, đầu ra, mã luồng, thời điểm, trạng thái, mã thoát và ảnh chụp danh sách bài học đã áp. Đánh giá một chạm được lưu riêng. Góp ý trong chat trở thành quy tắc của chính tài khoản đó. Bài trùng được gộp, tối đa 40 bài, sao lưu trước mỗi lần thay đổi. Xem, sửa và tắt ở **Sổ bài học**. **Đã áp N bài** cho xem chi tiết. Khi lỗi ghi kết quả hoặc bài học hai lần liên tiếp, app báo tại giao diện quản trị, có kiểm tra lại mỗi 30 giây khi trang đang mở.
- Kiểm chứng ngày 17/12/2026 đã thực hiện trên HTTPS thực với Chrome và WebKit giả lập kích thước điện thoại. Đã kiểm tra tạo tài khoản, quyền riêng, tệp, hồ sơ bài học, phiên khi khóa, mở khóa, cấp lại mật khẩu và tải lại trang. Áp dụng HANDOFF-001 đến HANDOFF-004. Không dùng tài khoản thử trong bản bàn giao.
