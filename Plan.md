# Chess repertoire builder implementation plan

Use [the PRD](./PRD.md) as the acceptance contract. Build a desktop browser app in vertical slices. The first usable milestone is a player creating a repertoire by moving pieces, saving two branches and reopening both after a reload.

## Proposed implementation

Use TypeScript for the board interactions, training state and external-data adapters. Select a maintained chess rules library for move validation and notation, and a board component with click and drag input. Keep the rules library authoritative. The board renders the current position and emits move attempts. Store repertoires in IndexedDB. Run a browser-compatible Stockfish build in a worker so thinking does not block input. These are proposed choices pending the feasibility checks below.

| Record or state | Fields and ownership |
| --- | --- |
| Repertoire | Stable ID, name, trainee color, root node, schema version and revision. Persist together with its tree in one transaction. |
| Move node | Stable ID, parent, move in coordinate notation including promotion, ordered children, main child ID and optional line label. Derive display notation by replaying the path. |
| Explore draft | Saved anchor node and a provisional move list. Moving backward updates the active path. Save merges by parent and move identity. |
| Position analysis | Position key, request generation and per-source loading, ready, empty or error state. Keep master frequencies and engine variations independent. |
| Practice session | Snapshot of the saved tree, ordered target leaves, active leaf, current ply and completed count. Session state is separate from repertoire edits. |

## 1. Resolve integration dependencies

- Verify a master-games source permits the intended use and supports position lookup, move counts and a reliable denominator. Check access requirements, browser access, rate limits and behavior for positions with few or no games. Record a sample where the top three account for less than 100%.
- Evaluate a browser Stockfish build with multiple principal variations. Confirm worker startup, asset size, applicable distribution and attribution obligations, stop behavior and acceptable board responsiveness on a representative desktop. Verify signed scores and mate scores using known positions.
- Verify board and piece asset permissions, orientation, coordinates, promotion input and keyboard-accessible controls. Pick initial desktop browser targets and record versions for release testing.
- **Exit check:** Demonstrate one master lookup and one position analyzed at three and five requested lines. If direct access to master data needs a secret, evaluate a minimal server adapter before committing to deployment. Never ship a provider secret to the browser.

## 2. Build Explore and durable saves · R1–R4

- Implement library view, repertoire creation, board orientation and a move cursor. Drive the board and move tree from the same legal move history. Provide previous-move navigation and direct selection of a saved node.
- Implement Save line as an atomic merge. Read the latest stored revision, reuse existing child nodes along the path and append missing moves. Preserve main-child choices. On a write conflict, merge against the latest tree or retain the draft and prompt for retry. Show saved status only after the transaction commits.
- Render ordered branches with the main line first. Add controls to promote a variation and optionally label a training line. Prompt before discarding provisional moves. Handle storage errors with an actionable message and keep the provisional path.
- **Exit check:** Create both repertoire colors, save the PRD’s three Scandinavian lines, reload and promote a sibling. Check duplicate saves, extending a leaf, two tabs saving different siblings and a simulated storage failure.

## 3. Add master-game exploration · R5

- Trigger lookups from the displayed position, including provisional positions. Cache by provider, dataset and position identity. Keep side to move, castling rights and relevant en passant rights in the key.
- Normalize legal moves to board notation, sort by count, calculate percentages from the verified total and return at most three. Render counts and percentages with a master-games label.
- Cancel obsolete requests or ignore their results by generation. Handle throttling, retry and missing coverage without interrupting navigation.
- **Exit check:** Verify the PRD percentage example, a two-reply position, zero games, a failed request and a delayed response after the player changes position.

## 4. Add Stockfish analysis · R6

- Isolate engine initialization, options, position setup, search and shutdown behind a worker adapter. Support three to five requested variations. Use a bounded search budget chosen during desktop testing.
- On navigation, stop the previous search and synchronize the worker before publishing new results. Track each principal variation by rank and depth. Replay each continuation from its analyzed position for legal display notation.
- Normalize scores to White’s perspective, display forced mate explicitly and handle terminal positions. Stop analysis when entering Practice.
- **Exit check:** Evaluate positions with White and Black to move, a forced reply, mate and rapid back-and-forth navigation. Verify that changing the line count or leaving Explore cannot publish an obsolete result.

## 5. Implement practice traversal · R7–R10

1. Snapshot the repertoire at session start. For a selected line, resolve one path. For the whole tree, enumerate leaves in depth-first order, visiting the main child before its siblings.
2. Start at the root. Apply the next stored move automatically on the opponent’s turn. On the trainee’s turn, compare a legal input with the next move on the target path.
3. Leave the cursor in place on a mismatch. Hint highlights the source square. Show move applies the expected move through the same transition used for a correct answer. Clear the hint when advancing.
4. At a leaf, increment completion once. To continue, compare the completed and next paths by node ID, find their deepest common ancestor and restore its position. Resume from its next move on the new path.
5. End at the final leaf and show completion. Cancel pending opponent playback on exit or restart. Check the active session ID before applying any delayed event.

**Exit check:** Run A → B → C from the PRD and verify the exact two resume positions, side to move and progress counter. Repeat with a White repertoire, a single leaf, a line ending on an opponent move, an empty repertoire and exit during opponent playback. Cover wrong-but-legal siblings and promotion-piece matching.

## 6. Verify and release

| Verification | Evidence required |
| --- | --- |
| Rules and persistence | Automated checks for legal replay, deduplication, extension, sibling order, promotion and failed save recovery. Reopen the saved repertoire after a page reload. |
| Trainer | Deterministic traversal tests for nested splits on either color, exact expected moves, reveal at a leaf and single completion per leaf. |
| Integrations | Repeatable fixture checks for ranking, score signs and stale results, plus live smoke checks against the chosen provider and engine build. |
| Desktop workflow | Complete create → explore → save → reopen → practice on each target browser. Inspect the teal board in both orientations and verify long notation stays readable. |
| Degraded operation | Disable the master source and fail engine initialization separately. Verify saving and training still work and the panel identifies the affected source. |
| Usability | Observe a player create a sideline, choose it for practice, use Hint and explain the rewind after finishing a branch. Record any step that needs prompting. |

The trainer can be developed against saved fixtures as soon as the move-tree schema is stable. Release depends on all six stages, including real master data and real Stockfish output. Cross-device synchronization and mobile layouts can be planned after the desktop workflow is validated.
