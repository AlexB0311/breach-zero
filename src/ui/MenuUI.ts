import { Difficulty, GameConfig, GameMode, GraphicsQuality, LobbyPlayer, MapId, Team } from '../types';
import { OPERATORS, getOperatorById } from '../config/operators';
import { MAPS } from '../map/MapBuilder';

export interface MenuCallbacks {
  onDeploy: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuitToMenu: () => void;
  onConfigChanged: () => void;
  onMapChanged: (mapId: MapId) => void;
  onHostOnline: (playerName: string, fillBots: boolean) => void;
  onJoinOnline: (code: string, playerName: string) => void;
  onLeaveOnline: () => void;
  onStartOnlineMatch: () => void;
}

export class MenuUI {
  private elMainMenu = document.getElementById('main-menu')!;
  private elPause = document.getElementById('pause-menu')!;
  private elSettings = document.getElementById('settings-modal')!;
  private elControls = document.getElementById('controls-modal')!;
  private elOnline = document.getElementById('online-modal')!;
  private elMatchEnd = document.getElementById('match-end')!;
  private elLock = document.getElementById('lock-overlay')!;
  private elLoading = document.getElementById('loading-screen')!;
  private elLoadingStatus = document.getElementById('loading-status')!;
  private elLoadingFill = document.getElementById('loading-fill')!;
  private elGpuInfo = document.getElementById('menu-gpu-info')!;
  private elDeployBtn = document.getElementById('btn-deploy')!;
  private elOnlinePill = document.getElementById('btn-open-online')!;

  private config: GameConfig;
  private cb: MenuCallbacks;

  constructor(config: GameConfig, cb: MenuCallbacks) {
    this.config = config;
    this.cb = cb;
    this.bindMainMenu();
    this.bindOnlineModal();
    this.bindModals();
    this.syncSettingsUI();
  }

  public setLoadingProgress(percent: number, label: string): void {
    this.elLoadingFill.style.width = `${Math.round(percent)}%`;
    this.elLoadingStatus.textContent = label;
  }

  public hideLoading(gpuName: string): void {
    this.elGpuInfo.textContent = `${gpuName} · RAPIER3D`;
    this.elLoading.classList.add('hidden');
  }

  public showMainMenu(visible: boolean): void {
    this.elMainMenu.classList.toggle('hidden', !visible);
  }

  public showPause(visible: boolean): void {
    this.elPause.classList.toggle('hidden', !visible);
  }

  public showLockPrompt(visible: boolean): void {
    this.elLock.classList.toggle('hidden', !visible);
  }

  public hideOnlineModal(): void {
    this.elOnline.classList.add('hidden');
  }

  public setOnlineStatus(status: string, connected: boolean, roomCode = '', isHost = false): void {
    document.getElementById('net-status')!.textContent = status;
    const roomRow = document.getElementById('net-room-row')!;
    roomRow.classList.toggle('hidden', !roomCode);
    if (roomCode) document.getElementById('net-room-code')!.textContent = roomCode;

    document.getElementById('btn-net-start')!.classList.toggle('hidden', !(connected && isHost));
    document.getElementById('btn-net-leave')!.classList.toggle('hidden', !connected && !roomCode);

    this.elOnlinePill.classList.toggle('active', connected);
    this.elOnlinePill.textContent = connected ? `● EN LIGNE (${roomCode})` : '● MULTI EN LIGNE';
  }

  public updateLobbyPlayers(players: LobbyPlayer[]): void {
    const box = document.getElementById('net-players-list')!;
    if (players.length === 0) {
      box.innerHTML = 'Aucun salon actif.';
      return;
    }
    box.innerHTML = players
      .map(
        (p) =>
          `<div class="lobby-peer ${p.team}">` +
          `<span>${p.name} ${p.isHost ? '(HÔTE)' : ''}</span>` +
          `<span>${p.team.toUpperCase()} · ${p.operatorId.toUpperCase()}</span></div>`
      )
      .join('');
  }

  public showMatchEnd(
    won: boolean,
    draw: boolean,
    mode: GameMode,
    scoreA: number,
    scoreB: number,
    playerKills: number,
    playerDeaths: number,
    playerCaps: number
  ): void {
    const tag = document.getElementById('end-mode-tag')!;
    const title = document.getElementById('end-title')!;
    const sA = document.getElementById('end-score-a')!;
    const sB = document.getElementById('end-score-b')!;
    const stats = document.getElementById('end-stats')!;

    const labels: Record<GameMode, string> = {
      domination: 'CONQUÊTE DE ZONE TERMINÉE',
      tdm: 'MATCH À MORT TERMINÉ',
      bomb: 'OPÉRATION BOMBE TERMINÉE',
      ctf: 'CAPTURE DE DRAPEAU TERMINÉE'
    };
    tag.textContent = labels[mode];
    title.textContent = draw ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE';
    title.className = `end-title ${won ? 'win' : 'lose'}`;
    sA.textContent = String(scoreA);
    sB.textContent = String(scoreB);
    const kd = (playerKills / Math.max(1, playerDeaths)).toFixed(2);
    stats.textContent = `VOS STATS : ${playerKills} ÉLIMINATIONS · ${playerDeaths} MORTS (K/D ${kd}) · ${playerCaps} OBJECTIFS`;
    this.elMatchEnd.classList.remove('hidden');
  }

  public hideMatchEnd(): void {
    this.elMatchEnd.classList.add('hidden');
  }

  private updateDeployLabel(): void {
    const mp = MAPS.find((m) => m.id === this.config.mapId);
    this.elDeployBtn.textContent = `DÉPLOYER SUR ${mp?.name ?? 'VILLA KILO'}`;
  }

  private bindMainMenu(): void {
    // 3 Elaborate Map Selector Cards (with live 3D background preview switch!)
    const mapBox = document.getElementById('menu-maps')!;
    mapBox.innerHTML = '';
    for (const m of MAPS) {
      const btn = document.createElement('button');
      btn.className = `map-card ${m.id === this.config.mapId ? 'active' : ''}`;
      btn.dataset.map = m.id;
      btn.innerHTML = `<span class="mp-tag">${m.tag}</span><strong>${m.name}</strong><small>${m.subtitle}</small>`;
      btn.addEventListener('click', () => {
        if (this.config.mapId === m.id) return;
        this.config.mapId = m.id;
        mapBox.querySelectorAll('.map-card').forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        this.updateDeployLabel();
        this.cb.onMapChanged(m.id);
        this.cb.onConfigChanged();
      });
      mapBox.appendChild(btn);
    }
    this.updateDeployLabel();

    // 4 Modes Selector (Domination, TDM, Bomb R6, CTF)
    const modeBtns = document.querySelectorAll('#menu-modes .mode-card');
    modeBtns.forEach((btn) => {
      const m = btn.getAttribute('data-mode') as GameMode;
      btn.classList.toggle('active', m === this.config.mode);
      btn.addEventListener('click', () => {
        this.config.mode = m;
        modeBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    // 6 Operator Cards
    const grid = document.getElementById('menu-operators')!;
    grid.innerHTML = '';
    for (const op of OPERATORS) {
      const card = document.createElement('button');
      card.className = `op-card ${op.id === this.config.operatorId ? 'active' : ''}`;
      card.dataset.op = op.id;
      card.innerHTML =
        `<div class="mini-hex" style="background:${op.color}">${op.icon}</div>` +
        `<div><div class="op-nm">${op.codename}</div><div class="op-wp">${op.primary.name.split(' ')[0]}</div></div>`;
      card.addEventListener('click', () => {
        this.config.operatorId = op.id;
        grid.querySelectorAll('.op-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');
        this.renderOperatorDetail();
        this.cb.onConfigChanged();
      });
      grid.appendChild(card);
    }
    this.renderOperatorDetail();

    // Team / Side selector (Attack Alpha vs Defense Bravo)
    const teamBtns = document.querySelectorAll('#menu-team .seg');
    teamBtns.forEach((btn) => {
      const t = btn.getAttribute('data-v') as Team;
      btn.classList.toggle('active', t === this.config.playerTeam);
      btn.addEventListener('click', () => {
        this.config.playerTeam = t;
        teamBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    // Difficulty
    const diffBtns = document.querySelectorAll('#menu-diff .seg');
    diffBtns.forEach((btn) => {
      const v = Number(btn.getAttribute('data-v')) as Difficulty;
      btn.classList.toggle('active', v === this.config.difficulty);
      btn.addEventListener('click', () => {
        this.config.difficulty = v;
        diffBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    // Squad size
    const botBtns = document.querySelectorAll('#menu-bots .seg');
    botBtns.forEach((btn) => {
      const v = Number(btn.getAttribute('data-v'));
      btn.classList.toggle('active', v === this.config.botsPerTeam);
      btn.addEventListener('click', () => {
        this.config.botsPerTeam = v;
        botBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    this.elDeployBtn.addEventListener('click', () => this.cb.onDeploy());
    this.elOnlinePill.addEventListener('click', () => this.elOnline.classList.remove('hidden'));
    document.getElementById('btn-open-settings')!.addEventListener('click', () => {
      this.syncSettingsUI();
      this.elSettings.classList.remove('hidden');
    });
    document.getElementById('btn-open-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });
  }

  private bindOnlineModal(): void {
    const nameInp = document.getElementById('net-player-name') as HTMLInputElement;
    nameInp.value = this.config.playerName || 'ALPHA-1';
    nameInp.addEventListener('input', () => {
      this.config.playerName = nameInp.value.trim().toUpperCase() || 'ALPHA-1';
      this.cb.onConfigChanged();
    });

    const fillChk = document.getElementById('net-fill-bots') as HTMLInputElement;

    document.getElementById('btn-net-host')!.addEventListener('click', () => {
      this.config.playerName = nameInp.value.trim().toUpperCase() || 'ALPHA-1';
      this.cb.onHostOnline(this.config.playerName, fillChk.checked);
    });

    document.getElementById('btn-net-join')!.addEventListener('click', () => {
      const code = (document.getElementById('net-join-code') as HTMLInputElement).value;
      this.config.playerName = nameInp.value.trim().toUpperCase() || 'OPÉRATEUR';
      this.cb.onJoinOnline(code, this.config.playerName);
    });

    document.getElementById('btn-copy-code')!.addEventListener('click', () => {
      const code = document.getElementById('net-room-code')!.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      const b = document.getElementById('btn-copy-code')!;
      b.textContent = 'COPIÉ !';
      setTimeout(() => (b.textContent = 'COPIER'), 1400);
    });

    document.getElementById('btn-net-start')!.addEventListener('click', () => {
      this.hideOnlineModal();
      this.cb.onStartOnlineMatch();
    });

    document.getElementById('btn-net-leave')!.addEventListener('click', () => {
      this.cb.onLeaveOnline();
    });

    document.getElementById('btn-online-close')!.addEventListener('click', () => {
      this.hideOnlineModal();
    });
  }

  private renderOperatorDetail(): void {
    const op = getOperatorById(this.config.operatorId);
    const el = document.getElementById('menu-op-detail')!;
    el.innerHTML =
      `<b>${op.codename}</b> — ${op.role}<br>` +
      `Armes : <b>${op.primary.name}</b> + ${op.secondary.name} · ` +
      `Gadget : <b>${op.gadget.name}</b> (${op.gadget.count}×) · Grenade : ${op.throwable.name}`;
  }

  private bindModals(): void {
    document.getElementById('btn-resume')!.addEventListener('click', () => this.cb.onResume());
    document.getElementById('btn-restart')!.addEventListener('click', () => this.cb.onRestart());
    document.getElementById('btn-quit-menu')!.addEventListener('click', () => this.cb.onQuitToMenu());
    document.getElementById('btn-pause-settings')!.addEventListener('click', () => {
      this.syncSettingsUI();
      this.elSettings.classList.remove('hidden');
    });
    document.getElementById('btn-pause-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });

    document.getElementById('btn-end-replay')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onRestart();
    });
    document.getElementById('btn-end-menu')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onQuitToMenu();
    });

    const bindRange = (id: string, valId: string, fmt: (n: number) => string, apply: (n: number) => void) => {
      const inp = document.getElementById(id) as HTMLInputElement;
      const lbl = document.getElementById(valId)!;
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        lbl.textContent = fmt(v);
        apply(v);
        this.cb.onConfigChanged();
      });
    };

    bindRange('cfg-sens', 'val-sens', (n) => n.toFixed(2), (n) => (this.config.sensitivity = n));
    bindRange('cfg-ads', 'val-ads', (n) => n.toFixed(2), (n) => (this.config.adsSensitivity = n));
    bindRange('cfg-fov', 'val-fov', (n) => `${Math.round(n)}°`, (n) => (this.config.fov = Math.round(n)));
    bindRange('cfg-vol', 'val-vol', (n) => `${Math.round(n * 100)}%`, (n) => (this.config.volume = n));

    const qualBtns = document.querySelectorAll('#cfg-qual .seg');
    qualBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.config.quality = Number(btn.getAttribute('data-v')) as GraphicsQuality;
        qualBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    const kbBtns = document.querySelectorAll('#cfg-kb .seg');
    kbBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.config.azerty = btn.getAttribute('data-v') === '1';
        kbBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    (document.getElementById('cfg-hold-ads') as HTMLInputElement).addEventListener('change', (e) => {
      this.config.holdAds = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });
    (document.getElementById('cfg-inv-y') as HTMLInputElement).addEventListener('change', (e) => {
      this.config.invertY = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });
    (document.getElementById('cfg-fps') as HTMLInputElement).addEventListener('change', (e) => {
      this.config.showFps = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });

    document.getElementById('btn-settings-close')!.addEventListener('click', () => {
      this.elSettings.classList.add('hidden');
    });
    document.getElementById('btn-controls-close')!.addEventListener('click', () => {
      this.elControls.classList.add('hidden');
    });
  }

  private syncSettingsUI(): void {
    (document.getElementById('cfg-sens') as HTMLInputElement).value = String(this.config.sensitivity);
    document.getElementById('val-sens')!.textContent = this.config.sensitivity.toFixed(2);
    (document.getElementById('cfg-ads') as HTMLInputElement).value = String(this.config.adsSensitivity);
    document.getElementById('val-ads')!.textContent = this.config.adsSensitivity.toFixed(2);
    (document.getElementById('cfg-fov') as HTMLInputElement).value = String(this.config.fov);
    document.getElementById('val-fov')!.textContent = `${this.config.fov}°`;
    (document.getElementById('cfg-vol') as HTMLInputElement).value = String(this.config.volume);
    document.getElementById('val-vol')!.textContent = `${Math.round(this.config.volume * 100)}%`;

    document.querySelectorAll('#cfg-qual .seg').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-v')) === this.config.quality);
    });
    document.querySelectorAll('#cfg-kb .seg').forEach((b) => {
      b.classList.toggle('active', (b.getAttribute('data-v') === '1') === this.config.azerty);
    });
    (document.getElementById('cfg-hold-ads') as HTMLInputElement).checked = this.config.holdAds;
    (document.getElementById('cfg-inv-y') as HTMLInputElement).checked = this.config.invertY;
    (document.getElementById('cfg-fps') as HTMLInputElement).checked = this.config.showFps;
  }
}
