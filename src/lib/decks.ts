/**
 * Mehrere Decks: z. B. ein Turnier-Deck und ein Test-Deck, jedes mit bis zu 3 Kreiseln.
 *
 * Das aktive Deck steht weiter in `state.deck` – alles, was mit „dem Deck“ arbeitet (Battle-Analyse, Live-Match,
 * Optimierer, Kombo-Planer), liest und schreibt wie bisher dort. Die übrigen Decks liegen in `state.decks`; welches
 * gerade aktiv ist, sagt `state.deckId`. Der Platz des aktiven Decks in `state.decks` wird beim Speichern nachgezogen
 * (syncDecks) – wer die Decks liest, nimmt deshalb immer `deckSlots(state)`.
 *
 * Wer nie ein zweites Deck anlegt, hat `decks: []`: Das eine Deck aus `state.deck` zählt dann als „Deck 1“.
 */
import { tr } from './i18n';
import type { UserState } from './storage';

export interface DeckSlot {
  id: string;
  /** eigener Name; leer = „Deck 1“, „Deck 2“ … nach der Position */
  name: string;
  /** IDs aus combos, max. 3 */
  deck: string[];
}

/** So viele Decks lassen sich anlegen */
export const MAX_DECKS = 8;
export const DECK_NAME_MAX = 24;
/** Kennung des einen Decks, solange es kein zweites gibt */
export const DEFAULT_DECK_ID = 'deck-1';

type DeckState = Pick<UserState, 'combos' | 'deck' | 'decks' | 'deckId'>;

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Robust gegen kaputte Daten: nur gültige Decks, jede Kennung einmal, nur vorhandene Kombos, höchstens 3 je Deck. */
export function sanitizeDecks(rawDecks: unknown, rawDeckId: unknown, comboIds: Set<string>, active: string[]): { decks: DeckSlot[]; deckId: string | null } {
  const seen = new Set<string>();
  const decks: DeckSlot[] = [];
  for (const d of Array.isArray(rawDecks) ? rawDecks : []) {
    const x = d as Partial<DeckSlot> | null;
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || seen.has(x.id) || decks.length >= MAX_DECKS) continue;
    seen.add(x.id);
    decks.push({
      id: x.id,
      name: typeof x.name === 'string' ? x.name.trim().slice(0, DECK_NAME_MAX) : '',
      deck: Array.isArray(x.deck) ? [...new Set(x.deck.filter((id): id is string => typeof id === 'string' && comboIds.has(id)))].slice(0, 3) : [],
    });
  }
  if (!decks.length) return { decks: [], deckId: null };
  const deckId = typeof rawDeckId === 'string' && seen.has(rawDeckId) ? rawDeckId : decks[0]!.id;
  // Das aktive Deck steht in `deck` – sein Platz in der Liste folgt dem
  return { decks: decks.map((d) => (d.id === deckId ? { ...d, deck: active } : d)), deckId };
}

/** Kennung des aktiven Decks */
export function activeDeckId(state: DeckState): string {
  if (!state.decks.length) return DEFAULT_DECK_ID;
  return state.deckId && state.decks.some((d) => d.id === state.deckId) ? state.deckId : state.decks[0]!.id;
}

/** Alle Decks in ihrer Reihenfolge – das aktive mit dem aktuellen Inhalt aus `state.deck`, ohne gelöschte Kombos. */
export function deckSlots(state: DeckState): DeckSlot[] {
  if (!state.decks.length) return [{ id: DEFAULT_DECK_ID, name: '', deck: state.deck }];
  const active = activeDeckId(state);
  const known = new Set(state.combos.map((c) => c.id));
  return state.decks.map((d) => (d.id === active ? { ...d, deck: state.deck } : d.deck.every((id) => known.has(id)) ? d : { ...d, deck: d.deck.filter((id) => known.has(id)) }));
}

/** Anzeigename: der eigene Name, sonst „Deck 1“, „Deck 2“ … */
export const deckName = (slot: DeckSlot, index: number): string => slot.name || tr('Deck {0}', index + 1);

/**
 * Zieht die Liste nach, nachdem irgendwo `deck` oder `combos` geändert wurde (zentral in App.tsx nach jeder Änderung).
 * Gibt denselben Stand zurück, wenn nichts nachzuziehen ist.
 */
export function syncDecks<S extends DeckState>(state: S): S {
  if (!state.decks.length) return state.deckId === null ? state : { ...state, deckId: null };
  const slots = deckSlots(state);
  const deckId = activeDeckId(state);
  const unchanged = deckId === state.deckId && slots.every((d, i) => d === state.decks[i] || sameIds(d.deck, state.decks[i]!.deck));
  return unchanged ? state : { ...state, decks: slots, deckId };
}

/** Liste und aktives Deck ausgeschrieben – Ausgangspunkt jeder Änderung an den Decks */
const filled = <S extends DeckState>(state: S): S => ({ ...state, decks: deckSlots(state), deckId: activeDeckId(state) });

/** Anderes Deck aktiv machen: Das bisherige bleibt mit seinem Inhalt in der Liste. */
export function switchDeck<S extends DeckState>(state: S, id: string): S {
  const s = filled(state);
  const target = s.decks.find((d) => d.id === id);
  if (!target || id === s.deckId) return state;
  return { ...s, deckId: id, deck: target.deck };
}

/** Neues, leeres Deck anlegen und gleich aktiv machen. `id`: neue Kennung (newId()). */
export function addDeck<S extends DeckState>(state: S, id: string, name = ''): S {
  const s = filled(state);
  if (s.decks.length >= MAX_DECKS || s.decks.some((d) => d.id === id)) return state;
  return { ...s, decks: [...s.decks, { id, name: name.trim().slice(0, DECK_NAME_MAX), deck: [] }], deckId: id, deck: [] };
}

/** Deck mit denselben Kreiseln daneben anlegen und aktiv machen – zum Ausprobieren, ohne das Original anzufassen. */
export function duplicateDeck<S extends DeckState>(state: S, sourceId: string, id: string): S {
  const s = filled(state);
  const at = s.decks.findIndex((d) => d.id === sourceId);
  if (at < 0 || s.decks.length >= MAX_DECKS || s.decks.some((d) => d.id === id)) return state;
  const copy: DeckSlot = { id, name: '', deck: [...s.decks[at]!.deck] };
  return { ...s, decks: [...s.decks.slice(0, at + 1), copy, ...s.decks.slice(at + 1)], deckId: id, deck: copy.deck };
}

export function renameDeck<S extends DeckState>(state: S, id: string, name: string): S {
  const s = filled(state);
  const next = name.trim().slice(0, DECK_NAME_MAX);
  if (!s.decks.some((d) => d.id === id && d.name !== next)) return state;
  return { ...s, decks: s.decks.map((d) => (d.id === id ? { ...d, name: next } : d)) };
}

/**
 * Deck entfernen – die Kreisel bleiben als Kombos gespeichert. Das letzte Deck lässt sich nicht entfernen.
 * War es aktiv, wird das Deck davor aktiv (sonst das nächste).
 */
export function removeDeck<S extends DeckState>(state: S, id: string): S {
  const s = filled(state);
  const at = s.decks.findIndex((d) => d.id === id);
  if (at < 0 || s.decks.length <= 1) return state;
  const decks = s.decks.filter((d) => d.id !== id);
  if (s.deckId !== id) return { ...s, decks };
  const next = decks[Math.max(0, at - 1)]!;
  return { ...s, decks, deckId: next.id, deck: next.deck };
}

/**
 * „Rückgängig“ nach dem Löschen einer Kombo: Sie kommt in jedes Deck zurück, in dem sie vorher war – an ihre alte
 * Stelle, sofern dort noch Platz ist. Das aktive Deck stellt der Aufrufer über `deck` wieder her.
 */
export function restoreInDecks<S extends DeckState>(state: S, comboId: string, before: DeckSlot[]): S {
  if (!state.decks.length) return state;
  const decks = state.decks.map((d) => {
    const at = before.find((o) => o.id === d.id)?.deck.indexOf(comboId) ?? -1;
    return at >= 0 && d.deck.length < 3 && !d.deck.includes(comboId) ? { ...d, deck: [...d.deck.slice(0, at), comboId, ...d.deck.slice(at)] } : d;
  });
  return { ...state, decks };
}
