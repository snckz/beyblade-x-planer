import { tr } from '../lib/i18n';
import { marketView } from '../lib/market';
import type { MarketItem, Product, Rates } from '../lib/types';

/**
 * Einschätzung einer limitierten Packung: wie man sie bekommt, was sie auf dem Zweitmarkt kostet und was das fürs
 * Kaufen heißt (lib/market.ts). Alle Angaben tragen Quelle und Datum; ohne belegte Daten erscheint nichts.
 */
export function MarketNote({ item, product, rates }: { item: MarketItem; product: Product; rates: Rates | null }) {
  const v = marketView(item, product, rates);
  const sources = [...item.sources, ...(item.resale ? [{ name: new URL(item.resale.url).hostname.replace(/^www\./, ''), url: item.resale.url }] : [])];
  return (
    <div class="market">
      <span class={`market-chip is-${v.access}`}>{v.label}</span>
      <span class="market-verdict">{v.verdict}</span>
      <span class="market-line">{v.note}</span>
      {v.resale && (
        <span class="market-line">
          {tr('Zweitmarkt:')} {v.resale}
          {v.factor ? ` · ${v.factor}` : ''} · {tr('Stand {0}', v.resaleDate)}
          {v.stale ? ` ${tr('(kann veraltet sein)')}` : ''}
        </span>
      )}
      <span class="market-line market-src">
        {sources.length === 1 ? tr('Quelle:') : tr('Quellen:')}{' '}
        {sources.map((src, i) => (
          <span key={src.url}>
            {i > 0 && ', '}
            <a href={src.url} target="_blank" rel="noopener noreferrer">
              {src.name}
            </a>
          </span>
        ))}
      </span>
    </div>
  );
}
