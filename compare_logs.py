"""compare_logs.py v0.2 — compare two or more speed logs written by overspeed_companion.py.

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
    python3 compare_logs.py logs/speed_A.log logs/speed_B.log [more logs...]
    python3 compare_logs.py A.log B.log --labels "best run" "new setup" -o compare.png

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
           "rpm", "gear", "throttle", "brake")


def read_table(path):
    """Read a log of overspeed_companion.py (or of the older OCR versions).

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
            if "kmh" not in row and "smoothed_kmh" in row:
                row["kmh"] = row["smoothed_kmh"]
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
        progress."""
        import numpy as np
        if not (self.xy and ref.xy and ref.distances):
            return
        path = np.array(ref.xy)
        ref_d = np.array(ref.distances)
        n = len(path)
        # Start: the nearest point within the first tenth of the reference.
        first = np.array(self.xy[0])
        head = max(10, n // 10)
        i = int(np.argmin(((path[:head] - first) ** 2).sum(axis=1)))
        out, previous = [], None
        for k, p in enumerate(np.array(self.xy)):
            lo, hi = max(0, i - 20), min(n, i + 400)
            dist2 = ((path[lo:hi] - p) ** 2).sum(axis=1)
            j = lo + int(np.argmin(dist2))
            if dist2[j - lo] > 60 ** 2 and previous is not None:
                # Off the reference line: carry on with this run's own progress.
                own = (self.distances[k] - self.distances[k - 1]) if self.distances else 0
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
        self.distances = list(np.maximum.accumulate(out))   # never backwards
        self.aligned_on = ref.label

    def time_at_distance(self, d):
        """Seconds from the start when this run reached d metres (linear)."""
        ds, ts = self.distances, self.times
        if d <= ds[0]:
            return ts[0]
        lo, hi = 0, len(ds) - 1
        if d >= ds[hi]:
            return None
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


def plot(logs, threshold, align, out_path, show_map=True):
    import matplotlib
    if out_path:
        matplotlib.use("Agg")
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
    if out_path:
        fig.savefig(out_path, dpi=100, bbox_inches="tight", facecolor="white")
        print(f"chart written to {out_path}")
    else:
        plt.show()


def main(argv=None):
    parser = argparse.ArgumentParser(description="Compare speed logs written by overspeed_companion.py.")
    parser.add_argument("logs", nargs="+", help="log files (2 or more; the same file twice with --lap)")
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
    parser.add_argument("--no-map", action="store_true",
                        help="distance mode: no map of where time is gained or lost")
    parser.add_argument("-o", "--output", help="write the chart to this PNG instead of opening a window")
    args = parser.parse_args(argv)

    if len(args.logs) < 2:
        parser.error("give at least two logs to compare")
    if args.labels and len(args.labels) != len(args.logs):
        parser.error("--labels needs one label per log")
    laps = args.lap or [None]
    if len(laps) not in (1, len(args.logs)):
        parser.error("--lap needs one lap number, or one per log")
    laps = laps * len(args.logs) if len(laps) == 1 else laps
    labels = args.labels or [default_label(p, lap) for p, lap in zip(args.logs, laps)]

    try:
        logs = [SpeedLog(p, label, args.start_kmh, args.duration, lap)
                for p, label, lap in zip(args.logs, labels, laps)]
    except (OSError, ValueError) as error:
        sys.exit(f"error: {error}")

    has_distance = all(l.distances for l in logs)
    align = args.align or ("distance" if has_distance else "time")
    if align == "distance" and not has_distance:
        sys.exit("error: --align distance needs logs with distances (written by the game-feed version)")
    if align == "distance":
        for log in logs[1:]:
            log.align_on(logs[0])

    threshold = args.threshold or next(
        (l.settings["activate_kmh"] for l in logs if "activate_kmh" in l.settings), None)

    for log in logs:
        print(f"{log.label}: " + ", ".join(f"{k} {v}" for k, v in log.stats(threshold).items()))
    plot(logs, threshold, align, args.output, show_map=not args.no_map)


if __name__ == "__main__":
    main()
