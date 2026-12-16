// Mehrere Decks (lib/decks.ts): Das aktive Deck steht weiter in `deck`, die übrigen in `decks`. Umschalten, anlegen,
// kopieren, benennen und löschen dürfen kein Deck verlieren – und wer nur ein Deck hat, merkt von alledem nichts.
import { describe, expect, it } from 'vitest';
import { DEFAULT_DECK_ID, MAX_DECKS, activeDeckId, addDeck, deckName, deckSlots, duplicateDeck, removeDeck, renameDeck, restoreInDecks, switchDeck, syncDecks } from '../src/lib/decks';
import { backupStatus, markBackedUp } from '../src/lib/backup';
import { EMPTY_STATE, exportState, importState, sanitize, type UserState } from '../src/lib/storage';
import { decodeState, encodeState, mergeState } from '../src/lib/transfer';

const combo = (id: string) => ({ id, bladeId: 'DranSword', ratchetId: '3-60', bitId: 'F' });
const combos = ['a', 'b', 'c', 'd', 'e', 'f'].map(combo);
const state = (patch: Partial<UserState> = {}): UserState => ({ ...EMPTY_STATE, combos, ...patch });
/** Stand wie in der App: Liste nach jeder Änderung nachgezogen */
const two = () => syncDecks(addDeck(state({ deck: ['a', 'b', 'c'] }), 'zwei'));

describe('nur ein Deck (wie bisher)', () => {
  it('zählt als „Deck 1“, ohne dass etwas gespeichert wird', () => {
    const s = state({ deck: ['a', 'b'] });
    expect(s.decks).toEqual([]);
    expect(deckSlots(s)).toEqual([{ id: DEFAULT_DECK_ID, name: '', deck: ['a', 'b'] }]);
    expect(activeDeckId(s)).toBe(DEFAULT_DECK_ID);
    expect(deckName(deckSlots(s)[0]!, 0)).toBe('Deck 1');
    expect(syncDecks(s)).toBe(s);
  });

  it('alte Sicherung ohne Deck-Liste lädt unverändert', () => {
    const s = sanitize({ combos, deck: ['a', 'b', 'c'] });
    expect(s.deck).toEqual(['a', 'b', 'c']);
    expect(s.decks).toEqual([]);
    expect(s.deckId).toBeNull();
  });
});

describe('Decks anlegen und umschalten', () => {
  it('neues Deck ist leer und aktiv; das bisherige bleibt als „Deck 1“ erhalten', () => {
    const s = two();
    expect(s.deck).toEqual([]);
    expect(s.deckId).toBe('zwei');
    expect(deckSlots(s)).toEqual([
      { id: DEFAULT_DECK_ID, name: '', deck: ['a', 'b', 'c'] },
      { id: 'zwei', name: '', deck: [] },
    ]);
    expect(deckSlots(s).map(deckName)).toEqual(['Deck 1', 'Deck 2']);
  });

  it('umschalten tauscht den Inhalt von `deck` – Änderungen am aktiven Deck bleiben in seinem Platz', () => {
    // im zweiten Deck drei Kreisel wählen (so schreibt der Rest der App: direkt nach `deck`)
    let s = syncDecks({ ...two(), deck: ['d', 'e', 'f'] });
    s = syncDecks(switchDeck(s, DEFAULT_DECK_ID));
    expect(s.deck).toEqual(['a', 'b', 'c']);
    expect(s.deckId).toBe(DEFAULT_DECK_ID);
    s = syncDecks(switchDeck(s, 'zwei'));
    expect(s.deck).toEqual(['d', 'e', 'f']);
    expect(deckSlots(s).map((d) => d.deck)).toEqual([['a', 'b', 'c'], ['d', 'e', 'f']]);
  });

  it('auch ohne Nachziehen geht nichts verloren (Änderung und Umschalten direkt hintereinander)', () => {
    const s = switchDeck({ ...two(), deck: ['d', 'e'] }, DEFAULT_DECK_ID);
    expect(s.deck).toEqual(['a', 'b', 'c']);
    expect(s.decks.find((d) => d.id === 'zwei')!.deck).toEqual(['d', 'e']);
  });

  it('unbekanntes oder schon aktives Deck: nichts ändert sich', () => {
    const s = two();
    expect(switchDeck(s, 'gibtsnicht')).toBe(s);
    expect(switchDeck(s, 'zwei')).toBe(s);
  });

  it('höchstens MAX_DECKS Decks, jede Kennung nur einmal', () => {
    let s = state();
    for (let i = 2; i <= MAX_DECKS + 3; i++) s = addDeck(s, `d${i}`);
    expect(deckSlots(s)).toHaveLength(MAX_DECKS);
    const full = s;
    expect(addDeck(full, 'noch-eins')).toBe(full);
    expect(addDeck(two(), 'zwei')).toEqual(two());
  });
});

describe('Deck kopieren, benennen, löschen', () => {
  it('Kopie steht direkt dahinter, hat dieselben Kreisel und ist aktiv', () => {
    const s = duplicateDeck(state({ deck: ['a', 'b', 'c'] }), DEFAULT_DECK_ID, 'kopie');
    expect(deckSlots(s).map((d) => [d.id, d.deck])).toEqual([[DEFAULT_DECK_ID, ['a', 'b', 'c']], ['kopie', ['a', 'b', 'c']]]);
    expect(s.deckId).toBe('kopie');
    // Die Kopie ist eigenständig: Ändern lässt das Original in Ruhe
    const changed = syncDecks({ ...s, deck: ['a', 'b'] });
    expect(deckSlots(changed)[0]!.deck).toEqual(['a', 'b', 'c']);
  });

  it('Name wird gekürzt und getrimmt; leer heißt wieder „Deck n“', () => {
    let s = renameDeck(two(), 'zwei', '  Turnier  ');
    expect(deckSlots(s).map(deckName)).toEqual(['Deck 1', 'Turnier']);
    s = renameDeck(s, 'zwei', 'x'.repeat(60));
    expect(deckSlots(s)[1]!.name).toHaveLength(24);
    s = renameDeck(s, 'zwei', '   ');
    expect(deckSlots(s).map(deckName)).toEqual(['Deck 1', 'Deck 2']);
    // Auch das eine Deck lässt sich benennen – dann gibt es die Liste
    expect(deckSlots(renameDeck(state({ deck: ['a'] }), DEFAULT_DECK_ID, 'Test'))).toEqual([{ id: DEFAULT_DECK_ID, name: 'Test', deck: ['a'] }]);
  });

  it('aktives Deck gelöscht: das davor wird aktiv, die Kombos bleiben', () => {
    const s = removeDeck(syncDecks({ ...two(), deck: ['d'] }), 'zwei');
    expect(deckSlots(s)).toEqual([{ id: DEFAULT_DECK_ID, name: '', deck: ['a', 'b', 'c'] }]);
    expect(s.deck).toEqual(['a', 'b', 'c']);
    expect(s.combos).toHaveLength(6);
  });

  it('anderes Deck gelöscht: das aktive bleibt; erstes gelöscht: das nächste wird aktiv', () => {
    const other = removeDeck(two(), DEFAULT_DECK_ID);
    expect(other.deckId).toBe('zwei');
    expect(other.deck).toEqual([]);
    const first = removeDeck(switchDeck(two(), DEFAULT_DECK_ID), DEFAULT_DECK_ID);
    expect(first.deckId).toBe('zwei');
  });

  it('das letzte Deck bleibt', () => {
    const s = state({ deck: ['a'] });
    expect(removeDeck(s, DEFAULT_DECK_ID)).toBe(s);
  });
});

describe('gelöschte Kombos', () => {
  it('verschwinden aus allen Decks; „Rückgängig“ legt sie an ihre alte Stelle zurück', () => {
    let s = syncDecks({ ...two(), deck: ['a', 'd', 'e'] }); // Deck 1: a b c · Deck 2: a d e
    const before = deckSlots(s);
    s = syncDecks({ ...s, combos: s.combos.filter((c) => c.id !== 'a'), deck: s.deck.filter((d) => d !== 'a') });
    expect(deckSlots(s).map((d) => d.deck)).toEqual([['b', 'c'], ['d', 'e']]);
    s = syncDecks(restoreInDecks({ ...s, combos: [combo('a'), ...s.combos], deck: ['a', ...s.deck] }, 'a', before));
    expect(deckSlots(s).map((d) => d.deck)).toEqual([['a', 'b', 'c'], ['a', 'd', 'e']]);
  });
});

describe('Laden, Sichern, Übertragen', () => {
  it('kaputte Liste: ungültige Decks fallen weg, doppelte Kennungen und fremde Kombos auch', () => {
    const s = sanitize({ combos, deck: ['a'], deckId: 'weg', decks: [{ id: 'x', name: 7, deck: ['a', 'zz', 'a', 'b', 'c', 'd'] }, null, { id: 'x', name: 'doppelt', deck: [] }, { name: 'ohne id' }, { id: 'y', name: ' Test ', deck: 'kaputt' }] });
    // aktive Kennung unbekannt → das erste Deck ist aktiv und trägt den Inhalt von `deck`
    expect(s.deckId).toBe('x');
    expect(s.decks).toEqual([{ id: 'x', name: '', deck: ['a'] }, { id: 'y', name: 'Test', deck: [] }]);
  });

  it('Export und Import erhalten alle Decks und das aktive', () => {
    const s = syncDecks(renameDeck({ ...two(), deck: ['d', 'e', 'f'] }, 'zwei', 'Test'));
    const back = importState(exportState(s));
    expect(deckSlots(back)).toEqual(deckSlots(s));
    expect(back.deckId).toBe('zwei');
    expect(back.deck).toEqual(['d', 'e', 'f']);
  });

  it('Übertragung per Code: Decks kommen mit; wer schon ein Deck hat, behält seine', async () => {
    const s = syncDecks({ ...two(), deck: ['d', 'e', 'f'] });
    const incoming = await decodeState(await encodeState(s));
    expect(deckSlots(incoming)).toEqual(deckSlots(s));
    const fresh = mergeState({ ...EMPTY_STATE }, incoming);
    expect(deckSlots(fresh).map((d) => d.deck)).toEqual([['a', 'b', 'c'], ['d', 'e', 'f']]);
    expect(fresh.deck).toEqual(['d', 'e', 'f']);
    const mine = state({ combos: [combo('z')], deck: ['z'] });
    const kept = mergeState(mine, incoming);
    expect(kept.deck).toEqual(['z']);
    expect(kept.decks).toEqual([]);
  });

  it('Sicherung zählt jedes geänderte Deck einmal – Umschalten allein zählt nicht', () => {
    const base = state({ deck: ['a', 'b', 'c'] });
    const mark = markBackedUp(base);
    // erstes Anlegen der Liste: ein neues Deck = 1 Änderung, das alte Deck zählt nicht doppelt
    const added = syncDecks(addDeck(base, 'zwei'));
    expect(backupStatus(added, mark)).toMatchObject({ kind: 'changed', changes: 1 });
    const filled = syncDecks({ ...added, deck: ['d', 'e'] });
    expect(backupStatus(filled, mark)).toMatchObject({ kind: 'changed', changes: 1 });
    const mark2 = markBackedUp(filled);
    expect(backupStatus(syncDecks(switchDeck(filled, DEFAULT_DECK_ID)), mark2).kind).toBe('saved');
    expect(backupStatus(syncDecks(renameDeck(filled, 'zwei', 'Test')), mark2)).toMatchObject({ kind: 'changed', changes: 1 });
    // nur ein Deck, wie bisher: eine Änderung am Deck = 1
    expect(backupStatus({ ...base, deck: ['a'] }, mark)).toMatchObject({ kind: 'changed', changes: 1 });
  });
});
