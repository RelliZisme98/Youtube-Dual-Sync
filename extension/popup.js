const btnA = document.getElementById("btnA");
const btnB = document.getElementById("btnB");
const btnToggle = document.getElementById("btnToggle");
const btnScan = document.getElementById("btnScan");
const btnSeed = document.getElementById("btnSeed");
const scanDays = document.getElementById("scanDays");
const scanHint = document.getElementById("scanHint");
const nowPlaying = document.getElementById("nowPlaying");
const statusText = document.getElementById("statusText");

function otherProfile(profile) {
  return profile === "A" ? "B" : "A";
}

function getScanButtonLabel(profile) {
  return `2. Quét ${profile} → gửi video mới sang ${otherProfile(profile)}`;
}

function getSeedButtonLabel(profile) {
  return `1. Nạp lịch sử ${profile} (chỉ lọc trùng)`;
}

async function render() {
  const {
    profile,
    enabled,
    lastScanResult,
    busyUntil,
    lastSyncedVideoId,
    savedScanDays,
  } = await chrome.storage.local.get({
    profile: "A",
    enabled: true,
    lastScanResult: null,
    busyUntil: 0,
    lastSyncedVideoId: null,
    savedScanDays: "1",
  });
  if (document.activeElement !== scanDays) {
    scanDays.value = String(savedScanDays);
  }

  const remainSec = Math.ceil((busyUntil - Date.now()) / 1000);
  if (lastSyncedVideoId && remainSec > 0) {
    nowPlaying.style.display = "block";
    nowPlaying.textContent = `▶ Đang phát ngầm: ${lastSyncedVideoId} (còn ${remainSec}s)`;
  } else {
    nowPlaying.style.display = "none";
  }

  const target = otherProfile(profile);
  btnA.classList.toggle("active", profile === "A");
  btnB.classList.toggle("active", profile === "B");
  btnToggle.textContent = enabled ? "Đang BẬT đồng bộ" : "Đang TẮT đồng bộ";
  btnToggle.classList.toggle("active", enabled);
  scanHint.textContent =
    `Mẹo lọc trùng: Bước 1 chọn 30 ngày để nạp lịch sử ${profile} (không gửi). ` +
    `Bước 2 chỉ chọn Hôm nay / 2–7 ngày để gửi video mới từ ${profile} sang ${target}.`;
  if (!btnScan.disabled) {
    btnScan.textContent = getScanButtonLabel(profile);
  }
  if (!btnSeed.disabled) {
    btnSeed.textContent = getSeedButtonLabel(profile);
  }

  let msg = "";
  try {
    const res = await fetch("http://127.0.0.1:18765/status");
    const data = await res.json();
    const waitA = data.inFlightA ? ` (+1 đang phát)` : "";
    const waitB = data.inFlightB ? ` (+1 đang phát)` : "";
    msg = `Server OK | Chờ phát — A: ${data.queueA}${waitA}, B: ${data.queueB}${waitB}`;
  } catch {
    msg = "Server chưa chạy (hãy mở start_server)";
  }

  if (lastScanResult && Date.now() - lastScanResult.time < 600000) {
    if (lastScanResult.ok) {
      if (lastScanResult.mode === "seed") {
        msg +=
          `\nLần nạp gần nhất: thấy ${lastScanResult.foundCount} video, lưu thêm ${lastScanResult.addedCount} video` +
          (lastScanResult.prunedCount ? `, loại ${lastScanResult.prunedCount} video trùng khỏi hàng đợi.` : ".");
      } else {
        msg += `\nLần quét gần nhất: tìm thấy ${lastScanResult.foundCount} video, đã thêm ${lastScanResult.queuedCount} video mới vào hàng đợi.`;
      }
    } else {
      msg += `\nQuét thất bại (${lastScanResult.error || "lỗi"}).`;
    }
  }
  statusText.textContent = msg;
  statusText.style.whiteSpace = "pre-line";
}

btnA.addEventListener("click", async () => {
  await chrome.storage.local.set({ profile: "A" });
  render();
});

btnB.addEventListener("click", async () => {
  await chrome.storage.local.set({ profile: "B" });
  render();
});

btnToggle.addEventListener("click", async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await chrome.storage.local.set({ enabled: !enabled });
  render();
});

scanDays.addEventListener("change", async () => {
  await chrome.storage.local.set({ savedScanDays: scanDays.value });
});

async function triggerScan(mode) {
  const { profile } = await chrome.storage.local.get({ profile: "A" });
  const days = Number(scanDays.value) || 1;
  btnScan.disabled = true;
  btnSeed.disabled = true;
  if (mode === "seed") {
    btnSeed.textContent = "Đang mở lịch sử để nạp lọc trùng...";
  } else {
    btnScan.textContent = "Đang mở trang lịch sử để quét...";
  }
  await chrome.storage.local.set({ savedScanDays: String(days) });
  await chrome.runtime.sendMessage({ type: "SCAN_HISTORY", maxDays: days, mode });
  setTimeout(() => {
    btnScan.disabled = false;
    btnSeed.disabled = false;
    btnScan.textContent = getScanButtonLabel(profile);
    btnSeed.textContent = getSeedButtonLabel(profile);
    render();
  }, 4000);
}

btnScan.addEventListener("click", () => triggerScan("sync"));
btnSeed.addEventListener("click", () => triggerScan("seed"));

render();
setInterval(render, 1000);
