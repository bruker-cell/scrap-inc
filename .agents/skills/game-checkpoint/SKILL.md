---
name: game-checkpoint
description: >-
  Use this skill during long game-dev sessions, before ending a chat, or when
  handing off work to a new conversation. Writes a compact overwritten
  checkpoint file so no progress or decisions are lost.
---

# Datei als Gedächtnis (Sitzungs-Checkpoint)

Was nur im Chat steht, geht bei langen Sitzungen verloren (vgl. `Datei als Gedächtnis.md`). Dieser Skill hält den aktuellen Stand kompakt in einer Datei fest.

## Ablauf

1. **Zieldatei wählen:**
   - Standard im Spielordner: `SESSION-STATE.md` (oder die bestehende Übergabe-Datei des Projekts, falls bereits eine genutzt wird).
2. **Checkpoint überschreiben (nicht anhängen):**
   - Halte den aktuellen Stand unter **25 Zeilen**, damit er im nächsten Chat sofort und sparsam geladen werden kann.
   - Pflichtfelder:
     - **Stand:** Datum, Zweig, letzter Commit
     - **Aktuelles Ziel:** 1 Satz
     - **Fertig:** kurze Stichpunkte
     - **Nächster Schritt:** genau die nächste konkrete Aufgabe
     - **Offene Probleme / Blockaden:** was noch klemmt (oder „keine“)
     - **Wichtige Dateien:** Pfade, die der nächste Agent zuerst lesen muss
     - **Startsatz für den nächsten Chat:** ein kopierbarer Satz (z. B. *„Lies `SESSION-STATE.md` und `KI-Programmierung Fehlerliste.md` und mach beim nächsten Schritt weiter.“*)
3. **Sicherung prüfen:**
   - Prüfe `git status`: Sind alle wichtigen Änderungen committed? Erwähne uncommittete Dateien explizit.

## Regeln
- Immer überschreiben statt endlos anzuhängen.
- Keine erfundenen Ergebnisse: Nur bestätigte Tests und geprüfte Schritte als „fertig“ markieren.
