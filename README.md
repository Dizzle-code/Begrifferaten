# Begrifferaten

Ein Wort- und Begriffe-Ratespiel für Smartphones – Multiplayer direkt von Gerät zu Gerät.

Jede Runde gibt es eine Aufgabe, z. B. **„Nenne ein Brot."** Wer nur „Brot" sagt, bekommt 3 Punkte.
„Vollkornbrot" bringt 10, „Pumpernickel" 45, „Vinschgauer" 100. **Je seltener der Begriff, desto mehr Punkte.**

## Spielablauf

1. **Raum erstellen** → 5-stelliger Raumcode, Einladung per Teilen-Dialog, Link oder QR-Code.
2. **Aufgabe**: Jeder gibt einen Begriff ab, solange die Zeit läuft (ein Entwurf wird kurz vor Ablauf automatisch abgegeben).
3. **Auflösung**: Die Antworten werden der Reihe nach aufgedeckt – die seltenste zuletzt – und landen auf der *Seltenheitsleiter*.
   Besonders gute Ideen bekommen einen *Geistesblitz* von den Mitspielern.
4. **Punktestand** mit animierter Rangliste, am Ende Siegertreppchen und die besten Begriffe der Partie.

## Punkte – fair und nachvollziehbar

| Baustein | Punkte |
|---|---|
| Oberbegriff („Brot" bei „Nenne ein Brot") | 3 |
| Häufig / Geläufig / Selten / Rar / Exotisch | 10 / 25 / 45 / 70 / 100 |
| Gleiche Antwort mehrerer Spieler | Seltenheitspunkte werden **geteilt** |
| Unikat (als Einzige/r genannt) | +5 |
| Tempo (je nach Restzeit) | bis +10 – nie mehr als der Abstand zur nächsten Seltenheitsstufe |
| Glanzstück (im Lexikon markierte, besonders coole Begriffe) | +20 |
| Geistesblitz von Mitspielern | +10 je Stimme, max. +30 |

**Erkennung:** Groß-/Kleinschreibung, Umlaute (ae/ä), Artikel und Plural werden toleriert.
**Prüfung beim Abgeben – nichts wird still verändert.** Beim Absenden schaut das Spiel, ob die Antwort
- **Englisch** ist („cheese" → „Meinst du *Käse*?"),
- einen **Tippfehler** hat („Pumpernikel" → „Meinst du *Pumpernickel*?"),
- **nur der Oberbegriff** ist („Brot" bringt 3 Punkte – „Genauer werden" oder „So abgeben"),
- **gar kein Wort** ist („xqzt").

Bei englischen Wörtern und Oberbegriffen entscheidet der Spieler („Ja" oder „So abgeben"), beides zählt.
Zusammensetzungen, die auf einen bekannten Begriff enden („Kürbiskern-Vollkornbrot"), gelten als eigene
Wortschöpfung und bringen so viel wie der bekannte Begriff – ein angeklebtes Wort lohnt sich also nicht. **Wörter, die nicht im Wörterbuch stehen,
lassen sich gar nicht erst abgeben** („Kennt das Wörterbuch nicht – versuch ein anderes Wort"); dasselbe gilt für
Tippfehler (nur „Ja, *Vorschlag*" oder selbst korrigieren) und Nicht-Wörter. Auch wenn die Zeit abläuft, wird nur
abgegeben, was zählt.

**Freie Antworten** (Schalter in den Spielregeln der Lobby, standardmäßig aus): Ist er an, darf man auch Wörter
abgeben, die nicht im Wörterbuch stehen – nach einem Hinweis („Trotzdem abgeben"). Sie zählen als „Geläufig", aber
nur, wenn der Gastgeber sie beim Aufdecken anerkennt (allein gespielt zählen sie sofort). Nicht-Wörter bleiben gesperrt.

**Abstimmungen** (Schalter, standardmäßig aus): Ohne Abstimmung entscheidet allein das Wörterbuch, niemand kann
Antworten abwählen. Ist der Schalter an, kann die Runde Wörter aus dem erweiterten Wörterbuch und eigene
Wortschöpfungen per Mehrheit ablehnen. Eigene Antworten kann man weder bewerten noch mit Geistesblitzen versehen.

**Wörterbuch.** Kern ist das handkuratierte Lexikon (`src/lib/data/lexikon-*.ts`): 36 Aufgaben aus 9 Themen mit über
4.000 eingestuften Begriffen, als einfache Textliste leicht erweiterbar:

```
# id | kategorie | Aufgabe | Hinweis | Oberbegriffe
Vollkornbrot=1; Pumpernickel=3; Vinschgauer/Vinschger=5!
```

Dazu kommen **Marken und neuere Begriffe** (`src/lib/data/marken.ts`: Fanta, Haribo, Porsche, Influencerin, Padel …)
und ein **erweitertes Wörterbuch** (`src/lib/data/generated.json`) mit rund 87.000 weiteren Begriffen – darunter
17.000 Flüsse weltweit, je knapp 6.000 Säugetier- und Vogelarten mit deutschem Namen, 6.400 deutsche Orte,
600 Hunderassen und 440 Käsesorten – sowie 13.000 englischen Übersetzungen. Erzeugt wird es mit `scripts/build-lexicon.py` aus offenen Daten:

- [Open English WordNet](https://en-word.net) – die vollständige Begriffshierarchie (alle Vögel, Werkzeuge, Käsesorten …),
- [OdeNet](https://github.com/hdaSprachtechnologie/odenet) (Offenes Deutsches WordNet, aus OpenThesaurus) und
  [ConceptNet 5.7](https://conceptnet.io) (u. a. Wiktionary) – deutsche Wörter, Beugungsformen und Übersetzungen,
- [Wiktionary](https://de.wiktionary.org) (deutsche Ausgabe, über [wiktextract/kaikki.org](https://kaikki.org)) – die
  „Unterbegriffe“ jedes deutschen Substantivs (Käse → Kefalotiri, Valbreso …); bei mehrdeutigen Wörtern („Gericht“,
  „Boxer“, „Export“) wird nur die Bedeutung verfolgt, deren Unterbegriffe zu den handverlesenen Antworten passen,
- [OpenThesaurus](https://www.openthesaurus.de) – deutsche Synonymgruppen mit Oberbegriff-Verknüpfungen,
- [Wikidata](https://www.wikidata.org) – alle Mitglieder einer Klasse (Hunderassen, Käsesorten, Cocktails, Tänze,
  Brettspiele, Säugetier- und Vogelarten mit deutschem Namen …); die Zahl der Wikipedia-Artikel zu einem Eintrag
  bestimmt mit, wie geläufig er ist,
- [GeoNames](https://www.geonames.org) – deutsche Orte; je kleiner, desto seltener,
- [wordfreq](https://github.com/rspeer/wordfreq) – Worthäufigkeit → Seltenheitsstufe.

Mehrdeutige Treffer werden gefiltert (z. B. „Organ → Reichstag“). Handverlesene Einträge haben immer Vorrang;
Wörter aus dem erweiterten Wörterbuch sind höchstens „Rar“ und zählen immer (mit eingeschalteten Abstimmungen, solange die Runde nicht mehrheitlich widerspricht).

**Englisch:** Englische Antworten zählen wie das deutsche Wort („cheese“ = Käse; der Hinweis bietet die deutsche
Schreibweise an). Gibt es kein deutsches Wort, zählt der englische Begriff selbst („Brownie“).

Lizenzen der Daten: ConceptNet, OdeNet, Wiktionary, OpenThesaurus und wordfreq [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), Wikidata [CC0](https://creativecommons.org/publicdomain/zero/1.0/),
Open English WordNet und GeoNames [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `generated.json` wird unter
CC BY-SA 4.0 weitergegeben.

## Peer-to-Peer-Architektur

- **WebRTC-Datenkanäle** zwischen allen Geräten (Vollvermaschung, bis 12 Spieler). Es gibt keinen Spielserver.
- **Verbindungsaufbau** ohne eigene Infrastruktur über [Trystero](https://github.com/dmotz/trystero):
  Die Geräte finden sich gleichzeitig über **zwei unabhängige öffentliche Netze** (Nostr-Relays und BitTorrent-Tracker).
  Fällt eines aus, funktioniert das andere. Der Raumcode dient als Passwort, die Metadaten auf den Relays sind verschlüsselt.
  Danach laufen alle Spieldaten direkt zwischen den Geräten.
- **Gastgeber-autoritativ**: Das Gerät des Gastgebers führt die Spiel-Engine (`src/lib/game/engine.ts`, reine Funktionen)
  und verteilt den Spielstand; alle anderen senden Aktionen, die bis zur Bestätigung erneut gesendet werden.
- **Ausfallsicher**:
  - Verlässt der Gastgeber das Spiel, übernimmt nach ~5 s automatisch der am längsten anwesende Spieler aus dem letzten Spielstand.
  - Nach einem Neuladen tritt man mit derselben Spieler-ID wieder bei (Punkte bleiben erhalten).
  - Gibt es kurzzeitig zwei Gastgeber (z. B. nach einem Funkloch), gewinnt eindeutig der neuere Stand (Epoche), danach der früher Beigetretene.
  - Timer laufen in Gastgeber-Zeit mit Uhrenabgleich; doppelt empfangene Nachrichten werden verworfen.
- **Grenzen**: In sehr restriktiven Netzen (symmetrisches NAT, manche Firmen-/Mobilfunknetze) kann eine direkte Verbindung scheitern.
  Dann hilft ein TURN-Relay, das optional per `localStorage.setItem('bg.turn', JSON.stringify({urls:'turn:…', username:'…', credential:'…'}))` hinterlegt werden kann.

## Plattformen

- **Web / PWA**: läuft in jedem aktuellen Browser auf iOS und Android, installierbar („Zum Home-Bildschirm"), App-Hülle offline verfügbar.
- **Native Apps (iOS & Android)** über [Capacitor](https://capacitorjs.com): Projekte liegen in `ios/` und `android/`.
  Die Capacitor-CLI benötigt **Node ≥ 24**, für die Builds Xcode bzw. Android Studio.

```bash
npm run cap:android   # baut, synchronisiert und öffnet Android Studio
npm run cap:ios       # baut, synchronisiert und öffnet Xcode
```

**Fertiges APK**: Der Workflow `.github/workflows/android.yml` baut bei jedem Push ein Debug-APK und stellt es
unter *Releases → android-latest* zum Download bereit (Installation aus unbekannten Quellen erlauben).

Für Einladungslinks aus den nativen Apps die öffentliche Web-Adresse setzen: `VITE_PUBLIC_URL=https://… npm run build`
(ohne diese Angabe teilt die App nur den Raumcode). Der APK-Workflow nimmt die Repository-Variable `PUBLIC_URL`,
sonst die GitHub-Pages-Adresse https://dizzle-code.github.io/Begrifferaten/.

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver (auch im LAN erreichbar)
npm test           # Unit-Tests: Abgleich, Punkte, Engine, Lexikon-Konsistenz
npm run check      # Typprüfung
npm run build && npm run e2e   # Browser-Test mit 3 Spielern inkl. Gastgeber-Ausfall und Neuladen
```

Mit `?net=local` in der URL sprechen Browser-Tabs über einen `BroadcastChannel` statt WebRTC miteinander –
praktisch, um eine Partie mit mehreren Tabs auf einem Rechner zu testen.

**Deployment**: Der Workflow `.github/workflows/ci.yml` testet jeden Push und veröffentlicht den Standard-Branch auf GitHub Pages
(https://dizzle-code.github.io/Begrifferaten/)
(in den Repository-Einstellungen unter *Pages → Source* „GitHub Actions" wählen).

## Projektstruktur

```
src/
  lib/game/      normalize.ts · match.ts · scoring.ts · engine.ts · types.ts
  lib/data/      Lexikon (Aufgaben, Begriffe, Seltenheitsstufen)
  lib/net/       transport.ts (WebRTC/Trystero, BroadcastChannel) · session.svelte.ts (Sync, Host-Übergabe)
  components/    Home · Lobby · Question · Reveal · Scores · Final · RarityLadder · TopBar
tests/           Vitest
scripts/e2e.mjs  Playwright-Mehrspieler-Test
scripts/build-lexicon.py  erzeugt das erweiterte Wörterbuch (WordNet, OdeNet, ConceptNet, Wiktionary, OpenThesaurus, Wikidata, GeoNames, wordfreq)
scripts/fetch-sources.py  lädt die Rohdaten von Wiktionary, OpenThesaurus und Wikidata
```
