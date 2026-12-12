# Marktdaten: Zugang und Zweitmarkt-Preis

`public/data/market.json` sagt zu einer Packung zwei Dinge – vor allem zu limitierten, erlaubt ist aber jede Packung
aus `db.json`:

1. **Wie man sie bekommt** (`access`) – regulär im Handel, nur über bestimmte Läden oder gar nicht frei zu kaufen.
2. **Was sie auf dem Zweitmarkt kosten** (`resale`) – als Richtwert, mit Quelle und Datum.

Die App zeigt das im versteckten Bereich „Limitierte Ware“ (`src/components/LimitedList.tsx`, Auswertung in
`src/lib/market.ts`) und leitet daraus einen Satz ab, was das fürs Kaufen heißt. Im Kauf-Check steht bei
eingeschaltetem Bereich außerdem die Karte „Weiterverkauf“ (`src/lib/resaleOutlook.ts`): Nachfrage aus den
Turnier-Daten, Verfügbarkeit und Zweitmarkt-Preis in einem Urteil. Ein „Gut zum Weiterverkaufen“ gibt es nur mit
belegtem Preis; ohne Preis nennt die Karte Nachfrage und Verfügbarkeit, aber keinen Wert.

## Grundregel

Nur belegte Angaben. Jede Angabe trägt eine Quelle (https) und ein Datum. Nichts wird geschätzt, hochgerechnet oder
von einer ähnlichen Packung übernommen. Gibt es keinen Beleg, bleibt der Eintrag bzw. das Feld weg – die App zeigt
dann nichts, statt etwas zu vermuten.

## Aufbau eines Eintrags

| Feld | Pflicht | Bedeutung |
| --- | --- | --- |
| `code` | ja | Produktcode aus `db.json`, je Packung höchstens ein Eintrag |
| `access` | ja | `easy` = regulär zu kaufen · `medium` = nur über bestimmte Läden oder Events, aber zum Ladenpreis · `hard` = nicht frei zu kaufen (Los, Preis, Tausch-Ticket) |
| `note` | ja | ein Satz Begründung, Deutsch, eigene Worte (10–200 Zeichen) |
| `noteEn` | nein | dieselbe Begründung auf Englisch |
| `asOf` | ja | Datum, an dem die Angabe geprüft wurde (`JJJJ-MM-TT`) |
| `sources` | ja | mindestens eine Quelle: `name` und `url` (https) |
| `resale` | nein | Zweitmarkt-Preis, siehe unten |

`resale`:

| Feld | Pflicht | Bedeutung |
| --- | --- | --- |
| `low` | ja | untere Grenze |
| `high` | nein | obere Grenze; weglassen, wenn nur „ab …“ belegt ist |
| `cur` | ja | `JPY`, `USD`, `EUR` oder `THB` |
| `basis` | ja | `asking` = laufende Angebote · `sold` = abgeschlossene Verkäufe |
| `count` | nein | Zahl der Angebote bzw. Verkäufe hinter der Angabe |
| `asOf` | ja | Datum der Preise |
| `url` | ja | Seite, auf der die Preise stehen (https) |

Hinweise zum Preis:

- Angebotspreise sind keine Verkaufspreise. Deshalb steht in der App „Angebote ab …“ und nicht „Wert“.
- Ausreißer (Mehrfach-Pakete, falsch einsortierte Artikel) nicht als Grenze nehmen.
- Preise, die älter als 120 Tage sind, markiert die App als „kann veraltet sein“.

`npm run validate-data` prüft die Datei (`validateMarket` in `scripts/validate-data.mjs`); Tests: `tests/market.test.ts`.

## Pflege

Die Datei wird nicht von einem Skript befüllt: Marktplätze erlauben kein automatisches Auslesen, und eBay gibt
Verkaufsdaten nur freigeschalteten Partnern. Stattdessen recherchiert der wöchentliche Lauf „Beyblade News & Termine“
(geplante Aufgabe, montags) die Angaben mit der Websuche und trägt sie ein. Dafür braucht die Aufgabe diesen Zusatz
im Auftragstext:

> Zusatz Marktdaten (vor „npm ci && npm run check“ erledigen): Pflege public/data/market.json nach den Regeln in
> docs/markt-daten.md, höchstens 8 Packungen pro Lauf, zuerst die ohne Eintrag und die mit dem ältesten asOf.
> Reihenfolge: (1) limitierte Packungen (in db.json: rarity „limited“/„ultra“, Codes BX-00/UX-00/CX-00 und
> Metal-Coat-, Event- und Lotterie-Ware), (2) Packungen, deren Blade unter den zehn meistgespielten in
> public/data/meta.json ist. Trage je Packung ein, wie man sie bekommt (access easy/medium/hard, note in einem Satz
> auf Deutsch, noteEn auf Englisch) – nur wenn Takara Tomy, Hasbro oder eine andere verlässliche Quelle es belegt.
> Trage einen Zweitmarkt-Preis (resale) nur ein, wenn eine Seite konkrete Preise zu genau dieser Packung zeigt,
> z. B. die eBay-Produktseite (ebay.com/p/…): basis „sold“ für abgeschlossene Verkäufe, sonst „asking“; low = der
> niedrigste Preis für neue Ware ohne Versand, high nur wenn belegt, ohne Ausreißer (Mehrfach-Pakete, falsch
> einsortierte Artikel), cur, count wenn erkennbar, asOf = Datum der Preise, url = die Seite mit den Preisen.
> Zeigt die Seite ein anderes Produkt, nichts eintragen. Nichts schätzen, nichts von ähnlichen Packungen
> übernehmen; ohne Beleg bleibt das Feld weg. Bestehende Einträge prüfen und korrigieren statt doppeln, Preise
> älter als 60 Tage neu nachsehen, updatedAt auf heute setzen. In der Zusammenfassung kurz nennen, welche
> Packungen ergänzt oder geändert wurden.

Neue limitierte Packungen kommen wie bisher über den täglichen Katalog-Abgleich in `db.json`; erst danach kann der
Lauf einen Marktdaten-Eintrag dazu anlegen.

## Stand am 12.12.2026

Neun Packungen haben einen Eintrag zum Zugang, zwei davon auch einen Angebotspreis (UX-00 Glory Valkyrie Metal Coat:
Blue, BX-00 Cobalt Dragoon Metal Coat: Black). Zur eBay-Produktseite von BX-00 Storm Pegasis gab es am 12.12.2026
keinen verwertbaren Preis: Die Seite zeigte ein anderes Produkt.

## Stand beim Anlegen (11.12.2026)

Sieben Packungen haben einen Eintrag zum Zugang, eine davon (UX-00 Glory Valkyrie Metal Coat: Blue) auch einen
Angebotspreis. Für BX-00 Storm Pegasis, CX-00 Leon Fang und CX-00 Dran Arc gab es noch keinen Beleg – sie haben
deshalb keinen Eintrag.
