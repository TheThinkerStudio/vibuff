# Vibuff — Trang chủ

Trang chủ của Vibuff: giới thiệu app Lịch tập, phòng tập liên kết, PT, đăng ký liên kết (phòng tập / PT / gymer) và cửa hàng có giỏ hàng.

- `index.html` — tự chuyển sang app (kho `vibuff-health`, trước là `vitalfit-health`), nơi đã gộp trang chủ, cửa hàng, PT và phòng tập từ V7. Trang chủ cũ còn trong lịch sử git. `admin.html` — trang Quản lý (đăng nhập bằng tài khoản admin của app Lịch tập).
- `shop-config.js` — số tài khoản ngân hàng, hotline, phí giao hàng. Sửa file này rồi tải lên; app đọc trực tiếp file này.
- `supabase/trang-chu.sql` — tạo bảng cho trang chủ (chạy một lần trong Supabase SQL Editor). Chỉ thêm bảng mới, không đụng dữ liệu app Lịch tập.
- Dùng chung Supabase (`config.js`) với app Lịch tập. Khi bảng chưa có, trang hiện dữ liệu mẫu.

Cập nhật cửa hàng: vào `admin.html` → tab Sản phẩm → Thêm / Sửa / Ẩn / Xóa, tải ảnh trực tiếp. Đơn hàng mới hiện ở tab Đơn hàng.
