// Kauf-Check, Ergebnis: Das Foto des Kreisels lässt sich antippen und öffnet die Großansicht (wie im Lexikon).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ComponentChildren } from 'preact';
import { AppContext, type AppCtx } from '../src/lib/context';
import { PhotoCheck } from '../src/components/PhotoCheck';
import type { Database, ImageIndex } from '../src/lib/types';
import { EMPTY_STATE, type UserState } from '../src/lib/storage';
import { displayName } from '../src/lib/names';

const db = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/db.json'), 'utf8')) as Database;
const CODE = 'F9581';
const product = db.products.find((p) => p.code === CODE)!;
const blade = db.blades.find((b) => b.id === product.bladeId)!;
const photo = { thumb: 'https://static.wikia.nocookie.net/beyblade/images/a/aa/X.png/revision/latest/scale-to-width-down/400?cb=1', page: 'https://wiki.example', title: 'x' };

let state: UserState;
const update = (fn: (s: UserState) => UserState) => (state = fn(state));

function open(images: ImageIndex) {
  const openImage = vi.fn();
  const Shell = ({ children }: { children: ComponentChildren }) => (
    <AppContext.Consumer>{(base: AppCtx) => <AppContext.Provider value={{ ...base, images, openImage }}>{children}</AppContext.Provider>}</AppContext.Consumer>
  );
  render(
    <Shell>
      <PhotoCheck db={db} state={state} update={update} meta={null} onClose={() => {}} initialCode={CODE} />
    </Shell>,
  );
  const page = document.querySelector<HTMLElement>('.live.shop .kc-page:not(.kc-under)')!;
  return { ui: within(page), page, openImage };
}

beforeEach(() => {
  state = { ...EMPTY_STATE };
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
// Länger als die Schließ-Animation (CLOSE_MS = 180 in lib/useModal.ts): Deren Timer darf nicht erst nach Testende laufen.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe('Kauf-Check: Foto vergrößern', () => {
  it('Foto im Ergebnis ist ein Knopf mit dem Namen des Kreisels und öffnet die Großansicht dieses Blades', () => {
    const { ui, page, openImage } = open({ source: 'test', blades: { [blade.id]: photo }, bits: {}, ratchets: {} });
    expect(page.querySelector('.photo-result')).not.toBeNull();
    const zoom = ui.getByRole('button', { name: /: Bild vergrößern$/ });
    // Name so, wie ihn die App anzeigt (bei Hasbro-Packungen der Hasbro-Name)
    expect(zoom.getAttribute('aria-label')).toBe(`${displayName(blade)}: Bild vergrößern`);
    expect(zoom.closest('.shop-top')).not.toBeNull();
    fireEvent.click(zoom);
    expect(openImage).toHaveBeenCalledTimes(1);
    expect(openImage.mock.calls[0]![0]).toBe(blade.id);
    // Das Ergebnis bleibt darunter stehen
    expect(page.querySelector('.photo-result')).not.toBeNull();
  });

  it('ohne Foto: Emblem statt Bild, kein Knopf ohne Funktion', () => {
    const { ui, page } = open({ source: 'test', blades: {}, bits: {}, ratchets: {} });
    expect(ui.queryByRole('button', { name: /Bild vergrößern$/ })).toBeNull();
    expect(page.querySelector('.shop-top .bey-emblem')).not.toBeNull();
  });
});
