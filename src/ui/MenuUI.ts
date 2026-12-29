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
  TouchControlsMode,
  WeaponSpec
} from '../types';
import { GamepadActions, GamepadConnectionInfo } from '../input/GamepadManager';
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

export type HubTab = 'play' | 'armory' | 'operators' | 'online' | 'career';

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
  onGyroToggle?: (enabled: boolean) => void;
}

const CROSSHAIR_COLORS = [
  { hex: '#ffffff', name: 'Blanc' },
  { hex: '#53b8e8', name: 'Cyan' },
  { hex: '#3cc47c', name: 'Vert' },
  { hex: '#e5a93b', name: 'Ambre' },
  { hex: '#e05252', name: 'Rouge' }
];

const MAP_SHORT_TAGS: Record<MapId, string> = {
  horizon_outpost: 'Base 108m · Héliport',
  alpine_chalet: 'Chalet · Neige',
  metro_labs: 'Métro & Labo',
  villa_kilo: 'Maison 3 étages',
  citadel_bank: 'Banque & Coffre',
  port_kraken: 'Port Cargo'
};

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
  private elDeployBtn = document.getElementById('btn-deploy')!;
  private elOnlineTabBtn = document.getElementById('tab-btn-online')!;
  private elPadChip = document.getElementById('hub-pad-chip')!;
  private elPadLabel = document.getElementById('hub-pad-label')!;
  private elPadStatusInline = document.getElementById('cfg-pad-status')!;
  private elToast = document.getElementById('controller-toast')!;
  private toastTimer: number | null = null;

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
    this.bindSettingsModal();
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
    if (tab === 'armory') this.renderArmoryUI();
    else if (tab === 'career') this.renderCareerUI();
    else if (tab === 'operators') this.renderOperatorsGallery();
    else if (tab === 'play') this.renderPlayLoadouts();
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
    this.elGpuInfo.textContent = gpuName;
    this.elLoading.classList.add('hidden');
  }

  public showMainMenu(visible: boolean): void {
    this.elMainMenu.classList.toggle('hidden', !visible);
    if (!visible) {
      this.elSettings.classList.add('hidden');
      this.elControls.classList.add('hidden');
    } else {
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

  public setControllerInfo(info: GamepadConnectionInfo): void {
    this.elPadChip.classList.toggle('hidden', !info.connected);
    this.elPadLabel.textContent = info.label;
    this.elPadStatusInline.textContent = info.connected
      ? `Connectée · ${info.label}`
      : 'Aucune manette détectée (branchez USB ou Bluetooth)';
  }

  public showToast(msg: string): void {
    this.elToast.textContent = msg;
    this.elToast.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.elToast.classList.add('hidden');
      this.toastTimer = null;
    }, 3200);
  }

  public handleGamepadMenu(g: GamepadActions, state: 'menu' | 'paused' | 'ended'): void {
    // Modal dismissal with Circle (○)
    if (g.menuBack) {
      if (!this.elSettings.classList.contains('hidden')) {
        this.elSettings.classList.add('hidden');
        return;
      }
      if (!this.elControls.classList.contains('hidden')) {
        this.elControls.classList.add('hidden');
        return;
      }
      if (state === 'paused') {
        this.cb.onResume();
        return;
      }
      if (state === 'menu' && this.activeTab !== 'play') {
        this.openTab('play');
        return;
      }
    }

    if (state === 'paused') {
      if (g.menuConfirm || g.pausePressed) this.cb.onResume();
      return;
    }

    if (state === 'ended') {
      if (g.menuConfirm) {
        this.hideMatchEnd();
        this.cb.onRestart();
      } else if (g.menuBack) {
        this.hideMatchEnd();
        this.cb.onQuitToMenu();
      }
      return;
    }

    // Command Hub Tab Switching with L1 / R1!
    const tabs: HubTab[] = ['play', 'armory', 'online', 'career'];
    if (g.menuPrevTab || g.menuNextTab) {
      const idx = tabs.indexOf(this.activeTab);
      const next = (idx + (g.menuNextTab ? 1 : -1) + tabs.length) % tabs.length;
      this.openTab(tabs[next]);
      return;
    }

    // Play tab quick map/mode cycling with D-Pad & quick Deploy with Cross / Options!
    if (this.activeTab === 'play') {
      if (g.menuNavX !== 0) {
        const idx = MAPS.findIndex((m) => m.id === this.config.mapId);
        const nextMap = MAPS[(idx + g.menuNavX + MAPS.length) % MAPS.length];
        if (nextMap) {
          this.config.mapId = nextMap.id;
          document.querySelectorAll('#menu-maps .map-tile').forEach((c) => {
            c.classList.toggle('active', c.getAttribute('data-map') === nextMap.id);
          });
          this.updateMapHero();
          this.cb.onMapChanged(nextMap.id);
          this.cb.onConfigChanged();
        }
      }
      if (g.menuNavY !== 0) {
        const modes: GameMode[] = ['tdm', 'domination', 'gungame'];
        const idx = modes.indexOf(this.config.mode);
        const nextMode = modes[(idx + g.menuNavY + modes.length) % modes.length];
        this.config.mode = nextMode;
        document.querySelectorAll('#menu-modes .pill-opt').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-mode') === nextMode);
        });
        this.cb.onConfigChanged();
      }
      if (g.menuConfirm || g.pausePressed) {
        this.cb.onDeploy();
      }
    }
  }

  public setOnlineStatus(status: string, connected: boolean, roomCode = '', isHost = false): void {
    document.getElementById('net-status')!.textContent = status;
    const roomRow = document.getElementById('net-room-row')!;
    roomRow.classList.toggle('hidden', !roomCode);
    if (roomCode) document.getElementById('net-room-code')!.textContent = roomCode;

    document.getElementById('btn-net-start')!.classList.toggle('hidden', !(connected && isHost));
    document.getElementById('btn-net-leave')!.classList.toggle('hidden', !connected && !roomCode);

    this.elOnlineTabBtn.classList.toggle('online-live', connected);
    this.elOnlineTabBtn.textContent = connected ? `En ligne · ${roomCode}` : 'Multijoueur';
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
          `<span>${p.name} ${p.isHost ? '(Hôte)' : ''}</span>` +
          `<span>${p.team === 'alpha' ? 'Alpha' : 'Bravo'} · ${p.operatorId.toUpperCase()}</span></div>`
      )
      .join('');
  }

  public appendLobbyChat(from: string, team: Team, text: string): void {
    const log = document.getElementById('lobby-chat-log')!;
    const row = document.createElement('div');
    row.className = 'chat-msg';
    row.style.borderLeftColor = team === 'alpha' ? '#53b8e8' : '#e67e45';
    row.textContent = `${from} : ${text}`;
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
      domination: 'Conquête de zone terminée',
      tdm: 'Match à mort terminé',
      bomb: 'Opération Bombe terminée',
      ctf: 'Capture de drapeau terminée',
      hardpoint: 'Point stratégique terminé',
      gungame: 'Jeu d’armes terminé'
    };
    tag.textContent = customLabel || labels[mode];
    title.textContent = draw ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE';
    title.className = `end-title ${won ? 'win' : 'lose'}`;
    sA.textContent = String(scoreA);
    sB.textContent = String(scoreB);
    const kd = (playerKills / Math.max(1, playerDeaths)).toFixed(2);
    stats.textContent = `${playerKills} éliminations · ${playerDeaths} morts (K/D ${kd}) · ${playerCaps} objectifs · +${xpEarned} XP`;
    this.elMatchEnd.classList.remove('hidden');
  }

  public hideMatchEnd(): void {
    this.elMatchEnd.classList.add('hidden');
  }

  private updateMapHero(): void {
    const mp = MAPS.find((m) => m.id === this.config.mapId) || MAPS[0];
    document.getElementById('play-map-tag')!.textContent = MAP_SHORT_TAGS[mp.id] || mp.tag;
    document.getElementById('play-map-title')!.textContent = formatTitleCase(mp.name);
    document.getElementById('play-map-desc')!.textContent = mp.subtitle;
  }

  private bindNavigation(): void {
    document.querySelectorAll('#hub-nav .hub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab') as HubTab;
        this.openTab(tab);
      });
    });

    document.getElementById('btn-open-settings')!.addEventListener('click', () => {
      this.syncSettingsUI();
      this.elSettings.classList.remove('hidden');
    });

    document.getElementById('btn-open-controls')!.addEventListener('click', () => {
      this.elControls.classList.remove('hidden');
    });
  }

  private bindPlayTab(): void {
    const mapBox = document.getElementById('menu-maps')!;
    mapBox.innerHTML = '';
    for (const m of MAPS) {
      const btn = document.createElement('button');
      btn.className = `map-tile ${m.id === this.config.mapId ? 'active' : ''}`;
      btn.dataset.map = m.id;
      btn.innerHTML = `<strong>${formatTitleCase(m.name)}</strong><span>${MAP_SHORT_TAGS[m.id]}</span>`;
      btn.addEventListener('click', () => {
        if (this.config.mapId === m.id) return;
        this.config.mapId = m.id;
        mapBox.querySelectorAll('.map-tile').forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        this.updateMapHero();
        this.cb.onMapChanged(m.id);
        this.cb.onConfigChanged();
      });
      mapBox.appendChild(btn);
    }
    this.updateMapHero();

    const modeBtns = document.querySelectorAll('#menu-modes .pill-opt');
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

    const ldSelect = document.getElementById('play-loadout-select') as HTMLSelectElement;
    ldSelect.addEventListener('change', () => {
      const chosen = this.loadouts.find((l) => l.id === ldSelect.value);
      if (chosen) {
        this.config.activeLoadoutId = chosen.id;
        this.config.operatorId = chosen.operatorId;
        this.cb.onConfigChanged();
      }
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
  }

  public renderPlayLoadouts(): void {
    const ldSelect = document.getElementById('play-loadout-select') as HTMLSelectElement;
    const active = this.getActiveLoadout();
    ldSelect.innerHTML = this.loadouts
      .map((ld) => {
        const op = getOperatorById(ld.operatorId);
        const w = getWeaponById(ld.primaryId);
        return `<option value="${ld.id}">${formatClassLabel(ld.name)} — ${op.codename} (${w.name})</option>`;
      })
      .join('');
    ldSelect.value = active.id;
  }

  private bindArmoryTab(): void {
    const nameInp = document.getElementById('armory-class-name') as HTMLInputElement;
    nameInp.addEventListener('input', () => {
      const ld = this.getActiveLoadout();
      ld.name = nameInp.value.trim() || 'Classe perso';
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

    const wSel = document.getElementById('armory-weapon-select') as HTMLSelectElement;
    wSel.addEventListener('change', () => {
      const ld = this.getActiveLoadout();
      if (this.armorySlot === 'secondary') ld.secondaryId = wSel.value;
      else ld.primaryId = wSel.value;
      this.renderArmoryUI();
      this.cb.onLoadoutsChanged();
    });

    const bindAttSelect = (id: string, key: 'optic' | 'muzzle' | 'grip' | 'mag') => {
      const sel = document.getElementById(id) as HTMLSelectElement;
      sel.addEventListener('change', () => {
        const ld = this.getActiveLoadout();
        const target = this.armorySlot === 'secondary' ? ld.secondaryCustom : ld.primaryCustom;
        (target as unknown as Record<string, string>)[key] = sel.value;
        this.renderArmoryUI();
        this.cb.onLoadoutsChanged();
      });
    };
    bindAttSelect('att-optic-sel', 'optic');
    bindAttSelect('att-muzzle-sel', 'muzzle');
    bindAttSelect('att-grip-sel', 'grip');
    bindAttSelect('att-mag-sel', 'mag');

    const opSel = document.getElementById('armory-op-select') as HTMLSelectElement;
    opSel.addEventListener('change', () => {
      const ld = this.getActiveLoadout();
      ld.operatorId = opSel.value;
      this.config.operatorId = opSel.value;
      this.renderArmoryUI();
      this.cb.onLoadoutsChanged();
      this.cb.onConfigChanged();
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
      b.className = `ld-tab-btn ${ld.id === active.id ? 'active' : ''}`;
      b.textContent = `Classe ${idx + 1}`;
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
    nameInp.value = formatClassLabel(ld.name);

    const gunPane = document.getElementById('armory-gunsmith-pane')!;
    const opPane = document.getElementById('armory-operator-pane')!;
    gunPane.classList.toggle('hidden', this.armorySlot === 'operator');
    opPane.classList.toggle('hidden', this.armorySlot !== 'operator');

    if (this.armorySlot === 'operator') {
      const opSel = document.getElementById('armory-op-select') as HTMLSelectElement;
      opSel.innerHTML = OPERATORS.map(
        (op) => `<option value="${op.id}">${op.codename} — ${formatTitleCase(op.role)} (${op.gadget.name})</option>`
      ).join('');
      opSel.value = ld.operatorId;

      const cur = getOperatorById(ld.operatorId);
      document.getElementById('armory-op-summary')!.innerHTML =
        `<strong>${cur.codename}</strong> · ${85 + cur.armor * 15} PV · Vitesse ${cur.speed}/3<br>` +
        `${cur.bio}<br><br>` +
        `<strong>Gadget : ${cur.gadget.name} (${cur.gadget.count}×)</strong> — ${cur.gadget.desc}`;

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

    const wSel = document.getElementById('armory-weapon-select') as HTMLSelectElement;
    wSel.innerHTML = weaponIds
      .map((wid) => {
        const w = getWeaponById(wid);
        return `<option value="${wid}">${w.name} (${categoryLabel(w.category)})</option>`;
      })
      .join('');
    wSel.value = currentId;

    const fillSelect = <T extends string>(
      id: string,
      opts: { id: T; name: string; desc: string }[],
      selected: T
    ) => {
      const sel = document.getElementById(id) as HTMLSelectElement;
      sel.innerHTML = opts.map((o) => `<option value="${o.id}">${formatTitleCase(o.name)}</option>`).join('');
      sel.value = selected;
    };

    fillSelect('att-optic-sel', OPTIC_OPTIONS, custom.optic);
    fillSelect('att-muzzle-sel', MUZZLE_OPTIONS, custom.muzzle);
    fillSelect('att-grip-sel', GRIP_OPTIONS, custom.grip);
    fillSelect('att-mag-sel', MAG_OPTIONS, custom.mag);

    const activeCamo = CAMOS.find((c) => c.id === custom.camo) || CAMOS[0];
    document.getElementById('att-camo-label')!.textContent = formatTitleCase(activeCamo.name);

    const camoEl = document.getElementById('att-camo')!;
    camoEl.innerHTML = '';
    for (const c of CAMOS) {
      const b = document.createElement('button');
      b.className = `color-dot-btn ${c.id === custom.camo ? 'active' : ''}`;
      b.style.background = `linear-gradient(135deg, ${c.primary} 0%, ${c.accent} 100%)`;
      b.title = formatTitleCase(c.name);
      b.setAttribute('aria-label', formatTitleCase(c.name));
      b.onclick = () => {
        custom.camo = c.id;
        this.renderArmoryUI();
        this.cb.onLoadoutsChanged();
      };
      camoEl.appendChild(b);
    }

    const optD = OPTIC_OPTIONS.find((x) => x.id === custom.optic)?.desc ?? '';
    const muzD = MUZZLE_OPTIONS.find((x) => x.id === custom.muzzle)?.desc ?? '';
    const gripD = GRIP_OPTIONS.find((x) => x.id === custom.grip)?.desc ?? '';
    const magD = MAG_OPTIONS.find((x) => x.id === custom.mag)?.desc ?? '';
    document.getElementById('armory-att-summary')!.textContent = [optD, muzD, gripD, magD]
      .filter((s) => s && s !== 'Standard' && s !== 'Équilibré')
      .slice(0, 3)
      .join(' · ') || 'Configuration équilibrée prête au combat.';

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
    document.getElementById('ws-cat')!.textContent =
      `${categoryLabel(spec.category)}${spec.suppressed ? ' · Silencieux' : ''}`;
    document.getElementById('ws-name')!.textContent = spec.name;
    document.getElementById('ws-specs')!.textContent =
      `${spec.magSize} balles · ${spec.rpm} CPM · ${spec.reloadTime.toFixed(1)}s`;

    const dmgScore = Math.min(100, Math.round(spec.damage * (spec.pellets ? 3.2 : 1.0) * 1.15));
    const rpmScore = Math.min(100, Math.round((spec.rpm / 1200) * 100));
    const accScore = Math.min(100, Math.max(15, Math.round((1 - spec.spreadAds * 28) * 100)));
    const ctrlScore = Math.min(100, Math.max(15, Math.round((1 - spec.recoilPitch * 11) * 100)));
    const mobScore = Math.min(100, Math.round((spec.adsSpeed ?? 1) * 68));

    const bars = [
      { lbl: 'Dégâts', val: dmgScore },
      { lbl: 'Cadence', val: rpmScore },
      { lbl: 'Précision', val: accScore },
      { lbl: 'Contrôle', val: ctrlScore },
      { lbl: 'Maniabilité', val: mobScore }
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
      card.className = `op-tile ${op.id === ld.operatorId ? 'active' : ''}`;
      card.innerHTML =
        `<div class="op-mono" style="background:${op.color}">${op.icon}</div>` +
        `<div><div class="op-tile-name">${op.codename}</div><div class="op-tile-role">${formatTitleCase(op.role.split('·')[0].trim())}</div></div>`;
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
    const hp = 85 + sel.armor * 15;
    document.getElementById('ops-detail-footer')!.innerHTML =
      `<div class="dossier-head">` +
      `<div class="dossier-mono" style="background:${sel.color}">${sel.icon}</div>` +
      `<div><div class="dossier-name">${sel.codename}</div><div class="dossier-faction">${sel.faction === 'ASSAUT' ? 'Assaut' : 'Tactique'} · ${formatTitleCase(sel.role)}</div></div>` +
      `</div>` +
      `<p class="dossier-bio">${sel.bio}</p>` +
      `<div class="dossier-stats">` +
      `<div class="ds-row"><span>Points de vie</span><strong>${hp} PV (Armure ${sel.armor}/3)</strong></div>` +
      `<div class="ds-row"><span>Mobilité</span><strong>Vitesse ${sel.speed}/3</strong></div>` +
      `</div>` +
      `<div class="dossier-block"><span class="dossier-lbl">Arme signature</span><span class="dossier-val">${sel.primary.name}</span></div>` +
      `<div class="dossier-block"><span class="dossier-lbl">Gadget unique (${sel.gadget.count}×)</span><span class="dossier-val">${sel.gadget.name}</span><span class="dossier-desc">${sel.gadget.desc}</span></div>` +
      `<div class="dossier-foot">Affecté à : <strong>${formatClassLabel(ld.name)}</strong></div>`;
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
      const shareUrl = `https://alexb0311.github.io/breach-zero/?room=${encodeURIComponent(code)}`;
      navigator.clipboard?.writeText(shareUrl).catch(() => {});
      const b = document.getElementById('btn-copy-code')!;
      b.textContent = 'Lien copié';
      setTimeout(() => (b.textContent = 'Copier'), 1600);
    });

    try {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      if (roomParam && roomParam.trim().length >= 4) {
        (document.getElementById('net-join-code') as HTMLInputElement).value = roomParam.trim().toUpperCase();
        setTimeout(() => this.openTab('online'), 200);
      }
    } catch {
      // ignore
    }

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
    const rankFmt = formatTitleCase(info.rank);
    document.getElementById('hub-lvl')!.textContent = `Niv. ${info.level}`;
    document.getElementById('hub-rank')!.textContent = rankFmt;

    document.getElementById('career-lvl-badge')!.textContent = `Niv. ${info.level}`;
    document.getElementById('career-rank-title')!.textContent = rankFmt;
    document.getElementById('career-xp-text')!.textContent =
      `${this.profile.xp} XP · ${info.nextXp} XP avant le niveau ${info.level + 1}`;
    document.getElementById('career-xp-fill')!.style.width = `${Math.round(info.progress01 * 100)}%`;

    const kd = (this.profile.kills / Math.max(1, this.profile.deaths)).toFixed(2);
    const primary = [
      { l: 'Éliminations', v: String(this.profile.kills) },
      { l: 'Ratio K/D', v: kd },
      { l: 'Victoires', v: `${this.profile.wins} / ${this.profile.matches}` },
      { l: 'Tirs à la tête', v: String(this.profile.headshots) }
    ];
    const secondary = [
      { l: 'Morts', v: String(this.profile.deaths) },
      { l: 'Wallbangs', v: String(this.profile.wallbangs) },
      { l: 'Objectifs', v: String(this.profile.captures) },
      { l: 'Murs détruits', v: String(this.profile.cellsDestroyed) }
    ];
    const renderStrip = (items: { l: string; v: string }[]) =>
      items.map((k) => `<div class="kpi-cell"><div class="kpi-cell-lbl">${k.l}</div><div class="kpi-cell-val">${k.v}</div></div>`).join('');

    document.getElementById('career-kpi-primary')!.innerHTML = renderStrip(primary);
    document.getElementById('career-kpi-secondary')!.innerHTML = renderStrip(secondary);
  }

  private bindSettingsModal(): void {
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
    bindRange('cfg-pad-sens', 'val-pad-sens', (n) => n.toFixed(2), (n) => (this.config.controllerSensitivity = n));
    bindRange('cfg-pad-dz', 'val-pad-dz', (n) => n.toFixed(2), (n) => (this.config.controllerDeadzone = n));
    bindRange('cfg-touch-sens', 'val-touch-sens', (n) => n.toFixed(2), (n) => (this.config.touchSensitivity = n));

    const touchModeBtns = document.querySelectorAll('#cfg-touch-mode .seg');
    touchModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.config.touchMode = btn.getAttribute('data-v') as TouchControlsMode;
        touchModeBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onConfigChanged();
      });
    });

    (document.getElementById('cfg-pad-vib') as HTMLInputElement).addEventListener('change', (e) => {
      this.config.controllerVibration = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });
    (document.getElementById('cfg-aim-assist') as HTMLInputElement).addEventListener('change', (e) => {
      this.config.aimAssist = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });
    (document.getElementById('cfg-gyro') as HTMLInputElement).addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.config.gyroAim = checked;
      this.cb.onGyroToggle?.(checked);
      this.cb.onConfigChanged();
    });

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
      b.className = `color-dot-btn ${this.config.crosshairColor === c.hex ? 'active' : ''}`;
      b.style.background = c.hex;
      b.title = c.name;
      b.setAttribute('aria-label', c.name);
      b.onclick = () => {
        this.config.crosshairColor = c.hex;
        xhBox.querySelectorAll('.color-dot-btn').forEach((x) => x.classList.remove('active'));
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
    document.getElementById('cfg-ao')?.addEventListener('change', (e) => {
      this.config.ambientOcclusion = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });
    document.getElementById('cfg-reduced-motion')?.addEventListener('change', (e) => {
      this.config.reducedMotion = (e.target as HTMLInputElement).checked;
      this.cb.onConfigChanged();
    });

    const closeSettings = () => this.elSettings.classList.add('hidden');
    document.getElementById('btn-settings-close')!.addEventListener('click', closeSettings);
    document.getElementById('btn-settings-save')!.addEventListener('click', closeSettings);
    this.elSettings.addEventListener('click', (e) => {
      if (e.target === this.elSettings) closeSettings();
    });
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
    document.getElementById('btn-controls-close')!.addEventListener('click', () => {
      this.elControls.classList.add('hidden');
    });
    document.getElementById('btn-controls-x')?.addEventListener('click', () => {
      this.elControls.classList.add('hidden');
    });
    document.querySelectorAll('#controls-tab-bar .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-ctab') || 'kbm';
        document.querySelectorAll('#controls-tab-bar .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        ['kbm', 'pad', 'touch'].forEach((k) => {
          document.getElementById(`ctab-${k}`)?.classList.toggle('hidden', k !== key);
        });
      });
    });
    document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
      document.getElementById('rotate-banner')?.classList.add('hidden');
      sessionStorage.setItem('bz_rotate_dismissed', '1');
    });
    this.elControls.addEventListener('click', (e) => {
      if (e.target === this.elControls) this.elControls.classList.add('hidden');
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
    const elAo = document.getElementById('cfg-ao') as HTMLInputElement | null;
    if (elAo) elAo.checked = this.config.ambientOcclusion;
    const elRm = document.getElementById('cfg-reduced-motion') as HTMLInputElement | null;
    if (elRm) elRm.checked = this.config.reducedMotion;

    (document.getElementById('cfg-pad-sens') as HTMLInputElement).value = String(this.config.controllerSensitivity);
    document.getElementById('val-pad-sens')!.textContent = this.config.controllerSensitivity.toFixed(2);
    (document.getElementById('cfg-pad-dz') as HTMLInputElement).value = String(this.config.controllerDeadzone);
    document.getElementById('val-pad-dz')!.textContent = this.config.controllerDeadzone.toFixed(2);
    (document.getElementById('cfg-touch-sens') as HTMLInputElement).value = String(this.config.touchSensitivity);
    document.getElementById('val-touch-sens')!.textContent = this.config.touchSensitivity.toFixed(2);
    document.querySelectorAll('#cfg-touch-mode .seg').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-v') === this.config.touchMode);
    });
    (document.getElementById('cfg-pad-vib') as HTMLInputElement).checked = this.config.controllerVibration;
    (document.getElementById('cfg-aim-assist') as HTMLInputElement).checked = this.config.aimAssist;
    (document.getElementById('cfg-gyro') as HTMLInputElement).checked = this.config.gyroAim;
  }
}

const ACRONYM_RX = /\b(Acog|Sd|Peq|Cqb|Smg|Dmr|Lmg|Ap|Fmj|Hp|Ir|Flir|Xp|P2p|R6|3d|Red|Holo)\b/g;
const ACRONYM_MAP: Record<string, string> = {
  Acog: 'ACOG',
  Sd: 'SD',
  Peq: 'PEQ',
  Cqb: 'CQB',
  Smg: 'SMG',
  Dmr: 'DMR',
  Lmg: 'LMG',
  Ap: 'AP',
  Fmj: 'FMJ',
  Hp: 'HP',
  Ir: 'IR',
  Flir: 'FLIR',
  Xp: 'XP',
  P2p: 'P2P',
  R6: 'R6',
  '3d': '3D',
  Red: 'Red',
  Holo: 'Holo'
};

function formatTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/(^|\s|[-/·])([a-zà-öø-ÿ])/g, (_m, sep, ch) => `${sep}${ch.toUpperCase()}`)
    .replace(ACRONYM_RX, (m) => ACRONYM_MAP[m] || m);
}

function formatClassLabel(raw: string): string {
  const cleaned = raw.replace(/^CLASSE \d+\s*·\s*/i, '');
  return formatTitleCase(cleaned);
}

function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    ar: "Fusil d'assaut",
    smg: 'Pistolet-mitrailleur',
    shotgun: 'Fusil à pompe',
    dmr: 'Fusil de précision',
    lmg: 'Mitrailleuse lourde',
    pistol: 'Arme de poing',
    launcher: 'Lance-roquette'
  };
  return map[cat] || cat;
}
