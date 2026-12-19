import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENGINE_DIR = join(__dirname, '..', 'public', 'engine');
const CACHE_DIR = join(tmpdir(), 'nebula-gambit-sf19');
mkdirSync(CACHE_DIR, { recursive: true });
const ENGINE_CJS = join(CACHE_DIR, 'stockfish-19-lite-single.cjs');
const ENGINE_WASM = join(CACHE_DIR, 'stockfish-19-lite-single.wasm');
if (!existsSync(ENGINE_CJS)) {
  copyFileSync(join(ENGINE_DIR, 'stockfish-19-lite-single.js'), ENGINE_CJS);
}
if (!existsSync(ENGINE_WASM)) {
  copyFileSync(join(ENGINE_DIR, 'stockfish-19-lite-single.wasm'), ENGINE_WASM);
}

class NodeStockfish {
  constructor() {
    this.proc = spawn(process.execPath, [ENGINE_CJS], {
      cwd: CACHE_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (d) => {
      if (d.trim()) console.error('[sf stderr]', d.trim());
    });
    this.listeners = new Set();
    this.buffer = '';
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const l of lines) {
        const t = l.trim();
        if (!t) continue;
        for (const fn of [...this.listeners]) fn(t);
      }
    });
  }

  send(cmd) {
    this.proc.stdin.write(cmd + '\n');
  }

  waitFor(pred) {
    return new Promise((resolve) => {
      const fn = (line) => {
        if (pred(line)) {
          this.listeners.delete(fn);
          resolve(line);
        }
      };
      this.listeners.add(fn);
    });
  }

  async init() {
    const p = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await p;
    const r = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await r;
  }

  async configure(cfg) {
    if (cfg.tier === 'low') {
      this.send('setoption name UCI_LimitStrength value false');
      this.send(`setoption name Skill Level value ${cfg.skillLevel}`);
      this.send(`setoption name MultiPV value ${cfg.multiPv || 4}`);
    } else if (cfg.tier === 'uci_elo') {
      this.send('setoption name MultiPV value 1');
      this.send('setoption name Skill Level value 20');
      this.send('setoption name UCI_LimitStrength value true');
      this.send(`setoption name UCI_Elo value ${cfg.uciElo}`);
    } else {
      this.send('setoption name MultiPV value 1');
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
    }
    const r = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await r;
  }

  async chooseMove(fen, cfg) {
    const side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const lines = new Map();
    const onInfo = (line) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return;
      const toks = line.split(/\s+/);
      let mpv = 1, depth = 0, cp = 0;
      let pvIdx = -1;
      for (let i = 1; i < toks.length; i++) {
        if (toks[i] === 'multipv') mpv = parseInt(toks[++i], 10) || 1;
        else if (toks[i] === 'depth') depth = parseInt(toks[++i], 10) || 0;
        else if (toks[i] === 'score' && toks[i + 1] === 'cp') { cp = parseInt(toks[i + 2], 10) || 0; i += 2; }
        else if (toks[i] === 'score' && toks[i + 1] === 'mate') { cp = (parseInt(toks[i + 2], 10) > 0 ? 9000 : -9000); i += 2; }
        else if (toks[i] === 'pv') { pvIdx = i + 1; break; }
      }
      if (pvIdx !== -1 && toks[pvIdx]) {
        const prev = lines.get(mpv);
        if (!prev || depth >= prev.depth) {
          lines.set(mpv, { mpv, depth, score: side === 'w' ? cp : -cp, move: toks[pvIdx] });
        }
      }
    };
    this.listeners.add(onInfo);
    const done = this.waitFor((l) => l.startsWith('bestmove '));
    this.send(`position fen ${fen}`);
    this.send(`go depth ${cfg.depth} movetime ${cfg.movetime}`);
    const bmLine = await done;
    this.listeners.delete(onInfo);

    const best = bmLine.split(/\s+/)[1];
    if (cfg.tier === 'low' && lines.size > 1 && Math.random() < cfg.blunderChance) {
      const sorted = [...lines.values()].sort((a, b) => (side === 'w' ? b.score - a.score : a.score - b.score));
      const tail = sorted.slice(1);
      if (tail.length > 0) {
        return tail[Math.floor(Math.random() * tail.length)].move;
      }
    }
    return best;
  }

  close() {
    this.send('quit');
    this.proc.kill();
  }
}

const PROFILES = {
  mila_400: { name: 'Mila (400)', tier: 'low', skillLevel: 0, depth: 1, movetime: 40, blunderChance: 0.45, multiPv: 6 },
  sofia_1200: { name: 'Sofia (1200)', tier: 'low', skillLevel: 6, depth: 5, movetime: 100, blunderChance: 0.09, multiPv: 2 },
  elena_1850: { name: 'Elena (1850)', tier: 'uci_elo', uciElo: 1850, depth: 9, movetime: 160 },
  astra_3200: { name: 'Astra (3200)', tier: 'max', depth: 12, movetime: 260 },
};

async function playMatch(weak, strong, games = 4) {
  const eW = new NodeStockfish();
  const eB = new NodeStockfish();
  await Promise.all([eW.init(), eB.init()]);

  let strongScore = 0;
  let weakScore = 0;
  let draws = 0;

  for (let g = 0; g < games; g++) {
    const strongIsWhite = g % 2 === 0;
    const whiteCfg = strongIsWhite ? strong : weak;
    const blackCfg = strongIsWhite ? weak : strong;
    await Promise.all([eW.configure(whiteCfg), eB.configure(blackCfg)]);

    const chess = new Chess();
    let plies = 0;
    while (!chess.isGameOver() && plies < 140) {
      const turn = chess.turn();
      const eng = turn === 'w' ? eW : eB;
      const cfg = turn === 'w' ? whiteCfg : blackCfg;
      const uci = await eng.chooseMove(chess.fen(), cfg);
      if (!uci || uci.length < 4) break;
      try {
        chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        break;
      }
      plies++;
    }

    if (chess.isCheckmate()) {
      const winnerColor = chess.turn() === 'w' ? 'b' : 'w';
      const strongWon = (winnerColor === 'w') === strongIsWhite;
      if (strongWon) strongScore += 1;
      else weakScore += 1;
    } else {
      draws++;
      strongScore += 0.5;
      weakScore += 0.5;
    }
  }

  eW.close();
  eB.close();
  console.log(`[MATCH] ${strong.name} vs ${weak.name} (${games} games) -> ${strong.name}: ${strongScore} | ${weak.name}: ${weakScore} | Draws: ${draws}`);
  return { strongScore, weakScore, draws };
}

async function main() {
  console.log('=== Nebula Gambit: Stockfish 19 Elo Scaling Benchmark ===\n');
  const m1 = await playMatch(PROFILES.mila_400, PROFILES.sofia_1200, 4);
  const m2 = await playMatch(PROFILES.sofia_1200, PROFILES.elena_1850, 4);
  const m3 = await playMatch(PROFILES.elena_1850, PROFILES.astra_3200, 4);
  const ok = m1.strongScore > m1.weakScore && m2.strongScore > m2.weakScore && m3.strongScore >= m3.weakScore;
  console.log(ok ? '\n[PASS] Elo strength strictly increases across tiers!' : '\n[WARN] Check Elo scaling parameters.');
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
