import type { CoachConfig } from '../data/coaches';
import { StockfishClient, type PvLine } from './StockfishClient';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class BotController {
  private client = new StockfishClient();
  private requestId = 0;

  async init(): Promise<void> {
    await this.client.init();
  }

  async reset(): Promise<void> {
    this.requestId++;
    await this.client.newGame();
  }

  cancel(): void {
    this.requestId++;
    this.client.stop();
  }

  async chooseMove(fen: string, coach: CoachConfig): Promise<string | null> {
    const myReq = ++this.requestId;
    const startMs = performance.now();

    await this.configureForCoach(coach);
    if (myReq !== this.requestId) return null;

    const multiPv = coach.tier === 'low' ? (coach.multiPv ?? 4) : 1;
    const result = await this.client.analyzePosition(fen, {
      depth: coach.depth,
      movetime: coach.movetime,
      multiPv,
    });

    if (myReq !== this.requestId) return null;

    const chosen = this.pickMoveFromLines(result.bestMove, result.lines, coach, fen);
    if (!chosen) return null;

    const targetDelay =
      coach.minThinkMs + Math.random() * Math.max(0, coach.maxThinkMs - coach.minThinkMs);
    const remaining = targetDelay - (performance.now() - startMs);
    if (remaining > 30) {
      await sleep(remaining);
    }

    if (myReq !== this.requestId) return null;
    return chosen;
  }

  private async configureForCoach(coach: CoachConfig): Promise<void> {
    if (coach.tier === 'low') {
      await this.client.setOption('UCI_LimitStrength', false);
      await this.client.setOption('Skill Level', coach.skillLevel ?? 0);
    } else if (coach.tier === 'uci_elo') {
      const clampedElo = Math.max(1320, Math.min(3190, coach.uciElo ?? coach.elo));
      await this.client.setOption('Skill Level', 20);
      await this.client.setOption('UCI_LimitStrength', true);
      await this.client.setOption('UCI_Elo', clampedElo);
    } else {
      // Max tier (Astra 3200): unrestricted Stockfish 19
      await this.client.setOption('UCI_LimitStrength', false);
      await this.client.setOption('Skill Level', 20);
    }
  }

  private pickMoveFromLines(
    bestMove: string,
    lines: PvLine[],
    coach: CoachConfig,
    fen: string
  ): string {
    if (coach.tier !== 'low' || lines.length <= 1) {
      return bestMove || lines[0]?.move || '';
    }

    const blunderChance = coach.blunderChance ?? 0;
    const sideToMove = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const sorted = [...lines].sort((a, b) =>
      sideToMove === 'w' ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp
    );

    if (Math.random() < blunderChance) {
      // Deliberately pick a suboptimal PV line (never pure checkmate if a non-mate exists unless Elo 400)
      const tail = sorted.slice(1);
      if (tail.length > 0) {
        const pickIdx =
          coach.elo <= 450
            ? Math.floor(Math.random() * tail.length)
            : Math.floor(Math.pow(Math.random(), 1.45) * tail.length);
        return tail[Math.min(pickIdx, tail.length - 1)].move;
      }
    }

    return sorted[0]?.move || bestMove;
  }

  dispose(): void {
    this.requestId++;
    this.client.dispose();
  }
}
