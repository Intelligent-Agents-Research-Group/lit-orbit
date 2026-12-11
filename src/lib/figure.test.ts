import { describe, expect, it } from 'vitest';
import type { ColumnMapping } from '../data/model';
import { buildDataset, readDataset, studiesFrom } from './dataset';
import { drawFigure, type Colour, type FigureMeasure, type FigureTheme } from './figure';
import { PDF_PROVENANCE_NAME, winAnsiHex } from './figurePdf';
import { readSvgProvenance } from './figureSvg';
import { parseColour } from './figureTheme';
import { computeOrbitModel } from './layout';
import type { FilterState } from './matching';
import type { RawRow } from './parse';
import { batchFingerprint, PROVENANCE_KIND, TOOL_VERSION, type ProvenanceInput } from './provenance';
import { figureFile, type FigureFormat } from './saveFigure';

/**
 * A saved figure: drawn the same way every time, and carrying a record of
 * where it came from that matches what it shows. The batch is invented.
 */

const RAW: RawRow[] = [
  { Title: 'Alpha', Tier: 1, Role: 'Tutor', Outcome: 'Positive', Level: 'CS1' },
  { Title: 'Beta', Tier: 2, Role: 'Tutor', Outcome: 'Mixed', Level: 'CS2' },
  { Title: 'Gamma', Tier: 2, Role: 'Grader', Outcome: 'Positive', Level: 'CS1' },
  { Title: 'Delta', Tier: 3, Role: 'Grader', Outcome: 'Negative', Level: 'CS2' },
  { Title: 'Épsilon', Tier: 5, Role: 'Pair programmer', Outcome: 'Positive', Level: 'CS1' },
];

const MAPPING: ColumnMapping = {
  labelKey: 'Title',
  wedgeKey: 'Role',
  colourKey: 'Outcome',
  sizeKey: null,
  tierKey: 'Tier',
};

const ink = (a = 1): Colour => ({ r: 29, g: 36, b: 48, a });

const THEME: FigureTheme = {
  bg: { r: 244, g: 242, b: 236, a: 1 },
  ringLine: ink(0.14),
  ringLineStrong: { r: 63, g: 78, b: 158, a: 0.5 },
  ringLabel: ink(0.95),
  wedgeLine: ink(0.07),
  wedgeLabel: ink(0.78),
  centreFill: { r: 63, g: 78, b: 158, a: 1 },
  centreText: { r: 255, g: 255, b: 255, a: 1 },
  dotOutline: ink(),
  text: ink(),
  textMuted: ink(0.6),
  dotNearMissAlpha: 0.5,
  categoryColours: [
    { r: 15, g: 139, b: 108, a: 1 },
    { r: 210, g: 88, b: 42, a: 1 },
  ],
  categoryOverflow: { r: 184, g: 190, b: 198, a: 1 },
  textXs: 11,
  textSm: 12,
};

/** Half an em per character: enough to lay text out, and the same on every machine. */
const MEASURE: FigureMeasure = (text, size) => [...text].length * size * 0.5;

function input(filters: FilterState = {}, raw: RawRow[] = RAW, name = 'batch.csv'): ProvenanceInput {
  const batch = buildDataset(name, raw, 'file');
  const dataset = readDataset(batch, batch.rules);
  const model = computeOrbitModel({
    dataset,
    studies: studiesFrom(dataset, MAPPING),
    mapping: MAPPING,
    filters,
    tierRules: [],
    tierSource: 'column',
  });
  return {
    batch,
    columnRules: batch.rules,
    mapping: MAPPING,
    filterKeys: ['Level', 'Outcome'],
    filters,
    tierSource: 'column',
    tierRules: [],
    courseName: 'Intro programming',
    centreLabel: 'Intro programming',
    model,
    toolUrl: 'https://example.org/lit-orbit/',
  };
}

const save = (format: FigureFormat, from = input()) => figureFile(from, 'Outcome', format, 'light', THEME, MEASURE);
const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const latin1 = (data: Uint8Array) => Array.from(data, (byte) => String.fromCharCode(byte)).join('');

describe('saving the same figure twice', () => {
  it.each(['svg', 'pdf'] as const)('writes the same %s file and record, byte for byte', async (format) => {
    const first = await save(format);
    const second = await save(format);
    expect(await bytes(second.blob)).toEqual(await bytes(first.blob));
    expect(await bytes(second.recordFile.blob)).toEqual(await bytes(first.recordFile.blob));
  });

  it('writes beside the figure the same record the figure holds', async () => {
    const file = await save('svg');
    expect(file.recordFile.name).toBe('batch-orbit-provenance.json');
    expect(await file.recordFile.blob.text()).toBe(readSvgProvenance(await file.blob.text()));
  });

  it('records the palette it was drawn in, and paints in it', async () => {
    const dark: FigureTheme = { ...THEME, bg: { r: 16, g: 20, b: 27, a: 1 } };
    const light = await save('svg');
    const drawnDark = await figureFile(input(), 'Outcome', 'svg', 'dark', dark, MEASURE);
    expect(light.record.figure.palette).toBe('light');
    expect(drawnDark.record.figure.palette).toBe('dark');
    expect(await drawnDark.blob.text()).toContain('fill="#10141b"');
    expect(await light.blob.text()).not.toContain('#10141b');
  });

  it('writes a different file when a setting changes', async () => {
    const plain = await save('svg');
    const filtered = await save('svg', input({ Level: ['CS1'] }));
    expect(await filtered.blob.text()).not.toBe(await plain.blob.text());
  });
});

describe('the provenance record', () => {
  it('names the tool, the batch and every setting', async () => {
    const { record } = await save('svg', input({ Level: ['CS1'], Outcome: [] }));
    expect(record).toMatchObject({
      kind: PROVENANCE_KIND,
      tool: { name: 'Lit Orbit', version: TOOL_VERSION, url: 'https://example.org/lit-orbit/' },
      batch: { name: 'batch.csv', studies: 5, columns: ['Title', 'Tier', 'Role', 'Outcome', 'Level'] },
      settings: {
        courseName: 'Intro programming',
        mapping: MAPPING,
        filters: { Level: ['CS1'] },
        tierSource: 'column',
      },
      figure: { format: 'svg', palette: 'light', spin: 0 },
    });
    expect(Object.keys(record.settings.columnRules)).toEqual(record.batch.columns);
  });

  it('counts what the figure draws', async () => {
    const { record } = await save('svg', input({ Level: ['CS1'] }));
    expect(record.counts).toMatchObject({ studies: 5, drawn: 3, fullMatches: 3, nearMisses: 0, notDrawn: 2 });
    expect(record.counts.byTier).toEqual({ 1: 1, 2: 1, 3: 0, 4: 0, 5: 1 });
    expect(record.counts.byWedge).toEqual({ Grader: 1, 'Pair programmer': 1, Tutor: 1 });
    expect(Object.values(record.counts.byColour).reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it('fingerprints the table, not the file name', async () => {
    const original = await batchFingerprint(input().batch);
    expect(original).toMatch(/^[0-9a-f]{64}$/);
    expect(await batchFingerprint(input({}, RAW, 'renamed.xlsx').batch)).toBe(original);
    const changed = RAW.map((row, index) => (index === 0 ? { ...row, Outcome: 'Mixed' } : row));
    expect(await batchFingerprint(input({}, changed).batch)).not.toBe(original);
  });
});

describe('the figure', () => {
  it('draws one dot per study the record counts as drawn', () => {
    const from = input({ Level: ['CS1'], Outcome: ['Positive'] });
    const figure = drawFigure({
      model: from.model,
      centreLabel: from.centreLabel,
      colourLabel: 'Outcome',
      footnote: '',
      theme: THEME,
      measure: MEASURE,
    });
    const dots = figure.shapes.filter(
      (shape) => shape.kind === 'circle' && shape.r < 10 && shape.cx < 860 && shape.fill !== THEME.centreFill,
    );
    const drawn = from.model.nodes.filter((node) => !node.hidden).length;
    expect(dots).toHaveLength(drawn);
    expect(drawn).toBe(3);
  });
});

describe('the SVG', () => {
  it('holds the record in its metadata', async () => {
    const file = await save('svg');
    const svg = await file.blob.text();
    expect(svg.startsWith('<?xml')).toBe(true);
    expect(JSON.parse(readSvgProvenance(svg) ?? 'null')).toEqual(file.record);
    expect(file.name).toBe('batch-orbit.svg');
  });

  it('keeps every character of a label', async () => {
    const file = await save('svg', { ...input(), centreLabel: 'Programación 程序设计' });
    expect(await file.blob.text()).toContain('Programación 程序设计');
  });
});

describe('the PDF', () => {
  it('is a PDF whose cross-reference table points at its objects', async () => {
    const pdf = latin1(await bytes((await save('pdf')).blob));
    expect(pdf.startsWith('%PDF-1.7\n')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
    const xrefAt = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)?.[1]);
    expect(pdf.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const entries = pdf
      .slice(xrefAt)
      .split('\n')
      .filter((line) => / 00000 n $/.test(line));
    entries.forEach((entry, index) => {
      const offset = Number(entry.slice(0, 10));
      expect(pdf.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it('attaches the record as provenance.json', async () => {
    const file = await save('pdf');
    const pdf = new TextDecoder().decode(await bytes(file.blob));
    const stream = /\/Subtype \/application#2Fjson[^>]*>> \/Length (\d+) >>\nstream\n/.exec(pdf);
    expect(stream).not.toBeNull();
    expect(pdf).toContain(JSON.stringify(file.record, null, 2));
    expect(PDF_PROVENANCE_NAME).toBe('provenance.json');
  });

  it('writes text in Helvetica’s encoding, and "?" for what it lacks', () => {
    expect(winAnsiHex('Aé…€')).toBe('<41e98580>');
    expect(winAnsiHex('中')).toBe('<3f>');
  });
});

describe('reading a colour token', () => {
  it('reads the forms tokens.css uses', () => {
    expect(parseColour('#3f4e9e')).toEqual({ r: 63, g: 78, b: 158, a: 1 });
    expect(parseColour('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColour('rgba(29, 36, 48, 0.14)')).toEqual({ r: 29, g: 36, b: 48, a: 0.14 });
    expect(parseColour('rgb(29 36 48 / 50%)')).toEqual({ r: 29, g: 36, b: 48, a: 0.5 });
    expect(parseColour('oklch(0.5 0.1 200)')).toBeNull();
  });
});
