"""
Headless-Blender-Skript: "Abwechslung" für SCHROTTWERK.
Baut nach assets/models/ (.glb + .blend):
  - scrap_extra.glb : ScrapTire, ScrapBarrel, ScrapCable, ScrapBattery, ScrapTurbine (je 300-900 Dreiecke)
  - area_gate.glb   : GateFrame, GateDoor (Rolltor 4 x 3,4 m, Ursprung unten Mitte)
  - area_cable.glb  : CableRoom, CableGlow, CableDrum, CableGear       (Kabelhalle, Werk-Stufe 2)
  - area_lab.glb    : LabRoom, LabGlow, LabRing, LabFan                (Akku-Labor, Werk-Stufe 3)
  - area_forge.glb  : ForgeRoom, ForgeGlow, ForgeTurbine, ForgeHammer  (Titan-Schmiede, Werk-Stufe 4)

Räume stehen schon in Welt-Koordinaten (three.js: x rechts, y hoch, +z = Süden), Maße müssen zu AREAS in areas.js passen.
Alle Farben sind Vertex-Farben mit gebackenem AO, jedes Mesh braucht 1 Draw Call.

Aufruf:  blender -b --python-exit-code 1 -P tools/blender/build_variety_pack.py [-- scrap gate cable lab forge]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_life_pack import (Part, at, export, reset, rot, vc_mat, Matrix,  # noqa: E402
                             BLUE, BROWN, CREAM, CYAN, DARK, GREEN, NAVY, ORANGE, PURPLE, RED, STEEL, YELLOW)

PI = math.pi
COPPER, COPPER_HI, COPPER_DK = 0xD9772F, 0xF2A25A, 0x9C4A1C
CABLES = [RED, 0x2D8CFF, YELLOW, GREEN, PURPLE, ORANGE, CYAN]
RUBBER, RUBBER_HI = 0x2B2F38, 0x3D434F
TITAN, TITAN_HI = 0xA9B4C6, 0xDCE4EE
AX = (0, 0, PI / 2)       # Zylinder-Achse nach x
AZ = (PI / 2, 0, 0)       # Zylinder-Achse nach z


# ---------------------------------------------------------------- Schrott
def build_scrap():
    reset()
    m = vc_mat("ScrapExtraPaint", .46, .22)
    kw = dict(ao=.45, ao_dist=.16, smooth=36, jitter=.03)

    p = Part("ScrapTire")                                 # liegt flach, Achse = y
    p.cyl(.285, .17, (0, 0, 0), RUBBER, n=18, bevel=.035)
    for i in range(18):
        a = 2 * PI * i / 18
        p.box((.035, .15, .05), (math.cos(a) * .288, 0, math.sin(a) * .288), RUBBER_HI, (0, -a, 0))
    for s in (-1, 1):
        p.ring(.215, .018, (0, s * .086, 0), CREAM, n=14, k=3)
        p.cyl(.165, .02, (0, s * .082, 0), ORANGE, n=14)
        p.cyl(.06, .03, (0, s * .088, 0), STEEL, n=8)
        for i in range(5):
            a = 2 * PI * i / 5
            p.cyl(.02, .02, (math.cos(a) * .105, s * .094, math.sin(a) * .105), DARK, n=5)
    p.build(m, **kw)

    p = Part("ScrapBarrel")                               # steht, Achse = y
    p.cyl(.19, .5, (0, 0, 0), BLUE, n=16)
    for y in (-.24, -.085, .085, .24):
        p.ring(.192, .017, (0, y, 0), 0x1B5FA8 if abs(y) < .2 else STEEL, n=16, k=4)
    p.cyl(.17, .012, (0, .246, 0), 0x3F97EC, n=16)
    p.cyl(.035, .03, (.09, .262, .03), YELLOW, n=8)
    p.cyl(.022, .026, (-.08, .258, -.06), DARK, n=6)
    p.box((.2, .11, .03), (0, 0, .182), YELLOW)
    p.box((.2, .11, .03), (0, 0, -.182), YELLOW)
    for s in (-1, 1):
        for k in range(3):
            p.box((.025, .12, .008), (-.06 + k * .06, 0, s * .199), DARK, (0, 0, .5))
    p.build(m, **kw)

    p = Part("ScrapCable")                                # Kabelrolle, Achse = x, rollt auf den Flanschen
    for s in (-1, 1):
        p.cyl(.235, .035, (s * .15, 0, 0), 0xE9B872, AX, 14)
        p.cyl(.075, .05, (s * .155, 0, 0), DARK, AX, 8)
        for i in range(4):
            a = PI / 4 + PI / 2 * i
            p.cyl(.02, .05, (s * .152, math.cos(a) * .16, math.sin(a) * .16), STEEL, AX, 5)
    p.cyl(.15, .27, (0, 0, 0), COPPER_DK, AX, 14)
    for i in range(5):
        p.ring(.17, .033, (-.108 + i * .054, 0, 0), COPPER if i % 2 else COPPER_HI, AX, 12, 4)
    p.cyl(.022, .2, (.06, .1, .2), COPPER_HI, (.5, 0, .3), 6)
    p.cyl(.03, .07, (.03, .18, .255), RED, (.5, 0, .3), 6)
    p.build(vc_mat("ScrapCablePaint", .36, .4), **kw)

    p = Part("ScrapBattery")
    p.box((.42, .22, .26), (0, -.03, 0), 0x2558C9, bevel=.022)
    p.box((.44, .07, .28), (0, .1, 0), 0x1B2334, bevel=.016)
    for s in (-1, 1):
        p.box((.15, .13, .012), (s * .1, -.03, .132), CREAM)
        p.box((.15, .13, .012), (s * .1, -.03, -.132), CREAM)
        p.cyl(.042, .07, (s * .13, .16, .05), RED if s > 0 else 0x2A2A30, n=9)
        p.cyl(.028, .09, (s * .13, .165, .05), STEEL, n=7)
        for zz in (.141, -.141):
            p.box((.075, .02, .008), (s * .1, -.03, zz), RED if s > 0 else DARK)
            if s > 0:
                p.box((.02, .075, .008), (s * .1, -.03, zz), RED)
    for i in range(6):
        p.cyl(.02, .02, (-.16 + i * .064, .142, -.07), YELLOW, n=6)
    p.box((.22, .025, .035), (0, .175, -.02), DARK, bevel=.006)
    for s in (-1, 1):
        for k in range(4):
            p.box((.012, .16, .02), (s * .213, -.04, -.08 + k * .053), 0x3B74EE)
    p.build(m, **kw)

    p = Part("ScrapTurbine")                              # Titan-Scheibe mit Schaufeln, Achse = y
    p.cyl(.15, .13, (0, 0, 0), TITAN, n=16, bevel=.014)
    p.ring(.315, .02, (0, 0, 0), 0xFF8A2B, n=18, k=4)
    for i in range(14):
        a = 2 * PI * i / 14
        p.m = rot(0, a, 0)
        p.box((.17, .105, .018), (.225, 0, 0), TITAN_HI if i % 2 else 0xB9A8E8, (.62, 0, 0))
    p.m = Matrix.Identity(4)
    p.cyl(.095, .1, (0, .1, 0), 0xFF8A2B, n=12, r2=.03)
    p.cyl(.05, .06, (0, -.09, 0), DARK, n=8)
    for i in range(6):
        a = 2 * PI * i / 6
        p.cyl(.013, .02, (math.cos(a) * .12, .07, math.sin(a) * .12), DARK, n=5)
    p.build(vc_mat("ScrapTurbinePaint", .3, .5), **kw)
    export("scrap_extra")


# ---------------------------------------------------------------- Tor
def build_gate():
    reset()
    m = vc_mat("GatePaint", .5, .12)
    f = Part("GateFrame")
    for s in (-1, 1):
        f.box((.42, 3.75, .92), (s * 2.1, 1.875, 0), 0x2B3442, bevel=.05)
        for i in range(8):
            f.box((.45, .2, .95), (s * 2.1, .3 + i * .42, 0), YELLOW if i % 2 == 0 else 0x1A1E26)
        f.box((.62, .3, 1.1), (s * 2.1, .15, 0), 0x1A1E26, bevel=.04)
    f.box((4.7, .46, .98), (0, 3.62, 0), 0x2B3442, bevel=.06)
    for i in range(11):
        f.box((.22, .22, 1.02), (-2 + i * .4, 3.62, 0), YELLOW if i % 2 == 0 else 0x1A1E26, (0, 0, .785))
    f.box((3.9, .04, .66), (0, -.008, 0), 0x4A515E)          # Schwelle
    f.build(m, ao=.45, ao_dist=.4, smooth=34)
    d = Part("GateDoor")                                  # helle Lamellen, Farbe kommt aus dem Spiel
    for i in range(11):
        d.box((3.94, .27, .16), (0, .48 + i * .285, 0), 0xFFFFFF if i % 2 else 0xD5D9E2, bevel=.035)
    d.box((3.94, .34, .22), (0, .17, 0), 0x3A3F4A, bevel=.03)
    for i in range(9):
        d.box((.2, .28, .235), (-1.76 + i * .44, .17, 0), YELLOW, (0, 0, -.5))
    for s in (-1, 1):
        d.box((.5, .1, .3), (s * 1.0, .62, 0), 0x3A3F4A, bevel=.03)
    d.build(m, ao=.5, ao_dist=.2, smooth=34)
    export("area_gate")


# ---------------------------------------------------------------- Raumhülle
def shell(p, rng, x0, x1, z0, z1, h, low, up, trim, tile, ceil, beam, holes, lowh=1.5):
    """Boden, 4 Wände aus Paneelen, Decke. holes = {Seite: (von, bis, höhe)}, Seiten n/s (z0/z1) und w/e (x0/x1)."""
    nx, nz = round((x1 - x0) / 1.3), round((z1 - z0) / 1.3)
    dx, dz = (x1 - x0) / nx, (z1 - z0) / nz
    for i in range(nx):
        for k in range(nz):
            X, Z = x0 + dx * i, z0 + dz * k
            p.poly([(X, 0, Z), (X, 0, Z + dz), (X + dx, 0, Z + dz), (X + dx, 0, Z)], tile[(i + k) % 2])
            p.poly([(X, h, Z), (X + dx, h, Z), (X + dx, h, Z + dz), (X, h, Z + dz)], ceil)
    for side in "nswe":
        a0, a1 = (x0, x1) if side in "ns" else (z0, z1)
        n = round((a1 - a0) / 1.3)
        st = (a1 - a0) / n
        hole = holes.get(side)

        def put(u0, u1, y0, y1, col, t=.08):
            u, w = (u0 + u1) / 2, u1 - u0
            if side in "ns":
                p.box((w, y1 - y0, t), (u, (y0 + y1) / 2, z0 + t / 2 if side == "n" else z1 - t / 2), col, bevel=.02 if w > .3 and y1 - y0 > .3 else 0)
            else:
                p.box((t, y1 - y0, w), (x0 + t / 2 if side == "w" else x1 - t / 2, (y0 + y1) / 2, u), col, bevel=.02 if w > .3 and y1 - y0 > .3 else 0)

        def strip(y0, y1, col, t):                        # durchgehendes Band, Tor ausgespart
            if hole and y0 < hole[2]:
                put(a0, hole[0], y0, y1, col, t), put(hole[1], a1, y0, y1, col, t)
            else:
                put(a0, a1, y0, y1, col, t)
        strip(0, .16, DARK, .14)
        strip(lowh - .06, lowh + .08, trim, .13)
        strip(h - .2, h, DARK, .16)
        cuts = sorted({a0 + st * i for i in range(n + 1)} | ({hole[0], hole[1]} if hole else set()))
        for u0, u1 in zip(cuts, cuts[1:]):
            if u1 - u0 < .04:
                continue
            inh = hole and u0 >= hole[0] - .01 and u1 <= hole[1] + .01
            if not inh:
                put(u0 + .012, u1 - .012, .14, lowh - .05, low[rng.randrange(len(low))])
                put(u0 + .012, u1 - .012, lowh + .07, 3.3, up[rng.randrange(len(up))])
            else:
                put(u0, u1, hole[2], 3.3, up[0]) if hole[2] < 3.28 else None
            put(u0 + .012, u1 - .012, 3.32, h - .18, up[rng.randrange(len(up))])
    for i in range(1, 4):
        Z = z0 + (z1 - z0) * i / 4
        p.box((x1 - x0, .3, .3), ((x0 + x1) / 2, h - .15, Z), beam, bevel=.04)


def zone(p, x, z, r, col, x2=None):
    """Aufgemalte Lagerfläche mit niedriger Bordkante"""
    p.box((2 * r, .03, 2 * r), (x, .015, z), col)
    for s in (-1, 1):
        for i in range(6):
            c = YELLOW if i % 2 == 0 else DARK
            t = -r + (i + .5) * r / 3
            p.box((r / 3, .07, .1), (x + t, .035, z + s * r), c)
            p.box((.1, .07, r / 3), (x + s * r, .035, z + t), c)


def reel(p, R, w, M, col, wood=0xE0A862):
    """Große Kabeltrommel, Achse = x, Mitte im Ursprung von M"""
    b, p.m = p.m, M
    for s in (-1, 1):
        p.cyl(R, .1, (s * w / 2, 0, 0), wood, AX, 18)
        p.cyl(R * .28, .14, (s * w / 2, 0, 0), DARK, AX, 10)
        for i in range(6):
            a = 2 * PI * i / 6
            p.box((.13, R * .5, .09), (s * w / 2, math.cos(a) * R * .62, math.sin(a) * R * .62), 0xBF8443, (a, 0, 0))
    n = max(4, round((w - .1) / .13))                      # Wicklung: Lage an Lage, dazwischen dunkle Rillen
    st = (w - .1) / n
    dk = sum(int(((col >> k) & 255) * .55) << k for k in (0, 8, 16))
    p.cyl(R * .68, w - .1, (0, 0, 0), dk, AX, 18)
    for i in range(n):
        p.cyl(R * .74, st * .8, (-w / 2 + .05 + st * (i + .5), 0, 0), col, AX, 18)
    p.m = b


def droop(p, a, b, sag, col, r=.045, n=9):
    """Durchhängendes Kabel"""
    pts = []
    for i in range(n + 1):
        t = i / n
        pts.append(tuple(a[k] + (b[k] - a[k]) * t - (sag * 4 * t * (1 - t) if k == 1 else 0) for k in range(3)))
    tube(p, pts, r, col)


def tube(p, pts, r, col, n=4):
    from mathutils import Vector
    for u, v in zip(pts, pts[1:]):
        u, v = Vector(u), Vector(v)
        d = v - u
        q = Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4()
        b = p.m
        p.m = b @ Matrix.Translation((u + v) / 2) @ q
        p.cyl(r, d.length * 1.06, (0, 0, 0), col, n=n)
        p.m = b


def lamps(p, g, spots, y, col, length=2.4):
    for x, z in spots:
        p.box((length + .2, .14, .5), (x, y + .08, z), DARK, bevel=.03)
        g.box((length, .05, .34), (x, y, z), col)


# ---------------------------------------------------------------- Kabelhalle (Stufe 2)
def build_cable():
    reset()
    rng = random.Random(4)
    m, gm = vc_mat("AreaPaint", .55, .1), vc_mat("AreaGlow", glow=True)
    p, g = Part("CableRoom"), Part("CableGlow")
    h = 5.2
    shell(p, rng, -6, 6, 15.6, 26, h, [0x1F8A7A, 0x23968A, 0x1C7F72], [0xE98638, 0xDF7A2C, 0xF0914A], CREAM,
          [0xC99A6B, 0xBC8C5D], 0x6A3F2C, COPPER_DK, {"n": (-2, 2, 3.4), "w": (19.4, 22.6, 3.2), "e": (19.4, 22.6, 3.2)})
    p.box((4, .02, .62), (0, -.01, 15.3), 0x9A6B45)
    lamps(p, g, [(-2.8, 18.2), (2.8, 18.2), (-2.8, 23.4), (2.8, 23.4)], h - .42, 0xFFE2B0)
    # Laufweg zur Maschine
    for i in range(4):
        p.box((.5, .02, .16), (-.17, .012, 17.2 + i * 1.05), YELLOW, (0, -.7, 0))
        p.box((.5, .02, .16), (.17, .012, 17.2 + i * 1.05), YELLOW, (0, .7, 0))
    zone(p, 3.9, 17.9, 1.15, 0xE3B27C)

    # Kabelschäler: Trog vorne, Trommel oben
    M = at(0, 0, 23.9)
    p.m = g.m = M
    p.box((3.7, .24, 2.7), (0, .12, 0), DARK, bevel=.05)
    p.box((3.3, 1.0, 1.9), (0, .72, .25), 0x1F8A7A, bevel=.09)
    p.box((3.36, .16, 1.96), (0, .95, .25), CREAM, bevel=.03)
    for i in range(12):
        p.box((.3, .18, .06), (-1.65 + i * .3, .24, -1.34), YELLOW if i % 2 == 0 else 0x1A1E26)
    # Trog (vier schräge Wände)
    p.box((2.5, .75, .1), (0, 1.32, -1.22), COPPER, (-.5, 0, 0), bevel=.03)
    p.box((2.5, .75, .1), (0, 1.32, -.22), COPPER, (.5, 0, 0), bevel=.03)
    for s in (-1, 1):
        p.box((.1, .75, 1.5), (s * 1.28, 1.32, -.72), COPPER, (0, 0, -s * .3), bevel=.03)
    p.box((2.2, .05, .9), (0, 1.03, -.72), 0x20160F)
    g.box((2.7, .07, .07), (0, 1.67, -1.42), 0xFFB45A)
    g.box((2.7, .07, .07), (0, 1.67, -.02), 0xFFB45A)
    for s in (-1, 1):
        g.box((.07, .07, 1.4), (s * 1.38, 1.67, -.72), 0xFFB45A)
    g.box((1.9, .03, .6), (0, 1.07, -.72), 0xC8501A)
    # Lagerböcke für die Trommel
    for s in (-1, 1):
        p.box((.26, 1.9, .5), (s * 1.42, 2.1, .72), 0x2B3442, (0, 0, 0), bevel=.05)
        p.box((.3, .5, .95), (s * 1.42, 1.35, .72), 0x2B3442, bevel=.05)
        p.cyl(.26, .36, (s * 1.42, 2.75, .72), YELLOW, AX, 10, bevel=.03)
        p.cyl(.1, .3, (s * 1.42, 3.12, .72), DARK, n=8)
        g.ball(.13, (s * 1.42, 3.34, .72), 0xFF7A1C)
    # Bedienpult
    p.box((.7, .5, .3), (-1.35, 1.5, -.95), 0x2B3442, (-.3, 0, 0), bevel=.04)
    g.box((.5, .3, .04), (-1.35, 1.55, -1.12), 0x5BF0C0, (-.3, 0, 0))
    # Rutschen und Kisten: links Kupfer-Granulat, rechts bunte Kunststoff-Reste
    for s, cols in ((-1, [COPPER, COPPER_HI, COPPER_DK]), (1, CABLES)):
        p.box((.8, .08, .7), (s * 1.95, .95, .3), STEEL, (0, 0, -s * .5), bevel=.02)
        p.box((1.15, .62, 1.3), (s * 2.6, .33, .3), 0x24507E if s > 0 else 0x7A3B1E, bevel=.04)
        for i in range(24):
            a, r = rng.uniform(0, 6.28), rng.uniform(0, .5) ** .8
            q = .09 + rng.random() * .07
            p.box((q, q, q), (s * 2.6 + math.cos(a) * r * .8, .68 + (.5 - r) * .55, .3 + math.sin(a) * r), rng.choice(cols), (a, r * 9, a))
    p.m = g.m = Matrix.Identity(4)

    # Kabeltrommeln
    reel(p, 1.05, 1.1, at(-4.7, 1.05, 17.0) @ rot(0, .5, 0), RED)
    reel(p, .62, .8, at(-3.0, .62, 16.55) @ rot(0, .15, 0), YELLOW)
    reel(p, .95, 1.0, at(-4.75, .95, 24.7) @ rot(0, -.6, 0), 0x2D8CFF)
    reel(p, .55, .7, at(-4.6, 2.35, 24.75) @ rot(0, .5, PI / 2), GREEN)
    reel(p, 1.1, 1.15, at(4.7, 1.1, 24.6) @ rot(0, .6, 0), COPPER)
    reel(p, .5, .6, at(5.35, .5, 23.2) @ rot(0, 1.5, 0), PURPLE)
    # Kabelringe an den Wänden
    for i, x in enumerate((3.0, 4.0, 5.0)):
        p.cyl(.06, .4, (x, 3.05, 15.85), STEEL, AZ, 6)
        for k in range(3):
            p.ring(.36 - k * .015, .05, (x, 2.66, 15.79 + k * .09), CABLES[(i * 2 + k) % 7], AZ, 12, 3)
    for i, x in enumerate((-2.6, -1.3, 0, 1.3, 2.6)):
        p.cyl(.06, .4, (x, 3.95, 25.75), STEEL, AZ, 6)
        for k in range(3):
            p.ring(.42 - k * .015, .055, (x, 3.5, 25.64 + k * .09), CABLES[(i + k * 3) % 7], AZ, 12, 3)
    # Durchhängende Kabel unter der Decke
    for i, z in enumerate((17.0, 19.8, 21.2, 25.0)):
        droop(p, (-6, h - .3, z), (6, h - .3, z + .5), .55 + .15 * (i % 2), CABLES[i], .05)
        droop(p, (-6, h - .3, z + .25), (6, h - .3, z), .85, CABLES[(i + 3) % 7], .04)
    # Kupferrohre über den Seitentüren
    for s in (-1, 1):
        for k in range(3):
            p.cyl(.07, 9.8, (s * (5.82 - k * .02), 3.75 + k * .22, 20.8), [COPPER, COPPER_HI, CREAM][k], AZ, 7)
    p.build(m, ao=.55, ao_dist=.8, smooth=34, jitter=.03)
    g.build(gm, ao=0, smooth=0)

    d = Part("CableDrum")                                  # Drehachse x, Mitte = Ursprung
    reel(d, .85, 2.2, Matrix.Identity(4), COPPER, CREAM)
    d.build(m, ao=.45, ao_dist=.3, smooth=34)
    d = Part("CableGear")                                  # Schälwalzen im Trog
    for k in range(5):
        d.gear(.3, .28, (-.88 + k * .44, 0, 0), STEEL if k % 2 else YELLOW, (0, 0, PI / 2), 7)
    d.cyl(.1, 2.4, (0, 0, 0), DARK, AX, 8)
    d.build(m, ao=.4, ao_dist=.2, smooth=34)
    export("area_cable", flat=("CableRoom", "CableGlow"))


# ---------------------------------------------------------------- Akku-Labor (Stufe 3)
def cell(p, g, x, z, y, col, glow, big=1.0):
    """Batteriezelle mit leuchtender Ladeanzeige (Vorderseite zeigt nach +-z)"""
    s = 1 if z < 21 else -1
    p.cyl(.15 * big, .46 * big, (x, y + .23 * big, z), CREAM, n=8)
    p.cyl(.153 * big, .16 * big, (x, y + .1 * big, z), col, n=8)
    p.cyl(.06 * big, .07 * big, (x, y + .49 * big, z), STEEL, n=5)
    g.box((.1 * big, .2 * big, .03), (x, y + .3 * big, z + s * .145 * big), glow)


def build_lab():
    reset()
    rng = random.Random(8)
    m, gm = vc_mat("AreaPaint", .45, .08), vc_mat("AreaGlow", glow=True)
    p, g = Part("LabRoom"), Part("LabGlow")
    h, x0, x1, z0, z1 = 5.0, -17, -6.6, 16.2, 25.8
    shell(p, rng, x0, x1, z0, z1, h, [0x2476D8, 0x2A80E6, 0x1F6BC6], [0xEEF4FA, 0xE2EBF5, 0xF6FAFF], 0x36D6F2,
          [0xC6D6E8, 0xAFC4DC], 0x9FB4CC, NAVY, {"e": (19.4, 22.6, 3.2)})
    p.box((.62, .02, 3.2), (-6.3, -.01, 21), 0x8FA9C6)
    lamps(p, g, [(-14.4, 18.6), (-9.2, 18.6), (-14.4, 23.4), (-9.2, 23.4)], h - .42, 0xE6F8FF)
    for z in (19.15, 22.85):                               # Leuchtlinien im Boden zur Maschine
        g.box((6.6, .02, .07), (-10.3, .015, z), 0x35D6F2)
    zone(p, -9.3, 17.75, 1.15, 0xDCE8F4)

    # Regale mit Zellen
    glows = [0x4DFFB0, 0x35E6FF, 0x4DFFB0, 0xFFD24A]
    for cx, cz, w in ((-13.4, 16.75, 4.6), (-13.4, 25.25, 4.6), (-8.9, 25.25, 3.4)):
        for s in (-1, 1):
            for dz in (-.32, .32):
                p.box((.1, 2.9, .1), (cx + s * w / 2, 1.45, cz + dz), NAVY)
        for k in range(4):
            p.box((w + .1, .08, .82), (cx, .35 + k * .82, cz), NAVY, bevel=.015)
            if k == 3:
                continue
            n = int(w / .5)
            for i in range(n):
                if rng.random() < .16:
                    continue
                cell(p, g, cx - w / 2 + (i + .7) * (w - .1) / n, cz, .39 + k * .82, rng.choice([ORANGE, BLUE, 0x2476D8, YELLOW, RED]), rng.choice(glows))
        for i in range(int(w / .9)):
            p.box((.6, .36, .55), (cx - w / 2 + .5 + i * .95, 3.03, cz), rng.choice([ORANGE, BLUE, CREAM, YELLOW]), (0, rng.uniform(-.2, .2), 0), bevel=.03)

    # Riesen-Batterien in den Ecken
    for z, c in ((17.35, ORANGE), (24.65, 0x2476D8)):
        p.cyl(.62, 2.5, (-16.1, 1.35, z), 0x222B3A, n=16, bevel=.05)
        p.cyl(.635, .85, (-16.1, 2.15, z), c, n=16)
        p.cyl(.25, .22, (-16.1, 2.7, z), STEEL, n=10, bevel=.02)
        for k in range(4):
            g.box((.05, .22, .5), (-15.47, .5 + k * .3, z), 0x4DFFB0 if k < 3 else 0x1C5A48)
        p.box((.05, .1, .42), (-15.45, 2.2, z), CREAM)
        p.box((.05, .42, .1), (-15.45, 2.2, z), CREAM) if c == ORANGE else None

    # Zellen-Lader: Energie-Säule mit Ringen, Einwurf vorne (+x)
    M = at(-14.9, 0, 21)
    p.m = g.m = M
    p.box((3.0, .26, 3.4), (0, .13, 0), NAVY, bevel=.06)
    p.box((2.3, .75, 2.7), (-.15, .6, 0), CREAM, bevel=.1)
    p.box((2.36, .14, 2.76), (-.15, .72, 0), 0x2476D8, bevel=.03)
    for i in range(12):
        p.box((.06, .18, .28), (1.49, .22, -1.55 + i * .282), YELLOW if i % 2 == 0 else 0x1A1E26)
    p.cyl(.95, .3, (-.35, 1.1, 0), NAVY, n=16, bevel=.05)
    p.cyl(.95, .3, (-.35, 3.35, 0), NAVY, n=16, bevel=.05)
    p.cyl(.5, .9, (-.35, 3.95, 0), STEEL, n=12, bevel=.03)
    g.cyl(.4, 2.0, (-.35, 2.2, 0), 0x35D6F2, n=12)
    g.cyl(.46, .12, (-.35, 1.6, 0), 0xD8FBFF, n=12)
    g.cyl(.46, .12, (-.35, 2.2, 0), 0xD8FBFF, n=12)
    g.cyl(.46, .12, (-.35, 2.8, 0), 0xD8FBFF, n=12)
    for a in (.785, 2.356, 3.927, 5.498):
        p.cyl(.07, 2.0, (-.35 + math.cos(a) * .86, 2.2, math.sin(a) * .86), STEEL, n=7)
    # Einwurf-Schublade vorne
    p.box((.9, .62, .1), (1.05, 1.2, -.85), 0x2476D8, (.35, 0, 0), bevel=.03)
    p.box((.9, .62, .1), (1.05, 1.2, .85), 0x2476D8, (-.35, 0, 0), bevel=.03)
    p.box((.1, .62, 1.7), (1.45, 1.2, 0), 0x2476D8, (0, 0, -.35), bevel=.03)
    p.box((.9, .05, 1.5), (.95, .98, 0), 0x101C2C)
    g.box((.07, .07, 1.95), (1.57, 1.49, 0), 0x9BF6FF)
    for s in (-1, 1):
        g.box((1.0, .07, .07), (1.08, 1.49, s * .97), 0x9BF6FF)
    g.box((.6, .03, 1.0), (.95, 1.02, 0), 0x1896C8)
    # Tesla-Spulen
    for s in (-1, 1):
        p.cyl(.34, .3, (-.2, 1.05, s * 1.75), NAVY, n=12, bevel=.03)
        p.box((.8, .95, .7), (-.2, .47, s * 1.75), 0x2476D8, bevel=.06)
        p.cyl(.13, 1.2, (-.2, 1.75, s * 1.75), COPPER, n=10)
        for k in range(6):
            p.ring(.16, .035, (-.2, 1.3 + k * .17, s * 1.75), COPPER_HI, n=10, k=4)
        g.ball(.24, (-.2, 2.55, s * 1.75), 0xC9F7FF, sub=2)
    p.box((.3, .6, .8), (1.1, 1.0, -1.45), NAVY, (0, 0, -.3), bevel=.04)
    g.box((.04, .36, .56), (1.27, 1.05, -1.45), 0x4DFFB0, (0, 0, -.3))
    # Lüftergehäuse
    p.box((.3, 1.5, 1.5), (-1.75, 3.9, 2.7), NAVY, bevel=.06)
    p.cyl(.62, .1, (-1.6, 3.9, 2.7), 0x0E1622, AX, 14)
    p.m = g.m = Matrix.Identity(4)
    for z in (19.4, 21, 22.6):                             # Kabel zur Wand
        tube(p, [(-16.2, 3.2, z), (-16.6, 3.7, z), (-16.8, 4.6, z)], .07, rng.choice(CABLES))
    # Ladesäulen neben der Tür
    for z, c in ((18.75, ORANGE), (23.25, YELLOW)):
        p.box((.5, 1.7, .55), (-7.05, .85, z), c, bevel=.06)
        g.box((.04, .5, .34), (-7.32, 1.2, z), 0x35E6FF)
        p.box((.05, .1, .34), (-7.32, .7, z), DARK)
    p.build(m, ao=.5, ao_dist=.7, smooth=34, jitter=.02)
    g.build(gm, ao=0, smooth=0)

    d = Part("LabRing")                                    # drei Ringe um die Säule, Drehachse y
    for k, (y, c) in enumerate(((-.55, ORANGE), (0, CREAM), (.55, ORANGE))):
        d.ring(.66, .07, (0, y, 0), c, n=18, k=4)
        for i in range(6):
            a = 2 * PI * i / 6 + k * .5
            d.box((.16, .2, .2), (math.cos(a) * .7, y, math.sin(a) * .7), 0x2476D8, (0, -a, 0), bevel=.03)
    d.build(m, ao=.35, ao_dist=.2, smooth=34)
    d = Part("LabFan")                                     # Drehachse x
    for i in range(5):
        d.m = rot(2 * PI * i / 5, 0, 0)
        d.box((.04, .5, .26), (0, .33, 0), ORANGE if i == 0 else CREAM, (0, .5, 0), bevel=.012)
    d.m = Matrix.Identity(4)
    d.cyl(.13, .14, (0, 0, 0), STEEL, AX, 9)
    d.build(m, ao=.3, ao_dist=.2, smooth=34)
    export("area_lab", flat=("LabRoom", "LabGlow"))


# ---------------------------------------------------------------- Titan-Schmiede (Stufe 4)
def rotor(p, R, M, n=16, ring=True):
    """Turbinenrad, Achse = x"""
    b, p.m = p.m, p.m @ M
    p.cyl(R * .34, .5, (0, 0, 0), TITAN, AX, 14, bevel=.03)
    p.cyl(R * .3, .45, (-.42, 0, 0), ORANGE, (0, 0, PI / 2), 12, r2=.04)
    for i in range(n):
        q, p.m = p.m, p.m @ rot(2 * PI * i / n, 0, 0)
        p.box((.05, R * .66, .3 * R), (0, R * .63, 0), TITAN_HI if i % 2 else 0x8FA0C4, (0, .6, 0), bevel=.012)
        p.m = q
    if ring:
        p.ring(R, .05, (0, 0, 0), 0xFF8A2B, AX, 26, 5)
    p.m = b


def build_forge():
    reset()
    rng = random.Random(15)
    m, gm = vc_mat("AreaPaint", .55, .12), vc_mat("AreaGlow", glow=True)
    p, g = Part("ForgeRoom"), Part("ForgeGlow")
    h, x0, x1, z0, z1 = 5.4, 6.6, 17, 16.2, 25.8
    shell(p, rng, x0, x1, z0, z1, h, [0x53303A, 0x5E3640, 0x4A2A35], [0xC2402C, 0xB53826, 0xCD4B32], ORANGE,
          [0x6B5560, 0x5C4852], 0x3A2630, 0x2B2028, {"w": (19.4, 22.6, 3.2)})
    p.box((.62, .02, 3.2), (6.3, -.01, 21), 0x54424C)
    lamps(p, g, [(9.4, 18.6), (14.2, 18.6), (9.4, 23.4), (14.2, 23.4)], h - .42, 0xFFC27A)
    zone(p, 9.3, 17.75, 1.15, 0x8A6A66)
    # Glut-Rinnen im Boden (mit Gitterstäben)
    for z in (19.0, 23.0):
        p.box((6.4, .06, .5), (10.4, .03, z), 0x241A20)
        g.box((6.3, .02, .3), (10.4, .066, z), 0xFF6A14)
        for i in range(16):
            p.box((.07, .05, .46), (7.4 + i * .4, .09, z), 0x3B2C34)

    # Schmelzofen mit glühendem Maul Richtung Tür (-x)
    M = at(15.1, 0, 21)
    p.m = g.m = M
    p.box((3.2, .26, 4.0), (0, .13, 0), 0x1D1820, bevel=.06)
    p.box((2.2, 2.7, 3.4), (.45, 1.5, 0), 0x7E2A22, bevel=.12)
    for k in range(3):
        p.box((2.26, .14, 3.46), (.45, .6 + k * .95, 0), 0x2B2028, bevel=.03)
    for s in (-1, 1):                                      # Rahmen ums Maul
        p.box((.4, 2.0, .42), (-.78, 1.25, s * 1.18), 0x3A3240, bevel=.05)
        for i in range(5):
            p.box((.43, .2, .44), (-.78, .5 + i * .36, s * 1.18), YELLOW if i % 2 == 0 else 0x1A1E26)
    p.box((.45, .42, 2.8), (-.78, 2.36, 0), ORANGE, bevel=.06)
    p.box((.9, .3, 2.0), (-1.05, .42, 0), STEEL, (0, 0, .25), bevel=.04)
    g.box((.05, 1.5, 1.95), (-.72, 1.38, 0), 0xFF5A0E)
    g.box((.06, .95, 1.5), (-.76, 1.1, 0), 0xFF9A24)
    g.box((.07, .45, 1.05), (-.8, .88, 0), 0xFFE08A)
    for i in range(9):                                     # Glutbrocken
        a = rng.uniform(-1, 1)
        g.box((.2, .2, .2), (-.9 - rng.random() * .3, .62, a * .8), rng.choice([0xFF7A1C, 0xFFB03A, 0xE8430C]), (a, a * 3, 1))
    # Trichter oben, Schornsteine
    p.cyl(.85, .7, (.45, 3.15, 0), 0x3A3240, n=12, r2=.5, bevel=.04)
    p.cyl(.42, 1.9, (.45, 4.3, 0), 0x7E2A22, n=12)
    for s in (-1, 1):
        p.cyl(.2, 2.4, (1.1, 4.0, s * 1.3), 0x3A3240, n=10)
        p.ring(.22, .05, (1.1, 3.4, s * 1.3), ORANGE, n=12, k=5)
        for k in range(3):
            g.box((.05, .12, .5), (-.68, 1.0 + k * .28, s * 1.56), [0xFF5A0E, 0xFF9A24, 0xFFE08A][k])
    p.m = g.m = Matrix.Identity(4)

    # Schmiedehammer (Rahmen fest, Bär fährt extra)
    H = at(13.6, 0, 17.35)
    p.m = g.m = H
    p.box((2.0, .35, 1.3), (0, .17, 0), 0x1D1820, bevel=.05)
    p.box((.95, .5, .8), (0, .58, 0), STEEL, bevel=.06)
    for s in (-1, 1):
        p.box((.3, 3.3, .6), (s * .85, 1.9, 0), ORANGE, bevel=.05)
        p.box((.32, .3, .62), (s * .85, .75, 0), 0x1A1E26)
        p.box((.32, .3, .62), (s * .85, 1.35, 0), 0x1A1E26)
    p.box((2.2, .55, .9), (0, 3.6, 0), 0x3A3240, bevel=.07)
    p.cyl(.22, .7, (0, 4.1, 0), STEEL, n=10)
    g.box((.62, .13, .36), (0, .9, 0), 0xFFA033)
    p.m = g.m = Matrix.Identity(4)

    # Turbinen-Prüfstand (Rotor dreht sich extra)
    T = at(12.2, 0, 24.5)
    p.m = g.m = T
    p.box((2.0, .3, 2.0), (0, .15, 0), 0x1D1820, bevel=.05)
    for s in (-1, 1):
        p.box((.24, 1.9, .55), (s * .62, 1.1, 0), 0x3A3240, bevel=.05)
        p.cyl(.24, .3, (s * .62, 1.95, 0), YELLOW, AX, 10, bevel=.03)
    p.m = g.m = Matrix.Identity(4)
    # Fertige Turbinen an der Wand, Titanbarren
    for i, x in enumerate((8.3, 9.7)):
        rotor(p, .58, at(x, 2.75, 25.5) @ rot(0, PI / 2, 0) @ rot(.3 * i, 0, 0) @ rot(0, PI, 0), 12)
    for i in range(3):
        for k in range(3 - i):
            p.box((.62, .22, .3), (8.2 + (k + i * .5) * .7, .14 + i * .24, 25.1), TITAN_HI if (i + k) % 2 else TITAN, bevel=.04)
    p.box((2.4, .06, .9), (8.9, .03, 25.1), BROWN)
    # Zangen und Hämmer an der Nordwand
    p.box((2.6, 1.0, .08), (9.3, 2.45, 16.32), 0x3A2630, bevel=.02)
    for i in range(5):
        x = 8.3 + i * .5
        p.box((.07, .7, .06), (x, 2.4, 16.4), BROWN if i % 2 else STEEL)
        p.box((.26, .15, .13), (x, 2.74, 16.42), [STEEL, RED, YELLOW, STEEL, ORANGE][i], bevel=.02)
    # Ketten
    for x, z, n in ((10.8, 19.9, 7), (11.6, 22.2, 9), (8.0, 23.8, 6)):
        for k in range(n):
            p.ring(.07, .022, (x, h - .35 - k * .15, z), STEEL, (PI / 2, 0, 0) if k % 2 else (0, 0, PI / 2), 7, 4)
        p.ring(.13, .035, (x, h - .4 - n * .15, z), ORANGE, (PI / 2, 0, 0), 9, 4)
    # Kessel mit Schmelze
    p.cyl(.55, .85, (16.2, .45, 24.7), 0x3A3240, n=14, r2=.68, bevel=.03)
    p.ring(.68, .07, (16.2, .88, 24.7), ORANGE, n=16, k=5)
    g.cyl(.6, .04, (16.2, .84, 24.7), 0xFF8A1E, n=14)
    p.build(m, ao=.55, ao_dist=.8, smooth=34, jitter=.04)
    g.build(gm, ao=0, smooth=0)

    d = Part("ForgeTurbine")
    rotor(d, 1.15, Matrix.Identity(4), 18)
    d.cyl(.09, 1.4, (0, 0, 0), DARK, AX, 8)
    d.build(m, ao=.4, ao_dist=.3, smooth=34)
    d = Part("ForgeHammer")                                # Ursprung = Unterkante des Bärs
    d.box((1.1, .7, .7), (0, .35, 0), 0x3A3240, bevel=.07)
    d.box((1.14, .16, .74), (0, .4, 0), YELLOW, bevel=.02)
    d.box((.8, .14, .55), (0, .02, 0), STEEL, bevel=.03)
    d.cyl(.13, 2.0, (0, 1.6, 0), STEEL, n=9)
    d.build(m, ao=.4, ao_dist=.3, smooth=34)
    export("area_forge", flat=("ForgeRoom", "ForgeGlow"))


if __name__ == "__main__":
    jobs = {"scrap": build_scrap, "gate": build_gate, "cable": build_cable, "lab": build_lab, "forge": build_forge}
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(jobs)
    for w in want:
        jobs[w]()
    print("[DONE] Abwechslung fertig.")
