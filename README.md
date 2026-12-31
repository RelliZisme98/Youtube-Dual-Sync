# YouTube Dual Account Sync (A ↔ B)

Đồng bộ lịch sử xem YouTube **2 chiều** giữa **2 Chrome Profile (A ↔ B)** bằng Python server cục bộ và Chrome Extension (MV3).

- Không cần API key, không cần Google OAuth, chỉ chạy cục bộ trên `127.0.0.1:18765`.
- Không cần cài thêm thư viện Python (chỉ dùng thư viện chuẩn của Python 3).
- Hỗ trợ cả **Windows** và **Linux / Ubuntu**.

---

## Tính năng chính

- **Đồng bộ 2 chiều tự động (`A ↔ B`):** Xem video thường (`/watch?v=...`) hoặc Shorts (`/shorts/...`) trên Chrome Profile này quá **5 giây**, Profile kia tự mở **1 cửa sổ popup nhỏ không cướp focus** (`type: "popup", focused: false`, tắt tiếng) phát tối thiểu **12 giây thật** (bỏ qua quảng cáo) để Chrome không chặn tải media (`readyState=0`) và YouTube ghi nhận lịch sử xem. Tự đóng cửa sổ khi hết hàng đợi.
- **Chống mất video & chống kẹt (`VIDEO_PLAYED` + `in_flight` + `/ack`):** Trên cửa sổ popup `?yt_sync=1`, `content.js` ghi nhớ `syncTabVideoId` (kể cả khi YouTube xóa `&yt_sync=1` khỏi URL), lắng nghe `timeupdate`/`playing`/`ended`, chỉ cộng dồn khi video chính thực sự chạy (`!video.paused`, không phải `.ad-showing`). Đủ **12 giây** (hoặc hết video ngắn ≥ 2s) mới gửi `VIDEO_PLAYED` để `background.js` gọi `POST /ack`. Gặp video riêng tư/đã xóa/không có sẵn thì tự bỏ qua và `/ack` luôn. Nếu quá **55 giây** chưa xong hoặc đóng sớm, server tự phát lại sau **75 giây**.
- **Lưu trạng thái & log bền vững:** Hàng đợi, `in_flight` và `recent_seen` (**tối đa 5.000 video/tài khoản**) lưu vào `sync_state.json`; `server.py` tự ghi log có timestamp trực tiếp vào `server.log` (kể cả khi chạy qua Autostart).
- **Lọc trùng thông minh 2 bước (`POST /seed` + `feed/history`):**
  - **Bước 1 (`1. Nạp lịch sử A/B`):** Quét lịch sử YouTube thật vào `recent_seen` (chỉ lưu, **không gửi sang bên kia**), đồng thời tự loại ngay các video đã xem trùng khỏi hàng đợi đang chờ (`prunedCount`).
  - **Bước 2 (`2. Quét A/B → gửi video mới`):** Chỉ đẩy những `videoId` chưa có trong `recent_seen` của tài khoản còn lại.
  - Tab quét mở ở chế độ `active: true` để Chrome không bóp hiệu năng cuộn vô hạn của YouTube, kết hợp 3 cách cuộn (`scrollIntoView`, `window.scrollTo`, `body.scrollTop`), tối đa 100 lần cuộn và dừng sớm khi đủ `maxDays` nhóm ngày hoặc 3 lần cuộn liên tiếp không tải thêm.
- **Hiển thị trạng thái trực tiếp:**
  - Popup hiển thị kết nối server, hàng đợi `A`/`B`, trạng thái `(+1 đang phát)` khi có video `in_flight`, và khung `▶ Đang phát ngầm` đếm ngược.
  - Nhãn nổi góc trên bên phải trang YouTube (`#yt-dual-sync-badge`) báo tiến độ cuộn lịch sử và số giây phát thật (`0/12s`).
- **Tự khởi chạy khi đăng nhập:** Có sẵn script cài đặt cho cả Windows (`setup_windows.bat`) và Ubuntu (`setup_linux.sh`), kèm tùy chọn tự mở sẵn 2 Chrome Profile.

---

## Cách hoạt động

```text
[Chrome Profile A] ──(xem > 5s / quét feed/history)──► POST /report | /report_batch
                                                                  │
                                                                  ▼
                                                   [server.py :127.0.0.1:18765]
                                                   Lưu queues, in_flight, recent_seen
                                                   vào sync_state.json
                                                                  │
[Chrome Profile B] ◄──(poll mỗi 5s / alarm 30s)────── GET /next?profile=B
        │
        ├── Mở tab nền tắt tiếng (?yt_sync=1), phát thật ≥ 12s (bỏ qua quảng cáo)
        └── Đủ 12s thực tế (VIDEO_PLAYED) ───────────► POST /ack (đánh dấu xong)
            (quá 45s chưa xong / đóng sớm: server tự phát lại sau 60 giây)
```

### Danh sách endpoint (`server.py`)
| Endpoint | Mô tả |
|---|---|
| `GET /status` | Trả về `ok`, `queueA`, `queueB`, `inFlightA`, `inFlightB` |
| `GET /next?profile=A\|B` | Lấy video tiếp theo (hoặc phát lại `in_flight` quá 60s) |
| `POST /report` | Báo 1 video vừa xem từ `A` hoặc `B` |
| `POST /report_batch` | Báo danh sách video vừa quét từ `feed/history` |
| `POST /seed` | Chỉ nạp danh sách `videoId` vào `recent_seen` (không gửi sang bên kia) và tự loại trùng khỏi hàng đợi đang chờ |
| `POST /ack` | Xác nhận video đã phát đủ 12s (hoặc video lỗi) để ghi vào `recent_seen` |

---

## Hướng dẫn cài đặt

### 1. Trên Windows
1. Giải nén (hoặc `git clone`) vào một thư mục cố định, ví dụ `D:\Tools\youtube-dual-sync`.
2. Chạy `setup_windows.bat` để:
   - Kiểm tra Python 3.
   - Tạo shortcut Desktop và thêm `start_server.bat` vào Windows Startup.
   - (Tùy chọn) Liệt kê Chrome Profile để tự mở 2 Profile A & B khi bật máy.

### 2. Trên Linux / Ubuntu
1. Giải nén (hoặc `git clone`) vào một thư mục cố định, ví dụ `~/Tools/youtube-dual-sync`.
2. Mở Terminal tại thư mục đó và chạy:
   ```bash
   chmod +x setup_linux.sh start_server.sh
   ./setup_linux.sh
   ```
3. Script sẽ tự:
   - Kiểm tra `python3`.
   - Thêm server chạy ngầm vào Autostart (`~/.config/autostart/youtube-dual-sync.desktop`).
   - Tạo shortcut ngoài Desktop (`~/Desktop/YouTube Dual Sync.desktop`, nếu có thư mục Desktop).
   - (Tùy chọn) Liệt kê Chrome Profile để tự mở 2 Profile A & B khi đăng nhập.

### 3. Cài Extension trên Chrome (chung cho Windows & Ubuntu)
1. Trên **cả 2 Chrome Profile**, mở `chrome://extensions/`.
2. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
3. Bấm **Load unpacked** (Tải tiện ích đã giải nén) → chọn thư mục `extension/`.
4. Bấm icon Extension trên thanh công cụ:
   - Profile 1 chọn **Tài khoản A**.
   - Profile 2 chọn **Tài khoản B**.
5. Nếu có tab YouTube mở sẵn từ trước khi cài/reload extension, hãy bấm **F5** để nạp script mới.

---

## Hướng dẫn sử dụng

### Đồng bộ tự động khi xem trên máy tính
Chỉ cần mở YouTube (hoặc app PWA YouTube gắn với từng Chrome Profile) và xem bình thường. Khi video/Shorts phát qua **5 giây**, Profile kia sẽ tự mở tab nền tắt tiếng và phát **~18 giây**.

### Đồng bộ bù video đã xem trên điện thoại / TV (quy tắc 2 bước)
> **Mẹo lọc trùng chuẩn:** Phạm vi **Bước 1 (Nạp)** luôn nên **lớn hơn** phạm vi **Bước 2 (Gửi)** để tránh phát lại video bên kia từng xem trước đó.

1. **Bước 1 — Nạp lịch sử lọc trùng (làm trên cả A & B):**
   - Chọn `Gần đây (tối đa 30 ngày / 100 lần cuộn)`.
   - Bấm **`1. Nạp lịch sử A (chỉ lọc trùng)`** (đợi tab đóng).
   - Sang Profile B bấm **`1. Nạp lịch sử B (chỉ lọc trùng)`** (đợi tab đóng).
   - Server tự nạp vào `recent_seen` (tối đa 5.000 video/bên) và gạt sạch video trùng khỏi hàng đợi đang chờ (nếu có).
2. **Bước 2 — Quét & gửi video mới:**
   - Chọn phạm vi ngắn hơn: `Hôm nay`, `2 ngày` hoặc `7 ngày`.
   - Bấm **`2. Quét A → gửi video mới sang B`** (hoặc ngược lại).
   - Server chỉ xếp hàng những `videoId` chưa có trong `recent_seen` của tài khoản kia.

### Cách kiểm tra server đang hoạt động
Mở trình duyệt vào `http://127.0.0.1:18765/status` hoặc chạy:
```bash
curl http://127.0.0.1:18765/status
```
Kết quả mẫu:
```json
{"ok": true, "queueA": 0, "queueB": 0, "inFlightA": null, "inFlightB": null}
```

---

## Cập nhật code giữa các máy

- **Không commit / không ghi đè** các file cục bộ: `sync_state.json`, `server.log`, `__pycache__/`, `.idea/`.
- Khi cập nhật code mới trên máy đã dùng:
  1. Giữ nguyên `sync_state.json` cũ (nếu muốn giữ lịch sử đã đồng bộ).
  2. `git pull` hoặc giải nén code mới đè lên.
  3. Khởi động lại server (`start_server.bat` / `start_server.sh`).
  4. Vào `chrome://extensions/` trên cả 2 Profile → bấm **Reload (↻)** → bấm **F5** các tab YouTube đang mở sẵn.

---

## Lưu ý quan trọng

- **Mỗi Chrome Profile nên giữ cố định 1 email YouTube.** Extension phân biệt theo vai trò **A / B** bạn chọn trong từng Chrome Profile, **không** kiểm tra email đang đăng nhập trên trang YouTube.
- Nếu lỡ dùng app YouTube PWA trên Ubuntu, hãy kiểm tra shortcut đó gắn với `--profile-directory=...` nào để không nhầm tài khoản.
- Video được đánh dấu `recent_seen` tối đa **5.000 video/tài khoản**. Nếu muốn quét đồng bộ lại hoàn toàn từ đầu, hãy tắt server, xóa `sync_state.json` rồi mở lại server.
