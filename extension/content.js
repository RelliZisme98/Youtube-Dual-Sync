(() => {
  const WATCH_DELAY_MS = 5000;
  const REQUIRED_WATCH_SEC = 12;
  let lastReportedId = null;
  let pendingTimer = null;
  let syncPlaybackTimer = null;
  let syncReportedId = null;
  let syncTabVideoId = null;
  let scanStarted = false;

  function safeSendMessage(payload) {
    try {
      if (!chrome?.runtime?.id || typeof chrome.runtime.sendMessage !== "function") {
        return;
      }
      chrome.runtime.sendMessage(payload);
    } catch {
      // Extension was reloaded while this tab stayed open; user can F5 if needed
    }
  }

  function extractVideoIdFromHref(href) {
    if (!href) return null;
    try {
      const u = new URL(href, location.origin);
      if (u.pathname === "/watch") return u.searchParams.get("v");
      if (u.pathname.startsWith("/shorts/")) {
        const parts = u.pathname.split("/").filter(Boolean);
        return parts[1] || null;
      }
    } catch {
      return null;
    }
    return null;
  }

  function getVideoIdFromUrl() {
    const url = new URL(window.location.href);
    if (url.searchParams.get("yt_sync") === "1") {
      const vid = url.searchParams.get("v");
      if (vid) syncTabVideoId = vid;
      return { videoId: vid, isSyncedTab: true };
    }
    if (url.pathname === "/watch") {
      const vid = url.searchParams.get("v");
      // YouTube may strip &yt_sync=1 via history.replaceState after page load
      return { videoId: vid, isSyncedTab: Boolean(vid && vid === syncTabVideoId) };
    }
    if (url.pathname.startsWith("/shorts/")) {
      const parts = url.pathname.split("/").filter(Boolean);
      return { videoId: parts[1] || null, isSyncedTab: false };
    }
    return { videoId: null, isSyncedTab: false };
  }

  function stopSyncedPlaybackMonitor() {
    if (syncPlaybackTimer) {
      clearInterval(syncPlaybackTimer);
      syncPlaybackTimer = null;
    }
  }

  function showStatusBadge(text) {
    let badge = document.getElementById("yt-dual-sync-badge");
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "yt-dual-sync-badge";
      badge.style.cssText = [
        "position: fixed",
        "top: 68px",
        "right: 16px",
        "z-index: 2147483647",
        "background: rgba(20, 20, 20, 0.92)",
        "color: #8be28b",
        "border: 1px solid #355c35",
        "border-radius: 8px",
        "padding: 8px 12px",
        "font: 600 12px/1.4 system-ui, -apple-system, sans-serif",
        "box-shadow: 0 4px 12px rgba(0,0,0,0.35)",
        "pointer-events: none",
      ].join(";");
      (document.body || document.documentElement).appendChild(badge);
    }
    badge.textContent = text;
  }

  function isVideoUnavailable() {
    const errEl = document.querySelector(
      "yt-playability-error-supported-renderers, ytd-player-error-message-renderer, .ytp-error, #reason.ytd-player-error-message-renderer"
    );
    if (!errEl) return false;
    const text = (errEl.textContent || "").toLowerCase();
    return (
      text.includes("video không có sẵn") ||
      text.includes("video riêng tư") ||
      text.includes("đã bị xóa") ||
      text.includes("không còn") ||
      text.includes("video unavailable") ||
      text.includes("private video") ||
      text.includes("has been removed") ||
      text.includes("deleted video") ||
      text.includes("this video isn't available")
    );
  }

  function startSyncedPlaybackMonitor(videoId) {
    if (!videoId || syncReportedId === videoId) return;
    if (syncPlaybackTimer && syncTabVideoId === videoId) return;
    stopSyncedPlaybackMonitor();
    syncTabVideoId = videoId;

    let lastTime = null;
    let watchedSec = 0;
    let currentVideoEl = null;
    let ticks = 0;
    showStatusBadge(`▶ Đồng bộ ${videoId}: đang tải player...`);

    const checkPlayback = () => {
      ticks += 1;
      const current = getVideoIdFromUrl();
      if (current.videoId !== videoId) {
        stopSyncedPlaybackMonitor();
        return;
      }

      if (ticks >= 2 && isVideoUnavailable() && syncReportedId !== videoId) {
        syncReportedId = videoId;
        stopSyncedPlaybackMonitor();
        showStatusBadge(`⏭ Bỏ qua ${videoId}: video riêng tư / không có sẵn`);
        safeSendMessage({
          type: "VIDEO_PLAYED",
          videoId,
          watchedSec: 0,
          unavailable: true,
        });
        return;
      }

      const video = document.querySelector("video");
      if (!video) {
        showStatusBadge(`▶ Đồng bộ ${videoId}: chờ thẻ video...`);
        return;
      }

      if (currentVideoEl !== video) {
        currentVideoEl = video;
        video.addEventListener("timeupdate", checkPlayback);
        video.addEventListener("playing", checkPlayback);
        video.addEventListener("ended", checkPlayback);
      }

      video.muted = true;
      if (video.paused && !video.ended) {
        video.play().catch(() => {});
      }

      const player = document.querySelector(".html5-video-player");
      const isAd = Boolean(player && player.classList.contains("ad-showing"));
      if (isAd) {
        lastTime = null;
        showStatusBadge(`▶ Đồng bộ ${videoId}: đang bỏ qua quảng cáo...`);
        return;
      }

      const curTime = Number(video.currentTime) || 0;
      if (lastTime !== null && !video.paused && video.readyState >= 2 && curTime > lastTime) {
        watchedSec += Math.min(curTime - lastTime, 15);
      }
      lastTime = curTime;
      showStatusBadge(
        `▶ Đồng bộ ${videoId}: ${Math.min(Math.round(watchedSec), REQUIRED_WATCH_SEC)}/${REQUIRED_WATCH_SEC}s` +
        (video.paused ? " (tạm dừng)" : "")
      );

      const doneEnough =
        watchedSec >= REQUIRED_WATCH_SEC || (video.ended && watchedSec >= 2);
      if (doneEnough && syncReportedId !== videoId) {
        syncReportedId = videoId;
        stopSyncedPlaybackMonitor();
        showStatusBadge(`✅ Đồng bộ xong ${videoId} (${Math.round(watchedSec)}s)`);
        safeSendMessage({
          type: "VIDEO_PLAYED",
          videoId,
          watchedSec: Math.round(watchedSec),
        });
      }
    };

    syncPlaybackTimer = setInterval(checkPlayback, 1000);
    checkPlayback();
  }

  async function scanHistoryPage(maxDays, mode = "sync") {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const actionLabel = mode === "seed" ? "nạp lọc trùng" : "quét gửi";
    showStatusBadge(`🔄 Đang đợi YouTube tải lịch sử (${actionLabel})...`);

    // Wait for history sections to render
    for (let i = 0; i < 20; i++) {
      const sections = document.querySelectorAll("ytd-item-section-renderer");
      if (sections.length > 0 && document.querySelector("ytd-item-section-renderer a[href*='/watch'], ytd-item-section-renderer a[href*='/shorts/']")) {
        break;
      }
      await sleep(500);
    }

    // Scroll down to load more day sections
    const scrollRounds = Math.max(10, Math.min(maxDays * 4, 100));
    let unchangedCount = 0;
    for (let i = 0; i < scrollRounds; i++) {
      const sections = document.querySelectorAll("ytd-item-section-renderer");
      const linkCount = document.querySelectorAll(
        "ytd-item-section-renderer a[href*='/watch?v='], ytd-item-section-renderer a[href*='/shorts/']"
      ).length;
      showStatusBadge(
        `🔄 Đang cuộn ${i + 1}/${scrollRounds} | ${sections.length}/${maxDays} nhóm | ~${linkCount} link`
      );

      if (sections.length >= maxDays) break;

      const prevHeight = document.documentElement.scrollHeight;
      const lastSection = sections[sections.length - 1];
      if (lastSection) {
        lastSection.scrollIntoView({ behavior: "instant", block: "end" });
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      if (document.body) {
        document.body.scrollTop = document.body.scrollHeight;
      }

      await sleep(1500);
      const newHeight = document.documentElement.scrollHeight;
      if (newHeight === prevHeight) {
        unchangedCount += 1;
        if (unchangedCount >= 3) {
          // Truly reached bottom of history or nothing more loaded after 3 tries
          break;
        }
      } else {
        unchangedCount = 0;
      }
    }

    const sections = Array.from(document.querySelectorAll("ytd-item-section-renderer")).slice(0, maxDays);
    const seen = new Set();
    const ids = [];

    for (const section of sections) {
      const links = section.querySelectorAll("a[href*='/watch?v='], a[href*='/shorts/']");
      for (const a of links) {
        const vid = extractVideoIdFromHref(a.getAttribute("href"));
        if (vid && !seen.has(vid)) {
          seen.add(vid);
          ids.push(vid);
        }
      }
    }

    showStatusBadge(`✅ Xong ${ids.length} video (${actionLabel}) — đang gửi server...`);
    // Reverse so older watched videos play first, newest last
    ids.reverse();
    safeSendMessage({ type: "REPORT_HISTORY_BATCH", mode, videoIds: ids });
  }

  function handleNavigation() {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }

    const url = new URL(window.location.href);
    if (url.pathname === "/feed/history" && url.searchParams.get("yt_sync_scan") === "1") {
      if (!scanStarted) {
        scanStarted = true;
        const maxDays = Number(url.searchParams.get("days")) || 1;
        const mode = url.searchParams.get("mode") === "seed" ? "seed" : "sync";
        scanHistoryPage(maxDays, mode);
      }
      return;
    }

    const { videoId, isSyncedTab } = getVideoIdFromUrl();
    if (!videoId) return;

    if (isSyncedTab) {
      startSyncedPlaybackMonitor(videoId);
      return;
    }

    stopSyncedPlaybackMonitor();

    if (videoId === lastReportedId) return;

    pendingTimer = setTimeout(() => {
      const current = getVideoIdFromUrl();
      if (!current.isSyncedTab && current.videoId === videoId) {
        lastReportedId = videoId;
        safeSendMessage({ type: "REPORT_VIDEO", videoId });
      }
    }, WATCH_DELAY_MS);
  }

  window.addEventListener("yt-navigate-finish", handleNavigation);
  window.addEventListener("popstate", handleNavigation);

  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      handleNavigation();
    }
  }, 2000);

  handleNavigation();
})();
