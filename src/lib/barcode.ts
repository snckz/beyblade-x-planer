// Barcode-Erkennung für den Kauf-Check (Live-Scan und Foto).
// Nutzt den eingebauten BarcodeDetector (Chrome/Android), sonst ZXing als WebAssembly (iPhone/Safari).
// Die WASM-Datei liegt mit im Build (kein CDN) und wird erst beim ersten Scan geladen.

export interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string; format: string }[]>;
}

export const FORMATS = ['ean_13', 'ean_8', 'upc_a'];

/** Prüfziffer von EAN-8/EAN-13/UPC-A (GTIN) – schützt vor Fehllesungen. */
export function validGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-A (12 Stellen) als EAN-13 schreiben, damit derselbe Code immer gleich gespeichert wird. */
export const normalizeGtin = (code: string) => (code.length === 12 ? `0${code}` : code);

/**
 * Nummer, die ein Laden selbst vergeben hat (Preisetikett) – kein Barcode des Herstellers.
 * GS1 hält dafür die Präfixe 02, 04 und 20–29 frei (bei EAN-8: 0 und 2). Dieselbe Nummer kann im nächsten Laden
 * etwas anderes bedeuten, deshalb merkt sich die App solche Nummern nicht.
 */
export const isStoreCode = (code: string) => (code.length === 8 ? /^[02]/.test(code) : /^(02|04|2)/.test(normalizeGtin(code)));

let pending: Promise<Detector> | null = null;

export function createDetector(): Promise<Detector> {
  pending ??= (async () => {
    const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
    if (Native?.getSupportedFormats) {
      const supported = await Native.getSupportedFormats().catch(() => [] as string[]);
      if (supported.includes('ean_13')) return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) });
    }
    return zxing(FORMATS);
  })().catch((err) => {
    pending = null;
    throw err;
  });
  return pending;
}

/** ZXing als WebAssembly – für Browser ohne eingebauten Leser */
async function zxing(formats: string[]): Promise<Detector> {
  const [{ BarcodeDetector, setZXingModuleOverrides }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) });
  return new BarcodeDetector({ formats: formats as never[] }) as unknown as Detector;
}

let pendingQr: Promise<Detector> | null = null;

/** Leser für QR-Codes (Tausch-Vergleich): eingebaut, wo vorhanden, sonst derselbe ZXing-Leser wie für Barcodes. */
export function createQrDetector(): Promise<Detector> {
  pendingQr ??= (async () => {
    const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
    if (Native?.getSupportedFormats) {
      const supported = await Native.getSupportedFormats().catch(() => [] as string[]);
      if (supported.includes('qr_code')) return new Native({ formats: ['qr_code'] });
    }
    return zxing(['qr_code']);
  })().catch((err) => {
    pendingQr = null;
    throw err;
  });
  return pendingQr;
}
