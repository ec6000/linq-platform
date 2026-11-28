# Datenmodell

Stand: 28.11.2026.

## Grundregeln

**Die Firestore-Dokument-ID ist die einzige Identität.** Es gibt kein zweites
numerisches `id`-Feld mehr und keine `counter`-Dokumente. Jede Referenz
(`customerId`, `providerId`, `serviceId`, `assignedProviderId`) enthält die
Dokument-ID des Ziels. Bei Nutzern ist das die Firebase-Auth-UID.

Daraus folgt dreierlei:

- Eine Detailseite ist ein `doc()`-Read statt einer `where("id","==",x)`-Query.
- Ein Insert ist ein einzelner Write. Vorher musste jeder Insert eine
  Transaktion auf ein gemeinsames Zähler-Dokument fahren, was alle Schreibzugriffe
  einer Collection auf etwa einen pro Sekunde serialisiert hat.
- Security Rules können `request.auth.uid` mit der gespeicherten Referenz
  vergleichen. Mit numerischen IDs war das unmöglich.

**Geld** liegt immer als Integer in Cent vor, Obergrenze 100.000.000 (1 Mio. €).

**Orte** haben überall dieselbe Form: `place: { geo: GeoPoint, address, city }`.
In öffentlichen Dokumenten (Aufträge, Services) steht darin nur der Stadtteil,
und die Koordinaten sind auf zwei Nachkommastellen gerundet, also auf etwa einen
Kilometer. `publicPlace()` in `lib/utils/place.ts` ist die einzige Stelle, die
das tut. Die genaue Adresse eines Auftrags liegt getrennt, siehe unten.

**Kontaktdaten** bleiben in privaten Profilen. Die Cloud Function übernimmt
`{ email, phone }` bei Angebot und Zusage aus den Profilen in die beteiligten
Dokumente. Neue Service-Anfragen enthalten die Kontaktdaten des Kunden.
Der Job bekommt beide Seiten; kein Browser braucht Leserechte auf fremde Profile.

**Radien** heißen überall `radiusKm` und sind Kilometer.

**Enum-Werte sind Codes, keine Anzeigetexte.** Alle deutschen Statusnamen und
ihre Farben stehen in einer einzigen Tabelle in `components/StatusPill.tsx`.

## Collections

```
users/{uid}
categories/{slug}
services/{id}
orders/{id}
orders/{id}/offers/{providerUid}
orders/{id}/private/address
bookings/{id}
jobs/{id}
```

### users

Dokument-ID ist die Auth-UID. Das Profil ist privat; Namen, die andere sehen,
stehen denormalisiert in den jeweiligen Dokumenten. Die Rolle wird bei der
Registrierung gewählt und lässt sich danach nicht mehr ändern.

### categories

Unterkategorien sind als Array **im** Kategorie-Dokument eingebettet, nicht in
einer Subcollection. Die Taxonomie ist klein, statisch und wird auf fast jeder
Seite gelesen: so kostet sie eine Query statt acht.

### services

Angebote eines Dienstleisters. Status: `active`, `paused`, `archived`.
Archiviert wird per Statuswechsel, nie gelöscht, damit Buchungen und Jobs ihren
Snapshot behalten.

### orders

Ausschreibungen eines Kunden. Status: `open`, `assigned`, `inProgress`,
`completed`, `cancelled`.

`offerCount` zählt die offenen Angebote und wird bei jedem Angebots-Write
mitgeführt. Dadurch braucht eine Auftragsliste keinen Subcollection-Read, nur um
„3 Angebote" anzuzeigen. Die Cloud Function ändert Angebot und Zähler in einer Transaktion. Direkte
Client-Änderungen an beiden sind gesperrt.

Bearbeiten lässt sich ein Auftrag nur, solange kein Angebot offen ist. Ein
Angebot antwortet auf den Auftrag, wie er dastand; danach bleibt dem Kunden das
Stornieren. Aufträge mit festem Termin verschwinden aus der Suche der Anbieter,
sobald der Termin vorbei ist (`hasExpired`), flexible bleiben stehen.

Öffentlich sichtbar sind der Stadtteil und der abgekürzte Kundenname („Kim M.").
Mit der Vergabe bekommt der Auftrag `assignedProviderId` und `jobId`.

### orders/{id}/private/address

Die genaue Adresse `{ address, geo }`. Lesen und schreiben darf nur der Kunde.
Beim Annehmen eines Angebots kopiert die Transaktion sie in den Job, und erst
dort sieht sie der beauftragte Anbieter.

### offers

Liegen unter `orders/{id}/offers/{providerUid}`. Die Anbieter-UID ist die
Dokument-ID, deshalb ist „ein Angebot pro Anbieter pro Auftrag" eine Eigenschaft
des Datenmodells und keine Regel, an die der Code sich erinnern muss.

Nimmt der Kunde ein Angebot an, werden alle anderen offenen Angebote in
derselben Transaktion abgelehnt. Ein Angebot lässt sich nur zurückziehen,
solange der Auftrag offen ist.

### bookings

Anfragen eines Kunden auf einen Service. Alle Snapshot-Felder werden innerhalb
der Transaktion aus dem Service-Dokument kopiert, nicht vom Client übernommen;
die Regeln vergleichen sie mit dem Service. Der Preisvorschlag des Kunden ist
optional. Beim Annehmen nennt der Anbieter den endgültigen Preis, ohne Preis
entsteht kein Job.

### jobs

Vereinbarte Arbeit. Beide Wege münden hier:

```
Flow A   service → booking → job     (sourceType: "booking")
Flow B   order → offer → job         (sourceType: "order")
```

Vier Status statt vorher sechs: `scheduled`, `inProgress`, `completed`,
`cancelled`. Die alten `open`, `pending` und `accepted` bedeuteten alle
„vereinbart, aber nicht begonnen", weshalb jede Übergangstabelle sie wieder
zusammenfassen musste.

Ein Job lässt sich nur durch die Cloud Function anlegen. Ihre Transaktion
verknüpft Auftrag beziehungsweise Anfrage mit genau einem Job und übernimmt
den vereinbarten Preis. Wiederholte Zusagen liefern dieselbe Job-ID zurück. Der Anbieter führt den Job
(starten, abschließen, stornieren), der Kunde darf nur stornieren, solange er
nicht begonnen hat. Bei Jobs aus Aufträgen folgt der Auftragsstatus dem Job.

Jobs aus Anfragen tragen den Wunschtermin des Kunden als Freitext in `dateText`;
`scheduledAt` ist dann der Zeitpunkt der Zusage und dient nur der Sortierung.

## Fotos

Ein Foto ist überall `{ url, path }`: `url` ist die Download-URL, `path` die
Datei in Firebase Storage. Bei Fotos, die nicht in Storage liegen (lokale Seed-Bilder unter
`public/demo/`), ist `path` leer, und die App löscht nichts dahinter. Pro Liste sind
höchstens 8 Fotos erlaubt (`MAX_PHOTOS`), pro Datei höchstens 5 MB. Vor dem Upload
rechnet der Browser jedes Bild auf maximal 1600 px herunter und kodiert es als
JPEG neu. Dabei fallen die EXIF-Daten weg, also auch der GPS-Standort, den
Handys in jedes Foto schreiben.

| Liste               | wer       | wann                                | Storage-Pfad                       |
| ------------------- | --------- | ----------------------------------- | ---------------------------------- |
| `orders.photos`     | Kunde     | solange der Auftrag bearbeitbar ist | `orders/{customerId}/{orderId}/…`  |
| `jobs.photos`       | Kunde     | solange der Job `scheduled` ist     | `jobs/{jobId}/customer/…`          |
| `jobs.resultPhotos` | Anbieter  | ab `inProgress`, auch nach Abschluss | `jobs/{jobId}/result/…`           |

Beim Annehmen eines Angebots übernimmt der Job die Fotos des Auftrags. Die
Dateien bleiben dabei unter dem Pfad des Auftrags. Entfernt der Kunde ein solches
Foto später aus dem Job, verschwindet nur der Eintrag, nicht die Datei.

Dieselbe Tabelle steht dreimal: in `canEditJobPhotos()` (`lib/utils/jobStatus.ts`),
in `firestore.rules` und in `storage.rules`. Die Storage-Regeln lesen dafür das
Job-Dokument per `firestore.get()`.

Auftragsfotos dürfen alle angemeldeten Nutzer lesen, weil auch der Auftrag
öffentlich ist. Jobfotos lesen nur die beiden Beteiligten. Download-URLs
enthalten ein Token: Wer die URL kennt, sieht das Bild auch ohne Anmeldung. Die
URLs stehen aber nur in Dokumenten, die die Regeln ohnehin schützen.

## Karten

`components/map/PinMap.tsx` ist der gemeinsame Karteneinstieg. Ohne optionalen
Google-Schlüssel zeigt Leaflet die Geoapify-Karte über den Server-Endpunkt
`/api/geoapify/tiles/{z}/{x}/{y}`. Er nutzt denselben `GEOAPIFY_API_KEY` wie die
Ortssuche; der Schlüssel bleibt auf dem Server. Kacheln werden gecacht,
Parameter geprüft und Anfragen pro Client begrenzt. Bei Ladefehlern gibt es eine
erneute Ladeoption. `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` aktiviert alternativ die
bisherige Google-Karte. Beide Varianten werden an vier Stellen benutzt:

- **Service-Suche** (Kunde): Services als Pins. Der gewählte Service zeigt seinen
  Einsatzradius als Kreis.
- **Auftragssuche** (Anbieter): Aufträge als Pins, dazu der eigene Startpunkt und
  der gewählte Umkreis.
- **Auftrag** (Anbieter): nur ein Kreis um den Stadtteil, keine Adresse.
- **Job** (beide): ein Pin auf der genauen Adresse und ein Link zur Route.

Öffentliche Orte sind auf etwa einen Kilometer gerundet. Deshalb zeigen Pins auf
der Suche den Stadtteil, nie die Haustür.

## Skripte

```
pnpm db:seed     leeren und mit einem konsistenten Demo-Datensatz füllen
pnpm db:reset    nur leeren
pnpm db:claim    Demo-Daten einem echten Konto übertragen
```

Ohne `FIRESTORE_EMULATOR_HOST` verlangen alle drei `--confirm-project <id>` und
prüfen zusätzlich, ob der Service-Account zum genannten Projekt gehört.

### Warum die Daten sonst unsichtbar bleiben

Jede persönliche Liste in der App filtert nach der UID des angemeldeten Nutzers.
Gehören die Seed-Daten niemandem, den man sein kann, sieht ein echtes Konto nur
die öffentliche Suche und zwei leere Dashboards.

Dagegen gibt es zwei Wege:

**Als Demo-Person anmelden.** `db:seed` legt zu jeder Person ein
Firebase-Auth-Konto an, dessen UID der Dokument-ID unter `users/` entspricht.
Adressen stehen in `scripts/data/people.ts`, das Passwort ist für alle gleich und
wird am Ende des Seed-Laufs ausgegeben. `--no-auth` überspringt das,
`db:reset` entfernt die Konten wieder.

**Die Daten dem eigenen Konto übertragen.**

```
pnpm db:claim --email <deine-adresse>
pnpm db:claim --email <deine-adresse> --role customer
pnpm db:claim --uid <firebase-uid> --persona seed-p-lehmann
```

Das Eigentum wandert, es wird nicht kopiert: Besitzerfelder, die denormalisierten
Namen und die Rolle im Profil werden umgeschrieben. Angebote liegen unter der
Anbieter-UID als Dokument-ID und werden deshalb neu abgelegt statt aktualisiert.

Ohne `--persona` wählt das Skript die Person mit den meisten Daten. Ein zweiter
Lauf würde deshalb die *nächste* Person nehmen und stillschweigend noch mehr
Daten auf dasselbe Konto häufen, also bricht er stattdessen ab. `--again` erlaubt
es bewusst.

Nach einem Claim einmal neu anmelden, damit die geänderte Rolle greift.

Der Datensatz wird vollständig im Speicher aufgebaut und von
`assertDatasetIsCoherent` geprüft, bevor das erste Dokument geschrieben wird.
Geprüft werden unter anderem: existieren alle referenzierten Nutzer, hat jeder
angenommene Auftrag genau ein angenommenes Angebot, stimmt `offerCount` mit der
Zahl der offenen Angebote überein, hat jede angenommene Buchung ihren Job. Die
Prüfung läuft auch als Test in `tests/seedData.test.ts` mit.

## Rules und Indizes

`firestore.rules`, `storage.rules` und `firestore.indexes.json` liegen im
Projektwurzelverzeichnis, `firebase.json` verdrahtet alle drei.
`tests/rules.test.ts` spielt die Abläufe und die naheliegenden Angriffe gegen den
Emulator durch (`pnpm test:rules`).

```
firebase deploy --only functions,firestore,storage
```

Beim ersten Deploy von `storage.rules` fragt die CLI, ob Storage Firestore lesen
darf. Das muss bestätigt werden, sonst schlägt jede Prüfung über `firestore.get()`
fehl.

Die Indizes decken genau die Queries ab, die die App fährt: Status plus
`createdAt` für die öffentlichen Listen, Besitzer plus `createdAt` für die
eigenen Listen, und `providerId` plus `createdAt` als Collection-Group-Index für
die Angebote eines Dienstleisters.
