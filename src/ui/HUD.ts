import * as THREE from 'three';
import {
  CombatantStats,
  DominationZone,
  GameConfig,
  KillFeedItem,
  PingMarker
} from '../types';
import { OPERATORS } from '../config/operators';
import { PlayerController } from '../entities/PlayerController';
import { BotEntity } from '../entities/BotEntity';

export class HUD {
  private elHud = document.getElementById('hud')!;
  private elScoreA = document.getElementById('score-alpha')!;
  private elScoreB = document.getElementById('score-bravo')!;
  private elPipsA = document.getElementById('pips-alpha')!;
  private elPipsB = document.getElementById('pips-bravo')!;
  private elModeLabel = document.getElementById('hud-mode-label')!;
  private elTimer = document.getElementById('hud-timer')!;
  private elDomZones = document.getElementById('hud-dom-zones')!;
  private elHeading = document.getElementById('compass-heading')!;
  private elFloor = document.getElementById('floor-callout')!;

  private elCapWrap = document.getElementById('cap-bar-wrap')!;
  private elCapTitle = document.getElementById('cap-bar-title')!;
  private elCapFill = document.getElementById('cap-bar-fill')!;

  private elKillfeed = document.getElementById('killfeed')!;
  private elWorldMarkers = document.getElementById('world-markers')!;
  private elCrosshair = document.getElementById('crosshair')!;
  private elHitmarker = document.getElementById('hitmarker')!;
  private elDmgInd = document.getElementById('dmg-indicators')!;

  private elBanner = document.getElementById('banner-callout')!;
  private elBannerMain = document.getElementById('banner-main')!;
  private elBannerSub = document.getElementById('banner-sub')!;
  private elPrompt = document.getElementById('context-prompt')!;

  private elOpHex = document.getElementById('hud-op-hex')!;
  private elOpName = document.getElementById('hud-op-name')!;
  private elStance = document.getElementById('hud-stance')!;
  private elLean = document.getElementById('hud-lean')!;
  private elLight = document.getElementById('hud-light')!;
  private elRappel = document.getElementById('hud-rappel')!;
  private elHp = document.getElementById('hud-hp')!;
  private elHpFill = document.getElementById('hud-hp-fill')!;
  private elHpOver = document.getElementById('hud-hp-over')!;

  private elFiremode = document.getElementById('hud-firemode')!;
  private elWeaponName = document.getElementById('hud-weapon-name')!;
  private elMag = document.getElementById('hud-mag')!;
  private elRes = document.getElementById('hud-res')!;
  private elSlotP = document.getElementById('slot-primary')!;
  private elSlotS = document.getElementById('slot-secondary')!;
  private elSlotG = document.getElementById('slot-gadget')!;
  private elSlotT = document.getElementById('slot-throw')!;
  private elSlotPName = document.getElementById('slot-p-name')!;
  private elSlotSName = document.getElementById('slot-s-name')!;
  private elSlotGName = document.getElementById('slot-g-name')!;
  private elSlotGCnt = document.getElementById('slot-g-cnt')!;
  private elSlotTName = document.getElementById('slot-t-name')!;
  private elSlotTCnt = document.getElementById('slot-t-cnt')!;
  private elFps = document.getElementById('hud-fps')!;
  private radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
  private radarCtx = this.radarCanvas.getContext('2d')!;

  private elFxFlash = document.getElementById('fx-flash')!;
  private elFxBlood = document.getElementById('fx-blood')!;
  private elFxThermal = document.getElementById('fx-thermal')!;
  private elFxAcog = document.getElementById('fx-acog')!;
  private elFxDrone = document.getElementById('fx-drone')!;

  private elRespawn = document.getElementById('respawn-overlay')!;
  private elRespawnKiller = document.getElementById('respawn-killer')!;
  private elRespawnWeapon = document.getElementById('respawn-weapon')!;
  private elRespawnSec = document.getElementById('respawn-sec')!;
  private elRespawnOps = document.getElementById('respawn-ops')!;

  private elScoreboard = document.getElementById('scoreboard')!;
  private elSbMode = document.getElementById('sb-mode')!;
  private elSbScoreA = document.getElementById('sb-score-a')!;
  private elSbScoreB = document.getElementById('sb-score-b')!;
  private elSbBodyA = document.getElementById('sb-body-a')!;
  private elSbBodyB = document.getElementById('sb-body-b')!;

  private bannerTimer = 0;
  private hitmarkerTimer = 0;
  private lastKillfeedHash = '';
  private projVec = new THREE.Vector3();

  public show(visible: boolean): void {
    this.elHud.classList.toggle('hidden', !visible);
    if (!visible) {
      this.elFxThermal.classList.add('hidden');
      this.elFxAcog.classList.add('hidden');
      this.elFxDrone.classList.add('hidden');
      this.elRespawn.classList.add('hidden');
      this.elScoreboard.classList.add('hidden');
    }
  }

  public showBanner(title: string, sub: string): void {
    this.elBannerMain.textContent = title;
    this.elBannerSub.textContent = sub;
    this.elBanner.style.opacity = '1';
    this.bannerTimer = 2.6;
  }

  public showHitmarker(headshot: boolean, killed: boolean): void {
    this.elHitmarker.className = killed ? 'kill' : headshot ? 'hs' : '';
    this.elHitmarker.style.opacity = '1';
    this.hitmarkerTimer = 0.16;
  }

  public showDamageDirection(sourcePos: THREE.Vector3, playerPos: THREE.Vector3, playerYaw: number): void {
    const dx = sourcePos.x - playerPos.x;
    const dz = sourcePos.z - playerPos.z;
    const angleToSource = Math.atan2(-dx, -dz);
    const relDeg = ((playerYaw - angleToSource) * 180) / Math.PI;
    const arc = document.createElement('div');
    arc.className = 'dmg-arc';
    arc.style.transform = `rotate(${relDeg}deg)`;
    this.elDmgInd.appendChild(arc);
    requestAnimationFrame(() => {
      arc.style.opacity = '0';
    });
    setTimeout(() => arc.remove(), 700);
  }

  public showRespawnOverlay(
    killerName: string,
    weaponLabel: string,
    headshot: boolean,
    currentOpId: string,
    onSelectOp: (opId: string) => void
  ): void {
    this.elRespawnKiller.textContent = killerName;
    this.elRespawnWeapon.textContent = `${weaponLabel}${headshot ? ' · TIR À LA TÊTE' : ''}`;
    this.elRespawnOps.innerHTML = '';
    for (const op of OPERATORS) {
      const btn = document.createElement('button');
      btn.className = `respawn-op-btn ${op.id === currentOpId ? 'active' : ''}`;
      btn.textContent = op.codename;
      btn.onclick = () => {
        onSelectOp(op.id);
        Array.from(this.elRespawnOps.children).forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
      };
      this.elRespawnOps.appendChild(btn);
    }
    this.elRespawn.classList.remove('hidden');
  }

  public hideRespawnOverlay(): void {
    this.elRespawn.classList.add('hidden');
  }

  public setScoreboardVisible(
    visible: boolean,
    modeLabel: string,
    scoreA: number,
    scoreB: number,
    stats: Map<string, CombatantStats>
  ): void {
    this.elScoreboard.classList.toggle('hidden', !visible);
    if (!visible) return;

    this.elSbMode.textContent = modeLabel;
    this.elSbScoreA.textContent = String(scoreA);
    this.elSbScoreB.textContent = String(scoreB);

    const rows = Array.from(stats.values()).sort((a, b) => b.score - a.score);
    const renderTeam = (team: 'alpha' | 'bravo') =>
      rows
        .filter((r) => r.team === team)
        .map(
          (r) =>
            `<tr class="${r.isPlayer ? 'is-player' : ''} ${r.alive ? '' : 'is-dead'}">` +
            `<td>${r.name}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.captures}</td><td>${r.score}</td></tr>`
        )
        .join('');

    this.elSbBodyA.innerHTML = renderTeam('alpha');
    this.elSbBodyB.innerHTML = renderTeam('bravo');
  }

  public update(
    dt: number,
    config: GameConfig,
    player: PlayerController,
    flashlightOn: boolean,
    droneActive: boolean,
    scores: { alpha: number; bravo: number },
    timeRemaining: number,
    stats: Map<string, CombatantStats>,
    killFeed: KillFeedItem[],
    domZones: DominationZone[],
    playerZone: DominationZone | null,
    bots: BotEntity[],
    pings: PingMarker[],
    camera: THREE.PerspectiveCamera,
    fpsValue: number
  ): void {
    // Timers
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.elBanner.style.opacity = '0';
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.elHitmarker.style.opacity = '0';
    }

    // Top bar scores & timer
    this.elScoreA.textContent = String(scores.alpha);
    this.elScoreB.textContent = String(scores.bravo);
    this.elModeLabel.textContent =
      config.mode === 'domination' ? 'CONQUÊTE DE ZONE · 200 PTS' : `MATCH À MORT · ${config.scoreLimitTdm} KILLS`;

    const mins = Math.floor(timeRemaining / 60);
    const secs = Math.floor(timeRemaining % 60);
    this.elTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.elTimer.classList.toggle('urgent', timeRemaining <= 30);

    // Alive pips
    const renderPips = (team: 'alpha' | 'bravo') =>
      Array.from(stats.values())
        .filter((s) => s.team === team)
        .map((s) => `<div class="pip ${s.alive ? 'alive' : 'dead'}"></div>`)
        .join('');
    this.elPipsA.innerHTML = renderPips('alpha');
    this.elPipsB.innerHTML = renderPips('bravo');

    // Domination pills & capture bar
    const isDom = config.mode === 'domination';
    this.elDomZones.classList.toggle('hidden', !isDom);
    if (isDom) {
      for (const z of domZones) {
        const pill = this.elDomZones.querySelector(`[data-zone="${z.id}"]`) as HTMLElement | null;
        if (!pill) continue;
        pill.className = `dom-pill ${z.owner !== 'neutral' ? z.owner : ''} ${z.contested ? 'contested' : ''}`;
        const fill = pill.querySelector('.fill') as HTMLElement | null;
        if (fill) {
          fill.style.height = `${Math.round(z.progress * 100)}%`;
          fill.style.background =
            z.capturingTeam === 'alpha'
              ? 'rgba(56,189,248,0.65)'
              : z.capturingTeam === 'bravo'
              ? 'rgba(249,115,22,0.65)'
              : 'transparent';
        }
      }

      if (playerZone && (playerZone.contested || playerZone.owner !== 'alpha')) {
        this.elCapWrap.classList.remove('hidden');
        this.elCapTitle.textContent = playerZone.contested
          ? `ZONE ${playerZone.id} CONTESTÉE — ÉLIMINEZ L'OPFOR`
          : `CAPTURE ZONE ${playerZone.id} — ${playerZone.name}`;
        this.elCapFill.style.width = `${Math.round(playerZone.progress * 100)}%`;
        this.elCapFill.style.background = playerZone.contested ? '#f5c400' : '#38bdf8';
      } else {
        this.elCapWrap.classList.add('hidden');
      }
    } else {
      this.elCapWrap.classList.add('hidden');
    }

    // Compass & Floor Callout
    const deg = (((-player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const card = dirs[Math.round(deg / 45) % 8];
    this.elHeading.textContent = `${card} ${String(Math.round(deg)).padStart(3, '0')}°`;
    this.elFloor.textContent = droneActive ? 'DRONE RECON' : player.getFloorLabel();

    // Operator & HP
    this.elOpHex.textContent = player.operator.icon;
    this.elOpHex.style.background = player.operator.color;
    this.elOpName.textContent = player.operator.codename;
    this.elStance.textContent = player.crouched ? 'ACCROUPI' : player.sprinting ? 'SPRINT' : 'DEBOUT';
    this.elLean.classList.toggle('hidden', Math.abs(player.leanCurrent) < 0.25);
    this.elLean.textContent = player.leanCurrent < 0 ? 'PENCHÉ G' : 'PENCHÉ D';
    this.elLight.classList.toggle('hidden', !flashlightOn);
    this.elRappel.classList.toggle('hidden', !player.rappelling);

    this.elHp.textContent = String(Math.ceil(player.hp));
    const hpPct = Math.min(100, (player.hp / player.maxHp) * 100);
    const overPct = player.hp > player.maxHp ? Math.min(100, ((player.hp - player.maxHp) / 45) * 100) : 0;
    this.elHpFill.style.width = `${hpPct}%`;
    this.elHpFill.classList.toggle('low', player.hp <= 30);
    this.elHpOver.style.width = `${overPct}%`;

    // Weapon & Ammo
    const w = player.getCurrentWeapon();
    const ammo = player.getCurrentAmmo();
    this.elFiremode.textContent = player.reloading ? 'RECHARGEMENT...' : w.automatic ? 'AUTO' : 'SEMI';
    this.elWeaponName.textContent = w.name;
    this.elMag.textContent = String(ammo.mag);
    this.elMag.classList.toggle('low', ammo.mag <= Math.ceil(w.magSize * 0.25));
    this.elRes.textContent = String(ammo.reserve);

    this.elSlotP.classList.toggle('active', player.activeSlot === 'primary');
    this.elSlotS.classList.toggle('active', player.activeSlot === 'secondary');
    this.elSlotPName.textContent = player.operator.primary.name.split(' ')[0];
    this.elSlotSName.textContent = player.operator.secondary.name.split(' ')[0];
    this.elSlotGName.textContent = player.operator.gadget.name.split(' ')[0];
    this.elSlotGCnt.textContent = String(player.gadgetCount);
    this.elSlotG.classList.toggle('empty', player.gadgetCount <= 0);
    this.elSlotTName.textContent = player.operator.throwable.name.split(' ')[0];
    this.elSlotTCnt.textContent = String(player.throwableCount);
    this.elSlotT.classList.toggle('empty', player.throwableCount <= 0);

    // Crosshair visibility & optic overlays
    const scopedThermal = !droneActive && player.ads && w.sight === 'thermal' && !player.reloading;
    const scopedAcog = !droneActive && player.ads && w.sight === 'acog' && !player.reloading;
    this.elFxThermal.classList.toggle('hidden', !scopedThermal);
    this.elFxAcog.classList.toggle('hidden', !scopedAcog);
    this.elFxDrone.classList.toggle('hidden', !droneActive);
    this.elCrosshair.style.opacity = player.ads || droneActive || !player.alive ? '0' : '1';

    // Flash & Blood screen FX
    this.elFxFlash.style.opacity = String(player.flashIntensity.toFixed(3));
    const lowHpBlood = player.alive && player.hp < 35 ? (35 - player.hp) / 50 : 0;
    this.elFxBlood.style.opacity = String(Math.min(0.92, Math.max(player.bloodFlash, lowHpBlood)).toFixed(3));

    // Contextual Prompt (Rappel or Low Ammo)
    if (player.rappelling) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML =
        player.rappelT > 0.72
          ? '<kbd>F</kbd> ENTRER PAR LA FENÊTRE (1ER ÉTAGE)'
          : '<kbd>Z/S</kbd> MONTER / DESCENDRE · <kbd>F</kbd> DÉCROCHER';
    } else if (player.nearbyRappel && !droneActive) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<kbd>F</kbd> RAPPEL — ${player.nearbyRappel.label}`;
    } else if (!player.reloading && ammo.mag === 0 && ammo.reserve > 0 && player.alive) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = '<kbd>R</kbd> RECHARGER';
    } else {
      this.elPrompt.classList.add('hidden');
    }

    // Respawn countdown
    if (!player.alive) {
      this.elRespawnSec.textContent = Math.max(0, player.respawnTimer).toFixed(1);
    }

    // FPS indicator
    this.elFps.textContent = config.showFps ? `${Math.round(fpsValue)} FPS` : '';

    // Killfeed (rebuild only when changed)
    const kfHash = killFeed.map((k) => `${k.killer}${k.victim}${k.time}`).join('|');
    if (kfHash !== this.lastKillfeedHash) {
      this.lastKillfeedHash = kfHash;
      this.elKillfeed.innerHTML = killFeed
        .map(
          (k) =>
            `<div class="kf-item ${k.isPlayerInvolved ? 'me' : ''}">` +
            `<span class="kf-${k.killerTeam}">${k.killer}</span>` +
            `<span class="kf-weapon">[${k.weapon}]</span>` +
            `${k.headshot ? '<span class="kf-badge">◎ HS</span>' : ''}` +
            `${k.wallbang ? '<span class="kf-badge">▥ WB</span>' : ''}` +
            `<span class="kf-${k.victimTeam}">${k.victim}</span></div>`
        )
        .join('');
    }

    // Projected 3D World Markers (Domination A/B/C + Sonar Tagged Enemies + Squad Pings)
    this.renderWorldMarkers(config, domZones, bots, pings, camera);

    // Tactical Minimap / Radar (COD x R6 style rotating compass radar)
    this.renderRadar(config, player, domZones, bots, pings, camera.position);
  }

  private renderRadar(
    config: GameConfig,
    player: PlayerController,
    domZones: DominationZone[],
    bots: BotEntity[],
    pings: PingMarker[],
    playerPos: THREE.Vector3
  ): void {
    const ctx = this.radarCtx;
    const W = this.radarCanvas.width;
    const H = this.radarCanvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = 2.6; // pixels per meter (~30m radius visible)

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    // Subtle range rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (const r of [26, 52, 76]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotate map into player-forward-up frame!
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(player.yaw);

    const toRadar = (wx: number, wz: number) => ({
      x: (wx - playerPos.x) * scale,
      y: (wz - playerPos.z) * scale
    });

    // Villa Kilo Compound Footprint (X ∈ [-13, 13], Z ∈ [-10, 10])
    const tl = toRadar(-13, -10);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(tl.x, tl.y, 26 * scale, 20 * scale);
    ctx.strokeRect(tl.x, tl.y, 26 * scale, 20 * scale);

    // Interior spine wall cue
    const midTop = toRadar(0, -10);
    ctx.strokeStyle = 'rgba(245, 196, 0, 0.25)';
    ctx.beginPath();
    ctx.moveTo(midTop.x, midTop.y);
    ctx.lineTo(midTop.x, midTop.y + 20 * scale);
    ctx.stroke();

    // Domination Zones A/B/C
    if (config.mode === 'domination') {
      for (const z of domZones) {
        const p = toRadar(z.position.x, z.position.z);
        const col = z.contested
          ? '#f5c400'
          : z.owner === 'alpha'
          ? '#38bdf8'
          : z.owner === 'bravo'
          ? '#f97316'
          : '#cbd5e1';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-player.yaw);
        ctx.fillStyle = '#070b12';
        ctx.font = 'bold 9px Segoe UI';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(z.id, 0, 0.5);
        ctx.restore();
      }
    }

    // Bots: Allied Alpha always shown; Enemy Bravo shown when firing loud OR sonar-tagged!
    const now = performance.now() / 1000;
    for (const b of bots) {
      if (!b.alive) continue;
      const p = toRadar(b.position.x, b.position.z);
      if (b.team === 'alpha') {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.taggedUntil > now || now - b.lastLoudShotTime < 2.6) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        // Up/Down elevation chevron if enemy is on a different floor!
        const dy = b.position.y - (playerPos.y - 1.5);
        if (Math.abs(dy) > 2.0) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          const dir = dy > 0 ? -1 : 1;
          ctx.moveTo(p.x - 3, p.y + dir * 7);
          ctx.lineTo(p.x, p.y + dir * 10);
          ctx.lineTo(p.x + 3, p.y + dir * 7);
          ctx.stroke();
        }
      }
    }

    // Active squad pings
    for (const pg of pings) {
      if (pg.expiresAt < now) continue;
      const p = toRadar(pg.position.x, pg.position.z);
      ctx.strokeStyle = '#f5c400';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    // Player center arrow + FOV cone
    ctx.fillStyle = 'rgba(245, 196, 0, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 42, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f5c400';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();
  }

  private renderWorldMarkers(
    config: GameConfig,
    domZones: DominationZone[],
    bots: BotEntity[],
    pings: PingMarker[],
    camera: THREE.PerspectiveCamera
  ): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const now = performance.now() / 1000;
    const html: string[] = [];

    const projectToScreen = (worldPos: THREE.Vector3) => {
      this.projVec.copy(worldPos).project(camera);
      if (this.projVec.z > 1) return null; // behind camera
      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) return null;
      return { x: sx, y: sy, dist: Math.round(camera.position.distanceTo(worldPos)) };
    };

    if (config.mode === 'domination') {
      for (const z of domZones) {
        const p = projectToScreen(new THREE.Vector3(z.position.x, z.position.y + 1.85, z.position.z));
        if (!p) continue;
        const cls = `${z.owner !== 'neutral' ? z.owner : ''} ${z.contested ? 'contested' : ''}`;
        html.push(
          `<div class="w-marker ${cls}" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
            `<div class="w-zone-dia"><span>${z.id}</span></div>` +
            `<div class="w-dist">${p.dist}m</div></div>`
        );
      }
    }

    // Sonar-tagged enemies visible through walls!
    for (const b of bots) {
      if (!b.alive || b.team !== 'bravo' || b.taggedUntil < now) continue;
      const p = projectToScreen(new THREE.Vector3(b.position.x, b.position.y + 1.95, b.position.z));
      if (!p) continue;
      html.push(
        `<div class="w-marker" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
          `<div class="w-ping enemy">◆ ${b.name} (${p.dist}m)</div></div>`
      );
    }

    // Squad Tactical Pings
    for (const pg of pings) {
      if (pg.expiresAt < now) continue;
      const p = projectToScreen(new THREE.Vector3(pg.position.x, pg.position.y + 0.5, pg.position.z));
      if (!p) continue;
      html.push(
        `<div class="w-marker" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
          `<div class="w-ping order">▼ ${pg.label} (${p.dist}m)</div></div>`
      );
    }

    this.elWorldMarkers.innerHTML = html.join('');
  }
}
