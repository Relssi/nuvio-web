"""Joins a movie's picture with a dubbed soundtrack into one HLS stream (B287).

The picture is copied untouched; only the dubbed audio is re-encoded (AAC), moved
by the delay found by dubsync (and slowed/sped by `ratio` when the dub comes from
another frame rate), so the phone receives ONE stream that is already in sync.

It is an experiment for iPhone/iPad. Unlike the first version it is not open:
- only the site's own addresses may start a session (Origin check);
- the two links must be public addresses (dubsync.check_url);
- few sessions at once, a short life, and a small limit of starts per client.

A dub from another cut of the movie (B310) comes with pieces: the movie's stretches
where the dub has the scene, each with its own delay. The voice is then made step by
step, one ffmpeg reading each stretch, into one encoder: where the dub lacks the
scene, the movie's own sound fills it (or silence), so the voice never runs ahead
or behind the picture.
"""

import os
import re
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
RATE_OUT = 48000  # samples a second of the voice the pieces are made of
MAX_PIECES = 32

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
        if info.get("feeder"):
            info["feeder"].stop()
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


# B318/B319: a film recorded in a cinema. Its sound comes from a microphone in the
# room: muffled, thin, far and in one channel. The voices are brought forward
# (presence), the highs and lows the microphone lost come back, the boom of the
# room is cut, the sound is opened out of mono and kept at one level.
CINEMA_AUDIO = (
    "highpass=f=60,"
    "equalizer=f=220:t=q:w=1.0:g=-4,"
    "equalizer=f=480:t=q:w=1.2:g=-2,"
    "equalizer=f=2800:t=q:w=1.3:g=5,"
    "equalizer=f=5000:t=q:w=1.5:g=3,"
    "treble=g=7:f=8000,"
    "bass=g=4:f=100,"
    "acompressor=threshold=0.12:ratio=2.5:attack=8:release=180:makeup=1.5,"
    "extrastereo=m=1.8,"
    "dynaudnorm=f=300:g=15:p=0.85,"
    "alimiter=limit=0.95"
)


def find_screen(url, duration=0.0):
    """B318: where the cinema's screen is in a recorded film: {w, h, x, y, width, height}.
    Black around it is cut by ffmpeg's cropdetect at a few places of the film; the
    largest box seen is kept, so a dark scene does not cut the picture itself."""
    dubsync.check_url(url)
    duration = float(duration or 0.0)
    places = [duration * f for f in (0.2, 0.45, 0.7)] if duration > 0 else [120.0, 420.0, 900.0]
    width = height = 0
    boxes = []
    for at in places:
        try:
            out = subprocess.run(
                [FFMPEG, "-hide_banner"] + _input(url, seek=at) +
                ["-t", "6", "-an", "-sn", "-vf", "fps=2,cropdetect=limit=40:round=2:reset=0", "-f", "null", "-"],
                capture_output=True, text=True, timeout=60,
            ).stderr
        except Exception:
            continue
        last = None
        for line in out.splitlines():
            if not width and "Video:" in line:
                size = re.search(r"\b(\d{2,5})x(\d{2,5})\b", line)
                if size:
                    width, height = int(size.group(1)), int(size.group(2))
            if "crop=" in line:
                last = line.rsplit("crop=", 1)[1].split()[0]
        if last:
            try:
                w, h, x, y = (int(v) for v in last.split(":"))
                boxes.append((w, h, x, y))
            except ValueError:
                pass
    if not boxes or not width or not height:
        raise RemuxError("no-screen")
    x0 = min(b[2] for b in boxes)
    y0 = min(b[3] for b in boxes)
    x1 = max(b[2] + b[0] for b in boxes)
    y1 = max(b[3] + b[1] for b in boxes)
    w, h = x1 - x0, y1 - y0
    # A box too small is a dark scene, not the screen.
    if w < width * 0.4 or h < height * 0.3:
        raise RemuxError("no-screen")
    return {"ok": True, "w": w, "h": h, "x": x0, "y": y0, "width": width, "height": height}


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


def clean_pieces(pieces, ratio):
    """[(movie_from, movie_to, offset)] in order, without overlaps; [] when unusable.
    Each piece: dub = movie * ratio + offset."""
    out = []
    if not isinstance(pieces, list):
        return out
    for piece in pieces[:MAX_PIECES]:
        try:
            a, b, offset = float(piece["from"]), float(piece["to"]), float(piece["offset"])
        except (KeyError, TypeError, ValueError):
            return []
        if not (0 <= a < b and abs(offset) <= 3600):
            return []
        out.append((a, b, offset))
    out.sort()
    for (a0, b0, _), (a1, _, _) in zip(out, out[1:]):
        if a1 < b0 - 0.01:
            return []
    return out


def plan(pieces, start_at, end, ratio):
    """Steps from start_at: ("dub", from, to, offset) or ("fill", from, to)."""
    steps, t = [], start_at
    for a, b, offset in pieces:
        if b <= t:
            continue
        a = max(a, t, -offset / ratio)  # not before the dub begins
        if a >= b:
            continue
        if a > t + 0.001:
            steps.append(("fill", t, a))
        steps.append(("dub", a, b, offset))
        t = b
    if end and end > t + 0.001:
        steps.append(("fill", t, end))
    return steps


class _Feeder(threading.Thread):
    """Reads each step with its own ffmpeg and writes it, sample exact, to the encoder."""

    def __init__(self, encoder, steps, start_at, audio_url, audio_track, ratio, fill_url, fill_track, directory):
        super().__init__(daemon=True)
        self.encoder, self.steps, self.start_at = encoder, steps, start_at
        self.audio_url, self.audio_track, self.ratio = audio_url, audio_track, ratio
        self.fill_url, self.fill_track = fill_url, fill_track
        self.directory = directory
        self.stopped = False
        self.current = None
        self.lock = threading.Lock()

    def stop(self):
        self.stopped = True
        with self.lock:
            current = self.current
        if current is not None and current.poll() is None:
            try:
                current.kill()
            except Exception:
                pass

    def _samples(self, movie_time):
        return int(round((movie_time - self.start_at) * RATE_OUT))

    def _reader(self, step):
        a, b = step[1], step[2]
        if step[0] == "dub":
            url, track, seek, tempo = self.audio_url, self.audio_track, a * self.ratio + step[3], self.ratio
        elif self.fill_url:
            url, track, seek, tempo = self.fill_url, self.fill_track, a, 1.0
        else:
            return None
        command = [FFMPEG, "-hide_banner", "-loglevel", "error"] + _input(url, seek=max(0.0, seek))
        command += ["-map", f"0:a:{track}", "-vn", "-sn", "-dn"]
        if abs(tempo - 1.0) > 0.000001:
            command += ["-filter:a", f"atempo={tempo:.8f}"]
        command += ["-t", f"{b - a + 1.0:.3f}", "-f", "s16le", "-ar", str(RATE_OUT), "-ac", "2", "pipe:1"]
        log = open(self.directory / "pieces.log", "ab")
        try:
            return subprocess.Popen(command, stdout=subprocess.PIPE, stderr=log)
        finally:
            log.close()

    def _write(self, step):
        wanted = (self._samples(step[2]) - self._samples(step[1])) * 4  # s16 stereo
        reader = self._reader(step)
        with self.lock:
            self.current = reader
        sink = self.encoder.stdin
        try:
            if reader is not None:
                while wanted > 0 and not self.stopped:
                    data = reader.stdout.read(min(65536, wanted))
                    if not data:
                        break
                    sink.write(data)
                    wanted -= len(data)
            silence = bytes(65536)
            while wanted > 0 and not self.stopped:  # what the reader did not give
                sink.write(silence[: min(len(silence), wanted)])
                wanted -= min(len(silence), wanted)
        finally:
            if reader is not None:
                if reader.poll() is None:
                    try:
                        reader.kill()
                    except Exception:
                        pass
                try:
                    reader.wait(timeout=3)
                except Exception:
                    pass
                reader.stdout.close()

    def run(self):
        try:
            for step in self.steps:
                if self.stopped:
                    break
                self._write(step)
        except (BrokenPipeError, OSError, ValueError):
            pass
        finally:
            try:
                self.encoder.stdin.close()
            except Exception:
                pass


def start(video_url, audio_url, offset=0.0, ratio=1.0, start_at=0.0, client="?", audio_track=0,
          pieces=None, fill_url="", fill_track=0, end=0.0, clean=False):
    """Returns {"session_id", "playlist"} (the playlist path is relative to /hls/).
    pieces (B310, voice only): [{"from", "to", "offset"}] for a dub of another cut;
    fill_url/fill_track: the movie's own sound where the dub lacks the scene; end:
    where the movie ends."""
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
    pieces = clean_pieces(pieces, ratio) if audio_only else []
    if pieces:
        fill_url = str(fill_url or "").strip()
        if fill_url:
            dubsync.check_url(fill_url)
        end = max(0.0, float(end or 0.0)) or pieces[-1][1]
        if start_at >= end:
            raise RemuxError("past-the-end")
        steps = plan(pieces, start_at, end, ratio)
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
    if pieces:
        # The voice is fed step by step; this ffmpeg only makes the stream.
        command += ["-f", "s16le", "-ar", str(RATE_OUT), "-ac", "2", "-i", "pipe:0"]
        command += ["-c:a", "aac", "-b:a", "160k", "-ac", "2"]
    elif audio_only:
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
    if abs(ratio - 1.0) > 0.000001 and not pieces:
        filters.append(f"atempo={ratio:.8f}")
    if audio_only and delay > 0 and not pieces:
        filters.append(f"adelay={int(round(delay * 1000))}:all=1")
    if clean and audio_only and not pieces:
        filters.append(CINEMA_AUDIO)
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
        proc = subprocess.Popen(command, stdin=subprocess.PIPE if pieces else subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=log, cwd=str(directory))
    finally:
        log.close()
    feeder = None
    if pieces:
        feeder = _Feeder(proc, steps, start_at, audio_url, dubsync.track_number(audio_track), ratio,
                         fill_url, dubsync.track_number(fill_track), directory)
        feeder.start()
    now = time.time()
    with _lock:
        _sessions[sid] = {"proc": proc, "last_access": now, "born": now, "start": start_at, "feeder": feeder}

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
    text = ""
    for name in ("ffmpeg.log", "pieces.log"):
        try:
            text += (directory / name).read_bytes()[-4000:].decode("utf-8", errors="ignore")
        except OSError:
            pass
    if not text:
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
