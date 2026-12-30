#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
START_SH="$BASE_DIR/start_server.sh"
EXT_DIR="$BASE_DIR/extension"
AUTOSTART_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
DESKTOP_DIR="$HOME/Desktop"

chmod +x "$START_SH"

echo "=== CAI DAT YOUTUBE DUAL SYNC (LINUX/UBUNTU) ==="

# 1. Kiem tra Python 3
if command -v python3 >/dev/null 2>&1; then
    echo "[OK] Da co Python 3: $(command -v python3) ($(python3 --version))"
else
    echo "[!] Chua tim thay python3. Hay cai python3 (sudo apt install python3) roi chay lai."
    exit 1
fi

# 2. Them server chay ngam vao Autostart
mkdir -p "$AUTOSTART_DIR"
SERVER_AUTOSTART="$AUTOSTART_DIR/youtube-dual-sync.desktop"
cat > "$SERVER_AUTOSTART" <<EOF
[Desktop Entry]
Type=Application
Name=YouTube Dual Sync Server
Comment=Background sync server for YouTube Dual Account Sync (A <-> B)
Exec="$START_SH"
Path=$BASE_DIR
Terminal=false
X-GNOME-Autostart-enabled=true
EOF
echo "[OK] Da them server vao Autostart: $SERVER_AUTOSTART"

# 3. Tao shortcut ngoai Desktop (neu co)
if [ -d "$DESKTOP_DIR" ]; then
    DESKTOP_SC="$DESKTOP_DIR/YouTube Dual Sync.desktop"
    cat > "$DESKTOP_SC" <<EOF
[Desktop Entry]
Type=Application
Name=YouTube Dual Sync
Comment=Start YouTube Dual Account Sync server (A <-> B)
Exec=$START_SH
Path=$BASE_DIR
Terminal=true
Categories=Utility;
EOF
    chmod +x "$DESKTOP_SC"
    echo "[OK] Da tao shortcut tren Desktop: $DESKTOP_SC"
else
    echo "[i] Khong tim thay thu muc Desktop, bo qua buoc tao shortcut."
fi

# 4. Tuy chon tu dong mo 2 Chrome Profile khi dang nhap
CHROME_BIN=""
for candidate in google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$candidate" >/dev/null 2>&1; then
        CHROME_BIN="$(command -v "$candidate")"
        break
    fi
done

LOCAL_STATE=""
for candidate in \
    "$HOME/.config/google-chrome/Local State" \
    "$HOME/.config/chromium/Local State" \
    "$HOME/snap/chromium/common/chromium/Local State"; do
    if [ -f "$candidate" ]; then
        LOCAL_STATE="$candidate"
        break
    fi
done

if [ -n "$CHROME_BIN" ] && [ -n "$LOCAL_STATE" ]; then
    read -r -p $'\nBan co muon tu dong mo 2 Chrome Profile khi dang nhap khong? (y/n): ' ans
    if [[ "$ans" =~ ^[Yy]$ ]]; then
        echo ""
        echo "Danh sach Chrome Profile tren may nay:"
        mapfile -t PROFILE_LINES < <(python3 - "$LOCAL_STATE" <<'PYEOF'
import json, sys
path = sys.argv[1]
with open(path, "r", encoding="utf-8") as f:
    data = json.load(f)
cache = data.get("profile", {}).get("info_cache", {})
for idx, (folder, info) in enumerate(cache.items(), 1):
    name = info.get("name", "")
    email = info.get("user_name", "")
    print(f"{idx}\t{folder}\t{name}\t{email}")
PYEOF
)
        if [ "${#PROFILE_LINES[@]}" -eq 0 ]; then
            echo "[!] Khong tim thay Chrome Profile nao."
        else
            for line in "${PROFILE_LINES[@]}"; do
                IFS=$'\t' read -r idx folder name email <<< "$line"
                echo "  [$idx] $folder | $name | $email"
            done
            echo ""
            read -r -p "Nhap so Index cho Tai khoan A: " pick_a
            read -r -p "Nhap so Index cho Tai khoan B: " pick_b

            get_dir_by_idx() {
                local target="$1"
                for line in "${PROFILE_LINES[@]}"; do
                    IFS=$'\t' read -r idx folder name email <<< "$line"
                    if [ "$idx" = "$target" ]; then
                        printf '%s' "$folder"
                        return 0
                    fi
                done
                return 1
            }

            dir_a="$(get_dir_by_idx "$pick_a" || true)"
            dir_b="$(get_dir_by_idx "$pick_b" || true)"

            if [ -n "$dir_a" ] && [ -n "$dir_b" ]; then
                cat > "$AUTOSTART_DIR/youtube-dual-sync-chrome-a.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Chrome Sync - Account A
Exec="$CHROME_BIN" --profile-directory="$dir_a"
Terminal=false
X-GNOME-Autostart-enabled=true
EOF
                cat > "$AUTOSTART_DIR/youtube-dual-sync-chrome-b.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Chrome Sync - Account B
Exec="$CHROME_BIN" --profile-directory="$dir_b"
Terminal=false
X-GNOME-Autostart-enabled=true
EOF
                echo "[OK] Da them 2 Chrome Profile vao Autostart:"
                echo "     - Tai khoan A: $dir_a"
                echo "     - Tai khoan B: $dir_b"
            else
                echo "[!] So Index khong hop le, bo qua buoc tu mo Chrome."
            fi
        fi
    fi
else
    echo "[!] Khong tim thay Chrome hoac file Local State, bo qua buoc tu mo Chrome."
fi

echo ""
echo "=== BUOC CUOI TREN CHROME ==="
echo "1. Mo chrome://extensions/ tren ca 2 Chrome Profile."
echo "2. Bat 'Developer mode' (Che do danh cho nha phat trien)."
echo "3. Bam 'Load unpacked' (Tai tien ich da giai nen) -> chon thu muc:"
echo "   $EXT_DIR"
echo "4. Bam icon Extension -> chon Tai khoan A o Profile 1 va Tai khoan B o Profile 2."
echo "5. Neu co tab YouTube mo san tu truoc, bam F5 de tai lai."
