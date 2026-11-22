import Peer, { DataConnection } from 'peerjs';
import {
  DestructionNetEvent,
  GameMode,
  LobbyPlayer,
  MapId,
  OnlineRole,
  Team
} from '../types';

export type NetMessage =
  | { type: 'hello'; name: string; operatorId: string; team: Team }
  | { type: 'switch_team'; peerId: string; team: Team }
  | {
      type: 'lobby_state';
      roomCode: string;
      mapId: MapId;
      mode: GameMode;
      fillBots: boolean;
      players: LobbyPlayer[];
    }
  | { type: 'start_match'; mapId: MapId; mode: GameMode; fillBots: boolean; players: LobbyPlayer[] }
  | {
      type: 'player_state';
      peerId: string;
      pos: [number, number, number];
      yaw: number;
      crouched: boolean;
      alive: boolean;
      hp: number;
      carryingFlag: boolean;
    }
  | {
      type: 'shot';
      peerId: string;
      from: [number, number, number];
      to: [number, number, number];
      category: string;
      suppressed: boolean;
    }
  | {
      type: 'hit';
      targetPeerId: string;
      attackerPeerId: string;
      attackerName: string;
      attackerTeam: Team;
      damage: number;
      headshot: boolean;
      wallbang: boolean;
      weapon: string;
      src: [number, number, number];
    }
  | { type: 'destruction'; evt: DestructionNetEvent }
  | {
      type: 'mode_sync';
      scores: { alpha: number; bravo: number };
      timeRemaining: number;
    }
  | { type: 'chat'; from: string; team: Team; text: string }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number };

export interface NetworkCallbacks {
  onStatus: (status: string, connected: boolean) => void;
  onLobbyUpdate: (roomCode: string, mapId: MapId, mode: GameMode, fillBots: boolean, players: LobbyPlayer[]) => void;
  onStartMatch: (mapId: MapId, mode: GameMode, fillBots: boolean, players: LobbyPlayer[]) => void;
  onRemoteState: (msg: Extract<NetMessage, { type: 'player_state' }>) => void;
  onRemoteShot: (msg: Extract<NetMessage, { type: 'shot' }>) => void;
  onRemoteHit: (msg: Extract<NetMessage, { type: 'hit' }>) => void;
  onRemoteDestruction: (evt: DestructionNetEvent) => void;
  onModeSync: (scores: { alpha: number; bravo: number }, timeRemaining: number) => void;
  onChat: (from: string, team: Team, text: string) => void;
}

const PEER_PREFIX = 'breachzero-';

export class NetworkManager {
  public role: OnlineRole = 'offline';
  public roomCode = '';
  public myPeerId = '';
  public pingMs = 0;
  public players: LobbyPlayer[] = [];

  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private hostConn: DataConnection | null = null;
  private cb: NetworkCallbacks;

  private hostSettings: { mapId: MapId; mode: GameMode; fillBots: boolean } = {
    mapId: 'villa_kilo',
    mode: 'domination',
    fillBots: true
  };
  private pingInterval: number | null = null;

  constructor(cb: NetworkCallbacks) {
    this.cb = cb;
  }

  public isOnline(): boolean {
    return this.role !== 'offline';
  }

  public disconnect(): void {
    if (this.pingInterval) {
      window.clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.connections.forEach((c) => c.close());
    this.connections.clear();
    if (this.hostConn) {
      this.hostConn.close();
      this.hostConn = null;
    }
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = '';
    this.myPeerId = '';
    this.players = [];
    this.pingMs = 0;
    this.cb.onStatus('HORS-LIGNE (SOLO / BOTS)', false);
  }

  public hostRoom(
    playerName: string,
    operatorId: string,
    team: Team,
    mapId: MapId,
    mode: GameMode,
    fillBots = true
  ): void {
    this.disconnect();
    const digits = String(Math.floor(1000 + Math.random() * 9000));
    this.roomCode = `BZ-${digits}`;
    const peerId = `${PEER_PREFIX}${digits}`;
    this.role = 'host';
    this.hostSettings = { mapId, mode, fillBots };
    this.cb.onStatus(`CRÉATION DU SALON ${this.roomCode}...`, false);

    this.peer = new Peer(peerId, { debug: 0 });

    this.peer.on('open', (id) => {
      this.myPeerId = id;
      this.players = [
        {
          peerId: id,
          name: playerName || 'HÔTE',
          team,
          operatorId,
          isHost: true,
          pingMs: 0
        }
      ];
      this.cb.onStatus(`SALON OUVERT : ${this.roomCode} (EN ATTENTE DE JOUEURS)`, true);
      this.emitLobbyUpdate();
    });

    this.peer.on('connection', (conn) => {
      this.bindHostConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.cb.onStatus(`ERREUR RÉSEAU : ${err.type || err.message}`, false);
    });
  }

  public joinRoom(rawCode: string, playerName: string, operatorId: string, team: Team): void {
    const clean = rawCode.trim().toUpperCase().replace(/^BZ-?/, '');
    if (clean.length < 4) {
      this.cb.onStatus('CODE SALON INVALIDE (EX: BZ-4829)', false);
      return;
    }

    this.disconnect();
    this.roomCode = `BZ-${clean}`;
    this.role = 'client';
    this.cb.onStatus(`CONNEXION AU SALON ${this.roomCode}...`, false);

    this.peer = new Peer({ debug: 0 });

    this.peer.on('open', (id) => {
      this.myPeerId = id;
      const targetId = `${PEER_PREFIX}${clean}`;
      const conn = this.peer!.connect(targetId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        this.cb.onStatus(`CONNECTÉ AU SALON ${this.roomCode}`, true);
        conn.send({
          type: 'hello',
          name: playerName || 'OPÉRATEUR',
          operatorId,
          team
        } satisfies NetMessage);

        this.pingInterval = window.setInterval(() => {
          if (conn.open) conn.send({ type: 'ping', ts: performance.now() } satisfies NetMessage);
        }, 2500);
      });

      conn.on('data', (raw) => this.handleClientMessage(raw as NetMessage));
      conn.on('close', () => {
        this.cb.onStatus('HÔTE DÉCONNECTÉ', false);
        this.disconnect();
      });
      conn.on('error', () => {
        this.cb.onStatus(`IMPOSSIBLE DE REJOINDRE ${this.roomCode}`, false);
      });
    });

    this.peer.on('error', (err) => {
      this.cb.onStatus(`ERREUR CONNEXION : ${err.type || err.message}`, false);
    });
  }

  public updateHostSettings(mapId: MapId, mode: GameMode, fillBots: boolean, hostOpId: string, hostTeam: Team): void {
    if (this.role !== 'host') return;
    this.hostSettings = { mapId, mode, fillBots };
    const me = this.players.find((p) => p.peerId === this.myPeerId);
    if (me) {
      me.operatorId = hostOpId;
      me.team = hostTeam;
    }
    this.emitLobbyUpdate();
  }

  public broadcastStartMatch(): void {
    if (this.role !== 'host') return;
    const msg: NetMessage = {
      type: 'start_match',
      mapId: this.hostSettings.mapId,
      mode: this.hostSettings.mode,
      fillBots: this.hostSettings.fillBots,
      players: this.players
    };
    this.broadcast(msg);
  }

  public requestSwitchTeam(team: Team): void {
    if (this.role === 'host') {
      const me = this.players.find((p) => p.peerId === this.myPeerId);
      if (me) {
        me.team = team;
        this.emitLobbyUpdate();
      }
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send({ type: 'switch_team', peerId: this.myPeerId, team } satisfies NetMessage);
    }
  }

  public sendChat(from: string, team: Team, text: string): void {
    const clean = text.trim().slice(0, 110);
    if (!clean) return;
    const msg: NetMessage = { type: 'chat', from, team, text: clean };
    this.send(msg);
    this.cb.onChat(from, team, clean);
  }

  public send(msg: NetMessage): void {
    if (this.role === 'host') {
      this.broadcast(msg);
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send(msg);
    }
  }

  private broadcast(msg: NetMessage, excludePeerId?: string): void {
    this.connections.forEach((conn, id) => {
      if (id !== excludePeerId && conn.open) {
        conn.send(msg);
      }
    });
  }

  private emitLobbyUpdate(): void {
    const msg: NetMessage = {
      type: 'lobby_state',
      roomCode: this.roomCode,
      mapId: this.hostSettings.mapId,
      mode: this.hostSettings.mode,
      fillBots: this.hostSettings.fillBots,
      players: this.players
    };
    this.broadcast(msg);
    this.cb.onLobbyUpdate(
      this.roomCode,
      this.hostSettings.mapId,
      this.hostSettings.mode,
      this.hostSettings.fillBots,
      this.players
    );
  }

  private bindHostConnection(conn: DataConnection): void {
    this.connections.set(conn.peer, conn);

    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      if (msg.type === 'hello') {
        const alphaCnt = this.players.filter((p) => p.team === 'alpha').length;
        const bravoCnt = this.players.filter((p) => p.team === 'bravo').length;
        const autoTeam: Team = alphaCnt <= bravoCnt ? 'alpha' : 'bravo';
        this.players = this.players.filter((p) => p.peerId !== conn.peer);
        this.players.push({
          peerId: conn.peer,
          name: msg.name.slice(0, 16),
          team: autoTeam,
          operatorId: msg.operatorId,
          isHost: false
        });
        this.emitLobbyUpdate();
      } else if (msg.type === 'switch_team') {
        const p = this.players.find((pl) => pl.peerId === conn.peer);
        if (p) {
          p.team = msg.team;
          this.emitLobbyUpdate();
        }
      } else if (msg.type === 'ping') {
        conn.send({ type: 'pong', ts: msg.ts } satisfies NetMessage);
      } else {
        // Relay gameplay packets to all other clients + handle locally on host!
        this.broadcast(msg, conn.peer);
        this.dispatchGameplayMessage(msg);
      }
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
      this.players = this.players.filter((p) => p.peerId !== conn.peer);
      this.emitLobbyUpdate();
    });
  }

  private handleClientMessage(msg: NetMessage): void {
    if (msg.type === 'pong') {
      this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
      return;
    }
    if (msg.type === 'lobby_state') {
      this.players = msg.players;
      this.cb.onLobbyUpdate(msg.roomCode, msg.mapId, msg.mode, msg.fillBots, msg.players);
      return;
    }
    if (msg.type === 'start_match') {
      this.players = msg.players;
      this.cb.onStartMatch(msg.mapId, msg.mode, msg.fillBots, msg.players);
      return;
    }
    this.dispatchGameplayMessage(msg);
  }

  private dispatchGameplayMessage(msg: NetMessage): void {
    if (msg.type === 'player_state') this.cb.onRemoteState(msg);
    else if (msg.type === 'shot') this.cb.onRemoteShot(msg);
    else if (msg.type === 'hit') this.cb.onRemoteHit(msg);
    else if (msg.type === 'destruction') this.cb.onRemoteDestruction(msg.evt);
    else if (msg.type === 'mode_sync') this.cb.onModeSync(msg.scores, msg.timeRemaining);
    else if (msg.type === 'chat') this.cb.onChat(msg.from, msg.team, msg.text);
  }
}
