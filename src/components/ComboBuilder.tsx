import { activeDeckId, deckName, deckSlots, restoreInDecks } from '../lib/decks';
import { tr, trData } from '../lib/i18n';
import { CompareCombos } from './CompareCombos';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Combo, Database, MetaFeed } from '../lib/types';
import { improveCombo, type Improvement } from '../lib/improve';
import { metaOpponents } from '../lib/battle';
import type { UserState } from '../lib/storage';
import { newId } from '../lib/storage';
import { analyze, nb, resolveCombo } from '../lib/analysis';
import { ownedParts } from '../lib/data';
import { Empty, Section, TypeChip } from './ui';
import { BladePhoto } from './BeyImage';
import { PartField } from './PartPicker';
import { Check, Scale, Sparkles } from 'lucide-preact';
import { ComboNow, Performance, Verdict } from './ComboResult';
import { SwipeRow } from './SwipeRow';
import { showUndo } from '../lib/undo';
import { useRelease } from '../lib/useRelease';
import { lockedParts } from '../lib/release';

interface Props {
  db: Database;
  state: UserState;
  update: (fn: (s: UserState) => UserState) => void;
  presetBladeId?: string;
  presetRatchetId?: string;
  presetBitId?: string;
  /** Vorgabe ergänzt die bisherige Auswahl, statt sie zu ersetzen */
  presetKeep?: boolean;
  /** Kennung der Vorgabe: eine Vorgabe wird nur einmal übernommen, danach gilt die eigene Auswahl. */
  presetKey?: number;
  /** aktuelle Turnier-Kombos – Gegner für „Kombo verbessern“ */
  meta?: MetaFeed | null;
}

// Angefangene Auswahl überlebt den Tab-Wechsel (die Komponente wird beim Wechsel abgebaut).
let draft = { bladeId: '', ratchetId: '', bitId: '' };
let usedPreset = 0;

export function ComboBuilder({ db, state, update, presetBladeId, presetRatchetId, presetBitId, presetKeep = false, presetKey = 0, meta = null }: Props) {
  const parts = useMemo(() => ownedParts(db, state.owned), [db, state.owned]);
  const hasCollection = parts.blades.size > 0;
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [start] = useState(() => {
    if (presetKey && presetKey !== usedPreset) {
      usedPreset = presetKey;
      // Nur ein Teil vorgegeben (Steckbrief von Ratchet oder Bit): Die übrige Auswahl bleibt stehen.
      if (presetKeep) return { ...draft, ...(presetRatchetId ? { ratchetId: presetRatchetId } : {}), ...(presetBitId ? { bitId: presetBitId } : {}) };
      return { bladeId: presetBladeId ?? '', ratchetId: presetRatchetId ?? '', bitId: presetBitId ?? '' };
    }
    return draft;
  });
  const [bladeId, setBladeId] = useState(start.bladeId);
  const [ratchetId, setRatchetId] = useState(start.ratchetId);
  const [bitId, setBitId] = useState(start.bitId);
  useEffect(() => {
    draft = { bladeId, ratchetId, bitId };
  }, [bladeId, ratchetId, bitId]);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);

  const useOwned = onlyOwned && hasCollection;
  // Wählbar sind nur freigegebene Teile (zentraler Freigabestatus, lib/release.js) – Angekündigtes steht im Lexikon.
  const { rel, play } = useRelease(db);
  const blades = useMemo(
    () => play.blades.filter((b) => !useOwned || parts.blades.has(b.id)).sort((a, b) => a.name.localeCompare(b.name)),
    [play, useOwned, parts.blades],
  );
  const ratchets = play.ratchets.filter((r) => !useOwned || parts.ratchets.has(r.id));
  const bits = useMemo(
    () => play.bits.filter((b) => !useOwned || parts.bits.has(b.id)).sort((a, b) => a.id.localeCompare(b.id)),
    [play, useOwned, parts.bits],
  );
  // Vorgabe (z. B. „Im Planer verwenden“, Direktlink) mit gesperrtem Teil: nicht übernehmen, sondern sagen warum
  const blocked = lockedParts(rel, start).map((x) => {
    const item = x.kind === 'blades' ? db.blades.find((b) => b.id === x.id) : null;
    return `${item ? item.name : x.id} (${trData(rel.part(x.kind, x.id).reason)})`;
  });

  // Auswahl nur gelten lassen, wenn sie in den (ggf. gefilterten) Listen vorkommt.
  const blade = blades.find((b) => b.id === bladeId);
  const bladeSel = blade ? bladeId : '';
  const ratchetSel = ratchets.some((r) => r.id === ratchetId) ? ratchetId : '';
  const bitSel = bits.some((b) => b.id === bitId) ? bitId : '';
  const integrated = !!blade?.integratedRatchet;
  const combo: Combo | null =
    bladeSel && bitSel ? { id: '', bladeId: bladeSel, bitId: bitSel, ratchetId: integrated ? undefined : ratchetSel || undefined } : null;
  const resolved = combo ? resolveCombo(db, combo) : null;
  const result = resolved ? analyze(resolved) : null;

  // „Kombo verbessern“: erst auf Knopfdruck rechnen, bei jeder Änderung der Kombo wieder zuklappen
  // „Vergleichen“ im Ergebnis öffnet den Vergleich weiter unten mit dieser Kombo (Zähler als Auslöser).
  const [compareSignal, setCompareSignal] = useState(0);
  const [improveOpen, setImproveOpen] = useState(false);
  const comboKey = combo ? `${combo.bladeId}|${combo.ratchetId ?? ''}|${combo.bitId}|${useOwned}` : '';
  useEffect(() => setImproveOpen(false), [comboKey]);
  const improvements = useMemo<Improvement[] | null>(() => {
    if (!improveOpen || !combo) return null;
    const { opponents } = metaOpponents(db, meta);
    const pool = useOwned
      ? { ratchets: [...parts.ratchets.keys()].filter((id) => rel.selectable('ratchets', id)), bits: [...parts.bits.keys()].filter((id) => rel.selectable('bits', id)) }
      : {
          ratchets: play.ratchets.map((r) => r.id),
          bits: play.bits.map((b) => b.id),
          owned: hasCollection ? { ratchets: new Set(parts.ratchets.keys()), bits: new Set(parts.bits.keys()) } : undefined,
        };
    // Abhängigkeit über comboKey (Kombo + Filter), damit nicht bei jedem Rendern neu gerechnet wird
    // Vorschläge aus der Turnier-Meta können andere Teile enthalten – nur Freigegebenes anbieten
    return improveCombo(db, combo, opponents, pool, meta).filter((s) => lockedParts(rel, s.combo).length === 0);
  }, [improveOpen, comboKey, db, meta, parts]);
  const apply = (c: Combo) => {
    setRatchetId(c.ratchetId ?? '');
    setBitId(c.bitId);
  };

  const save = () => {
    if (!combo || !result?.valid) return;
    const c: Combo = { ...combo, id: newId(), name: name.trim() || undefined };
    update((s) => ({ ...s, combos: [c, ...s.combos] }));
    setName('');
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const random = () => {
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    const b = pick(blades);
    const t = pick(bits);
    const r = pick(ratchets);
    if (!b || !t) return;
    setBladeId(b.id);
    setBitId(t.id);
    setRatchetId(b.integratedRatchet ? '' : (r?.id ?? ''));
  };

  return (
    <div class="stack">
      <Section
        title={tr('Kombo bauen')}
        aside={
          <button type="button" class="btn btn-ghost" onClick={random} disabled={!blades.length || !bits.length}>
            {tr('Zufall')}
          </button>
        }
      >
        <div class="card builder">
          {hasCollection && (
            <label class="toggle">
              <input type="checkbox" checked={onlyOwned} onChange={(e) => setOnlyOwned(e.currentTarget.checked)} />
              <span>{tr('Nur Teile aus meiner Sammlung')}</span>
            </label>
          )}
          {blocked.length > 0 && bladeId === start.bladeId && ratchetId === start.ratchetId && bitId === start.bitId && (
            <p class="fineprint" role="status">
              {tr('Noch nicht im Kombo-Planer:')} {blocked.join(', ')}{tr('. Sobald es erschienen und geprüft ist, kannst du es hier wählen.')}
            </p>
          )}
          <div class="layers">
            <PartField kind="blade" label="Blade" blades={blades} value={bladeSel} onChange={setBladeId} counts={useOwned ? parts.blades : undefined} />
            <PartField
              kind="ratchet"
              label="Ratchet"
              ratchets={ratchets}
              value={integrated ? '' : ratchetSel}
              onChange={setRatchetId}
              disabled={integrated}
              disabledText={tr('In Blade integriert')}
              counts={useOwned ? parts.ratchets : undefined}
            />
            <PartField kind="bit" label="Bit" bits={bits} value={bitSel} onChange={setBitId} counts={useOwned ? parts.bits : undefined} />
          </div>
          {useOwned && !blades.length && <p class="muted">{tr('In deiner Sammlung sind noch keine Blades.')}</p>}
        </div>
      </Section>

      {result && resolved ? (
        <div class="result-stack" aria-live="polite">
          <ComboNow resolved={resolved} result={result}>
            <div class="result-actions">
              <div class="result-actions-row">
                <button type="button" class={`btn improve-btn${improveOpen ? ' on' : ''}`} onClick={() => setImproveOpen((o) => !o)} aria-expanded={improveOpen}>
                  <Sparkles aria-hidden="true" /> {improveOpen ? tr('Vorschläge zu') : tr('Verbessern')}
                </button>
                <button type="button" class="btn" onClick={() => setCompareSignal((n) => n + 1)}>
                  <Scale aria-hidden="true" /> {tr('Vergleichen')}
                </button>
              </div>
              {improveOpen && improvements && (
                <div class="improve" aria-live="polite">
                  {improvements.length ? (
                    <ul class="improve-list">
                      {improvements.map((s) => (
                        <li key={s.label} class="improve-item">
                          <div class="improve-main">
                            <span class="improve-label">{nb(s.label)}</span>
                            <span class="improve-change">{s.change}</span>
                            <span class="improve-why">
                              {s.gain > 0 && <span class="improve-tag good">+{s.gain} {tr('gegen Turnier-Kombos')}</span>}
                              {s.fixes.length > 0 && <span class="improve-tag fix">{tr('behebt:')} {s.fixes.map((f) => f.split(':')[0]).join(', ')}</span>}
                              {s.metaDecks >= 3 && <span class="improve-tag meta">{tr('im Turnier')} {s.metaDecks}{tr('× gespielt')}</span>}
                            </span>
                            {s.missing.length > 0 && <span class="improve-missing">{tr('Fehlt dir noch:')} {s.missing.join(', ')}</span>}
                          </div>
                          <button type="button" class="btn btn-sm btn-primary" onClick={() => apply(s.combo)}>
                            {tr('Übernehmen')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p class="muted">{tr('Mit')} {useOwned ? tr('deinen Teilen') : tr('den verfügbaren Teilen')} {tr('ist diese Blade so schon gut aufgestellt – ich finde keine klar bessere Ratchet/Bit-Kombination.')}</p>
                  )}
                  <p class="fineprint">{tr('Gerechnet gegen')} {meta?.combos?.length ? tr('die aktuellen Turnier-Kombos') : tr('typische Gegner')}{tr('. Blade bleibt gleich – getauscht werden nur Ratchet und Bit.')}</p>
                </div>
              )}
              <div class="save-row">
                <input
                  type="text"
                  placeholder={tr('Name (optional)')}
                  maxLength={40}
                  value={name}
                  onInput={(e) => setName(e.currentTarget.value)}
                  aria-label={tr('Name der Kombo')}
                />
                <button type="button" class="btn btn-primary" onClick={save} disabled={!result.valid}>
                  {saved ? <><Check aria-hidden="true" /> {tr('Gespeichert')}</> : tr('Speichern')}
                </button>
              </div>
            </div>
          </ComboNow>
          <Performance result={result} weightG={resolved.blade.weightG} />
          <Verdict result={result} />
        </div>
      ) : (
        <Empty title={tr('Wähle Blade, Ratchet und Bit')}>{tr('Dann siehst du Typ, Profil und Hinweise zu deiner Kombo.')}</Empty>
      )}

      <CompareCombos db={db} initial={combo ? { bladeId: combo.bladeId, ratchetId: combo.ratchetId, bitId: combo.bitId } : undefined} openSignal={compareSignal} />
      <SavedCombos db={db} state={state} update={update} />
    </div>
  );
}

function SavedCombos({ db, state, update }: Props) {
  const { rel } = useRelease(db);
  if (!state.combos.length) return null;
  const slots = deckSlots(state);
  const activeAt = Math.max(0, slots.findIndex((d) => d.id === activeDeckId(state)));
  const toggleDeck = (id: string) =>
    update((s) => {
      if (s.deck.includes(id)) return { ...s, deck: s.deck.filter((d) => d !== id) };
      if (s.deck.length >= 3) return s;
      return { ...s, deck: [...s.deck, id] };
    });
  // Löschen nur per Wischen (Papierkorb wie in iOS) – genau diese Kennung, mit „Rückgängig“
  const remove = (id: string) => update((s) => ({ ...s, combos: s.combos.filter((c) => c.id !== id), deck: s.deck.filter((d) => d !== id) }));
  /** Weggewischt: sofort löschen, mit „Rückgängig“ (Kombo an alter Stelle, wieder im Deck, falls dort Platz ist) */
  const swipeRemove = (c: Combo, title: string) => {
    const at = state.combos.findIndex((x) => x.id === c.id);
    const deckAt = state.deck.indexOf(c.id);
    // Stand der übrigen Decks vor dem Löschen – „Rückgängig“ legt die Kombo auch dort wieder hinein
    const decksBefore = deckSlots(state);
    remove(c.id);
    showUndo(tr('Kombo „{0}“ gelöscht', title), () =>
      update((s) => {
        if (s.combos.some((x) => x.id === c.id)) return s;
        const combos = [...s.combos.slice(0, at), c, ...s.combos.slice(at)];
        const deck = deckAt >= 0 && s.deck.length < 3 && !s.deck.includes(c.id) ? [...s.deck.slice(0, deckAt), c.id, ...s.deck.slice(deckAt)] : s.deck;
        return restoreInDecks({ ...s, combos, deck }, c.id, decksBefore);
      }),
    );
  };
  return (
    <Section title={tr('Gespeichert ({0})', state.combos.length)}>
      {slots.length > 1 && <p class="muted saved-deck-hint">{tr('„+ Deck“ legt die Kombo in das aktive Deck: {0}. Umschalten kannst du unter Battle.', deckName(slots[activeAt]!, activeAt))}</p>}
      <ul class="list saved-list">
        {state.combos.map((c) => {
          const r = resolveCombo(db, c);
          const a = r ? analyze(r) : null;
          const inDeck = state.deck.includes(c.id);
          // Gespeichert bleibt gespeichert – enthält die Kombo inzwischen gesperrte Teile, nur kennzeichnen
          const locked = lockedParts(rel, c).length > 0;
          return (
            <SwipeRow key={c.id} class="row saved-row" deleteLabel={tr('Kombo {0} löschen', c.name ?? (a ? a.label : '')).replace(/\s+/g, ' ')} onlyDelete onDelete={() => swipeRemove(c, c.name ?? (a ? a.label : tr('Unbekannte Teile')))}>
              {r && (
                <span class={`saved-art aura-${a!.type}`}>
                  <BladePhoto blade={r.blade} alt="" variant="card" />
                </span>
              )}
              <div class="row-main">
                <span class="row-title">{c.name ?? (a ? nb(a.label) : tr('Unbekannte Teile'))}</span>
                {c.name && a && <span class="row-sub">{nb(a.label)}</span>}
                {r && a && (
                  <span class="saved-badges">
                    <span class="mini-badge">{r.blade.line}</span>
                    <TypeChip type={a.type} />
                  </span>
                )}
                {locked && <span class="row-sub">{tr('Enthält noch nicht freigegebene Teile')}</span>}
              </div>
              <button
                type="button"
                class={`chip${inDeck ? ' chip-on' : ''}`}
                onClick={() => toggleDeck(c.id)}
                disabled={!inDeck && state.deck.length >= 3}
                aria-pressed={inDeck}
              >
                {inDeck ? tr('Im Deck') : tr('+ Deck')}
              </button>
            </SwipeRow>
          );
        })}
      </ul>
    </Section>
  );
}
