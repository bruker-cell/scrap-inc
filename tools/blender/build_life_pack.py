"""
Headless-Blender-Skript: "Lebendige Halle" für SCHROTTWERK.
Baut 4 Dateien (.glb + .blend) nach assets/models/:
  - worker_bot.glb : Schrotti, der Arbeiter-Roboter (1 Skin, Aktionen Idle/Walk/Wave/Cheer/Work)
  - yard.glb       : Schrottplatz draußen (YardStatic, YardSky, YardCraneJib, TruckBody, TruckBed)
  - hall_dress.glb : Fensterrahmen, Tor-Portal, Decken-Schiene, Lüfter (HallDress, HallGlow, FanRotor, CarrierA, CarrierB)
  - scrap_heap.glb : Schrottberg für die Hallenecken (ScrapHeap)

Alle Farben stecken in Vertex-Farben (inkl. gebackenem AO), jedes Mesh braucht nur 1 Draw Call.
Koordinaten werden wie in three.js angegeben (x rechts, y hoch, -z = Tor/Norden).

Aufruf:  blender --background --python tools/blender/build_life_pack.py [-- worker yard hall heap]
"""
import json
import math
import os
import random
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models"))

ORANGE, BLUE, NAVY, CREAM = 0xF27D1A, 0x1F7FDC, 0x173A66, 0xF6EBD2
YELLOW, RED, GREEN, CYAN = 0xFFC21F, 0xE23D2B, 0x2FA45A, 0x35D6F2
FRAME, GLOW = 0x5F7391, 0xFFD21F
DARK, STEEL, PURPLE, BROWN = 0x232933, 0x9AA8B6, 0x8B4FD0, 0x6A4630
TOY = [ORANGE, BLUE, CREAM, RED, YELLOW, GREEN, CYAN, PURPLE, STEEL]

# three.js (x, y, z) -> Blender (x, -z, y)
T2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def lin(hexcol):
    out = []
    for sh in (16, 8, 0):
        c = ((hexcol >> sh) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def rot(rx=0, ry=0, rz=0):
    return Euler((rx, ry, rz)).to_matrix().to_4x4()


def at(x, y, z):
    return Matrix.Translation((x, y, z))


class Part:
    """Sammelt Grundformen in einem Mesh; jede Fläche bekommt ihre eigene Farbe."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.faces.layers.int.new("hex")
        self.bone = self.bm.verts.layers.int.new("bone")
        self.cur_bone = 0
        self.m = Matrix.Identity(4)      # aktuelle Eltern-Transformation

    def _finish(self, geom, mat, color, bevel=0.0):
        verts = [g for g in geom if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.transform(self.bm, matrix=self.m @ mat, verts=verts)
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f[self.col] = color
        if bevel > 0:
            edges = [e for e in {e for f in faces for e in f.edges}
                     if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6]
            res = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, profile=0.5,
                                  affect="EDGES", clamp_overlap=True)
            for f in res["faces"]:
                f[self.col] = color
            faces |= set(res["faces"])
            verts = {v for f in faces if f.is_valid for v in f.verts}
        for v in verts:
            v[self.bone] = self.cur_bone

    def box(self, size, pos, color, r=(0, 0, 0), bevel=0.0):
        g = bmesh.ops.create_cube(self.bm, size=1.0)["verts"]
        self._finish(g, at(*pos) @ rot(*r) @ Matrix.Diagonal((*size, 1)), color, bevel)

    def cyl(self, r1, h, pos, color, r=(0, 0, 0), n=10, r2=None, bevel=0.0):
        g = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=n, radius1=r1,
                                  radius2=r1 if r2 is None else r2, depth=h)["verts"]
        # Kegel steht in Blender auf Z -> in unserem three-Raum auf Y
        self._finish(g, at(*pos) @ rot(*r) @ rot(-math.pi / 2), color, bevel)

    def ball(self, rad, pos, color, scale=(1, 1, 1), sub=1):
        g = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=rad)["verts"]
        self._finish(g, at(*pos) @ Matrix.Diagonal((*scale, 1)), color)

    def ring(self, R, rr, pos, color, r=(0, 0, 0), n=12, k=5):
        """Torus, Achse = Y"""
        rows = []
        for i in range(n):
            a = 2 * math.pi * i / n
            rows.append([self.bm.verts.new(((R + rr * math.cos(b)) * math.cos(a), rr * math.sin(b),
                                            (R + rr * math.cos(b)) * math.sin(a)))
                         for b in (2 * math.pi * j / k for j in range(k))])
        for i in range(n):
            for j in range(k):
                self.bm.faces.new((rows[i][j], rows[i][(j + 1) % k],
                                   rows[(i + 1) % n][(j + 1) % k], rows[(i + 1) % n][j]))
        self._finish([v for row in rows for v in row], at(*pos) @ rot(*r), color)

    def poly(self, pts, color):
        vs = [self.bm.verts.new(p) for p in pts]
        self.bm.faces.new(vs)
        self._finish(vs, Matrix.Identity(4), color)

    def gear(self, rad, h, pos, color, r=(0, 0, 0), teeth=8, hub=DARK):
        base = self.m
        self.m = base @ at(*pos) @ rot(*r)
        self.cyl(rad * 0.8, h, (0, 0, 0), color, n=teeth * 2)
        for i in range(teeth):
            a = 2 * math.pi * i / teeth
            self.box((rad * 0.36, h, rad * 0.3), (math.cos(a) * rad * 0.86, 0, math.sin(a) * rad * 0.86), color, (0, -a, 0))
        self.cyl(rad * 0.3, h * 1.15, (0, 0, 0), hub, n=8)
        self.m = base

    def build(self, mat, ao=0.5, ao_dist=0.6, smooth=38, bones=None, floor=False, jitter=0.0):
        """Mesh erzeugen, AO + kleine Farbvariation in die Vertex-Farben 'Col' backen."""
        bm = self.bm
        bmesh.ops.transform(bm, matrix=T2B, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if len(f.edges[0].link_faces) == 2])
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.faces.ensure_lookup_table()
        hexes = [f[self.col] for f in bm.faces]
        vbone = [v[self.bone] for v in bm.verts]
        bvh = BVHTree.FromBMesh(bm) if ao > 0 else None
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mat)
        attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        dirs = []
        for i in range(12):
            z = (i + 0.5) / 12
            s = math.sqrt(1 - z * z)
            dirs.append((s * math.cos(i * 2.39996), s * math.sin(i * 2.39996), z))
        rng = random.Random(5)
        for p in me.polygons:
            c = lin(hexes[p.index])
            f = 1 + rng.uniform(-jitter, jitter)
            n = p.normal
            q = n.to_track_quat("Z", "Y").to_matrix() if ao > 0 else None
            for li in p.loop_indices:
                k = f
                if ao > 0:
                    o = me.vertices[me.loops[li].vertex_index].co.lerp(p.center, 0.2) + n * 0.004
                    occ = 0.0
                    for d in dirs:
                        w = q @ Vector(d)
                        hit = bvh.ray_cast(o, w, ao_dist)
                        if hit[0] is not None:
                            occ += 1 - hit[3] / ao_dist
                        elif floor and w.z < -0.01 and o.z / -w.z < ao_dist:
                            occ += 1 - (o.z / -w.z) / ao_dist
                    k *= max(0.25, 1 - ao * 1.6 * occ / len(dirs))
                attr.data[li].color = (min(1, c[0] * k), min(1, c[1] * k), min(1, c[2] * k), 1)
        for p in me.polygons:
            p.use_smooth = smooth > 0
        if smooth > 0:
            me.use_auto_smooth = True
            me.auto_smooth_angle = math.radians(smooth)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        if bones:
            for bi, bn in enumerate(bones):
                ids = [i for i, b in enumerate(vbone) if b == bi]
                if ids:
                    ob.vertex_groups.new(name=bn).add(ids, 1.0, "REPLACE")
        print(f"[MESH] {self.name}: {len(me.polygons)} Dreiecke")
        return ob


def vc_mat(name, rough=0.55, metal=0.08, glow=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0


def shrink_glb(path, flat=()):
    """Halbiert die Dateigröße: Farben/Normalen als Bytes, kantige Meshes (flat) ganz ohne Normalen."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    j, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    out, views, attrs = bytearray(), [], {}
    for me in j["meshes"]:
        for pr in me["primitives"]:
            if me["name"] in flat:
                pr["attributes"].pop("NORMAL", None)
            for k, i in pr["attributes"].items():
                attrs[i] = k
    used = set(attrs) | {pr["indices"] for me in j["meshes"] for pr in me["primitives"]}
    used |= {s[k] for a in j.get("animations", []) for s in a["samplers"] for k in ("input", "output")}
    used |= {s["inverseBindMatrices"] for s in j.get("skins", [])}
    size = {5120: ("b", 1), 5121: ("B", 1), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
    dims = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    for i, a in enumerate(j["accessors"]):
        if i not in used:
            a.update(count=1, type="SCALAR", componentType=5121, bufferView=0)
            for k in ("min", "max", "normalized", "byteOffset"):
                a.pop(k, None)
            continue
        fmt, sz = size[a["componentType"]]
        d, bv = dims[a["type"]], j["bufferViews"][a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.pop("byteOffset", 0)
        data = blob[off:off + a["count"] * d * sz]
        kind, view = attrs.get(i), {"buffer": 0}
        if kind == "NORMAL":
            v = struct.unpack(f"<{a['count'] * 3}f", data)
            data = b"".join(struct.pack("<4b", *(round(c * 127) for c in v[q:q + 3]), 0) for q in range(0, len(v), 3))
            a.update(componentType=5120, normalized=True)
            view["byteStride"] = 4
        elif kind == "COLOR_0" and fmt == "H":
            v = struct.unpack(f"<{a['count'] * d}H", data)
            data = b"".join(struct.pack("<4B", *(round(c / 257) for c in (list(v[q:q + d]) + [65535])[:4])) for q in range(0, len(v), d))
            a.update(componentType=5121, normalized=True, type="VEC4")
        if kind:
            view["target"] = 34962
        view.update(byteOffset=len(out), byteLength=len(data))
        out += data + bytes(-len(data) % 4)
        a["bufferView"] = len(views)
        views.append(view)
    j["bufferViews"], j["buffers"] = views, [{"byteLength": len(out)}]
    used_ext = set(j.get("extensionsUsed", [])) | {"KHR_mesh_quantization"}
    j["extensionsUsed"], j["extensionsRequired"] = sorted(used_ext), ["KHR_mesh_quantization"]
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(out)) + struct.pack("<I4s", len(js), b"JSON") + js
                + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


def export(name, anim=False, flat=()):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, name + ".blend"), compress=True)
    kw = dict(export_animation_mode="ACTIONS", export_force_sampling=True, export_frame_step=2,
              export_optimize_animation_size=True, export_def_bones=True) if anim else {}
    path = os.path.join(OUT_DIR, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=not anim,
                              export_animations=anim, export_texcoords=False, export_colors=True, **kw)
    shrink_glb(path, flat)
    print(f"[OK] {name}.glb {os.path.getsize(path) / 1024:.0f} KB")


# ---------------------------------------------------------------- Schrottteile
def junk(p, rng, base, s, kinds=None):
    """Ein erkennbares Schrottteil (ca. s Meter groß) mit Transformation `base` anhängen."""
    kind = rng.choice(kinds or ["washer", "tv", "tire", "tire", "can", "can", "gear", "pipe", "crate", "beam", "barrel", "engine", "fridge"])
    old, c = p.m, rng.choice(TOY)
    p.m = old @ base @ Matrix.Scale(s, 4)
    if kind == "washer":
        p.box((0.9, 1, 0.8), (0, 0, 0), rng.choice([CREAM, STEEL, CYAN]))
        p.cyl(0.33, 0.06, (0, -0.08, 0.42), DARK, (math.pi / 2, 0, 0), 8)
        p.cyl(0.22, 0.09, (0, -0.08, 0.42), CYAN, (math.pi / 2, 0, 0), 8)
        p.box((0.8, 0.14, 0.05), (0, 0.38, 0.41), c)
    elif kind == "tv":
        p.box((1.1, 0.85, 0.5), (0, 0, 0), c)
        p.box((0.86, 0.62, 0.05), (0, 0.02, 0.26), DARK)
        p.box((0.5, 0.5, 0.3), (0, 0, -0.35), DARK)
    elif kind == "tire":
        p.ring(0.42, 0.2, (0, 0, 0), 0x2B2F38, n=9, k=4)
        p.cyl(0.26, 0.14, (0, 0, 0), rng.choice([STEEL, YELLOW, RED]), n=6)
    elif kind == "can":
        p.cyl(0.36, 0.9, (0, 0, 0), c, n=8)
        p.cyl(0.38, 0.1, (0, 0.45, 0), 0xDDE4EA, n=8)
        p.cyl(0.38, 0.1, (0, -0.45, 0), 0xDDE4EA, n=8)
        p.cyl(0.37, 0.2, (0, 0, 0), CREAM, n=8)
    elif kind == "gear":
        p.gear(0.6, 0.22, (0, 0, 0), rng.choice([YELLOW, ORANGE, STEEL]), teeth=7)
    elif kind == "pipe":
        p.cyl(0.16, 1.5, (0, 0, 0), rng.choice([BLUE, STEEL, GREEN]), n=7)
        p.cyl(0.23, 0.14, (0, 0.7, 0), DARK, n=7)
    elif kind == "crate":
        p.box((0.9, 0.7, 0.9), (0, 0, 0), c)
        p.box((0.94, 0.12, 0.94), (0, 0.2, 0), DARK)
    elif kind == "beam":
        p.box((0.3, 0.08, 1.9), (0, 0.15, 0), ORANGE)
        p.box((0.3, 0.08, 1.9), (0, -0.15, 0), ORANGE)
        p.box((0.08, 0.3, 1.9), (0, 0, 0), ORANGE)
    elif kind == "barrel":
        p.cyl(0.42, 1.1, (0, 0, 0), c, n=9)
        for y in (-0.25, 0.25):
            p.cyl(0.45, 0.07, (0, y, 0), DARK, n=9)
    elif kind == "engine":
        p.box((0.7, 0.5, 0.9), (0, 0, 0), 0x4A5668)
        for i in range(3):
            p.cyl(0.13, 0.3, (0, 0.35, -0.28 + i * 0.28), STEEL, n=6)
        p.cyl(0.25, 0.1, (0, 0, 0.5), RED, (math.pi / 2, 0, 0), 8)
    elif kind == "fridge":
        p.box((0.8, 1.5, 0.75), (0, 0, 0), rng.choice([CREAM, GREEN, RED]))
        p.box((0.82, 0.04, 0.77), (0, 0.25, 0), DARK)
        p.box((0.05, 0.35, 0.06), (0.28, 0.5, 0.4), DARK)
    elif kind == "car":
        p.box((1.7, 0.55, 3.6), (0, 0, 0), c, bevel=0.12)
        p.box((1.45, 0.5, 1.8), (0, 0.48, 0.1), c, bevel=0.14)
        p.box((1.5, 0.32, 1.5), (0, 0.5, 0.1), DARK)
        for x in (-0.8, 0.8):
            for z in (-1.15, 1.15):
                p.cyl(0.36, 0.24, (x, -0.25, z), 0x2B2F38, (0, 0, math.pi / 2), 8)
    p.m = old


def hill(p, rng, cx, cz, R, H, n_junk, js, seg=14, rings=5, color=BROWN, sink=0.0, kinds=None):
    """Schrottberg: zerklüfteter Hügel, dicht mit Teilen besteckt."""
    def h(d):
        return H * max(0.0, 1 - d) ** 0.85 * (0.45 + 0.55 * (1 - d * d)) + 0.02
    rows, top = [], None
    for i in range(rings):
        d = (i + 1) / rings
        rows.append([(cx + math.cos(a) * R * d * k, h(d) * rng.uniform(0.8, 1.15) - (0.1 if d == 1 else 0),
                      cz + math.sin(a) * R * d * k)
                     for a, k in ((2 * math.pi * (j + 0.5 * (i % 2)) / seg, rng.uniform(0.9, 1.1)) for j in range(seg))])
    top = (cx, H, cz)
    for j in range(seg):
        q = (j + 1) % seg
        p.poly((top, rows[0][q], rows[0][j]), color)
        for i in range(rings - 1):
            p.poly((rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]), color)
    for i in range(n_junk):
        d = math.sqrt((i + 0.5) / n_junk) * 0.98
        a = i * 2.39996 + rng.uniform(-0.3, 0.3)
        s = js * rng.uniform(0.7, 1.35)
        m = at(cx + math.cos(a) * R * d, max(h(d) + s * 0.12, s * 0.3) - sink, cz + math.sin(a) * R * d)
        junk(p, rng, m @ rot(rng.uniform(-0.8, 0.8), rng.uniform(0, 6.3), rng.uniform(-0.8, 0.8)), s, kinds)


# ---------------------------------------------------------------- 1. Schrotti
BONES = ["Root", "Body", "Head", "Eyes", "ArmL", "ArmR", "LegL", "LegR"]


def build_worker():
    reset()
    p, g = Part("WorkerSkin"), Part("WorkerGlow")

    def bone(n):
        p.cur_bone = g.cur_bone = BONES.index(n)
    # Körper = Ölfass
    bone("Body")
    p.cyl(0.30, 0.10, (0, 0.37, 0), DARK, n=14, r2=0.33)
    p.cyl(0.35, 0.50, (0, 0.66, 0), BLUE, n=14, bevel=0.02)
    for y in (0.50, 0.82):
        p.cyl(0.372, 0.06, (0, y, 0), CREAM, n=14, bevel=0.012)
    p.cyl(0.24, 0.08, (0, 0.94, 0), DARK, n=12)
    p.gear(0.15, 0.06, (0, 0.665, 0.355), YELLOW, (math.pi / 2, 0, 0), 8, ORANGE)
    p.box((0.40, 0.34, 0.18), (0, 0.68, -0.40), ORANGE, bevel=0.035)      # Rucksack
    p.cyl(0.035, 0.30, (0.13, 0.95, -0.42), STEEL, n=8)
    p.cyl(0.055, 0.05, (0.13, 1.10, -0.42), DARK, n=8)
    g.box((0.20, 0.05, 0.02), (0, 0.74, -0.497), CYAN)
    # Kopf mit Bildschirm-Gesicht und Bauhelm
    bone("Head")
    p.box((0.58, 0.42, 0.46), (0, 1.20, 0), CREAM, bevel=0.07)
    p.box((0.48, 0.29, 0.04), (0, 1.185, 0.232), 0x10161F, bevel=0.015)
    for x in (-1, 1):
        p.cyl(0.085, 0.07, (x * 0.315, 1.19, 0), ORANGE, (0, 0, math.pi / 2), 10)
    p.cyl(0.33, 0.045, (0, 1.40, 0.02), YELLOW, n=16, bevel=0.012)
    p.ball(0.285, (0, 1.41, -0.01), YELLOW, (1, 0.72, 1), 2)
    p.box((0.08, 0.035, 0.46), (0, 1.60, -0.01), ORANGE, bevel=0.012)
    p.cyl(0.075, 0.07, (0, 1.485, 0.255), DARK, (math.pi / 2 - 0.25, 0, 0), 10)
    g.cyl(0.055, 0.03, (0, 1.492, 0.292), 0xFFF3B0, (math.pi / 2 - 0.25, 0, 0), 10)
    for i in range(7):                                                     # Lächeln
        a = math.pi * (1.18 + 0.64 * i / 6)
        g.box((0.028, 0.02, 0.012), (math.cos(a) * 0.10, 1.165 + math.sin(a) * 0.075, 0.256), CYAN, (0, 0, a + math.pi / 2))
    bone("Eyes")
    for x in (-0.115, 0.115):
        g.box((0.075, 0.115, 0.014), (x, 1.215, 0.257), CYAN, bevel=0.006)
    for s, n in ((1, "ArmL"), (-1, "ArmR")):
        bone(n)
        p.ball(0.095, (s * 0.40, 0.84, 0), ORANGE)
        p.cyl(0.052, 0.26, (s * 0.44, 0.68, 0), DARK, n=8)
        p.cyl(0.075, 0.06, (s * 0.44, 0.55, 0), CREAM, n=10)
        p.ball(0.105, (s * 0.44, 0.46, 0), ORANGE, (0.85, 1, 1.05))
        p.ball(0.045, (s * 0.37, 0.48, 0.07), ORANGE)
    for s, n in ((1, "LegL"), (-1, "LegR")):
        bone(n)
        p.cyl(0.07, 0.26, (s * 0.155, 0.24, 0), DARK, n=8)
        p.box((0.19, 0.14, 0.32), (s * 0.155, 0.07, 0.045), ORANGE, bevel=0.035)
        p.box((0.20, 0.04, 0.33), (s * 0.155, 0.02, 0.045), DARK)
    skin = p.build(vc_mat("WorkerPaint", 0.42, 0.12), ao=0.45, ao_dist=0.25, bones=BONES)
    glow = g.build(vc_mat("WorkerGlow", glow=True), ao=0, bones=BONES)

    arm = bpy.data.objects.new("WorkerRig", bpy.data.armatures.new("WorkerRig"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    piv = {"Root": (0, 0, 0), "Body": (0, .36, 0), "Head": (0, .98, 0), "Eyes": (0, 1.215, .25),
           "ArmL": (.40, .84, 0), "ArmR": (-.40, .84, 0), "LegL": (.155, .36, 0), "LegR": (-.155, .36, 0)}
    par = {"Body": "Root", "Head": "Body", "Eyes": "Head", "ArmL": "Body", "ArmR": "Body", "LegL": "Root", "LegR": "Root"}
    for n in BONES:
        eb = arm.data.edit_bones.new(n)
        eb.head = T2B @ Vector(piv[n])
        eb.tail = eb.head + Vector((0, 0, 0.12))       # Bone-Y = hoch, Bone-X = rechts, Bone-Z = -Blender-Y = vorne
        eb.roll = 0
        if n in par:
            eb.parent = arm.data.edit_bones[par[n]]
    bpy.ops.object.mode_set(mode="POSE")
    for o in (skin, glow):
        o.parent = arm
        o.modifiers.new("Armature", "ARMATURE").object = arm
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    arm.animation_data_create()

    def action(name, frames, keys):
        """keys: {bone: [(frame, (rx,ry,rz), (dx,dy,dz), (sx,sy,sz))]} – Achsen wie three.js"""
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        for n in BONES:
            pb = arm.pose.bones[n]
            for k in keys.get(n, [(0,), (frames,)]):
                r = k[1] if len(k) > 1 else (0, 0, 0)
                pb.rotation_euler = r
                pb.location = k[2] if len(k) > 2 else (0, 0, 0)
                pb.scale = k[3] if len(k) > 3 else (1, 1, 1)
                for ch in ("rotation_euler", "location", "scale"):
                    pb.keyframe_insert(ch, frame=k[0])

    def blink(frames, at_f):
        o = (1, 1, 1)
        return [(0,), (at_f - 2, (0, 0, 0), (0, 0, 0), o), (at_f, (0, 0, 0), (0, 0, 0), (1, 0.1, 1)),
                (at_f + 2, (0, 0, 0), (0, 0, 0), o), (frames,)]
    Z = (0, 0, 0)
    action("Idle", 72, {
        "Body": [(0, Z, Z, (1, 1, 1)), (18, (0, 0.05, 0.02), Z, (1.025, 0.965, 1.025)), (36, Z, Z, (1, 1, 1)),
                 (54, (0, -0.05, -0.02), Z, (1.025, 0.965, 1.025)), (72, Z, Z, (1, 1, 1))],
        "Head": [(0,), (14, (0.05, 0.45, 0.06)), (32, (0.02, 0.42, 0.04)), (44, (-0.04, -0.42, -0.08)), (62, (0, -0.4, -0.05)), (72,)],
        "ArmL": [(0, (0, 0, 0.10)), (36, (0.12, 0, 0.18)), (72, (0, 0, 0.10))],
        "ArmR": [(0, (0, 0, -0.10)), (36, (-0.12, 0, -0.18)), (72, (0, 0, -0.10))],
        "Eyes": blink(72, 38)})
    action("Walk", 24, {
        "Root": [(0,), (6, Z, (0, .05, 0)), (12,), (18, Z, (0, .05, 0)), (24,)],
        "Body": [(0, (.08, .12, .06)), (12, (.08, -.12, -.06)), (24, (.08, .12, .06))],
        "Head": [(0, (-.05, -.1, -.05)), (12, (-.05, .1, .05)), (24, (-.05, -.1, -.05))],
        "LegL": [(0, (-.7, 0, 0)), (12, (.7, 0, 0)), (24, (-.7, 0, 0))],
        "LegR": [(0, (.7, 0, 0)), (12, (-.7, 0, 0)), (24, (.7, 0, 0))],
        "ArmL": [(0, (.8, 0, .12)), (12, (-.8, 0, .12)), (24, (.8, 0, .12))],
        "ArmR": [(0, (-.8, 0, -.12)), (12, (.8, 0, -.12)), (24, (-.8, 0, -.12))]})
    action("Wave", 48, {
        "Body": [(0,), (8, (0, 0, .07)), (40, (0, 0, .07)), (48,)],
        "Head": [(0,), (8, (-.1, 0, -.14)), (24, (-.1, 0, .06)), (40, (-.1, 0, -.14)), (48,)],
        "ArmR": [(0, (0, 0, -.1)), (8, (0, 0, -2.5)), (14, (0, 0, -2.95)), (20, (0, 0, -2.35)), (26, (0, 0, -2.95)),
                 (32, (0, 0, -2.35)), (40, (0, 0, -2.8)), (48, (0, 0, -.1))],
        "ArmL": [(0, (0, 0, .1)), (24, (0, 0, .3)), (48, (0, 0, .1))],
        "Eyes": blink(48, 22)})
    sq, st = (1.12, .84, 1.12), (.94, 1.1, .94)
    action("Cheer", 40, {
        "Root": [(0,), (5,), (12, (0, 0, 0), (0, .38, 0)), (19,), (24,), (31, Z, (0, .30, 0)), (38,), (40,)],
        "Body": [(0,), (5, (.1, 0, 0), Z, sq), (12, Z, Z, st), (19, Z, Z, sq), (24, Z, Z, sq), (31, Z, Z, st), (38, Z, Z, (1.06, .92, 1.06)), (40,)],
        "Head": [(0,), (5, (.2, 0, 0)), (12, (-.3, 0, .15)), (24, (.1, 0, 0)), (31, (-.3, 0, -.15)), (40,)],
        "ArmL": [(0, (0, 0, .1)), (5, (0, 0, .3)), (12, (0, 0, 2.7)), (20, (0, 0, 2.2)), (31, (0, 0, 2.8)), (40, (0, 0, .1))],
        "ArmR": [(0, (0, 0, -.1)), (5, (0, 0, -.3)), (12, (0, 0, -2.7)), (20, (0, 0, -2.2)), (31, (0, 0, -2.8)), (40, (0, 0, -.1))],
        "LegL": [(0,), (12, (.5, 0, 0)), (19,), (31, (-.4, 0, 0)), (38,), (40,)],
        "LegR": [(0,), (12, (-.4, 0, 0)), (19,), (31, (.5, 0, 0)), (38,), (40,)]})
    action("Work", 48, {
        "Body": [(0, (.16, 0, 0)), (12, (.22, .12, 0)), (24, (.16, 0, 0)), (36, (.22, -.12, 0)), (48, (.16, 0, 0))],
        "Head": [(0, (.12, .12, 0)), (24, (.12, -.12, 0)), (34, (-.2, -.3, .1)), (42, (-.2, -.3, .1)), (48, (.12, .12, 0))],
        "ArmL": [(0, (-1.5, 0, 0)), (6, (-1.05, 0, 0)), (12, (-1.5, 0, 0)), (18, (-1.05, 0, 0)), (24, (-1.5, 0, 0)), (48, (-1.5, 0, 0))],
        "ArmR": [(0, (-1.5, 0, 0)), (24, (-1.5, 0, 0)), (28, (-1.0, 0, 0)), (32, (-1.6, 0, 0)), (40, (-1.0, 0, 0)), (48, (-1.5, 0, 0))],
        "Eyes": blink(48, 30)})
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.scene.render.fps = 24
    export("worker_bot", anim=True)


# ---------------------------------------------------------------- 2. Schrottplatz draußen
def build_yard():
    reset()
    rng = random.Random(11)
    m = vc_mat("YardPaint", 0.8, 0.02)
    p = Part("YardStatic")
    p.poly(((-110, -0.03, -15.7), (110, -0.03, -15.7), (110, -0.03, -110), (-110, -0.03, -110)), 0xB06A3A)
    p.poly(((-3.4, 0.0, -15.6), (3.4, 0.0, -15.6), (3.4, 0.0, -100), (-3.4, 0.0, -100)), 0x5B4A48)
    for i in range(10):
        p.box((0.25, 0.02, 1.8), (0, 0.02, -19 - i * 4.2), YELLOW)
    # Schrottberge: vorne kleine, hinten riesige (müssen durch die Fenster sichtbar sein)
    for cx, cz, R, H, n, js in ((-10, -27, 6.5, 4.4, 26, 1.3), (10.5, -26, 6.5, 5.0, 26, 1.3),
                                (-20, -46, 13, 10.5, 34, 2.4), (18, -48, 13, 11.5, 34, 2.4),
                                (-40, -62, 17, 14, 22, 3.6), (42, -64, 18, 15, 22, 3.6), (4, -88, 17, 9, 16, 3.4)):
        hill(p, rng, cx, cz, R, H, n, js, seg=11, rings=4, color=0x8A5236)
    for x, z, ry in ((-8, -19.5, .3), (7.6, -19.8, -.4), (6.4, -37, 1.2)):
        junk(p, rng, at(x, 0.75, z) @ rot(0, ry, 0), 1.15, ["car"])
    # Turmkran-Masten (Ausleger dreht sich im Spiel), Schornsteine, Laternen, Container
    for x, z in CRANES:
        for sx in (-.8, .8):
            for sz in (-.8, .8):
                p.box((0.28, 21, 0.28), (x + sx, 10.5, z + sz), ORANGE)
        for k in range(8):
            p.box((0.16, 3.0, 0.16), (x, 1.4 + k * 2.6, z + .8), ORANGE, (0, 0, .62 if k % 2 else -.62))
            p.box((0.16, 3.0, 0.16), (x + .8, 1.4 + k * 2.6, z), ORANGE, (.62 if k % 2 else -.62, 0, 0))
        p.box((4, 1, 4), (x, .5, z), STEEL)
    for x, h, r in ((-9.5, 17, 1.2), (-6, 13.5, 1.0), (33, 19, 1.4)):
        p.cyl(r * 1.25, h, (x, h / 2, -76), 0x9E5A44, n=9, r2=r * .8)
        p.cyl(r * .95, 1.6, (x, h - 2, -76), CREAM, n=9)
    p.box((17, 6, 8), (-9, 3, -80), 0x7C4B45)
    for x in (-4.6, 4.6):
        for z in (-22, -34, -46):
            p.cyl(.09, 6, (x, 3, z), DARK, n=6)
            p.box((.9, .16, .35), (x - math.copysign(.35, x), 6, z), YELLOW)
    for x, y, z, c in ((13.5, 1.3, -18.7, BLUE), (13.7, 3.9, -18.9, ORANGE), (-14, 1.3, -18.7, GREEN)):
        p.box((6.2, 2.6, 2.4), (x, y, z), c)
        for i in range(9):
            p.box((.14, 2.3, 2.5), (x - 2.7 + i * .67, y, z), c)
    p.build(m, ao=0.6, ao_dist=2.2, smooth=0, floor=True, jitter=0.10)

    # Himmel: Verlauf + kantige Wolken (im Spiel unbeleuchtet)
    s = Part("YardSky")
    stops = [(-4, 0xFFD98A), (6, 0xFFC26A), (15, 0xFF9E4A), (28, 0xF07345), (48, 0xB9506A), (85, 0x5D4487)]
    seg = 16
    for i in range(seg):
        a0, a1 = (math.pi * (1 + k / seg) for k in (i, i + 1))
        for (y0, c0), (y1, _) in zip(stops, stops[1:]):
            for q in range(3):                       # weiche Abstufung
                t0, t1 = q / 3, (q + 1) / 3
                nxt = stops[[y for y, _ in stops].index(y1)][1]
                mix = 0
                for sh in (16, 8, 0):
                    a, b = (c0 >> sh) & 255, (nxt >> sh) & 255
                    mix |= int(a + (b - a) * (t0 + t1) / 2) << sh
                ya, yb = y0 + (y1 - y0) * t0, y0 + (y1 - y0) * t1
                s.poly([(math.cos(a) * 112, y, -12 + math.sin(a) * 100) for a, y in ((a0, ya), (a1, ya), (a1, yb), (a0, yb))], mix)
    for cx, cy, w in ((-34, 27, 13), (-8, 33, 10), (30, 25, 15), (52, 36, 12), (-60, 34, 14)):
        for dx, dy, k in ((-.6, 0, .55), (0, .16, .8), (.62, -.02, .5)):
            n = 9
            z = -12 - math.sqrt(max(1, 96 ** 2 * (1 - ((cx + dx * w) / 108) ** 2)))
            s.poly([(cx + dx * w + math.cos(2 * math.pi * j / n) * w * k * .8, cy + dy * w + max(-.12, math.sin(2 * math.pi * j / n) * .42) * w * k, z + abs(dx)) for j in range(n)], 0xFFD3A0)
    s.build(vc_mat("YardSkyMat", glow=True), ao=0, smooth=0)

    j = Part("YardCraneJib")                          # Ursprung = Drehkranz auf der Mastspitze
    j.box((2.2, 1.6, 2.2), (0, .8, 0), YELLOW)
    j.box((1.3, 1.3, 1.4), (1.3, .4, 1.1), CREAM)
    j.box((1.1, .6, .1), (1.3, .6, 1.82), DARK)
    for y in (1.2, 2.6):
        j.box((21, .22, .22), (10, y, 0), ORANGE)
    for i in range(10):
        j.box((.14, 2.3, .14), (1 + i * 2, 1.9, 0), ORANGE, (0, 0, .85 if i % 2 else -.85))
    j.box((7, .4, .8), (-3.5, 1.2, 0), ORANGE)
    j.box((2.2, 1.8, 1.6), (-6, .7, 0), STEEL)
    j.cyl(.05, 7.4, (15, -2.6, 0), DARK, n=5)
    j.cyl(.8, .45, (15, -6.4, 0), RED, n=9)
    junk(j, random.Random(3), at(15, -7.3, 0) @ rot(.1, .6, .12), .95, ["car"])
    j.build(m, ao=0.4, ao_dist=1, smooth=0)

    # Kipplaster: Ursprung hinten am Boden, Führerhaus zeigt vom Tor weg (-z)
    t = Part("TruckBody")
    t.box((1.5, .3, 7), (0, .95, -3.5), DARK)
    t.box((2.5, 1.0, 1.9), (0, 1.35, -6.6), BLUE, bevel=.1)
    t.box((2.4, 1.15, 1.6), (0, 2.35, -6.45), BLUE, bevel=.14)
    t.box((2.1, .65, .1), (0, 2.45, -7.27), 0x9FE8FF)
    t.box((2.46, .6, .9), (0, 2.45, -6.5), 0x9FE8FF)
    t.box((2.55, .3, .3), (0, .75, -7.6), CREAM, bevel=.04)
    t.box((1.6, .5, .1), (0, 1.35, -7.56), DARK)
    t.cyl(.11, 2.6, (1.0, 2.2, -5.45), STEEL, n=8)
    t.box((2.4, .16, .12), (0, .8, -.05), RED)
    for z in (-1.2, -2.5, -6.4):
        for x in (-1.08, 1.08):
            t.cyl(.55, .42, (x, .55, z), 0x2B2F38, (0, 0, math.pi / 2), 11, bevel=.04)
            t.cyl(.26, .46, (x, .55, z), YELLOW, (0, 0, math.pi / 2), 7)
    t.build(m, ao=0.5, ao_dist=.7, smooth=34)
    b = Part("TruckBed")                              # Ursprung = Kipp-Gelenk hinten
    b.box((2.5, .14, 5), (0, .1, -2.5), DARK)
    for x in (-1.22, 1.22):
        b.box((.14, 1.3, 5), (x, .75, -2.5), ORANGE, bevel=.03)
        for i in range(5):
            b.box((.12, 1.2, .16), (x * 1.07, .72, -.5 - i), YELLOW)
    b.box((2.5, 1.5, .14), (0, .85, -4.95), ORANGE, bevel=.03)
    r2 = random.Random(8)
    for i in range(16):
        junk(b, r2, at(r2.uniform(-.75, .75), r2.uniform(.6, 1.25), -.7 - i * .25) @ rot(r2.uniform(-1, 1), r2.uniform(0, 6), r2.uniform(-1, 1)), r2.uniform(.5, .75))
    b.build(m, ao=0.5, ao_dist=.7, smooth=0)
    export("yard", flat=("YardStatic", "YardSky", "YardCraneJib", "TruckBed"))


CRANES = ((-23, -52), (25, -56))
WIN = (4.35, 10.65, 3.2, 7.0)       # Fenster-Öffnung |x0|, |x1|, y0, y1 (gleich in main.js)


# ---------------------------------------------------------------- 3. Halle
def leaf_box(p, rng, x, y, z, w):
    p.box((w, .28, .34), (x, y, z), ORANGE, bevel=.03)
    for i in range(int(w * 5)):
        p.ball(rng.uniform(.14, .24), (x + rng.uniform(-w / 2, w / 2), y + rng.uniform(.14, .34), z + rng.uniform(-.1, .14)),
               rng.choice([GREEN, 0x4CC46E, 0x8BD450]), sub=1)
    for i in range(int(w * 1.6)):                      # Ranken nach unten
        vx, L = x + rng.uniform(-w / 2, w / 2), rng.randint(2, 5)
        for k in range(L):
            p.ball(.10 - k * .012, (vx + math.sin(k * 1.7) * .05, y - .05 - k * .17, z + .2), rng.choice([GREEN, 0x4CC46E]), (1, 1.2, .6), 1)


FANS = ((11.9, 5.3, -10.6, -math.pi / 2), (11.9, 5.3, 10.8, -math.pi / 2), (-11.9, 5.3, 12.0, math.pi / 2), (0, 8.55, 14.9, math.pi))


def build_hall():
    reset()
    rng = random.Random(4)
    m = vc_mat("HallPaint", 0.5, 0.12)
    p, g = Part("HallDress"), Part("HallGlow")
    x0, x1, y0, y1 = WIN
    for s in (-1, 1):
        cx, w, h, cy = s * (x0 + x1) / 2, x1 - x0, y1 - y0, (y0 + y1) / 2
        for y in (y0, y1):
            p.box((w + .7, .34, .95), (cx, y, -15.2), NAVY, bevel=.05)
        for x in (x0, x1):
            p.box((.34, h, .9), (s * x, cy, -15.2), NAVY, bevel=.05)
        for i in (1, 2):
            p.box((.14, h, .2), (s * (x0 + w * i / 3), cy, -15.3), CREAM)
        p.box((w, .14, .2), (cx, y0 + h * .6, -15.3), CREAM)
        for i in range(8):
            p.cyl(.05, .06, (cx - w / 2 + w * i / 7, y0, -14.7), STEEL, (math.pi / 2, 0, 0), 6)
        leaf_box(p, rng, cx - s * 1.6, y0 + .3, -14.55, 1.9)
        leaf_box(p, rng, cx + s * 2.0, y0 + .3, -14.55, 1.2)
        # Tor-Portal: dicker Rahmen mit gelber Leuchtleiste und Warnstreifen
        p.box((.95, 4.7, .6), (s * 3.5, 2.35, -14.75), FRAME, bevel=.1)
        p.box((1.2, .5, .85), (s * 3.55, .25, -14.68), DARK, bevel=.06)
        for i in range(7):                             # schräge Warnstreifen unten
            p.box((.6, .15, .04), (s * 3.5, .78 + i * .24, -14.43), YELLOW if i % 2 == 0 else DARK, (0, 0, s * .5))
        p.box((1.75, .95, .6), (s * 2.95, 4.98, -14.75), FRAME, (0, 0, s * -.72), bevel=.1)
        g.box((.16, 2.05, .07), (s * 3.62, 3.62, -14.42), GLOW)
        g.box((1.2, .16, .07), (s * 3.22, 4.99, -14.42), GLOW, (0, 0, s * -.76))
        for y in (.95, 2.2):
            p.cyl(.09, .06, (s * 3.83, y, -14.43), STEEL, (math.pi / 2, 0, 0), 6)
    p.box((5.6, .95, .6), (0, 5.12, -14.75), FRAME, bevel=.1)
    g.box((5.7, .16, .07), (0, 5.4, -14.42), GLOW)
    # Decken-Schiene (Rundkurs) mit Haltern
    X, Z, Y, R = 10.75, 13.95, 7.55, 1.2
    for x in (-X, X):
        p.box((.14, .2, 2 * (Z - R)), (x, Y, 0), YELLOW)
        for i in range(7):
            p.box((.1, .85, .1), (x, Y + .5, -11.4 + i * 3.8), DARK)
    for z in (-Z, Z):
        p.box((2 * (X - R), .2, .14), (0, Y, z), YELLOW)
        for i in range(6):
            p.box((.1, 2.3, .1), (-8 + i * 3.2, Y + 1.25, z), DARK)
    for sx in (-1, 1):
        for sz in (-1, 1):
            for k in range(3):
                a = (k + .5) * math.pi / 6
                p.box((.14, .2, R * .54), (sx * (X - R + math.sin(a) * R), Y, sz * (Z - R + math.cos(a) * R)), YELLOW, (0, sx * sz * (math.pi / 2 - a) * -1 + math.pi / 2, 0))
    # Lüfter-Gehäuse
    for fx, fy, fz, ry in FANS:
        p.m = at(fx, fy, fz) @ rot(0, ry, 0)
        p.box((2.5, 2.5, .16), (0, 0, -.02), DARK, bevel=.05)
        p.cyl(1.05, .04, (0, 0, .08), 0x11151B, (math.pi / 2, 0, 0), 16)
        p.ring(1.1, .13, (0, 0, .2), BLUE, (math.pi / 2, 0, 0), 16, 5)
        for a in (.785, 2.356):
            p.box((2.3, .06, .05), (0, 0, .42), STEEL, (0, 0, a))
        p.cyl(.16, .1, (0, 0, .44), ORANGE, (math.pi / 2, 0, 0), 8)
        for bx in (-1.08, 1.08):
            for by in (-1.08, 1.08):
                p.cyl(.07, .1, (bx, by, .1), STEEL, (math.pi / 2, 0, 0), 6)
        p.m = Matrix.Identity(4)
    p.build(m, ao=0.5, ao_dist=.6, smooth=34)
    g.build(vc_mat("HallGlowMat", glow=True), ao=0, smooth=0)

    f = Part("FanRotor")
    for i in range(5):
        a = 2 * math.pi * i / 5
        f.m = rot(0, 0, a)
        f.box((.42, .82, .05), (0, .52, 0), CREAM if i else ORANGE, (0, .45, 0), bevel=.015)
    f.m = Matrix.Identity(4)
    f.cyl(.2, .2, (0, 0, 0), DARK, (math.pi / 2, 0, 0), 9)
    f.build(m, ao=.3, ao_dist=.3, smooth=34)

    for name, kinds in (("CarrierA", ["washer"]), ("CarrierB", ["tire", "gear"])):
        c = Part(name)                                 # Ursprung = Schiene
        for z in (-.16, .16):
            c.cyl(.1, .08, (.1, .1, z), STEEL, (0, 0, math.pi / 2), 8)
            c.cyl(.1, .08, (-.1, .1, z), STEEL, (0, 0, math.pi / 2), 8)
        c.box((.3, .12, .5), (0, -.16, 0), DARK)
        c.cyl(.03, .5, (0, -.42, 0), STEEL, n=6)
        c.box((.34, .16, .34), (0, -.66, 0), RED, bevel=.03)
        r3 = random.Random(12)                  # Startwert so gewählt, dass die Waschmaschine türkis ist
        if name == "CarrierA":
            junk(c, r3, at(0, -1.13, 0) @ rot(0, -math.pi / 2, .05), .8, kinds)
        else:
            junk(c, r3, at(-.02, -1.1, 0) @ rot(0, 0, math.pi / 2), 1.05, ["tire"])
            c.gear(.36, .14, (.24, -1.02, 0), YELLOW, (0, 0, math.pi / 2), 7)
        c.build(m, ao=.4, ao_dist=.3, smooth=34)
    export("hall_dress", flat=("HallGlow",))


def build_heap():
    reset()
    p = Part("ScrapHeap")
    hill(p, random.Random(21), 0, 0, 2.0, 1.75, 62, .56, seg=11, rings=4, color=0x4A3B3A, sink=.04)
    p.build(vc_mat("HeapPaint", .55, .15), ao=.6, ao_dist=.5, smooth=0, floor=True, jitter=.06)
    export("scrap_heap", flat=("ScrapHeap",))


if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["worker", "yard", "hall", "heap"]
    for w in want:
        {"worker": build_worker, "yard": build_yard, "hall": build_hall, "heap": build_heap}[w]()
    print("[DONE] Lebendige Halle fertig.")
