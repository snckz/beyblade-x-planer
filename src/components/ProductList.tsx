import { tr } from '../lib/i18n';
import type { Database, Product } from '../lib/types';
import { contentLabel } from '../lib/data';
import { groupKey } from '../lib/price';
import { displayName, displayProductName, regionLabel } from '../lib/names';
import { nb } from '../lib/analysis';
import { BeyImage } from './BeyImage';

/**
 * Trefferliste kaufbarer Packungen zum Antippen – im Kauf-Check und in der Kaufberatung für limitierte Ware.
 * `note`: kurzer Zusatz hinter dem Code (z. B. „hast du schon“).
 */
export function ProductList({ db, list, onPick, note }: { db: Database; list: Product[]; onPick: (p: Product) => void; note?: (p: Product) => string | undefined }) {
  if (!list.length) return <p class="muted">{tr('Nichts gefunden.')}</p>;
  // Sets mit mehreren Kreiseln: alle Kreisel nennen, nicht nur den ersten
  const title = (p: Product) => {
    if (p.kind === 'random-booster' && groupKey(p) !== p.code) return tr('{0} Random Booster (Inhalt zufällig)', groupKey(p));
    if (p.kind !== 'set') return nb(displayProductName(p, db));
    const members = db.products.filter((x) => x.kind === 'set' && groupKey(x) === groupKey(p));
    if (members.length < 2) return nb(displayProductName(p, db));
    // Kreisel beim Namen nennen, lose Ratchets/Bits (Einträge ohne Blade) nur zählen
    const names = members.flatMap((x) => {
      const b = db.blades.find((bl) => bl.id === x.bladeId);
      return b ? [displayName(b)] : [];
    });
    const loose = contentLabel(members.filter((x) => !x.bladeId));
    return tr('{0} Set: {1}', groupKey(p), [...names, ...(loose ? [loose] : [])].join(' + '));
  };
  return (
    <ul class="list">
      {list.map((p) => (
        <li key={p.code}>
          <button type="button" class="row row-btn" onClick={() => onPick(p)}>
            {p.bladeId && <BeyImage bladeId={p.bladeId} type={db.blades.find((b) => b.id === p.bladeId)?.type ?? 'balance'} size="sm" alt="" zoomable={false} />}
            <span class="row-main">
              <span class="row-title">{title(p)}</span>
              <span class="row-sub">
                <span class={`region-tag ${p.region === 'hasbro' ? 'hasbro' : 'takara'}`}>{regionLabel(p)}</span> {p.code}
                {note?.(p) && <span class="row-note"> · {note(p)}</span>}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
