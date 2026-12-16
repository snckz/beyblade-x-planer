import { tr } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createQrDetector } from '../lib/barcode';
import { useCodeCamera } from '../lib/codeCamera';
import { compareCollections, compareLink, decodeCompare, encodeCompare, extractCompareCode, type Shared, type TradeItem } from '../lib/compare';
import { META_SEEN, META_TOP, pct } from '../lib/metaUsage';
import type { UserState } from '../lib/storage';
import { isIosBrowserTab } from '../lib/transfer';
import type { Database, MetaFeed } from '../lib/types';
import { useModal } from '../lib/useModal';
import { BeyImage } from './BeyImage';
import { QrCode } from 'lucide-preact';

interface Props {
  db: Database;
  state: UserState;
  meta?: MetaFeed | null;
  /** Code aus einem geöffneten Link (#compare=…): gleich vergleichen */
  initialCode?: string;
  onClose: () => void;
}

type Scan = { k: 'off' } | { k: 'on'; ready: boolean } | { k: 'failed'; why: 'nocam' | 'noreader' };

/**
 * Tauschen: zwei Sammlungen vergleichen (lib/compare.ts). Oben der eigene Code zum Zeigen, darunter der Code der
 * anderen Seite (Kamera oder einfügen), dann die zwei Listen. Nichts davon ändert die eigene Sammlung.
 */
export default function TradeCompare({ db, state, meta, initialCode, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useModal(ref, onClose, { animate: true });
  const video = useRef<HTMLVideoElement>(null);
  const [link, setLink] = useState('');
  const [svg, setSvg] = useState('');
  const [msg, setMsg] = useState('');
  const [paste, setPaste] = useState('');
  const [error, setError] = useState('');
  const [scan, setScan] = useState<Scan>({ k: 'off' });
  const [round, setRound] = useState(0);
  const [other, setOther] = useState<Shared | null>(null);
  const empty = !Object.values(state.owned).some((n) => n > 0);

  // Eigener Code: nur Sammlung und Wunschliste
  useEffect(() => {
    let alive = true;
    (async () => {
      const url = compareLink(await encodeCompare(state));
      if (!alive) return;
      setLink(url);
      // Große QR-Codes lassen sich vom Bildschirm kaum scannen → ab ca. 1200 Zeichen nur Link (wie bei der Übertragung)
      if (url.length <= 1200) {
        const { renderSVG } = await import('uqr');
        if (alive) setSvg(renderSVG(url, { border: 2, whiteColor: '#ffffff', blackColor: '#0b0c12' }));
      } else setSvg('');
    })().catch(() => alive && setMsg(tr('Der Code konnte nicht erstellt werden.')));
    return () => {
      alive = false;
    };
  }, [state.owned, state.wishlist]);

  const load = async (code: string) => {
    setError('');
    try {
      const data = await decodeCompare(code);
      if (!Object.keys(data.owned).length) {
        setError(tr('In diesem Code steckt keine Sammlung.'));
        return;
      }
      setOther(data);
      setPaste('');
    } catch (err) {
      setError(err instanceof Error && /alt|groß/.test(err.message) ? err.message : tr('Der Code ist unvollständig oder beschädigt. Lass dir einen neuen zeigen.'));
    }
  };
  // Über einen Link geöffnet: sofort vergleichen
  useEffect(() => {
    if (initialCode) void load(initialCode);
  }, [initialCode]);

  useCodeCamera(video, scan.k === 'on', round, {
    detector: createQrDetector,
    pick: extractCompareCode,
    onReady: () => setScan((s) => (s.k === 'on' ? { k: 'on', ready: true } : s)),
    onFound: (code) => {
      setScan({ k: 'off' });
      void load(code);
    },
    onFail: (why) => setScan({ k: 'failed', why }),
  });
  const startScan = () => {
    setError('');
    setRound((r) => r + 1);
    setScan({ k: 'on', ready: false });
  };
  const submit = () => {
    const code = extractCompareCode(paste);
    if (!code) {
      setError(tr('Das ist kein gültiger Link oder Code.'));
      return;
    }
    void load(code);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMsg(tr('Link kopiert – schick ihn deinem Tauschpartner.'));
    } catch {
      setMsg(tr('Kopieren nicht möglich – halte den Link gedrückt und kopiere ihn manuell.'));
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: tr('Beyblade X Planer – meine Sammlung zum Tauschen'), url: link });
    } catch {
      /* abgebrochen */
    }
  };

  const result = useMemo(() => (other ? compareCollections(db, meta, state, other) : null), [db, meta, state.owned, state.wishlist, other]);

  const list = (items: TradeItem[], wishNote: string) => (
    <ul class="list trade-list">
      {items.map((t) => {
        const blade = t.kind === 'blade' ? db.blades.find((b) => b.id === t.id) : undefined;
        return (
          <li key={`${t.kind}:${t.id}`} class="row">
            {blade ? (
              <BeyImage bladeId={blade.id} type={blade.type} size="sm" alt="" zoomable={false} />
            ) : (
              <span class="trade-part" aria-hidden="true">
                {t.id}
              </span>
            )}
            <span class="row-main">
              <span class="row-title">{t.name}</span>
              <span class="row-sub">
                {t.spare === 1 ? tr('1 übrig') : tr('{0} übrig', t.spare)}
                {t.wished && <span class="row-note"> · {wishNote}</span>}
              </span>
              {t.share >= META_SEEN && <span class={`meta-tag${t.share >= META_TOP ? ' top' : ''}`}>{tr('in {0} der Siegerdecks', pct(t.share))}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div ref={ref} class="live shop trade" role="dialog" aria-modal="true" aria-label={tr('Tauschen')} tabIndex={-1}>
      <div class="live-bar">
        <span class="live-title">{tr('Tauschen')}</span>
        <button type="button" class="btn btn-sm btn-primary" onClick={close}>
          {tr('Fertig')}
        </button>
      </div>

      <div class="shop-body stack">
        {result ? (
          <>
            <section class="section">
              <div class="section-head">
                <h2>{tr('Das kannst du bekommen')}</h2>
              </div>
              <div class="card stack-sm">
                <p class="muted">{tr('Dein Tauschpartner hat diese Teile mindestens zweimal, dir fehlen sie.')}</p>
                {result.forMe.length ? list(result.forMe, tr('auf deiner Wunschliste')) : <p>{tr('Dein Tauschpartner hat nichts doppelt, was dir fehlt.')}</p>}
              </div>
            </section>
            <section class="section">
              <div class="section-head">
                <h2>{tr('Das kannst du abgeben')}</h2>
              </div>
              <div class="card stack-sm">
                <p class="muted">{tr('Diese Teile hast du mindestens zweimal, deinem Tauschpartner fehlen sie.')}</p>
                {result.forThem.length ? (
                  list(result.forThem, tr('dort auf der Wunschliste'))
                ) : (
                  <p>{empty ? tr('Deine Sammlung ist leer – trag zuerst ein, was du hast.') : tr('Du hast nichts doppelt, was deinem Tauschpartner fehlt.')}</p>
                )}
              </div>
            </section>
            <p class="fineprint">
              {tr('Verglichen werden einzelne Teile (Blade, Ratchet, Bit); das im Turnier meistgespielte steht oben. Packungen im Code: {0}.', result.theirPacks)}
              {result.unknown > 0 && tr(' {0} davon kennt diese App-Version nicht – sie zählen nicht mit.', result.unknown)}
              {tr(' An deiner Sammlung ändert sich nichts.')}
            </p>
            <button type="button" class="btn" onClick={() => setOther(null)}>
              {tr('Anderen Code vergleichen')}
            </button>
          </>
        ) : (
          <>
            <section class="section">
              <div class="section-head">
                <h2>{tr('Dein Code')}</h2>
              </div>
              <div class="card stack-sm">
                <p class="muted">{tr('Dein Tauschpartner scannt diesen Code in der App unter Sammlung → Tauschen. Im Code stehen nur deine Sammlung und deine Wunschliste – keine Preise, Decks oder Kämpfe.')}</p>
                {empty && <p>{tr('Deine Sammlung ist leer – trag zuerst ein, was du hast.')}</p>}
                {svg ? (
                  // SVG stammt aus uqr (nur Pfade, kein Nutzer-HTML)
                  <div class="qr" role="img" aria-label={tr('QR-Code mit deiner Sammlung')} dangerouslySetInnerHTML={{ __html: svg }} />
                ) : (
                  link && <p class="fineprint">{tr('Deine Sammlung ist zu groß für einen QR-Code – schick den Link.')}</p>
                )}
                <div class="btn-row">
                  <button type="button" class="btn" onClick={copy} disabled={!link}>
                    {tr('Link kopieren')}
                  </button>
                  {'share' in navigator && (
                    <button type="button" class="btn" onClick={share} disabled={!link}>
                      {tr('Teilen …')}
                    </button>
                  )}
                </div>
                {msg && (
                  <p class="muted" role="status">
                    {msg}
                  </p>
                )}
              </div>
            </section>

            <section class="section">
              <div class="section-head">
                <h2>{tr('Code deines Tauschpartners')}</h2>
              </div>
              <div class="card stack-sm">
                {scan.k === 'on' ? (
                  <>
                    <div class="scan-cam" data-no-swipe>
                      <video ref={video} playsInline muted aria-label={tr('Kamerabild')} />
                      <span class="scan-frame trade-frame" aria-hidden="true" />
                      <p class="scan-hint" role="status">
                        {scan.ready ? tr('QR-Code in den Rahmen halten') : tr('Kamera wird gestartet …')}
                      </p>
                    </div>
                    <button type="button" class="btn" onClick={() => setScan({ k: 'off' })}>
                      {tr('Kamera aus')}
                    </button>
                  </>
                ) : (
                  <button type="button" class="btn btn-primary" onClick={startScan}>
                    <QrCode aria-hidden="true" /> {tr('QR-Code scannen')}
                  </button>
                )}
                {scan.k === 'failed' && (
                  <p class="price-bad" role="alert">
                    {scan.why === 'nocam' ? tr('Die Kamera lässt sich nicht starten. Erlaube den Zugriff – oder füge den Link unten ein.') : tr('Der Leser konnte nicht geladen werden (offline?). Füge den Link unten ein.')}
                  </p>
                )}
                <label class="field">
                  <span class="field-label">{tr('Oder den Link einfügen')}</span>
                  <input type="text" inputMode="url" autoComplete="off" placeholder={tr('Link oder Code einfügen …')} value={paste} onInput={(e) => setPaste(e.currentTarget.value)} />
                </label>
                <button type="button" class="btn" onClick={submit} disabled={!paste.trim()}>
                  {tr('Vergleichen')}
                </button>
                {error && (
                  <p class="price-bad" role="alert">
                    {error}
                  </p>
                )}
                {isIosBrowserTab() && <p class="fineprint">{tr('Das hier ist Safari. Nutzt du die App vom Home-Bildschirm, vergleiche dort – Safari und die App haben getrennten Speicher.')}</p>}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
