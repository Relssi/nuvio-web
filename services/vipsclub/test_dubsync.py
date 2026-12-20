import subprocess
import threading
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


    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_check_reads_one_place_when_it_has_sound(self, run, check):
        loud = (np.random.default_rng(3).integers(-9000, 9000, 10 * sync.eternal.SR_AUDIO)).astype("<i2")
        run.side_effect = [response(b"Duration: 01:30:00.00, start: 0"), response(stdout=loud.tobytes(), code=0)]
        result = sync.check_dub("dub", 5400)
        self.assertTrue(result["ok"])
        self.assertEqual(run.call_count, 2)  # the header and ONE piece (B304)
        self.assertIn("voz(file) 2:00+10s", result["reads"])

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_check_looks_again_only_after_silence(self, run, check):
        sr = sync.eternal.SR_AUDIO
        quiet = np.zeros(10 * sr, dtype="<i2")
        loud = (np.random.default_rng(4).integers(-9000, 9000, 8 * sr)).astype("<i2")
        run.side_effect = [
            response(b"Duration: 01:30:00.00, start: 0"),
            response(stdout=quiet.tobytes(), code=0),
            response(stdout=loud.tobytes(), code=0),
        ]
        self.assertTrue(sync.check_dub("dub", 5400)["ok"])
        self.assertEqual(run.call_count, 3)

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_slow_file_is_left_to_the_measuring(self, run, check):
        run.side_effect = [
            response(b"Duration: 01:30:00.00, start: 0"),
            sync.subprocess.TimeoutExpired("ffmpeg", 16),
        ]
        answer = sync.check_dub("dub", 5400)
        self.assertTrue(answer["ok"])  # it opened, it is only slow (B304)
        self.assertTrue(answer["slow"])
        self.assertIn("slow-source", answer["reads"])
        run.side_effect = [
            response(b"Duration: 01:30:00.00, start: 0"),
            response(b"Server returned 403 Forbidden"),
        ]
        self.assertFalse(sync.check_dub("dub", 5400)["ok"])  # a refused link still is

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_failed_measure_says_which_read(self, run, check):
        run.return_value = response(b"Server returned 403 Forbidden")
        with self.assertRaises(sync.SyncError) as caught:
            sync.find_offset("film", "dub", 5400, 5400, job="medida-403")
        self.assertEqual(str(caught.exception), "http-403")
        # B312: the site's window learns it failed, not just that it took long.
        self.assertEqual(sync.progress_of(["medida-403"])["medida-403"]["stage"], "falhou")
        self.assertIn("http-403", caught.exception.reads)
        self.assertNotIn("dub ", caught.exception.reads)  # roles only, never the link


    def test_slow_voice_is_given_up_on_its_first_slow_read(self):
        self.assertEqual(sync.read_limit(111, 75, sync.MIN_READ_PACE), 32.75)  # 42 s was seen: given up
        self.assertEqual(sync.read_limit(30, 75, sync.MIN_READ_PACE), 20.0)  # a slow first touch still fits
        self.assertEqual(sync.read_limit(380, 75, sync.MIN_READ_PACE), 75)
        self.assertEqual(sync.read_limit(111, 16, None), 16)  # the check keeps its own

    def test_track_follows_the_language_the_file_says(self):
        header = (
            "  Stream #0:0(eng): Video: h264\n"
            "  Stream #0:1(eng): Audio: eac3, 48000 Hz\n"
            "  Stream #0:2[0x1100](por): Audio: ac3, 48000 Hz\n"
            "  Stream #0:3: Audio: aac\n"
        )
        languages = sync.audio_languages(header)
        self.assertEqual(languages, ["eng", "por", ""])
        self.assertEqual(sync.pick_track(languages, 0, "por"), 1)  # TorBox said 0, the file says 1
        self.assertEqual(sync.pick_track(languages, 1, "pt-BR"), 1)
        self.assertEqual(sync.pick_track(languages, 2, ""), 2)
        self.assertEqual(sync.pick_track(languages, 9, "por"), 1)
        self.assertEqual(sync.pick_track([], 4, "por"), 0)
        # B306: English is never the dub when another track is not English.
        self.assertEqual(sync.pick_track(["eng", ""], 0, "pt"), 1)
        self.assertEqual(sync.pick_track(["eng", "und"], 0, "pt"), 1)
        self.assertEqual(sync.pick_track(["eng", "eng"], 1, "pt"), 1)  # nothing better: as asked
        self.assertEqual(sync.pick_track(["por", "eng"], 1, "pt"), 0)
        self.assertEqual(sync.pick_track(["eng"], 0, "pt"), 0)
        self.assertEqual(sync.pick_track(["eng", "spa"], 0, "pt"), 0)  # Spanish is no Portuguese either

    def test_language_names_and_untagged(self):
        # B306: TorBox and some files name the language instead of its code.
        self.assertEqual(sync._lang("Portuguese"), "pt")
        self.assertEqual(sync._lang("pt-BR"), "pt")
        self.assertEqual(sync._lang("English"), "en")
        self.assertEqual(sync._lang("und"), "")
        self.assertEqual(sync.pick_track(["eng", "und"], 0, "Portuguese"), 1)

    def test_a_read_inside_one_read_ahead_is_cut_from_it(self):
        # B306: the checking places are read at once; a read inside one is not made again.
        rate = sync.eternal.SR_AUDIO
        calls = []

        def reader(start, length):
            calls.append((start, length))
            return np.arange(int(start * rate), int((start + length) * rate), dtype=np.int64)

        pieces = sync._Pieces(reader)
        pieces.keep(10.0, 20.0, reader(10.0, 20.0))
        part = pieces(12.0, 5.0)
        self.assertEqual(len(part), 5 * rate)
        self.assertEqual(int(part[0]), 12 * rate)
        self.assertEqual(len(calls), 1)
        pieces(40.0, 5.0)  # outside: read
        self.assertEqual(calls[-1], (40.0, 5.0))

    def test_the_same_piece_is_read_once_for_two_measurings(self):
        # B306: measurings of one movie at the same time share its pieces.
        made = []

        def read():
            made.append(1)
            time.sleep(0.2)
            return np.zeros(8, dtype="<i2")

        key = ("http://movie", 0, 120.0, 30.0, time.time())
        answers = []
        threads = [threading.Thread(target=lambda: answers.append(sync._shared_read(key, read, 5))) for _ in range(3)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(made), 1)
        self.assertEqual(sorted(again for _, again in answers), [False, True, True])

    def test_a_dub_of_another_cut_stops_once_three_good_places_cannot_be_reached(self):
        sr = sync.eternal.SR_AUDIO
        rng = np.random.default_rng(23)

        def noise(seconds):
            sound = rng.integers(-12000, 12000, size=seconds * sr, dtype=np.int16)
            sound.reshape(-1, sr // 10)[:] //= rng.integers(1, 20, (seconds * 10, 1), dtype=np.int16)
            return sound

        film = noise(1500)
        # The same start, then another cut: nothing after 5 min is in the dub.
        dub = np.concatenate([film[: 300 * sr], noise(1200)])
        film_reads = []

        def read_film(t0, d):
            film_reads.append(t0)
            return film[round(t0 * sr): round((t0 + d) * sr)]

        def read_dub(t0, d):
            return dub[round(t0 * sr): round((t0 + d) * sr)]

        result, why = sync.eternal.detectar_rapido(
            read_film, read_dub, 1500, 1500, max_offset=30, janela_filme=30, janela_ponto=20, n_pontos=4,
            so_primeira=True,
        )
        self.assertIsNone(result)
        self.assertIn("poucos trechos", why)
        # The points are at 5:00, 10:50, 16:40 and 22:30, and all fail. After the
        # third one fails, three good places cannot be reached: 22:30 is not read.
        self.assertIn(1000.0, film_reads)
        self.assertNotIn(1350.0, film_reads)

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_a_measuring_the_site_no_longer_needs_stops_at_its_next_read(self, run, check):
        sr = sync.eternal.SR_AUDIO
        rng = np.random.default_rng(29)
        sound = rng.integers(-12000, 12000, size=900 * sr, dtype=np.int16)
        tracks = {"film-stop": sound, "dub-stop": sound}  # names of its own: reads are shared
        reads = []

        def read(cmd, **kwargs):
            reads.append(cmd)
            if len(reads) == 2:
                sync.stop_jobs(["voz-2", "", None])  # another voice started playing
            track = tracks[cmd[cmd.index("-i") + 1]]
            start = round(float(cmd[cmd.index("-ss") + 1]) * sr)
            size = round(float(cmd[cmd.index("-t") + 1]) * sr)
            return response(stdout=track[start:start + size].tobytes(), code=0)

        run.side_effect = read
        with self.assertRaisesRegex(sync.SyncError, "cancelled"):
            sync.find_offset("film-stop", "dub-stop", 900, 900, job="voz-2")
        self.assertLessEqual(len(reads), 4)  # the first pair, and nothing after the stop
        self.assertEqual(sync.progress_of(["voz-2"])["voz-2"]["stage"], "parou")
        # Another measuring goes on, and a stopped one does not start again.
        self.assertTrue(sync.find_offset("film-stop", "dub-stop", 900, 900, job="voz-3")["ok"])
        with self.assertRaisesRegex(sync.SyncError, "cancelled"):
            sync.find_offset("film-stop", "dub-stop", 900, 900, job="voz-2")
        self.assertEqual(sync.stop_jobs(["x" * 200]), 1)
        self.assertTrue(sync.job_stopped("x" * 64))

    def test_the_site_reads_each_measurings_stage(self):
        # B312: the loading window shows what the server is doing, not a guess.
        sync.tell("", "abrindo")  # a measuring without a name is not kept
        sync.tell("etapa-1", "abrindo")
        sync.tell("etapa-1", "pontos", 2, 4, wide=True)
        sync.tell("etapa-2", "comparando", 1, 1)
        answer = sync.progress_of(["etapa-1", "etapa-2", "nenhuma", "", None])
        self.assertEqual(set(answer), {"etapa-1", "etapa-2"})
        self.assertEqual(
            {k: v for k, v in answer["etapa-1"].items() if k != "seconds"},
            {"stage": "pontos", "part": 2, "parts": 4, "wide": True},
        )
        self.assertNotIn("wide", answer["etapa-2"])
        self.assertGreaterEqual(answer["etapa-1"]["seconds"], 0)
        # Seconds count from the measuring's first stage, not its latest.
        sync._progress["etapa-1"]["began"] -= 30
        sync.tell("etapa-1", "pronto")
        self.assertGreaterEqual(sync.progress_of(["etapa-1"])["etapa-1"]["seconds"], 30)
        self.assertNotIn("part", sync.progress_of(["etapa-1"])["etapa-1"])
        # Forgotten after 10 minutes, at the next stage anyone tells.
        sync._progress["etapa-2"]["at"] -= 601
        sync.tell("etapa-3", "abrindo")
        self.assertEqual(set(sync.progress_of(["etapa-1", "etapa-2", "etapa-3"])), {"etapa-1", "etapa-3"})


if __name__ == "__main__":
    unittest.main()

