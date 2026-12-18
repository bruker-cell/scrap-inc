"""
Headless Blender 4.x Script: Optimiert rohe .glb-Dateien (z. B. aus Tripo3D,
Meshy oder Sketchfab) für SCHROTTWERK.

Schritte:
  1. Importiert <input.glb>
  2. Reduziert Dreiecke per DECIMATE-Modifier bis zum Zielwert (--tris)
  3. Zentriert das Modell in X/Y mit Unterkante bei z = 0
  4. Skaliert optional auf eine Zielhöhe (--height)
  5. Skaliert große gepackte Texturen (> --max-tex, Standard 512 px) herunter
  6. Exportiert eine kompakte .glb-Datei

Aufruf:
  blender --background --python tools/blender/optimize_glb.py -- \\
    <input.glb> <output.glb> [--tris 3500] [--height 1.8] [--max-tex 512]
"""

import argparse
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(
        description="Optimiert eine .glb-Datei in Blender 4 (Decimate, Ausrichtung, Textur-Resize)."
    )
    parser.add_argument("input", help="Pfad zur Eingabe-.glb")
    parser.add_argument("output", help="Pfad zur Ausgabe-.glb")
    parser.add_argument(
        "--tris",
        type=int,
        default=3500,
        help="Maximale Ziel-Dreiecksanzahl (Standard: 3500, 0 = kein Decimate)",
    )
    parser.add_argument(
        "--height",
        type=float,
        default=None,
        help="Optionale Zielhöhe in Metern (z. B. 1.8)",
    )
    parser.add_argument(
        "--max-tex",
        type=int,
        default=512,
        help="Maximale Textur-Kantenlänge in Pixeln (Standard: 512, 0 = unverändert)",
    )
    return parser.parse_args(argv)


def get_mesh_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def count_triangles(meshes):
    total = 0
    for obj in meshes:
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def decimate_meshes(meshes, target_tris):
    if target_tris <= 0:
        return

    # Make shared mesh datablocks single-user before applying modifiers
    seen_data = set()
    for obj in meshes:
        if obj.data in seen_data:
            obj.data = obj.data.copy()
        seen_data.add(obj.data)

    for _pass in range(2):
        current_tris = count_triangles(meshes)
        if current_tris <= target_tris:
            break

        ratio = max(0.01, min(1.0, target_tris / float(current_tris)))
        for obj in meshes:
            obj.data.calc_loop_triangles()
            if len(obj.data.loop_triangles) < 12:
                continue

            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj

            mod = obj.modifiers.new(name="OptimizeDecimate", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=mod.name)

        after_tris = count_triangles(meshes)
        if after_tris <= int(target_tris * 1.05):
            break


def compute_world_bounds(meshes):
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for obj in meshes:
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    return (min(xs), max(xs)), (min(ys), max(ys)), (min(zs), max(zs))


def align_and_scale(meshes, target_height):
    (min_x, max_x), (min_y, max_y), (min_z, max_z) = compute_world_bounds(meshes)
    center_x = (min_x + max_x) * 0.5
    center_y = (min_y + max_y) * 0.5
    current_height = max_z - min_z

    scale_factor = 1.0
    if target_height is not None and target_height > 0 and current_height > 1e-6:
        scale_factor = target_height / current_height

    roots = [obj for obj in bpy.context.scene.objects if obj.parent is None]
    pivot = bpy.data.objects.new("OptimizePivot", None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.location = (center_x, center_y, min_z)
    bpy.context.view_layer.update()

    inv_pivot = pivot.matrix_world.inverted()
    for root in roots:
        root.parent = pivot
        root.matrix_parent_inverse = inv_pivot

    pivot.location = (0.0, 0.0, 0.0)
    pivot.scale = (scale_factor, scale_factor, scale_factor)
    bpy.context.view_layer.update()

    for root in roots:
        mw = root.matrix_world.copy()
        root.parent = None
        root.matrix_world = mw

    bpy.data.objects.remove(pivot, do_unlink=True)
    bpy.context.view_layer.update()
    return compute_world_bounds(meshes)


def downscale_textures(max_tex):
    if max_tex <= 0:
        return 0

    resized = 0
    for img in bpy.data.images:
        if img.type in {"RENDER_RESULT", "COMPOSITING"}:
            continue
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            continue
        if max(w, h) <= max_tex:
            continue

        scale = max_tex / float(max(w, h))
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        img.scale(new_w, new_h)
        # Re-pack so glTF exporter uses the resized pixel buffer
        img.pack()
        resized += 1
        print(f"  [TEX] {img.name}: {w}x{h} -> {new_w}x{new_h}")

    return resized


def main():
    args = parse_args()
    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)

    if not os.path.isfile(input_path):
        print(f"[ERROR] Eingabedatei nicht gefunden: {input_path}", file=sys.stderr)
        sys.exit(1)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=input_path)

    meshes = get_mesh_objects()
    if not meshes:
        print(f"[ERROR] Keine Meshes in {input_path} gefunden.", file=sys.stderr)
        sys.exit(1)

    tris_before = count_triangles(meshes)
    decimate_meshes(meshes, args.tris)
    tris_after = count_triangles(meshes)

    (min_x, max_x), (min_y, max_y), (min_z, max_z) = align_and_scale(meshes, args.height)
    resized_tex = downscale_textures(args.max_tex)

    out_dir = os.path.dirname(output_path)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_cameras=False,
        export_lights=False,
    )

    in_kb = os.path.getsize(input_path) / 1024.0
    out_kb = os.path.getsize(output_path) / 1024.0
    size_x = max_x - min_x
    size_y = max_y - min_y
    size_z = max_z - min_z

    print(
        f"[OK] {os.path.basename(input_path)} -> {output_path}\n"
        f"     Tris: {tris_before} -> {tris_after} (Ziel: {args.tris})\n"
        f"     Bounds: X[{min_x:.3f}, {max_x:.3f}] Y[{min_y:.3f}, {max_y:.3f}] Z[{min_z:.3f}, {max_z:.3f}] "
        f"(W={size_x:.3f}, D={size_y:.3f}, H={size_z:.3f})\n"
        f"     Texturen verkleinert: {resized_tex} (Max: {args.max_tex}px)\n"
        f"     Dateigröße: {in_kb:.1f} KB -> {out_kb:.1f} KB"
    )


if __name__ == "__main__":
    main()
