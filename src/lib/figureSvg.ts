import { FIGURE_FONT, type Colour, type Figure, type Shape, type Stroke } from './figure';

/**
 * A figure as an SVG file, with its provenance record inside it.
 *
 * The record sits in the SVG's <metadata>, as the JSON the record is, where
 * any text editor shows it and no viewer draws it. Numbers are written to two
 * decimals, so the same figure is always the same text.
 */

/** The id of the <metadata> element that holds the record, to find it by. */
export const SVG_PROVENANCE_ID = 'lit-orbit-provenance';

export interface SvgOptions {
  /** The figure's title, for screen readers and file browsers. */
  title: string;
  /** A sentence on what it shows. */
  description: string;
  /** The provenance record, as JSON text. */
  provenance: string;
}

export function figureSvg(figure: Figure, options: SvgOptions): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${figure.width}" height="${figure.height}" ` +
      `viewBox="0 0 ${figure.width} ${figure.height}" role="img" aria-labelledby="title desc">`,
    `<title id="title">${escapeXml(options.title)}</title>`,
    `<desc id="desc">${escapeXml(options.description)}</desc>`,
    `<metadata id="${SVG_PROVENANCE_ID}"><![CDATA[${cdata(options.provenance)}]]></metadata>`,
    `<g font-family="${escapeXml(FIGURE_FONT)}">`,
    ...figure.shapes.map(shapeSvg),
    '</g>',
    '</svg>',
    '',
  ];
  return lines.join('\n');
}

function shapeSvg(shape: Shape): string {
  switch (shape.kind) {
    case 'rect':
      return `<rect x="${n(shape.x)}" y="${n(shape.y)}" width="${n(shape.width)}" height="${n(shape.height)}"${fill(shape.fill)}/>`;
    case 'circle':
      return (
        `<circle cx="${n(shape.cx)}" cy="${n(shape.cy)}" r="${n(shape.r)}"` +
        (shape.fill ? fill(shape.fill) : ' fill="none"') +
        stroke(shape.stroke) +
        (shape.opacity === undefined ? '' : ` opacity="${n(shape.opacity)}"`) +
        '/>'
      );
    case 'line':
      return `<line x1="${n(shape.x1)}" y1="${n(shape.y1)}" x2="${n(shape.x2)}" y2="${n(shape.y2)}"${stroke(shape.stroke)}/>`;
    case 'text': {
      const squeeze =
        shape.fitWidth !== undefined && shape.width > shape.fitWidth
          ? ` textLength="${n(shape.fitWidth)}" lengthAdjust="spacingAndGlyphs"`
          : '';
      return (
        `<text x="${n(shape.x)}" y="${n(shape.y)}" font-size="${n(shape.size)}"` +
        (shape.weight === 400 ? '' : ` font-weight="${shape.weight}"`) +
        (shape.anchor === 'start' ? '' : ` text-anchor="${shape.anchor}"`) +
        fill(shape.fill) +
        squeeze +
        `>${escapeXml(shape.text)}</text>`
      );
    }
  }
}

function fill(colour: Colour): string {
  return ` fill="${hex(colour)}"` + (colour.a < 1 ? ` fill-opacity="${n(colour.a)}"` : '');
}

function stroke(value: Stroke | undefined): string {
  if (!value) return '';
  return (
    ` stroke="${hex(value.colour)}" stroke-width="${n(value.width)}"` +
    (value.colour.a < 1 ? ` stroke-opacity="${n(value.colour.a)}"` : '') +
    (value.dash ? ` stroke-dasharray="${value.dash.map(n).join(' ')}"` : '')
  );
}

function hex({ r, g, b }: Colour): string {
  return '#' + [r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('');
}

/** A number to two decimals, without trailing zeros, and never "-0". */
export function n(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** CDATA ends at the first `]]>`, so one in the text is split across two sections. */
function cdata(text: string): string {
  return text.replace(/]]>/g, ']]]]><![CDATA[>');
}

/** The provenance record of an SVG written here, or `null` when it holds none. */
export function readSvgProvenance(svg: string): string | null {
  const match = new RegExp(`<metadata id="${SVG_PROVENANCE_ID}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></metadata>`).exec(svg);
  return match ? match[1].replace(/]]]]><!\[CDATA\[>/g, ']]>') : null;
}
