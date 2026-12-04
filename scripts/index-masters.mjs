import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Transform, pipeline } from 'node:stream';
import { basename } from 'node:path';
import { Chess } from 'chess.js';
import { Decompress } from 'fzstd';

const archives = process.argv.slice(2);
if (!archives.length) throw new Error('Pass one or more Lichess broadcast .pgn.zst archives.');
const positions = new Map();
const gameIds = new Set();
const maxPly = 30;
const maxGames = 15000;

function ingest(headers, movetext) {
  if (gameIds.size >= maxGames) return;
  if (!(Number(headers.WhiteElo) >= 2200 && Number(headers.BlackElo) >= 2200) ||
    !['1-0', '0-1', '1/2-1/2'].includes(headers.Result) || headers.FEN ||
    (headers.Variant && headers.Variant !== 'Standard') ||
    /\b(blitz|bullet)\b/i.test(headers.Event ?? '')) return;

  const plies = movetext.join(' ').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ')
    .trim().split(/\s+/).filter(token => !/^[$*\d]/.test(token)).slice(0, maxPly);
  if (!plies.length) return;
  const game = new Chess();
  const visits = new Map();
  try {
    for (const san of plies) {
      const key = game.fen().split(' ').slice(0, 4).join(' ');
      const move = game.move(san);
      if (!visits.has(key)) visits.set(key, move.from + move.to + (move.promotion ?? ''));
    }
  } catch {
    return;
  }
  const id = [headers.White, headers.Black, headers.Date, headers.Result, ...plies].join('|');
  if (gameIds.has(id)) return;
  gameIds.add(id);
  const result = { '1-0': 0, '1/2-1/2': 1, '0-1': 2 }[headers.Result];
  for (const [key, uci] of visits) {
    if (!positions.has(key)) positions.set(key, new Map());
    const moves = positions.get(key);
    if (!moves.has(uci)) moves.set(uci, [0, 0, 0]);
    moves.get(uci)[result]++;
  }
}

for (const path of archives) {
  const decompressor = new Decompress(chunk => stream.push(Buffer.from(chunk)));
  const stream = new Transform({
    transform(chunk, encoding, done) {
      try { decompressor.push(chunk); done(); } catch (error) { done(error); }
    },
    flush(done) {
      try { decompressor.push(new Uint8Array(), true); done(); } catch (error) { done(error); }
    }
  });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  pipeline(createReadStream(path), stream, error => { if (error) console.error(error); });
  let headers = {};
  let movetext = [];
  for await (const line of lines) {
    const tag = /^\[([\w]+) "(.*)"\]$/.exec(line);
    if (tag) {
      if (movetext.length) {
        ingest(headers, movetext);
        headers = {};
        movetext = [];
      }
      headers[tag[1]] = tag[2];
    } else if (line.trim()) movetext.push(line);
  }
  ingest(headers, movetext);
  console.log(`${basename(path)}: ${gameIds.size} unique qualifying games so far`);
}

const countGames = ([white, draws, black]) => white + draws + black;
const index = Object.fromEntries([...positions].map(([key, moves]) => {
  const sorted = [...moves].sort(([a, ac], [b, bc]) => countGames(bc) - countGames(ac) || a.localeCompare(b));
  const total = sorted.reduce((sum, [, outcomes]) => sum + countGames(outcomes), 0);
  return [key, [total, sorted.slice(0, 3).map(([uci, outcomes]) => [uci, ...outcomes])]];
}));

await writeFile('public/masters.json', JSON.stringify({ games: gameIds.size, positions: index }));
console.log(`Indexed ${positions.size} positions from ${gameIds.size} games`);
