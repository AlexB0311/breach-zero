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

test('TacticalAI updates dead bot visuals so killed bots collapse cleanly instead of freezing', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/ai/TacticalAI.ts'), 'utf8');
  assert.match(
    src,
    /if\s*\(!bot\.alive\)\s*\{\s*bot\.updateVisuals\(dt,\s*0\);/,
    'TacticalAI must call bot.updateVisuals(dt, 0) for dead bots'
  );
});

test('BotEntity uses shared low-poly geometries for maximum mobile FPS', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/entities/BotEntity.ts'), 'utf8');
  assert.match(src, /SHARED_BOT_GEO/, 'BotEntity must share low-poly geometries across all bots');
  assert.doesNotMatch(src, /RoundedBoxGeometry/, 'BotEntity must not allocate heavy RoundedBoxGeometry per bot');
});

test('MapBuilder registers 4 streamlined maps without Citadel Bank or Villa Kilo', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/map/MapBuilder.ts'), 'utf8');
  const mapsStart = src.indexOf('export const MAPS');
  const mapsEnd = src.indexOf('export interface BuiltMap');
  const mapsBlock = src.slice(mapsStart, mapsEnd);
  assert.match(mapsBlock, /horizon_outpost/);
  assert.match(mapsBlock, /alpine_chalet/);
  assert.match(mapsBlock, /metro_labs/);
  assert.match(mapsBlock, /port_kraken/);
  assert.doesNotMatch(mapsBlock, /citadel_bank/);
  assert.doesNotMatch(mapsBlock, /villa_kilo/);
});

test('Mobile touch buttons are compact and slightly translucent', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/mobile.css'), 'utf8');
  assert.match(css, /\.tb-fire-main[\s\S]*width:\s*62px/, 'Main fire button should be compact (62px)');
  assert.match(css, /\.tb-btn[\s\S]*opacity:\s*0\.8;/, 'Touch buttons should have slight rest transparency');
});
