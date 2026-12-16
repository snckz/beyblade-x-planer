import { tr } from '../lib/i18n';
import { createPortal } from 'preact/compat';
import { useRef, useState } from 'preact/hooks';
import { useModal } from '../lib/useModal';
import { DECK_NAME_MAX } from '../lib/decks';
import { Copy, Trash2 } from 'lucide-preact';

interface Props {
  /** eigener Name des Decks; leer heißt: „Deck 1“, „Deck 2“ … */
  name: string;
  /** Name, den das Deck ohne eigenen Namen trägt (Platzhalter im Feld) */
  fallback: string;
  /** Kreisel im Deck (0–3) */
  count: number;
  /** false, wenn die Höchstzahl an Decks erreicht ist */
  canDuplicate: boolean;
  /** false beim letzten Deck */
  canDelete: boolean;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  /** Der Aufrufer fragt vor dem Löschen noch einmal nach */
  onDelete: () => void;
  /** Fenster ist zu (nach Speichern, Abbrechen, Escape, Hintergrund, Wischen) */
  onClose: () => void;
}

/**
 * Ein Deck bearbeiten: benennen (z. B. „Turnier“, „Test“), kopieren oder löschen. Gleiches Fenster-System wie der
 * Eintrag eines Kreisels (DeckSlotSheet, useModal). Nur „Speichern“ (oder Enter im Feld) ändert den Namen.
 */
function DeckEditSheetInner({ name: initial, fallback, count, canDuplicate, canDelete, onRename, onDuplicate, onDelete, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const close = useModal(ref, () => closeRef.current(), { animate: true });
  const [name, setName] = useState(initial);
  const done = useRef(false);

  /** Genau eine Aktion je Fenster – ein Doppeltipp kopiert oder speichert nicht zweimal */
  const once = (action: () => void) => (e?: Event) => {
    e?.preventDefault();
    if (done.current) return;
    done.current = true;
    action();
    close();
  };
  const save = once(() => {
    if (name.trim() !== initial) onRename(name);
  });

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} class="sheet glass slot-sheet" role="dialog" aria-modal="true" aria-labelledby="deck-edit-title" tabIndex={-1}>
        <div class="sheet-grab" aria-hidden="true" />
        <form class="slot-body" onSubmit={save}>
          <div class="slot-head">
            <h2 id="deck-edit-title" class="slot-title">
              {initial || fallback}
            </h2>
            <p class="slot-sub">{count === 1 ? tr('1 von 3 Kreiseln') : tr('{0} von 3 Kreiseln', count)}</p>
          </div>
          <label class="field">
            <span class="field-label">{tr('Name')}</span>
            <input
              type="text"
              value={name}
              maxLength={DECK_NAME_MAX}
              placeholder={fallback}
              onInput={(e) => setName(e.currentTarget.value)}
              enterkeyhint="done"
              autocomplete="off"
              autocorrect="off"
              spellcheck={false}
            />
          </label>
          <div class="deck-edit-tools">
            {/* Kurze Beschriftung, damit die Knöpfe auch auf schmalen Geräten einzeilig bleiben */}
            <button type="button" class="btn" onClick={once(onDuplicate)} disabled={!canDuplicate} aria-label={tr('Deck kopieren')}>
              <Copy aria-hidden="true" /> {tr('Kopieren')}
            </button>
            <button type="button" class="btn deck-edit-delete" onClick={once(onDelete)} disabled={!canDelete} aria-label={tr('Deck löschen')}>
              <Trash2 aria-hidden="true" /> {tr('Löschen')}
            </button>
          </div>
          {!canDelete && <p class="fineprint">{tr('Das letzte Deck lässt sich nicht löschen.')}</p>}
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

export function DeckEditSheet(props: Props) {
  return createPortal(<DeckEditSheetInner {...props} />, document.body);
}
