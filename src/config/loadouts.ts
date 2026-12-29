import {
  CamoId,
  CustomLoadout,
  GripAttachment,
  MagAttachment,
  MuzzleAttachment,
  OpticAttachment,
  PlayerProfile,
  WeaponCustomization,
  WeaponSpec
} from '../types';
import { getWeaponById } from './operators';

const LOADOUTS_KEY = 'breach_zero_loadouts_v3';
const PROFILE_KEY = 'breach_zero_profile_v3';

export interface CamoDef {
  id: CamoId;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  metalness: number;
  roughness: number;
}

export const CAMOS: CamoDef[] = [
  { id: 'carbon', name: 'CARBONE NOIR', primary: '#1b1f26', secondary: '#111419', accent: '#38bdf8', metalness: 0.72, roughness: 0.34 },
  { id: 'arctic', name: 'ARCTIQUE DIGITAL', primary: '#cbd5e1', secondary: '#64748b', accent: '#e2e8f0', metalness: 0.35, roughness: 0.55 },
  { id: 'desert', name: 'DÉSERT FDE', primary: '#a68b67', secondary: '#5c4932', accent: '#d4b88c', metalness: 0.3, roughness: 0.65 },
  { id: 'crimson', name: 'CRAMOISI OPS', primary: '#7f1d1d', secondary: '#18181b', accent: '#ef4444', metalness: 0.65, roughness: 0.32 },
  { id: 'emerald', name: 'ÉMERAUDE SPEC', primary: '#14532d', secondary: '#0f172a', accent: '#22c55e', metalness: 0.58, roughness: 0.38 },
  { id: 'cyber', name: 'CYBER NÉON', primary: '#1e1b4b', secondary: '#09090b', accent: '#e879f9', metalness: 0.8, roughness: 0.25 },
  { id: 'gold', name: 'PRESTIGE OR', primary: '#d4a12a', secondary: '#78540f', accent: '#fde047', metalness: 0.94, roughness: 0.18 }
];

export const OPTIC_OPTIONS: { id: OpticAttachment; name: string; desc: string }[] = [
  { id: 'default', name: 'ORIGINE', desc: 'Optique par défaut de l’arme' },
  { id: 'iron', name: 'MIRE MÉTAL', desc: 'Visée ultra-rapide (+15% ADS)' },
  { id: 'reddot', name: 'POINT VERT', desc: 'CQB dégagé (1.1x)' },
  { id: 'holo', name: 'HOLO EOTECH', desc: 'Anneau tactique précis (1.2x)' },
  { id: 'acog', name: 'ACOG 2.0X', desc: 'Zoom moyenne/longue distance' },
  { id: 'thermal', name: 'THERMIQUE 3X', desc: 'Vision FLIR perçant la fumée !' }
];

export const MUZZLE_OPTIONS: { id: MuzzleAttachment; name: string; desc: string }[] = [
  { id: 'standard', name: 'STANDARD', desc: 'Équilibré' },
  { id: 'compensator', name: 'COMPENSATEUR', desc: '-24% recul, +8% dispersion au jugé' },
  { id: 'suppressor', name: 'SILENCIEUX SD', desc: 'Tir discret, 0 trace, -6% dégâts' },
  { id: 'heavy_barrel', name: 'CANON LOURD', desc: '+14% dégâts & pénétration, +8% recul' }
];

export const GRIP_OPTIONS: { id: GripAttachment; name: string; desc: string }[] = [
  { id: 'none', name: 'AUCUNE', desc: 'Standard' },
  { id: 'vertical', name: 'POIGNÉE VERT.', desc: '-20% recul, -8% vitesse ADS' },
  { id: 'angled', name: 'POIGNÉE ANGLE', desc: '+28% vitesse ADS, +10% recul' },
  { id: 'laser', name: 'LASER PEQ-15', desc: '-32% dispersion jugé, +5% recul' }
];

export const MAG_OPTIONS: { id: MagAttachment; name: string; desc: string }[] = [
  { id: 'standard', name: 'STANDARD', desc: 'Capacité d’origine' },
  { id: 'extended', name: 'GRANDE CAP.', desc: '+35% munitions, +16% rechargement, -6% ADS' },
  { id: 'fast', name: 'CHARGEUR RAPIDE', desc: '-28% temps de rechargement, -15% capacité' }
];

export const DEFAULT_CUSTOM: WeaponCustomization = {
  optic: 'default',
  muzzle: 'standard',
  grip: 'vertical',
  mag: 'standard',
  camo: 'carbon'
};

export const DEFAULT_LOADOUTS: CustomLoadout[] = [
  {
    id: 'class_1',
    name: 'CLASSE 1 · ASSAUT BRÈCHE',
    operatorId: 'viper',
    primaryId: 'r4c',
    secondaryId: 'm45',
    throwableType: 'flash',
    primaryCustom: { optic: 'holo', muzzle: 'compensator', grip: 'vertical', mag: 'extended', camo: 'carbon' },
    secondaryCustom: { ...DEFAULT_CUSTOM }
  },
  {
    id: 'class_2',
    name: 'CLASSE 2 · FLANK SILENCIEUX',
    operatorId: 'specter',
    primaryId: 'vector45',
    secondaryId: 'p12',
    throwableType: 'smoke',
    primaryCustom: { optic: 'reddot', muzzle: 'suppressor', grip: 'laser', mag: 'extended', camo: 'cyber' },
    secondaryCustom: { ...DEFAULT_CUSTOM, muzzle: 'suppressor' }
  },
  {
    id: 'class_3',
    name: 'CLASSE 3 · THERMITE LOURD',
    operatorId: 'therm9',
    primaryId: 'ak12',
    secondaryId: 'deagle',
    throwableType: 'frag',
    primaryCustom: { optic: 'acog', muzzle: 'heavy_barrel', grip: 'vertical', mag: 'fast', camo: 'crimson' },
    secondaryCustom: { ...DEFAULT_CUSTOM, camo: 'gold' }
  },
  {
    id: 'class_4',
    name: 'CLASSE 4 · SNIPER FLIR',
    operatorId: 'marksman',
    primaryId: 'ots03',
    secondaryId: 'm590',
    throwableType: 'smoke',
    primaryCustom: { optic: 'thermal', muzzle: 'suppressor', grip: 'angled', mag: 'extended', camo: 'arctic' },
    secondaryCustom: { ...DEFAULT_CUSTOM, camo: 'arctic' }
  },
  {
    id: 'class_5',
    name: 'CLASSE 5 · TANK M249',
    operatorId: 'titan',
    primaryId: 'm249',
    secondaryId: 'deagle',
    throwableType: 'frag',
    primaryCustom: { optic: 'holo', muzzle: 'compensator', grip: 'vertical', mag: 'extended', camo: 'desert' },
    secondaryCustom: { ...DEFAULT_CUSTOM, camo: 'gold' }
  }
];

export function loadCustomLoadouts(): CustomLoadout[] {
  try {
    const raw = localStorage.getItem(LOADOUTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CustomLoadout[];
      if (Array.isArray(parsed) && parsed.length === 5) return parsed;
    }
  } catch {
    // ignore
  }
  return structuredClone(DEFAULT_LOADOUTS);
}

export function saveCustomLoadouts(list: CustomLoadout[]): void {
  try {
    localStorage.setItem(LOADOUTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/**
 * Applies Gunsmith attachments (Optic, Muzzle, Grip, Mag, Camo) to produce the live combat WeaponSpec!
 */
export function buildCustomizedWeapon(baseId: string, custom: WeaponCustomization): WeaponSpec {
  const base = { ...getWeaponById(baseId) };
  base.adsSpeed = 1.0;
  base.camoId = custom.camo;
  base.gripType = custom.grip;
  base.muzzleType = custom.muzzle;

  // Optic
  if (custom.optic !== 'default') {
    base.sight = custom.optic;
    if (custom.optic === 'iron') {
      base.adsFov = 62;
      base.adsSpeed = (base.adsSpeed ?? 1) * 1.15;
    } else if (custom.optic === 'reddot') {
      base.adsFov = 58;
    } else if (custom.optic === 'holo') {
      base.adsFov = 54;
    } else if (custom.optic === 'acog') {
      base.adsFov = 40;
      base.spreadAds *= 0.85;
    } else if (custom.optic === 'thermal') {
      base.adsFov = 32;
      base.spreadAds *= 0.78;
    }
  }

  // Muzzle
  if (custom.muzzle === 'compensator') {
    base.recoilPitch *= 0.76;
    base.recoilYaw *= 0.76;
    base.spreadHip *= 1.08;
    base.suppressed = false;
  } else if (custom.muzzle === 'suppressor') {
    if (base.category !== 'launcher') {
      base.suppressed = true;
      base.damage = Math.round(base.damage * 0.94);
      base.recoilPitch *= 0.92;
    }
  } else if (custom.muzzle === 'heavy_barrel') {
    base.suppressed = false;
    base.damage = Math.round(base.damage * 1.14);
    base.penetration = Math.min(0.95, base.penetration + 0.14);
    base.destructionPower = Math.round(base.destructionPower * 1.18);
    base.recoilPitch *= 1.08;
  }

  // Grip
  if (custom.grip === 'vertical') {
    base.hasForegrip = true;
    base.recoilPitch *= 0.80;
    base.recoilYaw *= 0.80;
    base.adsSpeed = (base.adsSpeed ?? 1) * 0.92;
  } else if (custom.grip === 'angled') {
    base.hasForegrip = true;
    base.adsSpeed = (base.adsSpeed ?? 1) * 1.28;
    base.recoilPitch *= 1.10;
    base.recoilYaw *= 1.08;
  } else if (custom.grip === 'laser') {
    base.hasLaser = true;
    base.spreadHip *= 0.68;
    base.recoilPitch *= 1.05;
  }

  // Magazine
  if (custom.mag === 'extended') {
    base.extendedMag = true;
    if (base.category === 'launcher') {
      base.reserveMax += 2;
    } else {
      base.magSize = Math.round(base.magSize * 1.35);
      base.reserveMax = Math.round(base.reserveMax * 1.22);
    }
    base.reloadTime *= 1.16;
    base.adsSpeed = (base.adsSpeed ?? 1) * 0.94;
  } else if (custom.mag === 'fast') {
    base.reloadTime *= 0.72;
    if (base.category !== 'launcher') {
      base.magSize = Math.max(4, Math.round(base.magSize * 0.85));
    }
  }

  return base;
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return { ...defaultProfile(), ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return defaultProfile();
}

export function savePlayerProfile(p: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

function defaultProfile(): PlayerProfile {
  return {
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
}

export function getLevelInfo(xp: number): { level: number; rank: string; progress01: number; nextXp: number } {
  const perLevel = 800;
  const level = Math.floor(xp / perLevel) + 1;
  const inLevel = xp % perLevel;
  const ranks = [
    'RECRUE',
    'OPÉRATEUR',
    'SPÉCIALISTE',
    'SERGENT TACTIQUE',
    'LIEUTENANT CQB',
    'VÉTÉRAN',
    'COMMANDANT',
    'ÉLITE BLACKOUT',
    'LÉGENDE APEX'
  ];
  const rank = ranks[Math.min(ranks.length - 1, Math.floor((level - 1) / 2))];
  return { level, rank, progress01: inLevel / perLevel, nextXp: perLevel - inLevel };
}
