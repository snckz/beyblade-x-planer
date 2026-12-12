import { tr } from '../lib/i18n';
import { useRef, useState } from 'preact/hooks';
import type { Database, Product } from '../lib/types';
import type { UserState } from '../lib/storage';
import { newId } from '../lib/storage';
import { CUR_SIGN, LIMITED_CURS, LIMITED_MAX, LIMITED_NAME_MAX, LIMITED_NOTE_MAX, formatLimitedPrice, limitedProducts, openLimited, type LimitedCur, type LimitedItem } from '../lib/limited';
import { setLimitedUnlocked, UNLOCK_TAPS } from '../lib/limitedUnlock';
import { purchaseCodes } from '../lib/data';
import { parsePrice, priceHint } from '../lib/price';
import { RARITY_LABEL, rarityOf } from '../lib/rarity';
import { marketFor } from '../lib/market';
import { displayProductName, regionLabel } from '../lib/names';
import { nb } from '../lib/analysis';
import { useModal } from '../lib/useModal';
import { useApp } from '../lib/context';
import { showUndo } from '../lib/undo';
import { BeyImage } from './BeyImage';
import { MarketNote } from './MarketNote';
import { ProductList } from './ProductList';
import { SwipeRow } from './SwipeRow';
import { Check, Plus, ScanBarcode } from 'lucide-preact';
import { searchPurchases } from '../lib/photo';

interface Props {
  db: Database;
  state: UserState;
  update: (fn: (s: UserState) => UserState) => void;
  onClose: () => void;
}

interface Draft {
  /** gesetzt: ein vorhandener Eintrag wird geändert */
  id: string | null;
  name: string;
  price: string;
  cur: LimitedCur;
  note: string;
}
const EMPTY_DRAFT: Draft = { id: null, name: '', price: '', cur: 'EUR', note: '' };
/** So viele Treffer zeigt die Kaufberatung höchstens */
const ADVICE_MAX = 20;

/**
 * Kaufliste für limitierte Ware im eigenen Fenster (versteckter Bereich, siehe lib/limitedUnlock.ts):
 * oben die Kaufberatung (Code eintippen oder Barcode scannen → Bewertung im Kauf-Check), dann die Liste, darunter ein eigener Eintrag (Name, Preis, Notiz) und die limitierten Packungen, die die App kennt.
 * Packungen aus der App wandern mit „Gekauft“ in die Sammlung; eigene Einträge werden abgehakt und bleiben stehen.
 */
export default function LimitedList({ db, state, update, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useModal(ref, onClose, { animate: true });
  const { rates, openCheck, market } = useApp();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  const items = state.limited;
  const known = limitedProducts(db);
  const product = (code: string) => db.products.find((p) => p.code === code);
  const title = (i: LimitedItem) => {
    const p = i.code ? product(i.code) : undefined;
    return p ? displayProductName(p, db) : (i.name ?? i.code ?? '');
  };
  const setItems = (fn: (list: LimitedItem[]) => LimitedItem[]) => update((s) => ({ ...s, limited: fn(s.limited) }));

  const remove = (i: LimitedItem) => {
    const at = items.findIndex((x) => x.id === i.id);
    setItems((list) => list.filter((x) => x.id !== i.id));
    if (draft.id === i.id) setDraft(EMPTY_DRAFT);
    showUndo(tr('„{0}“ von der Limitiert-Liste genommen', title(i)), () => setItems((list) => (list.some((x) => x.id === i.id) ? list : [...list.slice(0, at), i, ...list.slice(at)])));
  };
  const toggleKnown = (code: string) =>
    setItems((list) => (list.some((x) => x.code === code) ? list.filter((x) => x.code !== code) : list.length >= LIMITED_MAX ? list : [...list, { id: newId(), code }]));
  /** Packung aus der App gekauft: in die Sammlung (ein Set als Ganzes), von dieser Liste und der Wunschliste herunter */
  const bought = (i: LimitedItem) => {
    const p = product(i.code!);
    const codes = p ? purchaseCodes(db.products, p) : [i.code!];
    update((s) => ({
      ...s,
      limited: s.limited.filter((x) => x.id !== i.id),
      wishlist: s.wishlist.filter((c) => !codes.includes(c)),
      owned: { ...s.owned, ...Object.fromEntries(codes.map((c) => [c, (s.owned[c] ?? 0) + 1])) },
    }));
  };
  const toggleBought = (i: LimitedItem) =>
    setItems((list) =>
      list.map((x) => {
        if (x.id !== i.id) return x;
        const { bought: was, ...rest } = x;
        return was ? rest : { ...rest, bought: true };
      }),
    );

  const edit = (i: LimitedItem) => {
    setError('');
    setDraft({ id: i.id, name: i.name ?? '', price: i.price ? String(i.price.amount).replace('.', ',') : '', cur: i.price?.cur ?? draft.cur, note: i.note ?? '' });
    nameRef.current?.focus();
  };
  const save = (e: Event) => {
    e.preventDefault();
    const name = draft.name.replace(/\s+/g, ' ').trim();
    if (!name) return setError(tr('Bitte einen Namen eintragen.'));
    let price: LimitedItem['price'];
    if (draft.price.trim()) {
      const amount = parsePrice(draft.price);
      if (amount === null) return setError(tr('Preis nicht erkannt – z. B. „1290“ oder „12,50“'));
      price = { amount, cur: draft.cur };
    }
    const note = draft.note.replace(/\s+/g, ' ').trim();
    const fields = { name, ...(price ? { price } : {}), ...(note ? { note } : {}) };
    if (!draft.id && items.length >= LIMITED_MAX) return setError(tr('Die Liste ist voll.'));
    setItems((list) => (draft.id ? list.map((x) => (x.id === draft.id ? { id: x.id, ...fields, ...(x.bought ? { bought: true } : {}) } : x)) : [...list, { id: newId(), ...fields }]));
    setError('');
    setDraft({ ...EMPTY_DRAFT, cur: draft.cur });
  };
  const cancelEdit = () => {
    setError('');
    setDraft({ ...EMPTY_DRAFT, cur: draft.cur });
  };
  const hide = () => {
    setLimitedUnlocked(false);
    close();
  };

  /** Zusatz in der Trefferliste der Kaufberatung: limitiert? schon in der Sammlung? */
  const adviceNote = (p: Product) => {
    const rarity = rarityOf(p);
    const parts = [rarity === 'limited' || rarity === 'ultra' ? RARITY_LABEL[rarity] : '', (state.owned[p.code] ?? 0) > 0 ? tr('hast du schon') : ''].filter(Boolean);
    return parts.length ? parts.join(' · ') : undefined;
  };

  const open = openLimited(items);
  return (
    <div ref={ref} class="live shop limited" role="dialog" aria-modal="true" aria-label={tr('Limitierte Ware')} tabIndex={-1}>
      <div class="live-bar">
        <span class="live-title">{tr('Limitierte Ware')}</span>
        <button type="button" class="btn btn-sm btn-primary" onClick={close}>
          {tr('Fertig')}
        </button>
      </div>

      <div class="shop-body stack">
        <section class="section">
          <div class="section-head">
            <h2>{tr('Kaufberatung')}</h2>
          </div>
          <div class="card limited-advice">
            <div class="limited-advice-row">
              <label class="shop-input">
                <span class="sr-only">{tr('Packung eintippen')}</span>
                <input
                  type="search"
                  value={query}
                  onInput={(e) => setQuery(e.currentTarget.value)}
                  placeholder={tr('Code oder Name, z. B. BX-00')}
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellcheck={false}
                />
              </label>
              <button type="button" class="btn btn-primary" onClick={() => openCheck(undefined, 'live')}>
                <ScanBarcode aria-hidden="true" /> {tr('Scannen')}
              </button>
            </div>
            {query.trim().length >= 2 ? (
              <ProductList db={db} list={searchPurchases(query, db, ADVICE_MAX)} onPick={(p) => openCheck(p.code)} note={adviceNote} />
            ) : (
              <p class="fineprint">{tr('Code oder Namen eintippen oder den Barcode auf der Packung scannen – du bekommst sofort die Bewertung: kaufen oder nicht. Bei limitierten Packungen steht die Einschätzung dabei.')}</p>
            )}
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <h2>{tr('Kaufliste{0}', open ? ` (${open})` : '')}</h2>
          </div>
          {items.length ? (
            <div class="card wish-card">
              <ul class="list">
                {items.map((i) => {
                  const p = i.code ? product(i.code) : undefined;
                  const blade = p ? db.blades.find((b) => b.id === p.bladeId) : undefined;
                  const label = title(i);
                  return (
                    <SwipeRow key={i.id} class={`row${i.bought ? ' is-bought' : ''}`} deleteLabel={tr('{0} von der Limitiert-Liste nehmen', label)} onlyDelete onDelete={() => remove(i)}>
                      {blade && <BeyImage bladeId={blade.id} type={blade.type} size="sm" alt="" zoomable={false} />}
                      {i.code ? (
                        <div class="row-main">
                          <span class="row-title">{nb(label)}</span>
                          <span class="row-sub">
                            {p ? `${RARITY_LABEL[rarityOf(p)]} · ${i.code} · ${priceHint(p, rates) ?? tr('Preis unbekannt')}` : `${i.code} · ${tr('nicht mehr in der Datenbank')}`}
                          </span>
                        </div>
                      ) : (
                        <button type="button" class="row-main limited-edit" onClick={() => edit(i)} aria-label={tr('{0} ändern', label)}>
                          <span class="row-title">{label}</span>
                          <span class="row-sub">
                            {tr('Eigener Eintrag')}
                            {i.price ? ` · ${formatLimitedPrice(i.price)}` : ''}
                          </span>
                          {i.note && <span class="row-note">{i.note}</span>}
                        </button>
                      )}
                      {/* Eigene Zeile, sobald es neben Foto und Text eng wird (styles.css) */}
                      <div class="limited-actions">
                        {i.code && p && (
                          <button type="button" class="buy-q" onClick={() => openCheck(i.code!)} aria-label={tr('Soll ich {0} kaufen?', label)}>
                            {tr('Kaufen?')}
                          </button>
                        )}
                        {i.code ? (
                          <button type="button" class="btn btn-ghost btn-sm" onClick={() => bought(i)} aria-label={tr('{0} gekauft: in die Sammlung', label)}>
                            {tr('Gekauft')}
                          </button>
                        ) : (
                          <button type="button" class={`btn btn-ghost btn-sm${i.bought ? ' on' : ''}`} onClick={() => toggleBought(i)} aria-pressed={!!i.bought} aria-label={tr('{0} gekauft', label)}>
                            {i.bought && <Check aria-hidden="true" />} {tr('Gekauft')}
                          </button>
                        )}
                      </div>
                      {p && marketFor(market, p.code) && <MarketNote item={marketFor(market, p.code)!} product={p} rates={rates} />}
                    </SwipeRow>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p class="muted">{tr('Noch nichts vorgemerkt. Trag unten ein, was du kaufen willst – oder wähl eine limitierte Packung aus der App.')}</p>
          )}
        </section>

        <section class="section">
          <div class="section-head">
            <h2>{draft.id ? tr('Eintrag ändern') : tr('Eigener Eintrag')}</h2>
          </div>
          <form class="card limited-form" onSubmit={save} noValidate>
            <label class="field">
              <span class="field-label">{tr('Name')}</span>
              <input
                ref={nameRef}
                type="text"
                value={draft.name}
                maxLength={LIMITED_NAME_MAX}
                placeholder={tr('z. B. Sondermodell vom Turnier')}
                onInput={(e) => setDraft({ ...draft, name: e.currentTarget.value })}
                autocomplete="off"
                enterkeyhint="next"
              />
            </label>
            <div class="limited-price">
              <label class="field">
                <span class="field-label">{tr('Preis')}</span>
                <input type="text" inputMode="decimal" value={draft.price} placeholder={tr('wenn bekannt')} onInput={(e) => setDraft({ ...draft, price: e.currentTarget.value })} autocomplete="off" enterkeyhint="next" />
              </label>
              <div class="segmented" role="group" aria-label={tr('Währung')}>
                {LIMITED_CURS.map((c) => (
                  <button key={c} type="button" class={draft.cur === c ? 'on' : ''} aria-pressed={draft.cur === c} aria-label={c} onClick={() => setDraft({ ...draft, cur: c })}>
                    {CUR_SIGN[c]}
                  </button>
                ))}
              </div>
            </div>
            <label class="field">
              <span class="field-label">{tr('Notiz')}</span>
              <input type="text" value={draft.note} maxLength={LIMITED_NOTE_MAX} placeholder={tr('z. B. wo und wann es das gibt')} onInput={(e) => setDraft({ ...draft, note: e.currentTarget.value })} autocomplete="off" enterkeyhint="done" />
            </label>
            {error && (
              <p class="price-bad" role="alert">
                {error}
              </p>
            )}
            <div class="btn-row">
              <button type="submit" class="btn btn-primary">
                {draft.id ? tr('Speichern') : tr('Auf die Liste')}
              </button>
              {draft.id && (
                <button type="button" class="btn" onClick={cancelEdit}>
                  {tr('Abbrechen')}
                </button>
              )}
            </div>
          </form>
        </section>

        <section class="section">
          <div class="section-head">
            <h2>{tr('Limitierte Packungen in der App')}</h2>
          </div>
          {known.length ? (
            <ul class="list add-list">
              {known.map((p) => {
                const on = items.some((x) => x.code === p.code);
                const have = state.owned[p.code] ?? 0;
                const blade = db.blades.find((b) => b.id === p.bladeId);
                const name = displayProductName(p, db);
                return (
                  <li key={p.code} class={`row${on ? ' row-own' : ''}`}>
                    {blade && <BeyImage bladeId={blade.id} type={blade.type} size="sm" alt="" zoomable={false} />}
                    <div class="row-main">
                      <span class="row-title">{nb(name.replace(/^(Starter|Booster|Set|Random Booster)\s+/, ''))}</span>
                      <span class="row-sub">
                        <span class={`region-tag ${p.region === 'hasbro' ? 'hasbro' : 'takara'}`}>{regionLabel(p)}</span> {p.code} · {RARITY_LABEL[rarityOf(p)]}
                        {have > 0 && ` · ${tr('hab ich')}`}
                      </span>
                    </div>
                    <button type="button" class={`btn btn-sm${on ? ' btn-primary' : ''}`} onClick={() => toggleKnown(p.code)} aria-pressed={on} aria-label={on ? tr('{0} von der Limitiert-Liste nehmen', name) : tr('{0} auf die Limitiert-Liste', name)}>
                      {on ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />} {on ? tr('Auf der Liste') : tr('Merken')}
                    </button>
                    {marketFor(market, p.code) && <MarketNote item={marketFor(market, p.code)!} product={p} rates={rates} />}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p class="muted">{tr('Die App kennt gerade keine limitierten Packungen.')}</p>
          )}
          {known.length > 0 && <p class="fineprint">{tr('Einschätzung und Zweitmarkt-Preise kommen aus dem wöchentlichen Daten-Abgleich, immer mit Quelle und Datum. Wo nichts steht, gibt es noch keine belegten Angaben. Zweitmarkt-Preise sind Richtwerte, keine Zusage.')}</p>}
        </section>

        <p class="fineprint">
          {tr('Dieser Bereich ist versteckt. Er erscheint, wenn du {0}-mal schnell auf das Logo oben tippst.', UNLOCK_TAPS)}{' '}
          <button type="button" class="link-btn" onClick={hide}>
            {tr('Wieder verstecken')}
          </button>
        </p>
      </div>
    </div>
  );
}
