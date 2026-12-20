"""The voice of a dub from another cut, made piece by piece (B310).

A real ffmpeg reads generated sound over a local HTTP server (with byte ranges,
like the real links), and the stream it makes is compared with what the movie
should sound like. Run: python -m unittest test_remux_pieces
"""

import http.server
import os
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path

import numpy as np

import dubsync
import remux

SR = 48000


class RangeHandler(http.server.SimpleHTTPRequestHandler):
    """Byte ranges, as the file links the site plays have (ffmpeg seeks with them)."""

    def log_message(self, *args):
        pass

    def send_head(self):
        path = Path(self.translate_path(self.path))
        if not path.is_file():
            self.send_error(404)
            return None
        size = path.stat().st_size
        start, end = 0, size - 1
        ranged = self.headers.get("Range", "").startswith("bytes=")
        if ranged:
            first, _, last = self.headers["Range"][6:].partition("-")
            start = int(first) if first else 0
            end = int(last) if last else size - 1
        handle = open(path, "rb")
        handle.seek(start)
        self.send_response(206 if ranged else 200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if ranged:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        self.remaining = end - start + 1
        return handle

    def copyfile(self, source, outputfile):
        left = getattr(self, "remaining", None)
        while left is None or left > 0:
            chunk = source.read(65536 if left is None else min(65536, left))
            if not chunk:
                break
            try:
                outputfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                break
            if left is not None:
                left -= len(chunk)


def write_wav(path, samples):
    stereo = np.repeat(samples[:, None], 2, axis=1)
    with wave.open(str(path), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes((np.clip(stereo, -1, 1) * 30000).astype("<i2").tobytes())


def sound(seed, seconds):
    """A quarter of a second at a time, two tones of random pitch and loudness: every
    moment sounds different, and AAC keeps tones as they are (noise it only imitates)."""
    rng = np.random.default_rng(seed)
    slot = SR // 4
    n = int(seconds * SR)
    t = np.arange(slot) / SR
    shape = np.hanning(slot)
    out = np.zeros(n + slot, np.float32)
    for k in range(0, n, slot):
        f1, f2 = rng.uniform(200, 2500, 2)
        out[k:k + slot] = shape * (rng.uniform(0.1, 0.4) * np.sin(2 * np.pi * f1 * t + rng.uniform(0, 6.3))
                                   + rng.uniform(0.05, 0.3) * np.sin(2 * np.pi * f2 * t + rng.uniform(0, 6.3)))
    return out[:n]


def decode_stream(directory):
    """The session's HLS stream as mono samples at SR."""
    ffmpeg = remux.FFMPEG
    out = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-allowed_extensions", "ALL",
         "-i", str(directory / "index.m3u8"), "-f", "s16le", "-ac", "1", "-ar", str(SR), "pipe:1"],
        capture_output=True, timeout=120,
    ).stdout
    return np.frombuffer(out, "<i2").astype(np.float32) / 30000.0


def lag_at(got, want, at, span=2.0, search=0.25):
    """Where `want` around `at` s is in `got` (s; 0 = in place), and how well (every
    lag up to `search` s, each window's own loudness taken out)."""
    a, n, s = int(at * SR), int(span * SR), int(search * SR)
    piece = want[a:a + n].astype(np.float64)
    lo, hi = max(0, a - s), min(len(got), a + s + n)
    if hi - lo < n:
        return None, 0.0
    other = got[lo:hi].astype(np.float64)
    size = 1 << int(np.ceil(np.log2(len(other) + n)))
    corr = np.fft.irfft(np.fft.rfft(other, size) * np.conj(np.fft.rfft(piece, size)), size)[: len(other) - n + 1]
    power = np.concatenate([[0.0], np.cumsum(other ** 2)])
    norms = np.sqrt(power[n:] - power[:-n]) * np.linalg.norm(piece) + 1e-9
    score = corr / norms
    best = int(np.argmax(score))
    return (lo + best - a) / SR, float(score[best])


class PiecesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = Path(tempfile.mkdtemp(prefix="pieces-"))
        cls.movie = sound(1, 120.0)
        # The dub lacks 40-60 s of the movie and has 10 s of its own after the movie's 90 s.
        cls.dub_track = np.concatenate([cls.movie[: 40 * SR], cls.movie[60 * SR: 90 * SR],
                                        sound(3, 10.0), cls.movie[90 * SR:]])
        write_wav(cls.folder / "movie.wav", cls.movie)
        write_wav(cls.folder / "dub.wav", cls.dub_track)
        handler = lambda *args, **kwargs: RangeHandler(*args, directory=str(cls.folder), **kwargs)
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.movie_url, cls.dub_url = f"{base}/movie.wav", f"{base}/dub.wav"
        cls.check_url = dubsync.check_url
        dubsync.check_url = lambda url: None  # a local server is not a public address
        remux.STARTS_PER_MINUTE = 1000
        # The map: dub = movie + offset.
        cls.pieces = [{"from": 0, "to": 40, "offset": 0}, {"from": 60, "to": 90, "offset": -20},
                      {"from": 90, "to": 120, "offset": -10}]

    @classmethod
    def tearDownClass(cls):
        dubsync.check_url = cls.check_url
        cls.server.shutdown()
        shutil.rmtree(cls.folder, ignore_errors=True)

    def make(self, start_at, fill=True):
        result = remux.start("", self.dub_url, offset=0, ratio=1.0, start_at=start_at, client="test",
                             pieces=self.pieces, fill_url=self.movie_url if fill else "", end=120.0)
        sid = result["session_id"]
        directory = remux.SESSIONS_DIR / sid
        info = remux._sessions[sid]
        info["proc"].wait(timeout=120)
        got = decode_stream(directory)
        remux.cleanup(sid)
        return got

    def assert_in_place(self, got, want, places):
        """The same sound everywhere, all at one lag (the encoder's own start, ~21 ms)."""
        lags = []
        for at in places:
            lag, score = lag_at(got, want, at)
            self.assertIsNotNone(lag, at)
            self.assertGreater(score, 0.95, f"{at}s: {score:.2f}")
            lags.append(lag)
        self.assertLess(max(lags) - min(lags), 0.0005, [round(x * 1000, 1) for x in lags])
        self.assertLess(abs(float(np.median(lags))), 0.03)

    def test_the_voice_follows_the_movie_across_both_kinds_of_cut(self):
        got = self.make(0.0)
        self.assertAlmostEqual(len(got) / SR, 120.0, delta=0.2)
        # Before the cut, in the scene the dub lacks (the movie's own sound fills it),
        # after it, around the scene only the dub has, and after that.
        self.assert_in_place(got, self.movie, (5.0, 38.0, 45.0, 57.5, 61.0, 75.0, 87.5, 91.0, 110.0))

    def test_starting_inside_the_scene_the_dub_lacks(self):
        got = self.make(50.0)
        self.assertAlmostEqual(len(got) / SR, 70.0, delta=0.2)
        self.assert_in_place(got, self.movie[int(50 * SR):], (1.0, 7.5, 12.0, 45.0))

    def test_without_the_movie_the_missing_scene_is_silence_not_a_shift(self):
        got = self.make(30.0, fill=False)
        self.assertAlmostEqual(len(got) / SR, 90.0, delta=0.2)
        hole = got[int(12 * SR): int(28 * SR)]  # movie 42-58 s
        self.assertLess(float(np.abs(hole).max()), 0.01)
        self.assert_in_place(got, self.movie[int(30 * SR):], (2.0, 35.0, 65.0))

    def test_plan_fills_the_gaps_and_waits_for_the_dub_to_begin(self):
        pieces = remux.clean_pieces([{"from": 0, "to": 50, "offset": -5}, {"from": 70, "to": 100, "offset": -25}], 1.0)
        self.assertEqual(remux.plan(pieces, 0.0, 110.0, 1.0),
                         [("fill", 0.0, 5.0), ("dub", 5.0, 50.0, -5.0), ("fill", 50.0, 70.0),
                          ("dub", 70.0, 100.0, -25.0), ("fill", 100.0, 110.0)])
        self.assertEqual(remux.plan(pieces, 80.0, 100.0, 1.0), [("dub", 80.0, 100.0, -25.0)])

    def test_bad_pieces_are_not_used(self):
        self.assertEqual(remux.clean_pieces([{"from": 0, "to": 50, "offset": 0}, {"from": 40, "to": 60, "offset": 9}], 1.0), [])
        self.assertEqual(remux.clean_pieces([{"from": 10, "to": 5, "offset": 0}], 1.0), [])
        self.assertEqual(remux.clean_pieces("x", 1.0), [])


if __name__ == "__main__":
    unittest.main()
