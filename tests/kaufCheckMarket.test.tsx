// Kauf-Check: Einschätzung limitierter Packungen (Zugang, Zweitmarkt) im Ergebnis – nur, wenn der versteckte
// Bereich „Limitierte Ware“ eingeschaltet ist (lib/limitedUnlock.ts).
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PhotoCheck } from '../src/components/PhotoCheck';
import { AppContext, type AppCtx } from '../src/lib/context';
import { resetLimitedUnlockForTests, setLimitedUnlocked } from '../src/lib/limitedUnlock';
import { EMPTY_STATE } from '../src/lib/storage';
import type { Database, MarketFeed } from '../src/lib/types';

const db = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const PACK = 'UX-00-GVMC';
/** limitiert, aber ohne Eintrag in den Marktdaten dieses Tests */
const BARE = 'BX-00-SP';
const market: MarketFeed = {
  updatedAt: '2026-12-11',
  items: [{ code: PACK, access: 'medium', note: 'Nur über B4-Stores verkauft.', asOf: '2026-12-11', resale: { low: 98, cur: 'USD', basis: 'asking', asOf: '2026-11-28', url: 'https://www.ebay.com/p/1' }, sources: [{ name: 'Blog', url: 'https://example.org/liste' }] }],
};
const ctx: AppCtx = { images: { source: '', blades: {} }, rates: { source: 'T', date: '2026-12-08', base: 'EUR', JPY: 174.25, THB: 36.725, USD: 1.0846 }, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openImage: () => {}, openCheck: () => {}, openLimited: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta: null, market };

const open = (code: string) =>
  render(
    <AppContext.Provider value={ctx}>
      <PhotoCheck db={db} state={EMPTY_STATE} update={() => {}} meta={null} initialCode={code} onClose={() => {}} />
    </AppContext.Provider>,
  );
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
    const note = result().querySelector<HTMLElement>('.market')!;
    expect(note.querySelector('.market-chip')!.textContent).toBe('Nur über bestimmte Läden');
    expect(note.textContent).toContain('Nur über B4-Stores verkauft.');
    expect(note.textContent).toContain('Zweitmarkt: Angebote ab 98 $');
    expect([...note.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://example.org/liste', 'https://www.ebay.com/p/1']);
  });

  it('Bereich nicht eingeschaltet: keine Einschätzung, die Bewertung bleibt', () => {
    open(PACK);
    expect(result().querySelector('.photo-verdict')).toBeTruthy();
    expect(result().querySelector('.market')).toBeNull();
    expect(result().textContent).not.toContain('belegte Einschätzung');
  });

  it('limitiert, aber ohne belegte Daten: ein Satz dazu statt einer geschätzten Angabe', () => {
    setLimitedUnlocked(true);
    open(BARE);
    expect(result().querySelector('.market')).toBeNull();
    expect(result().textContent).toContain('Limitiert – dazu gibt es noch keine belegte Einschätzung zu Zugang und Zweitmarkt.');
  });

  it('normale Packung: weder Einschätzung noch Hinweis', () => {
    setLimitedUnlocked(true);
    open('BX-01');
    expect(result().querySelector('.market')).toBeNull();
    expect(result().textContent).not.toContain('belegte Einschätzung');
  });
});
