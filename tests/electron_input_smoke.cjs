const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../dist');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(err ? '' : data);
  });
});

app.whenReady().then(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const win = new BrowserWindow({ show: false, width: 1280, height: 720,
    webPreferences: { backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_event, level, message) => {
    if (level >= 3 && !/peerjs/i.test(message)) errors.push(message);
  });
  try {
    await win.loadURL(`http://127.0.0.1:${server.address().port}/`);
    await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const deadline = Date.now() + 45000;
      const timer = setInterval(() => {
        if (window.__BREACH_ZERO__) { clearInterval(timer); resolve(true); }
        else if (Date.now() > deadline) { clearInterval(timer); reject(new Error('Boot timeout')); }
      }, 100);
    })`);
    const result = await win.webContents.executeJavaScript(`(() => {
      const api = window.__BREACH_ZERO__;
      api.setTouchMode('on');
      api.startMatch('tdm', 'metro_labs', 'alpha');
      const game = api.app;
      game.player.keys.add('KeyW');
      game.player.mouseDownLeft = true;
      game.player.ads = true;
      game.player.jumpQueued = true;
      window.dispatchEvent(new Event('blur'));
      const paused = game.state === 'paused' && game.player.keys.size === 0 &&
        !game.player.mouseDownLeft && !game.player.ads && !game.player.jumpQueued;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', repeat: true }));
      const repeatedPauseIgnored = game.state === 'paused';
      game.resumeGame();
      const resumed = game.state === 'playing' && game.touch.visible;
      game.togglePause();
      const pausedAgain = game.state === 'paused';
      game.returnToMenu();
      return { paused, repeatedPauseIgnored, resumed, pausedAgain, menu: game.state === 'menu' };
    })()`);
    for (const [name, passed] of Object.entries(result)) assert.equal(passed, true, name);
    assert.deepEqual(errors, [], 'Browser console errors');
    console.log('PASS: WebGL boot, match launch, blur pause, input reset, repeated pause key, resume, return to menu');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  } finally {
    server.close();
  }
});
