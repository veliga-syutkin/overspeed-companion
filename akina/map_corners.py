"""Step 7: side-by-side maps (realistic grip vs "anime" grip) showing where
the chime rings and how each corner is taken.

Usage: python3 map_corners.py output.png   (needs corners.json)
"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection

CHIME_KMH = 103
COLOURS = {"full": "#d62728", "part": "#ffbf00", "none": "#7f8c8d"}
PANELS = {"0.95": "street tyres at the limit (mu 0.95)", "1.25": "\"anime physics\" (mu 1.25)"}


def main(out_path):
    data = json.load(open("corners.json"))
    x0, y0 = data["line"][0]
    xy = [(x - x0, y - y0) for x, y in data["line"]]
    segments = [[xy[i], xy[i + 1]] for i in range(len(xy) - 1)]

    fig, axes = plt.subplots(1, 2, figsize=(20, 11))
    for ax, (mu, label) in zip(axes, PANELS.items()):
        v, classes = data["res"][mu]
        ringing = [v[i] >= CHIME_KMH and v[i + 1] >= CHIME_KMH for i in range(len(xy) - 1)]
        ax.add_collection(LineCollection([s for s, on in zip(segments, ringing) if not on], colors="#bbbbbb", lw=3))
        ax.add_collection(LineCollection([s for s, on in zip(segments, ringing) if on], colors="#ff8c00", lw=5))
        for (a, b), kind in zip(data["corners"], classes):
            ax.plot(*xy[(a + b) // 2], "o", ms=13, mfc="none", mec=COLOURS[kind], mew=2.5)
        ax.plot(*xy[0], "o", c="green", ms=12)
        ax.plot(*xy[-1], "s", c="red", ms=10)
        ax.set_aspect("equal")
        ax.autoscale()
        ax.set_xticks([])
        ax.set_yticks([])
        ax.set_title(f"{label}\ncorners: {classes.count('full')} entirely above, "
                     f"{classes.count('part')} partly, {classes.count('none')} below", fontsize=12)

    fig.suptitle("Akina — racing line (6 m of road used)\n"
                 f"orange = chime; circles: red = corner taken entirely above {CHIME_KMH} km/h, "
                 "yellow = partly, grey = below", fontsize=13)
    fig.tight_layout()
    fig.savefig(out_path, dpi=75)


if __name__ == "__main__":
    main(sys.argv[1])
