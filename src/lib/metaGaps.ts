/**
 * Was fehlt für die Kombos, die Turniere gewinnen? Aus den Siegerdecks (meta.json) die meistgespielten Teile,
 * die nicht in der Sammlung sind – und die Packungen, in denen sie stecken. Anders als der Kaufberater (advisor.ts)
 * rechnet das hier nichts durch: Es zählt nur, was gespielt wird und was fehlt.
 */
import { ownedParts } from './data';
import { META_SEEN, partName, type PartKind } from './metaUsage';
import { groupKey } from './price';
import type { Database, MetaFeed, Product } from './types';

/** Ein Kauf, der fehlende Teile bringt */
export interface GapPack {
  /** Packung fürs Anzeigen und für den Kauf-Check (bei Sets und Random Boostern der erste Eintrag) */
  product: Product;
  /** fehlende Turnier-Teile in dieser Packung, das meistgespielte zuerst */
  parts: MissingRef[];
  /** Random Booster: das Teil steckt nur in so vielen der möglichen Inhalte (sonst null) */
  chance: { hits: number; of: number } | null;
}

export interface MissingRef {
  kind: PartKind;
  id: string;
  name: string;
  share: number;
}

/** Ein meistgespieltes Teil, das fehlt */
export interface MissingPart extends MissingRef {
  /** in so vielen Siegerdecks */
  decks: number;
  /** Packungen mit diesem Teil – die mit den meisten fehlenden Teilen zuerst, Random Booster zuletzt */
  packs: GapPack[];
}

/** Eine der meistgespielten Kombos und was dafür fehlt */
export interface ComboGap {
  bladeId: string;
  ratchetId: string | null;
  bitId: string;
  decks: number;
  share: number;
  missing: MissingRef[];
}

export interface MetaGaps {
  /** Siegerdecks, auf denen alles beruht */
  total: number;
  parts: MissingPart[];
  combos: ComboGap[];
}

const BUYABLE: Product['kind'][] = ['starter', 'booster', 'random-booster', 'set'];
const key = (kind: PartKind, id: string) => `${kind}:${id}`;
const KIND_ORDER: Record<PartKind, number> = { blade: 0, ratchet: 1, bit: 2 };
/** meistgespielt zuerst; bei Gleichstand Blade vor Ratchet vor Bit */
const byUse = (a: { kind: PartKind; id: string; decks: number }, b: { kind: PartKind; id: string; decks: number }) => b.decks - a.decks || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id.localeCompare(b.id);

/** Wie oft jedes Teil in den Siegerdecks steckt – ein Durchlauf über alle Kombos */
function usage(meta: MetaFeed): Map<string, { kind: PartKind; id: string; decks: number }> {
  const out = new Map<string, { kind: PartKind; id: string; decks: number }>();
  const add = (kind: PartKind, id: string, n: number) => {
    if (!id) return;
    const cur = out.get(key(kind, id));
    if (cur) cur.decks += n;
    else out.set(key(kind, id), { kind, id, decks: n });
  };
  for (const [k, n] of Object.entries(meta.counts ?? {})) {
    const [b = '', r = '', t = ''] = k.split('|');
    add('blade', b, n);
    add('ratchet', r, n);
    add('bit', t, n);
  }
  return out;
}

/**
 * @param topCombos so viele der meistgespielten Kombos werden geprüft
 * @param preferHasbro bei gleichem Inhalt die Hasbro-Packung zuerst nennen
 */
export function metaGaps(db: Database, meta: MetaFeed | null | undefined, owned: Record<string, number>, topCombos = 5, preferHasbro = false): MetaGaps | null {
  const total = meta?.decksTotal ?? 0;
  if (!meta?.counts || total <= 0) return null;
  const have = ownedParts(db, owned);
  const has = (kind: PartKind, id: string) => (kind === 'blade' ? have.blades : kind === 'ratchet' ? have.ratchets : have.bits).has(id);
  const use = usage(meta);
  const ref = (kind: PartKind, id: string): MissingRef => ({ kind, id, name: partName(db, kind, id), share: Math.min(1, (use.get(key(kind, id))?.decks ?? 0) / total) });

  const missing = [...use.values()].filter((u) => u.decks / total >= META_SEEN && !has(u.kind, u.id)).sort(byUse);
  const wanted = new Set(missing.map((u) => key(u.kind, u.id)));
  const partsOf = (p: Product): [PartKind, string][] => [
    ...(p.bladeId ? ([['blade', p.bladeId]] as [PartKind, string][]) : []),
    ...(p.ratchetId ? ([['ratchet', p.ratchetId]] as [PartKind, string][]) : []),
    ...(p.bitId ? ([['bit', p.bitId]] as [PartKind, string][]) : []),
  ];

  // Käufe: Sets und Random Booster als eine Packung
  const groups = new Map<string, Product[]>();
  for (const p of db.products) {
    if (!BUYABLE.includes(p.kind)) continue;
    const k = `${p.kind}:${groupKey(p)}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const packs: (GapPack & { weight: number; keys: Set<string>; hitsBy: Map<string, number> })[] = [];
  for (const members of groups.values()) {
    const head = members[0]!;
    const random = head.kind === 'random-booster';
    const hitsBy = new Map<string, number>();
    for (const m of members) for (const k of new Set(partsOf(m).map(([kind, id]) => key(kind, id)))) if (wanted.has(k)) hitsBy.set(k, (hitsBy.get(k) ?? 0) + 1);
    if (!hitsBy.size) continue;
    const parts = [...hitsBy.keys()].map((k) => use.get(k)!).sort(byUse);
    // Random Booster: nur mit der Chance gewichtet, das Teil zu ziehen
    const weight = parts.reduce((s, u) => s + u.decks * (random ? hitsBy.get(key(u.kind, u.id))! / members.length : 1), 0);
    packs.push({ product: head, parts: parts.map((u) => ref(u.kind, u.id)), chance: null, weight, keys: new Set(hitsBy.keys()), hitsBy });
  }
  const region = (p: Product) => ((p.region === 'hasbro') === preferHasbro ? 0 : 1);
  const isRandom = (p: Product) => (p.kind === 'random-booster' ? 1 : 0);
  packs.sort((a, b) => isRandom(a.product) - isRandom(b.product) || b.weight - a.weight || region(a.product) - region(b.product) || a.product.code.localeCompare(b.product.code));

  const parts: MissingPart[] = missing.map((u) => {
    const k = key(u.kind, u.id);
    return {
      ...ref(u.kind, u.id),
      decks: Math.min(u.decks, total),
      packs: packs
        .filter((p) => p.keys.has(k))
        .map((p) => ({ product: p.product, parts: p.parts, chance: p.product.kind === 'random-booster' ? { hits: p.hitsBy.get(k)!, of: groups.get(`random-booster:${groupKey(p.product)}`)!.length } : null })),
    };
  });

  const combos: ComboGap[] = Object.entries(meta.counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topCombos)
    .map(([k, n]) => {
      const [b = '', r = '', t = ''] = k.split('|');
      const need: [PartKind, string][] = [['blade', b], ...(r ? ([['ratchet', r]] as [PartKind, string][]) : []), ['bit', t]];
      return { bladeId: b, ratchetId: r || null, bitId: t, decks: n, share: n / total, missing: need.filter(([kind, id]) => id && !has(kind, id)).map(([kind, id]) => ref(kind, id)) };
    });

  return { total, parts, combos };
}
