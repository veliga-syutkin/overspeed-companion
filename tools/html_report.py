"""html_report.py — the runs of one course as an interactive page (one HTML
file, opens in any browser, works offline): map with the ghosts of the runs
racing each other, speed, time gap and pedals along the road (hover, zoom),
the corners of any run against the best one, the sector times.

Written by compare_logs.py --html. The page itself is drawn by
addon/analysis/report.js, the same code as the add-on's analysis page.
"""
import json
import os

import numpy as np

import driving_detail

STEP = 5.0
ADDON = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "addon")
REPORT_JS = os.path.join(ADDON, "analysis", "report.js")
I18N_JS = os.path.join(ADDON, "i18n", "core.js")   # report.js needs OC.t (English here)


def hex_colour(rgba):
    return "#" + "".join(f"{int(round(255 * c)):02x}" for c in rgba[:3])


def build(logs, best, threshold, sectors, title, record=None, focus=None):
    """The data the page draws, from runs already cut to their common stretch."""
    from matplotlib import colormaps
    from compare_logs import sector_times

    logs = sorted(logs, key=lambda l: l.date)
    length = best.distances[-1]
    ds = np.append(np.arange(0, length, STEP), length)
    best_t = driving_detail.resample(best, "time", ds)
    corners = driving_detail.find_corners(best)
    bounds, secs = sector_times(logs, length, sectors)

    def r(values, digits):
        return [round(float(v), digits) for v in values]

    runs, corner_runs, sector_data = [], {}, {}
    for k, log in enumerate(logs):
        rid = f"r{k}"
        t = driving_detail.resample(log, "time", ds)
        run = {
            "id": rid, "label": log.label, "best": log is best, "time": round(log.duration, 3),
            "colour": hex_colour(colormaps["plasma"](0.3 + 0.65 * k / max(1, len(logs) - 1))),
            "d": r(ds, 1), "t": r(t, 3), "v": r(driving_detail.resample(log, "speed", ds), 1),
            "x": r(driving_detail.resample(log, "x", ds), 2), "y": r(driving_detail.resample(log, "y", ds), 2),
            "gap": r(t - best_t, 3),
            # Moments marked with the add-on's mark hotkey (MARK lines).
            "marks": r([np.interp(tm, log.times, log.distances) for tm, e in log.events
                        if e.startswith("MARK") and log.distances], 1),
        }
        if "throttle" in log.extra and "brake" in log.extra:
            run["thr"] = r(driving_detail.resample(log, "throttle", ds), 2)
            run["brk"] = r(driving_detail.resample(log, "brake", ds), 2)
        # Add-on 2.0 logs: handbrake, nitrous, steering, slip angle, off the road.
        for key, name, digits in (("handbrake", "hb", 2), ("nitrous_on", "nos", 1), ("steer", "steer", 2),
                                  ("slip_deg", "slip", 1), ("offroad", "off", 1),
                                  ("spinning", "spin", 1)):
            if key in log.extra:
                run[name] = r(driving_detail.resample(log, key, ds), digits)
        if getattr(log, "game_lap", None):
            run["gameLap"] = log.game_lap
        runs.append(run)
        rows = []
        for c in corners:
            way = driving_detail.corner_run(log, c)
            inside = 0.0
            if c.number and log is not best:
                b = driving_detail.corner_run(best, c)
                inside = driving_detail.offset_at(log, best, b["apex_m"]) * (1 if c.turn > 0 else -1)
            rows.append({"kind": way["brake_kind"], "brake": round(way["brake_m"], 1),
                         "entry": round(way["entry_kmh"], 1), "apex": round(way["apex_kmh"], 1),
                         "exit": round(way["exit_kmh"], 1), "time": round(way["time"], 3),
                         "inside": round(inside, 2)})
        corner_runs[rid] = rows
        sector_data[rid] = r(secs[logs.index(log)], 3)

    data = {
        "title": title, "length": round(float(length), 1), "threshold": threshold, "record": record,
        "runs": runs, "cornerRuns": corner_runs,
        "corners": [{"number": c.number, "name": c.name, "label": c.label, "start": round(float(c.start), 1),
                     "apex": round(float(c.apex), 1), "end": round(float(c.end), 1)} for c in corners],
        "sectors": {"best": r([min(col) for col in zip(*secs)], 3), "times": sector_data},
    }
    if focus is not None:
        data["focus"] = logs.index(focus)
    return data


def write(path, data):
    script = ""
    for js in (I18N_JS, REPORT_JS):
        with open(js, encoding="utf-8") as f:
            script += f.read() + "\n"
    # "</" cannot appear inside an inline script.
    payload = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    title = data["title"].replace("&", "&amp;").replace("<", "&lt;")
    page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>body {{ margin: 0; background: #111116; }}</style>
</head>
<body>
<div id="report"></div>
<script>{script}</script>
<script>OCReport.render(document.getElementById("report"), {payload});</script>
</body>
</html>
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(page)
