import * as THREE from 'three';

export type Team = 'alpha' | 'bravo';
export type GameMode = 'tdm' | 'domination';
export type Difficulty = 0 | 1 | 2; // 0 = Recrue, 1 = Tactique, 2 = Vétéran
export type GraphicsQuality = 0 | 1 | 2; // 0 = Performance, 1 = Élevé, 2 = Ultra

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
  pellets?: number; // >1 for shotguns
  penetration: number; // 0..1 wallbang capability
  destructionPower: number; // damage dealt to soft wall cells & barricades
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
  armor: number; // 1..3 (affects max HP: 100 / 115 / 130)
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
  operatorId: string;
  difficulty: Difficulty;
  botsPerTeam: number; // 3, 4, or 5 (5v5 default)
  scoreLimitTdm: number;
  scoreLimitDom: number;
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
  progress: number; // 0..1
  contested: boolean;
  ringMesh?: THREE.Mesh;
  beaconMesh?: THREE.Mesh;
  light?: THREE.PointLight;
}

export interface RappelAnchor {
  id: string;
  label: string;
  bottomPos: THREE.Vector3;
  topPos: THREE.Vector3;
  wallNormal: THREE.Vector3; // points outward from wall
  entryPos: THREE.Vector3; // position just inside 1st-floor window/balcony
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

export interface HitResult {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  surface: 'concrete' | 'wood' | 'plaster' | 'metal' | 'glass' | 'flesh' | 'asphalt';
  object?: THREE.Object3D;
}
