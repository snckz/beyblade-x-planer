import { tr, DATE_LOCALE } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { backupStatus, loadAskedAt, markAsked, markBackedUp, saveBackupFile, shouldAsk, useBackupMark, type BackupStatus } from '../lib/backup';
import type { UserState } from '../lib/storage';
import { ConfirmSheet } from './ConfirmSheet';
import { ShieldAlert, ShieldCheck } from 'lucide-preact';

/** „1 Änderung …“ / „3 Änderungen …“ – getrennte Texte, damit beide Sprachen sauber bleiben */
const changesSinceBackup = (n: number) => (n === 1 ? tr('1 Änderung seit der letzten Sicherung') : tr('{0} Änderungen seit der letzten Sicherung', n));
const changesSince = (n: number) => (n === 1 ? tr('1 Änderung seitdem.') : tr('{0} Änderungen seitdem.', n));

const when = (iso: string) => new Date(iso).toLocaleString(DATE_LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Erinnerung oben in der Sammlung: erscheint nur, wenn sich seit der letzten Sicherung etwas angesammelt hat
 * (siehe shouldRemind in lib/backup). Ein Tipp sichert.
 */
export function BackupHint({ status, onBackup }: { status: BackupStatus; onBackup: () => void }) {
  if (status.kind !== 'never' && status.kind !== 'changed') return null;
  return (
    <div class="backup-hint" role="status">
      <ShieldAlert aria-hidden="true" />
      <span>
        <strong>{status.kind === 'never' ? tr('Noch keine Sicherung') : changesSinceBackup(status.changes)}</strong>
        <small>{tr('Die Sammlung liegt nur auf diesem Gerät.')}</small>
      </span>
      <button type="button" class="btn btn-sm" onClick={onBackup}>
        {tr('Jetzt sichern')}
      </button>
    </div>
  );
}

/** Stand der Sicherung im Bereich „Sichern“ – immer sichtbar, sobald es etwas zu sichern gibt */
export function BackupState({ status }: { status: BackupStatus }) {
  if (status.kind === 'empty') return null;
  const open = status.kind !== 'saved';
  return (
    <p class={`backup-state${open ? ' is-open' : ''}`}>
      {status.kind === 'never' && tr('Noch nie gesichert.')}
      {status.kind === 'saved' && tr('Zuletzt gesichert: {0}. Alles gesichert.', when(status.at))}
      {status.kind === 'changed' && `${tr('Zuletzt gesichert: {0}.', when(status.at))} ${changesSince(status.changes)}`}
    </p>
  );
}

/** So lange nach dem Öffnen wartet die Nachfrage, damit sie nicht in den Aufbau der Seite platzt (ms) */
export const ASK_DELAY_MS = 800;

/**
 * Die App fragt von selbst, ob gesichert werden soll: beim Öffnen und beim Zurückkommen in die App, sobald sich seit
 * der letzten Sicherung etwas angesammelt hat (shouldAsk) – höchstens einmal am Tag und nie über einem offenen Fenster.
 * „Jetzt sichern“ schreibt die Datei wie der Knopf in der Sammlung; „Später“, Schließen und Wischen ändern nichts.
 */
export function BackupPrompt({ state }: { state: UserState }) {
  const mark = useBackupMark();
  const status = useMemo(() => backupStatus(state, mark), [state, mark]);
  const [open, setOpen] = useState(false);
  // Immer der neueste Stand – geprüft wird nur beim Öffnen und Zurückkommen, nicht bei jeder Änderung
  const latest = useRef({ state, status });
  latest.current = { state, status };

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      if (document.documentElement.classList.contains('modal-open')) return; // nicht über ein offenes Fenster legen
      if (!shouldAsk(latest.current.status, loadAskedAt())) return;
      markAsked(); // gefragt ist gefragt – egal, wie die Antwort ausfällt
      setOpen(true);
    };
    const timer = setTimeout(check, ASK_DELAY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  if (!open || (status.kind !== 'never' && status.kind !== 'changed')) return null;

  // Direkt aus dem Tipp heraus: Das Teilen-Menü (iPhone) öffnet sich nur dann.
  const save = () => {
    const saved = latest.current.state;
    void saveBackupFile(saved).then((result) => {
      if (result === 'saved') markBackedUp(saved);
    });
  };

  return (
    <ConfirmSheet title={tr('Daten sichern?')} confirmLabel={tr('Jetzt sichern')} cancelLabel={tr('Später')} icon={ShieldCheck} note={tr('Die App fragt höchstens einmal am Tag.')} onConfirm={save} onClose={() => setOpen(false)}>
      <p class="confirm-parts">{status.kind === 'never' ? tr('Noch keine Sicherung') : `${changesSinceBackup(status.changes)} (${when(status.at).replace(/ /g, '\u00a0')})`}</p>
      <p>{tr('Deine Daten liegen nur auf diesem Gerät. Als Datei bleiben sie erhalten, auch wenn die App gelöscht wird.')}</p>
    </ConfirmSheet>
  );
}
