// Daten schon beim Start anfordern (lib/earlyData.ts): Die Abrufe laufen, während Sprache und App geladen werden.
// lib/data.ts holt jeden genau einmal ab; danach („Erneut versuchen“) wird frisch abgerufen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

beforeEach(() => {
  vi.resetModules();
  fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(json({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('Daten früh anfordern', () => {
  it('fordert beim Start jede Datei einmal an – ohne Zwischenspeicher des Browsers', async () => {
    const { startDataRequests, DATA_FILES } = await import('../src/lib/earlyData');
    startDataRequests();
    expect(fetchMock).toHaveBeenCalledTimes(DATA_FILES.length);
    for (const file of DATA_FILES) expect(fetchMock.mock.calls.some(([url, init]) => url.endsWith(`data/${file}`) && init?.cache === 'no-cache')).toBe(true);
    expect([...DATA_FILES].sort()).toEqual(['aliases.json', 'barcodes.json', 'db.json', 'events.json', 'images.json', 'market.json', 'meta.json', 'news.json', 'rates.json']);
  });

  it('übergibt den laufenden Abruf genau einmal, danach wird frisch abgerufen', async () => {
    const { startDataRequests, dataRequest, DATA_FILES } = await import('../src/lib/earlyData');
    startDataRequests();
    const n = DATA_FILES.length;
    await dataRequest('db.json');
    expect(fetchMock).toHaveBeenCalledTimes(n);
    await dataRequest('db.json');
    expect(fetchMock).toHaveBeenCalledTimes(n + 1);
  });

  it('ohne Start-Abruf lädt lib/data wie bisher selbst', async () => {
    const { loadEvents } = await import('../src/lib/data');
    fetchMock.mockResolvedValueOnce(json({ updatedAt: 'x', events: [] }));
    expect(await loadEvents()).toEqual({ updatedAt: 'x', events: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lib/data nutzt den Start-Abruf; „Erneut versuchen“ fragt neu an', async () => {
    fetchMock.mockImplementation((url: string) => Promise.resolve(json(url.endsWith('db.json') ? { blades: [], ratchets: [], bits: [], products: [] } : {})));
    const { startDataRequests, DATA_FILES } = await import('../src/lib/earlyData');
    const { loadDatabase } = await import('../src/lib/data');
    startDataRequests();
    expect(await loadDatabase()).toEqual({ blades: [], ratchets: [], bits: [], products: [] });
    expect(fetchMock).toHaveBeenCalledTimes(DATA_FILES.length);
    await loadDatabase();
    expect(fetchMock).toHaveBeenCalledTimes(DATA_FILES.length + 1);
  });

  it('scheitert der Start-Abruf (kein Netz), kommt der Fehler dort an, wo geladen wird – nicht als unbehandelter Fehler', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const { startDataRequests } = await import('../src/lib/earlyData');
      const { loadDatabase, loadNews } = await import('../src/lib/data');
      startDataRequests();
      // Zeit lassen: Ein nicht abgeholter, gescheiterter Abruf würde sich jetzt als unbehandelt melden
      await new Promise((r) => setTimeout(r, 20));
      await expect(loadDatabase()).rejects.toThrow('Failed to fetch');
      expect(await loadNews()).toEqual({ updatedAt: null, lastRunOk: false, items: [] });
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('HTTP-Fehler beim Start-Abruf: Datenbank meldet den Fehler', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('nope', { status: 503 })));
    const { startDataRequests } = await import('../src/lib/earlyData');
    const { loadDatabase } = await import('../src/lib/data');
    startDataRequests();
    await expect(loadDatabase()).rejects.toThrow('db.json: HTTP 503');
  });
});
