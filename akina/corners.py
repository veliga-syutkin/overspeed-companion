"""Step 6: split the road into corners and classify each one, for several grip
levels: taken entirely above the chime speed, partly, or not at all.

Input:  line_6.json (from racing_line.py)
Output: corners.json (used by map_corners.py)
"""
import json

import sim_ae86 as sim

CORNER_RADIUS_M = 150   # centreline radius below which the road counts as a corner
MIN_POINTS = 3          # at least 30 m long
GRIP_LEVELS = (0.95, 1.1, 1.25)


def find_corners(r_centre):
    corners, start = [], None
    for i, radius in enumerate(r_centre + [1e9]):
        if radius < CORNER_RADIUS_M and start is None:
            start = i
        if radius >= CORNER_RADIUS_M and start is not None:
            if i - start >= MIN_POINTS:
                corners.append((start, i - 1))
            start = None
    return corners


def main():
    data = json.load(open("line_6.json"))
    sim.XY[:] = data["line"]
    sim.r[:] = data["r_line"]
    corners = find_corners(data["r_center"])
    print(f"{len(corners)} corners detected")

    results = {}
    for mu in GRIP_LEVELS:
        v, _, _ = sim.simulate(mu=mu, mu_brake=min(mu, 1.0))
        classes = []
        for a, b in corners:
            above = sum(x >= sim.CHIME_KMH for x in v[a:b + 1])
            classes.append("full" if above == b - a + 1 else ("part" if above else "none"))
        results[str(mu)] = (v, classes)
        print(f"mu={mu}: entirely above {classes.count('full')}, partly {classes.count('part')}, "
              f"below {classes.count('none')}")

    json.dump({"corners": corners, "res": results, "line": sim.XY}, open("corners.json", "w"))


if __name__ == "__main__":
    main()
