import { RING_FULL_MATCHES } from '../config/defaults';
import { TIERS } from '../data/model';
import { layoutCentreLabel } from './centreLabel';
import {
  ORBIT_GEOMETRY,
  nodePoint,
  orbitGeometry,
  ringRadius,
  wedgeBoundaryAngle,
  wedgeCentreAngle,
  wedgeLabelRoom,
  type OrbitModel,
} from './layout';
import { fitToWidth, prettyKey } from './text';

/**
 * The orbit as a figure to save: the same picture the canvas paints, drawn
 * once as a list of shapes that an SVG writer and a PDF writer each turn into
 * a file (`figureSvg.ts`, `figurePdf.ts`).
 *
 * A saved figure is drawn the same way every time, so the file can be checked
 * against the batch it came from (see `provenance.ts`): at a fixed size, in
 * the palette chosen for it, unrotated, with no study hovered or opened. Everything
 * else - the rings, the wedges, which dots are drawn and how - follows the
 * orbit on screen, and the legend is drawn beside it.
 */

/** A colour with its alpha apart, as both writers want it: channels 0-255, alpha 0-1. */
export interface Colour {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** The colours and sizes a figure is drawn in. See `figureTheme` in `figureTheme.ts`. */
export interface FigureTheme {
  bg: Colour;
  ringLine: Colour;
  ringLineStrong: Colour;
  ringLabel: Colour;
  wedgeLine: Colour;
  wedgeLabel: Colour;
  centreFill: Colour;
  centreText: Colour;
  dotOutline: Colour;
  text: Colour;
  textMuted: Colour;
  /** Alpha of a study that misses one setting. */
  dotNearMissAlpha: number;
  categoryColours: Colour[];
  categoryOverflow: Colour;
  /** Font sizes, px. */
  textXs: number;
  textSm: number;
}

/** Width of `text` in the figure's font at this size and weight, px. */
export type FigureMeasure = (text: string, size: number, weight: FontWeight) => number;

export type FontWeight = 400 | 600;

/**
 * The font a figure is written in. Helvetica is one of the fonts every PDF
 * reader carries, so a PDF needs none embedded; Arial has the same widths, so
 * an SVG opened where Helvetica is missing keeps its layout.
 */
export const FIGURE_FONT = 'Helvetica, Arial, sans-serif';

export interface Stroke {
  colour: Colour;
  width: number;
  /** Dash and gap lengths, px; none for a solid line. */
  dash?: number[];
}

export type Shape =
  | { kind: 'rect'; x: number; y: number; width: number; height: number; fill: Colour }
  | { kind: 'circle'; cx: number; cy: number; r: number; fill?: Colour; stroke?: Stroke; opacity?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: Stroke }
  | {
      kind: 'text';
      /** Left end of the baseline for `start`, its middle for `middle`. */
      x: number;
      /** The baseline. */
      y: number;
      text: string;
      size: number;
      weight: FontWeight;
      anchor: 'start' | 'middle';
      fill: Colour;
      /** Width as measured, px. */
      width: number;
      /** Wider than this, the text is condensed to fit, as the canvas does for the centre. */
      fitWidth?: number;
    };

export interface Figure {
  width: number;
  height: number;
  shapes: Shape[];
}

export interface FigureInput {
  model: OrbitModel;
  centreLabel: string;
  /** The "colour by" column, the legend's heading; `null` when nothing is coloured. */
  colourLabel: string | null;
  /** A line at the foot of the figure; empty for none. */
  footnote: string;
  theme: FigureTheme;
  measure: FigureMeasure;
}

/** The orbit's own box: wide enough that a wedge label out on either side has room. */
export const FIGURE_ORBIT_WIDTH = 860;
export const FIGURE_ORBIT_HEIGHT = 720;
const LEGEND_WIDTH = 240;
const FOOTER_HEIGHT = 32;
const LEGEND_TOP = 40;
const LEGEND_ROW = 20;
const LEGEND_GAP = 14;
const SWATCH_RADIUS = 5;
/** How far a line of capitals reaches above and below its middle, in ems, for text set by its middle. */
const HALF_CAP = 0.35;
const ASCENT = 0.72;
const DESCENT = 0.22;

export const FIGURE_WIDTH = FIGURE_ORBIT_WIDTH + LEGEND_WIDTH;
export const FIGURE_HEIGHT = FIGURE_ORBIT_HEIGHT + FOOTER_HEIGHT;

/** The orbit as shapes, back to front. */
export function drawFigure(input: FigureInput): Figure {
  const { model, theme, measure } = input;
  const shapes: Shape[] = [];
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    weight: FontWeight,
    fill: Colour,
    anchor: 'start' | 'middle' = 'start',
  ): Shape & { kind: 'text' } => ({
    kind: 'text',
    x,
    y,
    text: value,
    size,
    weight,
    anchor,
    fill,
    width: measure(value, size, weight),
  });

  shapes.push({ kind: 'rect', x: 0, y: 0, width: FIGURE_WIDTH, height: FIGURE_HEIGHT, fill: theme.bg });

  const { centre, rMax } = orbitGeometry(FIGURE_ORBIT_WIDTH, FIGURE_ORBIT_HEIGHT);
  const wedgeCount = model.wedgeLabels.length;
  const spin = 0;

  // Rings, outermost first, named when every name fits across the orbit and
  // numbered when one does not - as the canvas does.
  const ringLabelRoom = Math.max(ORBIT_GEOMETRY.minLabelWidth, rMax * 2 - 16);
  const namedRings = TIERS.every((tier) => measure(model.tierLabels[tier], theme.textXs, 400) <= ringLabelRoom);
  for (const tier of [...TIERS].reverse()) {
    const r = ringRadius(tier) * rMax;
    shapes.push({
      kind: 'circle',
      cx: centre.x,
      cy: centre.y,
      r,
      stroke:
        tier === 1 ? { colour: theme.ringLineStrong, width: 1 } : { colour: theme.ringLine, width: 1, dash: [3, 4] },
    });
    const ringLabel = namedRings ? model.tierLabels[tier] : 'tier ' + tier;
    if (ringLabel === '') continue;
    const label = text(
      ringLabel,
      centre.x,
      centre.y - r + ORBIT_GEOMETRY.ringLabelOffset,
      theme.textXs,
      400,
      theme.ringLabel,
      'middle',
    );
    // The ring line is cleared from behind its name, as on screen.
    shapes.push({
      kind: 'rect',
      x: centre.x - label.width / 2 - 4,
      y: label.y - ASCENT * label.size - 2,
      width: label.width + 8,
      height: (ASCENT + DESCENT) * label.size + 4,
      fill: theme.bg,
    });
    shapes.push(label);
  }

  // Wedge boundaries.
  const centreLayout = layoutCentreLabel(input.centreLabel, (value) => measure(value, theme.textSm, 600), {
    radius: ORBIT_GEOMETRY.centreRadius * rMax,
    maxRadius: ORBIT_GEOMETRY.centreMaxRadius * rMax,
    fontSize: theme.textSm,
    minFontSize: theme.textXs,
  });
  if (wedgeCount > 1) {
    const inner = centreLayout.radius;
    const outer = (ringRadius(5) + 0.05) * rMax;
    for (let i = 0; i < wedgeCount; i += 1) {
      const angle = wedgeBoundaryAngle(i, wedgeCount, spin);
      shapes.push({
        kind: 'line',
        x1: centre.x + Math.cos(angle) * inner,
        y1: centre.y + Math.sin(angle) * inner,
        x2: centre.x + Math.cos(angle) * outer,
        y2: centre.y + Math.sin(angle) * outer,
        stroke: { colour: theme.wedgeLine, width: 1 },
      });
    }
  }

  // Centre: the course, in the lines the canvas breaks it into.
  shapes.push({ kind: 'circle', cx: centre.x, cy: centre.y, r: centreLayout.radius, fill: theme.centreFill });
  for (const line of centreLayout.lines) {
    shapes.push({
      ...text(
        line.text,
        centre.x,
        centre.y + line.y + HALF_CAP * centreLayout.fontSize,
        centreLayout.fontSize,
        600,
        theme.centreText,
        'middle',
      ),
      fitWidth: line.maxWidth,
    });
  }

  // Wedge labels, cut to the room the screen gives them. The point of a label
  // the orbit holds slides from its left edge on the right of the orbit to its
  // right edge on the left, as on screen.
  const labelRadius = ORBIT_GEOMETRY.wedgeLabelRadius * rMax;
  const labelRoom = wedgeLabelRoom(FIGURE_ORBIT_WIDTH, rMax);
  model.wedgeLabels.forEach((wedgeLabel, index) => {
    const angle = wedgeCentreAngle(index, wedgeCount, spin);
    const cos = Math.cos(angle);
    const value = fitToWidth(wedgeLabel, labelRoom, (candidate) => measure(candidate, theme.textSm, 400));
    const width = measure(value, theme.textSm, 400);
    const x = centre.x + cos * labelRadius - ((1 - cos) / 2) * width;
    const y = centre.y + Math.sin(angle) * labelRadius + HALF_CAP * theme.textSm;
    shapes.push(text(value, x, y, theme.textSm, 400, theme.wedgeLabel));
  });

  // Dots: near misses first, so a full match always lies over one. A study
  // that misses more than one setting is not drawn, as on screen.
  const ordered = [...model.nodes].sort((a, b) => Number(b.nearMiss) - Number(a.nearMiss));
  for (const node of ordered) {
    if (node.hidden) continue;
    const point = nodePoint(node, wedgeCount, spin, centre, rMax);
    shapes.push({
      kind: 'circle',
      cx: point.x,
      cy: point.y,
      r: node.size,
      fill: categoryColour(theme, node.colourIndex),
      stroke: node.fullMatch && RING_FULL_MATCHES ? { colour: theme.dotOutline, width: 1.6 } : undefined,
      opacity: node.nearMiss ? theme.dotNearMissAlpha : undefined,
    });
  }

  shapes.push(...legend(input, text));

  if (input.footnote) {
    const footnote = fitToWidth(input.footnote, FIGURE_WIDTH - 32, (value) => measure(value, theme.textXs, 400));
    shapes.push(
      text(
        footnote,
        16,
        FIGURE_HEIGHT - FOOTER_HEIGHT / 2 + HALF_CAP * theme.textXs,
        theme.textXs,
        400,
        theme.textMuted,
      ),
    );
  }
  return { width: FIGURE_WIDTH, height: FIGURE_HEIGHT, shapes };
}

type TextMaker = (
  value: string,
  x: number,
  y: number,
  size: number,
  weight: FontWeight,
  fill: Colour,
) => Shape & { kind: 'text' };

/**
 * The legend, in the column right of the orbit: what the colours stand for,
 * then how to read a dot, with the same rows as the legend on screen. A
 * legend longer than the figure ends in a count of the rows left out.
 */
function legend({ model, colourLabel, theme, measure }: FigureInput, text: TextMaker): Shape[] {
  const shapes: Shape[] = [];
  const left = FIGURE_ORBIT_WIDTH;
  const labelX = left + SWATCH_RADIUS * 2 + 8;
  const room = FIGURE_WIDTH - labelX - 16;
  const bottom = FIGURE_ORBIT_HEIGHT - LEGEND_ROW;
  let y = LEGEND_TOP;
  const fit = (value: string, size: number, weight: FontWeight) =>
    fitToWidth(value, room + (labelX - left), (candidate) => measure(candidate, size, weight));
  const heading = (value: string) => {
    shapes.push(text(fit(value, theme.textSm, 600), left, y, theme.textSm, 600, theme.text));
    y += LEGEND_ROW;
  };
  const row = (label: string, swatch: Shape | null) => {
    if (swatch) shapes.push(swatch);
    const value = fitToWidth(label, room, (candidate) => measure(candidate, theme.textXs, 400));
    shapes.push(text(value, labelX, y, theme.textXs, 400, theme.text));
    y += LEGEND_ROW;
  };
  const swatchAt = (fill: Colour | undefined, extra: Partial<Shape & { kind: 'circle' }> = {}): Shape => ({
    kind: 'circle',
    cx: left + SWATCH_RADIUS,
    cy: y - HALF_CAP * theme.textXs,
    r: SWATCH_RADIUS,
    fill,
    ...extra,
  });

  // Rows still to draw after the colours, so the colours know how many of
  // their own will fit.
  const matchRows = model.activeFilterCount > 0 ? (model.activeFilterCount >= 2 ? 3 : 2) + 1 : 0;

  if (colourLabel && model.categories.length > 0) {
    heading(prettyKey(colourLabel));
    const free = Math.floor((bottom - y) / LEGEND_ROW) - matchRows - (matchRows > 0 ? 1 : 0);
    const shown = model.categories.length <= free ? model.categories.length : Math.max(free - 1, 0);
    model.categories
      .slice(0, shown)
      .forEach((category, index) => row(category, swatchAt(categoryColour(theme, index))));
    const rest = model.categories.length - shown;
    if (rest > 0) row(`and ${rest} more`, null);
    y += LEGEND_GAP;
  }

  if (model.activeFilterCount > 0) {
    const first = categoryColour(theme, 0);
    heading('Reading the dots');
    row(
      'Matches every filter',
      swatchAt(first, RING_FULL_MATCHES ? { stroke: { colour: theme.dotOutline, width: 1.6 } } : {}),
    );
    if (model.activeFilterCount >= 2) row('Misses one', swatchAt(first, { opacity: theme.dotNearMissAlpha }));
    row(
      model.activeFilterCount >= 2 ? 'Misses more: not drawn' : 'No match: not drawn',
      swatchAt(undefined, { stroke: { colour: theme.textMuted, width: 1, dash: [2, 2] } }),
    );
  }
  return shapes;
}

/** The colour for the n-th category; categories beyond the palette share the overflow colour. */
export function categoryColour(theme: FigureTheme, index: number): Colour {
  return theme.categoryColours[index] ?? theme.categoryOverflow;
}
