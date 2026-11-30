// Forwards car-feed messages from the game tab(s) to the Overspeed Companion app, which
// listens on this computer only (127.0.0.1). If the app is not running, the
// messages are dropped and the connection is retried every few seconds.
'use strict';

const APP_URL = 'ws://127.0.0.1:47086/';
const RETRY_MS = 3000;

let socket = null;
let open = false;
let retryTimer = null;
const ports = new Set();

function openSocket() {
  if (socket || !ports.size) return;
  socket = new WebSocket(APP_URL);
  socket.onopen = () => { open = true; };
  socket.onclose = () => {
    socket = null;
    open = false;
    if (ports.size && !retryTimer) {
      retryTimer = setTimeout(() => { retryTimer = null; openSocket(); }, RETRY_MS);
    }
  };
  socket.onerror = () => { /* onclose follows */ };
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'car-feed') return;
  ports.add(port);
  openSocket();
  port.onMessage.addListener((msg) => {
    if (open) socket.send(JSON.stringify(msg));
  });
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size && socket) socket.close();
  });
});
