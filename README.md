# KianaOSCE — Ôn Thi Chạy Trạm

Ứng dụng web ôn thi chạy trạm (OSPE / OSCE, mỗi trạm 45 giây) thiết kế theo Material Design 3 với font Google Sans, giao diện hoàn toàn bằng tiếng Việt, lưu dữ liệu cục bộ bằng IndexedDB (Dexie), hoạt động offline (PWA) và không cần đăng nhập hay backend.

## Chạy trực tiếp trên trình duyệt (GitHub Pages)

Truy cập ngay tại: **https://arkparado.github.io/KianaOSCE/**

- Không cần cài đặt, mở trực tiếp trên laptop, điện thoại hoặc máy chiếu.
- Sau lần tải đầu tiên, ứng dụng tự động lưu đệm (PWA) và có thể sử dụng hoàn toàn offline; mọi bộ trạm, ảnh và lịch sử thi được lưu cục bộ trong trình duyệt của bạn.

## Cài đặt và chạy (dành cho phát triển)

### Yêu cầu môi trường
- Node.js 18 trở lên và npm.

```bash
# 1. Cài đặt thư viện
npm install

# 2. Chạy môi trường phát triển
npm run dev

# 3. Đóng gói bản sản xuất (có Service Worker chạy offline)
npm run build
npm run preview

# 4. Chạy bộ unit test
npm test
```

## Tính năng chính
- **Quản lý bộ trạm & trạm:** thêm, sửa, xóa, nhân bản, sắp xếp; tải nhiều ảnh cùng lúc thành trạm nháp; đặt mũi tên, số chỉ điểm và ô che nhãn đáp án (lớp phủ riêng, không sửa ảnh gốc); xuất/nhập toàn bộ dữ liệu kèm ảnh ra 1 file `.json`; nhập `.excalidraw` và `.excalidrawlib`.
- **Chạy trạm:** chọn bộ riêng hoặc bật **Chế độ trộn full** (gộp & xáo trộn toàn bộ các bộ trạm), chọn số trạm (mặc định 10 câu ngẫu nhiên 1 chi tiết/hình, có nút chọn nhanh 10/20/Tất cả), bật/tắt xáo trộn, tùy chọn chế độ tăng tốc (cho phép bỏ qua thời gian chờ), đếm ngược 3 giây, 45 giây/trạm tính theo mốc thời gian thực (không lệch khi chuyển tab), cảnh báo 10 giây cuối, hoạt ảnh chuyển trạm đồng bộ hướng tiến độ (tôn trọng `prefers-reduced-motion`), chuông Web Audio API, chặn quay lại trạm trước, hủy lượt trả ngay kết quả tạm (không lưu lịch sử).
- **Ba chế độ thi:**
  - **Viết giấy (mặc định):** tự chấm Đúng/Sai sau khi hết lượt.
  - **Gõ tay:** nhập đáp án trực tiếp, tự động chấm theo nghĩa (chấp nhận viết tắt, sai chính tả nhẹ và dấu tiếng Việt, chặt với các cặp đối nghĩa giải phẫu).
  - **Trắc nghiệm:** 4 lựa chọn xáo trộn với đáp án nhiễu nâng cao cùng nhóm cấu trúc, chấm tự động.
- **Lịch sử & Ôn lại trạm sai:** lưu lượt đã chấm, biểu đồ điểm theo thời gian, ôn lại trạm sai (rời danh sách sai sau 2 lượt liên tiếp làm đúng toàn bộ).
- **Giao diện & chủ đề:** mặc định giao diện **Giáng sinh (Noel)** kèm hiệu ứng tuyết rơi mềm mượt (có nút bật/tắt tuyết rơi và nút chuyển nhanh về giao diện **Mặc định** xanh blueprint bất cứ lúc nào).
- **Bộ trạm mặc định:** tích hợp sẵn 3 bộ giải phẫu (tổng 40 trạm sẵn sàng):
  - **Bộ 1 — Giải phẫu Đầu Mặt Cổ:** 27 hình ảnh đã cắt nền (14 trạm sẵn sàng có đáp án và 13 trạm nháp).
  - **Bộ 2 — Chạy trạm giải phẫu (Xương, Cơ nhai & Mạch máu):** 19 hình ảnh sạch chữ với 187 đáp án chi tiết.
  - **Bộ 3 — Test nội bộ 2026 - Đề 2 (FA Quiz):** 7 hình ảnh đánh số với 177 đáp án chi tiết.

## Ghi công tài nguyên
- Hoạt ảnh linh vật pixel-art: [Clawd 400](https://github.com/khiqwq/clawd-400) by 风花叶 — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
