// The toolbar button shows or hides the panel in the game's tab.
'use strict';

const api = globalThis.browser ?? globalThis.chrome;

api.action.onClicked.addListener((tab) => {
  if (tab && tab.id !== undefined) {
    api.tabs.sendMessage(tab.id, { type: 'toggle-panel' }).catch(() => {
      // Not the game's tab (or not loaded yet): nothing to show.
    });
  }
});

// The analysis page, in a tab of its own.
api.runtime.onMessage.addListener((message) => {
  if (message && message.type === 'open-analysis') {
    api.tabs.create({ url: api.runtime.getURL(`analysis/analysis.html${message.last ? '#last' : ''}`) });
  }
});
