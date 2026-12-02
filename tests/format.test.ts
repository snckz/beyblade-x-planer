// Zahlen und Daten formatieren (lib/i18n.ts): dieselbe Ausgabe wie toLocaleString, aber mit gemerkten Formatierern –
// Listen formatieren je Zeile, und einen Formatierer anzulegen kostet ein Vielfaches des Formatierens.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DATE_LOCALE, NUM_LOCALE, dec, fmtDate, fmtNum } from '../src/lib/i18n';

afterEach(() => vi.restoreAllMocks());

describe('fmtNum', () => {
  it('liefert dasselbe wie toLocaleString', () => {
    const cases: [number, Intl.NumberFormatOptions | undefined][] = [
      [2321, { maximumFractionDigits: 0 }],
      [13.999, { maximumFractionDigits: 0 }],
      [29.5, { minimumFractionDigits: 2, maximumFractionDigits: 2 }],
      [6, { minimumFractionDigits: 1, maximumFractionDigits: 1 }],
      [1234.5678, { maximumFractionDigits: 1 }],
      [1234567, undefined],
      [0, { maximumFractionDigits: 0 }],
      [-4.25, { maximumFractionDigits: 1 }],
    ];
    for (const [n, o] of cases) expect(fmtNum(n, o)).toBe(n.toLocaleString(NUM_LOCALE, o));
  });

  it('deutsche Schreibweise: Tausenderpunkt und Dezimalkomma', () => {
    expect(fmtNum(2321, { maximumFractionDigits: 0 })).toBe('2.321');
    expect(dec(3.5)).toBe('3,5');
    expect(dec(6, 1)).toBe('6,0');
  });

  it('legt je Einstellung nur einen Formatierer an – auch wenn die Optionen jedes Mal neu geschrieben werden', () => {
    const made = vi.spyOn(Intl, 'NumberFormat');
    for (let i = 0; i < 40; i++) fmtNum(i * 7, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    expect(made.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

describe('fmtDate', () => {
  const day = new Date('2026-12-26T12:00:00');

  it('liefert dasselbe wie toLocaleDateString', () => {
    const options: (Intl.DateTimeFormatOptions | undefined)[] = [
      undefined,
      { day: 'numeric', month: 'short', year: 'numeric' },
      { day: 'numeric', month: 'short' },
      { month: 'long', year: 'numeric' },
      { month: 'short' },
      { day: '2-digit', month: '2-digit', year: 'numeric' },
    ];
    for (const o of options) expect(fmtDate(day, o)).toBe(day.toLocaleDateString(DATE_LOCALE, o));
  });

  it('ungültiges Datum: Text statt Fehler (wie toLocaleDateString)', () => {
    const bad = new Date('kein Datum');
    expect(() => fmtDate(bad, { day: 'numeric', month: 'short' })).not.toThrow();
    expect(fmtDate(bad)).toBe(bad.toLocaleDateString(DATE_LOCALE));
  });

  it('legt je Einstellung nur einen Formatierer an', () => {
    const made = vi.spyOn(Intl, 'DateTimeFormat');
    for (let i = 0; i < 40; i++) fmtDate(new Date(2026, 0, 1 + i), { weekday: 'long', day: 'numeric' });
    expect(made.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
