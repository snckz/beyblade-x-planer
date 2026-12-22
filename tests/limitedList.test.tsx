// Versteckter Bereich „Limitierte Ware“: Fenster mit Kaufliste (components/LimitedList.tsx), Eintrag in der Sammlung
// und das Einschalten per fünfmal Tippen auf das Logo (App.tsx).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'preact/hooks';
import LimitedList from '../src/components/LimitedList';
import { Collection } from '../src/components/Collection';
import { UndoToast } from '../src/components/UndoToast';
import { AppContext, type AppCtx } from '../src/lib/context';
import { dismissUndo } from '../src/lib/undo';
import { isLimitedUnlocked, resetLimitedUnlockForTests, setLimitedUnlocked } from '../src/lib/limitedUnlock';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import type { Database } from '../src/lib/types';

const db = JSON.parse(readFileSync(join(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const PACK = 'UX-00-GVMC';
const packName = db.products.find((p) => p.code === PACK)!.name;

const openCheck = vi.fn();
const openLimited = vi.fn();
const onClose = vi.fn();
const ctx: AppCtx = { images: { source: '', blades: {} }, rates: null, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openPart: () => {}, openImage: () => {}, openCheck, openLimited, openTrade: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta: null, market: null };

let latest: UserState = EMPTY_STATE;
function Window({ initial }: { initial: UserState }) {
  const [state, setState] = useState(initial);
  latest = state;
  return (
    <AppContext.Provider value={ctx}>
      <LimitedList db={db} state={state} update={(fn) => setState(fn)} onClose={onClose} />
      <UndoToast />
    </AppContext.Provider>
  );
}
const show = (initial: Partial<UserState> = {}) => render(<Window initial={{ ...EMPTY_STATE, ...initial }} />);
const field = (view: ReturnType<typeof show>, label: string) => view.getByLabelText(label) as HTMLInputElement;
const type = (el: HTMLInputElement, value: string) => fireEvent.input(el, { target: { value } });
const listRows = (view: ReturnType<typeof show>) => [...view.container.querySelectorAll<HTMLElement>('.wish-card .swipe-row')];

beforeEach(() => {
  localStorage.clear();
  resetLimitedUnlockForTests();
  openCheck.mockClear();
  openLimited.mockClear();
  onClose.mockClear();
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  dismissUndo();
  vi.unstubAllGlobals();
});
afterAll(() => new Promise((resolve) => setTimeout(resolve, 1600)));

describe('Fenster „Limitierte Ware“', () => {
  it('leere Liste: Hinweis, Formular und die limitierten Packungen der App', () => {
    const view = show();
    expect(view.getByRole('dialog', { name: 'Limitierte Ware' })).toBeTruthy();
    expect(view.getByText(/Noch nichts vorgemerkt/)).toBeTruthy();
    expect(view.getByRole('heading', { name: 'Kaufliste' })).toBeTruthy();
    expect(view.getByRole('button', { name: `${packName} auf die Limitiert-Liste` })).toBeTruthy();
  });

  it('eigener Eintrag mit Name, Preis und Notiz kommt auf die Liste', () => {
    const view = show();
    type(field(view, 'Name'), '  Bahamut Blitz schwarz ');
    type(field(view, 'Preis'), '890');
    fireEvent.click(view.getByRole('button', { name: 'THB' }));
    type(field(view, 'Notiz'), 'nur am Stand beim Turnier');
    fireEvent.click(view.getByRole('button', { name: 'Auf die Liste' }));
    expect(latest.limited).toHaveLength(1);
    expect(latest.limited[0]).toMatchObject({ name: 'Bahamut Blitz schwarz', price: { amount: 890, cur: 'THB' }, note: 'nur am Stand beim Turnier' });
    const row = listRows(view)[0]!;
    expect(row.textContent).toContain('Bahamut Blitz schwarz');
    expect(row.textContent).toContain('Eigener Eintrag · 890 ฿');
    expect(row.textContent).toContain('nur am Stand beim Turnier');
    expect(view.getByRole('heading', { name: 'Kaufliste (1)' })).toBeTruthy();
    // Formular ist wieder leer, die gewählte Währung bleibt für den nächsten Eintrag
    expect(field(view, 'Name').value).toBe('');
    expect(view.getByRole('button', { name: 'THB' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('nur der Name ist Pflicht', () => {
    const view = show();
    type(field(view, 'Name'), 'Ohne Preis');
    fireEvent.submit(view.container.querySelector('form')!);
    expect(latest.limited).toEqual([{ id: latest.limited[0]!.id, name: 'Ohne Preis' }]);
  });

  it('ohne Namen oder mit unlesbarem Preis: Meldung, nichts wird gespeichert', () => {
    const view = show();
    fireEvent.click(view.getByRole('button', { name: 'Auf die Liste' }));
    expect(view.getByRole('alert').textContent).toBe('Bitte einen Namen eintragen.');
    type(field(view, 'Name'), 'Etwas');
    type(field(view, 'Preis'), 'teuer');
    fireEvent.click(view.getByRole('button', { name: 'Auf die Liste' }));
    expect(view.getByRole('alert').textContent).toContain('Preis nicht erkannt');
    expect(latest.limited).toEqual([]);
    type(field(view, 'Preis'), '12,50');
    fireEvent.click(view.getByRole('button', { name: 'Auf die Liste' }));
    expect(view.queryByRole('alert')).toBeNull();
    expect(latest.limited[0]!.price).toEqual({ amount: 12.5, cur: 'EUR' });
  });

  it('eigenen Eintrag antippen: ändern und speichern – abgehakt bleibt abgehakt', () => {
    const view = show({ limited: [{ id: 'a', name: 'Alt', price: { amount: 890, cur: 'THB' }, note: 'Notiz', bought: true }] });
    fireEvent.click(view.getByRole('button', { name: 'Alt ändern' }));
    expect(view.getByRole('heading', { name: 'Eintrag ändern' })).toBeTruthy();
    expect(field(view, 'Name').value).toBe('Alt');
    expect(field(view, 'Preis').value).toBe('890');
    expect(field(view, 'Notiz').value).toBe('Notiz');
    type(field(view, 'Name'), 'Neu');
    type(field(view, 'Notiz'), '');
    fireEvent.click(view.getByRole('button', { name: 'Speichern' }));
    expect(latest.limited).toEqual([{ id: 'a', name: 'Neu', price: { amount: 890, cur: 'THB' }, bought: true }]);
    expect(view.getByRole('heading', { name: 'Eigener Eintrag' })).toBeTruthy();
  });

  it('Ändern abbrechen lässt den Eintrag, wie er war', () => {
    const before = [{ id: 'a', name: 'Alt' }];
    const view = show({ limited: before });
    fireEvent.click(view.getByRole('button', { name: 'Alt ändern' }));
    type(field(view, 'Name'), 'Anders');
    fireEvent.click(view.getByRole('button', { name: 'Abbrechen' }));
    expect(latest.limited).toEqual(before);
    expect(field(view, 'Name').value).toBe('');
  });

  it('eigener Eintrag: „Gekauft“ hakt ab und wieder auf – er bleibt auf der Liste', () => {
    const view = show({ limited: [{ id: 'a', name: 'Sondermodell' }] });
    const btn = () => view.getByRole('button', { name: 'Sondermodell gekauft' });
    expect(btn().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn());
    expect(latest.limited).toEqual([{ id: 'a', name: 'Sondermodell', bought: true }]);
    expect(btn().getAttribute('aria-pressed')).toBe('true');
    expect(view.getByRole('heading', { name: 'Kaufliste' })).toBeTruthy();
    fireEvent.click(btn());
    expect(latest.limited).toEqual([{ id: 'a', name: 'Sondermodell' }]);
  });

  it('Packung aus der App merken und wieder herunternehmen', () => {
    const view = show();
    fireEvent.click(view.getByRole('button', { name: `${packName} auf die Limitiert-Liste` }));
    expect(latest.limited).toEqual([{ id: latest.limited[0]!.id, code: PACK }]);
    const row = listRows(view)[0]!;
    expect(row.textContent).toContain('Limitiert');
    expect(row.textContent).toContain(PACK);
    // der Knopf in der unteren Liste zeigt jetzt „Auf der Liste“ und nimmt sie wieder herunter
    const toggle = view.container.querySelector<HTMLElement>('.add-list .row-own button')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.textContent).toContain('Auf der Liste');
    fireEvent.click(toggle);
    expect(latest.limited).toEqual([]);
  });

  it('Packung „Gekauft“: in die Sammlung, von der Liste und von der Wunschliste', () => {
    const view = show({ limited: [{ id: 'a', code: PACK }, { id: 'b', name: 'Bleibt' }], wishlist: [PACK, 'BX-01'], owned: { 'BX-01': 1 } });
    fireEvent.click(view.getByRole('button', { name: `${packName} gekauft: in die Sammlung` }));
    expect(latest.owned).toEqual({ 'BX-01': 1, [PACK]: 1 });
    expect(latest.limited).toEqual([{ id: 'b', name: 'Bleibt' }]);
    expect(latest.wishlist).toEqual(['BX-01']);
  });

  it('„Kaufen?“ öffnet den Kauf-Check für die Packung', () => {
    const view = show({ limited: [{ id: 'a', code: PACK }] });
    fireEvent.click(view.getByRole('button', { name: `Soll ich ${packName} kaufen?` }));
    expect(openCheck).toHaveBeenCalledWith(PACK);
  });

  it('Eintrag löschen – „Rückgängig“ setzt ihn an dieselbe Stelle zurück', async () => {
    const list = [{ id: 'a', name: 'Eins' }, { id: 'b', name: 'Zwei' }, { id: 'c', name: 'Drei' }];
    const view = show({ limited: list });
    const trash = view.getByRole('button', { name: 'Zwei von der Limitiert-Liste nehmen' });
    act(() => trash.focus());
    fireEvent.click(trash);
    await waitFor(() => expect(latest.limited.map((x) => x.id)).toEqual(['a', 'c']));
    fireEvent.click(within(document.querySelector<HTMLElement>('.undo-toast')!).getByRole('button', { name: /Rückgängig/ }));
    expect(latest.limited).toEqual(list);
  });

  it('eine Packung, die es in der App nicht mehr gibt, bleibt sichtbar und lässt sich entfernen', () => {
    const view = show({ limited: [{ id: 'a', code: 'WEG-99' }] });
    expect(listRows(view)[0]!.textContent).toContain('WEG-99 · nicht mehr in der Datenbank');
    expect(view.getByRole('button', { name: 'WEG-99 von der Limitiert-Liste nehmen' })).toBeTruthy();
  });

  it('Einschätzung: zu einer Packung mit belegten Daten stehen Zugang, Zweitmarkt und Quelle – sonst nichts', () => {
    const market = {
      updatedAt: '2026-12-11',
      items: [{ code: PACK, access: 'medium' as const, note: 'Nur über B4-Stores verkauft.', asOf: '2026-12-11', resale: { low: 98, cur: 'USD' as const, basis: 'asking' as const, asOf: '2026-11-28', url: 'https://www.ebay.com/p/1' }, sources: [{ name: 'Blog', url: 'https://example.org/liste' }] }],
    };
    const view = render(
      <AppContext.Provider value={{ ...ctx, market, rates: { source: 'T', date: '2026-12-08', base: 'EUR', JPY: 174.25, THB: 36.725, USD: 1.0846 } }}>
        <LimitedList db={db} state={{ ...EMPTY_STATE, limited: [{ id: 'a', code: PACK }] }} update={() => {}} onClose={onClose} />
      </AppContext.Provider>,
    );
    const notes = [...view.container.querySelectorAll<HTMLElement>('.market')];
    // einmal in der Kaufliste, einmal in der Liste der Packungen – für die übrigen Packungen gibt es keine Daten
    expect(notes).toHaveLength(2);
    const note = listRows(view)[0]!.querySelector<HTMLElement>('.market')!;
    expect(note.querySelector('.market-chip')!.textContent).toBe('Nur über bestimmte Läden');
    expect(note.textContent).toContain('Nur über B4-Stores verkauft.');
    expect(note.textContent).toContain('Zweitmarkt: Angebote ab 98 $ (≈ 90 €) · etwa 5,8× Ladenpreis · Stand 28. Nov. 2026');
    expect(note.textContent).toContain('Auf dem Zweitmarkt deutlich teurer als im Laden.');
    const links = [...note.querySelectorAll('a')].map((l) => [l.textContent, l.getAttribute('href'), l.getAttribute('rel')]);
    expect(links).toEqual([
      ['Blog', 'https://example.org/liste', 'noopener noreferrer'],
      ['ebay.com', 'https://www.ebay.com/p/1', 'noopener noreferrer'],
    ]);
  });

  it('ohne Marktdaten erscheint keine Einschätzung', () => {
    const view = show({ limited: [{ id: 'a', code: PACK }] });
    expect(view.container.querySelector('.market')).toBeNull();
  });

  it('„Wieder verstecken“ schaltet den Bereich aus und schließt – die Liste bleibt gespeichert', async () => {
    setLimitedUnlocked(true);
    const list = [{ id: 'a', name: 'Bleibt' }];
    const view = show({ limited: list });
    fireEvent.click(view.getByRole('button', { name: 'Wieder verstecken' }));
    expect(isLimitedUnlocked()).toBe(false);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(latest.limited).toEqual(list);
  });

  it('„Fertig“ schließt das Fenster', async () => {
    const view = show();
    fireEvent.click(view.getByRole('button', { name: 'Fertig' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('Kaufberatung im Fenster', () => {
  const search = (view: ReturnType<typeof show>) => view.getByRole('searchbox') as HTMLInputElement;
  const hits = (view: ReturnType<typeof show>) => [...view.container.querySelectorAll<HTMLElement>('.limited-advice .row-btn')];

  it('ohne Eingabe: Hinweis statt Trefferliste', () => {
    const view = show();
    expect(search(view).placeholder).toBe('Code oder Name, z. B. BX-00');
    expect(hits(view)).toHaveLength(0);
    expect(view.container.querySelector('.limited-advice .fineprint')!.textContent).toContain('Barcode auf der Packung scannen');
    type(search(view), 'B');
    expect(hits(view)).toHaveLength(0);
  });

  it('„BX-00“ eintippen → Packung antippen öffnet den Kauf-Check mit der Bewertung', () => {
    const view = show();
    type(search(view), 'BX-00');
    const rows = hits(view);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.textContent).toContain('BX-00');
    const row = rows.find((r) => r.textContent?.includes('BX-00-SP'))!;
    expect(row.textContent).toContain('Limitiert');
    fireEvent.click(row);
    expect(openCheck).toHaveBeenCalledWith('BX-00-SP');
  });

  it('findet auch normale Packungen und zeigt, was schon in der Sammlung ist', () => {
    const view = show({ owned: { 'BX-01': 1 } });
    type(search(view), 'BX-01');
    const row = hits(view).find((r) => r.textContent?.includes('BX-01'))!;
    expect(row.textContent).toContain('hast du schon');
    expect(row.textContent).not.toContain('Limitiert');
  });

  it('nichts gefunden: Meldung', () => {
    const view = show();
    type(search(view), 'gibtesnicht');
    expect(view.container.querySelector('.limited-advice')!.textContent).toContain('Nichts gefunden.');
  });

  it('„Scannen“ öffnet den Kauf-Check gleich mit der Kamera', () => {
    const view = show();
    fireEvent.click(view.getByRole('button', { name: 'Scannen' }));
    expect(openCheck).toHaveBeenCalledWith(undefined, 'live');
  });
});

describe('Eintrag in der Sammlung', () => {
  const collection = (state: Partial<UserState> = {}) =>
    render(
      <AppContext.Provider value={ctx}>
        <Collection db={db} state={{ ...EMPTY_STATE, ...state }} update={() => {}} />
      </AppContext.Provider>,
    );

  it('ist ohne Einschalten nicht zu sehen – auch wenn schon etwas auf der Liste steht', () => {
    const view = collection({ limited: [{ id: 'a', name: 'X' }] });
    expect(view.queryByText('Limitierte Ware')).toBeNull();
  });

  it('erscheint nach dem Einschalten, zeigt die Zahl der offenen Einträge und öffnet das Fenster', () => {
    setLimitedUnlocked(true);
    const view = collection({ limited: [{ id: 'a', name: 'X' }, { id: 'b', code: PACK }, { id: 'c', name: 'Schon gekauft', bought: true }] });
    const entry = view.getByRole('button', { name: /Limitierte Ware/ });
    expect(entry.textContent).toContain('2 Einträge auf der Kaufliste');
    fireEvent.click(entry);
    expect(openLimited).toHaveBeenCalledTimes(1);
  });

  it('erscheint und verschwindet sofort, wenn der Bereich ein- oder ausgeschaltet wird', () => {
    const view = collection();
    expect(view.queryByText('Limitierte Ware')).toBeNull();
    act(() => setLimitedUnlocked(true));
    expect(view.getByRole('button', { name: /Limitierte Ware/ }).textContent).toContain('Kaufliste für Sondermodelle und Event-Ware');
    act(() => setLimitedUnlocked(false));
    expect(view.queryByText('Limitierte Ware')).toBeNull();
  });
});

describe('fünfmal aufs Logo tippen', () => {
  const file = (name: string) => readFileSync(join(process.cwd(), 'public/data', name), 'utf8');
  async function startApp() {
    localStorage.setItem('bxplaner:lang', 'de');
    localStorage.setItem('bxplaner:ios-hint', '1');
    localStorage.setItem('bxplaner:preloaded', String(Date.now()));
    window.scrollTo = vi.fn() as never;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const m = /data\/([\w.-]+\.json)$/.exec(String(url));
        return m ? Promise.resolve(new Response(file(m[1]!), { status: 200 })) : Promise.reject(new TypeError('kein Netz im Test'));
      }),
    );
    window.location.hash = '#builder';
    const { App } = await import('../src/App');
    const view = render(<App />);
    await waitFor(() => expect(view.container.querySelector('.tab-page.is-current .part-field')).toBeTruthy(), { timeout: 5000 });
    return view;
  }
  const logo = () => document.querySelector<HTMLElement>('.brand')!;
  const dialog = () => document.querySelector('.live.limited');

  it('vier Tipps tun nichts, der fünfte schaltet den Bereich ein und öffnet ihn', async () => {
    const view = await startApp();
    for (let i = 0; i < 4; i++) fireEvent.click(logo());
    expect(dialog()).toBeNull();
    expect(isLimitedUnlocked()).toBe(false);
    fireEvent.click(logo());
    await waitFor(() => expect(dialog()).toBeTruthy(), { timeout: 5000 });
    expect(isLimitedUnlocked()).toBe(true);
    expect(view.getByRole('dialog', { name: 'Limitierte Ware' })).toBeTruthy();
  });

  it('langsames Tippen löst nicht aus', async () => {
    await startApp();
    let now = 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    // Der Zähler der laufenden App nutzt Date.now: zwischen den Tipps liegt jeweils eine Sekunde
    for (let i = 0; i < 8; i++) {
      now += 1000;
      fireEvent.click(logo());
    }
    clock.mockRestore();
    expect(dialog()).toBeNull();
    expect(isLimitedUnlocked()).toBe(false);
  });
});
