"""Inspeciona metadados de áudio sem armazenar o vídeo."""
import hashlib
import json
import os
import re
import subprocess
import threading
import time
from collections import OrderedDict
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.parse import urlparse

import dubsync

FFPROBE = os.environ.get("FFPROBE", "ffprobe")
TIMEOUT = 8.0
TTL = 24 * 60 * 60
MAX_ENTRIES = 500
_cache = OrderedDict()
_lock = threading.Lock()
_slots = threading.BoundedSemaphore(3)
_portuguese = {"pt", "por", "pob", "pt-br", "pt_br", "pt-pt", "pt_pt"}
_dolby = {"ac3", "eac3", "truehd", "dts"}


class ProbeError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


class CheckedRedirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        try:
            validate_url(newurl)
        except dubsync.SyncError:
            raise ProbeError("invalid_redirect")
        return super().redirect_request(request, fp, code, msg, headers, newurl)


def validate_url(url):
    parsed = urlparse(str(url or ""))
    if parsed.username or parsed.password:
        raise dubsync.SyncError("invalid-url")
    dubsync.check_url(url)


def cache_key(url, torrent_hash, file_id):
    hash_value = str(torrent_hash or "").lower().strip()
    file_value = str(file_id if file_id is not None else "").strip()
    if re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", hash_value) and file_value:
        return "torrent:" + hash_value + ":" + file_value
    return "url:" + hashlib.sha256(url.encode()).hexdigest()


def parse_tracks(data):
    tracks = []
    for stream in data.get("streams", []):
        if stream.get("codec_type") != "audio":
            continue
        language = str((stream.get("tags") or {}).get("language") or "").strip().lower()
        codec = str(stream.get("codec_name") or "unknown").lower()
        tracks.append({
            "index": stream.get("index"), "audio_index": len(tracks), "codec": codec,
            "channels": stream.get("channels"), "language": language or None,
            "title": str((stream.get("tags") or {}).get("title") or ""),
            "portuguese_tag": language in _portuguese,
            "needs_transcoding": True if codec in _dolby else False if codec == "aac" else None,
        })
    preferred = next((track for track in tracks if track["language"] in {"pt-br", "pt_br", "pob"}), None)
    preferred = preferred or next((track for track in tracks if track["portuguese_tag"]), None)
    unknown = any(track["language"] in {None, "und", "unknown", "mul", "zxx"} for track in tracks)
    return {
        "tracks": tracks, "has_portuguese": True if preferred else None if unknown or not tracks else False,
        "portuguese_index": preferred["index"] if preferred else None,
        "portuguese_audio_index": preferred["audio_index"] if preferred else None,
        "language_verified": False,
    }


def resolve_addon(lookup_url, identity):
    parsed = urlparse(str(lookup_url or ""))
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not (host == "elfhosted.com" or host.endswith(".elfhosted.com")):
        raise ProbeError("invalid_addon")
    try:
        validate_url(lookup_url)
        request = Request(lookup_url, headers={"User-Agent": dubsync.UA})
        with build_opener(CheckedRedirects()).open(request, timeout=3) as response:
            final_host = (urlparse(response.geturl()).hostname or "").lower()
            if not (final_host == "elfhosted.com" or final_host.endswith(".elfhosted.com")):
                raise ProbeError("invalid_addon")
            data = json.loads(response.read(2_000_001))
    except (dubsync.SyncError, URLError, ValueError, OSError):
        raise ProbeError("addon_unavailable")
    expected_hash = str(identity.get("hash") or "").lower()
    expected_file = str(identity.get("file") or "")
    expected_name = str(identity.get("filename") or "")
    expected_size = identity.get("size")
    matches = []
    for option in data.get("streams", []):
        if not isinstance(option, dict) or not option.get("url"):
            continue
        hints = option.get("behaviorHints") or {}
        other_hash = str(option.get("infoHash") or "").lower()
        other_file = option.get("fileIdx")
        if expected_hash and other_hash and expected_hash != other_hash:
            continue
        if expected_file.startswith("index:") and other_file is not None and expected_file != "index:" + str(other_file):
            continue
        exact = expected_hash and other_hash == expected_hash and expected_file.startswith("index:") and other_file is not None and expected_file == "index:" + str(other_file)
        name_match = expected_name and expected_name == (hints.get("filename") or option.get("filename"))
        if name_match and expected_size and hints.get("videoSize") and str(expected_size) != str(hints["videoSize"]):
            name_match = False
        if exact or name_match:
            matches.append(option["url"])
    matches = list(dict.fromkeys(matches))
    if len(matches) != 1:
        raise ProbeError("source_not_identified")
    return matches[0]


def inspect(url, torrent_hash=None, file_id=None, lookup_url=None, identity=None):
    if lookup_url:
        url = resolve_addon(lookup_url, identity or {})
    url = str(url or "").strip()
    try:
        validate_url(url)
    except dubsync.SyncError:
        raise ProbeError("invalid_url")
    key = cache_key(url, torrent_hash, file_id)
    now = time.monotonic()
    with _lock:
        entry = _cache.get(key)
        if entry and entry[0] > now:
            _cache.move_to_end(key)
            return {**entry[1], "cached": True}
        _cache.pop(key, None)
    if not _slots.acquire(blocking=False):
        raise ProbeError("busy")
    started = time.monotonic()
    try:
        try:
            request = Request(url, headers={"Range": "bytes=0-0", "User-Agent": dubsync.UA})
            with build_opener(CheckedRedirects()).open(request, timeout=2.5) as response:
                if response.status != 206 or not re.match(r"bytes\s+0-0/\d+", response.headers.get("Content-Range", ""), re.I):
                    raise ProbeError("range_unavailable")
                final_url = response.geturl()
        except HTTPError as exc:
            raise ProbeError("source_http_" + str(exc.code))
        except URLError:
            raise ProbeError("source_unavailable")
        remaining = TIMEOUT - (time.monotonic() - started)
        if remaining <= 0:
            raise ProbeError("timeout")
        args = [FFPROBE, "-v", "error", "-user_agent", dubsync.UA, "-rw_timeout", "3000000", "-probesize", "4194304",
                "-analyzeduration", "2000000", "-format_whitelist", "matroska,mov,avi,mpegts", "-select_streams", "a", "-show_entries",
                "stream=index,codec_type,codec_name,channels:stream_tags=language,title", "-of", "json", final_url]
        try:
            result = subprocess.run(args, capture_output=True, timeout=remaining, check=False)
        except subprocess.TimeoutExpired:
            raise ProbeError("timeout")
        except OSError:
            raise ProbeError("ffprobe_unavailable")
        if result.returncode != 0:
            raise ProbeError("probe_failed")
        try:
            parsed = parse_tracks(json.loads(result.stdout))
        except (ValueError, TypeError):
            raise ProbeError("invalid_probe_result")
        with _lock:
            _cache[key] = (time.monotonic() + TTL, parsed)
            _cache.move_to_end(key)
            while len(_cache) > MAX_ENTRIES:
                _cache.popitem(last=False)
        return {**parsed, "cached": False}
    finally:
        _slots.release()
