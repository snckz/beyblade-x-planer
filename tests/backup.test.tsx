import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { Collection } from '../src/components/Collection';
import { BACKUP_KEY, backupStatus, countChanges, loadBackupMark, markBackedUp, saveBackupFile, shouldRemind, REMIND_DAYS } from '../src/lib/backup';
import { EMPTY_STATE, importState, type UserState } from '../src/lib/storage';
import type { Database } from '../src/lib/types';

// Sicherung im Blick: Die Daten liegen nur im Browser-Speicher. Die App merkt sich den zuletzt als Datei gesicherten
// Stand, zeigt, was seitdem ungesichert ist, und erinnert – ein Tipp sichert.

const db = JSON.parse(readFileSync(join(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const state = (patch: Partial<UserState> = {}): UserState => ({ ...EMPTY_STATE, ...patch });
const combo = (id: string, bitId = 'F') => ({ id, name: id, bladeId: 'DranSword', ratchetId: '3-60', bitId });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  const nav = navigator as unknown as Record<string, unknown>;
  delete nav.share;
  delete nav.canShare;
});
// Länger als die Schließ-Animation der Fenster (lib/useModal.ts): Deren Timer darf nicht erst nach Testende laufen.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe('Änderungen zählen', () => {
  it('je Produkt, Kombo, Wunsch, Barcode und Preis eine; Deck und Gegner-Deck als Ganzes', () => {
    const a = state({ owned: { 'BX-01': 1, 'BX-02': 1 }, combos: [combo('a')], wishlist: ['BX-03'] });
    const b = state({
      owned: { 'BX-01': 2, 'BX-04': 1 }, // BX-01 andere Anzahl, BX-02 weg, BX-04 neu → 3
      combos: [combo('a', 'B'), combo('b')], // a bearbeitet, b neu → 2
      deck: ['a', 'b'], // → 1
      wishlist: ['BX-05'], // BX-03 weg, BX-05 neu → 2
      barcodes: { '4904810910381': 'BX-01' }, // → 1
      shopPrices: { 'BX-01': { amount: 300, cur: 'THB' } }, // → 1
      opponent: [combo('x')], // → 1
    });
    expect(countChanges(a, b)).toBe(11);
    expect(countChanges(b, a)).toBe(11);
  });

  it('hinzugefügt und wieder entfernt ergibt keine Änderung', () => {
    const a = state({ owned: { 'BX-01': 1 } });
    expect(countChanges(a, state({ owned: { 'BX-01': 1 } }))).toBe(0);
  });

  it('gelesene Meldungen und Anzeige-Einstellungen zählen nicht', () => {
    const mark = markBackedUp(state({ owned: { 'BX-01': 1 } }));
    expect(backupStatus(state({ owned: { 'BX-01': 1 }, seenNews: ['n1'], prefs: { hasbroNames: true } }), mark).kind).toBe('saved');
  });
});

describe('Stand der Sicherung', () => {
  it('leere App: nichts zu sichern', () => {
    expect(backupStatus(state(), null)).toEqual({ kind: 'empty' });
  });
  it('Daten, aber noch nie gesichert', () => {
    expect(backupStatus(state({ owned: { 'BX-01': 1, 'BX-02': 1 } }), null)).toEqual({ kind: 'never', changes: 2 });
  });
  it('gesichert und unverändert / seitdem geändert', () => {
    const at = new Date('2026-11-30T20:00:00Z');
    const mark = markBackedUp(state({ owned: { 'BX-01': 1 } }), at);
    expect(backupStatus(state({ owned: { 'BX-01': 1 } }), mark)).toEqual({ kind: 'saved', at: at.toISOString() });
    expect(backupStatus(state({ owned: { 'BX-01': 1, 'BX-02': 1 } }), mark)).toEqual({ kind: 'changed', at: at.toISOString(), changes: 1 });
  });
  it('alles gelöscht nach einer Sicherung zählt als Änderung (nicht als „leer“)', () => {
    const mark = markBackedUp(state({ owned: { 'BX-01': 1 } }));
    expect(backupStatus(state(), mark).kind).toBe('changed');
  });

  it('der Merker übersteht das Neuladen und steht nicht in der Sicherungsdatei', () => {
    const s = state({ owned: { 'BX-01': 1 }, combos: [combo('a')] });
    markBackedUp(s, new Date('2026-11-30T20:00:00Z'));
    const loaded = loadBackupMark()!;
    expect(loaded.at).toBe('2026-11-30T20:00:00.000Z');
    expect(backupStatus(s, loaded).kind).toBe('saved');
    expect(Object.keys(JSON.parse(localStorage.getItem(BACKUP_KEY)!) as object).sort()).toEqual(['at', 'snapshot']);
  });

  it('kaputter Merker wird wie „nie gesichert“ behandelt', () => {
    for (const raw of ['{', 'null', '{"at":"kein Datum","snapshot":{}}', '{"at":"2026-11-30T20:00:00Z"}', '[]']) {
      localStorage.setItem(BACKUP_KEY, raw);
      expect(loadBackupMark(), raw).toBeNull();
    }
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: '2026-11-30T20:00:00Z', snapshot: { owned: { 'BX-01': 'x', 'BX-02': 1 } } }));
    expect(loadBackupMark()!.snapshot.owned).toEqual({ 'BX-02': 1 });
  });
});

describe('Erinnern – nicht bei jeder Kleinigkeit', () => {
  const at = '2026-11-30T20:00:00.000Z';
  const now = Date.parse(at);
  it('nie gesichert: immer', () => expect(shouldRemind({ kind: 'never', changes: 1 }, now)).toBe(true));
  it('alles gesichert oder leer: nie', () => {
    expect(shouldRemind({ kind: 'saved', at }, now)).toBe(false);
    expect(shouldRemind({ kind: 'empty' }, now)).toBe(false);
  });
  it('ein, zwei frische Änderungen: noch nicht; ab drei: ja', () => {
    expect(shouldRemind({ kind: 'changed', at, changes: 2 }, now + 3600_000)).toBe(false);
    expect(shouldRemind({ kind: 'changed', at, changes: 3 }, now + 3600_000)).toBe(true);
  });
  it('eine einzelne Änderung, aber die Sicherung ist eine Woche alt: ja', () => {
    expect(shouldRemind({ kind: 'changed', at, changes: 1 }, now + (REMIND_DAYS - 1) * 86400000)).toBe(false);
    expect(shouldRemind({ kind: 'changed', at, changes: 1 }, now + REMIND_DAYS * 86400000)).toBe(true);
  });
});

/** Fängt den Download ab (Klick auf den erzeugten Link) */
function catchDownload() {
  const names: string[] = [];
  URL.createObjectURL = vi.fn(() => 'blob:sicherung');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  return names;
}
/** Teilen-Menü, das Dateien annimmt (iPhone) */
function stubShare(share: (data: { files: File[] }) => Promise<void>, can = true) {
  const fn = vi.fn(share);
  // Am echten navigator ergänzen (ein Ersatzobjekt bricht dessen übrige Eigenschaften, z. B. userAgent)
  Object.defineProperty(navigator, 'share', { value: fn, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: () => can, configurable: true });
  return fn;
}

describe('Sicherungsdatei schreiben', () => {
  const s = state({ owned: { 'BX-01': 1 }, combos: [combo('a')] });
  const day = new Date('2026-11-30T20:00:00Z');

  it('Teilen-Menü nimmt Dateien an: Die Datei geht dorthin und lässt sich wieder einspielen', async () => {
    const names = catchDownload();
    const share = stubShare(async () => {});
    expect(await saveBackupFile(s, day)).toBe('saved');
    const file = share.mock.calls[0]![0].files[0]!;
    expect(file.name).toBe('beyblade-sammlung-2026-11-30.json');
    expect(importState(await file.text())).toEqual(s);
    expect(names).toEqual([]);
  });

  it('Teilen-Menü abgebrochen: nichts gesichert, kein Download hinterher', async () => {
    const names = catchDownload();
    stubShare(() => Promise.reject(Object.assign(new Error('abgebrochen'), { name: 'AbortError' })));
    expect(await saveBackupFile(s, day)).toBe('cancelled');
    expect(names).toEqual([]);
  });

  it('Teilen scheitert aus anderem Grund: Download als Ausweg', async () => {
    const names = catchDownload();
    stubShare(() => Promise.reject(Object.assign(new Error('nicht erlaubt'), { name: 'NotAllowedError' })));
    expect(await saveBackupFile(s, day)).toBe('saved');
    expect(names).toEqual(['beyblade-sammlung-2026-11-30.json']);
  });

  it('Teilen-Menü nimmt keine Dateien an (Desktop): Download wie bisher', async () => {
    const names = catchDownload();
    const share = stubShare(async () => {}, false);
    expect(await saveBackupFile(s, day)).toBe('saved');
    expect(share).not.toHaveBeenCalled();
    expect(names).toEqual(['beyblade-sammlung-2026-11-30.json']);
  });
});

describe('Sammlung: Hinweis, Status und Sichern', () => {
  const codes = db.products.filter((p) => p.kind === 'starter').slice(0, 4).map((p) => p.code);
  function open(owned: Record<string, number>) {
    let current: UserState = state({ owned });
    function Harness() {
      const [s, set] = useState(current);
      current = s;
      return <Collection db={db} state={s} update={(fn) => set((x) => (current = fn(x)))} />;
    }
    const view = render(<Harness />);
    const hint = () => view.container.querySelector<HTMLElement>('.backup-hint');
    const status = () => view.container.querySelector<HTMLElement>('.backup-state');
    return { view, hint, status, state: () => current };
  }

  it('leere Sammlung: kein Hinweis, kein Status – aber die Warnung zum Entfernen der App steht immer da', () => {
    const { view, hint, status } = open({});
    expect(hint()).toBeNull();
    expect(status()).toBeNull();
    expect(view.getByText(/vom Home-Bildschirm entfernst/)).toBeTruthy();
  });

  it('noch nie gesichert: Hinweis oben und Status im Bereich „Sichern“', () => {
    const { hint, status } = open({ [codes[0]!]: 1 });
    expect(hint()!.textContent).toContain('Noch keine Sicherung');
    expect(status()!.textContent).toBe('Noch nie gesichert.');
  });

  it('„Jetzt sichern“ schreibt die Datei; danach ist der Hinweis weg und der Status meldet „Alles gesichert“', async () => {
    const names = catchDownload();
    const { view, hint, status } = open({ [codes[0]!]: 1 });
    fireEvent.click(within(hint()!).getByRole('button', { name: 'Jetzt sichern' }));
    await waitFor(() => expect(hint()).toBeNull());
    expect(names).toHaveLength(1);
    expect(status()!.textContent).toMatch(/^Zuletzt gesichert: .+\. Alles gesichert\.$/);
    expect(view.getByText('Sicherung erstellt. Heb die Datei gut auf.')).toBeTruthy();
    expect(loadBackupMark()!.snapshot.owned).toEqual({ [codes[0]!]: 1 });
  });

  it('Teilen-Menü abgebrochen: Hinweis bleibt, nichts gilt als gesichert', async () => {
    catchDownload();
    stubShare(() => Promise.reject(Object.assign(new Error('abgebrochen'), { name: 'AbortError' })));
    const { view, hint } = open({ [codes[0]!]: 1 });
    fireEvent.click(view.getByRole('button', { name: 'Exportieren' }));
    await waitFor(() => expect(view.getByText('Sicherung abgebrochen – es wurde nichts gespeichert.')).toBeTruthy());
    expect(hint()).not.toBeNull();
    expect(loadBackupMark()).toBeNull();
  });

  it('nach der Sicherung: einzelne Änderung nur im Status, ab drei Änderungen wieder der Hinweis', () => {
    markBackedUp(state({ owned: { [codes[0]!]: 1 } }));
    let s = open({ [codes[0]!]: 1, [codes[1]!]: 1 });
    expect(s.hint()).toBeNull();
    expect(s.status()!.textContent).toMatch(/1 Änderung seitdem\.$/);
    cleanup();
    s = open({ [codes[0]!]: 1, [codes[1]!]: 1, [codes[2]!]: 1, [codes[3]!]: 1 });
    expect(s.hint()!.textContent).toContain('3 Änderungen seit der letzten Sicherung');
    expect(s.status()!.className).toContain('is-open');
  });

  it('eingespielte Datei gilt als gesichert', async () => {
    const { view, hint, status } = open({ [codes[0]!]: 1 });
    const incoming = state({ owned: { [codes[1]!]: 1, [codes[2]!]: 1 } });
    const input = view.container.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File([JSON.stringify({ app: 'beyblade-x-planer', version: 1, ...incoming })], 'sicherung.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    const sheet = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.confirm-sheet');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ersetzen' }));
    await waitFor(() => expect(status()!.textContent).toMatch(/Alles gesichert\.$/));
    expect(hint()).toBeNull();
    expect(loadBackupMark()!.snapshot.owned).toEqual(incoming.owned);
  });
});
