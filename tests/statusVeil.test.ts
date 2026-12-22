// Schleier über der Statusleiste (styles.css, `.app::before` am Handy): Er deckt beim Scrollen den Bereich von Uhr
// und Akku dunkel ab. Derselbe Selektor trägt auf breiten Bildschirmen den Hintergrund-Schein – stand der ohne
// Bildschirm-Grenze im Stylesheet, überschrieb er Lage, Ebene und Fläche des Schleiers, und oben blieb nur ein
// unscharfer Streifen. Dieser Test hält beide auseinander.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Alle Regeln für `.app::before` mit der Bedingung (@media …), in der sie stehen – '' heißt: ohne Bedingung. */
function veilRules(): { media: string; selector: string; body: string }[] {
  const out: { media: string; selector: string; body: string }[] = [];
  const stack: string[] = [];
  let head = '';
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]!;
    if (ch === '{') {
      const name = head.trim();
      if (name.startsWith('@')) stack.push(name);
      else {
        const end = css.indexOf('}', i);
        if (name.split(',').some((s) => s.trim().endsWith('.app::before'))) out.push({ media: stack.join(' '), selector: name, body: css.slice(i + 1, end) });
        i = end;
      }
      head = '';
    } else if (ch === '}') {
      stack.pop();
      head = '';
    } else if (ch === ';') head = '';
    else head += ch;
  }
  return out;
}

describe('Schleier über der Statusleiste', () => {
  const rules = veilRules();
  const phone = rules.filter((r) => r.media.includes('max-width: 859px'));
  const wide = rules.filter((r) => r.media.includes('min-width: 860px'));

  it('jede Regel für .app::before steht in einer Bildschirm-Bedingung – Handy und breit überschreiben sich nicht', () => {
    expect(rules.length).toBeGreaterThan(2);
    expect(rules.filter((r) => !r.media)).toEqual([]);
    expect(phone.length + wide.length).toBe(rules.length);
  });

  it('am Handy: liegt oben über dem Inhalt, deckt und zeichnet nichts unscharf', () => {
    const all = phone.map((r) => r.body).join('\n');
    expect(all).toMatch(/inset:\s*0 0 auto 0/);
    expect(all).toMatch(/z-index:\s*9\b/);
    expect(all).not.toMatch(/backdrop-filter/);
    expect(all).not.toMatch(/mask-image/);
    // die zuletzt gesetzte Fläche ist deckend (kein durchscheinender Text) und läuft unten weich aus
    const last = [...all.matchAll(/background:\s*([^;]+);/g)].pop()![1]!;
    expect(last).toMatch(/^linear-gradient\(180deg, rgb\(\d+, \d+, \d+\) calc\(100% - var\(--s-4\)\), rgba\(\d+, \d+, \d+, 0\)\)$/);
    // sichtbar erst, wenn gescrollt ist
    expect(all).toMatch(/opacity:\s*0\b/);
    expect(phone.some((r) => r.selector.includes('.is-scrolled') && /opacity:\s*1\b/.test(r.body))).toBe(true);
  });

  it('auf breiten Bildschirmen: der Hintergrund-Schein hinter dem Inhalt', () => {
    expect(wide).toHaveLength(1);
    expect(wide[0]!.body).toMatch(/z-index:\s*-1\b/);
    expect(wide[0]!.body).toMatch(/radial-gradient/);
  });
});
