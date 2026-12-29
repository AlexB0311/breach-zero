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
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm'
};

const outDir = path.resolve(__dirname, '..', 'verify_shots_v53');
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
    useContentSize: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });

  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(`[console:${level}] ${message}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    errors.push(`[crash] ${JSON.stringify(details)}`);
  });

  await win.loadURL(`http://127.0.0.1:${port}/index.html`);

  for (let i = 0; i < 80; i++) {
    const ready = await win.webContents.executeJavaScript(
      `Boolean(window.__BREACH_ZERO__ && document.getElementById('loading-screen').classList.contains('hidden'))`
    );
    if (ready) break;
    await wait(250);
  }
  await wait(900);

  const captureClean = async (filename) => {
    await win.webContents.executeJavaScript(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 180))))`
    );
    fs.writeFileSync(path.join(outDir, filename), (await win.webContents.capturePage()).toPNG());
  };

  // 1. Desktop Menu over Horizon Outpost
  await captureClean('01_menu_horizon.png');
  const menuStats = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState()`);

  // 2. Upgraded 3D Armory Studio with Prestige Gold AK-12
  await win.webContents.executeJavaScript(`
    (() => {
      document.querySelector('#hub-nav [data-tab="armory"]')?.click();
      window.__BREACH_ZERO__.selectLoadout(2);
      const ld = window.__BREACH_ZERO__.app.loadouts[2];
      ld.primaryCustom.camo = 'gold';
      ld.primaryCustom.grip = 'laser';
      ld.primaryCustom.optic = 'acog';
      ld.primaryCustom.muzzle = 'suppressor';
      window.__BREACH_ZERO__.openTab('armory');
      window.__BREACH_ZERO__.setArmoryPose(0.48, 0.09, 1.72);
    })()
  `);
  await wait(700);
  await captureClean('02_armory_ak12.png');

  // 2b. Armory Studio with sculpted R4-C GLB
  await win.webContents.executeJavaScript(`
    (() => {
      window.__BREACH_ZERO__.selectLoadout(0);
      window.__BREACH_ZERO__.openTab('armory');
      window.__BREACH_ZERO__.setArmoryPose(0.52, 0.09, 1.72);
    })()
  `);
  await wait(600);
  await captureClean('09_armory_r4c.png');

  // 3. Settings v5.3 modal
  await win.webContents.executeJavaScript(`
    document.querySelector('#hub-nav [data-tab="play"]')?.click();
    document.getElementById('btn-open-settings')?.click();
  `);
  await wait(300);
  await captureClean('06_settings_v53.png');
  await win.webContents.executeJavaScript(`document.getElementById('btn-settings-close')?.click();`);
  await wait(150);

  // 4. Alpine Chalet interior with GTAO, tightened shadows, upgraded bots + contact shadows
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('domination', 'alpine_chalet', 'alpha');`);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 100;
      bz.player.maxHp = 100;
      bz.physics.teleportPlayer({ x: -3.5, y: 0.1, z: 6.2 });
      bz.player.yaw = -0.58;
      bz.player.pitch = -0.02;
      if (bz.bots[0]) {
        bz.bots[0].position.set(1.2, 0.0, 2.5);
        bz.bots[0].root.position.set(1.2, 0.0, 2.5);
        bz.bots[0].yaw = 2.6;
        bz.bots[0].root.rotation.y = 2.6;
      }
      if (bz.bots[1]) {
        bz.bots[1].position.set(-0.6, 0.0, 1.4);
        bz.bots[1].root.position.set(-0.6, 0.0, 1.4);
        bz.bots[1].yaw = 2.9;
        bz.bots[1].root.rotation.y = 2.9;
      }
    })()
  `);
  await wait(400);
  await captureClean('03_gameplay_alpine.png');
  const alpineStats = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState()`);

  // 5. Metro Labs wet puddles + volumetric cyan light + grading
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('tdm', 'metro_labs', 'alpha');`);
  await wait(1000);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -1.5, y: 0.1, z: 15.0 });
      bz.player.yaw = -0.25;
      bz.player.pitch = -0.05;
    })()
  `);
  await wait(400);
  await captureClean('04_gameplay_metro.png');
  const metroStats = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState()`);

  // 6. Port Kraken rain puddles + volumetric harbor shafts
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('tdm', 'port_kraken', 'alpha');`);
  await wait(1000);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: 0.0, y: 0.1, z: 19.0 });
      bz.player.yaw = 0.0;
      bz.player.pitch = -0.06;
    })()
  `);
  await wait(400);
  await captureClean('05_gameplay_kraken.png');
  const krakenStats = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState()`);

  // 7. Horizon Outpost closeup with R4-C GLB 1st-person, BearCat, crates, operators, pines & rugged mountains!
  await win.webContents.executeJavaScript(`
    window.__BREACH_ZERO__.selectLoadout(0);
    window.__BREACH_ZERO__.startMatch('tdm', 'horizon_outpost', 'alpha');
  `);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -16.0, y: 0.1, z: 34.0 });
      bz.player.yaw = -0.32;
      bz.player.pitch = 0.0;
      if (bz.bots[0]) {
        bz.bots[0].position.set(-14.2, 0.0, 29.0);
        bz.bots[0].root.position.set(-14.2, 0.0, 29.0);
        bz.bots[0].yaw = 0.5;
        bz.bots[0].root.rotation.y = 0.5;
      }
      if (bz.bots[1]) {
        bz.bots[1].position.set(-11.0, 0.0, 27.2);
        bz.bots[1].root.position.set(-11.0, 0.0, 27.2);
        bz.bots[1].yaw = -0.3;
        bz.bots[1].root.rotation.y = -0.3;
      }
    })()
  `);
  await wait(450);
  await captureClean('08_horizon_soldier_closeup.png');
  const horizonCloseupStats = await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.getState()`);

  // 7b. Live ADS + Firing check (verify see-through R4-C holographic sight & ZERO black squares!)
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -16.0, y: 0.1, z: 32.0 });
      bz.player.yaw = -0.15;
      bz.player.pitch = 0.04;
      bz.player.ads = true;
      bz.viewmodel.adsBlend = 1.0;
    })()
  `);
  await wait(250);
  await win.webContents.executeJavaScript(`
    (() => {
      window.__BREACH_ZERO__.fireOnce();
    })()
  `);
  await win.webContents.executeJavaScript(`new Promise((r) => requestAnimationFrame(() => r()))`);
  fs.writeFileSync(path.join(outDir, '10_ads_firing_r4c.png'), (await win.webContents.capturePage()).toPNG());

  // 8. Mobile Touch HUD check (banner vs objective marker separation)
  win.setContentSize(844, 390);
  await wait(300);
  await win.webContents.executeJavaScript(`
    window.__BREACH_ZERO__.setTouchMode('on');
    window.__BREACH_ZERO__.startMatch('domination', 'alpine_chalet', 'alpha');
  `);
  await wait(900);
  await captureClean('07_mobile_gameplay.png');

  const report = { errors, menuStats, alpineStats, metroStats, krakenStats, horizonCloseupStats };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log('=== VERIFY V5.3 REPORT ===');
  console.log(JSON.stringify(report, null, 2));

  server.close();
  app.quit();
});
