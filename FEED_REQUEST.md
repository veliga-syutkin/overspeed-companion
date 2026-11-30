Hi! I'm making **Overspeed Companion**, a fan-made browser add-on (Firefox and
Chrome) built entirely on your car and view feeds: it plays the 80s Japanese
"kin-kon" overspeed chime above a set speed, draws a 1980s-style digital
dashboard over the game (to put on the car's own dashboard in the
first-person view), and logs races so players can compare their laps and
lines. Open source (GPL): https://github.com/veliga-syutkin/overspeed-companion

It only uses the two documented feeds, nothing else on the page. Thanks a lot
for them: they made all of this possible.

Could the `car` message get three more read-only fields? The dashboard
already has the lamps for them, unlit until the feed sends them:

```js
signals: { left: false, right: false, hazards: false }, // switched on (not the blink phase)
lights: 0,   // 0 off, 1 headlights, 2 high beam
boost: 0.0,  // turbo boost as the HUD's boost gauge shows it, 0..1; absent or null without a turbo
```

- `signals`: the turn signals and hazards as the driver switched them
  (the add-on blinks the lamps itself; the blink phase as well would be a
  bonus).
- `lights`: the headlights' state, the same whichever way the high beam is
  set up in Options, Gameplay.
- `boost`: the turbo gauge's value.

Only the player's own car, like the rest of the feed. Thanks!
