# LMS Quản lý thi đua — V13.4.4

Giao diện tĩnh trên GitHub Pages, API chạy bằng Apps Script riêng tư và dữ liệu trong Google Sheet ở chế độ Bị hạn chế.

- Đăng nhập bằng tài khoản và mật khẩu theo yêu cầu của chủ hệ thống; không yêu cầu mã MFA.
- Nút “Truy cập Chế độ xem” mở Dashboard, Tổng hợp học sinh, Xếp hạng lớp và Báo cáo tuần. Chủ hệ thống đã xác nhận cho người chưa đăng nhập xem họ tên và chi tiết vi phạm.
- Tài khoản Giám thị/Cờ đỏ (SCORER) đăng nhập bằng tài khoản/mật khẩu, xem năm mục như app cũ và được nhập vi phạm/điểm trừ, gồm điểm thực tế nhập tay. Không được xóa, quản lý tài khoản, tính điểm học tập hoặc xuất file.
- Dashboard dùng luồng tổng hợp cũ để đếm học sinh/lớp có vi phạm. Nút lưu vi phạm chặn gửi lặp khi thao tác trước đang xử lý.
- Khách có phiên chỉ xem riêng. Backend chặn mọi thao tác ghi/quản trị và áp dụng lớp chặn ghi trực tiếp lên Sheet cho các luồng chỉ xem.
- Tạo tài khoản Giám thị/Cờ đỏ hoặc Admin trong Quản trị → Quản lý Tài khoản. Chọn Đặt lại mật khẩu bên cạnh tài khoản khác khi cần; chọn Vô hiệu hóa để ngừng quyền truy cập.
- Người dùng có tài khoản chọn Đổi mật khẩu của tôi trong menu và xác nhận mật khẩu hiện tại. Sau khi đổi cần đăng nhập lại. Mật khẩu mới ít nhất 15 ký tự; ứng dụng tự băm và lưu vào Sheet gốc. Không sửa hoặc dùng PASSWORD_HASH để đăng nhập.
- File mật khẩu riêng chỉ dùng bàn giao ban đầu, không tự cập nhật khi đổi mật khẩu trên web.
- Mật khẩu được băm bcrypt. API xác thực phiên và kiểm tra quyền từng yêu cầu, giới hạn đăng nhập sai và chống gửi lặp thao tác ghi.
- Token chỉ giữ trong bộ nhớ trình duyệt; phiên hết hạn sau 30 phút.
- Màn hình đăng nhập ẩn khung quản trị, hiện trạng thái đang xử lý và thông báo lỗi ngay trong biểu mẫu.
- Menu hỗ trợ máy tính và điện thoại. CSP chỉ cho chạy JavaScript cùng nguồn; dữ liệu Sheet được escape khi hiển thị.

URL API trong `config.js` là thông tin công khai. Không đưa mật khẩu, khóa máy chủ, token, dữ liệu học sinh hoặc file xác thực triển khai lên repository.

Tài khoản LMS thông thường không cần quyền trực tiếp trên Google Sheet. VIEWER và GUEST xem bốn mục nêu trên; SCORER được nhập vi phạm; ADMIN quản trị. Khách không được xuất file hoặc truy cập dữ liệu tài khoản/nhật ký quản trị.

Đăng nhập chỉ bằng mật khẩu giảm một lớp bảo vệ so với MFA. Không có cam kết an toàn 100%.
