---
name: game-brief
description: >-
  Use this skill when starting a new game, a playable prototype, or a major new
  game feature. Creates a concise One-Page Game Brief before writing code and
  keeps planning lightweight.
---

# One-Page Game Brief & Wegwerf-Prototyp

Leichtes Planen statt 30 Design-Dokumente (nach `One-Page Game Brief.md` und `Prozessgewicht bei KI-Projekten.md`).

## Ablauf

1. **Kurz klären (maximal 2–3 gezielte Fragen):**
   Wenn die Idee noch offen ist, biete 2–3 kurze Optionen zu Kernmechanik, Stil oder Plattform (Desktop/Handy) an. Keine langen Fragebögen.
2. **One-Page Game Brief erstellen (höchstens eine Seite):**
   - **Pitch:** genau ein Satz.
   - **Kern-Schleife:** Was tut der Spieler immer wieder? Was bekommt er? Warum macht er weiter?
   - **Ziel & Niederlage:** Wann gewinnt/verliert man? (Daraus werden die Abnahmekriterien.)
   - **MVP:** höchstens 7 Funktionen, ohne die das Spiel nicht funktioniert.
   - **Nicht im Umfang:** was bewusst weggelassen wird.
   - **Bau-Reihenfolge:** das riskante Kernstück zuerst, Feinschliff zuletzt.
   - **Stil & Technik:** Grafik/Ton (z. B. Voxel, 2D-Canvas, Three.js), Quer- und Hochformat (`390×844`), Einzel-HTML oder Vite-Module.
3. **Freigabe holen:**
   Kurz bestätigen lassen, bevor der erste Code geschrieben wird.
4. **Schneller Prototyp (bei neuen Spielideen):**
   Zuerst nur die Kern-Schleife spielbar bauen – ohne Menü-Schnickschnack. Danach kurz bewerten:
   - `PROCEED` (macht Spaß → sauber weiterbauen)
   - `PIVOT` (Kern anpassen)
   - `KILL` (verwerfen)

## Regeln
- Sprache: kurzes, einfaches Deutsch.
- Nicht überplanen: Ein guter Einseiter schlägt lange Spezifikationen.
- Vor dem ersten Spielcode `KI-Programmierung Fehlerliste.md` lesen.
