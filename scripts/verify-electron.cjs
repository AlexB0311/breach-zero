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

const outDir = process.argv[2] || path.resolve(__dirname, '..', 'verify_shots_v2');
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

  for (let i = 0; i < 45; i++) {
    const ready = await win.webContents.executeJavaScript(
      `Boolean(window.__BREACH_ZERO__ && document.getElementById('loading-screen').classList.contains('hidden'))`
    );
    if (ready) break;
    await wait(250);
  }
  await wait(800);

  // Shot 1: Main Menu v2 previewing Citadel Bank live 3D flyby!
  await win.webContents.executeJavaScript(`
    document.querySelector('[data-map="citadel_bank"]')?.click();
  `);
  await wait(900);
  fs.writeFileSync(path.join(outDir, '01_menu_citadel_bank.png'), (await win.webContents.capturePage()).toPNG());

  // Shot 2: Online P2P Lobby modal check
  await win.webContents.executeJavaScript(`document.getElementById('btn-open-online').click();`);
  await wait(300);
  fs.writeFileSync(path.join(outDir, '02_online_lobby.png'), (await win.webContents.capturePage()).toPNG());
  await win.webContents.executeJavaScript(`document.getElementById('btn-online-close').click();`);
  await wait(200);

  // Shot 3: CITADEL BANK — BOMB R6 MODE (Defense inside Grand Atrium + Marble + Vault Bomb + Wall Reinforcement!)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('bomb', 'citadel_bank', 'bravo');`);
  await wait(1100);
  const bankBombState = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -1.5, y: 0.1, z: 8.5 });
      bz.player.yaw = 0.25;
      bz.player.pitch = 0.04;
      const reinforced = bz.destruction.reinforceSoftWall('bank_gf_sw2', false);
      return { reinforced, state: window.__BREACH_ZERO__.getState() };
    })()
  `);
  await wait(900);
  fs.writeFileSync(path.join(outDir, '03_citadel_bank_bomb.png'), (await win.webContents.capturePage()).toPNG());

  // Shot 4: PORT KRAKEN — CAPTURE THE FLAG (CTF) MODE (Containers, Skybridge, Waving Flags, Floodlights, Rain!)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('ctf', 'port_kraken', 'alpha');`);
  await wait(1100);
  const krakenCtfState = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -1.5, y: 0.1, z: 18.5 });
      bz.player.yaw = -0.05;
      bz.player.pitch = 0.06;
      return window.__BREACH_ZERO__.getState();
    })()
  `);
  await wait(900);
  fs.writeFileSync(path.join(outDir, '04_port_kraken_ctf.png'), (await win.webContents.capturePage()).toPNG());

  // Shot 5: VILLA KILO Upgraded — Exterior SWAT Van + Volumetric Floodlights + Rain + Pine Backdrop!
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('domination', 'villa_kilo', 'alpha');`);
  await wait(1100);
  const villaState = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -5.5, y: 0.1, z: 24.0 });
      bz.player.yaw = 0.18;
      bz.player.pitch = 0.05;
      return window.__BREACH_ZERO__.getState();
    })()
  `);
  await wait(900);
  fs.writeFileSync(path.join(outDir, '05_villa_kilo_v2.png'), (await win.webContents.capturePage()).toPNG());

  const report = { bankBombState, krakenCtfState, villaState, errors };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  server.close();
  app.exit(errors.length > 0 ? 1 : 0);
}).catch((err) => {
  fs.writeFileSync(path.join(outDir, 'error.txt'), String((err && err.stack) || err));
  app.exit(1);
});
