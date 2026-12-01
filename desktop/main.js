// Corre+ para computador: abre a versão web do app (pasta web/, gerada pelo
// `expo export -p web`) numa janela própria. Com a janela larga, o app usa o
// modelo desktop, com o menu do lado esquerdo.
const { app, BrowserWindow, protocol, net, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WEB_DIR = path.join(__dirname, 'web');
const ORIGEM = 'app://corre';

// protocolo próprio: a build web usa caminhos absolutos (/_expo/...) e o login
// precisa de uma origem fixa e segura para guardar a sessão
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function arquivoDaRota(urlPedida) {
  // as fontes dos ícones foram movidas de assets/node_modules para assets/_modules (prepare-web.js)
  const pathname = new URL(urlPedida).pathname.replace(/^\/assets\/node_modules\//, '/assets/_modules/');
  const alvo = path.normalize(path.join(WEB_DIR, decodeURIComponent(pathname)));
  // nunca sai da pasta web/ e qualquer rota do app (ex.: /training) abre o index.html
  if (!alvo.startsWith(WEB_DIR)) return path.join(WEB_DIR, 'index.html');
  try {
    if (fs.statSync(alvo).isFile()) return alvo;
  } catch {}
  return path.join(WEB_DIR, 'index.html');
}

function criarJanela() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960, // sempre acima da largura do modelo desktop
    minHeight: 600,
    title: 'Corre+',
    backgroundColor: '#0C1511',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());

  // links externos (Strava, Instagram, patrocinadores…) abrem no navegador
  const externo = (url) => !url.startsWith(ORIGEM);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (externo(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (externo(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  win.loadURL(`${ORIGEM}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle('app', (req) => net.fetch(pathToFileURL(arquivoDaRota(req.url)).toString()));
    criarJanela();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) criarJanela();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
