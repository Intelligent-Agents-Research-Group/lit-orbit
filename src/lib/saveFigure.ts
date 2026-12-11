import type { Appearance } from './appearance';
import { downloadBlob } from './export';
import { drawFigure, FIGURE_HEIGHT, FIGURE_WIDTH, type FigureMeasure, type FigureTheme } from './figure';
import { figurePdf } from './figurePdf';
import { figureSvg } from './figureSvg';
import {
  buildProvenance,
  provenanceFootnote,
  serialiseProvenance,
  TOOL_NAME,
  type ProvenanceInput,
  type ProvenanceRecord,
} from './provenance';
import { slug } from './text';

/**
 * Saving the orbit as a figure: an SVG or a PDF with its provenance record
 * inside, or the record on its own.
 */

export type FigureFormat = 'svg' | 'pdf' | 'json';

export interface FigureFormatInfo {
  id: FigureFormat;
  name: string;
  extension: string;
  mime: string;
}

export const FIGURE_FORMATS: readonly FigureFormatInfo[] = [
  { id: 'svg', name: 'SVG', extension: 'svg', mime: 'image/svg+xml' },
  { id: 'pdf', name: 'PDF', extension: 'pdf', mime: 'application/pdf' },
  { id: 'json', name: 'Provenance record only (JSON)', extension: 'json', mime: 'application/json' },
] as const;

export interface FigureFile {
  name: string;
  blob: Blob;
  record: ProvenanceRecord;
}

/** The figure, or its record, as a file. Measuring and colours are passed in so tests can supply their own. */
export async function figureFile(
  input: ProvenanceInput,
  colourLabel: string | null,
  format: FigureFormat,
  palette: Appearance,
  theme: FigureTheme,
  measure: FigureMeasure,
): Promise<FigureFile> {
  // A record on its own describes the figure an SVG would be: the figure is
  // the same in both formats, so it says which it was saved for.
  const record = await buildProvenance(input, {
    format: format === 'pdf' ? 'pdf' : 'svg',
    width: FIGURE_WIDTH,
    height: FIGURE_HEIGHT,
    palette,
    spin: 0,
  });
  const provenance = serialiseProvenance(record);
  const info = FIGURE_FORMATS.find((option) => option.id === format) ?? FIGURE_FORMATS[0];
  const base = slug(input.batch.name.replace(/\.[a-z0-9]+$/i, '')) || 'lit-orbit';
  const name = `${base}-${format === 'json' ? 'orbit-provenance' : 'orbit'}.${info.extension}`;
  if (format === 'json') return { name, blob: new Blob([provenance], { type: info.mime }), record };

  const figure = drawFigure({
    model: input.model,
    centreLabel: input.centreLabel,
    colourLabel,
    footnote: provenanceFootnote(record),
    theme,
    measure,
  });
  const title = `${TOOL_NAME}: ${input.batch.name}`;
  const description =
    `${record.counts.drawn} of ${record.counts.studies} studies of ${input.batch.name} drawn around ` +
    `"${input.centreLabel}", by evidence tier.`;
  const blob =
    format === 'svg'
      ? new Blob([figureSvg(figure, { title, description, provenance })], { type: info.mime })
      : new Blob(
          [
            figurePdf(figure, {
              title,
              subject: provenanceFootnote(record),
              provenance,
              creator: `${TOOL_NAME} ${record.tool.version}`,
            }) as BlobPart,
          ],
          {
            type: info.mime,
          },
        );
  return { name, blob, record };
}

/** Draw the figure in this browser and hand it over as a download. */
export async function saveFigure(
  input: ProvenanceInput,
  colourLabel: string | null,
  format: FigureFormat,
  palette: Appearance,
) {
  // Loaded with the figure: only needed by people who save one.
  const { readFigureTheme, canvasMeasure } = await import('./figureTheme');
  const file = await figureFile(input, colourLabel, format, palette, readFigureTheme(palette), canvasMeasure());
  downloadBlob(file.blob, file.name);
  return file;
}
