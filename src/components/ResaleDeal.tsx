import { tr, fmtNum } from '../lib/i18n';
import type { ResaleDeal as Deal } from '../lib/market';

const whole = (n: number) => fmtNum(n, { maximumFractionDigits: 0 });

/**
 * Kaufen und Verkaufen nebeneinander: der eingetippte Ladenpreis gegen den belegten Zweitmarkt-Preis (lib/market.ts),
 * darunter der Unterschied. Der Zweitmarkt-Preis ist ein Richtwert – Gebühren und Versand sind nicht abgezogen.
 */
export function ResaleDeal({ deal }: { deal: Deal }) {
  const sym = deal.cur === 'THB' ? '฿' : '€';
  const money = (n: number) => `${whole(n)} ${sym}`;
  const sell = deal.sellHigh ? `${whole(deal.sell)} – ${money(deal.sellHigh)}` : deal.basis === 'asking' ? tr('ab {0}', money(deal.sell)) : money(deal.sell);
  const up = deal.diff >= 0;
  const diff = up
    ? deal.factor >= 2
      ? tr('+{0} über deinem Kaufpreis (etwa {1}×)', money(deal.diff), fmtNum(deal.factor, { maximumFractionDigits: deal.factor >= 10 ? 0 : 1 }))
      : tr('+{0} über deinem Kaufpreis (+{1} %)', money(deal.diff), whole((deal.factor - 1) * 100))
    : tr('{0} unter deinem Kaufpreis – im Laden zahlst du mehr, als der Zweitmarkt verlangt.', money(-deal.diff));
  return (
    <div class="deal" role="group" aria-label={tr('Kaufen und Verkaufen im Vergleich')}>
      <div class="deal-cell">
        <span class="deal-label">{tr('Kaufen')}</span>
        <strong>{money(deal.buy)}</strong>
        <small>{tr('dein Preis im Laden')}</small>
      </div>
      <div class="deal-cell">
        <span class="deal-label">{tr('Verkaufen')}</span>
        <strong>{sell}</strong>
        <small>{deal.basis === 'asking' ? tr('Angebote auf dem Zweitmarkt') : tr('Verkäufe auf dem Zweitmarkt')}</small>
      </div>
      <p class={`deal-diff ${up ? 'is-up' : 'is-down'}`}>{diff}</p>
      <p class="fineprint">
        {deal.basis === 'asking' ? tr('Laufende Angebote vom {0}, keine erzielten Verkäufe.', deal.date) : tr('Erzielte Verkäufe vom {0}.', deal.date)}
        {deal.stale ? ` ${tr('(kann veraltet sein)')}` : ''} {tr('Gebühren und Versand gehen beim Verkaufen noch ab.')}
      </p>
    </div>
  );
}
