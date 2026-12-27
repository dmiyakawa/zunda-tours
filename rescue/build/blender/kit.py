"""Blender（bpy）で機体・舞台の部品を作る共通部品。

座標は Z 上・Y 前（機首が +Y）、単位 m。glTF に書き出すと three.js では Y 上・-Z 前になる。
曲面は「断面を並べた格子」で作り、展開図（UV）も格子から直接決める。
"""
import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

MATS = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def mat(name, color=(0.5, 0.5, 0.5), metal=0.0, rough=0.5, emit=None, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 1.0
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
    MATS[name] = m
    return m


def pchip(xs, ys, x):
    """行き過ぎのない 3 次補間（Fritsch-Carlson）。xs は昇順"""
    xs, ys, x = np.asarray(xs, float), np.asarray(ys, float), np.asarray(x, float)
    h, d = np.diff(xs), np.diff(ys) / np.diff(xs)
    m = np.zeros_like(ys)
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
    t = (x - xs[i]) / h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h[i] * m[i]
            + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])


def mesh(name, bm, material, sharp=40):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        me.materials.append(material)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def grid(name, P, material, uv=None, wrap=True, flip=False, cap0=False, cap1=False, sharp=40):
    """P[i][j] = 点（i: 長さ方向, j: 周方向）。uv[i][j] も同じ並び（wrap なら j は 1 つ多い）"""
    P = np.asarray(P, float)
    n, m = P.shape[:2]
    bm = bmesh.new()
    vs = [[bm.verts.new(P[i, j]) for j in range(m)] for i in range(n)]
    ul = bm.loops.layers.uv.new("UVMap")
    for i in range(n - 1):
        for j in range(m if wrap else m - 1):
            k = (j + 1) % m
            idx = [(i, j, j), (i, k, j + 1), (i + 1, k, j + 1), (i + 1, j, j)]
            if flip:
                idx.reverse()
            f = bm.faces.new([vs[a][b] for a, b, _ in idx])
            if uv is not None:
                for lp, (a, _, c) in zip(f.loops, idx):
                    lp[ul].uv = uv[a][c]
    for on, i in ((cap0, 0), (cap1, n - 1)):
        if on:
            f = bm.faces.new(vs[i] if (i > 0) != flip else vs[i][::-1])
            if uv is not None:
                for lp in f.loops:
                    lp[ul].uv = uv[i][0]
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    return mesh(name, bm, material, sharp)


def box(name, size, loc, material, rot=(0, 0, 0), bevel=0.02, seg=2, taper=(1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.z > 0 else (1, 1)
        v.co = Vector((v.co.x * size[0] * k[0], v.co.y * size[1] * k[1], v.co.z * size[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.45), segments=seg, affect="EDGES", profile=0.5)
    ob = mesh(name, bm, material, 0)
    ob.location, ob.rotation_euler = loc, rot
    weighted(ob)
    return ob


def tube(name, prof, loc, material, seg=32, axis="Y", rot=None, sharp=35):
    """回転体。prof = [(軸方向, 半径), ...]。折り返せば筒の内側も作れる"""
    a = np.linspace(0, 2 * math.pi, seg, endpoint=False)
    P = [[(r * math.cos(t), y, -r * math.sin(t)) if axis == "Y" else
          (r * math.cos(t), r * math.sin(t), y) if axis == "Z" else (y, r * math.cos(t), r * math.sin(t))
          for t in a] for y, r in prof]
    ob = grid(name, P, material, sharp=sharp, flip=True)
    ob.location = loc
    if rot:
        ob.rotation_euler = rot
    fix_normals(ob)
    return ob


def sphere(name, r, loc, material, scale=(1, 1, 1), seg=32, ring=16, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=ring, radius=r)
    ob = mesh(name, bm, material, 0)
    ob.location, ob.scale, ob.rotation_euler = loc, scale, rot
    return ob


def pipe(name, pts, r, material, seg=10):
    """折れ線に沿った管（角は丸める）"""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = r, max(1, seg // 4)
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(pts) - 1)
    for p, co in zip(sp.bezier_points, pts):
        p.co = co
        p.handle_left_type = p.handle_right_type = "AUTO"
    cu.resolution_u = 6
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    cu.materials.append(material)
    select([ob])
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def select(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def fix_normals(ob):
    """向きが中で割れているときに外向きへそろえる（折り返した筒には使わない側で判断）"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def weighted(ob):
    md = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    md.keep_sharp = True


def boolean(ob, cutter, op="DIFFERENCE"):
    md = ob.modifiers.new("b", "BOOLEAN")
    md.object, md.operation, md.solver = cutter, op, "EXACT"
    md.material_mode = "TRANSFER"
    select([ob])
    bpy.ops.object.modifier_apply(modifier="b")
    bpy.data.objects.remove(cutter)


def apply(ob):
    select([ob])
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def join(obs, name):
    for o in obs:
        apply(o)
    select(obs)
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = ob.data.name = name
    return ob


def copy_mirror(ob, axis, name):
    """axis 方向に鏡写しにした複製（面の向きも直す）"""
    o = ob.copy()
    o.data = ob.data.copy()
    o.name = name
    bpy.context.scene.collection.objects.link(o)
    apply(o)
    for v in o.data.vertices:
        v.co[axis] *= -1
    o.data.flip_normals()
    return o


def boxuv(ob, rect, ppm, atlas, seed=0):
    """無地の区画へ、面の向きごとに平らに写す。物体ごとに 1 つの縮尺と位置を使い、面の境目で模様が飛ばないようにする"""
    x, y, w, h = rect
    me = ob.data
    ul = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    co = [v.co for v in me.vertices]
    lo = [min(c[k] for c in co) for k in range(3)]
    size = [max(c[k] for c in co) - lo[k] for k in range(3)]
    ax = {0: (1, 2), 1: (0, 2), 2: (0, 1)}
    long = max(size)
    k = min(ppm, (h - 8) / max(long, 1e-6))                     # 長い辺を縦（v）に取る
    ou = (seed * 0.37 % 1) * max(0, w - 8 - min(long * k, w - 8))
    for p in me.polygons:
        n = p.normal
        i0, i1 = ax[max(range(3), key=lambda q: abs(n[q]))]
        if size[i0] > size[i1]:
            i0, i1 = i1, i0
        ku = min(k, (w - 8) / max(size[i0], 1e-6))
        for i in p.loop_indices:
            c = me.vertices[me.loops[i].vertex_index].co
            u, v = (c[i0] - lo[i0]) * ku + min(ou, w - 8 - size[i0] * ku), (c[i1] - lo[i1]) * k
            ul.data[i].uv = ((x + 4 + u) / atlas, 1 - (y + 4 + v) / atlas)


def empty(name, loc, parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def use_gpu(samples=48):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "CUDA"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "CUDA"
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    if sc.world is None:
        sc.world = bpy.data.worlds.new("w")


def bake_ao(obs, img, distance, samples=48, margin=6):
    """obs（UV が重ならないもの）の AO を img に焼く。ほかの物体も遮るものとして効く"""
    use_gpu(samples)
    sc = bpy.context.scene
    sc.world.light_settings.distance = distance
    for m in {s.material for o in obs for s in o.material_slots if s.material}:
        nt = m.node_tree
        n = nt.nodes.get("bake") or nt.nodes.new("ShaderNodeTexImage")
        n.name, n.image = "bake", img
        nt.nodes.active = n
    select(obs)
    bpy.ops.object.bake(type="AO", margin=margin, use_clear=False)


def tris():
    dg = bpy.context.evaluated_depsgraph_get()
    t = 0
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            me = ob.evaluated_get(dg).data
            me.calc_loop_triangles()
            t += len(me.loop_triangles)
    return t


def export(path, quality=88):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_apply=True, export_yup=True,
                              export_image_format="WEBP", export_image_quality=quality,
                              export_cameras=False, export_lights=False)
    print(f"exported {path.name} {path.stat().st_size / 1024:.0f} KiB, {tris()} tris")


def pbr(m, color, normal, orm, uv_ao=None):
    """色・法線・ORM の画像を貼った材質にする（glTF 書き出しが認識する組み方）"""
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    def tex(img, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        img.colorspace_settings.name = "Non-Color" if data else "sRGB"
        return n
    nt.links.new(tex(color, False).outputs["Color"], b.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tex(normal, True).outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex(orm, True).outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], b.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    g = bpy.data.node_groups.get("glTF Material Output")
    if g is None:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = g
    nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)
