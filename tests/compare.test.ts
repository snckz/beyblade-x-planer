// Tausch-Vergleich (lib/compare.ts): Code mit Sammlung und Wunschliste, zwei Listen aus dem Vergleich der Teile.
import { describe, expect, it } from 'vitest';
import { compareCollections, compareLink, decodeCompare, encodeCompare, extractCompareCode, tradeList } from '../src/lib/compare';
import { EMPTY_STATE } from '../src/lib/storage';
import { decodeJson, decodeState, encodeState } from '../src/lib/transfer';
import type { Database, MetaFeed, Product } from '../src/lib/types';

const P = (code: string, bladeId: string, ratchetId: string, bitId: string): Product => ({ code, name: code, kind: 'starter', verified: true, bladeId, ratchetId, bitId }) as Product;
const db = {
  blades: [
    { id: 'Rod', name: 'Wizard Rod', line: 'UX', type: 'stamina', spin: 'right', verified: true },
    { id: 'Dran', name: 'Dran Sword', line: 'BX', type: 'attack', spin: 'right', verified: true },
    { id: 'Shark', name: 'Shark Scale', line: 'UX', type: 'attack', spin: 'right', verified: true },
  ],
  ratchets: [{ id: '1-60' }, { id: '3-60' }, { id: '5-70' }],
  bits: [{ id: 'H', name: 'Hexa', type: 'balance' }, { id: 'F', name: 'Flat', type: 'attack' }, { id: 'B', name: 'Ball', type: 'stamina' }],
  products: [P('A', 'Rod', '1-60', 'H'), P('B', 'Rod', '5-70', 'B'), P('C', 'Dran', '3-60', 'F'), P('D', 'Shark', '3-60', 'F'), P('E', 'Dran', '1-60', 'B')],
} as unknown as Database;
const meta = { updatedAt: '2026-12-05', decksTotal: 100, combos: [], counts: { 'Rod|1-60|H': 50, 'Shark|3-60|F': 20 } } as unknown as MetaFeed;

describe('Vergleichs-Code', () => {
  it('Rundreise: nur Sammlung und Wunschliste stecken im Code', async () => {
    const state = { ...EMPTY_STATE, owned: { A: 2, C: 1, X: 0 }, wishlist: ['D'], combos: [{ id: 'c1', bladeId: 'Rod', ratchetId: '1-60', bitId: 'H' }], shopPrices: { A: { amount: 9, cur: 'EUR' as const } } };
    const code = await encodeCompare(state);
    expect(await decodeJson(code)).toEqual({ v: 1, o: { A: 2, C: 1 }, w: ['D'] });
    expect(await decodeCompare(code)).toEqual({ owned: { A: 2, C: 1 }, wishlist: ['D'] });
    expect(compareLink(code, 'https://x.y/app/')).toBe(`https://x.y/app/#compare=${code}`);
    // als Übertragung gelesen, käme nichts an – ein Vergleichs-Code kann keine Sammlung überschreiben
    expect((await decodeState(code)).owned).toEqual({});
  });

  it('ein Übertragungs-Code lässt sich auch vergleichen – daraus zählen nur Sammlung und Wunschliste', async () => {
    const code = await encodeState({ ...EMPTY_STATE, owned: { A: 1 }, wishlist: ['B'], matches: [] });
    expect(await decodeCompare(code)).toEqual({ owned: { A: 1 }, wishlist: ['B'] });
  });

  it('kaputte oder fremde Inhalte: Fehler bzw. leere Sammlung, nie ungeprüfte Werte', async () => {
    await expect(decodeCompare('x.abc')).rejects.toThrow();
    await expect(decodeCompare('j.bnVsbA')).rejects.toThrow(); // „null“
    const odd = `j.${btoa(JSON.stringify({ v: 1, o: { A: 'viele', B: -2, C: 2.7 }, w: ['D', 5, 'D'] }))}`.replace(/=+$/, '');
    expect(await decodeCompare(odd)).toEqual({ owned: { C: 2 }, wishlist: ['D'] });
  });

  it('holt den Code aus einem Tausch-Link, einem Übertragungs-Link oder nimmt ihn pur', () => {
    expect(extractCompareCode(' https://snckz.github.io/beyblade-x-planer/#compare=z.AbC-_1 ')).toBe('z.AbC-_1');
    expect(extractCompareCode('https://x.y/#import=j.abc')).toBe('j.abc');
    expect(extractCompareCode('z.AbC-_1')).toBe('z.AbC-_1');
    expect(extractCompareCode('4904810123453')).toBeNull();
    expect(extractCompareCode('https://example.org/')).toBeNull();
  });
});

describe('Vergleich zweier Sammlungen', () => {
  const mine = { owned: { C: 2, E: 1 }, wishlist: ['A'] }; // Dran ×3, 3-60 ×2, F ×2, 1-60 ×1, B ×1
  const theirs = { owned: { A: 1, B: 2, D: 1 }, wishlist: [] }; // Rod ×3, 5-70 ×2, B ×2, 1-60, H, Shark, 3-60, F

  it('doppelt heißt mindestens zweimal – und der anderen Seite fehlt das Teil ganz', () => {
    expect(tradeList(db, meta, theirs, mine).map((t) => [t.kind, t.id, t.spare])).toEqual([
      ['blade', 'Rod', 2],
      ['ratchet', '5-70', 1],
    ]);
    // Dran hat nur die eigene Seite; 3-60 und F hat die andere schon; Bit B ebenso
    expect(tradeList(db, meta, mine, theirs).map((t) => [t.kind, t.id, t.spare])).toEqual([['blade', 'Dran', 2]]);
  });

  it('nennt Turnier-Anteil und Wunschliste, das meistgespielte Teil zuerst', () => {
    const [rod, ratchet] = tradeList(db, meta, theirs, mine);
    expect(rod).toMatchObject({ name: 'Wizard Rod', share: 0.5, wished: true });
    expect(ratchet).toMatchObject({ name: 'Ratchet 5-70', share: 0, wished: false });
    // ohne Turnier-Daten bleibt die Liste, nur ohne Anteil
    expect(tradeList(db, null, theirs, mine).map((t) => [t.id, t.share])).toEqual([
      ['Rod', 0],
      ['5-70', 0],
    ]);
  });

  it('zählt die Packungen im Code und meldet, was diese App-Version nicht kennt', () => {
    const c = compareCollections(db, meta, mine, { owned: { ...theirs.owned, 'NEU-1': 2 }, wishlist: [] });
    expect(c.forMe.map((t) => t.id)).toEqual(['Rod', '5-70']);
    expect(c.forThem.map((t) => t.id)).toEqual(['Dran']);
    expect(c.theirPacks).toBe(6);
    expect(c.unknown).toBe(2);
  });

  it('gleiche Sammlungen oder nichts doppelt: beide Listen leer', () => {
    expect(compareCollections(db, meta, mine, mine)).toMatchObject({ forMe: [], forThem: [] });
    expect(compareCollections(db, meta, { owned: {}, wishlist: [] }, { owned: { A: 1 }, wishlist: [] })).toMatchObject({ forMe: [], forThem: [], theirPacks: 1, unknown: 0 });
  });
});
