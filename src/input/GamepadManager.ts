import { GameConfig, WeaponCategory } from '../types';

export type GamepadProfile = 'playstation' | 'xbox' | 'generic';

export interface GamepadActions {
  moveForward: number;
  moveRight: number;
  lookX: number; // raw normalized look rate [-1..1] with curve applied
  lookY: number;
  firing: boolean;
  adsHeld: boolean;
  sprintActive: boolean;
  holdingInteract: boolean;
  scoreboardHeld: boolean;
  // Edge-triggered actions (true only on press frame)
  jumpPressed: boolean;
  crouchPressed: boolean;
  reloadPressed: boolean;
  interactPressed: boolean;
  swapWeaponPressed: boolean;
  gadgetPressed: boolean;
  grenadePressed: boolean;
  meleePressed: boolean;
  leanLeftPressed: boolean;
  leanRightPressed: boolean;
  dronePressed: boolean;
  pingPressed: boolean;
  flashlightPressed: boolean;
  radioPressed: boolean;
  pausePressed: boolean;
  // Menu navigation edge triggers
  menuPrevTab: boolean;
  menuNextTab: boolean;
  menuConfirm: boolean;
  menuBack: boolean;
  menuNavX: -1 | 0 | 1;
  menuNavY: -1 | 0 | 1;
  hadActivity: boolean;
}

const EMPTY_ACTIONS: GamepadActions = {
  moveForward: 0,
  moveRight: 0,
  lookX: 0,
  lookY: 0,
  firing: false,
  adsHeld: false,
  sprintActive: false,
  holdingInteract: false,
  scoreboardHeld: false,
  jumpPressed: false,
  crouchPressed: false,
  reloadPressed: false,
  interactPressed: false,
  swapWeaponPressed: false,
  gadgetPressed: false,
  grenadePressed: false,
  meleePressed: false,
  leanLeftPressed: false,
  leanRightPressed: false,
  dronePressed: false,
  pingPressed: false,
  flashlightPressed: false,
  radioPressed: false,
  pausePressed: false,
  menuPrevTab: false,
  menuNextTab: false,
  menuConfirm: false,
  menuBack: false,
  menuNavX: 0,
  menuNavY: 0,
  hadActivity: false
};

export interface GamepadConnectionInfo {
  connected: boolean;
  name: string;
  profile: GamepadProfile;
  label: string;
}

/**
 * Native PlayStation DualShock 4 / DualSense / Standard Gamepad API Manager.
 * Features circular radial deadzone, dual-zone exponential FPS aim curve,
 * R6 Siege PlayStation leaning (L3/R3 while ADS), menu navigation & dual-rumble haptics!
 */
export class GamepadManager {
  public connected = false;
  public profile: GamepadProfile = 'playstation';
  public controllerName = '';
  public activeIndex = -1;

  private prevButtons: boolean[] = [];
  private sprintToggled = false;
  private menuRepeatTimer = 0;
  private onConnectionChange?: (info: GamepadConnectionInfo) => void;

  constructor(onConnectionChange?: (info: GamepadConnectionInfo) => void) {
    this.onConnectionChange = onConnectionChange;

    window.addEventListener('gamepadconnected', (e) => {
      const gp = (e as GamepadEvent).gamepad;
      this.bindGamepad(gp);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      const gp = (e as GamepadEvent).gamepad;
      if (gp.index === this.activeIndex) {
        this.activeIndex = -1;
        this.connected = false;
        this.controllerName = '';
        this.sprintToggled = false;
        this.emitStatus();
      }
    });

    // Scan already-connected pads on startup
    this.scanExisting();
  }

  private scanExisting(): void {
    const pads = navigator.getGamepads?.() || [];
    for (const gp of pads) {
      if (gp && gp.connected) {
        this.bindGamepad(gp);
        return;
      }
    }
  }

  private bindGamepad(gp: Gamepad): void {
    this.activeIndex = gp.index;
    this.connected = true;
    this.controllerName = gp.id || 'Manette';
    this.profile = detectProfile(gp.id);
    this.prevButtons = new Array(Math.max(20, gp.buttons.length)).fill(false);
    this.emitStatus();
  }

  public getConnectionInfo(): GamepadConnectionInfo {
    const label = !this.connected
      ? 'Aucune manette'
      : this.profile === 'playstation'
      ? this.controllerName.toLowerCase().includes('dualsense') || this.controllerName.toLowerCase().includes('0ce6')
        ? 'DualSense PS5'
        : 'DualShock PS4'
      : this.profile === 'xbox'
      ? 'Manette Xbox'
      : 'Manette USB / BT';
    return {
      connected: this.connected,
      name: this.controllerName,
      profile: this.profile,
      label
    };
  }

  private emitStatus(): void {
    this.onConnectionChange?.(this.getConnectionInfo());
  }

  private getActiveGamepad(): Gamepad | null {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    if (this.activeIndex >= 0 && pads[this.activeIndex]?.connected) {
      return pads[this.activeIndex];
    }
    for (const gp of pads) {
      if (gp && gp.connected) {
        this.bindGamepad(gp);
        return gp;
      }
    }
    if (this.connected) {
      this.connected = false;
      this.activeIndex = -1;
      this.emitStatus();
    }
    return null;
  }

  public poll(dt: number, config: GameConfig, inMenu: boolean): GamepadActions {
    const gp = this.getActiveGamepad();
    if (!gp) return { ...EMPTY_ACTIONS };

    const out: GamepadActions = { ...EMPTY_ACTIONS };
    const dz = Math.max(0.05, Math.min(0.32, config.controllerDeadzone || 0.13));

    const btnDown = (idx: number, threshold = 0.25): boolean => {
      const b = gp.buttons[idx];
      if (!b) return false;
      return b.pressed || b.value > threshold;
    };
    const justPressed = (idx: number, threshold = 0.35): boolean => {
      const cur = btnDown(idx, threshold);
      const prev = Boolean(this.prevButtons[idx]);
      return cur && !prev;
    };

    // Circular radial deadzone + responsive FPS curve helper
    const applyRadialStick = (rawX: number, rawY: number, exp: number): [number, number] => {
      const mag = Math.hypot(rawX, rawY);
      if (mag <= dz) return [0, 0];
      const norm = Math.min(1, (mag - dz) / (1 - dz));
      let curved = Math.pow(norm, exp);
      // Outer turn-acceleration boost for crisp 180° snaps while preserving fine center aiming
      if (norm > 0.88) curved *= 1 + (norm - 0.88) * 2.2;
      return [(rawX / mag) * curved, (rawY / mag) * curved];
    };

    const [lx, ly] = applyRadialStick(gp.axes[0] || 0, gp.axes[1] || 0, 1.25);
    const [rx, ry] = applyRadialStick(gp.axes[2] || 0, gp.axes[3] || 0, 1.85);

    out.moveRight = lx;
    out.moveForward = -ly; // Stick up (-1) = forward (+1)
    out.lookX = rx;
    out.lookY = ry;

    // Analog triggers (L2 = 6, R2 = 7)
    out.adsHeld = btnDown(6, 0.18);
    out.firing = btnDown(7, 0.18);

    // Core PlayStation DualShock / DualSense mapping (Standard Gamepad API indices)
    // 0: Cross (✕), 1: Circle (○), 2: Square (□), 3: Triangle (△)
    // 4: L1, 5: R1, 6: L2, 7: R2, 8: Share/Create, 9: Options, 10: L3, 11: R3
    // 12: D-Up, 13: D-Down, 14: D-Left, 15: D-Right, 17: Touchpad click
    out.jumpPressed = justPressed(0);
    out.crouchPressed = justPressed(1);
    out.reloadPressed = justPressed(2);
    out.interactPressed = justPressed(2);
    out.holdingInteract = btnDown(2, 0.35);
    out.swapWeaponPressed = justPressed(3);
    out.grenadePressed = justPressed(4);
    out.gadgetPressed = justPressed(5);
    out.pausePressed = justPressed(9);
    out.scoreboardHeld = btnDown(17) || btnDown(8);

    const l3Pressed = justPressed(10);
    const r3Pressed = justPressed(11);

    // R6 Siege Console Layout: L3/R3 lean left/right while ADS; otherwise L3 sprints & R3 melees!
    if (out.adsHeld) {
      if (l3Pressed) out.leanLeftPressed = true;
      if (r3Pressed) out.leanRightPressed = true;
    } else {
      if (l3Pressed && out.moveForward > 0.25) {
        this.sprintToggled = !this.sprintToggled;
      }
      if (r3Pressed) out.meleePressed = true;
    }
    if (out.moveForward <= 0.2 || out.adsHeld) {
      this.sprintToggled = false;
    }
    out.sprintActive = this.sprintToggled || (btnDown(10) && out.moveForward > 0.35 && !out.adsHeld);

    out.pingPressed = justPressed(12);
    out.radioPressed = justPressed(13);
    out.flashlightPressed = justPressed(14);
    out.dronePressed = justPressed(15);

    // Menu navigation helpers
    if (inMenu) {
      out.menuPrevTab = justPressed(4);
      out.menuNextTab = justPressed(5);
      out.menuConfirm = justPressed(0);
      out.menuBack = justPressed(1);

      this.menuRepeatTimer = Math.max(0, this.menuRepeatTimer - dt);
      const navUp = justPressed(12) || (ly < -0.65 && this.menuRepeatTimer <= 0);
      const navDown = justPressed(13) || (ly > 0.65 && this.menuRepeatTimer <= 0);
      const navLeft = justPressed(14) || (lx < -0.65 && this.menuRepeatTimer <= 0);
      const navRight = justPressed(15) || (lx > 0.65 && this.menuRepeatTimer <= 0);
      if (navUp) {
        out.menuNavY = -1;
        this.menuRepeatTimer = 0.22;
      } else if (navDown) {
        out.menuNavY = 1;
        this.menuRepeatTimer = 0.22;
      }
      if (navLeft) {
        out.menuNavX = -1;
        this.menuRepeatTimer = 0.22;
      } else if (navRight) {
        out.menuNavX = 1;
        this.menuRepeatTimer = 0.22;
      }
    }

    // Track if ANY controller stick/button had activity this frame (auto-switches HUD glyph mode!)
    let anyBtn = false;
    for (let i = 0; i < gp.buttons.length; i++) {
      const pressed = btnDown(i, 0.25);
      if (pressed) anyBtn = true;
      this.prevButtons[i] = pressed;
    }
    out.hadActivity =
      anyBtn ||
      Math.abs(out.moveForward) > 0.05 ||
      Math.abs(out.moveRight) > 0.05 ||
      Math.abs(out.lookX) > 0.05 ||
      Math.abs(out.lookY) > 0.05;

    return out;
  }

  /**
   * Play DualShock 4 / DualSense dual-rumble haptic feedback (safe no-op if unsupported).
   */
  public rumble(
    strongMagnitude: number,
    weakMagnitude: number,
    durationMs: number,
    enabled = true
  ): void {
    if (!enabled) return;
    const gp = this.getActiveGamepad() as (Gamepad & {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number }
        ) => Promise<void>;
      };
    }) | null;
    if (!gp?.vibrationActuator?.playEffect) return;
    try {
      gp.vibrationActuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(25, Math.min(800, durationMs)),
          weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
          strongMagnitude: Math.max(0, Math.min(1, strongMagnitude))
        })
        .catch(() => {});
    } catch {
      // ignore unsupported actuator
    }
  }

  public rumbleShot(category: WeaponCategory, suppressed = false, enabled = true): void {
    const scale = suppressed ? 0.55 : 1.0;
    if (category === 'launcher') {
      this.rumble(1.0, 0.9, 170, enabled);
    } else if (category === 'shotgun' || category === 'dmr') {
      this.rumble(0.85 * scale, 0.7 * scale, 115, enabled);
    } else if (category === 'lmg') {
      this.rumble(0.55 * scale, 0.65 * scale, 65, enabled);
    } else if (category === 'smg') {
      this.rumble(0.24 * scale, 0.42 * scale, 40, enabled);
    } else if (category === 'pistol') {
      this.rumble(0.38 * scale, 0.48 * scale, 55, enabled);
    } else {
      this.rumble(0.42 * scale, 0.52 * scale, 52, enabled);
    }
  }

  public rumbleExplosion(intensity = 1.0, enabled = true): void {
    this.rumble(Math.min(1, 0.95 * intensity), Math.min(1, 0.85 * intensity), 320, enabled);
  }

  public rumbleDamage(intensity = 0.7, enabled = true): void {
    this.rumble(Math.min(1, 0.75 * intensity), Math.min(1, 0.55 * intensity), 160, enabled);
  }

  public rumbleHit(killed: boolean, enabled = true): void {
    this.rumble(killed ? 0.45 : 0.15, killed ? 0.65 : 0.35, killed ? 95 : 42, enabled);
  }
}

function detectProfile(id: string): GamepadProfile {
  const s = (id || '').toLowerCase();
  if (
    s.includes('dualshock') ||
    s.includes('dualsense') ||
    s.includes('playstation') ||
    s.includes('054c') ||
    s.includes('wireless controller') ||
    s.includes('ps4') ||
    s.includes('ps5')
  ) {
    return 'playstation';
  }
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) {
    return 'xbox';
  }
  return 'playstation'; // Default to PlayStation DualShock glyphs as requested
}
