import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { createRepertoire, examples, linesOf, mergeLine, Practice, replay, ROOT, summarizeMaterial } from '../dist/model.js';
import { formatScore, parseVariation } from '../dist/analysis.js';
import { analysisPgn, importPgn, repertoirePgn } from '../dist/pgn.js';
import { PositionSetup, validatePosition } from '../dist/position.js';
import { arrowShape } from '../dist/annotations.js';

test('merges paths without duplication and turns an extended leaf into one line', () => {
  const rep = createRepertoire('Opening', 'w');
  const base = ['e2e4', 'e7e5'];
  assert.equal(mergeLine(rep, base), mergeLine(rep, base));
  assert.equal(Object.keys(rep.nodes).length, 3);
  mergeLine(rep, [...base, 'g1f3']);
  mergeLine(rep, ['e2e4', 'c7c5']);
  assert.deepEqual(linesOf(rep).map(line => line.path), [[...base, 'g1f3'], ['e2e4', 'c7c5']]);
  const first = rep.nodes[rep.nodes[ROOT].main];
  first.main = first.children[1];
  assert.deepEqual(linesOf(rep)[0].path, ['e2e4', 'c7c5']);
  const snapshot = structuredClone(rep);
  assert.throws(() => mergeLine(rep, ['e2e5']));
  assert.deepEqual(rep, snapshot);
});

test('Scandinavian depth-first practice resumes at each exact split', () => {
  const scandi = examples()[1];
  const lines = linesOf(scandi);
  const trainer = new Practice(scandi.color, lines);
  assert.equal(trainer.userTurn, false);
  for (const move of lines[0].path) assert.equal(trainer.advance(move), true);
  assert.equal(trainer.complete, 1);
  assert.equal(trainer.advance('g8f6'), false);
  trainer.next();
  assert.equal(replay(trainer.position).history().at(-1), 'Qa5');
  assert.equal(trainer.userTurn, false);
  assert.equal(trainer.advance('g1f3'), true);
  assert.equal(trainer.userTurn, true);
  assert.equal(trainer.advance('g8f6'), false);
  assert.equal(trainer.advance('c7c6'), true);
  trainer.next();
  assert.equal(replay(trainer.position).history().at(-1), 'Nc3');
  assert.equal(trainer.userTurn, true);
  assert.equal(trainer.advance('d5d6'), true);
  assert.equal(trainer.finished, true);
  assert.equal(trainer.complete, 3);
});

test('selected Scandinavian line starts from the initial board and expects its own move', () => {
  const scandi = examples()[1];
  const line = linesOf(scandi)[2];
  const trainer = new Practice(scandi.color, [line]);
  assert.deepEqual(trainer.position, []);
  for (const move of line.path.slice(0, -1)) assert.equal(trainer.advance(move), true);
  assert.equal(trainer.advance('d5a5'), false);
  assert.equal(trainer.expected, 'd5d6');
  assert.equal(trainer.advance(trainer.expected), true);
  assert.equal(trainer.complete, 1);
});

test('UCI parser converts centipawns and mate to White’s perspective', () => {
  const fen = replay(['e2e4']).fen();
  const line = parseVariation(fen, 'info depth 15 seldepth 19 multipv 2 score cp -45 nodes 441 nps 3300 pv c7c5 g1f3');
  assert.equal(line.rank, 2);
  assert.equal(line.san, '1…c5 2.Nf3');
  assert.equal(formatScore(line), '+0.45');
  const mate = parseVariation(new Chess().fen(), 'info depth 8 multipv 1 score mate -3 nodes 440 pv e2e4');
  assert.equal(formatScore(mate), '−M3');
});

test('repertoire PGN preserves main moves, nested variations and labels', () => {
  const rep = examples()[1];
  const pgn = repertoirePgn(rep);
  const game = new Chess();
  game.loadPgn(pgn);
  assert.deepEqual(game.history(), replay(linesOf(rep)[0].path).history());
  const moves = pgn.split('\n\n')[1].replace(/\s+/g, ' ');
  assert.equal(moves.trim(), '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 (3... Qd6 {Queen to d6}) 4. d4 (4. Nf3 c6 {Knight reply}) Nf6 {Queen to a5} *');
  const split = rep.nodes[linesOf(rep)[2].id].parent;
  rep.nodes[split].main = linesOf(rep)[2].id;
  game.loadPgn(repertoirePgn(rep));
  assert.equal(game.history().at(-1), 'Qd6');
});

test('analysis PGN records the selected position and a checkmate result', () => {
  const pgn = analysisPgn(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const game = new Chess();
  game.loadPgn(pgn);
  assert.deepEqual(game.history(), ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(game.getHeaders().Result, '0-1');
});

test('a custom analysis position and the Black move number round-trip through PGN', () => {
  const start = '7k/8/8/8/8/8/8/KR6 b - - 0 12';
  const pgn = analysisPgn(['h8g7'], 'Rook ending', start);
  assert.match(pgn, /12\.\.\. Kg7/);
  assert.deepEqual(importPgn(pgn), { start, path: ['h8g7'] });
  assert.deepEqual(importPgn(repertoirePgn(examples()[1])).path, linesOf(examples()[1])[0].path);
});

test('position editor allows extra pieces and validates positions for the engine', () => {
  const setup = new PositionSetup();
  setup.set('a1');
  setup.set('a2');
  setup.set('a3', { color: 'w', type: 'q' });
  const edited = new Chess(validatePosition(setup.fen()));
  assert.equal(edited.get('a3').type, 'q');
  assert.equal(edited.get('d1').type, 'q');
  assert.equal(edited.getCastlingRights('w').q, false);
  setup.set('e1');
  assert.throws(() => validatePosition(setup.fen()), /king/i);
  assert.throws(() => validatePosition('7k/8/8/8/8/8/8/K6R w - - 0 1'), /in check/);
});

test('knight arrows bend along the long leg and rotate with the board', () => {
  const knight = { from: 'g1', to: 'f3' };
  assert.match(arrowShape(knight, true).shaft, /M6\.500,7\.400 L6\.500,5\.720\s+Q6\.500,5\.500 6\.280,5\.500/);
  assert.match(arrowShape(knight, false).head, /^M2\.430,2\.500/);
  const diagonal = arrowShape({ from: 'c1', to: 'f4' }, true);
  assert.match(diagonal.shaft, /^M2\.571,7\.429 L/);
  assert.match(diagonal.head, /^M5\.451,4\.549/);
});

test('material tracks captures by side, including en passant and promotions', () => {
  const exchange = replay(['e2e4', 'd7d5', 'e4d5', 'd8d5']);
  assert.deepEqual(summarizeMaterial(exchange), { captured: { w: ['p'], b: ['p'] }, balance: 0 });

  const enPassant = replay(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
  assert.deepEqual(summarizeMaterial(enPassant), { captured: { w: ['p'], b: [] }, balance: 1 });

  const promotion = replay(['a7b8q'], '1n5k/P7/8/8/8/8/8/7K w - - 0 1');
  assert.deepEqual(summarizeMaterial(promotion), { captured: { w: ['n'], b: [] }, balance: 9 });
});
