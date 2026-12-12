// Weiterverkauf (lib/resaleOutlook.ts): zweite Sicht im Kauf-Check neben der Deck-Bewertung. Ein „lohnt sich“ gibt es
// nur mit belegtem Zweitmarkt-Preis; ohne Preis stehen Nachfrage und Verfügbarkeit da, kein geschätzter Wert.
import { describe, expect, it } from 'vitest';
import { packDemand, resaleOutlook } from '../src/lib/resaleOutlook';
import type { Database, MarketItem, MetaFeed, Product, Rates } from '../src/lib/types';

const db = {
  blades: [
    { id: 'Top', name: 'Top Blade', line: 'UX', type: 'attack', spin: 'right', verified: true },
    { id: 'Rare', name: 'Rare Blade', line: 'CX', type: 'attack', spin: 'right', verified: true },
    { id: 'Dud', name: 'Dud Blade', line: 'BX', type: 'attack', spin: 'right', verified: true },
  ],
  bits: [{ id: 'H', name: 'Hexa', type: 'balance' }, { id: 'F', name: 'Flat', type: 'attack' }],
} as unknown as Pick<Database, 'blades' | 'bits'>;
const meta = { updatedAt: '2026-12-05', decksTotal: 100, combos: [], counts: { 'Top|1-60|H': 30, 'Rare|9-60|F': 6 } } as unknown as MetaFeed;
const rates: Rates = { source: 'Test', date: '2026-12-08', base: 'EUR', JPY: 174.25, THB: 36.725, USD: 1.0846 };
const pack = (code: string, bladeId: string, extra: Partial<Product> = {}): Product => ({ code, name: `Starter ${bladeId}`, kind: 'starter', verified: true, bladeId, ratchetId: '4-80', bitId: 'N', priceJpy: 2000, ...extra }) as Product;
const src = [{ name: 'Quelle', url: 'https://example.org/a' }];
const entry = (code: string, over: Partial<MarketItem> = {}): MarketItem => ({ code, access: 'medium', note: 'Nur über bestimmte Läden verkauft.', asOf: '2026-12-01', sources: src, ...over });
const asking = { low: 98, cur: 'USD' as const, basis: 'asking' as const, asOf: '2026-11-28', url: 'https://www.ebay.com/p/1' };

describe('Nachfrage einer Packung', () => {
  it('nimmt das meistgespielte Teil – auch Ratchet oder Bit, auch aus einem Set', () => {
    expect(packDemand(db, meta, [pack('A', 'Dud', { ratchetId: '1-60' })])).toMatchObject({ kind: 'ratchet', id: '1-60', decks: 30 });
    expect(packDemand(db, meta, [pack('A', 'Dud'), pack('B', 'Top')])).toMatchObject({ kind: 'blade', id: 'Top', share: 0.3 });
    expect(packDemand(db, meta, [pack('A', 'Dud', { bitId: 'F' })])).toMatchObject({ kind: 'bit', id: 'F', decks: 6 });
    expect(packDemand(db, meta, [pack('A', 'Dud')])).toBeNull();
    expect(packDemand(db, null, [pack('B', 'Top')])).toBeNull();
  });
});

describe('Einschätzung zum Weiterverkauf', () => {
  it('belegter Preis deutlich über dem Kaufpreis: gut – mit Nachfrage, Zugang und Faktor', () => {
    const o = resaleOutlook(db, meta, [pack('X', 'Top')], entry('X', { resale: asking }), { amount: 10, cur: 'EUR' }, rates);
    expect(o.call).toBe('good');
    expect(o.label).toBe('Gut zum Weiterverkaufen');
    expect(o.points).toEqual(['Sehr gefragt: Top Blade steckt in 30 von 100 Siegerdecks.', 'Nur über bestimmte Läden oder Events zu bekommen.', 'Zweitmarkt etwa 9× über deinem Kaufpreis.']);
  });

  it('ohne Ladenpreis zählt der Ladenpreis in Japan', () => {
    const o = resaleOutlook(db, meta, [pack('X', 'Rare')], entry('X', { access: 'hard', resale: asking }), null, rates);
    expect(o.call).toBe('good');
    expect(o.points[0]).toBe('Gefragt: Rare Blade steckt in 6 von 100 Siegerdecks.');
    expect(o.points[1]).toBe('Nicht frei zu kaufen – wer ihn will, muss auf den Zweitmarkt.');
    expect(o.points[2]).toBe('Zweitmarkt etwa 7,9× über dem Ladenpreis in Japan.');
  });

  it('knapp über oder unter dem Kaufpreis: wenig Spielraum bzw. nicht geeignet', () => {
    const some = resaleOutlook(db, meta, [pack('X', 'Top')], entry('X', { resale: asking }), { amount: 75, cur: 'EUR' }, rates);
    expect(some.call).toBe('some');
    expect(some.label).toBe('Weiterverkauf möglich, aber wenig Spielraum');
    expect(some.points[2]).toBe('Zweitmarkt 20 % über deinem Kaufpreis.');
    const poor = resaleOutlook(db, meta, [pack('X', 'Top')], entry('X', { resale: asking }), { amount: 150, cur: 'EUR' }, rates);
    expect(poor.call).toBe('poor');
    expect(poor.label).toBe('Zum Weiterverkaufen nicht geeignet');
    expect(poor.points[2]).toBe('Zweitmarkt unter deinem Kaufpreis.');
  });

  it('ohne belegten Preis: kein „lohnt sich“, nur Nachfrage und Verfügbarkeit', () => {
    const wantedScarce = resaleOutlook(db, meta, [pack('X', 'Top')], entry('X'), { amount: 10, cur: 'EUR' }, rates);
    expect(wantedScarce).toMatchObject({ call: 'open', label: 'Gefragt und nicht überall zu haben – Preis nicht belegt' });
    expect(wantedScarce.points.at(-1)).toBe('Kein belegter Zweitmarkt-Preis – was er beim Verkauf bringt, ist offen.');
    const wantedRegular = resaleOutlook(db, meta, [pack('X', 'Top')], undefined, null, rates);
    expect(wantedRegular).toMatchObject({ call: 'open', label: 'Gefragt, aber regulär zu kaufen – Preis nicht belegt' });
    expect(wantedRegular.points[1]).toBe('Normale Packung aus dem regulären Sortiment.');
    const collector = resaleOutlook(db, meta, [pack('BX-00-X', 'Dud', { rarity: 'limited' })], undefined, null, rates);
    expect(collector).toMatchObject({ call: 'open', label: 'Sammlerstück – Preis nicht belegt' });
    expect(collector.points).toEqual(['Im Turnier kaum gespielt – Nachfrage kommt höchstens von Sammlern.', 'Limitierte Auflage – wie leicht sie zu bekommen ist, ist nicht belegt.', 'Kein belegter Zweitmarkt-Preis – was er beim Verkauf bringt, ist offen.']);
    const dull = resaleOutlook(db, meta, [pack('X', 'Dud')], undefined, null, rates);
    expect(dull).toMatchObject({ call: 'poor', label: 'Zum Weiterverkaufen kaum interessant' });
  });

  it('limitiert, aber belegt regulär zu kaufen: zählt nicht als knapp', () => {
    const o = resaleOutlook(db, meta, [pack('CX-00-X', 'Dud', { rarity: 'limited' })], entry('CX-00-X', { access: 'easy' }), null, rates);
    expect(o).toMatchObject({ call: 'poor', label: 'Zum Weiterverkaufen kaum interessant' });
    expect(o.points[1]).toBe('Regulär im Handel zu kaufen.');
  });

  it('ohne Turnier-Daten fällt nur der Satz zur Nachfrage weg; ohne Kurse gibt es keinen Vergleich', () => {
    const o = resaleOutlook(db, null, [pack('X', 'Top')], entry('X', { resale: asking }), { amount: 10, cur: 'EUR' }, rates);
    expect(o.points).toEqual(['Nur über bestimmte Läden oder Events zu bekommen.', 'Zweitmarkt etwa 9× über deinem Kaufpreis.']);
    const noRates = resaleOutlook(db, meta, [pack('X', 'Top')], entry('X', { resale: asking }), { amount: 10, cur: 'EUR' }, null);
    expect(noRates.call).toBe('open');
    expect(noRates.points.at(-1)).toBe('Zweitmarkt-Preis belegt – zum Vergleich fehlt ein Ladenpreis.');
  });
});
