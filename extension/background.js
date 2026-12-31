const SERVER_URL = "http://127.0.0.1:18765";
const POLL_ALARM = "yt_dual_sync_poll";
const PLAY_TIMEOUT_MS = 55000; // Wait up to 55s for real playback confirmation (VIDEO_PLAYED)

async function getSettings() {
  const data = await chrome.storage.local.get({
    profile: "A",
    enabled: true,
    receiverTabId: null,
    busyUntil: 0,
    lastSyncedVideoId: null,
    pendingAckVideoId: null,
  });
  return data;
}

async function ackVideo(profile, videoId) {
  try {
    await fetch(`${SERVER_URL}/ack`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile, videoId }),
    });
  } catch {
    // If server is temporarily offline, it will retry after timeout
  }
}

async function ensureAlarm() {
  const existing = await chrome.alarms.get(POLL_ALARM);
  if (!existing) {
    chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.5 });
  }
}

async function openOrReuseReceiverTab(videoId, existingTabId) {
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&yt_sync=1`;

  if (existingTabId) {
    try {
      const tab = await chrome.tabs.get(existingTabId);
      if (tab) {
        await chrome.tabs.update(tab.id, { url, muted: true, active: true });
        return tab.id;
      }
    } catch {
      // Tab was closed; create a new popup window below
    }
  }

  // Open in a small unfocused popup window so it is the ACTIVE tab of its window.
  // Chrome defers video buffering (readyState=0) on hidden background tabs (active: false),
  // whereas an active tab inside an unfocused popup window loads & plays normally muted.
  try {
    const win = await chrome.windows.create({
      url,
      type: "popup",
      focused: false,
      width: 360,
      height: 240,
    });
    const tabId = win?.tabs?.[0]?.id;
    if (tabId) {
      await chrome.tabs.update(tabId, { muted: true });
      return tabId;
    }
  } catch {
    // Fallback to normal background tab if popup creation fails
  }

  const newTab = await chrome.tabs.create({ url, active: false });
  await chrome.tabs.update(newTab.id, { muted: true });
  return newTab.id;
}

async function closeReceiverTabIfOpen(tabId) {
  if (!tabId) return;
  try {
    await chrome.tabs.remove(tabId);
  } catch {
    // Tab already closed
  }
  await chrome.storage.local.set({ receiverTabId: null });
}

async function pollNextVideo() {
  const settings = await getSettings();
  if (!settings.enabled) return;
  if (Date.now() < settings.busyUntil) return;

  // If previous video timed out without VIDEO_PLAYED confirmation, do NOT ack it.
  // Clear local pending state so the server can retry it after IN_FLIGHT_TIMEOUT_SEC.
  if (settings.pendingAckVideoId) {
    await chrome.storage.local.set({ pendingAckVideoId: null });
  }

  try {
    const res = await fetch(`${SERVER_URL}/next?profile=${encodeURIComponent(settings.profile)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.videoId) {
      // Only close receiver tab when we're not waiting on an in-flight retry
      if (settings.receiverTabId && !settings.pendingAckVideoId) {
        await closeReceiverTabIfOpen(settings.receiverTabId);
      }
      return;
    }

    const tabId = await openOrReuseReceiverTab(data.videoId, settings.receiverTabId);
    await chrome.storage.local.set({
      receiverTabId: tabId,
      busyUntil: Date.now() + PLAY_TIMEOUT_MS,
      lastSyncedVideoId: data.videoId,
      pendingAckVideoId: data.videoId,
    });
    setTimeout(pollNextVideo, PLAY_TIMEOUT_MS + 500);
  } catch {
    // Local server may not be running; ignore silently
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM) {
    pollNextVideo();
  }
});

setInterval(pollNextVideo, 5000);
ensureAlarm();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "REPORT_VIDEO" && msg.videoId) {
    (async () => {
      const settings = await getSettings();
      if (!settings.enabled) {
        sendResponse({ ok: false, reason: "disabled" });
        return;
      }
      if (sender.tab && settings.receiverTabId && sender.tab.id === settings.receiverTabId) {
        sendResponse({ ok: false, reason: "receiver_tab" });
        return;
      }
      try {
        const res = await fetch(`${SERVER_URL}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: settings.profile, videoId: msg.videoId }),
        });
        const json = await res.json();
        sendResponse(json);
      } catch {
        sendResponse({ ok: false, reason: "server_offline" });
      }
    })();
    return true;
  }

  if (msg?.type === "SCAN_HISTORY") {
    (async () => {
      const maxDays = Number(msg.maxDays) || 1;
      const mode = msg.mode === "seed" ? "seed" : "sync";
      const url = `https://www.youtube.com/feed/history?yt_sync_scan=1&days=${maxDays}&mode=${mode}`;
      const tab = await chrome.tabs.create({ url, active: true });
      await chrome.storage.local.set({ scanTabId: tab.id });
      sendResponse({ ok: true, tabId: tab.id });
    })();
    return true;
  }

  if (msg?.type === "REPORT_HISTORY_BATCH") {
    (async () => {
      const settings = await getSettings();
      const videoIds = Array.isArray(msg.videoIds) ? msg.videoIds : [];
      const mode = msg.mode === "seed" ? "seed" : "sync";
      const endpoint = mode === "seed" ? "/seed" : "/report_batch";
      let result = { ok: false, mode, queuedCount: 0, foundCount: videoIds.length };
      try {
        const res = await fetch(`${SERVER_URL}${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile: settings.profile, videoIds }),
        });
        const json = await res.json();
        result = {
          ok: Boolean(json.ok),
          mode,
          queuedCount: json.queuedCount || 0,
          addedCount: json.addedCount || 0,
          prunedCount: json.prunedCount || 0,
          foundCount: videoIds.length,
          time: Date.now(),
        };
      } catch {
        result = { ok: false, mode, error: "server_offline", foundCount: videoIds.length, time: Date.now() };
      }

      await chrome.storage.local.set({ lastScanResult: result });
      if (sender.tab?.id) {
        try {
          await chrome.tabs.remove(sender.tab.id);
        } catch {
          // ignore
        }
      }
      sendResponse(result);
    })();
    return true;
  }

  if (msg?.type === "VIDEO_PLAYED" && msg.videoId) {
    (async () => {
      const settings = await getSettings();
      if (!settings.enabled) {
        sendResponse({ ok: false, reason: "disabled" });
        return;
      }
      if (settings.pendingAckVideoId !== msg.videoId) {
        sendResponse({ ok: false, reason: "stale_video" });
        return;
      }
      await ackVideo(settings.profile, msg.videoId);
      await chrome.storage.local.set({
        pendingAckVideoId: null,
        busyUntil: 0,
      });
      setTimeout(pollNextVideo, 500);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.type === "POLL_NOW") {
    pollNextVideo().then(() => sendResponse({ ok: true }));
    return true;
  }
});
