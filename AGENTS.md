# SCHROTTWERK (`scrap-inc`) – Regeln für KI-Agenten

Sprache: kurzes, einfaches Deutsch.

## Projekt-Überblick
3D-Fabrik-Incremental-Game mit Three.js (ES-Module, ohne Build-Schritt):
- `index.html`: Einstieg, HUD und Upgrade-Overlay
- `config.js`: Konstanten, Balance-Werte und Upgrade-Definitionen
- `main.js`: Spiellogik, Steuerung, Loop und Audio
- `visuals.js`: 3D-Halle, Schredder, Schrott und Effekte
- `progress.js`: Speicherstand (`localStorage`) und Tagesfortschritt
- `tree.js`: Upgrade-Baum / UI-Logik
- `vendor/`: lokale Three.js-Dateien (kein CDN nötig)

## Vibecoding-Regeln
- **Fehlerliste zuerst:** Lies `../obsidian-second-brain/KI-Programmierung Fehlerliste.md` (falls vorhanden) vor jeder Code-Änderung und wiederhole keinen dort dokumentierten Fehler.
- **Starten und Anschauen:** Eine Syntaxprüfung ist kein Testlauf. Jede sichtbare Änderung im echten Browser starten, im Quer- (`1280×720`) und Hochformat (`390×844`) als Screenshot prüfen und auf Konsolenfehler testen.
- **Performance messen:** Bei 3D-Änderungen `renderer.info.render.calls` und `renderer.info.render.triangles` messen, bevor etwas als flüssig gilt.
- **Modular bleiben:** Logik, Balance (`config.js`), 3D-Darstellung (`visuals.js`) und UI (`tree.js`) getrennt halten; wo sinnvoll JSDoc-Typen ergänzen.
- **Kleine Schritte & Gedächtnis:** Größere Änderungen erst planen, dann umsetzen und unabhängig prüfen (`game-build-and-review`). Bei langen Aufgaben Stand in `SESSION-STATE.md` festhalten (`game-checkpoint`).
