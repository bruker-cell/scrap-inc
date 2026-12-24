# SESSION-STATE – SCHROTTWERK (`scrap-inc`)

**Stand:** 2026-12-24 | **Letzte Code-Commits:** `b7a9a6a` (Balance), `ba36397` (Erfolge) | **Live-URL:** `https://bruker-cell.github.io/scrap-inc/`
**Test-URLs:** `/` (Start), `/?demo=1` (alle Maschinen + Schrott), `/?tree=1` (Skilltree), `/?demo=1&tier=2` (Prestige-Theme)

---

## 1. Was bereits fertig & verifiziert ist
- **Core-Gameplay & Meta-Progression:** Ego-Eimer → Sauger-Kanone mit Spiral-Saugwirbel, Schredder (1 & 2), Förderband, Sammel-Bots, Schmelzofen, Stahl-Presse, Überkopf-Kran mit Schienen/Greifer-Statemachine, 4 Tages-Events, 76-Knoten-Skilltree (4 Äste), Prestige-Ausbau („Werk-Stufe“) mit Hallen-Themes (`tier=1|2|3`).
- **Balance & Spielgefühl:** Tage 1–5 + Prestige abgestimmt (`config.js`), kompakte **„Nächstes Ziel“**-Meilenstein-Karte unten links (`getNextMilestone` in `progress.js`), abklingender Kamera-Rückstoß/Micro-Shake bei Sauger/Schredder/Presse.
- **Grafik & Postprocessing:** Echter offline `UnrealBloomPass` (`vendor/postprocessing/`), PBR-Normal-/Roughness-Maps (`visuals.js`), Stylized Rim-Light, satt cyan kalibrierte Sauger-Ringe (`tuneVacuumRingMaterial` + `tuneBloomPass`), Boden-Pfeile, Retro-Poster, Stromkästen.
- **20 optimierte `.glb`-Modelle (alle HTTP 200):**
  - **7 Blender-Hero-Modelle** (`assets/models/`, `tools/blender/build_hero_assets.py` + `build_dropoff_pit.py`): `vacuum_cannon.glb` (162 KB, 3.504 Tris), `shredder.glb` (222 KB, 4.204 Tris), `collector_bot.glb` (161 KB, 3.092 Tris), `furnace.glb` (130 KB, 2.242 Tris), `press.glb` (144 KB, 2.354 Tris), `crane_claw.glb` (172 KB, 3.516 Tris), `dropoff_pit.glb` (188 KB, 2.880 Tris, echtes Achteck-Bodenloch bei `(0, -2.2)`, Live-`CanvasTexture`-Zähler, Gegenlauf-Walzen, automatisches Einsaugen + `[E / LMB]`) — alle mit Bevels, BVH-Vertex-AO, Edge-Wear, prozeduralen Texturen (`<= 256 px`). Vorher/Nachher-Renders liegen in `assets/concepts/renders/`.
  - **1 Blender-Schrott-Paket** (`assets/models/scrap_pack.glb`, 81 KB, `tools/blender/build_scrap_pack.py`): `ScrapCan`, `ScrapMotor`, `ScrapBoard`, `ScrapBitcoin` per 4 `InstancedMesh`es (Kapazität 260 je Typ) in `main.js`.
  - **12 Kenney CC0-1.0 Hallen-Props** (`assets/models/cc0/`, alle `< 45 KB`, dokumentiert in `assets/models/cc0/LICENSES.md`): Fässer, Kisten, Palette, 2 animierte Roboterarme, Rohrventil, Orange/Grün-Container, Schrottmulde, Terminal, Warnleuchte.
- **Komfort, UI & Technik:**
  - Skilltree (`tree.js`) zentriert sauber mit `+20 px` Abstand oben und `+16 px` unten (`1280×720`).
  - HUD-Toolbar (`#hud-tools`): Mute-Button (`M`), Lautstärke-Regler, dezenter Web-Audio-Fabrik-Hintergrundton (`createFactoryAmbience`) + gespeicherte Audio-Prefs (`schrottwerk_audio_v1`).
  - Inline-Save-Modal (`#save-modal`): Export/Kopieren & v1/v2/v3-Import ohne `alert`/`confirm`.
  - `favicon.svg` eingebunden, Cache-Buster aktuell `main.js?v=22`.
- **Erfolge & Statistik (2026-12-20):** 🏆-Knopf in `#hud-tools` öffnet `#stats-modal` (Inline, Esc/✕/Klick daneben schließt). 11 Erfolge als Daten in `config.js` (`ACHIEVEMENTS`). Statistik in `progress.stats` (`scrap`, `bitcoins`, `days`, `bestDay`, `fastestDay`) + `progress.ach`, beides als optionale Felder im v3-Save (alte Saves ohne Felder laden mit Nullwerten). Teile zählen beim Fertig-Verarbeiten (Schredder, Presse, `settlePending`). „Schnellster Tag“ = `state.clearSec`: Sekunden bis die Halle nach der letzten Lieferung leer ist (Boden, Flugteile, Tank).
- **Balance-Pass (2026-12-20, per Simulation, ohne Spieltest):**
  - Bonuspunkte pro Tag = `(Tagesgeld / 125) ^ 0.6` (`tree.pointExponent`, vorher linear). Grund: linear war der ganze Baum (938 Pkt) bei optimalem Spiel ab Tag 4 gekauft (Tag 4: +3.322 Pkt).
  - `prestige.baseTarget` 4000 → 15000, und das Ziel zählt nur noch Ertrag seit der letzten Werk-Stufe (`progress.tierEarned`). Vorher war Werk-Stufe 2 schon an Tag 2 möglich und ab Stufe 3 sofort an Tag 1, weil `totalEarned` nie zurückgesetzt wurde. Jetzt: optimal Tag 4 je Stufe.
  - Krypto-Welle +8 % → +4 % Bitcoin-Chance (`events.krypto.bonus`). Vorher ca. +90 % Tagesgeld, Schredder-Fieber nur +15 %.
  - Nicht geändert (ohne Spieltest nicht belegbar): Sauger-Tempo, Event-Häufigkeit (jeden Tag ab Tag 2), Skill-Kosten.
  - Auffällig, nicht geändert: Schredder-Tempo-Skills bringen kaum Geld, weil `settlePending` die Warteschlange am Tagesende sofort auszahlt.

- **Kein Tages-Timer mehr (2026-12-20, Pauls Spieltest):** Lieferungen kommen ab `day.firstDeliverySec` (6 s) im Abstand `day.deliveryGapSec` (25 s, Stat `deliveryGap`). Sobald die letzte Lieferung gelandet ist, endet der Tag und der Aufzug öffnet. Liegengebliebener Schrott verfällt wie vorher. HUD zeigt statt Uhr `📦 x/y`, danach `🛗 AUFZUG`. Umgebaut (IDs gleich): `g3` „Längerer Tag“ → „Express-Lieferung“ (−15 % Abstand pro Stufe), `x4` „Reststrom-Akku“ → Schredder 10 % schneller. „Schnellster Tag“ (`clearSec`) unverändert.
- **Geld hat einen Zweck + Prestige-Sperre (2026-12-21, Pauls Wahl „Maschinen-Shop + Verschleiß“):**
  - Maschinen-Knoten kosten Geld statt Punkte (`price`/`priceStep` in `config.js`): `b7` $1.000, `g5` $2.000, `g8` $3.500, `r7` $5.000, `g11` $12.000, `g9` $10.000 (+$8.000), `g17` $40.000. Kauf im Skilltree, `progress.money` wird bezahlt, `main.js` übernimmt per `onBought` in `state.money`.
  - Verschleiß (`CONFIG.wear`, `progress.blade` 0–1, optionales Save-Feld `blade`): jedes Teil in Schredder oder Schacht kostet 0,5 % Schärfe. Stumpf = bis −50 % Geld pro Teil und halbes Schredder-Tempo. Ab 35 % Warnung. Nachschleifen im Skilltree (Knopf „🔧 MESSER SCHLEIFEN“), Preis = Stumpfheit × $400 × Verkaufswert-Multiplikator. Prestige macht die Messer wieder scharf.
  - Prestige-Sperre (`tier` am Knoten): Knoten mit Punkte-Kosten 5–6 erst ab Werk-Stufe 2, ab 7 erst ab Werk-Stufe 3 (17 von 76 Knoten, Schloss-Badge `🔒2`/`🔒3`). Hinweis: Prestige setzt Geld, Skills und Maschinen zurück (`doPrestige`).
  - Nächster Tag startet nur noch automatisch, wenn nichts mehr kaufbar ist und die Messer scharf sind.
  - Nicht per Spieltest geprüft: Preise und Verschleißrate. Zum Tunen nur `config.js` ändern.

- **Lebendige Halle (2026-12-21, Pauls Wunsch „nicht so stumpf“):** 4 neue Blender-Dateien + `life.js`. 3 Arbeiter-Roboter „Schrotti“ (winken, jubeln bei Geld, laufen, arbeiten), 2 große Fenster in der Nordwand mit Schrottplatz im Sonnenuntergang, 2 drehende Kräne, Rauch, Laster fährt bei Lieferung ans Tor und kippt ab, Decken-Förderer, 4 Lüfter, 4 Schrottberge, Sonnenstrahlen, bemalter Boden, bunte Dosen/Motoren (Farbdrehung pro Teil). Eingespart: Poster/Schilder in 1 Textur, Architektur und Bänder gebündelt.

- **Look, Spielgefühl, Ziele, Schnittwerte, Abwechslung (2026-12-22, Pauls Auftrag mit 5 Referenzbildern):**
  - Look nach „Can 'Em All“: orange/grün/creme Paneele, glänzende Fliesen, Tor mit Leuchtleiste, Grube mit Flammen und Schrottmeer, Tafel „SCHROTT HEUTE“. Tonemapping Neutral statt ACES. Sauger-Modell bewusst unverändert.
  - Spielgefühl: Sog-Trichter, Funken je Material, Münz-Fontäne, Geldzahlen fliegen zur Geld-Karte, 18 neue Klänge.
  - Tutorial (6 Schritte, T überspringt, `?tutorial=1`) und 2 bis 3 Tagesaufträge mit Bonus (Save-Feld `goals`).
  - Drehzahl und Vorschub am Pult (F), je 5 Stufen, sofort sichtbarer Tipp, keine Formeln (Pauls Wunsch): optimal bis +35 % Geld, 25 % schneller, 40 % weniger Verschleiß; nie schlechter als vorher (Save-Feld `cut`).
  - 5 neue Schrottarten (Reifen, Fass, Kabel ab Stufe 2, Akku ab 3, Turbine ab 4) und je ein Anbau mit Spezialmaschine (+60 % für „ihren“ Schrott).
  - Nicht geprüft: echter Spieltest, Klang nach Gehör, Bildrate auf echter Grafikkarte, Optik ab Stufe 5. Gerechnet, nicht gespielt: Schnittwerte bringen ca. +13 % (nie eingestellt) bis +37 % (perfekt), Aufträge an Tag 1 ca. +30 %. Prestige kommt dadurch früher (`prestige.baseTarget` prüfen).

- **Ruhigerer Bildschirm (2026-12-23, Pauls Wunsch „zu viel gleichzeitig“):** Schilder-Stapel unter der Geld-Karte entfernt, höchstens 3 Geldzahlen (kleiner, zählen zusammen), keine doppelten Meldungen (Auftrag, Erfolg, Messer, Crit, Event-Bonus). Erledigte Aufträge blenden nach 4 s aus, Event-Erklärung nach 12 s, Ton/Save-Leiste nur ohne Mausfang (Esc). Leuchten ca. 20 bis 25 % schwächer: `tuneBloomPass`, `HALO_DIM`, `ledIntensity` in `visuals.js`, Funken und Sog in `feel.js`.

- **Abriss-Update (2026-12-24, Pauls Auftrag „ausführlich recherchieren und alles umsetzen“, Quellen in `docs/recherche.md`):**
  - Wracks (Waschmaschine, Automat, Auto) kommen mit der zweiten Lieferung. Hammer erscheint beim Ansehen, Treffer auf den Ring zählen doppelt. Beute und Härte in `CONFIG.wrecks`.
  - 12 Fundstücke mit kleinen Dauer-Boni, Regal an der Westwand, Übersicht im 🏆-Fenster.
  - Am Tagesende eine von 3 Lieferungen wählen (neu: Abriss-Tag, Eilauftrag, Großkunde). Gleicher Tag = gleiche Angebote, Neuladen ändert nichts.
  - 11 Skills mit Extra-Fähigkeit auf voller Stufe, Patent-Wahl bei jedem Werk-Ausbau (alte Spielstände dürfen nachholen).
  - Riesenroboter: 6 Bauteile, je +10 % Geld für immer, sichtbar durchs rechte Fenster.
  - Skilltree zeigt nur gekaufte Skills, deren Nachbarn und Fragezeichen dahinter; `⌖` zeigt alles.
  - Taste R ruft die nächste Lieferung sofort. Grafik passt sich an, Kamera-Wackeln abschaltbar.
  - Balance (Test-Spieler: 3 Läufe mit 15 Tagen, dann Roboter-Preise erhöht und 2 Läufe mit 20 Tagen): `prestige.baseTarget` 15000 → 18000, `tierScale` 1,8 → 2,4, `minSkills` wächst um 8 pro Stufe. Werk-Ausbau an Tag 4, danach alle 2 bis 4 Tage.
  - Nicht geprüft: echter Spieltest, Klang nach Gehör, Bildrate auf Pauls Laptop, Preis des letzten Roboter-Teils (im Testlauf nach 20 Tagen noch offen).

---

## 2. Letzte verifizierte Messwerte (`?demo=1`, `1280×720`)
- **Konsole / Netzwerk:** 0 JS-Fehler, 0 WebGL-Fehler, 0 HTTP-404-Fehler (inkl. aller neuen GLBs).
- **Performance (`renderer.info.render`):**
  - Szenen-Pass (ohne Shadow-Update): **138 Draw Calls** am Startpunkt (24.12.), mit 3 Wracks und fertigem Roboter 144. Älter (22.12.): Südost-Ecke 139, Stufe 4 Startpunkt 138, Anbauten 43 bis 50; ca. 144.000 Dreiecke
  - Inkl. Shadow-Pass und Bloom: **200 bis 206 Draw Calls**
  - Mobil (`390×844`): **0 Fehler**, Schacht + Display sauber im Bild

---

## 3. Sinnvolle nächste Schritte (falls Paul weitermachen möchte)
- **Spieltest & Feintuning:** Pauls eigenes Feedback aus den ersten 5 Tagen + Prestige einarbeiten (z. B. Kostenkurve, Sauger-Tempo, Event-Häufigkeit).
- **Mehr Content / Endgame:** Weitere Werk-Stufen-Belohnungen, neue Tages-Events oder neue Spezial-Maschinen (z. B. Sortier-Weiche / Magnet-Brücke).
- **Optionales KI-3D-Upgrade:** Falls Paul eigene `.glb`-Modelle aus den 3 Konzeptbildern (`assets/concepts/concept_*.png`) über Hugging Face TRELLIS/Hunyuan3D erstellt, einfach durch `tools/blender/optimize_glb.py` jagen und in `assets/models/` tauschen.
- **Hinweis:** `THREE.PCFSoftShadowMap` wirft in Three.js r187 eine harmlose Deprecation-Warnung (kein Fehler) – bei Gelegenheit optional auf Standard-ShadowMap prüfen.
