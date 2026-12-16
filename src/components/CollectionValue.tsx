import { tr, fmtNum } from '../lib/i18n';
import { useMemo } from 'preact/hooks';
import { collectionValue } from '../lib/collectionValue';
import { useApp } from '../lib/context';
import { useLimitedUnlocked } from '../lib/limitedUnlock';
import type { UserState } from '../lib/storage';
import type { Database } from '../lib/types';
import { ProductList } from './ProductList';
import { Section } from './ui';

const euro = (n: number) => `${fmtNum(n, { maximumFractionDigits: 0 })} €`;

/**
 * Sammlung: was sie gekostet hat und was sie ungefähr wert ist (lib/collectionValue.ts). Jede Zeile sagt, für wie
 * viele Packungen sie gilt. Der Zweitmarkt steht nur bei eingeschaltetem Bereich „Limitierte Ware“.
 */
export function CollectionValue({ db, state }: { db: Database; state: UserState }) {
  const { rates, market, openCheck } = useApp();
  const unlocked = useLimitedUnlocked();
  const v = useMemo(() => collectionValue(db, state.owned, state.shopPrices, market, rates), [db, state.owned, state.shopPrices, market, rates]);
  if (!v.packs) return null;
  // Ohne Preis: Stückzahl für die Überschrift, jede Packung einmal zum Antippen (Random Booster teilen sich einen Preis)
  const unpricedPacks = v.unpriced.reduce((n, p) => n + p.count, 0);
  const unpricedList = useMemo(() => [...new Set(v.unpriced.map((p) => p.code))].flatMap((code) => db.products.find((x) => x.code === code) ?? []), [db, v]);
  const of = (n: number) => (n === v.packs ? tr('für alle {0} Packungen', v.packs) : tr('für {0} von {1} Packungen', n, v.packs));
  return (
    <Section title={tr('Kosten und Wert')}>
      <div class="card glass value-card">
        <dl class="value-rows">
          <div>
            <dt>{tr('Bezahlt')}</dt>
            <dd>{v.paid.packs ? euro(v.paid.eur) : '–'}</dd>
            <dd class="value-note">{v.paid.packs ? tr('eingetragen {0}', of(v.paid.packs)) : tr('Noch kein Preis eingetragen – das geht im Kauf-Check bei jeder Packung.')}</dd>
          </div>
          <div>
            <dt>{tr('Neupreis')}</dt>
            <dd>{v.retail.packs ? euro(v.retail.eur) : '–'}</dd>
            <dd class="value-note">{v.retail.packs ? tr('Ladenpreis in Japan bzw. den USA, bekannt {0}', of(v.retail.packs)) : rates ? tr('Zu diesen Packungen ist kein Ladenpreis bekannt.') : tr('Ohne Wechselkurse lässt sich der Neupreis nicht umrechnen.')}</dd>
          </div>
          {unlocked && v.resale.packs > 0 && (
            <div>
              <dt>{tr('Zweitmarkt')}</dt>
              <dd>{tr('ab {0}', euro(v.resale.eur))}</dd>
              <dd class="value-note">
                {v.resale.packs === 1 ? tr('belegter Preis für 1 Packung') : tr('belegte Preise für {0} Packungen', v.resale.packs)}
                {v.resalePaid !== null && tr(' – dafür bezahlt: {0}', euro(v.resalePaid))}
              </dd>
            </div>
          )}
        </dl>
        {unpricedPacks > 0 && (
          <details class="value-missing">
            <summary>{unpricedPacks === 1 ? tr('Bei 1 Packung fehlt dein Preis') : tr('Bei {0} Packungen fehlt dein Preis', unpricedPacks)}</summary>
            <p class="muted">{tr('Antippen und im Kauf-Check eintragen, was du bezahlt hast.')}</p>
            <ProductList db={db} list={unpricedList} onPick={(p) => openCheck(p.code)} />
          </details>
        )}
        {v.paidNoRate > 0 && <p class="fineprint">{tr('Preise in Baht lassen sich ohne Wechselkurse nicht umrechnen – sie fehlen in der Summe.')}</p>}
        <p class="fineprint">
          {tr('Bezahlt sind die Preise aus dem Kauf-Check. Der Neupreis ist ein Richtwert für neue Ware; Gebrauchtes bringt meist weniger.')}
          {unlocked && v.resale.packs > 0 && tr(' Zweitmarkt: der untere belegte Preis je Packung – Gebühren und Versand gehen noch ab.')}
        </p>
      </div>
    </Section>
  );
}
