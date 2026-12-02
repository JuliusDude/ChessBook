# ChessBook

ChessBook is a desktop browser app for building and practicing chess opening repertoires. The library includes Italian Game and Scandinavian Defense examples.

## Run locally

With Node.js 22 or newer:

```sh
npm ci
npm run dev
```

Open [ChessBook](http://127.0.0.1:4173). Use the same address to reopen your local library. Repertoires are stored in IndexedDB in the current browser profile. Clearing the site's data removes them.

- **Explore** opens at the starting position. Play either side and save the current path. The star makes a sideline the main continuation and the line pencil edits a practice label. The sidebar pencil edits, moves, or deletes a repertoire. Download PGN exports the saved move tree with its variations.
- **Analysis** opens a separate board at the starting position with Stockfish, master games and clickable move history. Set up a custom position, or upload a PGN to load its main line. Download PGN includes the custom starting position when applicable.
- **Practice** displays the standard starting position. Choose a saved line, a random line or all lines. Whole-repertoire practice returns to each split. Hint marks the piece to move and Show move plays the answer.
- **Play** starts a separate game against Stockfish. Choose a color using its king and set the opponent's approximate Elo from 1320 to 3190. At checkmate, the winning king has a trophy and the losing king has a cross. Use New game to start over or Download PGN to keep your moves.
- **Board annotations** work in every mode. Right-click to mark a square or right-drag to draw an arrow. Knight paths bend in an L shape. Repeat a mark or arrow to remove it, or clear everything using the board toolbar.
- **Master games** uses a bundled sample of 11,584 Lichess broadcast games with both players rated 2200+, excluding events identified as blitz or bullet. The sample covers the first 20 plies. You can supply a Lichess API token in Settings to use the live Masters explorer instead. ChessBook holds the token in memory until reload.
- **Stockfish** runs a single-threaded WebAssembly worker locally. In Explore and Analysis, choose depth 17 or 18 and three, four or five variations. The panel shows the engine-reported version and the depth reached. Click a variation to play its first move.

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
