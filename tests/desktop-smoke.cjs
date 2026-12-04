const { app, session } = require('electron');
const { mkdtempSync, realpathSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { basename, dirname, join } = require('node:path');

const temp = realpathSync(tmpdir());
const profile = realpathSync(mkdtempSync(join(temp, 'chessbook-smoke-')));
const blockStorage = process.argv.includes('--blocked-storage');
app.setPath('userData', profile);
app.on('quit', () => {
  if (dirname(profile) !== temp || !basename(profile).startsWith('chessbook-smoke-')) return;
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium may still hold its cache. */ }
});

const timeout = setTimeout(() => {
  console.error('Desktop startup timed out.');
  app.exit(1);
}, 30000);

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] },
    (_request, respond) => respond({ cancel: true }));
  if (blockStorage) {
    const preload = join(profile, 'deny-storage.cjs');
    writeFileSync(preload, `require('electron').contextBridge.executeInMainWorld({
      func: () => {
        Object.defineProperty(indexedDB, 'open', {
          value() { throw new DOMException('Database unavailable for this test', 'InvalidStateError'); }
        });
      }
    });`);
    session.defaultSession.registerPreloadScript({ type: 'frame', filePath: preload });
  }
});

app.on('browser-window-created', (_event, window) => {
  window.hide();
  window.webContents.once('did-finish-load', async () => {
    try {
      const result = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const deadline = Date.now() + 20000;
        const timer = setInterval(() => {
          const sample = document.querySelector('#master-results')?.textContent ?? '';
          const depth = document.querySelector('#depth')?.textContent;
          const board = document.querySelectorAll('#board .square').length;
          const retry = Boolean(document.querySelector('#retry-library'));
          const saveDisabled = document.querySelector('#save')?.disabled;
          if (sample.includes('15,000 games') && depth === 'Depth 17' && board === 64 && retry === ${blockStorage} && saveDisabled) {
            clearInterval(timer);
            const square = document.querySelector('[data-square="h4"]');
            square.focus();
            const press = (key, shiftKey = false) => square.dispatchEvent(new KeyboardEvent('keydown', {
              key, shiftKey, bubbles: true, cancelable: true
            }));
            if (!press('ArrowUp') || !press('ArrowDown') || document.activeElement !== square) {
              reject(new Error('Up or Down was handled by the board.'));
              return;
            }
            press('ArrowRight', true);
            if (document.activeElement?.dataset.square !== 'a3') {
              reject(new Error('Shift+Right did not reach the next rank.'));
              return;
            }
            const bounds = document.querySelector('#board').getBoundingClientRect();
            const toolbar = document.querySelector('.board-heading').getBoundingClientRect();
            if (bounds.width < 280 || Math.abs(bounds.width - bounds.height) > 1 || toolbar.bottom > innerHeight + 1) {
              reject(new Error('The board or its controls did not fit the desktop viewport.'));
              return;
            }
            const results = document.querySelector('.master-result');
            const segments = [...(results?.querySelectorAll('.master-result-bar span') ?? [])];
            const share = segments.reduce((sum, segment) => sum + Number.parseFloat(segment.style.flexBasis), 0);
            if (segments.length !== 3 || Math.abs(share - 100) > 0.01 || !results.getAttribute('aria-label').includes('White wins')) {
              reject(new Error('Master Games results did not render as a complete, labeled bar.'));
              return;
            }
            resolve({ origin: location.origin, games: 15000, board, boardSize: Math.round(bounds.width), viewport: [innerWidth, innerHeight], depth, retry });
          } else if (Date.now() >= deadline) {
            clearInterval(timer);
            reject(new Error(JSON.stringify({ sample, depth, board, retry, saveDisabled })));
          }
        }, 200);
      })`);
      console.log('Offline desktop startup passed', result);
      clearTimeout(timeout);
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../desktop/main.cjs');
