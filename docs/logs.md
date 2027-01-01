# Speed logs and storage

[← README](../README.md) · [Install](install/en.md) · [Using it](guide.md) · [Logs](logs.md) · [Python tools](tools.md)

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
