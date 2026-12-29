import * as THREE from 'three';

export type Team = 'alpha' | 'bravo';
export type GameMode = 'domination' | 'tdm' | 'bomb' | 'ctf' | 'hardpoint' | 'gungame';
export type MapId =
  | 'horizon_outpost'
  | 'villa_kilo'
  | 'citadel_bank'
  | 'port_kraken'
  | 'alpine_chalet'
  | 'metro_labs';
export type BombPhase = 'prep' | 'action' | 'planted' | 'round_end';
export type OnlineRole = 'offline' | 'host' | 'client';
export type Difficulty = 0 | 1 | 2;
export type GraphicsQuality = 0 | 1 | 2;
export type InputMode = 'kbm' | 'gamepad' | 'touch';
export type TouchControlsMode = 'auto' | 'on' | 'off';

export type SightType = 'iron' | 'reddot' | 'holo' | 'acog' | 'thermal';
export type WeaponCategory = 'ar' | 'smg' | 'shotgun' | 'dmr' | 'lmg' | 'pistol' | 'launcher';
export type GadgetType =
  | 'breach_launcher'
  | 'hammer'
  | 'impact_grenade'
  | 'stim'
  | 'drone'
  | 'thermite'
  | 'heartbeat'
  | 'prox_mine'
  | 'adrenaline';
export type ThrowableType = 'frag' | 'flash' | 'smoke';

export type OpticAttachment = 'default' | 'iron' | 'reddot' | 'holo' | 'acog' | 'thermal';
export type MuzzleAttachment = 'standard' | 'compensator' | 'suppressor' | 'heavy_barrel';
export type GripAttachment = 'none' | 'vertical' | 'angled' | 'laser';
export type MagAttachment = 'standard' | 'extended' | 'fast';
export type CamoId = 'carbon' | 'arctic' | 'desert' | 'crimson' | 'emerald' | 'cyber' | 'gold';

export interface WeaponCustomization {
  optic: OpticAttachment;
  muzzle: MuzzleAttachment;
  grip: GripAttachment;
  mag: MagAttachment;
  camo: CamoId;
}

export interface CustomLoadout {
  id: string;
  name: string;
  operatorId: string;
  primaryId: string;
  secondaryId: string;
  gadgetOverride?: GadgetType;
  throwableType: ThrowableType;
  primaryCustom: WeaponCustomization;
  secondaryCustom: WeaponCustomization;
}

export interface PlayerProfile {
  xp: number;
  kills: number;
  deaths: number;
  headshots: number;
  wallbangs: number;
  wins: number;
  matches: number;
  captures: number;
  cellsDestroyed: number;
}

export interface WeaponSpec {
  id: string;
  name: string;
  category: WeaponCategory;
  damage: number;
  headshotMult: number;
  rpm: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  spreadHip: number;
  spreadAds: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  adsSpeed?: number; // multiplier (default 1.0)
  sight: SightType;
  pellets?: number;
  projectileSpeed?: number;
  blastRadius?: number;
  penetration: number;
  destructionPower: number;
  automatic: boolean;
  suppressed?: boolean;
  hasLaser?: boolean;
  hasForegrip?: boolean;
  gripType?: GripAttachment;
  muzzleType?: MuzzleAttachment;
  extendedMag?: boolean;
  camoId?: CamoId;
  color: number;
  accentColor: number;
}

export interface OperatorSpec {
  id: string;
  codename: string;
  role: string;
  faction: 'ASSAUT' | 'TACTIQUE';
  bio: string;
  icon: string;
  color: string;
  armor: number; // 1..3 (100 / 115 / 135 HP)
  speed: number; // 1..3
  primary: WeaponSpec;
  secondary: WeaponSpec;
  gadget: {
    type: GadgetType;
    name: string;
    count: number;
    desc: string;
  };
  throwable: {
    type: ThrowableType;
    name: string;
    count: number;
  };
}

export interface GameConfig {
  mode: GameMode;
  mapId: MapId;
  operatorId: string;
  activeLoadoutId: string;
  playerName: string;
  playerTeam: Team;
  difficulty: Difficulty;
  botsPerTeam: number;
  scoreLimitTdm: number;
  scoreLimitDom: number;
  scoreLimitCtf: number;
  scoreLimitHardpoint: number;
  roundsToWinBomb: number;
  sensitivity: number;
  adsSensitivity: number;
  fov: number;
  volume: number;
  quality: GraphicsQuality;
  ambientOcclusion: boolean;
  reducedMotion: boolean;
  invertY: boolean;
  holdAds: boolean;
  showFps: boolean;
  azerty: boolean;
  crosshairColor: string;
  controllerSensitivity: number;
  controllerDeadzone: number;
  controllerVibration: boolean;
  aimAssist: boolean;
  touchMode: TouchControlsMode;
  touchSensitivity: number;
  gyroAim: boolean;
}

export interface DominationZone {
  id: 'A' | 'B' | 'C';
  name: string;
  floorLabel: string;
  position: THREE.Vector3;
  radius: number;
  owner: Team | 'neutral';
  capturingTeam: Team | null;
  progress: number;
  contested: boolean;
  ringMesh?: THREE.Mesh;
  beaconMesh?: THREE.Mesh;
  light?: THREE.PointLight;
}

export interface HardpointSpot {
  id: string;
  name: string;
  floorLabel: string;
  position: THREE.Vector3;
  radius: number;
}

export interface BombSite {
  id: 'A' | 'B';
  name: string;
  floorLabel: string;
  position: THREE.Vector3;
  radius: number;
  group?: THREE.Group;
  vialMat?: THREE.MeshStandardMaterial;
  light?: THREE.PointLight;
}

export interface CtfFlag {
  team: Team;
  name: string;
  homePos: THREE.Vector3;
  position: THREE.Vector3;
  state: 'home' | 'carried' | 'dropped';
  carrierId: string | null;
  carrierName: string | null;
  dropTimer: number;
  group?: THREE.Group;
  clothMesh?: THREE.Mesh;
  light?: THREE.PointLight;
}

export interface RappelAnchor {
  id: string;
  label: string;
  bottomPos: THREE.Vector3;
  topPos: THREE.Vector3;
  wallNormal: THREE.Vector3;
  entryPos: THREE.Vector3;
}

export interface KillFeedItem {
  killer: string;
  killerTeam: Team;
  victim: string;
  victimTeam: Team;
  weapon: string;
  headshot: boolean;
  wallbang: boolean;
  isPlayerInvolved: boolean;
  time: number;
}

export interface CombatantStats {
  id: string;
  name: string;
  team: Team;
  operatorId: string;
  isPlayer: boolean;
  alive: boolean;
  kills: number;
  deaths: number;
  captures: number;
  score: number;
  gunGameTier?: number;
}

export interface PingMarker {
  id: number;
  position: THREE.Vector3;
  label: string;
  kind: 'enemy' | 'order' | 'zone';
  team: Team;
  expiresAt: number;
}

export interface LobbyPlayer {
  peerId: string;
  name: string;
  team: Team;
  operatorId: string;
  weaponName?: string;
  isHost: boolean;
  pingMs?: number;
}

export interface DestructionNetEvent {
  kind: 'soft_cell' | 'barricade_plank' | 'barricade_collapse' | 'glass' | 'hatch' | 'light' | 'reinforce' | 'blast';
  id: string;
  subIndex?: number;
  pos?: [number, number, number];
  radius?: number;
  power?: number;
}
