import subprocess
import time
import unittest
from unittest.mock import patch

import numpy as np

import dubsync as sync


def response(stderr=b"", stdout=b"", code=1):
    return subprocess.CompletedProcess([], code, stdout, stderr)


class SyncTests(unittest.TestCase):
    @patch("dubsync.subprocess.run")
    def test_refused_audio_is_not_a_mismatch(self, run):
        run.return_value = response(b"Server returned 403 Forbidden")
        with self.assertRaisesRegex(sync.SyncError, "http-403"):
            sync.pcm_reader("dub", time.time())(10, 6)
        self.assertEqual(run.call_count, 1)

    @patch("dubsync.time.sleep")
    @patch("dubsync.subprocess.run")
    def test_backoff_then_header(self, run, sleep):
        run.side_effect = [response(b"HTTP error 429 Too Many Requests"),
                           response(b"Duration: 01:05:03.50, start: 0\nAt least one output file must be specified")]
        self.assertEqual(sync.probe_duration("dub"), (3903.5, ""))
        sleep.assert_called_once_with(1.5)

    @patch("dubsync.subprocess.run")
    def test_deadline_includes_wait_and_retries(self, run):
        run.return_value = response(b"HTTP error 429")
        self.assertEqual(sync.probe_duration("dub", deadline=time.time() + 1), (0, "http-429"))
        self.assertLessEqual(run.call_args.kwargs["timeout"], 1)
        self.assertEqual(run.call_count, 1)

    @patch("dubsync.subprocess.run")
    def test_hidden_link(self, run):
        run.return_value = response(b"https://example.org/?secret=abc: invalid data")
        self.assertEqual(sync.probe_duration("dub"), (0, "no-header"))

    def test_drift(self):
        result = sync.to_site({"r": 1, "extra_r": 1.0002, "atraso": 2})
        self.assertAlmostEqual(result["ratio"] * 6003.2 + result["offset"], 6000)

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_wide_search_with_known_delay(self, run, check):
        sr = sync.eternal.SR_AUDIO
        rng = np.random.default_rng(17)
        sound = rng.integers(-12000, 12000, size=900 * sr, dtype=np.int16)
        sound.reshape(-1, sr // 10)[:] //= rng.integers(1, 20, (9000, 1), dtype=np.int16)
        tracks = {"film": sound, "dub": np.pad(sound, (45 * sr, 0))}
        def read(cmd, **kwargs):
            track = tracks[cmd[cmd.index("-i") + 1]]
            start = round(float(cmd[cmd.index("-ss") + 1]) * sr)
            size = round(float(cmd[cmd.index("-t") + 1]) * sr)
            return response(stdout=track[start:start + size].tobytes(), code=0)
        run.side_effect = read
        result = sync.find_offset("film", "dub", 900, 945)
        self.assertAlmostEqual(result["offset"], 45, delta=0.08)
        self.assertAlmostEqual(result["ratio"], 1, places=4)


if __name__ == "__main__":
    unittest.main()

