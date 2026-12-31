# Installing Overspeed Companion

**English** · [Français](fr.md) · [Русский](ru.md) · [Português (Brasil)](pt-BR.md) · [日本語](ja.md) · [Español](es.md) · [Esperanto](eo.md)

Overspeed Companion is a browser add-on for [U2Revived](https://nfsu2.xyz)
(Underground 2 Revived). It runs in the game's tab, nothing else to install.

## From a store (recommended: it updates itself)

| Browser | Where |
|---|---|
| **Firefox** | [addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/) |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/overspeed-companion-for-u/ffaahfoioejgabmolpcmamlihcijjpba) |
| **Chrome, Brave** | [Chrome Web Store](https://chromewebstore.google.com/detail/overspeed-companion-for-u/ioknjblbbecifipiceobcjnigdbkaicn) |
| **Opera** (and Opera GX) | Sent to Opera add-ons, awaiting moderation. Until it is published, install it by hand (below). |

Brave installs its extensions from the Chrome Web Store: the same link
installs it in Brave with one click.

## By hand, in Brave, Opera, Chrome or another Chromium browser

A couple of minutes, nothing else to install.

1. **Download** the project:
   [overspeed-companion-main.zip](https://github.com/veliga-syutkin/overspeed-companion/archive/refs/heads/main.zip),
   and unzip it where it can stay (not in a temporary folder): the browser
   loads the add-on from that folder every time it starts.
2. **Open the extensions page**, by typing its address in the address bar:

   | Browser | Address |
   |---|---|
   | Brave | `brave://extensions` |
   | Opera, Opera GX | `opera://extensions` |
   | Chrome | `chrome://extensions` |
   | Vivaldi | `vivaldi://extensions` |

3. Turn on **Developer mode** (a switch at the top right of the page).
4. Click **Load unpacked** and pick the **`addon`** folder inside the unzipped
   folder (`overspeed-companion-main/addon`, the one with `manifest.json` in it).
5. The add-on appears in the list. The browser may warn about
   `browser_specific_settings` and `background.scripts`: those keys are for
   Firefox, ignore them.
6. Optional: pin its button to the toolbar (the puzzle piece icon → the pin),
   it shows or hides the settings panel.

### Updating an add-on installed by hand

It does not update itself.

1. Before updating, the panel's **Back up…** button saves your settings, ODO,
   ghosts and speed traps in one file (the logs have their own *Export all*).
2. Download the zip again and put the new files **in the same folder**,
   replacing the old ones. The browser ties the add-on's data (settings and
   logs) to that folder: in a different folder, it starts from scratch
   (*Restore…* puts the backup back).
3. On the extensions page, click the add-on's reload button (↻), then reload
   the game's tab.

## Firefox without the store

To try the latest code: open `about:debugging` → *This Firefox* → *Load
Temporary Add-on…* → pick `addon/manifest.json` in the unzipped folder. It
stays until Firefox is closed; for everyday use, take it from
[addons.mozilla.org](https://addons.mozilla.org/addon/overspeed-companion-u2revived/).

## Then

Open [nfsu2.xyz](https://nfsu2.xyz) and press Play: the dashboard and the
panel appear over the game. The browser plays sound only after a click or a
key press in the page, so the chime is heard once you have touched the game.

Everything else (settings, logs, analysis) is described in the
[README](../../README.md).
