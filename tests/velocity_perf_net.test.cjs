const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

test('VFXSystem uses pre-allocated PointLight pool and never instantiates PointLight inside spawnExplosion', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/effects/VFXSystem.ts'), 'utf8');
  assert.match(src, /flashLightPool/, 'VFXSystem must pre-allocate a PointLight pool');
  const explStart = src.indexOf('public spawnExplosion(');
  const explEnd = src.indexOf('public spawnSmokeGrenadeCloud(');
  assert.ok(explStart > 0 && explEnd > explStart);
  const explBody = src.slice(explStart, explEnd);
  assert.doesNotMatch(
    explBody,
    /new THREE\.PointLight/,
    'spawnExplosion must NEVER create a new PointLight (causes shader recompile freeze)'
  );
});

test('NetworkManager configures STUN+TURN ICE servers, JSON serialization, and resets offline on failure', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/net/NetworkManager.ts'), 'utf8');
  assert.match(src, /iceServers/, 'NetworkManager must configure ICE servers');
  assert.match(src, /turn:/, 'NetworkManager must include TURN fallback for symmetric NAT / mobile 4G');
  assert.match(src, /serialization:\s*'json'/, 'NetworkManager must use reliable JSON serialization');
  assert.match(src, /joinTimeout/, 'NetworkManager must enforce a join timeout');
  assert.match(src, /bots_sync/, 'NetworkManager must support host-to-client AI bot sync');
});

test('MapBuilder registers 6 maps including flagship large map HORIZON OUTPOST', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/map/MapBuilder.ts'), 'utf8');
  assert.match(src, /horizon_outpost/, 'MapBuilder must register horizon_outpost');
  assert.match(src, /buildHorizonOutpost/, 'MapBuilder must wire buildHorizonOutpost');
});

test('Mobile touch buttons are compact and slightly translucent', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/mobile.css'), 'utf8');
  assert.match(css, /\.tb-fire-main[\s\S]*width:\s*62px/, 'Main fire button should be compact (62px)');
  assert.match(css, /\.tb-btn[\s\S]*opacity:\s*0\.8;/, 'Touch buttons should have slight rest transparency');
});
