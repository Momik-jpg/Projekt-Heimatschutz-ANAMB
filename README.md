# Projekt-Heimatschutz-ANAMB

Interne Webanwendung für den Heimatschutz Aargau zur Sichtung, Prüfung und Team-Bearbeitung von Baugesuchen.

- **[Vorschau ohne Installation](docs/arbeitsliste-vorschau.md):** Die Arbeitsliste mit fiktiven Baugesuchen öffnen und an einem Suchbeispiel sehen, warum ein unklarer Standort manuell geprüft werden muss.
- **[Benutzerhandbuch](docs/benutzerhandbuch.md):** Arbeitsliste, AGIS-Abgleich und interne Bearbeitung im Team.

Die Anwendung unterstützt die Sichtung. Die Beispielansicht zeigt weder Live-Gesuche noch amtliche Fristen.

## Ziel

Die Anwendung sammelt offizielle Baugesuchs-Publikationen, ordnet sie wenn möglich automatisch einem Standort zu und prüft den Fall gegen amtliche AGIS-Schutzdaten. Das Team sieht links die Arbeitsliste und rechts die fachliche Einschätzung, Karte und interne Bearbeitung.

## Vertrauenswürdige Quellen

Die Anwendung ist bewusst auf offizielle Quellen ausgerichtet.

1. Offizielle Baugesuchs- und Publikationsseiten der Gemeinden
2. Offizielle AGIS-/ArcGIS-Dienste des Kantons für Schutzflächen und Inventarobjekte
3. Optional geschützte AGIS-/eBau-/ArcGIS-Quellen mit Token
4. Manuelle Klärung für Gemeinden ohne digitale Publikation oder für unklare Parzellen-/Adressfälle

Allgemeine News-, Event- oder Social-Media-Seiten sollen nicht als produktive Hauptquelle verwendet werden.

## Hauptfunktionen

- Login für internes Team
- Master-Konto für Verwaltung
- Keine Passwörter im Quellcode: das Master-Konto wird per Umgebungsvariable oder über einen per E-Mail zugestellten Einmal-Setup-Schlüssel eingerichtet
- Registrierung nur mit einmaligem Registrierungsschlüssel (optionale E-Mail für Self-Service)
- Passwort-Reset durch das Master-Konto oder per Self-Service-Schlüssel an die hinterlegte E-Mail
- CSRF-Schutz, Audit-Log für Master-Aktionen, automatische Wartung (Cleanup + optionale SQLite-Backups)
- Optionale Zwei-Faktor-Authentifizierung (TOTP/Authenticator-App) für das Master-Konto
- Optionaler Bot-Schutz (Cloudflare Turnstile) für Registrierung, Passwort-vergessen und Login (ab 2. Versuch)
- Schutz gegen Passwort-Raten (Rate-Limiting), asynchrones Passwort-Hashing (scrypt), gzip-Kompression und gehärtete Security-Header (CSP, HSTS u. a.)
- Arbeitsliste mit Suche, Filtern und Schnellauswahl
- Detailansicht mit Karte, AGIS-Treffer und nächstem Schritt
- Interne Notizen und Team-Kommentare
- Verwaltung und Pflege der Gemeindequellen für den ganzen Kanton Aargau
- normalisierter Gemeinden-/Quellenkatalog mit 196 Gemeinden
- deduplizierte Sicht auf geteilte Quellen und Qualitätsratings `A` bis `D`
- Export des Gemeinden-/Quellenkatalogs als JSON und CSV
- Manueller JSON-Import für offizielle Exportdateien
- Automatischer Sync über offizielle Gemeindequellen
- Auto-Discovery: Ist nur die offizielle Gemeinde-Webseite bekannt, sucht der Sync die Baugesuch-/Publikationsseite selbstständig (Link-Analyse, gängige Publikationspfade und der kantonale Anzeiger als Fallback) und wertet sie aus
- SSRF-Schutz: Auto-Discovery folgt nur öffentlichen http(s)-Adressen auf derselben Domain; DNS-Adressen werden bei der Vorprüfung und nochmals beim tatsächlichen Socket-Aufbau validiert
- Optionaler Wochen-Sync über HTML-, XML-/RSS-/Sitemap-, JSON-, direkte PDF- und ArcGIS-/AGIS-Quellen
- Robuste Auto-Erkennung von XML-/RSS-/Sitemap- und ArcGIS-/JSON-Quellen anhand der URL, falls ein Quellentyp einmal falsch als HTML gepflegt wurde
- HTML-Import kann zusätzlich eingebettete `iframe`-Publikationen und strukturierte `JSON-LD`-/`itemprop`-Seitendaten auswerten
- PDF-Publikationen können direkt als Quelle gepflegt oder aus HTML-/XML-Quellen nachgeladen und extrahiert werden

## Gemeinden- und Quellenmodell

Die Anwendung führt neben der operativen Tabelle `municipality_sources` jetzt einen normalisierten Katalog:

- `municipalities`: alle 196 Aargauer Gemeinden
- `publication_sources`: reale Publikationsquellen und geteilte Zusatzquellen
- `municipality_source_links`: Zuordnung Gemeinde ↔ Quelle, inklusive gemeinsamer Quellen
- `municipality_quality_assessments`: Rating `A/B/C/D`, Begründung und Unsicherheitsmarker

Die operative Sync-Logik bleibt kompatibel zur bestehenden Architektur. Der normalisierte Katalog wird parallel gefüllt und für Admin-Ansicht, Report und Export verwendet.

## Aktueller Katalogstand

Der aktuelle Seed-/Katalogstand deckt alle 196 Gemeinden ab.

- 196 Gemeinden
- rund 170 Gemeinden sind für den automatischen Sync aktiviert; Gemeinden mit nur bekannter Webseite werden per Auto-Discovery erschlossen
- 196 eindeutige Primärquellen im aktuellen Seed
- 4 Gemeinden mit geteilter Primärquelle
- 3 häufig geteilte Zusatzquellen: AGIS Baugesuche, Amtsblatt Aargau, eBau Aargau
- eBau Aargau ist für 57 Gemeinden als login-geschützte Portalquelle hinterlegt
- Rating-Verteilung:
  - `A`: 81
  - `B`: 46
  - `C`: 69
  - `D`: 0

### eBau Aargau

eBau Aargau (`https://ebauportal.ag.ch/`) ist im Katalog als gemeinsame Portalquelle für die Gemeinden markiert, in denen Gesuche aktuell digital eingereicht werden können. Das Portal ist login-geschützt und wird deshalb nicht als offene Scrapingquelle aktiviert; für automatische Arbeitslisten bleiben Amtsblatt, AGIS-Abgleich und offene Gemeindequellen massgebend.

Aktuell hinterlegte eBau-Gemeinden:

A: Aarau*, Aarburg, Arni (AG)
B: Biberstein, Boswil*, Bremgarten*
D: Densbueren, Dietwil
E: Endingen
F: Fischbach-Goeslikon, Freienwil
G: Gipf-Oberfrick*, Gontenschwil
H: Haegglingen, Hellikon, Herznach-Ueken, Hirschthal
J: Jonen
K: Kirchleerau
L: Lengnau
M: Meisterschwanden, Menziken, Merenschwand, Mettauertal, Moehlin, Moosleerau, Muri*, Muelligen, Muenchwilen
O: Oberhof, Obermumpf, Oberwil-Lieli, Oeschgen, Olsberg
R: Reitnau, Remigen, Riniken
S: Safenwil, Schlossrued, Schmiedrued, Schoeftland, Staffelbach, Strengelbach, Suhr
T: Tägerig, Tegerfelden
U: Uerkheim*, Unterkulm
W: Wallbach, Wegenstetten, Wiliberg, Wohlen, Woelflinswil, Wuerenlingen
Z: Zeihen, Zofingen*, Zuzgen

## Lokal starten

Voraussetzung:
- Node.js 24 oder neuer (zwingend: die Datenbank nutzt das noch experimentelle
  Modul `node:sqlite`; die Node-Major-Version sollte daher gepinnt werden)

Schriften werden lokal ausgeliefert (`public/fonts/`, eingebunden über
`public/fonts.css`) – kein Google-Fonts-CDN, damit keine Nutzerdaten an Dritte
abfliessen. Die geprüften Schriftdateien liegen versioniert unter `public/fonts/`.

PowerShell:

```powershell
npm ci
$env:MASTER_ACCOUNT_PASSWORD = Read-Host "Master-Passwort für diese lokale Sitzung"
npm start
```

Danach ist die Anwendung lokal unter [http://localhost:3000](http://localhost:3000) erreichbar.

Alternativ ohne Passwort in der Umgebung: `MASTER_ACCOUNT_PASSWORD` weglassen. Beim
ersten Start erzeugt die App einen Einmal-Setup-Schlüssel. Ist SMTP konfiguriert,
wird er an `MASTER_SETUP_EMAIL` gesendet. Ohne SMTP wird aus Sicherheitsgründen
kein Klartext-Schlüssel in Logs geschrieben.
Im Login-Bildschirm unter "Master-Konto einrichten" Schlüssel und neues Passwort
eingeben.

## Änderungen lokal prüfen

Öffne eine separate PowerShell, in der `MASTER_ACCOUNT_PASSWORD`
nicht gesetzt ist. Führe die Befehle im Projektordner mit Node.js 24 oder
neuer aus. Die Tests starten ihren eigenen Testserver.

```powershell
npm ci
npm test
npm run lint
```

Bei einem frischen Checkout oder nach einer Änderung an `package-lock.json`
führst du `npm ci` aus. Mit bereits installierten, unveränderten Abhängigkeiten
kannst du direkt mit `npm test` beginnen. Plane für den vollständigen Testlauf
einige Minuten ein.

## Wichtige Umgebungsvariablen

```env
DATABASE_PATH=/data/heimatschutz.sqlite
NODE_ENV=production
PORT=3000

# Direktbetrieb ohne Reverse Proxy (sicherer Default):
TRUST_PROXY=false

# Master-Konto: entweder direkt ein Passwort als Hosting-Secret setzen ...
MASTER_ACCOUNT_PASSWORD=<als-secret-setzen>
# ... oder MASTER_ACCOUNT_PASSWORD leer lassen und die E-Mail-Einrichtung nutzen:
# MASTER_SETUP_EMAIL=master@example.org
# SMTP_HOST=smtp.example.org
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_USER=postfach@example.org
# SMTP_PASSWORD=<als-secret-setzen>
# SMTP_FROM=Heimatschutz Aargau <postfach@example.org>

# Optionales Startpasswort für die Seed-Teamkonten (sonst gesperrt):
# DEFAULT_LOGIN_PASSWORD=<als-secret-setzen>
```

Hinweis: Es sind keine Standardpasswörter im Code hinterlegt. In Produktion
(`NODE_ENV=production`) bricht der Start ab, wenn weder `MASTER_ACCOUNT_PASSWORD`
gesetzt noch die E-Mail-Einrichtung (`MASTER_SETUP_EMAIL` + `SMTP_HOST`)
konfiguriert ist.

### Reverse Proxy und Rate-Limiting

`TRUST_PROXY` steuert, welchen Reverse Proxies Express bei Client-IP, Protokoll
und Host vertraut. Die Einstellung wirkt direkt auf Rate-Limiting, sichere
Cookies und die CSRF-Herkunftsprüfung.

- Direkt erreichbare App ohne Proxy: Variable weglassen oder
  `TRUST_PROXY=false` setzen.
- Ein vorgeschalteter, nicht umgehbarer Proxy: `TRUST_PROXY=1`.
- Nginx auf demselben Host: vorzugsweise `TRUST_PROXY=loopback`.
- Mehrere Proxy-Hops wie Cloudflare plus Nginx: nur die tatsächlich kontrollierte
  Hop-Zahl oder konkrete Proxy-Netze eintragen. `TRUST_PROXY=true` ist nur sicher,
  wenn die App ausschliesslich über Proxies erreichbar ist, die eingehende
  `X-Forwarded-*`-Header zuverlässig überschreiben.

Eine falsche oder fehlende Proxy-Konfiguration kann alle Benutzer unter derselben
Proxy-IP zusammenfassen und dadurch gemeinsam ins Rate-Limit laufen lassen. Eine
zu breite Konfiguration erlaubt Clients dagegen, weitergeleitete IP-, Host- oder
Protokollwerte zu spoofen.

### Master-Konto per E-Mail einrichten (Setup-Schlüssel)

1. `MASTER_ACCOUNT_PASSWORD` leer lassen, dafür `MASTER_SETUP_EMAIL` und die
   `SMTP_*`-Variablen setzen.
2. Beim ersten Start erzeugt die App einen Einmal-Schlüssel und sendet ihn an
   `MASTER_SETUP_EMAIL`. Ohne SMTP wird kein Schlüssel ins Server-Log geschrieben.
3. Im Login-Bildschirm "Master-Konto einrichten" öffnen, Schlüssel und neues
   Passwort eingeben. Der Schlüssel ist 48 Stunden gültig und nur einmal nutzbar.
4. Danach normal mit Benutzer `master` und dem neuen Passwort anmelden.

Optional für einen echten automatischen Quellimport:

```env
SYNC_SOURCE_URL=https://www.aarau.ch/baugesuche
SYNC_SOURCE_TYPE=html
SYNC_SOURCE_MUNICIPALITY=Aarau
SYNC_SOURCE_TOKEN=EIN_ECHTER_TOKEN
AUTO_SYNC_ENABLED=true
AUTO_SYNC_INTERVAL_HOURS=168
AUTO_SYNC_RUN_ON_START=true
```

`SYNC_SOURCE_TYPE` kann leer bleiben, wenn die URL klar als JSON, RSS/Sitemap, PDF oder ArcGIS erkennbar ist. Für normale Gemeinde-Webseiten wird `html` zusammen mit `SYNC_SOURCE_MUNICIPALITY` verwendet.

### Amtsblatt des Kantons Aargau (kantonsweite Quelle)

Das offizielle Amtsblatt (`amtsblatt.ag.ch`) listet die Bau- und Rodungsgesuche aller Aargauer Gemeinden zentral. Es wird als eigener Quellentyp `amtsblatt` automatisch erkannt und kantonsweit ausgelesen. Pro Eintrag werden Gemeinde, Bauplatz-Adresse (nicht die Wohnadresse der Bauherrschaft), Bauvorhaben und Datum extrahiert.

```env
SYNC_SOURCE_URL=https://amtsblatt.ag.ch/publikationen/
AMTSBLATT_MAX_PAGES=50
AMTSBLATT_GEOCODE=true
```

- `AMTSBLATT_MAX_PAGES`: wie viele Ergebnisseiten je Sync gelesen werden (jede Seite ~10 amtliche Publikationen, davon ~4 Baugesuche). Höhere Werte holen mehr Historie, erzeugen aber mehr Anfragen an die Behördenseite.
- `AMTSBLATT_GEOCODE`: `false` schaltet die Live-Geokodierung beim Massen-Import ab (schneller Backfill grosser Mengen ohne Last-Spitze auf die amtlichen Dienste); die AGIS-Schutzprüfung erfolgt dann pro Fall später.

## Produktiver Betrieb

Für einen produktiven internen Pilot braucht die Hosting-Umgebung HTTPS,
persistente SQLite-Ablage und sichere Umgebungsvariablen.

Pflicht:
- persistentes Datenverzeichnis an `/data`
- `DATABASE_PATH=/data/heimatschutz.sqlite`
- Master-Konto eingerichtet: entweder ein sicherer Wert für `MASTER_ACCOUNT_PASSWORD` oder die E-Mail-Einrichtung (`MASTER_SETUP_EMAIL` + `SMTP_*`)

### Security-Scans

Semgrep läuft mit einem lokal versionierten und per SHA-256 geprüften Regelsatz.
CodeQL speichert SARIF als CI-Artifact und erzwingt Befunde über das lokale Gate
`scripts/check-codeql-sarif.js`. Weil für dieses private Repository derzeit kein
GitHub Advanced Security aktiviert ist, erscheinen die Resultate nicht in GitHub
Code Scanning und besitzen dort keine Alerts-Historie. Für diese Integration muss
GitHub Advanced Security in den Repository-Einstellungen aktiviert und
`upload: never` im CodeQL-Workflow anschliessend entfernt werden.

## Dokumentation

- [docs/abschlussdokumentation.md](docs/abschlussdokumentation.md): finale Übersicht mit Screenshots
- [docs/benutzerhandbuch.md](docs/benutzerhandbuch.md): Bedienung für Team und Master
- [docs/systemdokumentation.md](docs/systemdokumentation.md): Architektur, Quellen und API
- [docs/pruefprotokoll.md](docs/pruefprotokoll.md): aktueller Test- und Prüfstand
- [Datenimport im Benutzerhandbuch](docs/benutzerhandbuch.md#datenimport): Kurzablauf für JSON-Importe
- [docs/release-checkliste.md](docs/release-checkliste.md): letzte Punkte vor dem Livegang

## Projektstruktur

- `public/`: Oberfläche, Karte, Filter, Kommentare
- `server/`: API, Datenbank, Sync, AGIS-Logik
- `tests/`: automatisierte Tests
- `docs/`: Dokumentation und Screenshots

## Aktueller Stand

- Die Anwendung ist für einen internen Pilot mit kleinem Team einsatzbereit.
- Die Gemeindequellen werden gegen offizielle Publikationsseiten gepflegt.
- Der Importer kann jetzt auch offizielle Publikationsinhalte aus eingebetteten Frames, strukturierten Metadaten und direkten PDF-Quellen erschliessen.
- Die Detailkarte nutzt amtliche AGIS-Layer und zeigt je nach Fall Standort, Inventarobjekte und Zonen.
- Überfällige oder unklare Fälle werden in der Standard-Arbeitsliste bewusst reduziert.
- Vollautomatischer Import aus einer geschützten kantonalen Quelle ist technisch vorbereitet, braucht aber eine echte Zugangsquelle oder einen Token.

## Lizenz

Für die eigenen Projektinhalte gilt die [Projektlizenz](LICENSE). Nutzung, Bearbeitung, Weitergabe und Verkauf sind auch kommerziell erlaubt. Pro Anbieter, Projekt und Kalenderjahr sind die ersten CHF 10’000 Umsatz aus der Software abgabefrei. Auf den Umsatz darüber gehen 5 % an die Rechteinhaber. Bei CHF 12’000 Umsatz beträgt die Abgabe CHF 100. Bei der Weitergabe müssen die Namensnennung von Andrin Maag (Momik-jpg), die übrigen Urheberhinweise und der Lizenztext erhalten bleiben. Die Nutzung muss dem anwendbaren Recht entsprechen. Die Bereitstellung erfolgt ohne Gewähr und, soweit gesetzlich zulässig, ohne Haftung. Für die [mitgelieferten Bibliotheken](public/vendor/THIRD_PARTY_NOTICES.md) gelten ihre jeweiligen Lizenzen.
