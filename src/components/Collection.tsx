import { tr, fmtNum, fmtDate } from '../lib/i18n';
import { displayName, displayProductName, regionLabel } from '../lib/names';
import { BladePhoto } from './BeyImage';
import { BitImage, RatchetImage } from './BitImage';
import { useMemo, useRef, useState } from 'preact/hooks';
import type { BeyEvent, Database, MetaFeed } from '../lib/types';
import { wishReleases } from '../lib/reminders';
import { downloadIcs } from '../lib/ics';
import type { UserState } from '../lib/storage';
import { importState } from '../lib/storage';
import { backupStatus, markBackedUp, saveBackupFile, shouldRemind, useBackupMark } from '../lib/backup';
import { BackupHint, BackupState } from './BackupNotice';
import { ownedParts, purchaseCodes } from '../lib/data';
import { Empty, Section, TypeChip } from './ui';
import { LanguageSetting } from './LanguagePrompt';
import { useApp } from '../lib/context';
import { Transfer } from './Transfer';
import { Advisor } from './Advisor';
import { CollectionValue } from './CollectionValue';
import { MetaGaps } from './MetaGaps';
import { ShopMode } from './ShopMode';
import { PhotoCheck } from './PhotoCheck';
import { AddProducts } from './AddProducts';
import { isAndroidBrowser } from '../lib/download';
import { Showcase } from './Showcase';
import { nb } from '../lib/analysis';
import { convert, groupKey, priceHint, sumPrices, yen } from '../lib/price';
import { ArrowLeftRight, CalendarPlus, ChevronRight, FileDown, Gem, ShoppingCart } from 'lucide-preact';
import { ConfirmSheet } from './ConfirmSheet';
import { SwipeRow } from './SwipeRow';
import { showUndo } from '../lib/undo';
import { openLimited as openCount } from '../lib/limited';
import { useLimitedUnlocked } from '../lib/limitedUnlock';

interface Props {
  events?: BeyEvent[];
  db: Database;
  state: UserState;
  update: (fn: (s: UserState) => UserState) => void;
  meta?: MetaFeed | null;
}

export function Collection({ db, state, update, events = [], meta }: Props) {
  const parts = useMemo(() => ownedParts(db, state.owned), [db, state.owned]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  // Zuletzt als Datei gesicherter Stand – daraus ergibt sich, ob und wie viel seitdem ungesichert ist
  const backupMark = useBackupMark();
  const backup = useMemo(() => backupStatus(state, backupMark), [state, backupMark]);
  const [transfer, setTransfer] = useState(false);
  const [shop, setShop] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showcase, setShowcase] = useState(false);
  // Rückfrage im eigenen Fenster statt window.confirm: Produkt entfernen (über ×) bzw. Import ersetzen
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<UserState | null>(null);
  const ownedProducts = db.products.filter((p) => (state.owned[p.code] ?? 0) > 0);
  const unknownCodes = Object.keys(state.owned).filter((c) => !db.products.some((p) => p.code === c));
  // Packungen zählen: ein Set/Dual Pack ist eine Packung, auch wenn mehrere Kreisel drin sind
  const total = (() => {
    const perBuy = new Map<string, number>();
    for (const p of ownedProducts) {
      const k = p.kind === 'set' ? groupKey(p) : p.code;
      perBuy.set(k, Math.max(perBuy.get(k) ?? 0, state.owned[p.code] ?? 0));
    }
    return [...perBuy.values()].reduce((a, b) => a + b, 0);
  })();
  const { rates, openCheck, openLimited, openTrade } = useApp();
  // Versteckter Bereich: erscheint erst nach fünfmal Tippen auf das Logo (lib/limitedUnlock.ts)
  const limitedOn = useLimitedUnlocked();
  const limitedOpen = openCount(state.limited);
  const wishProducts = state.wishlist.map((c) => db.products.find((p) => p.code === c)).filter((p): p is (typeof db.products)[number] => !!p);
  const wishSum = sumPrices(wishProducts);
  const wishConv = convert(wishSum.jpy, rates);
  const fmt = (n: number) => fmtNum(n, { maximumFractionDigits: 0 });
  const releases = wishReleases(db, state, events);
  const releaseOf = (code: string) => releases.find((r) => r.product.code === code);
  const upcoming = releases.filter((r) => r.status === 'upcoming');
  const dayMonth = (d: string) => fmtDate(new Date(`${d}T12:00:00`), { day: 'numeric', month: 'short' });
  const toCalendar = () =>
    downloadIcs(
      upcoming.map((r) => ({
        uid: `release-${r.product.code}`,
        date: r.date,
        title: tr('Beyblade X Release: {0}', r.product.name),
        location: tr('Japan (Takara Tomy)'),
        description: tr('{0} von deiner Wunschliste erscheint heute in Japan.', r.product.code),
      })),
      'beyblade-wunschliste.ics',
    );
  const productName = (code: string) => {
    const p = db.products.find((x) => x.code === code);
    return p ? displayProductName(p, db) : code;
  };
  // Anzahl ändern; bei 0 verschwindet der Eintrag (mit Rückfrage, damit nichts aus Versehen weg ist)
  const changeOwned = (code: string, d: 1 | -1) => {
    const n = state.owned[code] ?? 0;
    if (d < 0 && n <= 1) return setPendingRemove(code);
    update((s) => {
      const owned = { ...s.owned };
      const next = (owned[code] ?? 0) + d;
      if (next > 0) owned[code] = next;
      else delete owned[code];
      return { ...s, owned };
    });
  };
  const removeProduct = (code: string) => update((s) => {
    const owned = { ...s.owned };
    delete owned[code];
    return { ...s, owned };
  });
  /** Weggewischt: sofort entfernen, mit „Rückgängig“ (alle Exemplare kommen zurück) */
  const swipeRemoveProduct = (code: string) => {
    const before = state.owned[code] ?? 0;
    removeProduct(code);
    showUndo(tr('„{0}“ aus der Sammlung entfernt', productName(code)), () => update((s) => ({ ...s, owned: { ...s.owned, [code]: (s.owned[code] ?? 0) + before } })));
  };
  const unwish = (code: string) => update((s) => ({ ...s, wishlist: s.wishlist.filter((c) => c !== code) }));
  const swipeUnwish = (code: string) => {
    const at = state.wishlist.indexOf(code);
    unwish(code);
    showUndo(tr('„{0}“ von der Wunschliste genommen', productName(code)), () =>
      update((s) => (s.wishlist.includes(code) ? s : { ...s, wishlist: [...s.wishlist.slice(0, at), code, ...s.wishlist.slice(at)] })),
    );
  };
  const gotIt = (code: string) => {
    const p = db.products.find((x) => x.code === code);
    const codes = p ? purchaseCodes(db.products, p) : [code];
    update((s) => ({
      ...s,
      wishlist: s.wishlist.filter((c) => !codes.includes(c)),
      owned: { ...s.owned, ...Object.fromEntries(codes.map((c) => [c, (s.owned[c] ?? 0) + 1])) },
    }));
  };

  // Direkt aus dem Tipp heraus: Das Teilen-Menü (iPhone) öffnet sich nur dann.
  const doExport = async () => {
    const saved = state;
    const result = await saveBackupFile(saved);
    if (result === 'cancelled') return setMsg(tr('Sicherung abgebrochen – es wurde nichts gespeichert.'));
    markBackedUp(saved);
    setMsg(tr('Sicherung erstellt. Heb die Datei gut auf.'));
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPendingImport(importState(await file.text()));
    } catch {
      setMsg(tr('Die Datei konnte nicht gelesen werden.'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div class="stack">
      {ownedProducts.length > 0 && (
        <dl class="stat-strip">
          <div>
            <dd>{total}</dd>
            <dt>{tr('Packungen')}</dt>
          </div>
          <div>
            <dd>{parts.blades.size}</dd>
            <dt>Blades</dt>
          </div>
          <div>
            <dd>{parts.ratchets.size}</dd>
            <dt>Ratchets</dt>
          </div>
          <div>
            <dd>{parts.bits.size}</dd>
            <dt>Bits</dt>
          </div>
        </dl>
      )}
      {ownedProducts.length > 0 && (
        <div class="progress-line" role="img" aria-label={tr('{0} von {1} Blades gesammelt', parts.blades.size, db.blades.length)}>
          <span class="progress-track">
            <span style={{ width: `${Math.max(2, Math.round((parts.blades.size / Math.max(1, db.blades.length)) * 100))}%` }} />
          </span>
          <span class="progress-text">
            {parts.blades.size} {tr('von')} {db.blades.length} Blades
          </span>
        </div>
      )}
      <CollectionValue db={db} state={state} />
      {/* Ein Einstieg für alles rund um eine Packung: scannen, fotografieren oder eintippen → Bewertung → in die Sammlung */}
      <button type="button" class="card glass scan-cta check-cta" onClick={() => setPhoto(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 8v8M10 8v8M13 8v8M16 8v8" />
        </svg>
        <span>
          <strong>{tr('Kauf-Check')}</strong>
          <small>{tr('Scannen, fotografieren oder eintippen – lohnt sich die Packung?')}</small>
        </span>
        <ChevronRight class="check-cta-go" aria-hidden="true" />
      </button>
      {shouldRemind(backup) && <BackupHint status={backup} onBackup={() => void doExport()} />}
      {showcase && <Showcase db={db} state={state} onClose={() => setShowcase(false)} />}
      {adding && <AddProducts db={db} state={state} update={update} onClose={() => setAdding(false)} />}
      {photo && <PhotoCheck db={db} state={state} update={update} meta={meta} onClose={() => setPhoto(false)} />}
      {ownedProducts.length ? (
        <>
          <section class="section">
            <div class="section-head">
              {/* Antippen öffnet die Vitrine mit allen Kreiseln */}
              <button type="button" class="section-link" onClick={() => setShowcase(true)} aria-label={tr('Alle meine Kreisel ansehen')}>
                <h2>{tr('Meine Produkte')}</h2>
                <span class="section-link-hint">{tr('Alle ansehen ›')}</span>
              </button>
              {editing ? (
                <div class="btn-row-tight">
                  <button type="button" class="btn btn-sm" onClick={() => setAdding(true)}>
                    {tr('+ Hinzufügen')}
                  </button>
                  <button type="button" class="btn btn-sm btn-primary" onClick={() => setEditing(false)}>
                    {tr('Fertig')}
                  </button>
                </div>
              ) : (
                <button type="button" class="btn btn-ghost" onClick={() => setEditing(true)}>
                  {tr('Bearbeiten')}
                </button>
              )}
            </div>
            <ul class={`tiles${editing ? ' editing' : ''}`}>
              {ownedProducts.map((p) => {
                const b = db.blades.find((x) => x.id === p.bladeId);
                // Lose Teile aus Sets (ohne Blade): Ratchet und Bit im Bild statt nur der Artikelnummer
                const ratchet = b ? undefined : db.ratchets.find((x) => x.id === p.ratchetId);
                const bit = b ? undefined : db.bits.find((x) => x.id === p.bitId);
                const isNew = p.code.startsWith('TBA');
                return (
                  <SwipeRow key={p.code} class={`tile-bey${b ? ` aura-${b.type}` : ''}`} deleteLabel={tr('{0} aus der Sammlung entfernen', p.name)} onDelete={() => swipeRemoveProduct(p.code)}>
                    <div class="tile-top">
                      <span class={`region-tag ${p.region === 'hasbro' ? 'hasbro' : 'takara'}`}>{regionLabel(p)}</span>
                      {!editing && <span class="count">{state.owned[p.code]}×</span>}
                    </div>
                    <div class="tile-art">
                      {b ? (
                        <BladePhoto blade={b} alt={displayName(b)} variant="card" zoomable />
                      ) : ratchet || bit ? (
                        <span class="tile-parts">
                          {ratchet && <RatchetImage ratchet={ratchet} size="card" />}
                          {bit && <BitImage bit={bit} size="card" />}
                        </span>
                      ) : (
                        <span class="code">{isNew ? tr('neu') : p.code}</span>
                      )}
                    </div>
                    <div class="tile-text">
                      <span class="tile-name">{nb(displayProductName(p, db))}</span>
                      <span class="tile-meta">
                        {b && <TypeChip type={b.type} />}
                        {!isNew && <span class="owned-code">{p.code}</span>}
                      </span>
                    </div>
                    {editing && (
                      <div class="stepper stepper-sm" aria-label={tr('Anzahl {0}', p.name)}>
                        <button type="button" onClick={() => changeOwned(p.code, -1)} aria-label={(state.owned[p.code] ?? 0) <= 1 ? tr('{0} aus der Sammlung entfernen', p.name) : tr('Eins weniger')}>
                          {(state.owned[p.code] ?? 0) <= 1 ? '×' : '−'}
                        </button>
                        <span aria-live="polite">{state.owned[p.code]}</span>
                        <button type="button" onClick={() => changeOwned(p.code, 1)} aria-label={tr('Eins mehr')}>
                          +
                        </button>
                      </div>
                    )}
                  </SwipeRow>
                );
              })}
            </ul>
          </section>
          <Section title={tr('Teile zum Kombinieren')}>
            <div class="card parts-grid">
              {(
                [
                  ['Ratchets', [...parts.ratchets.keys()]],
                  ['Bits', [...parts.bits.keys()]],
                ] as const
              ).map(([label, ids]) => (
                <div key={label}>
                  <p class="eyebrow">
                    {label} <span class="parts-count">{ids.length}</span>
                  </p>
                  {ids.length ? (
                    <ul class="part-chips" aria-label={label}>
                      {[...ids].sort().map((id) => (
                        <li key={id} class="mini-badge">
                          {id}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>–</p>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </>
      ) : (
        <Empty title={tr('Deine Sammlung ist leer')}>
          <p>{tr('Tipp auf „Produkte hinzufügen“ und trag mit + ein, was du hast – oder nimm den Kauf-Check mit der Nummer von der Packung.')}</p>
          <button type="button" class="btn btn-primary" onClick={() => setAdding(true)}>
            {tr('Produkte hinzufügen')}
          </button>
        </Empty>
      )}
      <Section
        title={tr('Wunschliste{0}', wishProducts.length ? ` (${wishProducts.length})` : '')}
        aside={
          <button type="button" class="btn btn-sm" onClick={() => setShop(true)}>
            <ShoppingCart aria-hidden="true" /> {tr('Einkaufsmodus')}
          </button>
        }
      >
        {wishProducts.length ? (
          <div class="card wish-card">
            <ul class="list">
              {wishProducts.map((p) => {
                const price = priceHint(p, rates);
                const rel = releaseOf(p.code);
                return (
                  <SwipeRow key={p.code} class="row" deleteLabel={tr('{0} von der Wunschliste nehmen', p.name)} onlyDelete onDelete={() => swipeUnwish(p.code)}>
                    <div class="row-main">
                      <span class="row-title">{nb(displayProductName(p, db))}</span>
                      <span class="row-sub">
                        {p.code} · {price ?? tr('Preis unbekannt')}
                      </span>
                      {rel && (
                        <span class={`release-tag ${rel.status}`}>
                          {rel.status === 'new' ? tr('Neu erschienen ({0})', dayMonth(rel.date)) : rel.days === 0 ? tr('Erscheint heute') : tr('Erscheint am {0}', dayMonth(rel.date))}
                        </span>
                      )}
                    </div>
                    <button type="button" class="buy-q" onClick={() => openCheck(p.code)} aria-label={tr('Soll ich {0} kaufen?', p.name)}>
                      {tr('Kaufen?')}
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" onClick={() => gotIt(p.code)} aria-label={tr('{0} gekauft: in die Sammlung', p.name)}>
                      {tr('Gekauft')}
                    </button>
                  </SwipeRow>
                );
              })}
            </ul>
            <div class="wish-total">
              <span>{tr('Summe Japan-Preis')}</span>
              <strong>
                {wishSum.jpy ? yen(wishSum.jpy) : '–'}
                {wishSum.jpy > 0 && wishConv && (
                  <small>
                    {' '}
                    ≈ {fmt(wishConv.eur)} € · {fmt(wishConv.thb)} ฿
                  </small>
                )}
              </strong>
            </div>
            {upcoming.length > 0 && (
              <button type="button" class="btn" onClick={toCalendar}>
                <CalendarPlus aria-hidden="true" /> {upcoming.length === 1 ? tr('Release-Termin') : tr('{0} Release-Termine', upcoming.length)} {tr('in den Kalender')}
              </button>
            )}
            <p class="fineprint">
              {tr('Japan-Verkaufspreis (Takara Tomy) laut Beyblade Wiki')}{wishSum.missing ? tr(', {0} ohne Preis', wishSum.missing) : ''}{tr('. In Thailand und Europa (Hasbro) weichen die Preise ab – als grober Richtwert zum Vergleichen.')}
              {rates && tr(' Kurs: EZB vom {0}.', fmtDate(new Date(`${rates.date}T12:00:00`)))}
            </p>
          </div>
        ) : (
          <p class="muted">{tr('Tippe im Lexikon unter „Karten“ auf den Stern, um Kreisel vorzumerken. Hier siehst du dann, was sie ungefähr kosten.')}</p>
        )}
      </Section>

      {limitedOn && (
        <button type="button" class="card limited-entry" onClick={openLimited} aria-haspopup="dialog">
          <Gem aria-hidden="true" />
          <span>
            <strong>{tr('Limitierte Ware')}</strong>
            <small>{limitedOpen ? (limitedOpen === 1 ? tr('1 Eintrag auf der Kaufliste') : tr('{0} Einträge auf der Kaufliste', limitedOpen)) : tr('Kaufliste für Sondermodelle und Event-Ware')}</small>
          </span>
          <ChevronRight class="check-cta-go" aria-hidden="true" />
        </button>
      )}

      <MetaGaps db={db} state={state} meta={meta} />
      <Advisor db={db} state={state} update={update} meta={meta} />
      <button type="button" class="card limited-entry trade-entry" onClick={openTrade} aria-haspopup="dialog">
        <ArrowLeftRight aria-hidden="true" />
        <span>
          <strong>{tr('Tauschen')}</strong>
          <small>{tr('Wer hat doppelt, was dem anderen fehlt?')}</small>
        </span>
        <ChevronRight class="check-cta-go" aria-hidden="true" />
      </button>
      {shop && <ShopMode db={db} state={state} update={update} meta={meta} onClose={() => setShop(false)} />}

      {unknownCodes.length > 0 && (
        <p class="fineprint">
          {tr('Nicht mehr in der Datenbank:')} {unknownCodes.join(', ')}{' '}
          <button type="button" class="link-btn" onClick={() => update((s) => ({ ...s, owned: Object.fromEntries(Object.entries(s.owned).filter(([c]) => !unknownCodes.includes(c))) }))}>
            {tr('entfernen')}
          </button>
        </p>
      )}

      {isAndroidBrowser() && (
        <Section title={tr('Android-App')}>
          <div class="card">
            <p class="muted">{tr('X-Planer gibt es auch als App für Android – mit Kamera-Scan, Teilen und ohne Browserleiste. Deine Daten nimmst du mit „Auf anderes Gerät“ mit.')}</p>
            <a class="btn btn-primary" href="https://github.com/snckz/beyblade-x-planer/releases/latest" target="_blank" rel="noopener noreferrer">
              {tr('App herunterladen (APK)')}
            </a>
          </div>
        </Section>
      )}

      <Section title={tr('Sprache')}>
        <LanguageSetting />
      </Section>

      <Section title={tr('Sichern')}>
        <div class="card">
          <BackupState status={backup} />
          <p class="muted">{tr('Deine Daten liegen auf diesem Gerät. Übertrag sie per QR-Code auf ein anderes Gerät oder sichere sie als Datei.')}</p>
          <p class="muted">{tr('Wenn du die App vom Home-Bildschirm entfernst oder die Website-Daten löschst, löscht das Gerät auch diese Daten. Sichere vorher als Datei.')}</p>
          <div class="btn-row">
            <button type="button" class="btn btn-primary" onClick={() => setTransfer(true)}>
              {tr('Auf anderes Gerät')}
            </button>
            <button type="button" class="btn" onClick={() => void doExport()}>
              {tr('Exportieren')}
            </button>
            <button type="button" class="btn" onClick={() => fileRef.current?.click()}>
              {tr('Importieren')}
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void doImport(e.currentTarget.files?.[0])} />
          </div>
          {msg && (
            <p class="muted" role="status">
              {msg}
            </p>
          )}
        </div>
      </Section>
      {transfer && <Transfer state={state} update={update} onClose={() => setTransfer(false)} />}
      {pendingRemove && (
        <ConfirmSheet
          title={tr('Aus der Sammlung entfernen?')}
          note={tr('Teile, die nur in diesem Produkt stecken, fehlen dann beim Kombinieren.')}
          confirmLabel={tr('Entfernen')}
          onConfirm={() => removeProduct(pendingRemove)}
          onClose={() => setPendingRemove(null)}
        >
          <p class="confirm-item">{nb(productName(pendingRemove))}</p>
          <p class="confirm-parts">
            <span>{pendingRemove}</span>
          </p>
        </ConfirmSheet>
      )}
      {pendingImport && (
        <ConfirmSheet
          title={tr('Daten ersetzen?')}
          note={tr('Sammlung, Kombos und Deck auf diesem Gerät werden durch die Datei ersetzt.')}
          confirmLabel={tr('Ersetzen')}
          icon={FileDown}
          onConfirm={() => {
            update(() => pendingImport);
            // Der eingespielte Stand liegt als Datei vor – er gilt damit als gesichert
            markBackedUp(pendingImport);
            setMsg(tr('Import erfolgreich.'));
          }}
          onClose={() => setPendingImport(null)}
        >
          <p class="confirm-parts">
            <span>{Object.keys(pendingImport.owned).length} {tr('Produkte')}</span>
            <span>{pendingImport.combos.length} {tr('Kombos')}</span>
          </p>
        </ConfirmSheet>
      )}
    </div>
  );
}
