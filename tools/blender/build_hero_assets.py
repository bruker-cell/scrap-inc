"""
Headless Blender 4.0.2 Script: Generiert 6 hochwertige, gefaste Low-Poly-Hero-Assets
für SCHROTTWERK im Stil von Can 'Em All / Lost Bitcoin / One Man's Trash:
  - Knackige, abgerundete Fasen (Bevel + Auto-Smooth/Flat-Panels ohne Kissen-Shading)
  - Mehr Formdetails: Schrauben/Bolzen, Rohre, Schläuche, Kabel, Lüftungsschlitze, Rippen,
    Reifenprofil, Druckanzeigen, LCD-Display, Zahnwalzen im offenen Schredder-Trichter
  - Prozedurale Mini-Texturen (<=256px): Warnstreifen, LCD-Matrix, Manometer, Ofenglut
  - Echtes gebackenes Vertex-Color-AO (BVHTree-Raycasting) + konvexe Edge-Wear-Kanten
  - Saubere Farbblöcke & kalibrierte Emissive-Akzente für den UnrealBloomPass
  - Gleiche Dateinamen, Pivots, Ausrichtungen, Größen & Node-Namen wie von main.js erwartet
  - Mesh-Joining nach Material pro starrem Knoten für minimale Draw-Calls

Aufruf:
  blender --background --python tools/blender/build_hero_assets.py
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Grund-Helfer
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


def apply_bevel(obj, width=0.03, segments=1, angle_deg=32.0):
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
    """Einfache Triplanar/Box-UV-Projektion in lokalem Objekt-Raum."""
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


def ensure_wrap_uv_band(obj, repeats_u=3.0, z_min=None, z_max=None):
    """Band-UV rund um Z-Achse (optimal für Warnstreifen-Sockel)."""
    me = obj.data
    if "UVMap" not in me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers["UVMap"].data
    zs = [v.co.z for v in me.vertices]
    z0 = z_min if z_min is not None else min(zs)
    z1 = z_max if z_max is not None else max(zs)
    dz = max(1e-4, z1 - z0)
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.x) >= abs(n.y):
                u = (co.y * 0.5) * repeats_u
            else:
                u = (co.x * 0.5) * repeats_u
            v = (co.z - z0) / dz
            uv_layer[li].uv = (u, v)


def ensure_disc_uv(obj, axis="Z"):
    """Planare Kreis-UV [0..1] für Manometer-Zifferblätter und Displays."""
    me = obj.data
    if "UVMap" not in me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers["UVMap"].data
    xs, ys = [], []
    coords = []
    for v in me.vertices:
        if axis == "Z":
            coords.append((v.co.x, v.co.y))
        elif axis == "Y":
            coords.append((v.co.x, v.co.z))
        else:
            coords.append((v.co.y, v.co.z))
    for u, w in coords:
        xs.append(u)
        ys.append(w)
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    dx = max(1e-4, x1 - x0)
    dy = max(1e-4, y1 - y0)
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            u, w = coords[vi]
            uv_layer[li].uv = ((u - x0) / dx, (w - y0) / dy)


# ---------------------------------------------------------------------------
# Prozedurale Mini-Texturen (numpy -> Blender Image, gepackt im RAM)
# ---------------------------------------------------------------------------

def _make_image_from_rgba(name, rgba_u8, colorspace="sRGB"):
    h, w, _ = rgba_u8.shape
    tmp_path = os.path.join("/tmp", f"scrap_hero_{name}.png")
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


def make_hazard_texture(name="TexHazard", w=128, h=64):
    if name in bpy.data.images:
        return bpy.data.images[name]
    y, x = np.mgrid[0:h, 0:w]
    period = w / 4.0
    phase = ((x + y * 0.9) % period) / period
    stripe = (phase < 0.50).astype(np.float32)

    edge = np.clip((np.minimum(y, h - 1 - y) / 7.0), 0.0, 1.0)
    scuff = (1.0 - edge) * 0.25

    yellow = np.array([0.92, 0.68, 0.05], dtype=np.float32)
    dark = np.array([0.11, 0.13, 0.16], dtype=np.float32)
    col = dark[None, None, :] * (1.0 - stripe[:, :, None]) + yellow[None, None, :] * stripe[:, :, None]
    col = col * 0.96 + scuff[:, :, None] * np.array([0.14, 0.14, 0.13])
    border = (y < 4) | (y >= h - 4)
    col[border] = np.array([0.12, 0.14, 0.17])
    col = np.clip(col, 0.0, 1.0)

    rgba = np.ones((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = (col * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


def make_lcd_screen_texture(name="TexShredScreen", w=256, h=128):
    if name in bpy.data.images:
        return bpy.data.images[name]
    col = np.zeros((h, w, 3), dtype=np.float32)
    col[:, :] = np.array([0.03, 0.13, 0.08])

    # Scanlines & dunkles Raster
    col[::4, :] *= 0.72
    col[:, ::16] = np.maximum(col[:, ::16], np.array([0.05, 0.22, 0.12]))
    col[::16, :] = np.maximum(col[::16, :], np.array([0.05, 0.22, 0.12]))

    # Rahmenlinie
    col[6:10, 8:w - 8] = [0.16, 0.85, 0.42]
    col[h - 10:h - 6, 8:w - 8] = [0.16, 0.85, 0.42]
    col[6:h - 6, 8:12] = [0.16, 0.85, 0.42]
    col[6:h - 6, w - 12:w - 8] = [0.16, 0.85, 0.42]

    # Balkendiagramm links
    bars = [0.45, 0.72, 0.88, 0.62, 0.94, 0.78, 0.55]
    for i, bh in enumerate(bars):
        x0 = 24 + i * 20
        x1 = x0 + 13
        y1 = h - 20
        y0 = int(y1 - bh * (h - 44))
        c = [0.18, 0.96, 0.48] if bh < 0.85 else [0.98, 0.78, 0.16]
        col[y0:y1, x0:x1] = c
        # Segment-Lücken
        for sy in range(y0, y1, 10):
            col[sy:sy + 2, x0:x1] = [0.03, 0.13, 0.08]

    # Status-Blöcke rechts
    col[24:36, 178:236] = [0.22, 0.98, 0.52]
    col[46:54, 178:224] = [0.18, 0.84, 0.45]
    col[62:70, 178:232] = [0.18, 0.84, 0.45]
    col[78:92, 178:210] = [0.98, 0.76, 0.14]
    col[78:92, 218:236] = [0.95, 0.28, 0.20]

    rgba = np.ones((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


def make_gauge_texture(name="TexGaugeDial", size=128):
    if name in bpy.data.images:
        return bpy.data.images[name]
    y, x = np.mgrid[0:size, 0:size]
    cx, cy = (size - 1) * 0.5, (size - 1) * 0.5
    dx = (x - cx) / (size * 0.5)
    dy = (cy - y) / (size * 0.5)
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.degrees(np.arctan2(dy, dx))

    col = np.ones((size, size, 3), dtype=np.float32) * np.array([0.86, 0.84, 0.78])
    # Äußerer dunkler Metallring
    col[r > 0.86] = [0.15, 0.17, 0.20]
    col[(r > 0.82) & (r <= 0.86)] = [0.55, 0.58, 0.62]

    # Farb-Bogen (grün -> gelb -> rot)
    arc = (r > 0.62) & (r < 0.76)
    col[arc & (ang > 45) & (ang <= 215)] = [0.15, 0.72, 0.30]
    col[arc & (ang > -10) & (ang <= 45)] = [0.92, 0.68, 0.08]
    col[arc & (ang >= -50) & (ang <= -10)] = [0.88, 0.20, 0.16]

    # Skalenstriche
    for deg in range(-45, 226, 30):
        rad = math.radians(deg)
        nx, ny = math.cos(rad), math.sin(rad)
        dist_line = np.abs(dx * (-ny) + dy * nx)
        proj = dx * nx + dy * ny
        tick = (proj > 0.54) & (proj < 0.78) & (dist_line < 0.032)
        col[tick] = [0.10, 0.12, 0.14]

    # Roter Zeiger bei ~35°
    nrad = math.radians(32)
    nnx, nny = math.cos(nrad), math.sin(nrad)
    nline = np.abs(dx * (-nny) + dy * nnx)
    nproj = dx * nnx + dy * nny
    needle = (nproj > -0.10) & (nproj < 0.66) & (nline < 0.045)
    col[needle] = [0.90, 0.14, 0.12]
    col[r < 0.14] = [0.14, 0.16, 0.19]

    rgba = np.ones((size, size, 4), dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


def make_fire_texture(name="TexFurnaceFire", w=128, h=128):
    if name in bpy.data.images:
        return bpy.data.images[name]
    y, x = np.mgrid[0:h, 0:w]
    u = (x / (w - 1.0)) * 2.0 - 1.0
    v = (y / (h - 1.0)) * 2.0 - 1.0
    # Heißer Kern in der Mitte/unten, dunklere Glutränder
    dist = np.sqrt((u * 0.92) ** 2 + ((v - 0.15) * 0.85) ** 2)
    heat = np.clip(1.05 - dist * 0.85, 0.0, 1.0)
    # Chunky Low-Poly-Glutwellen
    wave = (
        0.16 * np.sin(u * 9.0 + v * 4.0)
        + 0.12 * np.cos(v * 11.0 - u * 5.0)
        + 0.08 * np.sin((u + v) * 16.0)
    )
    hval = np.clip(heat + wave * 0.7, 0.0, 1.0)

    c0 = np.array([0.42, 0.06, 0.01])
    c1 = np.array([0.92, 0.28, 0.03])
    c2 = np.array([1.00, 0.62, 0.08])
    c3 = np.array([1.00, 0.88, 0.36])

    col = np.zeros((h, w, 3), dtype=np.float32)
    t1 = np.clip(hval * 2.0, 0.0, 1.0)[:, :, None]
    t2 = np.clip((hval - 0.45) * 2.2, 0.0, 1.0)[:, :, None]
    t3 = np.clip((hval - 0.78) * 4.2, 0.0, 1.0)[:, :, None]
    col = c0 * (1 - t1) + c1 * t1
    col = col * (1 - t2) + c2 * t2
    col = col * (1 - t3) + c3 * t3

    rgba = np.ones((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = (np.clip(col, 0.0, 1.0) * 255.0).astype(np.uint8)
    return _make_image_from_rgba(name, rgba)


# ---------------------------------------------------------------------------
# Material-Factory (mit Vertex-Color-AO-Slot für glTF-Export!)
# ---------------------------------------------------------------------------

def make_mat(
    name,
    rgba,
    roughness=0.45,
    metallic=0.15,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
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

    if use_vc and emission_strength <= 0.0 and alpha >= 0.99:
        # Color Attribute * BaseColor (bzw. Texture) -> exportiert BaseColor + COLOR_0 in glTF!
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
            if emission_image is image and tex_node is not None:
                etex = tex_node
            else:
                etex = nt.nodes.new("ShaderNodeTexImage")
                etex.image = emission_image
                etex.location = (-560, -260)
            nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
            if tex_node is None:
                nt.links.new(etex.outputs["Color"], bsdf.inputs["Base Color"])
        elif emission is not None:
            bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"

    mat["no_vc"] = (not use_vc) or (emission_strength > 0.0) or (alpha < 0.99)
    mat["has_tex"] = (image is not None) or (emission_image is not None)
    return mat


# ---------------------------------------------------------------------------
# Geometrie-Baukasten
# ---------------------------------------------------------------------------

def add_box(name, size, loc, mat, bevel=0.03, rot=(0, 0, 0), bevel_segs=1, auto_uv=True, uv_scale=1.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    if auto_uv:
        ensure_box_uv(obj, scale=uv_scale)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=34.0, smooth=True)
    return obj


def add_cyl(name, radius, depth, loc, mat, verts=16, rot=(0, 0, 0), bevel=0.012, bevel_segs=1, auto_uv=True, uv_scale=1.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    if auto_uv:
        ensure_box_uv(obj, scale=uv_scale)
    obj.data.materials.append(mat)
    set_auto_smooth(obj, angle_deg=36.0, smooth=True)
    return obj


def add_cone(name, r1, r2, depth, loc, mat, verts=16, rot=(0, 0, 0), bevel=0.01, bevel_segs=1, auto_uv=True):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    if auto_uv:
        ensure_box_uv(obj, scale=1.0)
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


def add_bolt(name, loc, mat, radius=0.032, height=0.022, rot=(0, 0, 0)):
    """Sechskant-Schraubenkopf (nur 6 Seiten -> extrem günstig & super lesbar)."""
    return add_cyl(name, radius, height, loc, mat, verts=6, rot=rot, bevel=0.0, auto_uv=False)


def add_hollow_frustum(name, r_bot_out, r_top_out, thickness, depth, loc, mat, verts=10):
    """Echter offener Trichter mit Wandstärke (für den Schredder!)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    h2 = depth * 0.5
    r_bi = max(0.05, r_bot_out - thickness)
    r_ti = max(0.08, r_top_out - thickness)
    ring_bo, ring_to, ring_ti, ring_bi = [], [], [], []
    for i in range(verts):
        a = (i + 0.5) * (2.0 * math.pi / verts)
        ca, sa = math.cos(a), math.sin(a)
        ring_bo.append(bm.verts.new((r_bot_out * ca, r_bot_out * sa, -h2)))
        ring_to.append(bm.verts.new((r_top_out * ca, r_top_out * sa, h2)))
        ring_ti.append(bm.verts.new((r_ti * ca, r_ti * sa, h2)))
        ring_bi.append(bm.verts.new((r_bi * ca, r_bi * sa, -h2)))
    for i in range(verts):
        ni = (i + 1) % verts
        bm.faces.new((ring_bo[i], ring_bo[ni], ring_to[ni], ring_to[i]))
        bm.faces.new((ring_to[i], ring_to[ni], ring_ti[ni], ring_ti[i]))
        bm.faces.new((ring_ti[i], ring_ti[ni], ring_bi[ni], ring_bi[i]))
        bm.faces.new((ring_bi[i], ring_bi[ni], ring_bo[ni], ring_bo[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    ensure_box_uv(obj, scale=0.6)
    set_auto_smooth(obj, angle_deg=32.0, smooth=True)
    return obj


def add_extruded_profile_y(name, pts_xz, width_y, loc, mat, bevel=0.04, bevel_segs=1):
    """Extrudiert ein 2D-Profil (X,Z) entlang Y (z. B. gewölbtes Schredder-Gehäuse oder Schaufel)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    hy = width_y * 0.5
    front = [bm.verts.new((px, -hy, pz)) for px, pz in pts_xz]
    back = [bm.verts.new((px, hy, pz)) for px, pz in pts_xz]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts_xz)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((front[ni], front[i], back[i], back[ni]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    if bevel > 0:
        apply_bevel(obj, width=bevel, segments=bevel_segs)
    obj.data.materials.append(mat)
    ensure_box_uv(obj, scale=0.5)
    set_auto_smooth(obj, angle_deg=34.0, smooth=True)
    return obj


def add_pipe_curve(name, points, radius, mat, segs=8, bevel_res=2, cap_ends=True):
    """Gebogenes Rohr / Kabel entlang einer Liste aus (x,y,z) Punkten."""
    curve_data = bpy.data.curves.new(name=name + "_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = cap_ends
    spline = curve_data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, (x, y, z) in enumerate(points):
        spline.points[i].co = (x, y, z, 1.0)
    c_obj = bpy.data.objects.new(name, curve_data)
    bpy.context.scene.collection.objects.link(c_obj)
    bpy.ops.object.select_all(action="DESELECT")
    c_obj.select_set(True)
    bpy.context.view_layer.objects.active = c_obj
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    # Vereinfache Segmentzahl durch saubere smooth-Optik
    obj.data.materials.append(mat)
    ensure_box_uv(obj, scale=1.0)
    set_auto_smooth(obj, angle_deg=55.0, smooth=True)
    return obj


def add_gauge(name, radius, depth, loc, rot, m_dark, m_chrome, m_dial):
    """Kleines rundes Manometer mit Zifferblatt-Textur (flache Scheibe leicht vorgesetzt)."""
    housing = add_cyl(name + "_Body", radius, depth, loc, m_dark, verts=12, rot=rot, bevel=0.0)
    rim = add_cyl(name + "_Rim", radius * 1.04, depth * 0.25, (0, 0, depth * 0.42), m_chrome, verts=12, bevel=0.0)
    parent_keep(rim, housing)
    bpy.ops.mesh.primitive_circle_add(vertices=12, radius=radius * 0.88, fill_type="NGON", location=(0, 0, depth * 0.56))
    dial = bpy.context.active_object
    dial.name = name + "_Dial"
    dial.data.materials.append(m_dial)
    ensure_disc_uv(dial, axis="Z")
    set_auto_smooth(dial, smooth=False)
    parent_keep(dial, housing)
    return housing, rim, dial


def add_vent_louvers(prefix, center, count, width, height, depth, spacing, axis, mat):
    """Reihe aus kleinen abgeschrägten Lüftungsrippen."""
    objs = []
    for i in range(count):
        off = (i - (count - 1) * 0.5) * spacing
        if axis == "Z":
            loc = (center[0], center[1], center[2] + off)
            objs.append(add_box(f"{prefix}_{i}", (width, depth, height), loc, mat, bevel=0.0, auto_uv=False))
        else:
            loc = (center[0], center[1] + off, center[2])
            objs.append(add_box(f"{prefix}_{i}", (width, depth, height), loc, mat, bevel=0.0, auto_uv=False))
    return objs


def add_hazard_skirt(name, sx, sy, sz, loc, m_hazard, bevel=0.02):
    """Rechteckiger Sockel-Rahmen mit sauber rundum laufenden diagonalen Warnstreifen."""
    obj = add_box(name, (sx, sy, sz), loc, m_hazard, bevel=bevel, bevel_segs=1, auto_uv=False)
    rep = max(2.0, round((sx + sy) * 0.65))
    ensure_wrap_uv_band(obj, repeats_u=rep, z_min=-sz * 0.5, z_max=sz * 0.5)
    return obj


# ---------------------------------------------------------------------------
# Echtes Vertex-Color-AO (BVHTree-Raycasting) + Edge-Wear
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


def bake_ao_and_wear(ao_dist=0.45, ao_strength=0.48, wear_strength=0.14):
    """Bäckt echtes Kontakt-AO + konvexe Edge-Wear-Kanten + Bodenschatten in Color-Attribute 'Col'."""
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
    height = max(0.25, z_max_scene - z_min_scene)
    eps = max(0.0025, ao_dist * 0.012)

    for obj in target_objs:
        me = obj.data
        mw = obj.matrix_world
        n_mat = mw.to_3x3().inverted().transposed()

        # Edge-Convexity pro Vertex via bmesh vorberechnen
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
                    # Konvex oder konkav anhand Vektor zwischen Flächenzentren
                    c0 = f0.calc_center_median()
                    c1 = f1.calc_center_median()
                    d = c1 - c0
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

        # Color Attribute auf POINT-Domain (pro Vertex gemittelt -> ~2x kleinere .glb & weicheres AO!)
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
                ground_grad = 0.88 + 0.14 * min(1.0, max(0.0, h_norm * 1.4))
                up_lift = 1.0 + 0.05 * max(0.0, pn.z)
                wear = vert_wear[vi] * wear_strength
                crease = vert_crease[vi] * 0.10

                val = max(0.34, min(1.0, ao * ground_grad * up_lift - crease + wear))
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
    """Fügt Geschwister-Meshes mit identischem Material zusammen (erhält keep_names)."""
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
# Export + Qualitäts-Check
# ---------------------------------------------------------------------------

def export_asset(name):
    bpy.context.view_layer.update()
    tris = 0
    meshes = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            meshes += 1
            mat = o.data.materials[0] if len(o.data.materials) > 0 else None
            # Unbenutzte UVs bei einfarbigen Materialien entfernen (spart ~20% .glb-Größe)
            if not (mat and mat.get("has_tex", False)):
                while len(o.data.uv_layers) > 0:
                    o.data.uv_layers.remove(o.data.uv_layers[0])
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)

    blend_path = os.path.join(OUT_DIR, f"{name}.blend")
    glb_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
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
    print(f"[OK] {name}: {size_kb:.1f} KB | {tris} tris | {meshes} meshes")


# ---------------------------------------------------------------------------
# 1. SAUGER-KANONE (Ziel: <= 4000 tris, FPS-Held!)
# ---------------------------------------------------------------------------

def build_vacuum_cannon():
    """Sauger-Kanone (Blender +Y vorne -> glTF -Z vorne). Erhält Node 'MuzzleGlow'."""
    clear_scene()
    img_gauge = make_gauge_texture()

    m_orange = make_mat("VacOrange", (0.86, 0.36, 0.06, 1.0), roughness=0.40, metallic=0.16)
    m_cream = make_mat("VacCream", (0.74, 0.76, 0.79, 1.0), roughness=0.38, metallic=0.12)
    m_dark = make_mat("VacDark", (0.14, 0.16, 0.19, 1.0), roughness=0.46, metallic=0.62)
    m_steel = make_mat("VacSteel", (0.50, 0.54, 0.59, 1.0), roughness=0.30, metallic=0.84)
    m_brass = make_mat("VacBrass", (0.76, 0.58, 0.22, 1.0), roughness=0.32, metallic=0.82)
    m_cyan = make_mat(
        "VacCyanGlow",
        (0.06, 0.76, 1.0, 1.0),
        roughness=0.18,
        metallic=0.1,
        emission=(0.08, 0.80, 1.0, 1.0),
        emission_strength=1.28,
        use_vc=False,
    )
    m_muzzle = make_mat(
        "VacMuzzleGlow",
        (0.06, 0.80, 1.0, 1.0),
        roughness=0.18,
        metallic=0.1,
        emission=(0.08, 0.84, 1.0, 1.0),
        emission_strength=1.35,
        use_vc=False,
    )
    m_glass = make_mat("VacGlass", (0.14, 0.26, 0.34, 1.0), roughness=0.12, metallic=0.08, alpha=0.30, use_vc=False)
    m_gauge = make_mat("VacGauge", (1, 1, 1, 1), roughness=0.25, metallic=0.05, image=img_gauge, use_vc=False)

    # Hauptkörper (chunky Farbblöcke wie concept_vacuum_cannon.png)
    add_box("BodyRearOrange", (0.29, 0.22, 0.21), (0, -0.17, 0.01), m_orange, bevel=0.025)
    add_box("BodyMidCream", (0.27, 0.32, 0.19), (0, 0.02, 0.06), m_cream, bevel=0.025)
    add_box("BodyFrontOrange", (0.31, 0.20, 0.23), (0, 0.20, 0.02), m_orange, bevel=0.025)
    add_box("LowerChassisDark", (0.22, 0.48, 0.10), (0, 0.00, -0.08), m_dark, bevel=0.015)
    add_box("RearCapDark", (0.25, 0.09, 0.19), (0, -0.31, 0.01), m_dark, bevel=0.02)

    # Seitliche Panzerplatten & echte Lüftungsschlitze
    for sx in (-1, 1):
        add_box(f"SideCheek_{sx}", (0.032, 0.20, 0.09), (sx * 0.145, 0.05, -0.045), m_orange, bevel=0.008)
        add_vent_louvers(f"SideLouv_{sx}", (sx * 0.140, 0.03, 0.055), 3, 0.022, 0.014, 0.11, 0.024, "Z", m_dark)
        add_vent_louvers(f"RearLouv_{sx}", (sx * 0.148, -0.17, 0.05), 3, 0.018, 0.014, 0.07, 0.024, "Z", m_dark)
        # Schrauben an Panzerplatten
        for by in (-0.23, -0.10, 0.14, 0.24):
            add_bolt(f"Bolt_{sx}_{by}", (sx * 0.155, by, 0.02), m_steel, radius=0.013, height=0.012, rot=(0, math.radians(90), 0))
        for by in (-0.08, 0.12):
            add_bolt(f"CowlBolt_{sx}_{by}", (sx * 0.138, by, 0.125), m_steel, radius=0.012, height=0.010, rot=(0, math.radians(90), 0))

    # Ergonomischer Griff + Abzug + Schutzbügel
    add_box("Grip", (0.095, 0.105, 0.21), (0, -0.16, -0.19), m_dark, bevel=0.016, rot=(math.radians(18), 0, 0))
    add_box("GripGuardBot", (0.07, 0.20, 0.032), (0, -0.06, -0.27), m_dark, bevel=0.006)
    add_box("GripGuardF", (0.065, 0.038, 0.17), (0, 0.03, -0.19), m_dark, bevel=0.006, rot=(math.radians(-16), 0, 0))
    add_box("Trigger", (0.028, 0.035, 0.065), (0, -0.085, -0.145), m_steel, bevel=0.004, rot=(math.radians(22), 0, 0))
    # Unterlauf-Saugrohr mit gebogenem Schlauch
    add_cyl("UnderPump", 0.042, 0.18, (0, 0.11, -0.13), m_dark, verts=10, rot=(math.radians(90), 0, 0), bevel=0.006)
    add_cyl("UnderCollarF", 0.048, 0.025, (0, 0.195, -0.13), m_brass, verts=10, rot=(math.radians(90), 0, 0), bevel=0.0)
    add_pipe_curve("UnderHose", [(0, 0.20, -0.13), (0, 0.29, -0.11), (0, 0.34, -0.04)], 0.018, m_dark, segs=6, bevel_res=1)

    # Hinterer & seitlicher Bügelgriff
    add_pipe_curve("RearHandle", [(-0.07, -0.23, 0.11), (-0.07, -0.23, 0.19), (0.07, -0.23, 0.19), (0.07, -0.23, 0.11)], 0.016, m_steel, bevel_res=2)
    add_pipe_curve("SideHandle", [(-0.145, -0.06, 0.12), (-0.195, -0.06, 0.12), (-0.195, 0.08, 0.12), (-0.145, 0.08, 0.12)], 0.014, m_steel, bevel_res=1)

    # Sichtbare Manometer (links & hinten-rechts für FPS-Sicht!)
    add_gauge("GaugeLeft", 0.038, 0.026, (-0.148, -0.07, 0.00), (0, math.radians(-90), 0), m_dark, m_steel, m_gauge)
    add_gauge("GaugeRear", 0.038, 0.024, (0.075, -0.358, 0.075), (math.radians(90), 0, 0), m_dark, m_steel, m_gauge)

    # Schlanker oberer Drucktank (kompakter als vorher, damit er die FPS-Sicht nicht versperrt!)
    add_cyl("TankGlass", 0.074, 0.29, (0, -0.01, 0.245), m_glass, verts=16, rot=(math.radians(90), 0, 0), bevel=0.0, auto_uv=False)
    add_cyl("TankCapF", 0.082, 0.032, (0, 0.145, 0.245), m_steel, verts=14, rot=(math.radians(90), 0, 0), bevel=0.005)
    add_cyl("TankCapB", 0.082, 0.032, (0, -0.165, 0.245), m_steel, verts=14, rot=(math.radians(90), 0, 0), bevel=0.005)
    add_cyl("TankBrassF", 0.036, 0.034, (0, 0.172, 0.245), m_brass, verts=10, rot=(math.radians(90), 0, 0), bevel=0.0)
    add_cyl("TankBrassB", 0.036, 0.034, (0, -0.192, 0.245), m_brass, verts=10, rot=(math.radians(90), 0, 0), bevel=0.0)
    # Leuchtende Energie-Spule im Tank!
    add_cyl("TankCoreGlow", 0.022, 0.25, (0, -0.01, 0.245), m_cyan, verts=8, rot=(math.radians(90), 0, 0), bevel=0.0, auto_uv=False)
    for ty in (-0.08, -0.01, 0.06):
        add_cyl(f"TankCoil_{ty}", 0.052, 0.016, (0, ty, 0.245), m_cyan, verts=12, rot=(math.radians(90), 0, 0), bevel=0.0, auto_uv=False)
    # Tank-Halter & geschwungene Verbindungsrohre
    for ty in (-0.11, 0.09):
        add_box(f"TankBracket_{ty}", (0.14, 0.04, 0.075), (0, ty, 0.165), m_dark, bevel=0.006)
    add_pipe_curve("TankPipeF", [(0, 0.18, 0.245), (0, 0.23, 0.22), (0, 0.23, 0.13)], 0.018, m_steel, bevel_res=2)
    add_pipe_curve("TankPipeB", [(0, -0.20, 0.245), (0, -0.25, 0.21), (0, -0.25, 0.11)], 0.018, m_steel, bevel_res=2)

    # Lauf & trichterförmige Düse (+Y in Blender -> -Z in Three.js)
    add_cyl("BarrelBase", 0.125, 0.09, (0, 0.31, 0.03), m_steel, verts=16, rot=(math.radians(90), 0, 0), bevel=0.008)
    add_cyl("Barrel", 0.106, 0.31, (0, 0.45, 0.03), m_dark, verts=16, rot=(math.radians(90), 0, 0), bevel=0.008)
    add_cone("Nozzle", 0.112, 0.172, 0.20, (0, 0.67, 0.03), m_dark, verts=18, rot=(math.radians(-90), 0, 0), bevel=0.01)
    add_torus("NozzleRimMetal", 0.168, 0.014, (0, 0.755, 0.03), m_steel, rot=(math.radians(90), 0, 0), major_seg=18, minor_seg=6)

    # 3 schlankere, knackige Cyan-Energieringe um den Lauf
    for idx, (y_pos, r_maj) in enumerate([(0.37, 0.114), (0.48, 0.116), (0.60, 0.132)]):
        add_torus(f"CyanRing_{idx}", r_maj, 0.014, (0, y_pos, 0.03), m_cyan, rot=(math.radians(90), 0, 0), major_seg=18, minor_seg=6)

    # Pflicht-Node für main.js: 'MuzzleGlow'
    add_torus("MuzzleGlow", 0.174, 0.014, (0, 0.768, 0.03), m_muzzle, rot=(math.radians(90), 0, 0), major_seg=18, minor_seg=6)

    bake_ao_and_wear(ao_dist=0.18, ao_strength=0.45, wear_strength=0.13)
    join_group_by_material(parent_obj=None, keep_names=("MuzzleGlow",))
    export_asset("vacuum_cannon")


# ---------------------------------------------------------------------------
# 2. RIESENTRICHTER-SCHREDDER (Ziel: <= 6000 tris)
# ---------------------------------------------------------------------------

def build_shredder():
    """Mega-Schredder nach concept_mega_shredder.png (offener Trichter + Zahnwalzen!)."""
    clear_scene()
    img_hz = make_hazard_texture()
    img_lcd = make_lcd_screen_texture()
    img_gauge = make_gauge_texture()

    m_blue = make_mat("ShredBlue", (0.14, 0.39, 0.70, 1.0), roughness=0.42, metallic=0.28)
    m_blue_rib = make_mat("ShredBlueRib", (0.10, 0.30, 0.56, 1.0), roughness=0.46, metallic=0.38)
    m_dark = make_mat("ShredDark", (0.13, 0.15, 0.18, 1.0), roughness=0.52, metallic=0.62)
    m_yellow = make_mat("ShredYellow", (0.90, 0.68, 0.06, 1.0), roughness=0.40, metallic=0.16)
    m_steel = make_mat("ShredSteel", (0.56, 0.60, 0.66, 1.0), roughness=0.30, metallic=0.84)
    m_hz = make_mat("ShredHazard", (1, 1, 1, 1), roughness=0.48, metallic=0.18, image=img_hz)
    m_cyan = make_mat(
        "ShredCyan",
        (0.14, 0.86, 1.0, 1.0),
        roughness=0.2,
        metallic=0.1,
        emission=(0.14, 0.86, 1.0, 1.0),
        emission_strength=1.25,
        use_vc=False,
    )
    m_screen = make_mat(
        "ShredScreen",
        (1, 1, 1, 1),
        roughness=0.22,
        metallic=0.05,
        image=img_lcd,
        emission_image=img_lcd,
        emission_strength=1.12,
        use_vc=False,
    )
    m_gauge = make_mat("ShredGauge", (1, 1, 1, 1), roughness=0.25, image=img_gauge, use_vc=False)
    m_red = make_mat("BtnRed", (0.86, 0.18, 0.14, 1.0), roughness=0.35)
    m_green = make_mat("BtnGreen", (0.18, 0.80, 0.36, 1.0), roughness=0.35)

    # Schwerer Sockel + Warnstreifen-Band + 4 Verankerungs-Füße
    add_box("BasePlinth", (3.20, 3.16, 0.18), (0, 0, 0.09), m_dark, bevel=0.03)
    add_hazard_skirt("HazardSkirt", 3.10, 3.06, 0.24, (0, 0, 0.30), m_hz, bevel=0.025)
    for sx in (-1.38, 1.38):
        for sy in (-1.36, 1.36):
            foot = add_box(f"MountFoot_{sx}_{sy}", (0.36, 0.32, 0.34), (sx, sy, 0.21), m_dark, bevel=0.03)
            add_bolt(f"FootBolt_{sx}_{sy}", (sx * 1.05, sy * 1.05, 0.38), m_steel, radius=0.055, height=0.035)

    # Gewölbtes blaues Industrie-Gehäuse (Profil entlang Y extrudiert!)
    arch_pts = [
        (-1.42, 0.40), (-1.42, 1.02), (-1.18, 1.44), (-0.72, 1.62),
        (0.72, 1.62), (1.18, 1.44), (1.42, 1.02), (1.42, 0.40),
    ]
    add_extruded_profile_y("MainArchBody", arch_pts, 2.74, (0, 0, 0), m_blue, bevel=0.045, bevel_segs=1)
    # 3 erhabene Verstärkungs-Rippenbögen
    for rx in (-0.98, 0.0, 0.98):
        rib_pts = [
            (-0.14, 0.42), (-0.14, 1.64), (0.14, 1.64), (0.14, 0.42)
        ]
        add_box(f"BodyRib_{rx}", (0.20, 2.86, 1.12), (rx, 0, 0.98), m_blue_rib, bevel=0.025)
    # Seitliche Lagergehäuse (links & rechts) mit Schrauben
    for sx in (-1, 1):
        add_cyl(f"BearingOuter_{sx}", 0.50, 0.22, (sx * 1.46, 0, 0.98), m_blue_rib, verts=14, rot=(0, math.radians(90), 0), bevel=0.02)
        add_cyl(f"BearingSteel_{sx}", 0.34, 0.26, (sx * 1.50, 0, 0.98), m_steel, verts=14, rot=(0, math.radians(90), 0), bevel=0.015)
        add_cyl(f"BearingCap_{sx}", 0.18, 0.30, (sx * 1.52, 0, 0.98), m_dark, verts=10, rot=(0, math.radians(90), 0), bevel=0.01)
        for bi in range(6):
            a = bi * (math.pi / 3.0)
            add_bolt(f"BrgBolt_{sx}_{bi}", (sx * 1.58, math.cos(a) * 0.40, 0.98 + math.sin(a) * 0.40), m_steel, radius=0.04, height=0.03, rot=(0, math.radians(90), 0))
    # Front- & Rück-Bolzen
    for sy in (-1.42, 1.42):
        for bx in (-1.15, -0.58, 0.58, 1.15):
            add_bolt(f"BodyBolt_{sy}_{bx}", (bx, sy, 0.58), m_steel, radius=0.042, height=0.03, rot=(math.radians(90), 0, 0))
            add_bolt(f"BodyBoltHi_{sy}_{bx}", (bx, sy, 1.32), m_steel, radius=0.042, height=0.03, rot=(math.radians(90), 0, 0))

    # OFFENER gelber 10-eckiger Riesentrichter mit Wandstärke + Klemmbacken + Cyan-Leuchtring
    add_cyl("HopperCollar", 1.16, 0.22, (0, 0, 1.62), m_dark, verts=10, bevel=0.02)
    add_hollow_frustum("HopperOuter", 1.08, 1.68, 0.14, 0.86, (0, 0, 2.02), m_yellow, verts=10)
    add_hollow_frustum("HopperRimMetal", 1.66, 1.72, 0.17, 0.12, (0, 0, 2.46), m_blue_rib, verts=10)
    add_torus("HopperGlowRim", 1.63, 0.050, (0, 0, 2.52), m_cyan, major_seg=24, minor_seg=6)
    # 8 Halteklammern unten am Trichter
    for i in range(8):
        a = i * (2.0 * math.pi / 8.0)
        cx, cy = math.cos(a) * 1.13, math.sin(a) * 1.13
        add_box(f"HopperClamp_{i}", (0.18, 0.16, 0.26), (cx, cy, 1.68), m_steel, bevel=0.015, rot=(0, 0, a))
        add_bolt(f"ClampBolt_{i}", (math.cos(a) * 1.22, math.sin(a) * 1.22, 1.68), m_dark, radius=0.03, height=0.025, rot=(0, math.radians(90), a))

    # Sichtbare gegenläufige ZAHNWALZEN im offenen Trichter!
    for sy_off in (-0.34, 0.34):
        add_cyl(f"Shaft_{sy_off}", 0.17, 1.95, (0, sy_off, 1.90), m_dark, verts=10, rot=(0, math.radians(90), 0), bevel=0.0)
        for ix in range(-3, 4):
            ang_off = math.radians(22 * (ix % 2) + (15 if sy_off > 0 else 0))
            add_cyl(f"Tooth_{sy_off}_{ix}", 0.27, 0.11, (ix * 0.24, sy_off, 1.90), m_steel, verts=7, rot=(ang_off, math.radians(90), 0), bevel=0.0)

    # Schräges Bedienpult vorn (-Y -> +Z in Three.js)
    add_box("ControlBox", (1.16, 0.42, 0.80), (-0.72, -1.52, 0.96), m_dark, bevel=0.03, rot=(math.radians(-10), 0, 0))
    add_box("ScreenFrame", (0.72, 0.08, 0.40), (-0.86, -1.72, 1.07), m_steel, bevel=0.01, rot=(math.radians(-10), 0, 0))
    # LCD-Fläche mit Textur
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(-0.86, -1.765, 1.07), rotation=(math.radians(80), 0, 0))
    scr = bpy.context.active_object
    scr.name = "Screen"
    scr.scale = (0.64, 0.33, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ensure_disc_uv(scr, axis="Z")
    scr.data.materials.append(m_screen)
    set_auto_smooth(scr, smooth=False)
    # Kleines Manometer neben dem Screen
    add_gauge("CtrlGauge", 0.11, 0.05, (-0.34, -1.73, 1.07), (math.radians(80), 0, 0), m_dark, m_steel, m_gauge)
    # 3 dicke Druckknöpfe
    add_cyl("BtnRed", 0.072, 0.08, (-1.04, -1.74, 0.75), m_red, verts=10, rot=(math.radians(80), 0, 0), bevel=0.01)
    add_cyl("BtnYel", 0.072, 0.08, (-0.82, -1.74, 0.75), m_yellow, verts=10, rot=(math.radians(80), 0, 0), bevel=0.01)
    add_cyl("BtnGrn", 0.072, 0.08, (-0.60, -1.74, 0.75), m_green, verts=10, rot=(math.radians(80), 0, 0), bevel=0.01)

    # Ausgabeschacht vorn rechts (-Y)
    add_box("OutputChute", (1.02, 0.62, 0.56), (0.38, -1.62, 0.72), m_dark, bevel=0.03)
    add_box("ChuteLip", (1.12, 0.10, 0.64), (0.38, -1.89, 0.72), m_steel, bevel=0.015)

    # Geschwungenes geflanschtes Abluftrohr hinten links
    add_pipe_curve(
        "ExhaustPipe",
        [(-1.32, 0.90, 1.15), (-1.62, 0.92, 1.48), (-1.62, 1.05, 2.65), (-1.42, 1.05, 3.12)],
        0.18,
        m_steel,
        bevel_res=1,
    )
    add_cyl("ExhaustFlange1", 0.25, 0.10, (-1.62, 0.96, 1.98), m_dark, verts=12, bevel=0.01)
    add_cyl("ExhaustFlange2", 0.25, 0.10, (-1.62, 1.05, 2.60), m_dark, verts=12, bevel=0.01)
    add_cyl("ExhaustCap", 0.26, 0.14, (-1.40, 1.05, 3.18), m_dark, verts=12, bevel=0.015)

    bake_ao_and_wear(ao_dist=0.55, ao_strength=0.50, wear_strength=0.14)
    join_group_by_material(parent_obj=None)
    export_asset("shredder")


# ---------------------------------------------------------------------------
# 3. SAMMEL-BOT (Ziel: <= 6000 tris, erhält Node 'Beacon')
# ---------------------------------------------------------------------------

def build_collector_bot():
    """Süßer Low-Poly-Sammelroboter nach concept_collector_bot.png (Front = +Y in Blender)."""
    clear_scene()
    m_teal = make_mat("BotTeal", (0.14, 0.56, 0.76, 1.0), roughness=0.38, metallic=0.22)
    m_orange = make_mat("BotOrange", (0.90, 0.44, 0.08, 1.0), roughness=0.40, metallic=0.18)
    m_dark = make_mat("BotDark", (0.14, 0.16, 0.19, 1.0), roughness=0.58, metallic=0.45)
    m_steel = make_mat("BotSteel", (0.56, 0.60, 0.66, 1.0), roughness=0.32, metallic=0.80)
    m_cyan = make_mat(
        "BotGlow",
        (0.18, 0.92, 1.0, 1.0),
        roughness=0.16,
        emission=(0.18, 0.92, 1.0, 1.0),
        emission_strength=1.35,
        use_vc=False,
    )
    m_beacon = make_mat(
        "BotBeacon",
        (0.18, 0.92, 1.0, 1.0),
        roughness=0.16,
        emission=(0.18, 0.92, 1.0, 1.0),
        emission_strength=1.40,
        use_vc=False,
    )

    # Chunky abgeschrägtes Haupt-Chassis
    body_pts = [
        (-0.34, 0.24), (0.34, 0.24), (0.40, 0.36), (0.40, 0.60),
        (0.28, 0.72), (-0.28, 0.72), (-0.40, 0.60), (-0.40, 0.36),
    ]
    add_extruded_profile_y("BotChassis", body_pts, 0.78, (0, -0.02, 0), m_teal, bevel=0.03, bevel_segs=1)
    # Orange Akzentstreifen oben & seitlich + Stoßstange vorn
    add_box("TopStripe", (0.30, 0.56, 0.06), (0, -0.04, 0.73), m_orange, bevel=0.015)
    add_box("FrontBumper", (0.34, 0.08, 0.14), (0, 0.38, 0.31), m_orange, bevel=0.015)
    for sx in (-1, 1):
        add_box(f"SideEar_{sx}", (0.10, 0.24, 0.22), (sx * 0.42, 0.04, 0.50), m_teal, bevel=0.02)
        add_cyl(f"EarHub_{sx}", 0.075, 0.06, (sx * 0.48, 0.04, 0.50), m_steel, verts=8, rot=(0, math.radians(90), 0), bevel=0.0)
        add_vent_louvers(f"SideVent_{sx}", (sx * 0.415, -0.22, 0.54), 3, 0.025, 0.02, 0.14, 0.035, "Z", m_dark)
        add_box(f"SidePlateOrg_{sx}", (0.04, 0.18, 0.14), (sx * 0.41, -0.20, 0.34), m_orange, bevel=0.01)
        for by in (-0.30, 0.24):
            add_bolt(f"BodyBolt_{sx}_{by}", (sx * 0.415, by, 0.64), m_steel, radius=0.022, height=0.018, rot=(0, math.radians(90), 0))

    # Tiefes dunkles Visier-Gehäuse + 2 leuchtende Cyan-Augen
    add_box("VisorFrame", (0.64, 0.12, 0.24), (0, 0.37, 0.50), m_dark, bevel=0.025)
    add_box("VisorOrgL", (0.08, 0.10, 0.12), (-0.35, 0.34, 0.50), m_orange, bevel=0.01)
    add_box("VisorOrgR", (0.08, 0.10, 0.12), (0.35, 0.34, 0.50), m_orange, bevel=0.01)
    for sx in (-0.15, 0.15):
        add_cyl(f"EyeRing_{sx}", 0.072, 0.04, (sx, 0.43, 0.50), m_steel, verts=12, rot=(math.radians(90), 0, 0), bevel=0.0)
        add_sphere(f"Eye_{sx}", 0.056, (sx, 0.445, 0.50), m_cyan, segs=12, rings=8)

    # Hintere orange Schrott-Ladewanne (Cargo-Hopper)
    add_box("CargoBase", (0.58, 0.30, 0.06), (0, -0.44, 0.34), m_teal, bevel=0.01)
    add_box("CargoBack", (0.60, 0.06, 0.24), (0, -0.56, 0.46), m_orange, bevel=0.012, rot=(math.radians(-16), 0, 0))
    for sx in (-0.28, 0.28):
        add_box(f"CargoSide_{sx}", (0.05, 0.30, 0.20), (sx, -0.44, 0.44), m_orange, bevel=0.01)

    # 4 dicke Profil-Räder mit orangen Felgen & Radbolzen
    for sx in (-0.46, 0.46):
        for sy in (-0.26, 0.26):
            add_cyl(f"Tire_{sx}_{sy}", 0.195, 0.16, (sx, sy, 0.20), m_dark, verts=12, rot=(0, math.radians(90), 0), bevel=0.015)
            # 6 grobe Profilstollen rund um den Reifen
            for ti in range(6):
                a = ti * (2.0 * math.pi / 6.0)
                ty = sy + math.cos(a) * 0.195
                tz = 0.20 + math.sin(a) * 0.195
                add_box(f"Tread_{sx}_{sy}_{ti}", (0.145, 0.058, 0.036), (sx, ty, tz), m_dark, bevel=0.0, rot=(a - math.pi * 0.5, 0, 0), auto_uv=False)
            add_cyl(f"Rim_{sx}_{sy}", 0.115, 0.175, (sx, sy, 0.20), m_orange, verts=10, rot=(0, math.radians(90), 0), bevel=0.01)
            add_bolt(f"Axle_{sx}_{sy}", (sx + (0.095 if sx > 0 else -0.095), sy, 0.20), m_steel, radius=0.042, height=0.03, rot=(0, math.radians(90), 0))

    # Stabile Gelenk-Hubarme + hohle orange Sammel-Schaufel vorn (+Y)
    for sx in (-0.22, 0.22):
        add_cyl(f"ArmPivot_{sx}", 0.055, 0.09, (sx, 0.39, 0.22), m_steel, verts=8, rot=(0, math.radians(90), 0), bevel=0.0)
        add_box(f"LiftArm_{sx}", (0.065, 0.22, 0.064), (sx, 0.455, 0.155), m_steel, bevel=0.008, rot=(math.radians(22), 0, 0))
    # Hohler U-Schaufel-Boden + Seitenwangen + Rückwand
    add_box("ScoopFloor", (0.76, 0.28, 0.048), (0, 0.67, 0.09), m_orange, bevel=0.01, rot=(math.radians(10), 0, 0))
    add_box("ScoopBack", (0.76, 0.055, 0.24), (0, 0.55, 0.18), m_orange, bevel=0.01, rot=(math.radians(-18), 0, 0))
    for sx in (-0.365, 0.365):
        add_box(f"ScoopSide_{sx}", (0.045, 0.28, 0.20), (sx, 0.66, 0.16), m_orange, bevel=0.008, rot=(math.radians(10), 0, 0))
    add_box("ScoopEdge", (0.77, 0.05, 0.03), (0, 0.80, 0.065), m_steel, bevel=0.005)

    # Abgewinkelte Antenne + Pflicht-Node 'Beacon'
    add_box("AntBase", (0.09, 0.09, 0.06), (-0.14, -0.06, 0.75), m_dark, bevel=0.01)
    add_cyl("Antenna", 0.025, 0.32, (-0.14, -0.14, 0.90), m_steel, verts=8, rot=(math.radians(22), 0, 0), bevel=0.0)
    add_sphere("Beacon", 0.072, (-0.14, -0.20, 1.05), m_beacon, segs=12, rings=8)

    bake_ao_and_wear(ao_dist=0.28, ao_strength=0.48, wear_strength=0.14)
    join_group_by_material(parent_obj=None, keep_names=("Beacon",))
    export_asset("collector_bot")


# ---------------------------------------------------------------------------
# 4. SCHMELZOFEN (Ziel: <= 6000 tris, Schornstein-Spitze bei z = 5.9!)
# ---------------------------------------------------------------------------

def build_furnace():
    """Glühender Schmelzofen (Haube nach -X, Schornstein-Top exakt bei z=5.9)."""
    clear_scene()
    img_hz = make_hazard_texture()
    img_fire = make_fire_texture()
    img_gauge = make_gauge_texture()

    m_iron = make_mat("FurnaceIron", (0.18, 0.19, 0.22, 1.0), roughness=0.56, metallic=0.68)
    m_steel = make_mat("FurnaceSteel", (0.50, 0.54, 0.59, 1.0), roughness=0.35, metallic=0.80)
    m_orange = make_mat("FurnaceOrange", (0.86, 0.33, 0.07, 1.0), roughness=0.42, metallic=0.22)
    m_hz = make_mat("FurnaceHazard", (1, 1, 1, 1), roughness=0.48, metallic=0.18, image=img_hz)
    m_fire = make_mat(
        "FurnaceFire",
        (1, 1, 1, 1),
        roughness=0.18,
        image=img_fire,
        emission_image=img_fire,
        emission_strength=1.55,
        use_vc=False,
    )
    m_gauge = make_mat("FurnaceGauge", (1, 1, 1, 1), roughness=0.25, image=img_gauge, use_vc=False)

    # Schwerer Sockel + Warnstreifen-Rand + Eck-Füße
    add_box("FurnaceBase", (2.42, 2.50, 0.20), (0, 0, 0.10), m_iron, bevel=0.03)
    add_hazard_skirt("FurnaceHazard", 2.34, 2.42, 0.22, (0, 0, 0.30), m_hz, bevel=0.02)
    for sx in (-1.04, 1.04):
        for sy in (-1.08, 1.08):
            add_box(f"CornerPost_{sx}_{sy}", (0.28, 0.28, 2.15), (sx, sy, 1.38), m_steel, bevel=0.025)
            add_bolt(f"PostBolt_{sx}_{sy}", (sx * 1.15, sy * 1.08, 0.55), m_iron, radius=0.045, height=0.03, rot=(0, math.radians(90), 0))

    # Kern + obere orange Hitzehaube + seitliche Panzerrippen
    add_box("FurnaceCore", (2.06, 2.14, 1.98), (0, 0, 1.38), m_iron, bevel=0.06)
    add_box("FurnaceMantle", (2.26, 2.34, 0.62), (0, 0, 2.26), m_orange, bevel=0.05)
    add_box("MantleTrim", (2.34, 2.42, 0.14), (0, 0, 2.54), m_iron, bevel=0.02)
    for sy in (-1.12, 1.12):
        add_vent_louvers(f"SideVent_{sy}", (0.0, sy, 1.25), 4, 1.10, 0.08, 0.10, 0.22, "Z", m_steel)
        add_box(f"SideGuard_{sy}", (1.30, 0.08, 0.20), (0.0, sy, 1.90), m_orange, bevel=0.015)

    # Überhängende Schmelzhaube links (-X) über dem Band + Stützen + Gluttextur
    add_box("SmeltHoodTop", (1.88, 1.92, 0.42), (-1.44, 0, 1.72), m_orange, bevel=0.05)
    add_box("SmeltHoodTrim", (1.96, 2.00, 0.16), (-1.44, 0, 1.48), m_iron, bevel=0.02)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(-1.44, 0, 1.39), rotation=(math.radians(180), 0, 0))
    hg = bpy.context.active_object
    hg.name = "SmeltCoreGlow"
    hg.scale = (1.55, 1.50, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ensure_disc_uv(hg, axis="Z")
    hg.data.materials.append(m_fire)
    set_auto_smooth(hg, smooth=False)
    # Schräge Hauben-Stützen
    for sy in (-0.72, 0.72):
        add_box(f"HoodStrut_{sy}", (0.68, 0.14, 0.14), (-1.28, sy, 2.02), m_steel, bevel=0.01, rot=(0, math.radians(-38), 0))

    # Feuerkammer-Öffnung (-X) mit Rahmen + Gluttextur + Eisengitter
    add_box("FireFrameTop", (0.24, 1.40, 0.18), (-1.06, 0, 1.38), m_orange, bevel=0.02)
    add_box("FireFrameBot", (0.28, 1.44, 0.16), (-1.08, 0, 0.46), m_steel, bevel=0.02)
    for sy in (-0.64, 0.64):
        add_box(f"FireFrameSide_{sy}", (0.24, 0.16, 0.92), (-1.06, sy, 0.92), m_orange, bevel=0.02)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(-1.045, 0, 0.92), rotation=(0, math.radians(-90), 0))
    fg = bpy.context.active_object
    fg.name = "FireOpening"
    fg.scale = (0.82, 1.12, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ensure_disc_uv(fg, axis="Z")
    fg.data.materials.append(m_fire)
    set_auto_smooth(fg, smooth=False)
    for sy in (-0.36, -0.12, 0.12, 0.36):
        add_cyl(f"Grate_{sy}", 0.036, 0.88, (-1.11, sy, 0.92), m_iron, verts=8, bevel=0.0)

    # Seitliches Gasrohr + Manometer (+X / -Y Seite gut sichtbar)
    add_pipe_curve("SidePipe", [(1.08, -0.68, 0.85), (1.30, -0.68, 0.85), (1.30, -0.68, 2.05), (0.95, -0.68, 2.28)], 0.085, m_steel, bevel_res=1)
    add_gauge("FurnaceGauge", 0.17, 0.08, (1.10, -0.20, 1.50), (0, math.radians(90), 0), m_iron, m_steel, m_gauge)

    # Konischer Schornstein (Spitze exakt z = 5.90!) mit Hitzeringen & Funkenfänger-Krone
    add_cyl("ChimneyBase", 0.68, 0.34, (0.20, 0, 2.74), m_steel, verts=14, bevel=0.025)
    add_cone("Chimney", 0.54, 0.36, 2.95, (0.20, 0, 4.30), m_iron, verts=14, bevel=0.02)
    for z_ring, r_maj in ((3.25, 0.49), (4.20, 0.43), (5.15, 0.39)):
        add_torus(f"HeatRing_{z_ring}", r_maj, 0.055, (0.20, 0, z_ring), m_orange, major_seg=18, minor_seg=6)
    add_cyl("ChimneyCrown", 0.44, 0.18, (0.20, 0, 5.81), m_orange, verts=14, bevel=0.02)

    bake_ao_and_wear(ao_dist=0.65, ao_strength=0.48, wear_strength=0.14)
    join_group_by_material(parent_obj=None)
    export_asset("furnace")


# ---------------------------------------------------------------------------
# 5. HYDRAULIK-SCHROTTPRESSE (Ziel: <= 6000 tris, erhält Node 'PressHead')
# ---------------------------------------------------------------------------

def build_press():
    """Hydraulik-Schrottpresse mit beweglichem Stempel 'PressHead' (+ Kind 'PressPiston')."""
    clear_scene()
    img_hz = make_hazard_texture()
    img_gauge = make_gauge_texture()

    m_blue = make_mat("PressBlue", (0.14, 0.40, 0.72, 1.0), roughness=0.40, metallic=0.30)
    m_yellow = make_mat("PressYellow", (0.90, 0.68, 0.06, 1.0), roughness=0.38, metallic=0.20)
    m_dark = make_mat("PressDark", (0.14, 0.16, 0.19, 1.0), roughness=0.52, metallic=0.64)
    m_steel = make_mat("PressSteel", (0.58, 0.62, 0.68, 1.0), roughness=0.24, metallic=0.88)
    m_red = make_mat("PressRed", (0.82, 0.16, 0.14, 1.0), roughness=0.36, metallic=0.25)
    m_brass = make_mat("PressBrass", (0.78, 0.60, 0.22, 1.0), roughness=0.30, metallic=0.82)
    m_hz = make_mat("PressHazard", (1, 1, 1, 1), roughness=0.48, metallic=0.18, image=img_hz)
    m_gauge = make_mat("PressGauge", (1, 1, 1, 1), roughness=0.25, image=img_gauge, use_vc=False)

    # Sockel mit Warnstreifen-Rand + Amboss (Oberkante ~ 0.72 für baleMesh)
    add_box("PressBase", (2.64, 2.42, 0.18), (0, 0, 0.09), m_dark, bevel=0.03)
    add_hazard_skirt("PressHazard", 2.58, 2.36, 0.22, (0, 0, 0.27), m_hz, bevel=0.02)
    add_box("AnvilBase", (1.66, 1.56, 0.26), (0, 0, 0.50), m_dark, bevel=0.03)
    add_box("AnvilPlate", (1.52, 1.44, 0.10), (0, 0, 0.67), m_steel, bevel=0.015)
    # Vordere gelbe Laderampe (-Y in Blender -> +Z in Three.js)
    add_box("LoadLip", (1.56, 0.42, 0.14), (0, -1.24, 0.38), m_yellow, bevel=0.02, rot=(math.radians(16), 0, 0))
    for sx in (-1.14, 1.14):
        for sy in (-1.02, 1.02):
            add_bolt(f"BaseBolt_{sx}_{sy}", (sx, sy, 0.40), m_steel, radius=0.048, height=0.03)

    # Zwei schwere blaue Seiten-Pfeiler + Führungsschienen + Eck-Knotenbleche
    for sx in (-1.05, 1.05):
        add_box(f"Pillar_{sx}", (0.46, 0.78, 2.74), (sx, 0, 1.66), m_blue, bevel=0.04)
        add_box(f"GuideRail_{sx}", (0.09, 0.26, 2.30), (sx * 0.79, 0, 1.66), m_steel, bevel=0.01)
        add_box(f"FootGusset_{sx}", (0.28, 0.96, 0.34), (sx, 0, 0.54), m_dark, bevel=0.02)
        for bz in (0.95, 1.65, 2.35):
            add_bolt(f"PilBolt_{sx}_{bz}", (sx, -0.40, bz), m_steel, radius=0.04, height=0.025, rot=(math.radians(90), 0, 0))

    # Schwerer Querträger oben + gelbe Haube + Kran-Ösen
    add_box("TopBridge", (2.68, 0.96, 0.52), (0, 0, 3.08), m_blue, bevel=0.045)
    add_box("TopCrown", (2.74, 1.02, 0.14), (0, 0, 3.38), m_yellow, bevel=0.02)
    for sx in (-0.98, 0.98):
        add_torus(f"LiftLug_{sx}", 0.11, 0.03, (sx, 0, 3.52), m_dark, rot=(math.radians(90), 0, 0), major_seg=12, minor_seg=5)

    # Stufiger Hydraulikzylinder oben mit Flanschringen & Schrauben
    add_cyl("HydroFlangeBot", 0.44, 0.12, (0, 0, 3.48), m_dark, verts=16, bevel=0.015)
    add_cyl("HydroCyl", 0.33, 0.70, (0, 0, 3.80), m_yellow, verts=16, bevel=0.02)
    add_cyl("HydroCapTop", 0.38, 0.14, (0, 0, 4.10), m_dark, verts=16, bevel=0.02)
    for bi in range(6):
        a = bi * (math.pi / 3.0)
        add_bolt(f"CylBolt_{bi}", (math.cos(a) * 0.32, math.sin(a) * 0.32, 4.18), m_steel, radius=0.03, height=0.025)

    # Roter seitlicher Drucktank mit Haltebändern, Ventil & 2 Hydraulikschläuchen!
    add_box("TankPedestal", (0.58, 0.62, 0.28), (1.52, 0, 0.24), m_dark, bevel=0.02)
    add_cyl("PressureTank", 0.26, 1.18, (1.52, 0, 0.98), m_red, verts=14, bevel=0.035)
    for sz in (0.68, 1.28):
        add_box(f"TankStrap_{sz}", (0.64, 0.56, 0.08), (1.40, 0, sz), m_dark, bevel=0.01)
    add_cyl("TankValve", 0.08, 0.16, (1.52, 0, 1.62), m_brass, verts=10, bevel=0.0)
    add_pipe_curve("HydroHose1", [(1.52, 0.08, 1.68), (1.52, 0.08, 3.68), (1.36, 0.08, 3.84), (0.34, 0.08, 3.84)], 0.042, m_dark, bevel_res=1)
    add_pipe_curve("HydroHose2", [(1.52, -0.10, 1.56), (1.64, -0.10, 2.25), (1.64, -0.10, 3.48), (1.42, -0.10, 3.62), (0.34, -0.10, 3.62)], 0.034, m_steel, bevel_res=1)

    # Manometer am rechten Pfeiler vorn
    add_gauge("PressGauge", 0.16, 0.07, (1.05, -0.41, 2.12), (math.radians(90), 0, 0), m_dark, m_steel, m_gauge)

    # Beweglicher Stempel: Pflicht-Node 'PressHead' (+ Kind 'PressPiston')
    head = add_box("PressHead", (1.52, 1.34, 0.30), (0, 0, 1.85), m_yellow, bevel=0.03)
    striker = add_box("PressStriker", (1.58, 1.40, 0.12), (0, 0, 1.66), m_dark, bevel=0.015)
    parent_keep(striker, head)
    for sx in (-0.79, 0.79):
        shoe = add_box(f"GuideShoe_{sx}", (0.16, 0.38, 0.34), (sx, 0, 1.86), m_steel, bevel=0.015)
        parent_keep(shoe, head)
    piston = add_cyl("PressPiston", 0.17, 1.28, (0, 0, 2.55), m_steel, verts=14, bevel=0.01)
    parent_keep(piston, head)
    collar = add_cyl("PistonCollar", 0.24, 0.12, (0, 0, 2.04), m_dark, verts=12, bevel=0.01)
    parent_keep(collar, head)

    bake_ao_and_wear(ao_dist=0.55, ao_strength=0.48, wear_strength=0.14)
    # Erst statische Root-Objekte mergen, dann PressHead-Untergruppe mergen
    join_group_by_material(parent_obj=None, keep_names=("PressHead",))
    join_group_by_material(parent_obj=head)
    export_asset("press")


# ---------------------------------------------------------------------------
# 6. ÜBERKOPF-KRAN + GREIFER (Ziel: <= 6000 tris, CraneTrolley/CraneCable/CraneClaw)
# ---------------------------------------------------------------------------

def build_crane_claw():
    """Überkopf-Kran mit Laufkatze 'CraneTrolley', Seil 'CraneCable' und Greifer 'CraneClaw'."""
    clear_scene()
    img_hz = make_hazard_texture()

    m_yellow = make_mat("CraneYellow", (0.90, 0.68, 0.06, 1.0), roughness=0.38, metallic=0.20)
    m_blue = make_mat("CraneBlue", (0.14, 0.40, 0.72, 1.0), roughness=0.40, metallic=0.28)
    m_dark = make_mat("CraneDark", (0.14, 0.16, 0.19, 1.0), roughness=0.50, metallic=0.64)
    m_orange = make_mat("CraneOrange", (0.90, 0.42, 0.08, 1.0), roughness=0.38, metallic=0.20)
    m_steel = make_mat("CraneSteel", (0.64, 0.68, 0.74, 1.0), roughness=0.28, metallic=0.84)
    m_hz = make_mat("CraneHazard", (1, 1, 1, 1), roughness=0.46, metallic=0.18, image=img_hz)
    m_light = make_mat(
        "CraneLightGlow",
        (1.0, 0.86, 0.22, 1.0),
        roughness=0.18,
        metallic=0.05,
        emission=(1.0, 0.80, 0.14, 1.0),
        emission_strength=1.35,
        use_vc=False,
    )

    # 1. Laufkatze 'CraneTrolley' bei Ursprung (0, 0, 0)
    trolley = add_box("CraneTrolley", (2.18, 1.56, 0.54), (0, 0, 0.0), m_yellow, bevel=0.035)
    # Warnstreifen-Blenden vorn & hinten (echte Textur statt schwebender Rauten!)
    for side, sy in (("F", -0.79), ("B", 0.79)):
        hz_band = add_hazard_skirt(f"TrolleyHz_{side}", 1.96, 0.045, 0.28, (0, sy, 0.0), m_hz, bevel=0.008)
        parent_keep(hz_band, trolley)

    # Blaue Seitenwangen mit Eck-Schrauben
    for tag, sx in (("L", -1.14), ("R", 1.14)):
        cheek = add_box(f"TrolleyCheek_{tag}", (0.16, 1.72, 0.62), (sx, 0, 0.02), m_blue, bevel=0.025)
        parent_keep(cheek, trolley)
        for sy in (-0.64, 0.0, 0.64):
            b = add_bolt(f"CheekBolt_{tag}_{sy}", (sx + (0.088 if sx > 0 else -0.088), sy, -0.14), m_steel, radius=0.038, height=0.025, rot=(0, math.radians(90), 0))
            parent_keep(b, trolley)

    # 4 geflanschte Laufrollen oben
    for sx in (-1.12, 1.12):
        for sy in (-0.56, 0.56):
            w = add_cyl(f"Wheel_{sx}_{sy}", 0.19, 0.16, (sx, sy, 0.27), m_dark, verts=12, rot=(0, math.radians(90), 0), bevel=0.01)
            parent_keep(w, trolley)
            hb = add_cyl(f"WheelHub_{sx}_{sy}", 0.085, 0.20, (sx, sy, 0.27), m_steel, verts=8, rot=(0, math.radians(90), 0), bevel=0.0)
            parent_keep(hb, trolley)

    # Unterrahmen + gerippte Seilwinde + Antriebsmotor mit Kühlrippen + Warnleuchte
    under = add_box("TrolleyUnderFrame", (1.66, 1.24, 0.14), (0, 0, -0.28), m_dark, bevel=0.02)
    parent_keep(under, trolley)
    drum = add_cyl("TrolleyWinchDrum", 0.21, 0.84, (0, 0, -0.34), m_dark, verts=12, rot=(0, math.radians(90), 0), bevel=0.0)
    parent_keep(drum, trolley)
    for rx in (-0.28, -0.14, 0.0, 0.14, 0.28):
        coil = add_torus(f"DrumCoil_{rx}", 0.215, 0.025, (rx, 0, -0.34), m_steel, rot=(0, math.radians(90), 0), major_seg=12, minor_seg=5)
        parent_keep(coil, trolley)
    collar = add_cyl("TrolleyWinchCollar", 0.16, 0.16, (0, 0, -0.45), m_yellow, verts=10, bevel=0.01)
    parent_keep(collar, trolley)

    motor = add_cyl("TrolleyMotor", 0.20, 0.56, (0.48, 0, 0.43), m_dark, verts=12, rot=(0, math.radians(90), 0), bevel=0.015)
    parent_keep(motor, trolley)
    for fx in (0.30, 0.42, 0.54, 0.66):
        fin = add_cyl(f"MotorFin_{fx}", 0.23, 0.032, (fx, 0, 0.43), m_steel, verts=12, rot=(0, math.radians(90), 0), bevel=0.0)
        parent_keep(fin, trolley)
    conduit = add_pipe_curve("MotorCable", [(0.20, 0, 0.43), (-0.05, 0, 0.45), (-0.12, 0, 0.26)], 0.032, m_dark, bevel_res=1)
    parent_keep(conduit, trolley)

    bbase = add_cyl("BeaconBase", 0.12, 0.10, (-0.62, 0, 0.32), m_dark, verts=10, bevel=0.01)
    parent_keep(bbase, trolley)
    bcage = add_torus("BeaconCage", 0.105, 0.016, (-0.62, 0, 0.44), m_steel, major_seg=12, minor_seg=4)
    parent_keep(bcage, trolley)
    beacon = add_sphere("TrolleyBeacon", 0.088, (-0.62, 0, 0.44), m_light, segs=12, rings=8)
    parent_keep(beacon, trolley)

    # 2. Ausfahrbares Stahlseil 'CraneCable' (Pivot exakt bei z = -0.42!)
    cable_top_z = -0.42
    cable_len = 1.75
    cable = add_cyl("CraneCable", 0.072, cable_len, (0, 0, cable_top_z), m_steel, verts=10, bevel=0.0)
    for v in cable.data.vertices:
        v.co.z -= cable_len * 0.5
    cable.data.update()

    # 3. Kräftiger 3-Klauen-Industrie-Greifer 'CraneClaw' (Pivot exakt bei z = -2.35!)
    claw_z = -2.35
    claw = add_cyl("CraneClaw", 0.44, 0.46, (0, 0, claw_z), m_dark, verts=12, bevel=0.025)
    cap_top = add_cyl("ClawCapTop", 0.38, 0.18, (0, 0, claw_z + 0.26), m_orange, verts=12, bevel=0.02)
    parent_keep(cap_top, claw)
    shackle = add_cyl("ClawShackle", 0.14, 0.22, (0, 0, claw_z + 0.42), m_steel, verts=8, bevel=0.01)
    parent_keep(shackle, claw)
    hub_band = add_torus("ClawBand", 0.44, 0.032, (0, 0, claw_z + 0.06), m_yellow, major_seg=14, minor_seg=5)
    parent_keep(hub_band, claw)

    # Leuchtender Arbeitsscheinwerfer nach unten
    lamp_rim = add_torus("ClawLampRim", 0.23, 0.045, (0, 0, claw_z - 0.24), m_steel, major_seg=14, minor_seg=5)
    parent_keep(lamp_rim, claw)
    work_light = add_cyl("ClawWorkLight", 0.20, 0.07, (0, 0, claw_z - 0.23), m_light, verts=12, bevel=0.0)
    parent_keep(work_light, claw)

    # 3 kräftige Hydraulik-Klauen (0°, 120°, 240°)
    for i in range(3):
        ang = i * (2.0 * math.pi / 3.0)
        ca, sa = math.cos(ang), math.sin(ang)

        def polar(r, dz):
            return (r * ca, r * sa, claw_z + dz)

        pv = add_cyl(f"ClawPivot_{i}", 0.115, 0.26, polar(0.39, -0.05), m_dark, verts=8, rot=(math.radians(90), 0, ang), bevel=0.0)
        parent_keep(pv, claw)
        upper = add_box(f"ClawArm_{i}", (0.70, 0.20, 0.18), polar(0.62, -0.24), m_orange, bevel=0.02, rot=(0, math.radians(37), ang))
        parent_keep(upper, claw)
        # Mini-Hydraulikzylinder über jedem Oberarm!
        hyd = add_cyl(f"ClawHyd_{i}", 0.045, 0.48, polar(0.60, -0.06), m_steel, verts=8, rot=(0, math.radians(122), ang), bevel=0.0)
        parent_keep(hyd, claw)
        elbow = add_cyl(f"ClawElbow_{i}", 0.11, 0.25, polar(0.86, -0.43), m_steel, verts=8, rot=(math.radians(90), 0, ang), bevel=0.0)
        parent_keep(elbow, claw)
        lower = add_box(f"ClawFinger_{i}", (0.16, 0.18, 0.62), polar(0.75, -0.71), m_dark, bevel=0.018, rot=(0, math.radians(22), ang))
        parent_keep(lower, claw)
        tip = add_cone(f"ClawTip_{i}", 0.09, 0.02, 0.30, polar(0.57, -1.07), m_orange, verts=6, rot=(0, math.radians(-146), ang), bevel=0.0)
        set_auto_smooth(tip, smooth=False)
        parent_keep(tip, claw)

    bake_ao_and_wear(ao_dist=0.50, ao_strength=0.48, wear_strength=0.14)
    join_group_by_material(parent_obj=trolley)
    join_group_by_material(parent_obj=claw)
    export_asset("crane_claw")


if __name__ == "__main__":
    build_vacuum_cannon()
    build_shredder()
    build_collector_bot()
    build_furnace()
    build_press()
    build_crane_claw()
    print("[DONE] Alle 6 Hero-Assets erfolgreich generiert.")
