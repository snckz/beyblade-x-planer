// Kaufliste für limitierte Ware (lib/limited.ts) und ihr Platz in Speicher, Sicherung, Übertragung und ID-Umstellung.
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LIMITED_MAX, LIMITED_NAME_MAX, LIMITED_NOTE_MAX, formatLimitedPrice, limitedProducts, openLimited, sanitizeLimited, tapCounter, type LimitedItem } from '../src/lib/limited';
import { isLimitedUnlocked, LIMITED_UNLOCK_KEY, resetLimitedUnlockForTests, setLimitedUnlocked } from '../src/lib/limitedUnlock';
import { EMPTY_STATE, exportState, importState, sanitize, type UserState } from '../src/lib/storage';
import { backupStatus, markBackedUp } from '../src/lib/backup';
import { decodeState, encodeState, mergeState } from '../src/lib/transfer';
import { migrateUserState } from '../src/lib/idRegister';
import { rarityOf } from '../src/lib/rarity';
import type { Database } from '../src/lib/types';

const db = JSON.parse(readFileSync('public/data/db.json', 'utf8')) as Database;

describe('Limitiert-Liste: Daten prüfen', () => {
  it('behält gültige Einträge – Packung aus der App und eigener Eintrag', () => {
    const list: LimitedItem[] = [
      { id: 'a', code: 'UX-00-GVMC' },
      { id: 'b', name: 'Bahamut Blitz schwarz', price: { amount: 890, cur: 'THB' }, note: 'nur am Stand', bought: true },
      { id: 'c', name: 'Ohne Preis' },
    ];
    expect(sanitizeLimited(list)).toEqual(list);
  });

  it('wirft Müll weg, statt die Liste zu verlieren', () => {
    const raw = [null, 5, 'x', {}, { id: '' }, { id: 'ohne-inhalt' }, { id: 'leer', name: '   ' }, { id: 'gut', name: '  Sonder   modell ' }];
    expect(sanitizeLimited(raw)).toEqual([{ id: 'gut', name: 'Sonder modell' }]);
    expect(sanitizeLimited('kaputt')).toEqual([]);
    expect(sanitizeLimited(undefined)).toEqual([]);
  });

  it('doppelte IDs und doppelte Packungen stehen nur einmal drin', () => {
    const raw = [{ id: 'a', code: 'BX-00-SP' }, { id: 'a', name: 'gleiche ID' }, { id: 'b', code: 'BX-00-SP' }, { id: 'c', name: 'bleibt' }];
    expect(sanitizeLimited(raw)).toEqual([{ id: 'a', code: 'BX-00-SP' }, { id: 'c', name: 'bleibt' }]);
  });

  it('eine Packung aus der App trägt keine eigenen Felder', () => {
    expect(sanitizeLimited([{ id: 'a', code: 'BX-00-SP', name: 'egal', note: 'x', bought: true, price: { amount: 5, cur: 'EUR' } }])).toEqual([{ id: 'a', code: 'BX-00-SP' }]);
  });

  it('ungültige Preise fallen weg, der Eintrag bleibt', () => {
    const bad = [{ amount: -1, cur: 'EUR' }, { amount: 0, cur: 'THB' }, { amount: Infinity, cur: 'EUR' }, { amount: 5, cur: 'USD' }, { amount: '5', cur: 'EUR' }, 'x'];
    for (const price of bad) expect(sanitizeLimited([{ id: 'a', name: 'N', price }])).toEqual([{ id: 'a', name: 'N' }]);
  });

  it('kürzt zu lange Texte und begrenzt die Länge der Liste', () => {
    const [item] = sanitizeLimited([{ id: 'a', name: 'n'.repeat(500), note: 'x'.repeat(500) }]);
    expect(item!.name).toHaveLength(LIMITED_NAME_MAX);
    expect(item!.note).toHaveLength(LIMITED_NOTE_MAX);
    const many = Array.from({ length: LIMITED_MAX + 50 }, (_, i) => ({ id: `i${i}`, name: `Nr ${i}` }));
    expect(sanitizeLimited(many)).toHaveLength(LIMITED_MAX);
  });

  it('offen ist alles außer abgehakten Einträgen', () => {
    expect(openLimited([{ id: 'a', code: 'X' }, { id: 'b', name: 'B', bought: true }, { id: 'c', name: 'C' }])).toBe(2);
  });

  it('Preise in der jeweiligen Schreibweise', () => {
    expect(formatLimitedPrice({ amount: 890, cur: 'THB' })).toBe('890 ฿');
    expect(formatLimitedPrice({ amount: 1290, cur: 'THB' })).toBe('1.290 ฿');
    expect(formatLimitedPrice({ amount: 24.9, cur: 'EUR' })).toBe('24,90 €');
    expect(formatLimitedPrice({ amount: 25, cur: 'EUR' })).toBe('25 €');
    expect(formatLimitedPrice({ amount: 2700, cur: 'JPY' })).toBe('¥2.700');
  });
});

describe('Limitierte Packungen aus der App', () => {
  it('nur limitierte Kreisel-Packungen – keine Stadien, keine losen Teile', () => {
    const list = limitedProducts(db);
    expect(list.length).toBeGreaterThan(0);
    for (const p of list) {
      expect(['limited', 'ultra']).toContain(rarityOf(p));
      expect(p.bladeId).toBeTruthy();
      expect(p.kind).not.toBe('stadium');
    }
    expect(list.map((p) => p.code)).toContain('UX-00-GVMC');
    expect(list.map((p) => p.code)).not.toContain('BX-01');
  });
});

describe('fünfmal tippen', () => {
  it('meldet erst den fünften schnellen Tipp', () => {
    let t = 0;
    const tap = tapCounter(5, 600, () => t);
    const taps = [0, 200, 400, 600, 800].map((at) => ((t = at), tap()));
    expect(taps).toEqual([false, false, false, false, true]);
  });

  it('eine Pause dazwischen beginnt neu', () => {
    let t = 0;
    const tap = tapCounter(5, 600, () => t);
    for (const at of [0, 200, 400, 600]) expect(((t = at), tap())).toBe(false);
    t = 2000; // zu spät: zählt wieder als erster Tipp
    expect(tap()).toBe(false);
    for (const at of [2200, 2400, 2600]) expect(((t = at), tap())).toBe(false);
    t = 2800;
    expect(tap()).toBe(true);
  });

  it('nach dem Auslösen braucht es wieder fünf Tipps', () => {
    let t = 0;
    const tap = tapCounter(5, 600, () => t);
    const fired: number[] = [];
    for (let i = 0; i < 12; i++) {
      t = i * 100;
      if (tap()) fired.push(i + 1);
    }
    expect(fired).toEqual([5, 10]);
  });

  it('einzelne Tipps beim normalen Benutzen lösen nie aus', () => {
    let t = 0;
    const tap = tapCounter(5, 600, () => t);
    for (let i = 0; i < 40; i++) {
      t = i * 5000;
      expect(tap()).toBe(false);
    }
  });
});

describe('Schalter für den versteckten Bereich', () => {
  beforeEach(() => {
    localStorage.clear();
    resetLimitedUnlockForTests();
  });

  it('ist zunächst aus, merkt sich „an“ auf dem Gerät und lässt sich wieder ausschalten', () => {
    expect(isLimitedUnlocked()).toBe(false);
    setLimitedUnlocked(true);
    expect(localStorage.getItem(LIMITED_UNLOCK_KEY)).toBe('1');
    resetLimitedUnlockForTests(); // wie nach einem Neustart der App
    expect(isLimitedUnlocked()).toBe(true);
    setLimitedUnlocked(false);
    expect(localStorage.getItem(LIMITED_UNLOCK_KEY)).toBeNull();
    resetLimitedUnlockForTests();
    expect(isLimitedUnlocked()).toBe(false);
  });

  it('steht nicht in der Sicherung: Eine eingespielte Datei schaltet den Bereich nicht ein', () => {
    setLimitedUnlocked(true);
    const text = exportState({ ...EMPTY_STATE, limited: [{ id: 'a', name: 'X' }] });
    expect(text).not.toContain('limited-on');
    localStorage.clear();
    resetLimitedUnlockForTests();
    expect(importState(text).limited).toEqual([{ id: 'a', name: 'X' }]);
    expect(isLimitedUnlocked()).toBe(false);
  });
});

describe('Limitiert-Liste im gespeicherten Stand', () => {
  const list: LimitedItem[] = [{ id: 'a', code: 'UX-00-GVMC' }, { id: 'b', name: 'Sondermodell', price: { amount: 890, cur: 'THB' }, note: 'Stand am Eingang' }];
  const state: UserState = { ...EMPTY_STATE, limited: list };

  it('alte Stände ohne Liste bekommen eine leere', () => {
    expect(sanitize({ owned: { 'BX-01': 1 } }).limited).toEqual([]);
    expect(EMPTY_STATE.limited).toEqual([]);
  });

  it('Sicherungsdatei: Rundreise', () => {
    expect(importState(exportState(state)).limited).toEqual(list);
  });

  it('zählt als ungesicherte Änderung', () => {
    const mark = markBackedUp(EMPTY_STATE, new Date('2026-12-01T10:00:00Z'));
    expect(backupStatus(EMPTY_STATE, mark).kind).toBe('saved');
    expect(backupStatus(state, mark)).toMatchObject({ kind: 'changed', changes: 2 });
    const edited: UserState = { ...state, limited: [list[0]!, { ...list[1]!, bought: true }] };
    expect(backupStatus(edited, markBackedUp(state))).toMatchObject({ kind: 'changed', changes: 1 });
    expect(backupStatus(state, null)).toMatchObject({ kind: 'never', changes: 2 });
  });

  it('Übertragung auf ein anderes Gerät nimmt die Liste mit', async () => {
    expect((await decodeState(await encodeState(state))).limited).toEqual(list);
  });

  it('Zusammenführen: Fehlendes kommt dazu, dieselbe Packung und derselbe Eintrag nur einmal', () => {
    const local: UserState = { ...EMPTY_STATE, limited: [{ id: 'x', code: 'UX-00-GVMC' }, { id: 'b', name: 'Sondermodell (hier geändert)' }] };
    const merged = mergeState(local, { ...EMPTY_STATE, limited: [...list, { id: 'c', name: 'Neu vom anderen Gerät' }] });
    expect(merged.limited).toEqual([...local.limited, { id: 'c', name: 'Neu vom anderen Gerät' }]);
  });

  it('umbenannte Produktcodes werden umgestellt', () => {
    const tiny = { blades: [], ratchets: [], bits: [], products: [{ code: 'NEU-1' }] } as unknown as Database;
    const register = { aliases: { blades: {}, ratchets: {}, bits: {}, products: { 'ALT-1': 'NEU-1' } }, retired: { blades: {}, ratchets: {}, bits: {}, products: {} }, reassigned: {} };
    const before: UserState = { ...EMPTY_STATE, limited: [{ id: 'a', code: 'ALT-1' }, { id: 'b', name: 'Eigener' }, { id: 'c', code: 'NEU-1' }] };
    const { state: after, changes } = migrateUserState(before, register, tiny);
    expect(changes.length).toBeGreaterThan(0);
    // der alte Code zeigt jetzt auf NEU-1 – und steht damit nur einmal auf der Liste
    expect(after.limited).toEqual([{ id: 'a', code: 'NEU-1' }, { id: 'b', name: 'Eigener' }]);
  });

  it('ohne Umstellung bleibt der Stand derselbe', () => {
    const register = JSON.parse(readFileSync('public/data/aliases.json', 'utf8')) as unknown;
    const { state: after, changes } = migrateUserState(state, register, db);
    expect(changes).toEqual([]);
    expect(after).toBe(state);
  });
});
