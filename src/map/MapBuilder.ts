import * as THREE from 'three';
import { MaterialLibrary } from '../engine/MaterialLibrary';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DestructionSystem } from '../destruction/DestructionSystem';
import { NavGraph } from './NavGraph';
import { MapContext } from './MapProps';
import { buildVillaKilo } from './maps/buildVillaKilo';
import { buildCitadelBank } from './maps/buildCitadelBank';
import { buildPortKraken } from './maps/buildPortKraken';
import { buildAlpineChalet } from './maps/buildAlpineChalet';
import { buildMetroLabs } from './maps/buildMetroLabs';
import { buildHorizonOutpost } from './maps/buildHorizonOutpost';
import { BombSite, CtfFlag, DominationZone, HardpointSpot, MapId, RappelAnchor, Team } from '../types';

export interface MapMeta {
  id: MapId;
  name: string;
  subtitle: string;
  tag: string;
}

export const MAPS: MapMeta[] = [
  {
    id: 'horizon_outpost',
    name: 'HORIZON OUTPOST',
    subtitle: 'Base 108m · Héliport, Hangar 2 étages, Tour Sniper & Caserne',
    tag: 'NEW · GRANDE CARTE'
  },
  {
    id: 'alpine_chalet',
    name: 'ALPINE CHALET',
    subtitle: '3 étages · Cheminée, Cave à vin, Neige alpine',
    tag: 'R6 CHALET'
  },
  {
    id: 'metro_labs',
    name: 'METRO // LABS',
    subtitle: 'Rames de métro traversables, Labo Bio-Confinement',
    tag: 'LABS CQB'
  },
  {
    id: 'villa_kilo',
    name: 'VILLA KILO',
    subtitle: '3 étages · Garage, Salon, Ops · Pluie crépusculaire',
    tag: 'R6 HOUSE'
  },
  {
    id: 'citadel_bank',
    name: 'CITADEL BANK',
    subtitle: 'Grand Atrium marbre, Mezzanine vitrée, Coffre-fort or',
    tag: 'R6 BANK'
  },
  {
    id: 'port_kraken',
    name: 'PORT KRAKEN',
    subtitle: 'Conteneurs, Passerelle aérienne, Tour Dispatch',
    tag: 'CARGO CQB'
  }
];

export interface BuiltMap {
  id: MapId;
  root: THREE.Group;
  staticMeshes: THREE.Object3D[];
  domZones: DominationZone[];
  hardpointSpots: HardpointSpot[];
  bombSites: BombSite[];
  ctfFlags: CtfFlag[];
  rappelAnchors: RappelAnchor[];
  spawns: Record<Team, THREE.Vector3[]>;
  bombDefenseSpawns: THREE.Vector3[];
  radarRects: { x: number; z: number; w: number; d: number }[];
  rainLines?: THREE.LineSegments;
  snowPoints?: THREE.Points;
  flybyRadius: number;
  flybyHeight: number;
  minFloorY: number;
  updateAnimations: (nowSec: number) => void;
}

export class MapBuilder {
  private currentRoot: THREE.Group | null = null;

  constructor(
    private scene: THREE.Scene,
    private mats: MaterialLibrary,
    private physics: PhysicsWorld,
    private destruction: DestructionSystem,
    private nav: NavGraph
  ) {}

  public buildMap(mapId: MapId): BuiltMap {
    if (this.currentRoot) {
      this.scene.remove(this.currentRoot);
      this.currentRoot = null;
    }

    this.destruction.clear();
    this.nav.clear();

    const ctx = new MapContext(this.scene, this.mats, this.physics, this.destruction, `Map_${mapId}`);
    this.currentRoot = ctx.root;

    const out =
      mapId === 'horizon_outpost'
        ? buildHorizonOutpost(ctx, this.nav)
        : mapId === 'alpine_chalet'
        ? buildAlpineChalet(ctx, this.nav)
        : mapId === 'metro_labs'
        ? buildMetroLabs(ctx, this.nav)
        : mapId === 'citadel_bank'
        ? buildCitadelBank(ctx, this.nav)
        : mapId === 'port_kraken'
        ? buildPortKraken(ctx, this.nav)
        : buildVillaKilo(ctx, this.nav);

    const hasBasement = mapId === 'alpine_chalet' || mapId === 'villa_kilo' || mapId === 'citadel_bank';

    return {
      id: mapId,
      root: ctx.root,
      staticMeshes: ctx.staticMeshes,
      domZones: ctx.domZones,
      hardpointSpots: ctx.hardpointSpots,
      bombSites: ctx.bombSites,
      ctfFlags: ctx.ctfFlags,
      rappelAnchors: out.rappelAnchors,
      spawns: out.spawns,
      bombDefenseSpawns: out.bombDefenseSpawns,
      radarRects: ctx.radarRects,
      rainLines: ctx.rainLines,
      snowPoints: ctx.snowPoints,
      flybyRadius: out.flybyRadius,
      flybyHeight: out.flybyHeight,
      minFloorY: hasBasement ? -3.8 : 0.0,
      updateAnimations: (nowSec: number) => ctx.updateAnimations(nowSec)
    };
  }
}
