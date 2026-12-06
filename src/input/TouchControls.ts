export interface TouchCallbacks {
  onLookDelta: (dx: number, dy: number) => void;
  onFireChange: (firing: boolean) => void;
  onAdsToggle: () => void;
  onJump: () => void;
  onCrouch: () => void;
  onReload: () => void;
  onMelee: () => void;
  onSwapWeapon: () => void;
  onGadget: () => void;
  onGrenade: () => void;
  onLean: (dir: -1 | 1) => void;
  onDrone: () => void;
  onDroneSonar: () => void;
  onPing: () => void;
  onFlashlight: () => void;
  onInteractTap: () => void;
  onInteractHoldChange: (holding: boolean) => void;
  onPause: () => void;
  onScoreboardToggle: () => void;
  onFullscreenToggle: () => void;
  onTouchActivity: () => void;
}

export interface TouchHudSync {
  ads: boolean;
  crouched: boolean;
  lean: number;
  droneActive: boolean;
  flashlightOn: boolean;
  gadgetCount: number;
  throwableCount: number;
  contextLabel: string | null;
}

/**
 * Pro Mobile Multi-Touch FPS + Optional Gyroscope Controller (COD Mobile × R6 Mobile ergonomics).
 * Supports simultaneous 4-finger claw play: dynamic left thumbstick with auto-sprint lock,
 * right-side drag aiming, aim-while-firing right trigger, left fire trigger, lean L/R pills,
 * dynamic context objective button & safe-area-inset support for Android 15+ / iOS notches.
 */
export class TouchControls {
  private root: HTMLElement;
  private cb: TouchCallbacks;

  private joyZone: HTMLElement;
  private joyBase: HTMLElement;
  private joyKnob: HTMLElement;
  private joySprintBadge: HTMLElement;
  private lookZone: HTMLElement;

  private btnFireR: HTMLElement;
  private btnFireL: HTMLElement;
  private btnAds: HTMLElement;
  private btnCrouch: HTMLElement;
  private btnLeanL: HTMLElement;
  private btnLeanR: HTMLElement;
  private btnGadget: HTMLElement;
  private btnGrenade: HTMLElement;
  private btnDrone: HTMLElement;
  private btnLight: HTMLElement;
  private btnContext: HTMLElement;
  private elGadgetCnt: HTMLElement;
  private elGrenadeCnt: HTMLElement;

  // Live analog joystick outputs read each frame
  public moveForward = 0;
  public moveRight = 0;
  public autoSprint = false;
  public enabled = false;
  public visible = false;

  // Multi-touch pointer tracking by pointerId
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private fireAimPointerId: number | null = null;
  private fireLastX = 0;
  private fireLastY = 0;
  private firingLeft = false;
  private firingRight = false;
  private fireLeftPointerId: number | null = null;
  private contextPointerId: number | null = null;

  // Optional Gyroscope Aiming
  private gyroEnabled = false;
  private gyroBound = false;
  private lastAlpha: number | null = null;
  private lastBeta: number | null = null;
  private touchSensitivity = 1.0;

  constructor(cb: TouchCallbacks) {
    this.cb = cb;
    this.root = document.getElementById('touch-hud')!;
    this.joyZone = document.getElementById('touch-joy-zone')!;
    this.joyBase = document.getElementById('touch-joy-base')!;
    this.joyKnob = document.getElementById('touch-joy-knob')!;
    this.joySprintBadge = document.getElementById('touch-sprint-lock')!;
    this.lookZone = document.getElementById('touch-look-zone')!;

    this.btnFireR = document.getElementById('tb-fire-r')!;
    this.btnFireL = document.getElementById('tb-fire-l')!;
    this.btnAds = document.getElementById('tb-ads')!;
    this.btnCrouch = document.getElementById('tb-crouch')!;
    this.btnLeanL = document.getElementById('tb-lean-l')!;
    this.btnLeanR = document.getElementById('tb-lean-r')!;
    this.btnGadget = document.getElementById('tb-gadget')!;
    this.btnGrenade = document.getElementById('tb-grenade')!;
    this.btnDrone = document.getElementById('tb-drone')!;
    this.btnLight = document.getElementById('tb-light')!;
    this.btnContext = document.getElementById('tb-context')!;
    this.elGadgetCnt = document.getElementById('tb-gadget-cnt')!;
    this.elGrenadeCnt = document.getElementById('tb-grenade-cnt')!;

    this.bindZones();
    this.bindButtons();
  }

  public static isTouchCapable(): boolean {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window
    );
  }

  public setSensitivity(sens: number): void {
    this.touchSensitivity = sens;
  }

  public setVisible(show: boolean): void {
    this.visible = show;
    this.root.classList.toggle('hidden', !show);
    if (!show) this.resetInputs();
  }

  public resetInputs(): void {
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.fireAimPointerId = null;
    this.fireLeftPointerId = null;
    this.contextPointerId = null;
    this.lastAlpha = null;
    this.lastBeta = null;
    this.firingLeft = false;
    this.firingRight = false;
    this.moveForward = 0;
    this.moveRight = 0;
    this.autoSprint = false;
    this.joyBase.classList.remove('active');
    this.joyBase.style.left = '';
    this.joyBase.style.top = '';
    this.joySprintBadge.classList.remove('active');
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    this.btnFireR.classList.remove('pressed');
    this.btnFireL.classList.remove('pressed');
    this.root.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
    this.cb.onFireChange(false);
    this.cb.onInteractHoldChange(false);
  }

  public async setGyroEnabled(enabled: boolean): Promise<boolean> {
    this.gyroEnabled = enabled;
    this.lastAlpha = null;
    this.lastBeta = null;
    if (!enabled) return false;

    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        if (res !== 'granted') {
          this.gyroEnabled = false;
          return false;
        }
      } catch {
        this.gyroEnabled = false;
        return false;
      }
    }

    if (!this.gyroBound) {
      this.gyroBound = true;
      window.addEventListener('deviceorientation', this.onDeviceOrientation);
    }
    return true;
  }

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled || !this.visible) return;
    if (e.alpha === null || e.beta === null) return;
    if (this.lastAlpha === null || this.lastBeta === null) {
      this.lastAlpha = e.alpha;
      this.lastBeta = e.beta;
      return;
    }
    let dAlpha = e.alpha - this.lastAlpha;
    if (dAlpha > 180) dAlpha -= 360;
    if (dAlpha < -180) dAlpha += 360;
    const dBeta = e.beta - this.lastBeta;
    this.lastAlpha = e.alpha;
    this.lastBeta = e.beta;

    const isLandscape = window.innerWidth > window.innerHeight;
    const dx = (isLandscape ? -dAlpha : -dAlpha) * 3.8 * this.touchSensitivity;
    const dy = (isLandscape ? -dBeta : -dBeta) * 3.0 * this.touchSensitivity;
    if (Math.abs(dx) < 60 && Math.abs(dy) < 60 && (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08)) {
      this.cb.onLookDelta(dx, dy);
    }
  };

  public syncState(s: TouchHudSync): void {
    if (!this.visible) return;
    this.btnAds.classList.toggle('active', s.ads);
    this.btnCrouch.classList.toggle('active', s.crouched);
    this.btnLeanL.classList.toggle('active', s.lean < -0.2);
    this.btnLeanR.classList.toggle('active', s.lean > 0.2);
    this.btnDrone.classList.toggle('active', s.droneActive);
    this.btnLight.classList.toggle('active', s.flashlightOn);
    this.btnFireR.textContent = s.droneActive ? 'SONAR' : 'TIR';

    this.elGadgetCnt.textContent = String(s.gadgetCount);
    this.btnGadget.classList.toggle('empty', s.gadgetCount <= 0);
    this.elGrenadeCnt.textContent = String(s.throwableCount);
    this.btnGrenade.classList.toggle('empty', s.throwableCount <= 0);

    if (s.contextLabel) {
      this.btnContext.classList.remove('hidden');
      this.btnContext.textContent = s.contextLabel;
    } else {
      this.btnContext.classList.add('hidden');
    }
  }

  private updateFireState(): void {
    this.cb.onFireChange(this.firingLeft || this.firingRight);
  }

  private bindZones(): void {
    const maxRadius = 56;

    // --- LEFT DYNAMIC FLOATING THUMBSTICK ---
    this.joyZone.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) return;
      e.preventDefault();
      this.cb.onTouchActivity();
      this.joyPointerId = e.pointerId;
      this.joyZone.setPointerCapture(e.pointerId);
      this.joyOriginX = e.clientX;
      this.joyOriginY = e.clientY;

      const rect = this.joyZone.getBoundingClientRect();
      this.joyBase.style.left = `${e.clientX - rect.left}px`;
      this.joyBase.style.top = `${e.clientY - rect.top}px`;
      this.joyBase.classList.add('active');
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.joyOriginX;
      const dy = e.clientY - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      this.joyKnob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
      this.moveRight = Math.abs(kx) < 6 ? 0 : kx / maxRadius;
      this.moveForward = Math.abs(ky) < 6 ? 0 : -ky / maxRadius;

      // Pushing stick strongly straight up locks Auto-Sprint!
      this.autoSprint = this.moveForward > 0.85 && Math.abs(this.moveRight) < 0.45 && dist > maxRadius * 0.92;
      this.joySprintBadge.classList.toggle('active', this.autoSprint);
    });

    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.moveForward = 0;
      this.moveRight = 0;
      this.autoSprint = false;
      this.joyBase.classList.remove('active');
      this.joyBase.style.left = '';
      this.joyBase.style.top = '';
      this.joySprintBadge.classList.remove('active');
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    };
    this.joyZone.addEventListener('pointerup', endJoy);
    this.joyZone.addEventListener('pointercancel', endJoy);
    this.joyZone.addEventListener('lostpointercapture', endJoy);

    // --- RIGHT HALF-SCREEN PRECISION TOUCH AIMING ---
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.cb.onTouchActivity();
      this.lookPointerId = e.pointerId;
      this.lookZone.setPointerCapture(e.pointerId);
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = (e.clientX - this.lookLastX) * 1.95 * this.touchSensitivity;
      const dy = (e.clientY - this.lookLastY) * 1.75 * this.touchSensitivity;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.cb.onLookDelta(dx, dy);
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', endLook);
    this.lookZone.addEventListener('pointercancel', endLook);
    this.lookZone.addEventListener('lostpointercapture', endLook);
  }

  private bindButtons(): void {
    const tap = (id: string, fn: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        this.cb.onTouchActivity();
        el.classList.add('pressed');
        fn();
      });
      const rel = () => el.classList.remove('pressed');
      el.addEventListener('pointerup', rel);
      el.addEventListener('pointercancel', rel);
      el.addEventListener('lostpointercapture', rel);
    };

    // Right Fire Button: supports Aim-While-Firing (drag thumb on fire button to track moving targets!)
    this.btnFireR.addEventListener('pointerdown', (e) => {
      if (this.fireAimPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.cb.onTouchActivity();
      this.fireAimPointerId = e.pointerId;
      this.btnFireR.setPointerCapture(e.pointerId);
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      this.firingRight = true;
      this.btnFireR.classList.add('pressed');
      if (this.btnDrone.classList.contains('active')) {
        this.cb.onDroneSonar();
      } else {
        this.updateFireState();
      }
    });
    this.btnFireR.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.fireAimPointerId) return;
      e.preventDefault();
      const dx = (e.clientX - this.fireLastX) * 1.65 * this.touchSensitivity;
      const dy = (e.clientY - this.fireLastY) * 1.45 * this.touchSensitivity;
      this.fireLastX = e.clientX;
      this.fireLastY = e.clientY;
      this.cb.onLookDelta(dx, dy);
    });
    const endFireR = (e: PointerEvent) => {
      if (e.pointerId !== this.fireAimPointerId) return;
      this.fireAimPointerId = null;
      this.firingRight = false;
      this.btnFireR.classList.remove('pressed');
      this.updateFireState();
    };
    this.btnFireR.addEventListener('pointerup', endFireR);
    this.btnFireR.addEventListener('pointercancel', endFireR);
    this.btnFireR.addEventListener('lostpointercapture', endFireR);

    // Left Fire Button (Claw-grip index trigger)
    this.btnFireL.addEventListener('pointerdown', (e) => {
      if (this.fireLeftPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.fireLeftPointerId = e.pointerId;
      this.btnFireL.setPointerCapture(e.pointerId);
      this.cb.onTouchActivity();
      this.firingLeft = true;
      this.btnFireL.classList.add('pressed');
      if (this.btnDrone.classList.contains('active')) {
        this.cb.onDroneSonar();
      } else {
        this.updateFireState();
      }
    });
    const endFireL = (e: PointerEvent) => {
      if (e.pointerId !== this.fireLeftPointerId) return;
      this.fireLeftPointerId = null;
      this.firingLeft = false;
      this.btnFireL.classList.remove('pressed');
      this.updateFireState();
    };
    this.btnFireL.addEventListener('pointerup', endFireL);
    this.btnFireL.addEventListener('pointercancel', endFireL);
    this.btnFireL.addEventListener('lostpointercapture', endFireL);

    // Context Objective Button (supports both tap for Reinforce/Rappel AND hold for Plant/Defuse Bomb!)
    this.btnContext.addEventListener('pointerdown', (e) => {
      if (this.contextPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.contextPointerId = e.pointerId;
      this.btnContext.setPointerCapture(e.pointerId);
      this.cb.onTouchActivity();
      this.btnContext.classList.add('pressed');
      this.cb.onInteractTap();
      this.cb.onInteractHoldChange(true);
    });
    const endCtx = (e: PointerEvent) => {
      if (e.pointerId !== this.contextPointerId) return;
      this.contextPointerId = null;
      this.btnContext.classList.remove('pressed');
      this.cb.onInteractHoldChange(false);
    };
    this.btnContext.addEventListener('pointerup', endCtx);
    this.btnContext.addEventListener('pointercancel', endCtx);
    this.btnContext.addEventListener('lostpointercapture', endCtx);

    tap('tb-ads', () => this.cb.onAdsToggle());
    tap('tb-jump', () => this.cb.onJump());
    tap('tb-crouch', () => this.cb.onCrouch());
    tap('tb-reload', () => this.cb.onReload());
    tap('tb-melee', () => this.cb.onMelee());
    tap('tb-swap', () => this.cb.onSwapWeapon());
    tap('tb-gadget', () => this.cb.onGadget());
    tap('tb-grenade', () => this.cb.onGrenade());
    tap('tb-lean-l', () => this.cb.onLean(-1));
    tap('tb-lean-r', () => this.cb.onLean(1));
    tap('tb-drone', () => this.cb.onDrone());
    tap('tb-ping', () => this.cb.onPing());
    tap('tb-light', () => this.cb.onFlashlight());
    tap('tb-pause', () => this.cb.onPause());
    tap('tb-scores', () => this.cb.onScoreboardToggle());
    tap('tb-fullscreen', () => this.cb.onFullscreenToggle());
  }
}
