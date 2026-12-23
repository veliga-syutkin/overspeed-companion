"""compare_logs.py v0.3 — compare two or more speed logs exported by the Overspeed Companion add-on.

Several runs (3 or more, or a folder of logs): the runs are sorted by
course (same road, same direction: runs up and down a mountain make two
charts), cut to the stretch of road they all cover, and compared to the
best one: speed and time gap along the road, a map of where the runs
differ the most, the times run after run, and a table of sector times with
the best sectors put together (the theoretical best run).

Alignment (--align):
  distance  (default when the logs have positions): the runs are compared
            metre by metre from their start, so the same corner is at the
            same place on every curve. Adds the time gap to the first log
            and a map of where each run gains or loses time.
  time      t = 0 when the car starts moving (the only choice for the
            older OCR logs, which have no positions).

A run starts at the first reading at or above --start-kmh and ends at its
last one, so standing still before or after is ignored. With --lap, each
log is cut to that lap instead (one number for all logs, or one per log:
`run.log run.log --lap 1 2` compares two laps of the same race).

Usage:
    python3 tools/compare_logs.py logs/speed_A.log logs/speed_B.log [more logs...]
    python3 tools/compare_logs.py A.log B.log --labels "best run" "new setup" -o compare.png
    python3 tools/compare_logs.py ~/touge_logs/ -o touge.png     # every run in a folder

Without -o the chart opens in a window. Needs matplotlib.
"""
import argparse
import os
import re
import statistics
import sys
from datetime import datetime

GAP_S = 3.0      # no reading for longer than this = gap in the data
GAP_M = 150.0    # same, in distance mode
COLOURS = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf"]
NUMERIC = ("kmh", "smoothed_kmh", "distance_m", "x", "y", "z", "lap", "lap_time",
           "rpm", "gear", "throttle", "brake",
           # add-on 2.0
           "handbrake", "steer", "nitrous", "nitrous_on", "slip_deg", "accel_long", "accel_lat",
           "wheelspin", "lock", "position", "wet",
           # add-on 2.1.4
           "accel_up", "roll_rate", "pitch_rate", "yaw_rate",
           # add-on 3.0.17
           "cruise_kmh", "gps_bearing", "gps_m", "brake_temp_f", "brake_temp_r", "grip_min")
# Driving data kept along the run when every reading has it.
EXTRA = ("throttle", "brake", "rpm", "gear", "handbrake", "steer", "nitrous_on", "slip_deg", "wet", "offroad",
         "spinning")


def read_table(path):
    """Read a log of the add-on (or of the older desktop and OCR versions).

    Returns (settings, rows, events, read errors): rows are dicts with "t"
    (unix time), "kmh" and the other numeric columns the log has; events
    are (unix time, text). Column names come from the "# time ..." header,
    so older logs ("smoothed_kmh", no positions) are read too.
    """
    settings, rows, events, errors = {}, [], [], 0
    columns = ["time", "raw_ocr", "smoothed_kmh", "event"]
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.rstrip("\n").replace("\x00", "")
            if line.startswith("# settings:"):
                settings = {k: float(v) for k, v in re.findall(r"(\w+)=([\d.]+)", line)}
            if line.startswith("# time\t"):
                columns = line[2:].split("\t")
            if not line or line.startswith("#"):
                continue
            values = line.split("\t")
            if len(values) < 2:
                continue
            raw = dict(zip(columns, values))
            try:
                t = datetime.strptime(raw["time"], "%Y-%m-%d %H:%M:%S.%f").timestamp()
            except (KeyError, ValueError):
                continue
            event = raw.get("event", "")
            if event.startswith("READ ERROR"):
                errors += 1
                continue
            if event:
                events.append((t, event))
                continue
            row = {"t": t, "state": raw.get("state", "")}
            for key in NUMERIC:
                try:
                    row[key] = float(raw[key])
                except (KeyError, ValueError):
                    pass
            if "handbrake" in row:     # add-on 2.0: two wheels or more off the road
                row["offroad"] = 1.0 if "offroad" in row["state"].split(",") else 0.0
            if "kmh" not in row and "smoothed_kmh" in row:
                row["kmh"] = row["smoothed_kmh"]
            if "wheelspin" in row and "kmh" in row:   # the add-on's SLIP lamp rule
                row["spinning"] = 1.0 if row["wheelspin"] >= max(1.5, 0.15 * row["kmh"] / 3.6) else 0.0
            if "kmh" in row:
                rows.append(row)
    return settings, rows, events, errors


def read_log(path):
    """Simple form used by the plot tools: (settings, [(unix time, km/h)],
    [(unix time, event)], read errors)."""
    settings, rows, events, errors = read_table(path)
    return settings, [(r["t"], round(r["kmh"])) for r in rows], events, errors


def default_label(path, lap=None):
    """Legend name of a log: "<player> 30/11 15:29" for a log imported from
    someone else (logs/shared/<player>__<file>.log), "Me 30/11 15:29" for
    yours, the file name for anything else."""
    name = os.path.splitext(os.path.basename(path))[0]
    player, rest = name.split("__", 1) if "__" in name else ("Me", name)
    m = re.search(r"(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)", rest)
    if m:
        name = f"{player} {m.group(3)}/{m.group(2)} {m.group(4)}:{m.group(5)}"
    return name + (f" lap {lap:g}" if lap is not None else "")


class SpeedLog:
    """One run: times (s from its start), speeds (km/h), distances (m from
    its start, None for logs without them), positions, chime events and
    impacts (time, change of velocity, x, y)."""

    def __init__(self, path, label, start_kmh, duration=None, lap=None):
        self.path, self.label = path, label
        self.settings, rows, events, self.read_errors = read_table(path)

        if lap is not None:
            rows = [r for r in rows if r.get("lap") == lap]
            if not rows:
                raise ValueError(f"{path}: no reading in lap {lap:g}")
            # Lap 1 starts on the grid: skip the wait, keep the last moment
            # standing still.
            if "distance_m" in rows[0]:
                d0, k = rows[0]["distance_m"], 0
                while k + 1 < len(rows) and rows[k + 1].get("distance_m", d0) - d0 < 0.5:
                    k += 1
                rows = rows[k:]
        else:
            moving = [i for i, r in enumerate(rows) if r["kmh"] >= start_kmh]
            if not moving:
                raise ValueError(f"{path}: no reading at or above {start_kmh} km/h")
            rows = rows[moving[0]:moving[-1] + 1]
        if duration:
            rows = [r for r in rows if r["t"] - rows[0]["t"] <= duration]
        self.lap = lap
        # The game's own time of this lap (LAP <n> <s> events of add-on 2.0).
        self.game_lap = None
        if lap is not None:
            for _, e in events:
                m = re.match(rf"LAP {lap:g} ([\d.]+)", e)
                if m:
                    self.game_lap = float(m.group(1))

        t0, t_end = rows[0]["t"], rows[-1]["t"]
        self.times = [r["t"] - t0 for r in rows]
        self.speeds = [r["kmh"] for r in rows]
        if all("distance_m" in r for r in rows):
            d0 = rows[0]["distance_m"]
            self.distances = [r["distance_m"] - d0 for r in rows]
        else:
            self.distances = None
        if all("x" in r and "y" in r for r in rows) and any(r["x"] or r["y"] for r in rows):
            self.xy = [(r["x"], r["y"]) for r in rows]
        else:
            self.xy = None
        # With the height too, roads that cross (a bridge, hairpins stacked
        # on a mountain side) are not mistaken for each other.
        if self.xy and all("z" in r for r in rows):
            self.xyz = [(r["x"], r["y"], r["z"]) for r in rows]
        else:
            self.xyz = None
        self.odometer = list(self.distances) if self.distances else None
        # Driving inputs, when the log has them (game-feed logs).
        self.extra = {key: [r[key] for r in rows] for key in EXTRA if all(key in r for r in rows)}
        self.events = [(t - t0, e) for t, e in events if t0 <= t <= t_end]
        self.impacts = []
        for t, e in self.events:
            m = re.match(r"IMPACT dv=([\d.]+)", e)
            if m and "(bump)" not in e and "(landing)" not in e:
                i = min(range(len(self.times)), key=lambda k: abs(self.times[k] - t))
                self.impacts.append((t, float(m.group(1)), *(self.xy[i] if self.xy else (None, None))))
        self.date = datetime.fromtimestamp(t0)
        self.aligned_on = None

    @property
    def duration(self):
        return self.times[-1]

    def ringing(self):
        """[(start, end)] in seconds: chime on, from ALARM ON to CHIME END."""
        periods, start = [], None
        for t, e in self.events:
            if e == "ALARM ON" and start is None:
                start = t
            elif e == "CHIME END" and start is not None:
                periods.append((start, t))
                start = None
        if start is not None:
            periods.append((start, self.duration))
        return periods

    def align_on(self, ref):
        """Replace this run's distances by its position along `ref`'s line:
        each point is matched to the nearest point of the reference path,
        searching forward from the previous match. Different starting places
        and lines (another player, another grid slot) then line up corner by
        corner. Points more than 60 m from the reference keep their own
        progress; points before the run first comes near the reference line
        get NaN (not on the course yet, cut by trim())."""
        import numpy as np
        if not (self.xy and ref.xy and ref.distances):
            return
        path, mine = same_dims(ref, self)
        ref_d = np.array(ref.distances)
        n = len(path)
        i, out, previous = None, [], None
        for k, p in enumerate(mine):
            if i is None:
                # Not on the reference line yet: look at its first tenth
                # first (on a circuit the start is also the finish), then
                # along all of it.
                head = max(10, n // 10)
                dist2 = ((path[:head] - p) ** 2).sum(axis=1)
                j = int(np.argmin(dist2))
                if dist2[j] > 60 ** 2:
                    dist2 = ((path - p) ** 2).sum(axis=1)
                    j = int(np.argmin(dist2))
                    if dist2[j] > 60 ** 2:
                        out.append(float("nan"))
                        continue
                lo = 0
            else:
                # From 100 m behind to 500 m ahead of where the run is: in
                # metres, so that on a loop drawn with few points (a stored
                # course) a car on the grid, just behind the line, is not
                # taken for one at the finish.
                lo = max(0, int(np.searchsorted(ref_d, previous - BACK_M)) - 1)
                hi = min(n, max(lo + 2, int(np.searchsorted(ref_d, previous + AHEAD_M, side="right")) + 1))
                dist2 = ((path[lo:hi] - p) ** 2).sum(axis=1)
                j = lo + int(np.argmin(dist2))
            if dist2[j - lo] > 60 ** 2 and previous is not None:
                # Off the reference line: carry on with this run's own progress.
                own = (self.odometer[k] - self.odometer[k - 1]) if self.odometer else 0
                out.append(previous + own)
                previous = out[-1]
                continue
            i = j
            # Refine between point j and the next one.
            if j + 1 < n:
                seg = path[j + 1] - path[j]
                length2 = float(seg @ seg)
                t = float(np.clip((p - path[j]) @ seg / length2, 0, 1)) if length2 else 0.0
                d = ref_d[j] + t * (ref_d[j + 1] - ref_d[j])
            else:
                d = ref_d[j]
            out.append(float(d))
            previous = out[-1]
        out = np.array(out, dtype=float)
        on = ~np.isnan(out)
        if on.any():
            first = int(np.argmax(on))
            out[first:] = np.maximum.accumulate(out[first:])   # never backwards
        self.distances = list(out)
        self.aligned_on = ref.label

    def span(self):
        """(first, last) distance on the reference line, None if never on it."""
        valid = [d for d in self.distances if d == d]
        return (valid[0], valid[-1]) if valid else None

    def trim(self, d0, d1):
        """Keep the run from d0 to d1 metres along the reference line (exact
        points interpolated at both ends), with time and distance counted
        from d0: every run then covers the same stretch of road."""
        ds = self.distances
        valid = [k for k, d in enumerate(ds) if d == d]
        a = max((k for k in valid if ds[k] <= d0), default=valid[0])
        b = min((k for k in valid if k > a and ds[k] >= d1), default=valid[-1])

        def at(k, d):
            """Every series at distance d, between readings k and k + 1."""
            span = ds[k + 1] - ds[k] if k + 1 < len(ds) else 0
            f = min(1.0, max(0.0, (d - ds[k]) / span)) if span else 0.0
            def lerp(seq):
                if seq is None:
                    return None
                u, v = seq[k], seq[min(k + 1, len(seq) - 1)]
                if isinstance(u, tuple):
                    return tuple(p + f * (q - p) for p, q in zip(u, v))
                return u + f * (v - u)
            return [lerp(s) for s in all_series]

        keys = list(self.extra)
        all_series = [self.times, self.speeds, self.xy, self.xyz] + [self.extra[k] for k in keys]
        first, last = at(a, d0), at(b - 1, d1)
        middle = range(a + 1, b)
        series = []
        for n, seq in enumerate(all_series):
            series.append(None if seq is None else [first[n]] + [seq[k] for k in middle] + [last[n]])
        times, self.speeds, self.xy, self.xyz = series[:4]
        self.extra = dict(zip(keys, series[4:]))
        t0, t1 = times[0], times[-1]
        self.times = [t - t0 for t in times]
        self.distances = [0.0] + [ds[k] - d0 for k in middle] + [d1 - d0]
        self.odometer = None
        self.events = [(t - t0, e) for t, e in self.events if t0 <= t <= t1]
        self.impacts = [(t - t0, *rest) for t, *rest in self.impacts if t0 <= t <= t1]

    def time_at_distance(self, d):
        """Seconds from the start when this run reached d metres (linear)."""
        ds, ts = self.distances, self.times
        if d <= ds[0]:
            return ts[0]
        lo, hi = 0, len(ds) - 1
        if d > ds[hi]:
            return None
        if d == ds[hi]:
            return ts[hi]
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ds[mid] <= d:
                lo = mid
            else:
                hi = mid
        span = ds[hi] - ds[lo]
        return ts[lo] + (ts[hi] - ts[lo]) * ((d - ds[lo]) / span if span else 0)

    def time_weighted_share(self, predicate):
        """Share of the time (not of the readings) where predicate(speed) holds."""
        total = above = 0.0
        for (t1, v), t2 in zip(zip(self.times, self.speeds), self.times[1:]):
            total += t2 - t1
            if predicate(v):
                above += t2 - t1
        return above / total if total else 0.0

    def stats(self, threshold):
        s = self.speeds
        out = {
            "date": self.date.strftime("%Y-%m-%d %H:%M"),
            "duration": f"{int(self.duration // 60)}:{self.duration % 60:04.1f}",
        }
        if self.lap is not None:
            out["lap"] = f"{self.lap:g}"
        if self.distances:
            out["distance"] = f"{self.distances[-1] / 1000:.2f} km"
            out["average km/h"] = f"{3.6 * self.distances[-1] / self.duration:.0f}" if self.duration else "-"
        out.update({
            "median km/h": f"{statistics.median(s):.0f}",
            "std dev km/h": f"{statistics.pstdev(s):.0f}",
            "max km/h": f"{max(s):.0f}",
        })
        if threshold:
            share = self.time_weighted_share(lambda v: v >= threshold)
            out[f"time >= {threshold:g} km/h"] = f"{100 * share:.0f}%"
        chime_on = sum(1 for _, e in self.events if e == "ALARM ON")
        out["chime triggers"] = str(chime_on) if self.events else "-"
        out["impacts"] = str(len(self.impacts)) if self.distances else "-"
        return out


BACK_M, AHEAD_M = 100.0, 500.0   # SpeedLog.align_on search window, metres along the reference


def same_dims(a, b):
    """The two runs' points as arrays, in 3D when both logs have heights."""
    import numpy as np
    if a.xyz and b.xyz:
        return np.array(a.xyz), np.array(b.xyz)
    return np.array(a.xy), np.array(b.xy)


def course_match(log, ref, samples=40, radius=60.0):
    """How well `log` follows `ref`'s road: (share of its points within
    `radius` m of ref's line, share of the steps between them that go
    forward along ref). The same road driven the other way goes backwards."""
    import numpy as np
    path, pts = same_dims(ref, log)
    picks = np.linspace(0, len(pts) - 1, min(samples, len(pts))).astype(int)
    hits = []
    for p in pts[picks]:
        dist2 = ((path - p) ** 2).sum(axis=1)
        j = int(np.argmin(dist2))
        if dist2[j] <= radius ** 2:
            hits.append(j)
    if len(hits) < 2:
        return len(hits) / len(picks), 0.0
    return len(hits) / len(picks), float((np.diff(hits) >= 0).mean())


def group_runs(logs):
    """Sort the runs by course: same road, same direction. The run that
    covers the most ground opens each group, the others join the first group
    whose road they follow forwards. Returns a list of lists, in the order
    the runs were given."""
    groups = []
    for log in sorted(logs, key=lambda l: -(l.odometer[-1] if l.odometer else 0)):
        for group in groups:
            on_road, forwards = course_match(log, group[0])
            if on_road >= 0.5 and forwards >= 0.8:
                group.append(log)
                break
        else:
            groups.append([log])
    order = {id(l): k for k, l in enumerate(logs)}
    return sorted((sorted(g, key=lambda l: order[id(l)]) for g in groups),
                  key=lambda g: order[id(g[0])])


def common_stretch(logs, ref, min_cover):
    """Align the runs on `ref`, drop those covering less than `min_cover` of
    its line, and cut the others to the stretch of road they all cover.
    Returns (kept runs, [(run, why) dropped])."""
    import copy
    aligned = []
    for log in logs:
        mine = copy.deepcopy(log)
        mine.source = log
        if log is not ref:
            mine.align_on(ref)
        aligned.append(mine)
    ref_span = ref.span()
    ref_len = ref_span[1] - ref_span[0]
    kept, dropped = [], []
    for log in aligned:
        span = log.span()
        if span is None or span[1] - span[0] < min_cover * ref_len:
            covered = 0 if span is None else (span[1] - span[0]) / ref_len
            dropped.append((log, f"covers {100 * covered:.0f}% of the course"))
        else:
            kept.append(log)
    if not kept:
        return kept, dropped
    d0 = max(l.span()[0] for l in kept)
    d1 = min(l.span()[1] for l in kept)
    for log in kept:
        log.trim(d0, d1)
    return kept, dropped


def fmt_time(s):
    return f"{int(s // 60)}:{s % 60:05.2f}"


def sector_times(logs, length, sectors):
    """[[seconds per sector] per run]: the course cut in `sectors` equal parts."""
    bounds = [length * k / sectors for k in range(sectors + 1)]
    out = []
    for log in logs:
        ts = [log.time_at_distance(b) for b in bounds]
        out.append([b - a for a, b in zip(ts, ts[1:])])
    return bounds, out


def with_gaps(xs, ys, gap):
    """Insert NaNs where consecutive xs are more than `gap` apart."""
    out_x, out_y = [], []
    for k, (x, y) in enumerate(zip(xs, ys)):
        if k and x - xs[k - 1] > gap:
            out_x.append(float("nan"))
            out_y.append(float("nan"))
        out_x.append(x)
        out_y.append(y)
    return out_x, out_y


def gap_curve(ref, log, step=10.0):
    """(distances, seconds behind the reference) every `step` metres."""
    ds, gaps = [], []
    d = 0.0
    end = min(ref.distances[-1], log.distances[-1])
    while d <= end:
        a, b = ref.time_at_distance(d), log.time_at_distance(d)
        if a is not None and b is not None:
            ds.append(d)
            gaps.append(b - a)
        d += step
    return ds, gaps


def draw_summary(ax, logs, threshold):
    ax.axis("off")
    stats = [log.stats(threshold) for log in logs]
    rows = list(stats[0].keys())
    table = ax.table(
        cellText=[[s.get(r, "-") for s in stats] for r in rows],
        rowLabels=rows,
        colLabels=[log.label for log in logs],
        colColours=[COLOURS[i % len(COLOURS)] + "40" for i in range(len(logs))],
        cellLoc="center", bbox=[0.3, 0.0, 0.7, 1.0],
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9)
    ax.set_title("Summary", loc="left")


def draw_gain_map(ax, ref, log):
    """The reference run's line, coloured by where `log` gains (green) or
    loses (red) time on it, in seconds per 100 m."""
    import numpy as np
    from matplotlib.collections import LineCollection

    ds, gaps = gap_curve(ref, log, step=10.0)
    if len(ds) < 3:
        ax.axis("off")
        return
    rate = np.gradient(np.array(gaps), np.array(ds)) * 100        # s per 100 m
    kernel = np.ones(5) / 5                                        # smooth over 50 m
    rate = np.convolve(rate, kernel, mode="same")
    ref_d = np.array(ref.distances)
    xs = np.interp(ds, ref_d, [p[0] for p in ref.xy])
    ys = np.interp(ds, ref_d, [p[1] for p in ref.xy])
    points = np.column_stack([xs, ys])
    segments = np.stack([points[:-1], points[1:]], axis=1)
    limit = max(0.05, float(np.percentile(np.abs(rate), 95)))
    lines = LineCollection(segments, cmap="RdYlGn_r", linewidths=4)
    lines.set_array(rate[:-1])
    lines.set_clim(-limit, limit)
    ax.add_collection(lines)
    ax.plot(xs[0], ys[0], "o", color="black", ms=7)
    ax.annotate("start", (xs[0], ys[0]), textcoords="offset points", xytext=(6, 6), fontsize=8)
    ax.set_aspect("equal")
    ax.autoscale()
    ax.set_xticks([])
    ax.set_yticks([])
    bar = ax.figure.colorbar(lines, ax=ax, fraction=0.04, pad=0.02)
    bar.set_label(f"s per 100 m (green: {log.label} faster)", fontsize=8)
    ax.set_title(f"Where {log.label} gains or loses time", loc="left")


def draw_spread_map(ax, ref, logs, bounds):
    """The reference line coloured by how much the runs differ, in seconds
    per 100 m: where the driving is still inconsistent. Sector limits are
    marked S1, S2..."""
    import numpy as np
    from matplotlib.collections import LineCollection

    step = 10.0
    ds = np.arange(0, ref.distances[-1], step)
    if len(ds) < 8:
        ax.axis("off")
        return
    rates = []
    for log in logs:
        ts = np.array([log.time_at_distance(d) for d in ds], dtype=float)
        rates.append(np.convolve(np.diff(ts) * 100 / step, np.ones(5) / 5, mode="same"))
    spread = np.nanstd(np.array(rates), axis=0)
    ref_d = np.array(ref.distances)
    xs = np.interp(ds, ref_d, [p[0] for p in ref.xy])
    ys = np.interp(ds, ref_d, [p[1] for p in ref.xy])
    points = np.column_stack([xs, ys])
    lines = LineCollection(np.stack([points[:-1], points[1:]], axis=1), cmap="magma_r", linewidths=4)
    lines.set_array(spread)
    lines.set_clim(0, max(0.02, float(np.nanpercentile(spread, 95))))
    ax.add_collection(lines)
    for k, b in enumerate(bounds[:-1]):
        bx, by = np.interp(b, ds, xs), np.interp(b, ds, ys)
        ax.plot(bx, by, "o", color="black" if k else "#2ca02c", ms=6 if k else 8)
        ax.annotate("start, S1" if k == 0 else f"S{k + 1}", (bx, by), textcoords="offset points",
                    xytext=(6, 6), fontsize=8, fontweight="bold",
                    bbox=dict(fc="white", ec="none", alpha=.7, pad=1))
    ax.plot(xs[-1], ys[-1], "s", color="#d62728", ms=8)
    ax.annotate("finish", (xs[-1], ys[-1]), textcoords="offset points", xytext=(6, 6), fontsize=8)
    ax.set_aspect("equal")
    ax.autoscale()
    ax.set_xticks([])
    ax.set_yticks([])
    bar = ax.figure.colorbar(lines, cax=ax.inset_axes([0.05, -0.07, 0.9, 0.025]), orientation="horizontal")
    bar.set_label("spread between runs (s per 100 m)", fontsize=8)
    ax.set_title("Where the runs differ the most (dark: not consistent yet)", loc="left")


def run_colour(logs, log):
    """Colour of a run among several: oldest dark purple, newest orange."""
    from matplotlib import colormaps
    order = sorted(logs, key=lambda l: l.date)
    return colormaps["plasma"](0.85 * order.index(log) / max(1, len(order) - 1))


def pick_focus(logs, best, wanted):
    """The run detailed against the best one: `wanted` is a time ("09:14"),
    a number (1 = oldest) or part of a label; by default the latest run, or
    the second best when the latest is the best."""
    order = sorted(logs, key=lambda l: l.date)
    if wanted:
        if wanted.isdigit() and 1 <= int(wanted) <= len(order):
            return order[int(wanted) - 1]
        for log in order:
            if wanted in log.label or log.date.strftime("%H:%M") == wanted:
                return log
        print(f"  --focus {wanted}: no such run, showing the latest one")
    if order[-1] is not best:
        return order[-1]
    return sorted(logs, key=lambda l: l.duration)[1]


def plot_session(logs, threshold, sectors, name=None):
    """Several runs of one course: speed and time gap to the best run along
    the road, where the runs differ, lap times run after run, sector table
    with the best sectors and the theoretical best run."""
    import matplotlib.pyplot as plt
    logs = sorted(logs, key=lambda l: l.date)
    best = min(logs, key=lambda l: l.duration)
    ref_label = best.aligned_on or best.label
    length = best.distances[-1]
    bounds, secs = sector_times(logs, length, sectors)
    best_secs = [min(col) for col in zip(*secs)]
    ideal = sum(best_secs)
    colours = [run_colour(logs, log) for log in logs]

    n = len(logs)
    fig = plt.figure(figsize=(17, 21 + 0.3 * n))
    grid = fig.add_gridspec(4, 2, height_ratios=[1.1, 0.9, 1.4, 0.4 + 0.06 * n],
                            width_ratios=[1.25, 1], hspace=0.32, wspace=0.12, top=0.95)

    # Speed along the road.
    ax = fig.add_subplot(grid[0, :])
    for log, colour in zip(logs, colours):
        is_best = log is best
        xs, ys = with_gaps([d / 1000 for d in log.distances], log.speeds, GAP_M / 1000)
        ax.plot(xs, ys, color=colour, lw=2.4 if is_best else 0.9, alpha=1 if is_best else .55,
                zorder=3 if is_best else 2,
                label=f"{log.label}  {fmt_time(log.duration)}" + ("  ★ best" if is_best else ""))
    for k, b in enumerate(bounds):
        ax.axvline(b / 1000, color="grey", lw=.7, ls=":")
        if k < sectors:
            ax.text((b + length / sectors / 2) / 1000, 2, f"S{k + 1}", ha="center", fontsize=8, color="grey")
    if threshold:
        ax.axhline(threshold, color="#d62728", ls="--", lw=1, alpha=.7)
    ax.set_ylim(0, max(max(l.speeds) for l in logs) * 1.08)
    ax.set_xlim(0, length / 1000)
    ax.set_ylabel("speed (km/h)")
    ax.grid(alpha=.3)
    ax.legend(loc="upper left", bbox_to_anchor=(1.005, 1), fontsize=8, title="runs (oldest to newest)",
              title_fontsize=8)
    ax.set_title(f"Speed along the course ({n} runs, {length / 1000:.2f} km, "
                 f"metre by metre along {ref_label}'s line)", loc="left")

    # Time gap to the best run.
    gap_ax = fig.add_subplot(grid[1, :], sharex=ax)
    gap_ax.axhline(0, color=colours[logs.index(best)], lw=2)
    for log, colour in zip(logs, colours):
        if log is not best:
            ds, gaps = gap_curve(best, log)
            gap_ax.plot([d / 1000 for d in ds], gaps, color=colour, lw=1.2, alpha=.85)
    for b in bounds:
        gap_ax.axvline(b / 1000, color="grey", lw=.7, ls=":")
    gap_ax.set_ylabel("seconds behind the best run")
    gap_ax.set_xlabel("position along the course (km)")
    gap_ax.grid(alpha=.3)
    gap_ax.set_title(f"Time gap to the best run, {best.label} (going up: losing time there)", loc="left")

    # Map, and run times one after the other.
    draw_spread_map(fig.add_subplot(grid[2, 0]), best, logs, bounds)
    prog = fig.add_subplot(grid[2, 1])
    totals = [l.duration for l in logs]
    prog.plot(range(1, n + 1), totals, color="#555", lw=1, zorder=1)
    prog.scatter(range(1, n + 1), totals, c=colours, s=60, zorder=2, edgecolors="black", linewidths=.5)
    k_best = logs.index(best)
    prog.scatter([k_best + 1], [best.duration], marker="*", s=320, color="#ffd700", edgecolors="black", zorder=3)
    prog.axhline(ideal, color="#2ca02c", ls="--", lw=1.2)
    prog.text(n, ideal, f"best sectors together: {fmt_time(ideal)} ", color="#2ca02c", ha="right", va="bottom",
              fontsize=9)
    prog.set_xticks(range(1, n + 1))
    prog.set_xticklabels([l.date.strftime("%H:%M") for l in logs], rotation=45, fontsize=8)
    prog.yaxis.set_major_formatter(plt.FuncFormatter(lambda s, _: fmt_time(s)))
    prog.set_ylabel("time on the course")
    prog.grid(alpha=.3)
    prog.set_title("Run after run", loc="left")

    # Sector table.
    tab = fig.add_subplot(grid[3, :])
    tab.axis("off")
    columns = [f"S{k + 1}" for k in range(sectors)] + ["total", "gap", "max km/h", "impacts"]
    cells, colours_cells = [], []
    green, light = "#b7e4c7", "#ffffff"
    for log, row in zip(logs, secs):
        cells.append([f"{s:.2f}" for s in row] + [fmt_time(log.duration),
                     "best" if log is best else f"+{log.duration - best.duration:.2f}",
                     f"{max(log.speeds):.0f}", str(len(log.impacts))])
        colours_cells.append([green if abs(s - b) < 1e-9 else light for s, b in zip(row, best_secs)]
                             + [green if log is best else light] + [light] * 3)
    cells.append([f"{s:.2f}" for s in best_secs] + [fmt_time(ideal), f"-{best.duration - ideal:.2f}", "", ""])
    colours_cells.append([green] * (sectors + 1) + [light] * 3)
    # Regularity: how much each sector's time varies between the runs.
    spreads = [statistics.pstdev(col) for col in zip(*secs)]
    worst = max(spreads)
    cells.append([f"±{s:.2f}" for s in spreads] + [f"±{statistics.pstdev(l.duration for l in logs):.2f}",
                                                    "", "", ""])
    colours_cells.append([(0.85, 0.55, 0.85, 0.15 + 0.6 * s / worst) if worst else light for s in spreads]
                         + [light] * 4)
    table = tab.table(cellText=cells, cellColours=colours_cells, colLabels=columns,
                      rowLabels=[l.label for l in logs] + ["best sectors", "regularity"],
                      rowColours=[(*c[:3], .35) for c in colours] + ["#e0e0e0", "#e0e0e0"],
                      cellLoc="center", bbox=[0.1, 0.0, 0.9, 1.0])
    table.auto_set_font_size(False)
    table.set_fontsize(9)
    tab.set_title(f"Sector times (s, course cut in {sectors} equal parts; green: best of each sector; "
                  f"regularity: spread between the runs, darker = less regular)",
                  loc="left")

    fig.suptitle("Overspeed Companion — " + (name or "runs of one course"), fontsize=14, fontweight="bold")
    return fig, best, ideal, bounds, secs


def plot(logs, threshold, align, show_map=True):
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter, MultipleLocator

    if align == "distance":
        fig = plt.figure(figsize=(16, 14))
        grid = fig.add_gridspec(3, 2, height_ratios=[1.2, 0.8, 1.3], width_ratios=[1.2, 1],
                                hspace=0.35, wspace=0.12)
        ax = fig.add_subplot(grid[0, :])
        for i, log in enumerate(logs):
            xs, ys = with_gaps([d / 1000 for d in log.distances], log.speeds, GAP_M / 1000)
            ax.plot(xs, ys, color=COLOURS[i % len(COLOURS)], lw=1.2, label=log.label, alpha=.9)
        longest = max(l.distances[-1] for l in logs) / 1000
        ax.set_xlabel(f"position along {logs[0].label}'s line (km)")
        title = f"Speed along the run (aligned on {logs[0].label}'s line, metre by metre)"
    else:
        fig = plt.figure(figsize=(16, 11))
        grid = fig.add_gridspec(2, 2, height_ratios=[1.3, 1], width_ratios=[1.2, 1], hspace=0.3, wspace=0.08)
        ax = fig.add_subplot(grid[0, :])
        for i, log in enumerate(logs):
            xs, ys = with_gaps(log.times, log.speeds, GAP_S)
            ax.plot(xs, ys, color=COLOURS[i % len(COLOURS)], lw=1.2, label=log.label, alpha=.9)
        longest = max(l.duration for l in logs)
        step = next((s for s in (15, 30, 60, 120, 300, 600) if longest / s <= 14), 1200)
        ax.xaxis.set_major_locator(MultipleLocator(step))
        ax.xaxis.set_major_formatter(FuncFormatter(lambda x, _: f"{int(x // 60)}:{int(x % 60):02d}"))
        ax.set_xlabel("time since start (min:s)")
        title = "Speed over time (logs aligned on their start)"

    if threshold:
        ax.axhline(threshold, color="#d62728", ls="--", lw=1, alpha=.7)
        ax.text(longest, threshold + 4, f"chime threshold {threshold:g} km/h ", color="#d62728",
                fontsize=9, ha="right", bbox=dict(fc="white", ec="none", alpha=.8, pad=1))
    ax.set_ylabel("speed (km/h)")
    ax.set_ylim(0, max(max(l.speeds) for l in logs) * 1.08)
    ax.grid(alpha=.3)
    ax.legend(loc="lower right")
    ax.set_title(title, loc="left")

    if align == "distance":
        gap_ax = fig.add_subplot(grid[1, :], sharex=ax)
        ref = logs[0]
        gap_ax.axhline(0, color=COLOURS[0], lw=1.5)
        for i, log in enumerate(logs[1:], start=1):
            ds, gaps = gap_curve(ref, log)
            gap_ax.plot([d / 1000 for d in ds], gaps, color=COLOURS[i % len(COLOURS)], lw=1.4, label=log.label)
        gap_ax.set_ylabel(f"seconds behind {ref.label}")
        gap_ax.set_xlabel(f"position along {ref.label}'s line (km)")
        gap_ax.grid(alpha=.3)
        gap_ax.set_title(f"Time gap to {ref.label} (above 0: behind, going up: losing time)", loc="left")

        map_ax = fig.add_subplot(grid[2, 0])
        if show_map and ref.xy and logs[1].distances:
            draw_gain_map(map_ax, ref, logs[1])
        else:
            map_ax.axis("off")
        draw_summary(fig.add_subplot(grid[2, 1]), logs, threshold)
    else:
        hist = fig.add_subplot(grid[1, 0])
        top = max(max(l.speeds) for l in logs)
        bins = list(range(0, int(top) + 11, 10))
        for i, log in enumerate(logs):
            # weight each reading by the time it represents, so that logs with
            # different reading rates stay comparable
            weights = [t2 - t1 for t1, t2 in zip(log.times, log.times[1:])] + [0]
            total = sum(weights) or 1
            hist.hist(log.speeds, bins=bins, weights=[100 * w / total for w in weights],
                      histtype="step", lw=1.8, color=COLOURS[i % len(COLOURS)], label=log.label)
        if threshold:
            hist.axvline(threshold, color="#d62728", ls="--", lw=1, alpha=.7)
        hist.set_xlabel("speed (km/h, 10 km/h bins)")
        hist.set_ylabel("% of the time")
        hist.grid(alpha=.3)
        hist.set_title("Time spent at each speed", loc="left")
        draw_summary(fig.add_subplot(grid[1, 1]), logs, threshold)

    fig.suptitle("Overspeed Companion — log comparison", fontsize=14, fontweight="bold")
    return fig


def expand(paths):
    """Log files from the arguments: a folder stands for all its .log files,
    a zip file (the add-on's "Export all") for all the .log files in it."""
    out = []
    for p in paths:
        if os.path.isdir(p):
            out += sorted(os.path.join(p, f) for f in os.listdir(p) if f.endswith(".log"))
        elif p.lower().endswith(".zip"):
            out += unzip_logs(p)
        else:
            out.append(p)
    return out


def unzip_logs(path):
    """The .log files of a zip, extracted to a temporary folder (removed at exit)."""
    import atexit
    import shutil
    import tempfile
    import zipfile
    folder = tempfile.mkdtemp(prefix="overspeed-logs-")
    atexit.register(shutil.rmtree, folder, True)
    out = []
    with zipfile.ZipFile(path) as z:
        for member in z.namelist():
            name = os.path.basename(member)
            if name.endswith(".log") and not name.startswith("."):
                target = os.path.join(folder, name)
                with z.open(member) as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                out.append(target)
    return sorted(out)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Compare speed logs exported by the Overspeed Companion add-on.")
    parser.add_argument("logs", nargs="*",
                        help="log files (2 or more; the same file twice with --lap), folders of logs, or zip files of logs")
    parser.add_argument("--labels", nargs="+", help="names shown in the legend (default: file names)")
    parser.add_argument("--align", choices=("distance", "time"),
                        help="compare by distance from the start (default when the logs have "
                             "positions) or by time")
    parser.add_argument("--lap", type=float, nargs="+",
                        help="compare this lap of each log (one number, or one per log)")
    parser.add_argument("--start-kmh", type=float, default=20,
                        help="speed that marks the start (and end) of a run (default: 20)")
    parser.add_argument("--threshold", type=float,
                        help="chime threshold for the statistics (default: read from the first log header)")
    parser.add_argument("--duration", type=float,
                        help="only compare the first N seconds of each log (after the start)")
    parser.add_argument("--sectors", type=int, default=8,
                        help="3 runs or more: number of sectors the course is cut into (default: 8)")
    parser.add_argument("--min-cover", type=float, default=60,
                        help="leave out runs covering less than this %% of the course (default: 60)")
    parser.add_argument("--focus",
                        help="3 runs or more: the run detailed corner by corner against the best one "
                             "(its time like 09:14, its number from the oldest, or part of its name; "
                             "default: the latest run)")
    parser.add_argument("--no-detail", action="store_true",
                        help="3 runs or more: no corner-by-corner chart")
    parser.add_argument("--no-map", action="store_true",
                        help="distance mode, two runs: no map of where time is gained or lost")
    parser.add_argument("--html", metavar="PAGE",
                        help="also write an interactive page (map with ghosts, hover, zoom, every run's "
                             "corners): PAGE.html, PAGE-2.html... one per course")
    parser.add_argument("--courses", default=None,
                        help="file of your known courses and their history (default: courses.json "
                             "next to this script)")
    parser.add_argument("--no-courses", action="store_true",
                        help="do not recognise the courses nor add the runs to their history")
    parser.add_argument("--courses-list", action="store_true", help="list the known courses and stop")
    parser.add_argument("--rename", nargs=2, metavar=("OLD", "NEW"), help="rename a known course and stop")
    parser.add_argument("-o", "--output",
                        help="write the chart to this PNG instead of opening a window (one file per "
                             "course when the runs cover several: name.png, name-2.png...)")
    args = parser.parse_args(argv)

    import courses
    library = None if args.no_courses else courses.Library(args.courses or courses.DEFAULT_FILE)
    if args.courses_list or args.rename:
        if library is None or not library.courses:
            sys.exit("no known course yet: they are saved when you compare runs")
        if args.rename:
            course = library.find(args.rename[0])
            if course is None:
                sys.exit(f"no course named {args.rename[0]!r}")
            if library.find(args.rename[1]):
                sys.exit(f"there is already a course named {args.rename[1]!r}")
            course["name"] = args.rename[1]
            library.save()
            print(f"renamed to {args.rename[1]!r}")
            return
        for course in library.courses:
            print(f"{course['name']}: {course['length_m'] / 1000:.2f} km, {len(course['runs'])} runs "
                  f"in history, since {course['created']}")
            for line in courses.summary_lines(course):
                print(f"  {line}")
        return

    paths = expand(args.logs)
    if len(paths) < 2:
        parser.error("give at least two logs to compare")
    if args.labels and len(args.labels) != len(paths):
        parser.error("--labels needs one label per log")
    laps = args.lap or [None]
    if len(laps) not in (1, len(paths)):
        parser.error("--lap needs one lap number, or one per log")
    laps = laps * len(paths) if len(laps) == 1 else laps
    labels = args.labels or [default_label(p, lap) for p, lap in zip(paths, laps)]

    logs = []
    for p, label, lap in zip(paths, labels, laps):
        try:
            logs.append(SpeedLog(p, label, args.start_kmh, args.duration, lap))
        except (OSError, ValueError) as error:
            if len(paths) == 2:
                sys.exit(f"error: {error}")
            print(f"left out: {error}")

    has_distance = all(l.distances for l in logs)
    align = args.align or ("distance" if has_distance else "time")
    if align == "distance" and not has_distance:
        sys.exit("error: --align distance needs logs with distances (written by the game-feed version)")

    threshold = args.threshold or next(
        (l.settings["activate_kmh"] for l in logs if "activate_kmh" in l.settings), None)

    import matplotlib
    if args.output:
        matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    figures, pages = [], []
    if align == "time":
        for log in logs:
            print(f"{log.label}: " + ", ".join(f"{k} {v}" for k, v in log.stats(threshold).items()))
        figures.append((plot(logs, threshold, align), ""))
    else:
        # Runs of different roads or directions (up and down a mountain) are
        # compared separately, one chart per course.
        groups = group_runs(logs) if all(l.xy for l in logs) else [logs]
        if len(logs) == 2 and len(groups) == 2:
            sys.exit("error: these two runs are not on the same road in the same direction")
        for number, group in enumerate(groups, start=1):
            if len(groups) > 1:
                print(f"\n== Course {number}: {len(group)} run(s)")
            if len(group) < 2:
                print(f"  {group[0].label}: alone on its course, nothing to compare it with")
                continue
            if len(group) == 2:
                # Two runs: the first one given is the reference, as before.
                ref = group[0]
                kept, dropped = common_stretch(group, ref, args.min_cover / 100)
            else:
                # More: the course is the one of the run covering the most
                # ground, then everything is redone on the best run's line.
                ref = max(group, key=lambda l: l.odometer[-1])
                kept, dropped = common_stretch(group, ref, args.min_cover / 100)
                if len(kept) >= 2:
                    best = min(kept, key=lambda l: l.duration)
                    original = next(l for l in group if l.path == best.path and l.lap == best.lap
                                    and l.label == best.label)
                    kept, dropped = common_stretch(group, original, args.min_cover / 100)
            for log, why in dropped:
                print(f"  left out: {log.label} ({why})")
            if len(kept) < 2:
                print("  fewer than two runs left on this course, nothing to compare")
                continue
            if kept[0].distances[-1] < 200:
                print("  the runs share less than 200 m of road, nothing to compare")
                continue
            print(f"  common stretch: {kept[0].distances[-1] / 1000:.2f} km")
            course = None
            if library is not None and kept[0].xy and any(courses.is_own(l) for l in kept):
                best = min(kept, key=lambda l: l.duration)
                course = library.recognise(best)
                if course is None:
                    course = library.add(best)
                    print(f"  new course saved as {course['name']!r} (rename it: "
                          f"compare_logs.py --rename {course['name']!r} \"my name\")")
                else:
                    print(f"  course: {course['name']}")
                added, partial = courses.record(course, [l.source for l in kept])
                note = f", {partial} not covering all of it" if partial else ""
                print(f"  history: {added} new run(s){note}, {len(course['runs'])} in all")
                library.save()
            for log in kept:
                print(f"  {log.label}: " + ", ".join(f"{k} {v}" for k, v in log.stats(threshold).items()))
            if len(kept) == 2:
                figures.append((plot(kept, threshold, align, show_map=not args.no_map), ""))
            else:
                fig, best, ideal, bounds, secs = plot_session(kept, threshold, args.sectors,
                                                              course["name"] if course else None)
                print(f"  best run: {best.label} in {fmt_time(best.duration)}; best sectors together: "
                      f"{fmt_time(ideal)} ({best.duration - ideal:.2f} s to find)")
                figures.append((fig, ""))
                if not args.no_detail and kept[0].xy:
                    import driving_detail
                    focus = pick_focus(kept, best, args.focus)
                    detail, rows = driving_detail.draw_detail(
                        kept, best, focus, lambda l: run_colour(kept, l), threshold)
                    print(f"  {sum(1 for row in rows if row[0].number)} corners; "
                          f"{focus.label} against the best run:")
                    for line in driving_detail.advice(rows):
                        print(f"    {line}")
                    figures.append((detail, "-detail"))
            if args.html:
                import html_report
                best = min(kept, key=lambda l: l.duration)
                focus = pick_focus(kept, best, args.focus)
                title = course["name"] if course else f"Course {number}"
                record = min((r["time"] for r in course["runs"]), default=None) if course else None
                data = html_report.build(kept, best, threshold, args.sectors, title, record, focus)
                base, ext = os.path.splitext(args.html)
                page = base + (f"-{len(pages) + 1}" if pages else "") + (ext or ".html")
                html_report.write(page, data)
                pages.append(page)
                print(f"  interactive page written to {page}")
            if course is not None:
                for line in courses.summary_lines(course):
                    print(f"  {line}")
                if len(courses.sessions(course)) >= 2:
                    figures.append((courses.draw_history(course), "-history"))

    if not figures:
        sys.exit("nothing to compare")
    if pages and not args.output:
        return
    if args.output:
        base, ext = os.path.splitext(args.output)
        ext, course = ext or ".png", 0
        for fig, suffix in figures:
            course += suffix == ""
            path = base + (f"-{course}" if course > 1 else "") + suffix + ext
            fig.savefig(path, dpi=100, bbox_inches="tight", facecolor="white")
            print(f"chart written to {path}")
    else:
        plt.show()


if __name__ == "__main__":
    main()
