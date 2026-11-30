"""Step 4: map of the simulated downhill, coloured where the chime rings,
plus the speed / elevation profile. Also prints every chime segment.

Usage: python3 map_akina.py output.png   (needs sim.json from sim_ae86.py)
"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection

CHIME_KMH = 103
STEP_KM = 0.01   # points are 10 m apart


def main(out_path):
    sim = json.load(open("sim.json"))
    v, t, elevation = sim["v"], sim["t"], sim["elev"]
    x0, y0 = sim["xy"][0]
    xy = [(x - x0, y - y0) for x, y in sim["xy"]]

    fig = plt.figure(figsize=(16, 15))
    ax = fig.add_axes([0.04, 0.36, 0.92, 0.6])
    segments = [[xy[i], xy[i + 1]] for i in range(len(xy) - 1)]
    ringing = [v[i] >= CHIME_KMH and v[i + 1] >= CHIME_KMH for i in range(len(xy) - 1)]
    ax.add_collection(LineCollection([s for s, on in zip(segments, ringing) if not on], colors="#7f8c8d", lw=3))
    ax.add_collection(LineCollection([s for s, on in zip(segments, ringing) if on], colors="#ff8c00", lw=5))
    ax.plot(*xy[0], "o", c="green", ms=12)
    ax.annotate(f"Start (pass, {elevation[0]:.0f} m)", xy[0], xytext=(10, -15), textcoords="offset points")
    ax.plot(*xy[-1], "s", c="red", ms=10)
    ax.annotate(f"Finish (Ikaho, {elevation[-1]:.0f} m)", xy[-1], xytext=(-60, 12), textcoords="offset points")
    for i in range(0, len(xy), 100):  # km markers
        ax.plot(*xy[i], "k.", ms=5)
        ax.annotate(f"{i // 100} km", xy[i], xytext=(4, 4), textcoords="offset points", fontsize=8)
    ax.set_aspect("equal")
    ax.autoscale()
    ax.set_xticks([])
    ax.set_yticks([])
    ax.set_title("\"Akina\" (Route 33, Mt. Haruna) — simulated AE86 downhill at the limit\n"
                 f"orange = chime (>= {CHIME_KMH} km/h), grey = silent", fontsize=13)

    profile = fig.add_axes([0.06, 0.05, 0.9, 0.26])
    km = [i * STEP_KM for i in range(len(v))]
    profile.fill_between(km, 0, v, where=[x >= CHIME_KMH for x in v], color="#ff8c00",
                         alpha=.35, step="mid", label="chime")
    profile.plot(km, v, c="#1f4e79", lw=1.2, label="simulated speed")
    profile.axhline(CHIME_KMH, c="#d62728", ls="--", lw=1)
    altitude = profile.twinx()
    altitude.plot(km, elevation, c="#999", lw=1, ls=":")
    altitude.set_ylabel("elevation (m)", color="#777")
    profile.set_xlabel("distance from the pass (km)")
    profile.set_ylabel("km/h")
    profile.grid(alpha=.3)
    profile.set_xlim(0, km[-1])
    profile.set_ylim(0, 190)
    profile.legend(loc="upper left")
    fig.savefig(out_path, dpi=80)

    start = None
    for i, x in enumerate(v + [0]):
        if x >= CHIME_KMH and start is None:
            start = i
        if x < CHIME_KMH and start is not None:
            print(f"  km {start * STEP_KM:.2f} -> {(i - 1) * STEP_KM:.2f}  "
                  f"({(i - 1 - start) * 10} m, {t[i - 1] - t[start]:.1f} s, "
                  f"peak {max(v[start:i]):.0f} km/h)")
            start = None


if __name__ == "__main__":
    main(sys.argv[1])
