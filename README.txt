YOUTUBE DUAL ACCOUNT SYNC (A <-> B)
====================================

Tinh nang chinh:
- Dong bo 2 chieu A <-> B: xem video tren Chrome Profile nay qua 5 giay, Profile kia tu mo tab nen (tat tieng) phat ~18 giay de tinh lich su xem roi tu dong dong tab.
- Co che xac nhan tu dong (`in_flight` + `/ack`): server chi danh dau video vao `recent_seen` sau khi tab nen da mo du 18 giay va extension gui `/ack`. Neu tat Chrome som, dong tab hoac mat mang truoc 18 giay, server tu phat lai video do sau 60 giay.
- Luu hang doi va trang thai `in_flight` ra file `sync_state.json`: tat may/tat trinh duyet khong bi mat hang doi cho dong bo bu.
- Quet lich su xem (gom ca video xem tren dien thoai/TV qua `feed/history`): trong popup Extension, chon so ngay (Hom nay, 2 ngay, 3 ngay, 7 ngay, toi da 30 ngay / 30 lan cuon) roi bam nut quet de lay video da xem tren tai khoan hien tai gui sang tai khoan con lai.
- Popup hien thi truc tiep video dang phat ngam (dem nguoc tung giay) va so video dang cho xac nhan (`+1 dang phat`) cua tung tai khoan A/B.

------------------------------------
1. TREN WINDOWS:
- Giai nen thu muc youtube-dual-sync vao 1 cho co dinh (vi du D:\Tools\youtube-dual-sync).
- Chay `setup_windows.bat` de tu dong tao shortcut Desktop, Startup va tuy chon mo 2 Chrome Profile.
- Khi cap nhat code moi tu may khac: giu nguyen `sync_state.json` cu (neu muon giu lich su), ghi de code moi, khoi dong lai `start_server.bat` va bam Reload extension trong Chrome.

2. TREN LINUX / UBUNTU:
- Giai nen thu muc youtube-dual-sync vao 1 cho co dinh (vi du ~/Tools/youtube-dual-sync).
- Mo Terminal trong thu muc do va chay:
    chmod +x setup_linux.sh start_server.sh
    ./setup_linux.sh
- Script se tu them server vao Autostart (~/.config/autostart/youtube-dual-sync.desktop), tao shortcut Desktop (neu co) va tuy chon tu mo 2 Chrome Profile khi dang nhap.

3. CAI EXTENSION TREN CHROME (CHUNG CHO CA WINDOWS & UBUNTU):
- Tren ca 2 Chrome Profile, vao `chrome://extensions/`
- Bat "Developer mode" (Che do danh cho nha phat trien)
- Bam "Load unpacked" -> chon thu muc `extension` ben trong thu muc nay.
- Bam icon Extension -> Profile 1 chon "Tai khoan A", Profile 2 chon "Tai khoan B".
- Luu y:
  + Moi Chrome Profile chi nen giu CO DINH 1 email YouTube (extension nhan dien theo vai tro A/B cua Chrome Profile, khong nhan dien theo email dang nhap tren trang YouTube).
  + Neu co tab YouTube mo san tu truoc khi cai/reload Extension, hay bam F5 tai lai tab do.
  + Khi chon "Gan day (toi da 30 ngay / 30 lan cuon)", extension se tu cuon trang lich su toi da 30 lan (moi lan 1,2 giay) va tu dung som neu da cham cuoi trang hoac du 30 nhom ngay.
