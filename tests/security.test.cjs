const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { buildSync } = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

test('Un nom de joueur reçu du réseau ne peut pas contenir de balise HTML', async () => {
  const outfile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bz-')), 'net.mjs');
  buildSync({
    entryPoints: [path.join(ROOT, 'src/net/NetworkManager.ts')],
    bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'silent'
  });
  globalThis.window ??= globalThis;
  const { cleanNetMessage } = await import(pathToFileURL(outfile).href);

  const lobby = cleanNetMessage({ type: 'lobby_state', players: [{ name: '<img src=x onerror=alert(1)>', team: 'alpha' }] });
  assert.doesNotMatch(lobby.players[0].name, /[<>&"'`]/);
  assert.equal(lobby.players[0].team, 'alpha');
  assert.equal(cleanNetMessage({ type: 'chat', from: '<b>', text: "l'eau" }).text, "l'eau");
  assert.equal(cleanNetMessage({ type: 'chat', from: '<b>', text: 'x' }).from, 'b');
  assert.equal(cleanNetMessage(null), null);
  assert.equal(cleanNetMessage({ name: 'sans type' }), null);
});

test('La fenêtre Windows reste sur le jeu et isolée du système', () => {
  const src = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf8');
  assert.match(src, /sandbox: true/);
  assert.match(src, /contextIsolation: true/);
  assert.match(src, /nodeIntegration: false/);
  assert.match(src, /setWindowOpenHandler/);
  assert.match(src, /will-navigate/);
  assert.match(src, /distDir \+ path\.sep/);
});
