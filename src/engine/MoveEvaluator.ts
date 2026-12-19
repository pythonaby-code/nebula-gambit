import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { lookupOpeningByFen } from '../data/openingBook';
import type { Lang, MoveClass } from '../i18n/translations';
import { StockfishClient, type AnalysisResult, type PvLine } from './StockfishClient';

export interface MoveEvaluation {
  ply: number;
  san: string;
  uci: string;
  classification: MoveClass;
  /** White-centric centipawn score before move */
  cpBefore: number;
  /** White-centric centipawn score after move */
  cpAfter: number;
  /** White-centric mate count after move (if forced mate) */
  mateAfter: number | null;
  /** Expected points for mover before move (0..1) */
  epBefore: number;
  /** Expected points for mover after move (0..1) */
  epAfter: number;
  /** Expected points lost (0..1, clamped >= 0) */
  epLoss: number;
  /** Accuracy percentage for this single move (0..100) */
  accuracy: number;
  /** Engine best move in UCI notation */
  bestMoveUci: string;
  /** Engine best move in SAN notation */
  bestMoveSan: string;
  /** Optional ECO opening name if book move */
  openingName?: Record<Lang, string>;
  openingEco?: string;
  /** Short localized explanation key */
  reasonKey:
    | 'forgedSacrifice'
    | 'onlyGoodMove'
    | 'missedChance'
    | 'trickyTrap'
    | 'theoryMove'
    | 'engineTop'
    | 'closeToBest'
    | 'solidChoice'
    | 'slightSlip'
    | 'clearMistake'
    | 'heavyBlunder';
}

export interface MoveClassMeta {
  color: string;
  bgLight: string;
  bgDark: string;
  symbol: string;
}

export const MOVE_CLASS_META: Record<MoveClass, MoveClassMeta> = {
  brilliant: { color: '#1baca6', bgLight: 'rgba(27, 172, 166, 0.16)', bgDark: 'rgba(38, 194, 163, 0.24)', symbol: '!!' },
  great: { color: '#5c8bb0', bgLight: 'rgba(92, 139, 176, 0.16)', bgDark: 'rgba(116, 155, 191, 0.24)', symbol: '!' },
  best: { color: '#5b8c32', bgLight: 'rgba(129, 182, 76, 0.18)', bgDark: 'rgba(129, 182, 76, 0.24)', symbol: '★' },
  excellent: { color: '#6ba03e', bgLight: 'rgba(150, 188, 75, 0.15)', bgDark: 'rgba(150, 188, 75, 0.22)', symbol: '◎' },
  good: { color: '#70986a', bgLight: 'rgba(150, 175, 139, 0.18)', bgDark: 'rgba(150, 175, 139, 0.22)', symbol: '✓' },
  book: { color: '#a88865', bgLight: 'rgba(168, 136, 101, 0.18)', bgDark: 'rgba(213, 164, 125, 0.22)', symbol: '📖' },
  tricky: { color: '#9b5de5', bgLight: 'rgba(155, 93, 229, 0.16)', bgDark: 'rgba(182, 132, 255, 0.24)', symbol: '⚡' },
  inaccuracy: { color: '#d49a18', bgLight: 'rgba(247, 198, 49, 0.20)', bgDark: 'rgba(247, 198, 49, 0.24)', symbol: '?!' },
  mistake: { color: '#d97316', bgLight: 'rgba(230, 145, 44, 0.19)', bgDark: 'rgba(255, 164, 89, 0.24)', symbol: '?' },
  miss: { color: '#d1433a', bgLight: 'rgba(238, 102, 102, 0.18)', bgDark: 'rgba(255, 119, 105, 0.24)', symbol: '✕' },
  blunder: { color: '#c02b24', bgLight: 'rgba(202, 52, 49, 0.18)', bgDark: 'rgba(250, 65, 45, 0.26)', symbol: '??' },
};

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3.15,
  r: 5,
  q: 9,
  k: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Expected Points (Classification V2) logistic conversion with player-rating curve.
 * Higher Elo amplifies steepness slightly because strong players convert smaller edges.
 */
export function expectedPointsForMover(cpWhite: number, moverColor: 'w' | 'b', playerElo: number): number {
  const cpMover = moverColor === 'w' ? cpWhite : -cpWhite;
  const eloNorm = clamp((playerElo - 400) / 2400, 0, 1.15);
  const k = 0.00368208 * (0.68 + 0.52 * eloNorm);
  return 1 / (1 + Math.exp(-k * cpMover));
}

/**
 * Gentle threshold forgiveness factor for lower-rated players (per TZ §7).
 */
export function eloThresholdScale(playerElo: number): number {
  if (playerElo >= 1600) return 1.0;
  if (playerElo <= 400) return 1.28;
  return 1.0 + ((1600 - playerElo) / 1200) * 0.28;
}

/**
 * Move accuracy % derived from expected-points loss (Chess.com-style decay).
 */
export function accuracyFromEpLoss(epLoss: number): number {
  const clamped = clamp(epLoss, 0, 1);
  return clamp(103.1668 * Math.exp(-4.354 * clamped) - 3.1669, 0, 100);
}

/**
 * Computes average accuracy across a player's evaluated moves (excluding book moves optionally).
 */
export function aggregateAccuracy(evals: MoveEvaluation[], color: 'w' | 'b'): number | null {
  const relevant = evals.filter((e) => {
    const moveColor: 'w' | 'b' = e.ply % 2 === 1 ? 'w' : 'b';
    return moveColor === color;
  });
  if (relevant.length === 0) return null;
  const sum = relevant.reduce((acc, e) => acc + e.accuracy, 0);
  return Math.round((sum / relevant.length) * 10) / 10;
}

function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return '';
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4] as PieceSymbol) : undefined;
    const m = chess.move({ from, to, promotion });
    return m?.san ?? uci;
  } catch {
    return uci;
  }
}

function materialFor(chess: Chess, color: 'w' | 'b'): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color) {
        total += PIECE_VALUES[sq.type];
      }
    }
  }
  return total;
}

/**
 * Detects whether a move is a genuine piece sacrifice (non-pawn piece left en prise
 * to a lower-value attacker or safely capturable by the opponent without immediate parity).
 */
export function detectPieceSacrifice(fenBefore: string, fenAfter: string, moveUci: string): boolean {
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenAfter);
    const from = moveUci.slice(0, 2) as Square;
    const to = moveUci.slice(2, 4) as Square;
    const movedPiece = before.get(from);
    if (!movedPiece || movedPiece.type === 'k') return false;

    const moverColor = movedPiece.color;
    const oppColor: 'w' | 'b' = moverColor === 'w' ? 'b' : 'w';
    const capturedPiece = before.get(to);

    // 1. Direct sacrifice: non-pawn moved onto a square attacked by opponent where capture wins >= 2 pts
    if (movedPiece.type !== 'p') {
      const movedVal = PIECE_VALUES[movedPiece.type];
      const capturedVal = capturedPiece ? PIECE_VALUES[capturedPiece.type] : 0;
      const oppMoves = after.moves({ verbose: true });
      const attackers = oppMoves.filter((m) => m.to === to);
      if (attackers.length > 0) {
        const minAttackerVal = Math.min(...attackers.map((m) => PIECE_VALUES[m.piece]));
        const isDefended = after.isAttacked(to, moverColor);
        if (movedVal - capturedVal >= 1.8 && (!isDefended || movedVal > minAttackerVal + 1.5)) {
          return true;
        }
      }
    }

    // 2. Indirect sacrifice (left a valuable piece hanging elsewhere on purpose)
    const matDiffBefore = materialFor(before, moverColor) - materialFor(before, oppColor);
    const matDiffAfter = materialFor(after, moverColor) - materialFor(after, oppColor);
    if (matDiffBefore - matDiffAfter >= 1.8) return true;

    const oppMoves = after.moves({ verbose: true });
    for (const m of oppMoves) {
      if (!m.captured || m.captured === 'p' || m.captured === 'k') continue;
      if (m.to === to) continue; // handled above
      const hangingVal = PIECE_VALUES[m.captured];
      const attackerVal = PIECE_VALUES[m.piece];
      const defended = after.isAttacked(m.to as Square, moverColor);
      if (hangingVal >= 3 && (!defended || hangingVal > attackerVal + 1.5)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export interface ClassifyInput {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  moverColor: 'w' | 'b';
  playerElo: number;
  preLines: PvLine[];
  postLines: PvLine[];
  prevEpLoss: number;
  checkBook?: boolean;
}

export function classifyMovePure(input: ClassifyInput): MoveEvaluation {
  const {
    ply,
    san,
    uci,
    fenBefore,
    fenAfter,
    moverColor,
    playerElo,
    preLines,
    postLines,
    prevEpLoss,
    checkBook = true,
  } = input;

  const bestLine = preLines[0];
  const secondLine = preLines[1];
  const oppColor: 'w' | 'b' = moverColor === 'w' ? 'b' : 'w';

  const cpBefore = bestLine ? bestLine.scoreCp : 0;
  const bestMoveUci = bestLine?.move || uci;
  const bestMoveSan = uciToSan(fenBefore, bestMoveUci);

  const postTop = postLines[0];
  const postSecond = postLines[1];
  let cpAfter = postTop ? postTop.scoreCp : cpBefore;
  let mateAfter: number | null = postTop?.mate ?? null;

  // Handle terminal positions (checkmate/stalemate/draw) cleanly
  try {
    const afterChess = new Chess(fenAfter);
    if (afterChess.isCheckmate()) {
      cpAfter = moverColor === 'w' ? 9990 : -9990;
      mateAfter = moverColor === 'w' ? 0 : -0;
    } else if (afterChess.isDraw()) {
      cpAfter = 0;
      mateAfter = null;
    }
  } catch {
    // keep engine eval
  }

  const epBefore = expectedPointsForMover(cpBefore, moverColor, playerElo);
  const epAfter = expectedPointsForMover(cpAfter, moverColor, playerElo);
  const isEngineTop = bestMoveUci === uci;
  const epLoss = isEngineTop ? 0 : Math.max(0, epBefore - epAfter);

  const scale = eloThresholdScale(playerElo);
  const excellentThr = 0.02 * scale;
  const goodThr = 0.05 * scale;
  const inaccuracyThr = 0.10 * scale;
  const mistakeThr = 0.20 * scale;

  let classification: MoveClass;
  let reasonKey: MoveEvaluation['reasonKey'];

  // 1. Opening theory check
  const opening = checkBook && ply <= 18 ? lookupOpeningByFen(fenAfter) : null;
  if (opening && epLoss <= goodThr) {
    classification = 'book';
    reasonKey = 'theoryMove';
  } else {
    // Check special qualifiers
    const isSacrifice =
      epLoss <= 0.022 &&
      epBefore < 0.92 &&
      epAfter >= 0.48 &&
      detectPieceSacrifice(fenBefore, fenAfter, uci);

    const epSecond = secondLine ? expectedPointsForMover(secondLine.scoreCp, moverColor, playerElo) : epBefore - 0.2;
    const onlyGoodMove =
      (isEngineTop || epLoss <= 0.015) &&
      ((secondLine && epBefore - epSecond >= 0.14) ||
        (prevEpLoss >= 0.14 && epAfter >= 0.62 && epBefore >= 0.62));

    const missedPunishment =
      !isEngineTop &&
      prevEpLoss >= 0.15 &&
      epBefore >= 0.70 &&
      epLoss >= 0.12 &&
      epAfter < epBefore - 0.11;

    // Tricky: slight objective inaccuracy that creates a sharp trap (big gap between opp's best & 2nd reply, or check)
    let oppSecondGap = 0;
    if (postTop && postSecond) {
      const oppBestEp = expectedPointsForMover(postTop.scoreCp, oppColor, playerElo);
      const oppAltEp = expectedPointsForMover(postSecond.scoreCp, oppColor, playerElo);
      oppSecondGap = Math.max(0, oppBestEp - oppAltEp);
    }
    const isCheck = san.includes('+') || san.includes('#');
    const isTricky =
      !isEngineTop &&
      epLoss > 0.015 &&
      epLoss <= 0.095 * scale &&
      epAfter >= 0.36 &&
      (oppSecondGap >= 0.13 || (isCheck && epLoss <= 0.065));

    if (isSacrifice) {
      classification = 'brilliant';
      reasonKey = 'forgedSacrifice';
    } else if (onlyGoodMove && !isCheck && epBefore > 0.96 && epAfter > 0.96) {
      classification = 'best';
      reasonKey = 'engineTop';
    } else if (onlyGoodMove) {
      classification = 'great';
      reasonKey = 'onlyGoodMove';
    } else if (missedPunishment) {
      classification = 'miss';
      reasonKey = 'missedChance';
    } else if (isEngineTop || epLoss <= 0.0005) {
      classification = 'best';
      reasonKey = 'engineTop';
    } else if (isTricky) {
      classification = 'tricky';
      reasonKey = 'trickyTrap';
    } else if (epLoss <= excellentThr) {
      classification = 'excellent';
      reasonKey = 'closeToBest';
    } else if (epLoss <= goodThr) {
      classification = 'good';
      reasonKey = 'solidChoice';
    } else if (epLoss <= inaccuracyThr) {
      classification = 'inaccuracy';
      reasonKey = 'slightSlip';
    } else if (epLoss <= mistakeThr) {
      classification = 'mistake';
      reasonKey = 'clearMistake';
    } else {
      classification = 'blunder';
      reasonKey = 'heavyBlunder';
    }
  }

  const accuracy = classification === 'book' ? 100 : Math.round(accuracyFromEpLoss(epLoss) * 10) / 10;

  return {
    ply,
    san,
    uci,
    classification,
    cpBefore,
    cpAfter,
    mateAfter,
    epBefore,
    epAfter,
    epLoss,
    accuracy,
    bestMoveUci,
    bestMoveSan,
    openingName: opening?.name,
    openingEco: opening?.eco,
    reasonKey,
  };
}

export interface EvalTask {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  moverColor: 'w' | 'b';
  playerElo: number;
}

export class MoveEvaluator {
  private client = new StockfishClient();
  private cachedPreAnalysis = new Map<string, AnalysisResult>();
  private generation = 0;
  private lastEpLoss = 0;
  private chain: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    await this.client.init();
    await this.client.setOption('UCI_LimitStrength', false);
    await this.client.setOption('Skill Level', 20);
  }

  async reset(): Promise<void> {
    this.generation++;
    this.lastEpLoss = 0;
    this.cachedPreAnalysis.clear();
    await this.client.newGame();
  }

  /**
   * Warm-up / cache MultiPV 3 analysis for the current position so the next move evaluates quickly.
   */
  preparePosition(fen: string): void {
    const gen = this.generation;
    if (this.cachedPreAnalysis.has(fen)) return;

    this.chain = this.chain
      .catch(() => undefined)
      .then(async () => {
        if (gen !== this.generation || this.cachedPreAnalysis.has(fen)) return;
        const res = await this.client.analyzePosition(fen, {
          depth: 10,
          movetime: 420,
          multiPv: 3,
        });
        if (gen === this.generation && res.lines.length > 0) {
          this.cachedPreAnalysis.set(fen, res);
        }
      });
  }

  /**
   * Evaluates a completed move asynchronously on the dedicated analysis worker.
   */
  evaluateMove(task: EvalTask): Promise<MoveEvaluation | null> {
    const gen = this.generation;

    return new Promise<MoveEvaluation | null>((resolve) => {
      this.chain = this.chain
        .catch(() => undefined)
        .then(async () => {
          if (gen !== this.generation) {
            resolve(null);
            return;
          }

          try {
            let pre = this.cachedPreAnalysis.get(task.fenBefore);
            if (!pre || pre.lines.length === 0) {
              pre = await this.client.analyzePosition(task.fenBefore, {
                depth: 10,
                movetime: 420,
                multiPv: 3,
              });
              if (gen !== this.generation) {
                resolve(null);
                return;
              }
              this.cachedPreAnalysis.set(task.fenBefore, pre);
            }

            const afterChess = new Chess(task.fenAfter);
            let post: AnalysisResult;
            if (afterChess.isGameOver()) {
              post = { fen: task.fenAfter, bestMove: '', lines: [], depth: 0, elapsedMs: 0 };
            } else {
              post = await this.client.analyzePosition(task.fenAfter, {
                depth: 10,
                movetime: 400,
                multiPv: 2,
              });
              if (gen !== this.generation) {
                resolve(null);
                return;
              }
              if (post.lines.length > 0) {
                this.cachedPreAnalysis.set(task.fenAfter, post);
              }
            }

            const prevEpLoss = this.lastEpLoss;
            const evaluation = classifyMovePure({
              ply: task.ply,
              san: task.san,
              uci: task.uci,
              fenBefore: task.fenBefore,
              fenAfter: task.fenAfter,
              moverColor: task.moverColor,
              playerElo: task.playerElo,
              preLines: pre.lines,
              postLines: post.lines,
              prevEpLoss,
            });
            this.lastEpLoss = evaluation.epLoss;
            resolve(evaluation);
          } catch {
            resolve(null);
          }
        });
    });
  }

  dispose(): void {
    this.generation++;
    this.client.dispose();
  }
}
