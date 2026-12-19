import type { PieceSymbol } from 'chess.js';
import { COACHES, type CoachConfig } from '../data/coaches';
import type { OpeningEntry } from '../data/openingBook';
import {
  aggregateAccuracy,
  MOVE_CLASS_META,
  type MoveEvaluation,
} from '../engine/MoveEvaluator';
import { formatClock, TIME_CONTROLS } from '../game/ClockManager';
import type { GameMode, GameResult, MoveRecord } from '../game/GameSession';
import { i18n, type Lang, type MoveClass } from '../i18n/translations';
import { renderCoachAvatarSvg, renderUserAvatarSvg } from './CoachAvatars';

export type ScreenName = 'menu' | 'coaches' | 'lobby' | 'game';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface ChatMessage {
  sender: string;
  text: string;
  kind: 'mine' | 'peer' | 'system';
  ts: number;
}

export interface UIState {
  screen: ScreenName;
  loading: boolean;
  loadingLabel: string;
  fps: number;
  themePref: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  volume: number;
  muted: boolean;
  showEvalBar: boolean;
  showLiveEval: boolean;
  bloomEnabled: boolean;

  // Coach setup
  selectedCoachId: string;
  selectedSide: 'w' | 'b' | 'random';
  selectedTimeId: string;

  // Multiplayer lobby
  lobbyTab: 'create' | 'join';
  mpStatus: 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';
  mpError: string;
  roomCode: string;
  inviteUrl: string;
  joinCodeDraft: string;
  mpHostColor: 'w' | 'b' | 'random';
  mpTimeId: string;

  // Active game
  mode: GameMode;
  playerColor: 'w' | 'b';
  currentTurn: 'w' | 'b';
  isCheck: boolean;
  botThinking: boolean;
  handMoving: boolean;
  evaluating: boolean;
  whiteName: string;
  blackName: string;
  whiteElo: number;
  blackElo: number;
  clockEnabled: boolean;
  whiteMs: number;
  blackMs: number;
  moves: readonly MoveRecord[];
  opening: OpeningEntry | null;
  reviewPly: number | null;
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  materialDiff: number;
  evalCp: number;
  evalMate: number | null;
  panelTab: 'moves' | 'chat';
  chatMessages: ChatMessage[];
  unreadChat: number;

  // Prompts & overlays
  settingsOpen: boolean;
  promotionColor: 'w' | 'b' | null;
  incomingDrawOffer: boolean;
  incomingRematchOffer: boolean;
  rematchWaiting: boolean;
  gameOver: GameResult | null;
  gameOverMinimized: boolean;
  evalToast: MoveEvaluation | null;
  simpleToast: string | null;
}

export interface UIActions {
  onNavigate: (screen: ScreenName) => void;
  onSelectCoach: (id: string) => void;
  onSelectSide: (side: 'w' | 'b' | 'random') => void;
  onSelectTime: (id: string) => void;
  onStartCoachGame: () => void;

  onLobbyTab: (tab: 'create' | 'join') => void;
  onMpHostColor: (color: 'w' | 'b' | 'random') => void;
  onMpTime: (id: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onJoinCodeDraft: (code: string) => void;
  onCopyText: (text: string, feedback: string) => void;

  onFlipBoard: () => void;
  onOfferDraw: () => void;
  onRespondDraw: (accept: boolean) => void;
  onResign: () => void;
  onNewGame: () => void;
  onRematch: () => void;
  onRespondRematch: (accept: boolean) => void;
  onSelectPromotion: (piece: PieceSymbol) => void;
  onReviewJump: (ply: number | null) => void;
  onCopyPgn: () => void;
  onDownloadPgn: () => void;
  onPanelTab: (tab: 'moves' | 'chat') => void;
  onSendChat: (text: string) => void;
  onToggleGameOverOverlay: (minimized: boolean) => void;

  onOpenSettings: (open: boolean) => void;
  onSetThemePref: (pref: ThemePreference) => void;
  onSetLang: (lang: Lang) => void;
  onSetVolume: (vol: number) => void;
  onToggleMute: () => void;
  onToggleEvalBar: () => void;
  onToggleLiveEval: () => void;
  onToggleBloom: () => void;
}

const PIECE_UNICODE: Record<PieceSymbol, { w: string; b: string }> = {
  k: { w: '♔', b: '♚' },
  q: { w: '♕', b: '♛' },
  r: { w: '♖', b: '♜' },
  b: { w: '♗', b: '♝' },
  n: { w: '♘', b: '♞' },
  p: { w: '♙', b: '♟' },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cpToEvalBarPct(cp: number, mate: number | null): number {
  if (mate !== null) {
    if (mate === 0) return cp >= 0 ? 100 : 0;
    return mate > 0 ? 98 : 2;
  }
  const winProb = 1 / (1 + Math.exp(-0.0038 * cp));
  return Math.max(3, Math.min(97, winProb * 100));
}

function formatEvalLabel(cp: number, mate: number | null): string {
  if (mate !== null && mate !== 0) {
    return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`;
  }
  if (Math.abs(cp) >= 9900) {
    return cp > 0 ? '1-0' : '0-1';
  }
  const val = cp / 100;
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}`;
}

function renderEvalChartSvg(moves: readonly MoveRecord[], onWhiteElo = 1500): string {
  const width = 560;
  const height = 112;
  const padX = 12;
  const padY = 12;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points: Array<{ ply: number; y: number; cp: number; cls?: MoveClass }> = [
    { ply: 0, y: padY + innerH / 2, cp: 0 },
  ];

  for (const m of moves) {
    if (!m.evaluation) continue;
    const pct = cpToEvalBarPct(m.evaluation.cpAfter, m.evaluation.mateAfter) / 100;
    const y = padY + (1 - pct) * innerH;
    points.push({ ply: m.ply, y, cp: m.evaluation.cpAfter, cls: m.evaluation.classification });
  }

  if (points.length < 2) {
    return `<div style="text-align:center;font-size:0.8rem;color:var(--text-muted);padding:16px 0;">—</div>`;
  }

  const maxPly = Math.max(points[points.length - 1].ply, 1);
  const toX = (ply: number) => padX + (ply / maxPly) * innerW;

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.ply).toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const midY = padY + innerH / 2;
  const areaPath = `${linePath} L${toX(points[points.length - 1].ply).toFixed(1)},${midY} L${padX},${midY} Z`;

  const dots = points
    .slice(1)
    .filter((p) => p.cls === 'brilliant' || p.cls === 'great' || p.cls === 'blunder' || p.cls === 'mistake' || p.cls === 'miss' || p.cls === 'tricky')
    .map((p) => {
      const col = p.cls ? MOVE_CLASS_META[p.cls].color : '#a855f7';
      return `<circle cx="${toX(p.ply).toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2" fill="${col}" stroke="#fff" stroke-width="1.2" data-action="chart-jump" data-ply="${p.ply}" style="cursor:pointer" />`;
    })
    .join('');

  const clickTargets = points
    .slice(1)
    .map((p) => {
      const x = toX(p.ply);
      const w = Math.max(6, innerW / maxPly);
      return `<rect x="${(x - w / 2).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${height}" fill="transparent" data-action="chart-jump" data-ply="${p.ply}" style="cursor:pointer" />`;
    })
    .join('');

  void onWhiteElo;
  return `
    <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;" role="img">
      <line x1="${padX}" y1="${midY}" x2="${width - padX}" y2="${midY}" stroke="currentColor" stroke-opacity="0.24" stroke-dasharray="4 4"/>
      <path d="${areaPath}" fill="var(--accent)" fill-opacity="0.22"/>
      <path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${clickTargets}
    </svg>
  `;
}

export class UIManager {
  private root: HTMLElement;
  private actions: UIActions;
  private state: UIState;
  private lastMovesCount = 0;

  constructor(root: HTMLElement, initialState: UIState, actions: UIActions) {
    this.root = root;
    this.state = initialState;
    this.actions = actions;

    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('input', this.onInput);
    this.root.addEventListener('submit', this.onSubmit);
    this.render();
  }

  update(patch: Partial<UIState>): void {
    this.state = { ...this.state, ...patch };
    this.render();
  }

  /**
   * Targeted DOM update for FPS telemetry — avoids full innerHTML rebuilds.
   */
  updateFps(fps: number): void {
    this.state.fps = fps;
    const el = document.getElementById('fps-badge');
    if (el) {
      el.textContent = `${fps} ${i18n.t.game.fpsLabel}`;
      el.style.display = fps > 0 ? '' : 'none';
    }
  }

  /**
   * Targeted DOM update for active clocks — avoids full innerHTML rebuilds every 100ms.
   */
  updateClocks(whiteMs: number, blackMs: number): void {
    this.state.whiteMs = whiteMs;
    this.state.blackMs = blackMs;
    const wEl = document.getElementById('clock-w');
    if (wEl) {
      wEl.textContent = formatClock(whiteMs);
      wEl.classList.toggle('low', whiteMs < 30_000);
    }
    const bEl = document.getElementById('clock-b');
    if (bEl) {
      bEl.textContent = formatClock(blackMs);
      bEl.classList.toggle('low', blackMs < 30_000);
    }
  }

  private render(): void {
    const t = i18n.t;
    const s = this.state;
    const lang = i18n.lang;

    // Preserve chat input value & focus if user is typing
    const activeEl = document.activeElement as HTMLInputElement | null;
    const wasChatFocused = activeEl?.id === 'chat-input';
    const chatDraft = wasChatFocused ? activeEl.value : '';
    const wasJoinFocused = activeEl?.id === 'join-code-input';

    const parts: string[] = [];

    // 1. Loading Splash
    if (s.loading) {
      parts.push(`
        <div class="loading-overlay">
          <div class="loading-logo">${t.appTitle}</div>
          <div class="loading-spinner"></div>
          <div style="font-size:0.9rem;color:rgba(248,250,252,0.82);">${escapeHtml(s.loadingLabel)}</div>
        </div>
      `);
    }

    // 2. Quick top-right utility pills (Theme + Lang + FPS + Settings icon)
    const themeIcon = s.resolvedTheme === 'dark' ? '🌙' : '☀️';
    const themeLabel = s.resolvedTheme === 'dark' ? t.game.themeDark : t.game.themeLight;
    parts.push(`
      <div class="quick-toggles interactive">
        <span id="fps-badge" class="fps-badge" style="${s.fps > 0 ? '' : 'display:none;'}">${s.fps} ${t.game.fpsLabel}</span>
        <button class="pill-toggle" data-action="quick-theme" title="Theme">${themeIcon} ${themeLabel}</button>
        <button class="pill-toggle" data-action="quick-lang" title="Language">${lang === 'ru' ? 'RU / EN' : 'EN / RU'}</button>
        <button class="pill-toggle" data-action="open-settings" title="${t.settings.title}">⚙</button>
      </div>
    `);

    // 3. Main Menu
    if (s.screen === 'menu') {
      const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      parts.push(`
        <div class="menu-screen">
          <div class="menu-card">
            <h1 class="brand-title">${t.appTitle}</h1>
            <p class="brand-sub">${t.appSubtitle}</p>
            <button class="menu-action primary" data-action="go-coaches">
              <span class="menu-action-title">⚔ ${t.menu.playCoach}</span>
              <span class="menu-action-sub">${t.menu.playCoachSub}</span>
            </button>
            <button class="menu-action" data-action="go-lobby">
              <span class="menu-action-title">🌐 ${t.menu.playFriend}</span>
              <span class="menu-action-sub">${t.menu.playFriendSub}</span>
            </button>
            <button class="menu-action" data-action="open-settings">
              <span class="menu-action-title">⚙ ${t.menu.settings}</span>
              <span class="menu-action-sub">${t.menu.settingsSub}</span>
            </button>
            <div class="menu-hint">${isTouch ? t.menu.hintMobile : t.menu.hintDesktop}</div>
          </div>
        </div>
      `);
    }

    // 4. Coach Selection Screen
    if (s.screen === 'coaches') {
      const coachCards = COACHES.map((c: CoachConfig) => {
        const selected = c.id === s.selectedCoachId;
        const tierLabel = c.tier === 'low' ? t.coaches.tierLow : c.tier === 'uci_elo' ? t.coaches.tierUci : t.coaches.tierMax;
        return `
          <div class="coach-card ${selected ? 'selected' : ''} ${c.isGalaxy ? 'galaxy' : ''}" data-action="pick-coach" data-id="${c.id}">
            ${renderCoachAvatarSvg(c, 68)}
            <div class="coach-name">${escapeHtml(c.name[lang])}</div>
            <div class="coach-elo">${c.elo} ${t.coaches.eloSuffix}${c.isGalaxy ? ` • ✨ ${t.coaches.galaxyBadge}` : ''}</div>
            <div class="coach-role">${escapeHtml(c.title[lang])} • ${tierLabel}</div>
            <p class="coach-bio">${escapeHtml(c.bio[lang])}</p>
          </div>
        `;
      }).join('');

      const timeSegs = TIME_CONTROLS.map(
        (tc) => `<button class="seg-btn ${s.selectedTimeId === tc.id ? 'active' : ''}" data-action="pick-time" data-id="${tc.id}">${tc.id === 'none' ? t.coaches.noClock : tc.label}</button>`
      ).join('');

      parts.push(`
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <h2 class="modal-title">${t.coaches.title}</h2>
              <button class="btn btn-sm" data-action="go-menu">← ${t.coaches.back}</button>
            </div>
            <div class="coaches-grid">${coachCards}</div>
            <div class="config-row">
              <div>
                <div class="config-label">${t.coaches.sideLabel}</div>
                <div class="seg-group">
                  <button class="seg-btn ${s.selectedSide === 'w' ? 'active' : ''}" data-action="pick-side" data-side="w">♔ ${t.coaches.sideWhite}</button>
                  <button class="seg-btn ${s.selectedSide === 'random' ? 'active' : ''}" data-action="pick-side" data-side="random">⚄ ${t.coaches.sideRandom}</button>
                  <button class="seg-btn ${s.selectedSide === 'b' ? 'active' : ''}" data-action="pick-side" data-side="b">♚ ${t.coaches.sideBlack}</button>
                </div>
              </div>
              <div>
                <div class="config-label">${t.coaches.timeLabel}</div>
                <div class="seg-group">${timeSegs}</div>
              </div>
              <button class="btn btn-primary" style="padding:12px 24px;font-size:1rem;" data-action="start-coach">${t.coaches.startGame} →</button>
            </div>
          </div>
        </div>
      `);
    }

    // 5. Multiplayer Lobby
    if (s.screen === 'lobby') {
      const mpTimeSegs = TIME_CONTROLS.map(
        (tc) => `<button class="seg-btn ${s.mpTimeId === tc.id ? 'active' : ''}" data-action="mp-time" data-id="${tc.id}">${tc.id === 'none' ? t.coaches.noClock : tc.label}</button>`
      ).join('');

      let bodyHtml = '';
      if (s.lobbyTab === 'create') {
        if (s.mpStatus === 'waiting' || s.mpStatus === 'creating') {
          bodyHtml = `
            <div style="text-align:center;display:flex;flex-direction:column;gap:12px;">
              <div style="font-size:0.9rem;color:var(--text-muted);">${s.mpStatus === 'creating' ? t.multiplayer.creating : t.multiplayer.waitingOpponent}</div>
              ${s.roomCode ? `<div class="room-code-box">${escapeHtml(s.roomCode)}</div>` : ''}
              ${s.roomCode ? `
                <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                  <button class="btn" data-action="copy-code">📋 ${t.multiplayer.copyCode}</button>
                  <button class="btn btn-primary" data-action="copy-invite">🔗 ${t.multiplayer.copyLink}</button>
                </div>
                <div style="font-size:0.78rem;color:var(--text-muted);">${t.multiplayer.shareHint}</div>
              ` : ''}
              <button class="btn btn-sm" style="align-self:center;" data-action="mp-leave">${t.multiplayer.leaveRoom}</button>
            </div>
          `;
        } else {
          bodyHtml = `
            <div style="display:flex;flex-direction:column;gap:14px;">
              <div>
                <div class="config-label">${t.multiplayer.yourColor}</div>
                <div class="seg-group">
                  <button class="seg-btn ${s.mpHostColor === 'w' ? 'active' : ''}" data-action="mp-color" data-side="w">♔ ${t.coaches.sideWhite}</button>
                  <button class="seg-btn ${s.mpHostColor === 'random' ? 'active' : ''}" data-action="mp-color" data-side="random">⚄ ${t.multiplayer.randomColor}</button>
                  <button class="seg-btn ${s.mpHostColor === 'b' ? 'active' : ''}" data-action="mp-color" data-side="b">♚ ${t.coaches.sideBlack}</button>
                </div>
              </div>
              <div>
                <div class="config-label">${t.coaches.timeLabel}</div>
                <div class="seg-group" style="flex-wrap:wrap;">${mpTimeSegs}</div>
              </div>
              ${s.mpError ? `<div style="color:var(--danger);font-size:0.84rem;">${escapeHtml(s.mpError)}</div>` : ''}
              <button class="btn btn-primary" data-action="mp-create">${t.multiplayer.createRoom}</button>
            </div>
          `;
        }
      } else {
        bodyHtml = `
          <div style="display:flex;flex-direction:column;gap:12px;">
            <input id="join-code-input" class="text-input" placeholder="${escapeHtml(t.multiplayer.joinPlaceholder)}" value="${escapeHtml(s.joinCodeDraft)}" maxlength="10" style="text-transform:uppercase;letter-spacing:0.12em;text-align:center;font-weight:700;" />
            ${s.mpError ? `<div style="color:var(--danger);font-size:0.84rem;">${escapeHtml(s.mpError)}</div>` : ''}
            <button class="btn btn-primary" data-action="mp-join" ${s.mpStatus === 'connecting' ? 'disabled' : ''}>
              ${s.mpStatus === 'connecting' ? t.multiplayer.connecting : t.multiplayer.joinButton}
            </button>
          </div>
        `;
      }

      parts.push(`
        <div class="modal-backdrop">
          <div class="modal-panel narrow">
            <div class="modal-header">
              <h2 class="modal-title">${t.multiplayer.title}</h2>
              <button class="btn btn-sm" data-action="go-menu">← ${t.coaches.back}</button>
            </div>
            <div class="seg-group" style="width:100%;">
              <button class="seg-btn ${s.lobbyTab === 'create' ? 'active' : ''}" style="flex:1;" data-action="lobby-tab" data-tab="create">${t.multiplayer.createTab}</button>
              <button class="seg-btn ${s.lobbyTab === 'join' ? 'active' : ''}" style="flex:1;" data-action="lobby-tab" data-tab="join">${t.multiplayer.joinTab}</button>
            </div>
            ${bodyHtml}
          </div>
        </div>
      `);
    }

    // 6. Active Game HUD
    if (s.screen === 'game') {
      const oppColor: 'w' | 'b' = s.playerColor === 'w' ? 'b' : 'w';
      const myColor: 'w' | 'b' = s.playerColor;
      const oppName = oppColor === 'w' ? s.whiteName : s.blackName;
      const oppElo = oppColor === 'w' ? s.whiteElo : s.blackElo;
      const myName = myColor === 'w' ? s.whiteName : s.blackName;
      const myElo = myColor === 'w' ? s.whiteElo : s.blackElo;

      const selectedCoach = COACHES.find((c) => c.id === s.selectedCoachId);
      const oppAvatar =
        s.mode === 'coach' && selectedCoach
          ? renderCoachAvatarSvg(selectedCoach, 44)
          : renderUserAvatarSvg(44, true);
      const myAvatar = renderUserAvatarSvg(44, false);

      const oppCap = oppColor === 'w' ? s.capturedByWhite : s.capturedByBlack;
      const myCap = myColor === 'w' ? s.capturedByWhite : s.capturedByBlack;
      const oppMatDelta = oppColor === 'w' ? s.materialDiff : -s.materialDiff;
      const myMatDelta = myColor === 'w' ? s.materialDiff : -s.materialDiff;

      const capGlyphs = (list: PieceSymbol[], colorTaken: 'w' | 'b') =>
        list.map((p) => PIECE_UNICODE[p][colorTaken]).join('');

      const oppMs = oppColor === 'w' ? s.whiteMs : s.blackMs;
      const myMs = myColor === 'w' ? s.whiteMs : s.blackMs;

      const evalPct = cpToEvalBarPct(s.evalCp, s.evalMate);
      const barFillPct = s.playerColor === 'w' ? evalPct : 100 - evalPct;
      const evalLabel = formatEvalLabel(s.evalCp, s.evalMate);

      const statusText = s.reviewPly !== null
        ? t.game.reviewModeBadge
        : s.isCheck
          ? `⚠ ${t.game.check}`
          : s.handMoving
            ? t.game.handMoving
            : s.botThinking
              ? t.game.thinking
              : s.currentTurn === s.playerColor
                ? t.game.yourTurn
                : t.game.opponentTurn;

      const movesHtml = this.buildMovesHtml(s.moves, s.reviewPly);
      const openingText = s.opening ? `${s.opening.eco} — ${s.opening.name[lang]}` : '';

      const chatHtml = s.chatMessages.length
        ? s.chatMessages
            .map((m) => `<div class="chat-msg ${m.kind}">${m.kind === 'peer' ? `<strong style="font-size:0.7rem;display:block;opacity:0.75;">${escapeHtml(m.sender)}</strong>` : ''}${escapeHtml(m.text)}</div>`)
            .join('')
        : `<div class="chat-msg system">${t.game.chatEmpty}</div>`;

      parts.push(`
        <div class="hud-root">
          <div class="hud-eval-wrap ${s.showEvalBar ? '' : 'hidden'}">
            <div class="eval-bar" title="${t.game.evalBar}">
              <div class="eval-bar-fill" style="height:${barFillPct.toFixed(1)}%;"></div>
            </div>
            <div class="eval-bar-label">${escapeHtml(evalLabel)}</div>
          </div>

          <div class="hud-top-bar">
            <div class="player-strip ${s.currentTurn === oppColor && !s.gameOver ? 'active-turn' : ''}">
              ${oppAvatar}
              <div class="player-info">
                <div class="player-name-row">
                  <span>${escapeHtml(oppName)}</span>
                  <span class="elo-chip">${oppElo}</span>
                  ${s.botThinking ? `<span class="thinking-dot">${t.game.thinking}</span>` : ''}
                </div>
                <div class="captured-row">
                  <span>${capGlyphs(oppCap, myColor)}</span>
                  ${oppMatDelta > 0 ? `<strong style="margin-left:4px;color:var(--text);">+${oppMatDelta}</strong>` : ''}
                </div>
              </div>
              ${s.clockEnabled ? `<div id="clock-${oppColor}" class="clock-box ${oppMs < 30_000 ? 'low' : ''}">${formatClock(oppMs)}</div>` : ''}
            </div>

            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
              <div class="status-chip ${s.isCheck ? 'check' : ''}">
                <span>${escapeHtml(statusText)}</span>
                ${s.evaluating ? `<span style="color:var(--accent);">• ${t.game.evaluating}</span>` : ''}
              </div>
              ${s.mode === 'multiplayer' && s.mpStatus !== 'connected' ? `<div class="status-chip" style="border-color:var(--gold);color:var(--gold);">${s.mpStatus === 'reconnecting' ? t.multiplayer.reconnecting : t.multiplayer.opponentLeft}</div>` : ''}
            </div>
          </div>

          <div class="hud-bottom-bar">
            <div class="player-strip ${s.currentTurn === myColor && !s.gameOver ? 'active-turn' : ''}">
              ${myAvatar}
              <div class="player-info">
                <div class="player-name-row">
                  <span>${escapeHtml(myName)}</span>
                  <span class="elo-chip">${myElo}</span>
                </div>
                <div class="captured-row">
                  <span>${capGlyphs(myCap, oppColor)}</span>
                  ${myMatDelta > 0 ? `<strong style="margin-left:4px;color:var(--text);">+${myMatDelta}</strong>` : ''}
                </div>
              </div>
              ${s.clockEnabled ? `<div id="clock-${myColor}" class="clock-box ${myMs < 30_000 ? 'low' : ''}">${formatClock(myMs)}</div>` : ''}
            </div>

            <div class="hud-actions">
              <button class="btn btn-sm" data-action="flip-board">↻ ${t.game.flipBoard}</button>
              ${!s.gameOver ? `<button class="btn btn-sm" data-action="offer-draw">½ ${t.game.offerDraw}</button>` : ''}
              ${!s.gameOver ? `<button class="btn btn-sm btn-danger" data-action="resign">⚑ ${t.game.resign}</button>` : ''}
              <button class="btn btn-sm" data-action="new-game">＋ ${t.game.newGame}</button>
              <button class="btn btn-sm" data-action="go-menu">${t.game.menu}</button>
            </div>
          </div>

          <aside class="side-panel">
            <div class="panel-tabs">
              <button class="panel-tab ${s.panelTab === 'moves' ? 'active' : ''}" data-action="panel-tab" data-tab="moves">${t.game.movesTab}</button>
              ${s.mode === 'multiplayer' ? `<button class="panel-tab ${s.panelTab === 'chat' ? 'active' : ''}" data-action="panel-tab" data-tab="chat">${t.game.chatTab}${s.unreadChat > 0 ? ` (${s.unreadChat})` : ''}</button>` : ''}
            </div>

            ${s.panelTab === 'moves' ? `
              ${openingText ? `<div class="opening-bar" title="${escapeHtml(openingText)}">📖 ${escapeHtml(openingText)}</div>` : ''}
              <div class="moves-scroll" id="moves-scroll">
                ${movesHtml || `<div style="font-size:0.8rem;color:var(--text-muted);padding:12px;text-align:center;">${t.game.noMovesYet}</div>`}
              </div>
              <div class="panel-footer">
                ${s.reviewPly !== null ? `<button class="btn btn-sm btn-primary" data-action="review-exit">${t.game.exitReview}</button>` : ''}
                <div class="replay-bar">
                  <button class="btn btn-sm" data-action="rev-first" title="${t.game.firstMove}">|&lt;</button>
                  <button class="btn btn-sm" data-action="rev-prev" title="${t.game.prevMove}">&lt;</button>
                  <button class="btn btn-sm" data-action="rev-next" title="${t.game.nextMove}">&gt;</button>
                  <button class="btn btn-sm" data-action="rev-last" title="${t.game.lastMove}">&gt;|</button>
                </div>
                <div class="pgn-bar">
                  <button class="btn btn-sm" data-action="copy-pgn">📋 PGN</button>
                  <button class="btn btn-sm" data-action="download-pgn">⬇ .pgn</button>
                </div>
              </div>
            ` : `
              <div class="chat-body">
                <div class="chat-messages" id="chat-messages">${chatHtml}</div>
                <form class="chat-form" id="chat-form">
                  <input id="chat-input" class="text-input" placeholder="${escapeHtml(t.game.chatPlaceholder)}" value="${escapeHtml(chatDraft)}" autocomplete="off" />
                  <button class="btn btn-sm btn-primary" type="submit">${t.game.chatSend}</button>
                </form>
              </div>
            `}
          </aside>
        </div>
      `);

      // Live move evaluation callout toast
      if (s.showLiveEval && s.evalToast && !s.gameOver) {
        const ev = s.evalToast;
        const meta = MOVE_CLASS_META[ev.classification];
        const clsInfo = t.moveClasses[ev.classification];
        const reason = t.moveEval[ev.reasonKey];
        const bestHint =
          ev.classification !== 'best' && ev.classification !== 'book' && ev.classification !== 'brilliant' && ev.bestMoveSan
            ? ` • ${t.moveEval.bestWas}: ${ev.bestMoveSan}`
            : '';
        parts.push(`
          <div class="eval-toast">
            <div class="eval-toast-symbol" style="background:${meta.color};">${meta.symbol}</div>
            <div class="eval-toast-text">
              <div class="eval-toast-title" style="color:${meta.color};">${escapeHtml(ev.san)} — ${escapeHtml(clsInfo.label)}</div>
              <div class="eval-toast-sub">${escapeHtml(reason)}${escapeHtml(bestHint)}</div>
            </div>
          </div>
        `);
      }

      // Incoming Draw / Rematch banners
      if (s.incomingDrawOffer && !s.gameOver) {
        parts.push(`
          <div class="banner-prompt">
            <span style="font-size:0.86rem;font-weight:600;">${t.game.drawOfferReceived}</span>
            <button class="btn btn-sm btn-primary" data-action="draw-accept">${t.game.accept}</button>
            <button class="btn btn-sm" data-action="draw-decline">${t.game.decline}</button>
          </div>
        `);
      }
      if (s.incomingRematchOffer) {
        parts.push(`
          <div class="banner-prompt">
            <span style="font-size:0.86rem;font-weight:600;">${t.game.rematchOfferReceived}</span>
            <button class="btn btn-sm btn-primary" data-action="rematch-accept">${t.game.accept}</button>
            <button class="btn btn-sm" data-action="rematch-decline">${t.game.decline}</button>
          </div>
        `);
      }
    }

    // 7. Promotion Modal
    if (s.promotionColor) {
      const col = s.promotionColor;
      const choices: Array<{ type: PieceSymbol; label: string }> = [
        { type: 'q', label: t.game.pieceQueen },
        { type: 'r', label: t.game.pieceRook },
        { type: 'b', label: t.game.pieceBishop },
        { type: 'n', label: t.game.pieceKnight },
      ];
      parts.push(`
        <div class="modal-backdrop">
          <div class="modal-panel narrow">
            <h3 class="modal-title" style="font-size:1.25rem;text-align:center;">${t.game.promoteTitle}</h3>
            <div class="promo-grid">
              ${choices
                .map(
                  (ch) => `
                  <button class="promo-btn" data-action="promote" data-piece="${ch.type}">
                    <span class="promo-glyph">${PIECE_UNICODE[ch.type][col]}</span>
                    <span style="font-size:0.78rem;font-weight:600;">${ch.label}</span>
                  </button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `);
    }

    // 8. Game Over & Game Review Overlay
    if (s.screen === 'game' && s.gameOver && !s.gameOverMinimized) {
      const g = s.gameOver;
      const title =
        g.winner === 'draw'
          ? t.gameOver.draw
          : g.winner === s.playerColor
            ? t.gameOver.victory
            : t.gameOver.defeat;
      const reasonMap: Record<GameResult['reason'], string> = {
        checkmate: t.gameOver.reasonCheckmate,
        stalemate: t.gameOver.reasonStalemate,
        fifty_move: t.gameOver.reasonFiftyMove,
        threefold: t.gameOver.reasonThreefold,
        insufficient: t.gameOver.reasonInsufficient,
        resign: t.gameOver.reasonResign,
        draw_agreement: t.gameOver.reasonDrawAgreement,
        timeout: t.gameOver.reasonTimeout,
      };
      const evals = s.moves.map((m) => m.evaluation).filter((e): e is MoveEvaluation => Boolean(e));
      const accW = aggregateAccuracy(evals, 'w');
      const accB = aggregateAccuracy(evals, 'b');

      const classesOrder: MoveClass[] = [
        'brilliant', 'great', 'best', 'excellent', 'good', 'book',
        'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder',
      ];
      const countByClass = (cls: MoveClass, color: 'w' | 'b') =>
        evals.filter((e) => e.classification === cls && (e.ply % 2 === 1 ? 'w' : 'b') === color).length;

      const breakdownHtml = classesOrder
        .filter((cls) => countByClass(cls, 'w') + countByClass(cls, 'b') > 0)
        .map((cls) => {
          const meta = MOVE_CLASS_META[cls];
          const cw = countByClass(cls, 'w');
          const cb = countByClass(cls, 'b');
          return `
            <div class="breakdown-item">
              <span style="color:${meta.color};font-weight:700;">${meta.symbol} ${t.moveClasses[cls].label.replace(/[!?]+$/, '')}</span>
              <span style="font-variant-numeric:tabular-nums;font-weight:700;">${cw} / ${cb}</span>
            </div>
          `;
        })
        .join('');

      parts.push(`
        <div class="modal-backdrop">
          <div class="modal-panel" style="max-width:720px;">
            <div class="modal-header">
              <div>
                <h2 class="modal-title">${escapeHtml(title)}</h2>
                <div style="font-size:0.88rem;color:var(--text-muted);">${escapeHtml(reasonMap[g.reason])}</div>
              </div>
              <button class="btn btn-sm" data-action="close-gameover">✕</button>
            </div>

            <div class="accuracy-grid">
              <div class="accuracy-card">
                <div style="font-size:0.8rem;color:var(--text-muted);">♔ ${escapeHtml(s.whiteName)}</div>
                <div class="accuracy-value">${accW !== null ? `${accW.toFixed(1)}%` : '—'}</div>
                <div style="font-size:0.72rem;color:var(--text-soft);">${t.gameOver.accuracyTitle}</div>
              </div>
              <div class="accuracy-card">
                <div style="font-size:0.8rem;color:var(--text-muted);">♚ ${escapeHtml(s.blackName)}</div>
                <div class="accuracy-value">${accB !== null ? `${accB.toFixed(1)}%` : '—'}</div>
                <div style="font-size:0.72rem;color:var(--text-soft);">${t.gameOver.accuracyTitle}</div>
              </div>
            </div>

            <div class="eval-chart-box">
              <div style="font-size:0.78rem;font-weight:700;margin-bottom:6px;">${t.gameOver.evalChartTitle}</div>
              ${renderEvalChartSvg(s.moves)}
              <div style="font-size:0.7rem;color:var(--text-muted);margin-top:4px;">${s.evaluating ? t.gameOver.analyzingGame : t.gameOver.evalChartHint}</div>
            </div>

            ${breakdownHtml ? `<div><div class="config-label">${t.gameOver.breakdownTitle} (♔ / ♚)</div><div class="breakdown-grid">${breakdownHtml}</div></div>` : ''}

            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding-top:6px;border-top:1px solid var(--border);">
              <button class="btn" data-action="review-board">🔍 ${t.gameOver.reviewBoard}</button>
              <button class="btn btn-primary" data-action="rematch" ${s.rematchWaiting ? 'disabled' : ''}>↻ ${s.rematchWaiting ? t.multiplayer.rematchWaiting : t.gameOver.rematch}</button>
              ${s.mode === 'coach' ? `<button class="btn" data-action="go-coaches">${t.gameOver.chooseCoach}</button>` : ''}
              <button class="btn" data-action="download-pgn">⬇ ${t.gameOver.exportPgn}</button>
              <button class="btn" data-action="go-menu">${t.gameOver.mainMenu}</button>
            </div>
          </div>
        </div>
      `);
    }

    // 9. Settings Modal
    if (s.settingsOpen) {
      parts.push(`
        <div class="modal-backdrop">
          <div class="modal-panel narrow">
            <div class="modal-header">
              <h2 class="modal-title">${t.settings.title}</h2>
              <button class="btn btn-sm" data-action="close-settings">${t.settings.close}</button>
            </div>
            <div>
              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.theme}</span>
                <div class="seg-group">
                  <button class="seg-btn ${s.themePref === 'light' ? 'active' : ''}" data-action="set-theme" data-val="light">☀ ${t.settings.themeLight}</button>
                  <button class="seg-btn ${s.themePref === 'dark' ? 'active' : ''}" data-action="set-theme" data-val="dark">🌙 ${t.settings.themeDark}</button>
                  <button class="seg-btn ${s.themePref === 'system' ? 'active' : ''}" data-action="set-theme" data-val="system">${t.settings.themeSystem}</button>
                </div>
              </div>

              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.language}</span>
                <div class="seg-group">
                  <button class="seg-btn ${lang === 'ru' ? 'active' : ''}" data-action="set-lang" data-val="ru">RU</button>
                  <button class="seg-btn ${lang === 'en' ? 'active' : ''}" data-action="set-lang" data-val="en">EN</button>
                </div>
              </div>

              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.volume}</span>
                <div style="display:flex;align-items:center;gap:8px;">
                  <input id="volume-slider" type="range" min="0" max="1" step="0.02" value="${s.muted ? 0 : s.volume}" />
                  <button class="btn btn-sm" data-action="toggle-mute">${s.muted ? '🔇' : '🔊'}</button>
                </div>
              </div>

              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.showEvalBar}</span>
                <button class="btn btn-sm ${s.showEvalBar ? 'btn-primary' : ''}" data-action="toggle-evalbar">${s.showEvalBar ? 'ON' : 'OFF'}</button>
              </div>

              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.showLiveEval}</span>
                <button class="btn btn-sm ${s.showLiveEval ? 'btn-primary' : ''}" data-action="toggle-liveeval">${s.showLiveEval ? 'ON' : 'OFF'}</button>
              </div>

              <div class="setting-row">
                <span style="font-size:0.9rem;font-weight:600;">${t.settings.showBloom}</span>
                <button class="btn btn-sm ${s.bloomEnabled ? 'btn-primary' : ''}" data-action="toggle-bloom">${s.bloomEnabled ? 'ON' : 'OFF'}</button>
              </div>
            </div>
            <div style="font-size:0.74rem;color:var(--text-soft);text-align:center;">${t.settings.resetHint}</div>
          </div>
        </div>
      `);
    }

    // 10. Simple Toast Notification
    if (s.simpleToast) {
      parts.push(`<div class="simple-toast">${escapeHtml(s.simpleToast)}</div>`);
    }

    this.root.innerHTML = parts.join('');

    // Auto-scroll moves list only when a new move arrived
    if (s.moves.length !== this.lastMovesCount) {
      this.lastMovesCount = s.moves.length;
      const ms = document.getElementById('moves-scroll');
      if (ms) ms.scrollTop = ms.scrollHeight;
    }
    const chatEl = document.getElementById('chat-messages');
    if (chatEl && s.panelTab === 'chat') {
      chatEl.scrollTop = chatEl.scrollHeight;
    }

    if (wasChatFocused) {
      const ci = document.getElementById('chat-input') as HTMLInputElement | null;
      if (ci) {
        ci.focus();
        ci.setSelectionRange(ci.value.length, ci.value.length);
      }
    }
    if (wasJoinFocused) {
      const ji = document.getElementById('join-code-input') as HTMLInputElement | null;
      if (ji) {
        ji.focus();
        ji.setSelectionRange(ji.value.length, ji.value.length);
      }
    }
  }

  private buildMovesHtml(moves: readonly MoveRecord[], reviewPly: number | null): string {
    if (moves.length === 0) return '';
    const isDark = this.state.resolvedTheme === 'dark';
    const rows: string[] = [];

    for (let i = 0; i < moves.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const wm = moves[i];
      const bm = moves[i + 1];

      const cell = (m?: MoveRecord) => {
        if (!m) return '<div></div>';
        const active = reviewPly === m.ply || (reviewPly === null && m.ply === moves.length);
        const ev = m.evaluation;
        let badge = '';
        if (ev) {
          const meta = MOVE_CLASS_META[ev.classification];
          const bg = isDark ? meta.bgDark : meta.bgLight;
          badge = `<span class="move-badge" style="color:${meta.color};background:${bg};" title="${escapeHtml(i18n.t.moveClasses[ev.classification].label)}">${meta.symbol}</span>`;
        }
        return `
          <div class="move-cell ${active ? 'active' : ''}" data-action="jump-ply" data-ply="${m.ply}">
            <span>${escapeHtml(m.san)}</span>
            ${badge}
          </div>
        `;
      };

      rows.push(`<div class="move-row"><div class="move-num">${num}.</div>${cell(wm)}${cell(bm)}</div>`);
    }
    return rows.join('');
  }

  private onClick = (e: Event): void => {
    const target = (e.target as HTMLElement | null)?.closest('[data-action]') as HTMLElement | null;
    if (!target) return;

    const action = target.dataset.action;
    switch (action) {
      case 'quick-theme':
        this.actions.onSetThemePref(this.state.resolvedTheme === 'dark' ? 'light' : 'dark');
        break;
      case 'quick-lang':
        this.actions.onSetLang(i18n.lang === 'ru' ? 'en' : 'ru');
        break;
      case 'open-settings':
        this.actions.onOpenSettings(true);
        break;
      case 'close-settings':
        this.actions.onOpenSettings(false);
        break;
      case 'go-menu':
        this.actions.onNavigate('menu');
        break;
      case 'go-coaches':
        this.actions.onNavigate('coaches');
        break;
      case 'go-lobby':
        this.actions.onNavigate('lobby');
        break;
      case 'pick-coach':
        if (target.dataset.id) this.actions.onSelectCoach(target.dataset.id);
        break;
      case 'pick-side':
        this.actions.onSelectSide((target.dataset.side as 'w' | 'b' | 'random') || 'w');
        break;
      case 'pick-time':
        if (target.dataset.id) this.actions.onSelectTime(target.dataset.id);
        break;
      case 'start-coach':
        this.actions.onStartCoachGame();
        break;
      case 'lobby-tab':
        this.actions.onLobbyTab((target.dataset.tab as 'create' | 'join') || 'create');
        break;
      case 'mp-color':
        this.actions.onMpHostColor((target.dataset.side as 'w' | 'b' | 'random') || 'random');
        break;
      case 'mp-time':
        if (target.dataset.id) this.actions.onMpTime(target.dataset.id);
        break;
      case 'mp-create':
        this.actions.onCreateRoom();
        break;
      case 'mp-join':
        this.actions.onJoinRoom(this.state.joinCodeDraft);
        break;
      case 'mp-leave':
        this.actions.onLeaveRoom();
        break;
      case 'copy-code':
        this.actions.onCopyText(this.state.roomCode, i18n.t.multiplayer.copied);
        break;
      case 'copy-invite':
        this.actions.onCopyText(this.state.inviteUrl, i18n.t.multiplayer.copied);
        break;
      case 'flip-board':
        this.actions.onFlipBoard();
        break;
      case 'offer-draw':
        this.actions.onOfferDraw();
        break;
      case 'draw-accept':
        this.actions.onRespondDraw(true);
        break;
      case 'draw-decline':
        this.actions.onRespondDraw(false);
        break;
      case 'rematch':
        this.actions.onRematch();
        break;
      case 'rematch-accept':
        this.actions.onRespondRematch(true);
        break;
      case 'rematch-decline':
        this.actions.onRespondRematch(false);
        break;
      case 'resign':
        this.actions.onResign();
        break;
      case 'new-game':
        this.actions.onNewGame();
        break;
      case 'promote':
        if (target.dataset.piece) {
          this.actions.onSelectPromotion(target.dataset.piece as PieceSymbol);
        }
        break;
      case 'jump-ply': {
        const ply = parseInt(target.dataset.ply || '0', 10);
        this.actions.onReviewJump(ply >= this.state.moves.length ? null : ply);
        break;
      }
      case 'chart-jump': {
        const ply = parseInt(target.dataset.ply || '0', 10);
        this.actions.onToggleGameOverOverlay(true);
        this.actions.onReviewJump(ply >= this.state.moves.length ? null : ply);
        break;
      }
      case 'review-exit':
      case 'rev-last':
        this.actions.onReviewJump(null);
        break;
      case 'rev-first':
        this.actions.onReviewJump(0);
        break;
      case 'rev-prev': {
        const cur = this.state.reviewPly === null ? this.state.moves.length : this.state.reviewPly;
        this.actions.onReviewJump(Math.max(0, cur - 1));
        break;
      }
      case 'rev-next': {
        const cur = this.state.reviewPly === null ? this.state.moves.length : this.state.reviewPly;
        const next = cur + 1;
        this.actions.onReviewJump(next >= this.state.moves.length ? null : next);
        break;
      }
      case 'copy-pgn':
        this.actions.onCopyPgn();
        break;
      case 'download-pgn':
        this.actions.onDownloadPgn();
        break;
      case 'panel-tab':
        this.actions.onPanelTab((target.dataset.tab as 'moves' | 'chat') || 'moves');
        break;
      case 'close-gameover':
      case 'review-board':
        this.actions.onToggleGameOverOverlay(true);
        break;
      case 'set-theme':
        this.actions.onSetThemePref((target.dataset.val as ThemePreference) || 'system');
        break;
      case 'set-lang':
        this.actions.onSetLang((target.dataset.val as Lang) || 'ru');
        break;
      case 'toggle-mute':
        this.actions.onToggleMute();
        break;
      case 'toggle-evalbar':
        this.actions.onToggleEvalBar();
        break;
      case 'toggle-liveeval':
        this.actions.onToggleLiveEval();
        break;
      case 'toggle-bloom':
        this.actions.onToggleBloom();
        break;
    }
  };

  private onInput = (e: Event): void => {
    const el = e.target as HTMLInputElement | null;
    if (!el) return;
    if (el.id === 'volume-slider') {
      this.actions.onSetVolume(parseFloat(el.value));
    } else if (el.id === 'join-code-input') {
      this.actions.onJoinCodeDraft(el.value.toUpperCase());
    }
  };

  private onSubmit = (e: Event): void => {
    const form = e.target as HTMLFormElement | null;
    if (!form || form.id !== 'chat-form') return;
    e.preventDefault();
    const input = document.getElementById('chat-input') as HTMLInputElement | null;
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    this.actions.onSendChat(text);
  };

  dispose(): void {
    this.root.removeEventListener('click', this.onClick);
    this.root.removeEventListener('input', this.onInput);
    this.root.removeEventListener('submit', this.onSubmit);
  }
}
