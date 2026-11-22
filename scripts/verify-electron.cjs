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

const outDir = process.argv[2] || path.resolve(__dirname, '..', 'verify_shots_v31');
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

  // Shot 1: V3.1 Refined Play Hub over snowy Alpine Chalet live 3D flyby!
  await captureClean('01_menu_play.png');
  const playMetrics = await win.webContents.executeJavaScript(`
    (() => {
      const nav = document.getElementById('hub-topbar');
      const dock = document.querySelector('.play-dock');
      const launch = document.querySelector('.dock-row-launch');
      return {
        topbarOverflowX: nav ? nav.scrollWidth - nav.clientWidth : 0,
        dockHeight: dock ? Math.round(dock.getBoundingClientRect().height) : 0,
        dockOverflowX: dock ? dock.scrollWidth - dock.clientWidth : 0,
        launchRowHeight: launch ? Math.round(launch.getBoundingClientRect().height) : 0
      };
    })()
  `);

  // Shot 2: Zero-scroll Live 3D Armory Gunsmith Studio with Prestige Gold AK-12!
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
      const panel = document.querySelector('.armory-panel');
      return {
        activeTab: window.__BREACH_ZERO__.getState().activeTab,
        armoryClassActive: document.getElementById('tab-armory')?.classList.contains('active'),
        armoryChildren: window.__BREACH_ZERO__.app.renderer.armoryWeaponAnchor.children.length,
        panelScrollOverflowY: panel ? panel.scrollHeight - panel.clientHeight : 0
      };
    })()
  `);
  await wait(800);
  await captureClean('02_armory_gunsmith_3d.png');

  // Shot 3: Master-Detail 12 Operators + Right Dossier!
  await win.webContents.executeJavaScript(`document.querySelector('#hub-nav [data-tab="operators"]')?.click();`);
  await wait(350);
  await captureClean('03_operators_12.png');

  // Shot 4: Multijoueur P2P Hub!
  await win.webContents.executeJavaScript(`document.querySelector('#hub-nav [data-tab="online"]')?.click();`);
  await wait(300);
  await captureClean('04_online_hub.png');

  // Shot 5: Career Stats Editorial View!
  await win.webContents.executeJavaScript(`document.querySelector('#hub-nav [data-tab="career"]')?.click();`);
  await wait(300);
  await captureClean('05_career_stats.png');

  // Shot 6: Settings Modal over Play tab!
  await win.webContents.executeJavaScript(`
    document.querySelector('#hub-nav [data-tab="play"]')?.click();
    document.getElementById('btn-open-settings')?.click();
  `);
  await wait(300);
  await captureClean('06_settings_modal.png');
  await win.webContents.executeJavaScript(`document.getElementById('btn-settings-close')?.click();`);
  await wait(150);

  // Shot 7: In-game regression check (Alpine Chalet — Hardpoint)!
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
  await wait(700);
  await captureClean('07_alpine_chalet_hardpoint.png');

  const report = { playMetrics, armoryDebug, chaletState, errors };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  server.close();
  app.exit(errors.length > 0 ? 1 : 0);
}).catch((err) => {
  fs.writeFileSync(path.join(outDir, 'error.txt'), String((err && err.stack) || err));
  app.exit(1);
});
