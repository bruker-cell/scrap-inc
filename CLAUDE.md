# CLAUDE.md – Einstieg für Claude in SCHROTTWERK (`scrap-inc`)

Willkommen! Dieses Repo enthält **SCHROTTWERK**, Pauls 3D-Desktop-Browser-Spiel (Three.js r187, ES-Module, ohne Build-Schritt, live auf `https://bruker-cell.github.io/scrap-inc/`).

## Sofort-Start (bitte zuerst lesen)
1. **[`AGENTS.md`](./AGENTS.md)** – Alle verbindlichen Design-, Blender-, Performance-, UI- und Test-Regeln (7 feste Regeln, Node-Namen, Draw-Call-Budget `< 150`, kein `alert`/`confirm`, Cache-Buster `main.js?v=N`).
2. **[`SESSION-STATE.md`](./SESSION-STATE.md)** – Exakter aktueller Projektstand, erledigte Meilensteine, Messwerte und sinnvolle nächste Schritte.

## Wichtigste Kurzregeln für Claude
- **Sprache:** Antworten an Paul immer kurz und in einfachem Deutsch. Commit-Nachrichten kurz und auf Deutsch direkt auf `main`.
- **Desktop-First:** Steuerung & HUD sind für Desktop (`1280×720`) optimiert; Hochformat (`390×844`) trotzdem kollisionsfrei halten.
- **Blender-Assets:** Alle 3D-Modelle werden per Headless-Blender-Python-Skripten (`tools/blender/*.py`) erzeugt und als `.glb` + `.blend` gespeichert (keine `.blend1`). Animierte Node-Namen (`MuzzleGlow`, `Beacon`, `PressHead`, `CraneTrolley`, `CraneCable`, `CraneClaw`) und die 4 `scrap_pack.glb`-Meshes (`ScrapCan`, `ScrapMotor`, `ScrapBoard`, `ScrapBitcoin`) niemals umbenennen.
- **Starten und Anschauen:** Nichts als fertig melden ohne `node --check`, lokalen `python3 -m http.server`, echten Browser-Check (`/?demo=1`, `/?tree=1`, `/?demo=1&tier=2`), **0 Konsolen-/404-Fehler**, `renderer.info.render.calls < 150` und eigene Screenshot-Kontrolle.
- **Nach größeren Änderungen:** `SESSION-STATE.md` aktualisieren und Cache-Buster in `index.html` hochzählen.
