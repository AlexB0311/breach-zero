import * as THREE from 'three';
import {
  BombPhase,
  BombSite,
  CombatantStats,
  CtfFlag,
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
  onBombPrepEnd: () => void;
  onBombNextRound: () => void;
}

export class GameModeManager {
  public mode: GameMode = 'domination';
  public scores: Record<Team, number> = { alpha: 0, bravo: 0 };
  public timeRemaining = 360;
  public matchActive = false;

  // Bomb (R6 Siege) state
  public bombPhase: BombPhase = 'prep';
  public bombRoundNumber = 1;
  public plantedSite: BombSite | null = null;
  public plantProgress = 0; // 0..1 while planting/defusing
  public isPlantingOrDefusing: 'none' | 'planting' | 'defusing' = 'none';
  private bombBeepAccum = 0;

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

  public startMatch(
    config: GameConfig,
    bots: BotEntity[],
    domZones: DominationZone[],
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    preserveBombScores = false
  ): void {
    this.mode = config.mode;
    if (!preserveBombScores) {
      this.scores = { alpha: 0, bravo: 0 };
      this.bombRoundNumber = 1;
      this.killFeed = [];
      this.playerStreak = 0;
      this.stats.clear();

      this.stats.set('player', {
        id: 'player',
        name: config.playerName || 'VOUS',
        team: config.playerTeam,
        operatorId: config.operatorId,
        isPlayer: true,
        alive: true,
        kills: 0,
        deaths: 0,
        captures: 0,
        score: 0
      });
    } else {
      const ps = this.stats.get('player');
      if (ps) ps.alive = true;
    }

    for (const b of bots) {
      const existing = this.stats.get(b.id);
      if (existing) {
        existing.alive = true;
      } else {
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
    }

    this.matchActive = true;
    this.domTickAccum = 0;
    this.plantedSite = null;
    this.plantProgress = 0;
    this.isPlantingOrDefusing = 'none';

    // Toggle Domination visuals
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

    // Toggle Bomb R6 visuals
    for (const bs of bombSites) {
      if (bs.group) bs.group.visible = this.mode === 'bomb';
      if (bs.vialMat) {
        bs.vialMat.color.setHex(0x4ade80);
        bs.vialMat.emissive.setHex(0x22c55e);
      }
      if (bs.light) bs.light.color.setHex(0x4ade80);
    }

    // Toggle CTF Flags visuals & reset positions
    for (const fl of ctfFlags) {
      fl.position.copy(fl.homePos);
      fl.state = 'home';
      fl.carrierId = null;
      fl.carrierName = null;
      fl.dropTimer = 0;
      if (fl.group) {
        fl.group.position.copy(fl.homePos);
        fl.group.visible = this.mode === 'ctf';
      }
    }

    if (this.mode === 'bomb') {
      this.bombPhase = 'prep';
      this.timeRemaining = 25;
      this.events.onBanner(
        `MANCHE ${this.bombRoundNumber} — PHASE PRÉPARATION`,
        config.playerTeam === 'alpha'
          ? 'DRONE RECON ACTIF · REPÉREZ LES BOMBES A & B (F5 POUR PASSER)'
          : 'DÉFENSE · RENFORCEZ LES MURS MOUS AVEC [F] (F5 POUR PASSER)'
      );
    } else if (this.mode === 'ctf') {
      this.timeRemaining = 360;
      this.events.onBanner(
        'CAPTURE DE DRAPEAU',
        `VOLEZ LE DRAPEAU ENNEMI ET RAMENEZ-LE À VOTRE BASE — PREMIER À ${config.scoreLimitCtf}`
      );
    } else if (this.mode === 'domination') {
      this.timeRemaining = 360;
      this.events.onBanner(
        'CONQUÊTE DE ZONE',
        `CAPTUREZ LES ZONES A · B · C — PREMIER À ${config.scoreLimitDom} PTS`
      );
    } else {
      this.timeRemaining = 360;
      this.events.onBanner(
        'MATCH À MORT PAR ÉQUIPE',
        `ÉLIMINEZ L'ÉQUIPE ADVERSE — PREMIER À ${config.scoreLimitTdm} KILLS`
      );
    }
  }

  public skipBombPrep(): void {
    if (this.mode === 'bomb' && this.bombPhase === 'prep') {
      this.timeRemaining = 0.05;
    }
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
    config: GameConfig,
    ctfFlags?: CtfFlag[]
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

    // Drop CTF flag if victim was carrying one!
    if (this.mode === 'ctf' && ctfFlags) {
      for (const fl of ctfFlags) {
        if (fl.state === 'carried' && fl.carrierId === victimId) {
          fl.state = 'dropped';
          fl.carrierId = null;
          fl.carrierName = null;
          fl.dropTimer = 20;
          if (fl.group) {
            fl.group.position.copy(fl.position);
            fl.group.visible = true;
          }
          this.events.onBanner(
            `DRAPEAU ${fl.team.toUpperCase()} LÂCHÉ !`,
            'RÉCUPÉREZ-LE OU RENVOYEZ-LE À LA BASE'
          );
        }
      }
    }

    if (victimId === 'player') {
      this.playerStreak = 0;
    } else if (killerId === 'player') {
      this.playerStreak++;
      if (this.playerStreak === 2) this.events.onBanner('DOUBLE ÉLIMINATION', '+50 BONUS');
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
    bombSites: BombSite[],
    ctfFlags: CtfFlag[],
    playerFeetPos: THREE.Vector3,
    playerAlive: boolean,
    playerHoldingInteract: boolean,
    bots: BotEntity[]
  ): {
    playerZone: DominationZone | null;
    bombActionPrompt: string | null;
    playerCarryingFlag: boolean;
  } {
    let playerZone: DominationZone | null = null;
    let bombActionPrompt: string | null = null;
    let playerCarryingFlag = false;

    if (!this.matchActive) return { playerZone, bombActionPrompt, playerCarryingFlag };

    const now = performance.now() / 1000;
    this.killFeed = this.killFeed.filter((k) => now - k.time < 7.5);

    // --- MODE: BOMB (R6 SIEGE) ---
    if (this.mode === 'bomb') {
      bombActionPrompt = this.updateBombMode(
        dt,
        config,
        bombSites,
        playerFeetPos,
        playerAlive,
        playerHoldingInteract,
        bots
      );
      return { playerZone, bombActionPrompt, playerCarryingFlag };
    }

    // Standard match timer for TDM / Domination / CTF
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0) {
      const winner: Team | 'draw' =
        this.scores.alpha > this.scores.bravo
          ? 'alpha'
          : this.scores.bravo > this.scores.alpha
          ? 'bravo'
          : 'draw';
      this.finishMatch(winner);
      return { playerZone, bombActionPrompt, playerCarryingFlag };
    }

    if (this.mode === 'domination') {
      playerZone = this.updateDominationZones(
        dt,
        config,
        domZones,
        playerFeetPos,
        playerAlive,
        bots
      );
    } else if (this.mode === 'ctf') {
      playerCarryingFlag = this.updateCtfFlags(
        dt,
        config,
        ctfFlags,
        playerFeetPos,
        playerAlive,
        bots
      );
    }

    return { playerZone, bombActionPrompt, playerCarryingFlag };
  }

  private updateBombMode(
    dt: number,
    config: GameConfig,
    bombSites: BombSite[],
    playerFeetPos: THREE.Vector3,
    playerAlive: boolean,
    holdingF: boolean,
    bots: BotEntity[]
  ): string | null {
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);

    if (this.bombPhase === 'prep') {
      if (this.timeRemaining <= 0) {
        this.bombPhase = 'action';
        this.timeRemaining = 150;
        this.events.onBombPrepEnd();
        this.audio.playZoneCue(true);
        this.events.onBanner(
          'PHASE D’ACTION',
          config.playerTeam === 'alpha'
            ? 'INFILTREZ ET POSEZ LE DÉSAMORCEUR SUR A OU B [F]'
            : 'PROTÉGEZ LES SITES DE BOMBE A ET B'
        );
      }
      return null;
    }

    if (this.bombPhase === 'round_end') {
      if (this.timeRemaining <= 0) {
        if (
          this.scores.alpha >= config.roundsToWinBomb ||
          this.scores.bravo >= config.roundsToWinBomb
        ) {
          this.finishMatch(this.scores.alpha > this.scores.bravo ? 'alpha' : 'bravo');
        } else {
          this.bombRoundNumber++;
          this.events.onBombNextRound();
        }
      }
      return null;
    }

    // Check alive counts for elimination win condition
    let alphaAlive = config.playerTeam === 'alpha' && playerAlive ? 1 : 0;
    let bravoAlive = config.playerTeam === 'bravo' && playerAlive ? 1 : 0;
    for (const b of bots) {
      if (!b.alive) continue;
      if (b.team === 'alpha') alphaAlive++;
      else bravoAlive++;
    }

    if (this.bombPhase === 'action') {
      if (bravoAlive === 0) {
        this.endBombRound('alpha', 'TOUS LES DÉFENSEURS ÉLIMINÉS');
        return null;
      }
      if (alphaAlive === 0) {
        this.endBombRound('bravo', 'TOUS LES ATTAQUANTS ÉLIMINÉS');
        return null;
      }
      if (this.timeRemaining <= 0) {
        this.endBombRound('bravo', 'TEMPS ÉCOULÉ — BOMBES PROTÉGÉES');
        return null;
      }

      // Check Player Planting (Alpha Attack)
      if (config.playerTeam === 'alpha' && playerAlive) {
        const nearSite = bombSites.find(
          (s) =>
            Math.hypot(playerFeetPos.x - s.position.x, playerFeetPos.z - s.position.z) <= s.radius &&
            Math.abs(playerFeetPos.y - s.position.y) < 1.8
        );
        if (nearSite) {
          if (holdingF) {
            this.isPlantingOrDefusing = 'planting';
            this.plantProgress = Math.min(1, this.plantProgress + dt / 3.5);
            if (this.plantProgress >= 1) {
              this.triggerBombPlanted(nearSite, config.playerName || 'VOUS');
            }
          } else {
            this.isPlantingOrDefusing = 'none';
            this.plantProgress = Math.max(0, this.plantProgress - dt * 1.5);
          }
          return `MAINTENIR [F] POSER DÉSAMORCEUR — SITE ${nearSite.id} (${nearSite.name})`;
        }
      }

      // Allied AI attacker can also plant if standing inside a bomb site!
      for (const b of bots) {
        if (!b.alive || b.team !== 'alpha') continue;
        const near = bombSites.find(
          (s) =>
            Math.hypot(b.position.x - s.position.x, b.position.z - s.position.z) <= s.radius * 0.85 &&
            Math.abs(b.position.y - s.position.y) < 1.8
        );
        if (near) {
          this.plantProgress += dt / 5.0;
          if (this.plantProgress >= 1) {
            this.triggerBombPlanted(near, b.name);
            return null;
          }
        }
      }

      this.isPlantingOrDefusing = 'none';
      if (!holdingF) this.plantProgress = Math.max(0, this.plantProgress - dt * 0.8);
      return null;
    }

    // --- PLANTED PHASE (40s intense countdown!) ---
    if (this.bombPhase === 'planted' && this.plantedSite) {
      // Escalating electronic bomb beep + pulsing red glow!
      const beepInterval = this.timeRemaining < 10 ? 0.35 : this.timeRemaining < 20 ? 0.65 : 1.0;
      this.bombBeepAccum += dt;
      if (this.bombBeepAccum >= beepInterval) {
        this.bombBeepAccum = 0;
        this.audio.playSonarPing();
      }
      if (this.plantedSite.vialMat) {
        const pulse = 1.6 + Math.sin(performance.now() * 0.014) * 1.0;
        this.plantedSite.vialMat.emissiveIntensity = pulse;
      }

      if (bravoAlive === 0) {
        this.endBombRound('alpha', 'DÉFENSEURS ÉLIMINÉS — BOMBE DÉSAMORCÉE');
        return null;
      }
      if (this.timeRemaining <= 0) {
        this.endBombRound('alpha', 'DÉSAMORÇAGE TERMINÉ — VICTOIRE ATTAQUE');
        return null;
      }

      // Check Defender Player destroying defuser
      if (config.playerTeam === 'bravo' && playerAlive) {
        const d = Math.hypot(
          playerFeetPos.x - this.plantedSite.position.x,
          playerFeetPos.z - this.plantedSite.position.z
        );
        if (d <= this.plantedSite.radius && Math.abs(playerFeetPos.y - this.plantedSite.position.y) < 1.8) {
          if (holdingF) {
            this.isPlantingOrDefusing = 'defusing';
            this.plantProgress = Math.min(1, this.plantProgress + dt / 3.5);
            if (this.plantProgress >= 1) {
              this.endBombRound('bravo', 'DÉSAMORCEUR DÉTRUIT PAR LA DÉFENSE');
            }
          } else {
            this.isPlantingOrDefusing = 'none';
            this.plantProgress = Math.max(0, this.plantProgress - dt * 1.5);
          }
          return `MAINTENIR [F] DÉTRUIRE LE DÉSAMORCEUR — SITE ${this.plantedSite.id}`;
        }
      }

      // Defender AI destroys defuser if reaching site uncontested
      for (const b of bots) {
        if (!b.alive || b.team !== 'bravo') continue;
        const d = Math.hypot(
          b.position.x - this.plantedSite.position.x,
          b.position.z - this.plantedSite.position.z
        );
        if (d <= 2.4 && Math.abs(b.position.y - this.plantedSite.position.y) < 1.6) {
          this.plantProgress += dt / 5.5;
          if (this.plantProgress >= 1) {
            this.endBombRound('bravo', `DÉSAMORCEUR DÉTRUIT PAR ${b.name}`);
            return null;
          }
        }
      }

      this.isPlantingOrDefusing = 'none';
    }

    return null;
  }

  private triggerBombPlanted(site: BombSite, planterName: string): void {
    this.bombPhase = 'planted';
    this.plantedSite = site;
    this.plantProgress = 0;
    this.isPlantingOrDefusing = 'none';
    this.timeRemaining = 40;
    this.bombBeepAccum = 0;
    if (site.vialMat) {
      site.vialMat.color.setHex(0xff3b3b);
      site.vialMat.emissive.setHex(0xef4444);
    }
    if (site.light) site.light.color.setHex(0xef4444);
    this.audio.playZoneCue(true);
    this.events.onBanner(
      `DÉSAMORCEUR POSÉ — SITE ${site.id}`,
      `POSÉ PAR ${planterName} · DÉFENDEZ PENDANT 40 SECONDES !`
    );
  }

  private endBombRound(winner: Team, reason: string): void {
    this.bombPhase = 'round_end';
    this.timeRemaining = 4.2;
    this.scores[winner]++;
    this.plantProgress = 0;
    this.isPlantingOrDefusing = 'none';
    this.audio.playZoneCue(winner === 'alpha');
    this.events.onBanner(
      winner === 'alpha' ? 'MANCHE REMPORTÉE PAR ALPHA' : 'MANCHE REMPORTÉE PAR BRAVO',
      `${reason} (${this.scores.alpha} — ${this.scores.bravo})`
    );
  }

  private updateCtfFlags(
    dt: number,
    config: GameConfig,
    flags: CtfFlag[],
    playerFeetPos: THREE.Vector3,
    playerAlive: boolean,
    bots: BotEntity[]
  ): boolean {
    const t = performance.now() * 0.004;
    let playerCarrying = false;

    // Animate waving cloth vertex waves on visible flags!
    for (const fl of flags) {
      if (fl.clothMesh && fl.group?.visible) {
        const pos = fl.clothMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          pos.setZ(i, Math.sin(t + x * 4.5) * 0.12 * x);
        }
        pos.needsUpdate = true;
      }

      // Dropped flag auto-return timer (20s)
      if (fl.state === 'dropped') {
        fl.dropTimer -= dt;
        if (fl.dropTimer <= 0) {
          this.returnFlagHome(fl, 'RETOUR AUTOMATIQUE');
        }
      }
    }

    // Collect all live carriers (player + bots)
    const actors: { id: string; name: string; team: Team; pos: THREE.Vector3; bot?: BotEntity }[] = [];
    if (playerAlive) {
      actors.push({
        id: 'player',
        name: config.playerName || 'VOUS',
        team: config.playerTeam,
        pos: playerFeetPos
      });
    }
    for (const b of bots) {
      if (b.alive) {
        actors.push({ id: b.id, name: b.name, team: b.team, pos: b.position, bot: b });
      }
      b.backFlagMesh.visible = false;
    }

    for (const fl of flags) {
      // Sync carried flag position to carrier
      if (fl.state === 'carried' && fl.carrierId) {
        const carrier = actors.find((a) => a.id === fl.carrierId);
        if (!carrier) {
          fl.state = 'dropped';
          fl.carrierId = null;
          fl.carrierName = null;
          fl.dropTimer = 20;
          if (fl.group) {
            fl.group.position.copy(fl.position);
            fl.group.visible = true;
          }
          continue;
        }
        fl.position.copy(carrier.pos);
        if (fl.group) fl.group.visible = false;
        if (carrier.id === 'player') playerCarrying = true;
        if (carrier.bot) carrier.bot.backFlagMesh.visible = true;

        // Check Scoring Capture: Carrier reaches own team's HOME flag while own flag is HOME!
        const ownFlag = flags.find((f) => f.team === carrier.team);
        if (
          ownFlag &&
          ownFlag.state === 'home' &&
          carrier.pos.distanceTo(ownFlag.homePos) < 2.6
        ) {
          this.scores[carrier.team]++;
          const st = this.stats.get(carrier.id);
          if (st) {
            st.captures++;
            st.score += 250;
          }
          this.returnFlagHome(fl, `CAPTURÉ PAR ${carrier.name} !`, true);
          this.audio.playZoneCue(carrier.team === config.playerTeam);
          this.events.onBanner(
            `DRAPEAU CAPTURÉ PAR ${carrier.team.toUpperCase()} !`,
            `${carrier.name} MARQUE (+250 PTS) — ${this.scores.alpha} À ${this.scores.bravo}`
          );
          if (this.scores[carrier.team] >= config.scoreLimitCtf) {
            this.finishMatch(carrier.team);
            return playerCarrying;
          }
        }
      } else {
        // Flag is HOME or DROPPED -> check pickup or friendly return!
        for (const actor of actors) {
          if (actor.pos.distanceTo(fl.position) > 2.2) continue;
          if (actor.team !== fl.team) {
            // Enemy steals the flag!
            fl.state = 'carried';
            fl.carrierId = actor.id;
            fl.carrierName = actor.name;
            if (fl.group) fl.group.visible = false;
            this.audio.playZoneCue(actor.team === config.playerTeam);
            this.events.onBanner(
              `DRAPEAU ${fl.team.toUpperCase()} VOLÉ !`,
              `${actor.name} EMPORTE LE DRAPEAU VERS SA BASE`
            );
            break;
          } else if (fl.state === 'dropped') {
            // Teammate returns dropped flag instantly!
            this.returnFlagHome(fl, `RENVOYÉ PAR ${actor.name}`);
            this.audio.playZoneCue(true);
            break;
          }
        }
      }
    }

    return playerCarrying;
  }

  private returnFlagHome(fl: CtfFlag, reason: string, silentBanner = false): void {
    fl.state = 'home';
    fl.carrierId = null;
    fl.carrierName = null;
    fl.dropTimer = 0;
    fl.position.copy(fl.homePos);
    if (fl.group) {
      fl.group.position.copy(fl.homePos);
      fl.group.visible = true;
    }
    if (!silentBanner) {
      this.events.onBanner(`DRAPEAU ${fl.team.toUpperCase()} À LA BASE`, reason);
    }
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

      if (playerAlive) {
        const horiz = Math.hypot(playerFeetPos.x - z.position.x, playerFeetPos.z - z.position.z);
        const vert = Math.abs(playerFeetPos.y - z.position.y);
        if (horiz <= z.radius && vert < 1.8) {
          if (config.playerTeam === 'alpha') {
            alphaCount++;
            alphaIds.push('player');
          } else {
            bravoCount++;
            bravoIds.push('player');
          }
          playerCurrentZone = z;
        }
      }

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

            if (dominant === config.playerTeam) {
              this.audio.playZoneCue(true);
              this.events.onBanner(`ZONE ${z.id} SÉCURISÉE`, `${z.name} (${z.floorLabel}) — +150 PTS`);
            } else if (prevOwner === config.playerTeam) {
              this.audio.playZoneCue(false);
              this.events.onBanner(`PERTE DE LA ZONE ${z.id} !`, `L'ENNEMI CONTRÔLE ${z.name}`);
            }
          }
        } else if (!dominant && z.progress > 0) {
          z.progress = Math.max(0, z.progress - dt * 0.14);
          if (z.progress === 0) z.capturingTeam = null;
        }
      }

      if (z.beaconMesh) {
        const mat = z.beaconMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = z.contested ? 0.16 + Math.sin(performance.now() * 0.015) * 0.07 : 0.085;
      }
    }

    this.domTickAccum += dt;
    if (this.domTickAccum >= 1.0) {
      this.domTickAccum -= 1.0;
      for (const z of domZones) {
        if (z.owner === 'alpha') this.scores.alpha++;
        else if (z.owner === 'bravo') this.scores.bravo++;
      }
      if (this.scores.alpha >= config.scoreLimitDom) this.finishMatch('alpha');
      else if (this.scores.bravo >= config.scoreLimitDom) this.finishMatch('bravo');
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
