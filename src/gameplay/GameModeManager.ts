import * as THREE from 'three';
import {
  CombatantStats,
  DominationZone,
  GameConfig,
  GameMode,
  KillFeedItem,
  Team
} from '../types';
import { BotEntity } from '../entities/BotEntity';
import { AudioEngine } from '../audio/AudioEngine';

export interface ModeEvents {
  onBanner: (title: string, sub: string) => void;
  onMatchEnd: (winner: Team | 'draw', scoreA: number, scoreB: number) => void;
}

export class GameModeManager {
  public mode: GameMode = 'domination';
  public scores: Record<Team, number> = { alpha: 0, bravo: 0 };
  public timeRemaining = 360; // 6 minutes
  public matchActive = false;

  public killFeed: KillFeedItem[] = [];
  public stats = new Map<string, CombatantStats>();
  public playerStreak = 0;

  private domTickAccum = 0;
  private audio: AudioEngine;
  private events: ModeEvents;

  constructor(audio: AudioEngine, events: ModeEvents) {
    this.audio = audio;
    this.events = events;
  }

  public startMatch(config: GameConfig, bots: BotEntity[], domZones: DominationZone[]): void {
    this.mode = config.mode;
    this.scores = { alpha: 0, bravo: 0 };
    this.timeRemaining = 360;
    this.matchActive = true;
    this.killFeed = [];
    this.playerStreak = 0;
    this.domTickAccum = 0;
    this.stats.clear();

    // Register Player
    this.stats.set('player', {
      id: 'player',
      name: 'VOUS',
      team: 'alpha',
      operatorId: config.operatorId,
      isPlayer: true,
      alive: true,
      kills: 0,
      deaths: 0,
      captures: 0,
      score: 0
    });

    // Register Bots
    for (const b of bots) {
      this.stats.set(b.id, {
        id: b.id,
        name: b.name,
        team: b.team,
        operatorId: b.operatorId,
        isPlayer: false,
        alive: true,
        kills: 0,
        deaths: 0,
        captures: 0,
        score: 0
      });
    }

    // Reset & show/hide Domination Zones
    for (const z of domZones) {
      z.owner = 'neutral';
      z.capturingTeam = null;
      z.progress = 0;
      z.contested = false;
      const show = this.mode === 'domination';
      if (z.ringMesh) z.ringMesh.visible = show;
      if (z.beaconMesh) z.beaconMesh.visible = show;
      if (z.light) z.light.visible = show;
      this.applyZoneVisualColor(z);
    }

    this.events.onBanner(
      this.mode === 'domination' ? 'CONQUÊTE DE ZONE' : 'MATCH À MORT PAR ÉQUIPE',
      this.mode === 'domination'
        ? 'CAPTUREZ A (GARAGE) · B (SALON) · C (BUREAU) — 200 PTS'
        : `ÉLIMINEZ L'ESCOUADE OPFOR — PREMIER À ${config.scoreLimitTdm} KILLS`
    );
  }

  public recordKill(
    killerId: string,
    killerName: string,
    killerTeam: Team,
    victimId: string,
    victimName: string,
    victimTeam: Team,
    weapon: string,
    headshot: boolean,
    wallbang: boolean,
    config: GameConfig
  ): void {
    if (!this.matchActive) return;

    const kStat = this.stats.get(killerId);
    const vStat = this.stats.get(victimId);
    if (kStat && killerTeam !== victimTeam) {
      kStat.kills++;
      kStat.score += headshot ? 125 : 100;
      if (wallbang) kStat.score += 25;
    }
    if (vStat) {
      vStat.deaths++;
      vStat.alive = false;
    }

    if (victimId === 'player') {
      this.playerStreak = 0;
    } else if (killerId === 'player') {
      this.playerStreak++;
      if (this.playerStreak === 2) this.events.onBanner('DOUBLE ÉLIMINATION', '+50 BONUS TACTIQUE');
      else if (this.playerStreak === 3) this.events.onBanner('TRIPLE ÉLIMINATION', 'DOMINATION TOTALE');
      else if (this.playerStreak === 5) this.events.onBanner('SÉRIE IMPARABLE ×5', 'OPÉRATEUR D’ÉLITE');
      else if (wallbang) this.events.onBanner('WALLBANG !', 'PÉNÉTRATION BALISTIQUE');
    }

    this.killFeed.unshift({
      killer: killerName,
      killerTeam,
      victim: victimName,
      victimTeam,
      weapon,
      headshot,
      wallbang,
      isPlayerInvolved: killerId === 'player' || victimId === 'player',
      time: performance.now() / 1000
    });
    if (this.killFeed.length > 6) this.killFeed.pop();

    // TDM scoring
    if (this.mode === 'tdm' && killerTeam !== victimTeam) {
      this.scores[killerTeam]++;
      if (this.scores[killerTeam] >= config.scoreLimitTdm) {
        this.finishMatch(killerTeam);
      }
    }
  }

  public markAlive(id: string, alive: boolean, operatorId?: string): void {
    const s = this.stats.get(id);
    if (s) {
      s.alive = alive;
      if (operatorId) s.operatorId = operatorId;
    }
  }

  public update(
    dt: number,
    config: GameConfig,
    domZones: DominationZone[],
    playerFeetPos: THREE.Vector3,
    playerAlive: boolean,
    bots: BotEntity[]
  ): { playerZone: DominationZone | null } {
    let playerZone: DominationZone | null = null;
    if (!this.matchActive) return { playerZone };

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      const winner: Team | 'draw' =
        this.scores.alpha > this.scores.bravo
          ? 'alpha'
          : this.scores.bravo > this.scores.alpha
          ? 'bravo'
          : 'draw';
      this.finishMatch(winner);
      return { playerZone };
    }

    // Expire old killfeed entries (> 7s)
    const now = performance.now() / 1000;
    this.killFeed = this.killFeed.filter((k) => now - k.time < 7.5);

    if (this.mode === 'domination') {
      playerZone = this.updateDominationZones(
        dt,
        config,
        domZones,
        playerFeetPos,
        playerAlive,
        bots
      );
    }

    return { playerZone };
  }

  private updateDominationZones(
    dt: number,
    config: GameConfig,
    domZones: DominationZone[],
    playerFeetPos: THREE.Vector3,
    playerAlive: boolean,
    bots: BotEntity[]
  ): DominationZone | null {
    let playerCurrentZone: DominationZone | null = null;

    for (const z of domZones) {
      let alphaCount = 0;
      let bravoCount = 0;
      const alphaIds: string[] = [];
      const bravoIds: string[] = [];

      // Check Player inside zone (same vertical floor ±1.6m and within radius)
      if (playerAlive) {
        const horiz = Math.hypot(
          playerFeetPos.x - z.position.x,
          playerFeetPos.z - z.position.z
        );
        const vert = Math.abs(playerFeetPos.y - z.position.y);
        if (horiz <= z.radius && vert < 1.8) {
          alphaCount++;
          alphaIds.push('player');
          playerCurrentZone = z;
        }
      }

      // Check Bots inside zone
      for (const b of bots) {
        if (!b.alive) continue;
        const horiz = Math.hypot(b.position.x - z.position.x, b.position.z - z.position.z);
        const vert = Math.abs(b.position.y - z.position.y);
        if (horiz <= z.radius && vert < 1.8) {
          if (b.team === 'alpha') {
            alphaCount++;
            alphaIds.push(b.id);
          } else {
            bravoCount++;
            bravoIds.push(b.id);
          }
        }
      }

      z.contested = alphaCount > 0 && bravoCount > 0;

      if (!z.contested) {
        const dominant: Team | null = alphaCount > 0 ? 'alpha' : bravoCount > 0 ? 'bravo' : null;
        const count = dominant === 'alpha' ? alphaCount : bravoCount;

        if (dominant && dominant !== z.owner) {
          if (z.capturingTeam !== dominant) {
            z.capturingTeam = dominant;
            z.progress = 0;
          }
          // 5s solo, faster with multiple teammates!
          const rate = (0.2 + (count - 1) * 0.08) * dt;
          z.progress = Math.min(1, z.progress + rate);

          if (z.progress >= 1) {
            const prevOwner = z.owner;
            z.owner = dominant;
            z.capturingTeam = null;
            z.progress = 0;
            this.applyZoneVisualColor(z);

            const ids = dominant === 'alpha' ? alphaIds : bravoIds;
            for (const id of ids) {
              const st = this.stats.get(id);
              if (st) {
                st.captures++;
                st.score += 150;
              }
            }

            if (dominant === 'alpha') {
              this.audio.playZoneCue(true);
              this.events.onBanner(`ZONE ${z.id} SÉCURISÉE`, `${z.name} (${z.floorLabel}) — +150 PTS`);
            } else if (prevOwner === 'alpha') {
              this.audio.playZoneCue(false);
              this.events.onBanner(`PERTE DE LA ZONE ${z.id} !`, `OPFOR CONTRÔLE ${z.name}`);
            }
          }
        } else if (!dominant && z.progress > 0) {
          z.progress = Math.max(0, z.progress - dt * 0.14);
          if (z.progress === 0) z.capturingTeam = null;
        }
      }

      // Subtle beacon pulse animation
      if (z.beaconMesh) {
        const mat = z.beaconMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = z.contested ? 0.16 + Math.sin(performance.now() * 0.015) * 0.07 : 0.085;
      }
    }

    // Score tick every 1.0 second (+1 pt per owned zone)
    this.domTickAccum += dt;
    if (this.domTickAccum >= 1.0) {
      this.domTickAccum -= 1.0;
      for (const z of domZones) {
        if (z.owner === 'alpha') this.scores.alpha++;
        else if (z.owner === 'bravo') this.scores.bravo++;
      }
      if (this.scores.alpha >= config.scoreLimitDom) {
        this.finishMatch('alpha');
      } else if (this.scores.bravo >= config.scoreLimitDom) {
        this.finishMatch('bravo');
      }
    }

    return playerCurrentZone;
  }

  private applyZoneVisualColor(z: DominationZone): void {
    const col = z.owner === 'alpha' ? 0x38bdf8 : z.owner === 'bravo' ? 0xf97316 : 0xe2e8f0;
    if (z.ringMesh) (z.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(col);
    if (z.beaconMesh) (z.beaconMesh.material as THREE.MeshBasicMaterial).color.setHex(col);
    if (z.light) z.light.color.setHex(col);
  }

  private finishMatch(winner: Team | 'draw'): void {
    if (!this.matchActive) return;
    this.matchActive = false;
    this.audio.playZoneCue(winner === 'alpha');
    this.events.onMatchEnd(winner, this.scores.alpha, this.scores.bravo);
  }

  public pickSafeSpawn(
    team: Team,
    spawns: Record<Team, THREE.Vector3[]>,
    enemies: THREE.Vector3[]
  ): THREE.Vector3 {
    const candidates = spawns[team];
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      let minEnemyDist = Infinity;
      for (const e of enemies) {
        minEnemyDist = Math.min(minEnemyDist, c.distanceTo(e));
      }
      const jitter = Math.random() * 4;
      if (minEnemyDist + jitter > bestScore) {
        bestScore = minEnemyDist + jitter;
        best = c;
      }
    }
    return best.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5));
  }
}
