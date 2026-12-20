"""A film recorded in a cinema (B318): where its screen is, and its sound cleaned.

A real ffmpeg makes a small film (a picture inside black, like a cinema's wall) and
a sound with the room's hum, served over a local HTTP server.
Run: python -m unittest test_cinema
"""

import http.server
import shutil
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path

import numpy as np

import dubsync
import remux
from test_remux_pieces import RangeHandler, decode_stream, write_wav, SR


class CinemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = Path(tempfile.mkdtemp(prefix="cinema-"))
        # 640x360 film: the screen is 480x200 at (80, 90), black around it.
        subprocess.run(
            [remux.FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
             "testsrc2=size=480x200:rate=10:duration=40", "-vf", "pad=640:360:80:90:black",
             "-c:v", "libx264", "-preset", "ultrafast", "-g", "10", str(cls.folder / "film.mp4")],
            check=True, timeout=120,
        )
        # A cinema microphone: the sound muffled (nothing above 3 kHz), one channel.
        rng = np.random.default_rng(7)
        noise = rng.standard_normal(int(30 * SR))
        spectrum = np.fft.rfft(noise)
        freqs = np.fft.rfftfreq(len(noise), 1 / SR)
        spectrum[freqs > 3000] *= 0.03
        cls.room = (0.2 * np.fft.irfft(spectrum, len(noise)) / np.std(np.fft.irfft(spectrum, len(noise)))).astype(np.float32)
        write_wav(cls.folder / "room.wav", cls.room)
        handler = lambda *args, **kwargs: RangeHandler(*args, directory=str(cls.folder), **kwargs)
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.film_url, cls.room_url = f"{base}/film.mp4", f"{base}/room.wav"
        cls.check_url = dubsync.check_url
        dubsync.check_url = lambda url: None
        remux.STARTS_PER_MINUTE = 1000

    @classmethod
    def tearDownClass(cls):
        dubsync.check_url = cls.check_url
        cls.server.shutdown()
        shutil.rmtree(cls.folder, ignore_errors=True)

    def test_the_screen_box(self):
        box = remux.find_screen(self.film_url, duration=40)
        self.assertEqual((box["width"], box["height"]), (640, 360))
        self.assertLessEqual(abs(box["x"] - 80), 4)
        self.assertLessEqual(abs(box["y"] - 90), 4)
        self.assertLessEqual(abs(box["w"] - 480), 8)
        self.assertLessEqual(abs(box["h"] - 200), 8)

    def test_the_muffled_sound_gets_its_highs_back(self):
        result = remux.start("", self.room_url, client="test", clean=True)
        sid = result["session_id"]
        remux._sessions[sid]["proc"].wait(timeout=120)
        got = decode_stream(remux.SESSIONS_DIR / sid)
        remux.cleanup(sid)
        self.assertGreater(len(got), SR * 25)

        def brightness(samples):
            part = samples[SR * 2: SR * 26]
            spectrum = np.abs(np.fft.rfft(part)) ** 2
            freqs = np.fft.rfftfreq(len(part), 1 / SR)
            return spectrum[(freqs > 4000) & (freqs < 10000)].sum() / spectrum[(freqs > 200) & (freqs < 1000)].sum()

        before, after = brightness(self.room), brightness(got)
        # The highs next to the body of the sound at least 5 dB up (more brings up hiss).
        self.assertGreater(after / before, 3, f"before {before:.4f}, after {after:.4f}")


if __name__ == "__main__":
    unittest.main()
