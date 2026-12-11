/**
 * Daten schon beim Start anfordern – gleichzeitig mit dem Laden der Programmteile statt erst danach.
 *
 * main.tsx stößt die Abrufe an, bevor Sprache und App geladen sind; lib/data.ts holt sie hier ab. Jeder Abruf wird
 * nur einmal übergeben: „Erneut versuchen“ und jeder spätere Aufruf fragen frisch an.
 * Bewusst ohne weitere Importe – das Modul liegt im ersten Programmteil und soll ihn nicht vergrößern.
 */
const base = import.meta.env.BASE_URL;

/** Alle Dateien, die die App beim Start lädt (public/data) */
export const DATA_FILES = ['db.json', 'news.json', 'images.json', 'events.json', 'rates.json', 'meta.json', 'barcodes.json', 'aliases.json', 'market.json'] as const;

const early = new Map<string, Promise<Response>>();

/** no-cache: Der Browser fragt neu nach, der Service Worker liefert offline die letzte Version. */
const request = (file: string) => fetch(`${base}data/${file}`, { cache: 'no-cache' });

export function startDataRequests(): void {
  if (typeof fetch === 'undefined') return;
  for (const file of DATA_FILES) {
    const res = request(file);
    // Scheitert der Abruf, bevor ihn jemand abholt, soll das keine „unbehandelte“ Fehlermeldung auslösen –
    // wer ihn abholt, bekommt den Fehler trotzdem.
    res.catch(() => undefined);
    early.set(file, res);
  }
}

/** Der beim Start angestoßene Abruf (einmalig), sonst ein neuer. */
export function dataRequest(file: string): Promise<Response> {
  const res = early.get(file);
  early.delete(file);
  return res ?? request(file);
}
