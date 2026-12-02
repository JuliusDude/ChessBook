# Chess repertoire builder

**Product requirements · Version 1 · Draft for review**

## Purpose

A chess player studying the Italian Game as White or the Scandinavian Defense as Black should be able to build an opening repertoire by playing moves on a board, then recall those moves against the replies they saved. The same board supports two distinct activities. Explore helps the player decide what to keep. Practice tests whether they remember it.

The first release targets one player at a desktop computer. A desktop browser and browser-local storage are proposed delivery choices. Cross-platform support, accounts and synchronization are future considerations. The release covers opening study from the standard starting position. Playing live opponents and playing full games against Stockfish fall outside this release.

## Core experience

1. Create a named repertoire and choose White or Black as the side to train. Open an existing repertoire to continue studying.
2. In Explore, play both sides. Inspect master-game frequencies and Stockfish continuations for the current position.
3. Select **Save line** to keep the path from the starting position to the board. Return to an earlier move, explore another reply and save it as a variation.
4. In Practice, select a specific line or the entire repertoire. Play the chosen side while the trainer supplies the opponent’s saved moves.
5. When training the entire repertoire, complete the main line first. Resume at the nearest split with an unfinished variation until every saved branch has been covered.

## Desktop layout and controls

Keep the board on the left and the study panel on the right. Use the supplied teal-and-white reference for square colors and piece contrast. Use the standard legal setup, including White’s queen on d1 and king on e1. Orient the player’s repertoire side at the bottom and label the ranks and files accordingly. Support click-to-move and drag-and-drop. Use an outline or marker in addition to color for the selected square and hint.

In Explore, show the repertoire name, side, move tree, master moves, engine lines and Save line action. Selecting a move in the tree restores its position. Keep the board usable when lists grow by scrolling the panel. In Practice, replace the analysis panel with the selected line or session name, line progress, turn indicator, hint and reveal controls. Hide the move tree, engine suggestions and future notation during recall.

## Functional requirements and acceptance criteria

| ID | Requirement | Acceptance example |
| --- | --- | --- |
| R1 | Create, list and reopen named repertoires. Persist each repertoire’s side and saved tree on this browser profile. | A White Italian and a Black Scandinavian reopen independently after a reload. |
| R2 | Accept legal moves for the side to move, including castling, en passant and a choice of promotion piece. Show move numbers and standard algebraic notation. | An illegal move leaves the board and tree intact. A promotion records the piece the player chose. |
| R3 | Keep exploratory moves provisional until Save line. Save shared prefixes once and append only new branches. Identify unsaved work when navigating away would discard it. | Saving the same sequence twice leaves one line. Saving a new reply preserves the existing continuation. A failed write leaves the draft available for retry. |
| R4 | Distinguish the main continuation at every split. Proposed default: the first saved child is main until the player promotes a sibling. Retain save order among other siblings. | Promoting a sideline changes the displayed main line and its order in the next practice session. |
| R5 | Rank up to three moves by frequency in master games for the displayed position. Show notation, game count and share of games with a recorded next move. Use the total across all replies as the denominator. | Given reply counts of 40, 30, 20 and 10, show 40%, 30% and 20%. Show fewer rows when fewer replies exist. Distinguish zero coverage from a failed lookup. |
| R6 | Show three to five ranked Stockfish continuations, limited by legal moves and engine output. Proposed default: three, with a control up to five. Show evaluation from White’s perspective and moves in readable notation. | Changing positions discards old results. A forced reply produces one line. A mate score is distinguishable from a pawn evaluation. |
| R7 | Allow selection of any saved root-to-leaf line for practice. Show enough notation at selection time to distinguish siblings. Start at the initial board and alternate opponent playback with trainee input. | Selecting the Qd6 Scandinavian line makes Qd6 the expected reply at its split, even if Qa5 is the repertoire’s main move. |
| R8 | Visit all leaves depth-first, main child first, in whole-repertoire practice. Between leaves, restore the board immediately before the next branch move. | A split on the trainee’s turn waits for input. A split on the opponent’s turn plays the stored reply automatically. A nested sideline runs before returning to a shallower split. |
| R9 | On a wrong move, keep the position and allow another attempt. Hint marks the expected piece’s source square. Show move reveals and plays the expected move. | A legal sibling move in a selected-line drill gives retry feedback. A hint keeps the turn pending. Revealing the last move completes the line. |
| R10 | Show completed lines out of total and a clear end state. Offer an exit to Explore. Disable practice for an empty repertoire and explain how to save the first line. | A three-leaf session finishes at 3 of 3. Training leaves saved moves and main-line choices intact. |

## What counts as a line

For v1, a practice line ends at a leaf of the saved move tree. Extending a leaf makes the longer sequence the practice line. Each child represents one legal move from its parent. Two move orders that transpose to the same position remain distinct training paths because the player may want to rehearse both sequences.

When the trainee owns a split, multiple moves could be correct chess. Identify the intended branch using its line label or ordinal during practice, without displaying its next move. As a proposed convenience, allow an optional descriptive line name for this cue. For an unnamed line, show its number and make Hint available.

## Worked release scenario

Save these lines in order for a Black Scandinavian repertoire.

| Line | Saved sequence |
| --- | --- |
| A | 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.d4 Nf6 |
| B | 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.Nf3 c6 |
| C | 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qd6 |

Practice all lines starts with A. To begin B, restore the position after 3...Qa5, play White’s 4.Nf3 and wait for Black. To begin C, restore the position after 3.Nc3 and wait for Black’s queen move. Selecting C alone starts from move one and finishes after 3...Qd6.

## Availability and release criteria

Local saves and practice must work independently of analysis availability once the app is loaded. A master-data outage shows a retry action. An engine startup failure leaves the board playable. Explain that saved repertoires belong to the current browser profile and clearing site data removes them.

Release when R1–R10 pass on the selected desktop browsers, the worked scenario passes for both practice modes, and the player can save and reopen a repertoire with either analysis source unavailable. Validate usability by asking a player to save a sideline and train it without assistance. Confirm that they can tell a provisional move from a saved one and recognize where the trainer resumed.
