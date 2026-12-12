/**
 * Einschätzung limitierter Packungen (public/data/market.json): Wie schwer sind sie zu bekommen, und was kosten sie
 * auf dem Zweitmarkt? Die App zeigt nur belegte Angaben mit Quelle und Datum. Gepflegt werden sie vom wöchentlichen
 * Daten-Abgleich (docs/markt-daten.md). Fehlt eine Angabe, steht nichts da – es wird nichts geschätzt.
 */
import { tr, fmtNum, fmtDate, lang } from './i18n';
import type { MarketAccess, MarketFeed, MarketItem, MarketResale, Product, Rates } from './types';

export const EMPTY_MARKET: MarketFeed = { updatedAt: '', items: [] };

export const ACCESS_LABEL: Record<MarketAccess, string> = {
  easy: tr('Leicht zu bekommen'),
  medium: tr('Nur über bestimmte Läden'),
  hard: tr('Schwer zu bekommen'),
};

/** Ab so vielen Tagen gilt ein Zweitmarkt-Preis als möglicherweise veraltet */
export const RESALE_STALE_DAYS = 120;
/** Zweitmarkt ab diesem Vielfachen des Ladenpreises: „deutlich teurer“ */
export const FACTOR_HIGH = 1.5;
/** … und ab diesem: „etwas teurer“ */
export const FACTOR_SOME = 1.1;

export const marketFor = (feed: MarketFeed | null | undefined, code: string): MarketItem | undefined => feed?.items.find((i) => i.code === code);

/** Betrag in Euro – null, wenn der Kurs fehlt */
export function toEur(amount: number, cur: MarketResale['cur'], rates: Rates | null): number | null {
  if (cur === 'EUR') return amount;
  const rate = cur === 'JPY' ? rates?.JPY : cur === 'THB' ? rates?.THB : rates?.USD;
  return rate && rate > 0 ? amount / rate : null;
}

const SIGN: Record<MarketResale['cur'], string> = { JPY: '¥', USD: '$', EUR: '€', THB: '฿' };
const money = (amount: number, cur: MarketResale['cur']) => {
  const n = fmtNum(amount, { maximumFractionDigits: 0 });
  return cur === 'JPY' ? `¥${n}` : `${n} ${SIGN[cur]}`;
};

/** Wie viel teurer als im Laden (Zweitmarkt-Untergrenze ÷ Japan-Ladenpreis) – null, wenn eines von beidem fehlt */
export function resaleFactor(resale: MarketResale | undefined, product: Pick<Product, 'priceJpy'> | undefined, rates: Rates | null): number | null {
  if (!resale || !product?.priceJpy) return null;
  const low = toEur(resale.low, resale.cur, rates);
  const retail = toEur(product.priceJpy, 'JPY', rates);
  return low && retail ? low / retail : null;
}

const date = (iso: string) => fmtDate(new Date(`${iso}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' });

/** Betrag aus Euro in eine andere Währung – null, wenn der Kurs fehlt */
function fromEur(eur: number, cur: MarketResale['cur'], rates: Rates | null): number | null {
  if (cur === 'EUR') return eur;
  const rate = cur === 'JPY' ? rates?.JPY : cur === 'THB' ? rates?.THB : rates?.USD;
  return rate && rate > 0 ? eur * rate : null;
}

/** Kaufen im Laden gegen Verkaufen auf dem Zweitmarkt – alle Beträge in der Währung des Ladenpreises */
export interface ResaleDeal {
  cur: 'THB' | 'EUR';
  /** eingetippter Ladenpreis */
  buy: number;
  /** Zweitmarkt-Untergrenze */
  sell: number;
  /** Obergrenze, wenn eine Spanne belegt ist */
  sellHigh?: number;
  /** sell − buy: vor Gebühren und Versand */
  diff: number;
  /** sell ÷ buy */
  factor: number;
  basis: MarketResale['basis'];
  /** Datum des Zweitmarkt-Preises, ausgeschrieben */
  date: string;
  /** Preis älter als RESALE_STALE_DAYS */
  stale: boolean;
}

/**
 * Was bringt der Kauf zum eingetippten Ladenpreis, gemessen am belegten Zweitmarkt-Preis? Gerechnet wird nur mit dem
 * Preis aus market.json und den geladenen Kursen – ohne beides gibt es keinen Vergleich (null), nichts wird geschätzt.
 */
export function resaleDeal(price: { amount: number; cur: 'THB' | 'EUR' } | null | undefined, resale: MarketResale | undefined, rates: Rates | null, now = Date.now()): ResaleDeal | null {
  if (!price || !(price.amount > 0) || !resale) return null;
  const to = (amount: number) => {
    const eur = toEur(amount, resale.cur, rates);
    return eur === null ? null : fromEur(eur, price.cur, rates);
  };
  const sell = to(resale.low);
  if (sell === null) return null;
  const high = resale.high && resale.high > resale.low ? to(resale.high) : null;
  return {
    cur: price.cur,
    buy: price.amount,
    sell,
    ...(high !== null ? { sellHigh: high } : {}),
    diff: sell - price.amount,
    factor: sell / price.amount,
    basis: resale.basis,
    date: date(resale.asOf),
    stale: now - Date.parse(`${resale.asOf}T12:00:00`) > RESALE_STALE_DAYS * 86400000,
  };
}

export interface MarketView {
  access: MarketAccess;
  label: string;
  /** Begründung, wie man die Packung bekommt */
  note: string;
  /** „Angebote ab 98 $ (≈ 90 €)“ – fehlt ohne Zweitmarkt-Angabe */
  resale?: string;
  /** „etwa 6× Ladenpreis“ */
  factor?: string;
  /** Datum des Zweitmarkt-Preises, ausgeschrieben */
  resaleDate?: string;
  /** Preis älter als RESALE_STALE_DAYS */
  stale: boolean;
  /** Ein Satz: Was heißt das fürs Kaufen? */
  verdict: string;
}

export function marketView(item: MarketItem, product: Pick<Product, 'priceJpy'> | undefined, rates: Rates | null, now = Date.now()): MarketView {
  const r = item.resale;
  const view: MarketView = { access: item.access, label: ACCESS_LABEL[item.access], note: lang === 'en' && item.noteEn ? item.noteEn : item.note, stale: false, verdict: '' };
  const how =
    item.access === 'easy'
      ? tr('Limitiert, aber regulär zu kaufen – kein Grund, einen Aufpreis zu zahlen.')
      : item.access === 'medium'
        ? tr('Nicht überall zu haben – zum Ladenpreis mitnehmen, wenn du ihn willst.')
        : tr('Nicht frei zu kaufen – ohne Glück bleibt nur der Zweitmarkt.');
  if (!r) return { ...view, verdict: how };

  const eur = r.cur === 'EUR' ? null : toEur(r.low, r.cur, rates);
  const span = r.high && r.high > r.low ? `${money(r.low, r.cur)} – ${money(r.high, r.cur)}` : r.basis === 'asking' ? tr('ab {0}', money(r.low, r.cur)) : money(r.low, r.cur);
  view.resale = `${r.basis === 'asking' ? tr('Angebote') : tr('Verkauft für')} ${span}${eur ? ` (≈ ${fmtNum(eur, { maximumFractionDigits: 0 })} €)` : ''}`;
  view.resaleDate = date(r.asOf);
  view.stale = now - Date.parse(`${r.asOf}T12:00:00`) > RESALE_STALE_DAYS * 86400000;
  const f = resaleFactor(r, product, rates);
  if (f !== null) view.factor = f >= 2 ? tr('etwa {0}× Ladenpreis', fmtNum(f, { maximumFractionDigits: f >= 10 ? 0 : 1 })) : f >= 1 ? tr('+{0} % zum Ladenpreis', fmtNum((f - 1) * 100, { maximumFractionDigits: 0 })) : tr('unter dem Ladenpreis');
  const value =
    f === null
      ? ''
      : f >= FACTOR_HIGH
        ? tr('Auf dem Zweitmarkt deutlich teurer als im Laden.')
        : f >= FACTOR_SOME
          ? tr('Auf dem Zweitmarkt etwas teurer als im Laden.')
          : tr('Auf dem Zweitmarkt kaum teurer als im Laden – als Wertanlage lohnt er sich nicht.');
  return { ...view, verdict: value ? `${how} ${value}` : how };
}
