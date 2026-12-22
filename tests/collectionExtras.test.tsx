// Sammlung: „Kosten und Wert“, „Fehlt fürs Turnier“ und der Einstieg „Tauschen“ – dazu der bezahlte Preis im
// Kauf-Check für Packungen, die man schon hat, und der Tausch-Link (#compare=…), der die App im Vergleich öffnet.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'preact/hooks';
import { Collection } from '../src/components/Collection';
import { PhotoCheck } from '../src/components/PhotoCheck';
import { AppContext, type AppCtx } from '../src/lib/context';
import { encodeCompare } from '../src/lib/compare';
import { resetLimitedUnlockForTests, setLimitedUnlocked } from '../src/lib/limitedUnlock';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import type { Database, MarketFeed, MetaFeed, Product, Rates } from '../src/lib/types';

const file = (name: string) => readFileSync(join(process.cwd(), 'public/data', name), 'utf8');
const db = JSON.parse(file('db.json')) as Database;
const rates: Rates = { source: 'Test', date: '2026-12-08', base: 'EUR', JPY: 200, THB: 40, USD: 1.25 };
// Eigene kleine Turnier-Zählung: UX-03 (Wizard Rod 5-70 DB) hat man, Ratchet 1-60 und Bit H fehlen
const meta = { updatedAt: '2026-12-05', note: '', sources: [], combos: [], decks: [], decksTotal: 100, counts: { 'WizardRod|1-60|H': 60, 'WizardRod|5-70|DB': 10 } } as unknown as MetaFeed;
const market: MarketFeed = {
  updatedAt: '2026-12-10',
  items: [{ code: 'UX-03', access: 'easy', note: 'x', asOf: '2026-12-01', sources: [{ name: 'Quelle', url: 'https://example.org/a' }], resale: { low: 25, cur: 'USD', basis: 'asking', asOf: '2026-12-01', url: 'https://example.org/b' } }],
} as MarketFeed;

const openCheck = vi.fn();
const openTrade = vi.fn();
const ctx: AppCtx = { images: { source: '', blades: {} }, rates, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openPart: () => {}, openImage: () => {}, openCheck, openLimited: () => {}, openTrade, ownedCount: () => 0, barcodes: {}, register: null, meta, market };

const collection = (state: Partial<UserState> = {}) =>
  render(
    <AppContext.Provider value={ctx}>
      <Collection db={db} state={{ ...EMPTY_STATE, ...state }} update={() => {}} meta={meta} />
    </AppContext.Provider>,
  );
const section = (view: ReturnType<typeof collection>, title: string) => view.getByRole('heading', { name: title }).closest('section') as HTMLElement;
const rows = (root: HTMLElement) => Object.fromEntries([...root.querySelectorAll('.value-rows > div')].map((d) => [d.querySelector('dt')!.textContent, [...d.querySelectorAll('dd')].map((x) => x.textContent)]));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bxplaner:lang', 'de');
  resetLimitedUnlockForTests();
  openCheck.mockClear();
  openTrade.mockClear();
  window.scrollTo = vi.fn() as never;
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
afterAll(() => new Promise((resolve) => setTimeout(resolve, 1600)));

describe('Sammlung: Kosten und Wert', () => {
  it('zeigt Bezahlt und Neupreis – jeweils mit der Zahl der Packungen, für die das gilt', () => {
    // UX-03: ¥1.400 = 7 €, BX-01: ¥1.980 = 9,90 €
    const view = collection({ owned: { 'UX-03': 2, 'BX-01': 1 }, shopPrices: { 'UX-03': { amount: 400, cur: 'THB' } } });
    const card = section(view, 'Kosten und Wert');
    expect(rows(card)).toEqual({
      Bezahlt: ['20 €', 'eingetragen für 2 von 3 Packungen'],
      Neupreis: ['24 €', 'Ladenpreis in Japan bzw. den USA, bekannt für alle 3 Packungen'],
    });
    // der Zweitmarkt gehört zum versteckten Bereich
    expect(card.textContent).not.toContain('Zweitmarkt');
  });

  it('Packungen ohne Preis lassen sich nachtragen: Antippen öffnet den Kauf-Check', () => {
    const view = collection({ owned: { 'UX-03': 2, 'BX-01': 1 }, shopPrices: { 'UX-03': { amount: 400, cur: 'THB' } } });
    const missing = section(view, 'Kosten und Wert').querySelector('.value-missing') as HTMLElement;
    expect(missing.querySelector('summary')!.textContent).toBe('Bei 1 Packung fehlt dein Preis');
    fireEvent.click(within(missing).getByRole('button'));
    expect(openCheck).toHaveBeenCalledWith('BX-01');
  });

  it('versteckter Bereich eingeschaltet: Zweitmarkt nur aus belegten Preisen, mit dem dafür Bezahlten', () => {
    setLimitedUnlocked(true);
    const view = collection({ owned: { 'UX-03': 2, 'BX-01': 1 }, shopPrices: { 'UX-03': { amount: 400, cur: 'THB' } } });
    expect(rows(section(view, 'Kosten und Wert')).Zweitmarkt).toEqual(['ab 40 €', 'belegte Preise für 2 Packungen – dafür bezahlt: 20 €']);
  });

  it('noch kein Preis eingetragen: Strich und der Weg dorthin; leere Sammlung: keine Karte', () => {
    const view = collection({ owned: { 'BX-01': 1 } });
    expect(rows(section(view, 'Kosten und Wert')).Bezahlt).toEqual(['–', 'Noch kein Preis eingetragen – das geht im Kauf-Check bei jeder Packung.']);
    cleanup();
    expect(collection().queryByRole('heading', { name: 'Kosten und Wert' })).toBeNull();
  });
});

describe('Sammlung: Fehlt fürs Turnier', () => {
  it('nennt die fehlenden Teile mit Anteil und die Packungen dazu; Antippen öffnet den Kauf-Check', () => {
    const view = collection({ owned: { 'UX-03': 1 } });
    const card = section(view, 'Fehlt fürs Turnier');
    const parts = [...card.querySelectorAll('.gap-parts > li')] as HTMLElement[];
    expect(parts.map((li) => [li.querySelector('.gap-head strong')!.textContent, li.querySelector('.meta-tag')!.textContent])).toEqual([
      ['Ratchet 1-60', 'in 60 % der Siegerdecks'],
      ['Bit Hexa (H)', 'in 60 % der Siegerdecks'],
    ]);
    // jede genannte Packung enthält das Teil wirklich
    const packs = within(parts[0]!).getAllByRole('button');
    expect(packs.length).toBeGreaterThan(0);
    expect(packs.length).toBeLessThanOrEqual(2);
    fireEvent.click(packs[0]!);
    const code = openCheck.mock.calls[0]![0] as string;
    const head = db.products.find((p) => p.code === code)!;
    const members = db.products.filter((p: Product) => p.kind === head.kind && (head.kind === 'set' || head.kind === 'random-booster' ? p.code.replace(/-\d{2}$/, '') === head.code.replace(/-\d{2}$/, '') : p.code === head.code));
    expect(members.some((p) => p.ratchetId === '1-60')).toBe(true);
  });

  it('meistgespielte Kombos: was fehlt bzw. dass alle Teile da sind', () => {
    const view = collection({ owned: { 'UX-03': 1 } });
    const combos = [...section(view, 'Fehlt fürs Turnier').querySelectorAll('.gap-combos li')].map((li) => li.querySelector('.gap-combo-state')!.textContent!.trim());
    expect(combos).toEqual(['fehlt: Ratchet 1-60, Bit Hexa (H)', 'alle Teile da']);
  });

  it('fehlt nichts Wichtiges, steht das da', () => {
    const ctxAll = { ...meta, counts: { 'WizardRod|5-70|DB': 70 } } as MetaFeed;
    const view = render(
      <AppContext.Provider value={ctx}>
        <Collection db={db} state={{ ...EMPTY_STATE, owned: { 'UX-03': 1 } }} update={() => {}} meta={ctxAll} />
      </AppContext.Provider>,
    );
    expect(section(view, 'Fehlt fürs Turnier').textContent).toContain('Dir fehlt kein Teil, das im Turnier regelmäßig gespielt wird.');
  });
});

describe('Sammlung: Tauschen', () => {
  it('der Eintrag öffnet das Fenster', () => {
    const view = collection({ owned: { 'UX-03': 1 } });
    fireEvent.click(view.getByRole('button', { name: /Tauschen/ }));
    expect(openTrade).toHaveBeenCalledTimes(1);
  });
});

describe('Kauf-Check: bezahlter Preis für eine Packung, die man schon hat', () => {
  let latest: UserState = EMPTY_STATE;
  function Check({ initial }: { initial: UserState }) {
    const [state, setState] = useState(initial);
    latest = state;
    return (
      <AppContext.Provider value={ctx}>
        <PhotoCheck db={db} state={state} update={(fn) => setState(fn)} meta={null} initialCode="BX-01" onClose={() => {}} />
      </AppContext.Provider>
    );
  }

  it('das Preisfeld ist da, heißt „Bezahlter Preis“ und speichert', async () => {
    const view = render(<Check initial={{ ...EMPTY_STATE, owned: { 'BX-01': 1 } }} />);
    const input = (await view.findByLabelText(/^Bezahlter Preis in Baht/)) as HTMLInputElement;
    expect(input.placeholder).toBe('Bezahlt');
    fireEvent.input(input, { target: { value: '450' } });
    await waitFor(() => expect(input.value).toBe('450'));
    // Feld verlassen übernimmt den Preis (mit preact/compat hört das Feld auf „focusout“)
    await act(async () => {
      fireEvent.focusOut(input);
    });
    await waitFor(() => expect(latest.shopPrices['BX-01']).toEqual({ amount: 450, cur: 'THB' }));
    expect(latest.owned).toEqual({ 'BX-01': 1 });
  });

  it('bei einer Packung, die man nicht hat, bleibt es beim Preis im Laden', async () => {
    const view = render(<Check initial={EMPTY_STATE} />);
    expect(((await view.findByLabelText(/^Preis im Laden in Baht/)) as HTMLInputElement).placeholder).toBe('Ladenpreis');
  });
});

describe('Scan-Link', () => {
  const NO_CAMERA = 'Keine Kamera verfügbar oder Zugriff abgelehnt.';
  const settle = () => new Promise<void>((r) => setTimeout(r, 30));
  /**
   * Wie ein frischer Seitenaufruf: Der Anker steht schon in der Adresse, ein hashchange-Ereignis gibt es dabei nicht.
   * (`location.hash = …` würde eines auslösen, und zwar verzögert – es träfe erst nach dem Start der App ein und
   * schlösse den Kauf-Check wieder, wie jeder Tab-Wechsel.) Vorher abwarten, was frühere Tests noch ausgelöst haben.
   */
  const landOn = async (hash: string) => {
    await settle();
    history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  };
  const boot = async () => {
    localStorage.setItem('bxplaner:ios-hint', '1');
    localStorage.setItem('bxplaner:preloaded', String(Date.now()));
    localStorage.setItem('bxplaner:v1', JSON.stringify({ ...EMPTY_STATE, owned: { 'BX-01': 1 } }));
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const m = /data\/([\w.-]+\.json)$/.exec(String(url));
        return m ? Promise.resolve(new Response(file(m[1]!), { status: 200 })) : Promise.reject(new TypeError('kein Netz im Test'));
      }),
    );
    const { App } = await import('../src/App');
    return render(<App />);
  };
  /** Der Kauf-Check ist offen und hat den Scan gleich versucht – im Test gibt es keine Kamera, und er sagt das. */
  const scanning = async (view: Awaited<ReturnType<typeof boot>>) => {
    await waitFor(() => expect(view.getByRole('dialog', { name: 'Kauf-Check' }).textContent).toContain(NO_CAMERA), { timeout: 4000 });
  };

  it('Seitenaufruf mit #scan öffnet den Kauf-Check gleich mit der Kamera', async () => {
    await landOn('#scan');
    const view = await boot();
    await scanning(view);
    expect(location.hash).toBe('#collection');
    expect(JSON.parse(localStorage.getItem('bxplaner:v1')!).owned).toEqual({ 'BX-01': 1 });
    // er bleibt offen – nichts schließt ihn nachträglich
    await settle();
    expect(view.getByRole('dialog', { name: 'Kauf-Check' }).textContent).toContain(NO_CAMERA);
  });

  it('ist die App schon offen und nur der Anker wechselt auf #scan, öffnet sich der Kauf-Check ebenfalls', async () => {
    await landOn('#collection');
    const view = await boot();
    await view.findAllByRole('navigation', {}, { timeout: 4000 });
    expect(view.queryByRole('dialog', { name: 'Kauf-Check' })).toBeNull();
    // echter Anker-Wechsel: Dasselbe Ereignis schließt erst offene Fenster (Tab-Wechsel) und öffnet dann den Scan
    window.location.hash = '#scan';
    await scanning(view);
    expect(location.hash).toBe('#collection');
  });

  it('ein anderer Anker öffnet nichts', async () => {
    await landOn('#scanner');
    const view = await boot();
    await view.findAllByRole('navigation', {}, { timeout: 4000 });
    await settle();
    expect(view.queryByRole('dialog', { name: 'Kauf-Check' })).toBeNull();
  });
});

describe('Tausch-Link', () => {
  it('#compare=… öffnet die App im Vergleich und übernimmt nichts', async () => {
    localStorage.setItem('bxplaner:ios-hint', '1');
    localStorage.setItem('bxplaner:preloaded', String(Date.now()));
    localStorage.setItem('bxplaner:v1', JSON.stringify({ ...EMPTY_STATE, owned: { 'BX-01': 1 } }));
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const m = /data\/([\w.-]+\.json)$/.exec(String(url));
        return m ? Promise.resolve(new Response(file(m[1]!), { status: 200 })) : Promise.reject(new TypeError('kein Netz im Test'));
      }),
    );
    window.location.hash = `#compare=${await encodeCompare({ owned: { 'UX-03': 2 }, wishlist: [] })}`;
    const { App } = await import('../src/App');
    const view = render(<App />);
    const dialog = await view.findByRole('dialog', { name: 'Tauschen' }, { timeout: 4000 });
    await within(dialog).findByRole('heading', { name: 'Das kannst du bekommen' });
    expect(location.hash).toBe('#collection');
    expect(JSON.parse(localStorage.getItem('bxplaner:v1')!).owned).toEqual({ 'BX-01': 1 });
    expect(document.querySelector('.sheet-backdrop')).toBeNull();
  });
});
