// Live-Kamera, die nach einem Code sucht – für den QR-Code beim Tausch-Vergleich.
// Der Kauf-Check hat seinen eigenen Leser (lib/barcodeCamera.ts): Dort zählen nur Barcodes mit gültiger Prüfziffer,
// zweimal hintereinander gelesen, und es gibt ein Standbild für die Texterkennung.
import { useEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { Detector } from './barcode';

/** Pause zwischen zwei Leseversuchen (ms) */
const TICK_MS = 200;

export interface CodeCameraOptions {
  /** Leser laden (z. B. createQrDetector) */
  detector: () => Promise<Detector>;
  /** Aus dem gelesenen Text den brauchbaren Teil holen – null = nicht das Gesuchte, weiter suchen */
  pick: (raw: string) => string | null;
  /** Kamera läuft, Leser ist bereit */
  onReady: () => void;
  /** Gefunden. Die Kamera ist danach aus. */
  onFound: (value: string) => void;
  /** 'nocam' = keine Kamera/abgelehnt, 'noreader' = Leser nicht ladbar (offline?) */
  onFail: (why: 'nocam' | 'noreader') => void;
}

/**
 * Kamera starten, solange `active` true ist; mit jeder neuen `round` von vorn.
 * Beim Ausschalten oder Schließen wird die Kamera sofort freigegeben – kein Ergebnis kommt danach noch an.
 */
export function useCodeCamera(video: RefObject<HTMLVideoElement | null>, active: boolean, round: number, options: CodeCameraOptions): void {
  const o = useRef(options);
  o.current = options;
  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      if (stopped) return stop();
      const v = video.current;
      if (!v) return stop();
      v.srcObject = stream;
      await v.play();
      let detector: Detector;
      try {
        detector = await o.current.detector();
      } catch {
        throw new Error('noreader');
      }
      if (stopped) return;
      o.current.onReady();
      const tick = async () => {
        if (stopped) return;
        try {
          if (v.readyState >= 2) {
            const found = (await detector.detect(v)).map((r) => o.current.pick(r.rawValue.trim())).find((x) => !!x);
            if (stopped) return;
            if (found) {
              navigator.vibrate?.(60);
              stop();
              o.current.onFound(found);
              return;
            }
          }
        } catch {
          /* einzelner Fehlversuch, weiter suchen */
        }
        timer = window.setTimeout(tick, TICK_MS);
      };
      void tick();
    })().catch((err: unknown) => {
      if (stopped) return;
      stop();
      o.current.onFail(err instanceof Error && err.message === 'noreader' ? 'noreader' : 'nocam');
    });
    return stop;
  }, [round, active]);
}
