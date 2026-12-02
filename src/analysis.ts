import { Chess } from 'chess.js';
import { play, positionKey } from './model.js';

type MasterEntry = [total: number, moves: Array<[uci: string, count: number]>];
interface MasterIndex {
  games: number;
  positions: Record<string, MasterEntry>;
}

let archive: Promise<MasterIndex> | undefined;
export async function masterMoves(fen: string, path: string[], token: string, signal: AbortSignal) {
  if (token) {
    const query = new URLSearchParams({ play: path.join(','), moves: '3', topGames: '0' });
    const response = await fetch(`https://explorer.lichess.org/masters?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
    });
    if (response.status === 401 || response.status === 403) throw new Error('Lichess rejected the token. Update it in Settings.');
    if (response.status === 429) throw new Error('Lichess is limiting requests. Try again shortly.');
    if (!response.ok) throw new Error('Could not reach the Lichess Masters explorer.');
    const data = await response.json() as {
      white: number; draws: number; black: number;
      moves: Array<{ uci: string; white: number; draws: number; black: number }>;
    };
    const count = (entry: { white: number; draws: number; black: number }) => entry.white + entry.draws + entry.black;
    return { games: 0, total: count(data), moves: data.moves.map(move => [move.uci, count(move)] as [string, number]).sort((a, b) => b[1] - a[1]) };
  }

  archive ??= fetch('./masters.json', { signal: AbortSignal.timeout(10000) }).then(response => {
    if (!response.ok) throw new Error('Could not load the bundled master-game sample.');
    return response.json() as Promise<MasterIndex>;
  }).catch(error => {
    archive = undefined;
    throw error;
  });
  const data = await archive;
  const [total, moves] = data.positions[positionKey(new Chess(fen))] ?? [0, []];
  return { games: data.games, total, moves };
}

export interface EngineLine {
  rank: number;
  depth: number;
  score: number;
  mate: boolean;
  uci: string;
  san: string;
}

export const formatScore = (line: EngineLine) => line.mate
  ? `${line.score < 0 ? '−' : ''}M${Math.abs(line.score)}`
  : `${line.score < 0 ? '−' : '+'}${(Math.abs(line.score) / 100).toFixed(2)}`;

export function parseVariation(fen: string, message: string): EngineLine | undefined {
  const match = /\bdepth (\d+).*?\bmultipv (\d+).*?\bscore (cp|mate) (-?\d+)\b.*?\bpv (.+)$/.exec(message);
  if (!match) return;
  const game = new Chess(fen);
  const score = Number(match[4]) * (game.turn() === 'w' ? 1 : -1);
  const path = match[5].trim().split(/\s+/);
  const notation: string[] = [];
  try {
    for (const uci of path.slice(0, 10)) {
      const [, side, , , , nextNumber] = game.fen().split(' ');
      const san = play(game, uci).san;
      notation.push(side === 'w' ? `${nextNumber}.${san}` : notation.length ? san : `${nextNumber}…${san}`);
    }
  } catch {
    return;
  }
  return { rank: Number(match[2]), depth: Number(match[1]), score, mate: match[3] === 'mate', uci: path[0], san: notation.join(' ') };
}

export function analyze(
  fen: string, count: number,
  update: (lines: EngineLine[], done: boolean) => void, fail: () => void
) {
  const requested = Math.min(count, new Chess(fen).moves().length);
  if (!requested) {
    update([], true);
    return () => {};
  }
  let worker: Worker;
  try {
    worker = new Worker('./engine/stockfish.js');
  } catch {
    fail();
    return () => {};
  }
  let current: EngineLine[] = [];
  let complete: EngineLine[] = [];
  let depth = 0;
  let timer = 0;
  const close = () => {
    window.clearTimeout(timer);
    worker.terminate();
  };
  const onFailure = () => { close(); fail(); };
  timer = window.setTimeout(onFailure, 12000);
  worker.onerror = onFailure;
  worker.onmessage = ({ data }: MessageEvent<string>) => {
    for (const message of data.trim().split('\n')) {
      if (message === 'uciok') {
        worker.postMessage(`setoption name MultiPV value ${requested}`);
        worker.postMessage('isready');
      } else if (message === 'readyok') {
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage('go movetime 850');
      } else if (message.startsWith('bestmove ')) {
        close();
        if (current.length || complete.length) update(complete.length ? complete : current.filter(Boolean), true);
        else fail();
        return;
      } else {
        const variation = parseVariation(fen, message);
        if (!variation || variation.depth < depth) continue;
        if (variation.depth > depth) {
          current = [];
          depth = variation.depth;
        }
        current[variation.rank - 1] = variation;
        if (current.filter(Boolean).length === requested) {
          complete = current.slice();
          update(complete, false);
        }
      }
    }
  };
  worker.postMessage('uci');
  return close;
}
