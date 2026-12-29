import * as THREE from 'three';
import {
  BombPhase,
  BombSite,
  CombatantStats,
  CtfFlag,
  DominationZone,
  GameConfig,
  HardpointSpot,
  InputMode,
  KillFeedItem,
  PingMarker,
  Team
} from '../types';
import { GUN_GAME_LADDER, OPERATORS } from '../config/operators';
import { MAPS } from '../map/MapBuilder';
import { PlayerController } from '../entities/PlayerController';
import { BotEntity } from '../entities/BotEntity';

export interface HudUpdateContext {
  dt: number;
  config: GameConfig;
  player: PlayerController;
  flashlightOn: boolean;
  droneActive: boolean;
  scores: { alpha: number; bravo: number };
  timeRemaining: number;
  bombPhase: BombPhase;
  bombRoundNumber: number;
  plantedSite: BombSite | null;
  plantProgress: number;
  bombActionPrompt: string | null;
  activeHardpoint: HardpointSpot | null;
  hardpointTimer: number;
  hardpointOwner: Team | 'neutral' | 'contested';
  gunGameTier: number;
  reinforcementsLeft: number;
  canReinforceWall: boolean;
  playerCarryingFlag: boolean;
  spectatingName: string | null;
  stats: Map<string, CombatantStats>;
  killFeed: KillFeedItem[];
  domZones: DominationZone[];
  bombSites: BombSite[];
  ctfFlags: CtfFlag[];
  radarRects: { x: number; z: number; w: number; d: number }[];
  playerZone: DominationZone | null;
  bots: BotEntity[];
  pings: PingMarker[];
  camera: THREE.PerspectiveCamera;
  fpsValue: number;
  onlinePingMs: number;
  isOnline: boolean;
  inputMode: InputMode;
  controllerLabel?: string;
  renderStats?: { calls: number; triangles: number; geometries?: number; textures?: number };
}

export class HUD {
  private elHud = document.getElementById('hud')!;
  private elScoreA = document.getElementById('score-alpha')!;
  private elScoreB = document.getElementById('score-bravo')!;
  private elLblA = document.getElementById('lbl-team-alpha')!;
  private elLblB = document.getElementById('lbl-team-bravo')!;
  private elPipsA = document.getElementById('pips-alpha')!;
  private elPipsB = document.getElementById('pips-bravo')!;
  private elModeLabel = document.getElementById('hud-mode-label')!;
  private elTimer = document.getElementById('hud-timer')!;
  private elDomZones = document.getElementById('hud-dom-zones')!;
  private elCtfStrip = document.getElementById('hud-ctf-strip')!;
  private elCtfPillA = document.getElementById('ctf-pill-a')!;
  private elCtfPillB = document.getElementById('ctf-pill-b')!;
  private elBombPhase = document.getElementById('hud-bomb-phase')!;
  private elHpPill = document.getElementById('hud-hardpoint-pill')!;
  private elGgPill = document.getElementById('hud-gungame-pill')!;
  private elHeading = document.getElementById('compass-heading')!;
  private elFloor = document.getElementById('floor-callout')!;

  private elCapWrap = document.getElementById('cap-bar-wrap')!;
  private elCapTitle = document.getElementById('cap-bar-title')!;
  private elCapFill = document.getElementById('cap-bar-fill')!;

  private elKillfeed = document.getElementById('killfeed')!;
  private elChatFeed = document.getElementById('chat-feed')!;
  private elWorldMarkers = document.getElementById('world-markers')!;
  private elCrosshair = document.getElementById('crosshair')!;
  private elHitmarker = document.getElementById('hitmarker')!;
  private elDmgInd = document.getElementById('dmg-indicators')!;

  private elBanner = document.getElementById('banner-callout')!;
  private elBannerMain = document.getElementById('banner-main')!;
  private elBannerSub = document.getElementById('banner-sub')!;
  private elPrompt = document.getElementById('context-prompt')!;
  private elSpecBar = document.getElementById('spectator-bar')!;
  private elSpecName = document.getElementById('spec-target-name')!;

  private elOpHex = document.getElementById('hud-op-hex')!;
  private elOpName = document.getElementById('hud-op-name')!;
  private elStance = document.getElementById('hud-stance')!;
  private elLean = document.getElementById('hud-lean')!;
  private elLight = document.getElementById('hud-light')!;
  private elRappel = document.getElementById('hud-rappel')!;
  private elFlagCarry = document.getElementById('hud-flag-carry')!;
  private elAdrenaline = document.getElementById('hud-adrenaline')!;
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
  private elSlotR = document.getElementById('slot-reinf')!;
  private elSlotPName = document.getElementById('slot-p-name')!;
  private elSlotSName = document.getElementById('slot-s-name')!;
  private elSlotGName = document.getElementById('slot-g-name')!;
  private elSlotGCnt = document.getElementById('slot-g-cnt')!;
  private elSlotTName = document.getElementById('slot-t-name')!;
  private elSlotTCnt = document.getElementById('slot-t-cnt')!;
  private elSlotRCnt = document.getElementById('slot-r-cnt')!;
  private elFps = document.getElementById('hud-fps')!;
  private elRadarTitle = document.getElementById('radar-map-name')!;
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
  private elSbMap = document.getElementById('sb-map-title')!;
  private elSbMode = document.getElementById('sb-mode')!;
  private elSbScoreA = document.getElementById('sb-score-a')!;
  private elSbScoreB = document.getElementById('sb-score-b')!;
  private elSbBodyA = document.getElementById('sb-body-a')!;
  private elSbBodyB = document.getElementById('sb-body-b')!;

  private bannerTimer = 0;
  private hitmarkerTimer = 0;
  private lastKillfeedHash = '';
  private lastCrosshairColor = '';
  private lastInputMode: InputMode | '' = '';
  private projVec = new THREE.Vector3();
  private elDroneHint = document.getElementById('drone-controls-hint');
  private elSpecKey = document.getElementById('spec-next-key');

  public show(visible: boolean): void {
    this.elHud.classList.toggle('hidden', !visible);
    if (!visible) {
      this.elFxThermal.classList.add('hidden');
      this.elFxAcog.classList.add('hidden');
      this.elFxDrone.classList.add('hidden');
      this.elRespawn.classList.add('hidden');
      this.elScoreboard.classList.add('hidden');
      this.elSpecBar.classList.add('hidden');
    }
  }

  public showBanner(title: string, sub: string): void {
    this.elBannerMain.textContent = title;
    this.elBannerSub.textContent = sub;
    this.elBanner.style.opacity = '1';
    this.bannerTimer = 2.8;
  }

  public addChatMessage(from: string, team: Team, text: string): void {
    const el = document.createElement('div');
    el.className = 'chat-msg';
    el.style.borderLeftColor = team === 'alpha' ? '#38bdf8' : '#f97316';
    el.textContent = `${from}: ${text}`;
    this.elChatFeed.appendChild(el);
    setTimeout(() => el.remove(), 6500);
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
    mapName: string,
    modeLabel: string,
    scoreA: number,
    scoreB: number,
    stats: Map<string, CombatantStats>
  ): void {
    this.elScoreboard.classList.toggle('hidden', !visible);
    if (!visible) return;
    this.elSbMap.textContent = `BREACH // ZERO — ${mapName}`;
    this.elSbMode.textContent = modeLabel;
    this.elSbScoreA.textContent = String(scoreA);
    this.elSbScoreB.textContent = String(scoreB);

    const rows = Array.from(stats.values()).sort((a, b) => b.score - a.score);
    const renderTeam = (team: Team) =>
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

  public update(c: HudUpdateContext): void {
    const {
      dt,
      config,
      player,
      flashlightOn,
      droneActive,
      scores,
      timeRemaining,
      bombPhase,
      bombRoundNumber,
      plantedSite,
      plantProgress,
      bombActionPrompt,
      activeHardpoint,
      hardpointTimer,
      hardpointOwner,
      gunGameTier,
      reinforcementsLeft,
      canReinforceWall,
      playerCarryingFlag,
      spectatingName,
      stats,
      killFeed,
      domZones,
      bombSites,
      ctfFlags,
      radarRects,
      playerZone,
      bots,
      pings,
      camera,
      fpsValue,
      onlinePingMs,
      isOnline,
      inputMode,
      controllerLabel,
      renderStats
    } = c;

    // Dynamically update button glyphs when switching between Keyboard/Mouse, DualShock & Mobile Touch!
    if (inputMode !== this.lastInputMode) {
      this.lastInputMode = inputMode;
      const setKbd = (id: string, val: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };
      if (inputMode === 'gamepad') {
        setKbd('kbd-slot-p', '△');
        setKbd('kbd-slot-s', '△');
        setKbd('kbd-slot-g', 'R1');
        setKbd('kbd-slot-t', 'L1');
        setKbd('kbd-slot-r', '□');
        setKbd('kbd-slot-d', '→');
        if (this.elSpecKey) this.elSpecKey.textContent = '✕';
        if (this.elDroneHint) {
          this.elDroneHint.textContent = 'R2 : SONAR · ✕ : SAUT · → : QUITTER DRONE · ↓ : PASSER PRÉPA';
        }
      } else if (inputMode === 'touch') {
        if (this.elSpecKey) this.elSpecKey.textContent = 'TOUCHER';
        if (this.elDroneHint) {
          this.elDroneHint.textContent = 'SONAR : TIR · SAUT : BOUTON SAUT · DRONE : QUITTER';
        }
      } else {
        setKbd('kbd-slot-p', '1');
        setKbd('kbd-slot-s', '2');
        setKbd('kbd-slot-g', 'G');
        setKbd('kbd-slot-t', '4');
        setKbd('kbd-slot-r', 'F');
        setKbd('kbd-slot-d', 'X');
        if (this.elSpecKey) this.elSpecKey.textContent = 'ESPACE';
        if (this.elDroneHint) {
          this.elDroneHint.textContent = 'CLIC GAUCHE : SONAR · ESPACE : SAUT · X : QUITTER DRONE · F5 : PASSER PRÉPA';
        }
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.elBanner.style.opacity = '0';
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.elHitmarker.style.opacity = '0';
    }

    // Apply custom crosshair color
    const xcol = config.crosshairColor || '#ffffff';
    if (xcol !== this.lastCrosshairColor) {
      this.lastCrosshairColor = xcol;
      this.elCrosshair.querySelectorAll('i').forEach((bar) => {
        (bar as HTMLElement).style.background = xcol;
      });
    }

    const isDom = config.mode === 'domination';
    const isCtf = config.mode === 'ctf';
    const isBomb = config.mode === 'bomb';
    const isHp = config.mode === 'hardpoint';
    const isGg = config.mode === 'gungame';

    this.elLblA.textContent = isBomb ? 'ATTAQUE' : isGg ? 'VOUS' : 'ALPHA';
    this.elLblB.textContent = isBomb ? 'DÉFENSE' : isGg ? 'LEADER IA' : 'BRAVO';
    this.elScoreA.textContent = String(scores.alpha);
    this.elScoreB.textContent = String(scores.bravo);

    const modeTitles: Record<string, string> = {
      domination: `CONQUÊTE · ${config.scoreLimitDom} PTS`,
      tdm: `MATCH À MORT · ${config.scoreLimitTdm} KILLS`,
      bomb: `BOMBE R6 · 1ER À ${config.roundsToWinBomb} MANCHES`,
      ctf: `CAPTURE DRAPEAU · 1ER À ${config.scoreLimitCtf}`,
      hardpoint: `POINT STRATÉGIQUE · ${config.scoreLimitHardpoint} PTS`,
      gungame: `JEU D’ARMES FFA · ${GUN_GAME_LADDER.length} ARMES`
    };
    this.elModeLabel.textContent = modeTitles[config.mode] || config.mode.toUpperCase();

    const mins = Math.floor(timeRemaining / 60);
    const secs = Math.floor(timeRemaining % 60);
    this.elTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.elTimer.classList.toggle('urgent', timeRemaining <= 25 || bombPhase === 'planted');

    const renderPips = (team: Team) =>
      Array.from(stats.values())
        .filter((s) => s.team === team)
        .map((s) => `<div class="pip ${s.alive ? 'alive' : 'dead'}"></div>`)
        .join('');
    this.elPipsA.innerHTML = isGg ? '' : renderPips('alpha');
    this.elPipsB.innerHTML = isGg ? '' : renderPips('bravo');

    this.elDomZones.classList.toggle('hidden', !isDom);
    this.elCtfStrip.classList.toggle('hidden', !isCtf);
    this.elBombPhase.classList.toggle('hidden', !isBomb);
    this.elHpPill.classList.toggle('hidden', !isHp);
    this.elGgPill.classList.toggle('hidden', !isGg);

    if (isHp && activeHardpoint) {
      this.elHpPill.className = hardpointOwner === 'neutral' ? '' : hardpointOwner;
      this.elHpPill.textContent =
        hardpointOwner === 'contested'
          ? `◈ CONTESTÉ : ${activeHardpoint.name} · ${Math.ceil(hardpointTimer)}s`
          : `◈ ${activeHardpoint.name} (${activeHardpoint.floorLabel}) · ${Math.ceil(hardpointTimer)}s`;
    }

    if (isGg) {
      this.elGgPill.textContent = `★ ARME ${Math.min(gunGameTier + 1, GUN_GAME_LADDER.length)}/${GUN_GAME_LADDER.length} · ${player.getCurrentWeapon().name}`;
    }

    if (isBomb) {
      this.elBombPhase.classList.toggle('planted', bombPhase === 'planted');
      this.elBombPhase.textContent =
        bombPhase === 'prep'
          ? `PRÉPARATION · MANCHE ${bombRoundNumber} (F5 PASSER)`
          : bombPhase === 'planted'
          ? `⚠ DÉSAMORCEUR POSÉ SITE ${plantedSite?.id ?? ''}`
          : bombPhase === 'round_end'
          ? `FIN DE MANCHE ${bombRoundNumber}`
          : `ACTION · MANCHE ${bombRoundNumber}`;
    }

    if (isCtf && ctfFlags.length === 2) {
      const flA = ctfFlags.find((f) => f.team === 'alpha')!;
      const flB = ctfFlags.find((f) => f.team === 'bravo')!;
      const fmt = (f: CtfFlag) =>
        f.state === 'home' ? 'BASE' : f.state === 'dropped' ? `SOL (${Math.ceil(f.dropTimer)}s)` : `PRIS (${f.carrierName})`;
      this.elCtfPillA.textContent = `⚑ ALPHA : ${fmt(flA)}`;
      this.elCtfPillB.textContent = `⚑ BRAVO : ${fmt(flB)}`;
    }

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
      if (playerZone && (playerZone.contested || playerZone.owner !== config.playerTeam)) {
        this.elCapWrap.classList.remove('hidden');
        this.elCapTitle.textContent = playerZone.contested
          ? `ZONE ${playerZone.id} CONTESTÉE`
          : `CAPTURE ZONE ${playerZone.id} — ${playerZone.name}`;
        this.elCapFill.style.width = `${Math.round(playerZone.progress * 100)}%`;
        this.elCapFill.style.background = playerZone.contested ? '#f5c400' : '#38bdf8';
      } else {
        this.elCapWrap.classList.add('hidden');
      }
    } else if (isBomb && plantProgress > 0.01) {
      this.elCapWrap.classList.remove('hidden');
      this.elCapTitle.textContent =
        config.playerTeam === 'alpha' ? 'POSE DU DÉSAMORCEUR...' : 'DESTRUCTION DU DÉSAMORCEUR...';
      this.elCapFill.style.width = `${Math.round(plantProgress * 100)}%`;
      this.elCapFill.style.background = '#f5c400';
    } else {
      this.elCapWrap.classList.add('hidden');
    }

    const deg = (((-player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    this.elHeading.textContent = `${dirs[Math.round(deg / 45) % 8]} ${String(Math.round(deg)).padStart(3, '0')}°`;
    this.elFloor.textContent = droneActive ? 'DRONE RECON' : player.getFloorLabel();

    this.elOpHex.textContent = player.operator.icon;
    this.elOpHex.style.background = player.operator.color;
    this.elOpName.textContent = `${player.operator.codename}`;
    this.elStance.textContent =
      player.slideTimer > 0 ? 'GLISSADE' : player.crouched ? 'ACCROUPI' : player.sprinting ? 'SPRINT' : 'DEBOUT';
    this.elLean.classList.toggle('hidden', Math.abs(player.leanCurrent) < 0.25);
    this.elLean.textContent = player.leanCurrent < 0 ? 'PENCHÉ G' : 'PENCHÉ D';
    this.elLight.classList.toggle('hidden', !flashlightOn);
    this.elRappel.classList.toggle('hidden', !player.rappelling);
    this.elFlagCarry.classList.toggle('hidden', !playerCarryingFlag);
    this.elAdrenaline.classList.toggle('hidden', player.adrenalineTimer <= 0);

    this.elHp.textContent = String(Math.ceil(player.hp));
    const hpPct = Math.min(100, (player.hp / player.maxHp) * 100);
    const overPct = player.hp > player.maxHp ? Math.min(100, ((player.hp - player.maxHp) / 45) * 100) : 0;
    this.elHpFill.style.width = `${hpPct}%`;
    this.elHpFill.classList.toggle('low', player.hp <= 30);
    this.elHpOver.style.width = `${overPct}%`;

    const w = player.getCurrentWeapon();
    const ammo = player.getCurrentAmmo();
    this.elFiremode.textContent = player.reloading ? 'RECHARGEMENT...' : w.automatic ? 'AUTO' : 'SEMI';
    this.elWeaponName.textContent = w.name;
    this.elMag.textContent = String(ammo.mag);
    this.elMag.classList.toggle('low', ammo.mag <= Math.ceil(w.magSize * 0.25));
    this.elRes.textContent = String(ammo.reserve);

    this.elSlotP.classList.toggle('active', player.activeSlot === 'primary');
    this.elSlotS.classList.toggle('active', player.activeSlot === 'secondary');
    this.elSlotPName.textContent = player.activePrimary.name.split(' ')[0];
    this.elSlotSName.textContent = player.activeSecondary.name.split(' ')[0];
    this.elSlotGName.textContent = player.activeGadgetName.split(' ')[0];
    this.elSlotGCnt.textContent = String(player.gadgetCount);
    this.elSlotG.classList.toggle('empty', player.gadgetCount <= 0);
    this.elSlotTName.textContent = player.activeThrowableName.split(' ')[0];
    this.elSlotTCnt.textContent = String(player.throwableCount);
    this.elSlotT.classList.toggle('empty', player.throwableCount <= 0);

    const showReinf = isBomb && config.playerTeam === 'bravo';
    this.elSlotR.classList.toggle('hidden', !showReinf);
    this.elSlotRCnt.textContent = String(reinforcementsLeft);
    this.elSlotR.classList.toggle('empty', reinforcementsLeft <= 0);

    const scopedThermal = !droneActive && player.ads && w.sight === 'thermal' && !player.reloading;
    const scopedAcog = !droneActive && player.ads && w.sight === 'acog' && !player.reloading;
    this.elFxThermal.classList.toggle('hidden', !scopedThermal);
    this.elFxAcog.classList.toggle('hidden', !scopedAcog);
    this.elFxDrone.classList.toggle('hidden', !droneActive);
    this.elCrosshair.style.opacity = player.ads || droneActive || !player.alive ? '0' : '1';
    const flashCap = config.reducedMotion ? 0.34 : 1.0;
    this.elFxFlash.style.background = config.reducedMotion ? '#1e293b' : '#ffffff';
    this.elFxFlash.style.opacity = String(Math.min(flashCap, player.flashIntensity * flashCap).toFixed(3));
    const lowHpBlood = player.alive && player.hp < 35 ? (35 - player.hp) / 50 : 0;
    this.elFxBlood.style.opacity = String(Math.min(0.92, Math.max(player.bloodFlash, lowHpBlood)).toFixed(3));

    this.elSpecBar.classList.toggle('hidden', !spectatingName);
    if (spectatingName) this.elSpecName.textContent = spectatingName;

    const kAct = inputMode === 'gamepad' ? '□' : 'F';
    const kRel = inputMode === 'gamepad' ? '□' : 'R';
    const kMove = inputMode === 'gamepad' ? 'L' : 'Z/S';
    if (bombActionPrompt) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<kbd>${kAct}</kbd> ${bombActionPrompt}`;
    } else if (canReinforceWall && showReinf && reinforcementsLeft > 0) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<kbd>${kAct}</kbd> RENFORCER LE MUR EN ACIER (${reinforcementsLeft} restants)`;
    } else if (player.rappelling) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML =
        player.rappelT > 0.72
          ? `<kbd>${kAct}</kbd> ENTRER PAR LA FENÊTRE (1ER ÉTAGE)`
          : `<kbd>${kMove}</kbd> MONTER / DESCENDRE · <kbd>${kAct}</kbd> DÉCROCHER`;
    } else if (player.nearbyRappel && !droneActive) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<kbd>${kAct}</kbd> RAPPEL — ${player.nearbyRappel.label}`;
    } else if (!player.reloading && ammo.mag === 0 && ammo.reserve > 0 && player.alive) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<kbd>${kRel}</kbd> RECHARGER`;
    } else {
      this.elPrompt.classList.add('hidden');
    }

    if (!player.alive && !spectatingName) {
      this.elRespawnSec.textContent = Math.max(0, player.respawnTimer).toFixed(1);
    }

    const mapMeta = MAPS.find((m) => m.id === config.mapId);
    this.elRadarTitle.textContent = `RADAR · ${mapMeta?.name ?? 'CARTE'}`;

    const dcTxt =
      config.showFps && renderStats
        ? ` · ${renderStats.calls} DC · ${(renderStats.triangles / 1000).toFixed(1)}k tris`
        : '';
    const fpsTxt = config.showFps ? `${Math.round(fpsValue)} FPS${dcTxt}` : '';
    const netTxt = isOnline ? ` · ONLINE ${onlinePingMs > 0 ? `${onlinePingMs}ms` : 'HOST'}` : '';
    const inputTxt =
      inputMode === 'gamepad'
        ? ` · ${controllerLabel || 'DUALSHOCK'}`
        : inputMode === 'touch'
        ? ' · TACTILE'
        : '';
    this.elFps.textContent = `${fpsTxt}${netTxt}${inputTxt}`;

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

    this.renderWorldMarkers(
      config,
      domZones,
      activeHardpoint,
      hardpointOwner,
      bombSites,
      ctfFlags,
      plantedSite,
      bots,
      pings,
      camera
    );
    this.renderRadar(
      config,
      player,
      radarRects,
      domZones,
      activeHardpoint,
      bombSites,
      ctfFlags,
      bots,
      pings,
      camera.position
    );
  }

  private renderWorldMarkers(
    config: GameConfig,
    domZones: DominationZone[],
    activeHardpoint: HardpointSpot | null,
    hardpointOwner: Team | 'neutral' | 'contested',
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    plantedSite: BombSite | null,
    bots: BotEntity[],
    pings: PingMarker[],
    camera: THREE.PerspectiveCamera
  ): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const now = performance.now() / 1000;
    const html: string[] = [];

    const proj = (worldPos: THREE.Vector3) => {
      this.projVec.copy(worldPos).project(camera);
      if (this.projVec.z > 1) return null;
      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) return null;
      return { x: sx, y: sy, dist: Math.round(camera.position.distanceTo(worldPos)) };
    };

    if (config.mode === 'domination') {
      for (const z of domZones) {
        const p = proj(new THREE.Vector3(z.position.x, z.position.y + 1.85, z.position.z));
        if (!p) continue;
        const cls = `${z.owner !== 'neutral' ? z.owner : ''} ${z.contested ? 'contested' : ''}`;
        html.push(
          `<div class="w-marker ${cls}" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
            `<div class="w-zone-dia"><span>${z.id}</span></div><div class="w-dist">${p.dist}m</div></div>`
        );
      }
    }

    if (config.mode === 'hardpoint' && activeHardpoint) {
      const p = proj(
        new THREE.Vector3(activeHardpoint.position.x, activeHardpoint.position.y + 2.0, activeHardpoint.position.z)
      );
      if (p) {
        const cls = hardpointOwner === 'neutral' ? 'contested' : hardpointOwner;
        html.push(
          `<div class="w-marker ${cls}" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
            `<div class="w-zone-dia"><span>◈</span></div><div class="w-dist">${activeHardpoint.name} ${p.dist}m</div></div>`
        );
      }
    }

    if (config.mode === 'bomb') {
      for (const bs of bombSites) {
        const p = proj(new THREE.Vector3(bs.position.x, bs.position.y + 1.7, bs.position.z));
        if (!p) continue;
        const isPlanted = plantedSite?.id === bs.id;
        html.push(
          `<div class="w-marker ${isPlanted ? 'contested' : 'bravo'}" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
            `<div class="w-zone-dia"><span>${bs.id}</span></div><div class="w-dist">${isPlanted ? '⚠ ' : ''}${p.dist}m</div></div>`
        );
      }
    }

    if (config.mode === 'ctf') {
      for (const fl of ctfFlags) {
        if (fl.carrierId === 'player') continue;
        const p = proj(new THREE.Vector3(fl.position.x, fl.position.y + 2.5, fl.position.z));
        if (!p) continue;
        html.push(
          `<div class="w-marker ${fl.team}" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
            `<div class="w-zone-dia"><span>⚑</span></div><div class="w-dist">${fl.team.toUpperCase()} ${p.dist}m</div></div>`
        );
      }
    }

    const isFfa = config.mode === 'gungame';
    for (const b of bots) {
      if (!b.alive) continue;
      if (!isFfa && b.team === config.playerTeam && b.isRemotePlayer) {
        const p = proj(new THREE.Vector3(b.position.x, b.position.y + 2.05, b.position.z));
        if (p && p.dist < 40) {
          html.push(
            `<div class="w-marker" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
              `<div class="w-ping order" style="color:#38bdf8">${b.name}</div></div>`
          );
        }
      } else if ((isFfa || b.team !== config.playerTeam) && b.taggedUntil >= now) {
        const p = proj(new THREE.Vector3(b.position.x, b.position.y + 1.95, b.position.z));
        if (p) {
          html.push(
            `<div class="w-marker" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
              `<div class="w-ping enemy">◆ ${b.name} (${p.dist}m)</div></div>`
          );
        }
      }
    }

    for (const pg of pings) {
      if (pg.expiresAt < now) continue;
      const p = proj(new THREE.Vector3(pg.position.x, pg.position.y + 0.5, pg.position.z));
      if (!p) continue;
      html.push(
        `<div class="w-marker" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px">` +
          `<div class="w-ping order">▼ ${pg.label} (${p.dist}m)</div></div>`
      );
    }

    this.elWorldMarkers.innerHTML = html.join('');
  }

  private renderRadar(
    config: GameConfig,
    player: PlayerController,
    radarRects: { x: number; z: number; w: number; d: number }[],
    domZones: DominationZone[],
    activeHardpoint: HardpointSpot | null,
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    bots: BotEntity[],
    pings: PingMarker[],
    playerPos: THREE.Vector3
  ): void {
    const ctx = this.radarCtx;
    const W = this.radarCanvas.width;
    const H = this.radarCanvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = 2.25;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (const r of [26, 52, 76]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(player.yaw);

    const toR = (wx: number, wz: number) => ({
      x: (wx - playerPos.x) * scale,
      y: (wz - playerPos.z) * scale
    });

    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 1.5;
    for (const rc of radarRects) {
      const tl = toR(rc.x, rc.z);
      ctx.fillRect(tl.x, tl.y, rc.w * scale, rc.d * scale);
      ctx.strokeRect(tl.x, tl.y, rc.w * scale, rc.d * scale);
    }

    const drawObjDot = (wx: number, wz: number, col: string, label: string) => {
      const p = toR(wx, wz);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-player.yaw);
      ctx.fillStyle = '#070b12';
      ctx.font = 'bold 9px Segoe UI';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);
      ctx.restore();
    };

    if (config.mode === 'domination') {
      for (const z of domZones) {
        const col = z.contested ? '#f5c400' : z.owner === 'alpha' ? '#38bdf8' : z.owner === 'bravo' ? '#f97316' : '#cbd5e1';
        drawObjDot(z.position.x, z.position.z, col, z.id);
      }
    } else if (config.mode === 'hardpoint' && activeHardpoint) {
      drawObjDot(activeHardpoint.position.x, activeHardpoint.position.z, '#facc15', '◈');
    } else if (config.mode === 'bomb') {
      for (const bs of bombSites) {
        drawObjDot(bs.position.x, bs.position.z, '#facc15', bs.id);
      }
    } else if (config.mode === 'ctf') {
      for (const fl of ctfFlags) {
        drawObjDot(fl.position.x, fl.position.z, fl.team === 'alpha' ? '#38bdf8' : '#f97316', '⚑');
      }
    }

    const now = performance.now() / 1000;
    const isFfa = config.mode === 'gungame';
    for (const b of bots) {
      if (!b.alive) continue;
      const p = toR(b.position.x, b.position.z);
      if (!isFfa && b.team === config.playerTeam) {
        ctx.fillStyle = b.isRemotePlayer ? '#22c55e' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.taggedUntil > now || now - b.lastLoudShotTime < 2.6) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const pg of pings) {
      if (pg.expiresAt < now) continue;
      const p = toR(pg.position.x, pg.position.z);
      ctx.strokeStyle = '#f5c400';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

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
}
