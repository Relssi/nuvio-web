"""B310: a dub of another cut, mapped piece by piece.

The movie and the dub here share their music and effects (as a real dub does)
and have their own voices; some stretches are dialogue only, where little sound
is shared. The dub is cut from the movie's timeline with known cuts, so the map
can be checked against the truth.
"""

import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

import dubmap
import dubsync
import eternaldub_detect as eternal

SR = eternal.SR_AUDIO


def band_noise(rng, seconds, low, high):
    n = int(seconds * SR)
    out = np.empty(n, np.float32)
    block = 1 << 18
    freqs = np.fft.rfftfreq(block, 1.0 / SR)
    mask = ((freqs >= low) & (freqs < high)).astype(np.float32)
    for i in range(0, n, block):
        spec = np.fft.rfft(rng.standard_normal(block).astype(np.float32)) * mask
        piece = np.fft.irfft(spec, block).astype(np.float32)
        out[i:i + block] = piece[: min(block, n - i)]
    return out / (out.std() + 1e-9)


def envelope(rng, seconds, step, low_db, high_db):
    n = int(seconds * SR)
    size = int(step * SR)
    levels = 10 ** (rng.uniform(low_db, high_db, n // size + 2) / 20)
    return np.repeat(levels, size)[:n].astype(np.float32)


def soundtrack(seed, seconds, quiet=()):
    """Music and effects: bands with their own loudness over time; `quiet` stretches
    (dialogue scenes) are 30 dB lower."""
    rng = np.random.default_rng(seed)
    x = np.zeros(int(seconds * SR), np.float32)
    for low, high in ((80, 250), (250, 600), (600, 1200), (1200, 2200), (2200, 3800)):
        x += band_noise(rng, seconds, low, high) * envelope(rng, seconds, rng.uniform(0.08, 0.3), -30, 0)
    for start, end in quiet:
        x[int(start * SR):int(end * SR)] *= 0.03
    return x


def voices(seed, seconds, level=0.5):
    """Someone talking now and then (different in the movie and in the dub)."""
    rng = np.random.default_rng(seed)
    talk = band_noise(rng, seconds, 300, 3000)
    on = np.zeros(int(seconds * SR), np.float32)
    t = 0.0
    while t < seconds:
        length = rng.uniform(0.3, 3.0)
        if rng.random() < 0.5:
            on[int(t * SR):int((t + length) * SR)] = rng.uniform(0.3, 1.0)
        t += length
    return talk * on * level


def to_pcm(x):
    return np.clip(x * 3000, -32767, 32767).astype("<i2")


def build_dub(me, parts, r=1.0, seed=99):
    """parts: ("movie", from, to) copies the movie's music; ("extra", seconds) is a
    scene only the dub has. r: movie_time = r * dub_time + delay."""
    rng = np.random.default_rng(seed)
    chunks = []
    for part in parts:
        if part[0] == "movie":
            chunks.append(me[int(part[1] * SR):int(part[2] * SR)])
        else:
            chunks.append(soundtrack(int(rng.integers(1 << 30)), part[1]))
    y = np.concatenate(chunks)
    if abs(r - 1.0) > 1e-9:
        # The dub plays r times faster than the movie (PAL).
        pos = np.arange(int(len(y) / r)) * r
        y = np.interp(pos, np.arange(len(y)), y).astype(np.float32)
    return y


def truth_pieces(parts, r=1.0):
    """The pieces [from, to, delay] the parts mean (movie_time = r * dub_time + delay)."""
    pieces, dub_at = [], 0.0
    for part in parts:
        if part[0] == "movie":
            length = part[2] - part[1]
            pieces.append([part[1], part[2], part[1] - r * dub_at])
            dub_at += length / r
        else:
            dub_at += part[1] / r
    return pieces


class Case:
    def __init__(self, seconds, parts, r=1.0, quiet=(), seed=1):
        me = soundtrack(seed, seconds, quiet)
        self.film = to_pcm(me + voices(seed + 1, seconds))
        dub_me = build_dub(me, parts, r, seed + 2)
        self.dub = to_pcm(dub_me + voices(seed + 3, len(dub_me) / SR))
        self.film_dur, self.dub_dur, self.r = seconds, len(self.dub) / SR, r
        self.truth = truth_pieces(parts, r)
        self.reads = {"film": 0.0, "dub": 0.0}

    def read_film(self, start, length):
        self.reads["film"] += length
        return self.film[int(start * SR):int((start + length) * SR)]

    def read_dub(self, start, length):
        self.reads["dub"] += length
        return self.dub[int(start * SR):int((start + length) * SR)]

    def marks(self, *times):
        out = []
        for t in times:
            piece = next(p for p in self.truth if p[0] <= t <= p[1])
            out.append((t, piece[2], 20.0))
        return out


def timeline(pieces, film_dur, step=0.1):
    t = np.arange(0.0, film_dur, step)
    delay = np.full(len(t), np.nan)
    for a, b, d in pieces:
        delay[(t >= a) & (t < b)] = d
    return delay


def assert_map(test, pieces, truth, film_dur, quiet=(), delay_s=0.06):
    """Never the dub out of place (at most half a second at each cut); the movie's own
    sound instead of the dub only where the sound does not tell (a dialogue scene at
    the cut), plus a few seconds."""
    test.assertIsNotNone(pieces)
    test.assertEqual(len(pieces), len(truth), f"pieces {pieces}\ntruth {truth}")
    got, want = timeline(pieces, film_dur), timeline(truth, film_dur)
    playing = ~np.isnan(got)
    wrong = np.sum(playing & (np.isnan(want) | (np.abs(got - want) > delay_s))) * 0.1
    lost = np.sum(~playing & ~np.isnan(want)) * 0.1
    cuts = len(truth) - 1
    test.assertLess(wrong, 0.5 * cuts + 0.3, f"dub out of place {wrong:.1f}s\npieces {pieces}\ntruth {truth}")
    allowed = sum(b - a for a, b in quiet) + 3.0 * cuts + 3.0
    test.assertLess(lost, allowed, f"dub missing {lost:.1f}s\npieces {pieces}\ntruth {truth}")


class MapTests(unittest.TestCase):
    def run_map(self, case, marks, seconds=600):
        began = time.time()
        pieces, probes = dubmap.build_map(
            case.read_film, case.read_dub, case.film_dur, case.dub_dur, case.r, marks, seconds=seconds
        )
        self.last = (round(time.time() - began, 1), probes, dict(case.reads))
        return pieces

    def test_movie_has_two_scenes_the_dub_lacks(self):
        parts = [("extra", 5.0), ("movie", 0, 600), ("movie", 690, 1500), ("movie", 1620, 2400)]
        quiet = [(560, 610), (1480, 1530)]
        case = Case(2400, parts, quiet=quiet, seed=11)
        pieces = self.run_map(case, case.marks(130, 450, 2000))
        assert_map(self, pieces, case.truth, case.film_dur, quiet)

    def test_dub_has_two_scenes_the_movie_lacks(self):
        parts = [("movie", 3, 800), ("extra", 75.0), ("movie", 800, 1700), ("extra", 40.0), ("movie", 1700, 2400)]
        case = Case(2400, parts, seed=21)
        pieces = self.run_map(case, case.marks(130))
        assert_map(self, pieces, case.truth, case.film_dur)

    def test_pal_dub_with_a_scene_the_dub_lacks_and_one_it_adds(self):
        r = 25 / 23.976
        parts = [("movie", 0, 900), ("movie", 1010, 1800), ("extra", 50.0), ("movie", 1800, 2700)]
        quiet = [(880, 930)]
        case = Case(2700, parts, r=r, quiet=quiet, seed=31)
        pieces = self.run_map(case, case.marks(130, 1500))
        assert_map(self, pieces, case.truth, case.film_dur, quiet)

    def test_a_drama_with_two_scenes_only_the_dub_has(self):
        # B311 (Tigre de Papel): long dialogue scenes, where neither delay is heard,
        # cover most of the movie; the census and the probes between two cuts often
        # land in one. The dub is never put out of place, and the map finishes.
        parts = [("movie", 0, 480), ("extra", 79.0), ("movie", 480, 2000), ("extra", 26.0), ("movie", 2000, 3000)]
        quiet = [(200, 460), (520, 700), (760, 1150), (1230, 1500), (1580, 1960), (2030, 2300), (2380, 2700)]
        case = Case(3000, parts, quiet=quiet, seed=71)
        pieces = self.run_map(case, case.marks(130))
        assert_map(self, pieces, case.truth, case.film_dur, quiet)

    def test_one_delay_is_not_a_map(self):
        parts = [("extra", 2.0), ("movie", 0, 2000)]
        case = Case(2000, parts, seed=41)
        self.assertIsNone(self.run_map(case, case.marks(130, 900, 1500)))

    def test_a_dub_of_another_movie_gives_no_map(self):
        case = Case(2000, [("movie", 0, 2000)], seed=51)
        other = Case(2000, [("movie", 0, 2000)], seed=52)
        case.dub = other.dub
        with self.assertRaises(dubmap.MapError):
            self.run_map(case, [(130, 0.0, 9.0), (900, 37.0, 9.0)])


class HeldTests(unittest.TestCase):
    """B311: the map reads each second of a file once; a look that covers what an
    earlier one read asks only for the rest, and gets the same samples."""

    def test_a_read_asks_only_for_what_was_not_read(self):
        sound = np.arange(200 * SR, dtype=np.int64).astype(np.int16)
        asked = []

        def read(start, length):
            asked.append((round(start, 3), round(length, 3)))
            return sound[int(round(start * SR)):int(round((start + length) * SR))]

        mapper = dubmap.Mapper(read, read, 200, 200, 1.0, time.time() + 60)
        try:
            first = mapper.held["dub"].get(50.0, 80.0).result()
            again = mapper.held["dub"].get(40.0, 100.0).result()
            inside = mapper.held["dub"].get(60.0, 70.0).result()
        finally:
            mapper.close()
        self.assertEqual(sorted(asked), [(40.0, 10.0), (50.0, 30.0), (80.0, 20.0)])
        self.assertEqual(mapper.read_s["dub"], 60.0)
        np.testing.assert_array_equal(first, sound[50 * SR:80 * SR])
        np.testing.assert_array_equal(again, sound[40 * SR:100 * SR])
        np.testing.assert_array_equal(inside, sound[60 * SR:70 * SR])

    def test_a_read_that_failed_is_tried_again(self):
        sound = np.ones(100 * SR, np.int16)
        tries = []

        def read(start, length):
            tries.append(start)
            if len(tries) == 1:
                raise OSError("the link answered 503")
            return sound[int(start * SR):int((start + length) * SR)]

        mapper = dubmap.Mapper(read, read, 100, 100, 1.0, time.time() + 60)
        try:
            self.assertIsNone(mapper.held["film"].get(10.0, 30.0).result())
            self.assertEqual(len(mapper.held["film"].get(10.0, 30.0).result()), 20 * SR)
        finally:
            mapper.close()
        self.assertEqual(tries, [10.0, 10.0])


class SpeedTests(unittest.TestCase):
    """B311: the measuring prefers the same speed at its first place even when another
    one scores a little better there. When the points then find nothing at that speed,
    they are tried at the other one."""

    def test_a_pal_dub_whose_first_minute_fits_both_speeds(self):
        case = Case(2400, [("movie", 0, 2400)], r=25 / 23.976, seed=81)
        real = eternal._casar

        def casar(fw, f0, dub_feat, d0, r, taxa=eternal.TAXA_AUDIO):
            delay, z = real(fw, f0, dub_feat, d0, r, taxa)
            if fw.shape[1] >= 59 * eternal.TAXA_AUDIO and abs(r - 1.0) < 1e-9:
                return delay, 40.0  # the music at the start fits the same speed too
            return delay, z

        with patch.object(eternal, "_casar", casar):
            result, why = eternal.detectar_rapido(case.read_film, case.read_dub, case.film_dur, case.dub_dur)
        self.assertIsNotNone(result, why)
        self.assertEqual(result["status"], "VELOCIDADE")
        self.assertAlmostEqual(result["r"], 25 / 23.976, places=6)
        self.assertAlmostEqual(result["atraso"], 0.0, delta=0.08)


class FindOffsetTests(unittest.TestCase):
    """The whole measuring, as the server answers it: the usual measure sees places
    that disagree, the map follows, and the answer is in the site's terms."""

    @patch("dubsync.check_url")
    @patch("dubsync.subprocess.run")
    def test_the_server_answers_another_cut_with_pieces(self, run, check):
        parts = [("extra", 5.0), ("movie", 0, 600), ("movie", 690, 1500), ("movie", 1620, 2400)]
        case = Case(2400, parts, seed=61)
        tracks = {"film-cut": case.film, "dub-cut": case.dub}

        def read(cmd, **kwargs):
            track = tracks[cmd[cmd.index("-i") + 1]]
            start = round(float(cmd[cmd.index("-ss") + 1]) * SR)
            size = round(float(cmd[cmd.index("-t") + 1]) * SR)
            return SimpleNamespace(stdout=track[start:start + size].tobytes(), stderr=b"", returncode=0)

        run.side_effect = read
        # B312: the stages the site's loading window shows, in the order they happen.
        stages = []
        wide = []
        tell = dubsync.tell

        def record(job, stage, *args, **kwargs):
            if job == "corte-1":
                stages.append(stage)
                wide.append(bool(kwargs.get("wide")))
            tell(job, stage, *args, **kwargs)

        with patch("dubsync.tell", side_effect=record):
            answer = dubsync.find_offset("film-cut", "dub-cut", case.film_dur, case.dub_dur, job="corte-1")
        self.assertEqual(answer["status"], "MAPA", answer.get("map"))
        self.assertEqual(stages[0], "abrindo")
        order = [s for s in dict.fromkeys(stages) if s != "abrindo"]
        self.assertEqual(order[:2], ["comparando", "pontos"])
        self.assertEqual(order[-4:], ["mapa-censo", "mapa-cortes", "mapa-conferindo", "pronto"])
        self.assertEqual(dubsync.progress_of(["corte-1"])["corte-1"]["stage"], "pronto")
        # B314: the points 85 s and 205 s away are found where they are (up to 3 min):
        # the map follows the narrow measuring, without the wide one first.
        self.assertFalse(any(wide), "the wide measuring ran before the map")
        self.assertEqual(answer["end"], 2400)
        # dub_time = ratio * movie_time + offset in each piece; the truth's delay is the other way.
        pieces = [[p["from"], p["to"], -p["offset"]] for p in answer["pieces"]]
        assert_map(self, pieces, case.truth, case.film_dur)
        self.assertEqual(answer["offset"], answer["pieces"][1]["offset"])


if __name__ == "__main__":
    unittest.main()
