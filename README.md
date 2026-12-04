# ChessBook

ChessBook is a desktop browser app for building and practicing chess opening repertoires. The library includes Italian Game and Scandinavian Defense examples.

## Windows desktop app

Open `ChessBook.exe` in the versioned `release/windows/<version>/ChessBook-win32-x64` folder. Keep the files in that folder together. Stockfish, saved repertoires and the bundled master explorer work offline. The live Lichess Masters explorer uses the internet when a token is configured. The desktop app keeps its library in its own profile.

To build on Windows with Node.js 22.12 or newer:

```sh
npm ci
npm run package:windows
```

Use `npm run desktop` to run the desktop app from source.

## Browser development

With Node.js 22 or newer:

```sh
npm ci
npm run dev
```

Open [ChessBook](http://127.0.0.1:4173). Use the same address to reopen your local library. Repertoires are stored in IndexedDB in the current browser profile. Clearing the site's data removes them.

- **Explore** opens at the starting position. Play either side and save the current path. The star makes a sideline the main continuation and the line pencil edits a practice label. The sidebar pencil edits, moves, or deletes a repertoire. Download PGN exports the saved move tree with its variations.
- **Analysis** opens a separate board at the starting position with Stockfish, master games and clickable move history. Set up a custom position, or upload a PGN to load its main line. Download PGN includes the custom starting position when applicable.
- **Practice** displays the standard starting position. Choose a saved line, a random line or all lines. Whole-repertoire practice returns to each split. Hint marks the piece to move and Show move plays the answer.
- **Play** starts a separate game against Stockfish. Choose a color using its king and set the opponent's approximate Elo from 1320 to 3190. Focus mode hides the side panels during a game. Press Escape or select Exit focus to restore them. At checkmate, the winning king has a trophy and the losing king has a cross.
- **Board annotations** work in every mode. Right-click to mark a square or right-drag to draw an arrow. Knight paths bend in an L shape. Repeat a mark or arrow to remove it, or clear everything using the board toolbar.
- **Move navigation** uses Left and Right. In Play, past positions are read-only. Return to the latest position to continue the game. Use Shift+Left or Shift+Right to move keyboard focus through the squares in board order.
- **Master games** shows each reply's popularity and a bar for White wins, draws and Black wins. The bundled sample contains 15,000 Lichess broadcast games with both players rated 2200+, excluding events identified as blitz or bullet. It covers the first 15 full moves per game. You can supply a Lichess API token in Settings to use the live Masters explorer. ChessBook holds the token in memory until reload.
- **Stockfish** runs a single-threaded WebAssembly worker locally. In Explore and Analysis, choose depth 17 or 18 and three, four or five variations. The panel shows the engine-reported version and the depth reached. Click a variation to play its first move.

## Build and verify

```sh
npm test
npm start
```

The static build is in `dist/`. The app needs an HTTP origin, which the local server provides.

To rebuild the bundled master index, download the three archives listed in [credits.txt](public/credits.txt) and run:

```sh
npm run index:masters -- <july-archive.pgn.zst> <october-archive.pgn.zst> <november-archive.pgn.zst>
```
