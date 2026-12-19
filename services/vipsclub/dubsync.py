"""Finds how far a dubbed soundtrack is shifted from a movie's own.

The measuring is EternalDub's (https://github.com/EternalTools/EternalDub, MIT,
see ETERNALDUB-LICENSE.txt): eternaldub_detect.detectar_rapido listens to a
minute of the movie and to the part of the dub where it can be, finds the
delay and the speed (PAL 25 fps vs 23.976 fps ...), then checks four more
places of the movie. This file only reads the audio from the two links and
translates the answer to what the site expects:
    dub_time = movie_time * ratio + offset
"""

from concurrent.futures import ThreadPoolExecutor
import ipaddress
import re
import os
import socket
import subprocess
import threading
import time
from urllib.parse import urlparse

import numpy as np

import eternaldub_detect as eternal

try:
    import imageio_ffmpeg

    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
except ImportError:
    FFMPEG = os.environ.get("FFMPEG", "ffmpeg")

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
MAX_OFFSET = 180.0
NARROW_OFFSET = 30.0
TOLERANCE_MS = 80.0
BUDGET_SECONDS = 95

_slots = threading.BoundedSemaphore(2)
# Reads of the debrid links at the same time: more than this gets "429 Too Many
# Requests" from the CDN (B301).
_reads = threading.BoundedSemaphore(4)


def _http_error(stderr):
    match = re.search(r"(?:HTTP (?:error )?|Server returned )(\d{3})\b", stderr, re.I)
    if match:
        return "http-" + match.group(1)
    return "http-429" if "too many requests" in stderr.lower() else None


def _remaining(deadline):
    remaining = deadline - time.time()
    if remaining <= 0:
        raise SyncError("slow-source")
    return remaining


def _run(cmd, timeout, deadline):
    for attempt in range(3):
        if not _reads.acquire(timeout=_remaining(deadline)):
            raise SyncError("slow-source")
        try:
            out = subprocess.run(cmd, capture_output=True, timeout=min(timeout, _remaining(deadline)))
        except subprocess.TimeoutExpired:
            raise SyncError("slow-source")
        finally:
            _reads.release()
        stderr = out.stderr.decode("utf-8", "replace")
        error = _http_error(stderr)
        if out.stdout or not error:
            return out, stderr
        if error not in ("http-429", "http-502", "http-503") or attempt == 2:
            raise SyncError(error)
        delay = 1.5 * (attempt + 1)
        if delay >= _remaining(deadline):
            raise SyncError(error)
        time.sleep(delay)


class SyncError(Exception):
    pass


def check_url(url):
    parsed = urlparse(str(url or ""))
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise SyncError("invalid-url")
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except OSError:
        raise SyncError("unknown-host")
    for info in infos:
        if not ipaddress.ip_address(info[4][0]).is_global:
            raise SyncError("private-host")


def probe_duration(url, timeout=14, deadline=None):
    cmd = [FFMPEG, "-nostdin", "-hide_banner", "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
           "-user_agent", UA, "-rw_timeout", "10000000", "-i", url]
    try:
        _, out = _run(cmd, timeout, deadline or time.time() + timeout)
    except SyncError as exc:
        return 0.0, str(exc)
    for line in out.splitlines():
        if "Duration:" in line:
            try:
                h, m, sec = line.split("Duration:")[1].split(",")[0].strip().split(":")
                return int(h) * 3600 + int(m) * 60 + float(sec), ""
            except ValueError:
                break
    if "Duration: N/A" in out:
        return 0.0, "duration-unknown"
    # FFmpeg diagnostics can include the entire signed URL.
    return 0.0, "no-header"


def pcm_reader(url, began, timeout=75, deadline=None):
    """ler(t0, duration) -> mono 8 kHz int16 samples, as EternalDub wants."""

    def read(start, length):
        if time.time() - began > BUDGET_SECONDS:
            raise SyncError("slow-source")
        cmd = [
            FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error",
            "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
            "-user_agent", UA, "-rw_timeout", "20000000",
            "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", url,
            "-map", "0:a:0", "-vn", "-sn", "-dn",
            # A gap before or inside the sound stays a gap, so times stay true.
            "-af", "aresample=async=1:first_pts=0",
            "-ac", "1", "-ar", str(eternal.SR_AUDIO), "-c:a", "pcm_s16le", "-f", "s16le", "-",
        ]
        out, _ = _run(cmd, timeout, deadline or began + BUDGET_SECONDS)
        if not out.stdout and out.returncode:
            raise SyncError("unreadable-audio")
        data = out.stdout
        return np.frombuffer(data[: len(data) // 2 * 2], dtype="<i2").copy()

    return read


def to_site(result):
    """EternalDub: movie_time = r * dub_time + delay  ->  site: dub_time = ratio * movie_time + offset."""
    r = float(result["r"]) * float(result.get("extra_r", 1.0))
    delay = float(result["atraso"])
    return {"ratio": 1.0 / r, "offset": -delay / r}


def find_offset(main_url, dub_url, main_duration=0.0, dub_duration=0.0):
    check_url(main_url)
    check_url(dub_url)
    if not _slots.acquire(blocking=False):
        raise SyncError("busy")
    began = time.time()
    try:
        deadline = began + BUDGET_SECONDS
        if not main_duration > 0:
            main_duration, why = probe_duration(main_url, deadline=deadline)
            if not main_duration > 0:
                raise SyncError(f"no-duration:main:{why}")
        if not dub_duration > 0:
            dub_duration, why = probe_duration(dub_url, deadline=deadline)
            if not dub_duration > 0:
                raise SyncError(f"no-duration:dub:{why}")
        result, why = None, "no-match"
        # Most dubs are a few seconds off: look in a narrow place first (it reads
        # a third of the sound), the whole +-3 min only when that finds nothing
        # (B295). It is the same measuring; only the place it starts looking.
        # Short pieces first (a third of the data: the film is read whole, picture
        # included), the full pieces only when the short ones do not settle it (B300).
        passes = [(NARROW_OFFSET, 30.0, 20.0, 3)]
        # Reserve the wide search for the more informative minute-long sample.
        if min(main_duration, dub_duration) >= 240:
            passes.append((MAX_OFFSET, 60.0, 40.0, 4))
        else:
            passes.append((MAX_OFFSET, 30.0, 20.0, 3))
        for margin, window, point, points in passes:
            main_read, dub_read = _prefetched_readers(
                main_url, dub_url, main_duration, dub_duration, margin, began, window
            )
            result, why = eternal.detectar_rapido(
                main_read,
                dub_read,
                main_duration,
                dub_duration,
                max_offset=margin,
                tolerancia_ms=TOLERANCE_MS,
                janela_filme=window,
                janela_ponto=point,
                n_pontos=points,
            )
            if result is not None:
                break
        if result is None:
            raise SyncError(f"no-match: {why}")
        answer = to_site(result)
        return {
            "ok": True,
            "offset": round(answer["offset"], 3),
            "ratio": answer["ratio"],
            "confidence": result.get("confianca"),
            "status": result.get("status"),
            "seconds": round(time.time() - began, 1),
            "engine": "eternaldub",
        }
    finally:
        _slots.release()


def _prefetched_readers(main_url, dub_url, main_duration, dub_duration, margin, began, window):
    # Only the first pair is certain. Verification points depend on the match.
    main = pcm_reader(main_url, began)
    dub = pcm_reader(dub_url, began)
    if min(main_duration, dub_duration) < 4 * window:
        return main, dub
    first = min(120.0, 0.1 * main_duration)
    t0 = max(0.0, (first - margin) / eternal.R_MAX - 5)
    t1 = min(dub_duration, (first + window + margin) / eternal.R_MIN + 5)
    with ThreadPoolExecutor(max_workers=2) as pool:
        film = pool.submit(main, first, window)
        voice = pool.submit(dub, t0, t1 - t0)
        film_data = film.result()
        voice_data = voice.result()

    def cached(reader, key, data):
        def read(start, length):
            if (start, length) == key:
                return data
            return reader(start, length)
        return read

    return cached(main, (first, window), film_data), cached(dub, (t0, t1 - t0), voice_data)


# Speeds a dub can have against the movie (25 fps vs 23.976 fps ...), as the site knows them.
COMMON_RATIOS = [1, 23.976 / 25, 25 / 23.976, 24 / 25, 25 / 24, 23.976 / 24, 24 / 23.976]


def check_dub(dub_url, main_duration=0.0):
    """A quick look (a few seconds) at a dub before the long measuring (B295).

    Reads its length and 6 s of sound at three places of the movie. A dub that
    cannot be opened, is another cut, or has no sound in the middle is dropped
    here instead of after a minute and a half of measuring."""
    check_url(dub_url)
    began = time.time()
    deadline = began + 27
    duration, why = probe_duration(dub_url, deadline=deadline)
    if not duration > 0:
        return {"ok": False, "detail": "unreadable", "why": why}
    if main_duration > 0:
        # A TV cut or a longer cut is fine (EternalDub follows cuts); only a file that
        # is nowhere near the movie's length is dropped.
        if not (0.4 * main_duration <= duration <= 2.5 * main_duration):
            return {
                "ok": False,
                "detail": "other-cut",
                "duration": round(duration, 1),
                "main": round(main_duration, 1),
            }
    read = pcm_reader(dub_url, began, timeout=16, deadline=deadline)
    errors = [None] * 3
    results = [None, None, None]

    def sample(index, fraction):
        try:
            data = read(max(0.0, duration * fraction - 3), 6.0)
            loud = float(np.sqrt(np.mean(data.astype(np.float64) ** 2))) if len(data) else 0.0
            results[index] = (len(data) / eternal.SR_AUDIO, loud)
        except SyncError as exc:
            errors[index] = str(exc)
            results[index] = (0.0, 0.0)

    threads = [threading.Thread(target=sample, args=(i, f)) for i, f in enumerate((0.15, 0.5, 0.85))]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=max(0, deadline - time.time()))
    good = sum(1 for r in results if r and r[0] >= 4.0 and r[1] > 40.0)
    if good < 2:
        if any(errors) or None in results:
            return {"ok": False, "detail": "unreadable", "why": next(filter(None, errors), "slow-source")}
        return {
            "ok": False,
            "detail": "no-sound",
            "samples": [[round(v, 1) for v in r] if r else None for r in results],
        }
    return {"ok": True, "duration": round(duration, 1), "seconds": round(time.time() - began, 1)}
