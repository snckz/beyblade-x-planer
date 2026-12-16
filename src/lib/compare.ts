/**
 * Tausch-Vergleich mit einer zweiten Sammlung – ohne Server: Jede Seite zeigt einen Code (Link oder QR-Code),
 * der nur Sammlung und Wunschliste enthält. Die App vergleicht und zeigt, wer welches Teil doppelt hat, das der
 * anderen Seite fehlt. Es wird nichts übernommen und nichts gespeichert.
 * Format im Link: #compare=<Code wie bei der Übertragung> mit { v: 1, o: Sammlung, w: Wunschliste }.
 */
import { ownedParts } from './data';
import { partName, type PartKind } from './metaUsage';
import { sanitize, type UserState } from './storage';
import { decodeJson, encodeJson } from './transfer';
import type { Database, MetaFeed } from './types';

/** Was beim Vergleich geteilt wird */
export interface Shared {
  owned: Record<string, number>;
  wishlist: string[];
}

export const COMPARE_HASH = '#compare=';

export const encodeCompare = (state: Pick<UserState, 'owned' | 'wishlist'>): Promise<string> =>
  encodeJson({ v: 1, o: Object.fromEntries(Object.entries(state.owned).filter(([, n]) => n > 0)), w: state.wishlist });

/** Liest einen Vergleichs-Code – und auch einen Übertragungs-Code, falls so einer geschickt wurde (daraus zählt nur die Sammlung). */
export async function decodeCompare(code: string): Promise<Shared> {
  const raw = await decodeJson(code);
  if (!raw || typeof raw !== 'object') throw new Error('format');
  const r = raw as { o?: unknown; w?: unknown; owned?: unknown; wishlist?: unknown };
  // Dieselbe Prüfung wie beim Laden der eigenen Daten: nur gültige Codes und Anzahlen bleiben übrig
  const clean = sanitize({ owned: r.o ?? r.owned, wishlist: r.w ?? r.wishlist });
  return { owned: clean.owned, wishlist: clean.wishlist };
}

/** Akzeptiert den ganzen Link (aus dem QR-Code) oder nur den Code (eingefügt). */
export function extractCompareCode(input: string): string | null {
  const t = input.trim();
  const m = /#(?:compare|import)=([A-Za-z0-9._-]+)/.exec(t) ?? /^([zj]\.[A-Za-z0-9_-]+)$/.exec(t);
  return m ? m[1]! : null;
}

export const compareLink = (code: string, base = `${location.origin}${location.pathname}`) => `${base}${COMPARE_HASH}${code}`;

/** Ein Teil, das die eine Seite übrig hat und der anderen fehlt */
export interface TradeItem {
  kind: PartKind;
  id: string;
  name: string;
  /** so viele sind übrig (Anzahl minus eins, das man behält) */
  spare: number;
  /** Anteil an den Siegerdecks (0 … 1), 0 ohne Turnier-Daten */
  share: number;
  /** steckt in einer Packung auf der Wunschliste der Seite, die es bekommt */
  wished: boolean;
}

const KIND_ORDER: Record<PartKind, number> = { blade: 0, ratchet: 1, bit: 2 };

/** Wie oft jedes Teil in den Siegerdecks steckt (Anteil) */
function shares(meta: MetaFeed | null | undefined): (kind: PartKind, id: string) => number {
  const total = meta?.decksTotal ?? 0;
  if (!meta?.counts || total <= 0) return () => 0;
  const decks = new Map<string, number>();
  for (const [k, n] of Object.entries(meta.counts)) {
    const [b = '', r = '', t = ''] = k.split('|');
    for (const key of [`blade:${b}`, r ? `ratchet:${r}` : '', `bit:${t}`]) if (key) decks.set(key, (decks.get(key) ?? 0) + n);
  }
  return (kind, id) => Math.min(1, (decks.get(`${kind}:${id}`) ?? 0) / total);
}

/** Teile, die `giver` mindestens zweimal hat und `taker` gar nicht – das im Turnier meistgespielte zuerst. */
export function tradeList(db: Database, meta: MetaFeed | null | undefined, giver: Shared, taker: Shared): TradeItem[] {
  const give = ownedParts(db, giver.owned);
  const take = ownedParts(db, taker.owned);
  const share = shares(meta);
  const wished = new Set<string>();
  for (const p of db.products) {
    if (!taker.wishlist.includes(p.code)) continue;
    if (p.bladeId) wished.add(`blade:${p.bladeId}`);
    if (p.ratchetId) wished.add(`ratchet:${p.ratchetId}`);
    if (p.bitId) wished.add(`bit:${p.bitId}`);
  }
  const out: TradeItem[] = [];
  const collect = (kind: PartKind, from: Map<string, number>, to: Map<string, number>) => {
    for (const [id, n] of from) if (n >= 2 && !to.has(id)) out.push({ kind, id, name: partName(db, kind, id), spare: n - 1, share: share(kind, id), wished: wished.has(`${kind}:${id}`) });
  };
  collect('blade', give.blades, take.blades);
  collect('ratchet', give.ratchets, take.ratchets);
  collect('bit', give.bits, take.bits);
  return out.sort((a, b) => b.share - a.share || Number(b.wished) - Number(a.wished) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
}

export interface Comparison {
  /** die andere Seite hat es doppelt, hier fehlt es */
  forMe: TradeItem[];
  /** hier doppelt, fehlt der anderen Seite */
  forThem: TradeItem[];
  /** Packungen im Code der anderen Seite (Stück) */
  theirPacks: number;
  /** davon kennt diese App-Version so viele nicht (Stück) – sie zählen nicht mit */
  unknown: number;
}

export function compareCollections(db: Database, meta: MetaFeed | null | undefined, mine: Shared, theirs: Shared): Comparison {
  const known = new Set(db.products.map((p) => p.code));
  const all = Object.entries(theirs.owned).filter(([, n]) => n > 0);
  return {
    forMe: tradeList(db, meta, theirs, mine),
    forThem: tradeList(db, meta, mine, theirs),
    theirPacks: all.reduce((s, [, n]) => s + n, 0),
    unknown: all.filter(([code]) => !known.has(code)).reduce((s, [, n]) => s + n, 0),
  };
}
