export interface PvLine {
  multipv: number;
  depth: number;
  /** White-centric centipawns (mate mapped to ±(10000 - plies*10)) */
  scoreCp: number;
  /** White-centric mate in N moves (positive = White mates, negative = Black mates) */
  mate: number | null;
  /** First move in UCI format (e.g. e2e4, e7e8q) */
  move: string;
  pv: string[];
}

export interface AnalysisResult {
  fen: string;
  bestMove: string;
  lines: PvLine[];
  depth: number;
  elapsedMs: number;
}

export interface AnalyzeOptions {
  depth?: number;
  movetime?: number;
  multiPv?: number;
}

function clampMateCp(mate: number): number {
  const plies = Math.min(Math.abs(mate), 100);
  return mate > 0 ? 10000 - plies * 10 : -10000 + plies * 10;
}

export function parseInfoLine(line: string, sideToMove: 'w' | 'b'): PvLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const tokens = line.split(/\s+/);
  let multipv = 1;
  let depth = 0;
  let scoreType: 'cp' | 'mate' | null = null;
  let scoreVal = 0;
  let pvIndex = -1;

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'multipv' && i + 1 < tokens.length) {
      multipv = parseInt(tokens[++i], 10) || 1;
    } else if (t === 'depth' && i + 1 < tokens.length) {
      depth = parseInt(tokens[++i], 10) || 0;
    } else if (t === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      if (kind === 'cp' || kind === 'mate') {
        scoreType = kind;
        scoreVal = parseInt(tokens[i + 2], 10) || 0;
        i += 2;
      }
    } else if (t === 'pv') {
      pvIndex = i + 1;
      break;
    }
  }

  if (scoreType === null || pvIndex === -1 || pvIndex >= tokens.length) return null;
  const pv = tokens.slice(pvIndex);
  const move = pv[0];
  if (!move || move === '(none)') return null;

  const sign = sideToMove === 'w' ? 1 : -1;
  if (scoreType === 'mate') {
    const mateWhite = scoreVal === 0 ? (sideToMove === 'w' ? -1 : 1) : scoreVal * sign;
    return {
      multipv,
      depth,
      scoreCp: clampMateCp(mateWhite),
      mate: mateWhite,
      move,
      pv,
    };
  }
  return {
    multipv,
    depth,
    scoreCp: scoreVal * sign,
    mate: null,
    move,
    pv,
  };
}

export class StockfishClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private supportedOptions = new Set<string>();
  private appliedOptions = new Map<string, string>();
  private lineListeners = new Set<(line: string) => void>();
  private queue: Promise<void> = Promise.resolve();
  private activeResolve: ((result: AnalysisResult) => void) | null = null;
  private activeAbortFlag = false;
  private disposed = false;

  async init(): Promise<void> {
    if (this.disposed) return;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const workerUrl = new URL('./engine/stockfish-19-lite-single.js', window.location.href);
        const worker = new Worker(workerUrl);
        this.worker = worker;

        let uciDone = false;
        const onInitLine = (line: string) => {
          if (line.startsWith('option name ')) {
            const namePart = line.slice('option name '.length).split(' type ')[0]?.trim();
            if (namePart) this.supportedOptions.add(namePart);
          } else if (line === 'uciok' && !uciDone) {
            uciDone = true;
            worker.postMessage('isready');
          } else if (line === 'readyok' && uciDone) {
            this.lineListeners.delete(onInitLine);
            resolve();
          }
        };

        this.lineListeners.add(onInitLine);

        worker.onmessage = (event: MessageEvent<unknown>) => {
          const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
          const lines = text.split(/\r?\n/);
          for (const raw of lines) {
            const trimmed = raw.trim();
            if (!trimmed) continue;
            for (const listener of [...this.lineListeners]) {
              listener(trimmed);
            }
          }
        };

        worker.onerror = (err) => {
          this.lineListeners.delete(onInitLine);
          reject(new Error(`Stockfish worker error: ${err.message}`));
        };

        worker.postMessage('uci');
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return this.readyPromise;
  }

  hasOption(name: string): boolean {
    return this.supportedOptions.has(name);
  }

  async setOption(name: string, value: string | number | boolean): Promise<void> {
    await this.init();
    if (this.disposed || !this.worker) return;
    if (this.supportedOptions.size > 0 && !this.supportedOptions.has(name)) return;
    const strVal = String(value);
    if (this.appliedOptions.get(name) === strVal) return;
    this.appliedOptions.set(name, strVal);
    this.worker.postMessage(`setoption name ${name} value ${strVal}`);
  }

  async newGame(): Promise<void> {
    await this.init();
    if (this.disposed || !this.worker) return;
    this.stop();
    await this.enqueue(async () => {
      if (this.disposed || !this.worker) return;
      this.worker.postMessage('ucinewgame');
      await this.waitForReady();
    });
  }

  stop(): void {
    this.activeAbortFlag = true;
    if (this.worker && this.activeResolve) {
      this.worker.postMessage('stop');
    }
  }

  async analyzePosition(fen: string, opts: AnalyzeOptions = {}): Promise<AnalysisResult> {
    await this.init();
    if (this.disposed || !this.worker) {
      return { fen, bestMove: '', lines: [], depth: 0, elapsedMs: 0 };
    }

    // Abort any running search first so newer requests don't stall
    this.stop();

    return new Promise<AnalysisResult>((resolve, reject) => {
      this.queue = this.queue
        .catch(() => undefined)
        .then(async () => {
          if (this.disposed || !this.worker) {
            resolve({ fen, bestMove: '', lines: [], depth: 0, elapsedMs: 0 });
            return;
          }
          try {
            const res = await this.runSearch(fen, opts);
            resolve(res);
          } catch (err) {
            reject(err);
          }
        });
    });
  }

  private enqueue(fn: () => Promise<void>): Promise<void> {
    const next = this.queue.catch(() => undefined).then(fn);
    this.queue = next;
    return next;
  }

  private waitForReady(): Promise<void> {
    if (!this.worker || this.disposed) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const handler = (line: string) => {
        if (line === 'readyok') {
          this.lineListeners.delete(handler);
          resolve();
        }
      };
      this.lineListeners.add(handler);
      this.worker!.postMessage('isready');
    });
  }

  private async runSearch(fen: string, opts: AnalyzeOptions): Promise<AnalysisResult> {
    const multiPv = Math.max(1, opts.multiPv ?? 1);
    const depth = Math.max(1, opts.depth ?? 10);
    const movetime = Math.max(30, opts.movetime ?? 500);
    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    await this.setOption('MultiPV', multiPv);
    await this.waitForReady();

    if (this.disposed || !this.worker) {
      return { fen, bestMove: '', lines: [], depth: 0, elapsedMs: 0 };
    }

    this.activeAbortFlag = false;
    const startMs = performance.now();
    const linesByPv = new Map<number, PvLine>();
    let maxDepth = 0;

    return new Promise<AnalysisResult>((resolve) => {
      const timer = setTimeout(() => {
        if (this.worker && this.activeResolve === resolve) {
          this.worker.postMessage('stop');
        }
      }, movetime + 2500);

      const onLine = (line: string) => {
        if (line.startsWith('info ')) {
          const parsed = parseInfoLine(line, sideToMove);
          if (parsed) {
            const existing = linesByPv.get(parsed.multipv);
            if (!existing || parsed.depth >= existing.depth) {
              linesByPv.set(parsed.multipv, parsed);
              if (parsed.depth > maxDepth) maxDepth = parsed.depth;
            }
          }
        } else if (line.startsWith('bestmove ')) {
          clearTimeout(timer);
          this.lineListeners.delete(onLine);
          if (this.activeResolve === resolve) {
            this.activeResolve = null;
          }
          const bestMove = line.split(/\s+/)[1] || '';
          const lines = [...linesByPv.values()].sort((a, b) => a.multipv - b.multipv);
          resolve({
            fen,
            bestMove: bestMove === '(none)' ? '' : bestMove,
            lines,
            depth: maxDepth,
            elapsedMs: performance.now() - startMs,
          });
        }
      };

      this.activeResolve = resolve;
      this.lineListeners.add(onLine);
      this.worker!.postMessage(`position fen ${fen}`);

      // Guard if stop() was called immediately before posting go
      if (this.activeAbortFlag) {
        clearTimeout(timer);
        this.lineListeners.delete(onLine);
        this.activeResolve = null;
        resolve({ fen, bestMove: '', lines: [], depth: 0, elapsedMs: 0 });
        return;
      }

      this.worker!.postMessage(`go depth ${depth} movetime ${movetime}`);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.lineListeners.clear();
  }
}
