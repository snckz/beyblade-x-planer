// Kosten und Wert der Sammlung (lib/collectionValue.ts): drei Summen, jede nur aus Belegtem – und immer mit der
// Angabe, für wie viele Packungen sie gilt. Nichts wird auf den Rest hochgerechnet.
import { describe, expect, it } from 'vitest';
import { collectionValue, purchases } from '../src/lib/collectionValue';
import type { Database, MarketFeed, Product, Rates } from '../src/lib/types';

const rates: Rates = { source: 'Test', date: '2026-12-08', base: 'EUR', JPY: 200, THB: 40, USD: 1.25 };
const P = (code: string, kind: Product['kind'], extra: Partial<Product> = {}): Product => ({ code, name: code, kind, verified: true, bladeId: `B-${code}`, ratchetId: '3-60', bitId: 'F', ...extra }) as Product;
const db = {
  products: [
    P('BX-01', 'starter', { priceJpy: 2000 }),
    P('BX-02', 'booster', { priceJpy: 1000 }),
    P('G100', 'starter', { region: 'hasbro', priceUsd: 12.5 }),
    P('BX-08-01', 'set', { priceJpy: 4000 }),
    P('BX-08-02', 'set', { priceJpy: 4000 }),
    P('BX-14-01', 'random-booster', { priceJpy: 1200 }),
    P('BX-14-02', 'random-booster', { priceJpy: 1200 }),
    P('BX-99', 'booster'),
    P('BX-10', 'stadium', { priceJpy: 3000, bladeId: undefined }),
  ],
} as unknown as Pick<Database, 'products'>;
const src = [{ name: 'Quelle', url: 'https://example.org/a' }];
const market: MarketFeed = {
  updatedAt: '2026-12-10',
  items: [{ code: 'BX-01', access: 'hard', note: 'x', asOf: '2026-12-01', sources: src, resale: { low: 50, cur: 'USD', basis: 'asking', asOf: '2026-12-01', url: 'https://example.org/b' } }],
} as MarketFeed;

describe('Käufe aus der Sammlung', () => {
  it('ein Set zählt einmal, Random Booster je gezogenem Kreisel, Stadien gar nicht', () => {
    const list = purchases(db, { 'BX-01': 2, 'BX-08-01': 1, 'BX-08-02': 1, 'BX-14-01': 1, 'BX-14-02': 2, 'BX-10': 1, 'WEG-1': 3 });
    expect(list.map((p) => [p.code, p.product.code, p.count])).toEqual([
      ['BX-01', 'BX-01', 2],
      ['BX-08-01', 'BX-08-01', 1],
      ['BX-14-01', 'BX-14-01', 1],
      ['BX-14-01', 'BX-14-02', 2],
    ]);
  });
});

describe('Kosten und Wert', () => {
  it('bezahlt: nur eingetragene Preise, Baht umgerechnet, mal Anzahl', () => {
    const v = collectionValue(db, { 'BX-01': 2, 'BX-02': 1, 'BX-99': 1 }, { 'BX-01': { amount: 800, cur: 'THB' }, 'BX-02': { amount: 9, cur: 'EUR' } }, null, rates);
    expect(v.packs).toBe(4);
    expect(v.paid).toEqual({ eur: 2 * 20 + 9, packs: 3 });
    expect(v.unpriced.map((p) => p.code)).toEqual(['BX-99']);
  });

  it('Set und Random Booster: der Preis hängt am ersten Eintrag der Packung', () => {
    const v = collectionValue(db, { 'BX-08-01': 1, 'BX-08-02': 1, 'BX-14-02': 2 }, { 'BX-08-01': { amount: 30, cur: 'EUR' }, 'BX-14-01': { amount: 8, cur: 'EUR' } }, null, rates);
    expect(v.packs).toBe(3);
    expect(v.paid).toEqual({ eur: 30 + 2 * 8, packs: 3 });
    // Neupreis: das Set einmal, der Random Booster zweimal
    expect(v.retail).toEqual({ eur: 4000 / 200 + (2 * 1200) / 200, packs: 3 });
  });

  it('Neupreis: Japan-Preis oder – bei Hasbro – der US-Preis; Packungen ohne Preis zählen nicht mit', () => {
    const v = collectionValue(db, { 'BX-01': 1, G100: 1, 'BX-99': 1 }, {}, null, rates);
    expect(v.retail).toEqual({ eur: 10 + 10, packs: 2 });
    expect(v.paid).toEqual({ eur: 0, packs: 0 });
    expect(v.unpriced).toHaveLength(3);
  });

  it('Zweitmarkt: nur belegte Preise – mit dem, was genau dafür bezahlt wurde', () => {
    const v = collectionValue(db, { 'BX-01': 2, 'BX-02': 1 }, { 'BX-01': { amount: 15, cur: 'EUR' } }, market, rates);
    expect(v.resale).toEqual({ eur: 2 * 40, packs: 2 });
    expect(v.resalePaid).toBe(30);
    // ohne eingetragenen Preis gibt es keinen Vergleich
    expect(collectionValue(db, { 'BX-01': 1 }, {}, market, rates).resalePaid).toBeNull();
    // ohne belegten Preis keine Zweitmarkt-Summe
    expect(collectionValue(db, { 'BX-02': 1 }, { 'BX-02': { amount: 9, cur: 'EUR' } }, market, rates)).toMatchObject({ resale: { eur: 0, packs: 0 }, resalePaid: null });
  });

  it('ohne Wechselkurse: Euro-Preise zählen, Baht-Preise werden als nicht umrechenbar gemeldet', () => {
    const v = collectionValue(db, { 'BX-01': 1, 'BX-02': 1 }, { 'BX-01': { amount: 800, cur: 'THB' }, 'BX-02': { amount: 9, cur: 'EUR' } }, market, null);
    expect(v.paid).toEqual({ eur: 9, packs: 1 });
    expect(v.paidNoRate).toBe(1);
    expect(v.unpriced).toHaveLength(0);
    expect(v.retail.packs).toBe(0);
    expect(v.resale.packs).toBe(0);
  });

  it('leere Sammlung: alles null', () => {
    expect(collectionValue(db, {}, {}, market, rates)).toMatchObject({ packs: 0, paid: { packs: 0 }, retail: { packs: 0 }, resale: { packs: 0 }, resalePaid: null, unpriced: [] });
  });
});
