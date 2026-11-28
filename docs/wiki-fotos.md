# Fotos vom Beyblade Wiki

Die Fotos von Blades, Bits und Ratchets liegen nicht in der App. Sie werden direkt vom Beyblade Wiki geladen
(`public/data/images.json` enthält nur die Adressen). Damit das zuverlässig klappt, gelten drei Regeln.

## 1. Kein Referrer

Das Wiki lehnt Abrufe ab, die einen fremden Referrer mitschicken. Es antwortet dann nicht mit einem Fehler, sondern
mit dem Status 404 **und einem grauen Ersatzbild**. Ein `<img>` zeigt dieses Ersatzbild an, als wäre es das Foto –
`onerror` feuert nicht.

- `index.html` setzt `<meta name="referrer" content="no-referrer">` für die ganze Seite.
- Jedes Bild-Tag für ein Wiki-Foto trägt zusätzlich `referrerpolicy="no-referrer"`.

## 2. Abrufart vor `src`

Im JSX stehen `referrerpolicy` und `crossorigin` **vor** `src`. Preact setzt die Attribute in dieser Reihenfolge.
Ein Browser darf den Abruf schon beim Setzen von `src` starten; was danach kommt, gilt für diesen Abruf dann nicht
mehr. Chromium wartet damit bis zum Ende des laufenden Skripts, darauf verlässt sich die App aber nicht.
`tests/photoRequest.test.tsx` prüft die Reihenfolge für alle Foto-Bausteine.

## 3. Großansicht zeigt nur geprüfte Bilder

`Lightbox.tsx` zeigt zuerst das kleine Foto, auf demselben Weg geladen wie in den Karten (mit Lesefreigabe, also
`crossorigin="anonymous"`). Die große Fassung (`largeUrl`) wird über `fetchPhoto` geholt. Dort ist der Status der
Antwort lesbar:

| Antwort des Wikis | Großansicht |
| --- | --- |
| Foto (Status 200, Bilddaten) | große Fassung blendet ein |
| abgelehnt (z. B. 404 mit Ersatzbild) | kleines Foto bleibt stehen |
| Status nicht lesbar (Wiki erlaubt das Auslesen nicht, kein Netz) | große Fassung wird normal geladen und nur gezeigt, wenn ihre Maße zum kleinen Foto passen (`samePhoto`) |

Ein Ersatzbild erscheint in der Großansicht damit in keinem der Fälle.

## Vorladen

`preloadImages` lädt die großen Fassungen im Hintergrund – in derselben Abrufart wie Karten, Steckbrief und
Großansicht. Safari hält Abrufe mit und ohne Lesefreigabe getrennt vor; nur bei gleicher Abrufart nützt das Vorladen.

## Grenzen der Prüfung

Das Verhalten des Wikis (404 mit Ersatzbild bei fremdem Referrer) stammt aus Berichten anderer Projekte. Geprüft
wurde in Chromium gegen einen nachgestellten Bild-Server, der sich so verhält. Gegen den echten Wiki-Server und in
Safari auf dem iPhone ließ es sich in der Entwicklungsumgebung nicht testen.
