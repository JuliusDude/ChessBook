import { Chess, DEFAULT_POSITION } from 'chess.js';
import { orderedChildren, play, replay, ROOT, toUci } from './model.js';
import { validatePosition } from './position.js';
function pgnDocument(name, moves, result = '*', start = DEFAULT_POSITION) {
    const event = name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/["\\]/g, '\\$&');
    const lines = [];
    let line = '';
    for (const word of (moves ? `${moves} ${result}` : result).split(/\s+/)) {
        if (line && line.length + word.length + 1 > 79) {
            lines.push(line);
            line = '';
        }
        line += line ? ` ${word}` : word;
    }
    lines.push(line);
    const setupTags = start === DEFAULT_POSITION ? '' : `\n[SetUp "1"]\n[FEN "${start}"]`;
    return `[Event "${event}"]
[Site "?"]
[Date "????.??.??"]
[Round "?"]
[White "?"]
[Black "?"]
[Result "${result}"]${setupTags}

${lines.join('\n')}
`;
}
export function repertoirePgn(rep) {
    const game = new Chess();
    function moveText(id, startsVariation) {
        const number = game.moveNumber();
        const prefix = game.turn() === 'w' ? `${number}. ` : startsVariation ? `${number}... ` : '';
        const node = rep.nodes[id];
        const san = play(game, node.uci).san;
        const comment = node.label?.replace(/[{}\r\n]/g, ' ').trim();
        return prefix + san + (comment ? ` {${comment}}` : '');
    }
    function continuation(id) {
        const [main, ...alternatives] = orderedChildren(rep.nodes[id]);
        if (!main)
            return '';
        const primary = moveText(main, false);
        game.undo();
        const variations = alternatives.map(alternative => {
            const first = moveText(alternative, true);
            const tail = continuation(alternative);
            game.undo();
            return ` (${first}${tail})`;
        });
        play(game, rep.nodes[main].uci);
        const tail = continuation(main);
        game.undo();
        return ` ${primary}${variations.join('')}${tail}`;
    }
    return pgnDocument(rep.name, continuation(ROOT).trim());
}
export function analysisPgn(path, name = 'ChessBook Analysis', start = DEFAULT_POSITION) {
    const game = replay(path, start);
    let result = '*';
    if (game.isCheckmate())
        result = game.turn() === 'w' ? '0-1' : '1-0';
    else if (game.isDraw())
        result = '1/2-1/2';
    const moves = game.history({ verbose: true }).map((move, index) => {
        const number = move.before.split(' ')[5];
        return move.color === 'w' ? `${number}. ${move.san}` : index === 0 ? `${number}... ${move.san}` : move.san;
    }).join(' ');
    return pgnDocument(name, moves, result, start);
}
export function importPgn(text) {
    if (!text.trim())
        throw new Error('The PGN file is empty.');
    const game = new Chess();
    game.loadPgn(text.replace(/^\uFEFF/, ''));
    const history = game.history({ verbose: true });
    const start = validatePosition(history[0]?.before ?? game.getHeaders().FEN ?? DEFAULT_POSITION);
    if (!history.length && !game.getHeaders().FEN)
        throw new Error('The PGN file does not contain any moves or a starting position.');
    return { start, path: history.map(toUci) };
}
