---
name: game-verify-visual
description: >-
  Use this skill after any visible change to a browser game (HTML/Canvas/Three.js)
  to enforce Starten und Anschauen: run the game in a real browser, inspect
  landscape and portrait (390x844) screenshots, check console errors, and measure
  3D performance.
---

# Starten und Anschauen: Spielprüfung im Browser

Eine Syntaxprüfung beweist nur, dass Code lädt – nicht, dass das Spiel gut aussieht oder flüssig läuft (vgl. `Starten und Anschauen.md`).

## Pflichtschritte

1. **Im echten Browser starten:**
   - Starte einen lokalen Server (z. B. `python3 -m http.server` oder Vite Dev-Server) und öffne das Spiel über den Browser-Agenten oder Chrome DevTools.
   - Öffne die Konsole und prüfe auf Laufzeitfehler (`ReferenceError`, `TypeError`, `NaN`, WebGL-Warnungen). Ein Spiel mit Konsolenfehlern ist nicht fertig.
2. **Quer- und Hochformat als Screenshot ansehen:**
   - **Querformat (Desktop/Landscape):** z. B. `1280×720` (und bei Mobil-Querformat optional `844×390`).
   - **Hochformat (Handy):** **`390×844`**.
   - Prüfe aktiv die Screenshots selbst (nicht nur blind erstellen):
     - Ist die Spielfigur sichtbar und nicht von Kulisse/Kamera verdeckt?
     - Passt jeder Text in seine Box und ist auf hellem wie dunklem Hintergrund lesbar?
     - Funktionieren `[hidden]`-Elemente wirklich (keine Geister-Menüs)?
     - Sind Buttons/HUD am Handy erreichbar und nichts am Rand abgeschnitten?
3. **Performance bei 3D-Spielen (Three.js) messen:**
   - Lies in der Browser-Konsole `renderer.info.render.calls` (Zeichenaufrufe) und `renderer.info.render.triangles` (Dreiecke) sowie die Frame-Zeit/FPS aus.
   - Prüfe, ob Instancing/Culling greift und nicht die gesamte Welt außerhalb der Kamera gezeichnet wird.
4. **Interaktion kurz anspielen:**
   - Mindestens Start, Bewegung/Steuerung und (falls betroffen) Zustandwechsel/Menü auslösen.
   - Prüfen, ob Audio erst nach dem ersten Tippen/Klick startet (Browser-Autoplay-Regel).
5. **Ergebnis knapp melden:**
   - Berichte kurz: Konsole (ok/Fehler), Querformat, Hochformat `390×844`, und bei 3D die gemessenen `calls` & `triangles`.
   - Falls ein neuer Fehlertyp aufgetreten ist, schlage einen Eintrag für `KI-Programmierung Fehlerliste.md` vor.
