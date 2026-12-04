import { Chess, DEFAULT_POSITION } from 'chess.js';
import { analyze, computerElo, computerMove, formatScore, masterMoves } from './analysis.js';
import { renderAnnotations } from './annotations.js';
import { createRepertoire, linesOf, mergeLine, nodePath, notation, orderedChildren, play, Practice, replay, ROOT, savedPrefix, sideName, summarizeMaterial, toUci } from './model.js';
import { analysisPgn, importPgn, repertoirePgn } from './pgn.js';
import { castling, PositionSetup, validatePosition } from './position.js';
import { deleteRepertoire, openLibrary, readLibrary, writeRepertoire } from './storage.js';
import { countLabel, escapeHtml as esc, get, icon, iconButton, pieceUrl } from './ui.js';
const board = get('board');
const panel = get('study-panel');
const dialog = get('dialog');
const saveButton = get('save');
const downloadButton = get('download-pgn');
const files = 'abcdefgh';
const pieceNames = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const number = new Intl.NumberFormat('en-US');
let db;
let libraryState = 'loading';
let libraryLoading = false;
let library = [];
let rep;
const emptyRepertoire = createRepertoire('Explore', 'w', 'unsaved');
let trail = [];
let cursor = 0;
const analysis = { trail: [], cursor: 0, start: String(DEFAULT_POSITION) };
let setup;
let setupTool = 'move';
let setupError = '';
let game = new Chess();
let selected;
let hinted;
let flipped = false;
let playFlipped = false;
let focusMode = false;
const views = ['explore', 'analysis', 'practice', 'play'];
let mode = 'explore';
let renderedMode = mode;
let renderedPath = [];
let session;
let practiceReview = null;
let practiceTimer = 0;
let feedback = '';
let wrong = false;
let saving = false;
let analysisDelay = 0;
let cancelEngine;
let generation = 0;
let lineCount = 3;
let showEngineLines = true;
let evalLine;
let targetDepth = 17;
let engineName = 'Stockfish';
let match;
let opponentElo = computerElo.initial;
let computerProblem = false;
let cancelOpponent;
let lichessToken = '';
let toastTimer = 0;
const marks = new Set();
const arrows = new Map();
let markDrag;
function notify(message, error = false) {
    const toast = get('toast');
    toast.hidden = false;
    toast.classList.toggle('error', error);
    toast.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4200);
}
function discardDraft() {
    const length = savedPrefix(rep, trail).length - 1;
    if (length === trail.length)
        return true;
    if (!window.confirm('Discard your unsaved moves?'))
        return false;
    trail = trail.slice(0, length);
    cursor = Math.min(cursor, length);
    return true;
}
function activate(next, initialPly = 0, nextMode = 'explore') {
    clearTimeout(practiceTimer);
    cancelComputerTurn();
    session = undefined;
    practiceReview = null;
    setup = undefined;
    clearAnnotations();
    mode = nextMode;
    flipped = false;
    rep = next;
    get(`folder-${rep.color}`).open = true;
    trail = linesOf(next)[0]?.path ?? [];
    cursor = Math.min(initialPly, trail.length);
    refresh(false);
}
const activePath = () => {
    if (mode === 'practice')
        return session?.position.slice(0, practiceReview ?? session.ply) ?? [];
    if (mode === 'analysis')
        return analysis.trail.slice(0, analysis.cursor);
    if (mode === 'play')
        return match?.path.slice(0, match.review ?? match.path.length) ?? [];
    return trail.slice(0, cursor);
};
const playerTurn = () => match?.color === game.turn() && !game.isGameOver();
const boardLocked = () => saving || (mode === 'practice' && (practiceReview !== null || !session?.userTurn)) ||
    (mode === 'play' && (match?.review !== null || !playerTurn()));
const practiceLobby = () => mode === 'practice' && !session;
const studyMode = () => mode === 'explore' || mode === 'analysis';
const analysisStart = () => mode === 'analysis' ? analysis.start : DEFAULT_POSITION;
const whiteAtBottom = () => mode === 'play' ? ((match?.color ?? 'w') === 'w') !== playFlipped :
    (mode === 'analysis' || rep.color === 'w') !== flipped;
const sideDot = (color) => `<span aria-hidden="true" class="side-dot ${color === 'b' ? 'black' : ''}"></span>`;
function moveNavigation() {
    if (setup || saving)
        return;
    if (mode === 'explore')
        return [cursor, trail.length];
    if (mode === 'analysis')
        return [analysis.cursor, analysis.trail.length];
    if (mode === 'play' && match)
        return [match.review ?? match.path.length, match.path.length];
    if (mode === 'practice' && session)
        return [practiceReview ?? session.ply, session.ply];
}
function refresh(animate = true) {
    selected = undefined;
    hinted = undefined;
    const path = activePath();
    const forward = animate && renderedMode === mode && path.length === renderedPath.length + 1
        && renderedPath.every((uci, i) => uci === path[i]);
    if (renderedMode !== mode || renderedPath.length !== path.length || renderedPath.some((uci, i) => uci !== path[i]))
        clearAnnotations();
    game = replay(path, analysisStart());
    renderedMode = mode;
    renderedPath = path.slice();
    render();
    if (forward)
        animateMove(game.history({ verbose: true }).at(-1));
    updateAnalysis();
}
function renderLibrary() {
    const status = get('library-status');
    status.hidden = libraryState === 'ready';
    status.innerHTML = libraryState === 'loading' ? '<p>Opening your repertoires…</p>' :
        libraryState === 'unavailable' ? `<p>Your saved library is unavailable. Close any older ChessBook windows and retry.</p>
      <button type="button" class="secondary" id="retry-library">Retry library</button>` : '';
    get('add-small').disabled = !db;
    get('add-repertoire').disabled = !db;
    for (const color of ['w', 'b']) {
        const repertoires = library.filter(item => item.color === color);
        get(`folder-label-${color}`).innerHTML = `${icon('chevron')}${icon('folder')} <span>${sideName(color)}</span><small>${repertoires.length}</small>`;
        get(`folder-items-${color}`).innerHTML = repertoires.map(item => `<div class="repertoire-row"><button class="repertoire ${item.id === rep.id ? 'active' : ''}" data-rep="${item.id}"
      ${item.id === rep.id ? 'aria-current="true"' : ''}><span class="rep-icon"><img src="${pieceUrl(item.color, 'n')}" alt=""></span>
      <span><span class="rep-name">${esc(item.name)}</span><span class="rep-meta">${countLabel(linesOf(item).length, 'line')}</span></span></button>
      ${iconButton('edit', `Edit ${esc(item.name)}`, `data-rep-edit="${item.id}"`, saving)}</div>`).join('')
            || (libraryState === 'ready' ? '<p class="folder-empty">No repertoires yet</p>' : '');
    }
}
function render() {
    if (mode !== 'play' || !match)
        focusMode = false;
    document.body.classList.toggle('focus-mode', focusMode);
    for (const view of views) {
        const control = get(`${view}-mode`);
        if (view === mode)
            control.setAttribute('aria-current', 'page');
        else
            control.removeAttribute('aria-current');
    }
    renderLibrary();
    const count = linesOf(rep).length;
    get('title').textContent = mode === 'analysis' ? 'Analysis board' : mode === 'play' ? 'Play vs Computer' : rep.name;
    saveButton.hidden = mode !== 'explore';
    saveButton.disabled = saving || rep === emptyRepertoire || cursor === 0;
    const isSaved = cursor > 0 && savedPrefix(rep, trail.slice(0, cursor)).length === cursor + 1;
    saveButton.innerHTML = icon('save') + (saving ? ' Saving…' : isSaved ? ' Line saved' : ' Save line');
    saveButton.disabled ||= isSaved;
    downloadButton.hidden = mode === 'practice' || Boolean(setup);
    downloadButton.disabled = mode === 'explore' ? count === 0 :
        mode === 'play' ? !match?.path.length : activePath().length === 0 && analysisStart() === DEFAULT_POSITION;
    get('player-top').hidden = get('player-bottom').hidden = Boolean(setup) || (mode === 'play' && !match);
    renderBoard();
    renderBoardMaterial();
    renderControls();
    if (mode === 'practice')
        renderPractice();
    else if (mode === 'play')
        renderMatch();
    else if (setup)
        renderSetup();
    else
        renderStudy();
}
function renderBoard() {
    const focus = board.contains(document.activeElement) ? document.activeElement.dataset.square : undefined;
    const whiteBottom = whiteAtBottom();
    const moves = selected && !setup ? game.moves({ square: selected, verbose: true }) : [];
    const last = setup ? undefined : game.history({ verbose: true }).at(-1);
    const currentCheck = !setup && game.isCheck();
    const mate = currentCheck && game.isCheckmate();
    const squares = [];
    for (let row = 0; row < 8; row++) {
        for (let column = 0; column < 8; column++) {
            const file = files[whiteBottom ? column : 7 - column];
            const rank = whiteBottom ? 8 - row : row + 1;
            const square = `${file}${rank}`;
            const piece = setup ? setup.pieces.get(square) : game.get(square);
            const target = moves.some(move => move.to === square);
            const classes = ['square', (row + column) % 2 ? 'dark' : '', square === selected ? 'selected' : '',
                square === hinted ? 'hinted' : '', last && [last.from, last.to].includes(square) ? 'last' : '',
                target ? 'target' : '', target && piece ? 'capture' : '',
                currentCheck && piece?.type === 'k' && piece.color === game.turn() ? 'check' : ''];
            const result = mate && piece?.type === 'k' ? piece.color === game.turn() ? 'loser' : 'winner' : '';
            const label = piece ? `${square}, ${sideName(piece.color)} ${pieceNames[piece.type]}${result ? `, ${result}` : ''}` : square;
            squares.push(`<button type="button" class="${classes.filter(Boolean).join(' ')}" data-square="${square}" aria-label="${label}" tabindex="${square === (focus ?? selected ?? (whiteBottom ? 'e2' : 'e7')) ? '0' : '-1'}" ${practiceLobby() ? 'aria-disabled="true"' : ''}>
        ${column === 0 ? `<span class="coord rank">${rank}</span>` : ''}${row === 7 ? `<span class="coord file">${file}</span>` : ''}
        ${piece ? `<img src="${pieceUrl(piece.color, piece.type)}" alt="" draggable="${Boolean(setup) || (!boardLocked() && piece.color === game.turn())}">` : ''}
        ${result ? `<span class="king-result ${result}" aria-hidden="true">${icon(result === 'winner' ? 'trophy' : 'cross')}</span>` : ''}</button>`);
        }
    }
    board.innerHTML = squares.join('') + '<svg class="board-annotations" aria-hidden="true" viewBox="0 0 8 8"></svg>';
    drawAnnotations();
    if (focus)
        board.querySelector(`[data-square="${focus}"]`)?.focus({ preventScroll: true });
}
function drawAnnotations() {
    const overlay = board.querySelector('.board-annotations');
    if (overlay)
        renderAnnotations(overlay, whiteAtBottom(), marks, arrows.values(), markDrag?.from !== markDrag?.to ? markDrag : undefined);
}
function clearAnnotations() {
    marks.clear();
    arrows.clear();
    markDrag = undefined;
    drawAnnotations();
}
function animateMove(move) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        return;
    animatePiece(move.from, move.to);
    if (move.isKingsideCastle())
        animatePiece(`h${move.from[1]}`, `f${move.from[1]}`);
    else if (move.isQueensideCastle())
        animatePiece(`a${move.from[1]}`, `d${move.from[1]}`);
}
function animatePiece(from, to) {
    const start = board.querySelector(`[data-square="${from}"]`);
    const end = board.querySelector(`[data-square="${to}"]`);
    const piece = end?.querySelector('img');
    if (!start || !end || !piece)
        return;
    const origin = start.getBoundingClientRect();
    const destination = end.getBoundingClientRect();
    end.classList.add('moving');
    const movement = piece.animate([
        { transform: `translate(${origin.x - destination.x}px, ${origin.y - destination.y}px)` },
        { transform: 'translate(0, 0)' }
    ], { duration: 180, easing: 'cubic-bezier(.2,.75,.3,1)' });
    movement.onfinish = () => end.classList.remove('moving');
}
function renderControls() {
    const status = session?.finished ? 'Session complete' : session?.waiting ? 'Line complete' :
        game.isCheckmate() ? 'Checkmate' : game.isStalemate() ? 'Stalemate' : `${sideName(game.turn())} to move`;
    get('position-status').innerHTML = setup ? 'Edit position' : mode === 'play' ? matchStatus() :
        mode === 'practice' && practiceReview !== null ? 'Reviewing · Return to latest to practice' :
            practiceLobby() ? 'Choose a practice line' : sideDot(game.turn()) + status;
    const navigation = moveNavigation();
    const [position, length] = navigation ?? [0, 0];
    get('board-actions').innerHTML = (navigation ? [
        iconButton('first', 'Initial position', 'data-nav="first"', position === 0 || saving),
        iconButton('prev', 'Previous move', 'data-nav="prev"', position === 0 || saving),
        iconButton('next', 'Next move', 'data-nav="next"', position >= length || saving),
        iconButton('last', mode === 'play' || mode === 'practice' ? 'Latest position' : 'End of line', 'data-nav="last"', position >= length || saving),
        '<span class="divider"></span>'
    ].join('') : '') + (mode === 'play' && match
        ? `<button type="button" class="secondary focus-toggle" data-nav="focus">${icon('focus')} ${focusMode ? 'Exit focus' : 'Focus mode'}</button>`
        : '') + iconButton('flip', 'Flip board', 'data-nav="flip"') +
        iconButton('cross', 'Clear board annotations', 'data-nav="erase-marks"');
    get('board-note').textContent = mode === 'explore' ? (rep === emptyRepertoire && libraryState === 'ready'
        ? 'Create a repertoire to save lines.' : 'Play either side to explore a continuation.') :
        session ? `You’re practicing as ${sideName(rep.color)}.` : '';
}
function navigate(action) {
    if (action === 'focus' && mode === 'play' && match) {
        focusMode = !focusMode;
        document.body.classList.toggle('focus-mode', focusMode);
        renderControls();
        document.querySelector('[data-nav="focus"]')?.focus({ preventScroll: true });
        return;
    }
    if (action === 'erase-marks') {
        clearAnnotations();
        return;
    }
    if (action === 'flip') {
        if (mode === 'play')
            playFlipped = !playFlipped;
        else
            flipped = !flipped;
        renderBoard();
        renderBoardMaterial();
        renderEvaluation();
        return;
    }
    const navigation = moveNavigation();
    if (!navigation)
        return;
    const [position, length] = navigation;
    const next = { first: 0, prev: Math.max(position - 1, 0), next: Math.min(position + 1, length), last: length }[action];
    if (next === undefined || next === position)
        return;
    if (mode === 'play' && match)
        match.review = next === length ? null : next;
    else if (mode === 'practice')
        practiceReview = next === length ? null : next;
    else if (mode === 'analysis')
        analysis.cursor = next;
    else
        cursor = next;
    refresh();
}
function tryMove(from, to) {
    if (boardLocked())
        return;
    const candidates = game.moves({ square: from, verbose: true }).filter(move => move.to === to);
    if (!candidates.length)
        return;
    if (candidates.length === 1) {
        acceptMove(toUci(candidates[0]));
        return;
    }
    dialog.innerHTML = `<h2 id="dialog-title">Promote pawn</h2><div class="promotion-options">${candidates.map(move => `<button type="button" data-promote="${toUci(move)}" aria-label="${pieceNames[move.promotion]}"><img src="${pieceUrl(game.turn(), move.promotion)}" alt=""></button>`).join('')}</div>`;
    dialog.showModal();
}
function acceptMove(uci) {
    if (boardLocked())
        return;
    let san;
    try {
        san = play(new Chess(game.fen()), uci).san;
    }
    catch {
        return;
    }
    if (session) {
        if (session.advance(uci)) {
            feedback = '';
            wrong = false;
            refresh();
            schedulePractice();
        }
        else {
            session.mistakes++;
            feedback = `${san} isn’t the move for this line. Try again.`;
            wrong = true;
            selected = undefined;
            renderBoard();
            renderPractice();
        }
        return;
    }
    if (mode === 'analysis') {
        if (analysis.trail[analysis.cursor] !== uci)
            analysis.trail = [...analysis.trail.slice(0, analysis.cursor), uci];
        analysis.cursor++;
        refresh();
        return;
    }
    if (mode === 'play' && match) {
        match.path.push(uci);
        refresh();
        scheduleComputerTurn();
        return;
    }
    if (trail[cursor] !== uci) {
        const saved = savedPrefix(rep, trail).length - 1;
        if (saved < trail.length && cursor < trail.length && !window.confirm('Replace the unsaved continuation?'))
            return;
        const played = [...trail.slice(0, cursor), uci];
        trail = played;
        const matched = savedPrefix(rep, played);
        let next = rep.nodes[matched.at(-1)].main;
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
function cardHeader(symbol, title, detail = '') {
    return `<div class="card-head"><h2>${icon(symbol)}${title}</h2>${detail}</div>`;
}
function moveLabel(san, ply, first) {
    const prefix = ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${Math.floor(ply / 2) + 1}…` : '';
    return `${prefix ? `<small>${prefix}</small>` : ''}${esc(san)}`;
}
function treeHtml() {
    const prefix = savedPrefix(rep, trail);
    const current = prefix[cursor];
    const isDraft = prefix.length < trail.length + 1;
    const rows = [];
    function branch(start, level) {
        let node = rep.nodes[start];
        const parent = rep.nodes[node.parent];
        const main = parent.main === start;
        const moves = [];
        const sideBranches = [];
        while (node) {
            const path = nodePath(rep, node.id);
            const san = replay(path).history().at(-1);
            moves.push(`<button type="button" class="tree-move ${node.id === current ? 'current' : ''}" data-node="${node.id}">${moveLabel(san, path.length - 1, !moves.length)}</button>`);
            for (const child of orderedChildren(node).slice(1))
                sideBranches.push({ id: child, level: level + 1 });
            if (!node.main)
                break;
            node = rep.nodes[node.main];
        }
        rows.push(`<div class="tree-row ${level ? 'branch' : ''}" style="--indent:${(level - 1) * 12}px"><div class="tree-text">${moves.join('')}
      ${node.label ? `<span class="tree-label">${esc(node.label)}</span>` : ''}</div>
      ${main ? '' : iconButton('star', 'Make main continuation', `data-main="${start}"`, saving)}
      ${iconButton('edit', 'Edit line label', `data-label="${node.id}"`, saving)}</div>`);
        for (const side of sideBranches.reverse())
            branch(side.id, side.level);
    }
    for (const id of orderedChildren(rep.nodes[ROOT]))
        branch(id, id === rep.nodes[ROOT].main ? 0 : 1);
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
function renderStudy() {
    const masterSource = lichessToken ? 'Lichess Masters' : 'Broadcast sample';
    const masterCard = `<section class="card">${cardHeader('database', 'Master games', `<span class="tag" id="master-source">${masterSource}</span>`)}
    <div id="master-results"><p class="card-message">Looking up replies…</p></div></section>`;
    const engineCard = `<section class="card">${cardHeader('engine', `<span data-engine-name>${esc(engineName)}</span>`, `<span class="tag" id="depth">Analyzing</span>`)}
    <div class="engine-settings">
      <select id="engine-depth" aria-label="Stockfish search depth">${[17, 18].map(depth => `<option value="${depth}" ${depth === targetDepth ? 'selected' : ''}>Depth ${depth}</option>`).join('')}</select>
      <select id="line-count" aria-label="Stockfish line count" ${showEngineLines ? '' : 'hidden'}>${[3, 4, 5].map(count => `<option value="${count}" ${count === lineCount ? 'selected' : ''}>${count} lines</option>`).join('')}</select>
      <label class="engine-lines-toggle"><input type="checkbox" id="show-engine-lines" ${showEngineLines ? 'checked' : ''}> Show lines</label>
    </div>
    <div id="engine-results"></div></section>`;
    if (mode === 'analysis') {
        const moves = replay(analysis.trail, analysis.start).history({ verbose: true }).map((move, i) => {
            const ply = (Number(move.before.split(' ')[5]) - 1) * 2 + (move.color === 'b' ? 1 : 0);
            return `<button type="button" class="tree-move ${i + 1 === analysis.cursor ? 'current' : ''}" data-analysis-ply="${i + 1}">${moveLabel(move.san, ply, !i)}</button>`;
        }).join('');
        const history = moves ? `<div class="tree"><div class="tree-text">${moves}</div></div>` :
            '<p class="card-message">Play a move to start a line.</p>';
        panel.innerHTML = `<section class="card">${cardHeader('analysis', 'Analysis tools')}
      <div class="practice-body"><div class="practice-actions">
        <button class="secondary" data-setup="open">${icon('edit')} Set up position</button>
        <button class="secondary" data-setup="upload">${icon('upload')} Upload PGN</button>
        <button class="secondary" data-setup="standard">Reset analysis</button>
      </div></div></section>
      <section class="card">${cardHeader('tree', 'Move history')}${history}</section>${engineCard}${masterCard}`;
    }
    else {
        panel.innerHTML = `<section class="card">${cardHeader('tree', 'Move tree', `<span class="tag">${countLabel(linesOf(rep).length, 'line')}</span>`)}
      ${treeHtml()}</section>${masterCard}${engineCard}`;
    }
}
const pgnInput = get('pgn-file');
function renderSetup() {
    if (!setup)
        return;
    const palette = ['w', 'b'].map(color => `<div class="setup-palette" aria-label="${sideName(color)} pieces">${['p', 'n', 'b', 'r', 'q', 'k'].map(type => {
        const tool = color + type;
        return `<button type="button" class="tool-choice piece-choice" data-setup-tool="${tool}" aria-label="${sideName(color)} ${pieceNames[type]}" aria-pressed="${setupTool === tool}">
      <img src="${pieceUrl(color, type)}" alt="" draggable="true"></button>`;
    }).join('')}</div>`).join('');
    const rights = castling.map(option => `<label><input type="checkbox" value="${option.flag}" data-castling ${setup?.rights.has(option.flag) ? 'checked' : ''} ${setup?.canCastle(option) ? '' : 'disabled'}> ${option.label}</label>`).join('');
    panel.innerHTML = `<section class="card">${cardHeader('edit', 'Set up position')}
    <div class="practice-body setup-body">
      <div class="practice-actions">
        <button class="secondary tool-choice" data-setup-tool="move" aria-pressed="${setupTool === 'move'}">Move pieces</button>
        <button class="secondary tool-choice" data-setup-tool="erase" aria-pressed="${setupTool === 'erase'}">${icon('trash')} Remove pieces</button>
      </div>
      ${palette}
      <label class="setup-turn">Side to move <select id="setup-turn"><option value="w" ${setup.turn === 'w' ? 'selected' : ''}>White</option><option value="b" ${setup.turn === 'b' ? 'selected' : ''}>Black</option></select></label>
      <fieldset class="setup-rights"><legend>Castling rights</legend>${rights}</fieldset>
      <label class="setup-fen">Position (FEN)<input id="setup-fen" value="${esc(setup.fen())}" readonly></label>
      <div class="practice-actions">
        <button class="secondary" data-setup="clear">Clear board</button>
        <button class="secondary" data-setup="reset">Reset board</button>
      </div>
      ${setupError ? `<p class="wrong" role="alert">${esc(setupError)}</p>` : ''}
      <div class="practice-actions"><button class="primary" data-setup="start">Analyze position</button><button class="secondary" data-setup="cancel">Cancel</button></div>
    </div></section>`;
}
function setAnalysis(start, path = []) {
    setup = undefined;
    analysis.start = start;
    analysis.trail = path;
    analysis.cursor = path.length;
    clearAnnotations();
    refresh(false);
}
function setupAction(action) {
    if (action === 'upload') {
        pgnInput.click();
        return;
    }
    if (action === 'standard') {
        setAnalysis(DEFAULT_POSITION);
        return;
    }
    if (action === 'open' || action === 'reset') {
        setup = new PositionSetup(action === 'open' ? game.fen() : DEFAULT_POSITION);
        setupTool = 'move';
    }
    else if (action === 'cancel') {
        setup = undefined;
    }
    else if (action === 'clear' && setup) {
        setup.pieces.clear();
        setup.rights.clear();
    }
    else if (action === 'start' && setup) {
        try {
            setAnalysis(validatePosition(setup.fen()));
        }
        catch (error) {
            setupError = error instanceof Error ? error.message : 'This position cannot be analyzed.';
            renderSetup();
        }
        return;
    }
    setupError = '';
    clearAnnotations();
    refresh(false);
}
function editSetup(square, tool) {
    if (!setup)
        return;
    if (tool === 'move') {
        if (selected === square)
            selected = undefined;
        else if (selected) {
            moveSetupPiece(selected, square);
            return;
        }
        else if (setup.pieces.has(square))
            selected = square;
    }
    else {
        const piece = tool === 'erase' ? undefined : { color: tool[0], type: tool[1] };
        setup.set(square, piece);
        clearAnnotations();
    }
    setupError = '';
    renderBoard();
    renderSetup();
}
function moveSetupPiece(from, to) {
    const piece = setup?.pieces.get(from);
    if (setup && piece && from !== to) {
        setup.set(from);
        setup.set(to, piece);
        clearAnnotations();
    }
    selected = undefined;
    setupError = '';
    renderBoard();
    renderSetup();
}
function updateAnalysis(engineOnly = false) {
    clearTimeout(analysisDelay);
    cancelEngine?.();
    cancelEngine = undefined;
    const request = ++generation;
    if (!engineOnly)
        evalLine = undefined;
    renderEvaluation();
    if (!studyMode() || setup) {
        masterRequest?.abort();
        return;
    }
    const fen = game.fen();
    const path = activePath();
    get('depth').textContent = `Target depth ${targetDepth}`;
    get('engine-results').innerHTML = showEngineLines ? '<p class="card-message">Calculating engine lines…</p>' : '';
    analysisDelay = window.setTimeout(() => {
        cancelEngine = analyze(fen, showEngineLines ? lineCount : 1, targetDepth, identifyEngine, (lines, status) => {
            if (request === generation)
                renderEngine(lines, status);
        }, () => {
            if (request !== generation)
                return;
            get('depth').textContent = 'Unavailable';
            get('engine-results').innerHTML = '<div class="card-message">Stockfish could not start or finish the search.<br><button class="secondary" data-retry="engine">Retry</button></div>';
        });
    }, 150);
    if (!engineOnly || !get('master-results').dataset.ready)
        loadMasters(fen, path);
}
let masterGeneration = 0;
let masterRequest;
const masterCache = new Map();
async function loadMasters(fen, path) {
    const request = ++masterGeneration;
    masterRequest?.abort();
    const controller = new AbortController();
    masterRequest = controller;
    const element = get('master-results');
    const online = Boolean(lichessToken && navigator.onLine);
    const key = `${online ? 'live' : 'local'} ${fen.split(' ').slice(0, 4).join(' ')}`;
    try {
        let result = masterCache.get(key);
        if (!result) {
            result = await masterMoves(fen, path, lichessToken, controller.signal, analysisStart());
            if (controller.signal.aborted || request !== masterGeneration || !studyMode())
                return;
            if (!online || !result.games)
                masterCache.set(key, result);
        }
        get('master-source').textContent = result.games ? 'Broadcast sample' : 'Lichess Masters';
        if (!result.moves.length) {
            element.innerHTML = '<p class="card-message">No master replies for this position in the selected source.</p>';
        }
        else {
            const rows = result.moves.map(([uci, white, draws, black]) => {
                const count = white + draws + black;
                const share = count / result.total * 100;
                const san = play(new Chess(fen), uci).san;
                const outcomes = [white, draws, black].map(value => (value / count * 100).toFixed(1) + '%');
                return `<tr><td><button class="move-link" data-uci="${esc(uci)}" aria-label="Play ${esc(san)}">${esc(san)}</button></td><td>${number.format(count)}</td>
          <td>${share.toFixed(1)}%</td><td>${outcomes[0]}</td><td>${outcomes[1]}</td><td>${outcomes[2]}</td></tr>`;
            }).join('');
            element.innerHTML = `<div class="master-table-wrap"><table class="master-table"><thead><tr>
        <th scope="col">Move</th><th scope="col">Games</th><th scope="col" title="Share of games at this position">Share</th>
        <th scope="col" title="White win percentage">White</th><th scope="col" title="Draw percentage">Draw</th><th scope="col" title="Black win percentage">Black</th>
        </tr></thead><tbody>${rows}</tbody></table></div>
        <div class="card-note"><span>${number.format(result.total)} games at this position</span></div>`;
        }
        element.dataset.ready = 'true';
    }
    catch (error) {
        if (controller.signal.aborted || request !== masterGeneration || !studyMode())
            return;
        const message = error instanceof Error ? error.message : 'Master games are unavailable.';
        element.innerHTML = `<div class="card-message">${esc(message)}<br><button class="secondary" data-retry="master">Retry</button></div>`;
    }
}
function identifyEngine(name) {
    engineName = name;
    for (const title of document.querySelectorAll('[data-engine-name]'))
        title.textContent = name;
}
function renderEvaluation() {
    const bar = get('evaluation-bar');
    bar.hidden = !studyMode() || Boolean(setup);
    if (bar.hidden)
        return;
    let whiteShare = 50;
    let label = '—';
    let description = 'Stockfish evaluation pending';
    if (game.isCheckmate()) {
        whiteShare = game.turn() === 'w' ? 0 : 100;
        label = 'Mate';
        description = `${whiteShare ? 'White' : 'Black'} wins by checkmate`;
    }
    else if (game.isStalemate() || game.isInsufficientMaterial()) {
        label = '0.00';
        description = 'Draw';
    }
    else if (evalLine) {
        const { mate, score } = evalLine;
        whiteShare = mate ? score < 0 ? 0 : 100 : 100 / (1 + Math.exp(-score / 180));
        label = mate ? `M${Math.abs(score)}` : score === 0 ? '0.00' : formatScore(evalLine);
        description = mate ? `${score < 0 ? 'Black' : 'White'} can force mate in ${Math.abs(score)}` : `Stockfish evaluation ${label} from White’s perspective`;
    }
    bar.style.setProperty('--white-share', `${whiteShare}%`);
    bar.dataset.whiteBottom = String(whiteAtBottom());
    bar.title = description;
    bar.setAttribute('aria-label', description);
    get('evaluation-value').textContent = label;
}
function renderEngine(lines, status) {
    evalLine = lines[0];
    renderEvaluation();
    const depth = lines[0]?.depth;
    const progress = status === 'searching' ? ` / ${targetDepth}` : '';
    get('depth').textContent = depth ? `Depth ${depth}${progress}` : 'Complete';
    const summary = status === 'searching' ? ' · Analyzing…' : status === 'interrupted' ? ' · Search interrupted' : '';
    if (!showEngineLines) {
        get('engine-results').innerHTML = status === 'interrupted' ?
            '<div class="card-note">Search interrupted <button class="quiet" data-retry="engine">Retry</button></div>' : '';
        return;
    }
    get('engine-results').innerHTML = lines.length ? `<div class="engine-lines">${lines.map(line => `<button class="engine-row" data-uci="${esc(line.uci)}" title="${esc(line.san)}"><span class="score ${line.score < 0 ? 'negative' : ''}" aria-label="Evaluation for White ${formatScore(line)}">${formatScore(line)}</span><span class="pv">${esc(line.san)}</span></button>`).join('')}</div>
    <div class="card-note"><span>Evaluation from White’s side${summary}</span>${status === 'interrupted' ? '<button class="quiet" data-retry="engine">Retry</button>' : ''}</div>` :
        '<p class="card-message">There are no legal moves from this position.</p>';
}
function matchStatus() {
    if (!match)
        return 'Choose a side to start';
    if (match.review !== null)
        return 'Reviewing · Return to latest to play';
    if (game.isCheckmate())
        return game.turn() === match.color ? 'Checkmate · Computer wins' : 'Checkmate · You win';
    if (game.isStalemate())
        return 'Draw by stalemate';
    if (game.isInsufficientMaterial())
        return 'Draw by insufficient material';
    if (game.isThreefoldRepetition())
        return 'Draw by repetition';
    if (game.isGameOver())
        return 'Draw by the fifty-move rule';
    if (playerTurn())
        return game.isCheck() ? 'Your move · Check' : 'Your move';
    return computerProblem ? 'Computer move unavailable' : 'Computer is thinking…';
}
function renderMatch() {
    const identity = `<span data-engine-name>${esc(engineName)}</span>`;
    const history = match?.review == null ? game.history() : replay(match.path).history();
    const view = match?.review ?? history.length;
    const moves = history.map((san, i) => `<button type="button" class="tree-move ${i + 1 === view ? 'current' : ''}" data-match-ply="${i + 1}" ${i + 1 === view ? 'aria-current="true"' : ''}>${moveLabel(san, i, false)}</button>`).join('');
    const body = match ? `<p>You play ${sideName(match.color)} against ${identity} · ${match.elo} Elo.</p>
    ${computerProblem ? '<button class="secondary" data-match="retry">Retry computer move</button>' : ''}
    <div class="practice-actions"><button class="secondary" data-match="new">New game</button></div>` :
        `<p>Choose your side against ${identity}.</p>
    <label class="elo-control"><span>Opponent strength <output id="elo-value" for="opponent-elo">${opponentElo} Elo</output></span>
    <input id="opponent-elo" type="range" min="${computerElo.min}" max="${computerElo.max}" step="10" value="${opponentElo}"></label>
    <div class="side-choices">${['w', 'b'].map(color => `<button class="side-choice" data-match="${color}" aria-label="Play as ${sideName(color)}">
      <img src="${pieceUrl(color, 'k')}" alt="">${sideName(color)}</button>`).join('')}</div>`;
    panel.innerHTML = `<section class="card">${cardHeader('engine', 'Computer game')}<div class="practice-body">${body}</div></section>
    ${moves ? `<section class="card">${cardHeader('tree', 'Move history')}<div class="tree" id="match-history"><div class="tree-text">${moves}</div></div></section>` : ''}`;
    const historyPanel = document.getElementById('match-history');
    const current = historyPanel?.querySelector('.current');
    if (historyPanel && current)
        historyPanel.scrollTop = Math.max(0, current.offsetTop - historyPanel.offsetTop - historyPanel.clientHeight + current.offsetHeight + 10);
}
function renderBoardMaterial() {
    if (setup || (mode === 'play' && !match))
        return;
    const { captured, balance } = summarizeMaterial(game);
    const bottom = whiteAtBottom() ? 'w' : 'b';
    for (const side of ['top', 'bottom']) {
        const color = side === 'bottom' ? bottom : bottom === 'w' ? 'b' : 'w';
        const opponent = color === 'w' ? 'b' : 'w';
        const advantage = color === 'w' ? balance : -balance;
        const pieces = ['q', 'r', 'b', 'n', 'p'].map(type => {
            const count = captured[color].filter(piece => piece === type).length;
            if (!count)
                return '';
            const label = `Captured ${count} ${sideName(opponent).toLowerCase()} ${pieceNames[type]}${count > 1 ? 's' : ''}`;
            const image = `<img src="${pieceUrl(opponent, type)}" alt="">`;
            return `<span class="capture-piece" role="img" aria-label="${label}" title="${label}">${image.repeat(count)}</span>`;
        }).join('');
        const score = countLabel(advantage, 'material point');
        const name = mode === 'play' ? (color === match?.color ? 'You' : 'Computer') : sideName(color);
        get(`player-${side}`).innerHTML = `<span class="board-player-name">${sideDot(color)} ${name}</span>
      ${advantage > 0 ? `<span class="material-score" aria-label="Ahead by ${score}" title="Ahead by ${score}">+${advantage}</span>` : ''}
      ${pieces ? `<div class="capture-pieces">${pieces}</div>` : ''}`;
    }
}
function cancelComputerTurn() {
    cancelOpponent?.();
    cancelOpponent = undefined;
}
function scheduleComputerTurn() {
    if (mode !== 'play' || !match || computerProblem)
        return;
    const live = match.review === null ? game : replay(match.path);
    if (live.turn() === match.color || live.isGameOver())
        return;
    cancelComputerTurn();
    const current = match;
    const fail = () => {
        if (mode !== 'play' || match !== current)
            return;
        computerProblem = true;
        renderControls();
        renderMatch();
    };
    cancelOpponent = computerMove(current.path, current.elo, identifyEngine, uci => {
        if (mode !== 'play' || match !== current)
            return;
        if (!live.moves({ verbose: true }).some(move => toUci(move) === uci)) {
            fail();
            return;
        }
        current.path.push(uci);
        refresh();
    }, fail);
}
function matchAction(action) {
    if (action === 'retry') {
        computerProblem = false;
        renderControls();
        renderMatch();
        scheduleComputerTurn();
        return;
    }
    cancelComputerTurn();
    computerProblem = false;
    playFlipped = false;
    match = action === 'w' || action === 'b' ? { color: action, path: [], elo: opponentElo, review: null } : undefined;
    refresh(false);
    scheduleComputerTurn();
}
function schedulePractice() {
    clearTimeout(practiceTimer);
    const playing = session;
    if (!playing || playing.finished)
        return;
    if (playing.waiting) {
        practiceTimer = window.setTimeout(() => {
            if (session !== playing)
                return;
            playing.next();
            practiceReview = null;
            wrong = false;
            feedback = 'Resumed at the split for the next line.';
            refresh();
            schedulePractice();
        }, 780);
    }
    else if (!playing.userTurn) {
        practiceTimer = window.setTimeout(() => {
            if (session !== playing)
                return;
            playing.advance(playing.expected);
            refresh();
            schedulePractice();
        }, 350);
    }
}
function renderPractice() {
    let body;
    const current = session;
    if (!current) {
        const lines = linesOf(rep);
        body = lines.length ? `<p>Play as ${sideName(rep.color)}. ChessBook plays the saved replies.</p>
      <div class="practice-actions"><button class="primary" data-practice="all">${icon('practice')} Practice all lines</button>
      <button class="secondary" data-practice="random">${icon('shuffle')} Random line</button></div>
      <h3>Choose a line</h3><div class="practice-lines" role="region" aria-label="Saved practice lines" tabindex="0">
      ${lines.map((line, i) => `<button class="line-choice" data-practice="${line.id}"><strong>${esc(line.label || `Line ${i + 1}`)}${i === 0 ? ' · Main line' : ''}</strong><span>${esc(notation(line.path))}</span></button>`).join('')}</div>`
            : '<p>Save a line in Explore to start practicing.</p><button class="secondary" data-practice="explore">Back to Explore</button>';
    }
    else {
        body = `<p role="status">${current.complete} of ${countLabel(current.lines.length, 'line')} completed</p>
      <div class="progress" role="progressbar" aria-label="Lines completed" aria-valuemin="0" aria-valuemax="${current.lines.length}" aria-valuenow="${current.complete}">
      <span style="width:${100 * current.complete / current.lines.length}%"></span></div>`;
        if (current.finished) {
            body += `<h3>Practice complete</h3><p>${current.mistakes} ${current.mistakes === 1 ? 'retry' : 'retries'} · ${countLabel(current.reveals, 'reveal')}</p>
        <div class="practice-actions"><button class="primary" data-practice="choose">Choose another line</button><button class="secondary" data-practice="explore">Back to Explore</button></div>`;
        }
        else {
            const status = current.waiting ? 'Preparing the next branch…' : current.userTurn ? 'Your move.' : 'Playing the saved reply…';
            body += `<h3>${esc(current.line.label || `Line ${current.index + 1}`)}</h3>
        <p class="${wrong ? 'wrong' : ''}" role="status">${esc(feedback || status)}</p>
        <div class="practice-actions"><button class="secondary" data-practice="hint" ${boardLocked() ? 'disabled' : ''}>${icon('hint')} Hint</button>
        <button class="secondary" data-practice="reveal" ${boardLocked() ? 'disabled' : ''}>${icon('eye')} Show move</button></div>
        <button class="quiet" data-practice="explore">Back to Explore</button>`;
        }
    }
    panel.innerHTML = `<section class="card">${cardHeader('practice', 'Practice')}<div class="practice-body">${body}</div></section>`;
}
function changeMode(next) {
    if (saving || (mode === next && next !== 'explore' && next !== 'practice'))
        return;
    if (next === 'explore')
        cursor = 0;
    setup = undefined;
    clearTimeout(practiceTimer);
    cancelComputerTurn();
    session = undefined;
    practiceReview = null;
    mode = next;
    refresh(false);
    scheduleComputerTurn();
}
function downloadPgn() {
    const title = mode === 'play' ? 'ChessBook vs Stockfish' : 'ChessBook Analysis';
    const path = mode === 'play' && match ? match.path : activePath();
    const text = mode === 'explore' ? repertoirePgn(rep) : analysisPgn(path, title, analysisStart());
    const fileName = mode === 'explore' ? rep.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim() : title;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName || 'ChessBook'}.pgn`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function persist(fallback, edit, useNew = false) {
    if (!db || saving)
        return;
    saving = true;
    saveButton.disabled = true;
    try {
        const updated = await writeRepertoire(db, fallback, edit, useNew);
        library = [...library.filter(item => item.id !== updated.id), updated];
        library.sort((a, b) => a.name.localeCompare(b.name));
        if (useNew)
            activate(updated);
        else if (rep.id === updated.id) {
            if (rep.color !== updated.color)
                flipped = false;
            rep = updated;
            get(`folder-${rep.color}`).open = true;
        }
        else
            get(`folder-${updated.color}`).open = true;
        notify(useNew ? 'Repertoire created.' : 'Saved to your library.');
    }
    catch {
        notify('Could not save. Your changes are available to retry.', true);
    }
    finally {
        saving = false;
        render();
        updateAnalysis();
    }
}
function openDialog(kind, id = '') {
    const headings = { new: 'New repertoire', edit: 'Edit repertoire', settings: 'Settings', label: 'Line label' };
    const item = library.find(value => value.id === id);
    const body = kind === 'new' || kind === 'edit' ? `<label>Repertoire name<input name="name" required maxlength="70" value="${esc(item?.name ?? '')}" placeholder="e.g. French Defense" autofocus></label>
    <label>Side to practice<select name="color"><option value="w">White</option><option value="b" ${item?.color === 'b' ? 'selected' : ''}>Black</option></select></label>` :
        kind === 'label' ? `<label>Label<input name="name" maxlength="60" value="${esc(rep.nodes[id].label ?? '')}" autofocus></label>` :
            `<p>Repertoires are stored in this browser profile. Clearing site data removes them.</p>
    <p>The bundled master sample covers up to 15 moves per game from the July, October and November 2026 <a href="https://database.lichess.org/#broadcasts" target="_blank" rel="noopener noreferrer">Lichess broadcasts</a>. To use the live Masters database, paste a <a href="https://lichess.org/account/oauth/token/create" target="_blank" rel="noopener noreferrer">Lichess API token</a>. ChessBook keeps it in memory until reload.</p>
    <label>Lichess API token <input type="password" name="token" autocomplete="off" value="${esc(lichessToken)}" placeholder="Optional"></label>
    <p><a href="./credits.txt" target="_blank" rel="noopener">Sources and licenses</a></p>`;
    dialog.innerHTML = `<h2 id="dialog-title">${headings[kind]}</h2><form data-dialog="${kind}" data-id="${id}">${body}
    <div class="dialog-actions">${kind === 'edit' ? `<button class="secondary danger" type="button" data-delete-review="${id}">${icon('trash')} Delete</button>` : ''}
    <button class="secondary" type="button" data-close>Cancel</button>
    <button class="primary" type="submit">${kind === 'new' ? 'Create repertoire' : 'Save'}</button></div></form>`;
    dialog.showModal();
}
function reviewDelete(id) {
    const item = library.find(value => value.id === id);
    if (!item)
        return;
    dialog.innerHTML = `<h2 id="dialog-title">Delete repertoire?</h2>
    <p>Delete ${esc(item.name)} and its ${countLabel(linesOf(item).length, 'saved line')} from this browser? This cannot be undone.</p>
    <form data-dialog="delete" data-id="${id}"><div class="dialog-actions">
      <button class="secondary" type="button" data-close autofocus>Cancel</button>
      <button class="secondary danger" type="submit">Delete repertoire</button>
    </div></form>`;
    dialog.querySelector('[data-close]')?.focus();
}
async function removeRepertoire(id) {
    if (!db || saving)
        return;
    saving = true;
    try {
        await deleteRepertoire(db, id);
        library = library.filter(item => item.id !== id);
        saving = false;
        if (rep.id === id)
            activate(library[0] ?? emptyRepertoire, 0, mode === 'practice' ? 'practice' : 'explore');
        else
            renderLibrary();
        notify('Repertoire deleted.');
    }
    catch {
        saving = false;
        notify('Could not delete the repertoire.', true);
    }
}
function squareClick(square) {
    if (setup) {
        editSetup(square, setupTool);
        return;
    }
    if (boardLocked())
        return;
    if (selected && selected !== square && game.moves({ square: selected, verbose: true }).some(move => move.to === square)) {
        tryMove(selected, square);
        return;
    }
    selected = selected !== square && game.get(square)?.color === game.turn() ? square : undefined;
    renderBoard();
}
document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || !rep)
        return;
    const data = button.dataset;
    if (button.id === 'add-small' || button.id === 'add-repertoire')
        openDialog('new');
    else if (button.id === 'retry-library')
        void loadLibrary();
    else if (button.id === 'settings')
        openDialog('settings');
    else if (button.id === 'explore-mode')
        changeMode('explore');
    else if (button.id === 'analysis-mode')
        changeMode('analysis');
    else if (button.id === 'practice-mode' && mode !== 'practice')
        changeMode('practice');
    else if (button.id === 'play-mode')
        changeMode('play');
    else if (button.id === 'download-pgn')
        downloadPgn();
    else if (button.id === 'save') {
        const path = activePath();
        void persist(rep, value => { mergeLine(value, path); });
    }
    else if (data.repEdit && !saving)
        openDialog('edit', data.repEdit);
    else if (data.deleteReview && !saving)
        reviewDelete(data.deleteReview);
    else if (data.rep && data.rep !== rep.id && !saving && discardDraft()) {
        activate(library.find(item => item.id === data.rep), 0, mode === 'practice' ? 'practice' : 'explore');
    }
    else if (data.square)
        squareClick(data.square);
    else if (data.nav)
        navigate(data.nav);
    else if (data.matchPly && mode === 'play' && match) {
        const ply = Number(data.matchPly);
        match.review = ply === match.path.length ? null : ply;
        refresh();
    }
    else if (data.setup)
        setupAction(data.setup);
    else if (data.setupTool) {
        setupTool = data.setupTool;
        selected = undefined;
        renderBoard();
        for (const option of panel.querySelectorAll('[data-setup-tool]')) {
            option.setAttribute('aria-pressed', String(option === button));
        }
    }
    else if (data.match)
        matchAction(data.match);
    else if (data.uci)
        acceptMove(data.uci);
    else if (data.close !== undefined)
        dialog.close();
    else if (data.promote) {
        dialog.close();
        acceptMove(data.promote);
    }
    else if (data.analysisPly && !saving) {
        analysis.cursor = Number(data.analysisPly);
        refresh();
    }
    else if (data.ply && !saving) {
        cursor = Number(data.ply);
        refresh();
    }
    else if (data.node && !saving) {
        const path = nodePath(rep, data.node);
        if (!path.every((move, i) => trail[i] === move)) {
            if (!discardDraft())
                return;
            trail = [...path];
            let child = rep.nodes[data.node].main;
            while (child) {
                trail.push(rep.nodes[child].uci);
                child = rep.nodes[child].main;
            }
        }
        cursor = path.length;
        refresh();
    }
    else if (data.main) {
        const id = data.main;
        void persist(rep, value => { value.nodes[value.nodes[id].parent].main = id; });
    }
    else if (data.label)
        openDialog('label', data.label);
    else if (data.retry === 'engine')
        updateAnalysis(true);
    else if (data.retry === 'master') {
        get('master-results').innerHTML = '<p class="card-message">Looking up replies…</p>';
        void loadMasters(game.fen(), activePath());
    }
    else if (data.practice === 'explore')
        changeMode('explore');
    else if (data.practice === 'choose')
        changeMode('practice');
    else if (data.practice === 'hint' && session?.expected && practiceReview === null) {
        hinted = session.expected.slice(0, 2);
        feedback = 'Move the highlighted piece.';
        wrong = false;
        renderBoard();
        renderPractice();
    }
    else if (data.practice === 'reveal' && session?.expected && practiceReview === null) {
        session.reveals++;
        acceptMove(session.expected);
    }
    else if (data.practice && !session) {
        const candidates = linesOf(rep);
        const choice = candidates[Math.floor(Math.random() * candidates.length)];
        const lines = data.practice === 'random' && choice ? [choice] : candidates.filter(line => data.practice === 'all' || line.id === data.practice);
        if (!lines.length)
            return;
        session = new Practice(rep.color, lines);
        practiceReview = null;
        feedback = '';
        wrong = false;
        refresh();
        schedulePractice();
    }
});
get('dialog').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const fields = new FormData(form);
    const name = String(fields.get('name') ?? '').trim();
    if (form.dataset.dialog === 'delete') {
        dialog.close();
        void removeRepertoire(form.dataset.id);
    }
    else if (form.dataset.dialog === 'new' || form.dataset.dialog === 'edit') {
        if (!name) {
            notify('Enter a repertoire name.', true);
            return;
        }
        dialog.close();
        const color = fields.get('color') === 'b' ? 'b' : 'w';
        if (form.dataset.dialog === 'new') {
            if (discardDraft())
                void persist(createRepertoire(name, color), () => { }, true);
        }
        else {
            const item = library.find(value => value.id === form.dataset.id);
            if (item)
                void persist(item, value => { value.name = name; value.color = color; });
        }
    }
    else if (form.dataset.dialog === 'label') {
        const id = form.dataset.id;
        dialog.close();
        void persist(rep, value => { value.nodes[id].label = name; });
    }
    else {
        dialog.close();
        lichessToken = String(fields.get('token') ?? '').trim();
        masterCache.clear();
        refresh();
    }
});
panel.addEventListener('change', event => {
    const select = event.target;
    if (setup && select.id === 'setup-turn') {
        setup.turn = select.value;
        get('setup-fen').value = setup.fen();
        return;
    }
    if (setup && select.hasAttribute('data-castling')) {
        if (select.checked)
            setup.rights.add(select.value);
        else
            setup.rights.delete(select.value);
        get('setup-fen').value = setup.fen();
        return;
    }
    if (select.id === 'line-count')
        lineCount = Number(select.value);
    else if (select.id === 'engine-depth')
        targetDepth = Number(select.value);
    else if (select.id === 'show-engine-lines') {
        showEngineLines = select.checked;
        get('line-count').hidden = !showEngineLines;
    }
    else
        return;
    updateAnalysis(true);
});
panel.addEventListener('input', event => {
    const input = event.target;
    if (input.id !== 'opponent-elo')
        return;
    opponentElo = input.valueAsNumber;
    get('elo-value').textContent = `${opponentElo} Elo`;
});
pgnInput.addEventListener('change', async () => {
    const file = pgnInput.files?.[0];
    pgnInput.value = '';
    if (!file || mode !== 'analysis')
        return;
    try {
        if (file.size > 1_000_000)
            throw new Error('Choose a PGN file under 1 MB.');
        const imported = importPgn(await file.text());
        if (mode !== 'analysis' || setup)
            return;
        setAnalysis(imported.start, imported.path);
        notify('PGN main line loaded.');
    }
    catch (error) {
        notify(error instanceof Error ? error.message : 'Could not read this PGN file.', true);
    }
});
panel.addEventListener('dragstart', event => {
    const tool = event.target.closest('.piece-choice')?.dataset.setupTool;
    if (setup && tool)
        event.dataTransfer?.setData('text/x-chessbook-piece', tool);
});
board.addEventListener('dragstart', event => {
    const square = event.target.closest('[data-square]')?.dataset.square;
    if (!square || (!setup && (boardLocked() || game.get(square)?.color !== game.turn()))) {
        event.preventDefault();
        return;
    }
    event.dataTransfer?.setData('text/x-chessbook-square', square);
});
board.addEventListener('dragover', event => {
    if (event.dataTransfer?.types.some(type => type === 'text/x-chessbook-square' || (setup && type === 'text/x-chessbook-piece')))
        event.preventDefault();
});
board.addEventListener('drop', event => {
    event.preventDefault();
    const from = event.dataTransfer?.getData('text/x-chessbook-square');
    const tool = event.dataTransfer?.getData('text/x-chessbook-piece');
    const to = event.target.closest('[data-square]')?.dataset.square;
    if (!to)
        return;
    if (setup && /^[wb][pnbrqk]$/.test(tool ?? ''))
        editSetup(to, tool);
    else if (setup && from)
        moveSetupPiece(from, to);
    else if (from)
        tryMove(from, to);
});
function squareAt(event) {
    const rect = board.getBoundingClientRect();
    const column = Math.floor(8 * (event.clientX - rect.left) / rect.width);
    const row = Math.floor(8 * (event.clientY - rect.top) / rect.height);
    if (column < 0 || column > 7 || row < 0 || row > 7)
        return;
    return board.children[row * 8 + column].dataset.square;
}
board.addEventListener('contextmenu', event => event.preventDefault());
board.addEventListener('pointerdown', event => {
    if (event.button !== 2 || !rep)
        return;
    const from = squareAt(event);
    if (!from)
        return;
    event.preventDefault();
    board.setPointerCapture(event.pointerId);
    markDrag = { pointer: event.pointerId, from, to: from };
});
board.addEventListener('pointermove', event => {
    if (!markDrag || markDrag.pointer !== event.pointerId)
        return;
    const to = squareAt(event) ?? markDrag.from;
    if (to === markDrag.to)
        return;
    markDrag.to = to;
    drawAnnotations();
});
board.addEventListener('pointerup', event => {
    if (!markDrag || markDrag.pointer !== event.pointerId || event.button !== 2)
        return;
    const { from } = markDrag;
    const to = squareAt(event);
    markDrag = undefined;
    if (to === from) {
        if (marks.has(from))
            marks.delete(from);
        else
            marks.add(from);
    }
    else if (to) {
        const key = from + to;
        if (arrows.has(key))
            arrows.delete(key);
        else
            arrows.set(key, { from, to });
    }
    drawAnnotations();
});
board.addEventListener('lostpointercapture', event => {
    if (markDrag?.pointer !== event.pointerId)
        return;
    markDrag = undefined;
    drawAnnotations();
});
board.addEventListener('keydown', event => {
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (horizontal && !event.shiftKey && moveNavigation())
        return;
    const square = event.target.closest('[data-square]');
    const offset = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!square || offset === undefined)
        return;
    event.preventDefault();
    const index = Array.from(board.children).indexOf(square);
    const candidate = board.children[index + offset];
    if (!candidate?.matches('[data-square]') || (Math.abs(offset) === 1 && Math.floor(index / 8) !== Math.floor((index + offset) / 8)))
        return;
    square.tabIndex = -1;
    candidate.tabIndex = 0;
    candidate.focus();
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && focusMode && !dialog.open)
        navigate('focus');
    if (event.defaultPrevented || dialog.open || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey)
        return;
    if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]'))
        return;
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && moveNavigation()) {
        event.preventDefault();
        navigate(event.key === 'ArrowLeft' ? 'prev' : 'next');
    }
});
window.addEventListener('beforeunload', event => {
    if (rep && savedPrefix(rep, trail).length < trail.length + 1)
        event.preventDefault();
});
get('explore-mode').innerHTML = icon('explore') + ' Explore';
get('analysis-mode').innerHTML = icon('analysis') + ' Analysis';
get('practice-mode').innerHTML = icon('practice') + ' Practice';
get('play-mode').innerHTML = icon('engine') + ' Play';
get('add-small').innerHTML = icon('plus');
get('add-repertoire').innerHTML = icon('plus') + ' New repertoire';
get('settings').innerHTML = icon('settings') + ' Settings';
saveButton.innerHTML = icon('save') + ' Save line';
downloadButton.innerHTML = icon('download') + ' Download PGN';
saveButton.disabled = true;
async function loadLibrary() {
    if (libraryLoading || db)
        return;
    libraryLoading = true;
    libraryState = 'loading';
    renderLibrary();
    let opened;
    try {
        opened = await openLibrary();
        const saved = await readLibrary(opened);
        library = saved.sort((a, b) => a.name.localeCompare(b.name));
        db = opened;
        libraryState = 'ready';
        if (mode === 'explore' && rep === emptyRepertoire && !trail.length) {
            const initial = library.find(item => item.id === 'italian') ?? library[0] ?? emptyRepertoire;
            activate(initial);
        }
        else
            renderLibrary();
    }
    catch (error) {
        opened?.close();
        db = undefined;
        libraryState = 'unavailable';
        console.warn('ChessBook could not open the repertoire database.', error);
        renderLibrary();
    }
    finally {
        libraryLoading = false;
    }
}
activate(emptyRepertoire);
void loadLibrary();
