import type { Square } from 'chess.js';

type Point = { x: number; y: number };
export type Arrow = { from: Square; to: Square };

const files = 'abcdefgh';

function center(square: Square, whiteBottom: boolean): Point {
  const x = files.indexOf(square[0]) + 0.5;
  const y = 8.5 - Number(square[1]);
  return whiteBottom ? { x, y } : { x: 8 - x, y: 8 - y };
}

function arrowRoute({ from, to }: Arrow, whiteBottom: boolean) {
  const start = center(from, whiteBottom);
  const end = center(to, whiteBottom);
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (dx === 1 && dy === 2) return { start, end, corner: { x: start.x, y: end.y } };
  if (dx === 2 && dy === 1) return { start, end, corner: { x: end.x, y: start.y } };
  return { start, end };
}

function offsetToward(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return {
    x: from.x + (to.x - from.x) * distance / length,
    y: from.y + (to.y - from.y) * distance / length
  };
}

const coordinates = ({ x, y }: Point) => `${x.toFixed(3)},${y.toFixed(3)}`;

export function arrowShape(arrow: Arrow, whiteBottom: boolean) {
  const { start, end, corner } = arrowRoute(arrow, whiteBottom);
  const tail = offsetToward(start, corner ?? end, 0.1);
  const tip = offsetToward(end, corner ?? start, 0.07);
  const base = offsetToward(tip, corner ?? start, 0.33);
  const neck = offsetToward(tip, base, 0.24);
  const halfWidth = 0.23;
  const x = (tip.y - base.y) * halfWidth / 0.33;
  const y = (base.x - tip.x) * halfWidth / 0.33;
  const bend = corner ? ` L${coordinates(offsetToward(corner, start, 0.22))}
    Q${coordinates(corner)} ${coordinates(offsetToward(corner, end, 0.22))}` : '';

  return {
    shaft: `M${coordinates(tail)}${bend} L${coordinates(neck)}`,
    head: `M${coordinates(tip)} L${coordinates({ x: base.x + x, y: base.y + y })}
      L${coordinates({ x: base.x - x, y: base.y - y })} Z`
  };
}

function arrowMarkup(arrow: Arrow, whiteBottom: boolean, preview = false) {
  const { shaft, head } = arrowShape(arrow, whiteBottom);
  return `<g class="board-arrow${preview ? ' preview' : ''}">
    <path class="arrow-shaft" d="${shaft}"/><path class="arrow-head" d="${head}"/>
  </g>`;
}

export function renderAnnotations(
  overlay: SVGElement, whiteBottom: boolean, marks: Set<Square>, arrows: Iterable<Arrow>, preview?: Arrow
) {
  const squares = [...marks].map(square => {
    const { x, y } = center(square, whiteBottom);
    return `<rect class="square-mark" x="${x - 0.46}" y="${y - 0.46}" width=".92" height=".92" rx=".08"/>`;
  });
  const lines = [...arrows].map(arrow => arrowMarkup(arrow, whiteBottom));
  overlay.innerHTML = squares.join('') + lines.join('') + (preview ? arrowMarkup(preview, whiteBottom, true) : '');
}
