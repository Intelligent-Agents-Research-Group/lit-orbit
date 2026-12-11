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
 * inside, and - when asked for - the same record beside it as
 * `provenance.json`, for a supplement that outlives what a publisher does to
 * the figure file.
 */

export type FigureFormat = 'svg' | 'pdf';

export interface FigureFormatInfo {
  id: FigureFormat;
  name: string;
  extension: string;
  mime: string;
}

export const FIGURE_FORMATS: readonly FigureFormatInfo[] = [
  { id: 'svg', name: 'SVG', extension: 'svg', mime: 'image/svg+xml' },
  { id: 'pdf', name: 'PDF', extension: 'pdf', mime: 'application/pdf' },
] as const;

export interface FigureFile {
  name: string;
  blob: Blob;
  record: ProvenanceRecord;
  /** The record on its own, the same text the figure holds. */
  recordFile: { name: string; blob: Blob };
}

/** The figure as a file, and its record as another. Measuring and colours are passed in so tests can supply their own. */
export async function figureFile(
  input: ProvenanceInput,
  colourLabel: string | null,
  format: FigureFormat,
  palette: Appearance,
  theme: FigureTheme,
  measure: FigureMeasure,
): Promise<FigureFile> {
  const record = await buildProvenance(input, {
    format,
    width: FIGURE_WIDTH,
    height: FIGURE_HEIGHT,
    palette,
    spin: 0,
  });
  const provenance = serialiseProvenance(record);
  const info = FIGURE_FORMATS.find((option) => option.id === format) ?? FIGURE_FORMATS[0];
  const base = slug(input.batch.name.replace(/\.[a-z0-9]+$/i, '')) || 'lit-orbit';
  const name = `${base}-orbit.${info.extension}`;
  const recordFile = {
    name: `${base}-orbit-provenance.json`,
    blob: new Blob([provenance], { type: 'application/json' }),
  };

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
  return { name, blob, record, recordFile };
}

/** Draw the figure in this browser and hand it over as a download, with its record beside it when asked. */
export async function saveFigure(
  input: ProvenanceInput,
  colourLabel: string | null,
  format: FigureFormat,
  palette: Appearance,
  withRecord: boolean,
) {
  // Loaded with the figure: only needed by people who save one.
  const { readFigureTheme, canvasMeasure } = await import('./figureTheme');
  const file = await figureFile(input, colourLabel, format, palette, readFigureTheme(palette), canvasMeasure());
  downloadBlob(file.blob, file.name);
  if (withRecord) downloadBlob(file.recordFile.blob, file.recordFile.name);
  return file;
}
