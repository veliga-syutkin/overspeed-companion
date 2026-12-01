"""map_log.py — map of a run from a log of the Overspeed Companion add-on, seen from
above: the car's path coloured by speed, where the chime rang, the hits.

One log: the line is coloured by speed, the chime periods are drawn under it
in amber, hits are red crosses (bigger = harder). Several logs: one colour
per log (same as compare_logs.py), to see how the lines differ.

Usage:
    python3 tools/map_log.py logs/speed_A.log                 # opens a window
    python3 tools/map_log.py logs/speed_A.log -o map.png
    python3 tools/map_log.py A.log B.log --labels "run A" "run B" -o maps.png
    python3 tools/map_log.py race.log --lap 2 -o lap2.png

Needs matplotlib and a log written by the game-feed version (positions).
"""
import argparse
import os
import sys

from compare_logs import COLOURS, SpeedLog, default_label


def segments_of(log):
    """Consecutive points as segments, skipping jumps (reset to the road,
    missing data): more than 60 m between two readings."""
    segs, keep = [], []
    for k in range(1, len(log.xy)):
        (x1, y1), (x2, y2) = log.xy[k - 1], log.xy[k]
        if (x2 - x1) ** 2 + (y2 - y1) ** 2 < 60 ** 2:
            segs.append([(x1, y1), (x2, y2)])
            keep.append(k)
    return segs, keep


def draw(ax, logs, speed=True, chime=True, hits=True):
    from matplotlib.collections import LineCollection

    single = len(logs) == 1
    speed = speed and single
    for i, log in enumerate(logs):
        segs, keep = segments_of(log)
        if chime:
            # Chime periods: a wide amber band under the line.
            periods = log.ringing()
            ring = [s for s, k in zip(segs, keep)
                    if any(a <= log.times[k] <= b for a, b in periods)]
            if ring:
                ax.add_collection(LineCollection(ring, colors="#ffb000", linewidths=9,
                                                 alpha=.55 if single else .3, zorder=1))
        if speed:
            lines = LineCollection(segs, cmap="viridis", linewidths=2.5, zorder=2)
            lines.set_array([log.speeds[k] for k in keep])
            ax.add_collection(lines)
            bar = ax.figure.colorbar(lines, ax=ax, fraction=0.035, pad=0.02)
            bar.set_label("speed (km/h)")
        else:
            ax.add_collection(LineCollection(segs, colors=COLOURS[i % len(COLOURS)], linewidths=2,
                                             alpha=.85, label=log.label, zorder=2))
        x0, y0 = log.xy[0]
        ax.plot(x0, y0, "o", color="#2ca02c", ms=10, zorder=4)
        xe, ye = log.xy[-1]
        ax.plot(xe, ye, "s", color="#444444", ms=8, zorder=4)
        if hits:
            for t, dv, x, y in log.impacts:
                ax.plot(x, y, "x", color="#d62728", ms=6 + min(dv, 20), mew=2.5, zorder=5)

    ax.set_aspect("equal")
    ax.autoscale()
    ax.set_xticks([])
    ax.set_yticks([])
    handles = [
        ax.plot([], [], "o", color="#2ca02c", ms=8, label="start")[0],
        ax.plot([], [], "s", color="#444444", ms=7, label="end")[0],
    ]
    if hits:
        handles.append(ax.plot([], [], "x", color="#d62728", ms=9, mew=2.5, label="hit (bigger = harder)")[0])
    if chime:
        handles.insert(0, ax.plot([], [], color="#ffb000", lw=8, alpha=.55, label="chime ringing")[0])
    if single and not speed:
        handles.insert(0, ax.plot([], [], color=COLOURS[0], lw=2, label=logs[0].label)[0])
    elif not single:
        handles = [ax.plot([], [], color=COLOURS[i % len(COLOURS)], lw=2, label=l.label)[0]
                   for i, l in enumerate(logs)] + handles
    ax.legend(handles=handles, loc="best", fontsize=9)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Map of a run, from Overspeed Companion logs.")
    parser.add_argument("logs", nargs="+", help="one log (coloured by speed) or several (one colour each); "
                        "a folder or a zip file stands for all the logs in it")
    parser.add_argument("--labels", nargs="+", help="names shown in the legend (default: file names)")
    parser.add_argument("--lap", type=float, nargs="+", help="only this lap (one number, or one per log)")
    parser.add_argument("--start-kmh", type=float, default=20,
                        help="speed that marks the start (and end) of a run (default: 20)")
    parser.add_argument("--no-speed", action="store_true", help="one plain colour instead of speed colours")
    parser.add_argument("--no-chime", action="store_true", help="do not show where the chime rang")
    parser.add_argument("--no-hits", action="store_true", help="do not show the hits")
    parser.add_argument("-o", "--output", help="write the map to this PNG instead of opening a window")
    args = parser.parse_args(argv)

    laps = args.lap or [None]
    from compare_logs import expand
    args.logs = expand(args.logs)
    if len(laps) not in (1, len(args.logs)):
        parser.error("--lap needs one lap number, or one per log")
    laps = laps * len(args.logs) if len(laps) == 1 else laps
    if args.labels and len(args.labels) != len(args.logs):
        parser.error("--labels needs one label per log")
    labels = args.labels or [default_label(p, lap) for p, lap in zip(args.logs, laps)]
    try:
        logs = [SpeedLog(p, label, args.start_kmh, lap=lap) for p, label, lap in zip(args.logs, labels, laps)]
    except (OSError, ValueError) as error:
        sys.exit(f"error: {error}")
    missing = [l.path for l in logs if not l.xy]
    if missing:
        sys.exit("error: no positions in " + ", ".join(missing) + " (older OCR logs cannot be mapped)")

    import matplotlib
    if args.output:
        matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    xs = [x for l in logs for x, _ in l.xy]
    ys = [y for l in logs for _, y in l.xy]
    ratio = (max(ys) - min(ys) + 1) / (max(xs) - min(xs) + 1)
    fig, ax = plt.subplots(figsize=(12, min(16, max(4, 10.5 * ratio + 1.5))))
    draw(ax, logs, speed=not args.no_speed, chime=not args.no_chime, hits=not args.no_hits)
    log = logs[0]
    title = log.label if len(logs) == 1 else " vs ".join(l.label for l in logs)
    detail = (f"{log.distances[-1] / 1000:.2f} km, {int(log.duration // 60)}:{log.duration % 60:04.1f}"
              if len(logs) == 1 and log.distances else "")
    ax.set_title(f"{title}\n{detail}", loc="left")
    fig.suptitle("Overspeed Companion — run map", fontsize=14, fontweight="bold")
    fig.tight_layout()
    if args.output:
        fig.savefig(args.output, dpi=100, bbox_inches="tight", facecolor="white")
        print(f"map written to {args.output}")
    else:
        plt.show()


if __name__ == "__main__":
    main()
