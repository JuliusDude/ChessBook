const paths = {
  explore: '<circle cx="12" cy="12" r="9"/><path d="m15.7 8.3-2 5.4-5.4 2 2-5.4z"/>',
  analysis: '<path d="M4 4v16h16M8 16l4-5 3 2 5-7"/><circle cx="20" cy="6" r="1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  focus: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="3"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
  trophy: '<path d="M8 3h8v8a4 4 0 1 1-8 0V3Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 4v4m-4 1h8"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  shuffle: '<path d="M3 6h3c4 0 7 12 11 12h4m-4-4 4 4-4 4M3 18h3c1.5 0 2.8-1.8 4-4m4-4c1-2 2-4 3-4h4m-4-4 4 4-4 4"/>',
  practice: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  save: '<path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z"/><path d="M12 7v5m-2.5-2.5h5"/>',
  tree: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10m2-3h2a8 8 0 0 0 8-5"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 4 16 4 16 0V5M4 12v7c0 4 16 4 16 0v-7"/>',
  engine: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/><path d="M10 10h4v4h-4z"/>',
  first: '<path d="M5 6v12m13-12-7 6 7 6"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  last: '<path d="M19 6v12M6 6l7 6-7 6"/>',
  flip: '<path d="M5 8h14m-4-4 4 4-4 4M19 16H5m4-4-4 4 4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 4 2 2v4l4 3 3-1 3 1 4-3v-4l2-2-2-4-3-1-1-3Z"/>',
  star: '<path d="m12 3 2.7 5.5 6 .8-4.4 4.3 1 6-5.3-2.9-5.3 3 1-6-4.4-4.4 6-.8z"/>',
  edit: '<path d="m5 16-1 4 4-1L19 8l-3-3ZM14 7l3 3"/>',
  hint: '<path d="M9 18h6m-5 3h4m1-6c0-2 3-3 3-7a6 6 0 0 0-12 0c0 4 3 5 3 7"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>'
};

export type Icon = keyof typeof paths;
export function icon(name: Icon) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export const pieceUrl = (color: string, kind: string) => `./pieces/${color}${kind.toUpperCase()}.svg`;
export const countLabel = (number: number, noun: string) => `${number} ${noun}${number === 1 ? '' : 's'}`;
export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function iconButton(name: Icon, label: string, data: string, disabled = false) {
  return `<button class="icon-button" type="button" aria-label="${label}" title="${label}" ${data} ${disabled ? 'disabled' : ''}>${icon(name)}</button>`;
}
