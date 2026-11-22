import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const texDir = path.join(rootDir, 'public', 'assets', 'textures');
const envDir = path.join(rootDir, 'public', 'assets', 'env');

fs.mkdirSync(texDir, { recursive: true });
fs.mkdirSync(envDir, { recursive: true });

// Curated CC0 PBR textures from Poly Haven (1K jpg for fast load + sharp PBR detail)
const TEXTURES = [
  { id: 'brick_4', name: 'brick' },
  { id: 'grey_plaster', name: 'plaster' },
  { id: 'brushed_concrete', name: 'concrete' },
  { id: 'rectangular_parquet', name: 'parquet' },
  { id: 'oak_wood_planks', name: 'wood' },
  { id: 'plywood', name: 'plywood' },
  { id: 'metal_plate', name: 'metal' },
  { id: 'box_profile_metal_sheet', name: 'garage_metal' },
  { id: 'asphalt_02', name: 'asphalt' },
  { id: 'brown_floor_tiles', name: 'tile' },
  { id: 'grey_roof_01', name: 'roof' },
  { id: 'marble_01', name: 'marble' },
  { id: 'corrugated_iron_02', name: 'container' },
  { id: 'dirty_carpet', name: 'carpet' },
  { id: 'stone_tiles', name: 'stone_tile' },
  { id: 'rust_coarse_01', name: 'rust_metal' },
  { id: 'snow_02', name: 'snow' },
  { id: 'asphalt_snow', name: 'asphalt_snow' },
  { id: 'long_white_tiles', name: 'lab_tile' },
  { id: 'terrazzo_tiles', name: 'terrazzo' },
  { id: 'painted_concrete', name: 'painted_concrete' },
  { id: 'bark_brown_01', name: 'bark' }
];

const HDRIS = [
  { id: 'qwantani_dusk_2', name: 'dusk_sky' },
  { id: 'winter_evening', name: 'winter_sky' },
  { id: 'overcast_industrial_courtyard', name: 'overcast_sky' }
];

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
    return 'cached';
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return `${Math.round(buf.length / 1024)} KB`;
}

function pickUrl(fileMap, preferFormats = ['jpg', 'png']) {
  if (!fileMap || !fileMap['1k']) return null;
  for (const fmt of preferFormats) {
    if (fileMap['1k'][fmt] && fileMap['1k'][fmt].url) {
      return { url: fileMap['1k'][fmt].url, ext: fmt };
    }
  }
  const firstKey = Object.keys(fileMap['1k'])[0];
  return firstKey ? { url: fileMap['1k'][firstKey].url, ext: firstKey } : null;
}

async function fetchTextureSet({ id, name }) {
  const res = await fetch(`https://api.polyhaven.com/files/${id}`);
  if (!res.ok) throw new Error(`API ${res.status} for ${id}`);
  const data = await res.json();

  const outFolder = path.join(texDir, name);
  fs.mkdirSync(outFolder, { recursive: true });

  const channels = [
    { keys: ['Diffuse', 'col', 'albedo'], out: 'diff' },
    { keys: ['nor_gl', 'Normal'], out: 'nor' },
    { keys: ['Rough', 'roughness'], out: 'rough' },
    { keys: ['arm', 'AO'], out: 'arm' }
  ];

  const manifestEntry = {};

  for (const ch of channels) {
    let picked = null;
    for (const k of ch.keys) {
      if (data[k]) {
        picked = pickUrl(data[k], ['jpg', 'png']);
        if (picked) break;
      }
    }
    if (!picked) continue;
    const fileName = `${ch.out}.${picked.ext}`;
    const dest = path.join(outFolder, fileName);
    const status = await downloadFile(picked.url, dest);
    manifestEntry[ch.out] = `assets/textures/${name}/${fileName}`;
    console.log(`  [tex] ${name}/${fileName} (${status})`);
  }

  return manifestEntry;
}

async function fetchHdri({ id, name }) {
  const res = await fetch(`https://api.polyhaven.com/files/${id}`);
  if (!res.ok) throw new Error(`API ${res.status} for ${id}`);
  const data = await res.json();
  const hdri = data.hdri && data.hdri['1k'] && data.hdri['1k'].hdr;
  if (!hdri || !hdri.url) throw new Error(`No 1k hdr for ${id}`);
  const dest = path.join(envDir, `${name}.hdr`);
  const status = await downloadFile(hdri.url, dest);
  console.log(`  [hdr] ${name}.hdr (${status})`);
  return `assets/env/${name}.hdr`;
}

async function main() {
  console.log('Fetching CC0 PBR textures & HDRI from Poly Haven...');
  const manifest = { textures: {}, env: {} };

  for (const t of TEXTURES) {
    try {
      manifest.textures[t.name] = await fetchTextureSet(t);
    } catch (err) {
      console.warn(`  [warn] failed texture ${t.id}:`, err.message);
    }
  }

  for (const h of HDRIS) {
    try {
      manifest.env[h.name] = await fetchHdri(h);
    } catch (err) {
      console.warn(`  [warn] failed hdri ${h.id}:`, err.message);
    }
  }

  fs.writeFileSync(
    path.join(rootDir, 'public', 'assets', 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  );
  console.log('Done! Manifest written to public/assets/manifest.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
