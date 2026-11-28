# Serverseitige Abläufe

Der Browser ruft `workflow` in `europe-west3` auf. Firebase überträgt und prüft das ID-Token; `functions/src/workflow.ts` liest Rolle und Eigentum innerhalb der Transaktion. Es gibt keinen Client-Fallback bei fehlender Function.

| Aktion | Berechtigt | Serveränderung |
| --- | --- | --- |
| `respondToBooking` | Anbieter der Anfrage | Ablehnen oder Preis bestätigen, Job erzeugen, Anfrage verknüpfen |
| `cancelBooking` | Kunde der Anfrage | Offene Anfrage zurückziehen |
| `createOffer` / `withdrawOffer` | Anbieter | Eigenes Angebot und Angebotszähler gemeinsam ändern |
| `decideOffer` | Kunde des Auftrags | Ablehnen oder Auftrag vergeben, Job erzeugen, konkurrierende Angebote schließen |
| `cancelOrder` | Kunde des Auftrags | Offenen Auftrag stornieren, Angebote schließen, Zähler leeren |
| `changeJobStatus` | Beteiligte gemäß Übergangsregel | Job starten/abschließen/stornieren und verknüpften Auftrag mitführen |

IDs, Entscheidungen und Geldbeträge werden zur Laufzeit geprüft. Kontakte kommen aus den privaten Profilen; Preis und Jobinhalt aus den Quelldokumenten. Private Auftragsadressen gelangen erst in den zugewiesenen Job. Der Browser kann weder Jobdaten noch Rollen, Kontakt-Snapshots oder Zähler für die Entscheidung vorgeben.

Gleichzeitige Zusagen werden über Firestore-Transaktionen serialisiert. Wiederholung einer erfolgreichen Zusage liefert die bestehende Job-ID. Eine erneute Zusage mit anderem Preis wird abgelehnt. Angebotsqueries laufen innerhalb der Servertransaktion, damit während einer Vergabe kein neues offenes Angebot zurückbleibt. Maximal 400 offene Angebote pro Auftrag halten die gemeinsame Vergabe/Stornierung innerhalb eines begrenzten Schreibumfangs.

Services, neue Anfragen, neue Aufträge und erlaubte Inhalts-/Fotoänderungen nutzen weiterhin Firestore mit Security Rules. Die abgeleiteten Abläufe und Statusentscheidungen gehören ausschließlich der Function.

## Lokal

Node.js 22 und Java verwenden, dann:

```sh
pnpm install --frozen-lockfile
pnpm functions:build
firebase emulators:start --project demo-linq
```

In einem weiteren Terminal `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` und `GCLOUD_PROJECT=demo-linq` setzen und `pnpm db:seed` ausführen. Die App mit `NEXT_PUBLIC_FIREBASE_EMULATOR=true` und `NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-linq` starten. Ports: Auth 9099, Firestore 8080, Functions 5001, Storage 9199.

`pnpm check` prüft Lint, Typen, Functions-Build und Offline-Tests. `pnpm test:rules` prüft zusätzlich Regeln und echte Servertransaktionen im Firestore-Emulator. `pnpm test:browser` startet Auth, Firestore und Functions, seedet ausschließlich `demo-linq` und prüft die Navigation auf Desktop und Mobilgerät.

## Umstellung eines bestehenden Projekts

Function, Regeln und Frontend gehören zu derselben Veröffentlichung. Zuerst die Function bereitstellen, dann das neue Frontend und die restriktiveren Regeln in einem abgestimmten Wartungsfenster aktivieren. Ältere geöffnete Clients müssen neu geladen werden; ihre bisherigen direkten Transaktionen werden danach absichtlich abgewiesen.

```sh
firebase deploy --only functions --project <projekt-id>
# Frontend veröffentlichen und anschließend die Regeln aktivieren:
firebase deploy --only firestore:rules,firestore:indexes --project <projekt-id>
```

Es wurde kein Cloud-Deployment durch diese Codeänderung ausgeführt. Bestehende Jobs und Anfragen behalten ihr Schema. Vorhandene Aufträge brauchen ihre private Adresse; fehlt sie, bricht die Vergabe ohne Teiländerungen ab.

## Seeds und Bilder

Alle Services, Aufträge und Jobs haben lokale Demobilder unter `/demo/`. Die Dateien werden mit der App ausgeliefert und brauchen keinen Storage-Upload. `path: ""` verhindert Löschversuche in Firebase Storage. Es handelt sich um illustrative Demofotos, nicht um Nachweise real ausgeführter Arbeiten. Quellen stehen in `public/demo/sources.json`.

`pnpm db:seed` leert standardmäßig die Zieldatenbank. Für ein echtes Projekt bleibt deshalb `--confirm-project <projekt-id>` erforderlich. `--keep` überspringt das Leeren, überschreibt aber weiterhin Dokumente mit denselben Seed-IDs. Die Daten werden vorab auf Konsistenz geprüft; bei einem Netzwerkfehler zwischen Schreibbatches ist der gesamte Seed-Lauf nicht atomar.

Grundlagen: [Firebase Callable Functions](https://firebase.google.com/docs/functions/callable) und [Firestore-Transaktionen](https://firebase.google.com/docs/firestore/manage-data/transactions).
