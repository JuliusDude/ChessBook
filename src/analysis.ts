import { Chess, DEFAULT_POSITION } from 'chess.js';
import { play, positionKey } from './model.js';

type MasterMove = [uci: string, white: number, draws: number, black: number];
type MasterEntry = [total: number, moves: MasterMove[]];
interface MasterIndex {
  games: number;
  positions: Record<string, MasterEntry>;
}

let archive: Promise<MasterIndex> | undefined;
export async function masterMoves(fen: string, path: string[], token: string, signal: AbortSignal, start: string = DEFAULT_POSITION) {
  if (token && navigator.onLine) {
    try {
      const query = new URLSearchParams({ play: path.join(','), moves: '3', topGames: '0' });
      if (start !== DEFAULT_POSITION) query.set('fen', start);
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
      const moves = data.moves.sort((a, b) => count(b) - count(a)).map((move): MasterMove => [move.uci, move.white, move.draws, move.black]);
      return { games: 0, total: count(data), moves };
    } catch (error) {
      const networkFailure = error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError');
      if (signal.aborted || !networkFailure) throw error;
    }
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

interface Search {
  position: string;
  limit: string;
  variations: number;
  timeout: number;
  elo?: number;
  identify: (name: string) => void;
  onInfo?: (message: string) => void;
  onBestMove: (uci: string) => void;
  fail: () => void;
}

function search(options: Search) {
  const { position, limit, variations, timeout, elo, identify, onInfo, onBestMove, fail } = options;
  let worker: Worker;
  try {
    worker = new Worker('./engine/stockfish.js');
  } catch {
    fail();
    return () => {};
  }
  let timer = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    worker.terminate();
  };
  const onFailure = () => {
    if (closed) return;
    close();
    fail();
  };
  timer = window.setTimeout(onFailure, 12000);
  worker.onerror = onFailure;
  worker.onmessage = ({ data }: MessageEvent<string>) => {
    if (closed) return;
    for (const message of data.trim().split(/\r?\n/)) {
      if (message.startsWith('id name ')) {
        identify(message.slice('id name '.length));
      } else if (message === 'uciok') {
        worker.postMessage(`setoption name MultiPV value ${variations}`);
        if (elo !== undefined) {
          worker.postMessage('setoption name UCI_LimitStrength value true');
          worker.postMessage(`setoption name UCI_Elo value ${elo}`);
        }
        worker.postMessage('isready');
      } else if (message === 'readyok') {
        window.clearTimeout(timer);
        timer = window.setTimeout(onFailure, timeout);
        worker.postMessage(position);
        worker.postMessage(`go ${limit}`);
      } else if (message.startsWith('bestmove ')) {
        close();
        onBestMove(message.split(/\s+/)[1]);
        return;
      } else onInfo?.(message);
    }
  };
  worker.postMessage('uci');
  return close;
}

export type AnalysisStatus = 'searching' | 'complete' | 'interrupted';

export function analyze(
  fen: string, count: number, targetDepth: number, identify: Search['identify'],
  update: (lines: EngineLine[], status: AnalysisStatus) => void, fail: () => void
) {
  const requested = Math.min(count, new Chess(fen).moves().length);
  if (!requested) {
    update([], 'complete');
    return () => {};
  }
  let current: EngineLine[] = [];
  let complete: EngineLine[] = [];
  let depth = 0;
  return search({
    position: `position fen ${fen}`,
    limit: `depth ${targetDepth}`,
    variations: requested,
    timeout: 120000,
    identify,
    onInfo(message) {
      const variation = parseVariation(fen, message);
      if (!variation || variation.depth < depth) return;
      if (variation.depth > depth) {
        current = [];
        depth = variation.depth;
      }
      current[variation.rank - 1] = variation;
      if (current.filter(Boolean).length === requested) {
        complete = current.slice();
        update(complete, 'searching');
      }
    },
    onBestMove() {
      const lines = complete.length ? complete : current.filter(Boolean);
      if (lines.length) update(lines, 'complete');
      else fail();
    },
    fail() {
      if (complete.length) update(complete, 'interrupted');
      else fail();
    }
  });
}

export const computerElo = { min: 1320, max: 3190, initial: 1600 };

export function computerMove(path: string[], elo: number, identify: Search['identify'], onBestMove: Search['onBestMove'], fail: Search['fail']) {
  return search({
    position: path.length ? `position startpos moves ${path.join(' ')}` : 'position startpos',
    limit: 'movetime 700',
    variations: 1,
    timeout: 15000,
    elo,
    identify,
    onBestMove,
    fail
  });
}
