"""Step 5: racing line. On a closed touge at night both lanes are used, so the
car can open up the corners: the lateral offset from the OSM centreline is
smoothed iteratively, bounded to +/- usable_width / 2.

Usage: python3 racing_line.py [usable_width_m]   (default 6)
Output: line_<width>.json (racing line, its radii, the centreline radii)
"""
import json
import math
import sys

import sim_ae86 as sim

CORNER_RADIUS_M = 150   # centreline radius below which a point counts as "in a corner"


def racing_line(xy, usable=6.0, iterations=4000):
    n = len(xy)
    normals = []
    for i in range(n):
        a, b = xy[max(0, i - 1)], xy[min(n - 1, i + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        length = math.hypot(tx, ty) or 1
        normals.append((-ty / length, tx / length))

    offset, half = [0.0] * n, usable / 2
    for _ in range(iterations):
        for i in range(1, n - 1):
            # Offset that would put point i halfway between its neighbours.
            px = (xy[i - 1][0] + normals[i - 1][0] * offset[i - 1]
                  + xy[i + 1][0] + normals[i + 1][0] * offset[i + 1]) / 2
            py = (xy[i - 1][1] + normals[i - 1][1] * offset[i - 1]
                  + xy[i + 1][1] + normals[i + 1][1] * offset[i + 1]) / 2
            target = (px - xy[i][0]) * normals[i][0] + (py - xy[i][1]) * normals[i][1]
            offset[i] = max(-half, min(half, offset[i] + 0.5 * (target - offset[i])))
    return [(xy[i][0] + normals[i][0] * offset[i], xy[i][1] + normals[i][1] * offset[i])
            for i in range(n)]


def main():
    usable = float(sys.argv[1]) if len(sys.argv) > 1 else 6.0
    centre, r_centre = list(sim.XY), list(sim.r)

    line = racing_line(centre, usable)
    sim.XY[:] = line
    sim.r[:] = [sim.radius(i) for i in range(sim.n)]
    sim.r[:] = [min(sim.r[max(0, i - 1):i + 2]) for i in range(sim.n)]
    json.dump({"line": line, "r_line": sim.r, "r_center": r_centre}, open(f"line_{usable:g}.json", "w"))

    for mu in (0.95, 1.1, 1.25):
        v, t, _ = sim.simulate(mu=mu, mu_brake=min(mu, 1.0))
        total = t[-1]
        step = lambda i: t[i] - t[i - 1]
        above = sum(step(i) for i in range(1, sim.n) if v[i] >= sim.CHIME_KMH)
        in_corner = sum(step(i) for i in range(1, sim.n)
                        if v[i] >= sim.CHIME_KMH and r_centre[i] < CORNER_RADIUS_M)
        corner_time = sum(step(i) for i in range(1, sim.n) if r_centre[i] < CORNER_RADIUS_M)
        triggers = sum(1 for i in range(1, sim.n) if v[i] >= sim.CHIME_KMH > v[i - 1])
        print(f"width {usable} m, mu={mu}: {int(total // 60)}:{total % 60:04.1f}, "
              f"chime {100 * above / total:.0f}% of the time, {triggers} triggers, "
              f"{in_corner:.0f} s of it in corners ({100 * in_corner / corner_time:.0f}% of the time spent cornering)")


if __name__ == "__main__":
    main()
