"""あんこスターの表面と溝の部品。40m 四方のタイル（床・壁・地表）と、橋・砲塔。

タイルは局所座標で X, Y = -20..20、部品が +Z へ出る。壁は three.js 側で立てる（X+ が上になる）。
AO は頂点色に焼く（箱の根元と先のあいだに一段入れて、根元だけ暗くする）。
"""
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
import bmesh
import bpy
import numpy as np
import kit as K

ROOT = HERE.parent.parent
TEX = ROOT / ".local/tex"
K.reset()
SURF = K.mat("anko")
LAMP = K.mat("lamp", (0, 0, 0), emit=(1, 0.55, 0.25))
RED = K.mat("lampred", (0, 0, 0), emit=(1, 0.08, 0.05))
H = 20.0


class Piece:
    def __init__(self, name, seed):
        self.r = random.Random(seed)
        self.name, self.bm = name, bmesh.new()
        for i in range(24):
            for j in range(24):
                q = 2 * H / 24
                a, b = -H + i * q, -H + j * q
                self.face([(a, b, 0), (a + q, b, 0), (a + q, b + q, 0), (a, b + q, 0)])

    def face(self, pts, mi=0):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        f.material_index = mi

    def box(self, x, y, z, sx, sy, sz, ch=0.0, mi=0):
        """中心 x, y、底 z。ch = 上の角の面取り"""
        x0, x1, y0, y1 = x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2
        zs = [(z - 0.05, 0), (z + min(0.7, sz * 0.45), 0), (z + sz - ch, 0)]
        if ch:
            zs.append((z + sz, ch))
        rings = [[(x0 + c, y0 + c, h), (x1 - c, y0 + c, h), (x1 - c, y1 - c, h), (x0 + c, y1 - c, h)] for h, c in zs]
        for a, b in zip(rings, rings[1:]):
            for i in range(4):
                j = (i + 1) % 4
                self.face([a[i], a[j], b[j], b[i]], mi)
        self.face(rings[-1], mi)

    def lamp(self, x, y, z, sx, sy, sz, mi=1):
        self.box(x, y, z, sx, sy, sz, mi=mi)

    def pipe(self, x, z, rad, y0=-H, y1=H, seg=18, axis="Y"):
        p = [(rad * math.cos(2 * math.pi * k / seg), rad * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
        n = 9
        for i in range(n - 1):
            a, b = y0 + (y1 - y0) * i / (n - 1), y0 + (y1 - y0) * (i + 1) / (n - 1)
            for k in range(seg):
                (u, v), (s, t) = p[k], p[(k + 1) % seg]
                if axis == "Y":
                    self.face([(x + u, a, z + v), (x + u, b, z + v), (x + s, b, z + t), (x + s, a, z + t)])
                else:
                    self.face([(a, x + u, z + v), (a, x + s, z + t), (b, x + s, z + t), (b, x + u, z + v)])

    def split(self, x, y, w, h, d, leaf):
        r = self.r
        if d == 0 or min(w, h) < 2.2 or (d < 3 and r.random() < 0.15):
            return leaf(x, y, w, h)
        k = r.choice((0.33, 0.4, 0.5, 0.6, 0.67))
        if w > h * r.uniform(0.7, 1.4):
            self.split(x, y, w * k, h, d - 1, leaf); self.split(x + w * k, y, w * (1 - k), h, d - 1, leaf)
        else:
            self.split(x, y, w, h * k, d - 1, leaf); self.split(x, y + h * k, w, h * (1 - k), d - 1, leaf)

    def block(self, hmax, dens=0.75, gap=0.35, lights=0.25):
        """区画に置く塊: 台 → 上の段 → 小物 → 明かり"""
        r = self.r

        def leaf(x, y, w, h):
            if r.random() > dens:
                return
            w2, h2 = w - gap, h - gap
            z = hmax * r.random() ** 2.2 + 0.25
            cx, cy = x + w / 2, y + h / 2
            self.box(cx, cy, 0, w2, h2, z, min(0.16, z * 0.3, w2 * 0.1, h2 * 0.1))
            if min(w2, h2) > 1.6 and r.random() < 0.6:
                a, b = w2 * r.uniform(0.35, 0.8), h2 * r.uniform(0.35, 0.8)
                ox, oy = (w2 - a) / 2 * r.uniform(-0.8, 0.8), (h2 - b) / 2 * r.uniform(-0.8, 0.8)
                self.box(cx + ox, cy + oy, z, a, b, z * r.uniform(0.2, 0.6) + 0.15, 0.06)
            n = r.randint(0, 5)
            for _ in range(n):
                a, b = r.uniform(0.15, 0.7), r.uniform(0.15, 0.7)
                if a < w2 * 0.6 and b < h2 * 0.6:
                    self.box(cx + (w2 - a) / 2 * r.uniform(-0.9, 0.9), cy + (h2 - b) / 2 * r.uniform(-0.9, 0.9), z, a, b, r.uniform(0.1, 0.55))
            if z > 0.8 and r.random() < lights:             # 側面の窓の列
                m = int(h2 / 0.6)
                s = r.choice((-1, 1))
                for i in range(m):
                    if r.random() < 0.62:
                        self.lamp(cx + s * w2 / 2, cy - h2 / 2 + (i + 0.5) * h2 / m, z * 0.55, 0.05, 0.22, 0.12)
        return leaf

    def done(self):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = K.mesh(self.name, bm, SURF, 30)
        for m in (LAMP, RED):
            ob.data.materials.append(m)
        me = ob.data
        ul = me.uv_layers.new(name="UVMap")
        ox, oy = self.r.random(), self.r.random()
        for p in me.polygons:                               # 20m で一巡する平らな写し
            n = [abs(c) for c in p.normal]
            a = n.index(max(n))
            for i in p.loop_indices:
                c = me.vertices[me.loops[i].vertex_index].co
                u, v = ((c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y))
                ul.data[i].uv = (u / 20 + (ox if a != 2 else 0), v / 20 + (oy if a != 2 else 0))
        return ob


pieces = []
# 床: 中央に一段低い走路、両脇に設備
for k in range(3):
    p = Piece(f"floor{k}", 100 + k)
    lf = p.block(2.6, 0.8, lights=0.3)
    for x0, w in ((-20, 13), (7, 13)):
        p.split(x0, -20, w, 40, 6, lf)
    p.split(-6.4, -20, 12.8, 40, 4, p.block(0.5, 0.6, 0.2, 0))
    for x in (-6.7, 6.7):
        p.box(x, 0, 0, 0.5, 40, 0.9, 0.1)
        for i in range(10):
            p.lamp(x, -18 + 4 * i, 0.9, 0.18, 0.7, 0.06, 2 if k == 1 else 1)
    p.pipe(-10 + 3 * k, 1.4, 0.45); p.pipe(-9 + 3 * k, 1.1, 0.25)
    pieces.append(p.done())
# 壁: 横に走る棚と配管、柱、窓
for k in range(4):
    p = Piece(f"wall{k}", 200 + k)
    r = p.r
    x = -20.0
    while x < 19.0:
        h = min(r.choice((2.5, 3.5, 4.5, 6.0)), 20 - x)
        if r.random() < 0.3:                                # 棚
            p.box(x + h / 2, 0, 0, h - 0.5, 40, r.uniform(0.8, 2.0), 0.2)
            z = 2.0
            for i in range(26):
                if r.random() < 0.55:
                    p.lamp(x + 0.27, -19.2 + 1.5 * i, 0.6, 0.06, 0.6, 0.2)
        else:
            p.split(x, -20, h, 40, 5, p.block(1.9, 0.85, 0.25, 0.35))
        x += h
    for q in range(2 + k % 2):
        px = r.uniform(-15, 15)
        p.pipe(px, 1.9, 0.5); p.pipe(px + 1.1, 1.8, 0.28)
        for y in (-15, -5, 5, 15):
            p.box(px + 0.5, y, 0, 2.6, 0.7, 2.5, 0.1)
    p.box(0, -19, 0, 40, 1.8, 2.8, 0.25)                    # 柱
    p.box(0, 17 - 6 * (k % 2), 0, 40, 1.0, 1.7, 0.2)
    p.box(18.8, 0, 0, 2.4, 40, 1.6, 0.3)                    # 溝のふち
    for i in range(10):
        p.lamp(18.8, -18 + 4 * i, 1.6, 0.25, 1.0, 0.05, 2)
    pieces.append(p.done())
# 地表: 街区のような凹凸と、ところどころ高い塔
for k in range(3):
    p = Piece(f"top{k}", 300 + k)
    p.split(-20, -20, 40, 40, 6, p.block(5.5, 0.85, 0.5, 0.45))
    for _ in range(2):
        a, b, s, t = p.r.uniform(-14, 14), p.r.uniform(-14, 14), p.r.uniform(2, 3.5), p.r.uniform(7, 13)
        p.box(a, b, 0, s, s, t, 0.3); p.box(a, b, t, s * 0.5, s * 0.5, t * 0.3, 0.1)
        p.lamp(a, b, t * 1.3, 0.3, 0.3, 0.3, 2)
    pieces.append(p.done())


# 橋: 溝をまたぐ桁（X 方向 40m、原点が中央）
p = Piece("bridge", 400)
bmesh.ops.delete(p.bm, geom=p.bm.verts[:], context="VERTS")
p.box(0, 0, -1.6, 41, 5.0, 2.2, 0.4)
p.box(0, 0, 0.6, 41, 2.6, 1.0, 0.2)
for i in range(14):
    p.box(-19 + 2.9 * i, 0, -2.0, 0.6, 5.6, 2.9, 0.15)
    p.lamp(-17.5 + 2.9 * i, 2.52, -0.7, 0.9, 0.06, 0.2, 1)
    p.lamp(-17.5 + 2.9 * i, -2.52, -0.7, 0.9, 0.06, 0.2, 1)
p.pipe(3.1, -0.4, 0.4, axis="X"); p.pipe(-3.1, -0.4, 0.4, axis="X"); p.pipe(1.2, 1.9, 0.3, axis="X")
pieces.append(p.done())

# 砲塔
tur = [K.tube("t", [(0, 2.6), (0.8, 2.5), (1.0, 2.0), (2.6, 1.7), (2.8, 2.0), (3.3, 2.0), (3.5, 1.6), (4.4, 1.1), (4.7, 0.01)], (0, 0, 0), SURF, 24, "Z")]
for sx in (-1, 1):
    tur.append(K.tube("b", [(0.6, 0.01), (0.6, 0.30), (2.4, 0.26), (2.5, 0.15), (5.4, 0.12), (5.45, 0.2), (6.0, 0.2), (6.0, 0.02)], (sx * 0.75, 0, 3.4), SURF, 14, "Y"))
tur.append(K.box("s", (3.2, 1.6, 1.0), (0, 0.6, 3.4), SURF, bevel=0.15))
tur = K.join(tur, "turret")
for m in (LAMP, RED):
    tur.data.materials.append(m)
ul = tur.data.uv_layers.get("UVMap") or tur.data.uv_layers.new(name="UVMap")
for p_ in tur.data.polygons:
    n = [abs(c) for c in p_.normal]; a = n.index(max(n))
    for i in p_.loop_indices:
        c = tur.data.vertices[tur.data.loops[i].vertex_index].co
        ul.data[i].uv = ((c.y if a == 0 else c.x) / 20, (c.y if a == 2 else c.z) / 20)
pieces.append(tur)

# AO を頂点色へ（互いに影響しないよう、離して並べて一度に焼く）
K.use_gpu(32)
bpy.context.scene.world.light_settings.distance = 5.0
for i, ob in enumerate(pieces):
    ob.location = (i * 200, 0, 0)
    a = ob.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    ob.data.color_attributes.active_color = a
bpy.context.scene.render.bake.target = "VERTEX_COLORS"
K.select(pieces)
bpy.ops.object.bake(type="AO")
for ob in pieces:
    ob.location = (0, 0, 0)
    a = ob.data.color_attributes["Color"]
    v = np.empty(len(a.data) * 4, np.float32)
    a.data.foreach_get("color", v)
    v = v.reshape(-1, 4)
    v[:, :3] = 0.22 + 0.78 * np.clip(v[:, :3] * 1.15, 0, 1) ** 1.2
    v[:, 3] = 1
    a.data.foreach_set("color", v.ravel())

img = lambda n: bpy.data.images.load(str(TEX / f"anko_{n}.png"))
K.pbr(SURF, img("color"), img("normal"), img("orm"))
at = SURF.node_tree.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Color"
K.export(ROOT / "web/assets/gen/models/trench.glb", 85)
for ob in pieces:
    print(ob.name, len(ob.data.polygons), "faces", [x.name for x in ob.data.color_attributes])
