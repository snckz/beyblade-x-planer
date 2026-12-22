import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Blade, ImageIndex, MarketFeed, MetaFeed, Rates } from './types';
import type { IdRegister } from './idRegister';

export interface AppCtx {
  images: ImageIndex;
  /** Wechselkurse für Preis-Hinweise (null, solange keine da sind) */
  rates: Rates | null;
  /** Anzeigename einer Blade – je nach Einstellung Takara Tomy oder Hasbro */
  bladeName: (b: Pick<Blade, 'name' | 'hasbroName'>) => string;
  hasbroNames: boolean;
  /** Öffnet die Detailseite einer Blade */
  openBlade: (bladeId: string) => void;
  /** Öffnet den Steckbrief eines Ratchets oder Bits */
  openPart: (kind: 'ratchet' | 'bit', id: string) => void;
  /** Zeigt das Foto eines Teils groß an (Standard: Blade) */
  openImage: (id: string, kind?: ImageKind) => void;
  /** „Kaufen?“ – öffnet den Kauf-Check direkt mit Bewertung für diese Packung */
  /** Kauf-Check öffnen: mit der Bewertung dieser Packung, ohne Code auf der Startseite – oder gleich mit der Kamera */
  openCheck: (code?: string, start?: 'live') => void;
  /** Öffnet die Kaufliste für limitierte Ware (versteckter Bereich) */
  openLimited: () => void;
  /** Fenster „Tauschen“ öffnen (Sammlungen vergleichen) */
  openTrade: () => void;
  /** wie oft ein Produkt in der Sammlung ist */
  ownedCount: (code: string) => number;
  /** mitgelieferte Barcodes: Barcode → Produktcode (leer, solange nicht geladen) */
  barcodes: Record<string, string>;
  /** zentrales ID-Register (andere Schreibweisen, alte IDs) – null, solange nicht geladen */
  register: IdRegister | null;
  /** Turnier-Meta (Siegerdecks) – null, solange nicht geladen */
  meta: MetaFeed | null;
  /** Einschätzung limitierter Packungen (Zugang, Zweitmarkt) – null, solange nicht geladen */
  market: MarketFeed | null;
}

export type ImageKind = 'blade' | 'bit' | 'ratchet';

export const AppContext = createContext<AppCtx>({ images: { source: '', blades: {} }, rates: null, bladeName: (b) => b.name, hasbroNames: false, openBlade: () => {}, openPart: () => {}, openImage: () => {}, openCheck: () => {}, openLimited: () => {}, openTrade: () => {}, ownedCount: () => 0, barcodes: {}, register: null, meta: null, market: null });

export const useApp = () => useContext(AppContext);
