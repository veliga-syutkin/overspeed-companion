"""Step 3: simulate an AE86 driven at the limit down "Akina" (Route 33),
from the summit to Ikaho, and measure when the speed chime (103 km/h)
would ring.

Model (quasi-steady-state lap simulation):
- corner speed limit v = sqrt(mu * g * r), r = local radius of the road;
- forward pass: acceleration limited by engine power, traction, drag,
  rolling resistance, plus the slope (downhill helps);
- backward pass: braking limited by mu_brake, drag and slope.
Ignored: combined grip (braking while turning), drift, gearbox.

Input:  downhill_10m.json
Output: sim.json (used by map_akina.py)

Module-level XY, r, n and simulate() are reused by racing_line.py and
corners.py.
"""
import json
import math

CHIME_KMH = 103   # the AE86 chime contact closes at about 103 km/h

data = json.load(open("downhill_10m.json"))
points, elevation, ds = data["pts"], data["elev"], data["step"]

# The downhill starts at the summit (the road first climbs from the lake).
summit = max(range(len(elevation)), key=lambda i: elevation[i])
points, elevation = points[summit:], elevation[summit:]
n = len(points)

# Local metric coordinates (x east, y north), in metres.
_lat0, _R = math.radians(points[0][0]), 6371000
XY = [(_R * math.radians(lon) * math.cos(_lat0), _R * math.radians(lat)) for lat, lon in points]

# SRTM is noisy: smooth the elevation over +/- 50 m.
elev_smooth = [sum(elevation[max(0, i - 5):i + 6]) / len(elevation[max(0, i - 5):i + 6])
               for i in range(n)]


def radius(i, k=3):
    """Radius of the circle through points i-k, i, i+k (k * 10 m apart)."""
    a, b, c = XY[max(0, i - k)], XY[i], XY[min(n - 1, i + k)]
    ab, bc, ca = math.dist(a, b), math.dist(b, c), math.dist(c, a)
    cross = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    return 1e4 if cross < 1e-6 else ab * bc * ca / (2 * cross)


r = [radius(i) for i in range(n)]
r = [min(r[max(0, i - 1):i + 2]) for i in range(n)]  # keep the tightest neighbour


def simulate(mu=0.95, mu_brake=0.9, wheel_power_w=65000, mass_kg=1000,
             cda=0.63, crr=0.015, traction=0.45 * 9.81):
    """Return (speeds in km/h, cumulative times in s, corner limits in m/s)."""
    g, rho = 9.81, 1.2
    corner_limit = [math.sqrt(mu * g * ri) for ri in r]

    v = [0.0] * n
    for i in range(1, n):  # forward pass: acceleration
        u = max(v[i - 1], 1.0)
        slope = (elev_smooth[i - 1] - elev_smooth[i]) / ds
        accel = (min(wheel_power_w / (mass_kg * u), traction)
                 - 0.5 * rho * cda * u * u / mass_kg - crr * g + g * slope)
        v[i] = min(corner_limit[i], math.sqrt(max(0.0, u * u + 2 * accel * ds)))

    for i in range(n - 2, -1, -1):  # backward pass: braking
        u = v[i + 1]
        slope = (elev_smooth[i] - elev_smooth[i + 1]) / ds
        decel = mu_brake * g + 0.5 * rho * cda * u * u / mass_kg - g * slope
        v[i] = min(v[i], math.sqrt(u * u + 2 * max(decel, 0.5) * ds))

    t = [0.0]
    for i in range(1, n):
        t.append(t[-1] + ds / max((v[i] + v[i - 1]) / 2, 0.5))
    return [x * 3.6 for x in v], t, corner_limit


def main():
    for mu in (0.85, 0.95, 1.05):
        v, t, _ = simulate(mu=mu)
        total, dist = t[-1], (n - 1) * ds
        above = sum(t[i] - t[i - 1] for i in range(1, n) if v[i] >= CHIME_KMH)
        print(f"mu={mu}: {dist / 1000:.2f} km in {int(total // 60)}:{total % 60:04.1f}, "
              f"top {max(v):.0f} km/h, average {dist / total * 3.6:.0f} km/h | "
              f"chime: {100 * above / total:.0f}% of the time, "
              f"{100 * sum(1 for x in v if x >= CHIME_KMH) / n:.0f}% of the distance")
    v, t, _ = simulate()
    json.dump({"xy": XY, "v": v, "t": t, "r": r, "elev": elev_smooth}, open("sim.json", "w"))
    print(f"drop {elev_smooth[0] - elev_smooth[-1]:.0f} m; "
          f"road with radius < 30 m: {sum(1 for x in r if x < 30) * ds:.0f} m")


if __name__ == "__main__":
    main()
