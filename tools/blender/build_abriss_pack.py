"""
Headless-Blender-Skript: "Abriss" für SCHROTTWERK.
Baut nach assets/models/ (.glb + .blend):
  - wreck_pack.glb : WreckWasher, WreckVending, WreckCar, dazu je ein zerbeultes "...B" (Ursprung unten Mitte, Front = +z),
                     Hammer (Griff-Ende im Ursprung, Kopf oben)
  - finds_pack.glb : FindShelf (Regal, Rückwand bei z = 0, Front = +z) und 12 Fundstücke Find_<id> (Ursprung unten Mitte)
  - titan.glb      : Riesenroboter auf dem Hof (Ursprung unten Mitte, schaut nach +z):
                     TitanFrame, TitanLegs, TitanBody, TitanArmL, TitanArmR (Ursprung = Schulter), TitanHead, TitanGlow

Namen NICHT umbenennen (wrecks.js, finds.js, titan.js). Alle Farben sind Vertex-Farben mit gebackenem AO, 1 Draw Call pro Mesh.

Aufruf:  blender -b --python-exit-code 1 -P tools/blender/build_abriss_pack.py [-- wreck finds titan]
"""
import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_life_pack import (Part, at, export, junk, reset, rot, vc_mat, Matrix, Vector,  # noqa: E402
                             BLUE, BROWN, CREAM, CYAN, DARK, GREEN, NAVY, ORANGE, PURPLE, RED, STEEL, YELLOW)

PI = math.pi
AX, AZ = (0, 0, PI / 2), (PI / 2, 0, 0)     # Zylinder-Achse nach x / nach z
RUBBER, GLASS, RUST, INSIDE = 0x2B2F38, 0x9FE8FF, 0xA8552A, 0x14181F
GOLD, GOLD_HI, WOOD, WOOD_DK = 0xFFC21F, 0xFFE27A, 0xC98545, 0x8A5428


def dent(p, seed, amt, base=0.06):
    """Beult ein Teil ein: Dellen ziehen die Punkte zur Mitte, je höher desto stärker."""
    rng = random.Random(seed)
    vs = list(p.bm.verts)
    lo = Vector([min(v.co[i] for v in vs) for i in range(3)])
    hi = Vector([max(v.co[i] for v in vs) for i in range(3)])
    mid, size = (lo + hi) / 2, hi - lo
    hits = []
    for _ in range(9):
        q = Vector([rng.uniform(lo[i], hi[i]) for i in range(3)])
        side = rng.choice((0, 2))
        q[side] = rng.choice((lo[side], hi[side]))
        hits.append((q, rng.uniform(.28, .5) * max(size.x, size.y)))
    lean = rng.uniform(-.05, .05)
    for v in vs:
        h = (v.co.y - lo.y) / max(.01, size.y)
        pull = 0
        for q, r in hits:
            d = (v.co - q).length / r
            if d < 1:
                pull += (1 - d) ** 2
        to = (mid - v.co)
        to.y *= .5
        v.co += to * min(.55, pull * amt) * (base + h)
        v.co.x += lean * h * size.y
        v.co.y -= amt * .16 * h * size.y * (1 + .5 * math.sin(v.co.x * 5 + v.co.z * 4))


# ---------------------------------------------------------------- Wracks
def washer(p, hurt):
    p.box((1.15, 1.32, 1.0), (0, .72, 0), CREAM, bevel=.06)
    p.box((1.17, .1, 1.02), (0, .1, 0), 0xC9BFA6)
    p.box((1.05, .24, .06), (0, 1.22, .5), BLUE, bevel=.02)
    for i, c in enumerate((RED, YELLOW, GREEN)):
        p.cyl(.05, .06, (-.36 + i * .15, 1.22, .54), c, AZ, 9)
    p.cyl(.09, .08, (.33, 1.22, .55), DARK, AZ, 10)
    p.box((.02, .07, .03), (.33, 1.25, .595), YELLOW)
    if hurt:
        p.cyl(.37, .05, (0, .64, .49), INSIDE, AZ, 16)
        p.ring(.33, .035, (0, .64, .5), STEEL, AZ, 16, 4)
        M = at(.62, .5, .72) @ rot(.25, 1.15, .1)          # Tür hängt offen
        old, p.m = p.m, M
        p.ring(.31, .07, (0, 0, 0), ORANGE, AZ, 16, 5)
        p.cyl(.26, .05, (0, 0, 0), CYAN, AZ, 14)
        p.m = old
        for i in range(5):                                 # Federn und Kabel
            p.cyl(.02, .5, (-.2 + i * .1, .5 + i * .05, .62), (RED, YELLOW, BLUE, GREEN, ORANGE)[i], (1.1, i * .5, .3 * i), 5)
    else:
        p.ring(.35, .07, (0, .64, .52), ORANGE, AZ, 18, 6)
        p.cyl(.3, .07, (0, .64, .52), 0x2C6E9C, AZ, 16)
        p.ball(.24, (0, .64, .5), CYAN, (1, 1, .45), 2)
        p.box((.07, .16, .07), (.38, .64, .6), DARK, bevel=.015)
    for s in (-1, 1):
        p.box((.03, .8, .6), (s * .58, .62, 0), 0xE0D3B4, bevel=.01)
        p.box((.12, .08, .12), (s * .45, .04, .38), DARK)
        p.box((.12, .08, .12), (s * .45, .04, -.38), DARK)
    p.box((.4, .3, .04), (.1, .5, -.51), RUST)
    p.cyl(.06, .3, (-.3, .9, -.55), STEEL, AZ, 8)


def vending(p, hurt):
    p.box((1.35, 2.3, 1.0), (0, 1.2, 0), RED, bevel=.06)
    p.box((1.4, .16, 1.05), (0, .1, 0), DARK)
    p.box((1.2, .34, .08), (0, 2.1, .5), YELLOW, bevel=.02)
    for i in range(4):                                     # Dosen-Symbol als Schild
        p.box((.12, .16, .03), (-.36 + i * .24, 2.1, .55), (RED, BLUE, GREEN, ORANGE)[i], bevel=.012)
    p.box((.86, 1.2, .04), (-.16, 1.28, .49), INSIDE)
    rng = random.Random(4)
    for r in range(4):
        p.box((.84, .03, .22), (-.16, .8 + r * .29, .42), STEEL)
        for k in range(5):
            if hurt and rng.random() < .5:
                continue
            p.cyl(.06, .19, (-.48 + k * .16, .91 + r * .29, .46), (ORANGE, CYAN, YELLOW, GREEN, PURPLE)[(k + r) % 5], (0, 0, .5 if hurt else 0), 8)
    if hurt:
        for a, x, y in ((.4, -.45, 1.6), (-.6, .1, 1.1), (1.1, -.2, .8)):   # Glas-Scherben
            p.box((.34, .3, .02), (x, y, .56), GLASS, (.1, .1, a))
        p.box((.3, .5, .05), (.45, 1.1, .62), CREAM, (.4, .5, .3), bevel=.02)
    else:
        for s in (-1, 1):
            p.box((.05, 1.26, .06), (-.16 + s * .45, 1.28, .52), CREAM)
        p.box((.95, .05, .06), (-.16, 1.92, .52), CREAM), p.box((.95, .05, .06), (-.16, .66, .52), CREAM)
        p.box((.05, .9, .02), (-.42, 1.3, .53), GLASS, (0, 0, -.35))
        p.box((.22, .5, .05), (.47, 1.35, .51), CREAM, bevel=.02)
        for i in range(6):
            p.box((.05, .05, .03), (.42 + (i % 2) * .1, 1.5 - (i // 2) * .1, .55), CYAN)
    p.box((.12, .04, .03), (.47, 1.02, .52), DARK)
    p.box((.8, .22, .06), (-.16, .42, .5), DARK, bevel=.02)
    for s in (-1, 1):
        p.box((.04, 1.7, .74), (s * .68, 1.25, 0), 0xB52E20, bevel=.015)
        for i in range(3):
            p.box((.05, .1, .7), (s * .69, .6 + i * .55, 0), CREAM)
    for i in range(5):
        p.box((.9, .05, .04), (0, .5 + i * .16, -.51), DARK)


def car(p, hurt):
    body, trim = 0x2FB5C9, CREAM
    # Karosserie: Front = +z
    p.box((1.75, .5, 3.7), (0, .62, 0), body, bevel=.1)
    p.box((1.66, .16, 3.5), (0, .34, 0), DARK)
    p.box((1.77, .1, 3.72), (0, .62, 0), trim, bevel=.03)
    p.box((1.6, .14, 1.05), (0, .9, 1.22), body, (.05, 0, 0), bevel=.05)
    p.box((1.6, .12, .75), (0, .9, -1.4), body, (-.05, 0, 0), bevel=.05)
    for x in (-1, 1):                                       # Kabine
        for z, a in ((.66, -.42), (-.98, .3)):
            p.box((.09, .62, .1), (x * .7, 1.14, z), body, (a, 0, 0))
        p.box((.08, .58, .1), (x * .71, 1.14, -.18), body)
        p.box((.05, .2, .02), (x * .885, .72, .1), DARK)
    p.box((1.46, .1, 1.5), (0, 1.45, -.16), body, bevel=.045)
    p.box((1.3, .4, 1.3), (0, .95, -.18), 0x3A2B33)
    for x in (-.36, .36):
        p.box((.5, .52, .14), (x, 1.12, -.35), ORANGE, (-.15, 0, 0), bevel=.05)
    p.ring(.15, .025, (-.36, 1.12, .32), DARK, (1.2, 0, 0), 12, 4)
    if hurt:
        p.box((1.5, .07, 1.0), (0, 1.38, 1.0), body, (-1.05, 0, .06), bevel=.03)      # Haube steht hoch
        p.box((1.1, .34, .7), (0, .86, 1.25), 0x4A5668, bevel=.03)
        for i in range(4):
            p.cyl(.08, .2, (-.33 + i * .22, 1.08, 1.25), STEEL, n=7)
        p.cyl(.16, .1, (.2, .95, 1.66), RED, AZ, 9)
        p.box((1.3, .4, .03), (0, 1.13, -1.0), GLASS, (.35, .1, .2))
        p.box((.9, .5, .07), (1.15, .5, .2), body, (0, .3, 1.0), bevel=.03)           # Tür liegt daneben
        for i in range(6):
            p.box((.18, .02, .12), (random.Random(i).uniform(-.8, .8), 1.0, .5 + i * .12), GLASS, (.2 * i, i, 0))
    else:
        p.box((1.32, .5, .04), (0, 1.15, .72), GLASS, (-.42, 0, 0))
        p.box((1.32, .48, .04), (0, 1.15, -.99), GLASS, (.3, 0, 0))
        for x in (-1, 1):
            p.box((.03, .42, .72), (x * .725, 1.16, .2), GLASS)
            p.box((.03, .42, .68), (x * .725, 1.16, -.56), GLASS)
    for x in (-1, 1):
        p.cyl(.15, .08, (x * .6, .72, 1.85), CREAM, AZ, 12, bevel=.015)
        p.cyl(.11, .1, (x * .6, .72, 1.855), 0xFFF0B0 if x > 0 or not hurt else INSIDE, AZ, 10)
        p.box((.3, .14, .06), (x * .6, .74, -1.85), RED, bevel=.02)
        p.box((.06, .1, .16), (x * .95, 1.0, .6), trim, bevel=.02)
        for z in (-1.15, 1.15):
            flat = hurt and x > 0 and z > 0
            p.cyl(.5, .16, (x * .82, .46, z), INSIDE, AX, 14)
            if flat:
                continue                                    # ein Rad fehlt
            p.cyl(.36, .26, (x * .82, .36, z), RUBBER, AX, 14, bevel=.04)
            p.cyl(.2, .29, (x * .82, .36, z), STEEL, AX, 10)
            p.cyl(.07, .32, (x * .82, .36, z), ORANGE, AX, 7)
    p.box((1.7, .16, .16), (0, .44, 1.88), STEEL, (0, 0, .08 if hurt else 0), bevel=.04)
    p.box((1.7, .16, .16), (0, .44, -1.88), STEEL, bevel=.04)
    p.box((.7, .2, .05), (0, .66, 1.87), DARK)
    for i in range(6):
        p.box((.05, .18, .06), (-.27 + i * .108, .66, 1.88), STEEL)
    p.box((.46, .13, .03), (0, .62, -1.88), CREAM)
    for x, y, z in ((.5, .8, 1.5), (-.7, .55, .7), (.3, .97, -1.3), (-.86, .7, -.5)):
        p.box((.35, .05, .4), (x, y + .01, z), RUST, (0, x * 3, 0))


def hammer():
    p = Part("Hammer")
    p.cyl(.032, .62, (0, .31, 0), WOOD, n=9)
    p.cyl(.041, .2, (0, .1, 0), DARK, n=9)
    for i in range(4):
        p.ring(.041, .007, (0, .03 + i * .05, 0), ORANGE, n=9, k=4)
    p.box((.12, .15, .13), (0, .66, 0), 0x3B4454, bevel=.018)
    for s in (-1, 1):
        p.cyl(.094, .13, (s * .125, .66, 0), ORANGE, AX, 10, bevel=.014)
        p.cyl(.1, .05, (s * .205, .66, 0), STEEL, AX, 10, bevel=.012)
    p.cyl(.03, .05, (0, .75, 0), YELLOW, n=8)
    p.box((.27, .02, .135), (0, .742, 0), YELLOW)
    return p


def build_wreck():
    reset()
    m = vc_mat("WreckPaint", .42, .18)
    for name, fn, amt in (("WreckWasher", washer, .9), ("WreckVending", vending, .8), ("WreckCar", car, .75)):
        for suffix, hurt in (("", False), ("B", True)):
            p = Part(name + suffix)
            fn(p, hurt)
            if hurt:
                dent(p, len(name), amt)
            p.build(m, ao=.5, ao_dist=.35, smooth=32, floor=True, jitter=.04)
    hammer().build(m, ao=.4, ao_dist=.1, smooth=34)
    export("wreck_pack")


# ---------------------------------------------------------------- Fundstücke
def f_dose(p):
    p.cyl(.13, .3, (0, .17, 0), GOLD, n=16)
    for y in (.025, .315):
        p.cyl(.138, .03, (0, y, 0), GOLD_HI, n=16)
    p.cyl(.133, .13, (0, .17, 0), RED, n=16)
    p.box((.1, .02, .01), (0, .19, .134), CREAM), p.box((.02, .09, .01), (0, .17, .134), CREAM)


def f_ente(p):
    p.ball(.15, (0, .13, -.02), YELLOW, (1, .8, 1.25), 2)
    p.ball(.1, (0, .3, .07), YELLOW, sub=2)
    p.box((.08, .025, .08), (0, .285, .175), ORANGE, (.1, 0, 0), bevel=.01)
    for s in (-1, 1):
        p.ball(.018, (s * .045, .33, .155), DARK)
        p.ball(.08, (s * .13, .15, -.03), 0xF2A90F, (.35, .7, 1.1))
    p.box((.09, .04, .1), (0, .19, -.2), YELLOW, (.7, 0, 0), bevel=.01)


def f_zwerg(p):
    p.cyl(.12, .07, (0, .035, 0), GREEN, n=12)
    p.cyl(.11, .17, (0, .15, 0), BLUE, n=12, r2=.075)
    p.ring(.1, .014, (0, .14, 0), DARK, n=12, k=4)
    p.ball(.075, (0, .27, 0), 0xF2B48A, sub=2)
    p.ball(.08, (0, .225, .035), 0xFFFFFF, (1, 1, .7), 2)
    p.ball(.02, (0, .27, .078), 0xE98A6A)
    for s in (-1, 1):
        p.ball(.011, (s * .03, .29, .066), DARK)
        p.ball(.035, (s * .11, .16, .04), 0xF2B48A)
    p.cyl(.085, .21, (0, .4, -.005), RED, (-.08, 0, 0), 12, r2=.004)
    p.cyl(.009, .26, (.12, .15, .07), WOOD, n=5)
    p.box((.06, .07, .012), (.12, .04, .07), STEEL)


def f_uhr(p):
    p.box((.16, .03, .1), (0, .015, 0), WOOD_DK, bevel=.006)
    p.cyl(.15, .05, (0, .2, 0), GOLD, AZ, 20, bevel=.01)
    p.cyl(.122, .056, (0, .2, 0), CREAM, AZ, 20)
    for i in range(12):
        a = i * PI / 6
        p.box((.008, .024, .006), (math.sin(a) * .1, .2 + math.cos(a) * .1, .03), DARK, (0, 0, -a))
    p.box((.012, .075, .008), (.02, .228, .033), DARK, (0, 0, -.6))
    p.box((.009, .1, .008), (-.03, .225, .035), RED, (0, 0, .9))
    p.cyl(.02, .05, (0, .37, 0), GOLD_HI, n=8)
    p.ring(.035, .009, (0, .41, 0), GOLD, AZ, 10, 4)


def f_robo(p):
    p.box((.17, .15, .12), (0, .19, 0), CYAN, bevel=.015)
    p.box((.13, .11, .11), (0, .33, 0), RED, bevel=.014)
    for s in (-1, 1):
        p.box((.055, .1, .07), (s * .045, .06, 0), STEEL, bevel=.008)
        p.box((.065, .03, .1), (s * .045, .015, .01), DARK)
        p.box((.035, .14, .05), (s * .11, .18, .01), STEEL, (-.3 * s, 0, 0), bevel=.007)
        p.cyl(.02, .02, (s * .03, .345, .058), YELLOW, AZ, 8)
    p.box((.06, .012, .01), (0, .305, .058), DARK)
    for i, c in enumerate((RED, YELLOW, GREEN)):
        p.cyl(.013, .012, (-.04 + i * .04, .2, .064), c, AZ, 7)
    p.cyl(.006, .06, (0, .41, 0), STEEL, n=5), p.ball(.016, (0, .445, 0), YELLOW)
    p.cyl(.008, .07, (.12, .22, -.02), GOLD, AX, 5)


def f_pokal(p):
    p.box((.17, .07, .17), (0, .035, 0), WOOD_DK, bevel=.01)
    p.box((.1, .035, .006), (0, .035, .087), GOLD)
    p.cyl(.05, .03, (0, .085, 0), GOLD, n=12), p.cyl(.018, .1, (0, .14, 0), GOLD_HI, n=8)
    p.cyl(.045, .17, (0, .27, 0), GOLD, n=16, r2=.12)
    p.ring(.118, .013, (0, .355, 0), GOLD_HI, n=16, k=5)
    p.cyl(.108, .006, (0, .345, 0), 0x9C6A12, n=16)
    for s in (-1, 1):
        p.ring(.05, .012, (s * .125, .28, 0), GOLD, AZ, 10, 4)
    p.gear(.05, .012, (0, .27, .096), ORANGE, (PI / 2 - .4, 0, 0), 6, DARK)


def f_grammofon(p):
    p.box((.3, .1, .26), (0, .05, 0), WOOD, bevel=.012)
    p.box((.32, .02, .28), (0, .01, 0), WOOD_DK)
    p.cyl(.115, .012, (-.01, .107, .01), DARK, n=20), p.cyl(.035, .014, (-.01, .109, .01), RED, n=12)
    p.cyl(.013, .17, (.1, .19, -.09), GOLD, n=7)
    p.cyl(.022, .22, (.03, .36, .03), GOLD, (1.1, -.5, 0), 12, r2=.13)
    p.ring(.13, .012, (-.02, .41, .125), GOLD_HI, (1.1, -.5, 0), 14, 4)
    p.cyl(.008, .07, (.18, .06, .04), STEEL, AX, 5), p.ball(.016, (.21, .06, .04), DARK)


def f_tasse(p):
    p.cyl(.13, .015, (0, .01, 0), CREAM, n=16)
    p.cyl(.085, .17, (0, .1, 0), ORANGE, n=16, r2=.1)
    p.cyl(.088, .004, (0, .182, 0), 0x4A2A16, n=16)
    p.ring(.1, .009, (0, .187, 0), ORANGE, n=16, k=4)
    p.ring(.052, .016, (.125, .1, 0), ORANGE, AZ, 10, 5)
    for x, y, w, h in ((-.03, .11, .012, .06), (-.012, .135, .04, .012), (-.012, .085, .04, .012), (.028, .11, .012, .06), (.045, .11, .028, .012), (.062, .11, .012, .06)):
        p.box((w, h, .012), (x, y, .094), CREAM)
    for i in range(3):
        p.ball(.018 - i * .003, (math.sin(i * 2) * .02, .23 + i * .05, 0), 0xFFFFFF)


def f_wuerfel(p):
    p.box((.24, .24, .24), (0, .14, 0), DARK, (0, .5, 0), bevel=.01)
    old, p.m = p.m, at(0, .14, 0) @ rot(0, .5, 0)
    rng, cols = random.Random(2), [RED, BLUE, YELLOW, GREEN, ORANGE, 0xFFFFFF]
    for M in (rot(), rot(0, PI / 2, 0), rot(0, -PI / 2, 0), rot(0, PI, 0), rot(-PI / 2, 0, 0)):
        b, p.m = p.m, p.m @ M
        for i in range(3):
            for k in range(3):
                p.box((.066, .066, .012), (-.077 + i * .077, -.077 + k * .077, .121), rng.choice(cols), bevel=.006)
        p.m = b
    p.m = old


def f_birne(p):
    p.box((.17, .04, .17), (0, .02, 0), WOOD, bevel=.008)
    p.cyl(.05, .09, (0, .085, 0), STEEL, n=12)
    for y in (.06, .085, .11):
        p.ring(.05, .007, (0, y, 0), DARK, n=12, k=4)
    p.ball(.115, (0, .235, 0), 0xFFE98A, (1, 1.08, 1), 2)
    p.cyl(.05, .06, (0, .145, 0), 0xFFE98A, n=12, r2=.075)
    p.box((.1, .012, .012), (0, .25, .11), 0xFF8A1E, (0, 0, .5)), p.box((.1, .012, .012), (0, .25, .112), 0xFF8A1E, (0, 0, -.5))


def f_schieber(p):
    p.box((.3, .035, .13), (0, .018, 0), WOOD_DK, bevel=.008)
    old, p.m = p.m, at(0, .2, .02) @ rot(-.12, 0, .22)
    p.box((.46, .05, .016), (.03, 0, 0), STEEL, bevel=.004)
    for i in range(16):
        p.box((.004, .022 if i % 5 else .034, .004), (-.1 + i * .021, .012, .01), DARK)
    p.box((.05, .17, .018), (-.18, -.06, 0), STEEL, bevel=.004), p.box((.035, .08, .018), (-.18, .05, 0), STEEL, bevel=.004)
    p.box((.1, .072, .024), (-.06, 0, .002), 0xC3CEDA, bevel=.004)
    p.box((.045, .15, .02), (-.09, -.07, .002), 0xC3CEDA, bevel=.004)
    p.cyl(.013, .025, (-.05, .045, .003), ORANGE, n=8)
    p.m = old
    p.box((.02, .15, .02), (0, .1, -.01), WOOD)


def f_zahnrad(p):
    p.box((.2, .05, .13), (0, .025, 0), DARK, bevel=.01)
    p.gear(.19, .06, (0, .235, 0), GOLD, AZ, 10, ORANGE)
    p.ring(.1, .012, (0, .235, .035), GOLD_HI, AZ, 14, 4)
    p.cyl(.03, .09, (0, .235, 0), CYAN, AZ, 8)


FINDS = dict(dose=f_dose, ente=f_ente, zwerg=f_zwerg, uhr=f_uhr, robo=f_robo, pokal=f_pokal, grammofon=f_grammofon,
             tasse=f_tasse, wuerfel=f_wuerfel, birne=f_birne, schieber=f_schieber, zahnrad=f_zahnrad)


def build_finds():
    reset()
    m = vc_mat("FindPaint", .38, .2)
    s = Part("FindShelf")                                  # 2,6 m breit, 3 Fächer mit je 4 Plätzen
    s.box((2.6, 2.5, .06), (0, 1.35, .04), 0x7A4A24, bevel=.015)
    for i in range(6):
        s.box((.41, 2.44, .02), (-1.075 + i * .43, 1.35, .075), WOOD if i % 2 else 0xBC7A3C, bevel=.008)
    for x in (-1.3, 1.3):
        s.box((.11, 2.62, .5), (x, 1.31, .26), ORANGE, bevel=.025)
        for y in (.2, 2.4):
            s.cyl(.03, .02, (x, y, .515), DARK, AZ, 6)
    for y in (.5, 1.2, 1.9):
        s.box((2.5, .07, .48), (0, y - .035, .27), WOOD, bevel=.012)
        s.box((2.5, .1, .03), (0, y - .05, .515), YELLOW, bevel=.008)
        for i in range(4):
            s.box((.2, .055, .012), (-.93 + i * .62, y - .05, .536), CREAM)
            s.cyl(.17, .016, (-.93 + i * .62, y + .008, .28), 0xE2A560, n=14)
    s.box((2.85, .13, .56), (0, 2.66, .27), ORANGE, bevel=.03)
    s.box((2.6, .3, .42), (0, .22, .25), 0x5A3418, bevel=.02)
    for x in (-.65, .65):
        s.box((1.15, .24, .03), (x, .23, .47), WOOD, bevel=.012), s.box((.24, .04, .04), (x, .25, .5), DARK)
    s.box((1.5, .34, .08), (0, 2.92, .4), NAVY, bevel=.03)
    s.gear(.13, .06, (-.6, 2.92, .46), YELLOW, AZ, 8, ORANGE), s.gear(.13, .06, (.6, 2.92, .46), YELLOW, AZ, 8, ORANGE)
    for i in range(3):
        s.gear(.085, .05, (-.26 + i * .26, 2.92, .45), GOLD_HI if i == 1 else ORANGE, AZ, 5, RED)
    s.build(m, ao=.55, ao_dist=.4, smooth=30, floor=True, jitter=.05)
    for k, fn in FINDS.items():
        p = Part("Find_" + k)
        fn(p)
        p.build(m, ao=.4, ao_dist=.09, smooth=40)
    export("finds_pack")


# ---------------------------------------------------------------- Schrott-Titan (ca. 11,5 m)
def build_titan():
    reset()
    m = vc_mat("TitanPaint", .55, .14)
    kw = dict(ao=.55, ao_dist=1.1, smooth=30, jitter=.05)
    rng = random.Random(21)

    f = Part("TitanFrame")                                 # Baugerüst und Fundament
    f.box((9.4, .5, 5.6), (0, .25, 0), 0x6F747E, bevel=.08)
    for i in range(12):
        f.box((.4, .52, .06), (-4.4 + i * .8, .26, 2.82), YELLOW if i % 2 else DARK)
    for x in (-4.3, 4.3):
        for z in (-2.3, 1.7):
            f.box((.22, 11.2, .22), (x, 5.8, z), ORANGE)
        for k in range(5):
            y = 1.6 + k * 2.2
            f.box((.16, .16, 4.0), (x, y, -.3), ORANGE)
            if k < 4:
                f.box((.12, .12, 4.5), (x, y + 1.1, -.3), ORANGE, (.5 if k % 2 else -.5, 0, 0))
            if k in (1, 3):
                f.box((1.3, .1, 4.2), (x * 1.08, y + .1, -.3), WOOD)
    for y in (6.0, 11.3):
        f.box((8.8, .2, .2), (0, y, -2.3), ORANGE)
    f.box((.9, .08, .1), (4.3, .9, 1.9), YELLOW)
    for i in range(16):                                    # Leiter
        f.box((.5, .06, .06), (-4.3, .8 + i * .65, 1.95), YELLOW)
    for x, z in ((-3.4, 2.1), (3.2, 2.2), (3.7, -1.6)):
        junk(f, rng, at(x, .9, z) @ rot(0, x, 0), .9, ["crate", "gear", "barrel"])
    f.build(m, **{**kw, "smooth": 0})

    p = Part("TitanLegs")
    for s in (-1, 1):
        p.box((2.0, .9, 2.9), (s * 1.45, .95, .35), ORANGE, bevel=.2)
        p.box((2.1, .28, 3.0), (s * 1.45, .62, .35), DARK, bevel=.05)
        for i in range(3):
            p.cyl(.16, .12, (s * 1.45 - .5 + i * .5, 1.15, 1.8), YELLOW, AZ, 8)
        p.cyl(.62, 1.3, (s * 1.45, 1.9, 0), 0x3B4454, n=12)
        for y in (1.65, 2.05, 2.45):
            p.ring(.64, .1, (s * 1.45, y, 0), STEEL, n=12, k=4)
        p.ball(.78, (s * 1.45, 2.85, 0), YELLOW, sub=2)
        p.gear(.5, .3, (s * 2.2, 2.85, 0), ORANGE, AX, 8)
        p.box((1.3, 1.0, 1.4), (s * 1.3, 3.55, 0), BLUE, bevel=.16)
    p.box((3.7, .8, 1.9), (0, 4.1, 0), DARK, bevel=.15)
    p.gear(.55, .25, (0, 4.1, 1.0), YELLOW, AZ, 9)
    p.build(m, **kw)

    p = Part("TitanBody")
    p.cyl(2.15, 3.3, (0, 6.1, 0), BLUE, n=18, bevel=.12)
    for y in (4.85, 7.35):
        p.ring(2.18, .17, (0, y, 0), CREAM, n=18, k=5)
    p.cyl(1.5, .5, (0, 7.95, 0), DARK, n=16)
    # Flicken aus Schrott: Autotür, Bleche, Reifen
    for a, y, w, h, c in ((.75, 5.6, 1.2, .9, RED), (-.8, 6.8, 1.1, .8, GREEN), (2.2, 6.3, 1.4, 1.2, ORANGE), (-2.3, 5.7, 1.3, 1.0, CREAM), (3.1, 6.9, 1.4, .8, YELLOW)):
        old, p.m = p.m, rot(0, a, 0)
        p.box((w, h, .16), (0, y, 2.1), c, bevel=.06)
        for sx in (-1, 1):
            for sy in (-1, 1):
                p.cyl(.06, .08, (sx * (w / 2 - .14), y + sy * (h / 2 - .14), 2.2), DARK, AZ, 6)
        p.m = old
    p.ring(.92, .2, (0, 6.15, 2.0), YELLOW, AZ, 18, 6)       # Fassung für das Herz
    p.cyl(.86, .3, (0, 6.15, 1.95), INSIDE, AZ, 16)
    for i in range(8):
        a = i * PI / 4
        p.cyl(.08, .14, (math.cos(a) * .92, 6.15 + math.sin(a) * .92, 2.2), ORANGE, AZ, 6)
    for s in (-1, 1):
        p.ball(.95, (s * 2.35, 7.2, 0), ORANGE, sub=2)
        p.cyl(.32, 1.9, (s * .9, 8.1, -1.75), STEEL, n=9), p.cyl(.42, .35, (s * .9, 9.1, -1.75), DARK, n=9)
    p.box((2.6, 2.4, 1.0), (0, 6.2, -2.2), ORANGE, bevel=.18)
    p.build(m, **kw)

    p = Part("TitanHead")
    p.cyl(.75, .6, (0, 8.35, 0), 0x3B4454, n=12)
    p.box((3.0, 2.1, 2.3), (0, 9.55, 0), CREAM, bevel=.32)
    p.box((2.5, 1.35, .2), (0, 9.5, 1.12), 0x10161F, bevel=.07)
    for s in (-1, 1):
        p.cyl(.45, .4, (s * 1.65, 9.55, 0), ORANGE, AX, 12, bevel=.05)
        p.cyl(.2, .5, (s * 1.7, 9.55, 0), DARK, AX, 8)
    p.cyl(1.75, .22, (0, 10.6, .1), YELLOW, n=18, bevel=.06)
    p.ball(1.45, (0, 10.65, 0), YELLOW, (1, .72, 1), 2)
    p.box((.4, .16, 2.4), (0, 11.62, 0), ORANGE, bevel=.05)
    p.cyl(.36, .3, (0, 11.0, 1.35), DARK, (PI / 2 - .25, 0, 0), 12)
    p.build(m, **kw)

    p = Part("TitanArmL")                                   # vom Betrachter rechts (+x): Greifer
    p.cyl(.45, 1.9, (0, -1.0, 0), 0x3B4454, n=11)
    for y in (-.6, -1.0, -1.4):
        p.ring(.47, .09, (0, y, 0), STEEL, n=11, k=4)
    p.ball(.62, (0, -2.05, 0), YELLOW, sub=2)
    p.cyl(.62, 1.6, (0, -3.0, 0), GREEN, n=12, bevel=.08), p.ring(.64, .1, (0, -2.6, 0), CREAM, n=12, k=4)
    p.cyl(.75, .4, (0, -3.95, 0), DARK, n=12)
    for i in range(3):
        a = i * 2 * PI / 3 + .5
        old, p.m = p.m, at(0, -4.1, 0) @ rot(0, a, 0)
        p.box((.4, .9, .3), (0, -.35, .62), ORANGE, (-.35, 0, 0), bevel=.06)
        p.box((.34, .75, .26), (0, -1.0, .6), STEEL, (.5, 0, 0), bevel=.05)
        p.m = old
    p.build(m, **kw)

    p = Part("TitanArmR")                                   # links im Bild (-x): Riesenhammer
    p.cyl(.45, 1.9, (0, -1.0, 0), 0x3B4454, n=11)
    for y in (-.6, -1.0, -1.4):
        p.ring(.47, .09, (0, y, 0), STEEL, n=11, k=4)
    p.ball(.62, (0, -2.05, 0), YELLOW, sub=2)
    p.cyl(.62, 1.5, (0, -2.95, 0), RED, n=12, bevel=.08), p.ring(.64, .1, (0, -2.6, 0), CREAM, n=12, k=4)
    p.box((1.0, .5, 1.0), (0, -3.85, 0), DARK, bevel=.08)
    p.cyl(.68, 2.3, (0, -4.55, 0), ORANGE, AZ, 12, bevel=.08)
    for s in (-1, 1):
        p.cyl(.76, .4, (0, -4.55, s * 1.2), STEEL, AZ, 12, bevel=.07)
    p.build(m, **kw)

    g = Part("TitanGlow")                                   # Herz, Augen, Lächeln, Helmlampe
    g.cyl(.72, .2, (0, 6.15, 2.12), 0x6FE9FF, AZ, 16), g.cyl(.4, .26, (0, 6.15, 2.13), 0xFFFFFF, AZ, 12)
    for s in (-1, 1):
        g.box((.4, .6, .08), (s * .6, 9.65, 1.25), CYAN, bevel=.03)
    for i in range(9):
        a = PI * (1.17 + .66 * i / 8)
        g.box((.15, .1, .07), (math.cos(a) * .55, 9.4 + math.sin(a) * .38, 1.25), CYAN, (0, 0, a + PI / 2))
    g.cyl(.28, .12, (0, 11.04, 1.52), 0xFFF3B0, (PI / 2 - .25, 0, 0), 12)
    g.build(vc_mat("TitanGlowMat", glow=True), ao=0, smooth=0)
    export("titan")


if __name__ == "__main__":
    jobs = {"wreck": build_wreck, "finds": build_finds, "titan": build_titan}
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(jobs)
    for w in want:
        jobs[w]()
    print("[DONE] Abriss-Paket fertig.")
