# Overspeed Companion for U2Revived

The **"kin-kon" overspeed chime** of 1980s Japanese cars (the AE86's, from
*Initial D*), a retro digital dashboard, a water cup and a race logger with
analysis, for **U2Revived** ([nfsu2.xyz](https://nfsu2.xyz), Need for Speed
Underground 2 in the browser).

![The dashboard and the water cup](docs/images/dashboard.png)

## Install

| Browser | Get it (it updates itself) |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Chrome**, Brave, Vivaldi | [Chrome Web Store](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Opera**, Opera GX | sent to Opera add-ons, awaiting moderation; meanwhile: [install it by hand](docs/install/en.md#by-hand-in-brave-opera-chrome-or-another-chromium-browser), a couple of minutes |

Then open [nfsu2.xyz](https://nfsu2.xyz) and press Play: the dashboard and
the settings panel appear over the game.

Step-by-step guide, by hand install included:
[English](docs/install/en.md) · [Français](docs/install/fr.md) ·
[Русский](docs/install/ru.md) · [Português (Brasil)](docs/install/pt-BR.md) ·
[日本語](docs/install/ja.md) · [Español](docs/install/es.md) ·
[Esperanto](docs/install/eo.md)

## What it does

- **The chime**, with separate start and stop speeds, each "kin-kon" played
  to its end like the mechanical one, silent in menus, pauses and replays.
  Your own sound if you like.
- **A 1980s-style dashboard** (vacuum fluorescent look): tachometer coloured
  by the car's torque curve, pedals, nitrous, warning lamps, turn signals.
  A **Track layout** for races: shift lights, lap times, live **DELTA** to
  your best lap and mini-sectors, with a **minimap and the ghost** of that
  lap.
- **A water cup**, like the tofu delivery's: drive smoothly or spill it.
- **Race logs**, automatic for each race, and an **analysis page**: your
  runs compared metre by metre and corner by corner, their ghosts racing on
  a map (in 3D too), sector times, your progress on each course; your
  friends' logs against yours; a **fly-over video** of the course for your
  videos' intros.
- **Extras**, off until ticked: drift gauge, speed traps, best lap jingle,
  shift beep.
- Settings per car, backup and restore, hotkeys; in 7 languages (English,
  French, Russian, Portuguese, Japanese, Spanish, Esperanto).

## Safe and private

The game is not modified and its memory is not read: U2Revived publishes an
official, read-only **car feed** for browser extensions, and the add-on uses
that alone. It reacts to the car's movement, never to your keys. Everything
stays in your browser: no account, no server, nothing sent anywhere; the
logs hold times, speeds, positions and game state only.

## Documentation

- [Using it](docs/guide.md): the panel, the analysis page and your courses,
  the fly-over video, the dashboard, the minimap and ghost, the extras, the
  water cup.
- [Speed logs and storage](docs/logs.md): the log format and what is kept.
- [Python tools](docs/tools.md): deeper analysis and course history from
  exported logs, the choice of the chime threshold, packaging the add-on.

The first version was a desktop app, no longer maintained, in the
[`desktop-deprecated`](https://github.com/veliga-syutkin/overspeed-companion/tree/desktop-deprecated)
branch.

## Credits

- Car data: U2Revived's "view and car feeds" for browser extensions.
- Water cup: its slosh model is ported from tndkn1's
  [Water Cup](https://github.com/tndkn1/water_in_cup) for Assetto Corsa
  (MIT License, Copyright (c) 2026 tndkn1).
- Chime sound: [*Chime-Strong*](https://freesound.org/people/drooler/sounds/660862/)
  by [drooler](https://freesound.org/people/drooler/) on Freesound (CC0), a
  recording of a real Toyota 86640-12070 speed chime, the "kin-kon" of the
  AE86; converted to 16-bit WAV.

*Overspeed Companion is a fan-made tool, not affiliated with U2Revived,
Electronic Arts or Toyota.*

## License

Free software under the **GNU General Public License**, version 3 or (at
your option) any later version: see [`LICENSE`](LICENSE). It is a hobby
project, provided as is, without warranty of any kind (sections 15 and 16 of
the GPL); see [Storage space](docs/logs.md#storage-space) for what the
add-on keeps and deletes. The chime sound
(`addon/sounds/kinkon-chime-strong.wav`) is CC0 (public domain).
