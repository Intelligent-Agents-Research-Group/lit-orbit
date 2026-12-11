// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildDataset, readDataset, studiesFrom } from '../lib/dataset';
import { computeOrbitModel } from '../lib/layout';
import type { ProvenanceInput } from '../lib/provenance';
import { FigureDialog } from './FigureDialog';

/**
 * The dialog that saves a figure: what it starts on, and what it hands to
 * `saveFigure`. Drawing the figure is tested in `lib/figure.test.ts`; here it
 * is stood in for, since jsdom has no canvas to measure text on.
 */

const saveFigure = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../lib/saveFigure', async (original) => ({
  ...(await original<typeof import('../lib/saveFigure')>()),
  saveFigure,
}));

beforeAll(() => {
  // jsdom has <dialog> but neither of its methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  saveFigure.mockClear();
});

function input(): ProvenanceInput {
  const batch = buildDataset('batch.csv', [{ Title: 'A', Tier: 1 }], 'file');
  const dataset = readDataset(batch, batch.rules);
  const mapping = { labelKey: 'Title', wedgeKey: null, colourKey: null, sizeKey: null, tierKey: 'Tier' };
  const model = computeOrbitModel({
    dataset,
    studies: studiesFrom(dataset, mapping),
    mapping,
    filters: {},
    tierRules: [],
    tierSource: 'column',
  });
  return {
    batch,
    columnRules: batch.rules,
    mapping,
    filterKeys: [],
    filters: {},
    tierSource: 'column',
    tierRules: [],
    courseName: '',
    centreLabel: 'Course',
    model,
    toolUrl: '',
  };
}

describe('the Save figure dialog', () => {
  it.each(['light', 'dark'] as const)('starts on the palette the page is in: %s', (appearance) => {
    render(<FigureDialog input={input()} colourLabel={null} appearance={appearance} onClose={() => {}} />);
    const radio = screen.getByRole<HTMLInputElement>('radio', { name: appearance === 'light' ? 'Light' : 'Dark' });
    expect(radio.checked).toBe(true);
  });

  it('offers SVG and PDF, and the record as a tick box left off', () => {
    render(<FigureDialog input={input()} colourLabel={null} appearance="light" onClose={() => {}} />);
    const formats = screen.getAllByRole('option').map((option) => option.textContent);
    expect(formats).toEqual(['SVG', 'PDF']);
    const tick = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Also download provenance.json' });
    expect(tick.checked).toBe(false);
  });

  it('saves in the palette and with the record as chosen', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<FigureDialog input={input()} colourLabel={null} appearance="light" onClose={onClose} />);
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    await user.click(screen.getByRole('checkbox', { name: 'Also download provenance.json' }));
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(saveFigure).toHaveBeenCalledWith(expect.anything(), null, 'svg', 'dark', true);
    expect(onClose).toHaveBeenCalled();
  });
});
