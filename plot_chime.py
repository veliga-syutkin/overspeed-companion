"""Compare chime thresholds on a recorded race.

Usage: python3 plot_chime.py speed.log output.png

One panel per (activate, deactivate) setting: speed over time, with the
periods where the chime would ring shaded in orange.
"""
import sys
from datetime import datetime

from compare_logs import read_log

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

# (activate km/h, deactivate km/h, label)
SETTINGS = [
    (150, 140, "150 / 140"),
    (165, 164, "165 / 164"),
    (216, 212, "216 / 212"),
    (240, 230, "240 / 230"),
]


def load_race(path):
    """(minutes, smoothed km/h) from the first to the last reading >= 20 km/h."""
    _, data, _, _ = read_log(path)
    moving = [i for i, (_, v) in enumerate(data) if v >= 20]
    data = data[moving[0]:moving[-1] + 1]
    t0 = data[0][0]
    return [(t - t0) / 60 for t, _ in data], [v for _, v in data]


def chime_states(speeds, activate, deactivate):
    ringing, states = False, []
    for v in speeds:
        if not ringing and v >= activate:
            ringing = True
        elif ringing and v <= deactivate:
            ringing = False
        states.append(ringing)
    return states


def main(log_path, out_path):
    times, speeds = load_race(log_path)
    fig, axes = plt.subplots(len(SETTINGS), 1, figsize=(16, 3.2 * len(SETTINGS)), sharex=True)

    for ax, (activate, deactivate, label) in zip(axes, SETTINGS):
        states = chime_states(speeds, activate, deactivate)

        start = None
        for i, ringing in enumerate(states + [False]):
            if ringing and start is None:
                start = i
            if not ringing and start is not None:
                end = times[i] if i < len(times) else times[-1]
                ax.axvspan(times[start], end, color="#ff9f1c", alpha=.35, lw=0)
                start = None

        ax.plot(times, speeds, c="#1f4e79", lw=1)
        ax.axhline(activate, c="#d62728", ls="--", lw=1)
        ax.axhline(deactivate, c="#2ca02c", ls=":", lw=1)
        share = 100 * sum(states) / len(states)
        triggers = sum(1 for a, b in zip([False] + states, states) if b and not a)
        ax.set_title(f"{label}  —  chime on {share:.0f}% of the time, {triggers} triggers", loc="left")
        ax.set_ylim(0, 300)
        ax.set_ylabel("km/h")
        ax.grid(alpha=.3)

    axes[-1].set_xlabel("race time (min)")
    axes[-1].set_xticks(range(0, int(times[-1]) + 1))
    fig.suptitle("Orange = chime ringing, red = activation threshold, green = deactivation threshold", y=1.0)
    fig.tight_layout()
    fig.savefig(out_path, dpi=85, bbox_inches="tight")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
