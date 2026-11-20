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

const outDir = process.argv[2] || path.resolve(__dirname, '..', 'verify_shots');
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

  // Wait until loading screen disappears and __BREACH_ZERO__ is ready
  for (let i = 0; i < 40; i++) {
    const ready = await win.webContents.executeJavaScript(
      `Boolean(window.__BREACH_ZERO__ && document.getElementById('loading-screen').classList.contains('hidden'))`
    );
    if (ready) break;
    await wait(250);
  }
  await wait(800);

  // Shot 1: Main Menu over Live 3D Villa Kilo Flyby
  const img1 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, '01_menu.png'), img1.toPNG());

  // Start Domination match
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('domination');`);
  await wait(1600);
  const gpuInfo = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.app.renderer.gpuName`);
  const stateDomStart = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState();`);

  // Shot 2: Courtyard Spawn looking at Villa Kilo + HUD + Weapon + Radar + Zones A/B/C
  const img2 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, '02_domination_courtyard.png'), img2.toPNG());

  // Teleport inside Living Room (Zone B) facing soft wall, blast a real micro-destruction breach hole!
  const breachReport = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -3.2, y: 0.1, z: 3.4 });
      bz.player.yaw = -Math.PI * 0.48; // look East toward central soft wall & Zone B
      bz.player.pitch = -0.05;
      const before = window.__BREACH_ZERO__.getState().softWallCellsIntact;
      const broken = bz.destruction.blastRadius({ x: 0.2, y: 1.5, z: 4.5, distanceTo(v){ return Math.hypot(v.x-this.x,v.y-this.y,v.z-this.z); } }, 1.65, 300);
      const after = window.__BREACH_ZERO__.getState().softWallCellsIntact;
      return { before, after, broken };
    })()
  `);
  await wait(1200); // let zone capture progress tick & physics debris settle!
  const stateDomAfter = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState();`);

  // Shot 3: Inside Living Room Zone B looking at breached soft wall with exposed wooden studs + capture bar!
  const img3 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, '03_interior_breach_zoneB.png'), img3.toPNG());

  // Toggle ADS Holo Sight + Flashlight ON inside interior!
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.ads = true;
      bz.viewmodel.toggleFlashlight();
    })()
  `);
  await wait(500);
  const img4 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, '04_ads_holo_flashlight.png'), img4.toPNG());

  // Test switching to TDM mode cleanly
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('tdm');`);
  await wait(700);
  const stateTdm = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState();`);

  const report = {
    gpuInfo,
    stateDomStart,
    breachReport,
    stateDomAfter,
    stateTdm,
    errors
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  server.close();
  app.exit(errors.length > 0 ? 1 : 0);
}).catch((err) => {
  fs.writeFileSync(path.join(outDir, 'error.txt'), String(err && err.stack || err));
  app.exit(1);
});
