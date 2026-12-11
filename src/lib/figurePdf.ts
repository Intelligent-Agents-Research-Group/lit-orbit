import type { Colour, Figure, Shape, Stroke } from './figure';
import { n } from './figureSvg';

/**
 * A figure as a one-page PDF, with its provenance record attached.
 *
 * Written by hand rather than with a PDF library, because a figure needs very
 * little of PDF - circles, lines, rectangles and one line of text at a time -
 * and because every byte of the file then follows from the figure alone: no
 * creation date, no random id, so the same figure is always the same file.
 *
 * The record is attached as `provenance.json`, which PDF readers list among
 * the document's attachments, and the document's subject names the batch it
 * was drawn from.
 *
 * Text is set in Helvetica, which every PDF reader has, so no font is
 * embedded. Helvetica's encoding only covers Western European letters: a
 * character beyond it (Greek, Chinese, most emoji) is written as "?". An SVG
 * keeps every character.
 */

/** The name the record is attached under. */
export const PDF_PROVENANCE_NAME = 'provenance.json';

/** A pixel of the figure is a CSS pixel: three quarters of a point. */
const POINTS_PER_PIXEL = 0.75;
/** How far a Bézier control point sits along the tangent, in radii, for a quarter circle. */
const KAPPA = 0.5522847498;

export interface PdfOptions {
  title: string;
  /** One line on where the figure came from, the document's subject. */
  subject: string;
  /** The provenance record, as JSON text. */
  provenance: string;
  /** The tool, the document's creator. */
  creator: string;
}

export function figurePdf(figure: Figure, options: PdfOptions): Uint8Array {
  const alphas = new Map<string, string>();
  const graphicsState = (fillAlpha: number, strokeAlpha: number): string => {
    const key = `${n(fillAlpha)} ${n(strokeAlpha)}`;
    let name = alphas.get(key);
    if (!name) {
      name = 'G' + alphas.size;
      alphas.set(key, name);
    }
    return name;
  };

  const content = [
    // Flip to the figure's own coordinates - y down, in pixels - so shapes are
    // written as they are drawn. Text flips itself back (see `text`).
    `${n(POINTS_PER_PIXEL)} 0 0 ${n(-POINTS_PER_PIXEL)} 0 ${n(figure.height * POINTS_PER_PIXEL)} cm`,
    ...figure.shapes.map((shape) => shapePdf(shape, graphicsState)),
  ].join('\n');

  const attachment = new TextEncoder().encode(options.provenance);
  const width = n(figure.width * POINTS_PER_PIXEL);
  const height = n(figure.height * POINTS_PER_PIXEL);
  const states = [...alphas].map(([key, name]) => {
    const [fillAlpha, strokeAlpha] = key.split(' ');
    return { name, body: `<< /Type /ExtGState /ca ${fillAlpha} /CA ${strokeAlpha} >>` };
  });
  const firstState = 10;

  const objects: PdfObject[] = [
    /* 1 */ `<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [${text16(PDF_PROVENANCE_NAME)} 6 0 R] >> >> /AF [6 0 R] >>`,
    /* 2 */ '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    /* 3 */ `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R ` +
      `/Resources << /Font << /F400 7 0 R /F600 8 0 R >> /ExtGState << ${states
        .map((state, index) => `/${state.name} ${firstState + index} 0 R`)
        .join(' ')} >> >> >>`,
    /* 4 */ { entries: '', stream: ascii(content) },
    /* 5 */ {
      entries: `/Type /EmbeddedFile /Subtype /application#2Fjson /Params << /Size ${attachment.length} >> `,
      stream: attachment,
    },
    /* 6 */ `<< /Type /Filespec /F ${text16(PDF_PROVENANCE_NAME)} /UF ${text16(PDF_PROVENANCE_NAME)} ` +
      `/EF << /F 5 0 R /UF 5 0 R >> /AFRelationship /Supplement ` +
      `/Desc ${text16('Where this figure came from: the batch, every setting, and the counts it shows')} >>`,
    /* 7 */ '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    /* 8 */ '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    /* 9 */ `<< /Title ${text16(options.title)} /Subject ${text16(options.subject)} ` +
      `/Creator ${text16(options.creator)} /Producer ${text16(options.creator)} >>`,
    ...states.map((state) => state.body),
  ];
  return assemble(objects, 1, 9);
}

/** A dictionary, or a stream: its dictionary's entries (all but /Length) and its bytes. */
type PdfObject = string | { entries: string; stream: Uint8Array };

type StateName = (fillAlpha: number, strokeAlpha: number) => string;

function shapePdf(shape: Shape, state: StateName): string {
  switch (shape.kind) {
    case 'rect':
      return paint(
        state,
        shape.fill,
        undefined,
        1,
        `${n(shape.x)} ${n(shape.y)} ${n(shape.width)} ${n(shape.height)} re`,
      );
    case 'circle':
      return paint(state, shape.fill, shape.stroke, shape.opacity ?? 1, circlePath(shape.cx, shape.cy, shape.r));
    case 'line':
      return paint(
        state,
        undefined,
        shape.stroke,
        1,
        `${n(shape.x1)} ${n(shape.y1)} m ${n(shape.x2)} ${n(shape.y2)} l`,
      );
    case 'text': {
      const x = shape.anchor === 'middle' ? shape.x - Math.min(shape.width, shape.fitWidth ?? Infinity) / 2 : shape.x;
      const squeeze =
        shape.fitWidth !== undefined && shape.width > shape.fitWidth
          ? `${n((shape.fitWidth / shape.width) * 100)} Tz `
          : '';
      return (
        `q /${state(shape.fill.a, 1)} gs ${rgb(shape.fill)} rg BT /F${shape.weight} ${n(shape.size)} Tf ${squeeze}` +
        `1 0 0 -1 ${n(x)} ${n(shape.y)} Tm ${winAnsiHex(shape.text)} Tj ET Q`
      );
    }
  }
}

/** One path, filled and/or stroked, in a graphics state of its own. */
function paint(state: StateName, fill: Colour | undefined, stroke: Stroke | undefined, opacity: number, path: string) {
  const parts = [`q /${state((fill?.a ?? 1) * opacity, (stroke?.colour.a ?? 1) * opacity)} gs`];
  if (fill) parts.push(`${rgb(fill)} rg`);
  if (stroke) {
    parts.push(`${rgb(stroke.colour)} RG ${n(stroke.width)} w`);
    if (stroke.dash) parts.push(`[${stroke.dash.map(n).join(' ')}] 0 d`);
  }
  parts.push(path, fill && stroke ? 'B' : fill ? 'f' : 'S', 'Q');
  return parts.join(' ');
}

/** A circle as four Bézier quarters, starting at its rightmost point. */
function circlePath(cx: number, cy: number, r: number): string {
  const k = r * KAPPA;
  return [
    `${n(cx + r)} ${n(cy)} m`,
    `${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c`,
    `${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c`,
    `${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c`,
    `${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c`,
    'h',
  ].join(' ');
}

function rgb({ r, g, b }: Colour): string {
  return [r, g, b].map((channel) => n(channel / 255)).join(' ');
}

/** The characters Windows-1252 puts in 0x80-0x9F; the rest of it is Latin-1. */
const WIN_ANSI_HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';

/** Text as a hex string in Helvetica's encoding; a character it lacks becomes "?". */
export function winAnsiHex(text: string): string {
  let hex = '';
  for (const character of text) {
    const code = character.codePointAt(0) ?? 63;
    const high = WIN_ANSI_HIGH.indexOf(character);
    const byte =
      code >= 0x20 && code < 0x7f
        ? code
        : code >= 0xa0 && code <= 0xff
          ? code
          : high >= 0 && !'\u0081\u008D\u008F\u0090\u009D'.includes(character)
            ? 0x80 + high
            : 0x3f;
    hex += byte.toString(16).padStart(2, '0');
  }
  return `<${hex}>`;
}

/** Text as a UTF-16 hex string, which PDF takes for any text outside a page: names, the title. */
function text16(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i += 1) hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

function ascii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0x7f;
  return bytes;
}

/** Number the objects from 1, then write them, the cross-reference table and the trailer. */
function assemble(objects: PdfObject[], root: number, info: number) {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    length += bytes.length;
  };
  // The second line's bytes above 127 tell a file transfer the file is binary.
  push(ascii('%PDF-1.7\n'));
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(length);
    if (typeof object === 'string') {
      push(ascii(`${index + 1} 0 obj\n${object}\nendobj\n`));
    } else {
      push(ascii(`${index + 1} 0 obj\n<< ${object.entries}/Length ${object.stream.length} >>\nstream\n`));
      push(object.stream);
      push(ascii('\nendstream\nendobj\n'));
    }
  });

  const xref = length;
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  push(
    ascii(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}` +
        `trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
    ),
  );

  const file = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}
