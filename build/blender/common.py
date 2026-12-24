"""Blender（bpy）でずんだツアーズの船を作るための共通部品。

座標は Blender の Z 上・Y 前（艦首が +Y）。glTF に書き出すと three.js では Y 上・-Z 前になる。
単位は three.js 側と同じ（1 = 1m）。形と名前だけを作り、材質の見た目は three.js 側で名前を見て差し替える。
"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, Matrix

MATS: dict = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def mat(name, color=(0.5, 0.5, 0.5), metal=0.5, rough=0.5, emit=None):
    """名前付きの材質（three.js 側はこの名前で材質を差し替える）"""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 3.0
    MATS[name] = m
    return m


def obj_from_bmesh(bm, name, material, smooth=False, split_angle=35, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material is not None:
        me.materials.append(material)
    if bevel > 0:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = 1
        md.limit_method = "ANGLE"
        md.angle_limit = math.radians(30)
        md.harden_normals = False
    for p in me.polygons:
        p.use_smooth = True
    md = ob.modifiers.new("split", "EDGE_SPLIT")
    md.split_angle = math.radians(split_angle if not smooth else 60)
    return ob


def loft(stations, profile, name, material, cap=True, **kw):
    """断面 profile（(x, z) の正規化座標のリスト）を stations [(y, w, h, x0, z0), ...] に沿って並べた立体。
    w, h は断面の半幅・半高。w=0 なら尖った先端になる。"""
    bm = bmesh.new()
    rings = []
    for st in stations:
        y, w, h = st[0], st[1], st[2]
        x0 = st[3] if len(st) > 3 else 0.0
        z0 = st[4] if len(st) > 4 else 0.0
        if w == 0 and h == 0:
            rings.append([bm.verts.new((x0, y, z0))])     # 尖った先端
        else:
            rings.append([bm.verts.new((x0 + px * w, y, z0 + pz * h)) for px, pz in profile])
    n = len(profile)
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            elif len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap:
        if len(rings[0]) > 2:
            bm.faces.new(list(reversed(rings[0])))
        if len(rings[-1]) > 2:
            bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bmesh(bm, name, material, **kw)


def box(name, size, loc, material, rot=(0, 0, 0), taper=1.0, **kw):
    """直方体（taper で上面を縮める）"""
    sx, sy, sz = (s / 2 for s in size)
    bm = bmesh.new()
    vs = []
    for z in (-1, 1):
        k = taper if z > 0 else 1.0
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            vs.append(bm.verts.new((x * sx * k, y * sy * k, z * sz)))
    bm.faces.new(vs[3::-1])
    bm.faces.new(vs[4:])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((vs[i], vs[j], vs[4 + j], vs[4 + i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bmesh(bm, name, material, **kw)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def cylinder(name, r1, r2, depth, loc, material, axis="Y", seg=24, rot=None, open_ends=False, **kw):
    """円錐台。axis 方向に depth の長さ（r1 が負の側、r2 が正の側）"""
    bm = bmesh.new()
    a, b = [], []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        c, s = math.cos(t), math.sin(t)
        a.append(bm.verts.new((r1 * c, r1 * s, -depth / 2)))
        b.append(bm.verts.new((r2 * c, r2 * s, depth / 2)))
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((a[i], a[j], b[j], b[i]))
    if not open_ends:
        bm.faces.new(list(reversed(a)))
        bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bmesh(bm, name, material, smooth=True, **kw)
    ob.location = loc
    if rot is not None:
        ob.rotation_euler = rot
    elif axis == "Y":
        ob.rotation_euler = (-math.pi / 2, 0, 0)
    elif axis == "X":
        ob.rotation_euler = (0, math.pi / 2, 0)
    return ob


def torus(name, R, r, loc, material, axis="Y", seg=48, rseg=10, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=rseg, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    if axis == "Y":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.scale = scale
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def sphere(name, r, loc, material, scale=(1, 1, 1), seg=32, ring=16):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=ring, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def empty(name, loc):
    ob = bpy.data.objects.new(name, None)
    ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mirror_x(ob):
    md = ob.modifiers.new("mirror", "MIRROR")
    md.use_axis[0] = True
    # 鏡像は分割より先に
    bpy.context.view_layer.objects.active = ob
    while ob.modifiers[0].name != "mirror":
        bpy.ops.object.modifier_move_up(modifier="mirror")
    return ob


def ray_down(x, y, z_from=2000, exclude=()):
    """上から下へ光線を飛ばして、最初に当たった面の位置と法線を返す"""
    dg = bpy.context.evaluated_depsgraph_get()
    hit, loc, nor, _i, ob, _m = bpy.context.scene.ray_cast(dg, Vector((x, y, z_from)), Vector((0, 0, -1)))
    if hit and ob.name not in exclude:
        return loc, nor
    return None, None


def ray(origin, direction):
    dg = bpy.context.evaluated_depsgraph_get()
    hit, loc, nor, _i, ob, _m = bpy.context.scene.ray_cast(dg, Vector(origin), Vector(direction).normalized())
    return (loc, nor, ob) if hit else (None, None, None)


def join(objs, name):
    """同じ材質の部品をひとつにまとめる（描画回数を減らす）"""
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def export(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_apply=True,
                              export_yup=True, export_texcoords=True, export_normals=True,
                              export_materials="EXPORT", export_extras=False, export_cameras=False, export_lights=False)
    tris = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            me = ob.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)
            ob.evaluated_get(dg).to_mesh_clear()
    print(f"exported {path} ({path.stat().st_size / 1024:.0f} KiB, {tris} tris)")


def out_path(default):
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return argv[0] if argv else default


def render_preview(path, cam_loc, target=(0, 0, 0), lens=35, size=(960, 540)):
    """確認用のプレビュー（Workbench）"""
    sc = bpy.context.scene
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    sc.collection.objects.link(cam)
    cam.location = cam_loc
    d = Vector(target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.clip_end = 100000
    sc.camera = cam
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def bm_box(bm, c, size, rot_z=0.0):
    """bmesh に直方体を足す（細かい凹凸をひとつのメッシュにまとめるため）"""
    sx, sy, sz = (v / 2 for v in size)
    cz, szn = math.cos(rot_z), math.sin(rot_z)
    vs = []
    for z in (-sz, sz):
        for x, y in ((-sx, -sy), (sx, -sy), (sx, sy), (-sx, sy)):
            vs.append(bm.verts.new((c[0] + x * cz - y * szn, c[1] + x * szn + y * cz, c[2] + z)))
    bm.faces.new(vs[3::-1])
    bm.faces.new(vs[4:])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((vs[i], vs[j], vs[4 + j], vs[4 + i]))
