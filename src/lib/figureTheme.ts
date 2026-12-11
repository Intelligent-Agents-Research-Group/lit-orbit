import { CATEGORY_COLOUR_TOKENS, CATEGORY_OVERFLOW_TOKEN } from '../config/defaults';
import type { Appearance } from './appearance';
import { FIGURE_FONT, type Colour, type FigureMeasure, type FigureTheme } from './figure';
import { readToken } from './theme';

/**
 * A colour as CSS writes it - `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or
 * `rgba()` - as channels and an alpha. Those are the forms tokens.css uses;
 * anything else reads as `null`.
 */
export function parseColour(css: string): Colour | null {
  const value = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex && [3, 6, 8].includes(hex.length)) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const channel = (at: number) => Number.parseInt(full.slice(at, at + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: full.length === 8 ? channel(6) / 255 : 1 };
  }
  const functional = /^rgba?\(([^)]*)\)$/.exec(value)?.[1];
  if (functional) {
    const parts = functional.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    // A percentage is of 255 for a channel and of 1 for the alpha.
    const read = (part: string, whole: number) =>
      part.endsWith('%') ? (Number.parseFloat(part) / 100) * whole : Number.parseFloat(part);
    const [r, g, b] = parts.slice(0, 3).map((part) => read(part, 255));
    const a = parts[3] === undefined ? 1 : read(parts[3], 1);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r, g, b, a };
  }
  return null;
}

/**
 * The figure's colours and sizes, read from the tokens of the palette asked
 * for, whichever one the page is showing.
 *
 * The page is switched to that palette, read and switched back in one go,
 * before the browser paints again, so nothing on screen changes.
 */
export function readFigureTheme(palette: Appearance): FigureTheme {
  const root = document.documentElement;
  const before = root.dataset.theme;
  root.dataset.theme = palette;
  try {
    const colour = (token: string): Colour => {
      const value = readToken(token);
      const parsed = parseColour(value);
      if (!parsed) throw new Error(`The colour token ${token} reads "${value}", which a figure cannot be painted in.`);
      return parsed;
    };
    const number = (token: string, fallback: number) => {
      const parsed = Number.parseFloat(readToken(token));
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    return {
      bg: colour('--orbit-bg'),
      ringLine: colour('--orbit-ring-line'),
      ringLineStrong: colour('--orbit-ring-line-strong'),
      ringLabel: colour('--orbit-ring-label'),
      wedgeLine: colour('--orbit-wedge-line'),
      wedgeLabel: colour('--orbit-wedge-label'),
      centreFill: colour('--orbit-centre-fill'),
      centreText: colour('--orbit-centre-text'),
      dotOutline: colour('--orbit-dot-outline'),
      text: colour('--color-text'),
      textMuted: colour('--color-text-muted'),
      dotNearMissAlpha: number('--orbit-dot-near-miss-alpha', 0.5),
      categoryColours: CATEGORY_COLOUR_TOKENS.map(colour),
      categoryOverflow: colour(CATEGORY_OVERFLOW_TOKEN),
      textXs: number('--text-xs', 11),
      textSm: number('--text-sm', 12),
    };
  } finally {
    if (before === undefined) delete root.dataset.theme;
    else root.dataset.theme = before;
  }
}

/** Measure text in the figure's font, on a canvas of its own. */
export function canvasMeasure(): FigureMeasure {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('This browser cannot measure text, so the figure cannot be laid out.');
  const widths = new Map<string, number>();
  return (text, size, weight) => {
    const key = `${weight}|${size}|${text}`;
    let width = widths.get(key);
    if (width === undefined) {
      context.font = `${weight} ${size}px ${FIGURE_FONT}`;
      width = context.measureText(text).width;
      widths.set(key, width);
    }
    return width;
  };
}
