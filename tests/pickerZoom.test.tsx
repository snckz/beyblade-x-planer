// Auswahlfenster (Blade, Ratchet, Bit): Die Lupe auf einer Karte öffnet die Großansicht des Fotos, ohne das Teil zu
// wählen – das Antippen der Karte selbst wählt es weiter aus.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, within } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { AppContext, type AppCtx } from '../src/lib/context';
import { PartField } from '../src/components/PartPicker';
import { displayName } from '../src/lib/names';
import type { Database } from '../src/lib/types';

const db = JSON.parse(readFileSync(join(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const photo = (name: string) => ({ thumb: `https://img.example/${name}.png`, page: 'https://wiki.example', title: name });

// Je Art: das erste Teil mit Foto, das zweite ohne
const [bladeA, bladeB] = db.blades;
const [bitA, bitB] = db.bits;
const [ratchetA, ratchetB] = db.ratchets;

function Shell({ children, openImage }: { children: ComponentChildren; openImage: AppCtx['openImage'] }) {
  return (
    <AppContext.Consumer>
      {(base: AppCtx) => (
        <AppContext.Provider
          value={{
            ...base,
            openImage,
            images: {
              source: 'test',
              blades: { [bladeA!.id]: photo('blade') },
              bits: { [bitA!.id]: photo('bit') },
              ratchets: { [ratchetA!.id]: photo('ratchet') },
            },
          }}
        >
          {children}
        </AppContext.Provider>
      )}
    </AppContext.Consumer>
  );
}

function openPicker(kind: 'blade' | 'bit' | 'ratchet') {
  const onChange = vi.fn();
  const openImage = vi.fn();
  const props = kind === 'blade' ? { blades: [bladeA!, bladeB!] } : kind === 'bit' ? { bits: [bitA!, bitB!] } : { ratchets: [ratchetA!, ratchetB!] };
  const label = kind === 'blade' ? 'Blade' : kind === 'bit' ? 'Bit' : 'Ratchet';
  const view = render(
    <Shell openImage={openImage}>
      <PartField kind={kind} label={label} value="" onChange={onChange} {...props} />
    </Shell>,
  );
  fireEvent.click(view.getByRole('button', { name: new RegExp(`^${label}:`) }));
  const sheet = document.querySelector<HTMLElement>('.picker-sheet')!;
  const page = sheet.querySelector<HTMLElement>('.picker-page.is-current')!;
  return { ui: within(page), page, onChange, openImage };
}

afterEach(cleanup);

describe('Auswahl: Teil in der Großansicht ansehen', () => {
  it('Blade: Lupe öffnet die Großansicht und wählt nichts; die Karte wählt weiter aus', () => {
    const { ui, page, onChange, openImage } = openPicker('blade');
    const zoom = ui.getByRole('button', { name: `${displayName(bladeA!)}: Bild vergrößern` });
    // Nur die Karte mit Foto hat eine Lupe
    expect(page.querySelectorAll('.pick-zoom')).toHaveLength(1);
    expect(ui.queryByRole('button', { name: `${displayName(bladeB!)}: Bild vergrößern` })).toBeNull();

    fireEvent.click(zoom);
    expect(openImage).toHaveBeenCalledWith(bladeA!.id, 'blade');
    expect(onChange).not.toHaveBeenCalled();

    // Die Karte in derselben Zelle wie die Lupe (die Auswahl sortiert die Blades)
    fireEvent.click(zoom.parentElement!.querySelector<HTMLElement>('.tile.pick')!);
    expect(onChange).toHaveBeenCalledWith(bladeA!.id);
    expect(openImage).toHaveBeenCalledTimes(1);
  });

  it('Bit und Ratchet: Lupe öffnet die Großansicht der richtigen Art', () => {
    const bit = openPicker('bit');
    fireEvent.click(bit.ui.getByRole('button', { name: `Bit ${bitA!.id}: Bild vergrößern` }));
    expect(bit.openImage).toHaveBeenCalledWith(bitA!.id, 'bit');
    expect(bit.ui.queryByRole('button', { name: `Bit ${bitB!.id}: Bild vergrößern` })).toBeNull();
    expect(bit.onChange).not.toHaveBeenCalled();
    cleanup();

    const ratchet = openPicker('ratchet');
    fireEvent.click(ratchet.ui.getByRole('button', { name: `Ratchet ${ratchetA!.id}: Bild vergrößern` }));
    expect(ratchet.openImage).toHaveBeenCalledWith(ratchetA!.id, 'ratchet');
    expect(ratchet.ui.queryByRole('button', { name: `Ratchet ${ratchetB!.id}: Bild vergrößern` })).toBeNull();
    expect(ratchet.onChange).not.toHaveBeenCalled();
  });

  it('die Lupe liegt neben der Karte, nicht darin (kein Knopf im Knopf)', () => {
    const { page } = openPicker('blade');
    const zoom = page.querySelector('.pick-zoom')!;
    expect(zoom.closest('.tile.pick')).toBeNull();
    expect(zoom.parentElement?.classList.contains('pick-cell')).toBe(true);
    expect(page.querySelector('.tile.pick .pick-zoom, .tile.pick button')).toBeNull();
  });

  it('Zeichnen nur bei Bedarf hängt an der Zelle (sonst würde :nth-child jede Karte zählen)', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    expect(css).toContain('.picker-page .pick-cell { content-visibility: auto;');
    expect(css).toContain('.picker-page.is-side .pick-cell:nth-child(-n + 12) { content-visibility: visible; }');
    expect(css).not.toMatch(/\.picker-page[^{]*\.tile\.pick[^{]*\{[^}]*content-visibility/);
  });
});
