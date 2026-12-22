import { tr } from '../lib/i18n';
import type { Resolved } from '../lib/analysis';
import { displayName } from '../lib/names';
import { useApp, type ImageKind } from '../lib/context';
import type { ComponentChildren } from 'preact';
import { BladePhoto } from './BeyImage';
import { BitImage, RatchetImage } from './BitImage';
import { BitName } from './ui';
import { ChevronRight, ZoomIn } from 'lucide-preact';

/**
 * Bild der Kombo im Ergebnis. Heute zeigt die Bühne das echte Blade-Foto – freigestellt wie in Auswahl und Steckbrief
 * (BladePhoto), auf einer Graphit-Fläche statt auf Weiß. Ratchet und Bit stehen darunter in der Teileleiste (ComboParts):
 * Es gibt pro Teil nur ein Einzelfoto, eine zusammengesetzte Ansicht würde eine Montage vortäuschen.
 * Die Komponente bekommt bewusst die ganze Kombo (Blade, Ratchet, Bit): Soll später eine Kombo-Ansicht aus allen
 * drei Teilen entstehen, wird nur diese Komponente ersetzt – Aufrufer und Layout bleiben gleich.
 */
export function ComboStage({ resolved }: { resolved: Resolved }) {
  const { blade } = resolved;
  return (
    <span class={`combo-stage aura-${blade.type}`}>
      <BladePhoto blade={blade} alt={displayName(blade)} variant="hero" sharp zoomable />
    </span>
  );
}

/**
 * Die drei Teile der Kombo nebeneinander: Foto, Art, Bezeichnung. Jedes Teil führt in seinen Steckbrief.
 * `zoom`: Antippen eines Teils öffnet stattdessen sein Foto groß – für Fenster (z. B. der Deck-Eintrag), über denen
 * der Steckbrief nicht liegen kann. Teile ohne Foto sind dann nicht antippbar.
 */
export function ComboParts({ resolved, zoom = false }: { resolved: Resolved; zoom?: boolean }) {
  const { openBlade, openPart, openImage, images } = useApp();
  const { blade, ratchet, bit } = resolved;
  if (zoom) {
    /** Ein Teil: mit Foto als Knopf zur Großansicht, sonst als reine Anzeige */
    const part = (kind: ImageKind, id: string, hasPhoto: boolean, label: string, art: ComponentChildren, kindLabel: string, name: ComponentChildren) => {
      const body = (
        <>
          <span class="combo-part-art">{art}</span>
          <span class="combo-part-kind">{kindLabel}</span>
          <span class="combo-part-name">
            {name}
            {hasPhoto && <ZoomIn aria-hidden="true" />}
          </span>
        </>
      );
      return hasPhoto ? (
        <li>
          <button type="button" class="combo-part combo-part-link" onClick={() => openImage(id, kind)} aria-label={tr('{0}: Bild vergrößern', label)}>
            {body}
          </button>
        </li>
      ) : (
        <li class="combo-part">{body}</li>
      );
    };
    return (
      <ul class="combo-parts" aria-label={tr('Teile dieser Kombo')}>
        {part('blade', blade.id, !!images.blades[blade.id], displayName(blade), <BladePhoto blade={blade} alt="" variant="card" />, 'Blade', displayName(blade))}
        {ratchet ? (
          part('ratchet', ratchet.id, !!images.ratchets?.[ratchet.id], `Ratchet ${ratchet.id}`, <RatchetImage ratchet={ratchet} size="card" />, 'Ratchet', ratchet.id)
        ) : (
          <li class="combo-part">
            <span class="combo-part-art">
              <span class="combo-part-none" aria-hidden="true" />
            </span>
            <span class="combo-part-kind">Ratchet</span>
            <span class="combo-part-name">{tr('in der Blade')}</span>
          </li>
        )}
        {part('bit', bit.id, !!images.bits?.[bit.id], `Bit ${bit.name}`, <BitImage bit={bit} size="card" />, 'Bit', <BitName bit={bit} />)}
      </ul>
    );
  }
  return (
    <ul class="combo-parts" aria-label={tr('Teile dieser Kombo')}>
      <li>
        <button type="button" class="combo-part combo-part-link" onClick={() => openBlade(blade.id)} aria-label={tr('Blade {0}: Steckbrief öffnen', displayName(blade))}>
          <span class="combo-part-art">
            <BladePhoto blade={blade} alt="" variant="card" />
          </span>
          <span class="combo-part-kind">Blade</span>
          <span class="combo-part-name">
            {displayName(blade)}
            <ChevronRight aria-hidden="true" />
          </span>
        </button>
      </li>
      {ratchet ? (
        <li>
          <button type="button" class="combo-part combo-part-link" onClick={() => openPart('ratchet', ratchet.id)} aria-label={tr('Ratchet {0}: Steckbrief öffnen', ratchet.id)}>
            <span class="combo-part-art">
              <RatchetImage ratchet={ratchet} size="card" />
            </span>
            <span class="combo-part-kind">Ratchet</span>
            <span class="combo-part-name">
              {ratchet.id}
              <ChevronRight aria-hidden="true" />
            </span>
          </button>
        </li>
      ) : (
        <li class="combo-part">
          <span class="combo-part-art">
            <span class="combo-part-none" aria-hidden="true" />
          </span>
          <span class="combo-part-kind">Ratchet</span>
          <span class="combo-part-name">{tr('in der Blade')}</span>
        </li>
      )}
      <li>
        <button type="button" class="combo-part combo-part-link" onClick={() => openPart('bit', bit.id)} aria-label={tr('Bit {0}: Steckbrief öffnen', bit.name)}>
          <span class="combo-part-art">
            <BitImage bit={bit} size="card" />
          </span>
          <span class="combo-part-kind">Bit</span>
          <span class="combo-part-name combo-part-go">
            <BitName bit={bit} />
            {/* Wortverbinder (U+2060): Der Pfeil bricht nie allein in die nächste Zeile um */}
            {'\u2060'}
            <ChevronRight aria-hidden="true" />
          </span>
        </button>
      </li>
    </ul>
  );
}
