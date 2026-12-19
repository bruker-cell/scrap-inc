"""
Headless Blender 4.0.2 Script: Generiert das Low-Poly Schrott-Pack für SCHROTTWERK
im Stil von Can 'Em All / Lost Bitcoin / One Man's Trash:
  - Exakt 4 benannte Root-Objekte, jeweils 1 einzelnes gemergtes Mesh mit 1 Material
    (direkt nutzbar für THREE.InstancedMesh in main.js!):
      1. ScrapCan     (zerdrückte bunte Getränkedose, ~0.28m hoch, <= 350 Tris)
      2. ScrapMotor   (gerippter blauer/kupferner E-Motor, ~0.36m breit, <= 450 Tris)
      3. ScrapBoard   (grüne Retro-Platine mit goldenen Pins/Chips, ~0.38m breit, <= 400 Tris)
      4. ScrapBitcoin (goldene "B"-Festplatte / Krypto-Block mit leuchtender Gravur, ~0.32m breit, <= 400 Tris)
  - Alle 4 Meshes auf Ursprung (0, 0, 0) zentriert, saubere Scale (1, 1, 1)
  - Echtes gebackenes Vertex-Color-AO (BVHTree) + konvexe Edge-Wear-Kanten + Teilefarben in COLOR_0
  - Kompakte Dateigröße (< 120 KB)

Aufruf:
  blender --background --python tools/blender/build_scrap_pack.py
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Grund-Helfer
# ---------------------------------------------------------------------------

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b))


def set_auto_smooth(obj, angle_deg=38.0, smooth=True):
    if obj.type != "MESH" or not obj.data:
        return
    me = obj.data
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth and hasattr(me, "use_auto_smooth"):
        me.use_auto_smooth = True
        me.auto_smooth_angle = math.radians(angle_deg)


def apply_bevel(obj, width=0.012, segments=1, angle_deg=32.0):
    if width <= 0 or segments <= 0:
        return
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.harden_normals = False
    mod.use_clamp_overlap = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tag_part_color(obj, hex_color):
    """Speichert die Ziel-Basisfarbe (linear RGB) auf dem Teil-Objekt vor dem Join/AO-Bake."""
    r, g, b = hex_to_linear(hex_color)
    obj["vc_r"] = float(r)
    obj["vc_g"] = float(g)
    obj["vc_b"] = float(b)


def add_box(name, size, loc, hex_color, bevel=0.0, rot=(0, 0, 0), bevel_segs=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    tag_part_color(obj, hex_color)
    set_auto_smooth(obj, angle_deg=36.0, smooth=True)
    return obj


def add_cyl(name, radius, depth, loc, hex_color, verts=10, rot=(0, 0, 0), bevel=0.0, bevel_segs=1, cap_ends=True):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts,
        radius=radius,
        depth=depth,
        end_fill_type="NGON" if cap_ends else "NOTHING",
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    tag_part_color(obj, hex_color)
    set_auto_smooth(obj, angle_deg=42.0, smooth=True)
    return obj


def add_cone(name, r1, r2, depth, loc, hex_color, verts=10, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts,
        radius1=r1,
        radius2=r2,
        depth=depth,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=1)
    tag_part_color(obj, hex_color)
    set_auto_smooth(obj, angle_deg=42.0, smooth=True)
    return obj


def set_flat_uv(obj, u=0.02, v=0.02):
    me = obj.data
    if "UVMap" not in me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers["UVMap"].data
    for li in range(len(uv_layer)):
        uv_layer[li].uv = (u, v)


def set_planar_xy_uv(obj, flip_u=False):
    me = obj.data
    if "UVMap" not in me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers["UVMap"].data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    dx = max(1e-5, x1 - x0)
    dy = max(1e-5, y1 - y0)
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            u = (co.x - x0) / dx
            v = (co.y - y0) / dy
            if flip_u:
                u = 1.0 - u
            uv_layer[li].uv = (u, v)


# ---------------------------------------------------------------------------
# Prozedurale Mini-Textur für die leuchtende Bitcoin-"₿"-Gravur (128x128)
# ---------------------------------------------------------------------------

def _make_image_from_rgba(name, rgba_u8, colorspace="sRGB"):
    h, w, _ = rgba_u8.shape
    tmp_path = os.path.join("/tmp", f"scrap_pack_{name}.png")
    img_tmp = bpy.data.images.new(name=name + "_tmp", width=w, height=h, alpha=True)
    flipped = np.flipud(rgba_u8).astype(np.float32) / 255.0
    img_tmp.pixels.foreach_set(flipped.ravel())
    img_tmp.update()
    img_tmp.filepath_raw = tmp_path
    img_tmp.file_format = "PNG"
    img_tmp.save()
    bpy.data.images.remove(img_tmp)

    img = bpy.data.images.load(tmp_path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = colorspace
    img.pack()
    try:
        os.remove(tmp_path)
    except OSError:
        pass
    return img


def make_bitcoin_emissive_texture(name="TexBitcoinEmissive", w=128, h=128):
    """Knackige, leuchtende '₿'-Gravur + Krypto-Rahmen auf schwarzem Grund (nur Emissive)."""
    if name in bpy.data.images:
        return bpy.data.images[name]

    mask = np.zeros((h, w), dtype=np.float32)

    def rect(x0, y0, x1, y1, val=1.0):
        ix0 = max(0, int(round(x0 * w)))
        ix1 = min(w, int(round(x1 * w)))
        iy0 = max(0, int(round(y0 * h)))
        iy1 = min(h, int(round(y1 * h)))
        mask[iy0:iy1, ix0:ix1] = np.maximum(mask[iy0:iy1, ix0:ix1], val)

    def ring_arc(cx, cy, r_in, r_out, right_only=True, val=1.0):
        yy, xx = np.mgrid[0:h, 0:w]
        ux = xx / float(w)
        uy = yy / float(h)
        d = np.sqrt((ux - cx) ** 2 + (uy - cy) ** 2)
        m = (d >= r_in) & (d <= r_out)
        if right_only:
            m &= (ux >= cx - 0.01)
        mask[m] = np.maximum(mask[m], val)

    # Äußerer Tech-Rahmen (lässt (0.02, 0.02) komplett schwarz für alle Nicht-Display-Flächen!)
    border_val = 0.65
    rect(0.08, 0.08, 0.92, 0.115, border_val)
    rect(0.08, 0.885, 0.92, 0.92, border_val)
    rect(0.08, 0.08, 0.115, 0.92, border_val)
    rect(0.885, 0.08, 0.92, 0.92, border_val)

    # Kleine Circuit-Ecken / LED-Akzente
    for cx, cy in ((0.16, 0.16), (0.84, 0.16), (0.16, 0.84), (0.84, 0.84)):
        rect(cx - 0.025, cy - 0.025, cx + 0.025, cy + 0.025, 0.9)

    # Seitliche Leiterbahnen zum ₿-Symbol
    rect(0.115, 0.485, 0.25, 0.515, 0.55)
    rect(0.75, 0.485, 0.885, 0.515, 0.55)

    # Leuchtendes ₿-Symbol (zentriert, fett und sofort lesbar!)
    # Zwei vertikale Bitcoin-Striche oben & unten
    rect(0.415, 0.17, 0.47, 0.83, 1.0)
    rect(0.535, 0.17, 0.59, 0.83, 1.0)

    # Hauptstamm links + Serifen
    rect(0.34, 0.25, 0.43, 0.75, 1.0)
    rect(0.30, 0.25, 0.43, 0.31, 1.0)
    rect(0.30, 0.69, 0.43, 0.75, 1.0)

    # Horizontale Balken des B (oben, mitte, unten)
    rect(0.36, 0.25, 0.58, 0.325, 1.0)
    rect(0.36, 0.465, 0.59, 0.535, 1.0)
    rect(0.36, 0.675, 0.60, 0.75, 1.0)

    # Oberer & unterer runder Bauch des B
    ring_arc(0.57, 0.39, 0.065, 0.14, right_only=True, val=1.0)
    ring_arc(0.58, 0.61, 0.070, 0.145, right_only=True, val=1.0)

    # Leichter Glow-Halo (3x3 Box-Filter) um das Symbol
    pad = np.pad(mask, 2, mode="edge")
    glow = (
        pad[0:-4, 2:-2] + pad[4:, 2:-2] + pad[2:-2, 0:-4] + pad[2:-2, 4:]
        + pad[1:-3, 1:-3] + pad[1:-3, 3:-1] + pad[3:-1, 1:-3] + pad[3:-1, 3:-1]
    ) / 8.0
    combined = np.clip(np.maximum(mask, glow * 0.45), 0.0, 1.0)

    # Sicherstellen, dass die Ecke (0..5 px) garantiert 0 ist (für alle nicht leuchtenden Flächen)
    combined[0:6, 0:6] = 0.0

    # Warmes Krypto-Gold / Bernstein-Leuchten
    col = np.zeros((h, w, 3), dtype=np.float32)
    col[:, :, 0] = combined * 1.00
    col[:, :, 1] = combined * 0.76 + (mask ** 2) * 0.14
    col[:, :, 2] = (mask ** 2) * 0.26

    rgba = np.ones((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba, colorspace="sRGB")


# ---------------------------------------------------------------------------
# Material-Factory (1 Material pro Scrap-Typ -> 1 glTF-Primitive -> InstancedMesh!)
# ---------------------------------------------------------------------------

def make_vc_material(name, roughness=0.38, metallic=0.35, emission_image=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")

    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    vc.location = (-360, 180)
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if emission_image is not None and emission_strength > 0.0:
        etex = nt.nodes.new("ShaderNodeTexImage")
        etex.image = emission_image
        etex.location = (-360, -140)
        nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
        mat["has_tex"] = True
    else:
        mat["has_tex"] = False

    return mat


# ---------------------------------------------------------------------------
# Vertex-Color-AO + Edge-Wear pro Schrott-Gruppe backen & zu 1 Mesh mergen
# ---------------------------------------------------------------------------

def _fibonacci_hemisphere_dirs(n=14):
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden * i
        dirs.append(Vector((r * math.cos(theta), r * math.sin(theta), z)))
    return dirs


_AO_DIRS = _fibonacci_hemisphere_dirs(14)


def bake_vc_and_merge(parts, final_name, mat, ao_dist=0.14, ao_strength=0.46, wear_strength=0.16, keep_uv=False):
    """
    1. Bäckt BVHTree-Kontakt-AO + Edge-Wear + Teilefarbe in Color-Attribute 'Col' (POINT-Domain)
    2. Fügt alle Teile zu exakt 1 Mesh mit 1 Material zusammen
    3. Zentriert die Bounding-Box exakt auf (0, 0, 0) bei Scale (1, 1, 1) und Rotation (0, 0, 0)
    """
    bpy.context.view_layer.update()

    # BVH über alle Teile dieses Schrott-Objekts aufbauen
    all_verts = []
    all_polys = []
    z_min_obj = 1e9
    z_max_obj = -1e9

    for obj in parts:
        mw = obj.matrix_world
        v_off = len(all_verts)
        for v in obj.data.vertices:
            wv = mw @ v.co
            all_verts.append(wv)
            if wv.z < z_min_obj:
                z_min_obj = wv.z
            if wv.z > z_max_obj:
                z_max_obj = wv.z
        for p in obj.data.polygons:
            all_polys.append(tuple(v_off + vi for vi in p.vertices))

    bvh = BVHTree.FromPolygons(all_verts, all_polys, all_triangles=False)
    height = max(0.05, z_max_obj - z_min_obj)
    eps = max(0.0012, ao_dist * 0.012)

    for obj in parts:
        me = obj.data
        mw = obj.matrix_world
        n_mat = mw.to_3x3().inverted().transposed()
        base_r = obj.get("vc_r", 0.8)
        base_g = obj.get("vc_g", 0.8)
        base_b = obj.get("vc_b", 0.8)

        # Edge-Convexity via bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        vert_wear = [0.0] * len(bm.verts)
        vert_crease = [0.0] * len(bm.verts)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                f0, f1 = e.link_faces[0], e.link_faces[1]
                ang = f0.normal.angle(f1.normal, 0.0)
                if ang > math.radians(16.0):
                    c0 = f0.calc_center_median()
                    c1 = f1.calc_center_median()
                    convex = (c1 - c0).dot(f0.normal) < 0.0
                    amt = min(1.0, (ang - math.radians(12.0)) / math.radians(65.0))
                    if convex:
                        for v in e.verts:
                            if amt > vert_wear[v.index]:
                                vert_wear[v.index] = amt
                    else:
                        for v in e.verts:
                            if amt > vert_crease[v.index]:
                                vert_crease[v.index] = amt
        bm.free()

        if "Col" in me.color_attributes:
            me.color_attributes.remove(me.color_attributes["Col"])
        col_attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
        me.color_attributes.active_color = col_attr
        me.color_attributes.render_color_index = 0

        acc_r = [0.0] * len(me.vertices)
        acc_g = [0.0] * len(me.vertices)
        acc_b = [0.0] * len(me.vertices)
        acc_n = [0] * len(me.vertices)

        for poly in me.polygons:
            pn = (n_mat @ poly.normal).normalized()
            up_ref = Vector((0, 0, 1)) if abs(pn.z) < 0.92 else Vector((1, 0, 0))
            tangent = pn.cross(up_ref).normalized()
            bitangent = pn.cross(tangent).normalized()

            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                wv = mw @ me.vertices[vi].co
                wc = mw @ poly.center
                sample_p = wv.lerp(wc, 0.20) + pn * eps

                occ = 0.0
                for d in _AO_DIRS:
                    rd = (tangent * d.x + bitangent * d.y + pn * d.z).normalized()
                    hit_loc, _, _, hit_dist = bvh.ray_cast(sample_p, rd, ao_dist)
                    if hit_loc is not None:
                        occ += (1.0 - (hit_dist / ao_dist)) ** 1.3
                ao = 1.0 - (occ / len(_AO_DIRS)) * ao_strength

                h_norm = (wv.z - z_min_obj) / height
                ground_grad = 0.88 + 0.14 * min(1.0, max(0.0, h_norm * 1.35))
                up_lift = 1.0 + 0.05 * max(0.0, pn.z)
                wear = vert_wear[vi] * wear_strength
                crease = vert_crease[vi] * 0.10

                shade = max(0.36, min(1.08, ao * ground_grad * up_lift - crease))
                # Subtile helle Kantenabnutzung (leicht aufgehellt Richtung Warmweiß)
                r = min(1.0, base_r * shade + wear * (0.35 + 0.40 * base_r))
                g = min(1.0, base_g * shade + wear * (0.33 + 0.40 * base_g))
                b = min(1.0, base_b * shade + wear * (0.36 + 0.40 * base_b))
                acc_r[vi] += r
                acc_g[vi] += g
                acc_b[vi] += b
                acc_n[vi] += 1

        for vi in range(len(me.vertices)):
            c = acc_n[vi]
            if c > 0:
                col_attr.data[vi].color = (acc_r[vi] / c, acc_g[vi] / c, acc_b[vi] / c, 1.0)
            else:
                col_attr.data[vi].color = (base_r, base_g, base_b, 1.0)

        # Einheitliches Material zuweisen
        me.materials.clear()
        me.materials.append(mat)
        if keep_uv and "UVMap" not in me.uv_layers:
            set_flat_uv(obj, 0.02, 0.02)

    # Alle Teile zu 1 Mesh zusammenfügen
    bpy.ops.object.select_all(action="DESELECT")
    target = parts[0]
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = target
    if len(parts) > 1:
        bpy.ops.object.join()

    target.name = final_name
    target.data.name = final_name + "Mesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Exakt auf (0, 0, 0) anhand der Bounding-Box zentrieren
    verts = target.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    for v in verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= cz
    target.data.update()

    target.location = (0.0, 0.0, 0.0)
    target.rotation_euler = (0.0, 0.0, 0.0)
    target.scale = (1.0, 1.0, 1.0)

    if not keep_uv:
        while len(target.data.uv_layers) > 0:
            target.data.uv_layers.remove(target.data.uv_layers[0])

    set_auto_smooth(target, angle_deg=38.0, smooth=True)
    return target


# ---------------------------------------------------------------------------
# 1. ScrapCan: Zerdrückte bunte Getränkedose (~0.28m hoch, <= 350 Tris)
# ---------------------------------------------------------------------------

def build_scrap_can(mat):
    parts = []
    segs = 10

    def make_can_section(name, z0, z1, r0_scale, r1_scale, dent0, dent1, lean0, lean1, hex_color, cap_bot=False, cap_top=False):
        me = bpy.data.meshes.new(name)
        bm = bmesh.new()
        base_r = 0.074
        ring0, ring1 = [], []
        for i in range(segs):
            a = i * (2.0 * math.pi / segs)
            ca, sa = math.cos(a), math.sin(a)
            # Einseitige Eindellung bei +Y (sa > 0) + leichte Ausbeulung in X
            d_fac = max(0.0, sa) ** 1.35
            bulge = 1.0 + 0.14 * (abs(ca) ** 1.6)
            rx0 = base_r * r0_scale * (1.0 + (bulge - 1.0) * dent0)
            ry0 = base_r * r0_scale * (1.0 - 0.52 * dent0 * d_fac)
            rx1 = base_r * r1_scale * (1.0 + (bulge - 1.0) * dent1)
            ry1 = base_r * r1_scale * (1.0 - 0.52 * dent1 * d_fac)
            ring0.append(bm.verts.new((rx0 * ca + lean0, ry0 * sa - dent0 * 0.012, z0)))
            ring1.append(bm.verts.new((rx1 * ca + lean1, ry1 * sa - dent1 * 0.012, z1)))
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
        if cap_bot:
            bm.faces.new(list(reversed(ring0)))
        if cap_top:
            bm.faces.new(ring1)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        tag_part_color(obj, hex_color)
        set_auto_smooth(obj, angle_deg=44.0, smooth=True)
        return obj

    # Unterer roter/oranger Dosenkörper -> zerdrückte Mitte (cremegelber Streifen) -> oberer oranger Körper
    parts.append(make_can_section("CanBot", -0.114, -0.044, 0.94, 0.92, 0.0, 0.85, -0.004, 0.004, "#f04e18", cap_bot=False))
    parts.append(make_can_section("CanStripe", -0.044, 0.040, 0.92, 0.93, 0.85, 0.72, 0.004, 0.011, "#ffd147"))
    parts.append(make_can_section("CanTop", 0.040, 0.110, 0.93, 0.94, 0.72, 0.0, 0.011, 0.015, "#f04e18", cap_top=False))

    # Unterer silberner Bördelrand (sauber bündig ohne Überlappung)
    parts.append(add_cone("CanBotRim", 0.060, 0.0695, 0.020, (-0.004, 0.0, -0.124), "#cfd6df", verts=segs))

    # Oberer silberner Deckelrand (sauber aufgesetzt ohne Z-Fighting)
    top_rot = (math.radians(3.0), math.radians(-4.0), 0.0)
    parts.append(add_cone("CanTopNeck", 0.0695, 0.062, 0.018, (0.015, 0.0, 0.119), "#d6dde6", verts=segs, rot=top_rot))
    parts.append(add_cyl("CanTopRim", 0.064, 0.010, (0.016, 0.0, 0.129), "#e3e9f0", verts=segs, rot=top_rot))

    # Dunkle Trinköffnung + hochgebogene Alu-Lasche (Pull-Tab)
    parts.append(add_cyl("CanHole", 0.018, 0.006, (0.026, 0.020, 0.133), "#232a32", verts=6, rot=top_rot))
    parts.append(add_box("CanPullTab", (0.026, 0.046, 0.007), (0.005, -0.012, 0.138), "#e8eef5", bevel=0.002, rot=(math.radians(-18.0), math.radians(-4.0), math.radians(14.0))))

    return bake_vc_and_merge(parts, "ScrapCan", mat, ao_dist=0.12, ao_strength=0.45, wear_strength=0.16, keep_uv=False)


# ---------------------------------------------------------------------------
# 2. ScrapMotor: Gerippter blauer/kupferner E-Motor (~0.36m breit, <= 450 Tris)
# ---------------------------------------------------------------------------

def build_scrap_motor(mat):
    parts = []
    rot_x = (0.0, math.radians(90.0), 0.0)

    # Haupt-Motorgehäuse (Blau, horizontal entlang X)
    parts.append(add_cyl("MotorBody", 0.082, 0.195, (-0.012, 0.0, 0.0), "#1f6ed4", verts=10, rot=rot_x))

    # 4 kräftige Kühlrippen (8-eckig für knackigen Low-Poly-Look & Budget <= 450 Tris)
    for i, fx in enumerate((-0.076, -0.032, 0.012, 0.056)):
        parts.append(add_cyl(f"MotorFin_{i}", 0.105, 0.018, (fx, 0.0, 0.0), "#2e84f0", verts=8, rot=rot_x))

    # Hinteres Lagerschild + freiliegende Kupferwicklung (sofort als E-Motor erkennbar!)
    parts.append(add_cyl("MotorRearCollar", 0.088, 0.024, (-0.118, 0.0, 0.0), "#394452", verts=8, rot=rot_x))
    parts.append(add_cyl("MotorCopperCore", 0.072, 0.038, (-0.144, 0.0, 0.0), "#d97028", verts=8, rot=rot_x))
    parts.append(add_cyl("MotorRearCap", 0.044, 0.018, (-0.168, 0.0, 0.0), "#c45b18", verts=8, rot=rot_x))

    # Vorderes abgeschrägtes Lagerschild + Kupfer-Lagerbuchse + Stahl-Antriebswelle
    parts.append(add_cone("MotorFrontBell", 0.084, 0.052, 0.036, (0.103, 0.0, 0.0), "#343f4d", verts=8, rot=rot_x))
    parts.append(add_cyl("MotorCopperRing", 0.034, 0.016, (0.128, 0.0, 0.0), "#e07b32", verts=8, rot=rot_x))
    parts.append(add_cyl("MotorShaft", 0.020, 0.054, (0.157, 0.0, 0.0), "#c6cfd9", verts=8, rot=rot_x))

    # Oberer Klemmenkasten (gefast) + oranger Deckel
    parts.append(add_box("MotorTerminalBox", (0.088, 0.076, 0.046), (-0.010, 0.0, 0.108), "#2c3644", bevel=0.008))
    parts.append(add_box("MotorTerminalLid", (0.094, 0.082, 0.012), (-0.010, 0.0, 0.133), "#f08524"))

    # Zwei robuste Montage-Füße unten
    parts.append(add_box("MotorFootL", (0.155, 0.034, 0.022), (-0.012, -0.078, -0.095), "#2c3644"))
    parts.append(add_box("MotorFootR", (0.155, 0.034, 0.022), (-0.012, 0.078, -0.095), "#2c3644"))

    return bake_vc_and_merge(parts, "ScrapMotor", mat, ao_dist=0.14, ao_strength=0.48, wear_strength=0.16, keep_uv=False)


# ---------------------------------------------------------------------------
# 3. ScrapBoard: Grüne Retro-Platine mit goldenen Pins/Chips (~0.38m breit, <= 400 Tris)
# ---------------------------------------------------------------------------

def build_scrap_board(mat):
    parts = []

    # Haupt-Platine (Retro-Grün, gefast, 0.38m breit)
    parts.append(add_box("PcbSlab", (0.380, 0.245, 0.018), (0.0, 0.0, 0.0), "#1b8f44", bevel=0.006))

    # Goldener Edge-Connector-Sockel + 6 kräftige Gold-Pins an der Vorderkante (-Y)
    parts.append(add_box("PcbEdgeTab", (0.180, 0.026, 0.016), (-0.030, -0.128, 0.0), "#146e33"))
    for i in range(6):
        px = -0.100 + i * 0.028
        parts.append(add_box(f"PcbGoldPin_{i}", (0.015, 0.030, 0.020), (px, -0.129, 0.001), "#f5c130"))

    # Großer Retro-CPU-Chip (links-mitte) mit goldenen Pin-Leisten + Gold-Markierung
    parts.append(add_box("PcbCpu", (0.096, 0.096, 0.024), (-0.072, 0.018, 0.020), "#252b34", bevel=0.005))
    parts.append(add_box("PcbCpuPinsL", (0.014, 0.082, 0.010), (-0.124, 0.018, 0.013), "#f2be2e"))
    parts.append(add_box("PcbCpuPinsR", (0.014, 0.082, 0.010), (-0.020, 0.018, 0.013), "#f2be2e"))
    parts.append(add_box("PcbCpuMark", (0.018, 0.018, 0.005), (-0.102, 0.048, 0.033), "#f5c130"))

    # Zweiter kleinerer IC-Chip (mitte-rechts)
    parts.append(add_box("PcbIc2", (0.084, 0.046, 0.018), (0.072, -0.038, 0.017), "#252b34"))
    parts.append(add_box("PcbIc2PinsF", (0.074, 0.012, 0.009), (0.072, -0.064, 0.012), "#f2be2e"))
    parts.append(add_box("PcbIc2PinsB", (0.074, 0.012, 0.009), (0.072, -0.012, 0.012), "#f2be2e"))

    # 2 chunky Retro-Elkos (Kondensatoren: dunkelblau + silberne Kappe)
    parts.append(add_cyl("PcbCap1Body", 0.024, 0.048, (0.068, 0.062, 0.032), "#1e5fb8", verts=8))
    parts.append(add_cyl("PcbCap1Top", 0.022, 0.008, (0.068, 0.062, 0.058), "#dce3ec", verts=8))
    parts.append(add_cyl("PcbCap2Body", 0.019, 0.038, (0.132, 0.056, 0.027), "#1e5fb8", verts=8))
    parts.append(add_cyl("PcbCap2Top", 0.017, 0.007, (0.132, 0.056, 0.048), "#dce3ec", verts=8))

    # Oranger Relais-/Widerstandsblock + goldene Leiterbahnen
    parts.append(add_box("PcbRelay", (0.048, 0.056, 0.028), (0.145, -0.042, 0.022), "#ef6c1e"))
    parts.append(add_box("PcbTrace1", (0.155, 0.011, 0.004), (0.045, 0.015, 0.010), "#f2be2e"))
    parts.append(add_box("PcbTrace2", (0.011, 0.095, 0.004), (0.015, -0.032, 0.010), "#f2be2e"))

    return bake_vc_and_merge(parts, "ScrapBoard", mat, ao_dist=0.12, ao_strength=0.45, wear_strength=0.14, keep_uv=False)


# ---------------------------------------------------------------------------
# 4. ScrapBitcoin: Goldene "₿"-Festplatte / Krypto-Block (~0.32m breit, <= 400 Tris)
# ---------------------------------------------------------------------------

def build_scrap_bitcoin(mat):
    parts = []

    # Haupt-Goldblock / Krypto-Festplatten-Gehäuse (0.32m breit, kräftig gefast)
    chassis = add_box("BtcChassis", (0.320, 0.240, 0.086), (0.0, 0.0, 0.0), "#f2b21c", bevel=0.016)
    set_flat_uv(chassis, 0.02, 0.02)
    parts.append(chassis)

    # Dunkel-bronzener Einlass-Rahmen oben & unten für hohen Kontrast zur leuchtenden Gravur
    frame_top = add_box("BtcFrameTop", (0.242, 0.172, 0.010), (0.0, 0.0, 0.043), "#4a3312")
    set_flat_uv(frame_top, 0.02, 0.02)
    parts.append(frame_top)

    frame_bot = add_box("BtcFrameBot", (0.242, 0.172, 0.010), (0.0, 0.0, -0.043), "#4a3312")
    set_flat_uv(frame_bot, 0.02, 0.02)
    parts.append(frame_bot)

    # Leuchtende "₿"-Gravur-Platte oben & unten (einzige Flächen mit [0..1] UV auf TexBitcoinEmissive!)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, 0.049))
    plate_top = bpy.context.active_object
    plate_top.name = "BtcPlateTop"
    plate_top.scale = (0.220, 0.154, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tag_part_color(plate_top, "#d99212")
    set_planar_xy_uv(plate_top, flip_u=False)
    set_auto_smooth(plate_top, smooth=False)
    parts.append(plate_top)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, -0.049), rotation=(math.radians(180.0), 0.0, 0.0))
    plate_bot = bpy.context.active_object
    plate_bot.name = "BtcPlateBot"
    plate_bot.scale = (0.220, 0.154, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tag_part_color(plate_bot, "#d99212")
    set_planar_xy_uv(plate_bot, flip_u=False)
    set_auto_smooth(plate_bot, smooth=False)
    parts.append(plate_bot)

    # 4 Sechskant-Eckschrauben auf der Oberseite (Hard-Drive-Look)
    for sx in (-0.132, 0.132):
        for sy in (-0.094, 0.094):
            bolt = add_cyl(f"BtcBolt_{sx}_{sy}", 0.013, 0.010, (sx, sy, 0.046), "#6b4d1d", verts=6)
            set_flat_uv(bolt, 0.02, 0.02)
            parts.append(bolt)

    # Seitliche Kühlrippen (links & rechts, je 3 Rippen)
    for side, sx in (("L", -0.156), ("R", 0.156)):
        for i, sy in enumerate((-0.056, 0.0, 0.056)):
            rib = add_box(f"BtcRib_{side}_{i}", (0.010, 0.028, 0.052), (sx, sy, 0.0), "#593e15")
            set_flat_uv(rib, 0.02, 0.02)
            parts.append(rib)

    # Vorderer Daten-Anschluss-Port (-Y) mit vergoldeter Kontaktleiste
    port = add_box("BtcPortHousing", (0.115, 0.014, 0.032), (0.0, -0.120, -0.004), "#2b251c")
    set_flat_uv(port, 0.02, 0.02)
    parts.append(port)
    pins = add_box("BtcPortPins", (0.092, 0.010, 0.012), (0.0, -0.124, -0.004), "#ffd447")
    set_flat_uv(pins, 0.02, 0.02)
    parts.append(pins)

    return bake_vc_and_merge(parts, "ScrapBitcoin", mat, ao_dist=0.14, ao_strength=0.44, wear_strength=0.15, keep_uv=True)


# ---------------------------------------------------------------------------
# Hauptlauf & Export
# ---------------------------------------------------------------------------

def main():
    clear_scene()

    img_btc_emissive = make_bitcoin_emissive_texture()

    mat_can = make_vc_material("MatScrapCan", roughness=0.34, metallic=0.45)
    mat_motor = make_vc_material("MatScrapMotor", roughness=0.38, metallic=0.52)
    mat_board = make_vc_material("MatScrapBoard", roughness=0.42, metallic=0.32)
    mat_bitcoin = make_vc_material(
        "MatScrapBitcoin",
        roughness=0.28,
        metallic=0.72,
        emission_image=img_btc_emissive,
        emission_strength=2.6,
    )

    objs = [
        build_scrap_can(mat_can),
        build_scrap_motor(mat_motor),
        build_scrap_board(mat_board),
        build_scrap_bitcoin(mat_bitcoin),
    ]

    # Qualitätsprüfung vor Export
    print("=== SCHROTTWERK scrap_pack Prüfung ===")
    total_tris = 0
    for obj in objs:
        obj.data.calc_loop_triangles()
        tris = len(obj.data.loop_triangles)
        total_tris += tris
        xs = [v.co.x for v in obj.data.vertices]
        ys = [v.co.y for v in obj.data.vertices]
        zs = [v.co.z for v in obj.data.vertices]
        dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
        mat_names = [m.name for m in obj.data.materials]
        print(
            f"  {obj.name:12s} | tris={tris:3d} | size=({dx:.3f}, {dy:.3f}, {dz:.3f})m "
            f"| center=({cx:.4f}, {cy:.4f}, {cz:.4f}) | mats={mat_names}"
        )

    blend_path = os.path.join(OUT_DIR, "scrap_pack.blend")
    glb_path = os.path.join(OUT_DIR, "scrap_pack.glb")

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    # Sicherstellen, dass keine .blend1 existiert
    blend1_path = blend_path + "1"
    if os.path.exists(blend1_path):
        os.remove(blend1_path)

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_colors=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )

    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"[OK] scrap_pack.glb: {size_kb:.1f} KB | {total_tris} tris gesamt | {len(objs)} Root-Meshes")


if __name__ == "__main__":
    main()
