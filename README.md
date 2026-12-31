# Overspeed Companion for U2Revived

Plays the **"kin-kon" overspeed chime** of 1980s Japanese cars — the one
the AE86 Trueno made famous in *Initial D* — while you race in
**U2Revived** ([Underground 2 Revived](https://nfsu2.xyz), the browser
version of Need for Speed Underground 2), and logs your speed for later
analysis.

The game is not modified and its memory is not read: U2Revived publishes an
official, read-only **car feed** for browser extensions, and Overspeed
Companion is a browser add-on built on it (`addon/`, Firefox, Edge and Chrome):
everything runs in the game's tab, nothing else to install. Optional Python
tools (`tools/`) analyse the logs further, and keep the history of your
progress on each course.

The first version was a desktop app (Python, with a small bridge
extension). It is no longer maintained; it stays in the
[`desktop-deprecated`](https://github.com/veliga-syutkin/overspeed-companion/tree/desktop-deprecated)
branch, with the early tools (chime threshold charts, the "Akina" downhill
simulation).

*Overspeed Companion is a fan-made tool, not affiliated with U2Revived,
Electronic Arts or Toyota.*

## Features

- **Exact speed from the game**, every frame: no screen reading, nothing to
  calibrate.
- **Authentic chime behaviour**: separate start/stop thresholds, and a
  "kin-kon" cycle is always played to the end, like the mechanical chime.
- **Only while you drive**: the chime stops in menus, pause, replays,
  cutscenes and Photo Mode.
- **A 1980s-style digital dashboard** to put over the game's dashboard in
  the first-person view, and a settings panel, shown together or
  separately.
- **Speed logging**, automatic for each race (start to finish) or on
  demand (button or hotkey): speed, distance, position, lap, rpm, gear,
  pedals, hits and game state; old logs cleaned up automatically.
- **Analysis**: your runs compared metre by metre, corner by corner, with
  their ghosts racing each other on the map, between your own runs or
  against other players; in the add-on, and in more depth with the Python
  tools (course history and progress).
- **A water cup**, like the tofu delivery's paper cup: drive smoothly
  enough not to spill it. Filled at the start of the races you choose, or
  at any time with its hotkey.
- Hotkeys.
- **In 7 languages**: English, French, Russian, Portuguese (Brazil),
  Japanese, Spanish and Esperanto (the panel and the analysis; the
  dashboard keeps its English labels, like a real one).

## Browser add-on

### Install

Step by step, in your language:
[English](docs/install/en.md) · [Français](docs/install/fr.md) ·
[Русский](docs/install/ru.md) · [Português (Brasil)](docs/install/pt-BR.md) ·
[日本語](docs/install/ja.md) · [Español](docs/install/es.md) ·
[Esperanto](docs/install/eo.md)

| Browser | From a store (it updates itself) |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | [Chrome Web Store](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Opera**, Opera GX | sent to Opera add-ons, awaiting moderation: install it by hand meanwhile |

**By hand, in Brave, Opera, Chrome, Vivaldi or another Chromium browser** (a
couple of minutes, nothing else to install):

1. Download the project:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip),
   and unzip it where it can stay (the browser loads the add-on from there).
2. Open the extensions page: `brave://extensions`, `opera://extensions`,
   `chrome://extensions` or `vivaldi://extensions`.
3. Turn on *Developer mode* (top right) → *Load unpacked* → pick the `addon`
   folder (the one with `manifest.json`). The browser may warn about
   `browser_specific_settings` and `background.scripts`: they are for
   Firefox, ignore them.
4. To update: *Back up…* in the panel first, put the new files in **the same
   folder** (the add-on's settings and logs are tied to it), then the
   add-on's reload button (↻) on the extensions page.

**Firefox, the latest code without the store**: `about:debugging` → *This
Firefox* → *Load Temporary Add-on…* → pick `addon/manifest.json`. It stays
until Firefox is closed.

Then open [nfsu2.xyz](https://nfsu2.xyz) and press Play: the dashboard and
the panel appear over the game.

**Packages, one per browser** (to publish, or to install a clean copy):
`python3 tools/package.py` writes `dist/overspeed-companion-<version>-firefox.zip`
and `…-chrome.zip` from the files git tracks under `addon/`, each with only
its browser's manifest keys.

### Use

- **Dashboard**: drawn over the game; drag it where you want (it follows
  full screen). The small button in its top-right corner shows or hides the
  panel.
- **Panel**: settings, drawn in the page too; drag it by its title bar. The
  add-on's toolbar button shows or hides it. Its settings are in tabs
  (*Chime*, *Dashboard*, *Water cup*, *Logs*, *Hotkeys*, *Extras*): click the open
  tab again to fold them all away; the parts inside a tab fold too
  (remembered). The 🌐 menu at its top picks the language of
  the panel and the analysis page (by default, the browser's).
  - *Chime*: armed or not, start and stop speeds, volume, test, sound (the
    default kin-kon, or any audio file of yours);
  - *Dashboard*: shown or not, size, opacity, night dimming, speed in
    **km/h or mph** (the dashboard, the panel, the chime speeds and the
    analysis page; distances stay in metres), nitrous stock in bottles (1 to 3 decimals) or points, lock, IMPACT lamp mode, **Reset positions** (the
    dashboard and the panel back in their first place, when one is off the
    screen);
  - *Logs*: automatic logging of each race, the **car** (the game's name
    for it by default; type your own, `AE86` for instance), how many of
    your logs to keep, start/stop by hand, **Analyse last run** (your
    latest run against your best one on the same course, in one click),
    the list of
    logs with **Export** (a file the Python tools read, to keep or to send
    to a friend) and delete, a tick box on each log to **export** the
    ticked ones in one zip file or **delete** them together (two clicks;
    the log being written is kept; **Undo** in the note puts the deleted
    logs back for 10 s), **Export all** (every log in one zip
    file, which the Python tools read as it is), and **Import** of other
    players' logs: several log files at once, or a friend's *Export all*
    zip file. Type their name first; a file named `<player>__speed_….log`
    keeps its player's name, and logs already imported are skipped; **Analyse runs…** opens the analysis page (below);
  - *Hotkeys*: click a key, press the new one;
  - *Extras*: optional features, each off until ticked (see
    [The extras](#the-extras) below).
- **Under the tabs**: *Settings per car* (off by default): the chime on or
  off, its speeds, the layout and the car's name are kept for each car and
  put back when you drive it again (a car you have not driven since keeps
  the settings as they are, and makes them its own); **Back up…** saves the
  settings, each car's ODO, the saved ghosts, the speed traps and the drift
  records in one file (`overspeed-settings_<date>.json`), to move them to
  another browser or keep them through a reinstall (the logs have their
  own *Export all*), and **Restore…** puts such a file back; **Default
  settings** (two clicks) puts every setting back to its default (the
  language, the logs, ghosts, ODO and traps stay).
- **After an update** to a new version, NEW on the toolbar button and a
  short list of the news at the top of the panel (*OK* hides it).
- **Hotkeys** (default): Page Up chime on/off, Page Down logging on/off,
  Pause test sound, Delete next view (dashboard → panel → both →
  nothing, to hide everything while you set up the car's look), Scroll
  Lock **mark this moment** (while logging: ▲ MARK on the dashboard, and a
  flag at that place in the analysis, to find a moment to look at again). Ignored
  while you type in a text field (the game's chat, for instance).
- The browser plays sound only after a click or a key press in the page:
  pressing Play is enough. Before that, the OVERSPEED lamp still works.
- Logs are kept in the browser's storage for the add-on (the 20 most recent
  of yours by default, plus the ones you import); export the ones you want
  to keep as files. A log in which the car never reached 20 km/h (menus,
  parked) is deleted when it stops.
- **Analysis page** (*Analyse runs…* in the panel), no Python needed: tick
  one run or more (yours, imported ones, or log files opened from the
  disk) and compare them (the list is a tree, car then map and track, where
  a car's or a track's box ticks all its runs at once; a flat list on demand); **Export the selected logs** downloads the
  ticked ones, one as its log file, several in one zip file (the panel's
  *Export all* format); a single circuit race is enough, its laps are
  compared with each other, and a run alone on its road (a sprint, a free
  run) is shown by itself: map, speed, pedals, steering, slip, corners and
  sectors, without the comparisons. The corners table also cuts the road
  between two corners in stretches (T1, T2…, 200 m at most by default, 100,
  300 or none on the page), named by their shape (straight, curve left 35°):
  the curves taken without slowing down enough to make a corner get a row,
  a time and a gap of their own. The sectors are marked on the map
  (turquoise bars and S1…S8) and in the charts, a click on S1, S2… in the
  sector table zooms on one, and the stretches are named on the map once
  zoomed in. A **Show…** menu at the top of each report picks what is
  drawn (map layers, charts, tables) and remembers it. Beyond the defaults
  it offers: the detailed run's line coloured by the time it loses (red) or
  gains (green) on the best run, metre by metre; each run's braking points
  on the map; a gear chart and the gear at each apex; the regularity of each
  corner over the runs and the fastest run through it; the standing starts
  (0–100, 0–200 km/h, 0–400 m); the **jumps**: on the map a triangle where
  each run landed (green when the landing gave 10 km/h or more, red when it
  cost), and a table of the speed each landing gained, jump by jump and run
  by run (from the log's `LANDING` lines, older logs included). The header also gives an ideal lap from the
  best time of each corner and stretch. The runs are sorted by course, same road and same
  direction, cut to the stretch of road they all cover (when two runs or
  more go the whole way, the runs stopped well short, a crash or a canyon
  run lost on the way, are left out instead, with a note), and each course
  gets an interactive report: the **ghosts** of the runs racing each other
  on the map (zoomed on a stretch, by a drag on a chart or a corner clicked,
  they start it together: who gets through it best; while they race, a box
  in the map's corner gives each one's speed, gear and rpm; tick **3D** to
  see the map tilted and in perspective, with the road's heights, a
  right-drag or Shift-drag turning and tilting it about the point under
  the mouse, the wheel zooming on that point, a drag keeping the point
  grabbed under the mouse), speed, time gap and pedals along the road (hover, drag to
  zoom), your **corners** against the best run (braking point, entry, apex
  and exit speeds, line, time lost: click a run to pick it), and the
  **sector times** with the best sectors put together and the regularity
  of each sector. The same report as `tools/compare_logs.py --html`.
  **PNG** at the top right of the map and of each chart saves its picture
  (with the course's name over it) to share it. **Keys** on the page: Space
  plays or pauses the ghosts, ← → steps one second (with Shift a tenth),
  Home goes back to the start, F shows the whole course. The page
  **remembers** the runs you compared last and compares them again when
  it opens (the ones still stored), with the course you were looking at and
  each course's map view (double-click or F forgets it).
  With logs of 2.0 and later, also the **handbrake** and the **nitrous**
  along the road (coloured by the nitrous's power level), the **wheelspin** (the lamp's rule), the **steering** and the **slip angle** curves, each
  corner's most slip and handbrake use, the game's own lap times, and a
  note for runs leaving the road (orange dots on the map).
  Circuit races are compared **lap by lap**, without lap 1 by default (it
  starts from the grid and loses seconds there; *lap 1 too* keeps it).
- **Your courses and your progress** (on the analysis page): the first
  time your runs are compared on a course, its line is saved under *Your
  courses* as "course 1", "course 2"... (click the name to rename it).
  **Each car has its own courses**, so its own history and records: an
  AE86 and a 240SX on the same road are two courses. Courses saved before
  the cars (1.1) have no car: type it in their car field (that also moves
  a course to another car, merged with its course of the same road). From
  then on it is recognised in every analysis, and your runs on it go into
  its history, once each (each lap of a circuit race): always timed on the same stretch of road, so the
  days compare (runs not covering the whole course are not added; other
  players' logs never are). **History** shows every run session after
  session (a session is a day), your record, each session's best sectors
  put together, and the **regularity** of each sector (how much its time
  varies between your runs). **Export library** / **Import library…**:
  the same format as `tools/courses.json` of the Python tools, to move
  your courses between browsers or to the tools and back (imported
  courses are merged with yours: same car, road and direction, same runs).
  Pick a car first to export only its courses (`courses-<car>.json`, for
  `--courses` of the Python tools) or to import a file into it.

### The dashboard

Drawn like the vacuum fluorescent dashboards of 1980s Japanese cars: green
segments (turquoise for the nitrous), the unlit ones faintly visible.

- **Tachometer** (bar graph): from 0 to the car's maximum rpm, rounded up to
  1000, red from its red line. Both come from the game, so the scale
  changes with the car (0–10 when unknown). **From the torque curve**
  (on by default, *Rev counter from the torque curve*): the game sends the
  car's torque curve (9 points, turbo in), so the bars are **blue under the
  peak torque** (out of the power band), to set your gear ratios by; the
  end of the scale stays green, amber, red. The Track layout's shift
  lights take the same colours for their rpm. The panel shows the peak
  torque and peak power it found (nitrous scales the whole curve, so it
  moves neither). Shown only to you, never written in the logs.
- **THR / BRK**: throttle and brake pedals.
- **Speed** in km/h or mph, in its **overspeed colour while the chime rings**; **gear** (`n`
  neutral, `r` reverse). *Colours* setting: speed (green), overspeed
  (turquoise: the speed while the chime rings and the `OVERSPEED` lamp) and
  gear (amber); every coloured part of the dashboard (speed, overspeed,
  gear, the rev counter's four zones, the nitrous' three levels) can take
  any of the colours: green, amber, red, turquoise or blue.
- **N₂O**: nitrous left, in bottles; the gauge is full at 2 bottles, 0.1
  bottle a square. The game's nitrous pushes harder with more than 1.4
  bottles left (×1.4) and more than 1.7 (×1.7): squares 15 to 17 are
  amber and 18 to 20 red, and the number and the `N₂O` lamp take the
  colour of the level you are at (*Colours* setting, *nitrous* row). The
  number shows 1 decimal by default, up to 3, or the game's points
  (*Nitrous stock* setting: 1.0, 1.00, 1.000 or points, 1 bottle = 1500).
  No gauge when there is no nitrous: a car without it, or a race that gives
  none (the stock stays at 0 from the start).
- **Warning lamps**
  - `OVERSPEED`: dim = chime armed, lit = the chime rings;
  - `N₂O`: nitrous burning;
  - `P-BRAKE`: handbrake;
  - wheelspin (amber, the traction control tell-tale: a car over two skid
    marks): a driven wheel spins faster than the car goes, by 15 % of the
    speed and at least 1.5 m/s. Sliding sideways (a drift) and locked
    wheels don't light it;
  - `IMPACT` (lit 1.5 s, with a red frame), two modes chosen in the panel:
    - *hits*: real hits only, a change of velocity of at least 6 m/s (a
      wall hit at about 80 km/h); scraping along a barrier is ignored.
    - *any contact*: every contact the game registers, scraping included.
      For clean, simulation-style driving: it tells you each time you touch
      a wall. Brushing it lightly may be acceptable, but if you leave paint
      or a bumper on it, the line was not clean.

    In both modes, contacts with the ground are ignored: landings (the car
    was in the air less than 0.5 s before, or coming down faster than
    4 m/s) and bumps (a push 30° or more off the horizontal). Only hits from
    the front, back or sides count.
- Turn signal arrows either side of the speed (both for the hazards),
  blinking in step with the car's own; headlamp tell-tales (green:
  dipped beam, blue: high beam); turbo `BOOST` gauge (dark without a
  turbo). They need a U2Revived from December 2026 or later.
- `● REC` while logging; *NO GAME FEED* / *NO CAR* when the game sends
  nothing to show.
- At night the lit segments dim by *Night dim*, like a real dashboard with
  the headlights on: the game's own night sky, or the sun below the horizon
  with the Daytime mod (read from the game's view feed).
- **Track layout** (*Layout* setting), for races: shift lights, lap,
  position, last and best laps, the lap clock, the gaps to the cars around,
  and the **DELTA** to your best lap on this track with this car (green
  ahead, red behind), smoothed so the hundredths stay readable. Under it,
  **PRED**: the lap time you are heading for (best lap + delta). Across the
  dash, **20 mini-sectors** fill in as you drive: purple for a record of
  that mini-sector (valid laps, kept between sessions), green when faster
  than your best lap there, amber when slower.

### The minimap and the ghost

In races, a small window shows the track from above (north up), your car
(green arrow) and the **ghost** of your best lap on this track with this
car (purple dot), where it was at the same lap time. Under it, the gap to
the ghost along the track in metres and in seconds (+ amber when behind,
− green when ahead). The track's shape is learnt while you drive: the
first lap draws it, the ghost appears from the next one (or the next race
there). Only the feed's position and race progress are used; nothing is
drawn inside the game itself. *Minimap with the ghost (races)* in the
Dashboard tab turns it off; it follows the dashboard's size, opacity and
lock, and can be dragged anywhere.

*Saved ghosts* (Dashboard tab) lists your best lap on each track with each
car, the one the DELTA, the mini-sectors and the ghost race against. Forget
one (×, then again to confirm), for instance a lap with a shortcut the game
did not catch, and the next clean lap there takes its place.

### The extras

In the panel's *Extras* tab, each off until you tick it:

- **Drift gauge**: a small window (it follows the dashboard's size,
  opacity and lock; drag it where you want) with the slip angle (how far
  the car's travel is from where it points) and a bar up to 60°, and the
  score of the drift chain. Sliding 12° or more at 40 km/h or more, wheels
  on the ground, scores the angle times the speed over 50 each second (30°
  at 100 km/h: 60 points a second); the chain holds through 1.2 s of grip
  (a switch from one side to the other), and a hit on a wall or a car loses
  it (LOST). A chain of 0.8 s or more is banked: +score in green, purple
  for a record; the best chain is kept per car. In the log: `DRIFT
  score=… peak=…deg time=…s`. It reads the car's movement only.
- **Speed traps**: drive to a place and press *Place a trap here* (or the
  trap hotkey, none by default): from then on each pass within 20 m of it
  (and within 8 m in height, so not from a bridge over it) is measured at
  the point closest to it, shown in a banner over the game with the trap's
  record, and the 5 best passes are kept with their car. The list in the
  tab gives each trap's map, record and number of passes (hover for the 5
  best); click a name to rename it, × twice to delete it. In the log:
  `TRAP <n> kmh=…` (` record` when it is one).
- **Best lap jingle**: a short jingle (made on the spot, at the chime's
  volume) and a banner when a lap, or a sprint, beats your best one on
  this track with this car (not the first one kept).
- **Shift beep**: a short beep once per gear when the revs reach the shift
  point: the peak power from the car's torque curve (the panel gives it),
  the red line, or a rev you type; again after the revs fall 400 rpm under
  it or in the next gear. It hears the engine's revs, not your keys.

### The water cup

A paper cup of water in its own little window (drag it where you want; it
follows the dashboard's size, or has its own when "same as the
dashboard's" is unticked in its tab; it follows the dashboard's opacity
and lock, and hides with the
*nothing* view). Drive smoothly enough not to spill it.

- **When**: filled at the start of each race of the kinds ticked in the
  *Water cup* tab (all but drag by default; the canyon race too, which the
  game runs in free roam and tells by its canyon mode), and kept until that race's
  finish, however long, resets included. At any other time (free roam), its
  hotkey or *Cup on/off* starts a cup, and the same key ends it. The cup
  only moves while you drive: not on the grid's countdown, in a pause or a
  menu.
- **What spills it**: the water sloshes like a real cup's (the first slosh
  mode of a cylinder, about 3.6 Hz, lightly damped), so a sudden change of
  direction, a stab of the brakes or a flick done roughly makes it
  overshoot; a steady corner, however fast, does not. Contacts (the game's
  own impact events) throw it, by how hard they are. Jumps and crests
  are forgiven: the cup holds still while the wheels carry nothing (the
  car's acceleration below -10 m/s² up: the game's downforce keeps pulling
  the car down at speed even in the air, and the grip drops to nothing) and
  200 ms more once they touch down again (the game's acceleration bursts
  for a few frames then); a landing never splashes it. A wall or a car hit
  coming off a jump still counts. In a slide (the car sliding 6° or more
  off where it points for 0.3 s, and half a second after) the water is 1.4
  times more sensitive, so the way a slide ends shows: caught cleanly, it
  rarely spills (3 % on replayed logs); sliding again the same way or thrown
  the other way by an overcorrection, it does far more often (14 and 23 %).
  The water turns orange when it
  brushes the rim (a warning, free), red when it really goes over. The game's grip is an arcade one (2 to 5 g in fast corners), so the
  cup is scaled to it, and the one or two-frame spikes of the game's
  acceleration (a bump, the physics engine) are filtered out.
- **Score**: the water left, in % (`CLEAN` while nothing has spilled; a
  spill counts from 0.5 ml), the spills and the ml lost.
- **Settings**: the gap between the water and the rim (2 to 30 mm, 8 by
  default: less is harder), **Bunta mode** (one spill ends the run).
- **In the log**: `CUP START`, `CUP SPILL ml=… left=…%` (where it went
  over), `CUP END left=…% spilled=…ml spills=…`.
- **In the run analysis**: the water left along the road for each run
  (a chart under the time gap, its spills as dots), the % left at the end
  next to each run's time, and on the map the spills (blue drops) and the
  contacts with walls and cars (red rings, bigger when harder).
- Its hotkey is not set by default: every free key is already taken; give
  it one in the *Hotkeys* tab, for instance *Pause*: a key already used by
  another action moves over, and that action is left without one (the test
  sound keeps its button in the panel).

## Speed logs

The add-on keeps its logs in the browser's storage; **Export** in the panel
saves one as a file (`speed_YYYY-MM-DD_HH-MM-SS_<race kind>.log`, with
`circuit`, `sprint`, `drift`...; another player's log is exported as
`<player>__speed_….log`). With *Log each race* (on by default), logging
starts by itself when a race starts and stops when it is over or left (the
canyon race included, from its grid to its finish: `_canyon.log`); not
for the Dyno Shop's run. If logging is already on, it is left alone.

Tab-separated, one line per sample, the columns named in the header:

```
# overspeed_companion speed log (source: U2Revived game feed)
# addon: 2.1.1
# settings: activate_kmh=216 deactivate_kmh=212
# time	kmh	event	distance_m	x	y	z	race	lap	lap_time	rpm	gear	throttle	brake	state	handbrake	steer	nitrous	nitrous_on	slip_deg	accel_long	accel_lat	wheelspin	lock	position	wet	accel_up	roll_rate	pitch_rate	yaw_rate
# car: AE86
# car_key: 2654435769
# place: map=bayview track=4000
2026-11-30 13:26:33.598	218.6		219.0	219.00	2.00	3.00	circuit	1	51.204	7012	4	1.00	0.00	world,driving,race	0.00	-0.12	1.400	0	2.1	3.4	-6.2	0.3	0.0	1	0.00
2026-11-30 13:26:33.614	219.8	ALARM ON
```

- `# addon:` the add-on's version that wrote the log: it goes up by 0.0.1
  with each commit, so it names the code exactly (logs before 2.1 have none).
- `# car:` the car, written once the game reports it (the name typed in the
  panel, or the game's); older logs have none.
- `# car_key:` the game's number for this car of yours (two cars of one
  model, tuned differently, have two numbers).
- `# car_info:` (3.1.2 on, only with "Write the car's tuning in my logs"
  ticked) the car's sheet from the game's `car-info` feed,
  as one line of JSON (mass, torque curve, gear ratios, final drive, top
  speed, dyno sliders, upgrades): what tells two cars apart when they drive
  alike. Written once the car is known, and again if the sheet changes
  during the log (a garage visit).
- `# place:` (3.0.1 on) the game's map and track number where the log
  begins, and `canyon` when its canyon mode is on.
- `kmh`: game speed; `distance_m`: metres driven; `x y z`: car position in
  the world (metres, z up); `race`: event kind (`none`, `circuit`,
  `sprint`..., `canyon` during a canyon race from 3.0.2 on), `lap` and `lap_time`; `state`: the game's state flags, plus `airborne`
  when no wheel touches the ground and `offroad` when two wheels or more are
  on grass, dirt, gravel or water.
- Since 2.0: `handbrake` (0..1); `steer`, the steering asked for (−1 full
  left to 1 full right); `nitrous` (bottles left; the game's feed sometimes reads about 752 bottles too many while the nitrous burns, the add-on puts it right from 2.1.2 on, and the analysis does the same for older logs) and `nitrous_on`; `slip_deg`, the slip angle
  (how far the car travels sideways from where it points, positive sliding
  to the left); `accel_long` and `accel_lat`, m/s² in the car's axes
  (forward, left); `wheelspin`, the driven wheel spinning most (its tyre's speed over the
  ground's, along the wheel: sliding sideways is not in it) and `lock`, the
  wheel locked most, m/s (logs before 2.1: the mean of the rear wheels and
  of the front wheels); `position` in the race; `wet`, the
  road's wetness (0 dry to 1; the game keeps the same grip wet or dry, for
  now). From 2.1.4: `accel_up`, m/s² upward in the car's axes (about −10 while
  falling, a spike on landing), and `roll_rate`, `pitch_rate`, `yaw_rate`,
  rad/s (positive yaw: turning left). Older logs do not have them: the tools read
  the columns by name, so both work.
- Events: `LAP <n> <s> best=<s>` (the game's own time of each lap, line to
  line), `LANDING air=<s> down=<m/s>` (a jump: time in the air, speed down),
  `MARK <n>` (the mark hotkey), `DRIFT score=… peak=…deg time=…s` and `TRAP <n> kmh=…` (the extras, when ticked), `RESET nitrous=<bottles> x<level>` (the car put back on the road, by the reset key or the game), `NITROUS nitrous=<bottles> x<level>` (a nitrous shot set burning; the level, 1.0, 1.4 or 1.7, is the game's power by the bottles left), `NITROUS GAIN +<bottles> (<points> pts) nitrous=… x…` (each award of nitrous the game pays in points, such as +234 for a drift or +500 for near misses: 1 bottle = 1500 points; not a reset's refill), `IMPACT dv=… dir=x,y,z` (every contact the game registers, whatever the lamp mode: change of velocity in m/s, direction of the push in the car's axes, x forward, y left, z up; `with=wall`, `with=car` or `with=other` (a post or the ground): what the game says was hit, from 3.0.1 on; `(landing)` or `(bump)` when it is ignored by the lamp, never for a wall or a car), `PLACE map=… track=… area=…` (the map or track changed), `CANYON ON name=… role=…`, `CANYON ROLE <lead|chase> score=… gap=…m` (a duel's runs swap roles) and `CANYON OFF progress=…` (the game's canyon mode), `ALARM ON`, `ALARM OFF` (stop requested), `CHIME END` (cycle
  finished), `ALARM KEPT` (stop cancelled).
- Launch bug events (3.2.0 on): in some online races, a client's car covers
  about 1.21 times the ground its own speed gives for the first ~25 s, while
  the race clock keeps to real time; the clock then steps back a little, and
  the ground gained stays won. The add-on measures, over a sliding second,
  the distance between positions against speed × real time (ratio), and
  writes `LAUNCH_BUG start t=+<s> ratio=… accel=… clock=…` once the ratio
  holds at 1.10 or more for 2 s (t: since the green light; accel: the speed's
  change against `accel_long`'s; clock: the race clock against real time),
  `CLOCK_RESYNC jump=<s> t=+<s>` (the race clock stepping back more than
  0.05 s, or ahead of real time by more than 0.1 s), `LAUNCH_BUG end t=+<s>
  dur=<s> gain=<s> ratio=…` (back under 1.05 for 2 s; gain: the time of
  physics won) and, at the end of each race, `LAUNCH_SUMMARY start=<normal|bugged>
  … base=<ratio>` (base: the ratio outside the bug, 1.000 for a game at 60
  frames a second). Jumps of position (a reset, the menu), pauses, cut scenes,
  autopilot and slow speeds are left out. A banner over the game says it too,
  unless "Warn me of the launch bug" is unticked, and the dashboards show it:
  an amber stopwatch tell-tale while it goes on, and a LAUNCH field (luxe and
  track) with the ratio, then the time the car was put ahead (−4.8s, with a
  minus like the track delta's) until the next race.
- With "Write the car's tuning in my logs" ticked (off by default), a
  `# car_info:` line (see above) is written; unticked, nothing of the car's
  tuning goes in the log.

The logs hold no account or profile data: times, speeds, positions, pedals
and game state only.

## Storage space

A log takes about **3.5 KB per second** of play recorded (20 lines per
second by default, about 180 bytes each), i.e. about **13 MB per hour**
(30 lines per second: 19 MB, 60: 38 MB; set in the panel). Nothing is
written while logging is off or while the game sends nothing.

- Only your 20 most recent logs are kept (set in the panel, 5 to 500);
  older ones are **deleted** when a new log starts. Export the runs you
  want to keep.
- Automatic race logs stop at the finish (a 3-minute race: about 400 KB).
- Not limited: a log started by hand and never stopped keeps growing as
  long as you play; imported logs are kept until you delete them; the
  charts and pages the Python tools write are never cleaned up.

## Python tools (`tools/`)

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

## Limitations

- Needs U2Revived's car feed: other games are not supported.
- The browser plays sound only after a click or a key press in the page.

## Credits

- Car data: U2Revived's "view and car feeds" for browser extensions.
- Water cup: its slosh model is ported from tndkn1's
  [Water Cup](https://github.com/tndkn1/water_in_cup) for Assetto Corsa
  (MIT License, Copyright (c) 2026 tndkn1).
- Chime sound: [*Chime-Strong*](https://freesound.org/people/drooler/sounds/660862/)
  by [drooler](https://freesound.org/people/drooler/) on Freesound (CC0), a
  recording of a real Toyota 86640-12070 speed chime, the "kin-kon" of the
  AE86; converted to 16-bit WAV. Any other audio file can be chosen in the
  panel (*Choose…*).

## Disclaimer

This is a hobby project, provided as is, without warranty of any kind (see
sections 15 and 16 of the [GPL](LICENSE)). You use it at your own risk: the
authors are not responsible for any loss of data, disk space used, or other
problem it may cause. See *Storage space* above for what the add-on keeps
and deletes.

## License

Overspeed Companion is free software: you can redistribute it and/or modify
it under the terms of the **GNU General Public License**, version 3 or (at
your option) any later version. See [`LICENSE`](LICENSE).

The chime sound (`addon/sounds/kinkon-chime-strong.wav`) is CC0 (public domain), see
*Credits*.
