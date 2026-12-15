// Nachfrage beim Öffnen: Die App fragt von selbst, ob gesichert werden soll – sobald sich seit der letzten Sicherung
// etwas angesammelt hat, höchstens einmal am Tag und nie über einem offenen Fenster (lib/backup.ts: shouldAsk).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/preact';
import { ASK_DELAY_MS, BackupPrompt } from '../src/components/BackupNotice';
import { ASK_AGAIN_HOURS, BACKUP_ASK_KEY, REMIND_CHANGES, REMIND_DAYS, backupStatus, loadAskedAt, loadBackupMark, markAsked, markBackedUp, resetBackupMemoryForTests, shouldAsk } from '../src/lib/backup';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';

vi.mock('../src/lib/download', () => ({ saveBlob: vi.fn(async () => {}) }));
import { saveBlob } from '../src/lib/download';

const state = (patch: Partial<UserState> = {}): UserState => ({ ...EMPTY_STATE, ...patch });
const HOUR = 3600000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-15T12:00:00Z');
/** drei Produkte = genug Änderungen für eine Nachfrage */
const three = state({ owned: { 'BX-01': 1, 'BX-02': 1, 'BX-03': 1 } });

const sheet = () => document.querySelector<HTMLElement>('.confirm-sheet');
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.confirm-sheet button')].find((b) => b.textContent?.includes(name))!;
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const visible = (v: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  localStorage.clear();
  resetBackupMemoryForTests();
  vi.useFakeTimers({ now: NOW });
  vi.mocked(saveBlob).mockClear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.documentElement.classList.remove('modal-open');
  // Ohne Animation schließen die Fenster sofort (lib/useModal.ts)
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.classList.remove('modal-open');
});
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe('Wann die App von selbst fragt (shouldAsk)', () => {
  const never = (n: number) => ({ kind: 'never' as const, changes: n });
  const changed = (n: number, ageMs: number) => ({ kind: 'changed' as const, at: new Date(NOW - ageMs).toISOString(), changes: n });

  it('nichts zu sichern oder alles gesichert: nie', () => {
    expect(shouldAsk({ kind: 'empty' }, null, NOW)).toBe(false);
    expect(shouldAsk({ kind: 'saved', at: new Date(NOW - 30 * DAY).toISOString() }, null, NOW)).toBe(false);
  });

  it('noch nie gesichert: erst, wenn sich etwas angesammelt hat', () => {
    expect(shouldAsk(never(REMIND_CHANGES - 1), null, NOW)).toBe(false);
    expect(shouldAsk(never(REMIND_CHANGES), null, NOW)).toBe(true);
  });

  it('seit der Sicherung geändert: ab drei Änderungen oder nach einer Woche', () => {
    expect(shouldAsk(changed(1, DAY), null, NOW)).toBe(false);
    expect(shouldAsk(changed(REMIND_CHANGES, HOUR), null, NOW)).toBe(true);
    expect(shouldAsk(changed(1, REMIND_DAYS * DAY), null, NOW)).toBe(true);
  });

  it('nach einer Nachfrage ist einen Tag Ruhe', () => {
    const s = changed(5, DAY);
    expect(shouldAsk(s, NOW - HOUR, NOW)).toBe(false);
    expect(shouldAsk(s, NOW - (ASK_AGAIN_HOURS * HOUR - 1), NOW)).toBe(false);
    expect(shouldAsk(s, NOW - ASK_AGAIN_HOURS * HOUR, NOW)).toBe(true);
    // Uhr zurückgestellt: ein Zeitpunkt in der Zukunft sperrt nicht für immer
    expect(shouldAsk(s, NOW + 5 * DAY, NOW)).toBe(true);
  });

  it('merkt sich die letzte Nachfrage; kaputter Eintrag zählt als „noch nie gefragt“', () => {
    expect(loadAskedAt()).toBeNull();
    markAsked(new Date(NOW));
    expect(loadAskedAt()).toBe(NOW);
    localStorage.setItem(BACKUP_ASK_KEY, 'kaputt');
    expect(loadAskedAt()).toBeNull();
  });
});

describe('Nachfrage beim Öffnen der App', () => {
  it('erscheint kurz nach dem Öffnen, nennt den Stand und merkt sich, dass gefragt wurde', async () => {
    markBackedUp(state(), new Date(NOW - 2 * DAY));
    render(<BackupPrompt state={three} />);
    expect(sheet()).toBeNull();
    await wait(ASK_DELAY_MS);
    expect(sheet()!.querySelector('.confirm-title')!.textContent).toBe('Daten sichern?');
    expect(sheet()!.textContent).toContain('3 Änderungen seit der letzten Sicherung');
    expect(sheet()!.textContent).toContain('Die App fragt höchstens einmal am Tag.');
    expect(loadAskedAt()).toBe(NOW + ASK_DELAY_MS);
  });

  it('noch nie gesichert: sagt das', async () => {
    render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    expect(sheet()!.textContent).toContain('Noch keine Sicherung');
  });

  it('„Jetzt sichern“ schreibt die Datei und merkt sich den Stand als gesichert', async () => {
    render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    fireEvent.click(button('Jetzt sichern'));
    await wait(0);
    expect(saveBlob).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveBlob).mock.calls[0]![1]).toBe('beyblade-sammlung-2026-12-15.json');
    expect(backupStatus(three, loadBackupMark()).kind).toBe('saved');
    expect(sheet()).toBeNull();
  });

  it('Teilen-Menü abgebrochen: nichts gilt als gesichert', async () => {
    const nav = navigator as unknown as Record<string, unknown>;
    nav.canShare = () => true;
    nav.share = vi.fn(async () => {
      throw Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
    });
    try {
      render(<BackupPrompt state={three} />);
      await wait(ASK_DELAY_MS);
      fireEvent.click(button('Jetzt sichern'));
      await wait(0);
      expect(nav.share).toHaveBeenCalledTimes(1);
      expect(saveBlob).not.toHaveBeenCalled();
      expect(loadBackupMark()).toBeNull();
    } finally {
      delete nav.share;
      delete nav.canShare;
    }
  });

  it('„Später“ sichert nichts – gefragt wird erst am nächsten Tag wieder, beim Zurückkommen in die App', async () => {
    render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    fireEvent.click(button('Später'));
    await wait(0);
    expect(sheet()).toBeNull();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(loadBackupMark()).toBeNull();

    await wait(2 * HOUR);
    act(() => visible('hidden'));
    act(() => visible('visible'));
    expect(sheet()).toBeNull();

    await wait(ASK_AGAIN_HOURS * HOUR);
    act(() => visible('hidden'));
    expect(sheet()).toBeNull();
    act(() => visible('visible'));
    expect(sheet()).not.toBeNull();
  });

  it('fragt nicht ohne Anlass und nicht über einem offenen Fenster', async () => {
    markBackedUp(three, new Date(NOW - 30 * DAY));
    const view = render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    expect(sheet()).toBeNull();
    expect(loadAskedAt()).toBeNull();
    view.unmount();

    localStorage.clear();
    document.documentElement.classList.add('modal-open');
    render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    expect(sheet()).toBeNull();
    expect(loadAskedAt()).toBeNull();
    // Fenster zu: beim nächsten Zurückkommen wird gefragt
    document.documentElement.classList.remove('modal-open');
    act(() => visible('visible'));
    expect(sheet()).not.toBeNull();
  });

  it('nimmt beim Sichern den neuesten Stand, nicht den vom Öffnen', async () => {
    const view = render(<BackupPrompt state={three} />);
    await wait(ASK_DELAY_MS);
    const four = state({ owned: { ...three.owned, 'BX-04': 1 } });
    view.rerender(<BackupPrompt state={four} />);
    expect(sheet()!.textContent).toContain('Noch keine Sicherung');
    fireEvent.click(button('Jetzt sichern'));
    await wait(0);
    expect(backupStatus(four, loadBackupMark()).kind).toBe('saved');
  });
});
