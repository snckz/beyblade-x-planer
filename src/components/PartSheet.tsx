import { tr, trData } from '../lib/i18n';
import { useState } from 'preact/hooks';
import type { Database, MetaFeed } from '../lib/types';
import { TYPE_LABEL } from '../lib/analysis';
import { useApp } from '../lib/context';
import { bitText, mm } from '../lib/lexicon';
import { metaUsage, pct } from '../lib/metaUsage';
import { displayProductName } from '../lib/names';
import { bitTraits, ratchetTraits } from '../lib/traits';
import { useRelease } from '../lib/useRelease';
import { BitImage, RatchetImage } from './BitImage';
import { SteckbriefFrame, TraitList, TYPE_ICON } from './Steckbrief';
import { UnverifiedMark } from './ui';
import { ArrowUpRight, BadgeCheck, BookOpen, Boxes, Check, ChevronRight, CircleAlert, Cog, Hash, Package, Ruler, Shuffle, Trophy } from 'lucide-preact';

export type SheetPart = 'ratchet' | 'bit';

interface Props {
  db: Database;
  kind: SheetPart;
  id: string;
  onClose: () => void;
  /** „Im Kombo-Planer nutzen“: dieses Teil in die aktuelle Kombo setzen */
  onUse: (kind: SheetPart, id: string) => void;
  meta?: MetaFeed | null;
}

/** So viele Packungen zeigt die Liste zunächst – häufige Teile stecken in über 30. */
const PACKS_SHOWN = 4;

/**
 * Steckbrief eines Ratchets oder Bits – derselbe Aufbau wie bei der Blade (DetailSheet): Foto und Name, Kennzahlen,
 * Details, die Packungen mit „Kaufen?“, Besonderheiten und der Weg in den Kombo-Planer. Nur, was die Daten belegen.
 */
export function PartSheet({ db, kind, id, onClose, onUse, meta = null }: Props) {
  const { images, openCheck, openImage, ownedCount } = useApp();
  const { rel } = useRelease(db);
  const [allPacks, setAllPacks] = useState(false);
  const ratchet = kind === 'ratchet' ? db.ratchets.find((r) => r.id === id) : undefined;
  const bit = kind === 'bit' ? db.bits.find((b) => b.id === id) : undefined;
  if (!ratchet && !bit) return null;

  const name = bit ? bit.name : id;
  /** Ganze Bezeichnung für Vorlese-Texte und Hinweise: „Ratchet 3-60“, „Bit Bound Spike“ */
  const label = `${bit ? 'Bit' : 'Ratchet'} ${name}`;
  const release = rel.part(bit ? 'bits' : 'ratchets', id);
  const usage = metaUsage(db, meta, kind, id);
  const wiki = bit ? images.bits?.[id] : images.ratchets?.[id];
  const traits = bit ? bitTraits(db, bit, meta) : ratchetTraits(db, ratchet!, meta);
  const lead = bit ? bitText(bit) : ratchet!.contacts !== null ? tr('Die erste Zahl ist die Anzahl der Zacken, die zweite die Höhe in Zehntel-Millimetern.') : null;

  // Packungen mit diesem Teil – die aus der eigenen Sammlung zuerst
  const packs = db.products.filter((p) => (bit ? p.bitId : p.ratchetId) === id);
  const sorted = [...packs.filter((p) => ownedCount(p.code) > 0), ...packs.filter((p) => ownedCount(p.code) <= 0)];
  const shown = allPacks ? sorted : sorted.slice(0, PACKS_SHOWN);
  const have = packs.reduce((n, p) => n + ownedCount(p.code), 0);
  const packCount = packs.length === 1 ? tr('1 Packung') : tr('{0} Packungen', packs.length);

  const TypeIcon = bit ? TYPE_ICON[bit.type] : null;
  const art = bit ? <BitImage bit={bit} size="card" /> : <RatchetImage ratchet={ratchet!} size="card" />;

  return (
    <SteckbriefFrame onClose={onClose}>
      <header class={`sb-hero sb-hero-part${bit ? ` aura-${bit.type}` : ''}`}>
        <div class="sb-hero-art">
          {wiki?.thumb ? (
            <button type="button" class="sb-part-zoom" onClick={() => openImage(id, kind)} aria-label={tr('{0}: Bild vergrößern', label)}>
              {art}
            </button>
          ) : (
            art
          )}
        </div>
        <div class="sb-hero-text">
          <span class="sb-line">{bit ? 'Bit' : 'Ratchet'}</span>
          <h2 id="sheet-title" class="sb-name">
            {name} <UnverifiedMark show={!!bit?.uncertain} />
          </h2>
          {bit && TypeIcon ? (
            <span class="sb-type">
              <TypeIcon aria-hidden="true" />
              {TYPE_LABEL[bit.type]}
            </span>
          ) : (
            <p class="sb-alt">{tr('Mittelteil zwischen Blade und Bit')}</p>
          )}
        </div>
      </header>

      <dl class="sb-stats">
        {bit ? (
          <div class="sb-stat">
            <Hash aria-hidden="true" />
            <dt>{tr('Kürzel')}</dt>
            <dd>{bit.id}</dd>
          </div>
        ) : (
          <>
            <div class="sb-stat">
              <Cog aria-hidden="true" />
              <dt>{tr('Zacken')}</dt>
              <dd>{ratchet!.contacts ?? '–'}</dd>
            </div>
            <div class="sb-stat">
              <Ruler aria-hidden="true" />
              <dt>{tr('Höhe')}</dt>
              <dd>{mm(ratchet!.heightMm)} mm</dd>
            </div>
          </>
        )}
        {usage && (
          <div class="sb-stat">
            <Trophy aria-hidden="true" />
            <dt>{tr('der Siegerdecks')}</dt>
            <dd>{pct(usage.share)}</dd>
          </div>
        )}
        {bit && (
          <div class="sb-stat">
            <Package aria-hidden="true" />
            <dt>{packs.length === 1 ? tr('Packung') : tr('Packungen')}</dt>
            <dd>{packs.length}</dd>
          </div>
        )}
      </dl>

      <section class="sb-card" aria-labelledby="details-h">
        <h3 id="details-h" class="sheet-h">
          {tr('Details')}
        </h3>
        <dl class="sb-rows">
          <div class="sb-row">
            <Boxes aria-hidden="true" />
            <dt>{tr('In deiner Sammlung')}</dt>
            <dd>
              {have > 0 ? (
                <span class="sb-status sb-have ok">
                  <Check aria-hidden="true" />
                  {tr('{0}× vorhanden', have)}
                </span>
              ) : (
                tr('Noch nicht')
              )}
            </dd>
          </div>
          {ratchet && (
            <div class="sb-row">
              <Package aria-hidden="true" />
              <dt>{tr('Enthalten in')}</dt>
              <dd>{packs.length ? packCount : tr('Noch in keiner Packung')}</dd>
            </div>
          )}
          {release.status === 'announced' && (
            <div class="sb-row">
              <CircleAlert aria-hidden="true" />
              <dt>Release</dt>
              <dd>
                <span class="sb-status">
                  {tr('Angekündigt –')} {trData(release.reason)}
                </span>
              </dd>
            </div>
          )}
          {bit && (
            <div class="sb-row">
              {bit.uncertain ? <CircleAlert aria-hidden="true" /> : <BadgeCheck aria-hidden="true" />}
              <dt>{tr('Datenstatus')}</dt>
              <dd>
                <span class={`sb-status${bit.uncertain ? '' : ' ok'}`}>
                  {!bit.uncertain && <Check aria-hidden="true" />}
                  {bit.uncertain ? tr('Ungeprüft') : tr('Geprüft')}
                </span>
              </dd>
            </div>
          )}
        </dl>
      </section>

      {packs.length > 0 && (
        <section class="sb-card" aria-labelledby="products-h">
          <h3 id="products-h" class="sheet-h">
            {tr('Produkte')}
          </h3>
          <ul class="sb-products">
            {shown.map((p) => (
              <li key={p.code}>
                <span class="sb-code">{p.code.startsWith('TBA') ? tr('neu') : p.code}</span>
                <span class="sb-product-name">{displayProductName(p, db)}</span>
                <button
                  type="button"
                  class={`sb-buy${ownedCount(p.code) ? ' have' : ''}`}
                  onClick={() => openCheck(p.code)}
                  aria-label={ownedCount(p.code) ? tr('{0}: hast du schon', p.name) : tr('Soll ich {0} kaufen?', p.name)}
                >
                  <span>
                    {ownedCount(p.code) ? (
                      <>
                        <Check aria-hidden="true" /> {tr('Hab ich')}
                      </>
                    ) : (
                      tr('Kaufen?')
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {packs.length > PACKS_SHOWN && (
            <button type="button" class="btn btn-sm sb-more" aria-expanded={allPacks} onClick={() => setAllPacks((v) => !v)}>
              {allPacks ? tr('Weniger zeigen') : tr('Alle {0} Packungen zeigen', packs.length)}
            </button>
          )}
        </section>
      )}

      {(lead || traits.length > 0) && (
        <section class="sb-card" aria-labelledby="traits-h">
          <h3 id="traits-h" class="sheet-h">
            {tr('Besonderheiten')}
          </h3>
          {lead && <p class="sb-lead">{lead}</p>}
          <TraitList traits={traits} />
        </section>
      )}

      <div class="sb-actions">
        {release.status === 'confirmed' ? (
          <button type="button" class="sb-cta" onClick={() => onUse(kind, id)}>
            <Shuffle aria-hidden="true" />
            <span>{tr('Im Kombo-Planer nutzen')}</span>
            <ChevronRight aria-hidden="true" />
          </button>
        ) : (
          <p class="fineprint">
            {tr('Im Kombo-Planer wählbar, sobald')} {label} {tr('erschienen und geprüft ist.')}
          </p>
        )}
        {wiki && (
          <a class="sb-wiki" href={wiki.page} target="_blank" rel="noopener noreferrer">
            <BookOpen aria-hidden="true" />
            {tr('Im Beyblade Wiki')}
            <ArrowUpRight aria-hidden="true" />
          </a>
        )}
      </div>
      {wiki && (
        <a class="credit" href={wiki.page} target="_blank" rel="noopener noreferrer">
          {tr('Bild: Beyblade Wiki')} <ArrowUpRight aria-hidden="true" />
        </a>
      )}
    </SteckbriefFrame>
  );
}
