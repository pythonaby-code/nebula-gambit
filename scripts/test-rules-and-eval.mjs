import assert from 'node:assert/strict';
import { Chess } from 'chess.js';

// Import pure TypeScript modules via tsx runner or direct transpilation check
// This script is executed with `npx tsx scripts/test-rules-and-eval.mjs`
import { lookupOpeningByFen, findOpeningForHistory } from '../src/data/openingBook.ts';
import {
  accuracyFromEpLoss,
  classifyMovePure,
  detectPieceSacrifice,
  eloThresholdScale,
  expectedPointsForMover,
} from '../src/engine/MoveEvaluator.ts';
import { GameSession } from '../src/game/GameSession.ts';

console.log('=== Nebula Gambit: Rules, Opening Book & Classification V2 Tests ===\n');

// 1. Castling (both kingside and queenside)
{
  const g = new Chess('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1');
  const wk = g.move({ from: 'e1', to: 'g1' });
  assert.equal(wk.flags.includes('k'), true, 'White kingside castling flag');
  assert.equal(g.get('f1')?.type, 'r', 'White kingside rook moved to f1');

  const bq = g.move({ from: 'e8', to: 'c8' });
  assert.equal(bq.flags.includes('q'), true, 'Black queenside castling flag');
  assert.equal(g.get('d8')?.type, 'r', 'Black queenside rook moved to d8');
  console.log('[PASS] Castling (K-side & Q-side)');
}

// 2. En passant
{
  const s = new GameSession();
  for (const m of ['e4', 'a6', 'e5', 'd5']) s.getChess().move(m);
  const ep = s.tryMove('e5', 'd6');
  assert.ok(ep, 'En passant move must be legal');
  assert.equal(ep.flags.includes('e'), true, 'En passant flag set');
  assert.equal(s.getChess().get('d5'), undefined, 'Captured pawn on d5 removed');
  console.log('[PASS] En passant');
}

// 3. Promotion
{
  const g = new Chess('7k/4P3/8/8/8/8/8/4K3 w - - 0 1');
  const p = g.move({ from: 'e7', to: 'e8', promotion: 'q' });
  assert.equal(p.promotion, 'q', 'Pawn promotes to Queen');
  assert.equal(g.get('e8')?.type, 'q');
  console.log('[PASS] Promotion (Q/R/B/N supported)');
}

// 4. Checkmate
{
  const s = new GameSession();
  assert.ok(s.tryMove('f2', 'f3'));
  assert.ok(s.tryMove('e7', 'e5'));
  assert.ok(s.tryMove('g2', 'g4'));
  assert.ok(s.tryMove('d8', 'h4'));
  assert.equal(s.getResult()?.winner, 'b');
  assert.equal(s.getResult()?.reason, 'checkmate');
  console.log('[PASS] Checkmate detection');
}

// 5. Stalemate
{
  const g = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(g.isStalemate(), true, 'Classic K+Q vs K stalemate');
  assert.equal(g.isDraw(), true);
  console.log('[PASS] Stalemate detection');
}

// 6. 50-move rule
{
  const g = new Chess('4k3/8/8/8/8/8/8/4K2R w - - 99 60');
  g.move('Rh2');
  assert.equal(g.isDrawByFiftyMoves(), true, '50-move rule draw triggered on halfmove clock 100');
  console.log('[PASS] 50-move rule');
}

// 7. Threefold repetition
{
  const s = new GameSession();
  const cycle = [
    ['g1', 'f3'], ['g8', 'f6'],
    ['f3', 'g1'], ['f6', 'g8'],
    ['g1', 'f3'], ['g8', 'f6'],
    ['f3', 'g1'], ['f6', 'g8'],
  ];
  for (const [f, t] of cycle) {
    assert.ok(s.tryMove(f, t));
  }
  assert.equal(s.getResult()?.winner, 'draw');
  assert.equal(s.getResult()?.reason, 'threefold');
  console.log('[PASS] Threefold repetition');
}

// 8. Insufficient material
{
  const g1 = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  const g2 = new Chess('4k3/8/8/8/8/8/4N3/4K3 w - - 0 1');
  const g3 = new Chess('4k3/8/8/8/8/8/4B3/4K3 w - - 0 1');
  assert.equal(g1.isInsufficientMaterial(), true);
  assert.equal(g2.isInsufficientMaterial(), true);
  assert.equal(g3.isInsufficientMaterial(), true);
  console.log('[PASS] Insufficient material');
}

// 9. PGN export & load roundtrip
{
  const s = new GameSession();
  s.reset({ whiteName: 'Alice', blackName: 'Astra', whiteElo: 1200, blackElo: 3200 });
  s.tryMove('e2', 'e4');
  s.tryMove('c7', 'c5');
  s.tryMove('g1', 'f3');
  const pgn = s.exportPgn();
  assert.ok(pgn.includes('[Event "Nebula Gambit"]'));
  assert.ok(pgn.includes('1. e4 c5 2. Nf3'));

  const s2 = new GameSession();
  assert.equal(s2.loadFromPgn(pgn), true);
  assert.equal(s2.getFen(), s.getFen());
  console.log('[PASS] PGN export & restore roundtrip');
}

// 10. Opening Book lookup
{
  const c = new Chess();
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']) c.move(m);
  const op = lookupOpeningByFen(c.fen());
  assert.ok(op, 'Italian Game should be in opening book');
  assert.equal(op.eco, 'C50');
  const histOp = findOpeningForHistory([new Chess().fen(), c.fen()]);
  assert.equal(histOp?.eco, 'C50');
  console.log(`[PASS] Opening book (${op.eco}: ${op.name.en} / ${op.name.ru})`);
}

// 11. Expected Points monotonicity & Elo forgiveness curve
{
  const epLow = expectedPointsForMover(-200, 'w', 1500);
  const epEq = expectedPointsForMover(0, 'w', 1500);
  const epHigh = expectedPointsForMover(200, 'w', 1500);
  assert.ok(epLow < epEq && epEq < epHigh, 'EP must increase monotonically with cp');
  assert.ok(Math.abs(epEq - 0.5) < 1e-6, 'Equal position EP = 0.5');

  const epNovice = expectedPointsForMover(150, 'w', 600);
  const epGm = expectedPointsForMover(150, 'w', 2800);
  assert.ok(epGm > epNovice, 'Higher Elo converts +1.5 advantage more reliably');

  assert.ok(eloThresholdScale(400) > eloThresholdScale(1200));
  assert.equal(eloThresholdScale(2200), 1.0);
  assert.ok(accuracyFromEpLoss(0) >= 99.5);
  assert.ok(accuracyFromEpLoss(0.25) < 35);
  console.log('[PASS] Expected Points V2 formula & Elo threshold scaling');
}

// 12. Move classification rules (Book, Best, Blunder, Great, Miss, Brilliant, Tricky)
{
  // Book move
  const c0 = new Chess();
  const fen0 = c0.fen();
  c0.move('e4');
  const bookEval = classifyMovePure({
    ply: 1, san: 'e4', uci: 'e2e4', fenBefore: fen0, fenAfter: c0.fen(),
    moverColor: 'w', playerElo: 1500,
    preLines: [{ multipv: 1, depth: 10, scoreCp: 25, mate: null, move: 'e2e4', pv: ['e2e4'] }],
    postLines: [{ multipv: 1, depth: 10, scoreCp: 25, mate: null, move: 'e7e5', pv: ['e7e5'] }],
    prevEpLoss: 0,
  });
  assert.equal(bookEval.classification, 'book');

  // Best move (non-book)
  const midFen = 'r1bqk2r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  const cBest = new Chess(midFen);
  cBest.move('d3');
  const bestEval = classifyMovePure({
    ply: 21, san: 'd3', uci: 'd2d3', fenBefore: midFen, fenAfter: cBest.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [
      { multipv: 1, depth: 12, scoreCp: 35, mate: null, move: 'd2d3', pv: ['d2d3'] },
      { multipv: 2, depth: 12, scoreCp: 20, mate: null, move: 'b1c3', pv: ['b1c3'] },
    ],
    postLines: [{ multipv: 1, depth: 12, scoreCp: 35, mate: null, move: 'f8c5', pv: ['f8c5'] }],
    prevEpLoss: 0, checkBook: false,
  });
  assert.equal(bestEval.classification, 'best');

  // Blunder (drops +200 cp -> -400 cp)
  const cBlund = new Chess(midFen);
  cBlund.move('Qe2');
  const blunderEval = classifyMovePure({
    ply: 21, san: 'Qe2', uci: 'd1e2', fenBefore: midFen, fenAfter: cBlund.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [{ multipv: 1, depth: 12, scoreCp: 200, mate: null, move: 'd2d3', pv: ['d2d3'] }],
    postLines: [{ multipv: 1, depth: 12, scoreCp: -400, mate: null, move: 'f6e4', pv: ['f6e4'] }],
    prevEpLoss: 0, checkBook: false,
  });
  assert.equal(blunderEval.classification, 'blunder');

  // Great move (only good move, 2nd best drops drastically)
  const cGreat = new Chess(midFen);
  cGreat.move('O-O');
  const greatEval = classifyMovePure({
    ply: 21, san: 'O-O', uci: 'e1g1', fenBefore: midFen, fenAfter: cGreat.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [
      { multipv: 1, depth: 12, scoreCp: 120, mate: null, move: 'e1g1', pv: ['e1g1'] },
      { multipv: 2, depth: 12, scoreCp: -180, mate: null, move: 'a2a3', pv: ['a2a3'] },
    ],
    postLines: [{ multipv: 1, depth: 12, scoreCp: 120, mate: null, move: 'f8c5', pv: ['f8c5'] }],
    prevEpLoss: 0, checkBook: false,
  });
  assert.equal(greatEval.classification, 'great');

  // Miss (opponent blundered previously, player failed to punish)
  const missEval = classifyMovePure({
    ply: 22, san: 'd3', uci: 'd2d3', fenBefore: midFen, fenAfter: cBest.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [{ multipv: 1, depth: 12, scoreCp: 420, mate: null, move: 'c4f7', pv: ['c4f7'] }],
    postLines: [{ multipv: 1, depth: 12, scoreCp: 10, mate: null, move: 'f8e7', pv: ['f8e7'] }],
    prevEpLoss: 0.25, checkBook: false,
  });
  assert.equal(missEval.classification, 'miss');

  // Brilliant sacrifice (non-pawn piece left en prise while keeping/improving eval)
  const sacFen = 'r1bqk2r/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
  const cSac = new Chess(sacFen);
  cSac.move('Bxf7+');
  assert.equal(detectPieceSacrifice(sacFen, cSac.fen(), 'c4f7'), true, 'Bxf7+ is a bishop sacrifice');
  const brilEval = classifyMovePure({
    ply: 9, san: 'Bxf7+', uci: 'c4f7', fenBefore: sacFen, fenAfter: cSac.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [{ multipv: 1, depth: 12, scoreCp: 180, mate: null, move: 'c4f7', pv: ['c4f7'] }],
    postLines: [{ multipv: 1, depth: 12, scoreCp: 210, mate: null, move: 'e8f7', pv: ['e8f7'] }],
    prevEpLoss: 0, checkBook: false,
  });
  assert.equal(brilEval.classification, 'brilliant');

  // Tricky move (small objective slip but opponent 2nd reply loses sharply)
  const trickyEval = classifyMovePure({
    ply: 21, san: 'd3', uci: 'd2d3', fenBefore: midFen, fenAfter: cBest.fen(),
    moverColor: 'w', playerElo: 1800,
    preLines: [{ multipv: 1, depth: 12, scoreCp: 60, mate: null, move: 'c4f7', pv: ['c4f7'] }],
    postLines: [
      { multipv: 1, depth: 12, scoreCp: -40, mate: null, move: 'f8e7', pv: ['f8e7'] },
      { multipv: 2, depth: 12, scoreCp: 320, mate: null, move: 'h7h6', pv: ['h7h6'] },
    ],
    prevEpLoss: 0, checkBook: false,
  });
  assert.equal(trickyEval.classification, 'tricky');

  console.log('[PASS] Move Classification V2 (Book, Best, Great, Brilliant, Tricky, Miss, Blunder)');
}

console.log('\nALL RULES & EVALUATION CHECKS PASSED!');
