---
name: game-build-and-review
description: >-
  Use this skill when implementing larger game features, 3D scenes, cutscenes,
  or refactors where building and independent verification should be split
  across subagents (Bauhelfer + Prüfer).
---

# Bauen und unabhängig prüfen (Helfer-Prinzip)

Trennt Umsetzung und Qualitätsprüfung wie im Workflow von `Urzeit-Odyssee Übergabe.md` und `KI-Agenten als Studio-Hierarchie.md`.

## Ablauf

1. **Kontext laden:**
   - Lies `KI-Programmierung Fehlerliste.md`.
   - Lies falls vorhanden `SESSION-STATE.md` oder die aktuelle Übergabe-Datei.
   - Lege die Abnahmekriterien fest (was muss sichtbar funktionieren, welche Dateien dürfen geändert werden, welche bleiben tabu?).
2. **Aufgabe zuschneiden:**
   - Teile große Vorhaben in kleine, prüfbare Schritte (ein Feature, eine Szene oder ein System pro Schritt).
   - **Nie zwei Bauhelfer gleichzeitig** an denselben Dateien arbeiten lassen.
3. **Bauhelfer starten (`invoke_subagent`):**
   - Übergib einen klaren Auftrag: Ziel, erlaubte Dateien, Tabus, relevante Punkte aus der Fehlerliste, gewünschte Typisierung (TypeScript oder JSDoc).
   - Der Bauhelfer macht kleine, gezielte Änderungen und liefert einen kurzen Bericht (was geändert wurde, welche Tests/Prüfungen liefen).
4. **Unabhängigen Prüfer starten (`invoke_subagent`):**
   - Ein frischer Unter-Agent (ohne die Annahmen des Bauhelfers) prüft:
     - Diff gegen die Abnahmekriterien und Tabus
     - Alle Einträge aus `KI-Programmierung Fehlerliste.md`
     - Visuelle Prüfung und Performance nach Skill `game-verify-visual`
   - Der Prüfer meldet konkrete Funde (schwer / mittel / klein) mit Dateizeilen oder Screenshot-Beobachtungen.
5. **Korrektur & kurze Nachprüfung:**
   - Schwere und mittlere Funde beheben, danach gezielt nachprüfen.
   - Bei neuen, wiederkehrenden Fehlern einen Eintrag für `KI-Programmierung Fehlerliste.md` vorschlagen.

## Regeln
- Nur ändern, was verlangt ist. Bestehende funktionierende Teile (z. B. fertige Szenen oder Schlussfilme) nicht ungefragt anfassen.
- Bei längeren Sitzungen nach jedem abgeschlossenen Schritt `game-checkpoint` ausführen.
