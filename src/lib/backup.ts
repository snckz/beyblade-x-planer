/**
 * Sicherung im Blick: Wann wurde zuletzt als Datei gesichert, und was hat sich seitdem geändert?
 *
 * Hintergrund: Alle Daten liegen im Speicher des Browsers. Wird die App vom Home-Bildschirm entfernt (oder werden die
 * Website-Daten gelöscht), sind sie weg – die einzige Kopie außerhalb ist die exportierte Datei. Eine Web-App darf
 * Dateien nicht von selbst ablegen; deshalb merkt sie sich den zuletzt gesicherten Stand und erinnert, wenn er veraltet.
 *
 * Der Merker liegt bewusst neben dem eigentlichen Stand (eigener Schlüssel) und steht nicht in der Sicherungsdatei.
 */
import { EMPTY_STATE, exportState, sanitize, type UserState } from './storage';
import { saveBlob } from './download';

export const BACKUP_KEY = 'bxplaner:backup';

/** Was eine Sicherung schützt. Gelesene Meldungen und Anzeige-Einstellungen zählen nicht als Änderung. */
type Tracked = Pick<UserState, 'owned' | 'combos' | 'deck' | 'opponent' | 'wishlist' | 'barcodes' | 'matches' | 'shopPrices' | 'limited'>;

export interface BackupMark {
  /** Zeitpunkt der Sicherung (ISO) */
  at: string;
  /** Stand, der gesichert wurde */
  snapshot: Tracked;
}

export type BackupStatus =
  /** nichts da, was zu sichern wäre */
  | { kind: 'empty' }
  /** Daten vorhanden, aber noch nie gesichert */
  | { kind: 'never'; changes: number }
  /** gesichert und seitdem unverändert */
  | { kind: 'saved'; at: string }
  /** gesichert, seitdem geändert */
  | { kind: 'changed'; at: string; changes: number };

const tracked = (s: UserState): Tracked => ({
  owned: s.owned,
  combos: s.combos,
  deck: s.deck,
  opponent: s.opponent,
  wishlist: s.wishlist,
  barcodes: s.barcodes,
  matches: s.matches,
  shopPrices: s.shopPrices,
  limited: s.limited,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Einträge einer Zuordnung, die nur auf einer Seite stehen oder verschieden sind */
function mapChanges(a: Record<string, unknown>, b: Record<string, unknown>): number {
  let n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) n++;
  return n;
}

/** Einträge mit `id`: neu, entfernt oder bearbeitet */
function listChanges<T extends { id: string }>(a: T[], b: T[]): number {
  return mapChanges(Object.fromEntries(a.map((x) => [x.id, x])), Object.fromEntries(b.map((x) => [x.id, x])));
}

/**
 * Wie viele Dinge unterscheiden sich zwischen zwei Ständen? Gezählt wird, was man selbst als „eine Änderung“ sieht:
 * je Produkt, Kombo, Kampf, Wunsch, gelerntem Barcode, Preis und Eintrag der Limitiert-Liste eine – Deck und
 * Gegner-Deck jeweils als Ganzes.
 * Hin und zurück (hinzugefügt und wieder entfernt) ergibt 0.
 */
export function countChanges(a: Tracked, b: Tracked): number {
  const set = (xs: string[]) => Object.fromEntries(xs.map((x) => [x, true]));
  return (
    mapChanges(a.owned, b.owned) +
    listChanges(a.combos, b.combos) +
    listChanges(a.matches, b.matches) +
    mapChanges(set(a.wishlist), set(b.wishlist)) +
    mapChanges(a.barcodes, b.barcodes) +
    mapChanges(a.shopPrices, b.shopPrices) +
    listChanges(a.limited, b.limited) +
    (same(a.deck, b.deck) ? 0 : 1) +
    (same(a.opponent, b.opponent) ? 0 : 1)
  );
}

export function backupStatus(state: UserState, mark: BackupMark | null): BackupStatus {
  const now = tracked(state);
  if (!mark) {
    const changes = countChanges(tracked(EMPTY_STATE), now);
    return changes ? { kind: 'never', changes } : { kind: 'empty' };
  }
  const changes = countChanges(mark.snapshot, now);
  return changes ? { kind: 'changed', at: mark.at, changes } : { kind: 'saved', at: mark.at };
}

/** Ab wie vielen Änderungen die App oben in der Sammlung erinnert */
export const REMIND_CHANGES = 3;
/** … oder wenn die letzte Sicherung so alt ist (Tage) und es überhaupt Änderungen gibt */
export const REMIND_DAYS = 7;

/** Soll die App von sich aus erinnern? Nicht bei jeder Kleinigkeit – erst, wenn sich etwas angesammelt hat. */
export function shouldRemind(status: BackupStatus, now = Date.now()): boolean {
  if (status.kind === 'never') return true;
  if (status.kind !== 'changed') return false;
  if (status.changes >= REMIND_CHANGES) return true;
  const age = now - Date.parse(status.at);
  return !Number.isFinite(age) || age >= REMIND_DAYS * 86400000;
}

export function loadBackupMark(): BackupMark | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<BackupMark> | null;
    if (!r || typeof r.at !== 'string' || !Number.isFinite(Date.parse(r.at)) || !r.snapshot || typeof r.snapshot !== 'object') return null;
    // Derselbe Schutz wie beim eigentlichen Stand: kaputte Einträge fallen weg, statt den Vergleich zu stören
    return { at: r.at, snapshot: tracked(sanitize(r.snapshot)) };
  } catch {
    return null;
  }
}

/** Merkt sich `state` als gesichert. Gibt den Merker zurück – auch wenn er sich nicht speichern ließ. */
export function markBackedUp(state: UserState, at = new Date()): BackupMark {
  const mark: BackupMark = { at: at.toISOString(), snapshot: tracked(state) };
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(mark));
  } catch {
    /* Speicher blockiert: gilt dann bis zum Schließen der App */
  }
  return mark;
}

export const backupFileName = (at = new Date()) => `beyblade-sammlung-${at.toISOString().slice(0, 10)}.json`;

/** `saved`: Datei übergeben (Teilen-Menü bestätigt, Download gestartet oder Android-App). `cancelled`: Teilen-Menü abgebrochen. */
export type BackupResult = 'saved' | 'cancelled';

/**
 * Schreibt die Sicherungsdatei.
 * Wo das Teilen-Menü Dateien annimmt (iPhone), geht sie dorthin: „In Dateien sichern“ ist dann ein Tipp, und die App
 * erfährt, ob gesichert oder abgebrochen wurde. Sonst wie bisher als Download bzw. über die Android-App.
 * Muss direkt aus einem Tipp heraus aufgerufen werden (das Teilen-Menü öffnet sich nur dann).
 */
export async function saveBackupFile(state: UserState, at = new Date()): Promise<BackupResult> {
  const text = exportState(state);
  const name = backupFileName(at);
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File !== 'undefined') {
    const file = new File([text], name, { type: 'application/json' });
    let can: boolean;
    try {
      can = nav.canShare({ files: [file] });
    } catch {
      can = false;
    }
    if (can) {
      try {
        await nav.share({ files: [file] });
        return 'saved';
      } catch (e) {
        // Vom Menschen abgebrochen: nichts gesichert. Jeder andere Fehler: auf den Download ausweichen.
        if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      }
    }
  }
  await saveBlob(new Blob([text], { type: 'application/json' }), name);
  return 'saved';
}
