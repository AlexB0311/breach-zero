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
  | {
      type: 'bots_sync';
      bots: {
        id: string;
        name: string;
        team: Team;
        operatorId: string;
        pos: [number, number, number];
        yaw: number;
        crouched: boolean;
        alive: boolean;
        hp: number;
      }[];
    }
  | { type: 'chat'; from: string; team: Team; text: string }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number };

export interface NetworkCallbacks {
  onStatus: (status: string, connected: boolean) => void;
  onLobbyUpdate: (roomCode: string, mapId: MapId, mode: GameMode, fillBots: boolean, players: LobbyPlayer[]) => void;
  onStartMatch: (mapId: MapId, mode: GameMode, fillBots: boolean, players: LobbyPlayer[]) => void;
  onRemoteState: (msg: Extract<NetMessage, { type: 'player_state' }>) => void;
  onRemoteBotsSync?: (msg: Extract<NetMessage, { type: 'bots_sync' }>) => void;
  onRemoteShot: (msg: Extract<NetMessage, { type: 'shot' }>) => void;
  onRemoteHit: (msg: Extract<NetMessage, { type: 'hit' }>) => void;
  onRemoteDestruction: (evt: DestructionNetEvent) => void;
  onModeSync: (scores: { alpha: number; bravo: number }, timeRemaining: number) => void;
  onChat: (from: string, team: Team, text: string) => void;
}

const PEER_PREFIX = 'breachzero-v4-';

const PEER_OPTIONS = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  secure: true,
  pingInterval: 5000,
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turns:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ],
    iceCandidatePoolSize: 8
  }
};

/**
 * Tout message d'un autre joueur est nettoyé avant d'entrer dans le jeu : l'interface écrit
 * les noms en HTML, un nom piégé ne doit jamais y devenir une balise.
 * Le texte du chat garde sa ponctuation : il est affiché en texte brut.
 */
export function cleanNetMessage(raw: unknown): NetMessage | null {
  if (!raw || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') return null;
  const isChat = (raw as { type: string }).type === 'chat';
  const clean = (value: unknown, depth: number, key = ''): unknown => {
    if (typeof value === 'string') {
      const cut = value.slice(0, 200);
      return isChat && key === 'text' ? cut : cut.replace(/[<>&"'`]/g, '');
    }
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
    if (depth > 8) return null;
    if (Array.isArray(value)) return value.slice(0, 2000).map((v) => clean(v, depth + 1));
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value)) {
      if (k !== '__proto__') out[k] = clean((value as Record<string, unknown>)[k], depth + 1, k);
    }
    return out;
  };
  return clean(raw, 0) as NetMessage;
}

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
    mapId: 'alpine_chalet',
    mode: 'domination',
    fillBots: true
  };
  private pingInterval: number | null = null;
  private joinTimeout: number | null = null;

  constructor(cb: NetworkCallbacks) {
    this.cb = cb;
  }

  /**
   * True ONLY when an active signaling/host connection is actually open (never true after a failed join!).
   */
  public isOnline(): boolean {
    if (this.role === 'host') return Boolean(this.peer && !this.peer.destroyed && this.myPeerId);
    if (this.role === 'client') return Boolean(this.hostConn && this.hostConn.open);
    return false;
  }

  private cleanupSocketState(): void {
    if (this.pingInterval) {
      window.clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.joinTimeout) {
      window.clearTimeout(this.joinTimeout);
      this.joinTimeout = null;
    }
    this.connections.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.connections.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = '';
    this.myPeerId = '';
    this.players = [];
    this.pingMs = 0;
  }

  public disconnect(statusMsg = 'HORS-LIGNE (SOLO / BOTS)'): void {
    this.cleanupSocketState();
    this.cb.onStatus(statusMsg, false);
  }

  public hostRoom(
    playerName: string,
    operatorId: string,
    team: Team,
    mapId: MapId,
    mode: GameMode,
    fillBots = true,
    retryCount = 0
  ): void {
    this.cleanupSocketState();
    const digits = String(Math.floor(1000 + Math.random() * 9000));
    this.roomCode = `BZ-${digits}`;
    const peerId = `${PEER_PREFIX}${digits}`;
    this.role = 'host';
    this.hostSettings = { mapId, mode, fillBots };
    this.cb.onStatus(`CRÉATION DU SALON ${this.roomCode}...`, false);

    this.peer = new Peer(peerId, PEER_OPTIONS);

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
      this.cb.onStatus(`SALON OUVERT : ${this.roomCode} (PARTAGEZ CE CODE)`, true);
      this.emitLobbyUpdate();
    });

    this.peer.on('connection', (conn) => {
      this.bindHostConnection(conn);
    });

    this.peer.on('disconnected', () => {
      if (this.peer && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
    });

    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id' && retryCount < 3) {
        this.hostRoom(playerName, operatorId, team, mapId, mode, fillBots, retryCount + 1);
        return;
      }
      this.disconnect(`ERREUR RÉSEAU (${err.type || err.message}) · RETOUR HORS-LIGNE`);
    });
  }

  public joinRoom(rawCode: string, playerName: string, operatorId: string, team: Team): void {
    const clean = rawCode
      .trim()
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '')
      .replace(/^BZ/, '');
    if (clean.length < 4) {
      this.cb.onStatus('CODE SALON INVALIDE (EX : BZ-4829 ou 4829)', false);
      return;
    }

    this.cleanupSocketState();
    const targetCode = `BZ-${clean}`;
    this.roomCode = targetCode;
    this.role = 'client';
    this.cb.onStatus(`CONNEXION AU SALON ${targetCode}...`, false);

    this.joinTimeout = window.setTimeout(() => {
      if (this.role === 'client' && (!this.hostConn || !this.hostConn.open)) {
        this.disconnect(`DÉLAI DÉPASSÉ POUR ${targetCode} (VÉRIFIEZ LE CODE ET QUE L'HÔTE EST OUVERT)`);
      }
    }, 12000);

    this.peer = new Peer(PEER_OPTIONS);

    this.peer.on('open', (id) => {
      this.myPeerId = id;
      const targetId = `${PEER_PREFIX}${clean}`;
      const conn = this.peer!.connect(targetId, { reliable: true, serialization: 'json' });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.joinTimeout) {
          window.clearTimeout(this.joinTimeout);
          this.joinTimeout = null;
        }
        this.cb.onStatus(`CONNECTÉ AU SALON ${targetCode}`, true);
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

      conn.on('data', (raw) => {
        const msg = cleanNetMessage(raw);
        if (msg) this.handleClientMessage(msg);
      });
      conn.on('close', () => {
        this.disconnect('HÔTE DÉCONNECTÉ · RETOUR HORS-LIGNE');
      });
      conn.on('error', () => {
        this.disconnect(`IMPOSSIBLE DE REJOINDRE ${targetCode}`);
      });
    });

    this.peer.on('error', (err) => {
      const msg =
        err.type === 'peer-unavailable'
          ? `SALON ${targetCode} INTROUVABLE (VÉRIFIEZ LE CODE)`
          : `ERREUR CONNEXION : ${err.type || err.message}`;
      this.disconnect(msg);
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
      const msg = cleanNetMessage(raw);
      if (!msg) return;
      if (msg.type === 'hello') {
        const alphaCnt = this.players.filter((p) => p.team === 'alpha').length;
        const bravoCnt = this.players.filter((p) => p.team === 'bravo').length;
        const autoTeam: Team = alphaCnt <= bravoCnt ? 'alpha' : 'bravo';
        this.players = this.players.filter((p) => p.peerId !== conn.peer);
        this.players.push({
          peerId: conn.peer,
          name: String(msg.name ?? '').slice(0, 16) || 'OPÉRATEUR',
          team: autoTeam,
          operatorId: String(msg.operatorId ?? ''),
          isHost: false
        });
        this.emitLobbyUpdate();
      } else if (msg.type === 'switch_team') {
        const p = this.players.find((pl) => pl.peerId === conn.peer);
        if (p && (msg.team === 'alpha' || msg.team === 'bravo')) {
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
    else if (msg.type === 'bots_sync') this.cb.onRemoteBotsSync?.(msg);
    else if (msg.type === 'shot') this.cb.onRemoteShot(msg);
    else if (msg.type === 'hit') this.cb.onRemoteHit(msg);
    else if (msg.type === 'destruction') this.cb.onRemoteDestruction(msg.evt);
    else if (msg.type === 'mode_sync') this.cb.onModeSync(msg.scores, msg.timeRemaining);
    else if (msg.type === 'chat') this.cb.onChat(String(msg.from).slice(0, 16), msg.team, String(msg.text).slice(0, 110));
  }
}
