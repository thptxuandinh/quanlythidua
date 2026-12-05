# LMS Quản lý thi đua — V13.4.1

Giao diện tĩnh trên GitHub Pages, API chạy bằng Apps Script riêng tư và dữ liệu trong Google Sheet ở chế độ Bị hạn chế.

- Đăng nhập bằng tài khoản và mật khẩu theo yêu cầu của chủ hệ thống; không yêu cầu mã MFA.
- Mật khẩu được băm bcrypt. API xác thực phiên và kiểm tra quyền từng yêu cầu, giới hạn đăng nhập sai và chống gửi lặp thao tác ghi.
- Token chỉ giữ trong bộ nhớ trình duyệt; phiên hết hạn sau 30 phút.
- Màn hình đăng nhập ẩn khung quản trị, hiện trạng thái đang xử lý và thông báo lỗi ngay trong biểu mẫu.
- Menu hỗ trợ máy tính và điện thoại. CSP chỉ cho chạy JavaScript cùng nguồn; dữ liệu Sheet được escape khi hiển thị.

URL API trong `config.js` là thông tin công khai. Không đưa mật khẩu, khóa máy chủ, token, dữ liệu học sinh hoặc file xác thực triển khai lên repository.

Tài khoản LMS thông thường không cần quyền trực tiếp trên Google Sheet. VIEWER chỉ xem số liệu tổng hợp; SCORER nhập vi phạm; ADMIN quản trị.

Đăng nhập chỉ bằng mật khẩu giảm một lớp bảo vệ so với MFA. Không có cam kết an toàn 100%.
