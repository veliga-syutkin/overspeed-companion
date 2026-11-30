# Overspeed Companion for U2Revived

Plays the **"kin-kon" overspeed chime** of 1980s Japanese cars — the one
the AE86 Trueno made famous in *Initial D* — while you race in
**U2Revived** ([Underground 2 Revived](https://nfsu2.xyz), the browser
version of Need for Speed Underground 2), and logs your speed for later
analysis.

The game is not modified and its memory is not read: U2Revived publishes an
official, read-only **car feed** for browser extensions. A small extension
(`extension/`) passes it to the app, which rings the chime above a speed
threshold.

*Overspeed Companion is a fan-made tool, not affiliated with U2Revived,
Electronic Arts or Toyota.*

## Features

- **Exact speed from the game**, every frame: no screen reading, nothing to
  calibrate.
- **Authentic chime behaviour**: separate start/stop thresholds, and a
  "kin-kon" cycle is always played to the end, like the mechanical chime.
- **Only while you drive**: the chime stops in menus, pause, replays,
  cutscenes and Photo Mode.
- **Three views**
  - *normal*: the main window (settings, optional live chart of the last 60 s);
  - *compact*: a 1980s-style digital dashboard, always on top, to put over
    the game's dashboard in the first-person view;
  - *extended*: both at once.
- **Speed logging**, automatic for each race (start to finish) or on
  demand (button, hotkey or `--log`): speed, distance, position, lap, rpm,
  gear, pedals, hits and game state; old files cleaned up automatically.
- **Tools**: map of a run, comparison of runs or laps metre by metre (with
  where you gain or lose time), chime periods, and an "Akina" downhill
  simulation used to choose a realistic threshold.
- Global hotkeys and a system tray icon.

## How it works

```
U2Revived page ──postMessage──▶ extension ──WebSocket 127.0.0.1:47086──▶ app ──▶ chime, overlay, logs
```

1. The extension asks the page for its `car` feed and forwards the fields the
   app uses (speed, distance, position, race, rpm, gear, pedals, nitrous,
   hits, state), plus the time of day from its `view` feed once a second.
2. The app listens on `127.0.0.1` only and accepts connections from this
   extension only (checked by its fixed ID): a web page cannot send it
   anything.
3. The chime starts at `activate_kmh` or above. Below `deactivate_kmh`,
   it finishes the current "kin-kon" and stops, unless the speed goes back
   above the start threshold first. Speed is the game's own value in m/s,
   × 3.6.

## Requirements

- Chrome (or another Chromium browser) able to run U2Revived
- Python 3.10+ with Tkinter
- Python packages: see `requirements.txt`; `matplotlib` for the tools

Tested on Linux (KDE Plasma 5, X11). The Windows code paths come from an
earlier Windows-only version but were not re-tested since.

## Installation

### 1. The app

Linux (Debian/Ubuntu):

```sh
sudo apt install python3-tk python3-venv
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python overspeed_companion.py
```

Windows: install Python (with Tkinter, the default), then
`py -m pip install -r requirements.txt` and run
`Start Overspeed Companion.bat` (or `pyw overspeed_companion.py`).

### 2. The extension (once)

In Chrome: `chrome://extensions` → enable **Developer mode** → **Load
unpacked** → select the `extension/` folder. Its ID must be
`lfjegkbdjiblkmdoppcoicfdabaedbjm`.

## Usage

1. Start the app, then open U2Revived in Chrome and press Play.
   The *Game feed* line in the main window shows the connection:
   *waiting for the browser extension* → *waiting for the game* →
   *live • car • free roam / race*.
2. Set the thresholds, click **Save settings**, press **Page Up** to arm the chime.

| Key | Action |
|-----|--------|
| Page Up   | Chime on/off |
| Page Down | Speed logging on/off |
| Pause     | Test sound (one full cycle) |
| Delete    | Next view: compact → normal → extended → compact |

The hotkeys work while the game has the focus, but the game receives every
key too, even with Shift, Ctrl or Alt held. So the defaults are keys that
nothing else uses: F1–F4 are the game's own controls, F6–F10 and F12 the
site's (drone, song, frame rate, menu, HUD, photo), F5 and F11 Chrome's.
Change them with **Hotkeys…** in the main window (it refuses keys used by
the game or Chrome); Scroll Lock is free too. If you move
one of the site's own controls (its menu, *Controls*) to one of these keys,
pick another key here.

Closing the window hides it in the system tray; use the tray menu to quit.

### Command line

```
python overspeed_companion.py [--enable] [--log] [--view {normal,compact,extended}] [--chart]
```

- `--enable`: arm the chime at start
- `--log`: start logging at start
- `--view`: start in this view
- `--chart`: show the live chart in the main window

Example, to start everything together with the game from a launcher script:

```sh
.venv/bin/python overspeed_companion.py --enable --view compact &
```

### Compact view: the digital dashboard

Drawn like the vacuum fluorescent dashboards of 1980s Japanese cars: green
segments (turquoise for the nitrous), the unlit ones faintly visible.

- **Tachometer** (bar graph): from 0 to the car's maximum rpm, rounded up to
  1000, red from its red line. Both come from the game, so the scale
  changes with the car (0–10 when unknown).
- **THR / BRK**: throttle and brake pedals.
- **Speed** in km/h, **amber while the chime rings**; **gear** (`n`
  neutral, `r` reverse).
- **N₂O**: nitrous left, in bottles; the gauge is full at 2 bottles.
- **Warning lamps**
  - `OVERSPEED`: dim = chime armed, lit = the chime rings;
  - `N₂O`: nitrous burning;
  - `P-BRAKE`: handbrake;
  - `IMPACT` (lit 1.5 s, with a red frame), two modes chosen in the main
    window (*Impact lamp*):
    - *Normal*: real hits only, of at least `impact_threshold_mps`
      (6 m/s: a wall hit at about 80 km/h); scraping along a barrier is
      ignored.
    - *Sensitive*: every contact the game registers, scraping included.
      For clean, simulation-style driving: it tells you each time you touch
      a wall. Brushing it lightly may be acceptable, but if you leave paint
      or a bumper on it, the line was not clean.

    In both modes, contacts with the ground are ignored: landings (the car
    was in the air less than 0.5 s before, or coming down faster than
    4 m/s) and bumps (a push 30° or more off the horizontal). Only hits from
    the front, back or sides count (`impact_ignore_bumps`).
- **Waiting for the feed** (asked for in `FEED_REQUEST.md`, unlit until
  U2Revived sends them): turn signal arrows either side of the speed
  (both for the hazards), `LIGHTS` lamp (green: headlights, blue
  `HIGH BEAM`), turbo `BOOST` gauge.
- `● REC` while logging; *NO GAME FEED* / *NO CAR* when the game sends
  nothing to show.
- **Size** (25–400 %), **Opacity** (20–100 %) and **Night dim** (0–80 %)
  in the main window, to the percent. At night the lit segments dim by
  *Night dim*, like a real dashboard with the headlights on: the game's own
  night sky, or the sun below the horizon with the Daytime mod (read from
  the game's view feed).
- Drag to move (the position is saved); **Lock** (main window or
  right-click menu) stops it from moving by mistake. The corner button (or
  a double-click) switches to the normal view; right-click for a menu
  (chime, logging, views, hide to tray, lock).
- The app starts in the last view used (unless `--view` is given).
- With some window managers, an always-on-top window may stay hidden behind
  a true fullscreen game window. If so, use a maximised window instead of
  fullscreen.

## Configuration (`config.json`)

Written by the app; missing keys use these defaults.

| Key | Default | Meaning |
|-----|---------|---------|
| `activate_kmh` | 216 | Chime starts at or above this speed |
| `deactivate_kmh` | 212 | Chime stops (after the current cycle) at or below this speed |
| `volume` | 0.65 | 0 to 1 |
| `sound_file` | `kinkon-chime-strong.wav` | WAV file, relative to the app folder or absolute |
| `log_keep` | 20 | Number of log files kept in `logs/` |
| `log_hz` | 20 | Log lines per second at most |
| `chart_seconds` | 60 | History shown by the live chart |
| `overlay_pos` | `null` | Dashboard position `[x, y]` |
| `dash_scale` | 100 | Dashboard size, percent |
| `impact_mode` | `normal` | IMPACT lamp: `normal` (hits) or `sensitive` (any contact) |
| `impact_threshold_mps` | 6.0 | IMPACT lamp, normal mode: change of velocity of a hit (m/s) |
| `impact_ignore_bumps` | true | IMPACT lamp ignores contacts with the ground (landings, bumps) |
| `feed_port` | 47086 | Local port the extension connects to (the extension uses 47086) |
| `overlay_opacity` | 95 | Dashboard opacity, percent |
| `overlay_locked` | false | Dashboard cannot be dragged |
| `night_dim` | 30 | Dashboard dimming at night, percent (0 = off) |
| `view` | `normal` | View at start (the last one used) |
| `auto_log_races` | true | Log each race from start to finish |
| `hotkeys` | `page_up`, `page_down`, `pause`, `delete` | Keys for `chime`, `logging`, `test` and `view` (set with **Hotkeys…**) |

The sound is amplified in memory (up to ×2, never beyond the point where it
would clip); the WAV file itself is never modified.

## Speed logs

Logs are written to `logs/speed_YYYY-MM-DD_HH-MM-SS.log`, one file per
logging session; only the `log_keep` most recent ones are kept (files in
sub-folders of `logs/` are never touched).

With *Log each race automatically* (on by default), logging starts by
itself when a race starts and stops when it is over or left, in
`logs/speed_YYYY-MM-DD_HH-MM-SS_<race kind>.log` (`circuit`, `sprint`,
`drift`...); not for the Dyno Shop's run. If logging is already on, it is
left alone.

Tab-separated, one line per sample, the columns named in the header:

```
# overspeed_companion speed log (source: U2Revived game feed)
# settings: activate_kmh=216 deactivate_kmh=212
# time	kmh	event	distance_m	x	y	z	race	lap	lap_time	rpm	gear	throttle	brake	state
2026-11-30 13:26:33.598	218.6		219.0	219.00	2.00	3.00	circuit	1	51.204	7012	4	1.00	0.00	world,driving,race
2026-11-30 13:26:33.614	219.8	ALARM ON
```

- `kmh`: game speed; `distance_m`: metres driven; `x y z`: car position in
  the world (metres, z up); `race`: event kind (`none`, `circuit`,
  `sprint`...), `lap` and `lap_time`; `state`: the game's state flags, plus `airborne`
  when no wheel touches the ground.
- Events: `IMPACT dv=… dir=x,y,z` (every contact the game registers, whatever the lamp mode: change of velocity in m/s, direction of the push in the car's axes, x forward, y left, z up; `(landing)` or `(bump)` when it is ignored by the lamp), `ALARM ON`, `ALARM OFF` (stop requested), `CHIME END` (cycle
  finished), `ALARM KEPT` (stop cancelled).

## Disk space

Measured on a real race: a log takes about **2 KB per second** of play
recorded (at most 20 lines per second, about 120 bytes each), i.e. about
**8 MB per hour**. Nothing is written while logging is off or while the game
sends nothing.

What is limited:

- only the `log_keep` most recent logs (20 by default) are kept in `logs/`;
  older ones are **deleted** when a new log starts. To keep a run, move it
  to a sub-folder (e.g. `logs/keep/`);
- automatic race logs stop at the finish (a 3-minute race: about 400 KB);
- the app's memory use does not grow with play time.

What is **not** limited:

- a log started by hand (button, hotkey or `--log`) and never stopped keeps
  growing as long as you play (about 8 MB per hour);
- the sub-folders of `logs/` (`shared/`, `ocr/`, your own) and `analyses/`
  are never cleaned up: they only grow when you import a log or save a
  chart.

Keep an eye on these yourself, especially when disk space is short. The app
does not check the free space left on the disk.

## Tools

All tools need `matplotlib`. The map and the comparison can be run from the
app: **Analyse…** in the main window lists the logs (player, date, race
kind, duration, distance, laps; runs where the car did not move are left
out), and *Compare* with a single run compares its laps, with the options below as check boxes; the chart
opens in its own window or is saved as a PNG (`analyses/` by default).

**Comparing two players.** Each player logs the race with the app (same
race, or the same circuit), then sends their log file (`logs/`, the
*Logs folder* button). The logs hold no account or profile data: times,
speeds, positions, pedals and game state only. In **Analyse…**, *Import
player…* copies a log into `logs/shared/` under the player's name; pick
your run and theirs, *Compare*, the same lap number for both (e.g. `2`),
or none for the whole race. Each run is matched point by point to the
first one's line, so different grid slots and different lines still line
up corner by corner: the time gap shows where one player builds their lead,
the map in green and red where on the track.

- **`map_log.py`**: the run seen from above. One log: the line coloured by
  speed, the chime periods in amber under it, hits as red crosses (bigger =
  harder), start and end. Several logs: one colour each, to compare lines.

  ```sh
  python3 map_log.py logs/speed_A.log -o map.png
  python3 map_log.py logs/race.log --lap 2 -o lap2.png
  ```

- **`compare_logs.py`** (v0.2): compares two or more logs or laps.
  - *By distance* (default for logs with positions): speed along the run,
    metre by metre along the first log's line (every other run is matched
    to it point by point, whatever its start and line), so the same corner
    lines up on every curve; the **time gap** to the first log along the way; a **map** of
    the first log's line coloured by where the second one gains (green) or
    loses (red) time; a summary table.
  - *By time* (`--align time`, and for the older OCR logs): speed over time,
    time spent at each speed, summary table.

  ```sh
  python3 compare_logs.py logs/speed_A.log logs/speed_B.log --labels "run A" "run B" -o compare.png
  python3 compare_logs.py logs/race.log logs/race.log --lap 1 3 -o laps.png   # two laps of one race
  ```

  Options: `--align`, `--lap` (one number for all logs, or one per log),
  `--start-kmh` (speed that marks the start, default 20), `--duration`
  (only the first N seconds), `--threshold`. Compare runs started from the
  same place (or the same laps).

- **`plot_chime.py`**: one log, several threshold settings side by side.
- **`plot_share.py`**: a self-explanatory chart of one race, with the chime
  periods and a reference section (positions to adjust in the script).
- **`akina/`**: simulation of an AE86 driven at the limit down the real road
  behind *Initial D*'s "Akina" (Gunma Route 33, Mt. Haruna), to see where the
  chime rings. Run the steps in order: `chain.py`, `elev.py`, `sim_ae86.py`,
  `map_akina.py`, `racing_line.py`, `corners.py`, `map_corners.py`.

## Choosing a threshold

The real chime rang at about 100–105 km/h. The game's speeds are far higher
than real ones, so the threshold has to be scaled. Three approaches gave
similar results for a top-level lap of the outer Jackson Heights route:

- scaling between two reference points (hairpin speed, car top speed):
  about 220 km/h;
- the 3rd quartile of the lap's speeds: 226 km/h;
- the share of time the chime rings in the simulated Akina downhill
  (26 % with street grip, 32–36 % with "anime" grip): 216–226 km/h.

We use **216 / 212**. Check how it behaves on your own runs with
`plot_chime.py`.

## Limitations

- Needs U2Revived's car feed: other games are not supported.
- The tray icon needs a system tray (KDE: works through `xembedsniproxy`).

## Credits

- Car data: U2Revived's "view and car feeds" for browser extensions.
- Road data © [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors (ODbL); elevation: SRTM through
  [OpenTopoData](https://www.opentopodata.org/).
- Chime sound: [*Chime-Strong*](https://freesound.org/people/drooler/sounds/660862/)
  by [drooler](https://freesound.org/people/drooler/) on Freesound (CC0), a
  recording of a real Toyota 86640-12070 speed chime, the "kin-kon" of the
  AE86; converted to 16-bit WAV. Any other WAV can be chosen in the app
  (*Choose chime WAV*).

## Disclaimer

This is a hobby project, provided as is, without warranty of any kind (see
sections 15 and 16 of the [GPL](LICENSE)). You use it at your own risk: the
authors are not responsible for any loss of data, disk space used, or other
problem it may cause. See *Disk space* above for what the app writes and
deletes.

## License

Overspeed Companion is free software: you can redistribute it and/or modify
it under the terms of the **GNU General Public License**, version 3 or (at
your option) any later version. See [`LICENSE`](LICENSE).

The chime sound (`kinkon-chime-strong.wav`) is CC0 (public domain), see
*Credits*.
