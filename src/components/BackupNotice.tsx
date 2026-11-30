import { tr, DATE_LOCALE } from '../lib/i18n';
import type { BackupStatus } from '../lib/backup';
import { ShieldAlert } from 'lucide-preact';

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
