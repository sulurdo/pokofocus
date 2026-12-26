const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { spawn } = require('child_process');

const COLLAPSED_SIZE = { width: 280, height: 265 };
const EXPANDED_SIZE = { width: 420, height: 645 };

let mainWindow = null;
let blockerWindow = null;
let tray = null;
let monitorProcess = null;
let isPanelOpen = false;
let isQuitting = false;
let dragOffset = null;
let savedAnchor = null;

// Evitar multiples instancias
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  });
}

function getDataPath() {
  return path.join(app.getPath('userData'), 'pokofocus-data.json');
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultState() {
  return {
    petName: 'Mochi',
    petType: 'cat', // 'cat' | 'fox' | 'ghost'
    soundEnabled: true,
    goals: [
      { id: 'goal-welcome-1', text: 'Definir mi objetivo principal de hoy', done: false, createdAt: Date.now() },
      { id: 'goal-welcome-2', text: 'Completar mi primer bloque Pomodoro', done: false, createdAt: Date.now() + 1 }
    ],
    activeGoalId: 'goal-welcome-1',
    pomodoro: {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      sessionsBeforeLongBreak: 4
    },
    monitor: {
      mode: 'always',        // 'always' | 'pomodoro' | 'off'
      strictness: 'strict',  // 'soft' | 'firm' | 'strict'
      graceSeconds: 3,
      strictCountdownSeconds: 4,
      nudgeIntervalSeconds: 18,
      distractions: [
        'youtube',
        'twitch',
        'netflix',
        'tiktok',
        'instagram',
        'twitter',
        'x.com',
        'reddit',
        'facebook',
        'steam',
        'prime video',
        'disney+',
        'discord',
        'whatsapp'
      ]
    },
    stats: {
      dateKey: getTodayKey(),
      pomodorosToday: 0,
      focusMinutesToday: 0,
      goalsDoneToday: 0,
      distractionsResisted: 0,
      distractedSecondsToday: 0
    },
    windowAnchor: null
  };
}

function loadStateFromDisk() {
  const defaults = getDefaultState();
  try {
    const filePath = getDataPath();
    if (!fs.existsSync(filePath)) {
      return defaults;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);

    const merged = {
      ...defaults,
      ...parsed,
      pomodoro: { ...defaults.pomodoro, ...(parsed.pomodoro || {}) },
      monitor: { ...defaults.monitor, ...(parsed.monitor || {}) },
      stats: { ...defaults.stats, ...(parsed.stats || {}) }
    };

    // Asegurar campo strictness para usuarios que ya tenian datos guardados
    if (!['soft', 'firm', 'strict'].includes(merged.monitor.strictness)) {
      merged.monitor.strictness = 'strict';
    }

    const today = getTodayKey();
    if (merged.stats.dateKey !== today) {
      merged.stats = {
        dateKey: today,
        pomodorosToday: 0,
        focusMinutesToday: 0,
        goalsDoneToday: 0,
        distractionsResisted: 0,
        distractedSecondsToday: 0
      };
    }

    if (merged.windowAnchor && typeof merged.windowAnchor.right === 'number' && typeof merged.windowAnchor.bottom === 'number') {
      savedAnchor = merged.windowAnchor;
    }

    return merged;
  } catch (err) {
    console.error('Error leyendo estado:', err);
    return defaults;
  }
}

function saveStateToDisk(state) {
  try {
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return false;
    }
    const filePath = getDataPath();
    const toWrite = {
      ...state,
      windowAnchor: savedAnchor || state.windowAnchor || null
    };
    const serialized = JSON.stringify(toWrite, null, 2);
    if (serialized.length > 262144) {
      return false;
    }
    fs.writeFileSync(filePath, serialized, 'utf8');
    return true;
  } catch (err) {
    console.error('Error guardando estado:', err);
    return false;
  }
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
}

// Genera icono pixel-art 16x16 en PNG para bandeja y ventana
function createTrayIcon() {
  const size = 16;
  const grid = [
    '................',
    '..O..........O..',
    '..OO........OO..',
    '..OOO......OOO..',
    '..OOOOOOO.OOOO..',
    '..OOOOOOOOOOOO..',
    '.OOOOOOOOOOOOOO.',
    '.OOODDOOOODDOOO.',
    '.OOODDOOOODDOOO.',
    '.OOOOOOPPOOOOOO.',
    '.OOOCCOOOOCCOOO.',
    '..OOOOOOOOOOOO..',
    '...OOOOOOOOOO...',
    '....OOOOOOOO....',
    '.....OO..OO.....',
    '................'
  ];
  const palette = {
    '.': [0, 0, 0, 0],
    'O': [255, 166, 77, 255],
    'D': [35, 25, 45, 255],
    'P': [255, 118, 148, 255],
    'C': [255, 210, 170, 255]
  };

  const rawRows = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    rawRows[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const ch = grid[y][x] || '.';
      const [r, g, b, a] = palette[ch] || palette['.'];
      const px = rowStart + 1 + x * 4;
      rawRows[px] = r;
      rawRows[px + 1] = g;
      rawRows[px + 2] = b;
      rawRows[px + 3] = a;
    }
  }

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let k = 0; k < 8; k++) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const idat = zlib.deflateSync(rawRows);
  const png = Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);

  return nativeImage.createFromBuffer(png);
}

function clampWindowToWorkArea(x, y, width, height) {
  const centerPoint = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  const display = screen.getDisplayNearestPoint(centerPoint);
  const wa = display.workArea;

  const clampedX = Math.max(wa.x, Math.min(Math.round(x), wa.x + wa.width - width));
  const clampedY = Math.max(wa.y, Math.min(Math.round(y), wa.y + wa.height - height));
  return { x: clampedX, y: clampedY };
}

function getInitialBounds() {
  const primary = screen.getPrimaryDisplay().workArea;
  const { width, height } = COLLAPSED_SIZE;

  if (savedAnchor) {
    const x = savedAnchor.right - width;
    const y = savedAnchor.bottom - height;
    const clamped = clampWindowToWorkArea(x, y, width, height);
    return { ...clamped, width, height };
  }

  const x = primary.x + primary.width - width - 18;
  const y = primary.y + primary.height - height - 10;
  savedAnchor = { right: x + width, bottom: y + height };
  return { x, y, width, height };
}

function updateAnchorFromCurrentWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getBounds();
  savedAnchor = {
    right: bounds.x + bounds.width,
    bottom: bounds.y + bounds.height
  };
}

function applyWindowSize(open) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const currentBounds = mainWindow.getBounds();
  if (!savedAnchor) {
    savedAnchor = {
      right: currentBounds.x + currentBounds.width,
      bottom: currentBounds.y + currentBounds.height
    };
  }

  isPanelOpen = open;
  const target = open ? EXPANDED_SIZE : COLLAPSED_SIZE;

  const desiredX = savedAnchor.right - target.width;
  const desiredY = savedAnchor.bottom - target.height;
  const clamped = clampWindowToWorkArea(desiredX, desiredY, target.width, target.height);

  mainWindow.setResizable(true);
  mainWindow.setBounds({
    x: clamped.x,
    y: clamped.y,
    width: target.width,
    height: target.height
  }, false);
  mainWindow.setResizable(false);
}

function createWindow() {
  loadStateFromDisk();
  const initialBounds = getInitialBounds();

  mainWindow = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  hardenWindow(mainWindow);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

// Ventana modal retro centrada para el Modo Estricto
function ensureBlockerWindow() {
  if (blockerWindow && !blockerWindow.isDestroyed()) {
    return blockerWindow;
  }

  blockerWindow = new BrowserWindow({
    width: 460,
    height: 330,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  hardenWindow(blockerWindow);
  blockerWindow.setAlwaysOnTop(true, 'screen-saver');
  blockerWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  blockerWindow.loadFile(path.join(__dirname, 'renderer', 'blocker.html'));

  blockerWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      blockerWindow.hide();
    }
  });

  return blockerWindow;
}

function showBlockerOverlay(payload) {
  const win = ensureBlockerWindow();
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const wa = display.workArea;
  const [w, h] = win.getSize();
  const x = Math.round(wa.x + (wa.width - w) / 2);
  const y = Math.round(wa.y + (wa.height - h) / 2);
  win.setPosition(x, y);

  const sendData = () => {
    if (!win.isDestroyed()) {
      win.webContents.send('blocker:data', payload);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.show();
      win.focus();
    }
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', sendData);
  } else {
    sendData();
  }
}

function hideBlockerOverlay() {
  if (blockerWindow && !blockerWindow.isDestroyed()) {
    blockerWindow.hide();
  }
}

function createSystemTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('PokoFocus — Tu mascota motivadora');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Mostrar / Traer al frente',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.setAlwaysOnTop(true, 'screen-saver');
        }
      }
    },
    {
      label: 'Abrir / Cerrar menú',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.webContents.send('tray:action', 'toggle-menu');
        }
      }
    },
    {
      label: 'Iniciar / Pausar Pomodoro',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.webContents.send('tray:action', 'toggle-pomodoro');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Resetear posición (esquina inferior)',
      click: () => {
        if (mainWindow) {
          const primary = screen.getPrimaryDisplay().workArea;
          const size = isPanelOpen ? EXPANDED_SIZE : COLLAPSED_SIZE;
          const x = primary.x + primary.width - size.width - 18;
          const y = primary.y + primary.height - size.height - 10;
          savedAnchor = { right: x + size.width, bottom: y + size.height };
          mainWindow.setPosition(x, y);
          mainWindow.show();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Salir de PokoFocus',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
      mainWindow.webContents.send('tray:action', 'toggle-menu');
    } else {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  });
}

// Procesos transitorios del shell de Windows que no deben resetear deteccion
const IGNORED_SHELL_TITLES = new Set(['Task Switching', 'Cambio de tareas']);

function startActiveWindowMonitor() {
  if (process.platform !== 'win32') return;

  const scriptPath = path.join(__dirname, '..', 'scripts', 'window-monitor.ps1');
  if (!fs.existsSync(scriptPath)) {
    console.warn('No se encontro window-monitor.ps1');
    return;
  }

  monitorProcess = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
    {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    }
  );

  let buffer = '';
  monitorProcess.stdout.setEncoding('utf8');
  monitorProcess.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('{')) continue;
      try {
        const info = JSON.parse(line);
        // Ignorar nuestras propias ventanas (mascota y modal estricto)
        if (info.pid === process.pid) continue;
        if (info.title === 'PokoFocus' || info.title === 'PokoFocus Alerta') continue;
        if (IGNORED_SHELL_TITLES.has(info.title)) continue;

        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('monitor:active-window', {
            hwnd: Number(info.hwnd || 0),
            pid: Number(info.pid || 0),
            process: String(info.process || ''),
            title: String(info.title || ''),
            url: String(info.url || ''),
            timestamp: Date.now()
          });
        }
      } catch {
        // Ignorar lineas incompletas
      }
    }
  });

  monitorProcess.on('exit', () => {
    monitorProcess = null;
    if (!isQuitting) {
      setTimeout(() => {
        if (!isQuitting && !monitorProcess) {
          startActiveWindowMonitor();
        }
      }, 2500);
    }
  });
}

function sendMonitorCommand(cmd) {
  if (monitorProcess && monitorProcess.stdin && !monitorProcess.stdin.destroyed) {
    try {
      monitorProcess.stdin.write(`${cmd}\n`);
    } catch {
      // Ignorar si la tuberia ya se cerro
    }
  }
}

function stopActiveWindowMonitor() {
  if (monitorProcess) {
    sendMonitorCommand('QUIT');
    try {
      monitorProcess.stdin.end();
    } catch {
      // Ignorar
    }
    const procToKill = monitorProcess;
    monitorProcess = null;
    setTimeout(() => {
      try {
        procToKill.kill();
      } catch {
        // Ya salio limpiamente
      }
    }, 300);
  }
}

// ==================== IPC HANDLERS ====================
ipcMain.handle('state:load', () => loadStateFromDisk());
ipcMain.handle('state:save', (_event, state) => saveStateToDisk(state));

ipcMain.handle('window:set-panel-open', (_event, open) => {
  applyWindowSize(Boolean(open));
  return isPanelOpen;
});

ipcMain.on('window:set-ignore-mouse', (_event, ignore) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (ignore) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mainWindow.setIgnoreMouseEvents(false);
  }
});

ipcMain.on('window:drag-start', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = mainWindow.getBounds();
  dragOffset = {
    dx: cursor.x - bounds.x,
    dy: cursor.y - bounds.y
  };
});

ipcMain.on('window:drag-move', () => {
  if (!mainWindow || mainWindow.isDestroyed() || !dragOffset) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = mainWindow.getBounds();
  const nextX = Math.round(cursor.x - dragOffset.dx);
  const nextY = Math.round(cursor.y - dragOffset.dy);
  mainWindow.setPosition(nextX, nextY);
  savedAnchor = {
    right: nextX + bounds.width,
    bottom: nextY + bounds.height
  };
});

ipcMain.on('window:drag-end', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  dragOffset = null;
  updateAnchorFromCurrentWindow();
  const current = loadStateFromDisk();
  current.windowAnchor = savedAnchor;
  saveStateToDisk(current);
});

ipcMain.on('window:hide', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
});

ipcMain.on('window:bring-front', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }
});

ipcMain.on('monitor:minimize-window', (_event, hwnd) => {
  const numeric = Number(hwnd);
  if (numeric && Number.isFinite(numeric)) {
    sendMonitorCommand(`MINIMIZE ${Math.trunc(numeric)}`);
  }
});

ipcMain.on('blocker:show', (_event, payload) => {
  showBlockerOverlay(payload);
});

ipcMain.on('blocker:hide', () => {
  hideBlockerOverlay();
});

ipcMain.on('blocker:decision', (_event, decision) => {
  hideBlockerOverlay();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('blocker:decision-forward', decision);
  }
});

ipcMain.on('app:quit', () => {
  isQuitting = true;
  app.quit();
});

app.whenReady().then(() => {
  // Bloquear todos los permisos del navegador y cualquier peticion de red externa (100% offline)
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed = details.url.startsWith('file://') || details.url.startsWith('data:');
    callback({ cancel: !allowed });
  });

  createWindow();
  ensureBlockerWindow();
  createSystemTray();
  startActiveWindowMonitor();
});

app.on('before-quit', () => {
  isQuitting = true;
  stopActiveWindowMonitor();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
