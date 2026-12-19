"""Finds how far a dubbed soundtrack is shifted from a movie's own.

The measuring is EternalDub's (https://github.com/EternalTools/EternalDub, MIT,
see ETERNALDUB-LICENSE.txt): eternaldub_detect.detectar_rapido listens to a
minute of the movie and to the part of the dub where it can be, finds the
delay and the speed (PAL 25 fps vs 23.976 fps ...), then checks four more
places of the movie. This file only reads the audio from the two links and
translates the answer to what the site expects:
    dub_time = movie_time * ratio + offset
"""

import ipaddress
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


def _busy(stderr_text):
    text = (stderr_text or "").lower()
    return "429" in text or "too many requests" in text or "503" in text or "502" in text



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


def probe_duration(url, timeout=14):
    """(seconds, why): the length ffmpeg reads from the header, or 0 and a short reason."""
    out = ""
    for attempt in range(3):
        try:
            with _reads:
                out = subprocess.run(
                    [FFMPEG, "-nostdin", "-hide_banner", "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
                     "-user_agent", UA, "-rw_timeout", "10000000", "-i", url],
                    capture_output=True, text=True, timeout=timeout,
                ).stderr
        except subprocess.TimeoutExpired:
            return 0.0, "timeout"
        except Exception:
            return 0.0, "error"
        if "Duration:" in out or not _busy(out):
            break
        time.sleep(1.5 * (attempt + 1))
    for line in out.splitlines():
        if "Duration:" in line:
            try:
                h, m, sec = line.split("Duration:")[1].split(",")[0].strip().split(":")
                return int(h) * 3600 + int(m) * 60 + float(sec), ""
            except ValueError:
                break
    if "Duration: N/A" in out:
        return 0.0, "duration-unknown"
    lines = [l.strip() for l in out.splitlines() if l.strip() and "Input #" not in l and "At least one output" not in l]
    reason = lines[-1][:90] if lines else "no-header"
    return 0.0, reason


def pcm_reader(url, began, timeout=75):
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
        out = None
        for attempt in range(3):
            try:
                with _reads:
                    out = subprocess.run(cmd, capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired:
                raise SyncError("slow-source")
            if out.stdout or not _busy(out.stderr.decode("utf-8", "ignore")):
                break
            time.sleep(1.5 * (attempt + 1))  # the CDN asked to slow down
        data = out.stdout
        return np.frombuffer(data[: len(data) // 2 * 2], dtype="<i2").copy()

    return read


def to_site(result):
    """EternalDub: movie_time = r * dub_time + delay  ->  site: dub_time = ratio * movie_time + offset."""
    r = float(result["r"])
    delay = float(result["atraso"])
    return {"ratio": 1.0 / r, "offset": -delay / r}


def find_offset(main_url, dub_url, main_duration=0.0, dub_duration=0.0):
    check_url(main_url)
    check_url(dub_url)
    # The site cannot always read a length (a stream still being made, a phone
    # that cannot open the dub): the server reads it from the files (B293).
    why = {}
    if not main_duration > 0:
        main_duration, why["main"] = probe_duration(main_url)
    if not dub_duration > 0:
        dub_duration, why["dub"] = probe_duration(dub_url)
    if not main_duration > 0:
        raise SyncError(f"no-duration:main:{why.get('main', '')}")
    if not dub_duration > 0:
        raise SyncError(f"no-duration:dub:{why.get('dub', '')}")
    if not _slots.acquire(blocking=False):
        raise SyncError("busy")
    began = time.time()
    try:
        result, why = None, "no-match"
        # Most dubs are a few seconds off: look in a narrow place first (it reads
        # a third of the sound), the whole +-3 min only when that finds nothing
        # (B295). It is the same measuring; only the place it starts looking.
        # Short pieces first (a third of the data: the film is read whole, picture
        # included), the full pieces only when the short ones do not settle it (B300).
        for margin, window, point, points in (
            (NARROW_OFFSET, 30.0, 20.0, 3),
            (MAX_OFFSET, 30.0, 20.0, 3),
            (MAX_OFFSET, 60.0, 40.0, 4),
        ):
            main_read, dub_read = _prefetched_readers(
                main_url, dub_url, main_duration, dub_duration, margin, began, window, point, points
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
            if result is not None or time.time() - began > BUDGET_SECONDS * 0.6:
                break
            # Not found anywhere in +-3 min: longer pieces will not find it either.
            if margin == MAX_OFFSET and "encontrei" in str(why):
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


def _prefetched_readers(
    main_url, dub_url, main_duration, dub_duration, margin, began, window=60.0, point=40.0, points=4
):
    """The readers EternalDub uses, with the places it will ask for first already
    being read side by side (the sound of the movie and of the dub, and the
    movie's check points), instead of one after the other."""
    read_main = pcm_reader(main_url, began)
    read_dub = pcm_reader(dub_url, began)
    first = min(120.0, 0.1 * main_duration)
    jobs = []  # (reader, start, length)
    if first + window <= main_duration:
        jobs.append((read_main, first, window))
        t0 = max(0.0, (first - margin) / eternal.R_MAX - 5)
        t1 = min(dub_duration, (first + window + margin) / eternal.R_MIN + 5)
        if t1 - t0 >= 20:
            jobs.append((read_dub, t0, t1 - t0))
    # The four check points, as EternalDub spreads them when the dub covers the whole movie.
    for p in (main_duration * f for f in np.linspace(0.2, 0.9, points)):
        if abs(p - first) > window + point and p + point + 15 < main_duration and p + point + 100 < main_duration:
            jobs.append((read_main, p, point))
    cache = {}

    def run(entry, reader, start, length):
        try:
            entry["data"] = reader(start, length)
        except Exception:
            entry["data"] = None
        entry["done"].set()

    for reader, start, length in jobs:
        entry = {"done": threading.Event(), "data": None}
        cache[(id(reader), round(start, 2), round(length, 2))] = entry
        threading.Thread(target=run, args=(entry, reader, start, length), daemon=True).start()

    def cached(reader):
        def read(start, length):
            entry = cache.pop((id(reader), round(start, 2), round(length, 2)), None)
            if entry is not None:
                entry["done"].wait(timeout=90)
                if entry["data"] is not None:
                    return entry["data"]
            return reader(start, length)

        return read

    return cached(read_main), cached(read_dub)


# Speeds a dub can have against the movie (25 fps vs 23.976 fps ...), as the site knows them.
COMMON_RATIOS = [1, 23.976 / 25, 25 / 23.976, 24 / 25, 25 / 24, 23.976 / 24, 24 / 23.976]


def check_dub(dub_url, main_duration=0.0):
    """A quick look (a few seconds) at a dub before the long measuring (B295).

    Reads its length and 6 s of sound at three places of the movie. A dub that
    cannot be opened, is another cut, or has no sound in the middle is dropped
    here instead of after a minute and a half of measuring."""
    check_url(dub_url)
    duration, why = probe_duration(dub_url)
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
    began = time.time()
    read = pcm_reader(dub_url, began, timeout=16)
    results = [None, None, None]

    def sample(index, fraction):
        try:
            data = read(max(0.0, duration * fraction - 3), 6.0)
            loud = float(np.sqrt(np.mean(data.astype(np.float64) ** 2))) if len(data) else 0.0
            results[index] = (len(data) / eternal.SR_AUDIO, loud)
        except Exception:
            results[index] = (0.0, 0.0)

    threads = [threading.Thread(target=sample, args=(i, f)) for i, f in enumerate((0.15, 0.5, 0.85))]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=22)
    good = sum(1 for r in results if r and r[0] >= 4.0 and r[1] > 40.0)
    if good < 2:
        return {
            "ok": False,
            "detail": "no-sound",
            "samples": [[round(v, 1) for v in r] if r else None for r in results],
        }
    return {"ok": True, "duration": round(duration, 1), "seconds": round(time.time() - began, 1)}
