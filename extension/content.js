// Relays the page's official, read-only car feed (see the game's "View and car
// feeds" documentation) to this extension's background worker, which forwards
// it to the Overspeed Companion app on this computer. Nothing else on the page is read.
(() => {
  'use strict';

  let port = null;
  let ready = false;
  let lastView = 0;

  function connect() {
    try {
      port = chrome.runtime.connect({ name: 'car-feed' });
    } catch (e) {
      port = null;            // extension reloaded: this page needs a reload too
      return;
    }
    port.onDisconnect.addListener(() => {
      port = null;
      setTimeout(connect, 1000);   // the background worker was restarted
    });
  }

  function slim(m) {
    // Only what the app uses: no profile-derived fields (carKey).
    const r = m.race || {};
    const ev = m.events || {};
    return {
      frame: m.frame, time: m.time, dt: m.dt,
      state: m.state, car: m.car, carModel: m.carModel,
      speed: m.speed, speedFwd: m.speedFwd, distance: m.distance,
      rpm: m.rpm, rpmRedline: m.rpmRedline, rpmMax: m.rpmMax, gear: m.gear,
      throttle: m.throttle, brake: m.brake, handbrake: m.handbrake,
      nitrous: m.nitrous, nitrousOn: m.nitrousOn, airborne: m.airborne, pos: m.pos,
      // Not in the feed yet (asked for): turn signals, headlights, turbo boost.
      signals: m.signals, lights: m.lights, boost: m.boost,
      race: { kind: r.kind, lap: r.lap, laps: r.laps, lapTime: r.lapTime,
              raceTime: r.raceTime, position: r.position, racers: r.racers },
      events: { impacts: ev.impacts, impactDv: ev.impactDv, impactDir: ev.impactDir, landings: ev.landings },
    };
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    const m = e.data;
    if (m.nfsu2 === 'feed-ready') {
      ready = true;
    } else if (m.nfsu2 === 'car' && port) {
      try { port.postMessage(slim(m)); } catch (err) { /* port closing */ }
    } else if (m.nfsu2 === 'view' && port && performance.now() - lastView > 1000) {
      // Only the time of day (night dimming of the dashboard), once a second.
      lastView = performance.now();
      try {
        port.postMessage({ feed: 'view', daytime: m.daytime, hour: m.hour, sunElev: m.sunElev });
      } catch (err) { /* port closing */ }
    }
  });

  // The page starts listening once it has loaded; 'car-on' is safe to repeat.
  function turnOn() {
    if (ready) return;
    window.postMessage({ nfsu2: 'car-on' }, location.origin);
    window.postMessage({ nfsu2: 'view-on' }, location.origin);
    setTimeout(turnOn, 2000);
  }

  connect();
  turnOn();
})();
