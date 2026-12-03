import { tr } from '../lib/i18n';
import type { Combo, Database } from '../lib/types';
import { createPortal } from 'preact/compat';
import { useRef, useState } from 'preact/hooks';
import { useModal } from '../lib/useModal';
import { analyze, nb, resolveCombo } from '../lib/analysis';
import { ComboParts } from './ComboStage';
import { SpinBadge, TypeChip } from './ui';

/** Längste Bezeichnung einer Kombo – wie beim Speichern im Kombo-Planer */
export const COMBO_NAME_MAX = 40;

interface Props {
  db: Database;
  combo: Combo;
  /** Platz im Deck, ab 1 */
  slot: number;
  /** Neuer Name; leer heißt: kein eigener Name (die Kombo heißt dann wie ihre Teile) */
  onRename: (name: string | undefined) => void;
  /** Fenster ist zu (nach Speichern, Abbrechen, Escape, Hintergrund, Wischen) */
  onClose: () => void;
}

/**
 * Ein Kreisel aus dem Deck: umbenennen und seine drei Teile ansehen (Blade, Ratchet, Bit – wie im Kombo-Planer,
 * Antippen zeigt das Foto groß). Gleiches Fenster-System wie Auswahl und Rückfragen (useModal).
 * Nur „Speichern“ (oder Enter im Feld) ändert den Namen; Abbrechen, Escape, Hintergrund und Wischen ändern nichts.
 * Das Feld bekommt den Fokus nicht von selbst: Die Tastatur würde sonst sofort die Teile verdecken.
 */
function DeckSlotSheetInner({ db, combo, slot, onRename, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const close = useModal(ref, () => closeRef.current(), { animate: true });
  const [name, setName] = useState(combo.name ?? '');
  const done = useRef(false);

  const resolved = resolveCombo(db, combo);
  const a = resolved ? analyze(resolved) : null;
  const parts = a ? nb(a.label) : tr('Unbekannte Teile');

  const save = (e?: Event) => {
    e?.preventDefault();
    if (done.current) return; // Doppeltipp speichert nicht zweimal
    done.current = true;
    const next = name.trim() || undefined;
    if (next !== combo.name) onRename(next);
    close();
  };

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} class="sheet glass slot-sheet" role="dialog" aria-modal="true" aria-labelledby="slot-title" tabIndex={-1}>
        <div class="sheet-grab" aria-hidden="true" />
        <form class="slot-body" onSubmit={save}>
          <div class="slot-head">
            <h2 id="slot-title" class="slot-title">
              {tr('Kreisel {0}', slot)}
            </h2>
            <p class="slot-sub">{parts}</p>
            {resolved && a && (
              <span class="saved-badges">
                <span class="mini-badge">{resolved.blade.line}</span>
                <TypeChip type={a.type} />
                <SpinBadge spin={resolved.blade.spin} />
              </span>
            )}
          </div>
          <label class="field">
            <span class="field-label">{tr('Name')}</span>
            <input
              type="text"
              value={name}
              maxLength={COMBO_NAME_MAX}
              placeholder={parts}
              onInput={(e) => setName(e.currentTarget.value)}
              enterkeyhint="done"
              autocomplete="off"
              autocorrect="off"
              spellcheck={false}
            />
          </label>
          {resolved ? <ComboParts resolved={resolved} zoom /> : <p class="muted">{tr('Diese Kombo enthält Teile, die die App nicht kennt.')}</p>}
          <div class="confirm-actions">
            <button type="button" class="btn confirm-cancel" onClick={close}>
              {tr('Abbrechen')}
            </button>
            <button type="submit" class="btn btn-primary">
              {tr('Speichern')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeckSlotSheet(props: Props) {
  return createPortal(<DeckSlotSheetInner {...props} />, document.body);
}
