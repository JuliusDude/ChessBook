import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

const result = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

cpSync('public', 'dist', { recursive: true });
for (const [source, destination] of [
  ['chess.js/dist/esm/chess.js', 'dist/vendor/chess.js'],
  ['chess.js/LICENSE', 'dist/vendor/chess-license.txt'],
  ['stockfish/Copying.txt', 'dist/engine/Copying.txt'],
  ['@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', 'dist/fonts/dm-sans.woff2'],
  ['@fontsource-variable/dm-sans/LICENSE', 'dist/fonts/dm-sans-LICENSE.txt'],
  ['@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'dist/fonts/manrope.woff2'],
  ['@fontsource-variable/manrope/LICENSE', 'dist/fonts/manrope-LICENSE.txt']
]) {
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(`node_modules/${source}`, destination);
}

const engineFiles = readdirSync('node_modules/stockfish/bin').filter(name => /-lite-single\.(js|wasm)$/.test(name));
if (engineFiles.length !== 2) throw new Error('Expected the Stockfish lite single-threaded worker and WASM.');
for (const name of engineFiles) {
  const extension = name.split('.').at(-1);
  cpSync(`node_modules/stockfish/bin/${name}`, `dist/engine/stockfish.${extension}`);
}
