import './styles/main.css';
import './styles/hub.css';
import './styles/mobile.css';
import * as THREE from 'three';
import {
  CustomLoadout,
  GameConfig,
  GameMode,
  InputMode,
  LobbyPlayer,
  MapId,
  PingMarker,
  PlayerProfile,
  Team,
  TouchControlsMode,
  WeaponCategory,
  WeaponSpec
} from './types';
import { GUN_GAME_LADDER, OPERATORS, getWeaponById } from './config/operators';
import {
  loadCustomLoadouts,
  loadPlayerProfile,
  saveCustomLoadouts,
  savePlayerProfile
} from './config/loadouts';
import { MaterialLibrary } from './engine/MaterialLibrary';
import { disposeHierarchy } from './engine/GraphicsUtils';
import { ModelAssetLoader, OptionalModels } from './engine/ModelAssetLoader';
import { GameRenderer } from './engine/Renderer';
import { PhysicsWorld } from './engine/PhysicsWorld';
import { AudioEngine } from './audio/AudioEngine';
import { VFXSystem } from './effects/VFXSystem';
import { NavGraph } from './map/NavGraph';
import { DestructionSystem } from './destruction/DestructionSystem';
import { MapBuilder, BuiltMap, MAPS } from './map/MapBuilder';
import { WeaponViewmodel, buildDetailedWeaponMesh } from './weapons/WeaponViewmodel';
import { Ballistics } from './weapons/Ballistics';
import { ThrowablesSystem } from './weapons/Throwables';
import { PlayerController } from './entities/PlayerController';
import { DroneController } from './entities/DroneController';
import { BotEntity } from './entities/BotEntity';
import { TacticalAI } from './ai/TacticalAI';
import { GameModeManager } from './gameplay/GameModeManager';
import { NetworkManager } from './net/NetworkManager';
import { HUD } from './ui/HUD';
import { HubTab, MenuUI } from './ui/MenuUI';
import { GamepadManager } from './input/GamepadManager';
import { TouchControls } from './input/TouchControls';

type AppState = 'menu' | 'playing' | 'paused' | 'ended';

const CONFIG_KEY = 'breach_zero_cfg_v5';

const ALLOWED_MODES: GameMode[] = ['tdm', 'domination', 'gungame'];
const ALLOWED_MAPS: MapId[] = ['horizon_outpost', 'alpine_chalet', 'metro_labs', 'port_kraken'];

const DEFAULT_CONFIG: GameConfig = {
  mode: 'tdm',
  mapId: 'horizon_outpost',
  operatorId: 'viper',
  activeLoadoutId: 'class_1',
  playerName: 'ALPHA-1',
  playerTeam: 'alpha',
  difficulty: 1,
  botsPerTeam: TouchControls.isTouchCapable() ? 4 : 5,
  scoreLimitTdm: 35,
  scoreLimitDom: 200,
  scoreLimitCtf: 3,
  scoreLimitHardpoint: 150,
  roundsToWinBomb: 3,
  sensitivity: 1.0,
  adsSensitivity: 0.6,
  fov: 84,
  volume: 0.8,
  quality: TouchControls.isTouchCapable() ? 1 : 2,
  ambientOcclusion: !TouchControls.isTouchCapable(),
  reducedMotion:
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  invertY: false,
  holdAds: true,
  showFps: true,
  azerty: true,
  crosshairColor: '#ffffff',
  controllerSensitivity: 1.0,
  controllerDeadzone: 0.13,
  controllerVibration: true,
  aimAssist: true,
  touchMode: 'auto',
  touchSensitivity: 1.0,
  gyroAim: false
};

const ALPHA_CALLSIGNS = ['NOMAD', 'FROST', 'GHOST', 'WARDEN', 'ROOK', 'MAVERICK', 'ZERO'];
const BRAVO_CALLSIGNS = ['KRAKEN', 'PHANTOM', 'REAPER', 'VIPER-X', 'JACKAL', 'KAID', 'MOZZIE'];

class BreachZeroApp {
  public state: AppState = 'menu';
  public config: GameConfig;
  public loadouts: CustomLoadout[];
  public profile: PlayerProfile;

  private mats = new MaterialLibrary();
  private modelLoader = new ModelAssetLoader();
  private optionalModels: OptionalModels = {
    operatorCore: null,
    weaponAk12: null,
    weaponR4c: null,
    pineTree: null,
    boulderRock: null,
    vehicleBearcat: null,
    tacticalCrate: null
  };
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
  private gamepad!: GamepadManager;
  private touch!: TouchControls;
  private inputMode: InputMode = TouchControls.isTouchCapable() ? 'touch' : 'kbm';
  private touchFiring = false;
  private touchHoldingInteract = false;
  private touchScoreboardOpen = false;
  private gamepadAdsWasHeld = false;
  private gamepadFiringWasHeld = false;
  private gamepadScoreboardWasHeld = false;

  private bots: BotEntity[] = [];
  private pings: PingMarker[] = [];
  private nextPingId = 1;
  private pointerLocked = false;
  private lastTime = performance.now();
  private fpsSmooth = 60;
  private flybyAngle = 0.6;
  private lastQuality = 2;

  // Live 3D Armory preview state (supports Mouse drag + Touch drag + Pinch zoom + DualShock stick!)
  private armoryActive = false;
  private armoryRotY = 0.58;
  private armoryPitch = 0.08;
  private armoryZoom = 1.62;
  private armoryDragging = false;
  private armoryLastX = 0;
  private armoryLastY = 0;
  private armoryPinchDist = 0;

  // Match & Bomb state
  private reinforcementsLeft = 2;
  private spectatingBotIndex = 0;
  private matchXpAccum = 0;

  // Online sync accumulators
  private netSendAccum = 0;
  private netModeSyncAccum = 0;
  private netBotSyncAccum = 0;
  private onlineFillBots = true;

  constructor() {
    this.config = this.loadConfig();
    this.loadouts = loadCustomLoadouts();
    this.profile = loadPlayerProfile();
    this.lastQuality = this.config.quality;
  }

  private loadConfig(): GameConfig {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (raw) {
        const parsed = { ...DEFAULT_CONFIG, ...JSON.parse(raw) } as GameConfig;
        if (!ALLOWED_MODES.includes(parsed.mode)) parsed.mode = 'tdm';
        if (!ALLOWED_MAPS.includes(parsed.mapId)) parsed.mapId = 'horizon_outpost';
        parsed.operatorId = 'viper';
        return parsed;
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_CONFIG };
  }

  private shouldShowTouchControls(): boolean {
    if (this.config.touchMode === 'on') return true;
    if (this.config.touchMode === 'off') return false;
    return TouchControls.isTouchCapable() && this.inputMode !== 'gamepad';
  }

  private syncTouchControlsVisibility(): void {
    const active = this.state === 'playing' && this.shouldShowTouchControls();
    this.touch?.setVisible(active);
    this.touch?.setSensitivity(this.config.touchSensitivity);
    document.body.classList.toggle('touch-active', active);
  }

  private updateRotateHint(): void {
    const banner = document.getElementById('rotate-banner');
    if (!banner) return;
    const dismissed = sessionStorage.getItem('bz_rotate_dismissed') === '1';
    const isPortraitPhone =
      TouchControls.isTouchCapable() && window.innerHeight > window.innerWidth && window.innerWidth < 720;
    banner.classList.toggle('hidden', dismissed || !isPortraitPhone);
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
    this.renderer?.setComfortOptions({
      ambientOcclusion: this.config.ambientOcclusion,
      reducedMotion: this.config.reducedMotion
    });
    if (this.vfx) {
      this.vfx.reducedMotion = this.config.reducedMotion;
    }
    this.syncTouchControlsVisibility();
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

  private getActiveLoadout(): CustomLoadout {
    return this.loadouts.find((l) => l.id === this.config.activeLoadoutId) || this.loadouts[0];
  }

  private updateArmoryWeaponPreview(spec: WeaponSpec): void {
    if (!this.renderer?.armoryWeaponAnchor) return;
    while (this.renderer.armoryWeaponAnchor.children.length > 0) {
      const child = this.renderer.armoryWeaponAnchor.children[0];
      disposeHierarchy(child);
      this.renderer.armoryWeaponAnchor.remove(child);
    }
    const glbWeapon =
      spec.id === 'ak12'
        ? this.optionalModels.weaponAk12
        : spec.id === 'r4c'
        ? this.optionalModels.weaponR4c
        : null;
    if (glbWeapon) {
      const custom = glbWeapon.clone(true);
      custom.scale.setScalar(spec.id === 'r4c' ? 1.24 : 1.12);
      custom.rotation.y = Math.PI * 0.5;
      custom.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(custom);
      const center = box.getCenter(new THREE.Vector3());
      custom.position.set(-center.x, -center.y + 0.03, -center.z);
      this.renderer.armoryWeaponAnchor.add(custom);
      return;
    }
    const { root, laserBeam, studioScale } = buildDetailedWeaponMesh(spec, this.mats, false);
    // Keep laser dot subtle in Armory showcase & exclude the 8m combat beam from bounding box centering!
    if (laserBeam) {
      laserBeam.visible = false;
    }
    root.scale.setScalar(studioScale);
    root.rotation.y = Math.PI * 0.5;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
        box.expandByObject(obj);
      }
    });
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -center.y + 0.03, -center.z);
    this.renderer.armoryWeaponAnchor.add(root);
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
      onRemoteBotsSync: (msg) => {
        if (this.net.role !== 'client' || this.state !== 'playing') return;
        for (const sb of msg.bots) {
          let bot = this.bots.find((b) => b.id === sb.id);
          if (!bot) {
            bot = new BotEntity(sb.id, sb.name, sb.team, sb.operatorId, this.mats, this.renderer.scene, true);
            bot.spawnAt(new THREE.Vector3(sb.pos[0], sb.pos[1], sb.pos[2]));
            this.bots.push(bot);
            this.gameMode.markAlive(bot.id, sb.alive, sb.operatorId);
          }
          bot.netTargetPos.set(sb.pos[0], sb.pos[1], sb.pos[2]);
          bot.netTargetYaw = sb.yaw;
          bot.crouched = sb.crouched;
          bot.hp = sb.hp;
          if (sb.alive && !bot.alive) bot.spawnAt(bot.netTargetPos);
          else if (!sb.alive && bot.alive) bot.kill(false);
        }
      },
      onRemoteShot: (msg) => {
        const from = new THREE.Vector3(...msg.from);
        const to = new THREE.Vector3(...msg.to);
        if (!msg.suppressed && Math.random() < 0.35) {
          this.vfx.spawnTracer(from, to, 0xffd166, true);
        }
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
        this.menu?.appendLobbyChat(from, team, text);
      }
    });

    this.menu = new MenuUI(this.config, this.loadouts, this.profile, {
      onDeploy: () => {
        if (this.net.role === 'host' && this.net.isOnline()) {
          this.net.broadcastStartMatch();
          this.startNewMatch(true, false, this.net.players);
        } else {
          if (this.net.role !== 'offline' && !this.net.isOnline()) {
            this.net.disconnect();
          }
          this.startNewMatch(true);
        }
      },
      onResume: () => this.resumeGame(),
      onRestart: () => this.startNewMatch(true),
      onQuitToMenu: () => this.returnToMenu(),
      onConfigChanged: () => this.saveConfig(),
      onMapChanged: (mapId) => this.previewMapInMenu(mapId),
      onLoadoutsChanged: () => saveCustomLoadouts(this.loadouts),
      onTabChanged: (tab) => {
        this.armoryActive = tab === 'armory';
        if (this.renderer) {
          this.renderer.setArmoryStudioMode(this.armoryActive, this.config.mapId);
        }
      },
      onArmoryPreviewWeapon: (spec) => this.updateArmoryWeaponPreview(spec),
      onHostOnline: (name, fillBots) => {
        this.onlineFillBots = fillBots;
        this.net.hostRoom(
          name,
          this.getActiveLoadout().operatorId,
          this.config.playerTeam,
          this.config.mapId,
          this.config.mode,
          fillBots
        );
      },
      onJoinOnline: (code, name) => {
        this.net.joinRoom(code, name, this.getActiveLoadout().operatorId, this.config.playerTeam);
      },
      onLeaveOnline: () => {
        this.net.disconnect();
        this.menu.updateLobbyPlayers([]);
      },
      onSwitchOnlineTeam: (team) => {
        this.net.requestSwitchTeam(team);
      },
      onSendLobbyChat: (text) => {
        if (this.net.isOnline()) {
          this.net.sendChat(this.config.playerName || 'ALPHA-1', this.config.playerTeam, text);
        } else {
          this.menu.appendLobbyChat(this.config.playerName || 'ALPHA-1', this.config.playerTeam, text);
        }
      },
      onStartOnlineMatch: () => {
        this.net.broadcastStartMatch();
        this.startNewMatch(true, false, this.net.players);
      },
      onResetProfile: () => {
        this.profile = {
          xp: 0,
          kills: 0,
          deaths: 0,
          headshots: 0,
          wallbangs: 0,
          wins: 0,
          matches: 0,
          captures: 0,
          cellsDestroyed: 0
        };
        savePlayerProfile(this.profile);
        this.menu.refreshProfile(this.profile);
      },
      onGyroToggle: (enabled) => {
        this.touch?.setGyroEnabled(enabled).then((ok) => {
          if (enabled && !ok) {
            this.config.gyroAim = false;
            this.menu.showToast('Gyroscope non autorisé ou indisponible sur cet appareil');
          } else if (enabled && ok) {
            this.menu.showToast('Visée Gyroscope activée');
          }
        });
      }
    });

    // Native PlayStation DualShock 4 / DualSense / Standard Gamepad API
    this.gamepad = new GamepadManager((info) => {
      this.menu.setControllerInfo(info);
      if (info.connected) {
        this.inputMode = 'gamepad';
        this.menu.showToast(`Manette connectée : ${info.label}`);
        this.menu.showLockPrompt(false);
        this.gamepad.rumble(0.25, 0.35, 110, this.config.controllerVibration);
      } else if (this.inputMode === 'gamepad') {
        this.inputMode = TouchControls.isTouchCapable() ? 'touch' : 'kbm';
        this.menu.showToast('Manette déconnectée');
      }
      this.syncTouchControlsVisibility();
    });
    this.menu.setControllerInfo(this.gamepad.getConnectionInfo());

    // Pro Mobile Multi-Touch FPS + Gyroscope Controller
    this.touch = new TouchControls({
      onTouchActivity: () => {
        this.audio.unlock();
        if (this.inputMode !== 'touch') {
          this.inputMode = 'touch';
          this.menu.showLockPrompt(false);
        }
      },
      onLookDelta: (dx, dy) => {
        if (this.state !== 'playing') return;
        if (this.drone.active) {
          this.drone.onMouseMove(dx, dy, this.config.sensitivity * this.config.touchSensitivity, this.config.invertY);
        } else {
          const friction = this.player.applyAimAssist(
            0.016,
            this.bots,
            this.config.playerTeam,
            this.config.mode === 'gungame',
            true
          );
          this.player.onMouseMove(dx * friction, dy * friction);
        }
      },
      onFireChange: (firing) => {
        this.touchFiring = firing;
        if (!firing) this.player.onLeftMouseUp();
      },
      onAdsToggle: () => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active) {
          this.player.ads = !this.player.ads;
        }
      },
      onJump: () => {
        if (this.state !== 'playing') return;
        if (this.drone.active) this.drone.jump();
        else if (!this.player.alive && this.config.mode === 'bomb') this.spectatingBotIndex++;
        else this.player.queueJump();
      },
      onCrouch: () => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active) {
          this.player.toggleCrouchOrSlide();
        }
      },
      onReload: () => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active) {
          this.player.startReload();
        }
      },
      onMelee: () => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active) {
          this.performPlayerMelee(false);
        }
      },
      onSwapWeapon: () => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active && this.config.mode !== 'gungame') {
          this.player.switchWeapon(this.player.activeSlot === 'primary' ? 'secondary' : 'primary');
        }
      },
      onGadget: () => this.useOperatorGadget(),
      onGrenade: () => this.throwPlayerGrenade(),
      onLean: (dir) => {
        if (this.state === 'playing' && this.player.alive && !this.drone.active) {
          this.player.toggleLean(dir);
        }
      },
      onDrone: () => this.toggleDrone(),
      onDroneSonar: () => this.triggerDroneSonar(),
      onPing: () => this.placeTacticalPing(),
      onFlashlight: () => {
        this.viewmodel.toggleFlashlight();
        this.audio.playReload();
      },
      onInteractTap: () => this.tryContextInteract(),
      onInteractHoldChange: (holding) => {
        this.touchHoldingInteract = holding;
      },
      onPause: () => this.togglePause(),
      onScoreboardToggle: () => {
        this.touchScoreboardOpen = !this.touchScoreboardOpen;
        const m = MAPS.find((x) => x.id === this.config.mapId);
        this.hud.setScoreboardVisible(
          this.touchScoreboardOpen,
          m?.name ?? 'CARTE',
          this.config.mode.toUpperCase(),
          this.gameMode.scores.alpha,
          this.gameMode.scores.bravo,
          this.gameMode.stats
        );
      },
      onFullscreenToggle: () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    });
    if (this.config.gyroAim) {
      this.touch.setGyroEnabled(true);
    }
    this.updateRotateHint();
    window.addEventListener('resize', () => this.updateRotateHint());
    window.addEventListener('orientationchange', () => this.updateRotateHint());

    this.menu.setLoadingProgress(10, 'INITIALISATION MOTEUR V5.3.0 CORE EDITION...');
    const viewport = document.getElementById('viewport')!;
    this.renderer = new GameRenderer(viewport, this.config.fov, this.config.quality);
    this.renderer.setComfortOptions({
      ambientOcclusion: this.config.ambientOcclusion,
      reducedMotion: this.config.reducedMotion
    });
    this.audio.setVolume(this.config.volume);

    this.menu.setLoadingProgress(22, 'CHARGEMENT PHYSIQUE RAPIER3D WASM...');
    await this.physics.init();

    this.menu.setLoadingProgress(35, 'CHARGEMENT 21 PACKS PBR WEBP CC0...');
    await this.mats.init(this.renderer.renderer.capabilities.getMaxAnisotropy(), (p) => {
      this.menu.setLoadingProgress(35 + p * 45, 'CHARGEMENT TEXTURES PBR WEBP (63 CARTES)...');
    });

    this.menu.setLoadingProgress(83, 'CHARGEMENT 3 ENVIRONNEMENTS HDRI...');
    await this.renderer.loadEnvironmentHDRIs();

    // Optional Blender GLB models (silently skipped when absent -> 100% offline-safe)
    this.optionalModels = await this.modelLoader.loadOptionalModels();

    this.menu.setLoadingProgress(92, 'CONSTRUCTION DES 4 CARTES MULTI-ÉTAGES...');
    this.vfx = new VFXSystem(this.renderer.scene, this.mats, this.physics);
    this.vfx.reducedMotion = this.config.reducedMotion;
    this.destruction = new DestructionSystem(
      this.renderer.scene,
      this.mats,
      this.physics,
      this.vfx,
      this.audio,
      this.nav,
      this.renderer.isMobile
    );
    this.destruction.onNetEvent = (evt) => {
      if (this.net.isOnline()) this.net.send({ type: 'destruction', evt });
    };
    this.destruction.onCellsBroken = (cnt) => {
      if (this.state === 'playing') {
        this.profile.cellsDestroyed += cnt;
      }
    };

    this.mapBuilder = new MapBuilder(
      this.renderer.scene,
      this.mats,
      this.physics,
      this.destruction,
      this.nav,
      this.optionalModels
    );

    this.viewmodel = new WeaponViewmodel(this.renderer.camera, this.mats);
    this.viewmodel.setOptionalModels(this.optionalModels);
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
      onMatchEnd: (winner, scoreA, scoreB, customLabel) =>
        this.handleMatchEnd(winner, scoreA, scoreB, customLabel),
      onBombPrepEnd: () => {
        if (this.drone.active) this.toggleDrone();
      },
      onBombNextRound: () => {
        this.startNewMatch(this.pointerLocked, true, this.net.isOnline() ? this.net.players : undefined);
      },
      onGunGamePlayerUpgrade: (weaponId) => {
        this.player.equipDirectWeapon(getWeaponById(weaponId));
      }
    });

    this.previewMapInMenu(this.config.mapId);
    this.menu.emitArmoryWeaponPreview();
    this.bindInputEvents();

    // Automated verification / debug hook
    (window as unknown as Record<string, unknown>).__BREACH_ZERO__ = {
      app: this,
      openTab: (tab: HubTab) => this.menu.openTab(tab),
      previewMap: (mapId: MapId) => {
        this.config.mapId = mapId;
        this.previewMapInMenu(mapId);
      },
      selectLoadout: (idx: number) => {
        const ld = this.loadouts[idx];
        if (ld) {
          this.config.activeLoadoutId = ld.id;
          this.config.operatorId = ld.operatorId;
          this.menu.renderArmoryUI();
          this.menu.renderPlayLoadouts();
        }
      },
      startMatch: (mode?: GameMode, mapId?: MapId, team?: Team) => {
        if (mode) this.config.mode = mode;
        if (mapId) this.config.mapId = mapId;
        if (team) this.config.playerTeam = team;
        this.startNewMatch(false);
      },
      fireOnce: () => this.handlePlayerShoot(),
      setTouchMode: (mode: TouchControlsMode) => {
        this.config.touchMode = mode;
        this.inputMode = mode === 'on' ? 'touch' : 'kbm';
        this.syncTouchControlsVisibility();
      },
      simulateGamepadBadge: (label: string) => {
        this.inputMode = 'gamepad';
        this.menu.setControllerInfo({ connected: true, name: label, profile: 'playstation', label });
        this.menu.showToast(`Manette connectée : ${label}`);
      },
      inspectWeapon: () => this.viewmodel.triggerInspect(),
      setArmoryPose: (rotY: number, pitch = 0.08, zoom = 1.62) => {
        this.armoryRotY = rotY;
        this.armoryPitch = pitch;
        this.armoryZoom = zoom;
      },
      getState: () => ({
        state: this.state,
        activeTab: this.menu.activeTab,
        mapId: this.config.mapId,
        mode: this.config.mode,
        inputMode: this.inputMode,
        touchVisible: this.touch.visible,
        bombPhase: this.gameMode.bombPhase,
        hardpoint: this.gameMode.activeHardpoint?.name ?? null,
        gunGameTier: this.gameMode.playerGunGameTier,
        weaponName: this.player.getCurrentWeapon().name,
        fps: Math.round(this.fpsSmooth),
        renderStats: this.renderer.getRenderStats(),
        gpu: this.renderer.gpuName,
        playerHp: this.player.hp,
        operatorsCount: OPERATORS.length,
        mapsCount: MAPS.length,
        softWallCellsIntact: this.destruction.softWalls.reduce(
          (acc, w) => acc + w.cells.filter((c) => !c.broken).length,
          0
        ),
        botsCount: this.bots.length,
        scores: { ...this.gameMode.scores }
      })
    };

    this.menu.setLoadingProgress(100, 'BREACH // ZERO V5.3.0 · PRÊT AU DÉPLOIEMENT');
    this.menu.hideLoading(this.renderer.gpuName);
    this.menu.showMainMenu(true);

    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private previewMapInMenu(mapId: MapId): void {
    this.physics.resetWorld();
    this.renderer.applyMapAtmosphere(mapId);
    this.builtMap = this.mapBuilder.buildMap(mapId);
    this.renderer.precompileShaders();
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
    this.armoryActive = false;
    this.renderer.camera.clearViewOffset();
    this.renderer.setArmoryStudioMode(false, this.config.mapId);
    if (!preserveBombScores) this.matchXpAccum = 0;

    this.physics.resetWorld();
    this.renderer.applyMapAtmosphere(this.config.mapId);
    this.builtMap = this.mapBuilder.buildMap(this.config.mapId);
    this.drone.setMapFloorLimit(this.builtMap.minFloorY);
    this.renderer.precompileShaders();

    const activeLoadout = this.getActiveLoadout();
    this.config.operatorId = activeLoadout.operatorId;

    const isBombDefense = this.config.mode === 'bomb' && this.config.playerTeam === 'bravo';
    const pSpawn = isBombDefense
      ? this.builtMap.bombDefenseSpawns[0].clone()
      : this.builtMap.spawns[this.config.playerTeam][0].clone();
    const initYaw = this.config.playerTeam === 'bravo' && !isBombDefense ? Math.PI : 0;
    this.player.spawnAt(pSpawn, initYaw, activeLoadout);

    // In Gun Game, equip first weapon of the 12-weapon ladder!
    if (this.config.mode === 'gungame') {
      this.player.equipDirectWeapon(getWeaponById(GUN_GAME_LADDER[0]));
    }

    let alphaHumans = this.config.playerTeam === 'alpha' ? 1 : 0;
    let bravoHumans = this.config.playerTeam === 'bravo' ? 1 : 0;

    const onlineActive = this.net.isOnline();
    if (onlineActive && onlinePlayers && onlinePlayers.length > 1) {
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

    const perTeam = Math.max(2, this.config.botsPerTeam || 5);
    const shouldFillBots = !onlineActive || this.onlineFillBots;
    if (shouldFillBots && (!onlineActive || this.net.role === 'host')) {
      const alphaBots = Math.max(0, perTeam - alphaHumans);
      const bravoBots = Math.max(0, perTeam - bravoHumans);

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
        if (this.optionalModels.operatorCore) {
          bot.applyCustomModel(this.optionalModels.operatorCore.clone(true));
        }
        bot.spawnAt(this.builtMap.spawns.alpha[(i + alphaHumans) % this.builtMap.spawns.alpha.length]);
        this.bots.push(bot);
      }

      for (let i = 0; i < bravoBots; i++) {
        const op = OPERATORS[(i + 4) % OPERATORS.length];
        const bot = new BotEntity(
          `bravo_${i}`,
          BRAVO_CALLSIGNS[i % BRAVO_CALLSIGNS.length],
          'bravo',
          op.id,
          this.mats,
          this.renderer.scene
        );
        if (this.optionalModels.operatorCore) {
          bot.applyCustomModel(this.optionalModels.operatorCore.clone(true));
        }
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
      this.builtMap.hardpointSpots,
      this.builtMap.bombSites,
      this.builtMap.ctfFlags,
      this.renderer.scene,
      preserveBombScores
    );

    if (this.config.mode === 'bomb' && this.config.playerTeam === 'alpha') {
      this.viewmodel.setVisible(false);
      this.drone.deploy(pSpawn, 0);
    }

    this.state = 'playing';
    this.touchScoreboardOpen = false;
    this.menu.showMainMenu(false);
    this.menu.showPause(false);
    this.menu.hideMatchEnd();
    this.hud.hideRespawnOverlay();
    this.hud.show(true);
    this.syncTouchControlsVisibility();

    // Only request desktop Pointer Lock when playing with Mouse/Keyboard (NEVER block Mobile or DualShock!)
    if (lockPointer && this.inputMode === 'kbm' && !this.shouldShowTouchControls()) {
      this.requestLock();
    } else {
      this.menu.showLockPrompt(false);
    }
  }

  private resetGameplayInputs(): void {
    this.player.resetInputs();
    this.touch.resetInputs();
    this.touchFiring = false;
    this.touchHoldingInteract = false;
    this.touchScoreboardOpen = false;
    this.gamepadAdsWasHeld = false;
    this.gamepadFiringWasHeld = false;
    this.gamepadScoreboardWasHeld = false;
    this.hud.setScoreboardVisible(false, '', '', 0, 0, this.gameMode.stats);
  }

  private togglePause(): void {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.resetGameplayInputs();
      this.exitLock();
      this.touchFiring = false;
      this.touchHoldingInteract = false;
      this.touch.setVisible(false);
      document.body.classList.remove('touch-active');
      this.menu.showLockPrompt(false);
      this.menu.showPause(true);
    } else if (this.state === 'paused') {
      this.resumeGame();
    }
  }

  private resumeGame(): void {
    this.state = 'playing';
    this.menu.showPause(false);
    this.syncTouchControlsVisibility();
    if (this.inputMode === 'kbm' && !this.shouldShowTouchControls()) {
      this.requestLock();
    } else {
      this.menu.showLockPrompt(false);
    }
  }

  private returnToMenu(): void {
    this.state = 'menu';
    this.resetGameplayInputs();
    this.exitLock();
    this.touchFiring = false;
    this.touchHoldingInteract = false;
    this.touch.setVisible(false);
    document.body.classList.remove('touch-active');
    this.viewmodel.setVisible(false);
    this.drone.reset();
    this.hud.show(false);
    this.menu.showPause(false);
    this.menu.hideMatchEnd();
    this.menu.showLockPrompt(false);
    this.armoryActive = this.menu.activeTab === 'armory';
    this.renderer.setArmoryStudioMode(this.armoryActive, this.config.mapId);
    savePlayerProfile(this.profile);
    this.menu.refreshProfile(this.profile);
    this.menu.showMainMenu(true);
  }

  private handleMatchEnd(
    winner: Team | 'draw',
    scoreA: number,
    scoreB: number,
    customLabel?: string
  ): void {
    this.state = 'ended';
    this.exitLock();
    this.touch.setVisible(false);
    document.body.classList.remove('touch-active');
    this.menu.showLockPrompt(false);
    const pStats = this.gameMode.stats.get('player');
    const won = winner === this.config.playerTeam;

    this.profile.matches++;
    if (won) this.profile.wins++;
    this.profile.captures += pStats?.captures ?? 0;
    const bonusXp = won ? 350 : 150;
    this.matchXpAccum += bonusXp;
    this.profile.xp += bonusXp;
    savePlayerProfile(this.profile);
    this.menu.refreshProfile(this.profile);

    this.menu.showMatchEnd(
      won,
      winner === 'draw',
      this.config.mode,
      scoreA,
      scoreB,
      pStats?.kills ?? 0,
      pStats?.deaths ?? 0,
      pStats?.captures ?? 0,
      this.matchXpAccum,
      customLabel
    );
  }

  private getSafeSpawnForTeam(team: Team): THREE.Vector3 {
    const isFfa = this.config.mode === 'gungame';
    const enemies: THREE.Vector3[] = [];
    if ((isFfa || team !== this.config.playerTeam) && this.player.alive) {
      enemies.push(this.physics.getPlayerFeetPosition());
    }
    for (const b of this.bots) {
      if (b.alive && (isFfa || b.team !== team)) enemies.push(b.position);
    }
    return this.gameMode.pickSafeSpawn(team, this.builtMap.spawns, enemies, isFfa);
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

    // Mouse & Touch drag/pinch orbit for the 3D Armory Gunsmith studio!
    window.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement | null;
      const inPanel = target?.closest('.armory-panel, .weapon-specs-card, #hub-topbar');
      if (this.state === 'menu' && this.armoryActive && !inPanel && e.clientY > 52) {
        this.armoryDragging = true;
        this.armoryLastX = e.clientX;
        this.armoryLastY = e.clientY;
      }
    });
    window.addEventListener('mouseup', () => {
      this.armoryDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.armoryDragging && this.state === 'menu' && this.armoryActive) {
        this.armoryRotY += (e.clientX - this.armoryLastX) * 0.012;
        this.armoryPitch = THREE.MathUtils.clamp(this.armoryPitch + (e.clientY - this.armoryLastY) * 0.006, -0.45, 0.55);
        this.armoryLastX = e.clientX;
        this.armoryLastY = e.clientY;
      }
    });
    window.addEventListener('wheel', (e) => {
      if (this.state === 'menu' && this.armoryActive) {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('.armory-panel')) {
          this.armoryZoom = THREE.MathUtils.clamp(this.armoryZoom + e.deltaY * 0.0012, 1.05, 2.35);
        }
      }
    });
    window.addEventListener(
      'touchstart',
      (e) => {
        if (this.state !== 'menu' || !this.armoryActive) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('.armory-panel, .weapon-specs-card, #hub-topbar')) return;
        if (e.touches.length === 1) {
          this.armoryDragging = true;
          this.armoryLastX = e.touches[0].clientX;
          this.armoryLastY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
          this.armoryDragging = false;
          this.armoryPinchDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
        }
      },
      { passive: true }
    );
    window.addEventListener(
      'touchmove',
      (e) => {
        if (this.state !== 'menu' || !this.armoryActive) return;
        if (e.touches.length === 1 && this.armoryDragging) {
          this.armoryRotY += (e.touches[0].clientX - this.armoryLastX) * 0.014;
          this.armoryPitch = THREE.MathUtils.clamp(
            this.armoryPitch + (e.touches[0].clientY - this.armoryLastY) * 0.007,
            -0.45,
            0.55
          );
          this.armoryLastX = e.touches[0].clientX;
          this.armoryLastY = e.touches[0].clientY;
        } else if (e.touches.length === 2 && this.armoryPinchDist > 0) {
          const d = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          this.armoryZoom = THREE.MathUtils.clamp(this.armoryZoom - (d - this.armoryPinchDist) * 0.004, 1.05, 2.35);
          this.armoryPinchDist = d;
        }
      },
      { passive: true }
    );
    window.addEventListener('touchend', () => {
      this.armoryDragging = false;
      this.armoryPinchDist = 0;
    });

    const interruptGameplay = () => {
      if (this.state === 'playing') this.togglePause();
    };
    window.addEventListener('blur', interruptGameplay);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) interruptGameplay();
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.renderer.domElement;
      if (this.state === 'playing') {
        if (!this.pointerLocked && this.player.alive && this.inputMode === 'kbm' && !this.shouldShowTouchControls()) {
          this.resetGameplayInputs();
          this.menu.showLockPrompt(true);
        } else {
          this.menu.showLockPrompt(false);
        }
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || !this.pointerLocked) return;
      if (this.inputMode !== 'kbm') {
        this.inputMode = 'kbm';
        this.syncTouchControlsVisibility();
      }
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
          this.triggerDroneSonar();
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
      if (this.state !== 'playing' || !this.pointerLocked || this.drone.active || this.config.mode === 'gungame') return;
      this.player.switchWeapon(this.player.activeSlot === 'primary' ? 'secondary' : 'primary');
    });

    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing' && this.state !== 'paused') return;

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) this.togglePause();
        return;
      }

      if (this.state !== 'playing') return;
      if (this.inputMode !== 'kbm') {
        this.inputMode = 'kbm';
        this.syncTouchControlsVisibility();
      }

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

      // Quick Tactical Radio Callouts (F1-F4)
      const radioMap: Record<string, string> = {
        F1: 'BRÈCHE EN COURS ! COUVREZ-MOI !',
        F2: 'BESOIN DE RENFORT SUR MA POSITION !',
        F3: 'CONVERGEZ SUR L’OBJECTIF !',
        F4: 'BIEN JOUÉ ESCOUADE !'
      };
      if (radioMap[e.code]) {
        e.preventDefault();
        this.sendQuickRadio(radioMap[e.code]);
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
        this.player.toggleCrouchOrSlide();
      }
      if (e.code === 'KeyR') this.player.startReload();
      if (e.code === 'KeyI') this.viewmodel.triggerInspect();
      if (this.config.mode !== 'gungame') {
        if (e.code === 'Digit1') this.player.switchWeapon('primary');
        if (e.code === 'Digit2') this.player.switchWeapon('secondary');
      }
      if (e.code === 'KeyV') this.performPlayerMelee(false);
      if (e.code === 'KeyG') this.useOperatorGadget();
      if (e.code === 'Digit4') this.throwPlayerGrenade();
      if (e.code === 'KeyX') this.toggleDrone();
      if (e.code === 'KeyL') {
        this.viewmodel.toggleFlashlight();
        this.audio.playReload();
      }
      if (e.code === 'KeyT') this.placeTacticalPing();

      if (e.code === 'KeyF') {
        this.tryContextInteract();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.player.keys.delete(e.code);
      if (e.code === 'Tab') {
        this.hud.setScoreboardVisible(false, '', '', 0, 0, this.gameMode.stats);
      }
    });
  }

  private sendQuickRadio(msg: string): void {
    if (this.net.isOnline()) {
      this.net.sendChat(this.config.playerName || 'ALPHA-1', this.config.playerTeam, msg);
    } else {
      this.hud.addChatMessage(this.config.playerName || 'ALPHA-1', this.config.playerTeam, msg);
    }
    this.audio.playSonarPing();
  }

  private triggerDroneSonar(): void {
    if (!this.drone.active) return;
    this.drone.sonarScan(
      this.bots,
      (cnt) => {
        this.hud.showBanner(
          cnt > 0 ? `${cnt} ENNEMI${cnt > 1 ? 'S' : ''} MARQUÉ${cnt > 1 ? 'S' : ''}` : 'SONAR : SECTEUR LIBRE',
          'CIBLES VISIBLES À TRAVERS LES MURS (8s)'
        );
      },
      this.config.playerTeam,
      this.config.mode === 'gungame'
    );
  }

  private tryContextInteract(): boolean {
    if (!this.player.alive) return false;
    if (this.config.mode === 'bomb' && this.gameMode.bombPhase === 'prep' && this.drone.active) {
      this.gameMode.skipBombPrep();
      return true;
    }
    if (this.config.mode === 'bomb' && this.config.playerTeam === 'bravo' && this.reinforcementsLeft > 0) {
      const wall = this.destruction.findNearestReinforceableWall(this.physics.getPlayerFeetPosition());
      if (wall && this.destruction.reinforceSoftWall(wall.id)) {
        this.reinforcementsLeft--;
        this.hud.showBanner('MUR RENFORCÉ EN ACIER', `${this.reinforcementsLeft} RENFORT(S) RESTANT(S)`);
        this.gamepad.rumble(0.4, 0.5, 160, this.config.controllerVibration);
        return true;
      }
    }
    return this.player.tryToggleRappel(this.builtMap.rappelAnchors);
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
    const isFfa = this.config.mode === 'gungame';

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
    const botRoots = this.bots.filter((b) => b.alive && (isFfa || b.team !== this.config.playerTeam)).map((b) => b.root);
    const hits = ray.intersectObjects([...botRoots, ...this.destruction.raycastTargets], true);

    for (const h of hits) {
      const obj = h.object;
      if (obj.userData?.botId) {
        const bot = this.bots.find((b) => b.id === obj.userData.botId);
        if (bot && bot.alive && (isFfa || bot.team !== this.config.playerTeam)) {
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
    const gType = this.player.activeGadgetType;
    const origin = this.renderer.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();
    const feet = this.physics.getPlayerFeetPosition();
    const isFfa = this.config.mode === 'gungame';

    if (gType === 'breach_launcher') {
      this.player.gadgetCount--;
      this.audio.playGunshot('shotgun', false);
      this.throwables.fireBreachRound(origin, dir, this.config.playerTeam, this.config.playerName, true);
      this.ai.notifySound(origin, 26, this.bots, this.config.playerTeam);
    } else if (gType === 'hammer') {
      this.player.gadgetCount--;
      this.performPlayerMelee(true);
    } else if (gType === 'impact_grenade') {
      this.player.gadgetCount--;
      this.audio.playMeleeSwing();
      this.throwables.throwGrenade('impact', origin, dir, this.config.playerTeam, this.config.playerName, true);
    } else if (gType === 'stim') {
      this.player.gadgetCount--;
      this.player.applyOverheal(45);
      this.hud.showBanner('STIM INJECTÉ', '+45 PV SURCHARGE');
    } else if (gType === 'thermite') {
      const ok = this.throwables.deployThermiteCharge(origin, dir, this.config.playerTeam, this.config.playerName, true);
      if (ok) {
        this.player.gadgetCount--;
        this.hud.showBanner('CHARGE THERMITE POSÉE', 'FUSION DE L’ACIER RENFORCÉ EN COURS !');
      } else {
        this.hud.showBanner('APPROCHEZ-VOUS D’UN MUR', 'PORTÉE THERMITE : 4.5 MÈTRES');
      }
    } else if (gType === 'heartbeat') {
      this.player.gadgetCount--;
      this.audio.playSonarPing();
      const now = performance.now() / 1000;
      let count = 0;
      for (const b of this.bots) {
        if (!b.alive) continue;
        if (!isFfa && b.team === this.config.playerTeam) continue;
        if (b.position.distanceTo(feet) <= 24) {
          b.taggedUntil = now + 7.5;
          count++;
        }
      }
      this.hud.showBanner(
        count > 0 ? `CAPTEUR CARDIAQUE : ${count} CONTACT${count > 1 ? 'S' : ''}` : 'CAPTEUR : AUCUN SIGNAL < 24M',
        'SIGNATURES THERMIQUES MARQUÉES (7.5s)'
      );
    } else if (gType === 'prox_mine') {
      this.player.gadgetCount--;
      this.throwables.deployProximityMine(feet, this.config.playerTeam, this.config.playerName, true);
      this.hud.showBanner('MINE DE PROXIMITÉ ARMÉE', 'DÉTONATION AUTO AU PASSAGE ENNEMI');
    } else if (gType === 'adrenaline') {
      this.player.gadgetCount--;
      this.player.activateAdrenaline();
      this.hud.showBanner('SURCHARGE ADRÉNALINE', '+28% VITESSE · -35% RECUL · +20 PV (8.5s)');
    } else if (gType === 'drone') {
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
      this.player.activeThrowableType,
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
    this.gamepad.rumbleShot(weapon.category, weapon.suppressed, this.config.controllerVibration);

    const origin = this.renderer.camera.position.clone();
    const muzzle = this.viewmodel.getMuzzleWorldPosition();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion).normalize();
    const isFfa = this.config.mode === 'gungame';

    if (weapon.category === 'launcher') {
      const endPoint = this.throwables.fireRocket(
        origin,
        dir,
        weapon.projectileSpeed ?? 38,
        weapon.blastRadius ?? 5.6,
        weapon.damage,
        weapon.destructionPower,
        this.config.playerTeam,
        this.config.playerName || 'VOUS',
        weapon.name,
        true
      );
      this.vfx.addCameraShake(0.32);

      if (this.net.isOnline()) {
        this.net.send({
          type: 'shot',
          peerId: this.net.myPeerId,
          from: [muzzle.x, muzzle.y, muzzle.z],
          to: [endPoint.x, endPoint.y, endPoint.z],
          category: weapon.category,
          suppressed: false
        });
      }

      this.ai.notifySound(origin, 45, this.bots, this.config.playerTeam);
      return;
    }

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
        this.damageEnemyEntity(bot, dmg, pt, shotDir, hs, wb, weapon.name),
      isFfa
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
      this.gamepad.rumbleHit(outcome.killed, this.config.controllerVibration);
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
    victim.triggerHitFlinch();
    victim.alertPos = hitPoint.clone().addScaledVector(dir, -4);
    victim.alertTimer = 5.0;

    if (victim.hp <= 0) {
      victim.kill(this.config.mode !== 'bomb');
      this.vfx.spawnBloodPool(victim.position);
      if (killerId === 'player') {
        this.profile.kills++;
        if (headshot) this.profile.headshots++;
        if (wallbang) this.profile.wallbangs++;
        const gain = 100 + (headshot ? 30 : 0) + (wallbang ? 35 : 0);
        this.profile.xp += gain;
        this.matchXpAccum += gain;
      }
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
        this.builtMap.ctfFlags,
        this.bots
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
    this.gamepad.rumbleDamage(Math.min(1, damage / 45), this.config.controllerVibration);
    const died = this.player.takeDamage(damage);

    if (died) {
      this.drone.exit();
      this.profile.deaths++;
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
        this.builtMap.ctfFlags,
        this.bots
      );

      if (this.config.mode !== 'bomb') {
        this.exitLock();
        this.hud.showRespawnOverlay(
          attackerName,
          weaponName,
          headshot,
          this.config.operatorId,
          (opId) => {
            this.config.operatorId = opId;
            this.getActiveLoadout().operatorId = opId;
            saveCustomLoadouts(this.loadouts);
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
    const isFfa = this.config.mode === 'gungame';
    for (const b of this.bots) {
      if (!b.alive || (!isFfa && b.team === ownerTeam)) continue;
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
      if (pDist <= radius * 2.4) {
        this.gamepad.rumbleExplosion(1 - pDist / (radius * 2.4), this.config.controllerVibration);
      }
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

  private animateWeather(dt: number, nowSec: number): void {
    if (this.builtMap?.rainLines) {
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

    if (this.builtMap?.snowPoints) {
      const attr = this.builtMap.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const fall = dt * 2.2;
      const drift = Math.sin(nowSec * 0.65) * dt * 0.6;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - fall;
        if (y < 0) y += 22;
        attr.setY(i, y);
        attr.setX(i, attr.getX(i) + drift);
      }
      attr.needsUpdate = true;
    }
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTime) / 1000));
    this.lastTime = nowMs;
    const nowSec = nowMs * 0.001;
    this.fpsSmooth = THREE.MathUtils.lerp(this.fpsSmooth, 1 / dt, 0.08);

    this.animateWeather(dt, nowSec);
    this.builtMap?.updateAnimations(nowSec);

    // Poll PlayStation DualShock 4 / DualSense / Standard Gamepad EVERY frame!
    const gp = this.gamepad.poll(dt, this.config, this.state !== 'playing');
    if (gp.hadActivity) {
      this.audio.unlock();
      if (this.inputMode !== 'gamepad') {
        this.inputMode = 'gamepad';
        this.menu.showLockPrompt(false);
        this.syncTouchControlsVisibility();
      }
    }

    if (this.state !== 'playing') {
      if (gp.hadActivity) {
        this.menu.handleGamepadMenu(gp, this.state);
      }
      if (this.state === 'menu') {
        if (this.armoryActive) {
          this.renderer.camera.clearViewOffset();
          if (Math.abs(gp.lookX) > 0.04 || Math.abs(gp.lookY) > 0.04) {
            this.armoryRotY += gp.lookX * dt * 2.5;
            this.armoryPitch = THREE.MathUtils.clamp(this.armoryPitch - gp.lookY * dt * 1.1, -0.45, 0.55);
          } else if (!this.armoryDragging) {
            this.armoryRotY += dt * 0.36;
          }
          this.renderer.armoryWeaponAnchor.rotation.y = this.armoryRotY;
          this.renderer.armoryWeaponAnchor.rotation.x = this.armoryPitch * 0.55;
          this.renderer.armoryWeaponAnchor.position.y = 0.02 * Math.sin(nowSec * 2.0);
          // Responsive studio framing (full rifle + suppressor framed cleanly to the right of left panel!)
          const isNarrow = window.innerWidth < 820;
          const camX = isNarrow ? -0.1 : -0.36;
          const camZ = this.armoryZoom * (isNarrow ? 1.2 : 1.12);
          this.renderer.camera.position.set(camX, 0.2 + this.armoryPitch * 0.25, camZ);
          this.renderer.camera.lookAt(isNarrow ? -0.06 : -0.26, 0.02, 0);
          if (Math.abs(this.renderer.camera.fov - 40) > 0.2) {
            this.renderer.camera.fov = 40;
            this.renderer.camera.updateProjectionMatrix();
          }
        } else {
          if (Math.abs(this.renderer.camera.fov - this.config.fov) > 0.2) {
            this.renderer.camera.fov = this.config.fov;
          }
          // Shift projection vertically so the entire 3D map is framed cleanly ABOVE the bottom menu dock!
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const yShift = Math.round(vh * (vh < 520 ? 0.22 : 0.16));
          this.renderer.camera.setViewOffset(vw, vh, 0, yShift, vw, vh);
          this.flybyAngle += dt * 0.12;
          const r = (this.builtMap?.flybyRadius ?? 28) * 1.06;
          const h = (this.builtMap?.flybyHeight ?? 10) * 1.12;
          this.renderer.camera.position.set(
            Math.cos(this.flybyAngle) * r,
            h + Math.sin(this.flybyAngle * 1.5) * 1.8,
            Math.sin(this.flybyAngle) * r
          );
          this.renderer.camera.lookAt(0, 2.2, 0);
          this.renderer.updateShadowFocus(new THREE.Vector3(0, 0, 0));
        }
        this.renderer.setPostEffects({ time: nowSec, chromatic: 0, thermal: 0, drone: 0, adrenaline: 0 });
        this.renderer.render();
        return;
      }
      this.renderer.render();
      return;
    }

    if (this.state === 'playing') {
      // --- APPLY DUALSHOCK + TOUCH ANALOG INPUTS ---
      if (gp.pausePressed) {
        this.togglePause();
        this.renderer.render();
        return;
      }

      if (gp.scoreboardHeld !== this.gamepadScoreboardWasHeld) {
        this.gamepadScoreboardWasHeld = gp.scoreboardHeld;
        const m = MAPS.find((x) => x.id === this.config.mapId);
        this.hud.setScoreboardVisible(
          gp.scoreboardHeld,
          m?.name ?? 'CARTE',
          this.config.mode.toUpperCase(),
          this.gameMode.scores.alpha,
          this.gameMode.scores.bravo,
          this.gameMode.stats
        );
      }

      // Merge analog stick + touch joystick cleanly into PlayerController
      this.player.analogForward = THREE.MathUtils.clamp(gp.moveForward + this.touch.moveForward, -1, 1);
      this.player.analogRight = THREE.MathUtils.clamp(gp.moveRight + this.touch.moveRight, -1, 1);
      this.player.analogSprint = gp.sprintActive || this.touch.autoSprint;

      // DualShock Gameplay Edge Actions
      if (this.drone.active) {
        if (gp.jumpPressed) this.drone.jump();
        if (gp.dronePressed) this.toggleDrone();
        if (gp.firing && !this.gamepadFiringWasHeld) this.triggerDroneSonar();
        if (gp.radioPressed && this.config.mode === 'bomb' && this.gameMode.bombPhase === 'prep') {
          this.gameMode.skipBombPrep();
        }
      } else if (!this.player.alive && this.config.mode === 'bomb') {
        if (gp.jumpPressed) this.spectatingBotIndex++;
      } else if (this.player.alive) {
        if (gp.jumpPressed) this.player.queueJump();
        if (gp.crouchPressed) this.player.toggleCrouchOrSlide();
        if (gp.swapWeaponPressed && this.config.mode !== 'gungame') {
          this.player.switchWeapon(this.player.activeSlot === 'primary' ? 'secondary' : 'primary');
        }
        if (gp.gadgetPressed) this.useOperatorGadget();
        if (gp.grenadePressed) this.throwPlayerGrenade();
        if (gp.meleePressed) this.performPlayerMelee(false);
        if (gp.leanLeftPressed) this.player.toggleLean(-1);
        if (gp.leanRightPressed) this.player.toggleLean(1);
        if (gp.dronePressed) this.toggleDrone();
        if (gp.pingPressed) this.placeTacticalPing();
        if (gp.flashlightPressed) {
          this.viewmodel.toggleFlashlight();
          this.audio.playReload();
        }
        if (gp.radioPressed) {
          if (this.config.mode === 'bomb' && this.gameMode.bombPhase === 'prep') {
            this.gameMode.skipBombPrep();
          } else {
            this.viewmodel.triggerInspect();
          }
        }
        if (gp.interactPressed) {
          const didContext = this.tryContextInteract();
          if (!didContext) this.player.startReload();
        }

        // L2 ADS trigger handling
        if (this.inputMode === 'gamepad') {
          if (gp.adsHeld !== this.gamepadAdsWasHeld) {
            this.player.ads = gp.adsHeld;
            this.gamepadAdsWasHeld = gp.adsHeld;
          }
        }
      }

      if (!gp.firing && this.gamepadFiringWasHeld) {
        this.player.onLeftMouseUp();
      }
      this.gamepadFiringWasHeld = gp.firing;

      // DualShock Right-Stick Camera Look + Smart Console Aim Assist!
      if (Math.abs(gp.lookX) > 0.001 || Math.abs(gp.lookY) > 0.001) {
        const inv = this.config.invertY ? 1 : -1;
        if (this.drone.active) {
          const rate = 2.6 * this.config.controllerSensitivity;
          this.drone.yaw -= gp.lookX * rate * dt;
          this.drone.pitch = THREE.MathUtils.clamp(this.drone.pitch + gp.lookY * rate * 0.72 * inv * dt, -0.65, 0.85);
        } else if (this.player.alive) {
          const friction = this.player.applyAimAssist(
            dt,
            this.bots,
            this.config.playerTeam,
            this.config.mode === 'gungame',
            true
          );
          const adsMult = this.player.ads ? this.config.adsSensitivity : 1.0;
          const yawRate = 2.85 * this.config.controllerSensitivity * adsMult * friction;
          const pitchRate = 2.15 * this.config.controllerSensitivity * adsMult * friction;
          this.player.applyLookDelta(-gp.lookX * yawRate * dt, gp.lookY * pitchRate * inv * dt);
        }
      } else if (this.player.alive && !this.drone.active && (this.inputMode === 'gamepad' || this.inputMode === 'touch') && this.player.ads) {
        // Gentle ADS lock-on friction when holding aim on Controller/Touch
        this.player.applyAimAssist(dt, this.bots, this.config.playerTeam, this.config.mode === 'gungame', false);
      }

      this.physics.step(dt, this.renderer.scene);

      let spectatingName: string | null = null;

      if (!this.player.alive) {
        if (this.config.mode === 'bomb') {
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
            this.player.spawnAt(sp, this.config.playerTeam === 'bravo' ? Math.PI : 0, this.getActiveLoadout());
            if (this.config.mode === 'gungame') {
              const tierId = GUN_GAME_LADDER[Math.min(this.gameMode.playerGunGameTier, GUN_GAME_LADDER.length - 1)];
              this.player.equipDirectWeapon(getWeaponById(tierId));
            }
            this.gameMode.markAlive('player', true, this.config.operatorId);
            this.hud.hideRespawnOverlay();
            if (this.inputMode === 'kbm' && !this.shouldShowTouchControls()) {
              this.requestLock();
            }
          }
        }
      } else {
        const wantsFire =
          (this.player.mouseDownLeft && this.pointerLocked) ||
          (this.inputMode === 'gamepad' && gp.firing) ||
          this.touchFiring;
        if (wantsFire && !this.drone.active) {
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
        this.gameMode.activeHardpoint,
        this.builtMap.bombSites,
        this.builtMap.ctfFlags,
        this.pings,
        playerFeet,
        playerEye,
        this.player.alive,
        this.config.playerTeam
      );

      for (const b of this.bots) this.gameMode.markAlive(b.id, b.alive);

      this.throwables.update(
        dt,
        this.bots,
        playerFeet,
        this.player.alive,
        this.config.playerTeam,
        this.config.mode === 'gungame'
      );
      this.vfx.update(dt);

      const holdingF = this.player.keys.has('KeyF') || gp.holdingInteract || this.touchHoldingInteract;
      const { playerZone, bombActionPrompt, playerCarryingFlag } = this.gameMode.update(
        dt,
        this.config,
        this.builtMap.domZones,
        this.builtMap.hardpointSpots,
        this.builtMap.bombSites,
        this.builtMap.ctfFlags,
        playerFeet,
        this.player.alive,
        holdingF,
        this.bots
      );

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
          this.netBotSyncAccum += dt;
          if (this.netBotSyncAccum >= 0.1) {
            this.netBotSyncAccum = 0;
            const aiBots = this.bots.filter((b) => !b.isRemotePlayer);
            if (aiBots.length > 0) {
              this.net.send({
                type: 'bots_sync',
                bots: aiBots.map((b) => ({
                  id: b.id,
                  name: b.name,
                  team: b.team,
                  operatorId: b.operatorId,
                  pos: [b.position.x, b.position.y, b.position.z],
                  yaw: b.yaw,
                  crouched: b.crouched,
                  alive: b.alive,
                  hp: b.hp
                }))
              });
            }
          }
        }
      }

      this.pings = this.pings.filter((p) => p.expiresAt > nowSec);
      this.audio.updateListener(this.renderer.camera);
      this.renderer.updateShadowFocus(this.drone.active ? this.drone.position : playerFeet);

      const isThermal =
        !this.drone.active &&
        this.player.ads &&
        !this.player.reloading &&
        this.player.getCurrentWeapon().sight === 'thermal';

      this.renderer.setPostEffects({
        time: nowSec,
        chromatic: this.player.hitChromatic,
        thermal: isThermal ? 0.92 : 0,
        drone: this.drone.active ? 0.9 : 0,
        adrenaline: this.player.adrenalineTimer > 0 ? Math.min(1, this.player.adrenalineTimer / 2.0) : 0
      });

      const canReinforceWall =
        this.config.mode === 'bomb' &&
        this.config.playerTeam === 'bravo' &&
        this.reinforcementsLeft > 0 &&
        this.player.alive &&
        Boolean(this.destruction.findNearestReinforceableWall(playerFeet));

      const padInfo = this.gamepad.getConnectionInfo();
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
        activeHardpoint: this.gameMode.activeHardpoint,
        hardpointTimer: this.gameMode.hardpointTimer,
        hardpointOwner: this.gameMode.hardpointOwner,
        gunGameTier: this.gameMode.playerGunGameTier,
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
        isOnline: this.net.isOnline(),
        inputMode: this.inputMode,
        controllerLabel: padInfo.connected ? padInfo.label.toUpperCase() : 'DUALSHOCK',
        renderStats: this.renderer.getRenderStats()
      });

      // Sync Mobile Touch Controls state & dynamic context objective button
      const touchCtxLabel = bombActionPrompt
        ? bombActionPrompt
        : canReinforceWall
        ? `RENFORCER MUR (${this.reinforcementsLeft})`
        : this.player.rappelling
        ? this.player.rappelT > 0.72
          ? 'ENTRER FENÊTRE'
          : 'DÉCROCHER RAPPEL'
        : this.player.nearbyRappel && !this.drone.active
        ? 'RAPPEL FAÇADE'
        : this.config.mode === 'bomb' && this.gameMode.bombPhase === 'prep' && this.drone.active
        ? 'PASSER PRÉPARATION'
        : null;

      this.touch.syncState({
        ads: this.player.ads,
        crouched: this.player.crouched,
        lean: this.player.leanCurrent,
        droneActive: this.drone.active,
        flashlightOn: this.viewmodel.flashlightOn,
        gadgetCount: this.player.gadgetCount,
        throwableCount: this.player.throwableCount,
        contextLabel: touchCtxLabel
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
