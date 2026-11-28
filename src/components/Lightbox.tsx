import { tr } from '../lib/i18n';
import { lockScroll } from '../lib/scrollLock';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fetchPhoto, largeUrl, samePhoto } from '../lib/images';
import { cutoutBlocked } from '../lib/cutout';
import type { Database } from '../lib/types';
import { useApp, type ImageKind } from '../lib/context';
import { ArrowUpRight } from 'lucide-preact';

/** Anzeigename eines Teils für die Bildunterschrift. */
function partName(db: Database, id: string, kind: ImageKind): string {
  if (kind === 'bit') {
    const bit = db.bits.find((b) => b.id === id);
    return bit ? `${bit.id} · ${bit.name}` : id;
  }
  if (kind === 'ratchet') return `Ratchet ${id}`;
  return db.blades.find((b) => b.id === id)?.name ?? id;
}

/**
 * Großansicht eines Teile-Fotos (Blade, Bit, Ratchet). Antippen irgendwo oder Escape schließt.
 *
 * Zuerst steht das kleine Foto da – auf demselben Weg geladen wie in den Karten (mit Lesefreigabe, ohne Referrer),
 * es kommt also aus dem Zwischenspeicher. Die große Fassung blendet erst darüber ein, wenn sie geprüft ist: Der
 * Server hat sie wirklich geliefert (`fetchPhoto`) und sie zeigt dasselbe Foto (`samePhoto`). Sonst bleibt das
 * kleine Foto stehen – ein Ersatzbild des Wikis erscheint hier nicht.
 */
export function Lightbox({ db, id, kind = 'blade', onClose }: { db: Database; id: string; kind?: ImageKind; onClose: () => void }) {
  const { images } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const store = kind === 'bit' ? images.bits : kind === 'ratchet' ? images.ratchets : images.blades;
  const img = store?.[id];
  const name = partName(db, id, kind);
  const thumb = img?.thumb;
  const large = thumb ? largeUrl(thumb) : undefined;
  // Große Fassung: geprüfte Adresse zum Laden, und ob sie fertig geladen ist und zum kleinen Foto passt.
  const [full, setFull] = useState<{ of: string; url: string } | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  // Kleines Foto, dessen Laden mit Lesefreigabe gescheitert ist – dann normal laden.
  const [noAccess, setNoAccess] = useState<string | null>(null);
  const small = useRef<HTMLImageElement>(null);

  useEffect(() => {
    // Ohne eigene große Fassung (Foto liegt nur in einer Größe vor) ist das kleine Foto schon die Großansicht.
    if (!thumb || !large || large === thumb) return;
    const stop = new AbortController();
    let owned: string | null = null;
    void fetchPhoto(large, stop.signal).then((r) => {
      if (!r) return;
      if (stop.signal.aborted) {
        if (r.owned) URL.revokeObjectURL(r.url);
        return;
      }
      if (r.owned) owned = r.url;
      setFull({ of: thumb, url: r.url });
    });
    return () => {
      stop.abort();
      if (owned) URL.revokeObjectURL(owned);
    };
  }, [thumb, large]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    // Capture-Phase + stopImmediatePropagation: Escape schließt nur die Lightbox, nicht das Fenster darunter.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    const unlock = lockScroll();
    return () => {
      unlock();
      document.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);

  if (!img || !thumb) return null;
  const cls = kind === 'blade' ? '' : ' lightbox-part';
  const cors = !cutoutBlocked() && noAccess !== thumb;
  const fullUrl = full?.of === thumb ? full.url : null;
  const shown = fullUrl !== null && ready === fullUrl;
  return (
    <div ref={ref} class="lightbox" role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} onClick={onClose}>
      {/* Das (schon geladene) kleine Bild steht sofort da und bleibt darunter liegen; das große blendet darüber ein, sobald es geprüft da ist. */}
      {/* Reihenfolge der Attribute: Abrufart (referrerpolicy, crossorigin) vor `src` – siehe docs/wiki-fotos.md. */}
      <div class="lightbox-pic">
        <img
          key={cors ? 'cors' : 'plain'}
          ref={small}
          referrerpolicy="no-referrer"
          crossorigin={cors ? 'anonymous' : undefined}
          src={thumb}
          alt={shown ? '' : name}
          aria-hidden={shown ? 'true' : undefined}
          class={`lightbox-ph${cls}`}
          onError={() => cors && setNoAccess(thumb)}
        />
        {fullUrl && (
          <img
            key={fullUrl}
            referrerpolicy="no-referrer"
            src={fullUrl}
            alt={shown ? name : ''}
            aria-hidden={shown ? undefined : 'true'}
            class={`lightbox-full${cls}${shown ? ' ready' : ''}`}
            onLoad={(e) => samePhoto(small.current, e.currentTarget) && setReady(fullUrl)}
          />
        )}
      </div>
      <p class="lightbox-cap">
        <strong>{name}</strong>
        <a href={img.page} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
          {tr('Bild: Beyblade Wiki')} <ArrowUpRight aria-hidden="true" />
        </a>
      </p>
      <button type="button" class="icon-btn lightbox-close" aria-label={tr('Schließen')} onClick={onClose}>
        ×
      </button>
    </div>
  );
}
