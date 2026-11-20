import './styles/main.css';
import * as THREE from 'three';
import { GameConfig, PingMarker, Team } from './types';
import { OPERATORS } from './config/operators';
import { MaterialLibrary } from './engine/MaterialLibrary';
import { GameRenderer } from './engine/Renderer';
import { PhysicsWorld } from './engine/PhysicsWorld';
import { AudioEngine } from './audio/AudioEngine';
import { VFXSystem } from './effects/VFXSystem';
import { NavGraph } from './map/NavGraph';
import { DestructionSystem } from './destruction/DestructionSystem';
import { MapBuilder, BuiltMap } from './map/MapBuilder';
import { WeaponViewmodel } from './weapons/WeaponViewmodel';
import { Ballistics } from './weapons/Ballistics';
import { ThrowablesSystem } from './weapons/Throwables';
import { PlayerController } from './entities/PlayerController';
import { DroneController } from './entities/DroneController';
import { BotEntity } from './entities/BotEntity';
import { TacticalAI } from './ai/TacticalAI';
import { GameModeManager } from './gameplay/GameModeManager';
import { HUD } from './ui/HUD';
import { MenuUI } from './ui/MenuUI';

type AppState = 'menu' | 'playing' | 'paused' | 'ended';

const CONFIG_KEY = 'breach_zero_cfg_v1';

const DEFAULT_CONFIG: GameConfig = {
  mode: 'domination',
  operatorId: 'viper',
  difficulty: 1,
  botsPerTeam: 5,
  scoreLimitTdm: 35,
  scoreLimitDom: 200,
  sensitivity: 1.0,
  adsSensitivity: 0.6,
  fov: 84,
  volume: 0.8,
  quality: 2,
  invertY: false,
  holdAds: true,
  showFps: true,
  azerty: true
};

const ALPHA_CALLSIGNS = ['NOMAD', 'FROST', 'GHOST', 'WARDEN', 'ROOK'];
const BRAVO_CALLSIGNS = ['KRAKEN', 'PHANTOM', 'REAPER', 'VIPER-X', 'JACKAL'];

class BreachZeroApp {
  public state: AppState = 'menu';
  public config: GameConfig;

  private mats = new MaterialLibrary();
  private renderer!: GameRenderer;
  private physics = new PhysicsWorld();
  private audio = new AudioEngine();
  private vfx!: VFXSystem;
  private nav = new NavGraph();
  private destruction!: DestructionSystem;
  private mapBuilder!: MapBuilder;
  private builtMap!: BuiltMap;

  private viewmodel!: WeaponViewmodel;
  private ballistics!: Ballistics;
  private throwables!: ThrowablesSystem;
  private player!: PlayerController;
  private drone!: DroneController;
  private ai!: TacticalAI;
  private gameMode!: GameModeManager;

  private hud = new HUD();
  private menu!: MenuUI;

  private bots: BotEntity[] = [];
  private pings: PingMarker[] = [];
  private nextPingId = 1;
  private pointerLocked = false;
  private lastTime = performance.now();
  private fpsSmooth = 60;
  private flybyAngle = 0.6;
  private lastQuality = 2;

  constructor() {
    this.config = this.loadConfig();
    this.lastQuality = this.config.quality;
  }

  private loadConfig(): GameConfig {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (raw) return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return { ...DEFAULT_CONFIG };
  }

  private saveConfig(): void {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(this.config));
    } catch {
      // ignore
    }
    this.audio.setVolume(this.config.volume);
    if (this.renderer && this.config.quality !== this.lastQuality) {
      this.lastQuality = this.config.quality;
      this.renderer.setQuality(this.config.quality);
    }
  }

  public async boot(): Promise<void> {
    this.menu = new MenuUI(this.config, {
      onDeploy: () => this.startNewMatch(),
      onResume: () => this.resumeGame(),
      onRestart: () => this.startNewMatch(),
      onQuitToMenu: () => this.returnToMenu(),
      onConfigChanged: () => this.saveConfig()
    });

    this.menu.setLoadingProgress(12, 'INITIALISATION WEBGL2 & POST-PROCESSING...');
    const viewport = document.getElementById('viewport')!;
    this.renderer = new GameRenderer(viewport, this.config.fov, this.config.quality);
    this.audio.setVolume(this.config.volume);

    this.menu.setLoadingProgress(28, 'CHARGEMENT PHYSIQUE RAPIER3D WASM...');
    await this.physics.init();

    this.menu.setLoadingProgress(45, 'CHARGEMENT TEXTURES PBR PHOTO CC0 (POLY HAVEN)...');
    await this.mats.init(this.renderer.renderer.capabilities.getMaxAnisotropy(), (p) => {
      this.menu.setLoadingProgress(45 + p * 35, 'CHARGEMENT TEXTURES PBR PHOTO CC0...');
    });

    this.menu.setLoadingProgress(84, 'CHARGEMENT ENVIRONNEMENT HDRI CRÉPUSCULE...');
    await this.renderer.loadEnvironmentHDRI();

    this.menu.setLoadingProgress(92, 'CONSTRUCTION DE VILLA KILO (3 ÉTAGES DESTRUCTIBLES)...');
    this.vfx = new VFXSystem(this.renderer.scene, this.mats, this.physics);
    this.destruction = new DestructionSystem(
      this.renderer.scene,
      this.mats,
      this.physics,
      this.vfx,
      this.audio,
      this.nav
    );
    this.mapBuilder = new MapBuilder(
      this.renderer.scene,
      this.mats,
      this.physics,
      this.destruction,
      this.nav
    );

    this.viewmodel = new WeaponViewmodel(this.renderer.camera, this.mats);
    this.viewmodel.setVisible(false);

    this.ballistics = new Ballistics(this.destruction, this.vfx);
    this.throwables = new ThrowablesSystem(
      this.renderer.scene,
      this.physics,
      this.destruction,
      this.vfx,
      this.audio,
      {
        onExplosionDamage: (center, radius, maxDmg, ownerTeam, ownerName, weaponLabel, isPlayer) =>
          this.handleExplosionDamage(center, radius, maxDmg, ownerTeam, ownerName, weaponLabel, isPlayer),
        onFlashbangDetonate: (center, radius) => this.handleFlashbang(center, radius)
      }
    );

    this.player = new PlayerController(
      this.config,
      this.physics,
      this.audio,
      this.viewmodel,
      this.vfx,
      this.renderer.camera
    );

    this.drone = new DroneController(this.renderer.scene, this.mats, this.physics, this.audio);

    this.ai = new TacticalAI(
      this.nav,
      this.physics,
      this.destruction,
      this.vfx,
      this.audio,
      {
        onBotHitPlayer: (dmg, src, bot) => this.handlePlayerHit(dmg, src, bot),
        onBotHitBot: (att, vic, dmg, pt, dir, hs) =>
          this.handleBotDamage(vic, dmg, pt, dir, hs, false, att.id, att.name, att.team, att.weapon.name),
        getRespawnPoint: (team) => this.getSafeSpawnForTeam(team)
      }
    );

    this.gameMode = new GameModeManager(this.audio, {
      onBanner: (t, s) => this.hud.showBanner(t, s),
      onMatchEnd: (winner, scoreA, scoreB) => this.handleMatchEnd(winner, scoreA, scoreB)
    });

    this.builtMap = this.mapBuilder.buildVillaKilo();
    this.bindInputEvents();

    // Expose clean test/debug hook on window for automated verification
    (window as unknown as Record<string, unknown>).__BREACH_ZERO__ = {
      app: this,
      startMatch: (mode?: 'tdm' | 'domination') => {
        if (mode) this.config.mode = mode;
        this.startNewMatch(false);
      },
      getState: () => ({
        state: this.state,
        mode: this.config.mode,
        fps: Math.round(this.fpsSmooth),
        playerHp: this.player.hp,
        playerPos: this.physics.getPlayerFeetPosition().toArray(),
        softWallCellsIntact: this.destruction.softWalls.reduce(
          (acc, w) => acc + w.cells.filter((c) => !c.broken).length,
          0
        ),
        barricadesIntact: this.destruction.barricades.filter((b) => !b.broken).length,
        hatchesIntact: this.destruction.hatches.filter((h) => !h.broken).length,
        lightsIntact: this.destruction.lights.filter((l) => !l.broken).length,
        botsCount: this.bots.length,
        scores: { ...this.gameMode.scores },
        zones: this.builtMap.domZones.map((z) => ({ id: z.id, owner: z.owner, progress: z.progress }))
      }),
      testBreach: () => {
        // Test blowing open a ground-floor soft wall & front barricade
        const sw = this.destruction.softWalls[2];
        const target = sw ? sw.cells[Math.floor(sw.cells.length / 2)].center : new THREE.Vector3(0, 1.5, 5);
        return this.destruction.blastRadius(target, 2.2, 300);
      }
    };

    this.menu.setLoadingProgress(100, 'PRÊT AU DÉPLOIEMENT');
    this.menu.hideLoading(this.renderer.gpuName);
    this.menu.showMainMenu(true);

    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private clearBots(): void {
    for (const b of this.bots) {
      this.renderer.scene.remove(b.root);
    }
    this.bots = [];
  }

  public startNewMatch(lockPointer = true): void {
    this.audio.unlock();
    this.clearBots();
    this.vfx.clear();
    this.throwables.clear();
    this.drone.reset();
    this.pings = [];

    // Rebuild fresh intact Villa Kilo + Rapier world
    this.physics.resetWorld();
    this.builtMap = this.mapBuilder.buildVillaKilo();

    // Spawn player at South Alpha courtyard facing Villa Kilo
    const pSpawn = this.builtMap.spawns.alpha[0].clone();
    this.player.spawnAt(pSpawn, 0);

    // Spawn Allied Alpha Bots (botsPerTeam - 1) & Bravo OPFOR Bots (botsPerTeam)
    const alliesCount = Math.max(0, this.config.botsPerTeam - 1);
    for (let i = 0; i < alliesCount; i++) {
      const op = OPERATORS[(i + 1) % OPERATORS.length];
      const bot = new BotEntity(
        `alpha_${i}`,
        ALPHA_CALLSIGNS[i % ALPHA_CALLSIGNS.length],
        'alpha',
        op.id,
        this.mats,
        this.renderer.scene
      );
      bot.spawnAt(this.builtMap.spawns.alpha[(i + 1) % this.builtMap.spawns.alpha.length]);
      this.bots.push(bot);
    }

    for (let i = 0; i < this.config.botsPerTeam; i++) {
      const op = OPERATORS[(i + 2) % OPERATORS.length];
      const bot = new BotEntity(
        `bravo_${i}`,
        BRAVO_CALLSIGNS[i % BRAVO_CALLSIGNS.length],
        'bravo',
        op.id,
        this.mats,
        this.renderer.scene
      );
      bot.spawnAt(this.builtMap.spawns.bravo[i % this.builtMap.spawns.bravo.length]);
      this.bots.push(bot);
    }

    this.gameMode.startMatch(this.config, this.bots, this.builtMap.domZones);

    this.state = 'playing';
    this.menu.showMainMenu(false);
    this.menu.showPause(false);
    this.menu.hideMatchEnd();
    this.hud.hideRespawnOverlay();
    this.hud.show(true);

    if (lockPointer) {
      this.requestLock();
    }
  }

  private resumeGame(): void {
    this.state = 'playing';
    this.menu.showPause(false);
    this.requestLock();
  }

  private returnToMenu(): void {
    this.state = 'menu';
    this.exitLock();
    this.viewmodel.setVisible(false);
    this.drone.reset();
    this.hud.show(false);
    this.menu.showPause(false);
    this.menu.hideMatchEnd();
    this.menu.showLockPrompt(false);
    this.menu.showMainMenu(true);
  }

  private handleMatchEnd(winner: Team | 'draw', scoreA: number, scoreB: number): void {
    this.state = 'ended';
    this.exitLock();
    this.menu.showLockPrompt(false);
    const pStats = this.gameMode.stats.get('player');
    this.menu.showMatchEnd(
      winner === 'alpha',
      winner === 'draw',
      this.config.mode,
      scoreA,
      scoreB,
      pStats?.kills ?? 0,
      pStats?.deaths ?? 0,
      pStats?.captures ?? 0
    );
  }

  private getSafeSpawnForTeam(team: Team): THREE.Vector3 {
    const enemies: THREE.Vector3[] = [];
    if (team === 'bravo' && this.player.alive) {
      enemies.push(this.physics.getPlayerFeetPosition());
    }
    for (const b of this.bots) {
      if (b.alive && b.team !== team) enemies.push(b.position);
    }
    return this.gameMode.pickSafeSpawn(team, this.builtMap.spawns, enemies);
  }

  private requestLock(): void {
    try {
      const canvas = this.renderer.renderer.domElement;
      if (document.pointerLockElement !== canvas) {
        canvas.requestPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private exitLock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {
      // ignore
    }
  }

  private bindInputEvents(): void {
    const lockOverlay = document.getElementById('lock-overlay')!;
    lockOverlay.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'playing' && this.player.alive) {
        this.requestLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.renderer.domElement;
      if (this.state === 'playing') {
        if (!this.pointerLocked && this.player.alive) {
          this.player.keys.clear();
          this.player.onLeftMouseUp();
          this.menu.showLockPrompt(true);
        } else {
          this.menu.showLockPrompt(false);
        }
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || !this.pointerLocked) return;
      if (this.drone.active) {
        this.drone.onMouseMove(e.movementX, e.movementY, this.config.sensitivity, this.config.invertY);
      } else {
        this.player.onMouseMove(e.movementX, e.movementY);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing' || !this.pointerLocked) return;
      this.audio.unlock();

      if (e.button === 0) {
        if (this.drone.active) {
          this.drone.sonarScan(this.bots, (cnt) => {
            this.hud.showBanner(
              cnt > 0 ? `${cnt} OPFOR MARQUÉ${cnt > 1 ? 'S' : ''}` : 'SONAR : SECTEUR LIBRE',
              'CIBLES VISIBLES À TRAVERS LES MURS (8s)'
            );
          });
        } else {
          this.player.mouseDownLeft = true;
        }
      } else if (e.button === 2 && !this.drone.active && this.player.alive) {
        if (this.config.holdAds) this.player.ads = true;
        else this.player.ads = !this.player.ads;
      } else if (e.button === 1 && this.player.alive) {
        e.preventDefault();
        this.placeTacticalPing();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.player.onLeftMouseUp();
      if (e.button === 2 && this.config.holdAds) this.player.ads = false;
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.state === 'playing') e.preventDefault();
    });

    window.addEventListener('wheel', (e) => {
      if (this.state !== 'playing' || !this.pointerLocked || this.drone.active) return;
      this.player.switchWeapon(this.player.activeSlot === 'primary' ? 'secondary' : 'primary');
    });

    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing' && this.state !== 'paused') return;

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.state === 'playing') {
          this.state = 'paused';
          this.exitLock();
          this.menu.showLockPrompt(false);
          this.menu.showPause(true);
        } else if (this.state === 'paused') {
          this.resumeGame();
        }
        return;
      }

      if (this.state !== 'playing') return;

      if (e.code === 'Tab') {
        e.preventDefault();
        this.hud.setScoreboardVisible(
          true,
          this.config.mode === 'domination' ? 'CONQUÊTE DE ZONE' : 'MATCH À MORT PAR ÉQUIPE',
          this.gameMode.scores.alpha,
          this.gameMode.scores.bravo,
          this.gameMode.stats
        );
        return;
      }

      this.player.keys.add(e.code);

      if (e.repeat) return;

      if (this.drone.active) {
        if (e.code === 'Space') this.drone.jump();
        if (e.code === 'KeyX') this.toggleDrone();
        return;
      }

      if (!this.player.alive) return;

      // Lean Left (physical KeyQ = 'A' on AZERTY, 'Q' on QWERTY) & Lean Right (KeyE)
      if (e.code === 'KeyQ') this.player.toggleLean(-1);
      if (e.code === 'KeyE') this.player.toggleLean(1);

      // Crouch
      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.player.crouched = !this.player.crouched;
        this.physics.setPlayerCrouch(this.player.crouched);
      }

      // Reload & Weapons
      if (e.code === 'KeyR') this.player.startReload();
      if (e.code === 'Digit1') this.player.switchWeapon('primary');
      if (e.code === 'Digit2') this.player.switchWeapon('secondary');

      // Melee / Breach strike
      if (e.code === 'KeyV') this.performPlayerMelee(false);

      // Operator Gadget
      if (e.code === 'KeyG') this.useOperatorGadget();

      // Tactical Throwable
      if (e.code === 'Digit4') this.throwPlayerGrenade();

      // Drone toggle
      if (e.code === 'KeyX') this.toggleDrone();

      // Rappel interact
      if (e.code === 'KeyF') this.player.tryToggleRappel(this.builtMap.rappelAnchors);

      // Tactical Flashlight
      if (e.code === 'KeyL') {
        this.viewmodel.toggleFlashlight();
        this.audio.playReload();
      }

      // Squad Tactical Ping
      if (e.code === 'KeyT') this.placeTacticalPing();
    });

    window.addEventListener('keyup', (e) => {
      this.player.keys.delete(e.code);
      if (e.code === 'Tab') {
        this.hud.setScoreboardVisible(false, '', 0, 0, this.gameMode.stats);
      }
    });
  }

  private toggleDrone(): void {
    if (!this.player.alive) return;
    if (this.drone.active) {
      this.drone.exit();
      this.viewmodel.setVisible(true);
    } else {
      this.player.ads = false;
      this.viewmodel.setVisible(false);
      this.drone.deploy(this.physics.getPlayerFeetPosition(), this.player.yaw);
    }
  }

  private performPlayerMelee(isSledgehammer: boolean): void {
    this.viewmodel.triggerMelee();
    this.audio.playMeleeSwing();

    const origin = this.renderer.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();

    if (isSledgehammer) {
      const hitPt = origin.clone().addScaledVector(dir, 2.3);
      const broken = this.destruction.blastRadius(hitPt, 1.45, 300);
      if (broken > 0) {
        this.vfx.addCameraShake(0.42);
        this.vfx.spawnDustBurst(hitPt, dir.clone().negate(), 6, 0.9);
        this.ai.notifySound(hitPt, 18, this.bots, 'alpha');
      }
    }

    const ray = new THREE.Raycaster(origin, dir, 0.1, isSledgehammer ? 3.2 : 2.7);
    const botRoots = this.bots.filter((b) => b.alive && b.team === 'bravo').map((b) => b.root);
    const hits = ray.intersectObjects([...botRoots, ...this.destruction.raycastTargets], true);

    for (const h of hits) {
      const obj = h.object;
      if (obj.userData?.botId) {
        const bot = this.bots.find((b) => b.id === obj.userData.botId);
        if (bot && bot.alive && bot.team === 'bravo') {
          const killed = this.handleBotDamage(
            bot,
            160,
            h.point,
            dir,
            false,
            false,
            'player',
            'VOUS',
            'alpha',
            isSledgehammer ? 'MASSE TACTIQUE' : 'MÊLÉE'
          );
          this.hud.showHitmarker(false, killed);
          this.audio.playHitmarker(false, killed);
          this.vfx.spawnBloodSpray(h.point, dir, 18);
          break;
        }
      }
      if (obj.userData?.destructible) {
        const normal = h.face
          ? h.face.normal.clone().transformDirection(obj.matrixWorld).normalize()
          : dir.clone().negate();
        this.destruction.handleHit(obj, h.point, normal, isSledgehammer ? 260 : 75);
        this.vfx.addCameraShake(0.18);
        break;
      }
    }
  }

  private useOperatorGadget(): void {
    if (!this.player.alive || this.player.gadgetCount <= 0) return;
    const g = this.player.operator.gadget;
    const origin = this.renderer.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();

    if (g.type === 'breach_launcher') {
      this.player.gadgetCount--;
      this.audio.playGunshot('shotgun', false);
      this.throwables.fireBreachRound(origin, dir, 'alpha', 'VOUS', true);
      this.ai.notifySound(origin, 26, this.bots, 'alpha');
    } else if (g.type === 'hammer') {
      this.player.gadgetCount--;
      this.performPlayerMelee(true);
    } else if (g.type === 'impact_grenade') {
      this.player.gadgetCount--;
      this.audio.playMeleeSwing();
      this.throwables.throwGrenade('impact', origin, dir, 'alpha', 'VOUS', true);
    } else if (g.type === 'stim') {
      this.player.gadgetCount--;
      this.player.applyOverheal(45);
      this.hud.showBanner('STIM INJECTÉ', '+45 PV SURCHARGE');
    } else if (g.type === 'drone') {
      this.toggleDrone();
    }
  }

  private throwPlayerGrenade(): void {
    if (!this.player.alive || this.player.throwableCount <= 0) return;
    this.player.throwableCount--;
    const origin = this.renderer.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();
    this.audio.playMeleeSwing();
    this.throwables.throwGrenade(
      this.player.operator.throwable.type,
      origin,
      dir,
      'alpha',
      'VOUS',
      true
    );
  }

  private placeTacticalPing(): void {
    const origin = this.renderer.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();
    const hit = this.physics.castStaticRay(origin, dir, 60);
    if (!hit) return;
    this.audio.playSonarPing();
    const now = performance.now() / 1000;
    this.pings = this.pings.filter((p) => p.kind !== 'order');
    this.pings.push({
      id: this.nextPingId++,
      position: hit.point,
      label: 'ORDRE ESCOUADE',
      kind: 'order',
      team: 'alpha',
      expiresAt: now + 9.0
    });
    this.hud.showBanner('PING TACTIQUE', 'VOTRE ESCOUADE CONVERGE SUR LA POSITION');
  }

  private handlePlayerShoot(): void {
    if (!this.player.canFire()) return;
    const weapon = this.player.consumeShot();
    this.audio.playGunshot(weapon.category, weapon.suppressed);

    const origin = this.renderer.camera.position.clone();
    const muzzle = this.viewmodel.getMuzzleWorldPosition();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();

    const outcome = this.ballistics.firePlayerWeapon(
      origin,
      muzzle,
      dir,
      weapon,
      this.player.ads,
      this.player.crouched,
      this.bots,
      this.builtMap.staticMeshes,
      (bot, dmg, pt, shotDir, hs, wb) =>
        this.handleBotDamage(bot, dmg, pt, shotDir, hs, wb, 'player', 'VOUS', 'alpha', weapon.name)
    );

    if (outcome.hitBot) {
      this.hud.showHitmarker(outcome.headshot, outcome.killed);
      this.audio.playHitmarker(outcome.headshot, outcome.killed);
    }

    this.ai.notifySound(origin, weapon.suppressed ? 10 : 30, this.bots, 'alpha');
  }

  private handleBotDamage(
    victim: BotEntity,
    damage: number,
    hitPoint: THREE.Vector3,
    dir: THREE.Vector3,
    headshot: boolean,
    wallbang: boolean,
    killerId: string,
    killerName: string,
    killerTeam: Team,
    weaponName: string
  ): boolean {
    if (!victim.alive) return false;
    victim.hp -= damage;
    victim.alertPos = hitPoint.clone().addScaledVector(dir, -4);
    victim.alertTimer = 5.0;

    if (victim.hp <= 0) {
      victim.kill();
      this.vfx.spawnBloodPool(victim.position);
      this.gameMode.recordKill(
        killerId,
        killerName,
        killerTeam,
        victim.id,
        victim.name,
        victim.team,
        weaponName,
        headshot,
        wallbang,
        this.config
      );
      return true;
    }
    return false;
  }

  private handlePlayerHit(damage: number, sourcePos: THREE.Vector3, attacker: BotEntity): void {
    if (!this.player.alive) return;
    const playerPos = this.physics.getPlayerFeetPosition();
    this.hud.showDamageDirection(sourcePos, playerPos, this.player.yaw);
    const died = this.player.takeDamage(damage);

    if (died) {
      this.drone.exit();
      this.gameMode.recordKill(
        attacker.id,
        attacker.name,
        attacker.team,
        'player',
        'VOUS',
        'alpha',
        attacker.weapon.name,
        damage > 55,
        false,
        this.config
      );
      this.exitLock();
      this.hud.showRespawnOverlay(
        attacker.name,
        attacker.weapon.name,
        damage > 55,
        this.config.operatorId,
        (opId) => {
          this.config.operatorId = opId;
          this.saveConfig();
        }
      );
    }
  }

  private handleExplosionDamage(
    center: THREE.Vector3,
    radius: number,
    maxDmg: number,
    ownerTeam: Team,
    ownerName: string,
    weaponLabel: string,
    isPlayer: boolean
  ): void {
    this.ai.notifySound(center, 40, this.bots);

    // Damage bots in blast radius
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.team === ownerTeam) continue;
      const dist = b.getEyePosition().distanceTo(center);
      if (dist <= radius) {
        const dmg = Math.round(maxDmg * (1 - (dist / radius) * 0.72));
        const dir = b.position.clone().sub(center).normalize();
        const killed = this.handleBotDamage(
          b,
          dmg,
          b.getEyePosition(),
          dir,
          false,
          false,
          isPlayer ? 'player' : 'bot_exp',
          ownerName,
          ownerTeam,
          weaponLabel
        );
        if (isPlayer) {
          this.hud.showHitmarker(false, killed);
          this.audio.playHitmarker(false, killed);
        }
      }
    }

    // Self / player splash damage
    if (this.player.alive) {
      const pDist = this.physics.getPlayerEyePosition().distanceTo(center);
      if (pDist <= radius) {
        const splash = Math.round(maxDmg * (isPlayer ? 0.55 : 0.85) * (1 - (pDist / radius) * 0.7));
        const died = this.player.takeDamage(splash);
        if (died) {
          this.gameMode.recordKill(
            isPlayer ? 'player' : 'opfor_exp',
            ownerName,
            ownerTeam,
            'player',
            'VOUS',
            'alpha',
            weaponLabel,
            false,
            false,
            this.config
          );
          this.exitLock();
          this.hud.showRespawnOverlay(ownerName, weaponLabel, false, this.config.operatorId, (opId) => {
            this.config.operatorId = opId;
            this.saveConfig();
          });
        }
      }
    }
  }

  private handleFlashbang(center: THREE.Vector3, radius: number): void {
    // Blind nearby AI bots
    for (const b of this.bots) {
      if (!b.alive) continue;
      const d = b.getEyePosition().distanceTo(center);
      if (d <= radius) {
        const hit = this.physics.castStaticRay(
          center,
          b.getEyePosition().sub(center).normalize(),
          d - 0.3
        );
        if (!hit) {
          b.flashBlindTimer = 3.8 * (1 - d / (radius * 1.4));
        }
      }
    }

    // Check player flash (stronger if looking toward detonation!)
    if (this.player.alive) {
      const eye = this.renderer.camera.position;
      const dist = eye.distanceTo(center);
      if (dist <= radius) {
        const toFlash = center.clone().sub(eye).normalize();
        const blocked = this.physics.castStaticRay(eye, toFlash, dist - 0.3);
        if (!blocked) {
          const look = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion);
          const facing = Math.max(0.2, (look.dot(toFlash) + 0.35) / 1.35);
          const distFactor = 1 - (dist / radius) * 0.65;
          this.player.applyFlash(Math.min(1, facing * distFactor * 1.15));
        }
      }
    }
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTime) / 1000));
    this.lastTime = nowMs;
    this.fpsSmooth = THREE.MathUtils.lerp(this.fpsSmooth, 1 / dt, 0.08);

    // Gently animate exterior dusk rain droplets
    if (this.builtMap?.atmospherePoints) {
      const attr = this.builtMap.atmospherePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - dt * 11.5;
        if (y < 0) y += 18;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }

    if (this.state === 'menu') {
      // Cinematic dusk drone orbit around Villa Kilo in main menu!
      this.flybyAngle += dt * 0.14;
      const r = 27.5;
      this.renderer.camera.position.set(
        Math.cos(this.flybyAngle) * r,
        9.5 + Math.sin(this.flybyAngle * 1.7) * 2.2,
        Math.sin(this.flybyAngle) * r
      );
      this.renderer.camera.lookAt(0, 2.6, 0);
      this.renderer.setPostEffects({ time: nowMs * 0.001, chromatic: 0, thermal: 0, drone: 0 });
      this.renderer.render();
      return;
    }

    if (this.state === 'playing') {
      // Step Rapier3D physics
      this.physics.step(dt, this.renderer.scene);

      // Update player respawn
      if (!this.player.alive) {
        this.player.respawnTimer -= dt;
        if (this.player.respawnTimer <= 0) {
          const sp = this.getSafeSpawnForTeam('alpha');
          this.player.spawnAt(sp, 0);
          this.gameMode.markAlive('player', true, this.config.operatorId);
          this.hud.hideRespawnOverlay();
          this.requestLock();
        }
      } else {
        // Automatic / held fire
        if (this.player.mouseDownLeft && this.pointerLocked && !this.drone.active) {
          this.handlePlayerShoot();
        }
      }

      // Update player & drone controllers
      this.player.update(dt, this.builtMap.rappelAnchors, this.drone.active);
      if (this.drone.active) {
        const mv = this.player.getMovementInput();
        this.drone.update(dt, mv.forward, mv.right, this.renderer.camera);
      }

      // Sync bots alive status & update Tactical AI
      const playerFeet = this.physics.getPlayerFeetPosition();
      const playerEye = this.physics.getPlayerEyePosition(this.player.crouchBlend);

      this.ai.update(
        dt,
        this.bots,
        this.config.mode,
        this.config.difficulty,
        this.builtMap.domZones,
        this.pings,
        playerFeet,
        playerEye,
        this.player.alive
      );

      for (const b of this.bots) {
        this.gameMode.markAlive(b.id, b.alive);
      }

      // Update throwables & VFX
      this.throwables.update(dt);
      this.vfx.update(dt);

      // Update Mode (TDM / Domination capture logic & scores)
      const { playerZone } = this.gameMode.update(
        dt,
        this.config,
        this.builtMap.domZones,
        playerFeet,
        this.player.alive,
        this.bots
      );

      // Clean expired pings
      const nowSec = nowMs / 1000;
      this.pings = this.pings.filter((p) => p.expiresAt > nowSec);

      // Update spatial 3D audio listener
      this.audio.updateListener(this.renderer.camera);

      // Update Post-Processing Shader uniforms (thermal FLIR, drone NVG, hit chromatic pulse)
      const isThermal =
        !this.drone.active &&
        this.player.ads &&
        !this.player.reloading &&
        this.player.getCurrentWeapon().sight === 'thermal';

      this.renderer.setPostEffects({
        time: nowSec,
        chromatic: this.player.hitChromatic,
        thermal: isThermal ? 0.92 : 0,
        drone: this.drone.active ? 0.9 : 0
      });

      // Update HUD
      this.hud.update(
        dt,
        this.config,
        this.player,
        this.viewmodel.flashlightOn,
        this.drone.active,
        this.gameMode.scores,
        this.gameMode.timeRemaining,
        this.gameMode.stats,
        this.gameMode.killFeed,
        this.builtMap.domZones,
        playerZone,
        this.bots,
        this.pings,
        this.renderer.camera,
        this.fpsSmooth
      );
    }

    this.renderer.render();
  };
}

const app = new BreachZeroApp();
app.boot().catch((err) => {
  console.error('BREACH // ZERO boot failed:', err);
  const st = document.getElementById('loading-status');
  if (st) st.textContent = `ERREUR DÉMARRAGE : ${String(err)}`;
});
