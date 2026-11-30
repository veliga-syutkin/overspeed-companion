"""Step 1: chain the OpenStreetMap ways of Gunma Route 33 into one polyline,
from Lake Haruna to Ikaho (the real road behind Initial D's "Akina").

Input:  r33.json (Overpass API result:
        way["highway"]["ref"="33"](36.40,138.82,36.52,138.97); out geom tags;)
Output: downhill.json (list of [lat, lon])
"""
import json
import math

START = (36.4702, 138.8819)   # Lake Haruna side
END = (36.4996, 138.9235)     # Ikaho side


def distance_m(a, b):
    """Equirectangular distance in metres (fine at this scale)."""
    radius = 6371000
    lat = math.radians((a[0] + b[0]) / 2)
    return radius * math.hypot(math.radians(b[0] - a[0]),
                               math.radians(b[1] - a[1]) * math.cos(lat))


def main():
    data = json.load(open("r33.json"))
    ways = {e["id"]: [(p["lat"], p["lon"]) for p in e["geometry"]] for e in data["elements"]}

    # Greedy chaining: from the current end, take the closest unused way
    # (in either direction) that starts within 15 m.
    points, used, current = [], set(), START
    while True:
        best = None
        for way_id, geometry in ways.items():
            if way_id in used:
                continue
            for reverse in (False, True):
                candidate = geometry[::-1] if reverse else geometry
                gap = distance_m(current, candidate[0])
                if gap < 15 and (best is None or gap < best[0]):
                    best = (gap, way_id, candidate)
        if not best:
            break
        _, way_id, candidate = best
        used.add(way_id)
        points += candidate if not points else candidate[1:]
        current = points[-1]
        if distance_m(current, END) < 20:
            break

    length = sum(distance_m(a, b) for a, b in zip(points, points[1:]))
    print(f"ways used: {len(used)}, points: {len(points)}, length {length:.0f} m, end: {points[-1]}")
    json.dump(points, open("downhill.json", "w"))


if __name__ == "__main__":
    main()
