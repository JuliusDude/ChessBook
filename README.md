# ChessBook

ChessBook is a desktop browser app for building and practicing chess opening repertoires. The library includes Italian Game and Scandinavian Defense examples.

## Run locally

With Node.js 22 or newer:

```sh
npm ci
npm run dev
```

Open [ChessBook](http://127.0.0.1:4173). Use the same address to reopen your local library. Repertoires are stored in IndexedDB in the current browser profile. Clearing the site's data removes them.

- **Explore** lets you play either side and save the current path. At a saved sideline, the star makes that continuation the main line. The pencil edits the leaf's practice label.
- **Practice** lets you choose a line or work through every branch. Whole-repertoire practice returns to the split between two lines. Hint marks the piece to move and Show move plays the answer.
- **Master games** uses a bundled sample of 11,584 Lichess broadcast games with both players rated 2200+, excluding events identified as blitz or bullet. The sample covers the first 20 plies. You can supply a Lichess API token in Settings to use the live Masters explorer instead. ChessBook holds the token in memory until reload.
- **Stockfish** runs a single-threaded WebAssembly worker locally. Select three, four or five variations and click a variation to play its first move.

## Build and verify

```sh
npm test
npm start
```

The static build is in `dist/`. The app needs an HTTP origin, which the local server provides.

To rebuild the bundled master index, download both archives listed in [credits.txt](public/credits.txt) and run:

```sh
npm run index:masters -- <july-archive.pgn.zst> <october-archive.pgn.zst>
```
