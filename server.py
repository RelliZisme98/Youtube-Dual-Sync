import json
import os
import threading
import time
from collections import deque
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = "127.0.0.1"
PORT = 18765
IN_FLIGHT_TIMEOUT_SEC = 75
RECENT_SEEN_MAXLEN = 5000
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(BASE_DIR, "sync_state.json")
LOG_FILE = os.path.join(BASE_DIR, "server.log")
log_lock = threading.Lock()


def log(msg: str) -> None:
    line = f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    with log_lock:
        print(line, flush=True)
        try:
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except Exception:
            pass

lock = threading.Lock()
queues = {"A": deque(), "B": deque()}
recent_seen = {"A": deque(maxlen=RECENT_SEEN_MAXLEN), "B": deque(maxlen=RECENT_SEEN_MAXLEN)}
in_flight = {"A": None, "B": None}


def load_state() -> None:
    if not os.path.exists(STATE_FILE):
        return
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        for p in ("A", "B"):
            queues[p] = deque(data.get("queues", {}).get(p, []))
            recent_seen[p] = deque(
                data.get("recent_seen", {}).get(p, []), maxlen=RECENT_SEEN_MAXLEN
            )
            entry = data.get("in_flight", {}).get(p)
            if isinstance(entry, dict) and entry.get("videoId"):
                in_flight[p] = {
                    "videoId": str(entry["videoId"]),
                    "ts": float(entry.get("ts", 0)),
                }
            else:
                in_flight[p] = None
    except Exception as exc:
        log(f"[Warn] Khong doc duoc {STATE_FILE}: {exc}")


def save_state() -> None:
    payload = {
        "queues": {"A": list(queues["A"]), "B": list(queues["B"])},
        "recent_seen": {"A": list(recent_seen["A"]), "B": list(recent_seen["B"])},
        "in_flight": {"A": in_flight["A"], "B": in_flight["B"]},
    }
    tmp_file = f"{STATE_FILE}.tmp"
    with open(tmp_file, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp_file, STATE_FILE)


def other_profile(profile: str) -> str:
    return "B" if profile == "A" else "A"


class SyncHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/next":
            qs = parse_qs(parsed.query)
            profile = (qs.get("profile") or [""])[0].upper()
            if profile not in ("A", "B"):
                self._send_json(400, {"error": "Invalid profile"})
                return

            with lock:
                now = time.time()
                current = in_flight[profile]
                video_id = None
                if current:
                    if now - current["ts"] >= IN_FLIGHT_TIMEOUT_SEC:
                        # Retry unacknowledged video (e.g., Chrome closed early or network drop)
                        current["ts"] = now
                        video_id = current["videoId"]
                        save_state()
                        log(f"[Retry] -> {profile}: {video_id} (con lai: {len(queues[profile])})")
                elif queues[profile]:
                    video_id = queues[profile].popleft()
                    in_flight[profile] = {"videoId": video_id, "ts": now}
                    save_state()
                    log(f"[Play] -> {profile}: {video_id} (con lai: {len(queues[profile])})")
            self._send_json(200, {"videoId": video_id})
            return

        if parsed.path == "/status":
            with lock:
                status = {
                    "ok": True,
                    "queueA": len(queues["A"]),
                    "queueB": len(queues["B"]),
                    "inFlightA": in_flight["A"]["videoId"] if in_flight["A"] else None,
                    "inFlightB": in_flight["B"]["videoId"] if in_flight["B"] else None,
                }
            self._send_json(200, status)
            return

        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path not in ("/report", "/report_batch", "/seed", "/ack"):
            self._send_json(404, {"error": "Not found"})
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "Invalid JSON"})
            return

        profile = str(data.get("profile", "")).upper()
        if profile not in ("A", "B"):
            self._send_json(400, {"error": "Invalid profile"})
            return

        if parsed.path == "/ack":
            video_id = str(data.get("videoId", "")).strip()
            if not video_id:
                self._send_json(400, {"error": "Invalid videoId"})
                return
            with lock:
                changed = False
                if video_id not in recent_seen[profile]:
                    recent_seen[profile].append(video_id)
                    changed = True
                if in_flight[profile] and in_flight[profile]["videoId"] == video_id:
                    in_flight[profile] = None
                    changed = True
                if changed:
                    save_state()
                log(f"[Ack] {profile}: {video_id} (done)")
            self._send_json(200, {"ok": True})
            return

        if parsed.path == "/seed":
            raw_ids = data.get("videoIds") or []
            video_ids = [str(v).strip() for v in raw_ids if str(v).strip()]
            video_id_set = set(video_ids)
            added_count = 0
            pruned_count = 0
            with lock:
                seen_set = set(recent_seen[profile])
                for vid in video_ids:
                    if vid not in seen_set:
                        recent_seen[profile].append(vid)
                        seen_set.add(vid)
                        added_count += 1
                if queues[profile]:
                    before = len(queues[profile])
                    queues[profile] = deque(
                        v for v in queues[profile] if v not in video_id_set
                    )
                    pruned_count = before - len(queues[profile])
                if added_count or pruned_count:
                    save_state()
            log(
                f"[Seed] {profile}: +{added_count} seen, pruned {pruned_count} from queue {profile} "
                f"(seen={len(recent_seen[profile])}, queue={len(queues[profile])})"
            )
            self._send_json(
                200,
                {
                    "ok": True,
                    "addedCount": added_count,
                    "prunedCount": pruned_count,
                    "seenCount": len(recent_seen[profile]),
                },
            )
            return

        if parsed.path == "/report_batch":
            raw_ids = data.get("videoIds") or []
            video_ids = [str(v).strip() for v in raw_ids if str(v).strip()]
            target = other_profile(profile)
            queued_count = 0
            with lock:
                changed = False
                target_inflight = in_flight[target]["videoId"] if in_flight[target] else None
                for vid in video_ids:
                    if vid not in recent_seen[profile]:
                        recent_seen[profile].append(vid)
                        changed = True
                    if vid not in recent_seen[target] and vid not in queues[target] and vid != target_inflight:
                        queues[target].append(vid)
                        queued_count += 1
                        changed = True
                if changed:
                    save_state()
            if queued_count:
                log(f"[Batch] {profile} -> {target}: queued {queued_count} videos (queue {target}: {len(queues[target])})")
            self._send_json(200, {"ok": True, "queuedCount": queued_count, "queuedFor": target})
            return

        video_id = str(data.get("videoId", "")).strip()
        if not video_id:
            self._send_json(400, {"error": "Invalid videoId"})
            return

        target = other_profile(profile)
        queued = False
        with lock:
            changed = False
            target_inflight = in_flight[target]["videoId"] if in_flight[target] else None
            if video_id not in recent_seen[profile]:
                recent_seen[profile].append(video_id)
                changed = True
            if video_id not in recent_seen[target] and video_id not in queues[target] and video_id != target_inflight:
                queues[target].append(video_id)
                queued = True
                changed = True
                log(f"[Sync] {profile} -> {target}: queued {video_id} (queue {target}: {len(queues[target])})")
            if changed:
                save_state()

        self._send_json(200, {"ok": True, "queuedFor": target if queued else None})

    def log_message(self, format: str, *args) -> None:
        return


def main() -> None:
    load_state()
    server = ThreadingHTTPServer((HOST, PORT), SyncHandler)
    log(f"YouTube Dual Sync server running at http://{HOST}:{PORT}")
    log(f"Hang doi da luu: A={len(queues['A'])}, B={len(queues['B'])}")
    log("Giu cua so nay mo khi dang xem YouTube.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log("Server stopped.")


if __name__ == "__main__":
    main()
