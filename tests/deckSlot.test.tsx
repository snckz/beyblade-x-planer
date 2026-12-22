// Deck: Kreisel antippen → Eintrag (components/DeckSlotSheet.tsx): umbenennen und die drei Teile ansehen.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { useState } from 'preact/hooks';
import { Deck } from '../src/components/Deck';
import { ComboParts } from '../src/components/ComboStage';
import { AppContext, type AppCtx } from '../src/lib/context';
import { analyze, resolveCombo } from '../src/lib/analysis';
import { verdict } from '../src/lib/verdict';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import type { Combo, Database } from '../src/lib/types';

const db = JSON.parse(readFileSync('public/data/db.json', 'utf8')) as Database;
const combos: Combo[] = [
  { id: 'a', name: 'Optimiert 1', bladeId: 'KnightMail', ratchetId: '9-65', bitId: 'H' },
  { id: 'b', name: 'Optimiert 2', bladeId: 'SamuraiSaber', ratchetId: '9-60', bitId: 'T' },
  { id: 'c', bladeId: 'DranSword', ratchetId: '3-60', bitId: 'F' },
];
const start: UserState = { ...EMPTY_STATE, combos, deck: ['a', 'b', 'c'] };

let latest: UserState = start;
function Harness({ initial = start }: { initial?: UserState }) {
  const [state, setState] = useState(initial);
  latest = state;
  return <Deck db={db} state={state} update={(fn) => setState(fn)} goToBuilder={() => {}} />;
}
const dialog = () => document.querySelector<HTMLElement>('.slot-sheet');
const field = () => dialog()!.querySelector<HTMLInputElement>('input[type="text"]')!;
const type = (value: string) => fireEvent.input(field(), { target: { value } });
const rows = (c: Element) => [...c.querySelectorAll<HTMLElement>('.deck-slot')];
const title = (row: HTMLElement) => row.querySelector('.row-title')!.textContent;

beforeEach(() => {
  latest = start;
  // „Bewegung reduzieren“: Fenster schließen ohne Wartezeit
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe('Deck: Kreisel antippen', () => {
  it('öffnet den Eintrag mit Platz, Name und den drei Teilen', () => {
    const view = render(<Harness />);
    expect(dialog()).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    const d = within(dialog()!);
    expect(d.getByRole('heading', { name: 'Kreisel 1' })).toBeTruthy();
    expect(field().value).toBe('Optimiert 1');
    expect(field().maxLength).toBe(40);
    const parts = [...d.getByRole('list', { name: 'Teile dieser Kombo' }).querySelectorAll('li')].map((li) => li.textContent);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toContain('Blade');
    expect(parts[0]).toContain('Knight Mail');
    expect(parts[1]).toBe('Ratchet9-65');
    expect(parts[2]).toContain('Bit');
    expect(parts[2]).toContain('Hexa');
    expect(dialog()!.querySelector('.saved-badges')!.textContent).toBe('UXDefense');
  });

  it('zeigt die Info-Karte: Stärken und Schwächen und ein Satz zu Blade, Ratchet und Bit', () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    const card = within(dialog()!).getByRole('region', { name: 'Info' });
    const rows = [...card.querySelectorAll('.slot-info-row')].map((r) => [r.querySelector('dt')!.textContent, r.querySelector('dd')!.textContent]);
    expect(rows.map((r) => r[0])).toEqual(['Blade', 'Ratchet', 'Bit']);
    expect(rows[1]![1]).toMatch(/^9 Zacken, 6,5 mm\. Sehr guter Burst-Schutz\./);
    expect(rows[2]![1]).toContain('Sechseckige Spitze');
    for (const [, text] of rows) expect(text!.length).toBeGreaterThan(10);
    // Stärken/Schwächen kommen aus denselben Richtwerten wie das Fazit im Kombo-Planer
    const a = analyze(resolveCombo(db, combos[0]!)!);
    const { strong, weak } = verdict(a.profile);
    const lines = [...card.querySelectorAll('.slot-verdict li')].map((li) => [li.querySelector('.fazit-tag')!.textContent!.trim(), li.querySelector('.slot-verdict-text')!.textContent]);
    expect(lines).toEqual([...(strong.length ? [['Stärken', strong.join(', ')]] : []), ...(weak.length ? [['Schwächen', weak.join(', ')]] : [])]);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('„Abbrechen“ und „Speichern“ stehen unter dem durchlaufenden Inhalt, nicht darin', () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    const foot = dialog()!.querySelector('.slot-foot')!;
    expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Abbrechen', 'Speichern']);
    expect(dialog()!.querySelector('.slot-body button[type="submit"]')).toBeNull();
    expect(dialog()!.querySelector('.slot-body .slot-info')).toBeTruthy();
    expect(foot.closest('form')).toBe(dialog()!.querySelector('form'));
  });

  it('der zweite Kreisel zeigt seine eigenen Teile', () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 2: umbenennen und Teile ansehen' }));
    expect(within(dialog()!).getByRole('heading', { name: 'Kreisel 2' })).toBeTruthy();
    expect(dialog()!.querySelector('.combo-parts')!.textContent).toContain('Samurai Saber');
    expect(dialog()!.querySelector('.combo-parts')!.textContent).toContain('9-60');
  });

  it('„Speichern“ benennt um – in der Zeile und im gespeicherten Stand; die Teile bleiben', async () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    type('  Mauer  ');
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(title(rows(view.container)[0]!)).toBe('Mauer');
    expect(latest.combos[0]).toEqual({ ...combos[0], name: 'Mauer' });
    expect(latest.combos.slice(1)).toEqual(combos.slice(1));
    expect(latest.deck).toEqual(['a', 'b', 'c']);
  });

  it('Enter im Feld speichert ebenfalls', async () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 2: umbenennen und Teile ansehen' }));
    type('Schwert');
    fireEvent.submit(dialog()!.querySelector('form')!);
    await waitFor(() => expect(dialog()).toBeNull());
    expect(latest.combos[1]!.name).toBe('Schwert');
  });

  it('leerer Name: Die Kombo heißt wieder wie ihre Teile', async () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    type('   ');
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(latest.combos[0]!.name).toBeUndefined();
    expect(title(rows(view.container)[0]!)).toContain('KnightMail');
    expect(rows(view.container)[0]!.querySelector('.row-sub')).toBeNull();
  });

  it('eine Kombo ohne Namen bekommt einen – das Feld zeigt vorher ihre Teile als Platzhalter', async () => {
    const view = render(<Harness />);
    fireEvent.click(rows(view.container)[2]!.querySelector<HTMLElement>('.deck-open')!);
    expect(field().value).toBe('');
    expect(field().placeholder).toMatch(/Dran.*3.60F/);
    type('Drache');
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(title(rows(view.container)[2]!)).toBe('Drache');
  });

  it('Abbrechen, Escape und der Hintergrund ändern nichts', async () => {
    const view = render(<Harness />);
    const open = () => fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    const closers = [() => fireEvent.click(within(dialog()!).getByRole('button', { name: 'Abbrechen' })), () => fireEvent.keyDown(document, { key: 'Escape' }), () => fireEvent.click(document.querySelector('.sheet-backdrop')!)];
    for (const closeIt of closers) {
      open();
      type('Anders');
      closeIt();
      await waitFor(() => expect(dialog()).toBeNull());
      expect(latest).toBe(start);
    }
    // und beim nächsten Öffnen steht wieder der gespeicherte Name im Feld
    open();
    expect(field().value).toBe('Optimiert 1');
  });

  it('unveränderter Name: Speichern schließt, ohne den Stand anzufassen', async () => {
    const view = render(<Harness />);
    fireEvent.click(view.getByRole('button', { name: 'Optimiert 1: umbenennen und Teile ansehen' }));
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(latest).toBe(start);
  });

  it('Sortieren und Entfernen bleiben eigene Knöpfe und öffnen den Eintrag nicht', () => {
    const view = render(<Harness />);
    const first = rows(view.container)[0]!;
    expect(first.querySelector('.deck-open button')).toBeNull();
    fireEvent.click(within(first).getByRole('button', { name: 'Nach unten' }));
    expect(dialog()).toBeNull();
    expect(latest.deck).toEqual(['b', 'a', 'c']);
    fireEvent.click(within(rows(view.container)[0]!).getByRole('button', { name: 'Aus Deck entfernen' }));
    expect(dialog()).toBeNull();
    expect(latest.deck).toEqual(['a', 'c']);
    expect(latest.combos).toHaveLength(3);
  });

  it('Kombo mit unbekannten Teilen: umbenennen geht trotzdem', async () => {
    const odd: UserState = { ...EMPTY_STATE, combos: [{ id: 'x', name: 'Alt', bladeId: 'GibtEsNicht', ratchetId: '3-60', bitId: 'F' }], deck: ['x'] };
    const view = render(<Harness initial={odd} />);
    fireEvent.click(view.getByRole('button', { name: 'Alt: umbenennen und Teile ansehen' }));
    expect(dialog()!.querySelector('.combo-parts')).toBeNull();
    expect(dialog()!.textContent).toContain('Diese Kombo enthält Teile, die die App nicht kennt.');
    type('Neu');
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(latest.combos[0]!.name).toBe('Neu');
  });
});

describe('Teile einer Kombo mit Großansicht', () => {
  const openImage = vi.fn();
  const openBlade = vi.fn();
  const ctx = (images: AppCtx['images']): AppCtx => ({ images, rates: null, bladeName: (b) => b.name, hasbroNames: false, openBlade, openPart: () => {}, openImage, openCheck: () => {}, openLimited: () => {}, openTrade: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta: null, market: null });
  const photo = { thumb: 'https://static.wikia.nocookie.net/x/a.png/revision/latest/scale-to-width-down/400', page: 'https://example.org' };
  const show = (images: AppCtx['images'], combo: Combo = combos[0]!, zoom = true) =>
    render(
      <AppContext.Provider value={ctx(images)}>
        <ComboParts resolved={resolveCombo(db, combo)!} zoom={zoom} />
      </AppContext.Provider>,
    );
  beforeEach(() => {
    openImage.mockClear();
    openBlade.mockClear();
  });

  it('Antippen öffnet das Foto des jeweiligen Teils – nicht den Steckbrief', () => {
    const view = show({ source: '', blades: { KnightMail: photo }, ratchets: { '9-65': photo }, bits: { H: photo } } as unknown as AppCtx['images']);
    fireEvent.click(view.getByRole('button', { name: 'Knight Mail: Bild vergrößern' }));
    fireEvent.click(view.getByRole('button', { name: 'Ratchet 9-65: Bild vergrößern' }));
    fireEvent.click(view.getByRole('button', { name: 'Bit Hexa: Bild vergrößern' }));
    expect(openImage.mock.calls).toEqual([
      ['KnightMail', 'blade'],
      ['9-65', 'ratchet'],
      ['H', 'bit'],
    ]);
    expect(openBlade).not.toHaveBeenCalled();
  });

  it('Teile ohne Foto sind keine Knöpfe', () => {
    const view = show({ source: '', blades: { KnightMail: photo } } as unknown as AppCtx['images']);
    expect(view.getAllByRole('button')).toHaveLength(1);
    expect(view.container.querySelectorAll('.combo-parts > li')).toHaveLength(3);
  });

  it('Blade mit eingebautem Ratchet: Der Ratchet-Platz bleibt, als Hinweis statt als Knopf', () => {
    const view = show({ source: '', blades: { BulletGriffon: photo }, bits: { N: photo } } as unknown as AppCtx['images'], { id: 'g', bladeId: 'BulletGriffon', bitId: 'N' });
    const parts = [...view.container.querySelectorAll('.combo-parts > li')];
    expect(parts).toHaveLength(3);
    expect(parts[1]!.textContent).toBe('Ratchetin der Blade');
    expect(parts[1]!.querySelector('button')).toBeNull();
    expect(view.getAllByRole('button')).toHaveLength(2);
  });

  it('ohne `zoom` führt die Blade wie bisher in den Steckbrief', () => {
    const view = show({ source: '', blades: { KnightMail: photo } } as unknown as AppCtx['images'], combos[0]!, false);
    fireEvent.click(view.getByRole('button', { name: 'Blade Knight Mail: Steckbrief öffnen' }));
    expect(openBlade).toHaveBeenCalledWith('KnightMail');
    expect(openImage).not.toHaveBeenCalled();
  });
});
