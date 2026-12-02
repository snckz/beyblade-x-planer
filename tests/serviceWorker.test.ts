// Service Worker (public/sw.js): Seite und Daten kommen zuerst aus dem Netz. Antwortet das Netz nicht zügig, startet
// die App mit der gespeicherten Version – und wartet danach nicht für jede Datei noch einmal so lange.
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync('public/sw.js', 'utf8');
const ORIGIN = 'https://app.test';

interface Req {
  method: string;
  url: string;
  mode: string;
}
const page = (): Req => ({ method: 'GET', url: `${ORIGIN}/`, mode: 'navigate' });
const data = (file = 'db.json'): Req => ({ method: 'GET', url: `${ORIGIN}/data/${file}`, mode: 'cors' });
const asset = (): Req => ({ method: 'GET', url: `${ORIGIN}/assets/App-abc.js`, mode: 'cors' });

/** Startet den Service Worker in einer nachgestellten Umgebung. `stored`: was im Cache liegt (Schlüssel → Antwort). */
function boot(stored: Record<string, string>) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const put = vi.fn(async () => {});
  const keyOf = (k: Req | string) => (typeof k === 'string' ? k : k.url);
  const match = async (k: Req | string) => (keyOf(k) in stored ? new Response(stored[keyOf(k)], { headers: { 'x-from': 'cache' } }) : undefined);
  const caches = { match, open: async () => ({ match, put, keys: async () => [], delete: async () => true, addAll: async () => {} }), keys: async () => [], delete: async () => true };
  /** Laufende Netz-Abrufe: von Hand beantworten */
  const net: { url: string; answer: (body?: string, status?: number) => void; fail: () => void }[] = [];
  const fetch = vi.fn(
    (req: Req) =>
      new Promise<Response>((resolve, reject) => {
        net.push({ url: req.url, answer: (body = 'netz', status = 200) => resolve(new Response(body, { status, headers: { 'x-from': 'netz' } })), fail: () => reject(new TypeError('offline')) });
      }),
  );
  const self = { addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn), location: { origin: ORIGIN }, registration: { scope: `${ORIGIN}/` }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);
  const request = (req: Req) => {
    let answer: Promise<Response> | undefined;
    listeners.fetch!({ request: req, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: () => {} });
    const state: { from?: string | null; body?: string } = {};
    void answer?.then(async (res) => {
      state.from = res.headers.get('x-from');
      state.body = await res.text();
    });
    return { handled: !!answer, state };
  };
  return { request, net, put, fetch };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Service Worker: Netz zuerst, mit begrenzter Wartezeit', () => {
  it('gutes Netz: Die Antwort aus dem Netz gilt und wird gespeichert', async () => {
    const sw = boot({ './': 'alte Seite' });
    const r = sw.request(page());
    sw.net[0]!.answer('neue Seite');
    await wait(0);
    expect(r.state).toEqual({ from: 'netz', body: 'neue Seite' });
    expect(sw.put).toHaveBeenCalledTimes(1);
  });

  it('schwaches Netz: Die Seite kommt nach 1,8 s aus dem Speicher – nicht früher', async () => {
    const sw = boot({ './': 'alte Seite' });
    const r = sw.request(page());
    await wait(1700);
    expect(r.state.from).toBeUndefined();
    await wait(150);
    expect(r.state).toEqual({ from: 'cache', body: 'alte Seite' });
  });

  it('die späte Antwort aus dem Netz wird trotzdem gespeichert (nächster Start)', async () => {
    const sw = boot({ './': 'alte Seite' });
    const r = sw.request(page());
    await wait(2000);
    expect(r.state.from).toBe('cache');
    sw.net[0]!.answer('neue Seite');
    await wait(0);
    expect(sw.put).toHaveBeenCalledTimes(1);
  });

  it('Daten: bei schwachem Netz nach 1,5 s aus dem Speicher', async () => {
    const sw = boot({ [data().url]: 'alte Daten' });
    const r = sw.request(data());
    await wait(1400);
    expect(r.state.from).toBeUndefined();
    await wait(150);
    expect(r.state).toEqual({ from: 'cache', body: 'alte Daten' });
  });

  it('hat die Seite schon warten müssen, warten die Daten danach nur noch kurz', async () => {
    const sw = boot({ './': 'alte Seite', [data().url]: 'alte Daten', [data('news.json').url]: 'alte News' });
    sw.request(page());
    await wait(1800);
    const db = sw.request(data());
    const news = sw.request(data('news.json'));
    await wait(450);
    expect(db.state.from).toBeUndefined();
    await wait(100);
    expect(db.state.from).toBe('cache');
    expect(news.state.from).toBe('cache');
  });

  it('antwortet das Netz in der kurzen Wartezeit doch, gilt das Netz', async () => {
    const sw = boot({ './': 'alte Seite', [data().url]: 'alte Daten' });
    sw.request(page());
    await wait(1800);
    const db = sw.request(data());
    await wait(100);
    sw.net[1]!.answer('neue Daten');
    await wait(0);
    expect(db.state).toEqual({ from: 'netz', body: 'neue Daten' });
  });

  it('nach 15 s gilt das Netz nicht mehr als schwach: wieder die volle Wartezeit', async () => {
    const sw = boot({ './': 'alte Seite', [data().url]: 'alte Daten' });
    sw.request(page());
    await wait(1800);
    await wait(15_100);
    const db = sw.request(data());
    await wait(1000);
    expect(db.state.from).toBeUndefined();
    await wait(600);
    expect(db.state.from).toBe('cache');
  });

  it('ohne gespeicherte Version wird weiter aufs Netz gewartet', async () => {
    const sw = boot({});
    const r = sw.request(data());
    await wait(5000);
    expect(r.state.from).toBeUndefined();
    sw.net[0]!.answer('erste Daten');
    await wait(0);
    expect(r.state).toEqual({ from: 'netz', body: 'erste Daten' });
  });

  it('kein Netz: sofort die gespeicherte Version – und das Netz gilt danach nicht als „schwach“', async () => {
    const sw = boot({ './': 'alte Seite', [data().url]: 'alte Daten' });
    const r = sw.request(page());
    sw.net[0]!.fail();
    await wait(0);
    expect(r.state).toEqual({ from: 'cache', body: 'alte Seite' });
    await wait(2000);
    const db = sw.request(data());
    await wait(1000);
    expect(db.state.from).toBeUndefined();
    await wait(600);
    expect(db.state.from).toBe('cache');
  });

  it('Fehlerseite aus dem Netz (z. B. 503) wird nicht gespeichert', async () => {
    const sw = boot({ [data().url]: 'alte Daten' });
    sw.request(data());
    sw.net[0]!.answer('kaputt', 503);
    await wait(0);
    expect(sw.put).not.toHaveBeenCalled();
  });

  it('Programmteile: zuerst aus dem Speicher, ohne Netz-Abruf', async () => {
    const sw = boot({ [asset().url]: 'Programm' });
    const r = sw.request(asset());
    await wait(0);
    expect(r.state).toEqual({ from: 'cache', body: 'Programm' });
    expect(sw.fetch).not.toHaveBeenCalled();
  });

  it('fremde Adressen (Wiki-Fotos) und Schreibzugriffe bleiben unberührt', () => {
    const sw = boot({});
    expect(sw.request({ method: 'GET', url: 'https://static.wikia.nocookie.net/x.png', mode: 'cors' }).handled).toBe(false);
    expect(sw.request({ method: 'POST', url: `${ORIGIN}/data/db.json`, mode: 'cors' }).handled).toBe(false);
  });
});
