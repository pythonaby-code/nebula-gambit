import type { PieceSymbol, Square } from 'chess.js';
import { SoundManager } from './audio/SoundManager';
import { getCoachById, type CoachConfig } from './data/coaches';
import { BotController } from './engine/BotController';
import { MoveEvaluator } from './engine/MoveEvaluator';
import { ClockManager, getTimeControl } from './game/ClockManager';
import { GameSession, type MoveRecord } from './game/GameSession';
import { i18n } from './i18n/translations';
import {
  buildInviteUrl,
  PeerMultiplayer,
  sanitizeRoomCode,
  type NetMessage,
} from './network/PeerMultiplayer';
import { ChessScene } from './scene/ChessScene';
import './styles/main.css';
import {
  UIManager,
  type ChatMessage,
  type ScreenName,
  type ThemePreference,
  type UIState,
} from './ui/UIManager';

const THEME_KEY = 'nebula_gambit_theme';
const EVALBAR_KEY = 'nebula_gambit_evalbar';
const LIVEEVAL_KEY = 'nebula_gambit_liveeval';
const BLOOM_KEY = 'nebula_gambit_bloom';

function loadBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {
    // ignore
  }
  return fallback;
}

function loadThemePref(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    // ignore
  }
  return 'system';
}

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

class NebulaGambitApp {
  private sound = new SoundManager();
  private session = new GameSession();
  private bot = new BotController();
  private evaluator = new MoveEvaluator();
  private clock: ClockManager;
  private mp: PeerMultiplayer;
  private scene3d: ChessScene;
  private ui: UIManager;

  private mode: 'coach' | 'multiplayer' = 'coach';
  private activeCoach: CoachConfig = getCoachById('sofia');
  private playerColor: 'w' | 'b' = 'w';
  private pendingPromotion: { from: Square; to: Square } | null = null;
  private moveBusy = false;
  private botThinking = false;
  private mpHostColorResolved: 'w' | 'b' = 'w';
  private mpHostColorChoice: 'w' | 'b' | 'random' = 'random';
  private mpTimeChoice = '5+0';
  private selectedSide: 'w' | 'b' | 'random' = 'w';
  private selectedTimeId = 'none';
  private themePref: ThemePreference = loadThemePref();
  private resolvedTheme: 'light' | 'dark';
  private showEvalBar = loadBool(EVALBAR_KEY, true);
  private showLiveEval = loadBool(LIVEEVAL_KEY, true);
  private bloomEnabled = loadBool(BLOOM_KEY, true);
  private chatMessages: ChatMessage[] = [];
  private unreadChat = 0;
  private evalToastTimer: number | null = null;
  private simpleToastTimer: number | null = null;
  private screen: ScreenName = 'menu';
  private panelTab: 'moves' | 'chat' = 'moves';
  private gameOverMinimized = false;
  private evalCp = 0;
  private evalMate: number | null = null;
  private evaluatingCount = 0;
  private gameGeneration = 0;
  private botReady = false;
  private evalReady = false;

  constructor() {
    this.resolvedTheme = resolveTheme(this.themePref);
    document.documentElement.dataset.theme = this.resolvedTheme;
    document.documentElement.lang = i18n.lang;

    const canvasRoot = document.getElementById('canvas-root')!;
    const uiRoot = document.getElementById('ui-root')!;

    this.clock = new ClockManager({
      onTick: (whiteMs, blackMs) => {
        if (this.screen === 'game') {
          this.ui.updateClocks(whiteMs, blackMs);
        }
      },
      onFlag: (loser) => {
        if (this.session.isGameOver()) return;
        this.session.setResult({ winner: loser === 'w' ? 'b' : 'w', reason: 'timeout' });
        this.handleGameEnded();
      },
    });

    this.mp = new PeerMultiplayer({
      onStatus: (status, detail) => this.handleMpStatus(status, detail),
      onMessage: (msg) => this.handleMpMessage(msg),
    });

    this.scene3d = new ChessScene(canvasRoot, (fps) => {
      this.ui.updateFps(fps);
    });
    this.scene3d.applyTheme(this.resolvedTheme);
    this.scene3d.setBloomEnabled(this.bloomEnabled);

    const initialState: UIState = {
      screen: 'menu',
      loading: true,
      loadingLabel: i18n.t.game.loadingScene,
      fps: 0,
      themePref: this.themePref,
      resolvedTheme: this.resolvedTheme,
      volume: this.sound.getVolume(),
      muted: this.sound.isMuted(),
      showEvalBar: this.showEvalBar,
      showLiveEval: this.showLiveEval,
      bloomEnabled: this.bloomEnabled,
      selectedCoachId: this.activeCoach.id,
      selectedSide: this.selectedSide,
      selectedTimeId: this.selectedTimeId,
      lobbyTab: 'create',
      mpStatus: 'idle',
      mpError: '',
      roomCode: '',
      inviteUrl: '',
      joinCodeDraft: '',
      mpHostColor: this.mpHostColorChoice,
      mpTimeId: this.mpTimeChoice,
      mode: this.mode,
      playerColor: this.playerColor,
      currentTurn: 'w',
      isCheck: false,
      botThinking: false,
      handMoving: false,
      evaluating: false,
      whiteName: i18n.t.game.you,
      blackName: this.activeCoach.name[i18n.lang],
      whiteElo: 1200,
      blackElo: this.activeCoach.elo,
      clockEnabled: false,
      whiteMs: 0,
      blackMs: 0,
      moves: [],
      opening: null,
      reviewPly: null,
      capturedByWhite: [],
      capturedByBlack: [],
      materialDiff: 0,
      evalCp: 0,
      evalMate: null,
      panelTab: 'moves',
      chatMessages: [],
      unreadChat: 0,
      settingsOpen: false,
      promotionColor: null,
      incomingDrawOffer: false,
      incomingRematchOffer: false,
      rematchWaiting: false,
      gameOver: null,
      gameOverMinimized: false,
      evalToast: null,
      simpleToast: null,
    };

    this.ui = new UIManager(uiRoot, initialState, {
      onNavigate: (screen) => this.navigate(screen),
      onSelectCoach: (id) => {
        this.sound.play('uiClick');
        this.activeCoach = getCoachById(id);
        this.scene3d.setCoachVisual(this.activeCoach);
        this.ui.update({ selectedCoachId: id });
      },
      onSelectSide: (side) => {
        this.sound.play('uiClick');
        this.selectedSide = side;
        this.ui.update({ selectedSide: side });
      },
      onSelectTime: (id) => {
        this.sound.play('uiClick');
        this.selectedTimeId = id;
        this.ui.update({ selectedTimeId: id });
      },
      onStartCoachGame: () => this.startCoachGame(),

      onLobbyTab: (tab) => {
        this.sound.play('uiClick');
        this.ui.update({ lobbyTab: tab, mpError: '' });
      },
      onMpHostColor: (color) => {
        this.sound.play('uiClick');
        this.mpHostColorChoice = color;
        this.ui.update({ mpHostColor: color });
      },
      onMpTime: (id) => {
        this.sound.play('uiClick');
        this.mpTimeChoice = id;
        this.ui.update({ mpTimeId: id });
      },
      onCreateRoom: () => void this.createMpRoom(),
      onJoinRoom: (code) => void this.joinMpRoom(code),
      onLeaveRoom: () => {
        this.mp.leave();
        this.ui.update({ mpStatus: 'idle', roomCode: '', inviteUrl: '', mpError: '' });
      },
      onJoinCodeDraft: (code) => {
        this.ui.update({ joinCodeDraft: sanitizeRoomCode(code), mpError: '' });
      },
      onCopyText: (text, feedback) => {
        void navigator.clipboard?.writeText(text);
        this.showSimpleToast(feedback);
      },

      onFlipBoard: () => {
        this.sound.play('uiClick');
        this.scene3d.flipCamera();
      },
      onOfferDraw: () => this.offerDraw(),
      onRespondDraw: (accept) => this.respondDraw(accept),
      onResign: () => this.resignGame(),
      onNewGame: () => this.requestNewGame(),
      onRematch: () => this.requestRematch(),
      onRespondRematch: (accept) => this.respondRematch(accept),
      onSelectPromotion: (piece) => this.completePromotion(piece),
      onReviewJump: (ply) => this.jumpToReviewPly(ply),
      onCopyPgn: () => {
        void navigator.clipboard?.writeText(this.session.exportPgn());
        this.showSimpleToast(i18n.t.game.pgnCopied);
      },
      onDownloadPgn: () => this.downloadPgn(),
      onPanelTab: (tab) => {
        this.panelTab = tab;
        if (tab === 'chat') this.unreadChat = 0;
        this.ui.update({ panelTab: tab, unreadChat: this.unreadChat });
      },
      onSendChat: (text) => this.sendChat(text),
      onToggleGameOverOverlay: (minimized) => {
        this.gameOverMinimized = minimized;
        this.ui.update({ gameOverMinimized: minimized });
      },

      onOpenSettings: (open) => {
        this.sound.play('uiClick');
        this.ui.update({ settingsOpen: open });
      },
      onSetThemePref: (pref) => this.setThemePref(pref),
      onSetLang: (lang) => {
        this.sound.play('uiClick');
        i18n.setLang(lang);
      },
      onSetVolume: (vol) => {
        this.sound.setVolume(vol);
        this.ui.update({ volume: this.sound.getVolume(), muted: this.sound.isMuted() });
      },
      onToggleMute: () => {
        const m = this.sound.toggleMute();
        this.ui.update({ muted: m });
      },
      onToggleEvalBar: () => {
        this.showEvalBar = !this.showEvalBar;
        try { localStorage.setItem(EVALBAR_KEY, this.showEvalBar ? '1' : '0'); } catch { /* ignore */ }
        this.ui.update({ showEvalBar: this.showEvalBar });
      },
      onToggleLiveEval: () => {
        this.showLiveEval = !this.showLiveEval;
        try { localStorage.setItem(LIVEEVAL_KEY, this.showLiveEval ? '1' : '0'); } catch { /* ignore */ }
        this.ui.update({ showLiveEval: this.showLiveEval });
      },
      onToggleBloom: () => {
        this.bloomEnabled = !this.bloomEnabled;
        try { localStorage.setItem(BLOOM_KEY, this.bloomEnabled ? '1' : '0'); } catch { /* ignore */ }
        this.scene3d.setBloomEnabled(this.bloomEnabled);
        this.ui.update({ bloomEnabled: this.bloomEnabled });
      },
    });

    // Attach drag controller to 3D board (Variant A: drag previews -> hand executes!)
    this.scene3d.attachDrag({
      canInteract: () => this.canPlayerInteract(),
      getPlayerColor: () => this.playerColor,
      getLegalMovesFrom: (sq) => this.session.getLegalMovesFrom(sq),
      onPiecePickedUp: () => this.sound.play('pickup'),
      onIllegalDrop: () => {
        this.sound.play('illegal');
        this.showSimpleToast(i18n.t.game.dragIllegalHint);
      },
      onValidMoveIntended: (from, to) => {
        if (this.session.isPromotionMove(from, to)) {
          this.pendingPromotion = { from, to };
          this.ui.update({ promotionColor: this.playerColor });
          return;
        }
        void this.executeMoveWithHand(from, to, undefined, 'local');
      },
    });

    // React to live language switch
    i18n.subscribe(() => {
      document.documentElement.lang = i18n.lang;
      this.syncHud();
    });

    // React to OS theme changes when set to 'system'
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (this.themePref === 'system') {
        this.applyResolvedTheme('system');
      }
    });

    // Expose read-only telemetry / debug handle for acceptance testing
    (window as unknown as Record<string, unknown>).__nebulaDebug = {
      getFen: () => this.session.getFen(),
      getMoves: () => this.session.getMoves().map((m) => m.san),
      getEvals: () => this.session.getEvaluations(),
      getFps: () => this.scene3d.getFps(),
      getMemory: () => this.scene3d.getMemoryStats(),
      isHandAnimating: () => this.scene3d.hand.isAnimating(),
      isBotThinking: () => this.botThinking,
      getScreen: () => this.screen,
      getTheme: () => this.resolvedTheme,
      getPlayerColor: () => this.playerColor,
      getRoomCode: () => this.mp.getRoomCode(),
      getTransport: () => this.mp.getTransportLabel(),
      getEngineStatus: () => ({ botReady: this.botReady, evalReady: this.evalReady }),
      setCamera: (x: number, y: number, z: number) => {
        this.scene3d.setMenuOrbit(false);
        this.scene3d.camera.position.set(x, y, z);
        this.scene3d.controls.update();
      },
      playLocalMove: (from: Square, to: Square, promotion?: PieceSymbol) => {
        if (!this.canPlayerInteract()) return false;
        void this.executeMoveWithHand(from, to, promotion, 'local');
        return true;
      },
    };

    void this.boot();
  }

  private async boot(): Promise<void> {
    try {
      await this.scene3d.loadAssets((stage) => {
        this.ui.update({
          loadingLabel: stage === 'hand' ? i18n.t.game.loadingHand : i18n.t.game.loadingScene,
        });
      });

      this.scene3d.board.syncFromFen(this.session.getFen());
      this.scene3d.setCoachVisual(this.activeCoach);

      this.ui.update({ loadingLabel: i18n.t.game.loadingEngine });
      await Promise.all([
        this.bot
          .init()
          .then(() => {
            this.botReady = true;
          })
          .catch((err) => {
            console.error('Bot Stockfish worker init failed:', err);
          }),
        this.evaluator
          .init()
          .then(() => {
            this.evalReady = true;
          })
          .catch((err) => {
            console.error('Evaluator Stockfish worker init failed:', err);
          }),
      ]);

      // Check URL for ?room=XXXXXX invite link
      const params = new URLSearchParams(window.location.search);
      const roomParam = sanitizeRoomCode(params.get('room') || '');
      if (roomParam.length >= 4) {
        this.screen = 'lobby';
        this.ui.update({
          loading: false,
          screen: 'lobby',
          lobbyTab: 'join',
          joinCodeDraft: roomParam,
        });
        void this.joinMpRoom(roomParam);
      } else {
        this.ui.update({ loading: false });
      }
    } catch (err) {
      console.error('Boot failed:', err);
      this.ui.update({ loading: false, simpleToast: String(err) });
    }
  }

  private setThemePref(pref: ThemePreference): void {
    this.sound.play('uiClick');
    this.themePref = pref;
    try {
      localStorage.setItem(THEME_KEY, pref);
    } catch {
      // ignore
    }
    this.applyResolvedTheme(pref);
  }

  private applyResolvedTheme(pref: ThemePreference): void {
    this.resolvedTheme = resolveTheme(pref);
    document.documentElement.dataset.theme = this.resolvedTheme;
    this.scene3d.applyTheme(this.resolvedTheme);
    this.ui.update({ themePref: pref, resolvedTheme: this.resolvedTheme });
  }

  private navigate(screen: ScreenName): void {
    this.sound.play('uiClick');
    if (screen !== 'game') {
      this.bot.cancel();
      this.scene3d.hand.cancel();
      this.clock.stop();
      this.botThinking = false;
      this.moveBusy = false;
      this.scene3d.opponent.setThinking(false);
      this.scene3d.clearSelection();
      this.scene3d.board.showPendingTarget(null);
      if (screen === 'menu') {
        this.scene3d.setMenuOrbit(true);
      }
    }
    if (screen !== 'lobby' && screen !== 'game' && this.mp.isConnected()) {
      this.mp.leave();
    }
    this.screen = screen;
    this.ui.update({
      screen,
      settingsOpen: false,
      gameOver: screen === 'game' ? this.session.getResult() : null,
      incomingDrawOffer: false,
      incomingRematchOffer: false,
    });
  }

  private canPlayerInteract(): boolean {
    if (this.screen !== 'game') return false;
    if (this.session.isGameOver()) return false;
    if (this.session.getReviewPly() !== null) return false;
    if (this.moveBusy || this.scene3d.hand.isAnimating()) return false;
    if (this.botThinking) return false;
    if (this.pendingPromotion) return false;
    if (this.session.getTurn() !== this.playerColor) return false;
    if (this.mode === 'multiplayer' && !this.mp.isConnected()) return false;
    return true;
  }

  private startCoachGame(swapColor = false): void {
    this.sound.unlock();
    this.sound.play('gameStart');
    this.gameGeneration++;
    this.mode = 'coach';
    this.bot.cancel();
    this.scene3d.hand.cancel();
    this.scene3d.clearSelection();
    this.scene3d.board.showPendingTarget(null);

    if (swapColor) {
      this.playerColor = this.playerColor === 'w' ? 'b' : 'w';
    } else if (this.selectedSide === 'random') {
      this.playerColor = Math.random() < 0.5 ? 'w' : 'b';
    } else {
      this.playerColor = this.selectedSide;
    }

    const whiteName = this.playerColor === 'w' ? i18n.t.game.you : this.activeCoach.name[i18n.lang];
    const blackName = this.playerColor === 'b' ? i18n.t.game.you : this.activeCoach.name[i18n.lang];
    const whiteElo = this.playerColor === 'w' ? 1200 : this.activeCoach.elo;
    const blackElo = this.playerColor === 'b' ? 1200 : this.activeCoach.elo;

    this.session.reset({ whiteName, blackName, whiteElo, blackElo });
    this.scene3d.board.syncFromFen(this.session.getFen());
    this.scene3d.board.setLastMove(null, null);
    this.scene3d.opponent.setSide(this.playerColor);
    this.scene3d.opponent.setVisible(true);
    this.scene3d.setCoachVisual(this.activeCoach);
    this.scene3d.focusSide(this.playerColor);

    const tc = getTimeControl(this.selectedTimeId);
    this.clock.configure(tc);
    if (tc.initialMs > 0) this.clock.startTurn('w');

    this.screen = 'game';
    this.panelTab = 'moves';
    this.gameOverMinimized = false;
    this.moveBusy = false;
    this.botThinking = false;
    this.evalCp = 0;
    this.evalMate = null;
    this.evaluatingCount = 0;
    this.chatMessages = [];

    void this.bot.reset();
    void this.evaluator.reset().then(() => {
      this.evaluator.preparePosition(this.session.getFen());
    });

    this.syncHud();

    if (this.playerColor === 'b') {
      void this.triggerBotMove(this.gameGeneration);
    }
  }

  private startMultiplayerGame(hostColor: 'w' | 'b', timeControlId: string): void {
    this.sound.unlock();
    this.sound.play('gameStart');
    this.gameGeneration++;
    this.mode = 'multiplayer';
    this.mpHostColorResolved = hostColor;
    this.mpTimeChoice = timeControlId;

    const myRole = this.mp.getRole();
    this.playerColor = myRole === 'host' ? hostColor : hostColor === 'w' ? 'b' : 'w';

    this.scene3d.hand.cancel();
    this.scene3d.clearSelection();
    this.scene3d.board.showPendingTarget(null);

    const whiteName = this.playerColor === 'w' ? i18n.t.game.you : i18n.t.game.friend;
    const blackName = this.playerColor === 'b' ? i18n.t.game.you : i18n.t.game.friend;
    this.session.reset({ whiteName, blackName, whiteElo: 1500, blackElo: 1500 });
    this.scene3d.board.syncFromFen(this.session.getFen());
    this.scene3d.board.setLastMove(null, null);
    this.scene3d.opponent.setSide(this.playerColor);
    this.scene3d.opponent.setVisible(true);
    this.scene3d.setCoachVisual(null);
    this.scene3d.focusSide(this.playerColor);

    const tc = getTimeControl(timeControlId);
    this.clock.configure(tc);
    if (tc.initialMs > 0) this.clock.startTurn('w');

    this.screen = 'game';
    this.gameOverMinimized = false;
    this.moveBusy = false;
    this.botThinking = false;
    this.evalCp = 0;
    this.evalMate = null;
    this.evaluatingCount = 0;

    void this.evaluator.reset().then(() => {
      this.evaluator.preparePosition(this.session.getFen());
    });

    this.ui.update({
      incomingDrawOffer: false,
      incomingRematchOffer: false,
      rematchWaiting: false,
    });
    this.syncHud();
  }

  private completePromotion(piece: PieceSymbol): void {
    const pending = this.pendingPromotion;
    this.pendingPromotion = null;
    this.ui.update({ promotionColor: null });
    if (!pending) return;
    void this.executeMoveWithHand(pending.from, pending.to, piece, 'local');
  }

  private async executeMoveWithHand(
    from: Square,
    to: Square,
    promotion: PieceSymbol | undefined,
    source: 'local' | 'bot' | 'peer'
  ): Promise<void> {
    if (this.moveBusy || this.session.isGameOver()) return;
    const myGen = this.gameGeneration;

    // Grab visuals BEFORE committing to chess.js state
    const movingVisual = this.scene3d.board.getPieceAt(from);
    if (!movingVisual) return;

    const legalCheck = this.session.getChess().moves({ square: from, verbose: true }).find(
      (m) => m.to === to && (!m.promotion || m.promotion === (promotion ?? 'q'))
    );
    if (!legalCheck) {
      this.scene3d.board.showPendingTarget(null);
      if (source === 'local') {
        this.sound.play('illegal');
      }
      return;
    }

    const record = this.session.tryMove(from, to, promotion);
    if (!record) {
      this.scene3d.board.showPendingTarget(null);
      return;
    }

    this.moveBusy = true;
    this.scene3d.clearSelection();
    this.scene3d.board.showPendingTarget(to);

    // Determine captured visual (including en passant!)
    let capturedVisual = null;
    if (record.flags.includes('e')) {
      const epRank = record.color === 'w' ? parseInt(to[1], 10) - 1 : parseInt(to[1], 10) + 1;
      const epSq = `${to[0]}${epRank}` as Square;
      capturedVisual = this.scene3d.board.getPieceAt(epSq);
    } else if (record.captured) {
      capturedVisual = this.scene3d.board.getPieceAt(to);
    }

    // Determine castling rook visual
    let castleRook: { piece: NonNullable<typeof movingVisual>; from: Square; to: Square } | undefined;
    if (record.flags.includes('k')) {
      const rFrom = `${record.color === 'w' ? 'h1' : 'h8'}` as Square;
      const rTo = `${record.color === 'w' ? 'f1' : 'f8'}` as Square;
      const rPiece = this.scene3d.board.getPieceAt(rFrom);
      if (rPiece) castleRook = { piece: rPiece, from: rFrom, to: rTo };
    } else if (record.flags.includes('q')) {
      const rFrom = `${record.color === 'w' ? 'a1' : 'a8'}` as Square;
      const rTo = `${record.color === 'w' ? 'd1' : 'd8'}` as Square;
      const rPiece = this.scene3d.board.getPieceAt(rFrom);
      if (rPiece) castleRook = { piece: rPiece, from: rFrom, to: rTo };
    }

    const isAstraMove = Boolean(this.mode === 'coach' && this.activeCoach.isGalaxy && record.color !== this.playerColor);
    if (isAstraMove) {
      this.sound.play('astraCast');
    }

    // Opponent gaze tracks the destination file
    this.scene3d.opponent.setGazeTargetX((to.charCodeAt(0) - 100.5) * 0.06);

    // Clock update + network broadcast immediately on commit
    const nextTurn = this.session.isGameOver() ? null : this.session.getTurn();
    this.clock.completeMove(record.color, nextTurn);
    if (this.mode === 'multiplayer' && source === 'local') {
      const times = this.clock.getTimes();
      this.mp.send({
        type: 'move',
        uci: record.uci,
        ply: record.ply,
        fenAfter: record.fenAfter,
        whiteMs: times.whiteMs,
        blackMs: times.blackMs,
      });
    }

    // Queue live non-blocking evaluation right away!
    void this.evaluateMoveAsync(record, myGen);

    this.ui.update({ handMoving: true, botThinking: false, moves: [...this.session.getMoves()] });

    // Physically animate the rigged 3D hand moving the piece
    await this.scene3d.hand.playMove({
      color: record.color,
      piece: movingVisual,
      from,
      to,
      capturedPiece: capturedVisual,
      castleRook,
      promotion: record.promotion,
      isGalaxy: isAstraMove,
      onPickup: () => this.sound.play('pickup'),
      onCaptureRemove: () => this.sound.play('capture'),
      onPlace: () => {
        if (castleRook) this.sound.play('castle');
        else if (!capturedVisual) this.sound.play('move');
        this.scene3d.board.setLastMove(from, to);
        this.scene3d.board.updateCheckHighlight(record.fenAfter);
        if (this.session.isCheck()) this.sound.play('check');
      },
      onPromote: () => this.sound.play('promotion'),
    });

    if (myGen !== this.gameGeneration) return;

    this.moveBusy = false;
    this.scene3d.board.showPendingTarget(null);

    if (this.session.isGameOver()) {
      this.handleGameEnded();
      return;
    }

    this.syncHud();

    // If playing vs coach and it's now the coach's turn -> start async bot search
    if (this.mode === 'coach' && this.session.getTurn() !== this.playerColor) {
      void this.triggerBotMove(myGen);
    }
  }

  private async evaluateMoveAsync(record: MoveRecord, gen: number): Promise<void> {
    this.evaluatingCount++;
    this.ui.update({ evaluating: true });

    const playerElo =
      this.mode === 'coach'
        ? record.color === this.playerColor
          ? 1200
          : this.activeCoach.elo
        : 1500;

    const evalRes = await this.evaluator.evaluateMove({
      ply: record.ply,
      san: record.san,
      uci: record.uci,
      fenBefore: record.fenBefore,
      fenAfter: record.fenAfter,
      moverColor: record.color,
      playerElo,
    });

    this.evaluatingCount = Math.max(0, this.evaluatingCount - 1);
    if (gen !== this.gameGeneration || !evalRes) {
      this.ui.update({ evaluating: this.evaluatingCount > 0 });
      return;
    }

    this.session.setMoveEvaluation(record.ply, evalRes);
    this.evalCp = evalRes.cpAfter;
    this.evalMate = evalRes.mateAfter;

    if (this.showLiveEval) {
      if (this.evalToastTimer !== null) window.clearTimeout(this.evalToastTimer);
      this.ui.update({
        evalToast: evalRes,
        moves: [...this.session.getMoves()],
        evalCp: this.evalCp,
        evalMate: this.evalMate,
        evaluating: this.evaluatingCount > 0,
      });
      this.evalToastTimer = window.setTimeout(() => {
        this.ui.update({ evalToast: null });
      }, 3600);
    } else {
      this.ui.update({
        moves: [...this.session.getMoves()],
        evalCp: this.evalCp,
        evalMate: this.evalMate,
        evaluating: this.evaluatingCount > 0,
      });
    }
  }

  private async triggerBotMove(gen: number): Promise<void> {
    if (this.session.isGameOver() || gen !== this.gameGeneration) return;
    this.botThinking = true;
    this.scene3d.opponent.setThinking(true);
    this.syncHud();

    const uci = await this.bot.chooseMove(this.session.getFen(), this.activeCoach);

    if (gen !== this.gameGeneration) return;
    this.botThinking = false;
    this.scene3d.opponent.setThinking(false);

    if (!uci || uci.length < 4 || this.session.isGameOver()) {
      this.syncHud();
      return;
    }
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promo = uci.length >= 5 ? (uci[4] as PieceSymbol) : undefined;
    await this.executeMoveWithHand(from, to, promo, 'bot');
  }

  private handleGameEnded(): void {
    this.clock.stop();
    this.bot.cancel();
    this.botThinking = false;
    this.scene3d.opponent.setThinking(false);
    const res = this.session.getResult();
    if (!res) return;

    if (res.winner === 'draw') this.sound.play('draw');
    else if (res.winner === this.playerColor) this.sound.play('victory');
    else this.sound.play('defeat');

    this.gameOverMinimized = false;
    this.syncHud();
  }

  private jumpToReviewPly(ply: number | null): void {
    this.sound.play('uiClick');
    this.scene3d.hand.cancel();
    this.scene3d.clearSelection();
    const fen = this.session.setReviewPly(ply);
    this.scene3d.board.syncFromFen(fen);
    const activePly = ply === null ? this.session.getMoves().length : ply;
    const lastRec = activePly > 0 ? this.session.getMoves()[activePly - 1] : null;
    this.scene3d.board.setLastMove(lastRec?.from ?? null, lastRec?.to ?? null);
    if (lastRec?.evaluation) {
      this.evalCp = lastRec.evaluation.cpAfter;
      this.evalMate = lastRec.evaluation.mateAfter;
    }
    this.syncHud();
  }

  private offerDraw(): void {
    this.sound.play('uiClick');
    if (this.session.isGameOver()) return;
    if (this.mode === 'multiplayer') {
      this.mp.send({ type: 'draw_offer' });
      this.showSimpleToast(i18n.t.game.drawOfferSent);
    } else {
      // Coach accepts draw only if eval is nearly equal or worse for coach
      const coachEvalSign = this.playerColor === 'w' ? -1 : 1;
      const coachAdvantage = this.evalCp * coachEvalSign;
      if (coachAdvantage <= 25 && this.session.getMoves().length >= 8) {
        this.session.setResult({ winner: 'draw', reason: 'draw_agreement' });
        this.handleGameEnded();
      } else {
        this.showSimpleToast(i18n.t.game.drawDeclined);
      }
    }
  }

  private respondDraw(accept: boolean): void {
    this.ui.update({ incomingDrawOffer: false });
    if (accept) {
      this.mp.send({ type: 'draw_accept' });
      this.session.setResult({ winner: 'draw', reason: 'draw_agreement' });
      this.handleGameEnded();
    } else {
      this.mp.send({ type: 'draw_decline' });
    }
  }

  private resignGame(): void {
    if (this.session.isGameOver()) return;
    if (!window.confirm(i18n.t.game.confirmResign)) return;
    if (this.mode === 'multiplayer') {
      this.mp.send({ type: 'resign', color: this.playerColor });
    }
    this.session.setResult({ winner: this.playerColor === 'w' ? 'b' : 'w', reason: 'resign' });
    this.handleGameEnded();
  }

  private requestNewGame(): void {
    if (!this.session.isGameOver() && !window.confirm(i18n.t.game.confirmNewGame)) return;
    if (this.mode === 'multiplayer') {
      this.requestRematch();
    } else {
      this.startCoachGame(false);
    }
  }

  private requestRematch(): void {
    if (this.mode === 'multiplayer') {
      this.mp.send({ type: 'rematch_offer' });
      this.ui.update({ rematchWaiting: true });
      this.showSimpleToast(i18n.t.multiplayer.rematchWaiting);
    } else {
      this.startCoachGame(true);
    }
  }

  private respondRematch(accept: boolean): void {
    this.ui.update({ incomingRematchOffer: false });
    if (accept) {
      const newHostColor: 'w' | 'b' = this.mpHostColorResolved === 'w' ? 'b' : 'w';
      this.mp.send({ type: 'rematch_accept', newHostColor });
      this.startMultiplayerGame(newHostColor, this.mpTimeChoice);
    }
  }

  private async createMpRoom(): Promise<void> {
    this.sound.unlock();
    this.ui.update({ mpError: '' });
    try {
      const code = await this.mp.createRoom();
      const inviteUrl = buildInviteUrl(code);
      this.ui.update({ roomCode: code, inviteUrl, mpStatus: 'waiting' });
    } catch {
      this.ui.update({ mpError: i18n.t.multiplayer.errorPeerFailed, mpStatus: 'error' });
    }
  }

  private async joinMpRoom(rawCode: string): Promise<void> {
    this.sound.unlock();
    const code = sanitizeRoomCode(rawCode);
    if (code.length < 4) {
      this.ui.update({ mpError: i18n.t.multiplayer.errorInvalidCode });
      return;
    }
    this.ui.update({ mpError: '', joinCodeDraft: code });
    try {
      await this.mp.joinRoom(code);
    } catch {
      this.ui.update({ mpError: i18n.t.multiplayer.errorRoomUnavailable, mpStatus: 'error' });
    }
  }

  private handleMpStatus(status: UIState['mpStatus'], detail?: string): void {
    if (status === 'connected') {
      this.pushSystemChat(i18n.t.game.chatSystemConnected);
      if (this.mp.getRole() === 'host' && this.screen !== 'game') {
        const hostColor: 'w' | 'b' =
          this.mpHostColorChoice === 'random'
            ? Math.random() < 0.5
              ? 'w'
              : 'b'
            : this.mpHostColorChoice;
        this.startMultiplayerGame(hostColor, this.mpTimeChoice);
        const times = this.clock.getTimes();
        this.mp.send({
          type: 'game_init',
          hostColor,
          timeControlId: this.mpTimeChoice,
          pgn: this.session.exportPgn(),
          fen: this.session.getFen(),
          whiteMs: times.whiteMs,
          blackMs: times.blackMs,
        });
      } else if (this.mp.getRole() === 'host' && this.screen === 'game') {
        // Host pushes full state on reconnect
        const times = this.clock.getTimes();
        this.mp.send({
          type: 'sync_state',
          pgn: this.session.exportPgn(),
          fen: this.session.getFen(),
          whiteMs: times.whiteMs,
          blackMs: times.blackMs,
          active: this.session.isGameOver() ? null : this.session.getTurn(),
          hostColor: this.mpHostColorResolved,
          timeControlId: this.mpTimeChoice,
        });
        this.pushSystemChat(i18n.t.game.chatSystemReconnected);
      }
    } else if (status === 'disconnected' || status === 'reconnecting') {
      if (this.screen === 'game') {
        this.pushSystemChat(i18n.t.game.chatSystemDisconnected);
      }
    }

    this.ui.update({
      mpStatus: status,
      mpError:
        detail === 'ROOM_TIMEOUT'
          ? i18n.t.multiplayer.errorRoomUnavailable
          : detail === 'SIGNALING_UNAVAILABLE'
            ? i18n.t.multiplayer.errorPeerFailed
            : '',
    });
  }

  private handleMpMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'game_init': {
        this.startMultiplayerGame(msg.hostColor, msg.timeControlId);
        if (msg.pgn && this.session.loadFromPgn(msg.pgn)) {
          this.scene3d.board.syncFromFen(this.session.getFen());
        }
        if (this.clock.isEnabled()) {
          this.clock.setTimes(msg.whiteMs, msg.blackMs, this.session.isGameOver() ? null : this.session.getTurn());
        }
        this.syncHud();
        break;
      }
      case 'move': {
        const expectedTurn = this.session.getTurn();
        if (expectedTurn === this.playerColor) {
          this.mp.send({ type: 'sync_request' });
          return;
        }
        const from = msg.uci.slice(0, 2) as Square;
        const to = msg.uci.slice(2, 4) as Square;
        const promo = msg.uci.length >= 5 ? (msg.uci[4] as PieceSymbol) : undefined;
        // Validate dual-side strictly before animating
        const testLegals = this.session.getChess().moves({ square: from, verbose: true });
        if (!testLegals.some((m) => m.to === to && (!m.promotion || m.promotion === (promo ?? 'q')))) {
          this.mp.send({ type: 'sync_request' });
          return;
        }
        if (this.clock.isEnabled()) {
          this.clock.setTimes(msg.whiteMs, msg.blackMs, null);
        }
        void this.executeMoveWithHand(from, to, promo, 'peer').then(() => {
          if (this.session.getFen() !== msg.fenAfter) {
            this.mp.send({ type: 'sync_request' });
          }
        });
        break;
      }
      case 'sync_request': {
        const times = this.clock.getTimes();
        this.mp.send({
          type: 'sync_state',
          pgn: this.session.exportPgn(),
          fen: this.session.getFen(),
          whiteMs: times.whiteMs,
          blackMs: times.blackMs,
          active: this.session.isGameOver() ? null : this.session.getTurn(),
          hostColor: this.mpHostColorResolved,
          timeControlId: this.mpTimeChoice,
        });
        break;
      }
      case 'sync_state': {
        this.scene3d.hand.cancel();
        this.moveBusy = false;
        this.mpHostColorResolved = msg.hostColor;
        this.mpTimeChoice = msg.timeControlId;
        this.playerColor = this.mp.getRole() === 'host' ? msg.hostColor : msg.hostColor === 'w' ? 'b' : 'w';
        this.session.loadFromPgn(msg.pgn);
        this.scene3d.board.syncFromFen(this.session.getFen());
        const last = this.session.getLastMove();
        this.scene3d.board.setLastMove(last?.from ?? null, last?.to ?? null);
        this.clock.configure(getTimeControl(msg.timeControlId));
        if (this.clock.isEnabled()) {
          this.clock.setTimes(msg.whiteMs, msg.blackMs, msg.active);
        }
        this.pushSystemChat(i18n.t.game.chatSystemReconnected);
        this.syncHud();
        break;
      }
      case 'resign': {
        this.session.setResult({ winner: msg.color === 'w' ? 'b' : 'w', reason: 'resign' });
        this.handleGameEnded();
        break;
      }
      case 'draw_offer':
        this.ui.update({ incomingDrawOffer: true });
        break;
      case 'draw_accept':
        this.session.setResult({ winner: 'draw', reason: 'draw_agreement' });
        this.handleGameEnded();
        break;
      case 'draw_decline':
        this.showSimpleToast(i18n.t.game.drawDeclined);
        break;
      case 'rematch_offer':
        this.ui.update({ incomingRematchOffer: true });
        break;
      case 'rematch_accept':
        this.startMultiplayerGame(msg.newHostColor, this.mpTimeChoice);
        break;
      case 'chat': {
        this.sound.play('chat');
        this.chatMessages.push({ sender: msg.sender, text: msg.text, kind: 'peer', ts: msg.ts });
        if (this.panelTab !== 'chat') this.unreadChat++;
        this.ui.update({ chatMessages: [...this.chatMessages], unreadChat: this.unreadChat });
        break;
      }
    }
  }

  private sendChat(text: string): void {
    if (this.mode !== 'multiplayer') return;
    const sender = i18n.t.game.you;
    const ts = Date.now();
    this.chatMessages.push({ sender, text, kind: 'mine', ts });
    this.mp.send({ type: 'chat', text, sender, ts });
    this.ui.update({ chatMessages: [...this.chatMessages] });
  }

  private pushSystemChat(text: string): void {
    this.chatMessages.push({ sender: 'system', text, kind: 'system', ts: Date.now() });
    this.ui.update({ chatMessages: [...this.chatMessages] });
  }

  private downloadPgn(): void {
    const pgn = this.session.exportPgn();
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nebula-gambit-${new Date().toISOString().slice(0, 10)}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.showSimpleToast(i18n.t.game.pgnDownloaded);
  }

  private showSimpleToast(msg: string): void {
    if (this.simpleToastTimer !== null) window.clearTimeout(this.simpleToastTimer);
    this.ui.update({ simpleToast: msg });
    this.simpleToastTimer = window.setTimeout(() => {
      this.ui.update({ simpleToast: null });
    }, 2600);
  }

  private syncHud(): void {
    const cap = this.session.getCapturedByColor();
    const times = this.clock.getTimes();
    const whiteName =
      this.mode === 'coach'
        ? this.playerColor === 'w'
          ? i18n.t.game.you
          : this.activeCoach.name[i18n.lang]
        : this.playerColor === 'w'
          ? i18n.t.game.you
          : i18n.t.game.friend;
    const blackName =
      this.mode === 'coach'
        ? this.playerColor === 'b'
          ? i18n.t.game.you
          : this.activeCoach.name[i18n.lang]
        : this.playerColor === 'b'
          ? i18n.t.game.you
          : i18n.t.game.friend;

    this.ui.update({
      screen: this.screen,
      mode: this.mode,
      playerColor: this.playerColor,
      currentTurn: this.session.getTurn(),
      isCheck: this.session.isCheck(),
      botThinking: this.botThinking,
      handMoving: this.scene3d.hand.isAnimating(),
      evaluating: this.evaluatingCount > 0,
      whiteName,
      blackName,
      whiteElo: this.mode === 'coach' ? (this.playerColor === 'w' ? 1200 : this.activeCoach.elo) : 1500,
      blackElo: this.mode === 'coach' ? (this.playerColor === 'b' ? 1200 : this.activeCoach.elo) : 1500,
      clockEnabled: this.clock.isEnabled(),
      whiteMs: times.whiteMs,
      blackMs: times.blackMs,
      moves: [...this.session.getMoves()],
      opening: this.session.getOpening(),
      reviewPly: this.session.getReviewPly(),
      capturedByWhite: cap.whiteCaptured,
      capturedByBlack: cap.blackCaptured,
      materialDiff: cap.materialDiff,
      evalCp: this.evalCp,
      evalMate: this.evalMate,
      panelTab: this.panelTab,
      chatMessages: [...this.chatMessages],
      unreadChat: this.unreadChat,
      gameOver: this.session.getResult(),
      gameOverMinimized: this.gameOverMinimized,
    });
  }
}

new NebulaGambitApp();
