// Fenster „Tauschen“ (components/TradeCompare.tsx): eigener Code zum Zeigen, Code der anderen Seite einfügen,
// zwei Listen. Die eigene Sammlung bleibt dabei unberührt – das Fenster bekommt gar keine Möglichkeit, sie zu ändern.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import TradeCompare from '../src/components/TradeCompare';
import { AppContext, type AppCtx } from '../src/lib/context';
import { decodeCompare, encodeCompare, extractCompareCode } from '../src/lib/compare';
import { displayName } from '../src/lib/names';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import { encodeState } from '../src/lib/transfer';
import type { Database, MetaFeed } from '../src/lib/types';

const db = JSON.parse(readFileSync(join(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const meta = JSON.parse(readFileSync(join(process.cwd(), 'public/data/meta.json'), 'utf8')) as MetaFeed;
const ctx: AppCtx = { images: { source: '', blades: {} }, rates: null, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openPart: () => {}, openImage: () => {}, openCheck: () => {}, openLimited: () => {}, openTrade: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta, market: null };

// Zwei Starter mit je eigenem Blade: UX-03 (Wizard Rod) und BX-01 (Dran Sword)
const ROD = db.products.find((p) => p.code === 'UX-03')!;
const DRAN = db.products.find((p) => p.code === 'BX-01')!;
// Die App zeigt Kreisel mit dem Namen von der Hasbro-Packung, wo es einen gibt
const rodName = displayName(db.blades.find((b) => b.id === ROD.bladeId)!);
const dranName = displayName(db.blades.find((b) => b.id === DRAN.bladeId)!);

const onClose = vi.fn();
const show = (state: Partial<UserState> = {}, initialCode?: string) =>
  render(
    <AppContext.Provider value={ctx}>
      <TradeCompare db={db} state={{ ...EMPTY_STATE, ...state }} meta={meta} {...(initialCode ? { initialCode } : {})} onClose={onClose} />
    </AppContext.Provider>,
  );
const type = (el: HTMLElement, value: string) => fireEvent.input(el, { target: { value } });
const titles = (root: Element) => [...root.querySelectorAll('.trade-list .row-title')].map((e) => e.textContent);

beforeEach(() => {
  onClose.mockClear();
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  delete (navigator as { clipboard?: unknown }).clipboard;
});
afterAll(() => new Promise((r) => setTimeout(r, 400)));

describe('Fenster „Tauschen“', () => {
  it('zeigt den eigenen Code als QR-Code – darin nur Sammlung und Wunschliste', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const view = show({ owned: { 'BX-01': 2 }, wishlist: ['UX-03'], shopPrices: { 'BX-01': { amount: 12, cur: 'EUR' } } });
    expect(view.getByRole('dialog', { name: 'Tauschen' })).toBeTruthy();
    await waitFor(() => expect(view.container.querySelector('.qr svg')).toBeTruthy());
    fireEvent.click(view.getByRole('button', { name: 'Link kopieren' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const link = writeText.mock.calls[0]![0] as string;
    expect(link).toContain('#compare=');
    expect(await decodeCompare(extractCompareCode(link)!)).toEqual({ owned: { 'BX-01': 2 }, wishlist: ['UX-03'] });
    expect(view.getByRole('status').textContent).toContain('Link kopiert');
  });

  it('eingefügter Code: zwei Listen – was man bekommen und was man abgeben kann', async () => {
    const view = show({ owned: { 'BX-01': 2 }, wishlist: ['UX-03'] });
    const theirs = await encodeCompare({ owned: { 'UX-03': 2 }, wishlist: [] });
    type(view.getByPlaceholderText('Link oder Code einfügen …'), `https://example.org/app/#compare=${theirs}`);
    fireEvent.click(view.getByRole('button', { name: 'Vergleichen' }));
    const get = await view.findByRole('heading', { name: 'Das kannst du bekommen' });
    const give = view.getByRole('heading', { name: 'Das kannst du abgeben' });
    const mineList = titles(get.closest('section')!);
    const theirList = titles(give.closest('section')!);
    expect(mineList).toContain(rodName);
    expect(theirList).toContain(dranName);
    expect(mineList).not.toContain(dranName);
    // Wizard Rod steht auf der eigenen Wunschliste und ist ein Turnier-Teil
    const rod = [...get.closest('section')!.querySelectorAll('.row')].find((r) => r.querySelector('.row-title')!.textContent === rodName)!;
    expect(rod.textContent).toContain('1 übrig');
    expect(rod.textContent).toContain('auf deiner Wunschliste');
    expect(rod.querySelector('.meta-tag')!.textContent).toMatch(/^in \d+ % der Siegerdecks$/);
    expect(view.container.textContent).toContain('Packungen im Code: 2.');
    expect(view.container.textContent).toContain('An deiner Sammlung ändert sich nichts.');
    // zurück zur Eingabe
    fireEvent.click(view.getByRole('button', { name: 'Anderen Code vergleichen' }));
    expect(view.getByRole('heading', { name: 'Dein Code' })).toBeTruthy();
  });

  it('nichts zu tauschen: klare Sätze statt leerer Listen', async () => {
    const view = show({ owned: { 'BX-01': 1 } }, await encodeCompare({ owned: { 'UX-03': 1 }, wishlist: [] }));
    await view.findByRole('heading', { name: 'Das kannst du bekommen' });
    expect(view.container.textContent).toContain('Dein Tauschpartner hat nichts doppelt, was dir fehlt.');
    expect(view.container.textContent).toContain('Du hast nichts doppelt, was deinem Tauschpartner fehlt.');
    expect(view.container.querySelector('.trade-list')).toBeNull();
  });

  it('über einen Tausch-Link geöffnet: vergleicht sofort; leere eigene Sammlung wird benannt', async () => {
    const view = show({}, await encodeCompare({ owned: { 'UX-03': 2 }, wishlist: [] }));
    const get = await view.findByRole('heading', { name: 'Das kannst du bekommen' });
    expect(titles(get.closest('section')!)).toContain(rodName);
    expect(view.container.textContent).toContain('Deine Sammlung ist leer – trag zuerst ein, was du hast.');
  });

  it('auch ein Übertragungs-Link lässt sich vergleichen', async () => {
    const view = show({ owned: { 'BX-01': 1 } });
    type(view.getByPlaceholderText('Link oder Code einfügen …'), `https://example.org/#import=${await encodeState({ ...EMPTY_STATE, owned: { 'UX-03': 2 } })}`);
    fireEvent.click(view.getByRole('button', { name: 'Vergleichen' }));
    const get = await view.findByRole('heading', { name: 'Das kannst du bekommen' });
    expect(titles(get.closest('section')!)).toContain(rodName);
  });

  it('ungültige Eingaben: Meldung, das Fenster bleibt bei der Eingabe', async () => {
    const view = show({ owned: { 'BX-01': 1 } });
    const input = view.getByPlaceholderText('Link oder Code einfügen …');
    expect((view.getByRole('button', { name: 'Vergleichen' }) as HTMLButtonElement).disabled).toBe(true);
    type(input, 'https://example.org/');
    fireEvent.click(view.getByRole('button', { name: 'Vergleichen' }));
    expect(view.getByRole('alert').textContent).toBe('Das ist kein gültiger Link oder Code.');
    type(input, 'z.kaputt');
    fireEvent.click(view.getByRole('button', { name: 'Vergleichen' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toBe('Der Code ist unvollständig oder beschädigt. Lass dir einen neuen zeigen.'));
    type(input, await encodeCompare({ owned: {}, wishlist: ['UX-03'] }));
    fireEvent.click(view.getByRole('button', { name: 'Vergleichen' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toBe('In diesem Code steckt keine Sammlung.'));
    expect(view.queryByRole('heading', { name: 'Das kannst du bekommen' })).toBeNull();
  });

  it('ohne Kamera: Hinweis und der Weg über den Link bleibt', async () => {
    const view = show({ owned: { 'BX-01': 1 } });
    fireEvent.click(view.getByRole('button', { name: 'QR-Code scannen' }));
    await waitFor(() => expect(view.getByRole('alert').textContent).toContain('Die Kamera lässt sich nicht starten.'));
    expect(view.getByRole('button', { name: 'QR-Code scannen' })).toBeTruthy();
    expect(view.getByPlaceholderText('Link oder Code einfügen …')).toBeTruthy();
  });

  it('„Fertig“ schließt das Fenster', async () => {
    const view = show({ owned: { 'BX-01': 1 } });
    fireEvent.click(view.getByRole('button', { name: 'Fertig' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
