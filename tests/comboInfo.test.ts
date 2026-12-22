// Infotext je Teil einer Kombo (lib/comboInfo.ts) – für den Deck-Eintrag. Eigene kleine Datenbank,
// damit der Test nicht vom täglichen Daten-Update abhängt.
import { describe, expect, it } from 'vitest';
import { resolveCombo } from '../src/lib/analysis';
import { comboPartInfo } from '../src/lib/comboInfo';
import type { Database } from '../src/lib/types';

const db = {
  version: 1,
  updatedAt: '2026-12-22',
  blades: [
    { id: 'Plain', name: 'Plain', line: 'BX', type: 'attack', spin: 'left', verified: true, weightG: 39 },
    { id: 'Noted', name: 'Noted', line: 'UX', type: 'stamina', spin: 'right', verified: true, note: 'Großer Durchmesser mit Metall am Rand.' },
    { id: 'Fixed', name: 'Fixed', line: 'UX', type: 'defense', spin: 'right', verified: true, integratedRatchet: true },
    { id: 'Status', name: 'Status', line: 'BX', type: 'balance', spin: 'right', verified: true, note: 'Neuheit – noch nicht erschienen.' },
  ],
  ratchets: [
    { id: '9-60', contacts: 9, heightMm: 6 },
    { id: '1-50', contacts: 1, heightMm: 5 },
    { id: '4-70', contacts: 4, heightMm: 7 },
    { id: '0-70', contacts: null, heightMm: 7, note: 'Sonderform ohne klassische Zacken.' },
  ],
  bits: [
    { id: 'H', name: 'Hexa', type: 'balance' },
    { id: 'XX', name: 'Unbekannt', type: 'defense' },
  ],
  products: [],
} as unknown as Database;

const info = (bladeId: string, ratchetId: string | undefined, bitId: string) => comboPartInfo(db, resolveCombo(db, { id: 'k', bladeId, ratchetId, bitId })!);

describe('Infotext je Teil', () => {
  it('Blade ohne eigene Notiz: Einordnung ihres Typs; Ratchet mit Zacken, Höhe und Bedeutung; Bit aus dem Lexikon', () => {
    expect(info('Plain', '9-60', 'H')).toEqual([
      { kind: 'blade', text: 'Aggressiv, sucht den Treffer und will Xtreme- oder Burst-Finishes.' },
      { kind: 'ratchet', text: '9 Zacken, 6,0 mm. Sehr guter Burst-Schutz.' },
      { kind: 'bit', text: 'Sechseckige Spitze. Ausgewogen zwischen Stand und Bewegung.' },
    ]);
  });

  it('Blade mit Besonderheit in den Daten: Die steht da – Herkunfts-Notizen zählen nicht', () => {
    expect(info('Noted', '4-70', 'H')[0]).toEqual({ kind: 'blade', text: 'Großer Durchmesser mit Metall am Rand.' });
    expect(info('Status', '4-70', 'H')[0]).toEqual({ kind: 'blade', text: 'Vielseitig, Mischung aus Angriff und Ausdauer.' });
  });

  it('Ratchet: wenige Zacken und niedrig, mittlere Werte, Sonderform ohne Zackenzahl', () => {
    expect(info('Plain', '1-50', 'H')[1]!.text).toBe('1 Zacke, 5,0 mm. Große Trefferfläche, aber höheres Burst-Risiko. Trifft Gegner von unten.');
    expect(info('Plain', '4-70', 'H')[1]!.text).toBe('4 Zacken, 7,0 mm. Ausgewogen zwischen Trefferfläche und Burst-Schutz.');
    expect(info('Plain', '0-70', 'H')[1]!.text).toBe('7,0 mm. Sonderform ohne klassische Zacken.');
  });

  it('Ratchet fest in der Blade: der Hinweis aus dem Steckbrief der Blade', () => {
    const list = info('Fixed', undefined, 'H');
    expect(list.map((p) => p.kind)).toEqual(['blade', 'ratchet', 'bit']);
    expect(list[1]!.text).toBe('Der Ratchet ist fest in der Blade verbaut – du kombinierst nur noch das Bit.');
  });

  it('Bit ohne eigenen Lexikon-Text: seine Typ-Angabe', () => {
    expect(info('Plain', '9-60', 'XX')[2]).toEqual({ kind: 'bit', text: 'Defense-Spitze.' });
  });
});
