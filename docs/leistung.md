# Leistung – was die App flüssig hält

Dieses Dokument hält die Regeln fest, die Start, Seitenwechsel und Fenster schnell machen – damit sie bei späteren
Änderungen nicht unbemerkt verloren gehen. Zu jeder Regel gibt es einen Test.

Stand: Dezember 2026.

## Start

- **Daten früh anfordern.** `main.tsx` stößt die Abrufe der Dateien aus `public/data` an, bevor Sprache und App
  geladen sind (`src/lib/earlyData.ts`). `src/lib/data.ts` holt jeden laufenden Abruf genau einmal ab; „Erneut
  versuchen“ fragt frisch an. Test: `tests/earlyData.test.ts`.
- **Begrenzte Wartezeit aufs Netz.** Seite und Daten kommen zuerst aus dem Netz (neue Versionen sofort). Antwortet es
  nicht zügig, startet die App mit der gespeicherten Version; die späte Antwort wird trotzdem gespeichert und gilt
  beim nächsten Start. Werte in `public/sw.js`:

  | Konstante | Wert | Bedeutung |
  | --- | --- | --- |
  | `PAGE_WAIT_MS` | 1800 ms | so lange wartet die Seite (index.html) aufs Netz |
  | `DATA_WAIT_MS` | 1500 ms | so lange wartet eine Daten-Datei |
  | `SLOW_WAIT_MS` | 500 ms | Wartezeit für Seite und Daten, kurz nachdem das Netz schon einmal zu langsam war |
  | `SLOW_FOR_MS` | 15 s | so lange gilt das Netz danach als schwach |

  Ohne gespeicherte Version wird weiter aufs Netz gewartet; ohne Netz antwortet sofort der Speicher.
  Test: `tests/serviceWorker.test.ts`.

## Seiten und Fenster

- **Hauptseiten sind gemerkt** (`MainPage` in `src/App.tsx`, `memo`). Eine Seite zeichnet nur neu, wenn sich etwas
  ändert, das sie zeigt. Öffnet sich ein Fenster darüber (Steckbrief, Großansicht, Kauf-Check) oder wechselt beim
  Wischen nur die Markierung in der Leiste, bleibt sie stehen.
  Wichtig beim Erweitern: Alles, was an `MainPage` übergeben wird, muss gleich bleiben, solange sich der Inhalt nicht
  ändert – also keine neue Funktion und kein neues Objekt je Aufruf (`useCallback`, `useMemo`).
- **Der App-Kontext bleibt gleich** (`src/lib/context.ts`). `ownedCount` ist eine gleichbleibende Funktion, die den
  aktuellen Stand liest. Ändert sich der Kontext, zeichnen alle Bausteine neu, die ihn nutzen – jedes Foto, auch auf
  den Nachbarseiten. Was sich oft ändert, gehört deshalb nicht als neuer Wert in den Kontext.
- **Nachbarseiten entstehen nach dem Wechsel, nicht währenddessen.** Die Hauptseiten bauen ihre Nachbarn 250 ms nach
  dem Wechsel (`NEIGHBOR_DELAY_MS` in `src/components/TabPager.tsx`), das Lexikon seine Nachbar-Unterseite nach der
  doppelten Zeit – so fällt nicht alles in denselben Moment.
- Tests: `tests/appPages.test.tsx`, `tests/subPager.test.tsx`.

## Listen

- **Zahlen und Daten über `fmtNum` und `fmtDate`** (`src/lib/i18n.ts`) formatieren. Sie merken sich den Formatierer
  je Einstellung. `toLocaleString` mit Optionen legt bei jedem Aufruf einen neuen an – in einer Liste kostet das je
  Zeile ein Vielfaches des eigentlichen Formatierens. Test: `tests/format.test.ts`.
- Lange Listen schrittweise zeichnen (`src/lib/useProgressive.ts`, Auswahlfenster: `PartPicker.tsx`).

## Animationen

- Dauer-Animationen ruhen, wo sie niemand sieht: Der Glanz der Sammelkarten hält auf Nachbarseiten und unter einem
  offenen Fenster an (`.tab-page.is-side`, `.modal-open` in `src/styles.css`; die Klasse setzt
  `src/lib/scrollLock.ts`). Test: `tests/scrollLock.test.ts`.
- Bewegungen laufen über `transform` und `opacity`. Was Abstände oder Größen animiert, rechnet der Browser in jedem
  Bild neu.

## Messwerte

Gemessen mit dem fertigen Build in Chromium (393 × 852), Rechenleistung auf ein Viertel gedrosselt – das entspricht
einem langsamen Handy. Ohne Drosselung laufen alle Abläufe mit 60 Bildern pro Sekunde.

| Ablauf | vorher | nachher |
| --- | --- | --- |
| Start bei schwachem Netz (Antwort nach 2,5 s) | 5,4 s | 2,7 s |
| Start bei hängendem Netz (Antwort nach 8 s) | 7,4 s | 2,6 s |
| Steckbrief öffnen (Rechenzeit) | 180–250 ms | 50–125 ms |
| Steckbrief schließen | 80–100 ms | 25–40 ms |
| Großansicht öffnen | 110 ms | 20–65 ms |
| „+“ auf einer Sammelkarte | 55–110 ms | 30–75 ms |
| In der Leiste aufs Lexikon tippen (erste 220 ms) | 160 ms | 65 ms |
| Zum Lexikon wischen | 145 ms | 70 ms |
| Seitenwechsel, Summe aller neun gemessenen Wege | 1,0 s | 0,66 s |
| Ruhezustand auf Kombo und Battle | 60 Stilberechnungen je Sekunde | keine |

Nicht messbar in der Entwicklungsumgebung: ein echtes iPhone mit Safari und der echte Bild-Server des Wikis (die
Fotos sind dort durch lokale Testbilder ersetzt).
