# Gemeindequellen exportieren

Die Exporte stehen nur dem Master-Konto zur Verfügung. Die Adressen beziehen
sich auf dieselbe angemeldete Anwendung.

| Ziel | Adresse | Format |
| --- | --- | --- |
| Weiterverarbeitung, bisheriges Format | `/api/admin/municipality-sources/export.csv` | UTF-8 ohne BOM, Komma, LF |
| Tabellenprogramm | `/api/admin/municipality-sources/export.csv?dialect=spreadsheet` | UTF-8 mit BOM, Semikolon, CRLF |
| Strukturierte Rohdaten | `/api/admin/municipality-sources/export.json` | Unverändertes JSON |

Beim Tabellenimport bei Bedarf **UTF-8** und **Semikolon** beim Dateidialog
wählen. Die Erkennung des Trennzeichens hängt von den Einstellungen des
Tabellenprogramms ab. [Microsoft: CSV in UTF-8 öffnen](https://support.microsoft.com/en-us/excel/opening-csv-utf-8-files-correctly-in-excel).

Die CSV-Varianten enthalten dieselben Gemeindequellen und dieselben Spalten.
Zeilenumbrüche innerhalb eines Feldes bleiben Teil des Feldes; die
Tabellen-Variante ändert den JSON-Export nicht.
