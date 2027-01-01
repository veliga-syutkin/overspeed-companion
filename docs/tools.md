# Python tools

[← README](../README.md) · [Install](install/en.md) · [Using it](guide.md) · [Logs](logs.md) · [Python tools](tools.md)

## What they do

Optional, for more than the add-on's analysis page: charts to save or
share, the driving detail as an image, and above all **the history of
each course** (your progress session after session). They read the log
files exported by the add-on, one by one or the zip of **Export all**
(and the desktop app's older logs).

```sh
python3 -m venv .venv
.venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/compare_logs.py ~/Downloads/overspeed-logs_2026-12-01.zip --html runs.html
```

**Comparing two players.** Each player logs the race (same race, or the
same circuit), then sends their exported log. Import it in the add-on's
panel (*Another player's log*), or keep it as a file named
`<player>__speed_….log` for the Python tools; then compare your run and
theirs, the same lap number for both (e.g. `--lap 2`), or none for the
whole race. Each run is matched point by point to the first one's line, so
different grid slots and different lines still line up corner by corner:
the time gap shows where one player builds their lead, the map in green
and red where on the track.

- **`map_log.py`**: the run seen from above. One log: the line coloured by
  speed, the chime periods in amber under it, hits as red crosses (bigger =
  harder), start and end. Several logs: one colour each, to compare lines.

  ```sh
  python3 tools/map_log.py speed_A.log -o map.png
  python3 tools/map_log.py race.log --lap 2 -o lap2.png
  ```

- **`compare_logs.py`** (v0.3): compares two or more logs or laps.
  - *By distance* (default for logs with positions): speed along the run,
    metre by metre along the first log's line (every other run is matched
    to it point by point, whatever its start and line), so the same corner
    lines up on every curve; the **time gap** to the first log along the way; a **map** of
    the first log's line coloured by where the second one gains (green) or
    loses (red) time; a summary table.
  - *Many runs* (3 or more, or a whole folder of logs): the runs are sorted
    by course, same road and same direction (runs up and down a mountain
    give two charts), and runs covering less than 60% of it are left out.
    Each run is cut to the stretch of road they all cover, so roam runs
    started a bit earlier or later still compare. Then, against the best
    run: speed and time gap along the road, a **map of where the runs differ
    the most** (where your driving is not consistent yet), the **times run
    after run**, and a **table of sector times** (the course cut in equal
    parts, `--sectors`, 8 by default) with the best of each sector and the
    best sectors put together: the theoretical best run.
  - *Driving detail* (second chart for 3 runs or more, `name-detail.png`;
    `--no-detail` to skip it): one run, your latest by default (`--focus
    09:14`, or its number from the oldest), against the best one, **corner
    by corner**. The corners are found on the best run's speed (every
    slow-down of 10 km/h or more), and the start has a row of its own, so
    a bad launch is not blamed on the first corner. For each corner: where
    you lift off or brake, entry, apex and exit speeds, your line at the
    apex (tighter or wider, in metres), and the time lost there; the
    times lost add up to the whole gap. Under the speed: the time gap, the
    **pedals**, the **gears and the rev limiter**, the **height of the
    road**; the four corners where the most time goes are drawn from above,
    both lines with their braking points and apexes. The terminal also
    prints the five costliest corners in a sentence each.
  - *Your courses and your progress*: the first time a course is compared,
    its line is saved in `tools/courses.json` (next to the script; not shared)
    as "course 1", "course 2"... Rename it once:
    `python3 tools/compare_logs.py --rename "course 1" "Mountain pass down"`.
    From then on it is recognised in every analysis, and your runs on it
    go into its history: always timed on the same stretch of road, so the
    days compare (runs not covering the whole course are not added; logs
    imported from other players never are). From the second session (a
    day) on, a third chart, `name-history.png`, shows every run session
    after session, your record, each session's best sectors put together,
    and the **regularity** of each sector (how much its time varies
    between the runs), session after session. `--courses-list` prints the
    courses and their sessions; `--no-courses` leaves the library alone.
    The sector table also has a regularity row, for the runs compared.
    The add-on keeps the same library: a file from its *Export library*
    can replace `tools/courses.json` (or be used with `--courses file`),
    and `tools/courses.json` can be imported in the add-on.
  - *Interactive page* (`--html page.html`, one page per course; it opens
    in any browser, offline): the runs on a map where their **ghosts race
    each other** (play, ×1 to ×16, or drag the time slider; the gaps update
    live), the speed, the time gap and the pedals along the road (hover to
    read every run at that place and see it on the map, drag to zoom on a
    stretch), the corners of any run against the best one (click a run to
    pick it, click a corner to zoom on it) and the sector times.
  - *By time* (`--align time`, and for the older OCR logs): speed over time,
    time spent at each speed, summary table.

  ```sh
  python3 tools/compare_logs.py speed_A.log speed_B.log --labels "run A" "run B" -o compare.png
  python3 tools/compare_logs.py race.log race.log --lap 1 3 -o laps.png   # two laps of one race
  python3 tools/compare_logs.py ~/touge_logs/ -o touge.png   # every run in a folder (touge.png, touge-2.png...)
  python3 tools/compare_logs.py ~/touge_logs/ --html touge.html   # the same as interactive pages
  ```

  Options: `--align`, `--lap` (one number for all logs, or one per log),
  `--start-kmh` (speed that marks the start, default 20), `--duration`
  (only the first N seconds), `--threshold`, `--sectors`, `--min-cover`
  (in %), `--focus`, `--no-detail`, `--html`, `--courses`, `--no-courses`, `--courses-list`,
  `--rename`. Times are measured on the stretch of road all the runs cover, so
  a lap 1 started behind the line is timed from the line.

- **`launch_replay.js`** (Node.js): replays logs through the launch bug
  detector and prints the events it would write, to check it on logs where
  the bug is known to be there or not:

  ```
  node tools/launch_replay.js Launch_bug.log run2.log
  ```

## Choosing a threshold

The real chime rang at about 100–105 km/h. The game's speeds are far higher
than real ones, so the threshold has to be scaled. Three approaches gave
similar results for a top-level lap of the outer Jackson Heights route:

- scaling between two reference points (hairpin speed, car top speed):
  about 220 km/h;
- the 3rd quartile of the lap's speeds: 226 km/h;
- the share of time the chime rings in the simulated Akina downhill
  (26 % with street grip, 32–36 % with "anime" grip): 216–226 km/h.

We use **216 / 212**. (The simulation and the threshold charts are in the
`desktop-deprecated` branch.)

## Packages, one per browser

**Packages, one per browser** (to publish, or to install a clean copy):
`python3 tools/package.py` writes `dist/overspeed-companion-<version>-firefox.zip`
and `…-chrome.zip` from the files git tracks under `addon/`, each with only
its browser's manifest keys.
