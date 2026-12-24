# SCHROTTWERK (`scrap-inc`) – Regeln für KI-Agenten (Gemini / Claude)

Sprache: kurzes, einfaches Deutsch. Live-URL: `https://bruker-cell.github.io/scrap-inc/` (GitHub Pages, Branch `main`).

## 1. Projekt-Überblick (Three.js r187, ES-Module, 100 % offline, kein Build-Schritt)
- `index.html`: Einstieg, HUD, Audio-/Save-Leiste, Save-Modal, Skilltree-Container, Erfolge-Fenster `#stats-modal`, Cache-Buster (`main.js?v=22`)
- `main.js`: Spiellogik, Steuerung, Maschinen/Kran/Bots/Abgabe-Schacht, `InstancedMesh`-Schrott, Postprocessing (`UnrealBloomPass`), Audio, Loop
- `visuals.js`: 3D-Halle, PBR-Texturen, `applyStylizedRim`, `tuneBloomPass`, `tuneVacuumRingMaterial`, `mergeStaticGroupByMaterial`, `createFactoryAmbience`
- `life.js`: Lebendige Halle (Arbeiter-Roboter, Schrottplatz + Laster + Kräne draußen, Decken-Förderer, Lüfter, Schrottberge, Sonnenstrahlen); `life.update()` pro Frame, `life.payout()` bei Geld, `life.blocks()` für Kollision
- `look.js`: Farbpaneele, Flammen-Grube, Anzeigetafel „SCHROTT HEUTE“ (`look.update`, `look.setTheme`); Statisches steckt in 1 Mesh. Modell `pit_scrap.glb` aus `tools/blender/build_look_pack.py`
- `feel.js`: Sog-Trichter, Funken/Späne/Münzen (1 InstancedMesh), fliegende Geldzahlen (`feel.money`, `feel.fountain`). `#money` nie direkt beschreiben, sondern `feel.showMoney`. `sfx.js`: alle Klänge (synthetisch, mit Begrenzer)
- `goals.js` + `goals-logic.js`: Tutorial und Tagesaufträge. Jeder neue Verarbeitungsweg braucht `goals.event('scrap', { item, via })`. Stellschrauben: `GOAL_TUNING`
- `cutting.js` + `cutting-ui.js`: Drehzahl/Vorschub pro Material in je 5 groben Stufen, Pult mit Taste F. Bewusst simpel (Pauls Wunsch: keine Formel, keine genauen Werte). Schlechteste Einstellung = Faktor 1,0 (keine Strafe, Pauls Vorgabe). Stellschraube: `CUT.bonus`
- `areas.js` + `scrap.js`: neue Schrottarten und Anbauten hinter der Südwand (Kabelhalle Stufe 2, Akku-Labor 3, Titan-Schmiede 4). Modelle aus `tools/blender/build_variety_pack.py`, Werte in `CONFIG.scrap` (`tier`, `label`, `cut`) und `CONFIG.areas`
- `abriss-logic.js`: reine Regeln (Angebote, Beute, Fundstücke, Tages-Faktoren `dayFx`), getestet in `tools/tests/abriss.test.mjs`. Neue Tages-Events nur als Eintrag in `CONFIG.events`
- `wrecks.js` (Hammer, Schwachstelle), `finds.js` (Regal), `titan.js` (Riesenroboter + Kamerafahrt, `state.phase = 'finale'`), `choice.js` (Karten-Auswahl, Tasten 1 bis 4), `quality.js` (Grafik Auto/Schön/Schnell, Wackeln; localStorage `schrottwerk_gfx_v1`)
- Extra-Fähigkeiten voll ausgebauter Skills: Text in `MASTERY`, Abfrage mit `mastered(id)`. Patente: `hasPatent(id)`
- Tests: `for t in tools/tests/*.mjs; do node $t; done`
- `config.js`: Konstanten, Balance-Werte (Tage 1–5 + Prestige), 76 Skilltree-Knoten, `ACHIEVEMENTS` (14 Erfolge), `FINDS`, `MASTERY`, `PATENTS`
- `progress.js`: Speicherstand (`localStorage`, v3 mit v1/v2-Migration, optionale Felder `tierEarned`, `stats`, `ach`, `finds`, `dry`, `patents`, `titan`, `pick`; Bereinigung in `cleanExtras`), `addEarned`, `recordScrap`/`recordDay`/`checkAchievements`, `exportSaveString`/`importSaveString`, `loadAudioPrefs`/`saveAudioPrefs`, `getNextMilestone`
- `tree.js`: 76-Knoten-Skilltree-UI mit Auto-Fit zwischen oberem/unterem HUD, Zoom/Pan, Prestige-Button
- `favicon.svg`: Industrielles Zahnrad/Blitz-Favicon
- `vendor/`: Lokale Three.js r187 + `GLTFLoader.js`, `BufferGeometryUtils.js`, `SkeletonUtils.js`, `postprocessing/` (kein CDN!)
- `assets/models/`: 7 Blender-Hero-Modelle inkl. `dropoff_pit.glb` + `scrap_pack.glb` (je `.glb` + `.blend`)
- `assets/models/cc0/`: 12 optimierte Kenney CC0-1.0 Hallen-Props + `LICENSES.md`
- `assets/concepts/`: 3 Konzeptbilder + `renders/` (Vorher/Nachher-PNGs)
- `tools/blender/`: Headless-Blender-Skripte (`build_hero_assets.py`, `build_scrap_pack.py`, `build_dropoff_pit.py`, `optimize_glb.py`)

## 2. 7 feste Design-Regeln (Desktop-First)
1. **Ein Haupt-Werkzeug in Ego-Sicht** (Eimer → Sauger-Kanone).
2. **Festes HUD** (Geld + Zahlen-Feed, Tag + Event, Füllstand, Meilenstein, Audio/Save).
3. **Großer farbiger Skilltree** (76 Knoten, 4 Äste) mit „Nächster Tag“-Knopf.
4. **Kantiger Low-Poly-Look** in Orange, Grün und Blau (Referenz: *Can ’Em All*, *Lost Bitcoin*, *One Man’s Trash*).
5. **Automatisierung als Belohnung** (Förderband, Sammel-Bots, 2. Schredder, Schmelzofen, Presse, Überkopf-Kran).
6. **Viel Zahlen-Feedback** (fliegende `+$`-Zahlen, Crits, Kombos, Bitcoins, Micro-Shake), aber ruhig: höchstens 3 Zahlen gleichzeitig, jede Einnahme nur einmal zeigen, `pushMoneyFeed` nur für Neuigkeiten (Pauls Wunsch).
7. **Meta-Progression:** Gekaufte Upgrades bleiben aktiv; Prestige-Ausbau („Werk-Stufe“) bringt dauerhafte Multiplikatoren, Startpunkte und neue Hallen-Themes (`?tier=2|3`).

## 3. Blender-Pipeline & 3D-Asset-Regeln
- **Umgebung:** Headless Blender 4.x (`blender --background --python <script>.py`). Für den glTF-Exporter muss `python3-numpy` installiert sein (`sudo apt-get install python3-numpy`).
- **Hero-Modelle (`tools/blender/build_hero_assets.py`):**
  - Exportiert `.glb` **und** `.blend` in `assets/models/` (`vacuum_cannon`, `shredder`, `collector_bot`, `furnace`, `press`, `crane_claw`, `dropoff_pit`).
  - Stil: Chunky Low-Poly mit `Bevel` + Auto-Smooth, gebackenes Vertex-Color-AO + Edge-Wear (`COLOR_0`), kalibrierte Emissives für den Bloom.
  - **Pflicht-Node-Namen (werden in `main.js` animiert – NICHT umbenennen!):**
    - `vacuum_cannon.glb`: `MuzzleGlow` (Materialien `VacCyanGlow` / `VacMuzzleGlow`)
    - `collector_bot.glb`: `Beacon`
    - `press.glb`: `PressHead`
    - `crane_claw.glb`: `CraneTrolley`, `CraneCable`, `CraneClaw`
    - `dropoff_pit.glb`: `PitRollerL`, `PitRollerR`, `PitGlowRingL`, `PitGlowRingR`, `PitGlowCore`, `PitBeacons`, `PitDisplayScreen`
  - **Limits:** je Hero-Modell `<= 6000` Dreiecke (Kanone `<= 4000`), `.glb < 250 KB`, Texturen `<= 512 px`.
- **Lebendige Halle (`tools/blender/build_life_pack.py`, einzeln baubar mit `-- worker yard hall heap`):**
  - `worker_bot.glb` (1 Skelett, Aktionen `Idle`, `Walk`, `Wave`, `Cheer`, `Work`), `yard.glb` (`YardStatic`, `YardSky`, `YardCraneJib`, `TruckBody`, `TruckBed`), `hall_dress.glb` (`HallDress`, `HallGlow`, `FanRotor`, `CarrierA`, `CarrierB`), `scrap_heap.glb` (`ScrapHeap`). Namen NICHT umbenennen.
  - Alle Farben als Vertex-Farben, 1 Draw Call pro Mesh. Kulissen dürfen größer sein als Hero-Modelle (`yard.glb` ca. 1 MB). Fenstermaße `WIN` müssen zu `WINDOWS` in `life.js` passen.
- **Abriss-Paket (`tools/blender/build_abriss_pack.py`, einzeln baubar mit `-- wreck finds titan`):**
  - `wreck_pack.glb` (`WreckWasher`, `WreckVending`, `WreckCar`, je mit kaputter Fassung `…B`, dazu `Hammer`), `finds_pack.glb` (`FindShelf`, `Find_<id>` passend zu `FINDS`), `titan.glb` (`TitanFrame`, `TitanLegs`, `TitanBody`, `TitanHead`, `TitanArmL`, `TitanArmR`, `TitanGlow`). Namen NICHT umbenennen.
- **Schrott-Paket (`tools/blender/build_scrap_pack.py`):**
  - Exportiert `assets/models/scrap_pack.glb` (`< 120 KB`) mit exakt **4 einzelnen Root-Meshes** (zentriert auf `(0,0,0)`, Scale `(1,1,1)`, je `<= 450` Tris) für `InstancedMesh`:
    - `ScrapCan`, `ScrapMotor`, `ScrapBoard`, `ScrapBitcoin`
- **Externe CC0-Modelle (`tools/blender/optimize_glb.py`):**
  - Nur echte **CC0 / Public-Domain**-Quellen (z. B. Kenney, Quaternius). Jede Datei in `assets/models/cc0/LICENSES.md` dokumentieren.
  - Optimieren mit: `blender --background --python tools/blender/optimize_glb.py -- in.glb out.glb --tris 3500 --height <m> --max-tex 512` (`< 200 KB`).
- **Sauberkeit:** Immer `.blend1`-Backups vor dem Commit löschen (`rm -f assets/models/*.blend1`).

## 4. Performance-, Rendering- & Code-Regeln
- **Draw Calls niedrig halten:** Ziel `renderer.info.render.calls < 150` im Szenen-Pass (`?demo=1`, aktuell **138**, mit 3 Wracks und fertigem Roboter 144).
  - Statische Gruppen in `main.js` mit `mergeStaticGroupByMaterial(group)` aus `visuals.js` zusammenfassen; animierte Meshes vorher mit `userData.dynamic = true` markieren.
  - Wiederholte Props und alle Schrottteile per `InstancedMesh` zeichnen.
  - Immer prozeduralen Fallback behalten, falls ein `.glb` nicht lädt.
- **Bloom & Farben:** `tuneBloomPass(bloomPass)` (`threshold: 0.94`, `strength: 0.23`) und `tuneVacuumRingMaterial` nutzen, damit Cyan-Ringe satt Cyan bleiben und unter ACES nicht weiß ausbrennen.
- **UI & Save:**
  - **Kein `alert()` / `confirm()` / `prompt()`** – nur Inline-Modals/Toasts.
  - Save-Kompatibilität (v1/v2/v3) und alle 76 bestehenden Node-IDs in `config.js` beibehalten.
  - Nach Änderungen an JS-Dateien den Cache-Buster in `index.html` erhöhen (`main.js?v=N`).
  - URL-Testparameter **`?demo=1`**, **`?tree=1`**, **`?demo=1&tier=2`** immer funktionsfähig halten.

## 5. Vibecoding-, Test- & Git-Regeln
- **Fehlerliste zuerst:** Falls vorhanden, `../obsidian-second-brain/KI-Programmierung Fehlerliste.md` vor jeder Änderung lesen und keinen dort dokumentierten Fehler wiederholen.
- **Starten und Anschauen:** Eine Syntaxprüfung reicht nicht! Vor jeder Fertigmeldung:
  1. `node --check main.js && node --check visuals.js && node --check config.js && node --check progress.js && node --check tree.js && node --check life.js` (genauso `look feel sfx goals goals-logic cutting cutting-ui areas scrap wrecks finds titan choice quality abriss-logic`), dazu die Tests in `tools/tests/`
  2. Lokalen Server starten (`python3 -m http.server`) und im echten Browser (z. B. Playwright Chromium) bei **`1280×720`** und **`390×844`** auf `/`, `/?demo=1`, `/?tree=1`, `/?demo=1&tier=2` testen.
  3. Prüfen: **0 JS-Fehler, 0 WebGL-Fehler, 0 HTTP-404-Fehler**, `renderer.info.render.calls < 150`, Screenshots visuell ansehen.
- **Git-Workflow:** Kurze deutsche Commit-Nachrichten direkt auf `main` pushen (bei HTTP/2-Push-Fehler: `git -c http.version=HTTP/1.1 push origin main`).
- **Übergabe-Gedächtnis:** Nach größeren Meilensteinen `SESSION-STATE.md` aktualisieren.
