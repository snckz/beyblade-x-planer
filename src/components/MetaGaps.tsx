import { tr, fmtDate } from '../lib/i18n';
import { useMemo, useState } from 'preact/hooks';
import { useApp } from '../lib/context';
import { metaGaps, type GapPack, type MissingPart } from '../lib/metaGaps';
import { META_TOP, comboName, pct } from '../lib/metaUsage';
import { nb } from '../lib/analysis';
import type { UserState } from '../lib/storage';
import type { Database, MetaFeed } from '../lib/types';
import { ProductList } from './ProductList';
import { Section } from './ui';
import { Check } from 'lucide-preact';

/** so viele fehlende Teile stehen sofort da, der Rest hinter „Alle zeigen“ */
const PARTS_SHOWN = 3;
/** so viele Packungen je Teil */
const PACKS_SHOWN = 2;

/**
 * Sammlung: welche Teile aus den Siegerdecks noch fehlen und in welcher Packung sie stecken (lib/metaGaps.ts).
 * Antippen einer Packung öffnet den Kauf-Check – dort stehen Urteil, Preis und Wunschliste.
 */
export function MetaGaps({ db, state, meta }: { db: Database; state: UserState; meta?: MetaFeed | null }) {
  const { openCheck } = useApp();
  const [all, setAll] = useState(false);
  const gaps = useMemo(() => {
    // Gleicher Inhalt als Takara- und Hasbro-Packung: zuerst die Sorte, die man selbst meist kauft (wie im Kaufberater)
    const mine = db.products.filter((p) => (state.owned[p.code] ?? 0) > 0);
    return metaGaps(db, meta, state.owned, 5, mine.filter((p) => p.region === 'hasbro').length > mine.length / 2);
  }, [db, meta, state.owned]);
  if (!gaps) return null;
  const parts = all ? gaps.parts : gaps.parts.slice(0, PARTS_SHOWN);

  const note = (part: MissingPart, pack: GapPack) => {
    const also = pack.parts.filter((x) => !(x.kind === part.kind && x.id === part.id)).map((x) => x.name);
    const bits = [pack.chance ? tr('Zufall: in {0} von {1} möglichen Kreiseln', pack.chance.hits, pack.chance.of) : '', also.length ? tr('bringt auch {0}', also.join(', ')) : ''].filter(Boolean);
    return bits.join(' · ') || undefined;
  };

  return (
    <Section title={tr('Fehlt fürs Turnier')}>
      <div class="card glass stack-sm gaps">
        {gaps.parts.length ? (
          <>
            <p class="muted">{tr('Diese Teile stecken in vielen der {0} Siegerdecks und fehlen in deiner Sammlung. Darunter die Packungen, in denen sie drin sind.', gaps.total)}</p>
            <ol class="gap-parts">
              {parts.map((part) => {
                const packs = part.packs.slice(0, PACKS_SHOWN);
                return (
                  <li key={`${part.kind}:${part.id}`}>
                    <div class="gap-head">
                      <strong>{part.name}</strong>
                      <span class={`meta-tag${part.share >= META_TOP ? ' top' : ''}`}>{tr('in {0} der Siegerdecks', pct(part.share))}</span>
                    </div>
                    {packs.length ? (
                      <ProductList db={db} list={packs.map((p) => p.product)} onPick={(p) => openCheck(p.code)} note={(p) => note(part, packs.find((x) => x.product.code === p.code)!)} />
                    ) : (
                      <p class="muted">{tr('Steckt in keiner Packung, die die App kennt.')}</p>
                    )}
                    {part.packs.length > PACKS_SHOWN && <p class="fineprint">{tr('Auch in {0} weiteren Packungen.', part.packs.length - PACKS_SHOWN)}</p>}
                  </li>
                );
              })}
            </ol>
            {gaps.parts.length > PARTS_SHOWN && (
              <button type="button" class="btn btn-sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
                {all ? tr('Weniger zeigen') : tr('Alle {0} fehlenden Teile zeigen', gaps.parts.length)}
              </button>
            )}
          </>
        ) : (
          <p class="muted">{tr('Dir fehlt kein Teil, das im Turnier regelmäßig gespielt wird.')}</p>
        )}

        <h3 class="gap-title">{tr('Die meistgespielten Kombos')}</h3>
        <ul class="gap-combos">
          {gaps.combos.map((c) => (
            <li key={`${c.bladeId}|${c.ratchetId ?? ''}|${c.bitId}`} class={c.missing.length ? '' : 'is-done'}>
              <span class="gap-combo-name">
                {nb(comboName(db, c))} <small>{pct(c.share)}</small>
              </span>
              <span class="gap-combo-state">
                {c.missing.length ? (
                  tr('fehlt: {0}', c.missing.map((m) => m.name).join(', '))
                ) : (
                  <>
                    <Check aria-hidden="true" /> {tr('alle Teile da')}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p class="fineprint">
          {tr('Gezählt wird, wie oft ein Teil in Siegerdecks steckt – nicht, wie gut es zu deinem Deck passt. Das rechnet der Kaufberater aus.')}
          {meta?.updatedAt && tr(' Turnier-Daten vom {0}.', fmtDate(new Date(`${meta.updatedAt.slice(0, 10)}T12:00:00`)))}
        </p>
      </div>
    </Section>
  );
}
