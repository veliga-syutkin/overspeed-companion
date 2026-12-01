"""courses.py — the courses you drive, recognised from one analysis to the next.

The first time compare_logs.py sees a course (a road driven in one
direction), it keeps its line in courses.json, under a name you can change:

    python3 tools/compare_logs.py --rename "course 2" "Mountain pass down"
    python3 tools/compare_logs.py --courses-list

Every later analysis of that course adds your runs to its history: the time
on the whole course (always the same stretch of road, so days compare) and
on each of its sectors. With runs from two sessions or more (a session is
a day), a history chart shows your times, your record, the best sectors
put together and how regular you are, session after session.

Only your own runs go in the history, not logs imported from other players.
"""
import json
import math
import os
from datetime import datetime

import numpy as np

DEFAULT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "courses.json")
POINT_STEP = 10.0     # m between the stored points of a course
SECTORS = 8


class CourseLine:
    """A stored course, usable as the reference of SpeedLog.align_on()."""

    def __init__(self, course):
        self.course = course
        self.label = course["name"]
        pts = course["path"]
        self.xyz = [tuple(p) for p in pts] if len(pts[0]) == 3 else None
        self.xy = [(p[0], p[1]) for p in pts]
        d, out = 0.0, [0.0]
        for a, b in zip(pts, pts[1:]):
            d += math.dist(a, b)
            out.append(d)
        self.distances = out
        self.odometer = out
        self.length = out[-1]


class Library:
    def __init__(self, path=DEFAULT_FILE):
        self.path = path
        self.courses = []
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                self.courses = json.load(f).get("courses", [])

    def save(self):
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"version": 1, "courses": self.courses}, f, indent=1)
        os.replace(tmp, self.path)

    def find(self, name):
        return next((c for c in self.courses if c["name"].lower() == name.lower()), None)

    def recognise(self, best):
        """The stored course this run (cut to its common stretch) drives, or
        None: same road, same direction, and covering most of it."""
        from compare_logs import course_match
        for course in self.courses:
            line = CourseLine(course)
            on_road, forwards = course_match(best, line)
            covered, back = course_match(line, best)
            if on_road >= 0.8 and forwards >= 0.8 and covered >= 0.7 and back >= 0.8:
                return course
        return None

    def add(self, best):
        """A new course, on the best run's line (already cut to the common stretch)."""
        pts = best.xyz or best.xy
        ds = np.array(best.distances)
        keep = np.arange(0, ds[-1], POINT_STEP)
        path = [[round(float(np.interp(d, ds, [p[k] for p in pts])), 2) for k in range(len(pts[0]))]
                for d in keep] + [[round(v, 2) for v in pts[-1]]]
        number = 1
        while self.find(f"course {number}"):
            number += 1
        course = {"name": f"course {number}", "created": best.date.strftime("%Y-%m-%d %H:%M"),
                  "length_m": round(float(ds[-1]), 1), "path": path, "runs": []}
        self.courses.append(course)
        return course


def run_on_course(log, course):
    """(time on the whole stored course, [time per sector]) for this run, or
    None when it does not cover all of it."""
    import copy
    line = CourseLine(course)
    mine = copy.deepcopy(log)
    mine.align_on(line)
    span = mine.span()
    if span is None or span[0] > 25 or span[1] < line.length - 25:
        return None
    mine.trim(0.0, line.length)
    bounds = [line.length * k / SECTORS for k in range(SECTORS + 1)]
    ts = [mine.time_at_distance(b) for b in bounds]
    if any(t is None for t in ts):
        return None
    return mine.duration, [round(b - a, 3) for a, b in zip(ts, ts[1:])]


def is_own(log):
    return "__" not in os.path.basename(log.path)


def record(course, logs):
    """Add the runs to the course's history (once each). Returns how many
    were added and how many did not cover the whole course."""
    known = {(r["file"], r.get("lap"), r["date"]) for r in course["runs"]}
    added = partial = 0
    for log in logs:
        if not is_own(log):
            continue
        key = (os.path.basename(log.path), log.lap, log.date.strftime("%Y-%m-%d %H:%M:%S"))
        if key in known:
            continue
        result = run_on_course(log, course)
        if result is None:
            partial += 1
            continue
        total, sectors = result
        course["runs"].append({"file": key[0], "lap": key[1], "date": key[2],
                               "time": round(total, 3), "sectors": sectors})
        added += 1
    course["runs"].sort(key=lambda r: r["date"])
    return added, partial


def sessions(course):
    """[(day, [runs])], oldest first."""
    days = {}
    for run in course["runs"]:
        days.setdefault(run["date"][:10], []).append(run)
    return sorted(days.items())


def regularity(runs):
    """Mean spread of the sector times (s) between the runs: 0 = every run
    identical. None with fewer than 2 runs."""
    if len(runs) < 2:
        return None
    sectors = np.array([r["sectors"] for r in runs])
    return float(np.mean(np.std(sectors, axis=0)))


def summary_lines(course):
    lines = []
    record_time = min((r["time"] for r in course["runs"]), default=None)
    for day, runs in sessions(course):
        times = [r["time"] for r in runs]
        ideal = sum(np.min(np.array([r["sectors"] for r in runs]), axis=0))
        reg = regularity(runs)
        lines.append(f"{day}: {len(runs)} runs, best {fmt(min(times))}, median {fmt(float(np.median(times)))}, "
                     f"best sectors together {fmt(ideal)}"
                     + (f", regularity ±{reg:.2f} s per sector" if reg is not None else ""))
    if record_time is not None:
        lines.append(f"record: {fmt(record_time)}")
    return lines


def fmt(s):
    return f"{int(s // 60)}:{s % 60:05.2f}"


def draw_history(course):
    """Times session after session, the record, the best sectors put
    together, and the regularity of each sector."""
    import matplotlib.pyplot as plt

    days = sessions(course)
    fig = plt.figure(figsize=(17, 13))
    grid = fig.add_gridspec(2, 2, height_ratios=[1.2, 1], width_ratios=[1.3, 1], hspace=0.35,
                            wspace=0.3, top=0.92)

    ax = fig.add_subplot(grid[0, :])
    x, record_x, record_y, best_so_far = 0, [], [], math.inf
    ticks, tick_labels = [], []
    for k, (day, runs) in enumerate(days):
        xs = list(range(x, x + len(runs)))
        times = [r["time"] for r in runs]
        ax.scatter(xs, times, s=30, color=f"C{k % 10}", zorder=3, edgecolors="black", linewidths=.4)
        ax.plot(xs, times, color=f"C{k % 10}", lw=.8, alpha=.6)
        ideal = sum(np.min(np.array([r["sectors"] for r in runs]), axis=0))
        ax.hlines(ideal, xs[0] - .3, xs[-1] + .3, color=f"C{k % 10}", ls="--", lw=1.2)
        for xi, t in zip(xs, times):
            if t < best_so_far:
                best_so_far = t
                record_x.append(xi)
                record_y.append(t)
        ticks.append((xs[0] + xs[-1]) / 2)
        tick_labels.append(f"{day}\n{len(runs)} runs")
        if k:
            ax.axvline(x - .5, color="grey", lw=.8)
        x += len(runs)
    ax.step(record_x + [x - 1], record_y + [record_y[-1]], where="post", color="black", lw=2,
            label=f"record: {fmt(record_y[-1])}")
    ax.set_xticks(ticks)
    ax.set_xticklabels(tick_labels, fontsize=9)
    ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda s, _: fmt(s)))
    ax.set_ylabel("time on the course")
    ax.grid(alpha=.3, axis="y")
    ax.legend(loc="upper right")
    ax.set_title("Every run, session after session (dashes: that session's best sectors put together)",
                 loc="left")

    heat = fig.add_subplot(grid[1, 0])
    spreads = np.array([np.std(np.array([r["sectors"] for r in runs]), axis=0) if len(runs) > 1
                        else np.full(SECTORS, np.nan) for _, runs in days]).T
    image = heat.imshow(spreads, aspect="auto", cmap="magma_r", vmin=0)
    heat.set_xticks(range(len(days)))
    heat.set_xticklabels([d for d, _ in days], fontsize=8, rotation=30)
    heat.set_yticks(range(SECTORS))
    heat.set_yticklabels([f"S{k + 1}" for k in range(SECTORS)])
    for i in range(SECTORS):
        for j in range(len(days)):
            if not np.isnan(spreads[i, j]):
                heat.text(j, i, f"{spreads[i, j]:.2f}", ha="center", va="center", fontsize=8,
                          color="white" if spreads[i, j] > np.nanmax(spreads) * .6 else "black")
    fig.colorbar(image, ax=heat, fraction=0.04, pad=0.02).set_label("spread (s)", fontsize=8)
    heat.set_title("Regularity of each sector (spread between runs; lower is better)", loc="left")

    reg_ax = fig.add_subplot(grid[1, 1])
    regs = [regularity(runs) for _, runs in days]
    reg_ax.plot(range(len(days)), [r if r is not None else np.nan for r in regs], "o-", color="#9467bd")
    reg_ax.set_xticks(range(len(days)))
    reg_ax.set_xticklabels([d for d, _ in days], fontsize=8, rotation=30)
    reg_ax.set_ylabel("mean spread per sector (s)")
    reg_ax.set_ylim(bottom=0)
    reg_ax.grid(alpha=.3)
    reg_ax.set_title("Regularity, session after session (going down: more regular)", loc="left")

    fig.suptitle(f"Overspeed Companion — {course['name']} ({course['length_m'] / 1000:.2f} km): history",
                 fontsize=14, fontweight="bold")
    return fig
