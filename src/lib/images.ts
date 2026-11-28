import type { ImageIndex } from './types';
import { cutoutBlocked } from './cutout';

/** Größere Wiki-Variante für die Großansicht (Thumbnail-Breite in der URL anpassen, falls vorhanden). */
export function largeUrl(thumb: string): string {
  return thumb.replace(/scale-to-width-down\/\d+/, 'scale-to-width-down/700');
}

/** Ergebnis von `fetchPhoto`: Adresse zum Anzeigen; `owned` = eigene Objekt-Adresse, die der Aufrufer wieder freigibt. */
export interface FetchedPhoto {
  url: string;
  owned: boolean;
}

/**
 * Holt ein Wiki-Foto so, dass die Antwort des Servers geprüft werden kann – auf demselben Weg wie die Karten
 * (mit Lesefreigabe, ohne Referrer).
 *
 * Hintergrund: Das Wiki liefert für abgelehnte Abrufe kein „Fehler“, sondern ein graues Ersatzbild mit dem Status 404.
 * Ein `<img>` zeigt so ein Ersatzbild an, als wäre es das Foto. Hier wird der Status gelesen:
 *  - Foto da: Adresse der geladenen Daten (`owned: true`).
 *  - Server lehnt ab oder liefert kein Bild: `null` – der Aufrufer bleibt bei dem Foto, das er schon zeigt.
 *  - Status nicht lesbar (Wiki erlaubt das Auslesen nicht, kein Netz): die Adresse selbst (`owned: false`), der
 *    Aufrufer lädt sie normal und prüft das Ergebnis mit `samePhoto`.
 */
export async function fetchPhoto(url: string, signal?: AbortSignal): Promise<FetchedPhoto | null> {
  if (cutoutBlocked() || typeof fetch === 'undefined') return { url, owned: false };
  let res: Response;
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  } catch {
    return signal?.aborted ? null : { url, owned: false };
  }
  if (!res.ok || !(res.headers.get('content-type') ?? 'image/').startsWith('image/')) return null;
  try {
    const blob = await res.blob();
    return signal?.aborted || !blob.size ? null : { url: URL.createObjectURL(blob), owned: true };
  } catch {
    return null;
  }
}

interface Sized {
  naturalWidth: number;
  naturalHeight: number;
}

/**
 * Zeigt `large` dasselbe Foto wie `thumb`, nur größer? Verglichen werden die Bildmaße: Die große Fassung ist
 * mindestens so breit wie die kleine und hat dasselbe Seitenverhältnis. Ein Ersatzbild des Servers fällt so auf.
 * Ist die kleine Fassung (noch) nicht geladen, gibt es nichts zu vergleichen – dann gilt die große.
 */
export function samePhoto(thumb: Sized | null | undefined, large: Sized): boolean {
  if (!large.naturalWidth || !large.naturalHeight) return false;
  if (!thumb?.naturalWidth || !thumb.naturalHeight) return true;
  if (large.naturalWidth < thumb.naturalWidth) return false;
  const a = thumb.naturalWidth / thumb.naturalHeight;
  const b = large.naturalWidth / large.naturalHeight;
  return Math.abs(a - b) / a < 0.04;
}

/** Alle URLs, die vorgeladen werden sollen: zuerst Blades (werden am häufigsten vergrößert), dann Bits und Ratchets. */
export function preloadList(index: ImageIndex): string[] {
  const groups = [index.blades, index.bits ?? {}, index.ratchets ?? {}];
  const urls: string[] = [];
  for (const g of groups) for (const img of Object.values(g)) urls.push(largeUrl(img.thumb));
  return [...new Set(urls)];
}

/**
 * Lädt die großen Fotos im Hintergrund in den Browser-Cache, damit die Großansicht sofort erscheint.
 * Startet erst, wenn die App ruhig ist, lädt höchstens `parallel` Bilder gleichzeitig und
 * respektiert den Datensparmodus. Rückgabe: Funktion zum Abbrechen.
 */
export function preloadImages(index: ImageIndex, { parallel = 3, delayMs = 2500 } = {}): () => void {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; type?: string } };
  if (nav.connection?.saveData || nav.connection?.type === 'cellular' || /(^|-)2g$/.test(nav.connection?.effectiveType ?? '')) return () => {};
  // Höchstens einmal pro Woche: danach liegen die Bilder im Browser-Cache – spart mobiles Datenvolumen (Roaming).
  const STAMP = 'bxplaner:preloaded';
  try {
    const last = Number(localStorage.getItem(STAMP) ?? 0);
    if (Date.now() - last < 7 * 864e5) return () => {};
  } catch {
    /* Speicher blockiert: trotzdem vorladen */
  }
  const queue = preloadList(index);
  if (typeof navigator.onLine === 'boolean' && !navigator.onLine) return () => {};
  let stopped = false;
  let timer = 0;
  let loaded = 0;
  const total = queue.length;
  const next = () => {
    if (stopped) return;
    const url = queue.shift();
    if (!url) {
      // Nur merken, wenn die meisten Bilder wirklich geladen wurden (nicht bei Funkloch)
      if (loaded < total * 0.8) return;
      try {
        localStorage.setItem(STAMP, String(Date.now()));
      } catch {
        /* egal */
      }
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    // Dieselbe Abrufart wie Karten, Steckbrief und Großansicht (mit Lesefreigabe): Safari hält Abrufe mit und ohne
    // Lesefreigabe getrennt vor – nur so nützt das Vorladen dort auch.
    if (!cutoutBlocked()) img.crossOrigin = 'anonymous';
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low';
    img.onload = () => {
      loaded++;
      next();
    };
    img.onerror = () => next();
    img.src = url;
  };
  const start = () => {
    for (let i = 0; i < parallel; i++) next();
  };
  timer = window.setTimeout(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(start, { timeout: 3000 });
    else start();
  }, delayMs);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
