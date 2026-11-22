const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('enable-gpu-rasterization');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm'
};

const outDir = process.argv[2] || path.resolve(__dirname, '..', 'verify_shots_v3');
fs.mkdirSync(outDir, { recursive: true });

function startServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath.replace(/^\/+/, ''));
      const fullPath = path.resolve(distDir, rel);
      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const distDir = path.resolve(__dirname, '..', 'dist');
  const { server, port } = await startServer(distDir);
  const errors = [];

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: true,
    backgroundColor: '#05080d',
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });

  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(`[console:${level}] ${message}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    errors.push(`[crash] ${JSON.stringify(details)}`);
  });

  await win.loadURL(`http://127.0.0.1:${port}/index.html`);

  for (let i = 0; i < 60; i++) {
    const ready = await win.webContents.executeJavaScript(
      `Boolean(window.__BREACH_ZERO__ && document.getElementById('loading-screen').classList.contains('hidden'))`
    );
    if (ready) break;
    await wait(250);
  }
  await wait(900);

  const captureClean = async (filename) => {
    await win.webContents.executeJavaScript(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))))`
    );
    fs.writeFileSync(path.join(outDir, filename), (await win.webContents.capturePage()).toPNG());
  };

  // Shot 1: V3.0 AAA Multi-Tab Command Hub over snowy Alpine Chalet live 3D flyby!
  await captureClean('01_menu_play.png');

  // Shot 2: Live 3D Armory Gunsmith Studio with Prestige Gold AK-12!
  const armoryDebug = await win.webContents.executeJavaScript(`
    (() => {
      document.querySelector('#hub-nav [data-tab="armory"]')?.click();
      window.__BREACH_ZERO__.selectLoadout(2);
      const ld = window.__BREACH_ZERO__.app.loadouts[2];
      ld.primaryCustom.camo = 'gold';
      ld.primaryCustom.grip = 'laser';
      ld.primaryCustom.optic = 'acog';
      ld.primaryCustom.muzzle = 'suppressor';
      window.__BREACH_ZERO__.openTab('armory');
      return {
        activeTab: window.__BREACH_ZERO__.getState().activeTab,
        armoryClassActive: document.getElementById('tab-armory')?.classList.contains('active'),
        armoryChildren: window.__BREACH_ZERO__.app.renderer.armoryWeaponAnchor.children.length
      };
    })()
  `);
  await wait(800);
  await captureClean('02_armory_gunsmith_3d.png');

  // Shot 3: 12 Operators Gallery!
  await win.webContents.executeJavaScript(`document.querySelector('#hub-nav [data-tab="operators"]')?.click();`);
  await wait(350);
  await captureClean('03_operators_12.png');

  // Shot 4: ALPINE CHALET — HARDPOINT MODE (Great Room Fireplace + Glowing Capture Beacon + Snow!)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('hardpoint', 'alpine_chalet', 'alpha');`);
  await wait(1100);
  const chaletState = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -3.2, y: 0.1, z: 7.4 });
      bz.player.yaw = -0.32;
      bz.player.pitch = 0.04;
      window.__BREACH_ZERO__.fireOnce();
      return window.__BREACH_ZERO__.getState();
    })()
  `);
  await wait(800);
  await captureClean('04_alpine_chalet_hardpoint.png');

  // Shot 5: METRO // LABS — GUN GAME MODE (Twin Subway Train Cars + Glazed Concourse Bridge + Bio-Lab!)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('gungame', 'metro_labs', 'alpha');`);
  await wait(1100);
  const metroState = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -0.4, y: 0.1, z: 16.5 });
      bz.player.yaw = -0.14;
      bz.player.pitch = 0.06;
      return window.__BREACH_ZERO__.getState();
    })()
  `);
  await wait(800);
  await captureClean('05_metro_labs_gungame.png');

  const report = { armoryDebug, chaletState, metroState, errors };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  server.close();
  app.exit(errors.length > 0 ? 1 : 0);
}).catch((err) => {
  fs.writeFileSync(path.join(outDir, 'error.txt'), String((err && err.stack) || err));
  app.exit(1);
});
