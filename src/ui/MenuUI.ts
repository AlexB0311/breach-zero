import {
  CustomLoadout,
  Difficulty,
  GameConfig,
  GameMode,
  GraphicsQuality,
  LobbyPlayer,
  MapId,
  PlayerProfile,
  Team,
  ThrowableType,
  WeaponSpec
} from '../types';
import {
  OPERATORS,
  PRIMARY_WEAPON_IDS,
  SECONDARY_WEAPON_IDS,
  getOperatorById,
  getWeaponById
} from '../config/operators';
import {
  CAMOS,
  GRIP_OPTIONS,
  MAG_OPTIONS,
  MUZZLE_OPTIONS,
  OPTIC_OPTIONS,
  buildCustomizedWeapon,
  getLevelInfo
} from '../config/loadouts';
import { MAPS } from '../map/MapBuilder';

export type HubTab = 'play' | 'armory' | 'operators' | 'online' | 'career' | 'settings';

export interface MenuCallbacks {
  onDeploy: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuitToMenu: () => void;
  onConfigChanged: () => void;
  onMapChanged: (mapId: MapId) => void;
  onLoadoutsChanged: () => void;
  onTabChanged: (tab: HubTab) => void;
  onArmoryPreviewWeapon: (spec: WeaponSpec) => void;
  onHostOnline: (playerName: string, fillBots: boolean) => void;
  onJoinOnline: (code: string, playerName: string) => void;
  onLeaveOnline: () => void;
  onSwitchOnlineTeam: (team: Team) => void;
  onSendLobbyChat: (text: string) => void;
  onStartOnlineMatch: () => void;
  onResetProfile: () => void;
}

const CROSSHAIR_COLORS = [
  { hex: '#ffffff', name: 'BLANC' },
  { hex: '#38bdf8', name: 'CYAN' },
  { hex: '#4ade80', name: 'VERT' },
  { hex: '#facc15', name: 'JAUNE' },
  { hex: '#f87171', name: 'ROUGE' }
];

export class MenuUI {
  private elMainMenu = document.getElementById('main-menu')!;
  private elPause = document.getElementById('pause-menu')!;
  private elControls = document.getElementById('controls-modal')!;
  private elMatchEnd = document.getElementById('match-end')!;
  private elLock = document.getElementById('lock-overlay')!;
  private elLoading = document.getElementById('loading-screen')!;
  private elLoadingStatus = document.getElementById('loading-status')!;
  private elLoadingFill = document.getElementById('loading-fill')!;
  private elGpuInfo = document.getElementById('menu-gpu-info')!;
  private elDeployBtn = document.getElementById('btn-deploy')!;
  private elOnlineTabBtn = document.getElementById('tab-btn-online')!;

  private config: GameConfig;
  private loadouts: CustomLoadout[];
  private profile: PlayerProfile;
  private cb: MenuCallbacks;

  public activeTab: HubTab = 'play';
  private armorySlot: 'primary' | 'secondary' | 'operator' = 'primary';
  private opFilter: 'ALL' | 'ASSAUT' | 'TACTIQUE' = 'ALL';

  constructor(config: GameConfig, loadouts: CustomLoadout[], profile: PlayerProfile, cb: MenuCallbacks) {
    this.config = config;
    this.loadouts = loadouts;
    this.profile = profile;
    this.cb = cb;

    this.bindNavigation();
    this.bindPlayTab();
    this.bindArmoryTab();
    this.bindOperatorsTab();
    this.bindOnlineTab();
    this.bindCareerTab();
    this.bindSettingsTab();
    this.bindModals();

    this.renderPlayLoadouts();
    this.renderArmoryUI();
    this.renderOperatorsGallery();
    this.renderCareerUI();
    this.syncSettingsUI();
  }

  public getActiveLoadout(): CustomLoadout {
    return this.loadouts.find((l) => l.id === this.config.activeLoadoutId) || this.loadouts[0];
  }

  public openTab(tab: HubTab): void {
    this.activeTab = tab;
    document.querySelectorAll('#hub-nav .hub-tab').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('#hub-content .tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tab}`);
    });
    if (tab === 'armory') {
      this.renderArmoryUI();
    } else if (tab === 'career') {
      this.renderCareerUI();
    } else if (tab === 'operators') {
      this.renderOperatorsGallery();
    } else if (tab === 'play') {
      this.renderPlayLoadouts();
    }
    this.cb.onTabChanged(tab);
  }

  public refreshProfile(profile: PlayerProfile): void {
    this.profile = profile;
    this.renderCareerUI();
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
    if (visible) {
      this.renderCareerUI();
      this.renderPlayLoadouts();
      if (this.activeTab === 'armory') this.emitArmoryWeaponPreview();
    }
  }

  public showPause(visible: boolean): void {
    this.elPause.classList.toggle('hidden', !visible);
  }

  public showLockPrompt(visible: boolean): void {
    this.elLock.classList.toggle('hidden', !visible);
  }

  public setOnlineStatus(status: string, connected: boolean, roomCode = '', isHost = false): void {
    document.getElementById('net-status')!.textContent = status;
    const roomRow = document.getElementById('net-room-row')!;
    roomRow.classList.toggle('hidden', !roomCode);
    if (roomCode) document.getElementById('net-room-code')!.textContent = roomCode;

    document.getElementById('btn-net-start')!.classList.toggle('hidden', !(connected && isHost));
    document.getElementById('btn-net-leave')!.classList.toggle('hidden', !connected && !roomCode);

    this.elOnlineTabBtn.classList.toggle('online-live', connected);
    this.elOnlineTabBtn.textContent = connected ? `● ${roomCode}` : '● MULTI';
  }

  public updateLobbyPlayers(players: LobbyPlayer[]): void {
    const box = document.getElementById('net-players-list')!;
    if (players.length === 0) {
      box.innerHTML = 'Aucun salon actif. Créez un salon ou saisissez un code BZ-XXXX.';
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

  public appendLobbyChat(from: string, team: Team, text: string): void {
    const log = document.getElementById('lobby-chat-log')!;
    const row = document.createElement('div');
    row.className = 'chat-msg';
    row.style.borderLeftColor = team === 'alpha' ? '#38bdf8' : '#f97316';
    row.textContent = `${from}: ${text}`;
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 30) log.firstChild?.remove();
  }

  public showMatchEnd(
    won: boolean,
    draw: boolean,
    mode: GameMode,
    scoreA: number,
    scoreB: number,
    playerKills: number,
    playerDeaths: number,
    playerCaps: number,
    xpEarned: number,
    customLabel?: string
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
      ctf: 'CAPTURE DE DRAPEAU TERMINÉE',
      hardpoint: 'POINT STRATÉGIQUE TERMINÉ',
      gungame: 'JEU D’ARMES TERMINÉ'
    };
    tag.textContent = customLabel || labels[mode];
    title.textContent = draw ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE';
    title.className = `end-title ${won ? 'win' : 'lose'}`;
    sA.textContent = String(scoreA);
    sB.textContent = String(scoreB);
    const kd = (playerKills / Math.max(1, playerDeaths)).toFixed(2);
    stats.textContent = `STATS : ${playerKills} KILLS · ${playerDeaths} MORTS (K/D ${kd}) · ${playerCaps} OBJ · +${xpEarned} XP`;
    this.elMatchEnd.classList.remove('hidden');
  }

  public hideMatchEnd(): void {
    this.elMatchEnd.classList.add('hidden');
  }

  private updateDeployLabel(): void {
    const mp = MAPS.find((m) => m.id === this.config.mapId);
    this.elDeployBtn.textContent = `DÉPLOYER SUR ${mp?.name ?? 'ALPINE CHALET'}`;
  }

  private bindNavigation(): void {
    document.querySelectorAll('#hub-nav .hub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab') as HubTab;
        this.openTab(tab);
      });
    });
  }

  private bindPlayTab(): void {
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
    document.getElementById('btn-jump-armory')!.addEventListener('click', () => this.openTab('armory'));
    document.getElementById('btn-open-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });
  }

  public renderPlayLoadouts(): void {
    const pills = document.getElementById('play-loadout-pills')!;
    const active = this.getActiveLoadout();
    pills.innerHTML = '';
    for (const ld of this.loadouts) {
      const b = document.createElement('button');
      b.className = `ld-pill ${ld.id === active.id ? 'active' : ''}`;
      b.textContent = ld.name.replace(/^CLASSE \d+ · /, '');
      b.title = ld.name;
      b.onclick = () => {
        this.config.activeLoadoutId = ld.id;
        this.config.operatorId = ld.operatorId;
        this.renderPlayLoadouts();
        this.cb.onConfigChanged();
      };
      pills.appendChild(b);
    }

    const op = getOperatorById(active.operatorId);
    const prim = buildCustomizedWeapon(active.primaryId, active.primaryCustom);
    const sec = buildCustomizedWeapon(active.secondaryId, active.secondaryCustom);
    const camo = CAMOS.find((c) => c.id === active.primaryCustom.camo)?.name ?? 'CARBONE';
    const sum = document.getElementById('play-loadout-summary')!;
    sum.innerHTML =
      `<b>${op.codename}</b> (${op.role}) · Arme : <b>${prim.name}</b> [${camo}] + ${sec.name}<br>` +
      `Gadget : <b>${op.gadget.name}</b> (${op.gadget.count}×) · Grenade : <b>${active.throwableType.toUpperCase()}</b>`;
  }

  private bindArmoryTab(): void {
    const nameInp = document.getElementById('armory-class-name') as HTMLInputElement;
    nameInp.addEventListener('input', () => {
      const ld = this.getActiveLoadout();
      ld.name = nameInp.value.toUpperCase() || 'CLASSE PERSO';
      this.renderArmoryLoadoutTabs();
      this.renderPlayLoadouts();
      this.cb.onLoadoutsChanged();
    });

    document.querySelectorAll('#armory-slot-switch .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.armorySlot = btn.getAttribute('data-slot') as 'primary' | 'secondary' | 'operator';
        document.querySelectorAll('#armory-slot-switch .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderArmoryUI();
      });
    });

    document.querySelectorAll('#armory-throwable .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ld = this.getActiveLoadout();
        ld.throwableType = btn.getAttribute('data-th') as ThrowableType;
        this.renderArmoryUI();
        this.cb.onLoadoutsChanged();
      });
    });
  }

  private renderArmoryLoadoutTabs(): void {
    const tabs = document.getElementById('armory-loadout-tabs')!;
    const active = this.getActiveLoadout();
    tabs.innerHTML = '';
    this.loadouts.forEach((ld, idx) => {
      const b = document.createElement('button');
      b.className = `ld-pill ${ld.id === active.id ? 'active' : ''}`;
      b.textContent = `C${idx + 1}`;
      b.title = ld.name;
      b.onclick = () => {
        this.config.activeLoadoutId = ld.id;
        this.config.operatorId = ld.operatorId;
        this.renderArmoryUI();
        this.cb.onConfigChanged();
      };
      tabs.appendChild(b);
    });
  }

  public renderArmoryUI(): void {
    const ld = this.getActiveLoadout();
    this.renderArmoryLoadoutTabs();

    const nameInp = document.getElementById('armory-class-name') as HTMLInputElement;
    nameInp.value = ld.name;

    const gunPane = document.getElementById('armory-gunsmith-pane')!;
    const opPane = document.getElementById('armory-operator-pane')!;
    gunPane.classList.toggle('hidden', this.armorySlot === 'operator');
    opPane.classList.toggle('hidden', this.armorySlot !== 'operator');

    if (this.armorySlot === 'operator') {
      const opList = document.getElementById('armory-op-list')!;
      opList.innerHTML = '';
      for (const op of OPERATORS) {
        const card = document.createElement('button');
        card.className = `op-card ${op.id === ld.operatorId ? 'active' : ''}`;
        card.innerHTML =
          `<div class="mini-hex" style="background:${op.color}">${op.icon}</div>` +
          `<div><div class="op-nm">${op.codename}</div><div class="op-wp">${op.gadget.name}</div></div>`;
        card.onclick = () => {
          ld.operatorId = op.id;
          this.config.operatorId = op.id;
          this.renderArmoryUI();
          this.cb.onLoadoutsChanged();
          this.cb.onConfigChanged();
        };
        opList.appendChild(card);
      }
      document.querySelectorAll('#armory-throwable .seg').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-th') === ld.throwableType);
      });
      this.emitArmoryWeaponPreview();
      return;
    }

    const isPrim = this.armorySlot === 'primary';
    const weaponIds = isPrim ? PRIMARY_WEAPON_IDS : SECONDARY_WEAPON_IDS;
    const currentId = isPrim ? ld.primaryId : ld.secondaryId;
    const custom = isPrim ? ld.primaryCustom : ld.secondaryCustom;

    // Weapons list
    const wList = document.getElementById('armory-weapon-list')!;
    wList.innerHTML = '';
    for (const wid of weaponIds) {
      const w = getWeaponById(wid);
      const b = document.createElement('button');
      b.className = `chip-btn ${wid === currentId ? 'active' : ''}`;
      b.innerHTML = `${w.name}<small>${w.category.toUpperCase()}</small>`;
      b.onclick = () => {
        if (isPrim) ld.primaryId = wid;
        else ld.secondaryId = wid;
        this.renderArmoryUI();
        this.cb.onLoadoutsChanged();
      };
      wList.appendChild(b);
    }

    const renderAtts = <T extends string>(
      elId: string,
      opts: { id: T; name: string; desc: string }[],
      selected: T,
      onPick: (v: T) => void
    ) => {
      const el = document.getElementById(elId)!;
      el.innerHTML = '';
      for (const o of opts) {
        const b = document.createElement('button');
        b.className = `chip-btn ${o.id === selected ? 'active' : ''}`;
        b.textContent = o.name;
        b.title = o.desc;
        b.onclick = () => {
          onPick(o.id);
          this.renderArmoryUI();
          this.cb.onLoadoutsChanged();
        };
        el.appendChild(b);
      }
    };

    renderAtts('att-optic', OPTIC_OPTIONS, custom.optic, (v) => (custom.optic = v));
    renderAtts('att-muzzle', MUZZLE_OPTIONS, custom.muzzle, (v) => (custom.muzzle = v));
    renderAtts('att-grip', GRIP_OPTIONS, custom.grip, (v) => (custom.grip = v));
    renderAtts('att-mag', MAG_OPTIONS, custom.mag, (v) => (custom.mag = v));

    // Camo swatches
    const camoEl = document.getElementById('att-camo')!;
    camoEl.innerHTML = '';
    for (const c of CAMOS) {
      const b = document.createElement('button');
      b.className = `swatch-btn ${c.id === custom.camo ? 'active' : ''}`;
      b.innerHTML = `<span class="swatch-dot" style="background:linear-gradient(135deg,${c.primary},${c.accent})"></span>${c.name}`;
      b.onclick = () => {
        custom.camo = c.id;
        this.renderArmoryUI();
        this.cb.onLoadoutsChanged();
      };
      camoEl.appendChild(b);
    }

    this.emitArmoryWeaponPreview();
  }

  public emitArmoryWeaponPreview(): void {
    const ld = this.getActiveLoadout();
    const isSec = this.armorySlot === 'secondary';
    const spec = buildCustomizedWeapon(
      isSec ? ld.secondaryId : ld.primaryId,
      isSec ? ld.secondaryCustom : ld.primaryCustom
    );
    this.renderWeaponStatsCard(spec);
    this.cb.onArmoryPreviewWeapon(spec);
  }

  private renderWeaponStatsCard(spec: WeaponSpec): void {
    const catLabels: Record<string, string> = {
      ar: 'FUSIL D’ASSAUT',
      smg: 'PISTOLET-MITRAILLEUR',
      shotgun: 'FUSIL À POMPE',
      dmr: 'FUSIL DE PRÉCISION',
      lmg: 'MITRAILLEUSE LOURDE',
      pistol: 'ARME DE POING'
    };
    document.getElementById('ws-cat')!.textContent =
      `${catLabels[spec.category] || spec.category.toUpperCase()}${spec.suppressed ? ' · SILENCIEUX' : ''}`;
    document.getElementById('ws-name')!.textContent = spec.name;
    document.getElementById('ws-specs')!.textContent =
      `${spec.magSize} BALLES · ${spec.rpm} CPM · ${spec.reloadTime.toFixed(1)}s`;

    const dmgScore = Math.min(100, Math.round((spec.damage * (spec.pellets ? 3.2 : 1.0)) * 1.15));
    const rpmScore = Math.min(100, Math.round((spec.rpm / 1200) * 100));
    const accScore = Math.min(100, Math.max(15, Math.round((1 - spec.spreadAds * 28) * 100)));
    const ctrlScore = Math.min(100, Math.max(15, Math.round((1 - spec.recoilPitch * 11) * 100)));
    const mobScore = Math.min(100, Math.round((spec.adsSpeed ?? 1) * 68));

    const bars = [
      { lbl: 'DÉGÂTS', val: dmgScore },
      { lbl: 'CADENCE', val: rpmScore },
      { lbl: 'PRÉCISION', val: accScore },
      { lbl: 'CONTRÔLE', val: ctrlScore },
      { lbl: 'MANIABILITÉ', val: mobScore }
    ];
    document.getElementById('ws-bars')!.innerHTML = bars
      .map(
        (b) =>
          `<div class="ws-row"><span>${b.lbl}</span>` +
          `<div class="ws-track"><div class="ws-fill" style="width:${b.val}%"></div></div>` +
          `<span>${b.val}</span></div>`
      )
      .join('');
  }

  private bindOperatorsTab(): void {
    document.querySelectorAll('#op-filter-group .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.opFilter = btn.getAttribute('data-f') as 'ALL' | 'ASSAUT' | 'TACTIQUE';
        document.querySelectorAll('#op-filter-group .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderOperatorsGallery();
      });
    });
  }

  private renderOperatorsGallery(): void {
    const grid = document.getElementById('ops-gallery-grid')!;
    const ld = this.getActiveLoadout();
    grid.innerHTML = '';

    const list = OPERATORS.filter((o) => this.opFilter === 'ALL' || o.faction === this.opFilter);
    for (const op of list) {
      const card = document.createElement('button');
      card.className = `op-big-card ${op.id === ld.operatorId ? 'active' : ''}`;
      const pips = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n);
      card.innerHTML =
        `<div class="op-big-top">` +
        `<div class="mini-hex" style="background:${op.color}">${op.icon}</div>` +
        `<div><div class="op-nm">${op.codename}</div><div class="op-big-role">${op.faction} · ${op.role}</div></div>` +
        `</div>` +
        `<div class="op-big-stats"><span>ARMURE ${pips(op.armor)}</span><span>VITESSE ${pips(op.speed)}</span></div>` +
        `<div class="op-big-gadget">⚡ ${op.gadget.name} (${op.gadget.count}×) · ${op.primary.name}</div>`;
      card.onclick = () => {
        ld.operatorId = op.id;
        this.config.operatorId = op.id;
        this.renderOperatorsGallery();
        this.renderPlayLoadouts();
        this.cb.onLoadoutsChanged();
        this.cb.onConfigChanged();
      };
      grid.appendChild(card);
    }

    const sel = getOperatorById(ld.operatorId);
    document.getElementById('ops-detail-footer')!.innerHTML =
      `<b>${sel.codename}</b> (${sel.role} · ${sel.faction}) — ${sel.bio}<br>` +
      `<b>GADGET UNIQUE : ${sel.gadget.name} (${sel.gadget.count}×)</b> — ${sel.gadget.desc} · ` +
      `Équipé sur <b>${ld.name}</b> (${85 + sel.armor * 15} PV)`;
  }

  private bindOnlineTab(): void {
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

    document.querySelectorAll('#net-team-switch .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-t') as Team;
        this.config.playerTeam = t;
        document.querySelectorAll('#net-team-switch .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onSwitchOnlineTeam(t);
        this.cb.onConfigChanged();
      });
    });

    document.getElementById('btn-net-start')!.addEventListener('click', () => this.cb.onStartOnlineMatch());
    document.getElementById('btn-net-leave')!.addEventListener('click', () => this.cb.onLeaveOnline());

    const chatInp = document.getElementById('lobby-chat-input') as HTMLInputElement;
    const sendChat = () => {
      const txt = chatInp.value.trim();
      if (!txt) return;
      chatInp.value = '';
      this.cb.onSendLobbyChat(txt);
    };
    document.getElementById('btn-lobby-chat-send')!.addEventListener('click', sendChat);
    chatInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });
  }

  private bindCareerTab(): void {
    document.getElementById('btn-reset-profile')!.addEventListener('click', () => {
      this.cb.onResetProfile();
    });
  }

  private renderCareerUI(): void {
    const info = getLevelInfo(this.profile.xp);
    document.getElementById('hub-lvl')!.textContent = `NIV ${info.level}`;
    document.getElementById('hub-rank')!.textContent = info.rank;

    document.getElementById('career-lvl-badge')!.textContent = String(info.level);
    document.getElementById('career-rank-title')!.textContent = info.rank;
    document.getElementById('career-xp-text')!.textContent =
      `${this.profile.xp} XP TOTAL · ${info.nextXp} XP AVANT NIVEAU ${info.level + 1}`;
    document.getElementById('career-xp-fill')!.style.width = `${Math.round(info.progress01 * 100)}%`;

    const kd = (this.profile.kills / Math.max(1, this.profile.deaths)).toFixed(2);
    const kpis = [
      { v: String(this.profile.kills), l: 'ÉLIMINATIONS' },
      { v: String(this.profile.deaths), l: 'MORTS' },
      { v: kd, l: 'RATIO K/D' },
      { v: String(this.profile.headshots), l: 'TIRS À LA TÊTE' },
      { v: String(this.profile.wallbangs), l: 'WALLBANGS' },
      { v: `${this.profile.wins}/${this.profile.matches}`, l: 'VICTOIRES' },
      { v: String(this.profile.captures), l: 'OBJECTIFS' },
      { v: String(this.profile.cellsDestroyed), l: 'MURS DÉTRUITS' }
    ];
    document.getElementById('career-kpi-grid')!.innerHTML = kpis
      .map((k) => `<div class="kpi-card"><div class="kpi-val">${k.v}</div><div class="kpi-lbl">${k.l}</div></div>`)
      .join('');
  }

  private bindSettingsTab(): void {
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

    const xhBox = document.getElementById('cfg-xhair-color')!;
    xhBox.innerHTML = '';
    for (const c of CROSSHAIR_COLORS) {
      const b = document.createElement('button');
      b.className = `swatch-btn ${this.config.crosshairColor === c.hex ? 'active' : ''}`;
      b.dataset.hex = c.hex;
      b.innerHTML = `<span class="swatch-dot" style="background:${c.hex}"></span>${c.name}`;
      b.onclick = () => {
        this.config.crosshairColor = c.hex;
        xhBox.querySelectorAll('.swatch-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        this.cb.onConfigChanged();
      };
      xhBox.appendChild(b);
    }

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
  }

  private bindModals(): void {
    document.getElementById('btn-resume')!.addEventListener('click', () => this.cb.onResume());
    document.getElementById('btn-restart')!.addEventListener('click', () => this.cb.onRestart());
    document.getElementById('btn-quit-menu')!.addEventListener('click', () => this.cb.onQuitToMenu());
    document.getElementById('btn-pause-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });
    document.getElementById('btn-controls-close')!.addEventListener('click', () => {
      this.elControls.classList.add('hidden');
    });
    document.getElementById('btn-end-replay')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onRestart();
    });
    document.getElementById('btn-end-menu')!.addEventListener('click', () => {
      this.hideMatchEnd();
      this.cb.onQuitToMenu();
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
