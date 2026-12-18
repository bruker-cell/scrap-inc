# SCHROTTWERK – 2D-Konzeptbilder für 3D-Generatoren

Diese drei Bilder sind für **Image-to-3D** (Tripo3D, Meshy.ai oder Rodin) vorbereitet (weißer Hintergrund, 3/4-Ansicht, ohne Text):

- `concept_vacuum_cannon.png` → Ziel: `assets/models/vacuum_cannon.glb`
- `concept_collector_bot.png` → Ziel: `assets/models/collector_bot.glb`
- `concept_mega_shredder.png` → Ziel: `assets/models/mega_shredder.glb`

## 1. 3D-Modell erzeugen
1. Öffne **Tripo3D**, **Meshy.ai** oder **Hyper3D Rodin** (Image-to-3D).
2. Lade eines der PNG-Bilder hoch und generiere das 3D-Modell (PBR-Texturen aktivieren).
3. Lade das fertige Modell als **`.glb`** herunter (z. B. `input.glb`).

## 2. Für 60 FPS optimieren (Blender)
Roh-Exporte aus KI-Generatoren haben oft zu viele Dreiecke. Optimiere jede Datei vor dem Einbau:

```bash
blender --background --python tools/blender/optimize_glb.py -- input.glb assets/models/<ziel>.glb
```
