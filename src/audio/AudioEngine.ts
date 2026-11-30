import * as THREE from 'three';
import { WeaponCategory } from '../types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.8;
  private listenerPos = new THREE.Vector3();

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      // Subtle compressor for punchy, clean gunshots without clipping
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.reverbNode = this.createRoomReverb(this.ctx);
      const revGain = this.ctx.createGain();
      revGain.gain.value = 0.24;
      this.reverbNode.connect(revGain);
      revGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public updateListener(cam: THREE.Camera): void {
    if (!this.ctx) return;
    const pos = cam.getWorldPosition(this.listenerPos);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x;
      l.forwardY.value = fwd.y;
      l.forwardZ.value = fwd.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createRoomReverb(ctx: AudioContext): ConvolverNode {
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 0.55);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.8);
        d[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    conv.buffer = buf;
    return conv;
  }

  private connectOutput(
    node: AudioNode,
    worldPos?: THREE.Vector3,
    occluded = false,
    sendReverb = true
  ): void {
    if (!this.ctx || !this.masterGain) return;
    let tail: AudioNode = node;

    if (occluded) {
      const lpf = this.ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 620;
      lpf.Q.value = 0.7;
      tail.connect(lpf);
      tail = lpf;
    }

    if (worldPos) {
      const pan = this.ctx.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'exponential';
      pan.refDistance = 3.0;
      pan.maxDistance = 65;
      pan.rolloffFactor = 1.45;
      pan.positionX.value = worldPos.x;
      pan.positionY.value = worldPos.y;
      pan.positionZ.value = worldPos.z;
      tail.connect(pan);
      tail = pan;
    }

    tail.connect(this.masterGain);
    if (sendReverb && this.reverbNode) {
      tail.connect(this.reverbNode);
    }
  }

  public playGunshot(
    category: WeaponCategory,
    suppressed = false,
    worldPos?: THREE.Vector3,
    occluded = false
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const bus = this.ctx.createGain();
    bus.gain.value = suppressed
      ? 0.32
      : category === 'launcher'
      ? 1.0
      : category === 'shotgun' || category === 'dmr'
      ? 0.92
      : category === 'lmg'
      ? 0.84
      : 0.72;
    this.connectOutput(bus, worldPos, occluded, !suppressed);

    // 1. Sub-bass punch thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseF =
      category === 'launcher'
        ? 82
        : category === 'shotgun'
        ? 115
        : category === 'lmg'
        ? 128
        : category === 'dmr'
        ? 140
        : category === 'smg'
        ? 190
        : 155;
    osc.frequency.setValueAtTime(suppressed ? baseF * 1.4 : baseF, now);
    osc.frequency.exponentialRampToValueAtTime(
      category === 'launcher' ? 28 : 34,
      now + (category === 'launcher' ? 0.24 : suppressed ? 0.05 : 0.11)
    );
    oscGain.gain.setValueAtTime(suppressed ? 0.35 : category === 'launcher' ? 1.0 : 0.85, now);
    oscGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (category === 'launcher' ? 0.26 : suppressed ? 0.06 : 0.13)
    );
    osc.connect(oscGain);
    oscGain.connect(bus);
    osc.start(now);
    osc.stop(now + (category === 'launcher' ? 0.28 : 0.15));

    // 2. Supersonic crack noise burst (or rocket thruster WHOOSH for launcher)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed || category === 'launcher' ? 'bandpass' : 'highpass';
    filter.frequency.setValueAtTime(
      suppressed
        ? 1600
        : category === 'launcher'
        ? 420
        : category === 'shotgun'
        ? 350
        : category === 'lmg'
        ? 520
        : 700,
      now
    );
    if (category === 'launcher') {
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.35);
    }
    const nGain = this.ctx.createGain();
    const dur = suppressed
      ? 0.065
      : category === 'launcher'
      ? 0.45
      : category === 'shotgun'
      ? 0.28
      : category === 'dmr'
      ? 0.22
      : category === 'lmg'
      ? 0.18
      : 0.14;
    nGain.gain.setValueAtTime(suppressed ? 0.45 : 0.95, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(bus);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    // 3. Metallic mechanical bolt clack
    const bolt = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    bolt.type = 'square';
    bolt.frequency.setValueAtTime(2400, now + 0.012);
    bolt.frequency.exponentialRampToValueAtTime(850, now + 0.042);
    bGain.gain.setValueAtTime(0.11, now + 0.012);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    bolt.connect(bGain);
    bGain.connect(bus);
    bolt.start(now + 0.012);
    bolt.stop(now + 0.05);
  }

  public playExplosion(worldPos: THREE.Vector3, occluded = false): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.value = 1.15;
    this.connectOutput(bus, worldPos, occluded, true);

    // Massive shockwave boom
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.72);
    sGain.gain.setValueAtTime(1.1, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    sub.connect(sGain);
    sGain.connect(bus);
    sub.start(now);
    sub.stop(now + 0.9);

    // Rumble debris noise
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.95);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(1.0, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(bus);
    n.start(now);
    n.stop(now + 1.05);
  }

  public playFlashbangRing(intensity: number): void {
    if (!this.ctx || intensity < 0.05) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3450, now);
    osc.frequency.linearRampToValueAtTime(3280, now + 3.2);
    gain.gain.setValueAtTime(0.28 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 3.4 * intensity + 0.4);
    osc.connect(gain);
    this.connectOutput(gain, undefined, false, false);
    osc.start(now);
    osc.stop(now + 3.8);
  }

  public playBreakSurface(
    kind: 'wood' | 'plaster' | 'glass' | 'metal',
    worldPos: THREE.Vector3
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.value = 0.55;
    this.connectOutput(bus, worldPos, false, true);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    if (kind === 'glass') {
      f.type = 'highpass';
      f.frequency.value = 3400;
    } else if (kind === 'wood') {
      f.type = 'bandpass';
      f.frequency.value = 680;
      f.Q.value = 1.4;
    } else if (kind === 'plaster') {
      f.type = 'lowpass';
      f.frequency.value = 950;
    } else {
      f.type = 'bandpass';
      f.frequency.value = 1850;
      f.Q.value = 3.5;
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'glass' ? 0.28 : 0.18));
    n.connect(f);
    f.connect(g);
    g.connect(bus);
    n.start(now);
    n.stop(now + 0.32);

    if (kind === 'glass') {
      for (let i = 0; i < 4; i++) {
        const o = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(2800 + Math.random() * 2600, now + i * 0.025);
        og.gain.setValueAtTime(0.16, now + i * 0.025);
        og.gain.exponentialRampToValueAtTime(0.001, now + i * 0.025 + 0.14);
        o.connect(og);
        og.connect(bus);
        o.start(now + i * 0.025);
        o.stop(now + i * 0.025 + 0.16);
      }
    }
  }

  public playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1680 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2350 : 620, now + 0.065);
    g.gain.setValueAtTime(headshot ? 0.28 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    this.connectOutput(g, undefined, false, false);
    osc.start(now);
    osc.stop(now + 0.09);

    if (kill) {
      const k = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      k.type = 'sine';
      k.frequency.setValueAtTime(420, now + 0.03);
      k.frequency.exponentialRampToValueAtTime(190, now + 0.16);
      kg.gain.setValueAtTime(0.24, now + 0.03);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      k.connect(kg);
      this.connectOutput(kg, undefined, false, false);
      k.start(now + 0.03);
      k.stop(now + 0.19);
    }
  }

  public playFootstep(surface: 'wood' | 'concrete' | 'asphalt', sprinting: boolean, worldPos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = surface === 'wood' ? 320 : surface === 'concrete' ? 520 : 410;
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.17 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    n.connect(f);
    f.connect(g);
    this.connectOutput(g, worldPos, false, false);
    n.start(now);
    n.stop(now + 0.09);
  }

  public playReload(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const click = (t: number, freq: number) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(freq, now + t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.45, now + t + 0.05);
      g.gain.setValueAtTime(0.12, now + t);
      g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.06);
      o.connect(g);
      this.connectOutput(g, undefined, false, false);
      o.start(now + t);
      o.stop(now + t + 0.07);
    };
    click(0.05, 920);
    click(0.55, 620);
    click(1.15, 1380);
  }

  public playMeleeSwing(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(750, now);
    f.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    n.connect(f);
    f.connect(g);
    this.connectOutput(g, undefined, false, false);
    n.start(now);
    n.stop(now + 0.18);
  }

  public playStim(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    n.connect(hp);
    hp.connect(g);
    this.connectOutput(g, undefined, false, false);
    n.start(now);
    n.stop(now + 0.27);
  }

  public playSonarPing(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1180, now);
    o.frequency.exponentialRampToValueAtTime(1920, now + 0.14);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    o.connect(g);
    this.connectOutput(g, undefined, false, true);
    o.start(now);
    o.stop(now + 0.3);
  }

  public playZoneCue(positive: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = positive ? [523, 659, 784] : [440, 349, 293];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.18, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.22);
      o.connect(g);
      this.connectOutput(g, undefined, false, false);
      o.start(now + i * 0.09);
      o.stop(now + i * 0.09 + 0.24);
    });
  }

  public playGrenadeBounce(worldPos: THREE.Vector3): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1100 + Math.random() * 300, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.05);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    o.connect(g);
    this.connectOutput(g, worldPos, false, true);
    o.start(now);
    o.stop(now + 0.07);
  }

  public playThermiteSizzle(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, now);
    bp.frequency.linearRampToValueAtTime(4200, now + 0.9);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    n.connect(bp);
    bp.connect(g);
    this.connectOutput(g, worldPos, false, true);
    n.start(now);
    n.stop(now + 0.95);
  }

  public playAdrenalineRush(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, now);
    o.frequency.exponentialRampToValueAtTime(760, now + 0.35);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    o.connect(g);
    this.connectOutput(g, undefined, false, false);
    o.start(now);
    o.stop(now + 0.45);
  }
}
