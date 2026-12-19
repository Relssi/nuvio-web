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
STARTS_PER_MINUTE = 10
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


def probe_video(url):
    """(codec, start_time): "hevc"/"h264"/"" and the container's start time (s)."""
    codec, begin = "", 0.0
    try:
        out = subprocess.run(
            [FFMPEG, "-hide_banner", "-user_agent", UA, "-i", url],
            capture_output=True, text=True, timeout=25,
        ).stderr
    except Exception:
        return codec, begin
    for line in out.splitlines():
        if "Duration:" in line and "start:" in line:
            try:
                begin = float(line.split("start:")[1].split(",")[0])
            except ValueError:
                begin = 0.0
        if "Video:" in line and not codec:
            low = line.lower()
            codec = "hevc" if ("hevc" in low or "h265" in low) else "h264" if "h264" in low else ""
    return codec, begin


def first_picture_time(url, seek, begin):
    """Movie time (s) of the first picture a copy starting at `seek` really has.

    Copying the picture can only start on a key frame at or before `seek`; the
    sound has to start at that same moment or it ends up seconds off (B291)."""
    if seek <= 0:
        return 0.0
    try:
        out = subprocess.run(
            [FFMPEG, "-hide_banner", "-loglevel", "error", "-user_agent", UA, "-ss", f"{seek:.3f}",
             "-i", url, "-map", "0:v:0", "-c", "copy", "-frames:v", "1", "-copyts", "-f", "framecrc", "-"],
            capture_output=True, text=True, timeout=40,
        ).stdout
    except Exception:
        return seek
    base = None
    for line in out.splitlines():
        if line.startswith("#tb") and base is None:
            try:
                num, den = line.split(":")[1].strip().split("/")
                base = float(num) / float(den)
            except ValueError:
                base = None
        elif line and not line.startswith("#") and base:
            fields = [f.strip() for f in line.split(",")]
            try:
                return max(0.0, float(fields[2]) * base - begin)
            except (ValueError, IndexError):
                break
    return seek


def start(video_url, audio_url, offset=0.0, ratio=1.0, start_at=0.0, client="?", audio_track=0):
    """Returns {"session_id", "playlist"} (the playlist path is relative to /hls/)."""
    # No picture link: only the dub, moved to the movie's time (B294).
    audio_only = not str(video_url or "").strip()
    if not audio_only:
        dubsync.check_url(video_url)
    dubsync.check_url(audio_url)
    if not _allow_start(client):
        raise RemuxError("too-many-requests")
    offset = max(-300.0, min(300.0, float(offset or 0.0)))
    ratio = float(ratio or 1.0)
    if not 0.5 <= ratio <= 2.0:
        ratio = 1.0
    start_at = max(0.0, float(start_at or 0.0))
    if audio_only:
        codec, picture_at = "", start_at
    else:
        codec, begin = probe_video(video_url)
        # The copy starts on a key frame, not exactly at start_at (B291).
        picture_at = first_picture_time(video_url, start_at, begin)
    # Where the dub is at the moment the picture starts: dub = movie * ratio + offset.
    audio_at = picture_at * ratio + offset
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
    if audio_only:
        # Without a picture to hold the start, the gap is real silence.
        command += _input(audio_url, seek=audio_at)
        # The dub's own language track when the site sends the file itself (B304).
        track = dubsync.track_number(audio_track)
        command += ["-map", f"0:a:{track}", "-vn", "-sn", "-c:a", "aac", "-b:a", "160k", "-ac", "2"]
    else:
        command += _input(video_url, seek=picture_at if picture_at <= start_at else start_at)
        command += _input(audio_url, seek=audio_at, delay=delay)
        command += ["-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]
    # iPhone only plays HEVC in fragmented MP4 pieces tagged hvc1 (B291).
    if codec == "hevc":
        command += ["-tag:v", "hvc1"]
    filters = []
    if abs(ratio - 1.0) > 0.000001:
        filters.append(f"atempo={ratio:.8f}")
    if audio_only and delay > 0:
        filters.append(f"adelay={int(round(delay * 1000))}:all=1")
    if filters:
        command += ["-filter:a", ",".join(filters)]
    command += [
        "-f", "hls", "-hls_time", "4", "-hls_list_size", "0",
        "-hls_playlist_type", "event", "-hls_flags", "independent_segments",
        "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4",
        "-hls_segment_filename", "seg_%05d.m4s", "index.m3u8",
    ]
    # Run inside the session folder so the playlist holds plain relative names.
    # Its messages go to a file: a pipe nobody reads fills up (64 KB) and then
    # stops ffmpeg in the middle of the movie, and the dub with it (B304).
    log = open(directory / "ffmpeg.log", "wb")
    try:
        proc = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=log, cwd=str(directory))
    finally:
        log.close()
    now = time.time()
    with _lock:
        _sessions[sid] = {"proc": proc, "last_access": now, "born": now, "start": start_at}

    deadline = time.time() + WAIT_FOR_SEGMENTS_SECONDS
    while time.time() < deadline:
        if playlist.exists() and any(directory.glob("seg_*.m4s")):
            return {"session_id": sid, "playlist": f"{sid}/index.m3u8", "video_start": round(picture_at, 3)}
        if proc.poll() is not None:
            message = _problem(directory)
            cleanup(sid)
            raise RemuxError(f"ffmpeg: {message}" if message else "ffmpeg")
        time.sleep(0.25)
    cleanup(sid)
    raise RemuxError("timeout")


def _problem(directory):
    """A short reason from ffmpeg's messages, without any address (they carry keys)."""
    try:
        text = (directory / "ffmpeg.log").read_bytes()[-4000:].decode("utf-8", errors="ignore")
    except OSError:
        return ""
    error = dubsync._http_error(text)
    if error:
        return error
    lines = [line.strip() for line in text.splitlines() if line.strip() and "http" not in line.lower()]
    return lines[-1][:120] if lines else ""


def status(sid):
    """How many seconds of the stream exist, and how fast they are made (B304)."""
    with _lock:
        info = _sessions.get(sid)
        if info:
            info["last_access"] = time.time()
    if not info:
        return {"ok": False, "detail": "gone"}
    directory = SESSIONS_DIR / sid
    made = 0.0
    try:
        for line in (directory / "index.m3u8").read_text(errors="ignore").splitlines():
            if line.startswith("#EXTINF:"):
                made += float(line[len("#EXTINF:") :].split(",")[0] or 0)
    except (OSError, ValueError):
        pass
    elapsed = max(0.001, time.time() - info["born"])
    alive = info["proc"].poll() is None
    return {
        "ok": True,
        "made": round(made, 1),
        "elapsed": round(elapsed, 1),
        "speed": round(made / elapsed, 2),
        "alive": alive,
        "problem": "" if alive else _problem(directory),
    }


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
