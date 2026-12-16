// Battle → mehrere Decks: Leiste zum Umschalten über dem Deck, „Neues Deck“ und der Stift fürs aktive Deck
// (umbenennen, kopieren, löschen). Wer nur ein Deck hat, sieht weiter „Mein Deck“.
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { useState } from 'preact/hooks';
import { Deck } from '../src/components/Deck';
import { MAX_DECKS, deckSlots, syncDecks } from '../src/lib/decks';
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
  // wie in App.tsx: nach jeder Änderung die Deck-Liste nachziehen
  return <Deck db={db} state={state} update={(fn) => setState((s) => syncDecks(fn(s)))} goToBuilder={() => {}} />;
}
const bar = (c: Element) => c.querySelector<HTMLElement>('.deck-switch')!;
const chips = (c: Element) => [...bar(c).querySelectorAll<HTMLButtonElement>('.chip:not(.deck-add)')];
const chipText = (c: Element) => chips(c).map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`);
const addBtn = (c: Element) => bar(c).querySelector<HTMLButtonElement>('.deck-add')!;
const heading = (c: Element) => c.querySelector('.section-head h2')?.textContent;
const rows = (c: Element) => [...c.querySelectorAll<HTMLElement>('.deck-slot')];
const sheet = () => document.querySelector<HTMLElement>('.slot-sheet');
const field = () => sheet()!.querySelector<HTMLInputElement>('input[type="text"]')!;
const openEdit = (c: Element) => fireEvent.click(bar(c).querySelector<HTMLButtonElement>('.deck-edit-btn')!);

beforeEach(() => {
  latest = start;
  // „Bewegung reduzieren“: Fenster schließen ohne Wartezeit
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe('ein Deck, wie bisher', () => {
  it('zeigt „Mein Deck“ und darüber die Leiste mit „Deck 1“ und „Neues Deck“', () => {
    const { container } = render(<Harness />);
    expect(heading(container)).toBe('Mein Deck (3/3)');
    expect(chipText(container)).toEqual(['Deck 13/3 *']);
    expect(addBtn(container).textContent).toContain('Neues Deck');
    expect(rows(container)).toHaveLength(3);
    expect(latest.decks).toEqual([]);
  });
});

describe('zweites Deck', () => {
  it('„Neues Deck“ legt ein leeres Deck an und macht es aktiv; zurückschalten zeigt wieder die drei Kreisel', () => {
    const { container } = render(<Harness />);
    fireEvent.click(addBtn(container));
    expect(chipText(container)).toEqual(['Deck 13/3', 'Deck 20/3 *']);
    expect(rows(container)).toHaveLength(0);
    expect(container.textContent).toContain('„Deck 2“ ist noch leer');
    expect(container.textContent).toContain('3er-Deck zusammenstellen');
    expect(latest.deck).toEqual([]);

    fireEvent.click(chips(container)[0]!);
    expect(chipText(container)).toEqual(['Deck 13/3 *', 'Deck 20/3']);
    expect(heading(container)).toBe('Deck 1 (3/3)');
    expect(rows(container).map((r) => r.querySelector('.row-title')!.textContent)).toEqual(['Optimiert 1', 'Optimiert 2', expect.any(String)]);
    expect(latest.deck).toEqual(['a', 'b', 'c']);
  });

  it('Kreisel aus einem Deck entfernen lässt das andere Deck in Ruhe', () => {
    const { container, getAllByRole } = render(<Harness />);
    fireEvent.click(addBtn(container));
    fireEvent.click(chips(container)[0]!);
    fireEvent.click(getAllByRole('button', { name: 'Aus Deck entfernen' })[0]!);
    expect(chipText(container)).toEqual(['Deck 12/3 *', 'Deck 20/3']);
    expect(deckSlots(latest).map((d) => d.deck)).toEqual([['b', 'c'], []]);
  });

  it('ab der Höchstzahl ist „Neues Deck“ gesperrt', () => {
    const { container } = render(<Harness />);
    for (let i = 1; i < MAX_DECKS; i++) fireEvent.click(addBtn(container));
    expect(chips(container)).toHaveLength(MAX_DECKS);
    expect(addBtn(container).disabled).toBe(true);
  });
});

describe('aktives Deck bearbeiten', () => {
  it('umbenennen: der Name steht auf dem Chip und in der Überschrift', async () => {
    const { container } = render(<Harness />);
    openEdit(container);
    expect(within(sheet()!).getByRole('heading', { name: 'Deck 1' })).toBeTruthy();
    expect(sheet()!.textContent).toContain('3 von 3 Kreiseln');
    expect(field().placeholder).toBe('Deck 1');
    fireEvent.input(field(), { target: { value: 'Turnier' } });
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(sheet()).toBeNull());
    expect(chipText(container)).toEqual(['Turnier3/3 *']);
    expect(heading(container)).toBe('Turnier (3/3)');
  });

  it('Abbrechen ändert nichts', async () => {
    const { container } = render(<Harness />);
    openEdit(container);
    fireEvent.input(field(), { target: { value: 'Turnier' } });
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(sheet()).toBeNull());
    expect(chipText(container)).toEqual(['Deck 13/3 *']);
    expect(latest.decks).toEqual([]);
  });

  it('kopieren: die Kopie hat dieselben Kreisel und ist aktiv', async () => {
    const { container } = render(<Harness />);
    openEdit(container);
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Deck kopieren' }));
    await waitFor(() => expect(sheet()).toBeNull());
    expect(chipText(container)).toEqual(['Deck 13/3', 'Deck 23/3 *']);
    expect(rows(container)).toHaveLength(3);
  });

  it('löschen fragt nach; die Kreisel bleiben bei den Kombos', async () => {
    const { container } = render(<Harness />);
    fireEvent.click(addBtn(container));
    openEdit(container);
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Deck löschen' }));
    const confirm = await waitFor(() => {
      const c = document.querySelector<HTMLElement>('.confirm-sheet');
      expect(c).not.toBeNull();
      return c!;
    });
    expect(confirm.textContent).toContain('Deck löschen?');
    expect(confirm.textContent).toContain('Deck 2');
    expect(confirm.textContent).toContain('Die Kreisel bleiben bei deinen Kombos gespeichert.');
    // noch ist nichts gelöscht
    expect(chips(container)).toHaveLength(2);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(document.querySelector('.confirm-sheet')).toBeNull());
    expect(chipText(container)).toEqual(['Deck 13/3 *']);
    expect(latest.combos).toHaveLength(3);
    expect(latest.deck).toEqual(['a', 'b', 'c']);
  });

  it('das letzte Deck lässt sich nicht löschen', () => {
    const { container } = render(<Harness />);
    openEdit(container);
    expect((within(sheet()!).getByRole('button', { name: 'Deck löschen' }) as HTMLButtonElement).disabled).toBe(true);
    expect(sheet()!.textContent).toContain('Das letzte Deck lässt sich nicht löschen.');
  });
});
