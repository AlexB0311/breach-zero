import './styles/main.css';
import * as THREE from 'three';
import { GameConfig, GameMode, LobbyPlayer, MapId, PingMarker, Team, WeaponCategory } from './types';
import { OPERATORS } from './config/operators';
import { MaterialLibrary } from './engine/MaterialLibrary';
import { GameRenderer } from './engine/Renderer';
import { PhysicsWorld } from './engine/PhysicsWorld';
import { AudioEngine } from './audio/AudioEngine';
import { VFXSystem } from './effects/VFXSystem';
import { NavGraph } from './map/NavGraph';
import { DestructionSystem } from './destruction/DestructionSystem';
import { MapBuilder, BuiltMap, MAPS } from './map/MapBuilder';
import { WeaponViewmodel } from './weapons/WeaponViewmodel';
import { Ballistics } from './weapons/Ballistics';
import { ThrowablesSystem } from './weapons/Throwables';
import { PlayerController } from './entities/PlayerController';
import { DroneController } from './entities/DroneController';
import { BotEntity } from './entities/BotEntity';
import { TacticalAI } from './ai/TacticalAI';
import { GameModeManager } from './gameplay/GameModeManager';
import { NetworkManager } from './net/NetworkManager';
import { HUD } from './ui/HUD';
import { MenuUI } from './ui/MenuUI';

type AppState = 'menu' | 'playing' | 'paused' | 'ended';

const CONFIG_KEY = 'breach_zero_cfg_v2';

const DEFAULT_CONFIG: GameConfig = {
  mode: 'domination',
  mapId: 'villa_kilo',
  operatorId: 'viper',
  playerName: 'ALPHA-1',
  playerTeam: 'alpha',
  difficulty: 1,
  botsPerTeam: 5,
  scoreLimitTdm: 35,
  scoreLimitDom: 200,
  scoreLimitCtf: 3,
  roundsToWinBomb: 3,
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
  private net!: NetworkManager;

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

  // Bomb Defense reinforcements & Spectator state
  private reinforcementsLeft = 2;
  private spectatingBotIndex = 0;

  // Online sync accumulators
  private netSendAccum = 0;
  private netModeSyncAccum = 0;
  private onlineFillBots = true;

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
    if (this.net?.role === 'host') {
      this.net.updateHostSettings(
        this.config.mapId,
        this.config.mode,
        this.onlineFillBots,
        this.config.operatorId,
        this.config.playerTeam
      );
    }
  }

  public async boot(): Promise<void> {
    this.net = new NetworkManager({
      onStatus: (status, connected) => {
        this.menu?.setOnlineStatus(status, connected, this.net.roomCode, this.net.role === 'host');
      },
      onLobbyUpdate: (_roomCode, mapId, mode, fillBots, players) => {
        this.onlineFillBots = fillBots;
        if (this.net.role === 'client') {
          this.config.mode = mode;
          if (this.config.mapId !== mapId) {
            this.config.mapId = mapId;
            this.previewMapInMenu(mapId);
          }
        }
        this.menu?.updateLobbyPlayers(players);
      },
      onStartMatch: (mapId, mode, fillBots, players) => {
        this.config.mapId = mapId;
        this.config.mode = mode;
        this.onlineFillBots = fillBots;
        const me = players.find((p) => p.peerId === this.net.myPeerId);
        if (me) this.config.playerTeam = me.team;
        this.menu.hideOnlineModal();
        this.startNewMatch(true, false, players);
      },
      onRemoteState: (msg) => {
        const remote = this.bots.find((b) => b.id === msg.peerId && b.isRemotePlayer);
        if (!remote) return;
        remote.netTargetPos.set(msg.pos[0], msg.pos[1], msg.pos[2]);
        remote.netTargetYaw = msg.yaw;
        remote.crouched = msg.crouched;
        remote.hp = msg.hp;
        remote.backFlagMesh.visible = msg.carryingFlag;
        if (msg.alive && !remote.alive) remote.spawnAt(remote.netTargetPos);
        else if (!msg.alive && remote.alive) remote.kill(false);
      },
      onRemoteShot: (msg) => {
        const from = new THREE.Vector3(...msg.from);
        const to = new THREE.Vector3(...msg.to);
        this.vfx.spawnTracer(from, to, 0xffd166);
        this.audio.playGunshot(msg.category as WeaponCategory, msg.suppressed, from, false);
        const remote = this.bots.find((b) => b.id === msg.peerId);
        remote?.triggerMuzzleFlash();
      },
      onRemoteHit: (msg) => {
        if (msg.targetPeerId === this.net.myPeerId && this.player.alive) {
          this.handlePlayerHit(
            msg.damage,
            new THREE.Vector3(...msg.src),
            msg.attackerPeerId,
            msg.attackerName,
            msg.attackerTeam,
            msg.weapon,
            msg.headshot
          );
        }
      },
      onRemoteDestruction: (evt) => {
        this.destruction.applyRemoteEvent(evt);
      },
      onModeSync: (scores, timeRemaining) => {
        if (this.net.role === 'client') {
          this.gameMode.scores = { ...scores };
          this.gameMode.timeRemaining = timeRemaining;
        }
      },
      onChat: (from, team, text) => {
        this.hud.addChatMessage(from, team, text);
      }
    });

    this.menu = new MenuUI(this.config, {
      onDeploy: () => {
        if (this.net.role === 'host') {
          this.net.broadcastStartMatch();
          this.startNewMatch(true, false, this.net.players);
        } else {
          this.startNewMatch(true);
        }
      },
      onResume: () => this.resumeGame(),
      onRestart: () => this.startNewMatch(true),
      onQuitToMenu: () => this.returnToMenu(),
      onConfigChanged: () => this.saveConfig(),
      onMapChanged: (mapId) => this.previewMapInMenu(mapId),
      onHostOnline: (name, fillBots) => {
        this.onlineFillBots = fillBots;
        this.net.hostRoom(name, this.config.operatorId, this.config.playerTeam, this.config.mapId, this.config.mode, fillBots);
      },
      onJoinOnline: (code, name) => {
        this.net.joinRoom(code, name, this.config.operatorId, this.config.playerTeam);
      },
      onLeaveOnline: () => {
        this.net.disconnect();
        this.menu.updateLobbyPlayers([]);
      },
      onStartOnlineMatch: () => {
        this.net.broadcastStartMatch();
        this.startNewMatch(true, false, this.net.players);
      }
    });

    this.menu.setLoadingProgress(12, 'INITIALISATION WEBGL2 & POST-PROCESSING V2.0...');
    const viewport = document.getElementById('viewport')!;
    this.renderer = new GameRenderer(viewport, this.config.fov, this.config.quality);
    this.audio.setVolume(this.config.volume);

    this.menu.setLoadingProgress(26, 'CHARGEMENT PHYSIQUE RAPIER3D WASM...');
    await this.physics.init();

    this.menu.setLoadingProgress(40, 'CHARGEMENT 16 PACKS PBR PHOTO CC0 (POLY HAVEN)...');
    await this.mats.init(this.renderer.renderer.capabilities.getMaxAnisotropy(), (p) => {
      this.menu.setLoadingProgress(40 + p * 42, 'CHARGEMENT TEXTURES PBR PHOTO CC0...');
    });

    this.menu.setLoadingProgress(85, 'CHARGEMENT ENVIRONNEMENT HDRI...');
    await this.renderer.loadEnvironmentHDRI();

    this.menu.setLoadingProgress(93, 'CONSTRUCTION DES CARTES MULTI-ÉTAGES...');
    this.vfx = new VFXSystem(this.renderer.scene, this.mats, this.physics);
    this.destruction = new DestructionSystem(
      this.renderer.scene,
      this.mats,
      this.physics,
      this.vfx,
      this.audio,
      this.nav
    );
    this.destruction.onNetEvent = (evt) => {
      if (this.net.isOnline()) this.net.send({ type: 'destruction', evt });
    };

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

    this.ai = new TacticalAI(this.nav, this.physics, this.destruction, this.vfx, this.audio, {
      onBotHitPlayer: (dmg, src, bot) =>
        this.handlePlayerHit(dmg, src, bot.id, bot.name, bot.team, bot.weapon.name, dmg > 55),
      onBotHitBot: (att, vic, dmg, pt, dir, hs) =>
        this.handleBotDamage(vic, dmg, pt, dir, hs, false, att.id, att.name, att.team, att.weapon.name),
      getRespawnPoint: (team) => this.getSafeSpawnForTeam(team)
    });

    this.gameMode = new GameModeManager(this.audio, {
      onBanner: (t, s) => this.hud.showBanner(t, s),
      onMatchEnd: (winner, scoreA, scoreB) => this.handleMatchEnd(winner, scoreA, scoreB),
      onBombPrepEnd: () => {
        if (this.drone.active) this.toggleDrone();
      },
      onBombNextRound: () => {
        this.startNewMatch(this.pointerLocked, true, this.net.isOnline() ? this.net.players : undefined);
      }
    });

    this.previewMapInMenu(this.config.mapId);
    this.bindInputEvents();

    // Automated verification / debug hook
    (window as unknown as Record<string, unknown>).__BREACH_ZERO__ = {
      app: this,
      previewMap: (mapId: MapId) => {
        this.config.mapId = mapId;
        this.previewMapInMenu(mapId);
      },
      startMatch: (mode?: GameMode, mapId?: MapId, team?: Team) => {
        if (mode) this.config.mode = mode;
        if (mapId) this.config.mapId = mapId;
        if (team) this.config.playerTeam = team;
        this.startNewMatch(false);
      },
      getState: () => ({
        state: this.state,
        mapId: this.config.mapId,
        mode: this.config.mode,
        bombPhase: this.gameMode.bombPhase,
        fps: Math.round(this.fpsSmooth),
        gpu: this.renderer.gpuName,
        playerHp: this.player.hp,
        softWallCellsIntact: this.destruction.softWalls.reduce(
          (acc, w) => acc + w.cells.filter((c) => !c.broken).length,
          0
        ),
        barricadesIntact: this.destruction.barricades.filter((b) => !b.broken).length,
        hatchesIntact: this.destruction.hatches.filter((h) => !h.broken).length,
        lightsIntact: this.destruction.lights.filter((l) => !l.broken).length,
        bombSitesCount: this.builtMap.bombSites.length,
        ctfFlagsCount: this.builtMap.ctfFlags.length,
        botsCount: this.bots.length,
        scores: { ...this.gameMode.scores }
      })
    };

    this.menu.setLoadingProgress(100, 'PRÊT AU DÉPLOIEMENT');
    this.menu.hideLoading(this.renderer.gpuName);
    this.menu.showMainMenu(true);

    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private previewMapInMenu(mapId: MapId): void {
    this.physics.resetWorld();
    this.renderer.applyMapAtmosphere(mapId);
    this.builtMap = this.mapBuilder.buildMap(mapId);
  }

  private clearBots(): void {
    for (const b of this.bots) this.renderer.scene.remove(b.root);
    this.bots = [];
  }

  public startNewMatch(
    lockPointer = true,
    preserveBombScores = false,
    onlinePlayers?: LobbyPlayer[]
  ): void {
    this.audio.unlock();
    this.clearBots();
    this.vfx.clear();
    this.throwables.clear();
    this.drone.reset();
    this.pings = [];
    this.reinforcementsLeft = 2;

    this.physics.resetWorld();
    this.renderer.applyMapAtmosphere(this.config.mapId);
    this.builtMap = this.mapBuilder.buildMap(this.config.mapId);

    // Pick player spawn (Defenders in Bomb mode spawn INSIDE the building!)
    const isBombDefense = this.config.mode === 'bomb' && this.config.playerTeam === 'bravo';
    const pSpawn = isBombDefense
      ? this.builtMap.bombDefenseSpawns[0].clone()
      : this.builtMap.spawns[this.config.playerTeam][0].clone();
    const initYaw = this.config.playerTeam === 'bravo' && !isBombDefense ? Math.PI : 0;
    this.player.spawnAt(pSpawn, initYaw);

    // Spawn Remote Human Players if Online P2P active
    let alphaHumans = this.config.playerTeam === 'alpha' ? 1 : 0;
    let bravoHumans = this.config.playerTeam === 'bravo' ? 1 : 0;

    if (onlinePlayers && onlinePlayers.length > 1) {
      for (const p of onlinePlayers) {
        if (p.peerId === this.net.myPeerId) continue;
        const remote = new BotEntity(
          p.peerId,
          p.name,
          p.team,
          p.operatorId,
          this.mats,
          this.renderer.scene,
          true
        );
        const sp =
          this.config.mode === 'bomb' && p.team === 'bravo'
            ? this.builtMap.bombDefenseSpawns[bravoHumans % this.builtMap.bombDefenseSpawns.length]
            : this.builtMap.spawns[p.team][
                (p.team === 'alpha' ? alphaHumans : bravoHumans) % this.builtMap.spawns[p.team].length
              ];
        remote.spawnAt(sp);
        this.bots.push(remote);
        if (p.team === 'alpha') alphaHumans++;
        else bravoHumans++;
      }
    }

    // Fill remaining slots with Tactical AI Bots (unless Online Host disabled bots)
    const shouldFillBots = !this.net.isOnline() || this.onlineFillBots;
    if (shouldFillBots && (!this.net.isOnline() || this.net.role === 'host')) {
      const alphaBots = Math.max(0, this.config.botsPerTeam - alphaHumans);
      const bravoBots = Math.max(0, this.config.botsPerTeam - bravoHumans);

      for (let i = 0; i < alphaBots; i++) {
        const op = OPERATORS[(i + 1) % OPERATORS.length];
        const bot = new BotEntity(
          `alpha_${i}`,
          ALPHA_CALLSIGNS[i % ALPHA_CALLSIGNS.length],
          'alpha',
          op.id,
          this.mats,
          this.renderer.scene
        );
        bot.spawnAt(this.builtMap.spawns.alpha[(i + alphaHumans) % this.builtMap.spawns.alpha.length]);
        this.bots.push(bot);
      }

      for (let i = 0; i < bravoBots; i++) {
        const op = OPERATORS[(i + 2) % OPERATORS.length];
        const bot = new BotEntity(
          `bravo_${i}`,
          BRAVO_CALLSIGNS[i % BRAVO_CALLSIGNS.length],
          'bravo',
          op.id,
          this.mats,
          this.renderer.scene
        );
        const sp =
          this.config.mode === 'bomb'
            ? this.builtMap.bombDefenseSpawns[(i + bravoHumans) % this.builtMap.bombDefenseSpawns.length]
            : this.builtMap.spawns.bravo[(i + bravoHumans) % this.builtMap.spawns.bravo.length];
        bot.spawnAt(sp);
        this.bots.push(bot);
      }
    }

    this.gameMode.startMatch(
      this.config,
      this.bots,
      this.builtMap.domZones,
      this.builtMap.bombSites,
      this.builtMap.ctfFlags,
      preserveBombScores
    );

    // Bomb Attack Prep Phase: auto-deploy Tactical Recon Drone!
    if (this.config.mode === 'bomb' && this.config.playerTeam === 'alpha') {
      this.viewmodel.setVisible(false);
      this.drone.deploy(pSpawn, 0);
    }

    this.state = 'playing';
    this.menu.showMainMenu(false);
    this.menu.showPause(false);
    this.menu.hideMatchEnd();
    this.hud.hideRespawnOverlay();
    this.hud.show(true);

    if (lockPointer) this.requestLock();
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
      winner === this.config.playerTeam,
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
    if (team !== this.config.playerTeam && this.player.alive) {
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
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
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
    document.getElementById('lock-overlay')!.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'playing' && (this.player.alive || this.config.mode === 'bomb')) {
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
              cnt > 0 ? `${cnt} ENNEMI${cnt > 1 ? 'S' : ''} MARQUÉ${cnt > 1 ? 'S' : ''}` : 'SONAR : SECTEUR LIBRE',
              'CIBLES VISIBLES À TRAVERS LES MURS (8s)'
            );
          });
        } else if (!this.player.alive && this.config.mode === 'bomb') {
          this.spectatingBotIndex++;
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

    window.addEventListener('wheel', () => {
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
        const m = MAPS.find((x) => x.id === this.config.mapId);
        this.hud.setScoreboardVisible(
          true,
          m?.name ?? 'CARTE',
          this.config.mode.toUpperCase(),
          this.gameMode.scores.alpha,
          this.gameMode.scores.bravo,
          this.gameMode.stats
        );
        return;
      }

      if (e.code === 'F5' && this.config.mode === 'bomb' && this.gameMode.bombPhase === 'prep') {
        e.preventDefault();
        this.gameMode.skipBombPrep();
        return;
      }

      this.player.keys.add(e.code);
      if (e.repeat) return;

      if (!this.player.alive && this.config.mode === 'bomb' && e.code === 'Space') {
        this.spectatingBotIndex++;
        return;
      }

      if (this.drone.active) {
        if (e.code === 'Space') this.drone.jump();
        if (e.code === 'KeyX') this.toggleDrone();
        return;
      }

      if (!this.player.alive) return;

      if (e.code === 'KeyQ') this.player.toggleLean(-1);
      if (e.code === 'KeyE') this.player.toggleLean(1);
      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.player.crouched = !this.player.crouched;
        this.physics.setPlayerCrouch(this.player.crouched);
      }
      if (e.code === 'KeyR') this.player.startReload();
      if (e.code === 'Digit1') this.player.switchWeapon('primary');
      if (e.code === 'Digit2') this.player.switchWeapon('secondary');
      if (e.code === 'KeyV') this.performPlayerMelee(false);
      if (e.code === 'KeyG') this.useOperatorGadget();
      if (e.code === 'Digit4') this.throwPlayerGrenade();
      if (e.code === 'KeyX') this.toggleDrone();
      if (e.code === 'KeyL') {
        this.viewmodel.toggleFlashlight();
        this.audio.playReload();
      }
      if (e.code === 'KeyT') this.placeTacticalPing();

      // [F] Interact: Bomb Defense Wall Reinforce OR Exterior Rappel!
      if (e.code === 'KeyF') {
        if (this.config.mode === 'bomb' && this.config.playerTeam === 'bravo' && this.reinforcementsLeft > 0) {
          const wall = this.destruction.findNearestReinforceableWall(this.physics.getPlayerFeetPosition());
          if (wall && this.destruction.reinforceSoftWall(wall.id)) {
            this.reinforcementsLeft--;
            this.hud.showBanner('MUR RENFORCÉ EN ACIER', `${this.reinforcementsLeft} RENFORT(S) RESTANT(S)`);
            return;
          }
        }
        this.player.tryToggleRappel(this.builtMap.rappelAnchors);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.player.keys.delete(e.code);
      if (e.code === 'Tab') {
        this.hud.setScoreboardVisible(false, '', '', 0, 0, this.gameMode.stats);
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
        this.ai.notifySound(hitPt, 18, this.bots, this.config.playerTeam);
      }
    }

    const ray = new THREE.Raycaster(origin, dir, 0.1, isSledgehammer ? 3.2 : 2.7);
    const botRoots = this.bots.filter((b) => b.alive && b.team !== this.config.playerTeam).map((b) => b.root);
    const hits = ray.intersectObjects([...botRoots, ...this.destruction.raycastTargets], true);

    for (const h of hits) {
      const obj = h.object;
      if (obj.userData?.botId) {
        const bot = this.bots.find((b) => b.id === obj.userData.botId);
        if (bot && bot.alive && bot.team !== this.config.playerTeam) {
          const killed = this.damageEnemyEntity(
            bot,
            160,
            h.point,
            dir,
            false,
            false,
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
      this.throwables.fireBreachRound(origin, dir, this.config.playerTeam, this.config.playerName, true);
      this.ai.notifySound(origin, 26, this.bots, this.config.playerTeam);
    } else if (g.type === 'hammer') {
      this.player.gadgetCount--;
      this.performPlayerMelee(true);
    } else if (g.type === 'impact_grenade') {
      this.player.gadgetCount--;
      this.audio.playMeleeSwing();
      this.throwables.throwGrenade('impact', origin, dir, this.config.playerTeam, this.config.playerName, true);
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
      this.config.playerTeam,
      this.config.playerName,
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
      team: this.config.playerTeam,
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
      this.config.playerTeam,
      this.player.ads,
      this.player.crouched,
      this.bots,
      this.builtMap.staticMeshes,
      (bot, dmg, pt, shotDir, hs, wb) =>
        this.damageEnemyEntity(bot, dmg, pt, shotDir, hs, wb, weapon.name)
    );

    if (this.net.isOnline() && outcome.endPoint) {
      this.net.send({
        type: 'shot',
        peerId: this.net.myPeerId,
        from: [muzzle.x, muzzle.y, muzzle.z],
        to: [outcome.endPoint.x, outcome.endPoint.y, outcome.endPoint.z],
        category: weapon.category,
        suppressed: Boolean(weapon.suppressed)
      });
    }

    if (outcome.hitBot) {
      this.hud.showHitmarker(outcome.headshot, outcome.killed);
      this.audio.playHitmarker(outcome.headshot, outcome.killed);
    }

    this.ai.notifySound(origin, weapon.suppressed ? 10 : 30, this.bots, this.config.playerTeam);
  }

  private damageEnemyEntity(
    bot: BotEntity,
    dmg: number,
    pt: THREE.Vector3,
    dir: THREE.Vector3,
    hs: boolean,
    wb: boolean,
    weaponName: string
  ): boolean {
    if (bot.isRemotePlayer && this.net.isOnline()) {
      const origin = this.renderer.camera.position;
      this.net.send({
        type: 'hit',
        targetPeerId: bot.id,
        attackerPeerId: this.net.myPeerId,
        attackerName: this.config.playerName || 'VOUS',
        attackerTeam: this.config.playerTeam,
        damage: dmg,
        headshot: hs,
        wallbang: wb,
        weapon: weaponName,
        src: [origin.x, origin.y, origin.z]
      });
      return bot.hp - dmg <= 0;
    }

    return this.handleBotDamage(
      bot,
      dmg,
      pt,
      dir,
      hs,
      wb,
      'player',
      this.config.playerName || 'VOUS',
      this.config.playerTeam,
      weaponName
    );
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
      victim.kill(this.config.mode !== 'bomb');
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
        this.config,
        this.builtMap.ctfFlags
      );
      return true;
    }
    return false;
  }

  private handlePlayerHit(
    damage: number,
    sourcePos: THREE.Vector3,
    attackerId: string,
    attackerName: string,
    attackerTeam: Team,
    weaponName: string,
    headshot: boolean
  ): void {
    if (!this.player.alive) return;
    const playerPos = this.physics.getPlayerFeetPosition();
    this.hud.showDamageDirection(sourcePos, playerPos, this.player.yaw);
    const died = this.player.takeDamage(damage);

    if (died) {
      this.drone.exit();
      this.gameMode.recordKill(
        attackerId,
        attackerName,
        attackerTeam,
        'player',
        this.config.playerName || 'VOUS',
        this.config.playerTeam,
        weaponName,
        headshot,
        false,
        this.config,
        this.builtMap.ctfFlags
      );

      // In Bomb mode (1 life/round), switch cleanly to Spectator Cam instead of respawn timer!
      if (this.config.mode !== 'bomb') {
        this.exitLock();
        this.hud.showRespawnOverlay(
          attackerName,
          weaponName,
          headshot,
          this.config.operatorId,
          (opId) => {
            this.config.operatorId = opId;
            this.saveConfig();
          }
        );
      } else {
        this.hud.showBanner('ÉLIMINÉ', 'CAMÉRA SPECTATEUR — EN ATTENTE DE LA MANCHE SUIVANTE');
      }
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
    for (const b of this.bots) {
      if (!b.alive || b.team === ownerTeam) continue;
      const dist = b.getEyePosition().distanceTo(center);
      if (dist <= radius) {
        const dmg = Math.round(maxDmg * (1 - (dist / radius) * 0.72));
        const dir = b.position.clone().sub(center).normalize();
        const killed = isPlayer
          ? this.damageEnemyEntity(b, dmg, b.getEyePosition(), dir, false, false, weaponLabel)
          : this.handleBotDamage(b, dmg, b.getEyePosition(), dir, false, false, 'bot_exp', ownerName, ownerTeam, weaponLabel);
        if (isPlayer) {
          this.hud.showHitmarker(false, killed);
          this.audio.playHitmarker(false, killed);
        }
      }
    }

    if (this.player.alive) {
      const pDist = this.physics.getPlayerEyePosition().distanceTo(center);
      if (pDist <= radius) {
        const splash = Math.round(maxDmg * (isPlayer ? 0.55 : 0.85) * (1 - (pDist / radius) * 0.7));
        this.handlePlayerHit(splash, center, isPlayer ? 'player' : 'opfor_exp', ownerName, ownerTeam, weaponLabel, false);
      }
    }
  }

  private handleFlashbang(center: THREE.Vector3, radius: number): void {
    for (const b of this.bots) {
      if (!b.alive) continue;
      const d = b.getEyePosition().distanceTo(center);
      if (d <= radius) {
        const hit = this.physics.castStaticRay(center, b.getEyePosition().sub(center).normalize(), d - 0.3);
        if (!hit) b.flashBlindTimer = 3.8 * (1 - d / (radius * 1.4));
      }
    }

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

  private animateRain(dt: number): void {
    if (!this.builtMap?.rainLines) return;
    const attr = this.builtMap.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const fall = dt * 21.0;
    for (let i = 0; i < attr.count; i += 2) {
      let y0 = attr.getY(i) - fall;
      let y1 = attr.getY(i + 1) - fall;
      if (y0 < 0) {
        y0 += 20;
        y1 += 20;
      }
      attr.setY(i, y0);
      attr.setY(i + 1, y1);
    }
    attr.needsUpdate = true;
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTime) / 1000));
    this.lastTime = nowMs;
    this.fpsSmooth = THREE.MathUtils.lerp(this.fpsSmooth, 1 / dt, 0.08);

    this.animateRain(dt);

    if (this.state === 'menu') {
      this.flybyAngle += dt * 0.13;
      const r = this.builtMap?.flybyRadius ?? 28;
      const h = this.builtMap?.flybyHeight ?? 10;
      this.renderer.camera.position.set(
        Math.cos(this.flybyAngle) * r,
        h + Math.sin(this.flybyAngle * 1.7) * 2.2,
        Math.sin(this.flybyAngle) * r
      );
      this.renderer.camera.lookAt(0, 2.6, 0);
      this.renderer.setPostEffects({ time: nowMs * 0.001, chromatic: 0, thermal: 0, drone: 0 });
      this.renderer.render();
      return;
    }

    if (this.state === 'playing') {
      this.physics.step(dt, this.renderer.scene);

      let spectatingName: string | null = null;

      if (!this.player.alive) {
        if (this.config.mode === 'bomb') {
          // Live Spectator Camera on living teammates!
          const allies = this.bots.filter((b) => b.alive && b.team === this.config.playerTeam);
          if (allies.length > 0) {
            const target = allies[this.spectatingBotIndex % allies.length];
            spectatingName = target.name;
            const behind = new THREE.Vector3(Math.sin(target.yaw), 0.7, Math.cos(target.yaw)).multiplyScalar(2.6);
            this.renderer.camera.position.copy(target.position).add(behind).add(new THREE.Vector3(0, 1.3, 0));
            this.renderer.camera.lookAt(target.getEyePosition());
          }
        } else {
          this.player.respawnTimer -= dt;
          if (this.player.respawnTimer <= 0) {
            const sp = this.getSafeSpawnForTeam(this.config.playerTeam);
            this.player.spawnAt(sp, this.config.playerTeam === 'bravo' ? Math.PI : 0);
            this.gameMode.markAlive('player', true, this.config.operatorId);
            this.hud.hideRespawnOverlay();
            this.requestLock();
          }
        }
      } else {
        if (this.player.mouseDownLeft && this.pointerLocked && !this.drone.active) {
          this.handlePlayerShoot();
        }
      }

      this.player.update(dt, this.builtMap.rappelAnchors, this.drone.active);
      if (this.drone.active) {
        const mv = this.player.getMovementInput();
        this.drone.update(dt, mv.forward, mv.right, this.renderer.camera);
      }

      const playerFeet = this.physics.getPlayerFeetPosition();
      const playerEye = this.physics.getPlayerEyePosition(this.player.crouchBlend);

      this.ai.update(
        dt,
        this.bots,
        this.config.mode,
        this.gameMode.bombPhase,
        this.gameMode.plantedSite,
        this.config.difficulty,
        this.builtMap.domZones,
        this.builtMap.bombSites,
        this.builtMap.ctfFlags,
        this.pings,
        playerFeet,
        playerEye,
        this.player.alive,
        this.config.playerTeam
      );

      for (const b of this.bots) this.gameMode.markAlive(b.id, b.alive);

      this.throwables.update(dt);
      this.vfx.update(dt);

      const holdingF = this.player.keys.has('KeyF');
      const { playerZone, bombActionPrompt, playerCarryingFlag } = this.gameMode.update(
        dt,
        this.config,
        this.builtMap.domZones,
        this.builtMap.bombSites,
        this.builtMap.ctfFlags,
        playerFeet,
        this.player.alive,
        holdingF,
        this.bots
      );

      // Online P2P state broadcast (25 Hz)
      if (this.net.isOnline()) {
        this.netSendAccum += dt;
        if (this.netSendAccum >= 0.04) {
          this.netSendAccum = 0;
          this.net.send({
            type: 'player_state',
            peerId: this.net.myPeerId,
            pos: [playerFeet.x, playerFeet.y, playerFeet.z],
            yaw: this.player.yaw,
            crouched: this.player.crouched,
            alive: this.player.alive,
            hp: this.player.hp,
            carryingFlag: playerCarryingFlag
          });
        }
        if (this.net.role === 'host') {
          this.netModeSyncAccum += dt;
          if (this.netModeSyncAccum >= 0.5) {
            this.netModeSyncAccum = 0;
            this.net.send({
              type: 'mode_sync',
              scores: { ...this.gameMode.scores },
              timeRemaining: this.gameMode.timeRemaining
            });
          }
        }
      }

      const nowSec = nowMs / 1000;
      this.pings = this.pings.filter((p) => p.expiresAt > nowSec);
      this.audio.updateListener(this.renderer.camera);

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

      const canReinforceWall =
        this.config.mode === 'bomb' &&
        this.config.playerTeam === 'bravo' &&
        this.reinforcementsLeft > 0 &&
        this.player.alive &&
        Boolean(this.destruction.findNearestReinforceableWall(playerFeet));

      this.hud.update({
        dt,
        config: this.config,
        player: this.player,
        flashlightOn: this.viewmodel.flashlightOn,
        droneActive: this.drone.active,
        scores: this.gameMode.scores,
        timeRemaining: this.gameMode.timeRemaining,
        bombPhase: this.gameMode.bombPhase,
        bombRoundNumber: this.gameMode.bombRoundNumber,
        plantedSite: this.gameMode.plantedSite,
        plantProgress: this.gameMode.plantProgress,
        bombActionPrompt,
        reinforcementsLeft: this.reinforcementsLeft,
        canReinforceWall,
        playerCarryingFlag,
        spectatingName,
        stats: this.gameMode.stats,
        killFeed: this.gameMode.killFeed,
        domZones: this.builtMap.domZones,
        bombSites: this.builtMap.bombSites,
        ctfFlags: this.builtMap.ctfFlags,
        radarRects: this.builtMap.radarRects,
        playerZone,
        bots: this.bots,
        pings: this.pings,
        camera: this.renderer.camera,
        fpsValue: this.fpsSmooth,
        onlinePingMs: this.net.pingMs,
        isOnline: this.net.isOnline()
      });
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
