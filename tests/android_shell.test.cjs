const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const mainActivityPath = path.join(
  rootDir,
  'android',
  'app',
  'src',
  'main',
  'java',
  'fr',
  'creaostudio',
  'breachzero',
  'MainActivity.java'
);
const manifestPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const indexHtmlPath = path.join(rootDir, 'index.html');
const mobileCssPath = path.join(rootDir, 'src', 'styles', 'mobile.css');

test('Android 15+ insets applied on parent FrameLayout container (never WebView directly)', () => {
  const java = fs.readFileSync(mainActivityPath, 'utf8');
  assert.match(java, /FrameLayout\s+root\s*=\s*new\s+FrameLayout\(this\)/);
  assert.match(java, /root\.setBackgroundColor\(APP_BG_COLOR\)/);
  assert.match(java, /root\.setOnApplyWindowInsetsListener/);
  assert.match(java, /WindowInsets\.Type\.systemBars\(\)/);
  assert.match(java, /WindowInsets\.Type\.displayCutout\(\)/);
  assert.match(java, /WindowInsets\.Type\.ime\(\)/);
  assert.match(java, /v\.setPadding\(bars\.left,\s*bars\.top,\s*bars\.right,\s*bars\.bottom\)/);
  assert.doesNotMatch(java, /webView\.setOnApplyWindowInsetsListener/);
});

test('Android WebView serves bundled Vite dist over HTTPS virtual origin with WASM/HDR MIME types', () => {
  const java = fs.readFileSync(mainActivityPath, 'utf8');
  assert.match(java, /https:\/\/"\s*\+\s*VIRTUAL_HOST\s*\+\s*"\/index\.html/);
  assert.match(java, /shouldInterceptRequest/);
  assert.match(java, /application\/wasm/);
  assert.match(java, /application\/javascript/);
  assert.match(java, /\.endsWith\("\.hdr"\)/);
  assert.match(java, /LAYER_TYPE_HARDWARE/);
});

test('AndroidManifest enables hardware acceleration, WebGL/GLES3, gamepad and sensorLandscape', () => {
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  assert.match(manifest, /android:hardwareAccelerated="true"/);
  assert.match(manifest, /android:screenOrientation="sensorLandscape"/);
  assert.match(manifest, /android\.hardware\.gamepad/);
  assert.match(manifest, /android\.permission\.INTERNET/);
});

test('Web shell declares viewport-fit=cover and safe-area-inset margins', () => {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const css = fs.readFileSync(mobileCssPath, 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /env\(safe-area-inset-left/);
  assert.match(css, /env\(safe-area-inset-right/);
});
