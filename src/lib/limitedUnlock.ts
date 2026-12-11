/**
 * Der Bereich „Limitierte Ware“ ist versteckt: Er erscheint, nachdem man fünfmal schnell auf das Logo getippt hat
 * (wie die Entwickleroptionen bei Android). Das merkt sich nur dieses Gerät – der Schalter steht bewusst nicht im
 * gesicherten Stand, damit eine eingespielte Sicherung ihn auf einem anderen Gerät nicht mit einschaltet.
 * Kein Schutz: Wer die Geste kennt, kommt hinein. Sie hält den Bereich nur aus dem Weg.
 */
import { useEffect, useState } from 'preact/hooks';

export const LIMITED_UNLOCK_KEY = 'bxplaner:limited-on';
/** So oft tippen … */
export const UNLOCK_TAPS = 5;
/** … mit höchstens so viel Abstand zwischen zwei Tipps (ms) */
export const UNLOCK_GAP_MS = 600;

const listeners = new Set<(on: boolean) => void>();
// Gilt auch, wenn der Speicher blockiert ist (privater Modus) – dann bis zum Schließen der App
let memory: boolean | null = null;

export function isLimitedUnlocked(): boolean {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(LIMITED_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLimitedUnlocked(on: boolean): void {
  memory = on;
  try {
    if (on) localStorage.setItem(LIMITED_UNLOCK_KEY, '1');
    else localStorage.removeItem(LIMITED_UNLOCK_KEY);
  } catch {
    /* Speicher blockiert: `memory` gilt */
  }
  for (const l of listeners) l(on);
}

/** Ist der Bereich eingeschaltet? Zeichnet neu, sobald sich das ändert. */
export function useLimitedUnlocked(): boolean {
  const [on, setOn] = useState(isLimitedUnlocked);
  useEffect(() => {
    listeners.add(setOn);
    setOn(isLimitedUnlocked());
    return () => void listeners.delete(setOn);
  }, []);
  return on;
}

/** Nur für Tests: Zwischenstand vergessen, als wäre die App neu gestartet */
export function resetLimitedUnlockForTests(): void {
  memory = null;
}
