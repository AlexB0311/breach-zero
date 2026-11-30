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

const outDir = process.argv[2] || path.resolve(__dirname, '..', 'verify_shots_v4');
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
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 140))))`
    );
    fs.writeFileSync(path.join(outDir, filename), (await win.webContents.capturePage()).toPNG());
  };

  // 1. Desktop Menu Play over Alpine Chalet V4 (organic mountains, pitched roof, BearCat van)
  await captureClean('01_desktop_menu_alpine.png');
  const desktopMenuMetrics = await win.webContents.executeJavaScript(`
    (() => {
      const nav = document.getElementById('hub-topbar');
      const dock = document.querySelector('.play-dock');
      return {
        topbarOverflowX: nav ? nav.scrollWidth - nav.clientWidth : 0,
        dockOverflowX: dock ? dock.scrollWidth - dock.clientWidth : 0,
        gpu: window.__BREACH_ZERO__.getState().gpu
      };
    })()
  `);

  // 2. Desktop Armory 3D Gunsmith Studio with Prestige Gold AK-12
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
      window.__BREACH_ZERO__.setArmoryPose(0.45, 0.08, 1.78);
    })()
  `);
  await wait(800);
  await captureClean('02_desktop_armory_ak12.png');

  // 3. Settings V4 Modal (DualShock + Mobile Tactile controls)
  await win.webContents.executeJavaScript(`
    document.querySelector('#hub-nav [data-tab="play"]')?.click();
    document.getElementById('btn-open-settings')?.click();
  `);
  await wait(350);
  await captureClean('12_settings_v4_modal.png');
  await win.webContents.executeJavaScript(`document.getElementById('btn-settings-close')?.click();`);
  await wait(150);

  // 4. Desktop Gameplay Alpine Chalet (sculpted rifle + gloved hands + fireplace + anatomical bots)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('hardpoint', 'alpine_chalet', 'alpha');`);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 99999;
      bz.player.maxHp = 99999;
      // Place player in chalet living room facing fireplace, sofa, and reposition a nearby bot for clear visual inspection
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
  await wait(300);
  await captureClean('03_desktop_gameplay_chalet.png');

  // 5. Desktop Basement Ramp Descent Check (verify NO WHITE FLOOR cutting through stairs/ramp!)
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 99999;
      // Stand at top/middle of Alpine Chalet garage ramp looking down into basement (z=-11..-21, y=0..-3.8)
      bz.physics.teleportPlayer({ x: -4.0, y: -1.1, z: -15.0 });
      bz.player.yaw = Math.PI; // looking towards +Z (down into basement garage entrance!)
      bz.player.pitch = -0.22;
    })()
  `);
  await wait(350);
  await captureClean('04_desktop_basement_ramp_check.png');

  // Also check standing inside basement looking across wine cellar & stairs
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 99999;
      bz.physics.teleportPlayer({ x: -3.5, y: -3.7, z: -9.5 });
      bz.player.yaw = 3.0;
      bz.player.pitch = 0.08;
    })()
  `);
  await wait(350);
  await captureClean('04b_desktop_basement_interior.png');

  // 6. Drone Under Barricaded Door + Anti-Under-Building Check!
  const droneStart = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 99999;
      // Front barricaded door of Alpine Chalet is at X=0, Z=11 (door width 2.4m, height 2.5m)
      // Place player outside at Z=13.6 facing -Z (yaw=0), deploy drone
      bz.physics.teleportPlayer({ x: 0.0, y: 0.1, z: 13.6 });
      bz.player.yaw = 0;
      bz.player.pitch = 0;
      bz.drone.reset();
      bz.viewmodel.setVisible(false);
      bz.drone.deploy(bz.physics.getPlayerFeetPosition(), 0);
      return {
        x: Number(bz.drone.position.x.toFixed(2)),
        y: Number(bz.drone.position.y.toFixed(2)),
        z: Number(bz.drone.position.z.toFixed(2)),
        minFloorY: bz.builtMap.minFloorY
      };
    })()
  `);
  await wait(150);

  // Drive drone forward just to the doorway edge so the barricaded planks + bottom gap are clearly visible!
  const droneMid = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      for (let i = 0; i < 12; i++) {
        bz.drone.update(1 / 60, 1, 0, bz.renderer.camera);
      }
      return {
        x: Number(bz.drone.position.x.toFixed(2)),
        y: Number(bz.drone.position.y.toFixed(2)),
        z: Number(bz.drone.position.z.toFixed(2))
      };
    })()
  `);
  await captureClean('05a_drone_passing_under_door.png');

  // Continue driving drone cleanly under the door into the chalet lobby!
  const droneAfter = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      let minYSeen = bz.drone.position.y;
      for (let i = 0; i < 65; i++) {
        bz.drone.update(1 / 60, 1, 0, bz.renderer.camera);
        if (bz.drone.position.y < minYSeen) minYSeen = bz.drone.position.y;
      }
      return {
        x: Number(bz.drone.position.x.toFixed(2)),
        y: Number(bz.drone.position.y.toFixed(2)),
        z: Number(bz.drone.position.z.toFixed(2)),
        minYSeen: Number(minYSeen.toFixed(2)),
        passedUnderDoor: bz.drone.position.z < 10.2 && bz.drone.position.y >= 0.0
      };
    })()
  `);
  await captureClean('05b_drone_inside_after_door.png');

  // Also test Drone deploy facing a SOLID wall at close range (verify it NEVER clips behind wall or under map!)
  const droneWallSafety = await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.drone.exit();
      // Face South exterior wall tightly at Z=11.55, X=6.0
      bz.physics.teleportPlayer({ x: 6.0, y: 0.1, z: 11.6 });
      bz.player.yaw = 0;
      bz.drone.deploy(bz.physics.getPlayerFeetPosition(), 0);
      let minY = bz.drone.position.y;
      for (let i = 0; i < 40; i++) {
        bz.drone.update(1 / 60, 1, 0, bz.renderer.camera);
        if (bz.drone.position.y < minY) minY = bz.drone.position.y;
      }
      const res = {
        x: Number(bz.drone.position.x.toFixed(2)),
        y: Number(bz.drone.position.y.toFixed(2)),
        z: Number(bz.drone.position.z.toFixed(2)),
        minY: Number(minY.toFixed(2)),
        stayedOutsideWall: bz.drone.position.z > 11.0 && minY >= -0.05
      };
      bz.drone.exit();
      bz.viewmodel.setVisible(true);
      return res;
    })()
  `);

  // 7. DualShock PS4 Mode HUD check (PlayStation glyphs + DualShock badge + weapon inspect!)
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.player.hp = 115;
      bz.player.maxHp = 115;
      bz.physics.teleportPlayer({ x: -1.5, y: 0.1, z: 5.5 });
      bz.player.yaw = -0.35;
      bz.player.pitch = 0.04;
      window.__BREACH_ZERO__.simulateGamepadBadge('DualShock PS4');
      window.__BREACH_ZERO__.inspectWeapon();
    })()
  `);
  await wait(450);
  await captureClean('11_desktop_dualshock_hud.png');

  // 8. Metro Labs V4 (curved subway tunnel arch ribs + rounded subway car + bio tanks)
  await win.webContents.executeJavaScript(`
    (() => {
      window.__BREACH_ZERO__.setTouchMode('off');
      window.__BREACH_ZERO__.startMatch('domination', 'metro_labs', 'alpha');
    })()
  `);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -8.0, y: 0.1, z: 11.5 });
      bz.player.yaw = -0.38;
      bz.player.pitch = 0.04;
    })()
  `);
  await wait(350);
  await captureClean('06_desktop_metro_labs.png');

  // 9. Citadel Bank V4 (grand marble staircase top landing + columns + CEO hatch)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('tdm', 'citadel_bank', 'alpha');`);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: 0.0, y: 0.1, z: 10.5 });
      bz.player.yaw = 0.0;
      bz.player.pitch = 0.08;
    })()
  `);
  await wait(350);
  await captureClean('07_desktop_citadel_bank.png');

  // 10. Port Kraken V4 (Dispatch upper deck hatch check + cranes/crates)
  await win.webContents.executeJavaScript(`window.__BREACH_ZERO__.startMatch('tdm', 'port_kraken', 'alpha');`);
  await wait(1100);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: 4.5, y: 4.1, z: 1.5 });
      bz.player.yaw = 0.65;
      bz.player.pitch = -0.18;
    })()
  `);
  await wait(350);
  await captureClean('08_desktop_port_kraken.png');

  // 11. Mobile Landscape (844x390 — iPhone/Android flagship horizontal)
  win.setContentSize(844, 390);
  await wait(450);

  // 11a. Mobile Gameplay with Pro Multi-Touch HUD active!
  await win.webContents.executeJavaScript(`
    (() => {
      window.__BREACH_ZERO__.startMatch('hardpoint', 'alpine_chalet', 'alpha');
    })()
  `);
  await wait(1000);
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      bz.physics.teleportPlayer({ x: -2.8, y: 0.1, z: 6.5 });
      bz.player.yaw = -0.45;
      bz.player.pitch = 0.02;
      window.__BREACH_ZERO__.setTouchMode('on');
    })()
  `);
  await wait(350);
  await captureClean('10_mobile_gameplay_touch.png');

  const mobileTouchMetrics = await win.webContents.executeJavaScript(`
    (() => {
      const root = document.getElementById('touch-hud');
      const visible = Boolean(root && !root.classList.contains('hidden'));
      const r = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: Math.round(b.left), y: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom) };
      };
      const overlaps = (a, b) => Boolean(a && b && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y);
      const joy = r('#touch-joy-base');
      const fireL = r('#tb-fire-l');
      const strip = r('.touch-lean-strip');
      const radar = r('#radar-wrap');
      const hudBl = r('#hud-bl');
      return {
        touchVisible: visible,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        joy,
        fireL,
        strip,
        radar,
        hudBl,
        overlapsJoyFireL: overlaps(joy, fireL),
        overlapsJoyStrip: overlaps(joy, strip),
        overlapsJoyHudBl: overlaps(joy, hudBl),
        overlapsRadarStrip: overlaps(radar, strip)
      };
    })()
  `);

  // 11b. Mobile Menu Play Hub (844x390)
  await win.webContents.executeJavaScript(`
    (() => {
      window.__BREACH_ZERO__.app.returnToMenu?.();
      document.getElementById('btn-quit-menu')?.click();
    })()
  `);
  // Trigger returnToMenu cleanly via pause -> quit
  await win.webContents.executeJavaScript(`
    (() => {
      const bz = window.__BREACH_ZERO__.app;
      if (bz.state !== 'menu') {
        bz.togglePause();
        document.getElementById('btn-quit-menu')?.click();
      }
    })()
  `);
  await wait(500);
  await captureClean('09_mobile_menu_landscape.png');

  const mobileMenuMetrics = await win.webContents.executeJavaScript(`
    (() => {
      const nav = document.getElementById('hub-topbar');
      const dock = document.querySelector('.play-dock');
      return {
        viewport: { w: window.innerWidth, h: window.innerHeight },
        bodyOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        topbarOverflowX: nav ? nav.scrollWidth - nav.clientWidth : 0,
        dockHeight: dock ? Math.round(dock.getBoundingClientRect().height) : 0
      };
    })()
  `);

  const report = {
    desktopMenuMetrics,
    droneStart,
    droneMid,
    droneAfter,
    droneWallSafety,
    mobileTouchMetrics,
    mobileMenuMetrics,
    errors
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  server.close();
  app.exit(errors.length > 0 ? 1 : 0);
}).catch((err) => {
  fs.writeFileSync(path.join(outDir, 'error.txt'), String((err && err.stack) || err));
  app.exit(1);
});
