// Fehlende Turnier-Teile (lib/metaGaps.ts): die meistgespielten Teile aus den Siegerdecks, die nicht in der Sammlung
// sind, und die Packungen, in denen sie stecken.
import { describe, expect, it } from 'vitest';
import { metaGaps } from '../src/lib/metaGaps';
import type { Database, MetaFeed, Product } from '../src/lib/types';

const P = (code: string, kind: Product['kind'], bladeId: string | undefined, ratchetId: string | undefined, bitId: string | undefined, extra: Partial<Product> = {}): Product =>
  ({ code, name: code, kind, verified: true, bladeId, ratchetId, bitId, ...extra }) as Product;
const db = {
  blades: [
    { id: 'Rod', name: 'Wizard Rod', line: 'UX', type: 'stamina', spin: 'right', verified: true },
    { id: 'Shark', name: 'Shark Scale', line: 'UX', type: 'attack', spin: 'right', verified: true },
    { id: 'Dran', name: 'Dran Sword', line: 'BX', type: 'attack', spin: 'right', verified: true },
    { id: 'Old', name: 'Old Blade', line: 'BX', type: 'balance', spin: 'right', verified: true },
  ],
  ratchets: [{ id: '1-60' }, { id: '3-60' }, { id: '9-60' }],
  bits: [{ id: 'H', name: 'Hexa', type: 'balance' }, { id: 'F', name: 'Flat', type: 'attack' }, { id: 'B', name: 'Ball', type: 'stamina' }],
  products: [
    P('UX-03', 'booster', 'Rod', '5-70', 'DB'),
    P('G200', 'starter', 'Rod', '5-70', 'DB', { region: 'hasbro' }),
    P('UX-01', 'starter', 'Old', '1-60', 'F'),
    P('BX-20-01', 'set', 'Dran', '1-60', 'H'),
    P('BX-20-02', 'set', 'Shark', '3-60', 'F'),
    P('BX-31-01', 'random-booster', 'Old', '3-60', 'H'),
    P('BX-31-02', 'random-booster', 'Dran', '3-60', 'F'),
    P('BX-31-03', 'random-booster', 'Old', '9-60', 'B'),
    P('BX-10', 'stadium', undefined, undefined, undefined),
    P('BX-01', 'starter', 'Dran', '3-60', 'F'),
  ],
} as unknown as Database;
// 100 Decks: 1-60 63, Rod 60, H 50, F 24, Shark 20, 3-60 20, Lost 10 (in keiner Packung), Dran 4 (unter der Schwelle von 5 %)
const meta = {
  updatedAt: '2026-12-05',
  decksTotal: 100,
  combos: [],
  counts: { 'Rod|1-60|H': 50, 'Shark|3-60|F': 20, 'Rod|1-60|Lost': 10, 'Dran|1-60|F': 3, 'Dran||F': 1 },
} as unknown as MetaFeed;

describe('Fehlende Turnier-Teile', () => {
  it('leere Sammlung: alle regelmäßig gespielten Teile fehlen, das meistgespielte zuerst', () => {
    const g = metaGaps(db, meta, {})!;
    expect(g.total).toBe(100);
    expect(g.parts.map((p) => [p.kind, p.id, p.decks])).toEqual([
      ['ratchet', '1-60', 63],
      ['blade', 'Rod', 60],
      ['bit', 'H', 50],
      ['bit', 'F', 24],
      ['blade', 'Shark', 20],
      ['ratchet', '3-60', 20],
      ['bit', 'Lost', 10],
    ]);
    // Dran steckt nur in 4 % der Decks: zu selten gespielt
    expect(g.parts.find((p) => p.id === 'Dran')).toBeUndefined();
  });

  it('was in der Sammlung ist, fehlt nicht mehr', () => {
    const g = metaGaps(db, meta, { 'UX-01': 1, 'UX-03': 1 })!;
    expect(g.parts.map((p) => p.id)).toEqual(['H', 'Shark', '3-60', 'Lost']);
  });

  it('Packungen je Teil: die mit den meisten fehlenden Teilen zuerst, Sets als eine Packung, Random Booster zuletzt mit Chance', () => {
    const g = metaGaps(db, meta, {})!;
    const ratchet = g.parts.find((p) => p.id === '1-60')!;
    expect(ratchet.packs.map((p) => p.product.code)).toEqual(['BX-20-01', 'UX-01']);
    // das Set bringt gleich fünf fehlende Teile
    expect(ratchet.packs[0]!.parts.map((x) => x.id)).toEqual(['1-60', 'H', 'F', 'Shark', '3-60']);
    expect(ratchet.packs[0]!.chance).toBeNull();
    const bit = g.parts.find((p) => p.id === 'H')!;
    expect(bit.packs.map((p) => [p.product.code, p.chance])).toEqual([
      ['BX-20-01', null],
      ['BX-31-01', { hits: 1, of: 3 }],
    ]);
  });

  it('gleicher Inhalt als Takara- und Hasbro-Packung: die bevorzugte Sorte steht vorn', () => {
    const rod = (preferHasbro: boolean) => metaGaps(db, meta, {}, 5, preferHasbro)!.parts.find((p) => p.id === 'Rod')!.packs.map((p) => p.product.code);
    expect(rod(false)).toEqual(['UX-03', 'G200']);
    expect(rod(true)).toEqual(['G200', 'UX-03']);
  });

  it('ein Teil, das in keiner Packung steckt, steht trotzdem da – ohne Packungen', () => {
    expect(metaGaps(db, meta, {})!.parts.find((p) => p.id === 'Lost')!.packs).toEqual([]);
  });

  it('meistgespielte Kombos: was dafür fehlt – eine Kombo ohne Ratchet braucht keinen', () => {
    const g = metaGaps(db, meta, { 'UX-03': 1, 'UX-01': 1 }, 5)!;
    expect(g.combos.map((c) => [c.bladeId, c.ratchetId, c.bitId, c.decks, c.missing.map((m) => m.name)])).toEqual([
      ['Rod', '1-60', 'H', 50, ['Bit Hexa (H)']],
      ['Shark', '3-60', 'F', 20, ['Shark Scale', 'Ratchet 3-60']],
      ['Rod', '1-60', 'Lost', 10, ['Bit Lost']],
      ['Dran', '1-60', 'F', 3, ['Dran Sword']],
      ['Dran', null, 'F', 1, ['Dran Sword']],
    ]);
    expect(metaGaps(db, meta, { 'UX-03': 1, 'BX-20-01': 1 }, 1)!.combos[0]!.missing).toEqual([]);
  });

  it('ohne Turnier-Zählung gibt es kein Ergebnis', () => {
    expect(metaGaps(db, null, {})).toBeNull();
    expect(metaGaps(db, { ...meta, counts: undefined } as MetaFeed, {})).toBeNull();
    expect(metaGaps(db, { ...meta, decksTotal: 0 } as MetaFeed, {})).toBeNull();
  });
});
