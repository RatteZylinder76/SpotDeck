# Silvester in SpotDeck

Unter **Einstellungen → Party & Jahreszeiten → Theme** wählst du **Silvester · Mitternacht am Winterhafen**. Im Abschnitt **Silvester** wählst du **Zu jeder vollen Stunde**, **Jede Nacht um Mitternacht**, **Nur zum Jahreswechsel** oder **Aus**. Berlin ist die voreingestellte Zeitzone. Mit **Show auch in anderen Themes** erscheinen Countdown und Feuerwerk über dem aktuellen Theme.

Das Silvester-Theme zeigt dauerhaft die Uhrzeit. Zehn Sekunden vor der gewählten vollen Stunde wechselt sie zum Countdown. Beim Wechsel beginnt das Finale mit Feuerwerk und zwei Salven aus den Konfettikanonen. Nach dem Hochzählen von `00:00` bis `00:09` rückt die Live-Uhr unter den Willkommensgruß. Im Winterhafen bleiben die letzten zwei Konfettirunden in der laufenden Ansicht liegen. Eine Vorschau startet jederzeit über **Countdown und Feuerwerk testen** und endet selbstständig. Die Uhr und die Show arbeiten unabhängig von der Spotify-Wiedergabe. Bei verpassten Phasen zeigt SpotDeck den zum aktuellen Zeitpunkt passenden Stand.

## Deutsche Zeit im Browser

Mit **PTB · deutsche Zeit** fragt SpotDeck den öffentlichen Web-Zeitdienst der Physikalisch-Technischen Bundesanstalt ab. Er liefert UTC über das verschlüsselte WebSocket-Zeitprotokoll. SpotDeck verwendet von drei Messungen die mit der kleinsten geschätzten Unsicherheit. Die Zeitzone bestimmt die lokale Uhrzeit und den Zeitpunkt der Show. Bei Ausfall wird vorübergehend der letzte Abgleich oder die Geräteuhr verwendet. Eine sichtbare Browserseite und eine aktuelle Uhr bleiben für eine pünktliche Anzeige wichtig. [PTB-Protokollbeschreibung](https://uhr.ptb.de/wst/paper)

## Eigenen NTP-Server anschließen

HTTPS und sichere WebSockets funktionieren auf GitHub Pages im Browser. Für einen gewöhnlichen NTP-Server auf UDP-Port 123 ist eine separat betriebene Zeitbrücke nötig. `scripts/ntp-clock-bridge.cjs` fragt einen fest konfigurierten NTP-Server ab und bietet `/time` an. Als Vorgabe verwendet sie `ptbtime1.ptb.de`. Alternativ kann das Betriebssystem selbst auf die eigene NTP-Quelle eingestellt werden. Wähle dafür in SpotDeck **Geräteuhr**. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [PTB-Zeitserver](https://www.ptb.de/cms/fileadmin/internet/presse_aktuelles/broschueren/zur_zeit/Flyer_Zeit_2017_web-print.pdf#page=4)

1. Starte die Brücke mit Node.js auf dem Gerät, das den NTP-Server erreichen kann. Ersetze den Beispielhost durch deinen NTP-Server. Falls du SpotDeck selbst hostest, trage deine HTTPS-Origin einschließlich Host und gegebenenfalls Port ein.

   ```sh
   SPOTDECK_NTP_HOST=ntp.example.org \
   SPOTDECK_NTP_ALLOWED_ORIGIN=https://rattezylinder76.github.io \
   node scripts/ntp-clock-bridge.cjs
   ```

2. Gib der Brücke eine HTTPS-Adresse mit gültigem Zertifikat. Ein Reverse Proxy leitet `/time` an `127.0.0.1:8787/time` weiter. Die Brücke lauscht auf dem Loopback-Interface und erlaubt die konfigurierte Browser-Origin. Die UDP-Verbindung zwischen Brücke und NTP-Server setzt ein vertrauenswürdiges Netz voraus.
3. Wähle in **Silvester → Zeitzone und Zeitserver** die Option **Eigener Zeitserver**. Trage beispielsweise `https://zeit.example.org/time` ein und drücke **Uhr jetzt abgleichen**. Eine vorhandene WST-Quelle lässt sich direkt als `wss://`-Adresse angeben. Andere HTTPS-Brücken können dieselbe Schnittstelle verwenden. Sie liefern ein JSON-Objekt mit `unixMs` in UTC-Millisekunden und optional `uncertaintyMs`.

SpotDeck speichert die ausgewählte Zeitquelle und Adresse lokal. Der Abgleich sendet keine Spotify-Zugangsdaten oder Wiedergabedaten an die Zeitquelle.
