// Hauptseiten und Fenster darüber (App.tsx):
// - Öffnet sich ein Fenster über einer Seite (Großansicht, Steckbrief), zeichnet die Seite darunter nicht neu.
// - Ändert sich die Sammlung, zeichnet sie neu – und alles, was die Anzahl zeigt, hat sofort den neuen Stand.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { UserState } from '../src/lib/storage';

// Der Kombo-Planer ist hier ein Zähler: Er merkt, wie oft er gezeichnet wird, und löst die App-Aktionen aus.
let builderRenders = 0;
/** Womit die App den Kombo-Planer zuletzt gezeichnet hat (Vorgaben aus einem Steckbrief) */
let builderProps: Record<string, unknown> = {};
vi.mock('../src/components/ComboBuilder', async () => {
  const { useApp } = await import('../src/lib/context');
  return {
    ComboBuilder: (props: { update: (fn: (s: UserState) => UserState) => void }) => {
      const { update } = props;
      const { openImage, openBlade, openPart } = useApp();
      builderRenders++;
      builderProps = props as unknown as Record<string, unknown>;
      return (
        <div data-testid="builder">
          <button type="button" onClick={() => openImage('DranSword')}>Foto</button>
          <button type="button" onClick={() => openBlade('DranSword')}>Steckbrief</button>
          <button type="button" onClick={() => openPart('ratchet', '3-60')}>Ratchet-Steckbrief</button>
          <button type="button" onClick={() => openPart('bit', 'F')}>Bit-Steckbrief</button>
          <button type="button" onClick={() => update((s) => ({ ...s, owned: { ...s.owned, 'BX-01': (s.owned['BX-01'] ?? 0) + 1 } }))}>Kaufen</button>
        </div>
      );
    },
  };
});

const file = (name: string) => readFileSync(join(process.cwd(), 'public/data', name), 'utf8');

beforeAll(() => {
  // Sprache steht fest, bevor die App geladen wird (sonst fragt sie beim ersten Start danach)
  localStorage.setItem('bxplaner:lang', 'de');
});
beforeEach(() => {
  localStorage.setItem('bxplaner:lang', 'de');
  localStorage.setItem('bxplaner:ios-hint', '1');
  localStorage.setItem('bxplaner:preloaded', String(Date.now()));
  localStorage.removeItem('bxplaner:v1');
  builderRenders = 0;
  window.scrollTo = vi.fn() as never;
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const m = /data\/([\w.-]+\.json)$/.exec(String(url));
      return m ? Promise.resolve(new Response(file(m[1]!), { status: 200 })) : Promise.reject(new TypeError('kein Netz im Test'));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
// Länger als die Schließ-Animation der Fenster und das Vorladen der Seiten: Deren Timer dürfen nicht nach Testende laufen.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 1600)));

async function start(hash: string) {
  window.location.hash = hash;
  const { App } = await import('../src/App');
  const view = render(<App />);
  return view;
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('Hauptseite unter einem Fenster', () => {
  it('Großansicht und Steckbrief öffnen und schließen, ohne die Seite darunter neu zu zeichnen', async () => {
    const view = await start('#builder');
    await view.findByTestId('builder');
    await settled();
    const before = builderRenders;

    fireEvent.click(view.getByRole('button', { name: 'Foto' }));
    await waitFor(() => expect(document.querySelector('.lightbox')).toBeTruthy());
    expect(document.documentElement.classList.contains('modal-open')).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(document.querySelector('.lightbox')).toBeNull());

    fireEvent.click(view.getByRole('button', { name: 'Steckbrief' }));
    await waitFor(() => expect(document.querySelector('.sheet')).toBeTruthy());
    await settled();

    expect(builderRenders).toBe(before);
  });

  it('Steckbrief von Ratchet und Bit: immer nur ein Fenster; „Im Kombo-Planer nutzen“ setzt nur dieses Teil', async () => {
    const view = await start('#builder');
    await view.findByTestId('builder');
    await settled();
    const title = () => document.querySelector('.sheet #sheet-title')?.textContent?.trim();

    fireEvent.click(view.getByRole('button', { name: 'Ratchet-Steckbrief' }));
    await waitFor(() => expect(title()).toBe('3-60'));
    // ein anderer Steckbrief ersetzt den offenen, statt sich darüberzulegen
    fireEvent.click(view.getByRole('button', { name: 'Bit-Steckbrief' }));
    await waitFor(() => expect(title()).toBe('Flat'));
    expect(document.querySelectorAll('.sheet')).toHaveLength(1);
    fireEvent.click(view.getByRole('button', { name: 'Steckbrief' }));
    await waitFor(() => expect(title()).toContain('Sword'));
    expect(document.querySelectorAll('.sheet')).toHaveLength(1);

    fireEvent.click(view.getByRole('button', { name: 'Bit-Steckbrief' }));
    await waitFor(() => expect(title()).toBe('Flat'));
    fireEvent.click(view.getByRole('button', { name: 'Im Kombo-Planer nutzen' }));
    await waitFor(() => expect(document.querySelector('.sheet')).toBeNull());
    await waitFor(() => expect(builderProps).toMatchObject({ presetBitId: 'F', presetKeep: true }));
    expect(builderProps.presetBladeId).toBeUndefined();
    expect(builderProps.presetRatchetId).toBeUndefined();
    expect(typeof builderProps.presetKey).toBe('number');
  });

  it('eine Änderung der Sammlung zeichnet die Seite neu und wird gespeichert', async () => {
    const view = await start('#builder');
    await view.findByTestId('builder');
    await settled();
    const before = builderRenders;
    fireEvent.click(view.getByRole('button', { name: 'Kaufen' }));
    await waitFor(() => expect(builderRenders).toBeGreaterThan(before));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('bxplaner:v1')!).owned).toEqual({ 'BX-01': 1 }));
  });
});

describe('Anzahl im Besitz nach einem „+“', () => {
  it('die Karte zeigt sofort „Hab ich“ – und der Steckbrief ebenso', async () => {
    const view = await start('#parts');
    const card = await waitFor(() => {
      const el = view.container.querySelector<HTMLElement>('.tab-page.is-current .bcard');
      expect(el).toBeTruthy();
      return el!;
    }, { timeout: 5000 });
    const buy = () => card.querySelector<HTMLElement>('.buy-q')!;
    expect(buy().classList.contains('have')).toBe(false);

    fireEvent.click(card.querySelector<HTMLElement>('.stepper button:last-child')!);
    await waitFor(() => expect(buy().classList.contains('have')).toBe(true));
    expect(buy().textContent).toContain('Hab ich');

    fireEvent.click(card.querySelector<HTMLElement>('.bcard-name')!);
    await waitFor(() => expect(document.querySelector('.sheet')).toBeTruthy());
    expect(document.querySelector('.sheet .sb-buy.have')).toBeTruthy();

    // und wieder zurück: ein „−“ nimmt es überall wieder weg
    fireEvent.click(card.querySelector<HTMLElement>('.stepper button:first-child')!);
    await waitFor(() => expect(buy().classList.contains('have')).toBe(false));
    expect(document.querySelector('.sheet .sb-buy.have')).toBeNull();
  });
});
