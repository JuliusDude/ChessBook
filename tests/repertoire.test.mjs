import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { createRepertoire, examples, linesOf, mergeLine, Practice, replay, ROOT } from '../dist/model.js';
import { formatScore, parseVariation } from '../dist/analysis.js';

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
