import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { MoveEvaluation } from '../engine/MoveEvaluator';
import { findOpeningForHistory, type OpeningEntry } from '../data/openingBook';

export type GameMode = 'coach' | 'multiplayer';

export type TerminationReason =
  | 'checkmate'
  | 'stalemate'
  | 'fifty_move'
  | 'threefold'
  | 'insufficient'
  | 'resign'
  | 'draw_agreement'
  | 'timeout';

export interface GameResult {
  winner: 'w' | 'b' | 'draw';
  reason: TerminationReason;
}

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: 'w' | 'b';
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  flags: string;
  fenBefore: string;
  fenAfter: string;
  evaluation?: MoveEvaluation;
}

export const INITIAL_FEN = new Chess().fen();

export class GameSession {
  private chess = new Chess();
  private moves: MoveRecord[] = [];
  private fens: string[] = [INITIAL_FEN];
  private result: GameResult | null = null;
  private reviewPly: number | null = null;
  private whiteName = 'White';
  private blackName = 'Black';
  private whiteElo = 1200;
  private blackElo = 1200;

  reset(meta?: {
    whiteName?: string;
    blackName?: string;
    whiteElo?: number;
    blackElo?: number;
  }): void {
    this.chess.reset();
    this.moves = [];
    this.fens = [INITIAL_FEN];
    this.result = null;
    this.reviewPly = null;
    if (meta?.whiteName) this.whiteName = meta.whiteName;
    if (meta?.blackName) this.blackName = meta.blackName;
    if (meta?.whiteElo !== undefined) this.whiteElo = meta.whiteElo;
    if (meta?.blackElo !== undefined) this.blackElo = meta.blackElo;
  }

  getChess(): Chess {
    return this.chess;
  }

  getFen(): string {
    return this.chess.fen();
  }

  getDisplayedFen(): string {
    if (this.reviewPly === null) return this.chess.fen();
    return this.fens[Math.max(0, Math.min(this.reviewPly, this.fens.length - 1))];
  }

  getReviewPly(): number | null {
    return this.reviewPly;
  }

  setReviewPly(ply: number | null): string {
    if (ply === null || ply >= this.moves.length) {
      this.reviewPly = null;
      return this.chess.fen();
    }
    this.reviewPly = Math.max(0, ply);
    return this.fens[this.reviewPly];
  }

  getTurn(): 'w' | 'b' {
    return this.chess.turn();
  }

  getMoves(): readonly MoveRecord[] {
    return this.moves;
  }

  getFens(): readonly string[] {
    return this.fens;
  }

  getLastMove(): MoveRecord | null {
    return this.moves.length > 0 ? this.moves[this.moves.length - 1] : null;
  }

  getOpening(): OpeningEntry | null {
    return findOpeningForHistory(this.fens);
  }

  getResult(): GameResult | null {
    return this.result;
  }

  isGameOver(): boolean {
    return this.result !== null;
  }

  isCheck(): boolean {
    return this.chess.isCheck();
  }

  getLegalMovesFrom(square: Square): Move[] {
    if (this.result || this.reviewPly !== null) return [];
    return this.chess.moves({ square, verbose: true });
  }

  isPromotionMove(from: Square, to: Square): boolean {
    const legals = this.getLegalMovesFrom(from);
    return legals.some((m) => m.to === to && Boolean(m.promotion));
  }

  tryMove(from: Square, to: Square, promotion?: PieceSymbol): MoveRecord | null {
    if (this.result) return null;
    const fenBefore = this.chess.fen();
    let executed: Move;
    try {
      executed = this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
    const fenAfter = this.chess.fen();
    const record: MoveRecord = {
      ply: this.moves.length + 1,
      san: executed.san,
      uci: `${executed.from}${executed.to}${executed.promotion ?? ''}`,
      from: executed.from,
      to: executed.to,
      color: executed.color,
      piece: executed.piece,
      captured: executed.captured,
      promotion: executed.promotion,
      flags: executed.flags,
      fenBefore,
      fenAfter,
    };
    this.moves.push(record);
    this.fens.push(fenAfter);
    this.reviewPly = null;
    this.detectNaturalTermination();
    return record;
  }

  applyUciMove(uci: string): MoveRecord | null {
    if (uci.length < 4) return null;
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4] as PieceSymbol) : undefined;
    return this.tryMove(from, to, promotion);
  }

  setMoveEvaluation(ply: number, evalData: MoveEvaluation): void {
    const rec = this.moves.find((m) => m.ply === ply);
    if (rec) {
      rec.evaluation = evalData;
    }
  }

  getEvaluations(): MoveEvaluation[] {
    return this.moves.map((m) => m.evaluation).filter((e): e is MoveEvaluation => Boolean(e));
  }

  setResult(result: GameResult): void {
    if (!this.result) {
      this.result = result;
    }
  }

  private detectNaturalTermination(): void {
    if (this.chess.isCheckmate()) {
      this.result = {
        winner: this.chess.turn() === 'w' ? 'b' : 'w',
        reason: 'checkmate',
      };
    } else if (this.chess.isStalemate()) {
      this.result = { winner: 'draw', reason: 'stalemate' };
    } else if (this.chess.isInsufficientMaterial()) {
      this.result = { winner: 'draw', reason: 'insufficient' };
    } else if (this.chess.isThreefoldRepetition()) {
      this.result = { winner: 'draw', reason: 'threefold' };
    } else if (this.chess.isDraw()) {
      // chess.js returns isDraw() for 50-move rule as well
      this.result = { winner: 'draw', reason: 'fifty_move' };
    }
  }

  loadFromPgn(pgn: string): boolean {
    const probe = new Chess();
    try {
      probe.loadPgn(pgn);
    } catch {
      return false;
    }
    const history = probe.history({ verbose: true });
    this.chess.reset();
    this.moves = [];
    this.fens = [INITIAL_FEN];
    this.result = null;
    this.reviewPly = null;

    for (const h of history) {
      const fenBefore = this.chess.fen();
      const exec = this.chess.move({ from: h.from, to: h.to, promotion: h.promotion });
      const fenAfter = this.chess.fen();
      this.moves.push({
        ply: this.moves.length + 1,
        san: exec.san,
        uci: `${exec.from}${exec.to}${exec.promotion ?? ''}`,
        from: exec.from,
        to: exec.to,
        color: exec.color,
        piece: exec.piece,
        captured: exec.captured,
        promotion: exec.promotion,
        flags: exec.flags,
        fenBefore,
        fenAfter,
      });
      this.fens.push(fenAfter);
    }
    this.detectNaturalTermination();
    return true;
  }

  exportPgn(): string {
    const copy = new Chess();
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const resultStr =
      this.result === null
        ? '*'
        : this.result.winner === 'w'
          ? '1-0'
          : this.result.winner === 'b'
            ? '0-1'
            : '1/2-1/2';

    copy.header(
      'Event',
      'Nebula Gambit',
      'Site',
      'Browser 3D WebGL2',
      'Date',
      dateStr,
      'White',
      this.whiteName,
      'Black',
      this.blackName,
      'WhiteElo',
      String(this.whiteElo),
      'BlackElo',
      String(this.blackElo),
      'Result',
      resultStr
    );
    for (const m of this.moves) {
      copy.move(m.san);
    }
    return copy.pgn();
  }

  getCapturedByColor(): { whiteCaptured: PieceSymbol[]; blackCaptured: PieceSymbol[]; materialDiff: number } {
    const values: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const startCounts: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
    const presentW: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
    const presentB: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

    const boardChess = new Chess(this.getDisplayedFen());
    let matW = 0;
    let matB = 0;
    for (const row of boardChess.board()) {
      for (const cell of row) {
        if (!cell) continue;
        if (cell.color === 'w') {
          presentW[cell.type]++;
          matW += values[cell.type];
        } else {
          presentB[cell.type]++;
          matB += values[cell.type];
        }
      }
    }

    const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
    const whiteCaptured: PieceSymbol[] = [];
    const blackCaptured: PieceSymbol[] = [];

    for (const p of order) {
      const missingB = Math.max(0, startCounts[p] - presentB[p]);
      for (let i = 0; i < missingB; i++) whiteCaptured.push(p);
      const missingW = Math.max(0, startCounts[p] - presentW[p]);
      for (let i = 0; i < missingW; i++) blackCaptured.push(p);
    }

    return {
      whiteCaptured,
      blackCaptured,
      materialDiff: matW - matB,
    };
  }
}
