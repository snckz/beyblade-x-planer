// Kauf-Check: Einschätzung limitierter Packungen (Zugang, Zweitmarkt) im Ergebnis – nur, wenn der versteckte
// Bereich „Limitierte Ware“ eingeschaltet ist (lib/limitedUnlock.ts).
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PhotoCheck } from '../src/components/PhotoCheck';
import { AppContext, type AppCtx } from '../src/lib/context';
import { resetLimitedUnlockForTests, setLimitedUnlocked } from '../src/lib/limitedUnlock';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import type { Database, MarketFeed, MetaFeed } from '../src/lib/types';

const db = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const PACK = 'UX-00-GVMC';
/** limitiert, aber ohne Eintrag in den Marktdaten dieses Tests */
const BARE = 'BX-00-SP';
const market: MarketFeed = {
  updatedAt: '2026-12-11',
  items: [{ code: PACK, access: 'medium', note: 'Nur über B4-Stores verkauft.', asOf: '2026-12-11', resale: { low: 98, cur: 'USD', basis: 'asking', asOf: '2026-11-28', url: 'https://www.ebay.com/p/1' }, sources: [{ name: 'Blog', url: 'https://example.org/liste' }] }],
};
const ctx: AppCtx = { images: { source: '', blades: {} }, rates: { source: 'T', date: '2026-12-08', base: 'EUR', JPY: 174.25, THB: 36.725, USD: 1.0846 }, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openPart: () => {}, openImage: () => {}, openCheck: () => {}, openLimited: () => {}, openTrade: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta: null, market };

const open = (code: string, shopPrices: UserState['shopPrices'] = {}, value: AppCtx = ctx) =>
  render(
    <AppContext.Provider value={value}>
      <PhotoCheck db={db} state={{ ...EMPTY_STATE, shopPrices }} update={() => {}} meta={null} initialCode={code} onClose={() => {}} />
    </AppContext.Provider>,
  );
const deal = () => document.querySelector<HTMLElement>('.deal');
const card = () => document.querySelector<HTMLElement>('.resale-card');
const points = () => [...document.querySelectorAll<HTMLElement>('.resale-points li')].map((l) => l.textContent);
const cells = () => [...document.querySelectorAll<HTMLElement>('.deal-cell')].map((c) => c.textContent);
const result = () => document.querySelector<HTMLElement>('.photo-result')!;

beforeEach(() => {
  localStorage.clear();
  resetLimitedUnlockForTests();
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
afterAll(() => new Promise((r) => setTimeout(r, 400)));

describe('Kauf-Check: Einschätzung limitierter Packungen', () => {
  it('Bereich eingeschaltet: Zugang, Zweitmarkt und Quelle stehen unter der Bewertung', () => {
    setLimitedUnlocked(true);
    open(PACK);
    expect(result().querySelector('.photo-verdict')).toBeTruthy();
    const note = card()!.querySelector<HTMLElement>('.market')!;
    expect(note.querySelector('.market-chip')!.textContent).toBe('Nur über bestimmte Läden');
    expect(note.textContent).toContain('Nur über B4-Stores verkauft.');
    expect(note.textContent).toContain('Zweitmarkt: Angebote ab 98 $');
    expect([...note.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://example.org/liste', 'https://www.ebay.com/p/1']);
  });

  it('Bereich nicht eingeschaltet: keine Einschätzung, die Bewertung bleibt', () => {
    open(PACK);
    expect(result().querySelector('.photo-verdict')).toBeTruthy();
    expect(card()).toBeNull();
    expect(document.querySelector('.market')).toBeNull();
    expect(document.body.textContent).not.toContain('Weiterverkauf');
  });

  it('limitiert, aber ohne belegte Daten: Sammlerstück ohne geschätzten Preis', () => {
    setLimitedUnlocked(true);
    open(BARE);
    expect(document.querySelector('.market')).toBeNull();
    expect(card()!.querySelector('.resale-call')!.textContent).toBe('Sammlerstück – Preis nicht belegt');
    expect(points()).toEqual(['Limitierte Auflage – wie leicht sie zu bekommen ist, ist nicht belegt.', 'Kein belegter Zweitmarkt-Preis – was er beim Verkauf bringt, ist offen.']);
  });
});

describe('Kauf-Check: Weiterverkauf als zweite Sicht', () => {
  const metaFeed = { updatedAt: '2026-12-05', decksTotal: 100, combos: [], counts: { 'GloryValkyrie||K': 30, 'DranSword|3-60|F': 2 } } as unknown as MetaFeed;
  const withMeta: AppCtx = { ...ctx, meta: metaFeed };

  it('gefragt, knapp und belegt teurer: „Gut zum Weiterverkaufen“ – auch ohne eingetippten Preis', () => {
    setLimitedUnlocked(true);
    open(PACK, {}, withMeta);
    const call = card()!.querySelector('.resale-call')!;
    expect(call.textContent).toBe('Gut zum Weiterverkaufen');
    expect(call.classList.contains('is-good')).toBe(true);
    // Der Name folgt der Namens-Einstellung der App (Takara Tomy oder Hasbro)
    expect(points()[0]).toMatch(/^Sehr gefragt: Glory Valk\w+ steckt in 30 von 100 Siegerdecks\.$/);
    expect(points().slice(1)).toEqual(['Nur über bestimmte Läden oder Events zu bekommen.', 'Zweitmarkt etwa 5,8× über dem Ladenpreis in Japan.']);
  });

  it('schon in der Sammlung: die Deck-Bewertung sagt „Hast du schon“, der Weiterverkauf bleibt sichtbar', () => {
    setLimitedUnlocked(true);
    render(
      <AppContext.Provider value={withMeta}>
        <PhotoCheck db={db} state={{ ...EMPTY_STATE, owned: { [PACK]: 1 } }} update={() => {}} meta={metaFeed} initialCode={PACK} onClose={() => {}} />
      </AppContext.Provider>,
    );
    expect(result().querySelector('.photo-verdict')!.textContent).toContain('Hast du schon');
    expect(card()!.querySelector('.resale-call')!.textContent).toBe('Gut zum Weiterverkaufen');
  });

  it('normale Packung ohne Nachfrage: kaum interessant', () => {
    setLimitedUnlocked(true);
    open('BX-01', {}, withMeta);
    expect(card()!.querySelector('.resale-call')!.textContent).toBe('Zum Weiterverkaufen kaum interessant');
    expect(points()).toEqual(['Im Turnier kaum gespielt – Nachfrage kommt höchstens von Sammlern.', 'Normale Packung aus dem regulären Sortiment.', 'Kein belegter Zweitmarkt-Preis – was er beim Verkauf bringt, ist offen.']);
  });
});

describe('Kauf-Check: Kaufen gegen Verkaufen', () => {
  it('mit Ladenpreis in Euro: beide Preise nebeneinander und der Unterschied', () => {
    setLimitedUnlocked(true);
    open(PACK, { [PACK]: { amount: 10, cur: 'EUR' } });
    expect(cells()).toEqual(['Kaufen10 €dein Preis im Laden', 'Verkaufenab 90 €Angebote auf dem Zweitmarkt']);
    expect(deal()!.querySelector('.deal-diff')!.textContent).toBe('+80 € über deinem Kaufpreis (etwa 9×)');
    expect(deal()!.querySelector('.deal-diff')!.classList.contains('is-up')).toBe(true);
    expect(deal()!.querySelector('.fineprint')!.textContent).toBe('Laufende Angebote vom 28. Nov. 2026, keine erzielten Verkäufe. Gebühren und Versand gehen beim Verkaufen noch ab.');
  });

  it('mit Ladenpreis in Baht: der Zweitmarkt-Preis wird in Baht gezeigt', () => {
    setLimitedUnlocked(true);
    open(PACK, { [PACK]: { amount: 2000, cur: 'THB' } });
    expect(cells()[0]).toContain('2.000 ฿');
    expect(cells()[1]).toContain('ab 3.318 ฿');
    expect(deal()!.querySelector('.deal-diff')!.textContent).toBe('+1.318 ฿ über deinem Kaufpreis (+66 %)');
  });

  it('Ladenpreis über dem Zweitmarkt: Hinweis statt Plus', () => {
    setLimitedUnlocked(true);
    open(PACK, { [PACK]: { amount: 150, cur: 'EUR' } });
    const diff = deal()!.querySelector('.deal-diff')!;
    expect(diff.textContent).toBe('60 € unter deinem Kaufpreis – im Laden zahlst du mehr, als der Zweitmarkt verlangt.');
    expect(diff.classList.contains('is-down')).toBe(true);
  });

  it('ohne Ladenpreis: Aufforderung, ihn einzutippen', () => {
    setLimitedUnlocked(true);
    open(PACK);
    expect(deal()).toBeNull();
    expect(document.body.textContent).toContain('Ladenpreis eintippen – dann siehst du Kaufen und Verkaufen im Vergleich.');
  });

  it('ohne Wechselkurse: kein Vergleich, aber eine Erklärung', () => {
    setLimitedUnlocked(true);
    open(PACK, { [PACK]: { amount: 10, cur: 'EUR' } }, { ...ctx, rates: null });
    expect(deal()).toBeNull();
    expect(document.body.textContent).toContain('Kein Vergleich mit dem Zweitmarkt möglich – die Wechselkurse fehlen.');
  });

  it('Bereich nicht eingeschaltet oder kein belegter Zweitmarkt-Preis: nichts davon', () => {
    open(PACK, { [PACK]: { amount: 10, cur: 'EUR' } });
    expect(deal()).toBeNull();
    expect(document.body.textContent).not.toContain('Zweitmarkt');
    expect(card()).toBeNull();
    cleanup();
    setLimitedUnlocked(true);
    open(BARE, { [BARE]: { amount: 10, cur: 'EUR' } });
    expect(deal()).toBeNull();
    expect(document.body.textContent).not.toContain('Kaufen und Verkaufen');
  });
});
