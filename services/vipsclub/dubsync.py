"""Finds how far a dubbed soundtrack is shifted from a movie's own.

The measuring is EternalDub's (https://github.com/EternalTools/EternalDub, MIT,
see ETERNALDUB-LICENSE.txt): eternaldub_detect.detectar_rapido listens to a
minute of the movie and to the part of the dub where it can be, finds the
delay and the speed (PAL 25 fps vs 23.976 fps ...), then checks four more
places of the movie. This file only reads the audio from the two links and
translates the answer to what the site expects:
    dub_time = movie_time * ratio + offset
"""

from concurrent.futures import Future, ThreadPoolExecutor
import ipaddress
import re
import os
import socket
import subprocess
import threading
import time
from urllib.parse import urlparse

import numpy as np

import dubmap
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
# B310: a dub of another cut is mapped piece by piece after the measuring.
MAP_SECONDS = 100
# The whole answer, measuring and map, within what the app waits for (210 s, B310).
REQUEST_SECONDS = 190

_slots = threading.BoundedSemaphore(4)
# Reads of the debrid links at the same time: more than this gets "429 Too Many
# Requests" from the CDN (B301).
_reads = threading.BoundedSemaphore(6)

# Measurings the site no longer needs (B309): another voice is already playing.
# Each one stops at its next read, so its slot and its reads go to the others.
_STOPPED_FOR_S = 600
_stopped = {}
_stopped_lock = threading.Lock()


def _job_id(value):
    return str(value or "")[:64]


def stop_jobs(jobs):
    """Marks measurings as no longer needed. Returns how many ids were taken."""
    now = time.time()
    taken = [_job_id(job) for job in list(jobs or [])[:16] if _job_id(job)]
    with _stopped_lock:
        for old in [job for job, at in _stopped.items() if now - at > _STOPPED_FOR_S]:
            del _stopped[old]
        for job in taken:
            _stopped[job] = now
    return len(taken)


def job_stopped(job):
    job = _job_id(job)
    if not job:
        return False
    with _stopped_lock:
        return job in _stopped


# B312: what each measuring is doing now, for the site's loading window. The site
# shows these stages instead of a percentage it would have to guess.
_PROGRESS_FOR_S = 600
_progress = {}
_progress_lock = threading.Lock()


def tell(job, stage, part=None, parts=None, wide=False):
    """Stage of a measuring: abrindo, comparando (place part of parts), pontos (point
    part of parts), mapa-censo, mapa-cortes (part of parts found), mapa-conferindo,
    pronto, falhou, parou. wide: the second search, farther from the first place."""
    job = _job_id(job)
    if not job:
        return
    now = time.time()
    with _progress_lock:
        for old in [j for j, p in _progress.items() if now - p["at"] > _PROGRESS_FOR_S]:
            del _progress[old]
        began = _progress.get(job, {}).get("began", now)
        _progress[job] = {"stage": str(stage), "part": part, "parts": parts, "wide": bool(wide),
                          "at": now, "began": began}


def progress_of(jobs):
    """{job: {"stage", "seconds"[, "part", "parts", "wide"]}} for the jobs known."""
    now = time.time()
    out = {}
    with _progress_lock:
        for job in (_job_id(j) for j in list(jobs or [])[:16]):
            p = _progress.get(job)
            if not job or not p:
                continue
            item = {"stage": p["stage"], "seconds": round(now - p["began"], 1)}
            if p["part"] is not None and p["parts"]:
                item["part"], item["parts"] = int(p["part"]), int(p["parts"])
            if p["wide"]:
                item["wide"] = True
            out[job] = item
    return out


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
    duration, why, _ = probe_header(url, timeout, deadline)
    return duration, why


_LANGS = {"por": "pt", "pob": "pt", "ptb": "pt", "eng": "en", "spa": "es", "fre": "fr", "fra": "fr",
          "ger": "de", "deu": "de", "ita": "it", "jpn": "ja",
          # Names instead of codes (B306): TorBox and some files say "Portuguese".
          "portuguese": "pt", "portugues": "pt", "português": "pt", "brazilian": "pt",
          "english": "en", "inglês": "en", "ingles": "en", "spanish": "es", "español": "es",
          "french": "fr", "german": "de", "italian": "it", "japanese": "ja",
          "und": "", "unk": "", "?": ""}


def _lang(value):
    base = re.split(r"[-_ (]", str(value or "").strip().lower())[0]
    return _LANGS.get(base, base[:2])


def audio_languages(header):
    """The language tag of every audio track, in order ("" when untagged)."""
    found = []
    for line in str(header or "").splitlines():
        match = re.search(r"Stream #\d+:\d+(?:\[[^\]]*\])?(?:\(([A-Za-z_-]+)\))?: Audio:", line)
        if match:
            found.append((match.group(1) or "").lower())
    return found


def pick_track(languages, track, language):
    """The track to read: the one asked for, unless its tag says another language
    while another track has the one asked for (B304: TorBox's number of the track
    is trusted only when the file agrees). B306: a track tagged English is never
    the dub when another track has no tag ("Dual" files often leave the
    Portuguese one untagged)."""
    track = track_number(track)
    if track >= max(1, len(languages)):
        track = 0
    want = _lang(language) if language else ""
    if not want or not languages:
        return track
    if _lang(languages[track]) == want:
        return track
    same = [i for i, tag in enumerate(languages) if _lang(tag) == want]
    if same:
        return same[0]
    if want != "en" and _lang(languages[track]) == "en":
        untagged = [i for i, tag in enumerate(languages) if not _lang(tag)]
        if untagged:
            return untagged[0]
    return track


def probe_header(url, timeout=14, deadline=None):
    """(seconds, why, header text): what ffmpeg reads from the start of the file."""
    cmd = [FFMPEG, "-nostdin", "-hide_banner", "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
           "-user_agent", UA, "-rw_timeout", "10000000", "-i", url]
    try:
        _, out = _run(cmd, timeout, deadline or time.time() + timeout)
    except SyncError as exc:
        return 0.0, str(exc), ""
    return (*_duration(out), out)


def _duration(out):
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


def _kind(url):
    path = urlparse(str(url or "")).path.lower()
    return "hls" if path.endswith(".m3u8") or "/hls" in path else "file"


def _short(seconds):
    seconds = max(0, int(seconds))
    return f"{seconds // 60}:{seconds % 60:02d}"


class Trace:
    """Every read of one measuring: which link, where, how long it took (B304).
    No address goes in it (the links carry the person's keys)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.entries = []

    def add(self, role, start, length, began, outcome):
        took = time.time() - began
        with self.lock:
            self.entries.append(f"{role} {_short(start)}+{int(round(length))}s {took:.1f}s{outcome}")
        print(f"[dubsync] {role} {_short(start)}+{int(round(length))}s {took:.1f}s{outcome}", flush=True)

    def text(self):
        with self.lock:
            return " | ".join(self.entries[-12:])


def track_number(value):
    """Which audio track of a file to read (0 = the first): the site sends the
    dub's own language track when it sends the file itself, not TorBox's HLS (B304)."""
    try:
        number = int(value or 0)
    except (TypeError, ValueError):
        return 0
    return number if 0 <= number <= 31 else 0


# B305: a read for the measuring must go at least this many times faster than
# the movie plays. A voice slower than that (seen: 42 s for 111 s of sound)
# cannot be measured within the budget, and holding it to the end cost about
# two minutes of loading before the next voice was tried.
MIN_READ_PACE = 4.0


# Reads of the last minutes (B306): the measurings of one movie made at the same
# time read the same pieces of it; each piece is read once and given to all.
_SHARED_FOR_S = 300
_SHARED_MAX = 48
_shared = {}
_shared_lock = threading.Lock()


def _shared_read(key, read, wait):
    """(data, read_before): read() once per key while it is kept; another caller
    waits for that read instead of making its own, up to `wait` seconds."""
    with _shared_lock:
        now = time.time()
        for old in [k for k, (at, _) in _shared.items() if now - at > _SHARED_FOR_S]:
            del _shared[old]
        while len(_shared) >= _SHARED_MAX:
            del _shared[min(_shared, key=lambda k: _shared[k][0])]
        held = _shared.get(key)
        if held is None:
            future = Future()
            _shared[key] = (now, future)
    if held is not None:
        try:
            return held[1].result(timeout=wait), True
        except TimeoutError:
            raise SyncError("slow-source")
        except Exception:
            return read(), False  # the first one failed: this one reads itself
    try:
        data = read()
    except BaseException as exc:
        with _shared_lock:
            if _shared.get(key, (0, None))[1] is future:
                del _shared[key]
        future.set_exception(exc)
        raise
    future.set_result(data)
    return data, False


class _Pieces:
    """One measuring's reads (B306): pieces read ahead at the same time, and a
    read that falls inside one of them is cut from it instead of read again."""

    def __init__(self, reader):
        self.reader = reader
        self.pieces = []
        self.lock = threading.Lock()

    def _holding(self, start, length):
        for at, size, future in self.pieces:
            if at <= start + 1e-6 and start + length <= at + size + 1e-6:
                return at, size, future
        return None

    def keep(self, start, length, data):
        done = Future()
        done.set_result(data)
        with self.lock:
            self.pieces.append((start, length, done))

    def ahead(self, pool, start, length):
        with self.lock:
            if self._holding(start, length) is None:
                self.pieces.append((start, length, pool.submit(self.reader, start, length)))

    def __call__(self, start, length):
        with self.lock:
            hit = self._holding(start, length)
        if hit is None:
            return self.reader(start, length)
        at, size, future = hit
        data = future.result()
        if abs(start - at) < 1e-6 and abs(length - size) < 1e-6:
            return data
        first = max(0, int(round((start - at) * eternal.SR_AUDIO)))
        return data[first:first + int(round(length * eternal.SR_AUDIO))]


def read_limit(length, timeout, pace):
    """Seconds one read may take: the reader's limit, or less when a pace is set."""
    if not pace:
        return timeout
    return min(timeout, max(20.0, float(length) / pace + 5.0))


def pcm_reader(url, began, timeout=75, deadline=None, trace=None, role="?", track=0, pace=None, share=False,
               job=""):
    """ler(t0, duration) -> mono 8 kHz int16 samples, as EternalDub wants."""
    track = track_number(track)

    def read(start, length):
        if job_stopped(job):
            raise SyncError("cancelled")
        if time.time() > (deadline or began + BUDGET_SECONDS):
            raise SyncError("slow-source")
        started = time.time()
        again = False
        try:
            if share:
                data, again = _shared_read(
                    (url, track, round(start, 3), round(length, 3)),
                    lambda: _read(start, length),
                    _remaining(deadline or began + BUDGET_SECONDS),
                )
            else:
                data = _read(start, length)
        except SyncError as exc:
            if trace:
                trace.add(role, start, length, started, f" {exc}")
            raise
        if trace:
            trace.add(role, start, length, started, (" já lido" if again else "") + ("" if len(data) else " vazio"))
        return data

    def _read(start, length):
        cmd = [
            FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error",
            "-protocol_whitelist", "http,https,tcp,tls,crypto,httpproxy",
            "-user_agent", UA, "-rw_timeout", "20000000",
            "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", url,
            "-map", f"0:a:{track}", "-vn", "-sn", "-dn",
            # A gap before or inside the sound stays a gap, so times stay true.
            "-af", "aresample=async=1:first_pts=0",
            "-ac", "1", "-ar", str(eternal.SR_AUDIO), "-c:a", "pcm_s16le", "-f", "s16le", "-",
        ]
        out, stderr = _run(cmd, read_limit(length, timeout, pace), deadline or began + BUDGET_SECONDS)
        if not out.stdout and out.returncode:
            raise SyncError("no-track" if "matches no streams" in stderr else "unreadable-audio")
        data = out.stdout
        return np.frombuffer(data[: len(data) // 2 * 2], dtype="<i2").copy()

    return read


def to_site(result):
    """EternalDub: movie_time = r * dub_time + delay  ->  site: dub_time = ratio * movie_time + offset."""
    r = float(result["r"]) * float(result.get("extra_r", 1.0))
    delay = float(result["atraso"])
    return {"ratio": 1.0 / r, "offset": -delay / r}


def find_offset(main_url, dub_url, main_duration=0.0, dub_duration=0.0, main_track=0, dub_track=0, job=""):
    check_url(main_url)
    check_url(dub_url)
    if job_stopped(job):
        tell(job, "parou")
        raise SyncError("cancelled")
    if not _slots.acquire(blocking=False):
        tell(job, "falhou")
        raise SyncError("busy")
    trace = Trace()
    try:
        result = _find_offset(main_url, dub_url, main_duration, dub_duration, trace, main_track, dub_track, job)
        tell(job, "pronto")
        return result
    except SyncError as exc:
        exc.reads = trace.text()
        if str(exc) == "cancelled":
            tell(job, "parou")
            print(f"[dubsync] parou: outra voz já entrou · {exc.reads}", flush=True)
        else:
            tell(job, "falhou")
            print(f"[dubsync] falhou: {exc} · {exc.reads}", flush=True)
        raise
    except Exception:
        tell(job, "falhou")
        raise
    finally:
        _slots.release()


def _find_offset(main_url, dub_url, main_duration, dub_duration, trace, main_track=0, dub_track=0, job=""):
    began = time.time()
    deadline = began + BUDGET_SECONDS
    tell(job, "abrindo")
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
    # The narrow search looks at one place only; when it is not there, the dub is
    # more than 30 s off and the wide search looks at the three (B304).
    passes = [(NARROW_OFFSET, 30.0, 20.0, 3, True)]
    # Reserve the wide search for the more informative minute-long sample.
    if min(main_duration, dub_duration) >= 240:
        passes.append((MAX_OFFSET, 60.0, 40.0, 4, False))
    else:
        passes.append((MAX_OFFSET, 30.0, 20.0, 3, False))
    partials = []
    for wide, (margin, window, point, points, only_first) in enumerate(passes):
        if job_stopped(job):
            raise SyncError("cancelled")
        partial = {}
        partials.append(partial)
        # B312: the first place is read before the measuring looks at it.
        tell(job, "comparando", 1, 1 if only_first else 3, wide=bool(wide))

        def stage(name, part, parts, wide=bool(wide)):
            tell(job, "comparando" if name == "lugar" else "pontos", part, parts, wide=wide)
        main_read, dub_read = _prefetched_readers(
            main_url, dub_url, main_duration, dub_duration, margin, began, window, trace,
            main_track, dub_track, job,
        )
        # B306: the checking places are read all at once, not one after another.
        pool = ThreadPoolExecutor(max_workers=6)

        def ahead(wanted):
            for kind, start, length in wanted:
                (main_read if kind == "filme" else dub_read).ahead(pool, start, length)

        try:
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
                so_primeira=only_first,
                antes_dos_pontos=ahead,
                parcial=partial,
                etapa=stage,
            )
        finally:
            pool.shutdown(wait=False, cancel_futures=True)
        if result is not None:
            break
    for partial in partials:
        if partial.get("tabela"):
            # B311: the speeds the first place was tried at, for the server's log.
            speeds = " · ".join(f"x{float(t['r']):.4f} z{float(t['z']):.0f}" for t in partial["tabela"])
            print(f"[dubsync] 1º trecho: {speeds} · usada x{float(partial['r']):.4f} · "
                  f"bateram {partial.get('n_boas')} de {partial.get('n_total')}", flush=True)
    # B310: places that disagree (another cut), or a first place found and too few
    # others (the cut moved them further than they were looked for): the map.
    base = result if result is not None and result.get("status") == "CORTES" else None
    if base is None and result is None:
        found = [p for p in partials if p.get("janelas")]
        base = max(found, key=lambda p: len(p["janelas"])) if found else None
    mapped = None
    if base is not None:
        seconds = min(MAP_SECONDS, REQUEST_SECONDS - (time.time() - began))
        mapped = (
            _map_cut(main_url, dub_url, main_duration, dub_duration, base, trace, main_track, dub_track, job, seconds)
            if seconds >= 30
            else {"why": "no-time"}
        )
        if mapped.get("pieces"):
            return {**mapped, "seconds": round(time.time() - began, 1), "reads": trace.text()}
    if result is None:
        # The lengths tell a wrong film or another cut apart from a bad read (B304).
        extra = f" · mapa: {mapped['why']}" if mapped and mapped.get("why") else ""
        raise SyncError(f"no-match: {why} · filme {_short(main_duration)} · voz {_short(dub_duration)}{extra}")
    answer = to_site(result)
    return {
        "ok": True,
        "offset": round(answer["offset"], 3),
        "ratio": answer["ratio"],
        "confidence": result.get("confianca"),
        "status": result.get("status"),
        "seconds": round(time.time() - began, 1),
        "engine": "eternaldub",
        "reads": trace.text(),
        **({"map": mapped["why"]} if mapped and mapped.get("why") else {}),
    }


def _map_cut(main_url, dub_url, main_duration, dub_duration, base, trace, main_track, dub_track, job,
             seconds=MAP_SECONDS):
    """{"pieces": [...], ...} in the site's terms, or {"why": reason} (B310)."""
    began = time.time()
    deadline = began + seconds
    r = float(base.get("r") or 1.0)
    marks = [(j["t"], j["offset"], j["z"]) for j in base.get("janelas", []) if j.get("z", 0) >= eternal.Z_MIN_JANELA]
    read_film = pcm_reader(main_url, began, deadline=deadline, trace=trace, role=f"filme({_kind(main_url)})",
                           track=main_track, pace=MIN_READ_PACE, share=True, job=job)
    read_dub = pcm_reader(dub_url, began, deadline=deadline, trace=trace, role=f"voz({_kind(dub_url)})",
                          track=dub_track, pace=MIN_READ_PACE, share=True, job=job)
    try:
        tell(job, "mapa-censo")
        pieces, probes = dubmap.build_map(
            read_film, read_dub, main_duration, dub_duration, r, marks, seconds=seconds,
            stop=lambda: job_stopped(job), log=lambda text: print(f"[dubsync] {text}", flush=True),
            # B312: where the map is, for the site's loading window.
            step=lambda name, part=None, parts=None: tell(job, f"mapa-{name}", part, parts),
        )
    except dubmap.MapError as exc:
        if str(exc) == "cancelled":
            raise SyncError("cancelled")
        print(f"[dubsync] mapa falhou: {exc} ({time.time() - began:.0f}s)", flush=True)
        return {"why": str(exc)}
    if not pieces:
        return {"why": "one-delay"}
    print(f"[dubsync] mapa: {dubmap.describe(pieces)} · {probes} sondas · {time.time() - began:.0f}s", flush=True)
    longest = max(pieces, key=lambda p: p[1] - p[0])
    return {
        "ok": True,
        "offset": round(float(-longest[2] / r), 3),
        "ratio": 1.0 / r,
        # dub_time = ratio * movie_time + offset, piece by piece; no dub between pieces.
        "pieces": [
            {"from": round(float(p[0]), 3), "to": round(float(p[1]), 3), "offset": round(float(-p[2] / r), 3)}
            for p in pieces
        ],
        "map": dubmap.describe(pieces),
        "map_seconds": round(time.time() - began, 1),
        # Where the movie ends: the voice is made up to there and no further.
        "end": round(float(main_duration), 3),
        "confidence": "MEDIA",
        "status": "MAPA",
        "engine": "eternaldub",
    }


def _prefetched_readers(
    main_url, dub_url, main_duration, dub_duration, margin, began, window, trace=None, main_track=0, dub_track=0,
    job="",
):
    # Only the first pair is certain. Verification points depend on the match.
    main = _Pieces(pcm_reader(
        main_url, began, trace=trace, role=f"filme({_kind(main_url)})", track=main_track, pace=MIN_READ_PACE,
        share=True, job=job,
    ))
    dub = _Pieces(pcm_reader(
        dub_url, began, trace=trace, role=f"voz({_kind(dub_url)})", track=dub_track, pace=MIN_READ_PACE,
        share=True, job=job,
    ))
    if min(main_duration, dub_duration) < 4 * window:
        return main, dub
    first = min(120.0, 0.1 * main_duration)
    t0 = max(0.0, (first - margin) / eternal.R_MAX - 5)
    t1 = min(dub_duration, (first + window + margin) / eternal.R_MIN + 5)
    with ThreadPoolExecutor(max_workers=2) as pool:
        film = pool.submit(main.reader, first, window)
        voice = pool.submit(dub.reader, t0, t1 - t0)
        main.keep(first, window, film.result())
        dub.keep(t0, t1 - t0, voice.result())
    return main, dub


# Speeds a dub can have against the movie (25 fps vs 23.976 fps ...), as the site knows them.
COMMON_RATIOS = [1, 23.976 / 25, 25 / 23.976, 24 / 25, 25 / 24, 23.976 / 24, 24 / 23.976]


def check_dub(dub_url, main_duration=0.0, dub_track=0, dub_language="", main_url="", main_track=0):
    """A quick look (a few seconds) at a dub before the long measuring (B295).

    Reads its length and a few seconds of sound (B304: one place, two at most). A dub that
    cannot be opened, is another cut, or has no sound in the middle is dropped
    here instead of after a minute and a half of measuring."""
    check_url(dub_url)
    began = time.time()
    deadline = began + 27
    # The movie's own file (B304), read at the same time as the dub's header:
    # when the server cannot open it the site measures with the movie's HLS.
    main_answer = {}
    main_probe = None
    if main_url:
        check_url(main_url)
        main_probe = threading.Thread(
            target=lambda: main_answer.update(zip(("duration", "why"), probe_duration(main_url, deadline=deadline))),
            daemon=True,
        )
        main_probe.start()
    # A file that opens does so in a few seconds; 10 s is the wait (B306).
    duration, why, header = probe_header(dub_url, timeout=10, deadline=deadline)
    if not duration > 0:
        return {"ok": False, "detail": "unreadable", "why": why}
    languages = audio_languages(header)
    dub_track = pick_track(languages, dub_track, dub_language)
    if main_probe:
        main_probe.join(timeout=max(0.0, deadline - time.time()))
    main_ok = None if not main_url else bool(main_answer.get("duration", 0) > 0)
    extra = {
        "track": dub_track,
        "tracks": len(languages),
        # Every track's tag, for the site's log (B306): "eng, por".
        "languages": [tag or "?" for tag in languages][:8],
        "main_ok": main_ok,
    }
    if main_url and not main_ok:
        extra["main_why"] = main_answer.get("why", "slow-source")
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
    trace = Trace()
    read = pcm_reader(
        dub_url, began, timeout=16, deadline=deadline, trace=trace, role=f"voz({_kind(dub_url)})", track=dub_track
    )
    # One piece where the measuring starts reading (it is then already converted
    # when the link is TorBox's on-the-fly HLS), a second one only when that piece
    # is silent (B304). Three far-apart pieces at once made TorBox convert three
    # places of every voice at the same time and answer 403/429 (B301).
    first = min(120.0, 0.1 * (main_duration if main_duration > 0 else duration))
    passed = {
        "ok": True,
        "duration": round(duration, 1),
        "reads": "",
        **extra,
    }
    results = []
    for at, length in ((first, 10.0), (duration * 0.5, 8.0)):
        try:
            data = read(max(0.0, at), length)
        except SyncError as exc:
            if results and results[0][0] >= 4.0:
                # The first piece was sound, only quiet: the measuring decides.
                return {**passed, "seconds": round(time.time() - began, 1), "reads": trace.text()}
            if str(exc) == "slow-source":
                # The file opened (its length and tracks were read) and is only slow
                # to read now, as a host is on its first touch (seen on the Space:
                # 16 s for one 10 s piece, then about 5 s each): not a bad dub. The
                # measuring has the time for it (B304).
                return {**passed, "slow": True, "seconds": round(time.time() - began, 1), "reads": trace.text()}
            return {"ok": False, "detail": "unreadable", "why": str(exc), "reads": trace.text(), **extra}
        loud = float(np.sqrt(np.mean(data.astype(np.float64) ** 2))) if len(data) else 0.0
        results.append((len(data) / eternal.SR_AUDIO, loud))
        if results[-1][0] >= 4.0 and loud > 40.0:
            return {**passed, "seconds": round(time.time() - began, 1), "reads": trace.text()}
    return {
        "ok": False,
        "detail": "no-sound",
        "samples": [[round(v, 1) for v in r] for r in results],
        "reads": trace.text(),
        **extra,
    }
