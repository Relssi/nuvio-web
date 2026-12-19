"""Joins a movie's picture with a dubbed soundtrack into one HLS stream (B287).

The picture is copied untouched; only the dubbed audio is re-encoded (AAC), moved
by the delay found by dubsync (and slowed/sped by `ratio` when the dub comes from
another frame rate), so the phone receives ONE stream that is already in sync.

It is an experiment for iPhone/iPad. Unlike the first version it is not open:
- only the site's own addresses may start a session (Origin check);
- the two links must be public addresses (dubsync.check_url);
- few sessions at once, a short life, and a small limit of starts per client.
"""

import os
import secrets
import shutil
import subprocess
import threading
import time
from pathlib import Path

import dubsync

try:
    import imageio_ffmpeg

    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except ImportError:  # pragma: no cover
    FFMPEG = os.environ.get("FFMPEG", "ffmpeg")

SESSIONS_DIR = Path(os.environ.get("REMUX_DIR", "/tmp/remux_sessions"))
SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
IDLE_TTL_SECONDS = 15 * 60
MAX_LIFE_SECONDS = 4 * 60 * 60
MAX_SESSIONS = 3
STARTS_PER_MINUTE = 6
WAIT_FOR_SEGMENTS_SECONDS = 25

ALLOWED_ORIGINS = {
    origin.strip()
    for origin in os.environ.get(
        "VIPS_ALLOWED_ORIGINS",
        "https://nuvio-web-lll8.onrender.com,http://localhost:4455,http://127.0.0.1:4455",
    ).split(",")
    if origin.strip()
}

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

_lock = threading.Lock()
_sessions = {}
_starts = {}


class RemuxError(Exception):
    pass


def origin_allowed(origin):
    return str(origin or "") in ALLOWED_ORIGINS


def _allow_start(client):
    now = time.time()
    with _lock:
        recent = [t for t in _starts.get(client, []) if now - t < 60]
        if len(recent) >= STARTS_PER_MINUTE:
            _starts[client] = recent
            return False
        recent.append(now)
        _starts[client] = recent
    return True


def cleanup(sid):
    with _lock:
        info = _sessions.pop(sid, None)
    if info:
        proc = info["proc"]
        if proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
    shutil.rmtree(SESSIONS_DIR / sid, ignore_errors=True)


def _janitor():
    while True:
        time.sleep(30)
        now = time.time()
        with _lock:
            stale = [
                sid
                for sid, info in _sessions.items()
                if now - info["last_access"] > IDLE_TTL_SECONDS
                or now - info["born"] > MAX_LIFE_SECONDS
            ]
        for sid in stale:
            cleanup(sid)


threading.Thread(target=_janitor, daemon=True).start()


def _input(url, seek=0.0, delay=0.0):
    args = ["-user_agent", UA, "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5"]
    if seek > 0:
        args += ["-ss", f"{seek:.3f}"]
    if delay > 0:
        args += ["-itsoffset", f"{delay:.3f}"]
    return args + ["-i", url]


def start(video_url, audio_url, offset=0.0, ratio=1.0, start_at=0.0, client="?"):
    """Returns {"session_id", "playlist"} (the playlist path is relative to /hls/)."""
    dubsync.check_url(video_url)
    dubsync.check_url(audio_url)
    if not _allow_start(client):
        raise RemuxError("too-many-requests")
    offset = max(-300.0, min(300.0, float(offset or 0.0)))
    ratio = float(ratio or 1.0)
    if not 0.5 <= ratio <= 2.0:
        ratio = 1.0
    start_at = max(0.0, float(start_at or 0.0))
    # Where the dub is at the moment the picture starts: dub = movie * ratio + offset.
    audio_at = start_at * ratio + offset
    delay = 0.0
    if audio_at < 0:
        delay = -audio_at / ratio
        audio_at = 0.0

    with _lock:
        if len(_sessions) >= MAX_SESSIONS:
            oldest = min(_sessions, key=lambda key: _sessions[key]["last_access"])
        else:
            oldest = None
    if oldest:
        cleanup(oldest)

    sid = secrets.token_urlsafe(12)
    directory = SESSIONS_DIR / sid
    directory.mkdir(parents=True, exist_ok=True)
    playlist = directory / "index.m3u8"
    command = [FFMPEG, "-hide_banner", "-loglevel", "warning", "-y"]
    command += _input(video_url, seek=start_at)
    command += _input(audio_url, seek=audio_at, delay=delay)
    command += ["-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    if abs(ratio - 1.0) > 0.0005:
        command += ["-filter:a", f"atempo={ratio:.5f}"]
    command += [
        "-f", "hls", "-hls_time", "4", "-hls_list_size", "0",
        "-hls_playlist_type", "event", "-hls_flags", "independent_segments",
        "-hls_segment_filename", str(directory / "seg_%05d.ts"), str(playlist),
    ]
    proc = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    now = time.time()
    with _lock:
        _sessions[sid] = {"proc": proc, "last_access": now, "born": now}

    deadline = time.time() + WAIT_FOR_SEGMENTS_SECONDS
    while time.time() < deadline:
        if playlist.exists() and any(directory.glob("seg_*.ts")):
            return {"session_id": sid, "playlist": f"{sid}/index.m3u8"}
        if proc.poll() is not None:
            try:
                message = (proc.stderr.read() or b"").decode("utf-8", errors="ignore")[-300:]
            except Exception:
                message = ""
            cleanup(sid)
            raise RemuxError(f"ffmpeg: {message}" if message else "ffmpeg")
        time.sleep(0.25)
    cleanup(sid)
    raise RemuxError("timeout")


def hls_file(sid, filename):
    """Path of a playlist/segment of a live session, or None."""
    if not sid.replace("-", "").replace("_", "").isalnum() or "/" in filename or "\\" in filename or ".." in filename:
        return None
    with _lock:
        info = _sessions.get(sid)
        if not info:
            return None
        info["last_access"] = time.time()
    path = SESSIONS_DIR / sid / filename
    return path if path.is_file() else None
