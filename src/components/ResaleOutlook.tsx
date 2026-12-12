import { tr } from '../lib/i18n';
import type { ResaleOutlook as Outlook } from '../lib/resaleOutlook';
import type { ComponentChildren } from 'preact';

/**
 * Zweite Sicht im Kauf-Check: Lohnt sich die Packung zum Weiterverkaufen? Urteil in einer Zeile, darunter Nachfrage,
 * Verfügbarkeit und Preis (lib/resaleOutlook.ts). `children`: die belegte Einschätzung mit Quellen (MarketNote).
 */
export function ResaleOutlook({ outlook, children }: { outlook: Outlook; children?: ComponentChildren }) {
  return (
    <section class="card resale-card" aria-label={tr('Weiterverkauf')}>
      <h3 class="resale-head">{tr('Weiterverkauf')}</h3>
      <p class={`resale-call is-${outlook.call}`}>{outlook.label}</p>
      <ul class="resale-points">
        {outlook.points.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {children}
      <p class="fineprint">{tr('Aus Turnier-Daten und belegten Preisen abgeleitet. Gebühren und Versand sind nicht eingerechnet.')}</p>
    </section>
  );
}
