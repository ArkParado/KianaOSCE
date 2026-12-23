# KianaOSCE — Ôn Thi Chạy Trạm (OSPE / OSCE Simulator)

Ứng dụng web mô phỏng kỳ thi **chạy trạm Giải phẫu (OSPE / OSCE, 45 giây/trạm)** cho sinh viên Y khoa — thiết kế theo **Material Design 3** với font **Google Sans**, giao diện hoàn toàn bằng tiếng Việt, hỗ trợ **Ôn thi Offline (PWA + IndexedDB)** lẫn **Thi đấu Online theo phòng thực tế (Cloudflare Workers + Durable Objects)**.

> **Truy cập ngay không cần cài đặt:** **https://arkparado.github.io/KianaOSCE/**

---

## Điểm nổi bật

### 1. Chế độ Thi đấu Online (Mô phỏng phòng thi băng chuyền 20 người)
Chạy trên **Cloudflare Workers + Durable Objects (WebSocket realtime)** tại `https://kiana-osce-room-worker.arkparado.workers.dev`:
- **Tạo & vào phòng chỉ bằng mã mời 6 ký tự** hoặc link chia sẻ `?room=XXXXXX` (không cần đăng nhập, không cần chung mạng LAN).
- **Tối đa 20 thí sinh (`P1..P20`) + tùy chọn Giám thị (`GT`):** Host có thể chọn vừa quản lý vừa thi (`P1`), hoặc tách thành **Chỉ làm Giám thị** để theo dõi toàn bộ phòng thi trên máy chiếu.
- **Động cơ băng chuyền & Fog-of-War chống lộ đề:** 10 trạm cố định bị ẩn cho tới khi `P1` bước vào mở từng trạm; ở mỗi trạm, mỗi thí sinh nhận ngẫu nhiên 1 số hiệu chi tiết trên hình để tránh nhìn bài nhau. Ai xong trạm cuối vào **Hàng chờ sau thi (`post_wait`)** cho tới khi thí sinh cuối hoàn thành.
- **Đếm ngược 30 giây, Bục vinh danh Top 3 & Top "Câu tử thần":** Host có thể Skip đếm ngược; hiển thị **Bục vinh danh Top 3** kèm chân dung Clawd, **xuất ảnh bảng điểm PNG** hoặc sao chép nhanh gửi Zalo, thống kê **Top câu tử thần cả phòng** (tỷ lệ sai & đáp án hay nhầm nhất), và nút **"Lưu câu sai vào Ôn lại Offline"** đồng bộ thẳng vào IndexedDB.
- **Tổ chức thi bằng bộ đề tự tạo & Lọc nhóm cấu trúc:** Host có thể nén và nạp trực tiếp bộ trạm tự tạo từ máy (tối đa 20 hình, ảnh lưu tách biệt trong SQLite Durable Object) lên phòng Online; hỗ trợ lọc nhanh theo nhóm cấu trúc (*Mạch máu*, *Thần kinh*, *Xương & Mốc*, *Cơ & Tuyến*).
- **Chế độ Máy chiếu (Projector Mode) cho Giám thị:** Giao diện toàn màn hình nền tối tương phản cao với đồng hồ 45s cỡ lớn, lưới băng chuyền trực tiếp và chuông phòng học dùng chung.
- **Chat hàng chờ phong cách Disco Elysium + 400 GIF Clawd:**
  - Chỉ người đã về đích (`post_wait`) và Giám thị được gửi/nhận tin nhắn — thí sinh đang thi tuyệt đối không nhận gói tin (chống lộ đề ở cấp server, chỉ giữ tối đa 50 tin trong RAM và tự xóa sạch khi qua vòng mới).
  - Mỗi slot `P1..P20` / `GT` có chân dung GIF Clawd riêng không trùng nhau theo mã phòng kèm khung màu nhấn, nút phản hồi nhanh 1 chạm và bộ chọn 400 GIF Clawd phân trang + tìm kiếm.
- **Bền bỉ khi rớt mạng / F5 & tự dọn phòng:** Tự động kết nối lại bằng `playerToken` đúng vị trí trạm đang thi; chuyển quyền Host tự động khi Host mất kết nối; tự động dọn dữ liệu phòng hết hạn sau 24 giờ không hoạt động (Durable Object Alarm TTL). Hỗ trợ điều khiển bàn phím laptop (`1–4` / `A–D` / `Enter`) và thanh chọn nhanh ngay dưới đáy Lightbox khi đang zoom ảnh trên điện thoại.

### 2. Chế độ Ôn tập Offline (PWA)
- **Hoạt động 100% offline** sau lần mở đầu tiên; toàn bộ bộ trạm, ảnh và lịch sử thi lưu cục bộ trong trình duyệt qua **IndexedDB (Dexie)**.
- **Ba chế độ làm bài:**
  - **Viết giấy (mặc định):** Không hiện ô nhập khi đang thi; hết lượt mới mở đáp án và ô che để tự chấm Đúng/Sai.
  - **Gõ tay thông minh:** Tự động chấm theo nghĩa bằng thuật toán mờ (Damerau-Levenshtein) — chấp nhận gõ không dấu, viết tắt phổ biến (`ĐM`, `TM`, `TK VII`, `TK V1–V3`), bỏ từ phụ sách giáo khoa, nhưng chặt với các cặp đối nghĩa giải phẫu (`trước/sau`, `trong/ngoài`, `trên/dưới`, `nông/sâu`, `động mạch/tĩnh mạch`).
  - **Trắc nghiệm nâng cao:** 4 đáp án xáo trộn lấy nhiễu cùng nhóm cấu trúc giải phẫu để tránh loại trừ quá dễ.
- **Đồng hồ chuẩn xác 45 giây/trạm:** Tính theo mốc thời gian thực (không lệch khi chuyển tab), đếm ngược 3 giây, cảnh báo 10 giây cuối, chuông **Web Audio API**, chặn quay lại trạm trước, tùy chọn chế độ tăng tốc (skip nhanh khi tự luyện), hủy lượt trả ngay kết quả tạm không tính vào lịch sử.
- **Soi ảnh chi tiết (Lightbox Zoom):** Phóng to ảnh giải phẫu tới 500%, kéo di chuyển mượt trên cả chuột lẫn cảm ứng điện thoại.
- **Chế độ "Học hình tự do" (Flashcard) & Lọc nhóm cấu trúc:** Lật đáp án từng chi tiết không tính giờ (hỗ trợ phím `← / →` chuyển hình, `Space` lật tất cả, đánh dấu trạm cần ôn) và lọc nhanh theo *Mạch máu / Thần kinh / Xương & Mốc / Cơ & Tuyến* ở cả Ôn tự do lẫn Chạy trạm 45s.
- **Tối ưu tốc độ tải 4G:** Tự động lazy-load `@excalidraw/excalidraw` và các màn hình phụ theo nhu cầu, giữ bản tải đầu tiên gọn nhẹ khi mở link mời trên điện thoại.
- **Quản lý bộ trạm & Excalidraw:** Thêm/sửa/xóa/nhân bản/sắp xếp; tải hàng loạt ảnh thành trạm nháp; đặt mũi tên, số chỉ điểm và ô che nhãn đáp án không phá ảnh gốc; sao lưu/khôi phục toàn bộ dữ liệu ra 1 file `.json`; nhập trực tiếp file `.excalidraw` và `.excalidrawlib`.
- **Lịch sử & Ôn lại trạm sai:** Biểu đồ tiến độ điểm số theo thời gian; tự động gom các trạm từng làm sai vào danh sách ôn lại (chỉ rời danh sách khi làm đúng toàn bộ 2 lượt liên tiếp).

### 3. Kho đề tích hợp sẵn & Giao diện
- **3 bộ đề Giải phẫu (40 trạm sẵn sàng, 472 chi tiết khi bật Trộn full):**
  1. **Bộ 1 — Giải phẫu Đầu Mặt Cổ:** 27 hình đã cắt nền (14 trạm sẵn sàng có đáp án + 13 trạm nháp).
  2. **Bộ 2 — Chạy trạm giải phẫu (Xương, Cơ nhai & Mạch máu):** 19 hình sạch chữ với 187 chi tiết.
  3. **Bộ 3 — Test nội bộ 2026 - Đề 2 (FA Quiz):** 7 hình đánh số với 177 chi tiết.
- **Chủ đề & hoạt ảnh:** Mặc định chủ đề **Giáng sinh (Noel)** kèm tuyết rơi có nút bật/tắt và hiệu ứng chuyển theme mượt sang giao diện **Blueprint mặc định**; tôn trọng `prefers-reduced-motion`; tối ưu responsive từ màn hình điện thoại `375px` tới máy chiếu `1920px`.

---

## Cấu trúc thư mục

```text
├── src/
│   ├── components/        # UI chung (Layout MD3, Lightbox zoom, tuyết rơi, biểu đồ...)
│   ├── db/                # IndexedDB (Dexie) & dữ liệu khởi tạo 3 bộ đề
│   ├── online/            # Giao diện Thi đấu Online (Hub, Lobby, Exam, Reveal, WaitRoomChat, ClawdSlotAvatar)
│   ├── shared/            # Logic dùng chung Frontend & Worker (conveyorEngine, grading, defaultCatalog, waitChat, clawdGifCatalog)
│   ├── utils/             # Âm thanh chuông, Excalidraw import, MCQ/typing helpers
│   └── __tests__/         # Unit tests (Vitest)
├── worker/                # Cloudflare Worker + Durable Object (ExamRoomDO SQLite)
├── public/                # Ảnh giải phẫu tối ưu & kho 400 GIF Clawd (runtime-cached)
└── .github/workflows/     # CI tự động chạy test & deploy GitHub Pages
```

---

## Cài đặt & phát triển cục bộ

### Yêu cầu
- Node.js 20+ và npm.

### 1. Chạy Frontend
```bash
npm install
npm run dev          # http://localhost:5173 (mặc định nối Worker ở http://localhost:8787)
npm test             # Chạy unit tests (Vitest)
npm run build        # Kiểm tra TypeScript + đóng gói PWA vào dist/
npm run preview      # Chạy thử bản build tại http://localhost:4173
```

### 2. Chạy & Deploy Backend Thi đấu Online (Cloudflare Worker)
```bash
cd worker
npm install
npm run dev          # Chạy local Worker + Durable Object tại http://127.0.0.1:8787
npm run typecheck    # Kiểm tra TypeScript cho Worker
npx wrangler login   # Đăng nhập Cloudflare (chỉ cần làm 1 lần)
npm run deploy       # Deploy lên *.workers.dev
```

> Khi build Frontend trỏ tới Worker tùy chỉnh, thiết lập biến môi trường `VITE_ONLINE_SERVER_URL=https://<your-worker>.workers.dev` (hoặc truyền tạm qua URL `?server=...`).

---

## Công nghệ sử dụng
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Material Web (`@material/web`), Google Sans, Dexie (IndexedDB), `@excalidraw/excalidraw`, `vite-plugin-pwa`.
- **Realtime Backend:** Cloudflare Workers, Durable Objects (SQLite storage + WebSocket Hibernation), Wrangler.
- **Kiểm thử:** Vitest + `fake-indexeddb` + `jsdom`.

## Ghi công tài nguyên
- Hoạt ảnh linh vật pixel-art & bộ 400 GIF hàng chờ: [Clawd 400](https://github.com/khiqwq/clawd-400) by 风花叶 — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
