/**
 * Was hat die Sammlung gekostet, und was ist sie ungefähr wert? Drei Summen, jede nur aus dem, was belegt ist:
 * - bezahlt: die Preise, die im Kauf-Check eingetragen wurden (state.shopPrices)
 * - Neupreis: der Ladenpreis in Japan bzw. – bei Hasbro – in den USA (refPrice)
 * - Zweitmarkt: belegte Preise aus market.json
 * Zu jeder Summe gehört, für wie viele Käufe sie gilt – nichts wird auf den Rest hochgerechnet.
 */
import { marketFor, toEur } from './market';
import { groupKey, refPrice } from './price';
import type { ShopPrice } from './storage';
import type { Database, MarketFeed, Product, Rates } from './types';

/** Ein Kauf: eine Packung – bei Sets alle Einträge zusammen */
export interface Purchase {
  /** Code fürs Anzeigen und für Preise (bei Sets und Random Boostern der erste Eintrag) */
  code: string;
  product: Product;
  /** wie oft gekauft */
  count: number;
}

export interface Sum {
  /** Summe in Euro */
  eur: number;
  /** Käufe (Stück), die in der Summe stecken */
  packs: number;
}

export interface CollectionValue {
  /** alle Käufe in der Sammlung (Stück) */
  packs: number;
  paid: Sum;
  /** eingetragene Preise, die sich ohne Wechselkurs nicht umrechnen lassen (Stück) */
  paidNoRate: number;
  retail: Sum;
  resale: Sum;
  /** was für genau die Käufe mit belegtem Zweitmarkt-Preis bezahlt wurde – null, wenn nicht für alle eingetragen */
  resalePaid: number | null;
  /** Käufe ohne eingetragenen Preis – zum Nachtragen */
  unpriced: Purchase[];
}

/**
 * Die Sammlung als Käufe: Ein Set zählt einmal (so oft, wie sein häufigster Eintrag vorhanden ist), bei Random
 * Boostern ist jeder gezogene Kreisel eine eigene Packung. Preise hängen am ersten Eintrag der Gruppe (groupKey).
 */
export function purchases(db: Pick<Database, 'products'>, owned: Record<string, number>): Purchase[] {
  const head = new Map<string, Product>();
  for (const p of db.products) {
    const k = `${p.kind}:${groupKey(p)}`;
    if (!head.has(k)) head.set(k, p);
  }
  const out = new Map<string, Purchase>();
  for (const p of db.products) {
    const n = owned[p.code] ?? 0;
    if (n <= 0 || p.kind === 'stadium') continue;
    const first = head.get(`${p.kind}:${groupKey(p)}`)!;
    if (p.kind === 'set') {
      const cur = out.get(first.code);
      out.set(first.code, { code: first.code, product: first, count: Math.max(cur?.count ?? 0, n) });
    } else out.set(p.code, { code: first.code, product: p, count: n });
  }
  return [...out.values()];
}

export function collectionValue(db: Pick<Database, 'products'>, owned: Record<string, number>, shopPrices: Record<string, ShopPrice>, market: MarketFeed | null | undefined, rates: Rates | null): CollectionValue {
  const v: CollectionValue = { packs: 0, paid: { eur: 0, packs: 0 }, paidNoRate: 0, retail: { eur: 0, packs: 0 }, resale: { eur: 0, packs: 0 }, resalePaid: 0, unpriced: [] };
  for (const p of purchases(db, owned)) {
    v.packs += p.count;
    const price = shopPrices[p.product.code] ?? shopPrices[p.code];
    const paid = price ? (price.cur === 'EUR' ? price.amount : rates?.THB && rates.THB > 0 ? price.amount / rates.THB : null) : null;
    if (paid !== null) {
      v.paid.eur += paid * p.count;
      v.paid.packs += p.count;
    } else if (price) v.paidNoRate += p.count;
    else v.unpriced.push(p);

    const ref = refPrice(p.product, rates);
    if (ref) {
      v.retail.eur += ref.eur * p.count;
      v.retail.packs += p.count;
    }

    const resale = (marketFor(market, p.product.code) ?? marketFor(market, p.code))?.resale;
    const low = resale ? toEur(resale.low, resale.cur, rates) : null;
    if (low !== null) {
      v.resale.eur += low * p.count;
      v.resale.packs += p.count;
      v.resalePaid = v.resalePaid === null || paid === null ? null : v.resalePaid + paid * p.count;
    }
  }
  if (!v.resale.packs) v.resalePaid = null;
  return v;
}
