import * as THREE from 'three';

export type Team = 'alpha' | 'bravo';
export type GameMode = 'domination' | 'tdm' | 'bomb' | 'ctf';
export type MapId = 'villa_kilo' | 'citadel_bank' | 'port_kraken';
export type BombPhase = 'prep' | 'action' | 'planted' | 'round_end';
export type OnlineRole = 'offline' | 'host' | 'client';
export type Difficulty = 0 | 1 | 2;
export type GraphicsQuality = 0 | 1 | 2;

export type SightType = 'iron' | 'reddot' | 'holo' | 'acog' | 'thermal';
export type WeaponCategory = 'ar' | 'smg' | 'shotgun' | 'dmr' | 'pistol';
export type GadgetType = 'breach_launcher' | 'hammer' | 'impact_grenade' | 'stim' | 'drone';
export type ThrowableType = 'frag' | 'flash' | 'smoke';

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
  sight: SightType;
  pellets?: number;
  penetration: number;
  destructionPower: number;
  automatic: boolean;
  suppressed?: boolean;
  color: number;
  accentColor: number;
}

export interface OperatorSpec {
  id: string;
  codename: string;
  role: string;
  icon: string;
  color: string;
  armor: number;
  speed: number;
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
  playerName: string;
  playerTeam: Team; // alpha = Attack in Bomb, bravo = Defense in Bomb
  difficulty: Difficulty;
  botsPerTeam: number;
  scoreLimitTdm: number;
  scoreLimitDom: number;
  scoreLimitCtf: number;
  roundsToWinBomb: number;
  sensitivity: number;
  adsSensitivity: number;
  fov: number;
  volume: number;
  quality: GraphicsQuality;
  invertY: boolean;
  holdAds: boolean;
  showFps: boolean;
  azerty: boolean;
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
