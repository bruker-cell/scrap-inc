"""
Headless Blender 4.x Script: Generiert 6 stilisierte, gefaste Low-Poly-Hero-Assets
für SCHROTTWERK im Can-'Em-All / Lost-Bitcoin-Stil und exportiert jeweils .blend + .glb.

Aufruf:
  blender --background --python tools/blender/build_hero_assets.py
"""
import math
import os
import bpy

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.45, metallic=0.15, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def add_bevel(obj, width=0.04, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def shade_auto(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def add_box(name, size, loc, mat, bevel=0.04, rot=(0, 0, 0), bevel_segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=bevel_segs)
    obj.data.materials.append(mat)
    shade_auto(obj)
    return obj


def add_cyl(name, radius, depth, loc, mat, verts=20, rot=(0, 0, 0), bevel=0.015, bevel_segs=2):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=bevel_segs)
    obj.data.materials.append(mat)
    shade_auto(obj)
    return obj


def add_cone(name, r1, r2, depth, loc, mat, verts=20, rot=(0, 0, 0), bevel=0.015, bevel_segs=2):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=bevel_segs)
    obj.data.materials.append(mat)
    shade_auto(obj)
    return obj


def add_torus(name, major_r, minor_r, loc, mat, rot=(0, 0, 0), major_seg=24, minor_seg=10):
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
    shade_auto(obj)
    return obj


def add_sphere(name, radius, loc, mat, segs=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    shade_auto(obj)
    return obj


def export_asset(name):
    blend_path = os.path.join(OUT_DIR, f"{name}.blend")
    glb_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"[OK] {name}: {glb_path} ({size_kb:.1f} KB)")


def build_vacuum_cannon():
    """Sauger-Kanone (in Blender Y-forward -> glTF -Z forward für Three.js Kamera)."""
    clear_scene()
    m_orange = make_mat("VacOrange", (0.95, 0.42, 0.08, 1.0), roughness=0.38, metallic=0.15)
    m_white = make_mat("VacWhite", (0.94, 0.94, 0.96, 1.0), roughness=0.32, metallic=0.10)
    m_dark = make_mat("VacDark", (0.14, 0.16, 0.19, 1.0), roughness=0.45, metallic=0.65)
    m_chrome = make_mat("VacChrome", (0.78, 0.82, 0.88, 1.0), roughness=0.22, metallic=0.88)
    m_cyan = make_mat("VacCyanGlow", (0.04, 0.72, 1.0, 1.0), roughness=0.15, metallic=0.1,
                      emission=(0.04, 0.78, 1.0, 1.0), emission_strength=1.8)
    m_glass = make_mat("VacGlass", (0.16, 0.24, 0.30, 1.0), roughness=0.12, metallic=0.1, alpha=0.42)

    # Hauptkörper (Y = vorne in Blender -> -Z in Three.js)
    add_box("BodyOrange", (0.30, 0.56, 0.22), (0, 0.0, -0.02), m_orange, bevel=0.045)
    add_box("TopCowlWhite", (0.26, 0.48, 0.14), (0, -0.02, 0.12), m_white, bevel=0.04)
    add_box("RearCap", (0.24, 0.10, 0.20), (0, -0.30, 0.02), m_dark, bevel=0.03)
    # Seitliche Lüftungsrippen
    for sx in (-0.155, 0.155):
        add_box(f"SideVent_{sx}", (0.03, 0.30, 0.08), (sx, -0.02, 0.02), m_dark, bevel=0.01)
    # Griff unten
    add_box("Grip", (0.10, 0.12, 0.22), (0, -0.14, -0.19), m_dark, bevel=0.025, rot=(math.radians(18), 0, 0))
    # Drucktank oben (kompaktere Chrom-Kappen)
    add_cyl("TankGlass", 0.095, 0.34, (0, -0.05, 0.24), m_glass, verts=20, rot=(math.radians(90), 0, 0), bevel=0.0)
    add_cyl("TankCapF", 0.098, 0.028, (0, 0.126, 0.24), m_chrome, verts=20, rot=(math.radians(90), 0, 0), bevel=0.006)
    add_cyl("TankCapB", 0.098, 0.028, (0, -0.226, 0.24), m_chrome, verts=20, rot=(math.radians(90), 0, 0), bevel=0.006)
    # Lauf + trichterförmige Düse nach vorn (+Y in Blender)
    add_cyl("Barrel", 0.11, 0.36, (0, 0.42, 0.03), m_dark, verts=22, rot=(math.radians(90), 0, 0), bevel=0.012)
    add_cone("Nozzle", 0.12, 0.175, 0.20, (0, 0.66, 0.03), m_dark, verts=24, rot=(math.radians(-90), 0, 0), bevel=0.012)
    # 3 leuchtende Cyan-Energieringe um den Lauf
    for idx, (y_pos, r_maj) in enumerate([(0.34, 0.122), (0.48, 0.126), (0.63, 0.155)]):
        add_torus(f"CyanRing_{idx}", r_maj, 0.022, (0, y_pos, 0.03), m_cyan, rot=(math.radians(90), 0, 0))
    # Leuchtender Mündungsring ganz vorn
    add_torus("MuzzleGlow", 0.175, 0.018, (0, 0.76, 0.03), m_cyan, rot=(math.radians(90), 0, 0))
    export_asset("vacuum_cannon")


def build_shredder():
    """Industrieller Riesentrichter-Schredder (Z-up in Blender -> Y-up in Three.js, Boden bei Z=0)."""
    clear_scene()
    m_blue = make_mat("ShredBlue", (0.14, 0.40, 0.72, 1.0), roughness=0.42, metallic=0.30)
    m_dark = make_mat("ShredDark", (0.12, 0.14, 0.17, 1.0), roughness=0.52, metallic=0.60)
    m_yellow = make_mat("ShredYellow", (0.96, 0.75, 0.08, 1.0), roughness=0.38, metallic=0.18)
    m_cyan = make_mat("ShredCyan", (0.20, 0.90, 1.0, 1.0), roughness=0.2, metallic=0.1,
                      emission=(0.18, 0.85, 1.0, 1.0), emission_strength=2.2)
    m_screen = make_mat("ShredScreen", (0.10, 0.85, 0.42, 1.0), roughness=0.2, metallic=0.1,
                        emission=(0.10, 0.85, 0.42, 1.0), emission_strength=1.4)
    m_pipe = make_mat("ShredPipe", (0.55, 0.59, 0.64, 1.0), roughness=0.35, metallic=0.78)
    m_red = make_mat("BtnRed", (0.88, 0.18, 0.15, 1.0), roughness=0.35)
    m_green = make_mat("BtnGreen", (0.18, 0.82, 0.38, 1.0), roughness=0.35)

    # Schwerer Sockel + Hauptgehäuse mit Fasen
    add_box("BasePlinth", (3.2, 3.2, 0.24), (0, 0, 0.12), m_dark, bevel=0.05)
    add_box("MainBody", (2.95, 2.95, 1.32), (0, 0, 0.88), m_blue, bevel=0.10)
    # Gelbe Warn-Schutzleisten an den Seiten
    add_box("HazardTrim", (3.04, 3.04, 0.18), (0, 0, 0.36), m_yellow, bevel=0.03)
    # Großer achteckiger/runder Riesentrichter oben
    add_cone("HopperOuter", 1.18, 1.72, 0.92, (0, 0, 1.98), m_yellow, verts=8, bevel=0.05)
    add_cyl("HopperThroat", 1.02, 0.30, (0, 0, 1.62), m_dark, verts=8, bevel=0.02)
    add_torus("HopperGlowRim", 1.66, 0.065, (0, 0, 2.44), m_cyan, major_seg=32, minor_seg=10)
    # Bedienpult vorn (-Y in Blender -> +Z in Three.js)
    add_box("ControlBox", (1.05, 0.38, 0.78), (-0.85, -1.55, 0.98), m_dark, bevel=0.04)
    add_box("Screen", (0.82, 0.05, 0.40), (-0.85, -1.74, 1.08), m_screen, bevel=0.01)
    add_cyl("Btn1", 0.075, 0.07, (-1.12, -1.75, 0.76), m_red, verts=12, rot=(math.radians(90), 0, 0), bevel=0.01)
    add_cyl("Btn2", 0.075, 0.07, (-0.85, -1.75, 0.76), m_yellow, verts=12, rot=(math.radians(90), 0, 0), bevel=0.01)
    add_cyl("Btn3", 0.075, 0.07, (-0.58, -1.75, 0.76), m_green, verts=12, rot=(math.radians(90), 0, 0), bevel=0.01)
    # Ausgabeschacht vorn
    add_box("OutputChute", (1.05, 0.65, 0.56), (0.10, -1.62, 0.72), m_dark, bevel=0.04)
    # Abluftrohr hinten links
    add_cyl("ExhaustPipe", 0.20, 2.8, (-1.15, 1.15, 1.75), m_pipe, verts=16, bevel=0.02)
    add_cyl("ExhaustCap", 0.28, 0.16, (-1.15, 1.15, 3.18), m_dark, verts=16, bevel=0.02)
    export_asset("shredder")


def build_collector_bot():
    """Süßer Low-Poly-Sammelroboter (Z-up in Blender -> Y-up in Three.js)."""
    clear_scene()
    m_teal = make_mat("BotTeal", (0.14, 0.62, 0.85, 1.0), roughness=0.35, metallic=0.25)
    m_orange = make_mat("BotOrange", (0.95, 0.48, 0.10, 1.0), roughness=0.38, metallic=0.2)
    m_dark = make_mat("BotDark", (0.14, 0.16, 0.19, 1.0), roughness=0.55, metallic=0.5)
    m_cyan = make_mat("BotGlow", (0.20, 0.95, 1.0, 1.0), roughness=0.15,
                      emission=(0.20, 0.95, 1.0, 1.0), emission_strength=2.5)

    # Abgerundetes Chassis
    add_box("BotBody", (0.86, 1.02, 0.44), (0, 0, 0.40), m_teal, bevel=0.09)
    add_box("BotStripe", (0.90, 0.62, 0.12), (0, -0.05, 0.40), m_orange, bevel=0.03)
    # 4 dicke Räder mit orangen Radkappen
    for sx in (-0.48, 0.48):
        for sy in (-0.32, 0.32):
            add_cyl(f"Wheel_{sx}_{sy}", 0.21, 0.14, (sx, sy, 0.21), m_dark, verts=16, rot=(0, math.radians(90), 0), bevel=0.02)
            add_cyl(f"Hub_{sx}_{sy}", 0.10, 0.16, (sx, sy, 0.21), m_orange, verts=12, rot=(0, math.radians(90), 0), bevel=0.01)
    # Front-Visier / leuchtende Augen (+Y = vorne)
    add_box("Visor", (0.62, 0.08, 0.16), (0, 0.50, 0.46), m_dark, bevel=0.02)
    for sx in (-0.16, 0.16):
        add_sphere(f"Eye_{sx}", 0.055, (sx, 0.54, 0.46), m_cyan)
    # Vordere Sammel-Schaufel
    add_box("Scoop", (0.78, 0.34, 0.07), (0, 0.64, 0.15), m_orange, bevel=0.02, rot=(math.radians(12), 0, 0))
    # Antenne + Leuchtkugel
    add_cyl("Antenna", 0.028, 0.40, (0, -0.22, 0.80), m_dark, verts=10, bevel=0.005)
    add_sphere("Beacon", 0.085, (0, -0.22, 1.02), m_cyan)
    export_asset("collector_bot")


def build_furnace():
    """Glühender Schmelzofen (Z-up in Blender -> Y-up in Three.js)."""
    clear_scene()
    m_iron = make_mat("FurnaceIron", (0.18, 0.19, 0.22, 1.0), roughness=0.58, metallic=0.68)
    m_orange = make_mat("FurnaceOrange", (0.88, 0.34, 0.08, 1.0), roughness=0.45, metallic=0.25)
    m_fire = make_mat("FurnaceFire", (1.0, 0.55, 0.08, 1.0), roughness=0.15,
                      emission=(1.0, 0.48, 0.05, 1.0), emission_strength=3.5)

    # Schwerer Ofenkörper + obere Hitzehaube
    add_box("FurnaceBase", (2.4, 2.5, 0.30), (0, 0, 0.15), m_iron, bevel=0.05)
    add_box("FurnaceCore", (2.1, 2.2, 2.2), (0, 0, 1.35), m_iron, bevel=0.10)
    add_box("FurnaceMantle", (2.25, 2.32, 0.65), (0, 0, 2.20), m_orange, bevel=0.07)
    # Überhängende Schmelzhaube nach links (-X) über das Band
    add_box("SmeltHood", (1.9, 1.9, 0.55), (-1.45, 0, 1.65), m_orange, bevel=0.07)
    add_box("SmeltCoreGlow", (1.6, 1.5, 0.22), (-1.45, 0, 1.32), m_fire, bevel=0.03)
    # Feuerkammer-Öffnung vorn/links
    add_box("FireOpening", (0.16, 1.1, 0.95), (-1.04, 0, 0.90), m_fire, bevel=0.02)
    for sy in (-0.32, 0.0, 0.32):
        add_cyl(f"Grate_{sy}", 0.04, 1.0, (-1.10, sy, 0.90), m_iron, verts=8, bevel=0.005)
    # Konischer Schornstein mit Hitzeringen
    add_cone("Chimney", 0.52, 0.34, 3.6, (0.2, 0, 4.1), m_iron, verts=16, bevel=0.03)
    for z_ring in (3.0, 4.1, 5.2):
        add_torus(f"HeatRing_{z_ring}", 0.46 - (z_ring - 3.0) * 0.04, 0.05, (0.2, 0, z_ring), m_orange, major_seg=20, minor_seg=8)
    export_asset("furnace")


def build_press():
    """Hydraulik-Schrottpresse mit benanntem beweglichem Stempel 'PressHead'."""
    clear_scene()
    m_blue = make_mat("PressBlue", (0.14, 0.42, 0.76, 1.0), roughness=0.40, metallic=0.35)
    m_yellow = make_mat("PressYellow", (0.96, 0.76, 0.08, 1.0), roughness=0.35, metallic=0.22)
    m_dark = make_mat("PressDark", (0.14, 0.16, 0.19, 1.0), roughness=0.50, metallic=0.65)
    m_chrome = make_mat("PressChrome", (0.82, 0.86, 0.92, 1.0), roughness=0.18, metallic=0.92)
    m_red = make_mat("PressRed", (0.85, 0.16, 0.14, 1.0), roughness=0.38, metallic=0.25)

    # Schwerer Sockel + Amboss
    add_box("PressBase", (2.6, 2.4, 0.28), (0, 0, 0.14), m_dark, bevel=0.05)
    add_box("PressTrim", (2.68, 2.48, 0.12), (0, 0, 0.28), m_yellow, bevel=0.02)
    add_box("Anvil", (1.6, 1.5, 0.46), (0, 0, 0.54), m_dark, bevel=0.05)
    # Zwei schwere Seiten-Pfeiler + Querträger oben
    for sx in (-1.05, 1.05):
        add_box(f"Pillar_{sx}", (0.44, 0.75, 2.85), (sx, 0, 1.65), m_blue, bevel=0.06)
    add_box("TopBridge", (2.65, 0.95, 0.55), (0, 0, 3.10), m_blue, bevel=0.07)
    # Hydraulik-Zylinder oben
    add_cyl("HydroCyl", 0.34, 0.85, (0, 0, 3.65), m_yellow, verts=20, bevel=0.03)
    # Seitlicher Drucktank (rot)
    add_cyl("PressureTank", 0.28, 1.25, (1.52, 0, 1.05), m_red, verts=16, bevel=0.04)
    # Beweglicher Stempel (benannt 'PressHead', damit main.js ihn vertikal animieren kann)
    head = add_box("PressHead", (1.56, 1.36, 0.38), (0, 0, 1.85), m_yellow, bevel=0.05)
    piston = add_cyl("PressPiston", 0.18, 1.25, (0, 0, 2.55), m_chrome, verts=16, bevel=0.01)
    piston.parent = head
    piston.matrix_parent_inverse = head.matrix_world.inverted()
    export_asset("press")


def build_crane_claw():
    """Überkopf-Kran mit Laufkatze 'CraneTrolley', Seil 'CraneCable' und 3-Klauen-Greifer 'CraneClaw'."""
    clear_scene()
    m_yellow = make_mat("CraneYellow", (0.96, 0.75, 0.08, 1.0), roughness=0.34, metallic=0.22)
    m_blue = make_mat("CraneBlue", (0.14, 0.42, 0.76, 1.0), roughness=0.38, metallic=0.32)
    m_dark = make_mat("CraneDark", (0.14, 0.16, 0.19, 1.0), roughness=0.48, metallic=0.65)
    m_orange = make_mat("CraneOrange", (0.95, 0.44, 0.08, 1.0), roughness=0.36, metallic=0.22)
    m_steel = make_mat("CraneSteel", (0.70, 0.74, 0.80, 1.0), roughness=0.28, metallic=0.85)
    m_light = make_mat("CraneLightGlow", (1.0, 0.88, 0.22, 1.0), roughness=0.15, metallic=0.05,
                       emission=(1.0, 0.82, 0.15, 1.0), emission_strength=2.8)

    def parent_keep(child, parent):
        child.parent = parent
        child.matrix_parent_inverse = parent.matrix_world.inverted()

    # 1. Industrieller gelb-schwarzer Laufkatzen-Schlitten oben bei z = 0
    trolley = add_box("CraneTrolley", (2.20, 1.60, 0.55), (0, 0, 0.0), m_yellow, bevel=0.05, bevel_segs=1)

    # Blaue Seitenwangen links/rechts
    for tag, sx in (("L", -1.14), ("R", 1.14)):
        cheek = add_box(f"TrolleyCheek_{tag}", (0.16, 1.72, 0.62), (sx, 0, 0.02), m_blue, bevel=0.035, bevel_segs=1)
        parent_keep(cheek, trolley)

    # Schwarze Laufrollen oben an den Wangen
    for sx in (-1.12, 1.12):
        for sy in (-0.58, 0.58):
            wheel = add_cyl(
                f"TrolleyWheel_{'L' if sx < 0 else 'R'}_{'F' if sy < 0 else 'B'}",
                0.19, 0.16, (sx, sy, 0.26), m_dark, verts=10, rot=(0, math.radians(90), 0), bevel=0.0
            )
            parent_keep(wheel, trolley)

    # Schwarze Warn-Akzentstreifen vorn und hinten
    for side, sy in (("F", -0.81), ("B", 0.81)):
        for idx, sx in enumerate((-0.56, 0.0, 0.56)):
            stripe = add_box(
                f"TrolleyHazard_{side}_{idx}",
                (0.28, 0.04, 0.36), (sx, sy, 0.0), m_dark, bevel=0.0, rot=(0, math.radians(22), 0)
            )
            for p in stripe.data.polygons:
                p.use_smooth = False
            parent_keep(stripe, trolley)

    # Unterrahmen + Seilwinde + Seilführung
    under_frame = add_box("TrolleyUnderFrame", (1.65, 1.24, 0.16), (0, 0, -0.28), m_dark, bevel=0.025, bevel_segs=1)
    parent_keep(under_frame, trolley)
    winch_drum = add_cyl("TrolleyWinchDrum", 0.22, 0.82, (0, 0, -0.34), m_dark, verts=12, rot=(0, math.radians(90), 0), bevel=0.0)
    parent_keep(winch_drum, trolley)
    winch_collar = add_cyl("TrolleyWinchCollar", 0.16, 0.18, (0, 0, -0.44), m_yellow, verts=10, bevel=0.0)
    parent_keep(winch_collar, trolley)

    # Antriebsmotor & gelbe Warnleuchte oben
    motor = add_cyl("TrolleyMotor", 0.21, 0.56, (0.48, 0, 0.42), m_dark, verts=10, rot=(0, math.radians(90), 0), bevel=0.0)
    parent_keep(motor, trolley)
    beacon_base = add_cyl("TrolleyBeaconBase", 0.11, 0.10, (-0.62, 0, 0.32), m_dark, verts=8, bevel=0.0)
    parent_keep(beacon_base, trolley)
    beacon = add_sphere("TrolleyBeacon", 0.09, (-0.62, 0, 0.44), m_light, segs=10, rings=6)
    parent_keep(beacon, trolley)

    # 2. Ausfahrbare Winde/Kabel-Stange (Ursprung oben bei z = -0.42 für sauberes vertikales Skalieren)
    cable_top_z = -0.42
    cable_len = 1.75
    cable = add_cyl("CraneCable", 0.068, cable_len, (0, 0, cable_top_z), m_steel, verts=10, bevel=0.0)
    for v in cable.data.vertices:
        v.co.z -= cable_len * 0.5
    cable.data.update()

    # 3. Markanter 3-Klauen-Industrie-Greifarm
    claw_z = -2.35
    claw = add_cyl("CraneClaw", 0.42, 0.46, (0, 0, claw_z), m_dark, verts=12, bevel=0.025, bevel_segs=1)

    claw_cap = add_cyl("ClawCapTop", 0.36, 0.16, (0, 0, claw_z + 0.25), m_orange, verts=12, bevel=0.015, bevel_segs=1)
    parent_keep(claw_cap, claw)
    shackle = add_cyl("ClawShackle", 0.13, 0.20, (0, 0, claw_z + 0.40), m_steel, verts=8, bevel=0.0)
    parent_keep(shackle, claw)

    # Leuchtender gelber Arbeitsscheinwerfer in der Mitte nach unten
    lamp_rim = add_torus("ClawLampRim", 0.22, 0.042, (0, 0, claw_z - 0.24), m_dark, major_seg=14, minor_seg=5)
    parent_keep(lamp_rim, claw)
    work_light = add_cyl("ClawWorkLight", 0.20, 0.08, (0, 0, claw_z - 0.23), m_light, verts=12, bevel=0.0)
    parent_keep(work_light, claw)

    # 3 angewinkelte Greifklauen (0°, 120°, 240°)
    for i in range(3):
        ang = i * (2.0 * math.pi / 3.0)
        ca, sa = math.cos(ang), math.sin(ang)

        def polar(r, dz):
            return (r * ca, r * sa, claw_z + dz)

        # Gelenk am Greiferkörper
        pivot = add_cyl(
            f"ClawPivot_{i}", 0.11, 0.24, polar(0.38, -0.05), m_dark,
            verts=8, rot=(math.radians(90), 0, ang), bevel=0.0
        )
        parent_keep(pivot, claw)

        # Oberer angewinkelter Arm (orange, nach außen + unten)
        upper = add_box(
            f"ClawArm_{i}", (0.68, 0.18, 0.16), polar(0.62, -0.24), m_orange,
            bevel=0.02, rot=(0, math.radians(37), ang), bevel_segs=1
        )
        parent_keep(upper, claw)

        # Knie-Gelenk / Bolzen (stahl)
        elbow = add_cyl(
            f"ClawElbow_{i}", 0.10, 0.23, polar(0.86, -0.43), m_steel,
            verts=8, rot=(math.radians(90), 0, ang), bevel=0.0
        )
        parent_keep(elbow, claw)

        # Untere Greifklaue (dunkelgrau, nach innen + unten)
        lower = add_box(
            f"ClawFinger_{i}", (0.14, 0.16, 0.62), polar(0.75, -0.71), m_dark,
            bevel=0.018, rot=(0, math.radians(22), ang), bevel_segs=1
        )
        parent_keep(lower, claw)

        # Orange Greifspitze ganz unten nach innen gerichtet
        tip = add_cone(
            f"ClawTip_{i}", 0.078, 0.018, 0.28, polar(0.57, -1.07), m_orange,
            verts=6, rot=(0, math.radians(-146), ang), bevel=0.0
        )
        for p in tip.data.polygons:
            p.use_smooth = False
        parent_keep(tip, claw)

    export_asset("crane_claw")


if __name__ == "__main__":
    build_vacuum_cannon()
    build_shredder()
    build_collector_bot()
    build_furnace()
    build_press()
    build_crane_claw()
    print("[DONE] Alle 6 Hero-Assets erfolgreich generiert.")
