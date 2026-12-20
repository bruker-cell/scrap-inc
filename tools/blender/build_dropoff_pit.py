"""
Headless Blender 4.0.2 Script: Generiert den achteckigen Abgabe-Schacht (`dropoff_pit.glb`)
für SCHROTTWERK im chunky Low-Poly-Stil (Orange/Grün/Blau + gelb-schwarze Warnstreifen)
passend zu `assets/concepts/concept_dropoff_pit.jpg`.

Exportiert:
  - assets/models/dropoff_pit.glb
  - assets/models/dropoff_pit.blend
  - assets/concepts/renders/after_dropoff_pit.png

Koordinaten-Konvention:
  - Blender (X, Y, Z up) -> glTF/Three.js (X, Z up, -Y)
  - Gruben-Zentrum: (0, 0, 0), Hallenboden-Niveau: Blender Z = 0 (Three.js Y = 0)
  - Öffnungs-Innenradius (Apothem / Inradius): exakt 1.85 m (Umkreisradius 2.0024 m)
  - Schacht-Tiefe: Z = 0 bis -1.75 m, geschlossener Boden

Pflicht-Nodes für Live-Animation in main.js:
  - PitRollerL, PitRollerR (Drehachse: Blender Y == Three.js Z, Pivot zentriert)
  - PitGlowRingL, PitGlowRingR (sattes Cyan wie VacCyanGlow)
  - PitGlowCore (warm orange/amber Glut-Kern tief zwischen den Walzen)
  - PitBeacons (Warnleuchten auf den 4 orangenen Eckblöcken)
  - PitDisplayScreen (ebene Display-Fläche der seitlichen Digital-Zähl-Säule, UV 0..1)

Aufruf:
  blender --background --python tools/blender/build_dropoff_pit.py
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "assets", "models")
RENDER_DIR = os.path.join(ROOT_DIR, "assets", "concepts", "renders")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)

# Exakte Maße der achteckigen Öffnung (flat-sided regular octagon, 22.5° gedreht)
PIT_INRADIUS = 1.85
PIT_CIRCUMRADIUS = PIT_INRADIUS / math.cos(math.pi / 8.0)  # ~2.002425 m
PIT_DEPTH = 1.75
PIT_BOT_INRADIUS = 1.60


# ---------------------------------------------------------------------------
# Grund-Helfer (analog build_hero_assets.py)
# ---------------------------------------------------------------------------

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0


def set_auto_smooth(obj, angle_deg=34.0, smooth=True):
    if obj.type != "MESH" or not obj.data:
        return
    me = obj.data
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth and hasattr(me, "use_auto_smooth"):
        me.use_auto_smooth = True
        me.auto_smooth_angle = math.radians(angle_deg)


def apply_bevel(obj, width=0.025, segments=1, angle_deg=32.0):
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


def parent_keep(child, parent):
    bpy.context.view_layer.update()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def ensure_box_uv(obj, scale=1.0, uv_name="UVMap"):
    me = obj.data
    if uv_name not in me.uv_layers:
        me.uv_layers.new(name=uv_name)
    uv_layer = me.uv_layers[uv_name].data
    for poly in me.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, v = co.x * scale + 0.5, co.y * scale + 0.5
            elif ax >= ay:
                u, v = co.y * scale + 0.5, co.z * scale + 0.5
            else:
                u, v = co.x * scale + 0.5, co.z * scale + 0.5
            uv_layer[li].uv = (u, v)


# ---------------------------------------------------------------------------
# Prozedurale Mini-Texturen (<= 256 px, numpy -> gepacktes PNG)
# ---------------------------------------------------------------------------

def _make_image_from_rgba(name, rgba_u8, colorspace="sRGB"):
    h, w, _ = rgba_u8.shape
    tmp_path = os.path.join("/tmp", f"scrap_pit_{name}.png")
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


def make_hazard_texture(name="TexPitHazard", w=128, h=64):
    if name in bpy.data.images:
        return bpy.data.images[name]
    y, x = np.mgrid[0:h, 0:w]
    period = w / 4.0
    phase = ((x + y * 0.9) % period) / period
    stripe = (phase < 0.50).astype(np.float32)

    edge = np.clip((np.minimum(y, h - 1 - y) / 7.0), 0.0, 1.0)
    scuff = (1.0 - edge) * 0.22

    yellow = np.array([0.92, 0.68, 0.05], dtype=np.float32)
    dark = np.array([0.11, 0.13, 0.16], dtype=np.float32)
    col = dark[None, None, :] * (1.0 - stripe[:, :, None]) + yellow[None, None, :] * stripe[:, :, None]
    col = col * 0.96 + scuff[:, :, None] * np.array([0.14, 0.14, 0.13])
    border = (y < 4) | (y >= h - 4)
    col[border] = np.array([0.12, 0.14, 0.17])
    col = np.clip(col, 0.0, 1.0)

    rgba = np.full((h, w, 4), 255, dtype=np.uint8)
    rgba[:, :, :3] = (col * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


def make_ember_texture(name="TexPitEmber", w=64, h=64):
    if name in bpy.data.images:
        return bpy.data.images[name]
    y, x = np.mgrid[0:h, 0:w]
    u = (x / (w - 1.0)) * 2.0 - 1.0
    v = (y / (h - 1.0)) * 2.0 - 1.0
    # Heißer Streifen in der Mitte entlang der Walzen-Spalte (v = Y)
    dist = np.sqrt((u * 1.15) ** 2 + (v * 0.68) ** 2)
    heat = np.clip(1.08 - dist * 0.88, 0.0, 1.0)
    wave = (
        0.14 * np.sin(u * 11.0 + v * 5.0)
        + 0.10 * np.cos(v * 9.0 - u * 6.0)
        + 0.06 * np.sin((u + v) * 15.0)
    )
    hval = np.clip(heat + wave * 0.65, 0.0, 1.0)

    c0 = np.array([0.28, 0.05, 0.01])
    c1 = np.array([0.88, 0.28, 0.03])
    c2 = np.array([1.00, 0.60, 0.08])
    c3 = np.array([1.00, 0.86, 0.30])

    t1 = np.clip(hval * 2.0, 0.0, 1.0)[:, :, None]
    t2 = np.clip((hval - 0.45) * 2.2, 0.0, 1.0)[:, :, None]
    t3 = np.clip((hval - 0.78) * 4.2, 0.0, 1.0)[:, :, None]
    col = c0 * (1 - t1) + c1 * t1
    col = col * (1 - t2) + c2 * t2
    col = col * (1 - t3) + c3 * t3

    rgba = np.full((h, w, 4), 255, dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


def make_display_texture(name="TexPitDisplay", w=256, h=128):
    """Platzhalter-LCD im Konzept-Look (wird in main.js optional per CanvasTexture ersetzt)."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    col = np.zeros((h, w, 3), dtype=np.float32)
    col[:, :] = np.array([0.04, 0.09, 0.07])
    col[::4, :] *= 0.80

    # Äußerer Rahmen
    col[4:8, 6:w - 6] = [0.22, 0.88, 0.45]
    col[h - 8:h - 4, 6:w - 6] = [0.22, 0.88, 0.45]
    col[4:h - 4, 6:10] = [0.22, 0.88, 0.45]
    col[4:h - 4, w - 10:w - 6] = [0.22, 0.88, 0.45]

    # Linke vertikale Pegel-Balken (Grün -> Gelb -> Rot)
    for i in range(6):
        y1 = h - 18 - i * 16
        y0 = y1 - 11
        if i < 3:
            c = [0.16, 1.00, 0.42]
        elif i < 5:
            c = [1.00, 0.80, 0.12]
        else:
            c = [1.00, 0.24, 0.16]
        col[y0:y1, 22:76] = c

    # Rechte stilisierte 7-Segment-Blöcke (oben rot/amber, unten grün)
    for row_i, (ry0, c) in enumerate(((18, [1.00, 0.28, 0.16]), (68, [0.18, 1.00, 0.46]))):
        for d in range(3):
            dx0 = 96 + d * 48
            # Oberer, mittlerer, unterer Balken
            col[ry0:ry0 + 8, dx0 + 3:dx0 + 37] = c
            col[ry0 + 18:ry0 + 26, dx0 + 3:dx0 + 37] = c
            col[ry0 + 36:ry0 + 44, dx0 + 3:dx0 + 37] = c
            # Rechte Seite
            col[ry0:ry0 + 44, dx0 + 29:dx0 + 37] = c
            # Linke Seite
            if not (row_i == 0 and d == 0):
                col[ry0:ry0 + 24, dx0 + 3:dx0 + 11] = c
            col[ry0 + 20:ry0 + 44, dx0 + 3:dx0 + 11] = c

    rgba = np.full((h, w, 4), 255, dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


# ---------------------------------------------------------------------------
# Material-Factory (mit COLOR_0 Vertex-Color-AO-Slot für glTF!)
# ---------------------------------------------------------------------------

def make_mat(
    name,
    rgba,
    roughness=0.45,
    metallic=0.15,
    emission=None,
    emission_strength=0.0,
    image=None,
    emission_image=None,
    use_vc=True,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")

    tex_node = None
    if image is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = image
        tex_node.location = (-560, 220)

    if use_vc and emission_strength <= 0.0:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        vc.location = (-560, -20)
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        mix.location = (-260, 160)
        if tex_node is not None:
            nt.links.new(tex_node.outputs["Color"], mix.inputs[6])
        else:
            mix.inputs[6].default_value = rgba
        nt.links.new(vc.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        if tex_node is not None:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = rgba

    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if emission_strength > 0.0:
        if emission_image is not None:
            etex = tex_node if (emission_image is image and tex_node is not None) else nt.nodes.new("ShaderNodeTexImage")
            etex.image = emission_image
            etex.location = (-560, -260)
            nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
            if tex_node is None:
                nt.links.new(etex.outputs["Color"], bsdf.inputs["Base Color"])
        elif emission is not None:
            bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    mat["no_vc"] = (not use_vc) or (emission_strength > 0.0)
    mat["has_tex"] = (image is not None) or (emission_image is not None)
    return mat


# ---------------------------------------------------------------------------
# Geometrie-Helfer
# ---------------------------------------------------------------------------

def oct_angles():
    """8 Ecken eines flachkantigen Achtecks (Kanten normal zu 0°, 45°, 90°, ...)."""
    return [(i + 0.5) * (math.pi / 4.0) for i in range(8)]


def add_box(name, size, loc, mat, bevel=0.025, rot=(0, 0, 0), bevel_segs=1, auto_uv=False):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    if auto_uv:
        ensure_box_uv(obj, scale=1.0)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=34.0, smooth=True)
    return obj


def add_cyl(name, radius, depth, loc, mat, verts=12, rot=(0, 0, 0), bevel=0.01, bevel_segs=1):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=36.0, smooth=True)
    return obj


def add_torus(name, major_r, minor_r, loc, mat, rot=(0, 0, 0), major_seg=20, minor_seg=8):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r,
        minor_radius=minor_r,
        major_segments=major_seg,
        minor_segments=minor_seg,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=60.0, smooth=True)
    return obj


def add_sphere(name, radius, loc, mat, segs=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=60.0, smooth=True)
    return obj


def add_oct_ring(name, profile_rz, mat, cap_uv=False, uv_repeats_per_side=1.5, uv_v_indices=None):
    """
    Erzeugt ein geschlossenes achteckiges Rotations-Profil aus einer Liste von (inradius, z) Punkten.
    Alle Inradien werden durch cos(pi/8) in den Umkreisradius umgerechnet.
    """
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    inv_c = 1.0 / math.cos(math.pi / 8.0)
    angs = oct_angles()
    n_prof = len(profile_rz)
    rings = []
    for ir, pz in profile_rz:
        cr = ir * inv_c
        rings.append([bm.verts.new((cr * math.cos(a), cr * math.sin(a), pz)) for a in angs])

    uv_layer = bm.loops.layers.uv.new("UVMap") if cap_uv else None
    for s in range(8):
        ns = (s + 1) % 8
        for p in range(n_prof):
            np_i = (p + 1) % n_prof
            v0 = rings[p][s]
            v1 = rings[p][ns]
            v2 = rings[np_i][ns]
            v3 = rings[np_i][s]
            f = bm.faces.new((v0, v1, v2, v3))
            if uv_layer is not None:
                v_bot = uv_v_indices[p] if uv_v_indices else (p / max(1, n_prof - 1))
                v_top = uv_v_indices[np_i] if uv_v_indices else (np_i / max(1, n_prof - 1))
                u0 = 0.0
                u1 = uv_repeats_per_side
                f.loops[0][uv_layer].uv = (u0, v_bot)
                f.loops[1][uv_layer].uv = (u1, v_bot)
                f.loops[2][uv_layer].uv = (u1, v_top)
                f.loops[3][uv_layer].uv = (u0, v_top)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=32.0, smooth=True)
    return obj


def add_oct_hazard_band(name, r_in, z_in, r_out, z_out, thickness, mat, repeats_per_side=1.5):
    """Schräges achteckiges Warnstreifen-Band rund um den oberen Außenrahmen (saubere Band-UV)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    inv_c = 1.0 / math.cos(math.pi / 8.0)
    angs = oct_angles()

    # 4 Ringe: top_in, top_out, bot_out, bot_in
    prof = [
        (r_in, z_in),
        (r_out, z_out),
        (r_out, z_out - thickness),
        (r_in, z_in - thickness),
    ]
    rings = []
    for ir, pz in prof:
        cr = ir * inv_c
        rings.append([bm.verts.new((cr * math.cos(a), cr * math.sin(a), pz)) for a in angs])

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for s in range(8):
        ns = (s + 1) % 8
        for p in range(4):
            np_i = (p + 1) % 4
            f = bm.faces.new((rings[p][s], rings[p][ns], rings[np_i][ns], rings[np_i][s]))
            # Oberseite (p==0) trägt das Haupt-Warnstreifenband sauber von 0..1
            if p == 0:
                uvs = [(0.0, 0.05), (repeats_per_side, 0.05), (repeats_per_side, 0.95), (0.0, 0.95)]
            else:
                uvs = [(0.0, 0.02), (repeats_per_side, 0.02), (repeats_per_side, 0.08), (0.0, 0.08)]
            for li, uv in enumerate(uvs):
                f.loops[li][uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=32.0, smooth=True)
    return obj


def add_oct_shaft_walls(name, mat):
    """Abgeschrägte dunkle Achteck-Schachtwand von Z=0.05 bis Z=-1.75 mit geschlossenem Boden."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    inv_c = 1.0 / math.cos(math.pi / 8.0)
    angs = oct_angles()

    # Profil von oben außen -> oben innen -> gestufte Schachtwand -> geschlossener Boden
    wall_levels = [
        (PIT_INRADIUS + 0.02, 0.05),
        (PIT_INRADIUS, -0.02),
        (PIT_INRADIUS - 0.06, -0.58),
        (PIT_INRADIUS - 0.14, -0.66),
        (PIT_INRADIUS - 0.17, -1.24),
        (PIT_BOT_INRADIUS, -1.75),
    ]
    rings = []
    for ir, pz in wall_levels:
        cr = ir * inv_c
        rings.append([bm.verts.new((cr * math.cos(a), cr * math.sin(a), pz)) for a in angs])

    for lv in range(len(rings) - 1):
        for s in range(8):
            ns = (s + 1) % 8
            # Normalen nach innen zum Schachtzentrum
            bm.faces.new((rings[lv][ns], rings[lv][s], rings[lv + 1][s], rings[lv + 1][ns]))

    # Geschlossener Boden (Normal nach oben +Z)
    bm.faces.new(rings[-1])

    # Äußere Rückschale (damit Schattenwurf und Backside immer dicht sind)
    outer_top = [bm.verts.new(((PIT_INRADIUS + 0.16) * inv_c * math.cos(a), (PIT_INRADIUS + 0.16) * inv_c * math.sin(a), 0.05)) for a in angs]
    outer_bot = [bm.verts.new(((PIT_BOT_INRADIUS + 0.16) * inv_c * math.cos(a), (PIT_BOT_INRADIUS + 0.16) * inv_c * math.sin(a), -1.80)) for a in angs]
    for s in range(8):
        ns = (s + 1) % 8
        bm.faces.new((outer_top[s], outer_top[ns], outer_bot[ns], outer_bot[s]))
    bm.faces.new(list(reversed(outer_bot)))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=32.0, smooth=True)
    return obj


def build_shredder_roller(name, center_xyz, m_steel, m_dark, phase_deg=0.0):
    """
    Schwere gezahnte Schredder-Walze mit Pivot exakt auf der eigenen Drehachse.
    Längs-/Drehachse: Blender Y (= Three.js Z).
    """
    length = 3.24
    # Kernwelle (Root des Knotens, Pivot = Drehachse)
    roller = add_cyl(
        name,
        radius=0.22,
        depth=length,
        loc=center_xyz,
        mat=m_dark,
        verts=8,
        rot=(math.radians(90), 0, 0),
        bevel=0.0,
    )

    # 4 extra-chunky gezahnte Scheiben entlang Y mit flachen Zahnkronen (wie im Konzept)
    disc_ys = [-1.10, -0.37, 0.37, 1.10]
    n_teeth = 6
    r_inner = 0.27
    r_outer = 0.435
    disc_thick = 0.38

    for di, dy in enumerate(disc_ys):
        me = bpy.data.meshes.new(f"{name}_Disc_{di}")
        bm = bmesh.new()
        hy = disc_thick * 0.5
        ang_off = math.radians(phase_deg + di * 22.5)
        front = []
        back = []
        step = (2.0 * math.pi) / n_teeth
        for t in range(n_teeth):
            a0 = ang_off + t * step
            # Trapezzahn: Tal -> Flanke -> flache Zahnkrone -> Flanke
            pts_a = [
                (a0 - step * 0.14, r_inner),
                (a0 + step * 0.08, r_outer),
                (a0 + step * 0.28, r_outer),
                (a0 + step * 0.50, r_inner),
            ]
            for a, r in pts_a:
                px = r * math.cos(a)
                pz = r * math.sin(a)
                front.append(bm.verts.new((px, -hy, pz)))
                back.append(bm.verts.new((px, hy, pz)))
        bm.faces.new(front)
        bm.faces.new(list(reversed(back)))
        nn = len(front)
        for i in range(nn):
            ni = (i + 1) % nn
            bm.faces.new((front[ni], front[i], back[i], back[ni]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()

        disc = bpy.data.objects.new(f"{name}_Disc_{di}", me)
        disc.location = (center_xyz[0], center_xyz[1] + dy, center_xyz[2])
        disc.data.materials.append(m_steel if di % 2 == 0 else m_dark)
        bpy.context.scene.collection.objects.link(disc)
        set_auto_smooth(disc, angle_deg=34.0, smooth=False)
        parent_keep(disc, roller)

    # End-Flansche
    for sy in (-1.52, 1.52):
        cap = add_cyl(
            f"{name}_Cap_{sy}",
            radius=0.31,
            depth=0.14,
            loc=(center_xyz[0], center_xyz[1] + sy, center_xyz[2]),
            mat=m_dark,
            verts=8,
            rot=(math.radians(90), 0, 0),
            bevel=0.0,
        )
        parent_keep(cap, roller)

    return roller


# ---------------------------------------------------------------------------
# Vertex-Color-AO + Edge-Wear Baking (wie build_hero_assets.py)
# ---------------------------------------------------------------------------

def _fibonacci_hemisphere_dirs(n=12):
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden * i
        dirs.append(Vector((r * math.cos(theta), r * math.sin(theta), z)))
    return dirs


_AO_DIRS = _fibonacci_hemisphere_dirs(12)


def bake_ao_and_wear(ao_dist=0.55, ao_strength=0.46, wear_strength=0.14):
    bpy.context.view_layer.update()
    all_verts = []
    all_polys = []
    target_objs = []
    z_min_scene = 1e9
    z_max_scene = -1e9

    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.data or len(obj.data.polygons) == 0:
            continue
        mat = obj.data.materials[0] if len(obj.data.materials) > 0 else None
        if mat and mat.get("no_vc", False):
            continue
        target_objs.append(obj)
        mw = obj.matrix_world
        v_off = len(all_verts)
        for v in obj.data.vertices:
            wv = mw @ v.co
            all_verts.append(wv)
            if wv.z < z_min_scene:
                z_min_scene = wv.z
            if wv.z > z_max_scene:
                z_max_scene = wv.z
        for p in obj.data.polygons:
            all_polys.append(tuple(v_off + vi for vi in p.vertices))

    if not all_verts or not all_polys:
        return

    bvh = BVHTree.FromPolygons(all_verts, all_polys, all_triangles=False)
    height = max(0.5, z_max_scene - z_min_scene)
    eps = max(0.003, ao_dist * 0.012)

    for obj in target_objs:
        me = obj.data
        mw = obj.matrix_world
        n_mat = mw.to_3x3().inverted().transposed()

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
                    d = f1.calc_center_median() - f0.calc_center_median()
                    convex = d.dot(f0.normal) < 0.0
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
                sample_p = wv.lerp(wc, 0.22) + pn * eps

                occ = 0.0
                for d in _AO_DIRS:
                    rd = (tangent * d.x + bitangent * d.y + pn * d.z).normalized()
                    hit_loc, _, _, hit_dist = bvh.ray_cast(sample_p, rd, ao_dist)
                    if hit_loc is not None:
                        occ += (1.0 - (hit_dist / ao_dist)) ** 1.3
                ao = 1.0 - (occ / len(_AO_DIRS)) * ao_strength

                h_norm = (wv.z - z_min_scene) / height
                depth_grad = 0.72 + 0.30 * min(1.0, max(0.0, h_norm * 1.15))
                up_lift = 1.0 + 0.05 * max(0.0, pn.z)
                wear = vert_wear[vi] * wear_strength
                crease = vert_crease[vi] * 0.10

                val = max(0.32, min(1.0, ao * depth_grad * up_lift - crease + wear))
                acc_r[vi] += min(1.0, val + wear * 0.18)
                acc_g[vi] += min(1.0, val + wear * 0.16)
                acc_b[vi] += min(1.0, val + wear * 0.22)
                acc_n[vi] += 1

        for vi in range(len(me.vertices)):
            c = acc_n[vi]
            if c > 0:
                col_attr.data[vi].color = (acc_r[vi] / c, acc_g[vi] / c, acc_b[vi] / c, 1.0)
            else:
                col_attr.data[vi].color = (1.0, 1.0, 1.0, 1.0)


# ---------------------------------------------------------------------------
# Draw-Call-Optimierung: Statische Meshes nach Material zusammenfügen
# ---------------------------------------------------------------------------

def join_group_by_material(parent_obj=None, keep_names=()):
    bpy.context.view_layer.update()
    keep_set = set(keep_names)
    buckets = {}

    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or obj.name in keep_set or obj == parent_obj:
            continue
        if obj.parent != parent_obj:
            continue
        if any(ch for ch in bpy.data.objects if ch.parent == obj):
            continue
        mat = obj.data.materials[0] if len(obj.data.materials) > 0 else None
        key = mat.name if mat else "__none__"
        buckets.setdefault(key, []).append(obj)

    for key, objs in buckets.items():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        target = objs[0]
        mat = target.data.materials[0] if len(target.data.materials) > 0 else None
        needs_uv = bool(mat and mat.get("has_tex", False))
        for o in objs:
            if needs_uv and "UVMap" not in o.data.uv_layers:
                o.data.uv_layers.new(name="UVMap")
            o.select_set(True)
        bpy.context.view_layer.objects.active = target
        bpy.ops.object.join()
        target.name = f"Merged_{(parent_obj.name if parent_obj else 'Root')}_{key}"
        if parent_obj is None:
            bpy.ops.object.select_all(action="DESELECT")
            target.select_set(True)
            bpy.context.view_layer.objects.active = target
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


# ---------------------------------------------------------------------------
# Haupt-Builder: Abgabe-Schacht (`dropoff_pit`)
# ---------------------------------------------------------------------------

def build_dropoff_pit():
    clear_scene()

    img_hz = make_hazard_texture()
    img_ember = make_ember_texture()
    img_disp = make_display_texture()

    # Palette passend zu SCRAP-INC (Orange / Blau / Grau / Warnstreifen / Cyan / Amber)
    m_blue = make_mat("PitBlue", (0.14, 0.37, 0.68, 1.0), roughness=0.42, metallic=0.28)
    m_orange = make_mat("PitOrange", (0.88, 0.39, 0.06, 1.0), roughness=0.40, metallic=0.16)
    m_cream = make_mat("PitCream", (0.78, 0.80, 0.82, 1.0), roughness=0.38, metallic=0.12)
    m_dark = make_mat("PitDark", (0.14, 0.16, 0.19, 1.0), roughness=0.54, metallic=0.58)
    m_wall = make_mat("PitWall", (0.19, 0.21, 0.25, 1.0), roughness=0.68, metallic=0.32)
    m_steel = make_mat("PitSteel", (0.50, 0.54, 0.60, 1.0), roughness=0.32, metallic=0.80)
    m_hz = make_mat("PitHazard", (1, 1, 1, 1), roughness=0.48, metallic=0.14, image=img_hz)

    # Emissives (kalibriert für UnrealBloomPass: Cyan satt, Amber warm)
    m_cyan = make_mat(
        "VacCyanGlow",
        (0.06, 0.76, 1.0, 1.0),
        roughness=0.18,
        metallic=0.1,
        emission=(0.08, 0.80, 1.0, 1.0),
        emission_strength=1.28,
        use_vc=False,
    )
    m_ember = make_mat(
        "PitEmberGlow",
        (1.0, 0.45, 0.05, 1.0),
        roughness=0.30,
        metallic=0.0,
        image=img_ember,
        emission_image=img_ember,
        emission_strength=2.10,
        use_vc=False,
    )
    m_beacon_y = make_mat(
        "PitBeaconYellow",
        (1.0, 0.78, 0.10, 1.0),
        roughness=0.20,
        metallic=0.05,
        emission=(1.0, 0.76, 0.08, 1.0),
        emission_strength=2.1,
        use_vc=False,
    )
    m_beacon_r = make_mat(
        "PitBeaconRed",
        (1.0, 0.18, 0.10, 1.0),
        roughness=0.20,
        metallic=0.05,
        emission=(1.0, 0.16, 0.08, 1.0),
        emission_strength=2.1,
        use_vc=False,
    )
    m_display = make_mat(
        "PitDisplayMat",
        (1, 1, 1, 1),
        roughness=0.22,
        metallic=0.05,
        image=img_disp,
        emission_image=img_disp,
        emission_strength=1.45,
        use_vc=False,
    )

    # 1. Schacht-Wände & geschlossener Boden (Z = 0.05 .. -1.75)
    add_oct_shaft_walls("PitShaftWalls", m_wall)

    # 2. Innerer blauer Stahl-Kragen (umfasst die Bodenöffnung bei r = 1.85 m)
    add_oct_ring(
        "PitInnerCollar",
        profile_rz=[
            (1.83, -0.10),
            (1.83, 0.14),
            (1.94, 0.16),
            (1.94, -0.02),
        ],
        mat=m_blue,
    )

    # 3. Dunkle Gruben-Wanne unter dem Gitter (verhindert Durchsicht zwischen Gitterstäben)
    add_oct_ring(
        "PitGrateBasin",
        profile_rz=[
            (1.90, -0.08),
            (1.90, 0.03),
            (2.40, 0.03),
            (2.40, -0.08),
        ],
        mat=m_dark,
    )

    # 4. Äußerer dicker blauer Stahlrahmen (liegt leicht erhöht 0..0.24 m auf dem Hallenboden)
    add_oct_ring(
        "PitOuterFrame",
        profile_rz=[
            (2.34, -0.02),
            (2.34, 0.22),
            (2.42, 0.24),
            (2.70, 0.14),
            (2.76, 0.08),
            (2.76, -0.02),
        ],
        mat=m_blue,
    )

    # 5. Schräge gelb-schwarze Warnstreifen-Lippe klar über dem blauen Rahmen aufgesetzt
    add_oct_hazard_band(
        "PitHazardLip",
        r_in=2.41,
        z_in=0.252,
        r_out=2.69,
        z_out=0.158,
        thickness=0.018,
        mat=m_hz,
        repeats_per_side=1.5,
    )

    # 6. Umlaufende schwere Metall-Gitterstäbe innen am Rand (ohne teure Bevels -> extrem schlank)
    grate_r_mid = 2.14
    grate_len = 0.44
    grate_z = 0.115
    for side_i in range(8):
        ang = side_i * (math.pi / 4.0)
        ca, sa = math.cos(ang), math.sin(ang)
        tx, ty = -sa, ca
        for off_t in (-0.48, -0.16, 0.16, 0.48):
            px = ca * grate_r_mid + tx * off_t
            py = sa * grate_r_mid + ty * off_t
            add_box(
                f"GrateBar_{side_i}_{off_t}",
                (grate_len, 0.068, 0.075),
                (px, py, grate_z),
                m_steel,
                bevel=0.0,
                rot=(0, 0, ang),
            )
        # Vertikale Stützrippe an jeder der 8 Schacht-Innenecken
        v_ang = (side_i + 0.5) * (math.pi / 4.0)
        rc = (PIT_INRADIUS - 0.07) / math.cos(math.pi / 8.0)
        add_box(
            f"WallRib_{side_i}",
            (0.11, 0.13, 1.62),
            (rc * math.cos(v_ang), rc * math.sin(v_ang), -0.84),
            m_dark,
            bevel=0.0,
            rot=(0, 0, v_ang),
        )
        # 1 Niete / Bolzen oben mittig pro Seite am inneren Kragen
        bx = ca * 1.885
        by = sa * 1.885
        add_cyl(f"CollarBolt_{side_i}", 0.036, 0.028, (bx, by, 0.165), m_steel, verts=6, bevel=0.0)

    # 7. 4 chunky orangene Eckblöcke + kleine Warnleuchten (`PitBeacons`)
    beacon_objs = []
    corner_angles = [math.radians(45), math.radians(135), math.radians(225), math.radians(315)]
    for ci, ang in enumerate(corner_angles):
        ca, sa = math.cos(ang), math.sin(ang)
        cr = 2.52
        bx, by = cr * ca, cr * sa
        add_box(
            f"CornerBlock_{ci}",
            (0.50, 0.56, 0.30),
            (bx, by, 0.15),
            m_orange,
            bevel=0.0,
            rot=(0, 0, ang),
        )
        add_cyl(f"BeaconBase_{ci}", 0.105, 0.075, (bx, by, 0.32), m_dark, verts=8, bevel=0.0)
        b_mat = m_beacon_y if (ci % 2 == 0) else m_beacon_r
        dome = add_sphere(f"BeaconDome_{ci}", 0.090, (bx, by, 0.395), b_mat, segs=6, rings=4)
        beacon_objs.append(dome)

    bpy.ops.object.select_all(action="DESELECT")
    for o in beacon_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = beacon_objs[0]
    bpy.ops.object.join()
    beacons = bpy.context.active_object
    beacons.name = "PitBeacons"
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="MEDIAN")

    # 8. Zwei schwere gezahnte Schredder-Walzen (`PitRollerL` & `PitRollerR`)
    roller_l = build_shredder_roller("PitRollerL", (-0.54, 0.0, -0.98), m_steel, m_dark, phase_deg=0.0)
    roller_r = build_shredder_roller("PitRollerR", (0.54, 0.0, -0.98), m_steel, m_dark, phase_deg=30.0)

    # Walzen-Lagerböcke an den vorderen/hinteren Schachtwänden (Y = ±1.68)
    for rx in (-0.54, 0.54):
        for sy in (-1.68, 1.68):
            add_cyl(
                f"RollerBearing_{rx}_{sy}",
                0.28,
                0.22,
                (rx, sy, -0.98),
                m_dark,
                verts=8,
                rot=(math.radians(90), 0, 0),
                bevel=0.0,
            )

    # 9. Zwei kleine cyan leuchtende Sog-Ringe innen an den Seitenwänden (`PitGlowRingL` & `PitGlowRingR`)
    ring_z = -0.58
    ring_x = 1.68
    for tag, sx in (("L", -ring_x), ("R", ring_x)):
        add_torus(
            f"PitSuctionHousing_{tag}",
            major_r=0.45,
            minor_r=0.075,
            loc=(sx, 0.0, ring_z),
            mat=m_dark,
            rot=(0, math.radians(90), 0),
            major_seg=12,
            minor_seg=4,
        )
        glow_ring = add_torus(
            f"PitGlowRing{tag}",
            major_r=0.39,
            minor_r=0.048,
            loc=(sx + (0.045 if sx < 0 else -0.045), 0.0, ring_z),
            mat=m_cyan,
            rot=(0, math.radians(90), 0),
            major_seg=12,
            minor_seg=4,
        )

    # 10. Warm orange/amber glühender Boden-Kern tief unten zwischen den Walzen (`PitGlowCore`)
    me_core = bpy.data.meshes.new("PitGlowCore")
    bm_c = bmesh.new()
    cw, cl = 1.24, 2.55
    v0 = bm_c.verts.new((-cw * 0.5, -cl * 0.5, -1.52))
    v1 = bm_c.verts.new((cw * 0.5, -cl * 0.5, -1.52))
    v2 = bm_c.verts.new((cw * 0.5, cl * 0.5, -1.52))
    v3 = bm_c.verts.new((-cw * 0.5, cl * 0.5, -1.52))
    fc = bm_c.faces.new((v0, v1, v2, v3))
    uv_l = bm_c.loops.layers.uv.new("UVMap")
    fc.loops[0][uv_l].uv = (0.0, 0.0)
    fc.loops[1][uv_l].uv = (1.0, 0.0)
    fc.loops[2][uv_l].uv = (1.0, 1.0)
    fc.loops[3][uv_l].uv = (0.0, 1.0)
    bm_c.to_mesh(me_core)
    bm_c.free()
    core_obj = bpy.data.objects.new("PitGlowCore", me_core)
    core_obj.data.materials.append(m_ember)
    bpy.context.scene.collection.objects.link(core_obj)
    bpy.ops.object.select_all(action="DESELECT")
    core_obj.select_set(True)
    bpy.context.view_layer.objects.active = core_obj
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="MEDIAN")

    # 11. Seitliche orangene/weiße Digital-Zähl-Säule (`PitDisplayScreen`)
    # Frei stehend außen rechts: Three.js (X=+3.10, Z=+0.82) => Blender (X=+3.10, Y=-0.82)
    ped_x, ped_y = 3.10, -0.82
    ped_yaw = math.radians(-24.0)  # zur Mitte/vorne (+Z/-X in Three.js) gedreht
    ped_root = bpy.data.objects.new("PitCounterStand", None)
    ped_root.location = (ped_x, ped_y, 0.0)
    ped_root.rotation_euler = (0.0, 0.0, ped_yaw)
    bpy.context.scene.collection.objects.link(ped_root)

    # Blauer Fuß & Säule
    base_plate = add_box("PedBase", (0.76, 0.62, 0.10), (0, 0, 0.05), m_blue, bevel=0.015)
    base_plate.parent = ped_root
    post = add_box("PedPost", (0.34, 0.28, 0.78), (0, 0, 0.46), m_blue, bevel=0.0)
    post.parent = ped_root
    post_rib = add_box("PedPostRib", (0.42, 0.34, 0.08), (0, 0, 0.84), m_dark, bevel=0.0)
    post_rib.parent = ped_root

    # Chunky orangenes Gehäuse, leicht nach oben geneigt (ca. 16° nach hinten gekippt)
    tilt = math.radians(16.0)
    head_z = 1.24
    head = add_box("PedHead", (1.02, 0.46, 0.74), (0, 0.02, head_z), m_orange, bevel=0.03, rot=(tilt, 0, 0))
    head.parent = ped_root
    bezel = add_box("PedBezel", (0.90, 0.10, 0.62), (0, -0.20, head_z + 0.06), m_cream, bevel=0.0, rot=(tilt, 0, 0))
    bezel.parent = ped_root
    rear_box = add_box("PedRearBox", (0.48, 0.14, 0.34), (0, 0.24, head_z - 0.06), m_dark, bevel=0.0, rot=(tilt, 0, 0))
    rear_box.parent = ped_root

    # Exakt benanntes Display-Quad `PitDisplayScreen` mit sauberem 0..1 UV für CanvasTexture
    sw, sh = 0.76, 0.48
    me_scr = bpy.data.meshes.new("PitDisplayScreen")
    bm_s = bmesh.new()
    # Front-Normale zeigt nach -Y (Blender) == +Z (Three.js), leicht vorgesetzt vor Bezel
    sv0 = bm_s.verts.new((-sw * 0.5, 0.0, -sh * 0.5))  # bottom-left
    sv1 = bm_s.verts.new((sw * 0.5, 0.0, -sh * 0.5))   # bottom-right
    sv2 = bm_s.verts.new((sw * 0.5, 0.0, sh * 0.5))    # top-right
    sv3 = bm_s.verts.new((-sw * 0.5, 0.0, sh * 0.5))   # top-left
    fs = bm_s.faces.new((sv0, sv1, sv2, sv3))
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    fs.loops[0][uv_s].uv = (0.0, 0.0)
    fs.loops[1][uv_s].uv = (1.0, 0.0)
    fs.loops[2][uv_s].uv = (1.0, 1.0)
    fs.loops[3][uv_s].uv = (0.0, 1.0)
    bm_s.to_mesh(me_scr)
    bm_s.free()

    scr = bpy.data.objects.new("PitDisplayScreen", me_scr)
    scr.data.materials.append(m_display)
    # Exakt mittig auf der Vorderseite des geneigten Bezels positionieren
    local_offset = Vector((0.0, -0.258, 0.0))
    rot_m = Euler((tilt, 0.0, 0.0), "XYZ").to_matrix()
    scr.location = Vector((0.0, -0.20, head_z + 0.06)) + (rot_m @ Vector((0.0, -0.058, 0.0)))
    scr.rotation_euler = (tilt, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(scr)
    scr.parent = ped_root

    # -----------------------------------------------------------------------
    # AO + Edge-Wear baken (schließt Emissives & Display automatisch aus)
    # -----------------------------------------------------------------------
    bake_ao_and_wear(ao_dist=0.55, ao_strength=0.46, wear_strength=0.14)

    # -----------------------------------------------------------------------
    # Draw-Calls optimieren: statische Teile & Walzen-Kinder je Material mergen
    # -----------------------------------------------------------------------
    keep_nodes = (
        "PitRollerL",
        "PitRollerR",
        "PitGlowRingL",
        "PitGlowRingR",
        "PitGlowCore",
        "PitBeacons",
        "PitDisplayScreen",
    )
    join_group_by_material(parent_obj=roller_l)
    join_group_by_material(parent_obj=roller_r)
    join_group_by_material(parent_obj=ped_root, keep_names=keep_nodes)
    join_group_by_material(parent_obj=None, keep_names=keep_nodes)

    # -----------------------------------------------------------------------
    # Stats & Export
    # -----------------------------------------------------------------------
    bpy.context.view_layer.update()
    tris = 0
    meshes = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            meshes += 1
            mat = o.data.materials[0] if len(o.data.materials) > 0 else None
            # Unbenutzte UVs bei einfarbigen Materialien entfernen (spart .glb-Größe)
            if not (mat and mat.get("has_tex", False)):
                while len(o.data.uv_layers) > 0:
                    o.data.uv_layers.remove(o.data.uv_layers[0])
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)

    blend_path = os.path.join(OUT_DIR, "dropoff_pit.blend")
    glb_path = os.path.join(OUT_DIR, "dropoff_pit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_normals=True,
        export_texcoords=True,
        export_colors=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"[OK] dropoff_pit: {size_kb:.1f} KB | {tris} tris | {meshes} meshes")

    # Exakte Node-Positionen in Blender & Three.js ausgeben
    for nname in keep_nodes:
        obj = bpy.data.objects.get(nname)
        if obj:
            wp = obj.matrix_world.translation
            print(f"  NODE {nname}: blender=({wp.x:.3f}, {wp.y:.3f}, {wp.z:.3f}) | threejs=({wp.x:.3f}, {wp.z:.3f}, {-wp.y:.3f})")

    # -----------------------------------------------------------------------
    # Sauberes Vorschau-Render (Eevee/Workbench fallback -> EEVEE mit Studio-Licht)
    # -----------------------------------------------------------------------
    render_preview(os.path.join(RENDER_DIR, "after_dropoff_pit.png"))


def render_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_path
    scene.eevee.use_bloom = True
    scene.eevee.bloom_threshold = 0.90
    scene.eevee.bloom_intensity = 0.08
    scene.eevee.taa_render_samples = 16

    # Dunkel-warme Studio-Welt damit die Grube und das Cyan/Amber-Leuchten knallen
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.16, 0.20, 1.0)
        bg.inputs["Strength"].default_value = 0.9

    # Key-Light + kühles Rim-Light
    bpy.ops.object.light_add(type="SUN", location=(5.0, -5.0, 8.0), rotation=(math.radians(42), 0, math.radians(38)))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.96, 0.90)

    bpy.ops.object.light_add(type="AREA", location=(-4.5, 4.0, 4.5), rotation=(math.radians(52), 0, math.radians(-135)))
    rim = bpy.context.active_object
    rim.data.energy = 240.0
    rim.data.color = (0.72, 0.86, 1.0)
    rim.data.size = 4.0

    # Warme Gruben-Innenbeleuchtung für Vorschau
    bpy.ops.object.light_add(type="POINT", location=(0.0, 0.0, -1.35))
    glow = bpy.context.active_object
    glow.data.energy = 65.0
    glow.data.color = (1.0, 0.45, 0.08)

    # Kamera schräg von vorne-links, zeigt Grube, Walzen, Cyan-Ringe, Glut-Kern & Zähl-Säule
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 32
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector((-1.95, -5.95, 4.35))
    target = Vector((0.45, -0.10, -0.18))
    direction = (target - cam.location).normalized()
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    bpy.ops.render.render(write_still=True)
    print(f"[RENDER] {out_path}")


if __name__ == "__main__":
    build_dropoff_pit()
