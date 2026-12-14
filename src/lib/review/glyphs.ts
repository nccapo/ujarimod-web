import type { Cls } from './classify'

// The marks of game review: a coloured disc with a white sign for every
// class, drawn here on a 32×32 grid. They are plain SVG strings so the same
// drawing serves the page (React) and the board (a chessground custom
// shape on the move's square).

/** The colour of each class: green for good moves, warm to red for errors, all in the Chessing palette. */
export const clsColor: Record<Cls, string> = {
  brilliant: '#26B39B',
  great: '#5B8FD0',
  best: '#76AE3C',
  excellent: '#8DBA4F',
  good: '#8EA77B',
  book: '#B58B62',
  inaccuracy: '#E5B53A',
  mistake: '#EB8A38',
  miss: '#E26A57',
  blunder: '#D23E2C',
}

/** The class in words, for the move list, the table and the coach. */
export const clsLabel: Record<Cls, string> = {
  brilliant: 'ბრწყინვალე',
  great: 'დიდებული',
  best: 'საუკეთესო',
  excellent: 'შესანიშნავი',
  good: 'კარგი',
  book: 'თეორია',
  inaccuracy: 'უზუსტობა',
  mistake: 'შეცდომა',
  miss: 'აცდენა',
  blunder: 'უხეში შეცდომა',
}

/** The PGN glyph of a class, for the move list's screen-reader text and the export. */
export const clsNag: Partial<Record<Cls, string>> = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' }

const W = 'fill="#fff"'
const S = 'fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"'

// "!" as a bar and a dot, placed at x.
const bang = (x: number) => `<rect x="${x - 1.9}" y="7.5" width="3.8" height="11" rx="1.9" ${W}/><circle cx="${x}" cy="23" r="2.2" ${W}/>`
// "?" as a hook and a dot, placed at x, scaled by k.
const query = (x: number, k = 1) =>
  `<g transform="translate(${x} 0) scale(${k} 1)"><path d="M-3.6 11.6a3.8 3.8 0 1 1 5.3 3.5c-1.1.5-1.7 1.3-1.7 2.5v1" ${S} stroke-width="3.4"/></g><circle cx="${x}" cy="23.2" r="2.1" ${W}/>`

const signs: Record<Cls, string> = {
  brilliant: bang(12.3) + bang(19.7),
  great: bang(16),
  best: `<path d="M16 8.2L18.17 13.81L24.18 14.14L19.52 17.94L21.05 23.76L16 20.5L10.95 23.76L12.48 17.94L7.82 14.14L13.83 13.81Z" ${W} stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>`,
  excellent: `<path d="M9.2 15h3.3v8.6H9.2z" ${W}/><path d="M13.8 15l3.6-5.7c.7-1 2.3-.6 2.3.7v3.4h3.6c1.3 0 2.2 1.2 1.9 2.4l-1.2 6c-.2 1-1.1 1.8-2.2 1.8h-8z" ${W}/>`,
  good: `<path d="M9.5 16.5l4.4 4.4 8.6-9.4" ${S} stroke-width="3.4"/>`,
  book: `<path d="M7.5 10.3c3-.9 5.9-.6 8.5 1.1v12.2c-2.6-1.6-5.5-2-8.5-1.1z" ${W}/><path d="M24.5 10.3c-3-.9-5.9-.6-8.5 1.1v12.2c2.6-1.6 5.5-2 8.5-1.1z" ${W} opacity=".82"/>`,
  inaccuracy: query(12.4, 0.92) + bang(20.6),
  mistake: query(16.4),
  miss: `<path d="M11 11l10 10M21 11L11 21" ${S} stroke-width="3.6"/>`,
  blunder: query(11.6, 0.9) + query(20.6, 0.9),
}

/** glyph is a class's mark as the inside of a 32×32 SVG. */
export function glyph(cls: Cls): string {
  return `<circle cx="16" cy="16" r="15" fill="${clsColor[cls]}"/><circle cx="16" cy="16" r="14.2" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="1.6"/>${signs[cls]}`
}

/**
 * boardBadge is a class's mark for a chessground custom shape: drawn in the
 * square's 100×100 units (0,0 its top-left corner), it sits over the
 * top-right corner with a soft shadow.
 */
export function boardBadge(cls: Cls): string {
  return `<g transform="translate(66 -8) scale(1.25)"><circle cx="16" cy="17.4" r="15" fill="#000" opacity=".28"/>${glyph(cls)}</g>`
}
