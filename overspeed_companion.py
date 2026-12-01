
import argparse
import asyncio
import glob
import io
import json
import os
import re
import sys
import ctypes
import wave
import struct
import subprocess
import threading
import queue
import time
import math
from datetime import datetime
from collections import deque

# Fix Windows DPI scaling (125%, 150%, etc.)
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    try:
        ctypes.windll.user32.SetProcessDPIAware()
    except Exception:
        pass

IS_WINDOWS = sys.platform.startswith("win")

# Linux: KDE shows XEmbed tray icons through xembedsniproxy.
if not IS_WINDOWS:
    os.environ.setdefault("PYSTRAY_BACKEND", "xorg")

import tkinter as tk
from tkinter import ttk, messagebox, filedialog
from PIL import Image
import pygame
import pystray

if IS_WINDOWS:
    import keyboard
else:
    # The `keyboard` module needs root on Linux; pynput works on X11.
    from pynput import keyboard as pynput_keyboard


# ============================================================
# CONFIGURATION
# ============================================================

APP_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(APP_DIR, "config.json")
LOG_DIR = os.path.join(APP_DIR, "logs")
LOG_HEADER = ("# time\tkmh\tevent\tdistance_m\tx\ty\tz\trace\tlap\tlap_time"
              "\trpm\tgear\tthrottle\tbrake\tstate\n")
# The browser extension's fixed ID (from the "key" in extension/manifest.json):
# the feed server only accepts connections from it.
FEED_ORIGIN = "chrome-extension://lfjegkbdjiblkmdoppcoicfdabaedbjm"
MONO_FONT = "Consolas" if IS_WINDOWS else "DejaVu Sans Mono"

DEFAULTS = {
    "activate_kmh": 216,
    "deactivate_kmh": 212,
    "volume": 0.65,
    # "Chime-Strong" by drooler (Freesound, CC0): a real Toyota 86640-12070
    # speed chime, the one in the AE86.
    "sound_file": "kinkon-chime-strong.wav",
    # Speed logging: one file per logging session in logs/, only the most
    # recent `log_keep` files are kept.
    "log_keep": 20,
    # Log lines per second at most (the game sends up to one per frame).
    "log_hz": 20,
    # Live chart (extended view): seconds of history shown.
    "chart_seconds": 60,
    # Compact view: position on screen [x, y] (null = top-left corner) and
    # size in percent.
    "overlay_pos": None,
    "dash_scale": 100,
    "overlay_opacity": 95,          # percent
    "overlay_locked": False,        # no dragging by mistake while playing
    # Night: the dashboard's lit segments dim by this much (percent), like
    # a real dashboard with the headlights on. Night = the game's own night
    # sky, or the sun below the horizon with the Daytime mod. 0 = off.
    "night_dim": 30,
    # Decimals shown on the nitrous stock (bottles left): 1 to 3.
    "nos_decimals": 1,
    # View shown at start when --view is not given (the last one used).
    "view": "normal",
    # Start logging by itself at the start of each race, stop at its end.
    "auto_log_races": True,
    # Compact view IMPACT lamp.
    # IMPACT, "normal" mode: a hit changes the car's velocity by at least
    # this (m/s). "sensitive" mode: every contact the game counts, scraping
    # along a barrier included.
    "impact_mode": "normal",
    "impact_threshold_mps": 6.0,
    # Ignore contacts with the ground: landings (after a jump, or coming
    # down fast) and bumps (push 30 degrees or more off the horizontal).
    # Only hits from the front, back or sides (walls, cars) light the lamp.
    "impact_ignore_bumps": True,
    # Game feed (browser extension in extension/): local port it connects to.
    "feed_port": 47086,
    # Global hotkeys (change them in the app: "Hotkeys..."). The game sees
    # every key too, even with Shift/Ctrl/Alt, so the defaults are keys that
    # neither the game, its site nor Chrome use.
    "hotkeys": {"chime": "page_up", "logging": "page_down", "test": "pause", "view": "delete"}
}

HOTKEY_ACTIONS = {"chime": "Chime on/off", "logging": "Logging on/off", "test": "Test sound",
                  "view": "Next view (compact, normal, extended)"}

# Keys taken by U2Revived (the game's own controls, the site's F6-F10/F12) or
# by Chrome (F5, F11), or that type something: refused as hotkeys.
RESERVED_KEYS = {f"f{n}" for n in range(1, 13)} | {
    "esc", "tab", "enter", "space", "backspace", "home", "end", "insert",
    "up", "down", "left", "right", "caps_lock", "num_lock", "print_screen", "menu",
}
FREE_KEYS_HINT = "Free keys: Page Up, Page Down, Pause, Delete, Scroll Lock."

# Tk key names -> the names used here (pynput's).
TK_KEY_NAMES = {
    "prior": "page_up", "next": "page_down", "scroll_lock": "scroll_lock",
    "escape": "esc", "return": "enter", "kp_enter": "enter", "caps_lock": "caps_lock",
    "num_lock": "num_lock", "print": "print_screen", "app": "menu",
}


def hotkey_label(combo):
    """"page_up" -> "Page Up", "ctrl+f13" -> "Ctrl+F13"."""
    def label(part):
        if len(part) == 1 or (part[0] == "f" and part[1:].isdigit()):
            return part.upper()
        return part.replace("_", " ").title()
    return "+".join(label(part) for part in combo.split("+"))


def pynput_hotkey(combo):
    """"ctrl+page_up" -> "<ctrl>+<page_up>" (pynput; single characters stay bare)."""
    return "+".join(part if len(part) == 1 else f"<{part}>" for part in combo.lower().split("+"))


def windows_hotkey(combo):
    """"ctrl+page_up" -> "ctrl+page up" (the `keyboard` module's names)."""
    return combo.replace("_", " ")


def hotkey_from_tk(event):
    """The hotkey for a Tk key press, or None for a modifier alone."""
    name = event.keysym.lower()
    if name.startswith(("shift", "control", "alt", "meta", "super", "iso_level")):
        return None
    name = TK_KEY_NAMES.get(name, name)
    mods = [m for m, bit in (("ctrl", 0x4), ("alt", 0x8), ("shift", 0x1)) if event.state & bit]
    return "+".join(mods + [name])


class AnalysisDialog:
    """Runs the analysis tools (map_log.py, compare_logs.py) on the logs,
    with their options, in a separate process: the chart opens in its own
    window or is saved as a PNG, and the app keeps running."""

    BG, FIELD, FG = "#17171d", "#2b2b36", "#eeeef5"

    def __init__(self, app):
        self.app = app
        self.proc = None
        self.win = tk.Toplevel(app.root)
        self.win.title("Analyse runs")
        self.win.configure(bg=self.BG)
        frame = ttk.Frame(self.win, padding=14)
        frame.pack(fill="both", expand=True)

        ttk.Label(frame, text="Runs (Ctrl/Shift-click to pick several; runs where the car did not move are not listed):",
                  wraplength=520).pack(anchor="w")
        box = ttk.Frame(frame)
        box.pack(fill="both", expand=True, pady=(4, 8))
        self.listbox = tk.Listbox(box, selectmode="extended", height=11, width=64, activestyle="none",
                                  bg=self.FIELD, fg=self.FG, selectbackground="#40345f",
                                  selectforeground=self.FG, highlightthickness=0, font=(MONO_FONT, 9))
        scroll = ttk.Scrollbar(box, orient="vertical", command=self.listbox.yview)
        self.listbox.config(yscrollcommand=scroll.set)
        self.listbox.pack(side="left", fill="both", expand=True)
        scroll.pack(side="right", fill="y")

        row = ttk.Frame(frame)
        row.pack(fill="x", pady=2)
        ttk.Label(row, text="Tool").pack(side="left")
        self.tool = tk.StringVar(value="map")
        for value, label in (("map", "Map of a run"), ("compare", "Compare runs or laps")):
            ttk.Radiobutton(row, text=label, value=value, variable=self.tool,
                            command=self.show_options).pack(side="left", padx=(10, 0))

        row = ttk.Frame(frame)
        row.pack(fill="x", pady=2)
        ttk.Label(row, text="Laps").pack(side="left")
        self.laps = tk.StringVar()
        ttk.Entry(row, textvariable=self.laps, width=10).pack(side="left", padx=(10, 6))
        ttk.Label(row, text="empty: whole run (one run + Compare: all its laps); 2: lap 2; 1 3: laps 1 and 3"
                  ).pack(side="left")

        self.map_options = ttk.Frame(frame)
        self.speed = tk.BooleanVar(value=True)
        self.chime = tk.BooleanVar(value=True)
        self.hits = tk.BooleanVar(value=True)
        for var, label in ((self.speed, "Speed colours"), (self.chime, "Chime periods"), (self.hits, "Hits")):
            ttk.Checkbutton(self.map_options, text=label, variable=var).pack(side="left", padx=(0, 12))

        self.compare_options = ttk.Frame(frame)
        ttk.Label(self.compare_options, text="Align by").pack(side="left")
        self.align = tk.StringVar(value="distance")
        for value, label in (("distance", "Distance"), ("time", "Time")):
            ttk.Radiobutton(self.compare_options, text=label, value=value,
                            variable=self.align).pack(side="left", padx=(8, 0))
        self.gain_map = tk.BooleanVar(value=True)
        ttk.Checkbutton(self.compare_options, text="Map of time gained/lost",
                        variable=self.gain_map).pack(side="left", padx=(16, 0))
        self.options_slot = ttk.Frame(frame)
        self.options_slot.pack(fill="x", pady=4)

        row = ttk.Frame(frame)
        row.pack(fill="x", pady=(8, 0))
        ttk.Button(row, text="Open", command=lambda: self.run(save=False)).pack(side="left")
        ttk.Button(row, text="Save PNG…", command=lambda: self.run(save=True)).pack(side="left", padx=(8, 0))
        ttk.Button(row, text="Import player…", command=self.import_log).pack(side="left", padx=(8, 0))
        ttk.Button(row, text="Logs folder", command=self.open_folder).pack(side="left", padx=(8, 0))
        ttk.Button(row, text="Close", command=self.win.destroy).pack(side="right")
        self.status = ttk.Label(frame, text="", wraplength=520)
        self.status.pack(anchor="w", pady=(8, 0))

        self.paths = []
        self.fill()
        self.show_options()

    # -- the list of logs -------------------------------------------------
    @staticmethod
    def describe(path):
        """One line about a log: date, race kind, laps, duration, distance."""
        from compare_logs import read_table
        _, rows, _, _ = read_table(path)
        moving = [r for r in rows if r["kmh"] >= 20]
        if not moving:
            return None                     # the car never moved: nothing to analyse
        if "distance_m" in rows[0] and rows[-1]["distance_m"] - rows[0]["distance_m"] < 50:
            return None                     # standing still (Dyno Shop, a test...)
        name = os.path.basename(path)
        stamp = datetime.fromtimestamp(rows[0]["t"]).strftime("%d/%m %H:%M")
        m = re.search(r"_\d\d-\d\d-\d\d_([a-z]+)\.log$", name)
        kind = m.group(1) if m else ("old OCR log" if os.sep + "ocr" + os.sep in path else "free run")
        player = name.split("__", 1)[0] if "__" in name else "Me"
        laps = sorted({int(r["lap"]) for r in rows if r.get("lap")})
        seconds = rows[-1]["t"] - rows[0]["t"]
        text = f"{player[:10]:<10} {stamp}  {kind:<11} {int(seconds // 60):2d}:{int(seconds % 60):02d}"
        if "distance_m" in rows[0]:
            text += f"  {(rows[-1]['distance_m'] - rows[0]['distance_m']) / 1000:5.1f} km"
        if len(laps) > 1:
            text += f"  laps {laps[0]}-{laps[-1]}"
        return text

    def fill(self):
        self.listbox.delete(0, "end")
        self.paths = []
        files = sorted(glob.glob(os.path.join(LOG_DIR, "speed_*.log")), reverse=True)
        files += sorted(glob.glob(os.path.join(LOG_DIR, "shared", "*.log")), reverse=True)
        files += sorted(glob.glob(os.path.join(LOG_DIR, "ocr", "speed_*.log")), reverse=True)
        for path in files:
            try:
                text = self.describe(path)
            except (OSError, ValueError):
                text = None
            if text:
                self.paths.append(path)
                self.listbox.insert("end", text)
        if self.paths:
            self.listbox.selection_set(0)
        else:
            self.status.config(text="No log yet: log a race first.")

    def import_log(self):
        """Copy someone else's log into logs/shared/, under their name."""
        path = filedialog.askopenfilename(parent=self.win, title="Another player's log",
                                          filetypes=[("Speed logs", "*.log")])
        if not path:
            return
        try:
            from compare_logs import read_table
            if not read_table(path)[1]:
                raise ValueError("no speed readings in it")
        except (OSError, ValueError) as e:
            self.status.config(text=f"Not a speed log: {e}")
            return
        from tkinter import simpledialog
        name = simpledialog.askstring("Player", "Player's name (shown in the charts):", parent=self.win)
        name = re.sub(r"[^\w -]", "", (name or "").strip()).replace("__", "_")[:20]
        if not name:
            return
        base = os.path.basename(path)
        base = base.split("__", 1)[1] if "__" in base else base
        os.makedirs(os.path.join(LOG_DIR, "shared"), exist_ok=True)
        target = os.path.join(LOG_DIR, "shared", f"{name}__{base}")
        try:
            import shutil
            shutil.copyfile(path, target)
        except OSError as e:
            self.status.config(text=f"Could not import: {e}")
            return
        self.fill()
        self.status.config(text=f"Imported as {name}. Select it with your run (Ctrl-click), "
                                "then Compare (same lap number on both, e.g. 2).")

    def open_folder(self):
        os.makedirs(LOG_DIR, exist_ok=True)
        try:
            if IS_WINDOWS:
                os.startfile(LOG_DIR)
            else:
                subprocess.Popen(["xdg-open", LOG_DIR], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError as e:
            self.status.config(text=f"Could not open the folder: {e}")

    def show_options(self):
        for child in (self.map_options, self.compare_options):
            child.pack_forget()
        shown = self.map_options if self.tool.get() == "map" else self.compare_options
        shown.pack(in_=self.options_slot, anchor="w")
        shown.lift(self.options_slot)     # created before the slot: bring it in front

    # -- running a tool ---------------------------------------------------
    @staticmethod
    def laps_of(path):
        from compare_logs import read_table
        try:
            _, rows, _, _ = read_table(path)
        except (OSError, ValueError):
            return []
        return sorted({int(r["lap"]) for r in rows if r.get("lap")})

    def command(self):
        """The tool's command line, or a message saying what is missing."""
        chosen = [self.paths[i] for i in self.listbox.curselection()]
        if not chosen:
            return "Pick at least one run."
        try:
            laps = [int(v) for v in self.laps.get().replace(",", " ").split()]
        except ValueError:
            return "Laps: whole numbers separated by spaces, e.g. 1 2 3."
        if self.tool.get() == "compare" and len(chosen) == 1 and not laps:
            laps = self.laps_of(chosen[0])         # one run alone: compare its laps
            if len(laps) < 2:
                return "Compare needs two runs, or a run with two laps or more."
        if len(chosen) == 1 and len(laps) > 1:
            chosen = chosen * len(laps)            # several laps of one run
        elif laps and len(laps) not in (1, len(chosen)):
            return "Give one lap for all runs, or one lap per run."
        if self.tool.get() == "compare" and len(chosen) < 2:
            return "Compare needs two runs, or one run and two laps or more (e.g. 1 2)."

        if self.tool.get() == "map":
            args = ["map_log.py", *chosen]
            args += [] if self.speed.get() else ["--no-speed"]
            args += [] if self.chime.get() else ["--no-chime"]
            args += [] if self.hits.get() else ["--no-hits"]
        else:
            args = ["compare_logs.py", *chosen, "--align", self.align.get()]
            args += [] if self.gain_map.get() else ["--no-map"]
        if laps:
            args += ["--lap", *map(str, laps)]
        return [sys.executable, os.path.join(APP_DIR, args[0]), *args[1:]]

    def run(self, save):
        if self.proc is not None and self.proc.poll() is None and save:
            self.status.config(text="Still working on the previous chart…")
            return
        cmd = self.command()
        if isinstance(cmd, str):
            self.status.config(text=cmd)
            return
        out = None
        if save:
            os.makedirs(os.path.join(APP_DIR, "analyses"), exist_ok=True)
            out = filedialog.asksaveasfilename(
                parent=self.win, defaultextension=".png", filetypes=[("PNG image", "*.png")],
                initialdir=os.path.join(APP_DIR, "analyses"),
                initialfile=("map" if self.tool.get() == "map" else "comparison")
                + datetime.now().strftime("_%Y-%m-%d_%H-%M") + ".png")
            if not out:
                return
            cmd += ["-o", out]
        try:
            proc = subprocess.Popen(cmd, cwd=APP_DIR, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.PIPE, text=True)
        except OSError as e:
            self.status.config(text=f"Could not start the tool: {e}")
            return
        self.proc = proc
        self.status.config(text="Saving…" if save else "Opening the chart in its own window…")
        self.win.after(300, lambda: self.watch(proc, out))

    def watch(self, proc, out):
        if proc.poll() is None:
            if out is None and self.win.winfo_exists():
                self.status.config(text="Chart open (close its window when done).")
            self.app.root.after(300, lambda: self.watch(proc, out))
            return
        errors = (proc.stderr.read() or "").strip().splitlines()
        if not self.win.winfo_exists():
            return
        if proc.returncode != 0:
            last = errors[-1] if errors else f"exit code {proc.returncode}"
            if "No module named 'matplotlib'" in last:
                last = "matplotlib is not installed (pip install matplotlib)."
            self.status.config(text=f"Error: {last}")
        elif out:
            self.status.config(text=f"Saved to {os.path.relpath(out, APP_DIR)}")
        else:
            self.status.config(text="")


class HotkeyDialog:
    """Change the global hotkeys: click an action, press the new key."""

    def __init__(self, app):
        self.app = app
        self.keys = dict(app.cfg["hotkeys"])
        self.waiting = None
        self.win = tk.Toplevel(app.root)
        self.win.title("Hotkeys")
        self.win.configure(bg="#17171d")
        self.win.transient(app.root)
        frame = ttk.Frame(self.win, padding=16)
        frame.pack(fill="both", expand=True)
        ttk.Label(frame, text="Click an action, then press its new key.\n"
                              "The game sees these keys too: use keys it does not use.\n"
                              + FREE_KEYS_HINT, wraplength=360).pack(anchor="w")
        self.buttons = {}
        for action, title in HOTKEY_ACTIONS.items():
            row = ttk.Frame(frame)
            row.pack(fill="x", pady=3)
            ttk.Label(row, text=title).pack(side="left")
            b = ttk.Button(row, width=18, command=lambda a=action: self.wait_for(a))
            b.pack(side="right")
            self.buttons[action] = b
        self.message = ttk.Label(frame, text="", foreground="#ff7777", wraplength=360)
        self.message.pack(anchor="w", pady=(6, 0))
        row = ttk.Frame(frame)
        row.pack(fill="x", pady=(10, 0))
        ttk.Button(row, text="Defaults", command=self.defaults).pack(side="left")
        ttk.Button(row, text="Save", command=self.save).pack(side="right")
        ttk.Button(row, text="Cancel", command=self.close).pack(side="right", padx=(0, 8))
        self.win.bind("<KeyPress>", self.key)
        self.win.protocol("WM_DELETE_WINDOW", self.close)
        app.stop_hotkeys()  # so that pressing a current hotkey here does nothing else
        self.show()
        self.win.grab_set()
        self.win.focus_force()

    def show(self):
        for action, b in self.buttons.items():
            b.config(text="press a key…" if action == self.waiting else hotkey_label(self.keys[action]))

    def wait_for(self, action):
        self.waiting = action
        self.message.config(text="Esc: cancel")
        self.show()

    def key(self, event):
        if self.waiting is None:
            return
        combo = hotkey_from_tk(event)
        if combo is None:
            return "break"
        base = combo.split("+")[-1]
        if combo == "esc":
            self.message.config(text="")
        elif base in RESERVED_KEYS or len(base) == 1:
            self.message.config(text=f"{hotkey_label(combo)} is used by the game or Chrome. "
                                     + FREE_KEYS_HINT)
            return "break"
        elif combo in (k for a, k in self.keys.items() if a != self.waiting):
            self.message.config(text=f"{hotkey_label(combo)} is already used here.")
            return "break"
        else:
            self.keys[self.waiting] = combo
            self.message.config(text="")
        self.waiting = None
        self.show()
        return "break"

    def defaults(self):
        self.keys = dict(DEFAULTS["hotkeys"])
        self.waiting = None
        self.message.config(text="")
        self.show()

    def save(self):
        self.app.cfg["hotkeys"] = dict(self.keys)
        save_config(self.app.cfg)
        self.close()

    def close(self):
        try:
            self.win.grab_release()
            self.win.destroy()
        except tk.TclError:
            pass
        self.app.apply_hotkeys()


# Settings of the OCR versions, dropped from config.json when it is next saved.
OBSOLETE_KEYS = ("region", "scan_interval", "smoothing_samples", "jump_base_kmh",
                 "jump_rate_kmh_per_s", "jump_confirmations", "silence_notifications",
                 "slip_threshold_mps")


def load_config():
    cfg = DEFAULTS.copy()

    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg.update(json.load(f))
    except (OSError, json.JSONDecodeError):
        pass

    for key in OBSOLETE_KEYS:
        cfg.pop(key, None)
    cfg["hotkeys"] = {**DEFAULTS["hotkeys"], **(cfg.get("hotkeys") or {})}
    return cfg


def save_config(cfg):
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)


# Amplify the WAV in memory: the user's file is never modified and no extra
# file is written next to it. 2.0 = up to twice the sample amplitude
# (about +6 dB), reduced as needed so that the loudest sample never clips.
AUDIO_BOOST = 2.0

_boost_cache = {}  # (path, mtime, size) -> (wav bytes, duration in ms)


def _headroom(frames, width):
    """How much the samples can be amplified (ratio, >= 0) before clipping,
    capped at 1.0 so that AUDIO_BOOST * headroom <= AUDIO_BOOST."""
    full_scale = {1: 127, 2: 32767, 3: 8388607, 4: 2147483647}[width]
    if width == 1:
        peak = max((abs(b - 128) for b in frames), default=0)
    elif width == 2:
        count = len(frames) // 2
        peak = max(map(abs, struct.unpack("<" + "h" * count, frames)), default=0)
    elif width == 4:
        count = len(frames) // 4
        peak = max(map(abs, struct.unpack("<" + "i" * count, frames)), default=0)
    else:
        peak = max((abs(int.from_bytes(frames[i:i + 3], "little", signed=True))
                    for i in range(0, len(frames) - 2, 3)), default=0)
    if peak == 0:
        return 1.0
    return min(1.0, full_scale / (peak * AUDIO_BOOST))


def boosted_wav(source_path):
    """Return (WAV bytes, duration_ms) of the boosted sound.

    The result is cached per file, so the boost is computed only once,
    not every time the chime starts. Returns (None, duration_ms) when the
    format cannot be boosted: the original file should be played as is.
    """
    stat = os.stat(source_path)
    key = (os.path.abspath(source_path), stat.st_mtime_ns, stat.st_size)
    if key in _boost_cache:
        return _boost_cache[key]

    with wave.open(source_path, "rb") as src:
        params = src.getparams()
        frames = src.readframes(src.getnframes())
    duration_ms = max(1, int(1000 * params.nframes / params.framerate))

    if params.comptype != "NONE" or params.sampwidth not in (1, 2, 3, 4):
        return None, duration_ms

    width = params.sampwidth
    boosted = bytearray(frames)

    try:
        gain = AUDIO_BOOST * _headroom(frames, width)
        if gain <= 1.0:
            # Already at full scale: boosting would only clip.
            result = (None, duration_ms)
            _boost_cache.clear()
            _boost_cache[key] = result
            return result

        if width == 1:
            # 8-bit PCM WAV samples are unsigned and centered at 128.
            for i, sample in enumerate(frames):
                value = int((sample - 128) * gain) + 128
                boosted[i] = max(0, min(255, value))

        elif width == 2:
            count = len(frames) // 2
            samples = struct.unpack("<" + "h" * count, frames)
            boosted = struct.pack("<" + "h" * count, *(
                max(-32768, min(32767, int(sample * gain)))
                for sample in samples
            ))

        elif width == 3:
            for i in range(0, len(frames) - 2, 3):
                sample = int.from_bytes(frames[i:i + 3], "little", signed=True)
                value = max(-8388608, min(8388607, int(sample * gain)))
                boosted[i:i + 3] = value.to_bytes(3, "little", signed=True)

        else:  # 32-bit PCM
            count = len(frames) // 4
            samples = struct.unpack("<" + "i" * count, frames)
            boosted = struct.pack("<" + "i" * count, *(
                max(-2147483648, min(2147483647, int(sample * gain)))
                for sample in samples
            ))
    except (struct.error, OverflowError):
        return None, duration_ms

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as dst:
        dst.setparams(params)
        dst.writeframes(bytes(boosted))

    result = (buffer.getvalue(), duration_ms)
    _boost_cache.clear()  # only the current sound is worth keeping
    _boost_cache[key] = result
    return result


# ============================================================
# COMPACT VIEW: 1980s DIGITAL DASHBOARD
# ============================================================

# Vacuum fluorescent display colours: green, as on many 1980s digital dashes;
# turquoise only for the nitrous.
VFD_GREEN = "#6dff8e"
VFD_GHOST = "#0b170e"          # unlit segment: faintly visible, like a real VFD
VFD_LABEL = "#3e6b49"
VFD_NOS = "#6ff5cf"
VFD_NOS_GHOST = "#0b1715"
VFD_RED = "#ff4a3d"
VFD_RED_GHOST = "#2a1414"
LAMP_AMBER = "#ffb000"
LAMP_ARMED = ("#3d2c0c", "#8a6a1a")   # overspeed lamp when the chime is armed
LAMP_OFF = ("#15151a", "#34343e")
LAMP_HIGH_BEAM = "#3d7bff"

# Characters on a seven-segment digit.
SEVEN_SEGMENTS = {
    "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd",
    "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", "n": "ceg", "r": "eg",
    "-": "g", " ": "",
}


def seven_segment_polys(x, y, w, h, t):
    """Polygons of the 7 segments of a digit whose top-left corner is (x, y)."""
    m = y + h / 2

    def horizontal(y0):
        return [x + t, y0, x + w - t, y0, x + w - t / 2, y0 + t / 2,
                x + w - t, y0 + t, x + t, y0 + t, x + t / 2, y0 + t / 2]

    def vertical(x0, y0, y1):
        return [x0 + t / 2, y0 + t / 2, x0 + t, y0 + t, x0 + t, y1 - t,
                x0 + t / 2, y1 - t / 2, x0, y1 - t, x0, y0 + t]

    return {
        "a": horizontal(y), "g": horizontal(m - t / 2), "d": horizontal(y + h - t),
        "f": vertical(x, y, m), "b": vertical(x + w - t, y, m),
        "e": vertical(x, m, y + h), "c": vertical(x + w - t, m, y + h),
    }


class DashOverlay:
    """Compact view: a small borderless always-on-top window drawn like a
    1980s Japanese digital dashboard, to put over the game's own dashboard
    in the first-person view.

    Bar-graph tachometer (scaled to the car: 0 to its maximum rpm, red from
    its red line), pedals, speed (amber while the chime rings), gear,
    nitrous, and warning lamps: OVERSPEED (dim = chime armed, lit = ringing),
    N2O, P-BRAKE, IMPACT. Size: `dash_scale` percent.
    Drag to move; the corner button or a double-click opens the main window
    (normal view); right-click for a menu.
    """

    W, H = 460, 156
    BORDER = "#26262e"
    TACH_SEGMENTS = 42

    def __init__(self, app):
        self.app = app
        self.win = tk.Toplevel(app.root)
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.set_opacity(app.cfg.get("overlay_opacity", 95))
        self.brightness = 1.0

        self.canvas = tk.Canvas(self.win, bg="#07090b", highlightthickness=3,
                                highlightbackground=self.BORDER)
        self.canvas.pack()

        self.menu = tk.Menu(self.win, tearoff=0)
        self.menu.add_command(label="", command=app.toggle)
        self.menu.add_command(label="", command=app.toggle_logging)
        self.set_menu_keys()
        self.menu.add_separator()
        self.menu.add_command(label="Normal view (main window only)",
                              command=lambda: app.set_view("normal"))
        self.menu.add_command(label="Extended view (main window too)",
                              command=lambda: app.set_view("extended"))
        self.menu.add_command(label="Hide to tray", command=app.hide_all)
        self.menu.add_separator()
        self.locked = tk.BooleanVar(value=bool(app.cfg.get("overlay_locked", False)))
        self.menu.add_checkbutton(label="Lock position", variable=self.locked, command=self.save_lock)

        c = self.canvas
        c.bind("<ButtonPress-1>", self.drag_start)
        c.bind("<B1-Motion>", self.drag_move)
        c.bind("<ButtonRelease-1>", self.drag_end)
        c.bind("<Double-Button-1>", lambda e: app.root.after(0, lambda: app.set_view("normal")))
        c.bind("<Button-3>", lambda e: self.menu.tk_popup(e.x_root, e.y_root))
        c.tag_bind("expand", "<Enter>", lambda e: self.hover_expand(True))
        c.tag_bind("expand", "<Leave>", lambda e: self.hover_expand(False))

        self.scale = 1.0
        self.set_scale(app.cfg.get("dash_scale", 100))
        x, y = app.cfg.get("overlay_pos") or (40, 40)
        self.win.geometry(f"+{int(x)}+{int(y)}")
        self._drag = None
        self._press = (0, 0, False)
        self.keep_on_top()

    def set_opacity(self, percent):
        try:
            self.win.attributes("-alpha", max(20, min(100, int(percent))) / 100)
        except tk.TclError:
            pass

    def save_lock(self):
        self.app.cfg["overlay_locked"] = bool(self.locked.get())
        self.app.lock_var.set(self.app.cfg["overlay_locked"])
        save_config(self.app.cfg)

    def lit(self, colour):
        """A lit colour, dimmed at night."""
        if self.brightness >= 0.999:
            return colour
        r, g, b = (int(colour[i:i + 2], 16) for i in (1, 3, 5))
        return "#%02x%02x%02x" % tuple(round(v * self.brightness) for v in (r, g, b))

    # -- geometry ------------------------------------------------------------
    def P(self, *values):
        return [v * self.scale for v in values]

    def font(self, size, bold=True):
        return (MONO_FONT, max(4, round(size * self.scale)), "bold" if bold else "normal")

    def set_scale(self, percent):
        self.scale = max(10, min(1000, int(percent))) / 100
        self.build()
        self._last = None
        self.app.refresh_indicators()

    # -- drawing -------------------------------------------------------------
    def build(self):
        c = self.canvas
        c.delete("all")
        c.config(width=round(self.W * self.scale), height=round(self.H * self.scale))
        self.tach_key = None
        self.tach = []

        # Pedals: 10 segments each.
        self.pedals = {}
        for key, x, label in (("throttle", 16, "THR"), ("brake", 32, "BRK")):
            seg = 58 / 10
            self.pedals[key] = [
                c.create_rectangle(*self.P(x, 116 - (i + 1) * seg + 1.5, x + 9, 116 - i * seg),
                                   fill=VFD_GHOST, outline="")
                for i in range(10)]
            c.create_text(*self.P(x + 4.5, 123), text=label, fill=VFD_LABEL, font=self.font(6))

        # Speed: three seven-segment digits.
        self.speed_digits = [
            {name: c.create_polygon(self.P(*pts), fill=VFD_GHOST, outline="")
             for name, pts in seven_segment_polys(74 + i * 49, 56, 40, 66, 8).items()}
            for i in range(3)]
        c.create_text(*self.P(226, 125), anchor="e", text="km/h", fill=VFD_LABEL, font=self.font(7))

        # Gear.
        c.create_rectangle(*self.P(248, 54, 292, 126), outline="#173020")
        self.gear_digit = {name: c.create_polygon(self.P(*pts), fill=VFD_GHOST, outline="")
                           for name, pts in seven_segment_polys(256, 62, 28, 46, 6).items()}
        c.create_text(*self.P(270, 118), text="GEAR", fill=VFD_LABEL, font=self.font(6))

        # Turn signals, either side of the speed (both: hazards).
        self.signals = {
            "left": c.create_polygon(self.P(52, 68, 60, 60, 60, 64, 68, 64, 68, 72, 60, 72, 60, 76),
                                     fill=VFD_GHOST, outline=""),
            "right": c.create_polygon(self.P(242, 68, 234, 60, 234, 64, 226, 64, 226, 72, 234, 72, 234, 76),
                                      fill=VFD_GHOST, outline=""),
        }

        # Turbo boost gauge (10 segments).
        seg = 58 / 10
        self.boost = [c.create_rectangle(*self.P(374, 116 - (i + 1) * seg + 1.5, 383, 116 - i * seg),
                                         fill=VFD_GHOST, outline="") for i in range(10)]
        c.create_text(*self.P(378.5, 123), text="BOOST", fill=VFD_LABEL, font=self.font(6))

        # Nitrous gauge: 2 rows of 10 segments (top row first), bottles left.
        c.create_text(*self.P(332, 60), text="N₂O", fill=VFD_LABEL, font=self.font(7))
        self.nos = [c.create_rectangle(*self.P(305 + (i % 10) * 5.6, 76 + (i // 10) * 9,
                                               309 + (i % 10) * 5.6, 83 + (i // 10) * 9),
                                       fill=VFD_NOS_GHOST, outline="")
                    for i in range(20)]
        self.nos_text = c.create_text(*self.P(332, 104), text="", fill=VFD_NOS, font=self.font(9))

        # Warning lamps.
        self.lamps = {}
        for key, x, w, label in (("overspeed", 16, 92, "OVERSPEED"), ("nos", 114, 52, "N₂O"),
                                 ("pbrake", 172, 70, "P-BRAKE"), ("impact", 248, 70, "IMPACT")):
            self.lamps[key] = (
                c.create_rectangle(*self.P(x, 134, x + w, 150), fill=LAMP_OFF[0], outline="#000000"),
                c.create_text(*self.P(x + w / 2, 142), text=label, fill=LAMP_OFF[1], font=self.font(7)))
        self.lamps["lights"] = (
            c.create_rectangle(*self.P(324, 134, 390, 150), fill=LAMP_OFF[0], outline="#000000"),
            c.create_text(*self.P(357, 142), text="LIGHTS", fill=LAMP_OFF[1], font=self.font(7)))
        self.rec = c.create_text(*self.P(398, 142), anchor="w", text="", fill=VFD_RED, font=self.font(8))
        self.message = c.create_text(*self.P(170, 88), text="", fill=VFD_RED, font=self.font(14))

        # "Normal view" button: a small frame with an arrow out of it.
        self.expand_box = c.create_rectangle(*self.P(416, 2, 442, 22), fill="#07090b", outline="",
                                             tags="expand")
        self.expand_icon = [
            c.create_rectangle(*self.P(420, 9, 431, 19), outline="#77778a", tags="expand"),
            c.create_line(*self.P(425, 14, 438, 4), fill="#77778a", width=max(1, round(2 * self.scale)),
                          arrow="last", arrowshape=tuple(self.P(5, 6, 2)), tags="expand"),
        ]

    def build_tach(self, top_k, redline):
        """Bar-graph tachometer from 0 to top_k x 1000 rpm, red from `redline`."""
        c = self.canvas
        c.delete("tach")
        x0, x1, base, n = 16, 400, 40, self.TACH_SEGMENTS
        step = (x1 - x0) / n
        self.tach = []
        for i in range(n):
            rpm = top_k * 1000 * i / n
            height = 8 + 16 * i / n
            red = bool(redline) and rpm >= redline
            item = c.create_rectangle(*self.P(x0 + i * step, base - height, x0 + (i + 1) * step - 2, base),
                                      fill=VFD_RED_GHOST if red else VFD_GHOST, outline="", tags="tach")
            self.tach.append((item, rpm, red))
        for k in range(top_k + 1):
            c.create_text(*self.P(x0 + (x1 - x0) * k / top_k, base + 7), text=str(k),
                          fill=VFD_LABEL, font=self.font(6), tags="tach")
        c.create_text(*self.P(x0, 10), anchor="w", text="x1000 r/min", fill=VFD_LABEL,
                      font=self.font(6, bold=False), tags="tach")
        c.tag_raise("expand")

    def set_digit(self, segments, char, colour):
        lit = SEVEN_SEGMENTS.get(char, "")
        for name, item in segments.items():
            self.canvas.itemconfig(item, fill=colour if name in lit else VFD_GHOST)

    def set_lamp(self, key, colour=None, armed=False):
        rect, text = self.lamps[key]
        if colour:
            bg, fg = colour, "#000000"
        else:
            bg, fg = LAMP_ARMED if armed else LAMP_OFF
        self.canvas.itemconfig(rect, fill=bg)
        self.canvas.itemconfig(text, fill=fg)

    def update(self, d):
        """d: see ChimeApp.dash_data()."""
        state = tuple(sorted(d.items()))
        if state == self._last:
            return
        self._last = state
        c = self.canvas
        feed = d["feed"]
        self.brightness = d["brightness"]

        # The tachometer's scale follows the car: up to its maximum rpm
        # (rounded up to 1000), red from its red line; 0-10 when unknown.
        rpm_max = d["rpm_max"] if feed else 0
        top_k = max(1, math.ceil(rpm_max / 1000)) if rpm_max > 0 else 10
        key = (top_k, d["redline"] if rpm_max > 0 else 0)
        if key != self.tach_key:
            self.tach_key = key
            self.build_tach(*key)
        for item, rpm, red in self.tach:
            on = feed and d["rpm"] > rpm
            c.itemconfig(item, fill=(self.lit(VFD_RED) if red else self.lit(VFD_GREEN)) if on
                         else (VFD_RED_GHOST if red else VFD_GHOST))

        for key, colour in (("throttle", self.lit(VFD_GREEN)), ("brake", self.lit(VFD_RED))):
            value = d[key] if feed else 0
            for i, item in enumerate(self.pedals[key]):
                c.itemconfig(item, fill=colour if value * 10 > i + 0.25 else VFD_GHOST)

        speed = f"{min(999, d['speed']):>3d}" if feed else "   "
        colour = self.lit(LAMP_AMBER) if d["ringing"] else self.lit(VFD_GREEN)
        for segments, char in zip(self.speed_digits, speed):
            self.set_digit(segments, char, colour)
        gear = d["gear"]
        self.set_digit(self.gear_digit, ({-1: "r", 0: "n"}.get(gear, str(gear)[-1:]) if feed else " "),
                       self.lit(VFD_GREEN))

        cap = max(d["nos_cap"], 0.1)
        for i, item in enumerate(self.nos):
            on = feed and d["nitrous"] / cap * len(self.nos) > i + 0.25
            c.itemconfig(item, fill=self.lit(VFD_NOS) if on else VFD_NOS_GHOST)
        c.itemconfig(self.nos_text, text=f"{d['nitrous']:.{d.get('nos_decimals', 1)}f}" if feed and d["nos_cap"] > 0 else "")

        self.set_lamp("overspeed", self.lit(LAMP_AMBER) if d["ringing"] else None, armed=d["armed"])
        self.set_lamp("nos", self.lit(VFD_NOS) if feed and d["nitrous_on"] else None)
        self.set_lamp("pbrake", self.lit(VFD_RED) if feed and d["handbrake"] else None)
        self.set_lamp("impact", self.lit(VFD_RED) if feed and d["impact"] else None)
        c.config(highlightbackground=self.lit(VFD_RED) if feed and d["impact"] else self.BORDER)
        for side in ("left", "right"):
            c.itemconfig(self.signals[side], fill=self.lit(VFD_GREEN) if feed and d["signal_" + side] else VFD_GHOST)
        boost = d["boost"] if feed else -1
        for i, item in enumerate(self.boost):
            c.itemconfig(item, fill=self.lit(VFD_GREEN) if boost >= 0 and boost * 10 > i + 0.25 else VFD_GHOST)
        lights = d["lights"] if feed else 0
        self.set_lamp("lights", {1: self.lit(VFD_GREEN), 2: self.lit(LAMP_HIGH_BEAM)}.get(lights))
        c.itemconfig(self.lamps["lights"][1], text="HIGH BEAM" if lights == 2 else "LIGHTS")
        c.itemconfig(self.rec, text="● REC" if d["rec"] else "")
        c.itemconfig(self.message, text=d["message"])

    # -- window behaviour ------------------------------------------------------
    def set_menu_keys(self):
        self.menu.entryconfig(0, label=f"Enable / disable chime ({self.app.keys['chime']})")
        self.menu.entryconfig(1, label=f"Start / stop logging ({self.app.keys['logging']})")

    def keep_on_top(self):
        # Other windows (the game) may be raised above it: lift it regularly.
        if self.win.winfo_exists():
            self.win.lift()
            self.win.after(2000, self.keep_on_top)

    def hover_expand(self, on):
        colour = "#eeeef5" if on else "#77778a"
        self.canvas.itemconfig(self.expand_box, fill="#2b2b36" if on else "#07090b")
        self.canvas.itemconfig(self.expand_icon[0], outline=colour)
        self.canvas.itemconfig(self.expand_icon[1], fill=colour)

    def drag_start(self, e):
        locked = self.locked.get()
        self._drag = None if locked else (e.x_root - self.win.winfo_x(), e.y_root - self.win.winfo_y())
        self._press = (e.x_root, e.y_root, "expand" in self.canvas.gettags("current"))

    def drag_move(self, e):
        if self._drag:
            self.win.geometry(f"+{e.x_root - self._drag[0]}+{e.y_root - self._drag[1]}")

    def drag_end(self, e):
        self._drag = None
        x, y, on_button = self._press
        if on_button and abs(e.x_root - x) < 5 and abs(e.y_root - y) < 5:
            # A click (not a drag) on the button: normal view.
            self.app.root.after(0, lambda: self.app.set_view("normal"))
            return
        if self.locked.get():
            return
        self.app.cfg["overlay_pos"] = [self.win.winfo_x(), self.win.winfo_y()]
        save_config(self.app.cfg)

    def destroy(self):
        try:
            self.win.destroy()
        except tk.TclError:
            pass


# ============================================================
# LIVE CHART (main window)
# ============================================================

class LiveChart:
    """Speed over the last N seconds, drawn on a plain Tk canvas
    (no extra dependency). Orange bands: chime ringing."""

    LEFT, RIGHT, TOP, BOTTOM = 36, 8, 10, 20

    def __init__(self, parent, seconds=60, width=428, height=200):
        self.seconds = seconds
        self.width, self.height = width, height
        self.canvas = tk.Canvas(parent, width=width, height=height, bg="#111116",
                                highlightthickness=1, highlightbackground="#393946")
        self.points = deque()  # (monotonic time, km/h, ringing)

    def add(self, t, speed, ringing):
        self.points.append((t, speed, ringing))
        while self.points and t - self.points[0][0] > self.seconds + 2:
            self.points.popleft()

    def draw(self, activate, deactivate):
        c = self.canvas
        c.delete("all")
        now = time.monotonic()
        x0, x1 = self.LEFT, self.width - self.RIGHT
        y0, y1 = self.TOP, self.height - self.BOTTOM
        visible = [p for p in self.points if now - p[0] <= self.seconds]
        top_speed = max([activate] + [p[1] for p in visible])
        y_max = max(250, 50 * math.ceil((top_speed + 30) / 50))
        X = lambda t: x1 - (now - t) / self.seconds * (x1 - x0)
        Y = lambda v: y1 - min(v, y_max) / y_max * (y1 - y0)

        for v in range(0, y_max + 1, 50):
            c.create_line(x0, Y(v), x1, Y(v), fill="#24242d")
            c.create_text(x0 - 4, Y(v), text=str(v), anchor="e", fill="#77778a", font=(MONO_FONT, 7))
        for s in range(0, self.seconds + 1, max(10, self.seconds // 4)):
            c.create_text(X(now - s), y1 + 10, text="now" if s == 0 else f"-{s}s",
                          fill="#77778a", font=(MONO_FONT, 7))

        start = None
        for i, (t, v, ringing) in enumerate(visible + [(now, 0, False)]):
            if ringing and start is None:
                start = t
            if not ringing and start is not None:
                c.create_rectangle(X(start), y0, X(t), y1, fill="#4a3000", outline="")
                start = None

        c.create_line(x0, Y(activate), x1, Y(activate), fill="#d62728", dash=(4, 3))
        c.create_line(x0, Y(deactivate), x1, Y(deactivate), fill="#2ca02c", dash=(2, 3))
        if len(visible) >= 2:
            c.create_line(*[coord for t, v, _ in visible for coord in (X(t), Y(v))],
                          fill="#5aa9ff", width=2)
        if visible:
            c.create_text(x1 - 4, y0 + 4, anchor="ne", text=f"{visible[-1][1]} km/h",
                          fill="#eeeef5", font=(MONO_FONT, 11, "bold"))


# ============================================================
# MAIN APPLICATION
# ============================================================

class FeedServer:
    """Receives the game's own car feed from the browser extension
    (extension/) over a WebSocket on 127.0.0.1 only. Connections from any
    other origin than the extension's (a web page, for instance) are refused.
    Messages go to `out` as ("feed", dict, monotonic, wall-clock)."""

    def __init__(self, port, out):
        self.port, self.out = port, out
        self.clients = 0
        self.error = None

    def start(self):
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        try:
            import websockets
        except ImportError:
            self.error = "package 'websockets' not installed"
            return
        try:
            asyncio.run(self._serve(websockets))
        except OSError as e:
            self.error = f"port {self.port}: {e.strerror or e}"
        except Exception as e:
            self.error = str(e)

    async def _serve(self, websockets):
        async def handler(ws, *_):
            self.clients += 1
            try:
                async for text in ws:
                    try:
                        msg = json.loads(text)
                    except ValueError:
                        continue
                    if isinstance(msg, dict):
                        try:
                            self.out.put_nowait(("feed", msg, time.monotonic(), time.time()))
                        except queue.Full:
                            pass
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                self.clients -= 1

        async with websockets.serve(handler, "127.0.0.1", self.port,
                                    origins=[FEED_ORIGIN], max_size=1 << 16):
            await asyncio.Future()


class ChimeApp:

    def __init__(self, root):

        self.root = root
        self.cfg = load_config()

        self.enabled = False
        self.hotkey_listener = None
        self.running = True
        self.alarming = False
        # Like the real mechanical chime, a "kin-kon" cycle is never cut:
        # a stop request waits for the end of the current cycle.
        self.stop_job = None
        self.play_started = None
        self.cycle_ms = 1000
        # Game feed from the browser extension (see FeedServer).
        self.feed_results = queue.Queue(maxsize=600)
        self.feed_last = None
        self.feed_seen = -1e9
        self.last_log_wall = 0.0
        # Compact-view lamps and gauges computed from the feed.
        self.view = "normal"
        self.impact_until = 0.0
        self.last_impacts = None
        self.last_landings = None
        self.air_until = 0.0
        self.heights = deque()      # (time, height) over the last 0.4 s
        self.view_info = None        # time of day, from the game's view feed
        self.in_race = False
        self.auto_logging = False
        # Nitrous gauge full scale, in bottles. Fixed for now (to be checked
        # against the game's values).
        self.nos_cap = 2.0
        self.tray_icon = None

        self.sound_path = self.resolve_sound_path()
        self.keys = {action: hotkey_label(combo) for action, combo in self.cfg["hotkeys"].items()}
        self.last_speed = None
        # Speed logging is off until started (button, hotkey, or --log).
        self.speed_log = None
        self.log_path = None
        self.overlay = None
        self.chart_visible = False
        self.last_chart_draw = 0.0
        # Initialize pygame audio safely.
        self.audio_ready = False
        self.audio_error = ""

        try:
            pygame.mixer.init()
            self.audio_ready = True
            pygame.mixer.music.set_volume(
                float(self.cfg["volume"])
            )
        except pygame.error as e:
            self.audio_error = str(e)

        # Window
        root.title("Overspeed Companion")
        root.geometry("460x600")
        root.minsize(460, 560)
        root.resizable(True, True)
        root.configure(bg="#17171d")

        # Style
        style = ttk.Style()

        try:
            style.theme_use("clam")
        except tk.TclError:
            pass

        # Dark graphite theme with restrained violet accents.
        bg = "#17171d"
        panel = "#22222b"
        field = "#2b2b36"
        fg = "#eeeeF5"
        muted = "#aaaabd"
        accent = "#9b7bff"
        style.configure("TFrame", background=bg)
        style.configure("TLabel", background=bg, foreground=fg)
        style.configure("TButton", background=panel, foreground=fg,
                        bordercolor="#393946", padding=(10, 7))
        style.map("TButton",
                  background=[("active", "#343444"), ("pressed", "#40345f")],
                  foreground=[("disabled", muted)])
        style.configure("TSpinbox", fieldbackground=field, background=panel,
                        foreground=fg, arrowcolor=fg, bordercolor="#393946")
        style.configure("TScale", background=bg, troughcolor=field)
        style.configure("TRadiobutton", background=bg, foreground=fg, indicatorbackground=field)
        style.configure("TCheckbutton", background=bg, foreground=fg, indicatorbackground=field)
        style.configure("TEntry", fieldbackground=field, foreground=fg, insertcolor=fg)
        style.map("TCheckbutton", background=[("active", bg)],
                  indicatorbackground=[("selected", accent)])
        style.map("TRadiobutton", background=[("active", bg)],
                  indicatorbackground=[("selected", accent)])
        style.configure("Horizontal.TScale", background=bg, troughcolor=field)

        main = ttk.Frame(root, padding=16)
        main.pack(fill="both", expand=True)

        ttk.Label(
            main,
            text="OVERSPEED COMPANION",
            font=("Segoe UI", 16, "bold")
        ).pack(anchor="w")

        ttk.Label(
            main,
            text="for U2Revived • speed chime & logger"
        ).pack(anchor="w", pady=(0, 12))

        # Activation speed
        row = ttk.Frame(main)
        row.pack(fill="x", pady=4)

        ttk.Label(
            row,
            text="Activate at (km/h)"
        ).pack(side="left")

        self.activate_var = tk.IntVar(
            value=int(self.cfg["activate_kmh"])
        )

        ttk.Spinbox(
            row,
            from_=1,
            to=500,
            width=7,
            textvariable=self.activate_var
        ).pack(side="right")

        # Deactivation speed
        row = ttk.Frame(main)
        row.pack(fill="x", pady=4)

        ttk.Label(
            row,
            text="Deactivate at (km/h)"
        ).pack(side="left")

        self.deactivate_var = tk.IntVar(
            value=int(self.cfg["deactivate_kmh"])
        )

        ttk.Spinbox(
            row,
            from_=0,
            to=499,
            width=7,
            textvariable=self.deactivate_var
        ).pack(side="right")

        # Volume slider
        row = ttk.Frame(main)
        row.pack(fill="x", pady=4)

        ttk.Label(
            row,
            text="Volume"
        ).pack(side="left")

        self.volume_var = tk.DoubleVar(
            value=float(self.cfg["volume"])
        )

        self.volume_slider = ttk.Scale(
            row,
            from_=0,
            to=1,
            variable=self.volume_var,
            command=self.change_volume
        )

        self.volume_slider.pack(
            side="right",
            fill="x",
            expand=True,
            padx=(25, 0)
        )

        # Status
        self.status = ttk.Label(
            main,
            text="DISABLED",
            foreground="#a33",
            font=("Segoe UI", 12, "bold")
        )

        self.status.pack(anchor="w", pady=(12, 2))

        self.speed_label = ttk.Label(
            main,
            text="Speed: — km/h"
        )

        self.speed_label.pack(anchor="w")

        # Sound buttons
        buttons = ttk.Frame(main)
        buttons.pack(fill="x", pady=(12, 6))

        self.test_button = ttk.Button(
            buttons,
            text="Test sound",
            command=self.test_sound
        )
        self.test_button.pack(side="left", expand=True, fill="x")

        ttk.Button(
            buttons,
            text="Choose chime WAV",
            command=self.choose_sound
        ).pack(
            side="left",
            expand=True,
            fill="x",
            padx=(8, 0)
        )

        # Enable and save buttons
        buttons = ttk.Frame(main)
        buttons.pack(fill="x", pady=4)

        self.toggle_button = ttk.Button(
            buttons,
            text="Enable",
            command=self.toggle
        )

        self.toggle_button.pack(
            side="left",
            expand=True,
            fill="x"
        )

        ttk.Button(
            buttons,
            text="Save settings",
            command=self.save
        ).pack(
            side="left",
            expand=True,
            fill="x",
            padx=(8, 0)
        )

        ttk.Button(
            buttons,
            text="Hotkeys…",
            command=lambda: HotkeyDialog(self)
        ).pack(side="left", expand=True, fill="x", padx=(8, 0))

        # Logging and view buttons
        buttons = ttk.Frame(main)
        buttons.pack(fill="x", pady=4)

        self.log_button = ttk.Button(
            buttons,
            text="Start logging",
            command=self.toggle_logging
        )
        self.log_button.pack(side="left", expand=True, fill="x")

        self.chart_button = ttk.Button(
            buttons,
            text="Show live chart",
            command=self.toggle_chart
        )
        self.chart_button.pack(side="left", expand=True, fill="x", padx=(8, 0))

        ttk.Button(
            buttons,
            text="Analyse…",
            command=lambda: AnalysisDialog(self)
        ).pack(side="left", expand=True, fill="x", padx=(8, 0))

        # View: normal (this window), compact (dashboard), extended (both);
        # size of the compact view in percent.
        row = ttk.Frame(main)
        row.pack(fill="x", pady=(8, 0))
        ttk.Label(row, text="View").pack(side="left")
        self.view_var = tk.StringVar(value="normal")
        for value, label in (("normal", "Normal"), ("compact", "Compact"), ("extended", "Extended")):
            ttk.Radiobutton(row, text=label, value=value, variable=self.view_var,
                            command=lambda: self.set_view(self.view_var.get())
                            ).pack(side="left", padx=(10, 0))
        ttk.Label(row, text="%").pack(side="right")
        self.scale_var = tk.StringVar(value=str(int(self.cfg.get("dash_scale", 100))))
        scale_box = ttk.Spinbox(row, from_=25, to=400, increment=1, width=5,
                                textvariable=self.scale_var, command=self.apply_scale)
        scale_box.pack(side="right", padx=(0, 2))
        scale_box.bind("<Return>", lambda e: self.apply_scale())
        scale_box.bind("<FocusOut>", lambda e: self.apply_scale())
        ttk.Label(row, text="Size").pack(side="right", padx=(0, 6))

        # IMPACT lamp: normal (real hits) or sensitive (any contact).
        row = ttk.Frame(main)
        row.pack(fill="x", pady=(4, 0))
        ttk.Label(row, text="Impact lamp").pack(side="left")
        self.impact_var = tk.StringVar(value=self.cfg.get("impact_mode", "normal"))
        for value, label in (("normal", "Normal (hits)"), ("sensitive", "Sensitive (any contact)")):
            ttk.Radiobutton(row, text=label, value=value, variable=self.impact_var,
                            command=self.set_impact_mode).pack(side="left", padx=(10, 0))

        # Nitrous stock: decimals shown on the dashboard.
        row = ttk.Frame(main)
        row.pack(fill="x", pady=(4, 0))
        ttk.Label(row, text="Nitrous stock").pack(side="left")
        self.nos_decimals_var = tk.StringVar(value=str(self.nos_decimals()))
        for value, label in (("1", "1.0"), ("2", "1.00"), ("3", "1.000")):
            ttk.Radiobutton(row, text=label, value=value, variable=self.nos_decimals_var,
                            command=self.set_nos_decimals).pack(side="left", padx=(10, 0))

        # Dashboard opacity, night dimming, position lock.
        row = ttk.Frame(main)
        row.pack(fill="x", pady=(4, 0))
        self.opacity_var = self.percent_box(row, "Opacity", "overlay_opacity", 20, 100, self.apply_opacity)
        self.night_var = self.percent_box(row, "Night dim", "night_dim", 0, 80, lambda: None)
        self.lock_var = tk.BooleanVar(value=bool(self.cfg.get("overlay_locked", False)))
        ttk.Checkbutton(row, text="Lock", variable=self.lock_var,
                        command=self.apply_lock).pack(side="right")

        self.auto_log_var = tk.BooleanVar(value=bool(self.cfg.get("auto_log_races", True)))
        ttk.Checkbutton(main, text="Log each race automatically (start to finish)",
                        variable=self.auto_log_var, command=self.apply_auto_log).pack(anchor="w", pady=(6, 0))

        self.log_label = ttk.Label(main, text="Logging: off", wraplength=420)
        self.log_label.pack(anchor="w", pady=(4, 0))

        # Information labels
        self.feed_label = ttk.Label(
            main,
            text="Game feed: starting…",
            wraplength=420
        )

        self.feed_label.pack(anchor="w", pady=(8, 0))

        self.sound_label = ttk.Label(
            main,
            text=f"Sound: {os.path.basename(self.sound_path)}",
            wraplength=400
        )

        self.sound_label.pack(anchor="w")

        self.help_label = ttk.Label(main, text="", wraplength=420)
        self.help_label.pack(anchor="w", pady=(8, 0))

        # Extended view: live chart, hidden until requested.
        self.chart = LiveChart(main, seconds=int(self.cfg.get("chart_seconds", 60)))

        # Audio initialization warning, if needed
        if not self.audio_ready:
            self.status.config(
                text="AUDIO ERROR",
                foreground="#a33"
            )

        # Keyboard shortcuts
        self.apply_hotkeys()

        # Closing or minimizing the window sends it to the system tray.
        self.root.protocol("WM_DELETE_WINDOW", self.hide_to_tray)
        if IS_WINDOWS:
            self.root.bind("<Unmap>", self.on_unmap)

        try:
            self.start_tray_icon()
        except Exception:
            self.tray_icon = None

        self.feed_server = FeedServer(int(self.cfg.get("feed_port", 47086)), self.feed_results)
        self.feed_server.start()
        self.root.after(100, self.feed_loop)
        self.root.after(0, self.fit_window)

    # ========================================================
    # HOTKEYS
    # ========================================================

    def stop_hotkeys(self):
        try:
            if IS_WINDOWS:
                keyboard.unhook_all_hotkeys()
            elif self.hotkey_listener is not None:
                self.hotkey_listener.stop()
        except Exception:
            pass
        self.hotkey_listener = None

    def apply_hotkeys(self):
        """(Re)register the global hotkeys from the config and update the labels."""
        self.stop_hotkeys()
        hotkeys = self.cfg["hotkeys"]
        self.keys = {action: hotkey_label(combo) for action, combo in hotkeys.items()}
        actions = {"chime": self.toggle, "test": self.test_sound, "logging": self.toggle_logging,
                   "view": self.cycle_view}
        try:
            if IS_WINDOWS:
                for action, combo in hotkeys.items():
                    if action in actions:
                        keyboard.add_hotkey(windows_hotkey(combo),
                                            lambda f=actions[action]: self.root.after(0, f))
            else:
                self.hotkey_listener = pynput_keyboard.GlobalHotKeys({
                    pynput_hotkey(combo): (lambda f=actions[action]: self.root.after(0, f))
                    for action, combo in hotkeys.items() if action in actions
                })
                self.hotkey_listener.start()
        except Exception as e:
            self.help_label.config(text=f"Hotkeys unavailable: {e}")
            return
        self.help_label.config(
            text=f"{self.keys['chime']}: chime on/off • {self.keys['logging']}: logging on/off • "
                 f"{self.keys['test']}: test sound • {self.keys['view']}: next view\n"
                 "Close: minimize to tray")
        if self.overlay is not None:
            self.overlay.set_menu_keys()

    # ========================================================
    # SYSTEM TRAY
    # ========================================================

    def make_tray_image(self):
        image = Image.new("RGBA", (64, 64), (23, 23, 29, 255))
        from PIL import ImageDraw
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((3, 3, 61, 61), radius=13,
                               fill=(39, 37, 53, 255),
                               outline=(155, 123, 255, 255), width=3)
        draw.text((12, 22), "86", fill=(238, 238, 245, 255))
        return image

    def start_tray_icon(self):
        menu = pystray.Menu(
            pystray.MenuItem("Open Overspeed Companion", self.tray_open, default=True),
            pystray.MenuItem(
                lambda item: "Disable alarm" if self.enabled else "Enable alarm",
                self.tray_toggle
            ),
            pystray.MenuItem(
                lambda item: "Stop logging" if self.speed_log else "Start logging",
                lambda icon, item: self.root.after(0, self.toggle_logging)
            ),
            pystray.MenuItem(
                "Compact view",
                lambda icon, item: self.root.after(0, lambda: self.set_view("compact"))
            ),
            pystray.MenuItem("Quit", self.tray_quit)
        )
        self.tray_icon = pystray.Icon(
            "Overspeed Companion",
            self.make_tray_image(),
            "Overspeed Companion",
            menu
        )
        if IS_WINDOWS:
            self.tray_icon.run_detached()
        else:
            # The Xorg backend needs its own loop thread.
            threading.Thread(target=self.tray_icon.run, daemon=True).start()

    def tray_open(self, icon=None, item=None):
        self.root.after(0, self.show_window)

    def tray_toggle(self, icon=None, item=None):
        self.root.after(0, self.toggle)

    def tray_quit(self, icon=None, item=None):
        self.root.after(0, self.close)

    def show_window(self):
        """Show the main window (from the tray): compact view becomes normal."""
        if not self.running:
            return
        if self.view == "compact":
            self.set_view("normal")
            return
        self.root.deiconify()
        self.root.state("normal")
        self.root.lift()
        self.root.focus_force()

    def hide_to_tray(self):
        if not self.running:
            return
        if self.overlay is not None and self.view != "compact":
            self.view = "compact"   # main window closed, dashboard still shown
            self.view_var.set("compact")
            self.cfg["view"] = "compact"
            save_config(self.cfg)
        if self.tray_icon is None:
            # No tray available: minimize instead of losing the window.
            self.root.iconify()
        else:
            self.root.withdraw()

    def on_unmap(self, event=None):
        # A normal Windows minimize action should also hide the taskbar window.
        try:
            if self.root.state() == "iconic":
                self.root.after(80, self.hide_to_tray)
        except tk.TclError:
            pass

    # ========================================================
    # CONFIGURATION HELPERS
    # ========================================================

    def resolve_sound_path(self):
        p = self.cfg.get(
            "sound_file",
            DEFAULTS["sound_file"]
        )

        return (
            p if os.path.isabs(p)
            else os.path.join(APP_DIR, p)
        )

    def portable_sound_path(self):
        """Path stored in config.json: relative when the sound is in the
        app folder, so the config does not depend on where it is installed."""
        try:
            rel = os.path.relpath(self.sound_path, APP_DIR)
        except ValueError:  # different drive on Windows
            return self.sound_path
        return self.sound_path if rel.startswith("..") else rel

    # ========================================================
    # SOUND FILE
    # ========================================================

    def choose_sound(self):
        path = filedialog.askopenfilename(
            filetypes=[("WAV audio", "*.wav")]
        )

        if path:
            self.stop_chime()

            self.sound_path = path
            self.cfg["sound_file"] = self.portable_sound_path()

            self.sound_label.config(
                text=f"Sound: {os.path.basename(path)}"
            )

            self.save(silent=True)

    # ========================================================
    # VOLUME CONTROL
    # ========================================================

    def change_volume(self, value):
        if self.audio_ready:
            try:
                pygame.mixer.music.set_volume(
                    float(value)
                )
            except pygame.error:
                pass

    # ========================================================
    # SAVE SETTINGS
    # ========================================================

    def save(self, silent=False):

        try:
            activate = int(self.activate_var.get())
            deactivate = int(self.deactivate_var.get())

        except (ValueError, tk.TclError):
            messagebox.showwarning(
                "Invalid settings",
                "Enter valid whole-number speed thresholds."
            )
            return

        if deactivate >= activate:
            messagebox.showwarning(
                "Check thresholds",
                "Deactivate speed must be lower than activate speed."
            )
            return

        self.cfg.update({
            "activate_kmh": activate,
            "deactivate_kmh": deactivate,
            "volume": float(self.volume_var.get()),
            "sound_file": self.portable_sound_path()
        })

        save_config(self.cfg)

        if not silent:
            self.status.config(
                text="SETTINGS SAVED"
            )

            self.root.after(
                1200,
                self.update_status
            )

    # ========================================================
    # STATUS
    # ========================================================

    def update_status(self):
        self.status.config(
            text="ENABLED" if self.enabled else "DISABLED",
            foreground="#187a35" if self.enabled else "#a33"
        )

    # ========================================================
    # ENABLE / DISABLE
    # ========================================================

    def toggle(self):
        self.enabled = not self.enabled

        if not self.enabled:
            self.stop_chime()

        self.toggle_button.config(
            text="Disable" if self.enabled else "Enable"
        )

        self.update_status()

    # ========================================================
    # AUDIO PLAYBACK
    # ========================================================

    def play_chime(self):

        if not os.path.isfile(self.sound_path):
            messagebox.showwarning(
                "Missing sound",
                "Choose a WAV chime file first."
            )
            return False

        if not self.audio_ready:
            messagebox.showerror(
                "Audio error",
                self.audio_error or "Audio system is unavailable."
            )
            return False

        try:
            self.cancel_pending_stop()
            try:
                data, self.cycle_ms = boosted_wav(self.sound_path)
            except (OSError, wave.Error, EOFError):
                data, self.cycle_ms = None, 1000

            if data is not None:
                pygame.mixer.music.load(io.BytesIO(data), "wav")
            else:
                pygame.mixer.music.load(self.sound_path)

            pygame.mixer.music.set_volume(
                float(self.volume_var.get())
            )

            # -1 means infinite loop
            pygame.mixer.music.play(-1)
            self.play_started = time.monotonic()

            return True

        except (pygame.error, OSError) as e:
            messagebox.showerror(
                "Audio error",
                str(e)
            )
            return False

    def test_sound(self):
        # Exactly one full cycle.
        if self.play_chime():
            self.stop_at_cycle_end()

    def stop_at_cycle_end(self):
        """Stop the chime when the current "kin-kon" cycle is complete."""
        if self.stop_job is not None or self.play_started is None:
            return
        elapsed_ms = int(1000 * (time.monotonic() - self.play_started))
        remaining = self.cycle_ms - (elapsed_ms % self.cycle_ms)
        self.stop_job = self.root.after(remaining, self.finish_cycle_stop)

    def finish_cycle_stop(self):
        self.stop_job = None
        self.stop_chime()
        self.log_event("CHIME END")

    def cancel_pending_stop(self):
        if self.stop_job is not None:
            try:
                self.root.after_cancel(self.stop_job)
            except tk.TclError:
                pass
            self.stop_job = None

    def stop_chime(self):
        """Immediate stop (disable, quit, sound change)."""
        self.cancel_pending_stop()
        self.play_started = None
        if self.audio_ready:
            try:
                pygame.mixer.music.stop()
            except pygame.error:
                pass

        self.alarming = False

    # ========================================================
    # GAME FEED
    # ========================================================

    @staticmethod
    def kmh(msg):
        return 3.6 * float(msg.get("speed") or 0)

    @staticmethod
    def chime_allowed(msg):
        """Only while the player drives: no chime in menus, pause, replays,
        cutscenes, Photo Mode or while the game drives the car."""
        return bool(msg.get("car")) and bool((msg.get("state") or {}).get("driving"))

    def feed_ok(self):
        return time.monotonic() - self.feed_seen < 1.0

    def feed_text(self):
        if self.feed_server.error:
            return f"Game feed: error, {self.feed_server.error}"
        if self.feed_server.clients == 0:
            return "Game feed: waiting for the browser extension (open the game in Chrome)"
        if not self.feed_ok() or self.feed_last is None:
            return "Game feed: extension connected, waiting for the game (press Play)"
        m = self.feed_last
        state = m.get("state") or {}
        if not m.get("car"):
            return "Game feed: live, no car in the world"
        race = m.get("race") or {}
        if state.get("race") and race.get("kind") not in (None, "", "none"):
            where = str(race.get("kind"))
            if race.get("laps"):
                where += f", lap {race.get('lap')}/{race.get('laps')}"
        else:
            where = "free roam" if state.get("roam") else "—"
        for flag in ("paused", "replay", "photo", "cutscene", "countdown", "autopilot", "finished"):
            if state.get(flag):
                where += f" ({flag})"
                break
        return f"Game feed: live • {m.get('carModel') or '?'} • {where}"

    def thresholds(self):
        try:
            return int(self.activate_var.get()), int(self.deactivate_var.get())
        except (tk.TclError, ValueError):
            return None

    def update_chime(self, speed):
        if not self.enabled:
            return
        limits = self.thresholds()
        if limits is None:
            return
        activate, deactivate = limits
        if not self.alarming and speed >= activate:
            self.alarming = self.play_chime()
            if self.alarming:
                self.log_event("ALARM ON")
            else:
                self.toggle()  # cannot play: disarm instead of retrying every frame
        elif self.alarming and self.stop_job is not None and speed >= activate:
            # Back above the threshold before the cycle ended: keep ringing.
            self.cancel_pending_stop()
            self.log_event("ALARM KEPT")
        elif self.alarming and self.stop_job is None and speed <= deactivate:
            self.stop_at_cycle_end()
            self.log_event("ALARM OFF")

    def update_lamps(self, m, now):
        """IMPACT lamp state from a feed message."""
        # Recent height and time in the air, to recognise landings.
        if m.get("airborne"):
            self.air_until = now + 0.5
        pos = m.get("pos") or []
        if len(pos) >= 3:
            self.heights.append((now, float(pos[2])))
            while self.heights and now - self.heights[0][0] > 0.4:
                self.heights.popleft()

        events = m.get("events") or {}
        impacts = events.get("impacts")
        if impacts is not None:
            if self.last_impacts is not None and impacts > self.last_impacts:
                dv = float(events.get("impactDv") or 0)
                landed = self.last_landings is not None and (events.get("landings") or 0) > self.last_landings
                reason = self.not_a_hit(events.get("impactDir"), landed, now)
                self.log_event(f"IMPACT dv={dv:.1f} dir={self.dir_text(events.get('impactDir'))}"
                               + (f" ({reason})" if reason else ""))
                ignored = reason is not None and self.cfg.get("impact_ignore_bumps", True)
                sensitive = self.cfg.get("impact_mode") == "sensitive"
                if not ignored and (sensitive or dv >= float(self.cfg.get("impact_threshold_mps", 6.0))):
                    self.impact_until = now + 1.5
            self.last_impacts = impacts
        self.last_landings = events.get("landings", self.last_landings)

    def not_a_hit(self, direction, landed, now):
        """"landing" or "bump" when a contact is the ground, not a wall or a
        car; None for a real hit.

        landing: the game counted a landing, the car was in the air less than
        0.5 s ago, or it was coming down faster than 4 m/s.
        bump: the push was 30 degrees or more off the horizontal (car axes:
        x forward, y left, z up).
        """
        if landed or now < self.air_until:
            return "landing"
        if len(self.heights) >= 2:
            (t0, z0), (t1, z1) = self.heights[0], self.heights[-1]
            if t1 - t0 > 0.1 and (z1 - z0) / (t1 - t0) < -4.0:
                return "landing"
        try:
            x, y, z = (float(v) for v in direction[:3])
        except (TypeError, ValueError):
            return None
        return "bump" if abs(z) >= 0.5 else None

    @staticmethod
    def dir_text(direction):
        try:
            return ",".join(f"{float(v):.2f}" for v in direction[:3])
        except (TypeError, ValueError):
            return "?"

    def auto_log(self, m):
        """Log each race from its start to its finish (if enabled), unless
        logging was already on."""
        state = m.get("state") or {}
        kind = str((m.get("race") or {}).get("kind") or "none")
        # The Dyno Shop's run counts as an event, but the car does not move.
        in_race = bool(state.get("race")) and kind not in ("none", "dyno") and not state.get("finished")
        if in_race and not self.in_race and self.speed_log is None and self.cfg.get("auto_log_races", True):
            self.start_logging(tag=kind)
            self.auto_logging = self.speed_log is not None
        elif not in_race and self.in_race and self.auto_logging:
            self.stop_logging()
        self.in_race = in_race

    def brightness(self):
        """Dashboard brightness: dimmed at night (from the game's view feed)."""
        dim = max(0, min(80, int(self.cfg.get("night_dim", 30)))) / 100
        if not dim or self.view_info is None or time.monotonic() - self.view_info[1] > 5:
            return 1.0
        v = self.view_info[0]
        if not v.get("daytime"):
            night = 1.0                      # the game's own night
        else:
            # Full day with the sun 3 degrees up, full night 3 degrees down.
            night = max(0.0, min(1.0, (0.05 - float(v.get("sunElev") or 0)) / 0.1))
        return round(1 - dim * night, 2)

    def feed_loop(self):
        if not self.running:
            return

        # Only the Tk thread updates widgets or starts/stops audio.
        latest = None
        try:
            while True:
                _, msg, stamp, wall = self.feed_results.get_nowait()
                if msg.get("feed") == "view":
                    self.view_info = (msg, stamp)   # time of day, about once a second
                    continue
                latest, self.feed_seen = msg, stamp
                self.log_feed(wall, msg)
        except queue.Empty:
            pass

        now = time.monotonic()
        if latest is not None:
            self.feed_last = latest
            speed = self.kmh(latest)
            self.last_speed = round(speed)
            self.update_lamps(latest, now)
            self.auto_log(latest)
            self.chart.add(now, self.last_speed, self.alarming)
            # Outside driving (pause, menu...), the chime stops after its cycle.
            self.update_chime(speed if self.chime_allowed(latest) else 0)
            gear = latest.get("gear")
            gear = {-1: "R", 0: "N"}.get(gear, gear)
            self.speed_label.config(
                text=f"Speed: {self.last_speed} km/h   gear {gear}, {float(latest.get('rpm') or 0):.0f} rpm")
        elif not self.feed_ok():
            if self.alarming:
                self.update_chime(0)  # feed lost: stop after the cycle
            if self.last_speed is not None:
                self.last_speed = None
                self.speed_label.config(text="Speed: — km/h")

        self.feed_label.config(text=self.feed_text())

        if self.chart_visible and (latest is not None or now - self.last_chart_draw > 1.0):
            self.last_chart_draw = now
            limits = self.thresholds()
            if limits:
                self.chart.draw(*limits)
        self.refresh_indicators()

        self.root.after(50, self.feed_loop)

    # ========================================================
    # VIEWS: compact overlay, normal window, extended (live chart)
    # ========================================================

    def set_view(self, view):
        """normal: main window; compact: dashboard only; extended: both."""
        if not self.running:
            return
        self.view = view
        self.view_var.set(view)
        if self.cfg.get("view") != view:
            self.cfg["view"] = view
            save_config(self.cfg)
        if view in ("compact", "extended"):
            if self.overlay is None:
                self.overlay = DashOverlay(self)
        elif self.overlay is not None:
            self.overlay.destroy()
            self.overlay = None
        if view in ("normal", "extended"):
            self.root.deiconify()
            self.root.state("normal")
            self.root.lift()
        else:
            self.hide_to_tray()
        self.refresh_indicators()

    def cycle_view(self):
        """Hotkey: compact -> normal -> extended -> compact."""
        self.set_view({"compact": "normal", "normal": "extended", "extended": "compact"}[self.view])

    def show_compact(self):
        self.set_view("compact")

    def close_overlay(self):
        self.set_view("normal")

    def hide_all(self):
        """Dashboard closed and main window in the tray (the chime keeps working)."""
        if self.overlay is not None:
            self.overlay.destroy()
            self.overlay = None
        self.view = "normal"
        self.view_var.set("normal")
        self.cfg["view"] = "normal"
        save_config(self.cfg)
        self.hide_to_tray()

    def percent_box(self, parent, label, key, low, high, apply):
        """Label + spinbox for a whole percent setting saved in config.json."""
        var = tk.StringVar(value=str(int(self.cfg.get(key, DEFAULTS[key]))))

        def commit(*_):
            try:
                value = max(low, min(high, int(float(var.get()))))
            except (ValueError, tk.TclError):
                value = int(self.cfg.get(key, DEFAULTS[key]))
            var.set(str(value))
            if value != self.cfg.get(key):
                self.cfg[key] = value
                save_config(self.cfg)
                apply()

        ttk.Label(parent, text=label).pack(side="left")
        box = ttk.Spinbox(parent, from_=low, to=high, increment=1, width=4, textvariable=var, command=commit)
        box.pack(side="left", padx=(4, 0))
        box.bind("<Return>", commit)
        box.bind("<FocusOut>", commit)
        ttk.Label(parent, text="%").pack(side="left", padx=(2, 12))
        return var

    def apply_opacity(self):
        if self.overlay is not None:
            self.overlay.set_opacity(self.cfg["overlay_opacity"])

    def apply_lock(self):
        self.cfg["overlay_locked"] = bool(self.lock_var.get())
        save_config(self.cfg)
        if self.overlay is not None:
            self.overlay.locked.set(self.cfg["overlay_locked"])

    def apply_auto_log(self):
        self.cfg["auto_log_races"] = bool(self.auto_log_var.get())
        save_config(self.cfg)

    def nos_decimals(self):
        try:
            return max(1, min(3, int(self.cfg.get("nos_decimals", 1))))
        except (TypeError, ValueError):
            return 1

    def set_nos_decimals(self):
        self.cfg["nos_decimals"] = int(self.nos_decimals_var.get())
        save_config(self.cfg)

    def set_impact_mode(self):
        self.cfg["impact_mode"] = self.impact_var.get()
        save_config(self.cfg)

    def apply_scale(self):
        try:
            percent = max(25, min(400, int(float(self.scale_var.get()))))
        except (ValueError, tk.TclError):
            percent = int(self.cfg.get("dash_scale", 100))
        self.scale_var.set(str(percent))
        if percent != self.cfg.get("dash_scale"):
            self.cfg["dash_scale"] = percent
            save_config(self.cfg)
            if self.overlay is not None:
                self.overlay.set_scale(percent)

    def toggle_chart(self, show=None):
        self.chart_visible = (not self.chart_visible) if show is None else show
        if self.chart_visible:
            self.chart.canvas.pack(fill="x", pady=(12, 0))
            self.chart.draw(int(self.activate_var.get()), int(self.deactivate_var.get()))
        else:
            self.chart.canvas.pack_forget()
        self.fit_window()
        self.chart_button.config(text="Hide live chart" if self.chart_visible else "Show live chart")

    def fit_window(self):
        """Resize the main window to its content (chart shown or not)."""
        self.root.update_idletasks()
        height = self.root.winfo_reqheight()
        self.root.minsize(460, height)
        self.root.geometry(f"460x{height}")

    def dash_data(self):
        """Everything the compact view shows, rounded so that it is redrawn
        only when something visible changes."""
        m = self.feed_last if self.feed_ok() else None
        feed = bool(m and m.get("car"))
        now = time.monotonic()
        if m is None:
            message = "NO GAME FEED"
        elif not feed:
            message = "NO CAR"
        else:
            message = ""
        m = m or {}
        num = lambda key: float(m.get(key) or 0)
        return {
            "feed": feed, "message": message,
            "speed": self.last_speed if feed and self.last_speed is not None else 0,
            "rpm": round(num("rpm"), -1), "rpm_max": num("rpmMax"), "redline": num("rpmRedline"),
            "gear": int(m.get("gear") or 0),
            "throttle": round(num("throttle"), 1), "brake": round(num("brake"), 1),
            "handbrake": num("handbrake") > 0.5,
            "nitrous": round(num("nitrous"), 3), "nos_cap": self.nos_cap,
            "nos_decimals": self.nos_decimals(),
            "nitrous_on": bool(m.get("nitrousOn")),
            "impact": now < self.impact_until,
            "ringing": self.alarming, "armed": self.enabled, "rec": self.speed_log is not None,
            **self.future_lamps(m, now),
            "brightness": self.brightness(),
        }

    @staticmethod
    def future_lamps(m, now):
        """Turn signals, headlights and turbo boost. U2Revived's feed does not
        send them (yet): these are the fields asked for to its developer
        (see FEED_REQUEST.md). Until then the lamps stay unlit."""
        signals = m.get("signals") or {}
        hazards = bool(signals.get("hazards"))
        blink = int(now * 2.8) % 2 == 0          # about 1.4 flashes per second
        boost = m.get("boost")
        return {
            "signal_left": (bool(signals.get("left")) or hazards) and blink,
            "signal_right": (bool(signals.get("right")) or hazards) and blink,
            "lights": int(m.get("lights") or 0),
            "boost": round(float(boost), 2) if isinstance(boost, (int, float)) else -1,
        }

    def refresh_indicators(self):
        if self.overlay is not None:
            self.overlay.update(self.dash_data())

    # ========================================================
    # SPEED LOGGING
    # ========================================================

    def toggle_logging(self):
        if self.speed_log is None:
            self.start_logging()
        else:
            self.stop_logging()

    def start_logging(self, tag=None):
        if self.speed_log is not None:
            return
        try:
            os.makedirs(LOG_DIR, exist_ok=True)
            name = datetime.now().strftime("speed_%Y-%m-%d_%H-%M-%S")
            name += f"_{re.sub(r'[^a-z0-9]', '', tag.lower())}.log" if tag else ".log"
            self.log_path = os.path.join(LOG_DIR, name)
            self.speed_log = open(self.log_path, "w", encoding="utf-8", buffering=1)
            self.speed_log.write(
                "# overspeed_companion speed log (source: U2Revived game feed)\n"
                f"# settings: activate_kmh={self.activate_var.get()} "
                f"deactivate_kmh={self.deactivate_var.get()}\n"
                + LOG_HEADER
            )
        except OSError as e:
            self.speed_log = None
            self.log_label.config(text=f"Logging error: {e}")
            return
        self.prune_logs()
        self.log_button.config(text="Stop logging")
        self.log_label.config(text=f"Logging to logs/{os.path.basename(self.log_path)}")
        self.refresh_indicators()

    def log_feed(self, wall, m):
        """One line per game frame, at most `log_hz` lines per second."""
        if self.speed_log is None:
            return
        if wall - self.last_log_wall < 1.0 / max(1, float(self.cfg.get("log_hz", 20))):
            return
        self.last_log_wall = wall
        race = m.get("race") or {}
        pos = (m.get("pos") or [0, 0, 0]) + [0, 0, 0]
        state = ",".join([k for k, v in (m.get("state") or {}).items() if v]
                         + (["airborne"] if m.get("airborne") else []))
        num = lambda v, f="{:.2f}": f.format(float(v or 0))
        try:
            self.write_log_line(wall, (
                num(self.kmh(m), "{:.1f}"), "",
                num(m.get("distance"), "{:.1f}"),
                *(num(c) for c in pos[:3]),
                str(race.get("kind") or ""), str(race.get("lap") or 0), num(race.get("lapTime"), "{:.3f}"),
                num(m.get("rpm"), "{:.0f}"), str(m.get("gear", "")),
                num(m.get("throttle")), num(m.get("brake")), state,
            ))
        except (TypeError, ValueError):
            pass

    def log_event(self, event, speed=None):
        if self.speed_log is None:
            return
        speed = self.last_speed if speed is None else speed
        self.write_log_line(time.time(), ("" if speed is None else f"{speed:.1f}", event))

    def write_log_line(self, wall, fields):
        stamp = datetime.fromtimestamp(wall).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        try:
            self.speed_log.write(stamp + "\t" + "\t".join(fields) + "\n")
        except OSError:
            self.speed_log = None

    def stop_logging(self):
        self.auto_logging = False
        if self.speed_log is not None:
            try:
                self.speed_log.close()
            except OSError:
                pass
        self.speed_log = None
        self.log_button.config(text="Start logging")
        if self.log_path:
            self.log_label.config(text=f"Logging: off (last: logs/{os.path.basename(self.log_path)})")
        self.refresh_indicators()

    def prune_logs(self):
        """Keep only the `log_keep` most recent log files."""
        keep = max(1, int(self.cfg.get("log_keep", 20)))
        files = sorted(glob.glob(os.path.join(LOG_DIR, "speed_*.log")))
        for old in files[:-keep]:
            if old != self.log_path:
                try:
                    os.remove(old)
                except OSError:
                    pass

    # ========================================================
    # SHUTDOWN
    # ========================================================

    def close(self):

        self.running = False

        self.stop_chime()

        self.stop_hotkeys()

        if self.audio_ready:
            try:
                pygame.mixer.quit()
            except pygame.error:
                pass

        if self.tray_icon is not None:
            # stop() can block on Linux: never let it hang the shutdown.
            threading.Thread(target=self.tray_icon.stop, daemon=True).start()

        self.stop_logging()
        if self.overlay is not None:
            self.overlay.destroy()

        self.root.destroy()


# ============================================================
# APPLICATION ENTRY POINT
# ============================================================

def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Overspeed Companion for U2Revived: a 1980s-style speed chime "
                    "and speed logger for Underground 2 Revived (nfsu2.xyz)."
    )
    parser.add_argument("--enable", action="store_true",
                        help="arm the chime at start")
    parser.add_argument("--log", action="store_true",
                        help="start logging speed readings at start (logs/ folder)")
    parser.add_argument("--view", choices=("normal", "compact", "extended"),
                        help="normal: main window; compact: always-on-top dashboard only; "
                             "extended: both (default: the last view used)")
    parser.add_argument("--chart", action="store_true",
                        help="show the live speed chart in the main window")
    return parser.parse_args(argv)


if __name__ == "__main__":

    args = parse_args()

    root = tk.Tk()

    app = ChimeApp(root)

    if args.enable:
        app.toggle()
    if args.log:
        app.start_logging()
    if args.chart:
        app.toggle_chart(True)
    view = args.view or app.cfg.get("view", "normal")
    if view in ("compact", "extended"):
        root.after(300, lambda: app.set_view(view))

    # Quit cleanly on SIGTERM (sent by the launcher when the game closes).
    import signal
    signal.signal(signal.SIGTERM, lambda *_: root.after(0, app.close))

    def _tick():  # periodic wake-up so Python can run the signal handler
        root.after(250, _tick)
    _tick()

    root.mainloop()

    # Background threads (tray, hotkeys) must not keep the process alive.
    os._exit(0)
