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
        t = np.arange(int(30 * SR)) / SR
        voice = 0.25 * np.sin(2 * np.pi * 900 * t) * (np.sin(2 * np.pi * 0.5 * t) > 0)
        hum = 0.3 * np.sin(2 * np.pi * 50 * t)
        cls.room = (voice + hum).astype(np.float32)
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

    def test_the_room_hum_goes_and_the_voice_stays(self):
        result = remux.start("", self.room_url, client="test", clean=True)
        sid = result["session_id"]
        remux._sessions[sid]["proc"].wait(timeout=120)
        got = decode_stream(remux.SESSIONS_DIR / sid)
        remux.cleanup(sid)
        def voice_over_hum(samples):
            part = samples[SR * 2: SR * 26]
            spectrum = np.abs(np.fft.rfft(part))
            freqs = np.fft.rfftfreq(len(part), 1 / SR)
            return spectrum[(freqs > 880) & (freqs < 920)].max() / spectrum[(freqs > 45) & (freqs < 55)].max()

        before, after = voice_over_hum(self.room), voice_over_hum(got)
        # The hum at least 20 dB lower next to the voice.
        self.assertGreater(after / before, 10, f"before {before:.2f}, after {after:.2f}")


if __name__ == "__main__":
    unittest.main()
