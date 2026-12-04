import { packager } from '@electron/packager';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { version } = require('../package.json');
const outputs = await packager({
  dir: resolve('.'),
  out: resolve('release', 'windows', version),
  name: 'ChessBook',
  platform: 'win32',
  arch: 'x64',
  electronVersion: require('electron/package.json').version,
  icon: resolve('desktop', 'mark.ico'),
  overwrite: true,
  asar: true,
  prune: false,
  ignore: path => path !== '' && !/^[/\\](?:desktop(?:[/\\]|$)|dist(?:[/\\]|$)|package\.json$)/.test(path)
});
for (const folder of outputs) console.log(`Windows application: ${resolve(folder, 'ChessBook.exe')}`);
