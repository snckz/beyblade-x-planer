import { tr } from '../lib/i18n';
import type { Combo, Database } from '../lib/types';
import { createPortal } from 'preact/compat';
import { useRef, useState } from 'preact/hooks';
import { useModal } from '../lib/useModal';
import { analyze, nb, resolveCombo } from '../lib/analysis';
import { comboPartInfo, type PartInfo } from '../lib/comboInfo';
import { verdict } from '../lib/verdict';
import { ComboParts } from './ComboStage';
import { SpinBadge, TypeChip } from './ui';
import { Cog, Cone, Disc3, ThumbsDown, ThumbsUp } from 'lucide-preact';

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

/** Symbol je Teil – dieselben wie bei den Begriffen im Lexikon */
const PART_ICON = { blade: Disc3, ratchet: Cog, bit: Cone } as const;
const PART_LABEL: Record<PartInfo['kind'], string> = { blade: 'Blade', ratchet: 'Ratchet', bit: 'Bit' };

/**
 * Ein Kreisel aus dem Deck: umbenennen und seine drei Teile ansehen (Blade, Ratchet, Bit – wie im Kombo-Planer,
 * Antippen zeigt das Foto groß). Darunter die Info-Karte: Stärken und Schwächen aus den Richtwerten und ein Satz zu
 * jedem Teil (der Steckbrief kann über diesem Fenster nicht liegen). Gleiches Fenster-System wie Auswahl und
 * Rückfragen (useModal). Der Inhalt läuft durch, „Abbrechen“ und „Speichern“ bleiben unten stehen.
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
  const info = resolved ? comboPartInfo(db, resolved) : [];
  const { strong, weak } = a ? verdict(a.profile) : { strong: [], weak: [] };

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
        <form class="slot-form" onSubmit={save}>
          <div class="slot-body">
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
            {info.length > 0 && (
              <section class="slot-info" aria-labelledby="slot-info-h">
                <h3 id="slot-info-h" class="sheet-h">
                  {tr('Info')}
                </h3>
                {(strong.length > 0 || weak.length > 0) && (
                  <ul class="slot-verdict">
                    {strong.length > 0 && (
                      <li>
                        <span class="fazit-tag good">
                          <ThumbsUp aria-hidden="true" /> {tr('Stärken')}
                        </span>
                        <span class="slot-verdict-text">{strong.join(', ')}</span>
                      </li>
                    )}
                    {weak.length > 0 && (
                      <li>
                        <span class="fazit-tag bad">
                          <ThumbsDown aria-hidden="true" /> {tr('Schwächen')}
                        </span>
                        <span class="slot-verdict-text">{weak.join(', ')}</span>
                      </li>
                    )}
                  </ul>
                )}
                <dl class="slot-info-rows">
                  {info.map((p) => {
                    const Icon = PART_ICON[p.kind];
                    return (
                      <div key={p.kind} class="slot-info-row">
                        <Icon aria-hidden="true" />
                        <dt>{PART_LABEL[p.kind]}</dt>
                        <dd>{p.text}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            )}
          </div>
          <div class="slot-foot confirm-actions">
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
