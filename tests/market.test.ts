// Einschätzung limitierter Packungen (public/data/market.json, lib/market.ts): wie man sie bekommt und was sie auf dem
// Zweitmarkt kosten. Gezeigt wird nur, was mit Quelle und Datum belegt ist.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { marketFor, marketView, resaleDeal, resaleFactor, toEur, RESALE_STALE_DAYS } from '../src/lib/market';
import { limitedProducts } from '../src/lib/limited';
// @ts-expect-error – JS-Modul ohne Typen
import { validateMarket } from '../scripts/validate-data.mjs';
import type { Database, MarketFeed, MarketItem, Rates } from '../src/lib/types';

const db = JSON.parse(readFileSync('public/data/db.json', 'utf8')) as Database;
const feed = JSON.parse(readFileSync('public/data/market.json', 'utf8')) as MarketFeed;
const rates: Rates = { source: 'Test', date: '2026-12-08', base: 'EUR', JPY: 174.25, THB: 36.725, USD: 1.0846 };
const NOW = Date.parse('2026-12-11T12:00:00');
const src = [{ name: 'Quelle', url: 'https://example.org/a' }];
const item = (over: Partial<MarketItem> = {}): MarketItem => ({ code: 'UX-00-GVMC', access: 'medium', note: 'Nur über bestimmte Läden verkauft.', asOf: '2026-12-01', sources: src, ...over });

afterEach(() => vi.unstubAllGlobals());

describe('market.json im Projekt', () => {
  it('besteht die Datenprüfung', () => {
    expect(validateMarket(feed, db, feed.updatedAt)).toEqual([]);
  });

  it('enthält nur Packungen, die die App kennt – darunter die limitierten Sondermodelle', () => {
    const known = new Set(db.products.map((p) => p.code));
    const limited = new Set(limitedProducts(db).map((p) => p.code));
    expect(feed.items.length).toBeGreaterThan(0);
    for (const i of feed.items) expect(known.has(i.code), i.code).toBe(true);
    for (const code of ['UX-00-GVMC', 'CX-00-BBMC', 'BX-00-CDMC']) {
      expect(limited.has(code), code).toBe(true);
      expect(feed.items.some((i) => i.code === code), code).toBe(true);
    }
  });

  it('jede Angabe hat Quelle und Datum; englische Fassung der Begründung vorhanden', () => {
    for (const i of feed.items) {
      expect(i.sources.length, i.code).toBeGreaterThan(0);
      expect(i.asOf, i.code).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(i.noteEn, i.code).toBeTruthy();
      if (i.resale) expect(i.resale.url, i.code).toMatch(/^https:\/\//);
    }
  });
});

describe('Datenprüfung für market.json', () => {
  const ok = { updatedAt: '2026-12-11', items: [item()] };
  const errors = (over: Partial<MarketItem>) => validateMarket({ updatedAt: '2026-12-11', items: [item(over)] }, db, '2026-12-11');

  it('gültiger Eintrag: keine Fehler', () => {
    expect(validateMarket(ok, db, '2026-12-11')).toEqual([]);
    expect(errors({ resale: { low: 98, high: 150, cur: 'USD', basis: 'asking', count: 12, asOf: '2026-12-01', url: 'https://example.org/p' } })).toEqual([]);
  });

  it('lehnt ab, was nicht belegt oder nicht stimmig ist', () => {
    expect(errors({ code: 'GIBT-ES-NICHT' }).join()).toContain('nicht in db.json');
    expect(errors({ access: 'super' as never }).join()).toContain('access');
    expect(errors({ note: 'kurz' }).join()).toContain('note');
    expect(errors({ sources: [] }).join()).toContain('Quelle');
    expect(errors({ sources: [{ name: 'X', url: 'http://unsicher.example' }] }).join()).toContain('Quelle');
    expect(errors({ asOf: '2027-01-01' }).join()).toContain('asOf');
    expect(errors({ asOf: 'gestern' }).join()).toContain('asOf');
    const resale = { low: 98, cur: 'USD', basis: 'asking', asOf: '2026-12-01', url: 'https://example.org/p' } as const;
    expect(errors({ resale: { ...resale, low: 0 } }).join()).toContain('resale.low');
    expect(errors({ resale: { ...resale, high: 50 } }).join()).toContain('resale.high');
    expect(errors({ resale: { ...resale, cur: 'BTC' as never } }).join()).toContain('resale.cur');
    expect(errors({ resale: { ...resale, basis: 'geschätzt' as never } }).join()).toContain('resale.basis');
    expect(errors({ resale: { ...resale, url: 'ebay.com/x' } }).join()).toContain('resale.url');
    expect(errors({ resale: { ...resale, asOf: '2027-05-05' } }).join()).toContain('resale.asOf');
  });

  it('jede Packung nur einmal; kaputte Datei wird gemeldet', () => {
    expect(validateMarket({ updatedAt: '2026-12-11', items: [item(), item()] }, db, '2026-12-11').join()).toContain('doppelt');
    expect(validateMarket({ updatedAt: '2026-12-11' }, db)).toEqual(['market.json: items muss ein Array sein']);
    expect(validateMarket({ items: [] }, db, '2026-12-11').join()).toContain('updatedAt');
  });
});

describe('Einschätzung anzeigen', () => {
  const pack = db.products.find((p) => p.code === 'UX-00-GVMC')!;

  it('findet den Eintrag zur Packung – ohne Daten gibt es keinen', () => {
    expect(marketFor(feed, 'UX-00-GVMC')?.access).toBe('medium');
    expect(marketFor(feed, 'BX-01')).toBeUndefined();
    expect(marketFor(null, 'UX-00-GVMC')).toBeUndefined();
  });

  it('ohne Zweitmarkt-Angabe: Zugang und was das fürs Kaufen heißt', () => {
    const easy = marketView(item({ access: 'easy' }), pack, rates, NOW);
    expect(easy.label).toBe('Leicht zu bekommen');
    expect(easy.verdict).toBe('Limitiert, aber regulär zu kaufen – kein Grund, einen Aufpreis zu zahlen.');
    expect(easy.resale).toBeUndefined();
    expect(marketView(item({ access: 'hard' }), pack, rates, NOW).verdict).toBe('Nicht frei zu kaufen – ohne Glück bleibt nur der Zweitmarkt.');
    expect(marketView(item(), pack, rates, NOW).label).toBe('Nur über bestimmte Läden');
  });

  it('Angebotspreis: „ab“, Umrechnung in Euro und Vielfaches des Ladenpreises', () => {
    const v = marketView(item({ resale: { low: 98, cur: 'USD', basis: 'asking', count: 53, asOf: '2026-11-28', url: 'https://example.org/p' } }), pack, rates, NOW);
    expect(v.resale).toBe('Angebote ab 98 $ (≈ 90 €)');
    expect(v.factor).toBe('etwa 5,8× Ladenpreis');
    expect(v.resaleDate).toBe('28. Nov. 2026');
    expect(v.stale).toBe(false);
    expect(v.verdict).toBe('Nicht überall zu haben – zum Ladenpreis mitnehmen, wenn du ihn willst. Auf dem Zweitmarkt deutlich teurer als im Laden.');
  });

  it('Verkaufspreise als Spanne; kaum Aufpreis heißt: keine Wertanlage', () => {
    const v = marketView(item({ access: 'easy', resale: { low: 2800, high: 3200, cur: 'JPY', basis: 'sold', asOf: '2026-12-01', url: 'https://example.org/p' } }), pack, rates, NOW);
    expect(v.resale).toBe('Verkauft für ¥2.800 – ¥3.200 (≈ 16 €)');
    expect(v.factor).toBe('+4 % zum Ladenpreis');
    expect(v.verdict).toContain('als Wertanlage lohnt er sich nicht');
  });

  it('alte Preise sind als möglicherweise veraltet markiert', () => {
    const old = new Date(NOW - (RESALE_STALE_DAYS + 5) * 86400000).toISOString().slice(0, 10);
    expect(marketView(item({ resale: { low: 5000, cur: 'JPY', basis: 'asking', asOf: old, url: 'https://example.org/p' } }), pack, rates, NOW).stale).toBe(true);
  });

  it('ohne Ladenpreis oder ohne Kurse: Preis ja, Vergleich nein – nichts wird geschätzt', () => {
    const resale = { low: 98, cur: 'USD', basis: 'asking', asOf: '2026-11-28', url: 'https://example.org/p' } as const;
    const noRetail = marketView(item({ resale }), { priceJpy: undefined }, rates, NOW);
    expect(noRetail.resale).toBe('Angebote ab 98 $ (≈ 90 €)');
    expect(noRetail.factor).toBeUndefined();
    expect(noRetail.verdict).toBe('Nicht überall zu haben – zum Ladenpreis mitnehmen, wenn du ihn willst.');
    const noRates = marketView(item({ resale }), pack, null, NOW);
    expect(noRates.resale).toBe('Angebote ab 98 $');
    expect(noRates.factor).toBeUndefined();
    expect(resaleFactor(resale, pack, null)).toBeNull();
    expect(toEur(100, 'EUR', null)).toBe(100);
    expect(toEur(100, 'USD', { ...rates, USD: undefined })).toBeNull();
  });
});

describe('Marktdaten laden', () => {
  const load = async (body: unknown, status = 200) => {
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))));
    return (await import('../src/lib/data')).loadMarket();
  };

  it('liefert die Einträge; kaputte fallen weg', async () => {
    const f = await load({ updatedAt: '2026-12-11', items: [item(), null, { code: 5 }, { code: 'X', note: 'ohne Zugang' }, item({ code: 'CX-00-11', access: 'easy' })] });
    expect(f.items.map((i) => i.code)).toEqual(['UX-00-GVMC', 'CX-00-11']);
  });

  it('fehlt die Datei oder ist sie kaputt: leer statt Fehler', async () => {
    expect(await load({}, 404)).toEqual({ updatedAt: '', items: [] });
    expect(await load({ items: 'nein' })).toEqual({ updatedAt: '', items: [] });
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))));
    expect(await (await import('../src/lib/data')).loadMarket()).toEqual({ updatedAt: '', items: [] });
  });
});

describe('Kaufen gegen Verkaufen (resaleDeal)', () => {
  const asking = { low: 98, cur: 'USD' as const, basis: 'asking' as const, asOf: '2026-11-28', url: 'https://www.ebay.com/p/1' };

  it('rechnet den Zweitmarkt-Preis in die Währung des Ladenpreises um', () => {
    const eur = resaleDeal({ amount: 10, cur: 'EUR' }, asking, rates, NOW)!;
    expect(eur.cur).toBe('EUR');
    expect(eur.buy).toBe(10);
    expect(eur.sell).toBeCloseTo(98 / 1.0846, 6);
    expect(eur.diff).toBeCloseTo(98 / 1.0846 - 10, 6);
    expect(eur.factor).toBeCloseTo(98 / 1.0846 / 10, 6);
    expect(eur.basis).toBe('asking');
    expect(eur.stale).toBe(false);
    const thb = resaleDeal({ amount: 569, cur: 'THB' }, asking, rates, NOW)!;
    expect(thb.sell).toBeCloseTo((98 / 1.0846) * 36.725, 6);
    expect(thb.diff).toBeCloseTo((98 / 1.0846) * 36.725 - 569, 6);
  });

  it('gibt eine belegte Spanne weiter und rechnet mit der Untergrenze', () => {
    const d = resaleDeal({ amount: 20, cur: 'EUR' }, { ...asking, low: 5000, high: 8000, cur: 'JPY', basis: 'sold' }, rates, NOW)!;
    expect(d.sell).toBeCloseTo(5000 / 174.25, 6);
    expect(d.sellHigh).toBeCloseTo(8000 / 174.25, 6);
    expect(d.diff).toBeCloseTo(5000 / 174.25 - 20, 6);
    expect(d.basis).toBe('sold');
  });

  it('Ladenpreis über dem Zweitmarkt: negativer Unterschied', () => {
    const d = resaleDeal({ amount: 150, cur: 'EUR' }, asking, rates, NOW)!;
    expect(d.diff).toBeLessThan(0);
    expect(d.factor).toBeLessThan(1);
  });

  it('ohne Ladenpreis, ohne Zweitmarkt-Preis oder ohne Kurs: kein Vergleich', () => {
    expect(resaleDeal(null, asking, rates)).toBeNull();
    expect(resaleDeal({ amount: 0, cur: 'EUR' }, asking, rates)).toBeNull();
    expect(resaleDeal({ amount: 10, cur: 'EUR' }, undefined, rates)).toBeNull();
    expect(resaleDeal({ amount: 10, cur: 'EUR' }, asking, null)).toBeNull();
    expect(resaleDeal({ amount: 10, cur: 'EUR' }, asking, { ...rates, USD: undefined })).toBeNull();
    // gleiche Währung braucht keinen Kurs
    expect(resaleDeal({ amount: 10, cur: 'EUR' }, { ...asking, cur: 'EUR' }, null)!.sell).toBe(98);
  });

  it('merkt an, wenn der Zweitmarkt-Preis alt ist', () => {
    const old = Date.parse('2026-11-28T12:00:00') + (RESALE_STALE_DAYS + 1) * 86400000;
    expect(resaleDeal({ amount: 10, cur: 'EUR' }, asking, rates, old)!.stale).toBe(true);
  });
});
