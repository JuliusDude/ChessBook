const { app, BrowserWindow, net, protocol, shell } = require('electron');
const { resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');

const scheme = 'chessbook';
const origin = `${scheme}://app`;
const assets = resolve(__dirname, '..', 'dist');

protocol.registerSchemesAsPrivileged([{
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true }
}]);

function openWindow() {
  const window = new BrowserWindow({
    title: 'ChessBook',
    icon: resolve(__dirname, 'mark.ico'),
    width: 1360,
    height: 950,
    minWidth: 520,
    minHeight: 540,
    backgroundColor: '#11151b',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.removeMenu();
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === `${origin}/credits.txt`) return { action: 'allow' };
    const link = new URL(url);
    if (link.protocol === 'https:' && ['lichess.org', 'database.lichess.org'].includes(link.hostname)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  void window.loadURL(`${origin}/index.html`);
  return window;
}

if (app.requestSingleInstanceLock()) {
  let mainWindow;
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(() => {
    protocol.handle(scheme, request => {
      const url = new URL(request.url);
      if (url.hostname !== 'app') return new Response(null, { status: 404 });
      const filename = resolve(assets, '.' + decodeURIComponent(url.pathname));
      if (!filename.startsWith(assets + sep)) return new Response(null, { status: 404 });
      return net.fetch(pathToFileURL(filename).href);
    });
    mainWindow = openWindow();
  });
  app.on('window-all-closed', () => app.quit());
} else app.quit();
