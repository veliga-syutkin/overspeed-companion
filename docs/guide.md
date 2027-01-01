# Using Overspeed Companion

[← README](../README.md) · [Install](install/en.md) · [Using it](guide.md) · [Logs](logs.md) · [Python tools](tools.md)

## The panel and the analysis page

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

## The fly-over video

**🎬 Video**, under the analysis page's map, opens a workshop that makes a
short video of the course, for a video's intro: the camera flies over the
whole course while its road draws itself, dives to the start and chases the
best run's ghost along the road (at its real speed, or sped up to fit 15, 30
or 60 s), then rises over the course again. *The drawing only* is just
the pencil: the road draws itself under the title at the best run's pace,
as long as the seconds typed (5 s at first; the pencil's speed against the
run is shown beside), and the video stops a second later, without fading
out, to cut straight into yours.

- **Looks**: *Retro glow* (the dashboard's green and turquoise, a grid, scan
  lines), *Clean map* (the analysis page's colours, the road's shadow on the
  ground) or *Night touge* (white road edges, a dashed yellow middle line,
  speed lines).
- **What is shown**, each ticked or not: the fly-over, the best run (its
  ghost, with the speed, the run's clock, each sector's time as it ends and
  the next corner), the title card (the course's length, height difference,
  sectors, corners and best time; the title and the line under it can be
  typed), the sectors and corners standing over the road.
- **Make the video** draws it frame by frame at the size (720p to 4K) and
  rate (30 or 60 fps) picked, so it plays smoothly however slow the
  drawing, and saves a `.webm` file (VP9). Most editors read it; for an MP4:
  `ffmpeg -i video.webm -c:v libx264 -crf 16 video.mp4`. Browsers without
  WebCodecs record the preview as it plays instead.

Only the report's own data is used (the best run's positions, heights,
times and speeds); nothing is sent anywhere.

## The dashboard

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

## The minimap and the ghost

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

## The extras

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

## The water cup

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
