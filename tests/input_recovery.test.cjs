const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadClass(file, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => ({}), ...globals });
  return exports;
}

function touchHarness() {
  const elements = new Map();
  function element(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set();
    const listeners = new Map();
    const el = {
      style: {}, textContent: '', captured: null,
      classList: {
        add: c => classes.add(c), remove: c => classes.delete(c),
        contains: c => classes.has(c),
        toggle: (c, on) => on ? classes.add(c) : classes.delete(c)
      },
      addEventListener: (name, fn) => {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(fn);
      },
      setPointerCapture: id => { el.captured = id; },
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      querySelectorAll: () => [...elements.values()].filter(e => e.classList.contains('pressed')),
      dispatch(name, pointerId = 1, x = 0, y = 0) {
        for (const fn of listeners.get(name) || []) {
          fn({ pointerId, clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} });
        }
      }
    };
    elements.set(id, el);
    return el;
  }
  const state = { firing: false, holding: false };
  const callbacks = new Proxy({}, { get: (_, name) => {
    if (name === 'onFireChange') return value => { state.firing = value; };
    if (name === 'onInteractHoldChange') return value => { state.holding = value; };
    return () => {};
  } });
  const { TouchControls } = loadClass('src/input/TouchControls.ts', {
    document: { getElementById: element }
  });
  return { touch: new TouchControls(callbacks), element, state };
}

test('left trigger captures the finger and ignores release from a different finger', () => {
  const { element, state } = touchHarness();
  const fire = element('tb-fire-l');
  fire.dispatch('pointerdown', 7);
  assert.equal(fire.captured, 7);
  assert.equal(state.firing, true);
  fire.dispatch('pointerup', 8);
  assert.equal(state.firing, true);
  fire.dispatch('lostpointercapture', 7);
  assert.equal(state.firing, false);
});

test('releasing one trigger preserves firing while the other is held', () => {
  const { element, state } = touchHarness();
  element('tb-fire-l').dispatch('pointerdown', 1);
  element('tb-fire-r').dispatch('pointerdown', 2);
  element('tb-fire-r').dispatch('pointerdown', 3);
  element('tb-fire-r').dispatch('pointerup', 3);
  element('tb-fire-l').dispatch('pointerup', 1);
  assert.equal(state.firing, true);
  element('tb-fire-r').dispatch('pointercancel', 2);
  assert.equal(state.firing, false);
});

test('objective hold ends when pointer capture is lost', () => {
  const { element, state } = touchHarness();
  const button = element('tb-context');
  button.dispatch('pointerdown', 4);
  assert.equal(button.captured, 4);
  button.dispatch('pointercancel', 9);
  assert.equal(state.holding, true);
  button.dispatch('lostpointercapture', 4);
  assert.equal(state.holding, false);
  assert.equal(button.classList.contains('pressed'), false);
});

test('lost joystick capture stops movement and permits a fresh gesture', () => {
  const { touch, element } = touchHarness();
  const joystick = element('touch-joy-zone');
  joystick.dispatch('pointerdown', 1);
  joystick.dispatch('pointermove', 1, 0, -70);
  assert.equal(touch.autoSprint, true);
  joystick.dispatch('lostpointercapture', 1);
  assert.equal(touch.moveForward, 0);
  assert.equal(touch.autoSprint, false);
  joystick.dispatch('pointerdown', 2);
  joystick.dispatch('pointermove', 2, 40, 0);
  assert.ok(touch.moveRight > 0);
});

test('hiding touch HUD cancels actions and clears all pressed styles', () => {
  const { touch, element, state } = touchHarness();
  element('tb-fire-l').dispatch('pointerdown', 1);
  element('tb-context').dispatch('pointerdown', 2);
  element('tb-reload').dispatch('pointerdown', 3);
  touch.setVisible(false);
  assert.equal(state.firing, false);
  assert.equal(state.holding, false);
  assert.equal(element('touch-hud').querySelectorAll().length, 0);
  element('tb-fire-l').dispatch('pointerdown', 4);
  assert.equal(state.firing, true);
});

test('player input reset releases fire, aim, movement and queued jump without losing health or ammo', () => {
  const { PlayerController } = loadClass('src/entities/PlayerController.ts');
  const player = Object.create(PlayerController.prototype);
  Object.assign(player, {
    keys: new Set(['KeyW', 'KeyF']), mouseDownLeft: true, semiAutoLock: true,
    analogForward: 1, analogRight: 1, analogSprint: true, jumpQueued: true,
    ads: true, sprinting: true, leanTarget: -1, hp: 72, ammo: { mag: 12 }
  });
  player.resetInputs();
  assert.equal(player.keys.size, 0);
  for (const key of ['mouseDownLeft', 'semiAutoLock', 'analogSprint', 'jumpQueued', 'ads', 'sprinting']) {
    assert.equal(player[key], false, key);
  }
  for (const key of ['analogForward', 'analogRight', 'leanTarget']) assert.equal(player[key], 0, key);
  assert.equal(player.hp, 72);
  assert.equal(player.ammo.mag, 12);
});
