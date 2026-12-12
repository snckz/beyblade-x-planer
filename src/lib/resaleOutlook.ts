/**
 * Lohnt sich eine Packung zum Weiterverkaufen? Eine zweite Sicht neben der Deck-Bewertung (lib/rate.ts): Wer sie
 * schon hat oder fürs Deck nicht braucht, bekommt hier trotzdem eine Antwort. Gerechnet wird nur mit Belegtem –
 * Nachfrage aus den Turnier-Daten (meta.json), Verfügbarkeit und Zweitmarkt-Preis aus market.json. Ohne belegten
 * Preis gibt es kein „lohnt sich“, nur die Fakten dazu.
 */
import { tr, fmtNum } from './i18n';
import { FACTOR_HIGH, FACTOR_SOME, resaleDeal, resaleFactor } from './market';
import { META_SEEN, META_TOP, metaUsage, type MetaUsage } from './metaUsage';
import { rarityOf } from './rarity';
import type { Database, MarketItem, MetaFeed, Product, Rates } from './types';

/** good = deutlich über dem Kaufpreis · some = knapp darüber · poor = lohnt nicht · open = Preis nicht belegt */
export type ResaleCall = 'good' | 'some' | 'poor' | 'open';

export interface ResaleOutlook {
  call: ResaleCall;
  /** Urteil in einer Zeile */
  label: string;
  /** Nachfrage, Verfügbarkeit, Preis – je ein Satz */
  points: string[];
  /** meistgespieltes Teil der Packung (für Tests und Anzeige) */
  demand: MetaUsage | null;
}

/** Das im Turnier meistgespielte Teil der Packung – unabhängig davon, ob es schon in der Sammlung ist */
export function packDemand(db: Pick<Database, 'blades' | 'bits'>, meta: MetaFeed | null | undefined, items: Product[]): MetaUsage | null {
  let best: MetaUsage | null = null;
  for (const p of items) {
    for (const [kind, id] of [['blade', p.bladeId], ['ratchet', p.ratchetId], ['bit', p.bitId]] as const) {
      const u = id ? metaUsage(db, meta, kind, id) : null;
      if (u && u.decks > 0 && (!best || u.share > best.share)) best = u;
    }
  }
  return best;
}

const times = (f: number) => fmtNum(f, { maximumFractionDigits: f >= 10 ? 0 : 1 });
const percent = (f: number) => fmtNum((f - 1) * 100, { maximumFractionDigits: 0 });

export function resaleOutlook(
  db: Pick<Database, 'blades' | 'bits'>,
  meta: MetaFeed | null | undefined,
  items: Product[],
  item: MarketItem | undefined,
  price: { amount: number; cur: 'THB' | 'EUR' } | null | undefined,
  rates: Rates | null,
): ResaleOutlook {
  const product = items[0];
  const demand = packDemand(db, meta, items);
  const wanted = !!demand && demand.share >= META_SEEN;
  const limited = items.some((p) => rarityOf(p) === 'limited' || rarityOf(p) === 'ultra');
  // „Knapp“ heißt: belegt nicht frei zu kaufen – oder limitiert, solange nichts anderes belegt ist
  const scarce = item ? item.access !== 'easy' : limited;
  const points: string[] = [];

  if (demand && meta?.decksTotal) {
    points.push(
      demand.share >= META_TOP
        ? tr('Sehr gefragt: {0} steckt in {1} von {2} Siegerdecks.', demand.name, demand.decks, meta.decksTotal)
        : wanted
          ? tr('Gefragt: {0} steckt in {1} von {2} Siegerdecks.', demand.name, demand.decks, meta.decksTotal)
          : tr('Im Turnier kaum gespielt – Nachfrage kommt höchstens von Sammlern.'),
    );
  } else if (meta?.decksTotal) points.push(tr('Im Turnier kaum gespielt – Nachfrage kommt höchstens von Sammlern.'));

  points.push(
    item
      ? item.access === 'hard'
        ? tr('Nicht frei zu kaufen – wer ihn will, muss auf den Zweitmarkt.')
        : item.access === 'medium'
          ? tr('Nur über bestimmte Läden oder Events zu bekommen.')
          : tr('Regulär im Handel zu kaufen.')
      : limited
        ? tr('Limitierte Auflage – wie leicht sie zu bekommen ist, ist nicht belegt.')
        : tr('Normale Packung aus dem regulären Sortiment.'),
  );

  // Preis: zuerst gegen den eingetippten Ladenpreis, sonst gegen den Ladenpreis in Japan
  const deal = resaleDeal(price, item?.resale, rates);
  const ref = deal ? null : item?.resale && product ? resaleFactor(item.resale, product, rates) : null;
  const factor = deal ? deal.factor : ref;
  if (factor === null) {
    points.push(item?.resale ? tr('Zweitmarkt-Preis belegt – zum Vergleich fehlt ein Ladenpreis.') : tr('Kein belegter Zweitmarkt-Preis – was er beim Verkauf bringt, ist offen.'));
    const label =
      wanted && scarce
        ? tr('Gefragt und nicht überall zu haben – Preis nicht belegt')
        : wanted
          ? tr('Gefragt, aber regulär zu kaufen – Preis nicht belegt')
          : scarce
            ? tr('Sammlerstück – Preis nicht belegt')
            : tr('Zum Weiterverkaufen kaum interessant');
    return { call: wanted || scarce ? 'open' : 'poor', label, points, demand };
  }

  const base = deal ? tr('deinem Kaufpreis') : tr('dem Ladenpreis in Japan');
  points.push(
    factor >= 2
      ? tr('Zweitmarkt etwa {0}× über {1}.', times(factor), base)
      : factor >= 1
        ? tr('Zweitmarkt {0} % über {1}.', percent(factor), base)
        : tr('Zweitmarkt unter {0}.', base),
  );
  if (factor >= FACTOR_HIGH) return { call: 'good', label: tr('Gut zum Weiterverkaufen'), points, demand };
  if (factor >= FACTOR_SOME) return { call: 'some', label: tr('Weiterverkauf möglich, aber wenig Spielraum'), points, demand };
  return { call: 'poor', label: tr('Zum Weiterverkaufen nicht geeignet'), points, demand };
}
