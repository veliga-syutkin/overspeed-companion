Hi! I'm making **Overspeed Companion**, a small fan tool built on the car feed:
it plays the 80s Japanese "kin-kon" overspeed chime above a set speed, logs
runs, and shows a compact 1980s-style digital dashboard on top of the
first-person view. Thanks a lot for the feeds, they work great.

Could the `car` message get three more read-only fields? The dashboard has the
lamps ready for them:

```js
signals: { left: false, right: false, hazards: false }, // switched on (not the blink phase)
lights: 0,   // 0 off, 1 headlights, 2 high beam
boost: 0.0,  // turbo boost as the HUD's boost gauge shows it, 0..1; absent or null without a turbo
```

- `signals`: the turn signals and hazards as the driver switched them
  (I blink the lamps myself; the blink phase as well would be a bonus).
- `lights`: the headlights' state, the same whichever way the high beam is
  set up in Options, Gameplay.
- `boost`: the turbo gauge's value.

Only the player's own car, like the rest of the feed. Thanks!
