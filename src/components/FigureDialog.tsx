import { useRef, useState } from 'react';
import type { Appearance } from '../lib/appearance';
import type { ProvenanceInput } from '../lib/provenance';
import { FIGURE_FORMATS, saveFigure, type FigureFormat } from '../lib/saveFigure';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { Field } from './ui/Field';
import { Notice } from './ui/Notice';
import { Select } from './ui/Select';
import styles from './FigureDialog.module.css';

interface FigureDialogProps {
  /** The batch on screen and every choice that shapes the orbit. */
  input: ProvenanceInput;
  /** The "colour by" column, for the legend's heading. */
  colourLabel: string | null;
  /** The palette the page is in when the dialog opens: the figure's, until another is picked. */
  appearance: Appearance;
  onClose: () => void;
}

/**
 * Save the orbit as a figure for a paper: an SVG or a PDF, each with a
 * provenance record inside it, and the same record beside it on request.
 *
 * What the figure shows is set on the screen behind the dialog - the course,
 * the rings, the columns - so all that is asked here is the format, the
 * palette, which starts as the one the page is in, and whether the record
 * comes as a file of its own too.
 */
export function FigureDialog({ input, colourLabel, appearance, onClose }: FigureDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<FigureFormat>('svg');
  // Read once, when the dialog opens: switching the page's palette behind it
  // does not undo a choice made here.
  const [palette, setPalette] = useState<Appearance>(appearance);
  // Off to start with: a second download makes some browsers ask whether the
  // page may download several files, which is a surprise nobody asked for.
  const [withRecord, setWithRecord] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // As in PublishDialog: every way out calls `onClose` itself rather than
  // waiting for the dialog's `close` event, which a page not being drawn may
  // never get.
  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  const save = async () => {
    setWriting(true);
    setError(null);
    try {
      await saveFigure(input, colourLabel, format, palette, withRecord);
      close();
    } catch (cause) {
      setError('The figure could not be saved: ' + (cause instanceof Error ? cause.message : String(cause)));
    } finally {
      setWriting(false);
    }
  };

  return (
    <Dialog
      ref={dialogRef}
      title="Save the orbit as a figure"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        if (!writing) close();
      }}
      actions={
        <>
          <Button variant="ghost" disabled={writing} onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" disabled={writing} onClick={() => void save()}>
            {writing ? 'Drawing…' : 'Download'}
          </Button>
        </>
      }
    >
      <p className={styles.body}>
        The orbit as it is set up now, with its legend, drawn the same way every time: in the palette you pick,
        unrotated, with no study highlighted. Save it twice under the same settings and you get the same file.
      </p>
      <div className={styles.fields}>
        <Field label="Format" hint={HINTS[format]}>
          <Select
            value={format}
            onChange={(value) => setFormat(value as FigureFormat)}
            options={FIGURE_FORMATS.map((option) => ({ value: option.id, label: option.name }))}
          />
        </Field>
        <fieldset className={styles.choice}>
          <legend className={styles.choiceLabel}>Colours</legend>
          <div className={styles.radios}>
            {PALETTES.map((option) => (
              <label key={option.value} className={styles.radio}>
                <input
                  type="radio"
                  name="figure-palette"
                  value={option.value}
                  checked={palette === option.value}
                  onChange={() => setPalette(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
          <span className={styles.choiceHint}>Starts as the page is now. Light usually prints better.</span>
        </fieldset>
        <div className={styles.choice}>
          <label className={styles.radio}>
            <input type="checkbox" checked={withRecord} onChange={(event) => setWithRecord(event.target.checked)} />
            Also download provenance.json
          </label>
          <span className={styles.choiceHint}>
            The record as a file of its own, for a supplement: publishers often convert figures and drop what is inside
            them.
          </span>
        </div>
      </div>
      <div className={styles.record}>
        <p className={styles.recordTitle}>The provenance record</p>
        <ul className={styles.recordList}>
          <li>Which Lit Orbit drew it, and a SHA-256 fingerprint of the batch it was drawn from.</li>
          <li>Every setting: column rules and roles, your course, and the evidence tier rules.</li>
          <li>The counts the figure shows: per ring, per wedge and per colour.</li>
        </ul>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </Dialog>
  );
}

const PALETTES: { value: Appearance; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const HINTS: Record<FigureFormat, string> = {
  svg: 'Scales without blurring and keeps every character. The record is in the file’s metadata.',
  pdf: 'For a manuscript. The record is attached as provenance.json. Letters beyond Western European ones print as “?”.',
};
