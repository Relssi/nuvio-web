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
TOLERANCE_MS = 80.0
BUDGET_SECONDS = 170

_slots = threading.BoundedSemaphore(2)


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


def probe_duration(url):
    """Length (s) of a file or stream as ffmpeg reads it from its header, or 0."""
    try:
        out = subprocess.run(
            [FFMPEG, "-nostdin", "-hide_banner", "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
             "-user_agent", UA, "-rw_timeout", "20000000", "-i", url],
            capture_output=True, text=True, timeout=30,
        ).stderr
    except Exception:
        return 0.0
    for line in out.splitlines():
        if "Duration:" in line:
            try:
                h, m, sec = line.split("Duration:")[1].split(",")[0].strip().split(":")
                return int(h) * 3600 + int(m) * 60 + float(sec)
            except ValueError:
                return 0.0
    return 0.0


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
        try:
            out = subprocess.run(cmd, capture_output=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise SyncError("slow-source")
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
    if not main_duration > 0:
        main_duration = probe_duration(main_url)
    if not dub_duration > 0:
        dub_duration = probe_duration(dub_url)
    if not (main_duration > 0 and dub_duration > 0):
        raise SyncError("no-duration")
    if not _slots.acquire(blocking=False):
        raise SyncError("busy")
    began = time.time()
    try:
        result, why = eternal.detectar_rapido(
            pcm_reader(main_url, began),
            pcm_reader(dub_url, began),
            main_duration,
            dub_duration,
            max_offset=MAX_OFFSET,
            tolerancia_ms=TOLERANCE_MS,
        )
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
