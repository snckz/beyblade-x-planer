import { tr } from '../lib/i18n';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useModal } from '../lib/useModal';
import type { Trait, TraitIcon } from '../lib/traits';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpToLine, Cog, Feather, Globe, Puzzle, RotateCcw, Scale, Shield, Swords, Timer, Trophy, Weight, Wrench, X } from 'lucide-preact';

/** Symbol je Typ – für die Typ-Plakette im Kopf des Steckbriefs */
export const TYPE_ICON = { attack: Swords, defense: Shield, stamina: Timer, balance: Scale } as const;

/**
 * Das Fenster „Steckbrief“: derselbe Rahmen für Blade (DetailSheet) sowie Ratchet und Bit (PartSheet) –
 * Kopfzeile, Schließen, Zurück-Geste und Fokus. Der Inhalt bringt seine Überschrift mit `id="sheet-title"` mit.
 */
export function SteckbriefFrame({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const close = useModal(sheetRef, onClose, { animate: true });
  useEffect(() => closeRef.current?.focus(), []);
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={sheetRef} class="sheet glass detail-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabIndex={-1}>
        <div class="sheet-grab" aria-hidden="true" />
        <div class="win-head">
          <div class="win-heading">
            <p class="win-title">{tr('Steckbrief')}</p>
            <p class="win-sub">{tr('Beyblade X')}</p>
          </div>
          <button ref={closeRef} type="button" class="icon-btn win-close" onClick={close} aria-label={tr('Schließen')}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div class="win-scroll">
          <div class="sb">{children}</div>
        </div>
      </div>
    </div>
  );
}

const TRAIT_ICONS: Record<TraitIcon, typeof Trophy> = {
  meta: Trophy,
  custom: Puzzle,
  gimmick: Cog,
  ratchet: Wrench,
  left: RotateCcw,
  both: ArrowLeftRight,
  heavy: Weight,
  light: Feather,
  names: Globe,
  low: ArrowDownToLine,
  high: ArrowUpToLine,
};

/** Die Besonderheiten eines Teils als Liste mit Symbol, Titel und einem Satz. */
export function TraitList({ traits }: { traits: Trait[] }) {
  if (!traits.length) return null;
  return (
    <ul class="traits">
      {traits.map((t) => {
        const Icon = TRAIT_ICONS[t.icon];
        return (
          <li key={t.title} class={`trait${t.strong ? ' strong' : ''}`}>
            <span class="trait-icon" aria-hidden="true">
              <Icon aria-hidden="true" />
            </span>
            <span class="trait-text">
              <strong>{t.title}</strong>
              <span>{t.text}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
