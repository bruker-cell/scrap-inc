"""
Headless-Blender-Skript: Schrott-Meer in der Abgabe-Grube (look.js).
Baut assets/models/pit_scrap.glb + .blend mit genau 1 Mesh `PitScrap` (Vertex-Farben, 1 Draw Call).
Ursprung = Grubenmitte auf Bodenhöhe, Koordinaten wie in three.js. Die Walzen (x = ±0.54, y = -0.98) bleiben frei.

Aufruf:  blender --background --python tools/blender/build_look_pack.py
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_life_pack import Part, at, export, junk, reset, rot, vc_mat  # noqa: E402

KINDS = ["can", "can", "can", "crate", "crate", "crate", "barrel", "tv", "washer", "fridge", "tire", "engine", "gear"]


def build_pit_scrap():
    reset()
    rng = random.Random(77)
    p = Part("PitScrap")
    spots = []
    for _ in range(9000):                                # gleichmäßig verteilte Plätze rund um die Walzen
        x, z = rng.uniform(-1.6, 1.6), rng.uniform(-1.6, 1.6)
        octa = max(abs(x), abs(z), (abs(x) + abs(z)) * 0.7071)
        if octa > 1.5 or abs(x) < 1.02 and abs(z) < 1.38:
            continue
        if all((x - a) ** 2 + (z - b) ** 2 > 0.175 ** 2 for a, b in spots):
            spots.append((x, z))
    for x, z in spots:
        octa = max(abs(x), abs(z), (abs(x) + abs(z)) * 0.7071)
        y = -0.98 + 0.62 * max(0, (octa - 0.85) / 0.65)   # zum Rand hin höher, zur Mitte rutscht alles in die Walzen
        m = at(x, y + rng.uniform(-0.07, 0.07), z) @ rot(rng.uniform(-0.9, 0.9), rng.uniform(0, 6.3), rng.uniform(-0.9, 0.9))
        junk(p, rng, m, rng.uniform(0.25, 0.37), KINDS)
    print("[INFO] Teile:", len(spots))
    p.build(vc_mat("PitScrapPaint", 0.5, 0.08), ao=0.5, ao_dist=0.25, smooth=0, jitter=0.06)
    export("pit_scrap", flat=("PitScrap",))


if __name__ == "__main__":
    build_pit_scrap()
