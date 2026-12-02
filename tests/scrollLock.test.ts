// Scroll-Sperre (lib/scrollLock.ts): Solange ein Fenster offen ist, scrollt die Seite darunter nicht – und das Dokument
// trägt `modal-open`, damit Dauer-Animationen der Seite darunter ruhen (styles.css).
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lockScroll } from '../src/lib/scrollLock';

const open = () => document.documentElement.classList.contains('modal-open');
const pending: (() => void)[] = [];
const lock = () => {
  const release = lockScroll();
  pending.push(release);
  return release;
};
afterEach(() => pending.splice(0).forEach((release) => release()));

describe('Scroll-Sperre', () => {
  it('sperrt das Scrollen und markiert das Dokument, bis das Fenster schließt', () => {
    expect(open()).toBe(false);
    const release = lock();
    expect(document.body.style.overflow).toBe('hidden');
    expect(open()).toBe(true);
    release();
    expect(document.body.style.overflow).toBe('');
    expect(open()).toBe(false);
  });

  it('verschachtelte Fenster: erst das letzte gibt frei – in beliebiger Reihenfolge', () => {
    const sheet = lock();
    const lightbox = lock();
    sheet();
    expect(open()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    lightbox();
    expect(open()).toBe(false);
  });

  it('doppeltes Freigeben zählt nur einmal', () => {
    const a = lock();
    const b = lock();
    a();
    a();
    expect(open()).toBe(true);
    b();
    expect(open()).toBe(false);
  });

  it('der Karten-Glanz ruht unter einem offenen Fenster und auf Nachbarseiten', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const rule = css.split('\n').find((l) => l.includes('animation-play-state: paused') && l.includes('.bcard::after'));
    expect(rule).toBeTruthy();
    expect(rule).toContain('.modal-open .bcard::after');
    expect(rule).toContain('.tab-page.is-side .bcard::after');
  });
});
