import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { readFileSync } from 'node:fs';
import type { ComponentChildren } from 'preact';
import { AppContext, type AppCtx } from '../src/lib/context';
import { BeyImage, BladePhoto, BladeStage, CutImg } from '../src/components/BeyImage';
import { BitImage, RatchetImage } from '../src/components/BitImage';
import { Lightbox } from '../src/components/Lightbox';
import { fetchPhoto, largeUrl, samePhoto } from '../src/lib/images';
import type { Database } from '../src/lib/types';

// Wiki-Fotos: Wie werden sie abgerufen, und was zeigt die Großansicht, wenn der Server statt des Fotos ein
// Ersatzbild liefert? (Das Wiki antwortet auf abgelehnte Abrufe mit Status 404 und einem grauen Ersatzbild.)

const WIKI = 'https://static.wikia.nocookie.net/beyblade/images';
const THUMB = `${WIKI}/a/aa/Blade.jpeg/revision/latest/scale-to-width-down/400?cb=1`;
const LARGE = `${WIKI}/a/aa/Blade.jpeg/revision/latest/scale-to-width-down/700?cb=1`;
/** Foto, das im Wiki nur in einer Größe verlinkt ist */
const ONE_SIZE = `${WIKI}/b/bb/Solo.jpeg/revision/latest?cb=2`;
const BIT_SRC = `${WIKI}/c/cc/Bit.png/revision/latest/scale-to-width-down/200?cb=3`;
const RATCHET_SRC = `${WIKI}/d/dd/Ratchet.png/revision/latest/scale-to-width-down/200?cb=4`;

const photo = (thumb: string) => ({ thumb, page: 'https://wiki.example', title: 'x' });
const IMAGES = { source: 'test', blades: { Blade: photo(THUMB), Solo: photo(ONE_SIZE) }, bits: { LF: photo(BIT_SRC) }, ratchets: { '3-60': photo(RATCHET_SRC) } };
const DB = { blades: [{ id: 'Blade', name: 'Test Blade', type: 'attack' }, { id: 'Solo', name: 'Solo Blade', type: 'attack' }], bits: [], ratchets: [] } as unknown as Database;

function Shell({ children }: { children: ComponentChildren }) {
  return <AppContext.Consumer>{(base: AppCtx) => <AppContext.Provider value={{ ...base, images: IMAGES }}>{children}</AppContext.Provider>}</AppContext.Consumer>;
}

/** Bildmaße setzen (jsdom lädt keine Bilder) und „geladen“ melden */
function loaded(img: Element, w: number, h: number) {
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
  fireEvent.load(img);
}

const imageResponse = (status: number, bytes = 3) => new Response(new Uint8Array(bytes), { status, headers: { 'content-type': 'image/jpeg' } });
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const revoke = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  revoke.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  URL.createObjectURL = vi.fn(() => 'blob:gross');
  URL.revokeObjectURL = revoke;
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Abrufart steht fest, bevor der Abruf startet', () => {
  /** Protokolliert für jedes Bild, welche Abrufart beim Setzen von `src` schon am Element stand. */
  function recordSrc() {
    const proto = HTMLImageElement.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'src')!;
    const seen: { src: string; referrer: string | null; cors: string | null }[] = [];
    Object.defineProperty(proto, 'src', {
      configurable: true,
      get: original.get,
      set(this: HTMLImageElement, value: string) {
        seen.push({ src: value, referrer: this.getAttribute('referrerpolicy'), cors: this.getAttribute('crossorigin') });
        original.set!.call(this, value);
      },
    });
    return { seen, restore: () => Object.defineProperty(proto, 'src', original) };
  }

  it('alle Wiki-Fotos: „ohne Referrer“ (und die Lesefreigabe) stehen vor `src` am Bild', () => {
    fetchMock.mockResolvedValue(imageResponse(200));
    const rec = recordSrc();
    try {
      render(
        <Shell>
          <BeyImage bladeId="Blade" type="attack" alt="Blade" />
          <BladeStage blade={{ id: 'Blade', type: 'attack' }} name="Blade" sharp />
          <BladePhoto blade={{ id: 'Blade', type: 'attack' }} alt="Blade" variant="card" />
          <BladePhoto blade={{ id: 'Blade', type: 'attack' }} alt="Blade" variant="hero" sharp />
          <BitImage bit={{ id: 'LF', name: 'Low Flat', type: 'attack' }} size="sm" />
          <BitImage bit={{ id: 'LF', name: 'Low Flat', type: 'attack' }} size="card" />
          <RatchetImage ratchet={{ id: '3-60', contacts: 3, heightMm: 6 }} size="card" />
          <CutImg cut={THUMB} src={THUMB} common={{ alt: '', decoding: 'async', referrerpolicy: 'no-referrer' }} onFail={() => {}} />
          <Lightbox db={DB} id="Blade" onClose={() => {}} />
        </Shell>,
      );
    } finally {
      rec.restore();
    }
    const wiki = rec.seen.filter((s) => s.src.startsWith(WIKI));
    expect(wiki).toHaveLength(9);
    for (const s of wiki) expect(s.referrer, s.src).toBe('no-referrer');
    // Fotos, die freigestellt werden (Karten, Steckbrief), ein schon freigestelltes Wiki-Foto und die Großansicht:
    // Die Lesefreigabe steht ebenfalls vorher da – sonst kann ein Browser erst einen Abruf ohne sie starten.
    expect(wiki.filter((s) => s.cors === 'anonymous')).toHaveLength(6);
  });

  it('die ganze Seite sendet keinen Referrer (index.html)', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toMatch(/<meta name="referrer" content="no-referrer"\s*\/>/);
  });
});

describe('Großansicht: nie ein Ersatzbild statt des Fotos', () => {
  const open = (id = 'Blade') => render(<Shell><Lightbox db={DB} id={id} onClose={() => {}} /></Shell>);
  const small = (c: Element) => c.querySelector('img.lightbox-ph');
  const full = (c: Element) => c.querySelector('img.lightbox-full');

  it('zeigt sofort das kleine Foto – auf demselben Weg geladen wie in den Karten', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = open();
    expect(small(container)?.getAttribute('src')).toBe(THUMB);
    expect(small(container)?.getAttribute('crossorigin')).toBe('anonymous');
    expect(small(container)?.getAttribute('alt')).toBe('Test Blade');
    expect(full(container)).toBeNull();
  });

  it('fragt die große Fassung prüfbar an: mit Lesefreigabe, ohne Referrer, ohne Anmeldedaten', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    open();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(LARGE);
    expect(init).toMatchObject({ mode: 'cors', referrerPolicy: 'no-referrer', credentials: 'omit' });
  });

  it('Server lehnt die große Fassung ab (404 mit Ersatzbild): das kleine Foto bleibt stehen', async () => {
    fetchMock.mockResolvedValue(imageResponse(404));
    const { container } = open();
    loaded(small(container)!, 400, 400);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(full(container)).toBeNull();
    expect(small(container)?.getAttribute('src')).toBe(THUMB);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('Server liefert statt eines Bildes etwas anderes (z. B. eine Fehlerseite): das kleine Foto bleibt stehen', async () => {
    fetchMock.mockResolvedValue(new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    const { container } = open();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(full(container)).toBeNull();
    expect(small(container)).not.toBeNull();
  });

  it('große Fassung geliefert: Sie ersetzt das kleine Foto, sobald sie geladen ist', async () => {
    fetchMock.mockResolvedValue(imageResponse(200));
    const { container } = open();
    loaded(small(container)!, 400, 400);
    await waitFor(() => expect(full(container)).not.toBeNull());
    expect(full(container)!.getAttribute('src')).toBe('blob:gross');
    // Noch nicht geladen: unsichtbar, das kleine Foto steht weiter da
    expect(full(container)!.className).not.toContain('ready');
    expect(full(container)!.getAttribute('aria-hidden')).toBe('true');
    expect(small(container)?.getAttribute('aria-hidden')).toBeNull();
    loaded(full(container)!, 700, 700);
    await waitFor(() => expect(full(container)!.className).toContain('ready'));
    expect(full(container)!.getAttribute('alt')).toBe('Test Blade');
    // Das kleine Foto bleibt darunter liegen (kein Aufblitzen beim Überblenden), zählt aber nicht mehr als Inhalt
    expect(small(container)?.getAttribute('aria-hidden')).toBe('true');
    expect(small(container)?.getAttribute('alt')).toBe('');
  });

  it('Status nicht lesbar (Wiki erlaubt das Auslesen nicht): Ein Bild mit anderen Maßen als das Foto wird nicht gezeigt', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { container } = open();
    loaded(small(container)!, 400, 300);
    await waitFor(() => expect(full(container)).not.toBeNull());
    expect(full(container)!.getAttribute('src')).toBe(LARGE);
    // Ersatzbild: quadratisch und kleiner als das Foto
    loaded(full(container)!, 200, 200);
    await new Promise((r) => setTimeout(r, 0));
    expect(full(container)!.className).not.toContain('ready');
    expect(small(container)?.getAttribute('alt')).toBe('Test Blade');
  });

  it('Status nicht lesbar: Passt das geladene Bild zum Foto, wird es gezeigt', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { container } = open();
    loaded(small(container)!, 400, 300);
    await waitFor(() => expect(full(container)).not.toBeNull());
    loaded(full(container)!, 700, 525);
    await waitFor(() => expect(full(container)!.className).toContain('ready'));
  });

  it('Foto, das nur in einer Größe vorliegt: kein zweiter Abruf, das Foto selbst ist die Großansicht', async () => {
    const { container } = open('Solo');
    expect(largeUrl(ONE_SIZE)).toBe(ONE_SIZE);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.lightbox-pic img')).toHaveLength(1);
    expect(small(container)?.getAttribute('src')).toBe(ONE_SIZE);
  });

  it('lädt das kleine Foto ohne Lesefreigabe neu, wenn es mit Lesefreigabe scheitert', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = open();
    fireEvent.error(small(container)!);
    expect(small(container)?.getAttribute('src')).toBe(THUMB);
    expect(small(container)?.getAttribute('crossorigin')).toBeNull();
    expect(small(container)?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('gibt die geladenen Bilddaten beim Schließen wieder frei', async () => {
    fetchMock.mockResolvedValue(imageResponse(200));
    const { container, unmount } = open();
    await waitFor(() => expect(full(container)).not.toBeNull());
    unmount();
    // Preact räumt Effekte nach dem Schließen erst nach dem nächsten Zeichnen auf
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:gross'));
  });

  it('bricht den Abruf ab, wenn die Großansicht vorher geschlossen wird', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { unmount } = open();
    const signal = fetchMock.mock.calls[0]![1]!.signal!;
    expect(signal.aborted).toBe(false);
    unmount();
    await waitFor(() => expect(signal.aborted).toBe(true));
  });
});

describe('fetchPhoto', () => {
  it('weiß das Wiki-Auslesen als gesperrt: kein Abruf mit Lesefreigabe, die Adresse wird normal geladen', async () => {
    sessionStorage.setItem('bxplaner:cutout-blocked', '1');
    vi.resetModules();
    const fresh = await import('../src/lib/images');
    expect(await fresh.fetchPhoto(LARGE)).toEqual({ url: LARGE, owned: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leere Antwort gilt nicht als Foto', async () => {
    fetchMock.mockResolvedValue(imageResponse(200, 0));
    expect(await fetchPhoto(LARGE)).toBeNull();
  });
});

describe('samePhoto', () => {
  const size = (naturalWidth: number, naturalHeight: number) => ({ naturalWidth, naturalHeight });

  it('größere Fassung desselben Fotos passt (Rundung der Höhe zählt nicht)', () => {
    expect(samePhoto(size(400, 267), size(700, 467))).toBe(true);
  });
  it('gleich groß passt (Original ist kleiner als die angefragte Breite)', () => {
    expect(samePhoto(size(320, 320), size(320, 320))).toBe(true);
  });
  it('kleiner als das kleine Foto passt nicht', () => {
    expect(samePhoto(size(400, 400), size(120, 120))).toBe(false);
  });
  it('anderes Seitenverhältnis passt nicht', () => {
    expect(samePhoto(size(400, 300), size(700, 700))).toBe(false);
  });
  it('nicht geladenes Bild passt nie', () => {
    expect(samePhoto(size(400, 300), size(0, 0))).toBe(false);
  });
  it('ohne geladenes kleines Foto gibt es nichts zu vergleichen', () => {
    expect(samePhoto(null, size(700, 700))).toBe(true);
    expect(samePhoto(size(0, 0), size(700, 700))).toBe(true);
  });
});
