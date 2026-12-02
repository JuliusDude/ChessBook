import { Chess, type Color, type Square } from 'chess.js';
import { analyze, formatScore, masterMoves, type EngineLine } from './analysis.js';
import { createRepertoire, linesOf, mergeLine, nodePath, notation, orderedChildren, play, Practice, replay, ROOT, savedPrefix, sideName, toUci, type Repertoire } from './model.js';
import { openLibrary, readLibrary, writeRepertoire } from './storage.js';
import { countLabel, escapeHtml as esc, get, icon, iconButton, pieceUrl, type Icon } from './ui.js';

const board = get('board');
const panel = get('study-panel');
const dialog = get<HTMLDialogElement>('dialog');
const saveButton = get<HTMLButtonElement>('save');
const files = 'abcdefgh';
const pieceNames = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const number = new Intl.NumberFormat('en-US');

let db: IDBDatabase | undefined;
let library: Repertoire[] = [];
let rep: Repertoire;
let trail: string[] = [];
let cursor = 0;
let game = new Chess();
let selected: Square | undefined;
let hinted: string | undefined;
let flipped = false;
let mode: 'explore' | 'practice' = 'explore';
let session: Practice | undefined;
let practiceTimer = 0;
let feedback = '';
let wrong = false;
let saving = false;
let analysisDelay = 0;
let cancelEngine: (() => void) | undefined;
let generation = 0;
let lineCount = 3;
let lichessToken = '';
let toastTimer = 0;

function notify(message: string, error = false) {
  const toast = get('toast');
  toast.hidden = false;
  toast.classList.toggle('error', error);
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4200);
}

function discardDraft() {
  const length = savedPrefix(rep, trail).length - 1;
  if (length === trail.length) return true;
  if (!window.confirm('Discard your unsaved moves?')) return false;
  trail = trail.slice(0, length);
  cursor = Math.min(cursor, length);
  return true;
}

function activate(next: Repertoire, initialPly?: number) {
  clearTimeout(practiceTimer);
  session = undefined;
  mode = 'explore';
  flipped = false;
  rep = next;
  trail = linesOf(next)[0]?.path ?? [];
  cursor = Math.min(initialPly ?? 0, trail.length);
  refresh();
}

const activePath = () => session?.position ?? trail.slice(0, cursor);
const boardLocked = () => saving || (mode === 'practice' && !session?.userTurn);
const sideDot = (color: Color) => `<span aria-hidden="true" class="side-dot ${color === 'b' ? 'black' : ''}"></span>`;

function refresh() {
  selected = undefined;
  hinted = undefined;
  game = replay(activePath());
  render();
  updateAnalysis();
}

function render() {
  for (const view of ['explore', 'practice']) {
    const control = get(`${view}-mode`);
    if (view === mode) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
  }
  get('library-list').innerHTML = library.map(item => `<button class="repertoire ${item.id === rep.id ? 'active' : ''}" data-rep="${item.id}"
    ${item.id === rep.id ? 'aria-current="true"' : ''}><span class="rep-icon"><img src="${pieceUrl(item.color, 'n')}" alt=""></span>
    <span><span class="rep-name">${esc(item.name)}</span><span class="rep-meta">${sideName(item.color)} · ${countLabel(linesOf(item).length, 'line')}</span></span></button>`).join('');
  get('title').textContent = rep.name;
  get('context').innerHTML = `${icon('library')} Repertoire`;
  get('subtitle').innerHTML = `${sideDot(rep.color)} ${sideName(rep.color)} repertoire <span aria-hidden="true">·</span> ${countLabel(linesOf(rep).length, 'saved line')}`;
  saveButton.hidden = mode === 'practice';
  saveButton.disabled = saving || cursor === 0;
  const isSaved = cursor > 0 && savedPrefix(rep, trail.slice(0, cursor)).length === cursor + 1;
  saveButton.innerHTML = icon('save') + (saving ? ' Saving…' : isSaved ? ' Line saved' : ' Save line');
  saveButton.disabled ||= isSaved;
  renderBoard();
  renderControls();
  if (mode === 'explore') renderExplore();
  else renderPractice();
}

function renderBoard() {
  const focus = board.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.square : undefined;
  const whiteBottom = (rep.color === 'w') !== flipped;
  const moves = selected ? game.moves({ square: selected, verbose: true }) : [];
  const last = game.history({ verbose: true }).at(-1);
  const currentCheck = game.isCheck();
  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const file = files[whiteBottom ? column : 7 - column];
      const rank = whiteBottom ? 8 - row : row + 1;
      const square = `${file}${rank}` as Square;
      const piece = game.get(square);
      const target = moves.some(move => move.to === square);
      const classes = ['square', (row + column) % 2 ? 'dark' : '', square === selected ? 'selected' : '',
        square === hinted ? 'hinted' : '', last && [last.from, last.to].includes(square) ? 'last' : '',
        target ? 'target' : '', target && piece ? 'capture' : '',
        currentCheck && piece?.type === 'k' && piece.color === game.turn() ? 'check' : ''];
      const label = piece ? `${square}, ${sideName(piece.color)} ${pieceNames[piece.type]}` : square;
      squares.push(`<button type="button" class="${classes.filter(Boolean).join(' ')}" data-square="${square}" aria-label="${label}" tabindex="${square === (focus ?? selected ?? (whiteBottom ? 'e2' : 'e7')) ? '0' : '-1'}">
        ${column === 0 ? `<span class="coord rank">${rank}</span>` : ''}${row === 7 ? `<span class="coord file">${file}</span>` : ''}
        ${piece ? `<img src="${pieceUrl(piece.color, piece.type)}" alt="" draggable="${!boardLocked() && piece.color === game.turn()}">` : ''}</button>`);
    }
  }
  board.innerHTML = squares.join('');
  if (focus) board.querySelector<HTMLElement>(`[data-square="${focus}"]`)?.focus({ preventScroll: true });
}

function renderControls() {
  const status = session?.finished ? 'Session complete' : session?.waiting ? 'Line complete' :
    game.isCheckmate() ? 'Checkmate' : game.isStalemate() ? 'Stalemate' : `${sideName(game.turn())} to move`;
  get('position-status').innerHTML = sideDot(game.turn()) + status;
  get('board-actions').innerHTML = (mode === 'explore' ? [
    iconButton('first', 'Initial position', 'data-nav="first"', cursor === 0 || saving),
    iconButton('prev', 'Previous move', 'data-nav="prev"', cursor === 0 || saving),
    iconButton('next', 'Next move', 'data-nav="next"', cursor >= trail.length || saving),
    iconButton('last', 'End of line', 'data-nav="last"', cursor >= trail.length || saving),
    '<span class="divider"></span>'
  ].join('') : '') + iconButton('flip', 'Flip board', 'data-nav="flip"');
  get('board-note').textContent = mode === 'explore' ? 'Play either side to explore a continuation.' : session ? `You’re practicing as ${sideName(rep.color)}.` : 'Choose what to practice.';
}

function navigate(action: string) {
  if (action === 'flip') {
    flipped = !flipped;
    renderBoard();
    return;
  }
  if (mode !== 'explore' || saving) return;
  const next = { first: 0, prev: Math.max(cursor - 1, 0), next: Math.min(cursor + 1, trail.length), last: trail.length }[action];
  if (next === undefined || next === cursor) return;
  cursor = next;
  refresh();
}

function tryMove(from: Square, to: Square) {
  if (boardLocked()) return;
  const candidates = game.moves({ square: from, verbose: true }).filter(move => move.to === to);
  if (!candidates.length) return;
  if (candidates.length === 1) {
    acceptMove(toUci(candidates[0]));
    return;
  }
  dialog.innerHTML = `<h2 id="dialog-title">Promote pawn</h2><div class="promotion-options">${candidates.map(move =>
    `<button type="button" data-promote="${toUci(move)}" aria-label="${pieceNames[move.promotion!]}"><img src="${pieceUrl(game.turn(), move.promotion!)}" alt=""></button>`).join('')}</div>`;
  dialog.showModal();
}

function acceptMove(uci: string) {
  if (boardLocked()) return;
  let san: string;
  try { san = play(new Chess(game.fen()), uci).san; } catch { return; }
  if (session) {
    if (session.advance(uci)) {
      feedback = '';
      wrong = false;
      refresh();
      schedulePractice();
    } else {
      session.mistakes++;
      feedback = `${san} isn’t the move for this line. Try again.`;
      wrong = true;
      selected = undefined;
      renderBoard();
      renderPractice();
    }
    return;
  }
  if (trail[cursor] !== uci) {
    const saved = savedPrefix(rep, trail).length - 1;
    if (saved < trail.length && cursor < trail.length && !window.confirm('Replace the unsaved continuation?')) return;
    const played = [...trail.slice(0, cursor), uci];
    trail = played;
    const matched = savedPrefix(rep, played);
    let next = rep.nodes[matched.at(-1)!].main;
    if (matched.length === played.length + 1) {
      while (next) {
        trail.push(rep.nodes[next].uci);
        next = rep.nodes[next].main;
      }
    }
  }
  cursor++;
  refresh();
}

function cardHeader(symbol: Icon, title: string, detail = '') {
  return `<div class="card-head"><h2>${icon(symbol)}${title}</h2>${detail}</div>`;
}

function moveLabel(san: string, ply: number, first: boolean) {
  const prefix = ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${Math.floor(ply / 2) + 1}…` : '';
  return `${prefix ? `<small>${prefix}</small>` : ''}${esc(san)}`;
}

function treeHtml() {
  const prefix = savedPrefix(rep, trail);
  const current = prefix[cursor];
  const isDraft = prefix.length < trail.length + 1;
  const rows: string[] = [];

  function branch(start: string, level: number) {
    let node = rep.nodes[start];
    const parent = rep.nodes[node.parent!];
    const main = parent.main === start;
    const moves: string[] = [];
    const sideBranches: Array<{ id: string; level: number }> = [];
    while (node) {
      const path = nodePath(rep, node.id);
      const san = replay(path).history().at(-1)!;
      moves.push(`<button type="button" class="tree-move ${node.id === current ? 'current' : ''}" data-node="${node.id}">${moveLabel(san, path.length - 1, !moves.length)}</button>`);
      for (const child of orderedChildren(node).slice(1)) sideBranches.push({ id: child, level: level + 1 });
      if (!node.main) break;
      node = rep.nodes[node.main];
    }
    rows.push(`<div class="tree-row ${level ? 'branch' : ''}" style="--indent:${(level - 1) * 12}px"><div class="tree-text">${moves.join('')}
      ${node.label ? `<span class="tree-label">${esc(node.label)}</span>` : ''}</div>
      ${main ? '' : iconButton('star', 'Make main continuation', `data-main="${start}"`, saving)}
      ${iconButton('edit', 'Edit line label', `data-label="${node.id}"`, saving)}</div>`);
    for (const side of sideBranches.reverse()) branch(side.id, side.level);
  }

  for (const id of orderedChildren(rep.nodes[ROOT])) branch(id, id === rep.nodes[ROOT].main ? 0 : 1);
  if (isDraft) {
    const moveList = replay(trail).history();
    const draft = moveList.slice(prefix.length - 1).map((san, i) => {
      const ply = prefix.length - 1 + i;
      return `<button class="tree-move ${cursor === ply + 1 ? 'current' : ''}" data-ply="${ply + 1}">${moveLabel(san, ply, !i)}</button>`;
    }).join('');
    rows.push(`<div class="tree-row draft"><div class="tree-text">${draft}</div><span class="tag">Unsaved</span></div>`);
  }
  return rows.length ? `<div class="tree">${rows.join('')}</div>` :
    '<p class="card-message">Play a few moves, then choose Save line to start your repertoire.</p>';
}

function renderExplore() {
  const masterSource = lichessToken ? 'Lichess Masters' : 'Broadcast sample';
  panel.innerHTML = `
    <section class="card">${cardHeader('tree', 'Move tree', `<span class="tag">${countLabel(linesOf(rep).length, 'line')}</span>`)}
      ${treeHtml()}</section>
    <section class="card">${cardHeader('database', 'Master games', `<span class="tag">${masterSource}</span>`)}
      <div id="master-results"><p class="card-message">Looking up replies…</p></div></section>
    <section class="card">${cardHeader('engine', 'Stockfish', `<div class="engine-settings"><span class="tag" id="depth">Analyzing</span>
      <select id="line-count" aria-label="Stockfish line count">${[3, 4, 5].map(count => `<option value="${count}" ${count === lineCount ? 'selected' : ''}>${count} lines</option>`).join('')}</select></div>`)}
      <div id="engine-results"><p class="card-message">Calculating engine lines…</p></div></section>`;
}

function updateAnalysis(engineOnly = false) {
  clearTimeout(analysisDelay);
  cancelEngine?.();
  cancelEngine = undefined;
  const request = ++generation;
  if (mode !== 'explore') {
    masterRequest?.abort();
    return;
  }
  const fen = game.fen();
  const path = activePath();
  get('depth').textContent = 'Analyzing';
  get('engine-results').innerHTML = '<p class="card-message">Calculating engine lines…</p>';
  analysisDelay = window.setTimeout(() => {
    cancelEngine = analyze(fen, lineCount, (lines, done) => {
      if (request === generation) renderEngine(lines, done);
    }, () => {
      if (request !== generation) return;
      get('depth').textContent = 'Unavailable';
      get('engine-results').innerHTML = '<div class="card-message">Stockfish could not start or finish the search.<br><button class="secondary" data-retry="engine">Retry</button></div>';
    });
  }, 150);
  if (!engineOnly || !get('master-results').dataset.ready) loadMasters(fen, path);
}

let masterGeneration = 0;
let masterRequest: AbortController | undefined;
const masterCache = new Map<string, Awaited<ReturnType<typeof masterMoves>>>();
async function loadMasters(fen: string, path: string[]) {
  const request = ++masterGeneration;
  masterRequest?.abort();
  const controller = new AbortController();
  masterRequest = controller;
  const element = get('master-results');
  const key = fen.split(' ').slice(0, 4).join(' ');
  try {
    let result = masterCache.get(key);
    if (!result) {
      result = await masterMoves(fen, path, lichessToken, controller.signal);
      if (controller.signal.aborted || request !== masterGeneration || mode !== 'explore') return;
      masterCache.set(key, result);
    }
    if (!result.moves.length) {
      element.innerHTML = '<p class="card-message">No master replies for this position in the selected source.</p>';
    } else {
      const rows = result.moves.map(([uci, count]) => {
        const share = count / result.total * 100;
        const san = play(new Chess(fen), uci).san;
        return `<tr><td><button class="move-link" data-uci="${esc(uci)}" aria-label="Play ${esc(san)}">${esc(san)}</button></td><td>${number.format(count)}</td>
          <td><div class="share"><span class="bar" aria-hidden="true"><span style="width:${share}%"></span></span>${share.toFixed(1)}%</div></td></tr>`;
      }).join('');
      element.innerHTML = `<table class="master-table"><thead><tr><th>Move</th><th>Games</th><th>Share</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="card-note"><span>${number.format(result.total)} games at this position</span></div>`;
    }
    element.dataset.ready = 'true';
  } catch (error) {
    if (controller.signal.aborted || request !== masterGeneration || mode !== 'explore') return;
    const message = error instanceof Error ? error.message : 'Master games are unavailable.';
    element.innerHTML = `<div class="card-message">${esc(message)}<br><button class="secondary" data-retry="master">Retry</button></div>`;
  }
}

function renderEngine(lines: EngineLine[], done: boolean) {
  get('depth').textContent = lines.length ? `Depth ${lines[0].depth}` : 'Complete';
  get('engine-results').innerHTML = lines.length ? `<div class="engine-lines">${lines.map(line =>
    `<button class="engine-row" data-uci="${esc(line.uci)}" title="${esc(line.san)}"><span class="score ${line.score < 0 ? 'negative' : ''}" aria-label="Evaluation for White ${formatScore(line)}">${formatScore(line)}</span><span class="pv">${esc(line.san)}</span></button>`).join('')}</div>
    <div class="card-note">Evaluation from White’s side${done ? '' : ' · Analyzing…'}</div>` :
    '<p class="card-message">There are no legal moves from this position.</p>';
}

function schedulePractice() {
  clearTimeout(practiceTimer);
  const playing = session;
  if (!playing || playing.finished) return;
  if (playing.waiting) {
    practiceTimer = window.setTimeout(() => {
      if (session !== playing) return;
      playing.next();
      wrong = false;
      feedback = 'Resumed at the split for the next line.';
      refresh();
      schedulePractice();
    }, 780);
  } else if (!playing.userTurn) {
    practiceTimer = window.setTimeout(() => {
      if (session !== playing) return;
      playing.advance(playing.expected!);
      refresh();
      schedulePractice();
    }, 350);
  }
}

function renderPractice() {
  let body: string;
  const current = session;
  if (!current) {
    const lines = linesOf(rep);
    body = lines.length ? `<p>Play as ${sideName(rep.color)}. ChessBook plays the saved replies.</p>
      <button class="primary" data-practice="all">${icon('practice')} Practice all lines</button>
      <h3>Choose a line</h3>${lines.map((line, i) => `<button class="line-choice" data-practice="${line.id}"><strong>${esc(line.label || `Line ${i + 1}`)}${i === 0 ? ' · Main line' : ''}</strong><span>${esc(notation(line.path))}</span></button>`).join('')}`
      : '<p>Save a line in Explore to start practicing.</p><button class="secondary" data-practice="explore">Back to Explore</button>';
  } else {
    body = `<p role="status">${current.complete} of ${countLabel(current.lines.length, 'line')} completed</p>
      <div class="progress" role="progressbar" aria-label="Lines completed" aria-valuemin="0" aria-valuemax="${current.lines.length}" aria-valuenow="${current.complete}">
      <span style="width:${100 * current.complete / current.lines.length}%"></span></div>`;
    if (current.finished) {
      body += `<h3>Practice complete</h3><p>${current.mistakes} ${current.mistakes === 1 ? 'retry' : 'retries'} · ${countLabel(current.reveals, 'reveal')}</p>
        <div class="practice-actions"><button class="primary" data-practice="choose">Choose another line</button><button class="secondary" data-practice="explore">Back to Explore</button></div>`;
    } else {
      const status = current.waiting ? 'Preparing the next branch…' : current.userTurn ? 'Your move.' : 'Playing the saved reply…';
      body += `<h3>${esc(current.line.label || `Line ${current.index + 1}`)}</h3>
        <p class="${wrong ? 'wrong' : ''}" role="status">${esc(feedback || status)}</p>
        <div class="practice-actions"><button class="secondary" data-practice="hint" ${current.userTurn ? '' : 'disabled'}>${icon('hint')} Hint</button>
        <button class="secondary" data-practice="reveal" ${current.userTurn ? '' : 'disabled'}>${icon('eye')} Show move</button></div>
        <button class="quiet" data-practice="explore">Back to Explore</button>`;
    }
  }
  panel.innerHTML = `<section class="card">${cardHeader('practice', 'Practice') }<div class="practice-body">${body}</div></section>`;
}

function changeMode(next: typeof mode) {
  if (saving || (mode === 'explore' && next === 'practice' && !discardDraft())) return;
  if (mode === next && next === 'explore') return;
  clearTimeout(practiceTimer);
  session = undefined;
  mode = next;
  refresh();
}

async function persist(fallback: Repertoire, edit: (value: Repertoire) => void, useNew = false) {
  if (!db || saving) return;
  saving = true;
  saveButton.disabled = true;
  try {
    const updated = await writeRepertoire(db, fallback, edit);
    library = [...library.filter(item => item.id !== updated.id), updated];
    library.sort((a, b) => a.name.localeCompare(b.name));
    if (useNew) activate(updated);
    else rep = updated;
    notify(useNew ? 'Repertoire created.' : 'Saved to your library.');
  } catch {
    notify('Could not save. Your changes are available to retry.', true);
  } finally {
    saving = false;
    render();
    updateAnalysis();
  }
}

function openDialog(kind: 'new' | 'settings' | 'label', id = '') {
  const headings = { new: 'New repertoire', settings: 'Settings', label: 'Line label' };
  const body = kind === 'new' ? `<label>Repertoire name<input name="name" required maxlength="70" placeholder="e.g. French Defense" autofocus></label>
    <label>Side to practice<select name="color"><option value="w">White</option><option value="b">Black</option></select></label>` :
    kind === 'label' ? `<label>Label<input name="name" maxlength="60" value="${esc(rep.nodes[id].label ?? '')}" autofocus></label>` :
    `<p>Repertoires are stored in this browser profile. Clearing site data removes them.</p>
    <p>The bundled master sample comes from the July and October 2026 <a href="https://database.lichess.org/#broadcasts" target="_blank" rel="noopener noreferrer">Lichess broadcasts</a>. To use the live Masters database, paste a <a href="https://lichess.org/account/oauth/token/create" target="_blank" rel="noopener noreferrer">Lichess API token</a>. ChessBook keeps it in memory until reload.</p>
    <label>Lichess API token <input type="password" name="token" autocomplete="off" value="${esc(lichessToken)}" placeholder="Optional"></label>
    <p><a href="./credits.txt" target="_blank" rel="noopener">Sources and licenses</a></p>`;
  dialog.innerHTML = `<h2 id="dialog-title">${headings[kind]}</h2><form data-dialog="${kind}" data-id="${id}">${body}
    <div class="dialog-actions"><button class="secondary" type="button" data-close>Cancel</button>
    <button class="primary" type="submit">${kind === 'new' ? 'Create repertoire' : 'Save'}</button></div></form>`;
  dialog.showModal();
}

function squareClick(square: Square) {
  if (boardLocked()) return;
  if (selected && selected !== square && game.moves({ square: selected, verbose: true }).some(move => move.to === square)) {
    tryMove(selected, square);
    return;
  }
  selected = selected !== square && game.get(square)?.color === game.turn() ? square : undefined;
  renderBoard();
}

document.addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!button || button.disabled || !rep) return;
  const data = button.dataset;
  if (button.id === 'add-small' || button.id === 'add-repertoire') openDialog('new');
  else if (button.id === 'settings') openDialog('settings');
  else if (button.id === 'explore-mode') changeMode('explore');
  else if (button.id === 'practice-mode' && mode !== 'practice') changeMode('practice');
  else if (button.id === 'save') {
    const path = activePath();
    void persist(rep, value => { mergeLine(value, path); });
  } else if (data.rep && data.rep !== rep.id && !saving && discardDraft()) {
    activate(library.find(item => item.id === data.rep)!);
  } else if (data.square) squareClick(data.square as Square);
  else if (data.nav) navigate(data.nav);
  else if (data.uci) acceptMove(data.uci);
  else if (data.close !== undefined) dialog.close();
  else if (data.promote) { dialog.close(); acceptMove(data.promote); }
  else if (data.ply && !saving) { cursor = Number(data.ply); refresh(); }
  else if (data.node && !saving) {
    const path = nodePath(rep, data.node);
    if (!path.every((move, i) => trail[i] === move)) {
      if (!discardDraft()) return;
      trail = [...path];
      let child = rep.nodes[data.node].main;
      while (child) { trail.push(rep.nodes[child].uci); child = rep.nodes[child].main; }
    }
    cursor = path.length;
    refresh();
  } else if (data.main) {
    const id = data.main;
    void persist(rep, value => { value.nodes[value.nodes[id].parent!].main = id; });
  } else if (data.label) openDialog('label', data.label);
  else if (data.retry === 'engine') updateAnalysis(true);
  else if (data.retry === 'master') {
    get('master-results').innerHTML = '<p class="card-message">Looking up replies…</p>';
    void loadMasters(game.fen(), activePath());
  } else if (data.practice === 'explore') changeMode('explore');
  else if (data.practice === 'choose') changeMode('practice');
  else if (data.practice === 'hint' && session?.expected) {
    hinted = session.expected.slice(0, 2);
    feedback = 'Move the highlighted piece.';
    wrong = false;
    renderBoard();
    renderPractice();
  } else if (data.practice === 'reveal' && session?.expected) {
    session.reveals++;
    acceptMove(session.expected);
  } else if (data.practice && !session) {
    const lines = linesOf(rep).filter(line => data.practice === 'all' || line.id === data.practice);
    if (!lines.length) return;
    session = new Practice(rep.color, lines);
    feedback = '';
    wrong = false;
    refresh();
    schedulePractice();
  }
});

get('dialog').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const fields = new FormData(form);
  const name = String(fields.get('name') ?? '').trim();
  if (form.dataset.dialog === 'new') {
    if (!name) { notify('Enter a repertoire name.', true); return; }
    dialog.close();
    if (discardDraft()) void persist(createRepertoire(name, fields.get('color') === 'b' ? 'b' : 'w'), () => {}, true);
  } else if (form.dataset.dialog === 'label') {
    const id = form.dataset.id!;
    dialog.close();
    void persist(rep, value => { value.nodes[id].label = name; });
  } else {
    dialog.close();
    lichessToken = String(fields.get('token') ?? '').trim();
    masterCache.clear();
    refresh();
  }
});

panel.addEventListener('change', event => {
  const select = event.target as HTMLSelectElement;
  if (select.id !== 'line-count') return;
  lineCount = Number(select.value);
  updateAnalysis(true);
});

board.addEventListener('dragstart', event => {
  const square = (event.target as HTMLElement).closest<HTMLElement>('[data-square]')?.dataset.square;
  if (!square || boardLocked() || game.get(square as Square)?.color !== game.turn()) {
    event.preventDefault();
    return;
  }
  event.dataTransfer?.setData('text/x-chessbook-square', square);
});
board.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('text/x-chessbook-square')) event.preventDefault(); });
board.addEventListener('drop', event => {
  event.preventDefault();
  const from = event.dataTransfer?.getData('text/x-chessbook-square');
  const to = (event.target as HTMLElement).closest<HTMLElement>('[data-square]')?.dataset.square;
  if (from && to) tryMove(from as Square, to as Square);
});

board.addEventListener('keydown', event => {
  const square = (event.target as HTMLElement).closest<HTMLElement>('[data-square]');
  const offset = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!square || offset === undefined) return;
  event.preventDefault();
  const index = Array.from(board.children).indexOf(square);
  const candidate = board.children[index + offset] as HTMLElement | undefined;
  if (!candidate || (Math.abs(offset) === 1 && Math.floor(index / 8) !== Math.floor((index + offset) / 8))) return;
  square.tabIndex = -1;
  candidate.tabIndex = 0;
  candidate.focus();
});

window.addEventListener('beforeunload', event => {
  if (rep && savedPrefix(rep, trail).length < trail.length + 1) event.preventDefault();
});

get('explore-mode').innerHTML = icon('explore') + ' Explore';
get('practice-mode').innerHTML = icon('practice') + ' Practice';
get('add-small').innerHTML = icon('plus');
get('add-repertoire').innerHTML = icon('plus') + ' New repertoire';
get('settings').innerHTML = icon('settings') + ' Settings';
saveButton.innerHTML = icon('save') + ' Save line';
saveButton.disabled = true;

try {
  db = await openLibrary();
  library = await readLibrary(db);
  library.sort((a, b) => a.name.localeCompare(b.name));
  const initial = library.find(item => item.id === 'italian') ?? library[0];
  activate(initial, initial.id === 'italian' ? 5 : 0);
} catch {
  get('subtitle').textContent = 'ChessBook could not open your local library. Enable site storage and reload.';
}
