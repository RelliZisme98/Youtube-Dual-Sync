const btnA = document.getElementById("btnA");
const btnB = document.getElementById("btnB");
const btnToggle = document.getElementById("btnToggle");
const btnScan = document.getElementById("btnScan");
const scanDays = document.getElementById("scanDays");
const scanHint = document.getElementById("scanHint");
const nowPlaying = document.getElementById("nowPlaying");
const statusText = document.getElementById("statusText");

function otherProfile(profile) {
  return profile === "A" ? "B" : "A";
}

function getScanButtonLabel(profile) {
  return `Quét lịch sử ${profile} → gửi sang ${otherProfile(profile)}`;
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
    `Lấy video đã xem trên tài khoản ${profile} (gồm cả điện thoại/TV) ` +
    `để tự phát ngầm & lưu lịch sử bên tài khoản ${target}.`;
  if (!btnScan.disabled) {
    btnScan.textContent = getScanButtonLabel(profile);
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
      msg += `\nLần quét gần nhất: tìm thấy ${lastScanResult.foundCount} video, đã thêm ${lastScanResult.queuedCount} video mới vào hàng đợi.`;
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

btnScan.addEventListener("click", async () => {
  const { profile } = await chrome.storage.local.get({ profile: "A" });
  btnScan.disabled = true;
  btnScan.textContent = "Đang mở trang lịch sử để quét...";
  const days = Number(scanDays.value) || 1;
  await chrome.storage.local.set({ savedScanDays: String(days) });
  await chrome.runtime.sendMessage({ type: "SCAN_HISTORY", maxDays: days });
  setTimeout(() => {
    btnScan.disabled = false;
    btnScan.textContent = getScanButtonLabel(profile);
    render();
  }, 4000);
});

render();
setInterval(render, 1000);
