"""Step 2: resample the road every 10 m and fetch the elevation of each point
(SRTM 30 m, through the public OpenTopoData API: 100 points per request,
about one request per second).

Input:  downhill.json
Output: downhill_10m.json ({"pts": [[lat, lon], ...], "elev": [...], "step": 10.0})
"""
import json
import time
import urllib.request

from chain import distance_m

STEP_M = 10.0
API = "https://api.opentopodata.org/v1/srtm30m?locations="


def resample(points, step):
    out, carried = [points[0]], 0.0
    for a, b in zip(points, points[1:]):
        segment, pos = distance_m(a, b), 0.0
        while carried + segment - pos >= step:
            pos += step - carried
            f = pos / segment
            out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            carried = 0.0
        carried += segment - pos
    return out


def fetch_elevations(points):
    elevations = []
    for i in range(0, len(points), 100):
        locations = "|".join(f"{lat:.6f},{lon:.6f}" for lat, lon in points[i:i + 100])
        request = urllib.request.Request(API + locations, headers={"User-Agent": "akina-analysis/0.1"})
        for attempt in range(4):
            try:
                reply = json.load(urllib.request.urlopen(request, timeout=30))
                break
            except Exception as error:  # network hiccup or rate limit
                print("retry:", error)
                time.sleep(3 * (attempt + 1))
        else:
            raise RuntimeError("elevation API unreachable")
        elevations += [r["elevation"] for r in reply["results"]]
        time.sleep(1.2)
    return elevations


def main():
    points = resample(json.load(open("downhill.json")), STEP_M)
    print(len(points), "points")
    elevations = fetch_elevations(points)
    json.dump({"pts": points, "elev": elevations, "step": STEP_M}, open("downhill_10m.json", "w"))
    print(f"elevation start {elevations[0]} m, end {elevations[-1]} m, "
          f"min {min(elevations)} m, max {max(elevations)} m")


if __name__ == "__main__":
    main()
