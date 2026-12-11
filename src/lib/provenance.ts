import type { TierRule, TierSource } from '../config/tierRules';
import type { Appearance } from './appearance';
import { TIERS, type CellValue, type ColumnMapping, type ColumnRules, type Dataset, type Tier } from '../data/model';
import { WHOLE } from './columnRules';
import type { OrbitModel } from './layout';
import type { FilterState } from './matching';

/**
 * Where a saved figure came from: the batch it was drawn from, every choice
 * that shaped it, and what it shows, written into the figure itself.
 *
 * The figure is a function of what is recorded here and of the Lit Orbit that
 * drew it, nothing else - no clock, no random number, no turn of the orbit.
 * So two figures saved from the same batch under the same settings by the
 * same version are the same file, byte for byte, and a reader holding the
 * batch can check a figure by drawing it again and comparing.
 *
 * Nothing in the record depends on when it was made, for the same reason: a
 * date would make every save a different file.
 */

/** Written into every record, so a file of ours is told apart from any other JSON. */
export const PROVENANCE_KIND = 'lit-orbit-provenance';

/** The shape of the record. Raised when a field changes meaning, not when one is added. */
export const PROVENANCE_FORMAT = 1;

/** What the record calls the app; also written into the figure's own metadata. */
export const TOOL_NAME = 'Lit Orbit';

/**
 * The Lit Orbit this build is: the commit it was built from (`git describe`),
 * with `-dirty` when the tree had changes nobody committed. Set at build time
 * in vite.config.ts.
 */
export const TOOL_VERSION: string = __LIT_ORBIT_VERSION__;

/** Everything the figure was drawn from. */
export interface ProvenanceInput {
  /** The batch as the file wrote it, before any column rule. */
  batch: Dataset;
  columnRules: ColumnRules;
  mapping: ColumnMapping;
  /** The columns "Your course" offers, in order. */
  filterKeys: string[];
  /** The values chosen per column; an empty list reads as "any". */
  filters: FilterState;
  tierSource: TierSource;
  tierRules: TierRule[];
  /** The course name as typed; empty when none was. */
  courseName: string;
  /** What the centre of the figure says. */
  centreLabel: string;
  model: OrbitModel;
  /** Where this Lit Orbit is served from, so a reader can find the tool; empty when not known. */
  toolUrl: string;
}

/** How the figure was drawn, apart from the data. */
export interface FigureSettings {
  format: 'svg' | 'pdf';
  width: number;
  height: number;
  /** The palette from src/styles/tokens.css the figure is painted in. */
  palette: Appearance;
  /** Turn of the orbit, radians. Always 0: a saved figure is drawn unrotated. */
  spin: number;
}

/** Studies the figure draws, counted the ways the figure groups them. */
export interface FigureCounts {
  /** Studies in the batch. */
  studies: number;
  /** Studies drawn as dots. */
  drawn: number;
  /** Drawn solid and ringed: they share every setting of the course. */
  fullMatches: number;
  /** Drawn half-transparent: they miss one setting. */
  nearMisses: number;
  /** Left off the figure: they miss more than one setting. */
  notDrawn: number;
  /** Dots per ring, tier 1 innermost. */
  byTier: Record<Tier, number>;
  /** Dots per wedge, in the order the wedges go round; empty when the circle is not cut. */
  byWedge: Record<string, number>;
  /** Dots per colour, in legend order; empty when nothing is coloured. */
  byColour: Record<string, number>;
}

export interface ProvenanceRecord {
  kind: typeof PROVENANCE_KIND;
  format: typeof PROVENANCE_FORMAT;
  tool: { name: string; version: string; url: string };
  batch: {
    name: string;
    studies: number;
    columns: string[];
    /** SHA-256 of the batch's table (see `batchFingerprint`), hex. */
    sha256: string;
  };
  settings: {
    courseName: string;
    centreLabel: string;
    mapping: ColumnMapping;
    /** One rule per column, written out even when it reads the column whole. */
    columnRules: ColumnRules;
    filterKeys: string[];
    /** Only the settings that are set: a column left at "any" is not listed. */
    filters: FilterState;
    tierSource: TierSource;
    tierRules: TierRule[];
  };
  figure: FigureSettings;
  counts: FigureCounts;
}

/** The batch's columns, in file order. */
function batchColumns(batch: Dataset): string[] {
  return Object.keys(batch.rows[0] ?? {});
}

/**
 * The batch as one string: its column names, then one list of cells per study,
 * as JSON. Only the table counts - renaming the file does not change it, and
 * nothing the app decided about reading it does either.
 */
export function canonicalBatch(batch: Dataset): string {
  const columns = batchColumns(batch);
  const rows: CellValue[][] = batch.rows.map((row) => columns.map((key) => row[key] ?? null));
  return JSON.stringify({ columns, rows });
}

/**
 * SHA-256 of `canonicalBatch`, hex. Two people holding the same table get the
 * same fingerprint whatever their files are called, so a reader can tell the
 * batch they have is the one a figure was drawn from.
 */
export async function batchFingerprint(batch: Dataset): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalBatch(batch));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Count what the figure shows. */
export function figureCounts(model: OrbitModel): FigureCounts {
  const drawn = model.nodes.filter((node) => !node.hidden);
  const byTier = Object.fromEntries(TIERS.map((tier) => [tier, 0])) as Record<Tier, number>;
  const byWedge: Record<string, number> = Object.fromEntries(model.wedgeLabels.map((label) => [label, 0]));
  const byColour: Record<string, number> = Object.fromEntries(model.categories.map((label) => [label, 0]));
  for (const node of drawn) {
    byTier[node.tier] += 1;
    const wedge = model.wedgeLabels[node.wedge];
    if (wedge !== undefined) byWedge[wedge] += 1;
    if (node.category in byColour) byColour[node.category] += 1;
  }
  return {
    studies: model.nodes.length,
    drawn: drawn.length,
    fullMatches: drawn.filter((node) => node.fullMatch).length,
    nearMisses: drawn.filter((node) => node.nearMiss).length,
    notDrawn: model.nodes.length - drawn.length,
    byTier,
    byWedge,
    byColour,
  };
}

/** The record for one figure. */
export async function buildProvenance(input: ProvenanceInput, figure: FigureSettings): Promise<ProvenanceRecord> {
  const columns = batchColumns(input.batch);
  return {
    kind: PROVENANCE_KIND,
    format: PROVENANCE_FORMAT,
    tool: { name: TOOL_NAME, version: TOOL_VERSION, url: input.toolUrl },
    batch: {
      name: input.batch.name,
      studies: input.batch.rows.length,
      columns,
      sha256: await batchFingerprint(input.batch),
    },
    settings: {
      courseName: input.courseName.trim(),
      centreLabel: input.centreLabel,
      mapping: { ...input.mapping },
      columnRules: Object.fromEntries(columns.map((key) => [key, { ...(input.columnRules[key] ?? WHOLE) }])),
      filterKeys: [...input.filterKeys],
      filters: Object.fromEntries(
        Object.entries(input.filters)
          .filter(([, values]) => values.length > 0)
          .map(([key, values]) => [key, [...values]]),
      ),
      tierSource: input.tierSource,
      tierRules: input.tierRules.map((rule) => ({
        tier: rule.tier,
        name: rule.name,
        conditions: rule.conditions.map((condition) => ({ key: condition.key, values: [...condition.values] })),
      })),
    },
    figure: { ...figure },
    counts: figureCounts(input.model),
  };
}

/** The record as text: indented, so it reads in an editor and diffs line by line. */
export function serialiseProvenance(record: ProvenanceRecord): string {
  return JSON.stringify(record, null, 2) + '\n';
}

/** One line for the foot of a figure: which tool, which batch, where the rest is. */
export function provenanceFootnote(record: ProvenanceRecord): string {
  return (
    `${record.tool.name} ${record.tool.version} · ${record.batch.name}, ` +
    `SHA-256 ${record.batch.sha256.slice(0, 12)} · provenance record inside this file`
  );
}
