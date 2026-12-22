// Steckbrief für Ratchet und Bit: Kennzahlen, Details, Packungen mit „Kaufen?“, Besonderheiten und der Weg in den
// Kombo-Planer. Eigene kleine Datenbank, damit der Test nicht vom täglichen Daten-Update abhängt.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/preact';
import { ComboBuilder } from '../src/components/ComboBuilder';
import { ComboParts } from '../src/components/ComboStage';
import { PartSheet, type SheetPart } from '../src/components/PartSheet';
import { resolveCombo } from '../src/lib/analysis';
import { AppContext, type AppCtx } from '../src/lib/context';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import { bitTraits, ratchetTraits } from '../src/lib/traits';
import type { Database, MetaFeed } from '../src/lib/types';

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
// Länger als die Schließ-Animation (CLOSE_MS = 180 in lib/useModal.ts): Deren Timer darf nicht erst nach Testende laufen.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

const pack = (code: string, ratchetId: string, bitId: string, extra: object = {}) => ({ code, name: `Booster Alpha ${ratchetId}${bitId}`, kind: 'booster', verified: true, bladeId: 'Alpha', ratchetId, bitId, ...extra });
const db = {
  version: 1,
  updatedAt: '2026-12-20',
  blades: [
    { id: 'Alpha', name: 'Alpha', line: 'BX', type: 'attack', spin: 'right', verified: true },
    { id: 'Beta', name: 'Beta', line: 'BX', type: 'stamina', spin: 'right', verified: true },
  ],
  ratchets: [
    { id: '3-60', contacts: 3, heightMm: 6 },
    { id: '7-80', contacts: 7, heightMm: 8 },
    { id: '1-50', contacts: 1, heightMm: 5 },
    { id: '0-70', contacts: null, heightMm: 7, note: 'Sonderform ohne klassische Zacken.' },
    { id: '9-90', contacts: 9, heightMm: 9, imported: true },
    { id: '4-55', contacts: 4, heightMm: 5.5 },
  ],
  bits: [
    { id: 'F', name: 'Flat', type: 'attack' },
    { id: 'BS', name: 'Bound Spike', type: 'defense' },
    { id: 'I', name: 'Ignition', type: 'attack', note: 'Aus dem Beyblade Wiki übernommen und geprüft.' },
    { id: 'ATr', name: 'Accel Trans', type: 'attack', note: 'Ratchet Integrated Bit (Ratchet und Bit in einem Teil) von Pegasus Blast.' },
    { id: 'UN', name: 'Under Needle', type: 'defense', uncertain: true },
    { id: 'NB', name: 'New Bit', type: 'balance', imported: true },
  ],
  products: [
    pack('BX-01', '3-60', 'F'),
    pack('BX-02', '3-60', 'BS'),
    pack('BX-03', '3-60', 'I'),
    pack('BX-04', '3-60', 'ATr'),
    pack('BX-05', '3-60', 'UN'),
    pack('BX-06', '3-60', 'F'),
    pack('BX-07', '7-80', 'F'),
    pack('BX-08', '1-50', 'F'),
    pack('BX-09', '0-70', 'F'),
    { code: 'BX-10', name: 'Booster Beta 3-60F', kind: 'booster', verified: true, bladeId: 'Beta', ratchetId: '3-60', bitId: 'F' },
    // angekündigt, Release weit in der Zukunft
    pack('BX-99', '9-90', 'NB', { verified: false, imported: true, releaseJp: '2099-01-01' }),
  ],
} as unknown as Database;
const meta = { updatedAt: '2026-12-20', note: '', sources: [], combos: [], decks: [], decksTotal: 100, counts: { 'Alpha|3-60|F': 40, 'Alpha|7-80|BS': 6 } } as unknown as MetaFeed;

const photo = { thumb: 'https://static.wikia.nocookie.net/x/a.png/revision/latest/scale-to-width-down/400', page: 'https://example.org/wiki/3-60', title: 'Ratchet 3-60' };
const openCheck = vi.fn();
const openImage = vi.fn();
const openPart = vi.fn();
const onUse = vi.fn();
let owned: Record<string, number> = {};
const ctx = (): AppCtx => ({
  images: { source: '', blades: {}, ratchets: { '3-60': photo } },
  rates: null,
  bladeName: (b) => b.name,
  hasbroNames: false,
  openBlade: () => {},
  openPart,
  openImage,
  openCheck,
  openLimited: () => {},
  openTrade: () => {},
  ownedCount: (code) => owned[code] ?? 0,
  barcodes: {},
  register: null,
  meta,
  market: null,
});
const sheet = (kind: SheetPart, id: string) => {
  const view = render(
    <AppContext.Provider value={ctx()}>
      <PartSheet db={db} kind={kind} id={id} onClose={() => {}} onUse={onUse} meta={meta} />
    </AppContext.Provider>,
  );
  return { view, dialog: view.queryByRole('dialog') as HTMLElement };
};
const stats = (root: HTMLElement) => Object.fromEntries([...root.querySelectorAll('.sb-stat')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]));
const rows = (root: HTMLElement) => Object.fromEntries([...root.querySelectorAll('.sb-row')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]));
const codes = (root: HTMLElement) => [...root.querySelectorAll('.sb-products .sb-code')].map((x) => x.textContent);
const traitTitles = (root: HTMLElement) => [...root.querySelectorAll('.trait strong')].map((x) => x.textContent);

beforeEach(() => {
  owned = {};
  for (const f of [openCheck, openImage, openPart, onUse]) f.mockClear();
});

describe('Steckbrief Ratchet', () => {
  it('zeigt Kennzahlen, Details und Besonderheiten aus den Daten', () => {
    const { dialog } = sheet('ratchet', '3-60');
    expect(dialog.getAttribute('aria-labelledby')).toBe('sheet-title');
    expect(dialog.querySelector('#sheet-title')!.textContent!.trim()).toBe('3-60');
    expect(dialog.querySelector('.sb-line')!.textContent).toBe('Ratchet');
    expect(stats(dialog)).toEqual({ Zacken: '3', Höhe: '6,0 mm', 'der Siegerdecks': '40 %' });
    expect(rows(dialog)).toEqual({ 'In deiner Sammlung': 'Noch nicht', 'Enthalten in': '7 Packungen' });
    expect(traitTitles(dialog)).toEqual(['Top im Turnier', 'Mittlere Zackenzahl']);
    expect(dialog.querySelector('.trait')!.textContent).toContain('Steckt in 40 von 100 Siegerdecks (40 %), meist als Alpha 3-60F.');
    expect(dialog.querySelector('.sb-lead')!.textContent).toContain('Die erste Zahl ist die Anzahl der Zacken');
    expect(within(dialog).getByRole('link', { name: /Im Beyblade Wiki/ }).getAttribute('href')).toBe('https://example.org/wiki/3-60');
  });

  it('Packungen: zunächst vier, die eigenen zuerst; „Kaufen?“ öffnet den Kauf-Check', () => {
    owned = { 'BX-06': 2 };
    const { dialog } = sheet('ratchet', '3-60');
    expect(rows(dialog)['In deiner Sammlung']).toBe('2× vorhanden');
    expect(codes(dialog)).toEqual(['BX-06', 'BX-01', 'BX-02', 'BX-03']);
    expect(within(dialog).getByRole('button', { name: 'Booster Alpha 3-60F: hast du schon' })).toBeTruthy();
    const more = within(dialog).getByRole('button', { name: 'Alle 7 Packungen zeigen' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(codes(dialog)).toEqual(['BX-06', 'BX-01', 'BX-02', 'BX-03', 'BX-04', 'BX-05', 'BX-10']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Weniger zeigen' }));
    expect(codes(dialog)).toHaveLength(4);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Soll ich Booster Alpha 3-60BS kaufen?' }));
    expect(openCheck).toHaveBeenCalledWith('BX-02');
  });

  it('das Foto öffnet die Großansicht, der Knopf unten setzt den Ratchet in den Kombo-Planer', () => {
    const { dialog } = sheet('ratchet', '3-60');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ratchet 3-60: Bild vergrößern' }));
    expect(openImage).toHaveBeenCalledWith('3-60', 'ratchet');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Im Kombo-Planer nutzen' }));
    expect(onUse).toHaveBeenCalledWith('ratchet', '3-60');
  });

  it('ohne Foto gibt es weder Großansicht noch Wiki-Link; wenige Packungen brauchen keinen Aufklapp-Knopf', () => {
    const { dialog } = sheet('ratchet', '7-80');
    expect(within(dialog).queryByRole('button', { name: /Bild vergrößern/ })).toBeNull();
    expect(within(dialog).queryByRole('link')).toBeNull();
    expect(rows(dialog)['Enthalten in']).toBe('1 Packung');
    expect(within(dialog).queryByRole('button', { name: /Packungen zeigen/ })).toBeNull();
    expect(stats(dialog)['der Siegerdecks']).toBe('6 %');
  });

  it('Sonderform ohne Zacken: Strich statt Zahl, Hinweis aus den Daten, kein Satz zur Schreibweise', () => {
    const { dialog } = sheet('ratchet', '0-70');
    expect(stats(dialog)).toMatchObject({ Zacken: '–', Höhe: '7,0 mm', 'der Siegerdecks': '0 %' });
    expect(traitTitles(dialog)).toEqual(['Sonderform']);
    expect(dialog.querySelector('.sb-lead')).toBeNull();
  });

  it('angekündigter Ratchet: Release-Hinweis statt „Im Kombo-Planer nutzen“', () => {
    const { dialog } = sheet('ratchet', '9-90');
    expect(rows(dialog).Release).toBe('Angekündigt – erscheint am 2099-01-01');
    expect(within(dialog).queryByRole('button', { name: 'Im Kombo-Planer nutzen' })).toBeNull();
    expect(dialog.textContent).toContain('Im Kombo-Planer wählbar, sobald Ratchet 9-90 erschienen und geprüft ist.');
  });

  it('ein Ratchet, der in keiner Packung steckt, zeigt keine Produktliste', () => {
    const { dialog } = sheet('ratchet', '4-55');
    expect(rows(dialog)['Enthalten in']).toBe('Noch in keiner Packung');
    expect(dialog.querySelector('.sb-products')).toBeNull();
  });

  it('unbekanntes Teil: kein Fenster', () => {
    expect(sheet('ratchet', '8-88').dialog).toBeNull();
    expect(sheet('bit', 'XX').dialog).toBeNull();
  });
});

describe('Steckbrief Bit', () => {
  it('zeigt Name, Typ, Kürzel, Packungen und die Erklärung aus dem Lexikon', () => {
    owned = { 'BX-02': 1 };
    const { dialog } = sheet('bit', 'BS');
    expect(dialog.querySelector('#sheet-title')!.textContent!.trim()).toBe('Bound Spike');
    expect(dialog.querySelector('.sb-line')!.textContent).toBe('Bit');
    expect(dialog.querySelector('.sb-type')!.textContent).toBe('Defense');
    expect(dialog.querySelector('.sb-hero')!.classList.contains('aura-defense')).toBe(true);
    expect(stats(dialog)).toEqual({ Kürzel: 'BS', 'der Siegerdecks': '6 %', Packung: '1' });
    expect(rows(dialog)).toEqual({ 'In deiner Sammlung': '1× vorhanden', Datenstatus: 'Geprüft' });
    expect(dialog.querySelector('.sb-lead')!.textContent).toContain('Spike mit Federung');
    expect(traitTitles(dialog)).toEqual(['Im Turnier gespielt']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Im Kombo-Planer nutzen' }));
    expect(onUse).toHaveBeenCalledWith('bit', 'BS');
  });

  it('ungeprüftes Bit ist so gekennzeichnet und noch nicht für den Planer wählbar', () => {
    const { dialog } = sheet('bit', 'UN');
    expect(rows(dialog).Datenstatus).toBe('Ungeprüft');
    expect(dialog.querySelector('#sheet-title .unverified')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Im Kombo-Planer nutzen' })).toBeNull();
    expect(dialog.textContent).toContain('Im Kombo-Planer wählbar, sobald Bit Under Needle erschienen und geprüft ist.');
  });

  it('Bit ohne Foto zeigt sein Kürzel als Plakette', () => {
    const { dialog } = sheet('bit', 'F');
    expect(dialog.querySelector('.sb-hero-art .bit-plaque')!.textContent).toBe('F');
    expect(stats(dialog)).toEqual({ Kürzel: 'F', 'der Siegerdecks': '40 %', Packungen: '6' });
  });
});

describe('Besonderheiten von Ratchet und Bit', () => {
  const r = (id: string) => db.ratchets.find((x) => x.id === id)!;
  const b = (id: string) => db.bits.find((x) => x.id === id)!;
  const titles = (list: { title: string }[]) => list.map((t) => t.title);

  it('Ratchet: Zackenzahl und Höhe mit denselben Schwellen wie im Lexikon', () => {
    expect(titles(ratchetTraits(db, r('7-80'), null))).toEqual(['Viele Zacken', 'Hoch']);
    expect(titles(ratchetTraits(db, r('1-50'), null))).toEqual(['Wenige Zacken', 'Niedrig']);
    expect(titles(ratchetTraits(db, r('4-55'), null))).toEqual(['Mittlere Zackenzahl', 'Niedrig']);
    expect(titles(ratchetTraits(db, r('3-60'), null))).toEqual(['Mittlere Zackenzahl']);
    // unter 5 % der Siegerdecks: kein Turnier-Hinweis
    expect(titles(ratchetTraits(db, r('1-50'), meta))).toEqual(['Wenige Zacken', 'Niedrig']);
    expect(ratchetTraits(db, r('3-60'), meta)[0]).toMatchObject({ icon: 'meta', title: 'Top im Turnier', strong: true });
  });

  it('Bit: Herkunfts-Notizen sind keine Besonderheit, ein Bit mit eingebautem Ratchet schon', () => {
    expect(bitTraits(db, b('I'), null)).toEqual([]);
    expect(bitTraits(db, b('F'), null)).toEqual([]);
    expect(bitTraits(db, b('ATr'), null)).toEqual([{ icon: 'ratchet', title: 'Ratchet und Bit in einem Teil', text: 'Ratchet Integrated Bit (Ratchet und Bit in einem Teil) von Pegasus Blast.' }]);
    expect(titles(bitTraits(db, b('F'), meta))).toEqual(['Top im Turnier']);
  });
});

describe('Einstieg aus der aktuellen Kombo', () => {
  const parts = (combo: { bladeId: string; ratchetId?: string; bitId: string }) =>
    render(
      <AppContext.Provider value={ctx()}>
        <ComboParts resolved={resolveCombo(db, { id: 'k', ...combo })!} />
      </AppContext.Provider>,
    );

  it('Ratchet und Bit führen in ihren Steckbrief', () => {
    const view = parts({ bladeId: 'Alpha', ratchetId: '3-60', bitId: 'BS' });
    fireEvent.click(view.getByRole('button', { name: 'Ratchet 3-60: Steckbrief öffnen' }));
    fireEvent.click(view.getByRole('button', { name: 'Bit Bound Spike: Steckbrief öffnen' }));
    expect(openPart.mock.calls).toEqual([
      ['ratchet', '3-60'],
      ['bit', 'BS'],
    ]);
    expect(openImage).not.toHaveBeenCalled();
  });
});

describe('„Im Kombo-Planer nutzen“ aus dem Steckbrief von Ratchet oder Bit', () => {
  let state: UserState = { ...EMPTY_STATE };
  const update = (fn: (s: UserState) => UserState) => (state = fn(state));
  const builder = (props: object) =>
    render(
      <AppContext.Provider value={ctx()}>
        <ComboBuilder db={db} state={state} update={update} meta={meta} {...props} />
      </AppContext.Provider>,
    );
  const comboParts = (view: ReturnType<typeof render>) => [...view.container.querySelectorAll('.combo-parts .combo-part-name')].map((x) => x.textContent!.replace(/\u2060/g, '').trim());

  it('setzt nur dieses Teil – Blade und das andere Teil der aktuellen Kombo bleiben', () => {
    const first = builder({ presetBladeId: 'Alpha', presetRatchetId: '3-60', presetBitId: 'F', presetKey: 9201 });
    expect(comboParts(first)).toEqual(['Alpha', '3-60', 'F Flat']);
    cleanup();
    const second = builder({ presetBitId: 'BS', presetKeep: true, presetKey: 9202 });
    expect(comboParts(second)).toEqual(['Alpha', '3-60', 'BS Bound Spike']);
    cleanup();
    const third = builder({ presetRatchetId: '7-80', presetKeep: true, presetKey: 9203 });
    expect(comboParts(third)).toEqual(['Alpha', '7-80', 'BS Bound Spike']);
  });

  it('eine Vorgabe ohne `presetKeep` ersetzt die Auswahl wie bisher', () => {
    const first = builder({ presetBladeId: 'Alpha', presetRatchetId: '3-60', presetBitId: 'F', presetKey: 9211 });
    expect(comboParts(first)).toEqual(['Alpha', '3-60', 'F Flat']);
    cleanup();
    const second = builder({ presetBladeId: 'Beta', presetKey: 9212 });
    expect(second.container.querySelector('.combo-parts')).toBeNull();
  });
});
