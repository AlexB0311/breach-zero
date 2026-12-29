const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

test('MapBuilder and DestructionSystem dispose GPU resources via disposeHierarchy', () => {
  const mb = fs.readFileSync(path.join(ROOT, 'src/map/MapBuilder.ts'), 'utf8');
  const ds = fs.readFileSync(path.join(ROOT, 'src/destruction/DestructionSystem.ts'), 'utf8');
  assert.match(mb, /disposeHierarchy\(/);
  assert.match(ds, /disposeHierarchy\(/);
  assert.doesNotMatch(mb, /buildCitadelBank|buildVillaKilo/);
  assert.match(ds, /sharedCellGeos/);
});

test('GameRenderer supports GTAOPass, camera-following shadows, per-map grading and render stats', () => {
  const r = fs.readFileSync(path.join(ROOT, 'src/engine/Renderer.ts'), 'utf8');
  assert.match(r, /GTAOPass/);
  assert.match(r, /updateShadowFocus\(/);
  assert.match(r, /MAP_GRADING/);
  assert.match(r, /getRenderStats\(/);
  assert.match(r, /setComfortOptions\(/);
});

test('ModelAssetLoader uses GLTFLoader with safe offline fallback and sharedAsset protection', () => {
  const m = fs.readFileSync(path.join(ROOT, 'src/engine/ModelAssetLoader.ts'), 'utf8');
  const g = fs.readFileSync(path.join(ROOT, 'src/engine/GraphicsUtils.ts'), 'utf8');
  assert.match(m, /GLTFLoader/);
  assert.match(m, /return null;/);
  assert.match(m, /operator_core\.glb/);
  assert.match(m, /weapon_ak12\.glb/);
  assert.match(m, /weapon_r4c\.glb/);
  assert.match(m, /pine_tree\.glb/);
  assert.match(m, /boulder_rock\.glb/);
  assert.match(m, /vehicle_bearcat\.glb/);
  assert.match(m, /tactical_crate\.glb/);
  assert.match(m, /sharedAsset = true/);
  assert.match(g, /sharedAsset/);
  for (const fname of [
    'operator_core.glb',
    'weapon_ak12.glb',
    'weapon_r4c.glb',
    'pine_tree.glb',
    'boulder_rock.glb',
    'vehicle_bearcat.glb',
    'tactical_crate.glb'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/models', fname)), `Missing ${fname}`);
  }
});

test('BotEntity adds grounded contact shadow and keeps shared low-poly geometries', () => {
  const b = fs.readFileSync(path.join(ROOT, 'src/entities/BotEntity.ts'), 'utf8');
  assert.match(b, /SHARED_BOT_GEO/);
  assert.match(b, /contactShadowMesh/);
  assert.match(b, /applyCustomModel\(/);
  assert.doesNotMatch(b, /RoundedBoxGeometry/);
});

test('MapProps provides InstancedMesh, contact shadows, wet puddles and volumetric shafts', () => {
  const mp = fs.readFileSync(path.join(ROOT, 'src/map/MapProps.ts'), 'utf8');
  assert.match(mp, /addInstancedBoxes\(/);
  assert.match(mp, /THREE\.InstancedMesh/);
  assert.match(mp, /addContactShadow\(/);
  assert.match(mp, /addWetPuddle\(/);
  assert.match(mp, /addVolumetricShaft\(/);
  assert.match(mp, /addGroundDetails\(/);
});

test('Weapons are rebalanced: RPG-7V excluded from secondaries, M249 and SPAS-12 tuned', () => {
  const ops = fs.readFileSync(path.join(ROOT, 'src/config/operators.ts'), 'utf8');
  const secMatch = ops.match(/export const SECONDARY_WEAPON_IDS = \[([^\]]+)\]/);
  assert.ok(secMatch, 'SECONDARY_WEAPON_IDS must exist');
  assert.doesNotMatch(secMatch[1], /rpg7/);

  const m249Dmg = ops.match(/m249:\s*\{[\s\S]*?damage:\s*(\d+)/);
  assert.ok(m249Dmg && Number(m249Dmg[1]) <= 38, `M249 damage should be <= 38, got ${m249Dmg?.[1]}`);

  const spasRpm = ops.match(/spas12:\s*\{[\s\S]*?rpm:\s*(\d+)/);
  assert.ok(spasRpm && Number(spasRpm[1]) <= 170, `SPAS-12 rpm should be <= 170, got ${spasRpm?.[1]}`);
});

test('Comfort settings and prefers-reduced-motion are wired', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/main.css'), 'utf8');
  const vfx = fs.readFileSync(path.join(ROOT, 'src/effects/VFXSystem.ts'), 'utf8');
  assert.match(html, /id="cfg-ao"/);
  assert.match(html, /id="cfg-reduced-motion"/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(vfx, /getShakeAmount\(/);
});

test('Asset manifest uses WebP without rough.jpg or marble pack', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'public/assets/manifest.json'), 'utf8');
  const manifest = JSON.parse(raw);
  assert.ok(!manifest.textures.marble, 'marble pack must be removed');
  for (const [k, entry] of Object.entries(manifest.textures)) {
    assert.ok(!entry.rough, `${k} must not reference rough.jpg`);
    assert.ok(entry.diff.endsWith('.webp'), `${k}.diff must be .webp`);
    assert.ok(entry.nor.endsWith('.webp'), `${k}.nor must be .webp`);
    assert.ok(entry.arm.endsWith('.webp'), `${k}.arm must be .webp`);
  }
});

test('Desktop and Android shells declare .webp and .glb MIME types', () => {
  const electronMain = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf8');
  const java = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/java/fr/creaostudio/breachzero/MainActivity.java'),
    'utf8'
  );
  assert.match(electronMain, /'\.webp':\s*'image\/webp'/);
  assert.match(electronMain, /'\.glb':\s*'model\/gltf-binary'/);
  assert.match(java, /\.endsWith\("\.webp"\)/);
  assert.match(java, /\.endsWith\("\.glb"\)/);
});

test('SafeGTAOPass skips Sprites and transparent VFX, and R4-C optic glass is see-through', () => {
  const renderer = fs.readFileSync(path.join(ROOT, 'src/engine/Renderer.ts'), 'utf8');
  const vm = fs.readFileSync(path.join(ROOT, 'src/weapons/WeaponViewmodel.ts'), 'utf8');
  assert.match(renderer, /class SafeGTAOPass extends GTAOPass/);
  assert.match(renderer, /isSprite/);
  assert.match(renderer, /m\.transparent/);
  assert.match(vm, /r4clens/);
  assert.match(vm, /opacity\s*=\s*0\.12/);
});
