"""Shareable chart: speed over one recorded race, periods where the chime
rings (full "kin-kon" cycles, as in overspeed_companion.py), and the estimated
passages through a reference section ("big bayview pass").

Usage: python3 plot_share.py speed.log output.png

SECTIONS, POPUP and RACE_END are specific to the race being plotted:
adjust them (in seconds from the start of the race) for another log.
"""
import sys
from datetime import datetime

from compare_logs import read_log

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
from matplotlib.ticker import FuncFormatter, MultipleLocator

ACTIVATE, DEACTIVATE = 216, 212
CYCLE_S = 1.072                     # length of one "kin-kon" in the WAV
RACE_END = 13 * 60 + 9
SECTIONS = [(92.8, 105.6), (288.6, 299.5), (479.2, 489.8), (667.3, 678.7)]
SECTION_NAME = "big bayview pass"
POPUP = (781.0, 786.5)              # speed display hidden by a notification

C_SPEED, C_CHIME, C_SECTION = "#1f4e79", "#ff8c00", "#7b3fa0"


def load_race(path):
    _, data, _, _ = read_log(path)
    t0 = [t for t, v in data if v >= 20][0]
    return [(t - t0, v) for t, v in data if 0 <= t - t0 <= RACE_END]


def chime_periods(data):
    """Replay the chime logic: a stop request waits for the end of the cycle,
    and is cancelled if the speed goes back above the activation threshold."""
    periods, playing, start, stop_at = [], False, None, None
    for t, v in data:
        if playing and stop_at is not None and t >= stop_at:
            periods.append((start, stop_at))
            playing, stop_at = False, None
        if not playing and v >= ACTIVATE:
            playing, start = True, t
        elif playing and stop_at is not None and v >= ACTIVATE:
            stop_at = None
        elif playing and stop_at is None and v <= DEACTIVATE:
            stop_at = t + (CYCLE_S - ((t - start) % CYCLE_S))
    if playing:
        periods.append((start, stop_at or data[-1][0]))
    return periods


def draw(ax, data, periods, x0, x1, section_labels):
    times = [t for t, _ in data]
    speeds = [v for _, v in data]
    for a, b in periods:
        if b >= x0 and a <= x1:
            ax.axvspan(a, b, color=C_CHIME, alpha=.35, lw=0)
    for lap, (a, b) in enumerate(SECTIONS, start=1):
        if b >= x0 and a <= x1:
            ax.axvspan(a, b, facecolor="none", edgecolor=C_SECTION, hatch="//", lw=1.2)
            text = SECTION_NAME.replace(" pass", "\npass") if section_labels == "name" else f"bayview\nlap {lap}"
            ax.annotate(text, xy=((a + b) / 2, 292), ha="center", va="top", fontsize=8.5,
                        color=C_SECTION, fontweight="bold",
                        bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="none", alpha=.85))
    if POPUP[1] >= x0 and POPUP[0] <= x1:
        ax.axvspan(*POPUP, color="#bbbbbb", alpha=.6, lw=0)
        ax.annotate("speed display hidden\nby a notification", xy=(POPUP[0], 40),
                    ha="right", fontsize=8, color="#555")
    ax.plot(times, speeds, color=C_SPEED, lw=1.3)
    ax.axhline(ACTIVATE, color="#d62728", ls="--", lw=1)
    ax.axhline(DEACTIVATE, color="#2ca02c", ls=":", lw=1.2)
    ax.text(x0 + (x1 - x0) * 0.005, 18,
            f"chime starts at {ACTIVATE} km/h (red)  ·  stops below {DEACTIVATE} km/h (green)",
            fontsize=9, color="#333",
            bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none", alpha=.85))
    ax.set_xlim(x0, x1)
    ax.set_ylim(0, 300)
    ax.xaxis.set_major_formatter(FuncFormatter(lambda x, _: f"{int(x // 60)}:{int(x % 60):02d}"))
    ax.set_ylabel("speed (km/h)")
    ax.grid(alpha=.25)


def main(log_path, out_path):
    data = load_race(log_path)
    periods = chime_periods(data)
    share = 100 * sum(b - a for a, b in periods) / data[-1][0]

    fig = plt.figure(figsize=(16, 11))
    grid = fig.add_gridspec(2, 1, height_ratios=[1, 1], hspace=0.28)

    ax1 = fig.add_subplot(grid[0])
    draw(ax1, data, periods, 0, RACE_END, "laps")
    ax1.xaxis.set_major_locator(MultipleLocator(60))
    ax1.set_title(f"Full race ({RACE_END // 60} min, {len(SECTIONS)} laps): "
                  f"the chime rings {share:.0f}% of the time", loc="left", fontsize=12)

    lap_start, lap_end = SECTIONS[1][0], SECTIONS[2][0]
    ax2 = fig.add_subplot(grid[1])
    draw(ax2, data, periods, lap_start - 4, SECTIONS[2][1] + 4, "name")
    ax2.xaxis.set_major_locator(MultipleLocator(15))
    ax2.set_xlabel("race time (min:s)")
    lap_time = lap_end - lap_start
    ax2.set_title(f"Zoom on one full lap (lap 3, {int(lap_time // 60)} min {lap_time % 60:.0f} s)",
                  loc="left", fontsize=12)

    fig.legend(handles=[
        Line2D([], [], color=C_SPEED, lw=2, label="speed read from the screen (smoothed)"),
        Patch(color=C_CHIME, alpha=.35, label="chime ringing"),
        Patch(facecolor="none", edgecolor=C_SECTION, hatch="//",
              label=f"{SECTION_NAME} (zigzag section, estimated position)"),
    ], loc="upper center", bbox_to_anchor=(0.5, 0.925), ncol=3, frameon=False, fontsize=10)

    fig.suptitle("Need for Speed Underground 2 — when the AE86 speed chime rings during a race",
                 fontsize=15, fontweight="bold", y=0.995)
    fig.text(0.5, 0.955,
             "1980s Japanese cars, including the AE86 from Initial D, played a \"kin-kon\" chime above ~100 km/h. "
             "A script reads the speed on screen\nand plays that sound. Threshold scaled to the game "
             f"({ACTIVATE} km/h); each \"kin-kon\" is played in full before stopping.",
             ha="center", va="top", fontsize=10, color="#333")
    fig.savefig(out_path, dpi=100, bbox_inches="tight", facecolor="white")
    print(f"chime {share:.1f}% ; {len(periods)} triggers")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
