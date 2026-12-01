"""driving_detail.py — corner by corner: where and how a run loses time.

Used by compare_logs.py for the "detail" chart of a course: one run (by
default your latest) against the best one, with the speed, the time gap,
the pedals, the gear and rpm, the height of the road, a table of the
corners (braking point, entry, apex and exit speeds, line, time lost) and
the corners where the most time goes, seen from above.

Corners are found on the best run's speed: each slow-down of at least
MIN_DROP km/h is a corner, from the top speed before it to the top speed
after it. The corners cut the whole course, so the time lost in each one
adds up to the total gap.
"""
import math

import numpy as np

STEP = 5.0         # m between resampled points
MIN_DROP = 10.0    # km/h slow-down that makes a corner
EXIT_M = 80.0      # exit speed: this many metres after the apex


def resample(log, key, ds):
    """Series `key` of the run ("speed", "time", "x", "y", "z", or an extra
    one: "throttle", "brake", "rpm", "gear") at the distances `ds`."""
    xp = np.array(log.distances)
    if key == "speed":
        fp = log.speeds
    elif key == "time":
        fp = log.times
    elif key in ("x", "y"):
        fp = [p[0 if key == "x" else 1] for p in log.xy]
    elif key == "z":
        if not log.xyz:
            return None
        fp = [p[2] for p in log.xyz]
    elif key in log.extra:
        fp = log.extra[key]
    else:
        return None
    return np.interp(ds, xp, np.array(fp, dtype=float))


def smooth(v, n=7):
    if len(v) < n:
        return v
    pad = n // 2
    padded = np.concatenate([np.full(pad, v[0]), v, np.full(pad, v[-1])])
    return np.convolve(padded, np.ones(n) / n, mode="valid")


class Corner:
    def __init__(self, number, start, apex, end, turn):
        self.number, self.start, self.apex, self.end, self.turn = number, start, apex, end, turn

    @property
    def name(self):
        return f"C{self.number}" if self.number else "Start"

    @property
    def label(self):
        if not self.number:
            return "to the 1st braking"
        degrees = abs(self.turn)
        side = "left" if self.turn > 0 else "right"
        return f"{side} {degrees:.0f}°" if degrees >= 15 else "kink"


def find_corners(best):
    """Corners of the course, on the best run (distances from its start)."""
    ds = np.arange(0, best.distances[-1], STEP)
    v = smooth(resample(best, "speed", ds))
    turns, mode, hi, lo = [], "up", 0, 0
    for i in range(len(v)):
        if mode == "up":
            if v[i] >= v[hi]:
                hi = i
            elif v[hi] - v[i] >= MIN_DROP:
                turns.append(("max", hi))
                mode, lo = "down", i
        else:
            if v[i] <= v[lo]:
                lo = i
            elif v[i] - v[lo] >= MIN_DROP:
                turns.append(("min", lo))
                mode, hi = "up", i
    maxima = [i for kind, i in turns if kind == "max"]
    minima = [i for kind, i in turns if kind == "min"]
    # Each corner runs from the top speed before it to the next corner's.
    x, y = resample(best, "x", ds), resample(best, "y", ds)
    heading = np.unwrap(np.arctan2(np.gradient(smooth(y, 9)), np.gradient(smooth(x, 9))))
    corners = []
    for k, apex in enumerate(minima):
        start = maxima[k] if k < len(maxima) else 0
        end = len(ds) - 1
        # Turn measured around the apex, from the braking to the exit.
        a = max(start, apex - int(150 / STEP))
        b = min(end, apex + int(150 / STEP))
        turn = math.degrees(heading[b] - heading[a])
        corners.append(Corner(len(corners) + 1, ds[start], ds[apex], ds[end], turn))
    if corners:
        # Before the first corner: the start, on its own (a bad launch is
        # not a braking problem).
        if corners[0].start > 0:
            corners.insert(0, Corner(0, 0.0, 0.0, corners[0].start, 0.0))
        else:
            corners[0].start = 0.0
        corners[-1].end = float(best.distances[-1])
        for c, nxt in zip(corners, corners[1:]):
            c.end = nxt.start
    return corners


def corner_run(log, corner):
    """Start segment: only the time. Corners: How `log` takes the corner: dict of braking point (m, and "brake",
    "lift" or "flat"), entry, apex and exit speeds, time spent, apex place."""
    ds = np.arange(corner.start, corner.end + STEP / 2, STEP)
    ds = ds[ds <= log.distances[-1]]
    v = resample(log, "speed", ds)
    t = resample(log, "time", ds)
    out = {"time": float(t[-1] - t[0])}
    if not corner.number:
        out.update(apex_m=0.0, apex_kmh=float(v[0]), brake_kind="flat", brake_m=0.0,
                   entry_kmh=float(v[0]), exit_kmh=float(v[-1]))
        return out
    # The apex: slowest point near the best run's apex. The braking: from
    # the top speed in the 400 m before it.
    near = (ds >= corner.apex - 100) & (ds <= corner.apex + 100)
    apex_i = int(np.argmin(np.where(near, v, np.inf)))
    out.update(apex_m=float(ds[apex_i]), apex_kmh=float(v[apex_i]))
    before = np.nonzero(ds >= corner.apex - 400)[0]
    first = int(before[0]) if len(before) else 0
    first = min(first + int(np.argmax(v[first:apex_i + 1])), apex_i)
    brake, throttle = resample(log, "brake", ds), resample(log, "throttle", ds)
    # Slowing down starts at the first lift or brake, whichever comes first.
    kind, at = "flat", first
    slowing = np.zeros(apex_i + 1 - first, dtype=bool)
    if throttle is not None:
        slowing |= throttle[first:apex_i + 1] < 0.5
    if brake is not None:
        slowing |= brake[first:apex_i + 1] >= 0.5
    hits = np.nonzero(slowing)[0]
    if len(hits):
        at = first + int(hits[0])
        # Off the throttle then straight on the brake (within 40 m): braking.
        kind = "lift"
        if brake is not None:
            on = np.nonzero(brake[at:apex_i + 1] >= 0.5)[0]
            if len(on) and on[0] * STEP <= 40:
                kind = "brake"
    out.update(brake_kind=kind, brake_m=float(ds[at]), entry_kmh=float(v[at]))
    exit_d = min(ds[apex_i] + EXIT_M, ds[-1])
    out["exit_kmh"] = float(np.interp(exit_d, ds, v))
    return out


def offset_at(log, best, d):
    """Metres between the two lines at d along the course, positive when
    `log` is to the left of the best run's line."""
    ds = np.array([d - STEP, d, d + STEP])
    bx, by = resample(best, "x", ds), resample(best, "y", ds)
    lx, ly = resample(log, "x", ds[1:2]), resample(log, "y", ds[1:2])
    hx, hy = bx[2] - bx[0], by[2] - by[0]
    norm = math.hypot(hx, hy) or 1
    return float((hx * (ly[0] - by[1]) - hy * (lx[0] - bx[1])) / norm)


def compare_corners(best, log, corners):
    """[(corner, best's way, log's way, time lost, apex offset to the inside)]."""
    rows = []
    for c in corners:
        b, r = corner_run(best, c), corner_run(log, c)
        inside = offset_at(log, best, b["apex_m"]) * (1 if c.turn > 0 else -1) if c.number else 0.0
        rows.append((c, b, r, r["time"] - b["time"], inside))
    return rows


def advice(rows, top=5):
    """Lines of text for the corners where the most time is lost."""
    lines = []
    for c, b, r, lost, inside in sorted(rows, key=lambda row: -row[3])[:top]:
        if lost < 0.05:
            break
        bits = []
        dm = b["brake_m"] - r["brake_m"]
        if r["brake_kind"] != "flat" and abs(dm) >= 5:
            word = "brakes" if r["brake_kind"] == "brake" else "lifts off"
            bits.append(f"{word} {abs(dm):.0f} m {'earlier' if dm > 0 else 'later'}")
        elif r["brake_kind"] != b["brake_kind"]:
            bits.append(f"{r['brake_kind']} instead of {b['brake_kind']}")
        for key, word in (("entry_kmh", "entry"), ("apex_kmh", "apex"), ("exit_kmh", "exit")):
            dv = r[key] - b[key]
            if abs(dv) >= 3:
                bits.append(f"{word} {dv:+.0f} km/h")
        if not c.number:
            bits = [f"exit speed {r['exit_kmh'] - b['exit_kmh']:+.0f} km/h"]
        elif abs(inside) >= 1.5:
            bits.append(f"apex {abs(inside):.1f} m {'tighter' if inside > 0 else 'wider'}")
        where = f"km 0-{c.end / 1000:.2f}" if not c.number else f"km {c.apex / 1000:.2f}"
        lines.append(f"{c.name} ({c.label}, {where}): loses {lost:.2f} s"
                     + (" — " + ", ".join(bits) if bits else ""))
    return lines


def draw_detail(logs, best, focus, colour_of, threshold=None):
    """The detail figure: `focus` against `best`, corner by corner."""
    import matplotlib.pyplot as plt
    from compare_logs import gap_curve

    corners = find_corners(best)
    rows = compare_corners(best, focus, corners)
    length = best.distances[-1]
    ds = np.arange(0, length, STEP)
    has = {k: k in best.extra and k in focus.extra for k in ("throttle", "brake", "rpm", "gear")}
    has_z = bool(best.xyz)
    cb, cf = colour_of(best), colour_of(focus)

    worst = sorted((row for row in rows if row[0].number), key=lambda row: -row[3])[:4]
    red = {row[0].number for row in worst if row[3] > 0.05}
    n_rows = len(rows)
    fig = plt.figure(figsize=(17, 27 + 0.24 * n_rows))
    heights = [1.2, 0.6, 0.55, 0.55, 0.45, 1.3, 0.4 + 0.045 * n_rows]
    grid = fig.add_gridspec(7, 4, height_ratios=heights, hspace=0.38, wspace=0.15, top=0.96)

    km = ds / 1000
    ax = fig.add_subplot(grid[0, :])
    for log in logs:
        if log is not best and log is not focus:
            ax.plot(km, resample(log, "speed", ds), color="#bbbbbb", lw=.6, zorder=1)
    ax.plot(km, resample(best, "speed", ds), color=cb, lw=2, label=f"best: {best.label}", zorder=3)
    ax.plot(km, resample(focus, "speed", ds), color=cf, lw=1.5, label=f"{focus.label}", zorder=4)
    top = max(max(best.speeds), max(focus.speeds)) * 1.1
    for c, b, r, lost, _ in rows:
        ax.axvline(c.start / 1000, color="grey", lw=.5, ls=":")
        if not c.number:
            continue
        ax.text(c.apex / 1000, b["apex_kmh"] - 14, c.name, ha="center", fontsize=8, fontweight="bold",
                color="#c0392b" if c.number in red else "black")
        for way, colour in ((b, cb), (r, cf)):
            if way["brake_kind"] != "flat":
                ax.plot(way["brake_m"] / 1000, way["entry_kmh"] + 6, "v", color=colour, ms=6, zorder=5)
    if threshold:
        ax.axhline(threshold, color="#d62728", ls="--", lw=1, alpha=.6)
    ax.set_xlim(0, length / 1000)
    ax.set_ylim(0, top)
    ax.set_ylabel("speed (km/h)")
    ax.grid(alpha=.3)
    ax.legend(loc="lower right", fontsize=9)
    ax.set_title(f"{focus.label} against the best run, corner by corner (▼ braking points; grey: the other runs)",
                 loc="left")

    gap_ax = fig.add_subplot(grid[1, :], sharex=ax)
    gd, gaps = gap_curve(best, focus, step=STEP)
    gap_ax.axhline(0, color=cb, lw=1.5)
    gap_ax.fill_between(np.array(gd) / 1000, gaps, 0, color=cf, alpha=.35, lw=0)
    gap_ax.plot(np.array(gd) / 1000, gaps, color=cf, lw=1.2)
    for c in corners:
        gap_ax.axvline(c.start / 1000, color="grey", lw=.5, ls=":")
    gap_ax.set_ylabel("s behind")
    gap_ax.grid(alpha=.3)
    gap_ax.set_title("Time gap to the best run", loc="left")

    ped = fig.add_subplot(grid[2, :], sharex=ax)
    lanes = []
    if has["throttle"] and has["brake"]:
        for base, log, colour in ((2.2, best, cb), (0, focus, cf)):
            thr, brk = resample(log, "throttle", ds), resample(log, "brake", ds)
            ped.fill_between(km, base + 1.1, base + 1.1 + 0.9 * thr, step="mid", color="#2ca02c", lw=0)
            ped.fill_between(km, base, base + 0.9 * brk, step="mid", color="#d62728", lw=0)
            name = "best" if log is best else log.date.strftime("%H:%M")
            lanes += [(base + 0.45, f"{name} brake"), (base + 1.55, f"{name} throttle")]
        ped.set_yticks([y for y, _ in lanes])
        ped.set_yticklabels([name for _, name in lanes], fontsize=8)
        ped.set_ylim(-0.1, 4.3)
        ped.axhline(2.1, color="black", lw=.6)
    else:
        ped.text(0.5, 0.5, "no pedal data in these logs", ha="center", transform=ped.transAxes)
    for c in corners:
        ped.axvline(c.start / 1000, color="grey", lw=.5, ls=":")
    ped.set_title("Pedals (green: throttle, red: brake)", loc="left")

    gear_ax = fig.add_subplot(grid[3, :], sharex=ax)
    if has["gear"]:
        for log, colour, lw in ((best, cb, 2), (focus, cf, 1.3)):
            gear_ax.step(km, np.round(resample(log, "gear", ds)), where="mid", color=colour, lw=lw)
        if has["rpm"]:
            limit = 0.98 * max(max(best.extra["rpm"]), max(focus.extra["rpm"]))
            for log, colour, y in ((best, cb, 0.25), (focus, cf, 0.05)):
                at_limit = resample(log, "rpm", ds) >= limit
                gear_ax.fill_between(km, y, y + 0.15, where=at_limit, color=colour, step="mid", lw=0)
            gear_ax.text(0.998, 0.02, "bars at the bottom: at the rev limit", transform=gear_ax.transAxes,
                         fontsize=8, va="bottom", ha="right", bbox=dict(fc="white", ec="none", alpha=.8))
        gear_ax.set_ylim(0, max(max(best.extra["gear"]), max(focus.extra["gear"])) + 0.6)
        gear_ax.set_ylabel("gear")
    else:
        gear_ax.text(0.5, 0.5, "no gear data in these logs", ha="center", transform=gear_ax.transAxes)
    gear_ax.grid(alpha=.3)
    gear_ax.set_title("Gears and rev limiter", loc="left")

    alt = fig.add_subplot(grid[4, :], sharex=ax)
    if has_z:
        z = resample(best, "z", ds)
        alt.fill_between(km, z.min() - 5, z, color="#8c6d46", alpha=.45, lw=0)
        alt.plot(km, z, color="#5d4630", lw=1)
        alt.set_ylim(z.min() - 5, z.max() + 10)
        alt.set_ylabel("height (m)")
        for c in corners:
            alt.axvline(c.start / 1000, color="grey", lw=.5, ls=":")
    alt.set_xlabel("position along the course (km)")
    alt.grid(alpha=.3)
    alt.set_title("Road height", loc="left")

    # The corners where the most time goes, seen from above.
    for slot, (c, b, r, lost, inside) in enumerate(worst):
        zax = fig.add_subplot(grid[5, slot])
        lo = min([c.apex - 150] + [w["brake_m"] for w in (b, r) if w["brake_kind"] != "flat"]) - 40
        hi = c.apex + 140
        zd = np.arange(max(0, lo), min(length, hi), 2.0)
        for log in logs:
            if log is not best and log is not focus:
                zax.plot(resample(log, "x", zd), resample(log, "y", zd), color="#cccccc", lw=.8)
        for log, way, colour, lw in ((best, b, cb, 2.2), (focus, r, cf, 1.6)):
            zax.plot(resample(log, "x", zd), resample(log, "y", zd), color=colour, lw=lw)
            for d, marker in ((way["brake_m"], "v"), (way["apex_m"], "o")):
                if way["brake_kind"] == "flat" and marker == "v":
                    continue
                zax.plot(resample(log, "x", [d]), resample(log, "y", [d]), marker, color=colour, ms=7,
                         markeredgecolor="black", markeredgewidth=.5)
        zax.plot(resample(best, "x", zd[:1]), resample(best, "y", zd[:1]), ">", color="black", ms=6)
        zax.set_aspect("equal")
        zax.set_xticks([])
        zax.set_yticks([])
        zax.set_title(f"{c.name}, {c.label}: {lost:+.2f} s", loc="left", fontsize=10,
                      color="#c0392b" if lost > 0.05 else "black")
        if slot == 0:
            zax.text(0, -0.06, "Where the most time is lost: ▼ braking, ● apex, ► direction of travel",
                     transform=zax.transAxes, fontsize=9, va="top")

    tab = fig.add_subplot(grid[6, :])
    tab.axis("off")
    columns = ["corner", "km", "best: braking", "entry", "apex", "exit",
               "braking", "entry", "apex", "exit", "apex line", "time lost"]
    cells, shades = [], []
    for c, b, r, lost, inside in rows:
        if not c.number:
            cells.append(["Start", f"0-{c.end / 1000:.2f}", "", f"{b['entry_kmh']:.0f}", "",
                          f"{b['exit_kmh']:.0f}", "", f"{r['entry_kmh'] - b['entry_kmh']:+.0f}", "",
                          f"{r['exit_kmh'] - b['exit_kmh']:+.0f}", "", f"{lost:+.2f}"])
            tone = "#f4b6b0" if lost >= 0.2 else "#fbe3e0" if lost >= 0.05 else \
                   "#b7e4c7" if lost <= -0.05 else "#ffffff"
            shades.append(["#ffffff"] * 11 + [tone])
            continue

        def brake_text(way, ref=None):
            if way["brake_kind"] == "flat":
                return "flat out"
            if ref is None:
                return f"{way['brake_kind']} at km {way['brake_m'] / 1000:.2f}"
            if ref["brake_kind"] == "flat":
                return way["brake_kind"]
            dm = ref["brake_m"] - way["brake_m"]
            return f"{abs(dm):.0f} m {'earlier' if dm > 0 else 'later'}" if abs(dm) >= 3 else "same"
        line = (f"{abs(inside):.1f} m {'tighter' if inside > 0 else 'wider'}" if abs(inside) >= 0.5
                else "same")
        cells.append([f"{c.name} {c.label}", f"{c.apex / 1000:.2f}", brake_text(b),
                      f"{b['entry_kmh']:.0f}", f"{b['apex_kmh']:.0f}", f"{b['exit_kmh']:.0f}",
                      brake_text(r, b), f"{r['entry_kmh'] - b['entry_kmh']:+.0f}",
                      f"{r['apex_kmh'] - b['apex_kmh']:+.0f}", f"{r['exit_kmh'] - b['exit_kmh']:+.0f}",
                      line, f"{lost:+.2f}"])
        tone = "#f4b6b0" if lost >= 0.2 else "#fbe3e0" if lost >= 0.05 else \
               "#b7e4c7" if lost <= -0.05 else "#ffffff"
        shades.append(["#ffffff"] * 11 + [tone])
    total = sum(row[3] for row in rows)
    cells.append(["all corners", "", "", "", "", "", "", "", "", "", "", f"{total:+.2f}"])
    shades.append(["#e0e0e0"] * 12)
    table = tab.table(cellText=cells, cellColours=shades, colLabels=columns, cellLoc="center",
                      bbox=[0, 0, 1, 1])
    table.auto_set_font_size(False)
    table.set_fontsize(8.5)
    for k in range(2, 6):
        table[0, k].set_facecolor((*cb[:3], .3) if isinstance(cb, tuple) else "#dddddd")
    for k in range(6, 12):
        table[0, k].set_facecolor((*cf[:3], .3) if isinstance(cf, tuple) else "#dddddd")
    tab.set_title(f"Corners: the best run ({best.label}) and how {focus.label} differs "
                  f"(speeds in km/h; red: time lost, green: time gained)", loc="left")

    fig.suptitle(f"Overspeed Companion — driving detail: {focus.label}", fontsize=14, fontweight="bold")
    return fig, rows
