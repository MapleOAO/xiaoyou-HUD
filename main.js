const { app, BrowserWindow, screen, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const https = require('https');

// Base dir: packaged -> exe folder; dev -> project dir
const BASE_DIR = app.isPackaged ? path.dirname(process.execPath) : __dirname;
const DATA_DIR = app.getPath('userData');
const PRESETS_DIR = path.join(DATA_DIR, 'presets');
const ASSETS_DIR = path.join(PRESETS_DIR, 'assets');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

// 小鱿预设相关
const XIAOYOU_API_URL = 'https://ow.mapleqaq.top/api/hud/skin';
let xiaoyouPresets = null;
let xiaoyouError = null;

function toFileUrl(p) {
  try { return pathToFileURL(p).href; }
  catch (_) { return 'file://' + String(p).replace(/\\/g, '/'); }
}

let hudWindow;
let controlWindow;
let currentHotkey = 'Alt+H';


const log = (...args) => console.log(new Date().toISOString(), '[HUD]', ...args);



function createWindows() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { bounds } = primaryDisplay;
  log('createWindows: bounds', bounds);

  hudWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false  // 允许跨域资源加载（包括网络图片）
    }
  });

  hudWindow.setAlwaysOnTop(true, 'screen-saver');
  hudWindow.setIgnoreMouseEvents(true, { forward: true });
  hudWindow.loadFile(path.join(__dirname, 'renderer-hud', 'index.html'));
  // 纯手动：默认隐藏，用户控制显示与否
  hudWindow.hide();
  log('HUD initially hidden (manual mode)');

  hudWindow.on('closed', () => { hudWindow = null; });

  controlWindow = new BrowserWindow({
    width: 1368,
    height: 840,
    minWidth: 1200,
    minHeight: 720,
    useContentSize: true,
    title: '小鱿-HUD 控制面板',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false  // 允许跨域资源加载（包括网络图片）
    }
  });
  controlWindow.center();
  controlWindow.loadFile(path.join(__dirname, 'renderer-control', 'index.html'));
  // 关闭控制面板即退出应用，并清理 HUD 与快捷键
  controlWindow.on('close', () => {
    try {
      if (hudWindow && !hudWindow.isDestroyed()) hudWindow.close();
    } catch (_) {}
  });
  controlWindow.on('closed', () => {
    try { globalShortcut.unregisterAll(); } catch (_) {}
    hudWindow = null;
    controlWindow = null;
    app.quit();
  });
}

function registerHotkey(accel) {
  try {
    globalShortcut.unregisterAll();
    const ok = globalShortcut.register(accel, () => {
      if (!hudWindow) return;
      if (hudWindow.isVisible()) {
        log('manual: hide (hotkey)');
        hudWindow.hide();
      } else {
        log('manual: show (hotkey)');
        hudWindow.show();
      }
    });
    if (ok) {
      currentHotkey = accel;
      log('hotkey registered:', accel);
    } else {
      log('hotkey register failed:', accel);
    }
  } catch (e) {
    log('hotkey register error:', String(e));
  }
}

// 拉取小鱿预设数据
async function fetchXiaoyouPresets() {
  return new Promise((resolve) => {
    const request = https.get(XIAOYOU_API_URL, (response) => {
      let data = '';
      
      response.on('data', (chunk) => {
        data += chunk;
      });
      
      response.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.success && parsed.data && Array.isArray(parsed.data.files)) {
            xiaoyouPresets = parsed.data.files;
            xiaoyouError = null;
            log('xiaoyou presets loaded:', parsed.data.files.length);
            resolve(true);
          } else {
            xiaoyouError = '服务器返回数据格式错误';
            log('xiaoyou presets format error:', parsed);
            resolve(false);
          }
        } catch (e) {
          xiaoyouError = '服务器返回数据解析失败';
          log('xiaoyou presets parse error:', String(e));
          resolve(false);
        }
      });
    });
    
    request.on('error', (error) => {
      xiaoyouError = '远程服务器连接失败';
      log('xiaoyou presets request error:', String(error));
      resolve(false);
    });
    
    request.setTimeout(10000, () => {
      xiaoyouError = '远程服务器请求超时';
      log('xiaoyou presets request timeout');
      request.destroy();
      resolve(false);
    });
  });
}

app.whenReady().then(async () => {
  log('app: ready');
  app.setAppUserModelId('com.xiaoyou.hud');
  app.setName('小鱿-HUD');
  createWindows();

  // 拉取小鱿预设数据
  log('fetching xiaoyou presets...');
  await fetchXiaoyouPresets();

  // 读取 settings.json 热键（若存在）
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const j = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      if (j && typeof j.hotkey === 'string' && j.hotkey.trim()) {
        currentHotkey = j.hotkey.trim();
      }
    }
  } catch (e) { log('settings read error', String(e)); }

  // 默认/已读取的快捷键
  registerHotkey(currentHotkey);

  // 控制面板按钮：显示/隐藏/切换
  ipcMain.on('hud-show', () => {
    if (!hudWindow) return;
    if (!hudWindow.isVisible()) {
      log('manual: show (button)');
      hudWindow.show();
    }
  });
  ipcMain.on('hud-hide', () => {
    if (!hudWindow) return;
    if (hudWindow.isVisible()) {
      log('manual: hide (button)');
      hudWindow.hide();
    }
  });
  ipcMain.on('toggle-hud', () => {
    if (!hudWindow) return;
    if (hudWindow.isVisible()) {
      log('manual: toggle -> hide');
      hudWindow.hide();
    } else {
      log('manual: toggle -> show');
      hudWindow.show();
    }
  });

  // 接收控制面板的画布组合，并转发给 HUD
  ipcMain.on('apply-composition', (event, composition) => {
    try {
      if (!hudWindow) return;
      const normalize = (comp) => {
        const out = { width: comp.width, height: comp.height, layers: [] };
        for (const l of (comp.layers || [])) {
          let src = String(l.src || '');
          // 保留网络 URL (http/https)、file: 和 data: URL
          if (!/^(file:|data:|https?:)/i.test(src)) {
            const fname = src.split(/[/\\\\]/).pop();
            src = toFileUrl(path.join(ASSETS_DIR, fname));
          }
          out.layers.push({ ...l, src });
        }
        return out;
      };
      const normalized = normalize(composition);
      const size = normalized && normalized.width && normalized.height ? `${normalized.width}x${normalized.height}` : 'unknown';
      const count = normalized && Array.isArray(normalized.layers) ? normalized.layers.length : 0;
      log('composition: apply', { size, layers: count });
      hudWindow.webContents.send('HUD_COMPOSITION', normalized);
    } catch (e) {
      log('composition:error', String(e));
    }
  });

  // 获取当前配置（用于控制面板展示）
  ipcMain.handle('get-config', async () => {
    return { hotkey: currentHotkey, mode: 'manual' };
  });

  // 设置快捷键
  ipcMain.on('set-hotkey', (event, accel) => {
    if (typeof accel !== 'string' || !accel.trim()) return;
    registerHotkey(accel.trim());
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ hotkey: currentHotkey }, null, 2), 'utf8');
      log('settings saved', { hotkey: currentHotkey });
    } catch (e) { log('settings save error', String(e)); }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindows();
      // 重新注册快捷键
      registerHotkey(currentHotkey);
    }
  });
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(PRESETS_DIR, { recursive: true });
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
  } catch (e) { log('preset dir create error', String(e)); }
  // 迁移旧版（exe 同目录）数据到 userData
  migrateLegacyData();

  function sanitizeFileName(name) {
    // 移除或替换 Windows 文件名中的非法字符
    return String(name || 'preset').trim()
      .replace(/[<>:"/\\|?*]/g, '_')  // 替换 Windows 非法字符
      .replace(/\s+/g, '_')           // 空格替换为下划线
      .replace(/^\.+|\.+$/g, '')      // 移除开头和结尾的点
      .substring(0, 100)              // 限制长度
      || 'preset';
  }
  function mimeToExt(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return 'png';
    if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
    if (m.includes('webp')) return 'webp';
    if (m.includes('gif')) return 'gif';
    return 'png';
  }
  function dataUrlToBuffer(dataUrl) {
    try {
      const m = String(dataUrl).match(/^data:(.+);base64,(.*)$/);
      if (!m) return null;
      const mime = m[1];
      const data = m[2];
      return { buf: Buffer.from(data, 'base64'), ext: mimeToExt(mime) };
    } catch (_) { return null; }
  }

  ipcMain.handle('list-presets', async () => {
    try {
      const files = fs.readdirSync(PRESETS_DIR).filter(f => f.endsWith('.json'));
      return files.map(f => {
        const slug = f.replace(/\.json$/, '');
        try {
          const j = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, f), 'utf8'));
          return { slug, name: j.name || slug };
        } catch (_) { return { slug, name: slug }; }
      });
    } catch (e) {
      log('list-presets error', String(e));
      return [];
    }
  });

  ipcMain.handle('save-preset', async (event, payload) => {
    try {
      const name = (payload && payload.name) || 'preset';
      const fileName = sanitizeFileName(name);
      
      // 检查文件是否已存在，如果存在则添加数字后缀
      let finalFileName = fileName;
      let counter = 1;
      while (fs.existsSync(path.join(PRESETS_DIR, `${finalFileName}.json`))) {
        finalFileName = `${fileName}_${counter}`;
        counter++;
      }
      
      const comp = payload.comp || { width: 1920, height: 1080, layers: [] };
      const normalized = { name, width: comp.width, height: comp.height, layers: [] };
      for (const l of (comp.layers || [])) {
        let relSrc = l.src;
        try {
          if (l.path && fs.existsSync(l.path)) {
            const ext = path.extname(l.path).slice(1) || 'png';
            const assetName = `${finalFileName}-${l.id}.${ext}`;
            const dest = path.join(ASSETS_DIR, assetName);
            fs.copyFileSync(l.path, dest);
            relSrc = toFileUrl(dest);
          } else if (String(l.src || '').startsWith('data:')) {
            const r = dataUrlToBuffer(l.src);
            if (r && r.buf) {
              const ext = r.ext || 'png';
              const assetName = `${finalFileName}-${l.id}.${ext}`;
              const dest = path.join(ASSETS_DIR, assetName);
              fs.writeFileSync(dest, r.buf);
              relSrc = toFileUrl(dest);
            }
          } else if (String(l.src || '').includes('presets/assets')) {
            const fname = String(l.src).split(/[/\\\\]/).pop();
            const dest = path.join(ASSETS_DIR, fname);
            relSrc = toFileUrl(dest);
          } else if (String(l.src || '').startsWith('file:')) {
            const p = String(l.src).replace(/^file:\/*/i, '');
            if (fs.existsSync(p)) {
              const ext = path.extname(p).slice(1) || 'png';
              const assetName = `${finalFileName}-${l.id}.${ext}`;
              const dest = path.join(ASSETS_DIR, assetName);
              fs.copyFileSync(p, dest);
              relSrc = toFileUrl(dest);
            }
          }
        } catch (e) { log('save layer asset error', String(e)); }
        normalized.layers.push({ id: l.id, src: relSrc, x: l.x, y: l.y, width: l.width, height: l.height, opacity: l.opacity, zIndex: l.zIndex });
      }
      fs.writeFileSync(path.join(PRESETS_DIR, `${finalFileName}.json`), JSON.stringify(normalized, null, 2), 'utf8');
      log('preset saved', { fileName: finalFileName, name });
      return { ok: true, slug: finalFileName };
    } catch (e) {
      log('save-preset error', String(e));
      return { ok: false, error: String(e) };
    }
  });

  ipcMain.handle('load-preset', async (event, slug) => {
    try {
      const file = path.join(PRESETS_DIR, `${slug}.json`);
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      const comp = { width: j.width, height: j.height, layers: [] };
      for (const l of (j.layers || [])) {
        let src = String(l.src || '');
        // 保留网络 URL (http/https)、file: 和 data: URL
        if (!/^(file:|data:|https?:)/i.test(src)) {
          const fname = src.split(/[/\\\\]/).pop();
          src = toFileUrl(path.join(ASSETS_DIR, fname));
        }
        comp.layers.push({ ...l, src });
      }
      return comp;
    } catch (e) {
      log('load-preset error', String(e));
      return null;
    }
  });

  ipcMain.handle('delete-preset', async (event, slug) => {
    try {
      const file = path.join(PRESETS_DIR, `${slug}.json`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      // 可选：清理相关资产文件
      const prefix = `${slug}-`;
      try {
        const files = fs.readdirSync(ASSETS_DIR).filter(f => f.startsWith(prefix));
        for (const f of files) fs.unlinkSync(path.join(ASSETS_DIR, f));
      } catch (_) {}
      log('preset deleted', { slug });
      return { ok: true };
    } catch (e) {
      log('delete-preset error', String(e));
      return { ok: false, error: String(e) };
    }
  });

  // 小鱿预设相关 IPC 处理器
  ipcMain.handle('list-xiaoyou-presets', async () => {
    if (xiaoyouError) {
      return { error: xiaoyouError };
    }
    if (!xiaoyouPresets) {
      return { error: '小鱿预设数据未加载' };
    }
    return { 
      success: true, 
      presets: xiaoyouPresets.map(item => ({
        filename: item.filename,
        name: item.data.name
      }))
    };
  });

  ipcMain.handle('load-xiaoyou-preset', async (event, filename) => {
    try {
      if (xiaoyouError) {
        return { error: xiaoyouError };
      }
      if (!xiaoyouPresets) {
        return { error: '小鱿预设数据未加载' };
      }
      
      const preset = xiaoyouPresets.find(item => item.filename === filename);
      if (!preset) {
        return { error: '未找到指定的小鱿预设' };
      }
      
      return { success: true, preset: preset.data };
    } catch (e) {
      log('load-xiaoyou-preset error', String(e));
      return { error: '加载小鱿预设失败' };
    }
  });

  // 控制面板按钮：显示/隐藏/切换
  ipcMain.on('hud-show', () => {
    if (!hudWindow) return;
    if (!hudWindow.isVisible()) {
      log('manual: show (button)');
      hudWindow.show();
    }
  });
  ipcMain.on('hud-hide', () => {
    if (!hudWindow) return;
    if (hudWindow.isVisible()) {
      log('manual: hide (button)');
      hudWindow.hide();
    }
  });

  // 接收控制面板的画布组合，并转发给 HUD
  ipcMain.on('apply-composition', (event, composition) => {
    try {
      if (!hudWindow) return;
      const size = composition && composition.width && composition.height ? `${composition.width}x${composition.height}` : 'unknown';
      const count = composition && Array.isArray(composition.layers) ? composition.layers.length : 0;
      log('composition: apply', { size, layers: count });
      hudWindow.webContents.send('HUD_COMPOSITION', composition);
    } catch (e) {
      log('composition:error', String(e));
    }
  });

  // 获取当前配置（用于控制面板展示）
  ipcMain.handle('get-config', async () => {
    return { hotkey: currentHotkey, mode: 'manual' };
  });

  // 设置快捷键
  ipcMain.on('set-hotkey', (event, accel) => {
    if (typeof accel !== 'string' || !accel.trim()) return;
    registerHotkey(accel.trim());
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ hotkey: currentHotkey }, null, 2), 'utf8');
      log('settings saved', { hotkey: currentHotkey });
    } catch (e) { log('settings save error', String(e)); }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindows();
      // 重新注册快捷键
      registerHotkey(currentHotkey);
    }
  });
});

app.on('window-all-closed', () => {
  // Unregister all global shortcuts when all windows are closed
  globalShortcut.unregisterAll();
  if (process.platform !== 'darwin') app.quit();
});


function copyDirSync(src, dest) {
  try {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dest, { recursive: true });
    const items = fs.readdirSync(src);
    for (const name of items) {
      const s = path.join(src, name);
      const d = path.join(dest, name);
      const stat = fs.statSync(s);
      if (stat.isDirectory()) copyDirSync(s, d);
      else fs.copyFileSync(s, d);
    }
  } catch (_) {}
}

function migrateLegacyData() {
  // 从 exe 同目录迁移到 userData（仅在存在旧数据时）
  try {
    const legacySettings = path.join(BASE_DIR, 'settings.json');
    if (fs.existsSync(legacySettings) && !fs.existsSync(SETTINGS_FILE)) {
      fs.copyFileSync(legacySettings, SETTINGS_FILE);
    }
  } catch (_) {}
  try {
    const legacyPresets = path.join(BASE_DIR, 'presets');
    if (fs.existsSync(legacyPresets)) {
      const hasNew = fs.existsSync(PRESETS_DIR) && fs.readdirSync(PRESETS_DIR).length > 0;
      if (!hasNew) copyDirSync(legacyPresets, PRESETS_DIR);
    }
  } catch (_) {}
}