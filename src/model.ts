import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js';

export interface MoveNode {
  id: string;
  parent: string | null;
  uci: string;
  children: string[];
  main: string | null;
  label?: string;
}

export interface Repertoire {
  id: string;
  name: string;
  color: Color;
  version: 1;
  revision: number;
  nodes: Record<string, MoveNode>;
}

export const ROOT = 'root';
export const toUci = (move: Move) => move.from + move.to + (move.promotion ?? '');
export const positionKey = (game: Chess) => game.fen().split(' ').slice(0, 4).join(' ');
export const sideName = (color: Color) => color === 'w' ? 'White' : 'Black';

export function play(game: Chess, uci: string): Move {
  return game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

export function replay(path: string[], fen?: string): Chess {
  const game = new Chess(fen);
  for (const uci of path) play(game, uci);
  return game;
}

const materialPoints: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function summarizeMaterial(game: Chess, history = game.history({ verbose: true })) {
  const captured: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  for (const move of history) {
    if (move.captured) captured[move.color].push(move.captured);
  }
  let balance = 0;
  for (const rank of game.board()) {
    for (const piece of rank) {
      if (piece) balance += (piece.color === 'w' ? 1 : -1) * materialPoints[piece.type];
    }
  }
  return { captured, balance };
}

export function notation(path: string[]) {
  return replay(path).history().map((san, index) => index % 2 === 0 ? `${index / 2 + 1}.${san}` : san).join(' ');
}

export function createRepertoire(name: string, color: Color, id: string = crypto.randomUUID()): Repertoire {
  return { id, name, color, version: 1, revision: 0, nodes: {
    [ROOT]: { id: ROOT, parent: null, uci: '', main: null, children: [] }
  } };
}

export function mergeLine(rep: Repertoire, path: string[]): string {
  replay(path);
  let node = rep.nodes[ROOT];
  for (const uci of path) {
    let child = node.children.find(id => rep.nodes[id].uci === uci);
    if (!child) {
      child = crypto.randomUUID();
      rep.nodes[child] = { id: child, parent: node.id, uci, main: null, children: [] };
      node.children.push(child);
      node.main ??= child;
    }
    node = rep.nodes[child];
  }
  return node.id;
}

export function savedPrefix(rep: Repertoire, path: string[]) {
  const ids = [ROOT];
  for (const uci of path) {
    const child = rep.nodes[ids.at(-1)!].children.find(id => rep.nodes[id].uci === uci);
    if (!child) break;
    ids.push(child);
  }
  return ids;
}

export function nodePath(rep: Repertoire, id: string): string[] {
  const path = [];
  for (let node = rep.nodes[id]; node.parent !== null; node = rep.nodes[node.parent]) path.push(node.uci);
  return path.reverse();
}

export function orderedChildren(node: MoveNode) {
  return node.main ? [node.main, ...node.children.filter(child => child !== node.main)] : [];
}

export interface Line {
  id: string;
  label: string;
  path: string[];
}

export function linesOf(rep: Repertoire): Line[] {
  const lines: Line[] = [];
  const stack = [ROOT];
  while (stack.length) {
    const node = rep.nodes[stack.pop()!];
    if (node.children.length) stack.push(...orderedChildren(node).reverse());
    else if (node.parent !== null) lines.push({ id: node.id, label: node.label ?? '', path: nodePath(rep, node.id) });
  }
  return lines;
}

export class Practice {
  index = 0;
  ply = 0;
  complete = 0;
  mistakes = 0;
  reveals = 0;
  finished = false;
  waiting = false;

  constructor(readonly color: Color, readonly lines: Line[]) {}

  get line() { return this.lines[this.index]; }
  get expected() { return this.waiting || this.finished ? undefined : this.line.path[this.ply]; }
  get position() { return this.line.path.slice(0, this.ply); }
  get userTurn() { return Boolean(this.expected) && (this.ply % 2 === 0 ? this.color === 'w' : this.color === 'b'); }

  advance(uci: string) {
    if (uci !== this.expected) return false;
    this.ply++;
    if (this.ply === this.line.path.length) {
      this.complete++;
      this.finished = this.complete === this.lines.length;
      this.waiting = !this.finished;
    }
    return true;
  }

  next() {
    if (!this.waiting) return;
    const previous = this.line.path;
    this.index++;
    this.ply = 0;
    while (this.ply < this.line.path.length && previous[this.ply] === this.line.path[this.ply]) this.ply++;
    this.waiting = false;
  }
}

export function examples() {
  const italian = createRepertoire('Italian Game', 'w', 'italian');
  const prefix = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'];
  italian.nodes[mergeLine(italian, [...prefix, 'f8c5', 'c2c3', 'g8f6', 'd2d4'])].label = 'Giuoco Piano';
  italian.nodes[mergeLine(italian, [...prefix, 'f8c5', 'c2c3', 'd7d6', 'd2d4'])].label = 'Quiet reply';
  italian.nodes[mergeLine(italian, [...prefix, 'g8f6', 'd2d3'])].label = 'Two Knights Defense';

  const scandinavian = createRepertoire('Scandinavian Defense', 'b', 'scandinavian');
  const scandi = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3'];
  scandinavian.nodes[mergeLine(scandinavian, [...scandi, 'd5a5', 'd2d4', 'g8f6'])].label = 'Queen to a5';
  scandinavian.nodes[mergeLine(scandinavian, [...scandi, 'd5a5', 'g1f3', 'c7c6'])].label = 'Knight reply';
  scandinavian.nodes[mergeLine(scandinavian, [...scandi, 'd5d6'])].label = 'Queen to d6';
  return [italian, scandinavian];
}
