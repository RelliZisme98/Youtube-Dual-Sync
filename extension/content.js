(() => {
  const WATCH_DELAY_MS = 5000;
  let lastReportedId = null;
  let pendingTimer = null;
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
      return { videoId: url.searchParams.get("v"), isSyncedTab: true };
    }
    if (url.pathname === "/watch") {
      return { videoId: url.searchParams.get("v"), isSyncedTab: false };
    }
    if (url.pathname.startsWith("/shorts/")) {
      const parts = url.pathname.split("/").filter(Boolean);
      return { videoId: parts[1] || null, isSyncedTab: false };
    }
    return { videoId: null, isSyncedTab: false };
  }

  function ensureSyncedPlayback() {
    const video = document.querySelector("video");
    if (!video) return;
    video.muted = true;
    if (video.paused) {
      video.play().catch(() => {});
    }
  }

  async function scanHistoryPage(maxDays) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // Wait for history sections to render
    for (let i = 0; i < 20; i++) {
      const sections = document.querySelectorAll("ytd-item-section-renderer");
      if (sections.length > 0 && document.querySelector("ytd-item-section-renderer a[href*='/watch'], ytd-item-section-renderer a[href*='/shorts/']")) {
        break;
      }
      await sleep(500);
    }

    // Scroll down to load more day sections if maxDays > 1
    const scrollRounds = Math.min(maxDays, 30);
    for (let i = 0; i < scrollRounds; i++) {
      const sections = document.querySelectorAll("ytd-item-section-renderer");
      if (sections.length >= maxDays) break;
      const prevHeight = document.documentElement.scrollHeight;
      window.scrollTo(0, prevHeight);
      await sleep(1200);
      if (document.documentElement.scrollHeight === prevHeight) {
        // Reached bottom of history or nothing more loaded
        break;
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

    // Reverse so older watched videos play first, newest last
    ids.reverse();
    safeSendMessage({ type: "REPORT_HISTORY_BATCH", videoIds: ids });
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
        scanHistoryPage(maxDays);
      }
      return;
    }

    const { videoId, isSyncedTab } = getVideoIdFromUrl();
    if (!videoId) return;

    if (isSyncedTab) {
      setTimeout(ensureSyncedPlayback, 1000);
      setTimeout(ensureSyncedPlayback, 3000);
      return;
    }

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
