import type { Square } from 'chess.js';

type Point = { x: number; y: number };
export type Arrow = { from: Square; to: Square };

const files = 'abcdefgh';

function center(square: Square, whiteBottom: boolean): Point {
  const x = files.indexOf(square[0]) + 0.5;
  const y = 8.5 - Number(square[1]);
  return whiteBottom ? { x, y } : { x: 8 - x, y: 8 - y };
}

export function arrowPoints({ from, to }: Arrow, whiteBottom: boolean) {
  const start = center(from, whiteBottom);
  const end = center(to, whiteBottom);
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  const points = [start];
  if (dx === 1 && dy === 2) points.push({ x: start.x, y: end.y });
  if (dx === 2 && dy === 1) points.push({ x: end.x, y: start.y });
  points.push(end);
  return points.map(({ x, y }) => `${x},${y}`).join(' ');
}

export function renderAnnotations(
  overlay: SVGElement, whiteBottom: boolean, marks: Set<Square>, arrows: Iterable<Arrow>, preview?: Arrow
) {
  const squares = [...marks].map(square => {
    const { x, y } = center(square, whiteBottom);
    return `<rect class="square-mark" x="${x - 0.43}" y="${y - 0.43}" width=".86" height=".86" rx=".1"/>`;
  });
  const lines = [...arrows].map(arrow => `<polyline class="board-arrow" points="${arrowPoints(arrow, whiteBottom)}"/>`);
  overlay.innerHTML = `<defs><marker id="arrow-tip" viewBox="0 0 4 4" refX="3.55" refY="2" markerWidth="3" markerHeight="3" orient="auto">
    <path d="M0 .15 4 2 0 3.85 1.1 2Z" fill="currentColor"/></marker></defs>
    ${squares.join('')}${lines.join('')}
    ${preview ? `<polyline class="board-arrow preview" points="${arrowPoints(preview, whiteBottom)}"/>` : ''}`;
}
