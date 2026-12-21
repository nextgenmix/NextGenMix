'use strict';

const { app, BrowserWindow, Menu, screen, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WWW_DIR = path.join(__dirname, 'www');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT) || 4173;
const LOCAL_URL = `http://127.0.0.1:${PORT}`;
const ICON_PATH = path.join(WWW_DIR, 'icons', 'icon-512.png');

// Arka planda metre/RTA ve zamanlayıcıların uyku moduna düşmesini engelle
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// Cihaz / Ekran boyut profilleri (Chrome/Firefox Responsive Mode benzeri)
const DEVICE_PRESETS = [
  { id: 'tablet-10',   label: 'Android Tablet 10" (1280×800)',        w: 1280, h: 800, accel: 'Ctrl+1' },
  { id: 'tablet-11',   label: 'Android Tablet 16:9 (1280×720)',       w: 1280, h: 720, accel: 'Ctrl+2' },
  { id: 'ipad',        label: 'iPad Yatay (1024×768)',                w: 1024, h: 768, accel: 'Ctrl+3' },
  { id: 'ipad-pro',    label: 'iPad Pro 11" (1194×834)',              w: 1194, h: 834, accel: 'Ctrl+4' },
  { id: 'phone-lg',    label: 'Telefon Yatay — iPhone 14/15 (844×390)', w: 844, h: 390, accel: 'Ctrl+5' },
  { id: 'phone-se',    label: 'Telefon Yatay — iPhone SE (667×375)',  w: 667,  h: 375, accel: 'Ctrl+6' },
  { id: 'pc-wide',     label: 'PC Geniş Pencere (1600×900)',          w: 1600, h: 900, accel: 'Ctrl+7' },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf':  'font/ttf',
  '.mp3':  'audio/mpeg',
  '.wav':  'audio/wav',
  '.ogg':  'audio/ogg',
  '.txt':  'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let mainWindow = null;
let staticServer = null;
let activePresetId = 'tablet-10';

/**
 * Mevcut www/ arayüzünü 0.0.0.0:4173 üzerinde yayınlayan hafif dahili HTTP sunucusu.
 * Böylece Electron açıkken aynı ağdaki tarayıcı ve telefonlar da erişmeye devam eder.
 * Port zaten kullanılıyorsa (ör. `npm run www:serve` çalışıyorsa) mevcut sunucuya bağlanır.
 */
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', LOCAL_URL);
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === '/' || relPath === '') relPath = '/index.html';

        const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
        let filePath = path.join(WWW_DIR, safePath);

        // Path traversal koruması
        if (!filePath.startsWith(WWW_DIR)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        fs.stat(filePath, (err, stat) => {
          if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not Found');
            return;
          }

          if (stat.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
          }

          const ext = path.extname(filePath).toLowerCase();
          const contentType = MIME_TYPES[ext] || 'application/octet-stream';

          res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': 'no-cache',
          });

          if (req.method === 'HEAD') {
            res.end();
            return;
          }

          const stream = fs.createReadStream(filePath);
          stream.on('error', () => {
            if (!res.headersSent) res.writeHead(500);
            res.end();
          });
          stream.pipe(res);
        });
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
      }
    });

    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        // 4173 zaten aktif (ör. www:serve) -> mevcut sunucuyu kullan
        resolve(null);
        return;
      }
      reject(err);
    });

    server.listen(PORT, HOST, () => {
      resolve(server);
    });
  });
}

function waitForServer(url, timeoutMs = 8000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Sunucu ${timeoutMs}ms içinde hazır olmadı: ${url}`));
          return;
        }
        setTimeout(attempt, 120);
      });
      req.setTimeout(1000, () => req.destroy());
    };
    attempt();
  });
}

function updateWindowTitle(win, customLabel) {
  if (!win || win.isDestroyed()) return;
  const [cw, ch] = win.getContentSize();
  const suffix = customLabel ? `${customLabel}` : `${cw}×${ch}`;
  win.setTitle(`NextGen Mix — ${suffix}`);
}

function applyDevicePreset(win, preset) {
  if (!win || win.isDestroyed()) return;
  activePresetId = preset.id;

  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMaximized()) win.unmaximize();

  // Monitör çalışma alanını aşarsa sığacak maksimuma ölçekle
  const { width: workW, height: workH } = screen.getDisplayMatching(win.getBounds()).workAreaSize;
  const targetW = Math.min(preset.w, Math.max(560, workW - 24));
  const targetH = Math.min(preset.h, Math.max(340, workH - 48));

  win.setContentSize(targetW, targetH);
  win.center();
  updateWindowTitle(win, preset.label);
}

function toggleMaximize(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMaximized()) {
    win.unmaximize();
  } else {
    activePresetId = 'maximized';
    win.maximize();
    updateWindowTitle(win, 'PC Pencere (Ekranı Kapla)');
  }
}

function toggleFullScreen(win) {
  if (!win || win.isDestroyed()) return;
  const next = !win.isFullScreen();
  win.setFullScreen(next);
  if (next) {
    activePresetId = 'fullscreen';
    updateWindowTitle(win, 'PC Tam Ekran');
  } else {
    updateWindowTitle(win);
  }
}

async function getRendererDemoState(win) {
  if (!win || win.isDestroyed()) return false;
  try {
    return Boolean(await win.webContents.executeJavaScript('Boolean(window.NG && window.NG.isDemoActive && window.NG.isDemoActive())', true));
  } catch {
    return false;
  }
}

function toggleRendererDemo(win, forceState) {
  if (!win || win.isDestroyed()) return;
  const code = typeof forceState === 'boolean'
    ? `window.NG && window.NG.setDemoMode && window.NG.setDemoMode(${forceState})`
    : `window.NG && window.NG.setDemoMode && window.NG.setDemoMode(!window.NG.isDemoActive())`;
  win.webContents.executeJavaScript(code, true).catch(() => {});
}

function buildContextMenu(win, params, isDemoOn) {
  const sizeSubmenu = [
    ...DEVICE_PRESETS.map((preset) => ({
      label: preset.label,
      type: 'radio',
      checked: activePresetId === preset.id && !win.isFullScreen() && !win.isMaximized(),
      accelerator: preset.accel,
      click: () => applyDevicePreset(win, preset),
    })),
    { type: 'separator' },
    {
      label: 'PC Ekranı Kapla (Maximize)',
      type: 'radio',
      checked: win.isMaximized() && !win.isFullScreen(),
      accelerator: 'Ctrl+8',
      click: () => toggleMaximize(win),
    },
    {
      label: 'PC Tam Ekran (F11)',
      type: 'checkbox',
      checked: win.isFullScreen(),
      accelerator: 'F11',
      click: () => toggleFullScreen(win),
    },
  ];

  const zoomPercent = Math.round(win.webContents.getZoomFactor() * 100);
  const zoomSubmenu = [
    {
      label: 'Yakınlaştır (+10%)',
      accelerator: 'Ctrl+Plus',
      click: () => win.webContents.setZoomFactor(Math.min(2.0, +(win.webContents.getZoomFactor() + 0.1).toFixed(2))),
    },
    {
      label: 'Uzaklaştır (-10%)',
      accelerator: 'Ctrl+-',
      click: () => win.webContents.setZoomFactor(Math.max(0.5, +(win.webContents.getZoomFactor() - 0.1).toFixed(2))),
    },
    {
      label: `Varsayılan (%100) [Şu an: %${zoomPercent}]`,
      accelerator: 'Ctrl+0',
      click: () => win.webContents.setZoomFactor(1.0),
    },
  ];

  return Menu.buildFromTemplate([
    {
      label: isDemoOn ? 'Demo Modu (AÇIK — Kapat)' : 'Demo Modu (KAPALI — Aç)',
      type: 'checkbox',
      checked: Boolean(isDemoOn),
      accelerator: 'Ctrl+D',
      click: (item) => toggleRendererDemo(win, Boolean(item.checked)),
    },
    { type: 'separator' },
    { label: 'Ekran / Cihaz Boyutu', submenu: sizeSubmenu },
    { label: 'Ölçek / Zoom', submenu: zoomSubmenu },
    { type: 'separator' },
    {
      label: win.isFullScreen() ? 'Tam Ekrandan Çık (F11)' : 'Tam Ekran (F11)',
      click: () => toggleFullScreen(win),
    },
    {
      label: 'Yenile (Ctrl+R)',
      click: () => win.webContents.reload(),
    },
    { type: 'separator' },
    {
      label: 'Öğeyi İncele (DevTools)',
      click: () => {
        win.webContents.inspectElement(params.x, params.y);
        if (win.webContents.isDevToolsOpened()) {
          win.webContents.devToolsWebContents.focus();
        }
      },
    },
    {
      label: 'DevTools Aç / Kapat (F12)',
      click: () => win.webContents.toggleDevTools(),
    },
  ]);
}

function createWindow() {
  const defaultPreset = DEVICE_PRESETS[0]; // 1280×800 Android Tablet 10"
  const { width: workW, height: workH } = screen.getPrimaryDisplay().workAreaSize;
  const initW = Math.min(defaultPreset.w, Math.max(560, workW - 24));
  const initH = Math.min(defaultPreset.h, Math.max(340, workH - 48));

  mainWindow = new BrowserWindow({
    width: initW,
    height: initH,
    minWidth: 560,
    minHeight: 340,
    useContentSize: true,
    center: true,
    show: false,
    backgroundColor: '#05080b',
    darkTheme: true,
    autoHideMenuBar: true,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    title: `NextGen Mix — ${defaultPreset.label}`,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: true,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    updateWindowTitle(mainWindow, defaultPreset.label);
  });

  // Kullanıcı pencereyi elle boyutlandırdığında başlıkta canlı piksel boyutunu göster
  let resizeTimer = null;
  mainWindow.on('resize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isFullScreen() || mainWindow.isMaximized()) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const [cw, ch] = mainWindow.getContentSize();
      const matched = DEVICE_PRESETS.find((p) => p.w === cw && p.h === ch);
      activePresetId = matched ? matched.id : 'custom';
      updateWindowTitle(mainWindow, matched ? matched.label : `${cw}×${ch}`);
    }, 80);
  });

  // Sağ tık bağlam menüsü (Demo Modu, Cihaz Boyutu, Zoom, Tam Ekran, Öğeyi İncele)
  mainWindow.webContents.on('context-menu', async (_event, params) => {
    const isDemoOn = await getRendererDemoState(mainWindow);
    const menu = buildContextMenu(mainWindow, params, isDemoOn);
    menu.popup({ window: mainWindow });
  });

  // Klavye kısayolları: F11 (Tam Ekran), F12 / Ctrl+Shift+I (DevTools), Ctrl+D (Demo), Ctrl+1..8 (Boyut Profilleri), Ctrl+0 (Zoom %100)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    if (input.key === 'F11') {
      event.preventDefault();
      toggleFullScreen(mainWindow);
      return;
    }

    if (input.key === 'F12' || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i')) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
      return;
    }

    if ((input.control || input.meta) && !input.shift && !input.alt) {
      if (input.key.toLowerCase() === 'd') {
        event.preventDefault();
        toggleRendererDemo(mainWindow);
        return;
      }
      const idx = Number(input.key);
      if (idx >= 1 && idx <= DEVICE_PRESETS.length) {
        event.preventDefault();
        applyDevicePreset(mainWindow, DEVICE_PRESETS[idx - 1]);
        return;
      }
      if (input.key === '8') {
        event.preventDefault();
        toggleMaximize(mainWindow);
        return;
      }
      if (input.key === '0') {
        event.preventDefault();
        mainWindow.webContents.setZoomFactor(1.0);
        return;
      }
      if (input.key === '+' || input.key === '=') {
        event.preventDefault();
        mainWindow.webContents.setZoomFactor(Math.min(2.0, +(mainWindow.webContents.getZoomFactor() + 0.1).toFixed(2)));
        return;
      }
      if (input.key === '-') {
        event.preventDefault();
        mainWindow.webContents.setZoomFactor(Math.max(0.5, +(mainWindow.webContents.getZoomFactor() - 0.1).toFixed(2)));
      }
    }
  });

  // Dış bağlantıları varsayılan tarayıcıda aç
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (!url.startsWith(LOCAL_URL)) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(LOCAL_URL);
}

// Tek örnek kilidi: ikinci kez açılırsa mevcut pencereyi öne getir
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      staticServer = await startStaticServer();
      await waitForServer(LOCAL_URL);
      createWindow();
    } catch (err) {
      console.error('[NextGen Mix Electron] Başlatma hatası:', err);
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (staticServer) {
      try {
        staticServer.close();
      } catch {
        // yoksay
      }
      staticServer = null;
    }
  });
}
