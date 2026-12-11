/**
 * Kaufliste für limitierte Ware: Packungen, die es nur bei Events, in kleiner Auflage oder für kurze Zeit gibt.
 * Getrennt von der Wunschliste. Ein Eintrag ist entweder eine Packung aus der App (`code`) oder frei eingetragen
 * (`name`, dazu Preis und Notiz) – etwa ein Sondermodell, das die App noch nicht kennt.
 *
 * Der Bereich ist versteckt und erscheint nach fünfmal Tippen auf das Logo (lib/limitedUnlock.ts). Die Liste selbst
 * liegt im normalen Stand (UserState.limited) und wandert damit in Sicherung und Übertragung.
 */
import type { Database, Product } from './types';
import { rarityOf } from './rarity';
import { fmtNum } from './i18n';

export type LimitedCur = 'THB' | 'EUR' | 'JPY';

export interface LimitedPrice {
  amount: number;
  cur: LimitedCur;
}

export interface LimitedItem {
  id: string;
  /** Packung aus der App (Produktcode) – dann ohne `name` */
  code?: string;
  /** Eigener Eintrag: Bezeichnung */
  name?: string;
  /** Eigener Eintrag: gesehener oder erwarteter Preis */
  price?: LimitedPrice;
  /** Eigener Eintrag: Notiz, z. B. wo und wann es die Ware gibt */
  note?: string;
  /** Eigener Eintrag: als gekauft abgehakt (Packungen aus der App wandern stattdessen in die Sammlung) */
  bought?: boolean;
}

export const LIMITED_NAME_MAX = 60;
export const LIMITED_NOTE_MAX = 140;
/** Obergrenze der Liste – schützt den Speicher vor kaputten oder riesigen Importen */
export const LIMITED_MAX = 200;
export const LIMITED_CURS: LimitedCur[] = ['EUR', 'THB', 'JPY'];
export const CUR_SIGN: Record<LimitedCur, string> = { EUR: '€', THB: '฿', JPY: '¥' };

const text = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return t || undefined;
};

function price(v: unknown): LimitedPrice | undefined {
  const p = v as LimitedPrice | null;
  if (!p || typeof p !== 'object' || !Number.isFinite(p.amount) || p.amount <= 0 || p.amount >= 1e7 || !LIMITED_CURS.includes(p.cur)) return undefined;
  return { amount: p.amount, cur: p.cur };
}

/** Robust gegen kaputte Daten: ungültige Einträge fallen weg, doppelte IDs und doppelte Packungen ebenso. */
export function sanitizeLimited(raw: unknown): LimitedItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LimitedItem[] = [];
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const r of raw as Partial<LimitedItem>[]) {
    if (out.length >= LIMITED_MAX) break;
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || ids.has(r.id)) continue;
    if (typeof r.code === 'string' && r.code) {
      if (codes.has(r.code)) continue;
      codes.add(r.code);
      ids.add(r.id);
      out.push({ id: r.id, code: r.code });
      continue;
    }
    const name = text(r.name, LIMITED_NAME_MAX);
    if (!name) continue;
    ids.add(r.id);
    const p = price(r.price);
    const note = text(r.note, LIMITED_NOTE_MAX);
    out.push({ id: r.id, name, ...(p ? { price: p } : {}), ...(note ? { note } : {}), ...(r.bought === true ? { bought: true } : {}) });
  }
  return out;
}

/** Limitierte Packungen, die die App kennt (Event, Lotterie, kleine Auflage, Turnierpreis) – ohne Stadien und lose Teile */
export function limitedProducts(db: Pick<Database, 'products'>): Product[] {
  return db.products.filter((p) => !!p.bladeId && p.kind !== 'stadium' && (rarityOf(p) === 'limited' || rarityOf(p) === 'ultra'));
}

/** Was noch zu kaufen ist: alles außer abgehakten eigenen Einträgen */
export const openLimited = (items: LimitedItem[]) => items.filter((i) => !i.bought).length;

/** „890 ฿“, „24,90 €“, „¥2.700“ */
export function formatLimitedPrice(p: LimitedPrice): string {
  const n = fmtNum(p.amount, { maximumFractionDigits: p.cur === 'EUR' && !Number.isInteger(p.amount) ? 2 : 0, minimumFractionDigits: p.cur === 'EUR' && !Number.isInteger(p.amount) ? 2 : 0 });
  return p.cur === 'JPY' ? `¥${n}` : `${n} ${CUR_SIGN[p.cur]}`;
}

/**
 * Zählt schnelle Tipps hintereinander: `tap()` meldet true beim `times`-ten Tipp, wenn zwischen zwei Tipps nie mehr
 * als `gapMs` liegt. Danach beginnt die Zählung neu.
 */
export function tapCounter(times: number, gapMs: number, now: () => number = () => Date.now()): () => boolean {
  let count = 0;
  let last = -Infinity;
  return () => {
    const t = now();
    count = t - last <= gapMs ? count + 1 : 1;
    last = t;
    if (count < times) return false;
    count = 0;
    last = -Infinity;
    return true;
  };
}
