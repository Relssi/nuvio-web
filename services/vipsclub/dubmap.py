"""A dub from another cut of the movie, played piece by piece (B310).

dubsync measures the delay in a few places (EternalDub). When the places
disagree, the dub comes from another cut: the movie has a scene the dub lacks
(after it the delay is larger by that scene's length), or the dub has a scene
the movie lacks (after it the delay is smaller). This finds where each change
is, reading little of either file (a 4K file is mostly picture):

1. A probe is 20 s of the movie looked for in the dub where each known delay
   would put it. It answers: this place has that delay, or neither (a scene
   the dub lacks, the cut itself, or a stretch of dialogue with too little
   shared sound: so "neither" is only a hint, dropped when it disagrees with
   a probe that matched).
2. Between two places with different delays there is a cut. Each probe goes
   where its answer shrinks the possible place of the cut the most, until the
   cut is known within 30 s.
3. Around the cut, the sound frame by frame (20 ms, EternalDub's features)
   says where the old delay stops and the new one starts. This is EternalDub's
   model of a cut (eternaldub_detect.mapa_trechos): the old delay before it,
   the new one after it, and a scene the dub lacks counts for neither.
4. A probe on each side of the cut checks it. One that matches neither delay
   searches the dub more widely there: a third delay means two cuts, each
   found the same way.

The answer is pieces of the movie [from, to, delay]. Between them the dub has
nothing, and the server plays the movie's own sound there.
Convention (EternalDub's): movie_time = r * dub_time + delay.
"""

from concurrent.futures import ThreadPoolExecutor
import threading
import time

import numpy as np

import eternaldub_detect as eternal

RATE = eternal.TAXA_AUDIO  # feature frames per second (50)
SR = eternal.SR_AUDIO
PROBE_S = 20.0
LONG_PROBE_S = 40.0
MARGIN_S = 3.0  # a known delay is looked for this far around itself
Z_PROBE = eternal.Z_MIN_JANELA
Z_FAR = eternal.Z_LONGE  # a delay found in a wide search needs more proof
SAME_S = 0.5  # delays this close are the same part of the dub
EDGE_S = 30.0  # the frame-by-frame look covers this much
WIDE_EXTRA_S = 300.0  # a third delay may be this far outside the two known ones
CENSUS_EVERY_S = 1100.0  # one look for any delay this often along the movie
MAX_PROBES_PER_CUT = 14  # B311: in a drama many of them hear only dialogue
MAX_LOOK_S = 90.0  # the frame-by-frame look covers at most this much of the movie
MAX_WIDE_PER_CUT = 4  # probes between two delays that also look for a third one
DIALOGUE_S = 45.0  # how far from a probe that heard nothing the next one goes
MAX_DEPTH = 3  # cuts found inside one stretch between two known places
MAX_WIDE_DUB_S = 600.0
WIDE_PIECE_S = 160.0
# What one map may read (the measuring before it reads about as much).
FILM_BUDGET_S = 1000.0  # B311: a drama needs more probes (a 4K movie: the costly reads)
DUB_BUDGET_S = 5400.0
HEARD = 0.3  # the old sound over the new one, averaged over 3 s, where a delay is heard
MIN_PIECE_S = 2.0
MIN_COVER = 0.55  # the dub covers at least this part of the movie
MAX_PIECES = 24


class MapError(Exception):
    pass


class Mark:
    """A place of the movie (the middle of what was read), its delay, and how much
    was read there. own: found by the map's probes (not given by the measuring)."""

    __slots__ = ("t", "a", "z", "own", "length")

    def __init__(self, t, a, z, own=False, length=60.0):
        self.t, self.a, self.z, self.own, self.length = float(t), float(a), float(z), own, float(length)

    def __repr__(self):
        return f"Mark({self.t:.1f}, {self.a:+.3f}, z{self.z:.0f})"


def _clock(seconds):
    sign = "-" if seconds < 0 else ""
    seconds = int(round(abs(seconds)))
    if seconds >= 3600:
        return f"{sign}{seconds // 3600}:{seconds // 60 % 60:02d}:{seconds % 60:02d}"
    return f"{sign}{seconds // 60}:{seconds % 60:02d}"


def _reach(reach, lo, hi):
    """How far from a probe the next one goes: less once the cut is close."""
    return reach if reach <= PROBE_S / 2 else max(PROBE_S / 2, min(reach, (hi - lo) / 4))


def _heard_for(heard, forgive):
    """How many frames from the start `heard` holds, breaks of up to `forgive`
    frames that are followed by more of it forgiven."""
    n, at, end = len(heard), 0, 0
    while at < n:
        if heard[at]:
            at += 1
            end = at
            continue
        gap = at
        while gap < n and not heard[gap] and gap - at <= forgive:
            gap += 1
        if gap >= n or not heard[gap] or gap - at > forgive:
            break
        at = gap
    return end


def _failed(future):
    return future.done() and future.exception() is None and future.result() is None


class _Joined:
    """The sound of [start, end) cut from the pieces read (or being read) that cover it."""

    def __init__(self, parts, start, end):
        self.parts, self.start, self.end = parts, start, end
        self.done = None

    def result(self):
        if self.done is None:
            self.done = (self._join(),)
        return self.done[0]

    def _join(self):
        out = np.zeros(int(round((self.end - self.start) * SR)), np.int16)
        filled = 0
        for at, until, future in self.parts:
            data = future.result()
            if data is None:
                return None
            a = max(at, self.start)
            dst = int(round((a - self.start) * SR))
            src = int(round((a - at) * SR))
            n = min(len(data) - src, int(round((min(until, self.end) - a) * SR)), len(out) - dst)
            if n <= 0:
                continue
            out[dst:dst + n] = data[src:src + n]
            filled = max(filled, dst + n)
        return out[:filled]


class _Held:
    """B311: what was read of one file. A read asks only for what no earlier read
    has (a 40 s look where a 20 s one was, the wide searches of nearby places);
    the rest is cut from what was read."""

    def __init__(self, mapper, read, kind, duration):
        self.mapper, self.read, self.kind, self.duration = mapper, read, kind, duration
        self.parts = []  # (start, end, future of samples), never overlapping

    def get(self, start, end):
        mapper = self.mapper
        with mapper.lock:
            # A read that failed is tried again by the next one that needs it.
            self.parts = [p for p in self.parts if not _failed(p[2])]
            at = start
            for p_start, p_end, _ in sorted(self.parts, key=lambda p: p[0]):
                if p_end <= at:
                    continue
                if p_start >= end:
                    break
                if p_start > at:
                    self._read(at, p_start)
                at = max(at, p_end)
            if at < end:
                self._read(at, end)
            parts = sorted((p for p in self.parts if p[0] < end and p[1] > start), key=lambda p: p[0])
        return _Joined(parts, start, end)

    def _read(self, start, end):
        if end - start < 0.02:
            return
        mapper = self.mapper
        mapper.read_s[self.kind] += end - start
        future = mapper.reads.submit(mapper._pcm, self.read, start, end - start)
        self.parts.append((start, end, future))


class Mapper:
    def __init__(self, read_film, read_dub, film_dur, dub_dur, r, deadline, stop=None, log=None, workers=6,
                 step=None):
        self.read_film, self.read_dub = read_film, read_dub
        self.film_dur, self.dub_dur, self.r = float(film_dur), float(dub_dur), float(r)
        self.deadline = deadline
        # B311: past this, a cut not found yet keeps the movie's own sound around it
        # (the voice where it was heard) instead of the whole map running out of time.
        self.hurry = deadline - 0.3 * max(0.0, deadline - time.time())
        self.stop = stop or (lambda: False)
        self.log = log or (lambda text: None)
        # B312: step("censo" | "cortes" | "conferindo", part, parts) for the site's window.
        self.step = step or (lambda name, part=None, parts=None: None)
        self.reads = ThreadPoolExecutor(max_workers=workers)
        self.lock = threading.Lock()
        self.hits = []  # every place whose delay is known
        self.probes = 0
        self.read_s = {"film": 0.0, "dub": 0.0}
        self.held = {"film": _Held(self, read_film, "film", self.film_dur),
                     "dub": _Held(self, read_dub, "dub", self.dub_dur)}
        # Each second of the dub is read once at most (B311): all of it, if need be.
        self.dub_budget = max(DUB_BUDGET_S, 1.05 * self.dub_dur)

    # ---------------------------------------------------------------- reads
    def alive(self):
        if self.stop():
            raise MapError("cancelled")
        if time.time() > self.deadline:
            raise MapError("slow")
        if self.read_s["film"] > FILM_BUDGET_S or self.read_s["dub"] > self.dub_budget:
            raise MapError("too-much-reading")

    def _pcm(self, read, start, length):
        try:
            return read(start, length)
        except Exception:
            self.alive()  # a stop or the end of the time is not a bad read
            return None

    def _film(self, start, length):
        start = max(0.0, min(start, self.film_dur - length))
        if start < 0 or length < 4:
            return None
        return self.held["film"].get(start, start + length), start

    def _dub(self, start, end):
        start, end = max(0.0, start), min(self.dub_dur, end)
        if end - start < 4:
            return None
        return self.held["dub"].get(start, end), start, end

    def _dub_windows(self, f0, length, ranges):
        """One dub read per group of overlapping windows; per range: (read, start, end)."""
        wanted = [((f0 - hi) / self.r - 1.0, (f0 - lo + length) / self.r + 1.0) for lo, hi in ranges]
        order = sorted(range(len(wanted)), key=lambda i: wanted[i][0])
        groups = []
        for i in order:
            a, b = wanted[i]
            if groups and a <= groups[-1][1]:
                groups[-1][1] = max(groups[-1][1], b)
                groups[-1][2].append(i)
            else:
                groups.append([a, b, [i]])
        found = [None] * len(ranges)
        for a, b, members in groups:
            if b - a > MAX_WIDE_DUB_S + length:
                continue  # too much of the dub for one look
            got = self._dub(a, b)
            for i in members:
                found[i] = got
        return found, wanted

    def _dub_windows_apart(self, f0, length, ranges):
        wanted = [((f0 - hi) / self.r - 1.0, (f0 - lo + length) / self.r + 1.0) for lo, hi in ranges]
        return [self._dub(a, b) for a, b in wanted], wanted

    def _search(self, feat, f0, length, ranges, wanted, found, z_min):
        out = []
        for (lo, hi), (a, b), got in zip(ranges, wanted, found):
            if got is None:
                out.append(None)
                continue
            future, start, end = got
            data = future.result()
            a, b = max(a, start), min(b, end)
            if data is None or b - a < length / self.r + 2.0:
                out.append(None)
                continue
            first = int(round((a - start) * SR))
            piece = data[first:first + int(round((b - a) * SR))]
            if len(piece) < 0.8 * (b - a) * SR:
                out.append(None)
                continue
            delay, z = eternal._casar(feat, f0, eternal._feat_pcm(piece), a, self.r)
            ok = delay is not None and z >= z_min and lo - 0.5 <= delay <= hi + 0.5
            out.append((delay, z) if ok else None)
        return out

    def probe(self, t, delays, length=PROBE_S, wide=None):
        """Which of `delays` the movie around t has: (index, measured delay, z),
        (-1, ...) for neither, or None when the movie could not be read there.
        wide=(lo, hi): the dub is also searched for any other delay in that
        range (index -2), only when none of `delays` fits."""
        self.alive()
        film = self._film(t - length / 2, length)
        if film is None:
            return None
        future, f0 = film
        ranges = [(a - MARGIN_S, a + MARGIN_S) for a in delays]
        found, wanted = self._dub_windows(f0, length, ranges)
        x = future.result()
        with self.lock:
            self.probes += 1
        if x is None or len(x) < 0.8 * length * SR:
            return None
        feat = eternal._feat_pcm(x)
        hits = self._search(feat, f0, length, ranges, wanted, found, Z_PROBE)
        best = None
        for i, hit in enumerate(hits):
            # B311: inside one piece the delay is the same. A match seconds away from
            # it with a weak score is a dialogue scene matching by chance (seen: 3.3 s
            # off, inside a scene the dub lacks, which put the voice 27 s early).
            if hit and abs(hit[0] - delays[i]) > SAME_S and hit[1] < Z_FAR:
                continue
            if hit and (best is None or hit[1] > best[2]):
                best = (i, hit[0], hit[1])
        if best is None and wide is not None and wide[1] > wide[0]:
            # A wide range is read in pieces side by side.
            step = WIDE_PIECE_S * self.r
            chunks = [(lo, min(wide[1], lo + step + 2 * MARGIN_S)) for lo in np.arange(wide[0], wide[1], step)]
            found, wanted = self._dub_windows_apart(f0, length, chunks)
            for hit in self._search(feat, f0, length, chunks, wanted, found, Z_FAR):
                if hit and all(abs(hit[0] - a) > MARGIN_S for a in delays) and (best is None or hit[1] > best[2]):
                    best = (-2, hit[0], hit[1])
        if best is None:
            return (-1, 0.0, 0.0)
        with self.lock:
            self.hits.append(Mark(f0 + length / 2, best[1], best[2], own=True, length=length))
        return best

    def probe_many(self, asks):
        """Several probes at once: [(t, delays, length, wide)] -> answers."""
        with ThreadPoolExecutor(max_workers=max(1, len(asks))) as pool:
            return list(pool.map(lambda ask: self.probe(*ask), asks))

    # ---------------------------------------------------------------- one cut
    def _place(self, lo, hi, gap, length, tried, slack):
        """The probe time whose worst answer leaves the least room for the cut. An
        answer of neither leaves all of it (B311: in a long dialogue scene neither
        delay is heard anywhere, so neither says nothing about the cut); the next
        probe then goes somewhere not looked at yet."""
        best = None
        for t in np.linspace(lo - length / 2, hi + gap + length / 2, 81):
            if not length / 2 <= t <= self.film_dur - length / 2:
                continue
            if any(abs(t - d) < _reach(reach, lo, hi) for d, reach in tried):
                continue
            left = [
                hi - max(lo, t - (length / 2 - slack)),  # this delay: the cut is after t
                min(hi, t - gap + (length / 2 - slack)) - lo,  # the next delay: before t
            ]
            worst = max((x for x in left if x >= 0), default=0.0)
            if best is None or worst < best[0] - 1e-6:
                best = (worst, float(t))
        if best is None or best[0] > (hi - lo) - 1.0:
            return None
        return best[1]

    def _two_places(self, lo, hi, gap, length, tried):
        """B311: two probes at once, each in the middle of the longest stretch not looked
        at yet. In a drama half of them hear only dialogue, and a dialogue scene goes
        on for minutes: the next probes go far from those, not next to them. While
        they match, this is a plain halving of the stretch."""
        first = max(length / 2, lo - length / 2)
        last = min(self.film_dur - length / 2, hi + gap + length / 2)
        points = sorted([first, last] + [d for d, _ in tried if first < d < last])
        out = []
        for _ in range(2):
            size, a, b = max(((b - a, a, b) for a, b in zip(points, points[1:])), default=(0.0, 0.0, 0.0))
            if size < 2 * length:
                break
            out.append((a + b) / 2)
            points = sorted(points + out[-1:])
        return out

    def _wide(self, t):
        """Where any delay can be at t. The dub only goes forward, so its place at t is
        between its places at the last match before t and the first one after it; and
        a scene is at most WIDE_EXTRA_S long."""
        with self.lock:
            hits = sorted(self.hits, key=lambda h: h.t)
        before = [h for h in hits if h.t < t - PROBE_S / 2]
        after = [h for h in hits if h.t > t + PROBE_S / 2]
        near = [h.a for h in (before[-1:] + after[:1])] or [h.a for h in hits]
        if not near:
            return None
        lo, hi = min(near) - WIDE_EXTRA_S, max(near) + WIDE_EXTRA_S
        if before:
            hi = min(hi, before[-1].a + (t - before[-1].t) + PROBE_S)
        if after:
            lo = max(lo, after[0].a - (after[0].t - t) - PROBE_S)
        return (lo, hi) if hi - lo > 2 * MARGIN_S else None

    def solve(self, A, B, depth=0):
        """Changes between A and B (A.t < B.t, different delays):
        [(end of the delay before, start of the delay after, delay before, delay after)].
        Between the two there is no dub: a scene the dub lacks, or a stretch whose
        voice is not sure (the movie's own sound is better there than a wrong voice)."""
        delta = B.a - A.a
        gap = max(0.0, delta)
        slack = PROBE_S / 4
        at_a, at_b = [A.t - (A.length / 2 - slack)], [B.t - gap + (B.length / 2 - slack)]
        near = {"a": A, "b": B}
        with self.lock:
            known = [h for h in self.hits if A.t < h.t < B.t]
        for h in known:  # what earlier probes already said about this stretch
            if abs(h.a - A.a) <= SAME_S:
                at_a.append(h.t - (h.length / 2 - slack))
            elif abs(h.a - B.a) <= SAME_S:
                at_b.append(h.t - gap + (h.length / 2 - slack))

        def bounds():
            # B311: only the places that matched say where the cut is.
            lo, hi = max(at_a), min(at_b)
            if hi < lo:  # the probes that matched do not fit one cut
                return min(lo, hi) - slack, max(lo, hi) + slack
            return lo, hi

        def tell(t, hit, length=PROBE_S):
            if hit is None:
                return
            if hit[0] == 0:
                at_a.append(t - (length / 2 - slack))
                near["a"] = Mark(t, hit[1], hit[2], length=length)
            elif hit[0] == 1:
                at_b.append(t - gap + (length / 2 - slack))
                near["b"] = Mark(t, hit[1], hit[2], length=length)

        tried = []
        spent = 0  # probes looking for this cut
        wides = 0  # neither: the same sound looked for at any delay (a third one)

        def split(t, hit, length=PROBE_S):
            C = Mark(t, hit[1], hit[2], length=length)
            self.log(f"mapa: outro atraso {hit[1]:+.2f}s em {_clock(t)}")
            return self.solve(A, C, depth + 1) + self.solve(C, B, depth + 1)

        for _ in range(3):
            while spent < MAX_PROBES_PER_CUT and time.time() < self.hurry:
                lo, hi = bounds()
                if hi - lo <= EDGE_S:
                    break
                if hi - lo > 4 * EDGE_S and spent + 2 <= MAX_PROBES_PER_CUT:
                    places = self._two_places(lo, hi, gap, PROBE_S, tried)
                else:
                    places = [t for t in [self._place(lo, hi, gap, PROBE_S, tried, slack)] if t is not None]
                if not places:
                    break
                spent += len(places)
                # B311: a third delay can hide between two dialogue scenes; the dub is
                # read once, so looking for it again costs little.
                widen = depth < MAX_DEPTH and wides < MAX_WIDE_PER_CUT
                asks = [(t, [A.a, B.a], PROBE_S, self._wide(t) if widen else None) for t in places]
                hits = self.probe_many(asks)
                for (t, _, _, wide), hit in zip(asks, hits):
                    # B311: a dialogue scene goes on for minutes: after a probe that heard
                    # neither delay, the next ones look farther from it.
                    tried.append((t, DIALOGUE_S if hit is None or hit[0] == -1 else PROBE_S / 2))
                    if hit is not None and hit[0] == -2:
                        return split(t, hit)
                    if wide is not None and hit is not None and hit[0] == -1:
                        wides += 1
                    tell(t, hit)
            lo, hi = bounds()
            if hi - lo > MAX_LOOK_S:
                # B311: the cut is somewhere in a long stretch where nothing was heard
                # (dialogue). The movie's own sound there; the voice where it was heard.
                self.log(f"mapa: corte entre {_clock(lo)} e {_clock(hi + gap)}, som do filme ali")
                return [(lo, hi + gap, A.a, B.a)]
            before = near["a"].a if abs(near["a"].a - A.a) <= SAME_S else A.a
            after = near["b"].a if abs(near["b"].a - B.a) <= SAME_S else B.a
            hard = sorted([max(at_a), min(at_b)])
            end_a, start_b = self.refine(lo - 4.0, hi + 4.0, before, after, hard[0] - slack, hard[1] + slack)
            # Both sides of the change: before it the old delay, after it the new one.
            t_left, t_right = end_a - PROBE_S / 2 - 2.0, start_b + PROBE_S / 2 + 2.0
            asks = []
            for t in (t_left, t_right):
                if A.t + 1 < t < B.t - 1:
                    asks.append((t, [A.a, B.a]))
            answers = dict(zip([ask[0] for ask in asks], self.probe_many(asks)))
            left, right = answers.get(t_left), answers.get(t_right)
            tried.extend((t, PROBE_S / 2) for t in answers)
            for t, hit in ((t_left, left), (t_right, right)):
                if hit is not None and hit[0] == -2:
                    return split(t, hit)
            tell(t_left, left)
            tell(t_right, right)
            if (left and left[0] == 1) or (right and right[0] == 0):
                self.log(f"mapa: corte em {_clock(end_a)} desmentido; procurando de novo")
                continue
            # A side that matched neither: 40 s a bit farther out, and the dub between
            # its neighbours for a third delay (two changes in this stretch).
            redo = False
            for side, t, hit in (("a", t_left - 10.0, left), ("b", t_right + 10.0, right)):
                if hit is None or hit[0] != -1 or not A.t < t < B.t:
                    continue
                wide = self._wide(t) if depth < MAX_DEPTH else None
                again = self.probe(t, [A.a, B.a], LONG_PROBE_S, wide)
                if again is not None and again[0] == -2:
                    return split(t, again, LONG_PROBE_S)
                tell(t, again, LONG_PROBE_S)
                if again is not None and again[0] == (1 if side == "a" else 0):
                    redo = True  # the change is on the other side of this probe
                    break
                if again is None or again[0] == -1:
                    # Not sure where this delay stops: only where it was heard.
                    if side == "a":
                        end_a = min(end_a, max(at_a))
                    else:
                        start_b = max(start_b, min(at_b) + gap)
            if redo:
                self.log(f"mapa: corte em {_clock(end_a)} desmentido; procurando de novo")
                continue
            return [(end_a, max(start_b, end_a), A.a, B.a)]
        # B311: three looks were each denied by a probe that matched. Where it is, the
        # places that matched say no closer than this: the movie's own sound there.
        lo, hi = bounds()
        self.log(f"mapa: corte incerto entre {_clock(lo)} e {_clock(hi + gap)}, som do filme ali")
        return [(lo, max(hi + gap, lo), A.a, B.a)]

    def refine(self, lo, hi, before, after, lo_limit=None, hi_limit=None, again=0):
        """Where the old delay stops and the new one starts, around [lo, hi], frame by
        frame (EternalDub's model). When the answer is at an edge of what was read,
        it can be past it: the look moves that way (not past lo_limit / hi_limit)."""
        self.alive()
        gap = max(0.0, after - before)
        m0 = max(0.0, lo)
        m1 = min(self.film_dur - gap, hi)
        if m1 - m0 < 2.0:
            return (lo + hi) / 2, (lo + hi) / 2 + gap
        span = m1 - m0
        reads = []
        if gap < span + 2.0:
            reads.append(self._film(m0, span + gap))
        else:
            reads.append(self._film(m0, span))
            reads.append(self._film(m0 + gap, span))
        dub_spans = [((m0 - before) / self.r - 1.0, (m1 - before) / self.r + 1.0),
                     ((m0 + gap - after) / self.r - 1.0, (m1 + gap - after) / self.r + 1.0)]
        if dub_spans[1][0] <= dub_spans[0][1] and dub_spans[0][0] <= dub_spans[1][1]:
            both = (min(dub_spans[0][0], dub_spans[1][0]), max(dub_spans[0][1], dub_spans[1][1]))
            dubs = [self._dub(*both)] * 2
        else:
            dubs = [self._dub(*dub_spans[0]), self._dub(*dub_spans[1])]
        if any(item is None for item in reads + dubs):
            return (lo + hi) / 2, (lo + hi) / 2 + gap
        film = [(item[0].result(), item[1]) for item in reads]
        dub = [(item[0].result(), item[1]) for item in dubs]
        if any(x is None or len(x) < 4096 for x, _ in film + dub):
            return (lo + hi) / 2, (lo + hi) / 2 + gap
        film_feats = [(eternal._feat_pcm(x), start) for x, start in film]
        dub_feats = {}
        for x, start in dub:
            if start not in dub_feats:
                dub_feats[start] = eternal.reamostrar(eternal._feat_pcm(x), self.r)
        n = int(span * RATE)

        def similarity(movie_start, delay, dub_start):
            use_second = len(film_feats) > 1 and movie_start >= m0 + gap - 1e-6
            fm, f_at = film_feats[1] if use_second else film_feats[0]
            fd = dub_feats[dub_start]
            k = np.arange(n) + int(round((movie_start - f_at) * RATE))
            j = k - int(round((self.r * dub_start + delay - f_at) * RATE))
            ok = (k >= 0) & (k < fm.shape[1]) & (j >= 0) & (j < fd.shape[1])
            s = np.zeros(n, np.float32)
            s[ok] = (fm[:, k[ok]] * fd[:, j[ok]]).sum(0) / fm.shape[0]
            return s

        s_before = similarity(m0, before, dub[0][1])
        s_after = similarity(m0 + gap, after, dub[1][1])
        ca = np.concatenate([[0.0], np.cumsum(s_before)])
        cb = np.concatenate([[0.0], np.cumsum(s_after)])
        score = ca + (cb[-1] - cb)
        k = int(np.argmax(score))
        # Where the sound says nothing (dialogue only, or a scene only one of them has)
        # the cut can be anywhere. The old delay holds as far as its sound is heard
        # without a break from the start of what was read, the new one from as far
        # back as its sound is heard without a break up to the end; between the two
        # the movie's own sound is played. Heard: over 3 s, one delay against the
        # other, a third as clearly as where the sound is loud (a burst of noise in the
        # middle of a quiet stretch is not joined to either).
        window = np.ones(int(3 * RATE))
        heard = np.convolve(s_before - s_after, window, mode="same") / np.convolve(np.ones(n), window, mode="same")
        clear = max(HEARD, 0.3 * float(np.percentile(np.abs(heard), 90)))
        # A dip shorter than half a second (the edge of what was read, where the
        # average has fewer frames, or a moment of silence) does not end it.
        first = _heard_for(heard >= clear, int(0.5 * RATE))
        last = n - _heard_for((-heard >= clear)[::-1], int(0.5 * RATE))
        # The new delay heard but the old one not where the look starts: the change
        # can be before it, so the look starts earlier (once). And the other way
        # round. When neither is heard there is nothing to follow.
        if not again & 1 and lo_limit is not None and m0 - lo_limit > 1.0 and (
            last <= 0 or (first == 0 and last < n)
        ):
            return self.refine(max(lo_limit, m0 - 15.0), hi, before, after, lo_limit, hi_limit, again | 1)
        if not again & 2 and hi_limit is not None and hi_limit - m1 > 1.0 and (
            first >= n or (last >= n and first > 0)
        ):
            return self.refine(lo, min(hi_limit, m1 + 15.0), before, after, lo_limit, hi_limit, again | 2)
        if last - first < 1.5 * RATE and first - RATE <= k <= last + RATE:
            first = last = k  # a clean cut: the best one is sure
        return float(m0 + first / RATE), float(m0 + last / RATE + gap)

    # ---------------------------------------------------------------- the map
    def build(self, marks):
        marks = sorted((m for m in marks if m.z >= Z_PROBE), key=lambda m: m.t)
        if not marks:
            raise MapError("no-place")
        self.hits.extend(marks)
        groups = [[marks[0]]]
        for m in marks[1:]:
            if abs(m.a - np.median([g.a for g in groups[-1]])) <= SAME_S:
                groups[-1].append(m)
            else:
                groups.append([m])
        # A census: a few places along the movie, each looked for at the known delays
        # and at the one the end of the dub gives (both usually end with the credits).
        end_delay = self.film_dur - self.r * self.dub_dur
        first = marks[0].t
        count = int(np.clip(round((self.film_dur - first) / CENSUS_EVERY_S), 2, 6))
        places = list(np.linspace(first + (self.film_dur - first) / (count + 1), self.film_dur - 240.0, count))
        places.append(self.film_dur - 90.0)  # a scene changed near the end
        places = [t for k, t in enumerate(places) if all(abs(t - m.t) > 200.0 for m in marks)
                  and all(abs(t - u) > 120.0 for u in places[:k])]
        delays = sorted({round(g[0].a, 3) for g in groups})
        if all(abs(end_delay - a) > MARGIN_S for a in delays):
            delays.append(end_delay)
        asks = [(t, delays, PROBE_S, self._wide(t)) for t in places]
        self.step("censo")
        answers = self.probe_many(asks)
        if len(places) >= 4 and not any(hit and hit[0] != -1 for hit in answers):
            # B311: no place along the movie has the dub at any delay: another movie,
            # or another speed than the measuring found. Not worth 40 s looks.
            self.log("mapa: nenhum lugar do filme achado na voz")
            raise MapError("nothing-heard")
        lost = [t for t, hit in zip(places, answers) if hit is not None and hit[0] == -1]
        if lost:  # a stretch of dialogue, a scene the dub lacks, or a delay not found: 40 s
            more = [(t, delays, LONG_PROBE_S, self._wide(t)) for t in lost]
            asks += more
            answers += self.probe_many(more)
        found = [Mark(ask[0], hit[1], hit[2], own=True, length=ask[2])
                 for ask, hit in zip(asks, answers) if hit and hit[0] != -1]
        # B311: what the census heard, for the server's log.
        said = {}
        for ask, hit in zip(asks, answers):
            said[ask[0]] = "sem leitura" if hit is None else "?" if hit[0] == -1 else f"{hit[1]:+.1f}s"
        self.log("mapa: atrasos " + " ".join(f"{a:+.1f}s" for a in delays) + " · censo "
                 + " | ".join(f"{_clock(t)} {said[t]}" for t in sorted(said)))
        marks = sorted(marks + found, key=lambda m: m.t)
        groups = [[marks[0]]]
        for m in marks[1:]:
            if abs(m.a - np.median([g.a for g in groups[-1]])) <= SAME_S:
                groups[-1].append(m)
            else:
                groups.append([m])
        if len(groups) < 2:
            return None  # one delay: not another cut
        pairs = [(groups[k][-1], groups[k + 1][0]) for k in range(len(groups) - 1)]
        if len(pairs) > MAX_PIECES:
            raise MapError("too-many-cuts")
        found_cuts = [0]

        def solve(pair):
            out = self.solve(*pair)
            with self.lock:
                found_cuts[0] += 1
                done = found_cuts[0]
            self.step("cortes", done, len(pairs))
            return out

        self.step("cortes", 0, len(pairs))
        with ThreadPoolExecutor(max_workers=min(4, len(pairs))) as pool:
            solved = list(pool.map(solve, pairs))
        cuts = sorted((c for part in solved for c in part), key=lambda c: c[0])
        self.step("conferindo")
        pieces = self.verify(self.pieces(groups[0][0].a, cuts))
        if sum(1 for h in self.hits if h.own) < 2:
            raise MapError("unconfirmed")
        return pieces

    def pieces(self, first_delay, cuts):
        out = []
        start, delay = 0.0, first_delay
        for end_a, start_b, before, after in cuts:
            out.append([start, end_a, delay])
            start, delay = start_b, after
        out.append([start, self.film_dur, delay])
        # Each piece's delay from the places measured inside it.
        for piece in out:
            inside = [h.a for h in self.hits if piece[0] <= h.t <= piece[1] and abs(h.a - piece[2]) <= SAME_S]
            if inside:
                piece[2] = float(np.median(inside))
        kept = []
        dub_end = 0.0
        for start, end, delay in out:
            # Only where the dub has sound, and the dub only goes forward.
            start = max(start, delay, dub_end * self.r + delay)
            end = min(end, delay + self.r * self.dub_dur, self.film_dur)
            if end - start >= MIN_PIECE_S:
                kept.append([round(start, 3), round(end, 3), round(delay, 3)])
                dub_end = (end - delay) / self.r
        if len(kept) > MAX_PIECES:
            raise MapError("too-many-cuts")
        return kept

    def verify(self, pieces):
        """Each piece has the voice where it was heard. A piece no probe heard, or a
        long stretch at its end that none did, is looked at once (40 s when 20 s hears
        nothing); where the voice is not there, the piece stops at the last place it was
        (the movie's own sound is better than a wrong voice)."""
        checks = {}
        for k, (start, end, delay) in enumerate(pieces):
            heard = [h for h in self.hits if start <= h.t <= end and abs(h.a - delay) <= SAME_S]
            if not heard:
                if end - start >= 60.0:
                    checks[k] = ("middle", (start + end) / 2)
            elif end - max(h.t + h.length / 2 for h in heard) > 150.0:
                checks[k] = ("end", end - PROBE_S / 2 - 10.0)
        for length in (PROBE_S, LONG_PROBE_S):
            if not checks:
                break
            keys = list(checks)
            answers = self.probe_many([(checks[k][1], [pieces[k][2]], length) for k in keys])
            checks = {k: checks[k] for k, hit in zip(keys, answers) if hit is not None and hit[0] == -1}
        kept = []
        for k, (start, end, delay) in enumerate(pieces):
            if k in checks:
                if checks[k][0] == "middle":
                    self.log(f"mapa: trecho {_clock(start)}-{_clock(end)} sem a voz")
                    continue
                heard = [h for h in self.hits if start <= h.t <= end and abs(h.a - delay) <= SAME_S]
                new_end = max(h.t + h.length / 2 - PROBE_S / 4 for h in heard)
                self.log(f"mapa: voz até {_clock(new_end)}, não até {_clock(end)}")
                end = new_end
            if end - start >= MIN_PIECE_S:
                kept.append([start, round(end, 3), delay])
        covered = sum(end - start for start, end, _ in kept)
        if covered < MIN_COVER * self.film_dur:
            raise MapError(f"little-cover:{covered / max(1.0, self.film_dur):.2f}")
        return kept

    def close(self):
        self.reads.shutdown(wait=False, cancel_futures=True)


def build_map(read_film, read_dub, film_dur, dub_dur, r, marks, seconds=80.0, stop=None, log=None, step=None):
    """(pieces [[movie_from, movie_to, delay], ...] or None for one delay only, probes).
    marks: [(movie_time, delay, z)] places that matched. Raises MapError."""
    mapper = Mapper(read_film, read_dub, film_dur, dub_dur, r, time.time() + seconds, stop, log, step=step)
    try:
        return mapper.build([Mark(*m) for m in marks]), mapper.probes
    finally:
        mapper.close()


def describe(pieces):
    """'3 trechos · 41:02 +2:13 só no filme · 1:12:40 -0:48 só na voz' (for the logs)."""
    words = [f"{len(pieces)} trechos"]
    for (s0, e0, a0), (s1, e1, a1) in zip(pieces, pieces[1:]):
        change = a1 - a0
        where = "só no filme" if change > 0 else "só na voz"
        words.append(f"{_clock(e0)} {'+' if change > 0 else '-'}{_clock(abs(change))} {where}")
    return " · ".join(words)
