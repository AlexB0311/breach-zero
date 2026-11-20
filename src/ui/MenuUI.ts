import { Difficulty, GameConfig, GameMode, GraphicsQuality } from '../types';
import { OPERATORS, getOperatorById } from '../config/operators';

export interface MenuCallbacks {
  onDeploy: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuitToMenu: () => void;
  onConfigChanged: () => void;
}

export class MenuUI {
  private elMainMenu = document.getElementById('main-menu')!;
  private elPause = document.getElementById('pause-menu')!;
  private elSettings = document.getElementById('settings-modal')!;
  private elControls = document.getElementById('controls-modal')!;
  private elMatchEnd = document.getElementById('match-end')!;
  private elLock = document.getElementById('lock-overlay')!;
  private elLoading = document.getElementById('loading-screen')!;
  private elLoadingStatus = document.getElementById('loading-status')!;
  private elLoadingFill = document.getElementById('loading-fill')!;
  private elGpuInfo = document.getElementById('menu-gpu-info')!;

  private config: GameConfig;
  private cb: MenuCallbacks;

  constructor(config: GameConfig, cb: MenuCallbacks) {
    this.config = config;
    this.cb = cb;
    this.bindMainMenu();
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

    tag.textContent = mode === 'domination' ? 'CONQUÊTE DE ZONE TERMINÉE' : 'MATCH À MORT TERMINÉ';
    title.textContent = draw ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE';
    title.className = `end-title ${won ? 'win' : 'lose'}`;
    sA.textContent = String(scoreA);
    sB.textContent = String(scoreB);
    const kd = (playerKills / Math.max(1, playerDeaths)).toFixed(2);
    stats.textContent = `VOS STATS : ${playerKills} ÉLIMINATIONS · ${playerDeaths} MORTS (K/D ${kd}) · ${playerCaps} CAPTURES`;

    this.elMatchEnd.classList.remove('hidden');
  }

  public hideMatchEnd(): void {
    this.elMatchEnd.classList.add('hidden');
  }

  private bindMainMenu(): void {
    // Mode buttons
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

    // Operator grid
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

    document.getElementById('btn-deploy')!.addEventListener('click', () => this.cb.onDeploy());
    document.getElementById('btn-open-settings')!.addEventListener('click', () => {
      this.syncSettingsUI();
      this.elSettings.classList.remove('hidden');
    });
    document.getElementById('btn-open-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });
  }

  private renderOperatorDetail(): void {
    const op = getOperatorById(this.config.operatorId);
    const el = document.getElementById('menu-op-detail')!;
    el.innerHTML =
      `<b>${op.codename}</b> — ${op.role}<br>` +
      `Armes : <b>${op.primary.name}</b> + ${op.secondary.name} · ` +
      `Gadget : <b>${op.gadget.name}</b> (${op.gadget.count}×) · Grenade : ${op.throwable.name}<br>` +
      `<span style="color:#94a3b8">${op.gadget.desc}</span>`;
  }

  private bindModals(): void {
    // Pause menu buttons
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

    // End match buttons
    document.getElementById('btn-end-replay')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onRestart();
    });
    document.getElementById('btn-end-menu')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onQuitToMenu();
    });

    // Settings controls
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
