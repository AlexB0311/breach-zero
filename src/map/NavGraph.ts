import * as THREE from 'three';

export interface NavNode {
  id: string;
  pos: THREE.Vector3;
  floor: 'ext' | 'basement' | 'ground' | 'first';
  zoneTag?: 'A' | 'B' | 'C';
  edges: { to: string; weight: number; portalId?: string }[];
}

export class NavGraph {
  public nodes = new Map<string, NavNode>();
  private openPortals = new Set<string>();

  public clear(): void {
    this.nodes.clear();
    this.openPortals.clear();
  }

  public addNode(
    id: string,
    x: number,
    y: number,
    z: number,
    floor: NavNode['floor'],
    zoneTag?: 'A' | 'B' | 'C'
  ): void {
    this.nodes.set(id, {
      id,
      pos: new THREE.Vector3(x, y, z),
      floor,
      zoneTag,
      edges: []
    });
  }

  public connect(aId: string, bId: string, portalId?: string, oneWay = false): void {
    const a = this.nodes.get(aId);
    const b = this.nodes.get(bId);
    if (!a || !b) return;
    const dist = a.pos.distanceTo(b.pos);
    a.edges.push({ to: bId, weight: dist, portalId });
    if (!oneWay) {
      b.edges.push({ to: aId, weight: dist, portalId });
    }
  }

  public unlockPortal(portalId: string): void {
    this.openPortals.add(portalId);
  }

  public isPortalOpen(portalId?: string): boolean {
    if (!portalId) return true;
    return this.openPortals.has(portalId);
  }

  public findNearestNode(pos: THREE.Vector3): NavNode | null {
    let best: NavNode | null = null;
    let bestDist = Infinity;
    for (const n of this.nodes.values()) {
      // Strongly prefer same vertical floor band
      const dy = Math.abs(n.pos.y - pos.y);
      const d = n.pos.distanceToSquared(pos) + dy * dy * 5.0;
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  public findPath(startPos: THREE.Vector3, goalPos: THREE.Vector3): THREE.Vector3[] {
    const start = this.findNearestNode(startPos);
    const goal = this.findNearestNode(goalPos);
    if (!start || !goal) return [goalPos.clone()];
    if (start.id === goal.id) return [goalPos.clone()];

    const open = new Set<string>([start.id]);
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[start.id, 0]]);
    const fScore = new Map<string, number>([[start.id, start.pos.distanceTo(goal.pos)]]);

    while (open.size > 0) {
      let currentId = '';
      let lowestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          currentId = id;
        }
      }

      if (currentId === goal.id) {
        const pts: THREE.Vector3[] = [];
        let cur: string | undefined = currentId;
        while (cur) {
          const n = this.nodes.get(cur);
          if (n) pts.unshift(n.pos.clone());
          cur = cameFrom.get(cur);
        }
        pts.push(goalPos.clone());
        return pts;
      }

      open.delete(currentId);
      const current = this.nodes.get(currentId);
      if (!current) continue;

      for (const edge of current.edges) {
        if (!this.isPortalOpen(edge.portalId)) continue;
        const neighbor = this.nodes.get(edge.to);
        if (!neighbor) continue;
        const tentative = (gScore.get(currentId) ?? Infinity) + edge.weight;
        if (tentative < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, currentId);
          gScore.set(edge.to, tentative);
          fScore.set(edge.to, tentative + neighbor.pos.distanceTo(goal.pos));
          open.add(edge.to);
        }
      }
    }

    return [goalPos.clone()];
  }
}
