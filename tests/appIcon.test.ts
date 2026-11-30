// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

// App-Icon: Alles, was Startseite, Manifest und Android-Projekt nennen, liegt in der genannten Größe vor.

/** Breite und Höhe aus dem Kopf einer PNG-Datei */
function pngSize(path: string): [number, number] {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString('latin1'), path).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
const bare = (src: string) => src.split('?')[0]!;
const version = (src: string) => src.split('?v=')[1];

describe('App-Icon', () => {
  const html = readFileSync('index.html', 'utf8');
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as { icons: { src: string; sizes: string; purpose?: string }[] };

  it('Manifest: jede Datei existiert und hat die angegebene Größe', () => {
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) {
      const [w, h] = icon.sizes.split('x').map(Number);
      expect(pngSize(`public/${bare(icon.src)}`), icon.src).toEqual([w, h]);
    }
  });

  it('Manifest: eigenes Icon für runde Masken (Motiv mit Rand, damit nichts abgeschnitten wird)', () => {
    const maskable = manifest.icons.filter((i) => i.purpose === 'maskable');
    const plain = manifest.icons.filter((i) => !i.purpose);
    expect(maskable).toHaveLength(1);
    expect(plain.map((i) => i.sizes).sort()).toEqual(['192x192', '512x512']);
    expect(plain.map((i) => bare(i.src))).not.toContain(bare(maskable[0]!.src));
  });

  it('Startseite: Icon für den Browser und für den iPhone-Home-Bildschirm (180 × 180)', () => {
    const icon = html.match(/<link rel="icon" href="([^"]+)"/)?.[1];
    const apple = html.match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1];
    expect(icon && apple).toBeTruthy();
    expect(pngSize(`public/${bare(icon!)}`)).toEqual([192, 192]);
    expect(pngSize(`public/${bare(apple!)}`)).toEqual([180, 180]);
  });

  it('überall dieselbe Versionsnummer in der Adresse – sonst zeigen Browser teils noch das alte Icon', () => {
    const inHtml = [...html.matchAll(/href="icons\/[^"]+\?v=(\d+)"/g)].map((m) => m[1]);
    const all = new Set([...inHtml, ...manifest.icons.map((i) => version(i.src))]);
    expect(inHtml).toHaveLength(2);
    expect(all.size).toBe(1);
  });

  it('der Offline-Speicher hält das Browser-Icon vor', () => {
    expect(readFileSync('public/sw.js', 'utf8')).toContain("'icons/icon-192.png'");
  });

  it('Android-Projekt: Icon und Vordergrund in allen fünf Auflösungen', () => {
    const sizes = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] } as const;
    for (const [dpi, [legacy, fg]] of Object.entries(sizes)) {
      const dir = `android/app/src/main/res/mipmap-${dpi}`;
      expect(existsSync(dir), dir).toBe(true);
      expect(pngSize(`${dir}/ic_launcher.png`)).toEqual([legacy, legacy]);
      expect(pngSize(`${dir}/ic_launcher_foreground.png`)).toEqual([fg, fg]);
    }
  });
});
