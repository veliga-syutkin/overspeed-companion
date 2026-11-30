// The "kin-kon" chime: plays in a loop above the threshold, and, like the
// mechanical chime, a cycle is never cut: a stop waits for the end of the
// current cycle, and is cancelled if the speed goes back above the threshold.
'use strict';

OC.chime = {
  ctx: null,
  buffer: null,
  boost: 1,
  gain: null,
  source: null,
  startedAt: 0,      // audio clock when the loop started
  stopTimer: null,   // pending stop at the end of the cycle
  ringing: false,
  onEvent: () => {}, // (event) for the log: ALARM ON / ALARM OFF / CHIME END / ALARM KEPT

  // The page must have had a click or a key press before sound can play.
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
      this.applyVolume();
      this.load();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this.catchUp()).catch(() => {});
    }
  },

  // The chime should be ringing but the sound could not start yet (sound not
  // loaded, or not allowed before a click): start it now.
  catchUp() {
    if (this.ringing && !this.source && this.stopTimer === null) this.play();
  },

  async load() {
    if (!this.ctx) return;
    try {
      let bytes;
      const custom = OC.settings.customSound;
      if (custom && custom.data) {
        bytes = Uint8Array.from(atob(custom.data), (c) => c.charCodeAt(0)).buffer;
      } else {
        const response = await fetch(OC.api.runtime.getURL('sounds/kinkon-chime-strong.wav'));
        bytes = await response.arrayBuffer();
      }
      const buffer = await this.ctx.decodeAudioData(bytes);
      // Up to twice as loud, never beyond the point where it would clip.
      let peak = 0;
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
      }
      this.boost = peak > 0 ? Math.min(2, 1 / peak) : 1;
      this.buffer = buffer;
      this.applyVolume();
      this.catchUp();
    } catch (e) {
      console.warn('[Overspeed Companion] sound not loaded:', e);
      this.buffer = null;
    }
  },

  applyVolume() {
    if (this.gain) this.gain.gain.value = OC.settings.volume * this.boost;
  },

  get cycle() { return this.buffer ? this.buffer.duration : 1.37; },

  play() {
    this.unlock();
    if (!this.buffer || this.ctx.state !== 'running') return false;
    if (this.source) { try { this.source.stop(); } catch (e) { /* stopped */ } }
    this.cancelStop();
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.loop = true;
    source.connect(this.gain);
    source.start();
    this.source = source;
    this.startedAt = this.ctx.currentTime;
    return true;
  },

  // Stop when the current cycle is complete.
  stopAtCycleEnd() {
    if (this.stopTimer !== null) return;
    // No sound playing (not allowed yet): the lamp goes off at once.
    const remaining = this.source ? this.cycle - ((this.ctx.currentTime - this.startedAt) % this.cycle) : 0;
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      this.stopNow();
      this.onEvent('CHIME END');
    }, remaining * 1000);
  },

  cancelStop() {
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  },

  stopNow() {
    this.cancelStop();
    if (this.source) {
      try { this.source.stop(); } catch (e) { /* already stopped */ }
      this.source = null;
    }
    this.ringing = false;
  },

  // One full cycle.
  test() {
    if (this.play()) {
      this.ringing = true;
      this.stopAtCycleEnd();
    }
  },

  // The lamp follows the speed even when the browser does not allow sound
  // yet (no click or key press in the page since it loaded).

  // Called with the speed for each new reading (0 outside driving).
  update(kmh) {
    const s = OC.settings;
    if (!s.armed) return;
    if (!this.ringing && kmh >= s.activateKmh) {
      this.ringing = true;
      this.play();
      this.onEvent('ALARM ON');
    } else if (this.ringing && this.stopTimer !== null && kmh >= s.activateKmh) {
      this.cancelStop();                      // back above: keep ringing, no gap
      this.onEvent('ALARM KEPT');
    } else if (this.ringing && this.stopTimer === null && kmh <= s.deactivateKmh) {
      this.stopAtCycleEnd();
      this.onEvent('ALARM OFF');
    }
  },
};

OC.onChange((changes) => {
  if ('volume' in changes) OC.chime.applyVolume();
  if ('customSound' in changes) OC.chime.load();
  if ('armed' in changes && !changes.armed) OC.chime.stopNow();
});
