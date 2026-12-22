import { TYPE_HINT, type Resolved } from './analysis';
import { bitText } from './lexicon';
import { heightLabel, teethLabel } from './ratchetFilter';
import { bladeTraits, ratchetTraits } from './traits';
import type { Database, Ratchet } from './types';

export interface PartInfo {
  kind: 'blade' | 'ratchet' | 'bit';
  text: string;
}

/** Ratchet in einem Satz: Zacken und Höhe aus den Daten, dazu was das bedeutet (dieselben Aussagen wie im Steckbrief). */
function ratchetLine(db: Database, ratchet: Ratchet): string {
  const height = ratchet.heightMm != null ? heightLabel(ratchet.heightMm) : null;
  // Sonderformen haben keine Zackenzahl – „Sonderform“ steht dann schon im Hinweis aus den Daten
  const facts = [ratchet.contacts == null ? null : teethLabel(ratchet.contacts), height].filter(Boolean).join(', ');
  return [facts ? `${facts}.` : '', ...ratchetTraits(db, ratchet, null).map((t) => t.text)].filter(Boolean).join(' ');
}

/**
 * Ein kurzer Infotext je Teil einer Kombo – für Fenster, über denen der Steckbrief nicht liegen kann (Deck-Eintrag).
 * Nur vorhandene Aussagen: bei der Blade ihre Besonderheit aus den Daten, sonst die Einordnung ihres Typs; beim
 * Ratchet Zacken und Höhe; beim Bit die Erklärung aus dem Lexikon. Turnier-Zahlen stehen im Steckbrief.
 */
export function comboPartInfo(db: Database, { blade, ratchet, bit }: Resolved): PartInfo[] {
  const traits = bladeTraits(db, blade, null);
  const own = traits.find((t) => t.icon === 'gimmick' || t.icon === 'custom');
  const out: PartInfo[] = [{ kind: 'blade', text: own ? own.text : TYPE_HINT[blade.type] }];
  if (ratchet) out.push({ kind: 'ratchet', text: ratchetLine(db, ratchet) });
  else {
    // Ratchet fest in der Blade: derselbe Hinweis wie im Steckbrief der Blade
    const fixed = traits.find((t) => t.icon === 'ratchet');
    if (fixed) out.push({ kind: 'ratchet', text: fixed.text });
  }
  out.push({ kind: 'bit', text: bitText(bit) });
  return out;
}
