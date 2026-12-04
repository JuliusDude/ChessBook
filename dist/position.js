import { Chess, DEFAULT_POSITION } from 'chess.js';
const files = 'abcdefgh';
export const castling = [
    { flag: 'K', king: 'e1', rook: 'h1', color: 'w', label: 'White O-O' },
    { flag: 'Q', king: 'e1', rook: 'a1', color: 'w', label: 'White O-O-O' },
    { flag: 'k', king: 'e8', rook: 'h8', color: 'b', label: 'Black O-O' },
    { flag: 'q', king: 'e8', rook: 'a8', color: 'b', label: 'Black O-O-O' }
];
export class PositionSetup {
    pieces = new Map();
    turn;
    rights;
    constructor(fen = DEFAULT_POSITION) {
        const game = new Chess(fen);
        this.turn = game.turn();
        this.rights = new Set(fen.split(' ')[2].replace('-', ''));
        for (const rank of game.board()) {
            for (const piece of rank)
                if (piece)
                    this.pieces.set(piece.square, piece);
        }
    }
    canCastle(option) {
        const king = this.pieces.get(option.king);
        const rook = this.pieces.get(option.rook);
        return king?.type === 'k' && king.color === option.color && rook?.type === 'r' && rook.color === option.color;
    }
    set(square, piece) {
        if (piece)
            this.pieces.set(square, piece);
        else
            this.pieces.delete(square);
        for (const option of castling) {
            if (!this.canCastle(option))
                this.rights.delete(option.flag);
        }
    }
    fen() {
        const ranks = [];
        for (let rank = 8; rank >= 1; rank--) {
            let row = '';
            for (const file of files) {
                const piece = this.pieces.get(`${file}${rank}`);
                row += piece ? (piece.color === 'w' ? piece.type.toUpperCase() : piece.type) : '1';
            }
            ranks.push(row.replace(/1+/g, empty => String(empty.length)));
        }
        const rights = castling.filter(option => this.rights.has(option.flag) && this.canCastle(option)).map(option => option.flag).join('');
        return `${ranks.join('/')} ${this.turn} ${rights || '-'} - 0 1`;
    }
}
export function validatePosition(fen) {
    const game = new Chess(fen);
    const pieces = game.board().flat().filter(piece => piece !== null);
    for (const side of ['w', 'b']) {
        const own = pieces.filter(piece => piece.color === side);
        if (own.length > 16 || own.filter(piece => piece.type === 'p').length > 8) {
            throw new Error('Each side can have at most 16 pieces, including at most 8 pawns.');
        }
    }
    const reverse = game.fen().split(' ');
    reverse[1] = game.turn() === 'w' ? 'b' : 'w';
    reverse[3] = '-';
    if (new Chess(reverse.join(' ')).isCheck())
        throw new Error('The side that just moved cannot be in check.');
    return game.fen();
}
