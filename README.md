# YouTube Dual Account Sync (A ↔ B)

Đồng bộ lịch sử xem YouTube **2 chiều** giữa **2 Chrome Profile (A ↔ B)** bằng Python server cục bộ và Chrome Extension (MV3).

- Không cần API key, không cần Google OAuth, chỉ chạy cục bộ trên `127.0.0.1:18765`.
- Không cần cài thêm thư viện Python (chỉ dùng thư viện chuẩn của Python 3).
- Hỗ trợ cả **Windows** và **Linux / Ubuntu**.

---

## Tính năng chính

- **Đồng bộ 2 chiều tự động (`A ↔ B`):** Xem video thường (`/watch?v=...`) hoặc Shorts (`/shorts/...`) trên Chrome Profile này quá **5 giây**, Profile kia tự mở tab nền (tắt tiếng) phát **~18 giây** để YouTube ghi nhận lịch sử xem rồi tự đóng tab khi hết hàng đợi.
- **Chống mất video (`in_flight` + `/ack`):** Server chỉ đánh dấu video vào `recent_seen` sau khi tab nền mở đủ 18 giây và extension gửi xác nhận `POST /ack`. Nếu Chrome tắt sớm, đóng tab hoặc mất mạng trước 18 giây, server tự phát lại video đó sau **60 giây**.
- **Lưu trạng thái bền vững (`sync_state.json`):** Hàng đợi và trạng thái `in_flight` được ghi ra file; tắt máy hoặc tắt trình duyệt không bị mất video chờ đồng bộ bù.
- **Đồng bộ bù từ điện thoại / TV (`feed/history`):** Trong popup extension, chọn khoảng thời gian (Hôm nay, 2 ngày, 3 ngày, 7 ngày, tối đa 30 ngày / 30 lần cuộn) rồi bấm nút quét để lấy video đã xem trên tài khoản hiện tại gửi sang tài khoản còn lại theo đúng thứ tự **cũ → mới**.
- **Popup theo dõi trực tiếp:** Hiển thị trạng thái server, hàng đợi `A`/`B`, trạng thái `(+1 đang phát)` khi có video `in_flight`, và khung `▶ Đang phát ngầm` đếm ngược từng giây.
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
        ├── Mở tab nền tắt tiếng (?yt_sync=1), phát ~18 giây
        └── Tab vẫn mở đủ 18 giây ───────────────────► POST /ack (đánh dấu xong)
            (nếu đóng sớm / lỗi mạng: tự phát lại sau 60 giây)
```

### Danh sách endpoint (`server.py`)
| Endpoint | Mô tả |
|---|---|
| `GET /status` | Trả về `ok`, `queueA`, `queueB`, `inFlightA`, `inFlightB` |
| `GET /next?profile=A\|B` | Lấy video tiếp theo (hoặc phát lại `in_flight` quá 60s) |
| `POST /report` | Báo 1 video vừa xem từ `A` hoặc `B` |
| `POST /report_batch` | Báo danh sách video vừa quét từ `feed/history` |
| `POST /ack` | Xác nhận video đã phát đủ 18s để ghi vào `recent_seen` |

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

### Đồng bộ bù video đã xem trên điện thoại / TV
1. Mở popup extension trên Profile của tài khoản đã xem video trên điện thoại/TV.
2. Chọn khoảng thời gian ở mục **Đồng bộ bù video đã xem**:
   - `Hôm nay`
   - `2 ngày gần nhất (Hôm nay & Hôm qua)`
   - `3 ngày gần nhất`
   - `7 ngày gần nhất`
   - `Gần đây (tối đa 30 ngày / 30 lần cuộn)` — tự dừng sớm nếu chạm cuối lịch sử hoặc đủ 30 nhóm ngày.
3. Bấm **Quét lịch sử A → gửi sang B** (hoặc ngược lại).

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
- Video được đánh dấu `recent_seen` tối đa **500 video/tài khoản**. Nếu muốn quét đồng bộ lại hoàn toàn từ đầu, hãy tắt server, xóa `sync_state.json` rồi mở lại server.
