"""Modela y renderiza en Blender las animaciones de ejercicios de BODY OS.

Usa las mismas posiciones de articulaciones que la animación 2D de la app (exerciseRig.ts, exportadas a JSON
con dump.mjs), así la técnica mostrada no cambia: solo pasa de figura plana a maniquí 3D con su equipo.

Uso (Blender como módulo de Python, sin pantalla):
  python render_exercises.py anims.json carpeta_salida [clave1,clave2,...] [--size 360] [--samples 32]
Salida: <clave>/f00.png … (cuadros RGBA con fondo transparente y sombra).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

args = [a for a in sys.argv[1:]]
SRC, OUT = args[0], args[1]
ONLY = args[2].split(',') if len(args) > 2 and not args[2].startswith('--') else None
SIZE = int(args[args.index('--size') + 1]) if '--size' in args else 360
ENDS = '--ends' in args
SAMPLES = int(args[args.index('--samples') + 1]) if '--samples' in args else 32

DATA = json.load(open(SRC))
S = 0.01  # 1 unidad del rig = 1 cm

# ---------------------------------------------------------------- escena

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.05
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 0
    sc.render.film_transparent = True
    sc.render.resolution_x = SIZE
    sc.render.resolution_y = SIZE
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    try:
        sc.view_settings.view_transform = 'Standard'
    except TypeError:
        pass
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.42, 0.44, 0.48, 1)
    bg.inputs[1].default_value = 0.3
    return sc


def mat(name, color, rough=0.5, metal=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat and 'Coat Weight' in p.inputs:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.25
    return m


def smooth(o):
    for poly in o.data.polygons:
        poly.use_smooth = True


def link(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    return o


def seg_obj(r1, r2, m, verts=28):
    """Cono de largo 1 con origen en la base, a lo largo de Z."""
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=1.0, location=(0, 0, 0))
    o = bpy.context.active_object
    for v in o.data.vertices:
        v.co.z += 0.5
    smooth(o)
    return link(o, m)


def ball(r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1.0)
    o = bpy.context.active_object
    o.scale = (r, r, r)
    smooth(o)
    return link(o, m)


def box(m, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    o = bpy.context.active_object
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = 3
        b.affect = 'EDGES'
    return link(o, m)


def cyl(r, m, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=1.0)
    o = bpy.context.active_object
    smooth(o)
    return link(o, m)


Z = Vector((0, 0, 1))


def place_seg(o, a, b):
    d = b - a
    n = d.length or 1e-6
    o.location = a
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Z.rotation_difference(d / n)
    o.scale = (1, 1, n)


def place_oriented(o, center, axis, sx, sy, sz):
    """Ubica un objeto unitario con su eje Z local a lo largo de `axis` y escalas locales."""
    o.location = center
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Z.rotation_difference(axis.normalized())
    o.scale = (sx, sy, sz)


def place_between(o, a, b, r_scale=1.0):
    """Cilindro centrado (origen al centro) entre a y b."""
    d = b - a
    o.location = (a + b) / 2
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Z.rotation_difference(d.normalized())
    o.scale = (r_scale, r_scale, d.length)


def p3(q, y=0.0):
    return Vector((q['x'] * S, y, q['y'] * S))


def ang(a):
    return Vector((math.cos(math.radians(a)), 0, math.sin(math.radians(a))))


# ---------------------------------------------------------------- materiales

def materials():
    return {
        'skin': mat('piel', (0.72, 0.71, 0.68), rough=0.42, coat=0.25),
        'joint': mat('articulacion', (0.36, 0.37, 0.40), rough=0.35, coat=0.3),
        'metal': mat('metal', (0.06, 0.065, 0.07), rough=0.3, metal=0.7),
        'accent': mat('acento', (0.69, 0.05, 0.09), rough=0.42, coat=0.2),
        'pad': mat('cojin', (0.09, 0.095, 0.11), rough=0.62),
        'frame': mat('estructura', (0.28, 0.29, 0.31), rough=0.35, metal=0.8),
        'cable': mat('cable', (0.04, 0.04, 0.045), rough=0.5),
    }


# ---------------------------------------------------------------- maniquí

class Mannequin:
    def __init__(self, M):
        sk, jt = M['skin'], M['joint']
        self.pelvis = ball(1, sk)
        self.chest = ball(1, sk)
        self.abdomen = seg_obj(0.115, 0.13, sk)
        self.neck = seg_obj(0.045, 0.042, jt)
        self.head = ball(1, sk)
        self.sides = []
        for side in (-1, 1):  # -1 = cercano a la cámara
            s = {
                'thigh': seg_obj(0.078, 0.056, sk), 'shin': seg_obj(0.054, 0.04, sk), 'foot': ball(1, sk),
                'hipj': ball(0.07, jt), 'knee': ball(0.056, jt), 'ankle': ball(0.041, jt),
                'upper': seg_obj(0.052, 0.042, sk), 'fore': seg_obj(0.041, 0.032, sk), 'hand': ball(1, sk),
                'shoulder': ball(0.066, jt), 'elbow': ball(0.043, jt), 'wrist': ball(0.033, jt),
            }
            self.sides.append((side, s))

    def pose(self, J, arms=None):
        """J: articulaciones 2D del rig. arms: brazos 3D opcionales {side: (hombro, codo, muñeca)} (vista frontal)."""
        hip, sh = p3(J['hip']), p3(J['shoulder'])
        d = (sh - hip).normalized()
        L = (sh - hip).length
        place_oriented(self.pelvis, hip + d * 0.05, d, 0.105, 0.165, 0.12)
        place_oriented(self.chest, hip + d * (L * 0.68), d, 0.115, 0.185, 0.2)
        place_seg(self.abdomen, hip + d * 0.1, hip + d * (L * 0.6))
        self.abdomen.scale = (0.82, 1.15, self.abdomen.scale.z)
        top = sh + d * 0.02
        place_seg(self.neck, top, top + d * 0.08)
        head = p3(J['head'])
        place_oriented(self.head, head, d, 0.092, 0.088, 0.112)
        toe_off = p3(J['toe']) - p3(J['ankle'])
        for side, s in self.sides:
            far = side == 1
            yl = 0.092 * side
            h = hip + Vector((0, yl, 0))
            if far and J.get('knee2'):
                k = p3(J['knee2'], yl)
                a = p3(J['ankle2'], yl)
                # pie trasero: perpendicular a la espinilla (como el pie de apoyo respecto a su espinilla)
                sdir = (a - k).normalized()
                th2 = math.atan2(sdir.z, sdir.x) + math.pi / 2
                t = a + Vector((math.cos(th2), 0, math.sin(th2))) * 0.13
            else:
                k = p3(J['knee'], yl)
                a = p3(J['ankle'], yl)
                t = p3(J['toe'], yl)
            place_seg(s['thigh'], h, k)
            place_seg(s['shin'], k, a)
            s['hipj'].location = h
            s['knee'].location = k
            s['ankle'].location = a
            fd = (t - a)
            place_oriented(s['foot'], a + fd * 0.45 - (fd.normalized() * 0.02), fd, 0.038, 0.047, 0.115)
            if arms:
                S3, E3, W3 = arms[side]
            else:
                ya = 0.19 * side
                S3 = sh + Vector((0, ya, 0)) - d * 0.035
                E3 = p3(J['elbow'], ya) - d * 0.035
                W3 = p3(J['wrist'], ya) - d * 0.035
            place_seg(s['upper'], S3, E3)
            place_seg(s['fore'], E3, W3)
            s['shoulder'].location = S3
            s['elbow'].location = E3
            s['wrist'].location = W3
            fdir = (W3 - E3).normalized()
            place_oriented(s['hand'], W3 + fdir * 0.045, fdir, 0.036, 0.03, 0.058)

    def hands(self):
        return {side: s['wrist'].location.copy() + (s['hand'].location - s['wrist'].location) * 0.7 for side, s in self.sides}


# ---------------------------------------------------------------- equipo

class Barbell:
    def __init__(self, M):
        self.bar = cyl(0.016, M['metal'])
        self.plates = [cyl(1, M['accent'], 48) for _ in range(4)]
        self.collars = [cyl(0.03, M['metal']) for _ in range(2)]

    def place(self, c):
        y0 = Vector((0, 1, 0))
        place_between(self.bar, c - y0 * 0.78, c + y0 * 0.78)
        k = 0
        for s in (-1, 1):
            for j, (r, w, off) in enumerate([(0.17, 0.055, 0.5), (0.13, 0.04, 0.56)]):
                p = self.plates[k]
                k += 1
                place_between(p, c + y0 * s * (off - w / 2), c + y0 * s * (off + w / 2), r)
            col = self.collars[(s + 1) // 2]
            place_between(col, c + y0 * s * 0.6, c + y0 * s * 0.64)


class Dumbbell:
    def __init__(self, M):
        self.handle = cyl(0.014, M['metal'])
        self.heads = [cyl(1, M['accent'], 10) for _ in range(2)]

    def place(self, c, axis):
        axis = axis.normalized()
        place_between(self.handle, c - axis * 0.09, c + axis * 0.09)
        for i, s in enumerate((-1, 1)):
            place_between(self.heads[i], c + axis * s * 0.075, c + axis * s * 0.135, 0.052)


# ---------------------------------------------------------------- accesorios

def build_props(a, M, J0, floor_z):
    """Bancos, asientos, barras… a partir de la pose inicial (igual que la versión 2D)."""
    props = a['props']
    hip, sh = p3(J0['hip']), p3(J0['shoulder'])
    d = (sh - hip).normalized()
    th = math.degrees(math.atan2(d.z, d.x))
    n = ang(th + 90)  # lado de la espalda
    objs = []

    def pad(p0, p1, normal, thick=0.075, width=0.3):
        o = box(M['pad'], 0.02)
        axis = (p1 - p0)
        o.location = (p0 + p1) / 2 + normal * (thick / 2)
        o.rotation_mode = 'QUATERNION'
        q = Vector((1, 0, 0)).rotation_difference(axis.normalized())
        o.rotation_quaternion = q
        o.scale = (axis.length, width, thick)
        objs.append(o)
        return o

    def leg(x, y, ztop):
        if ztop - floor_z < 0.03:
            return
        o = box(M['frame'], 0.006)
        o.location = (x, y, (ztop + floor_z) / 2)
        o.scale = (0.05, 0.05, ztop - floor_z)
        objs.append(o)

    def post(a3, b3, r=0.022):
        o = cyl(r, M['frame'])
        place_between(o, a3, b3)
        objs.append(o)

    if 'bench_flat' in props:
        if a['anchor'] == 'hip':
            top = hip + n * 0.105
            p0, p1 = top - d * 0.3, top + d * 0.9
            pad(p0, p1, Vector((0, 0, -1)) if n.z < 0 else n)
            z = min(p0.z, p1.z) - 0.075
            for q in (p0, p1):
                leg(q.x + (0.06 if q.x < (p0.x + p1.x) / 2 else -0.06), 0, z)
        elif a['anchor'] == 'shoulder':
            top = sh + Vector((0, 0, -0.1))
            p0, p1 = top + Vector((-0.5, 0, 0)), top + Vector((0.04, 0, 0))
            pad(p0, p1, Vector((0, 0, -1)))
            leg(p0.x + 0.08, 0, top.z - 0.075)
            leg(p1.x - 0.08, 0, top.z - 0.075)
        elif J0.get('ankle2'):
            a2 = p3(J0['ankle2'])
            top = Vector((a2.x - 0.05, 0, a2.z - 0.05))
            p0, p1 = top + Vector((-0.45, 0, 0)), top + Vector((0.12, 0, 0))
            pad(p0, p1, Vector((0, 0, -1)), width=0.28)
            leg(p0.x + 0.08, 0, top.z - 0.075)
            leg(p1.x - 0.06, 0, top.z - 0.075)
    if 'bench_incline' in props:
        top = hip + n * 0.105
        pad(top - d * 0.06, top + d * 0.85, n)
        seat0 = hip + Vector((-0.06, 0, -0.105))
        pad(seat0, seat0 + Vector((0.42, 0, 0)), Vector((0, 0, -1)))
        leg(hip.x + 0.1, 0, seat0.z - 0.075)
        post(top + d * 0.5 + n * 0.06, Vector((top.x + d.x * 0.5 - 0.05, 0, floor_z)))
    if 'seat' in props:
        seat0 = hip + Vector((-0.2, 0, -0.1))
        pad(seat0, seat0 + Vector((0.46, 0, 0)), Vector((0, 0, -1)))
        leg(hip.x, 0, seat0.z - 0.075)
        back = 135 if sh.x < hip.x - 0.1 else 100
        bd = ang(back)
        bn = ang(back + 90)
        b0 = hip + bn * 0.11 + bd * 0.04
        pad(b0, b0 + bd * 0.62, bn)
        post(b0 + bd * 0.2 + bn * 0.08, Vector((b0.x + bd.x * 0.2 + bn.x * 0.08, 0, floor_z)))
    if 'pad_front' in props:
        o = box(M['pad'], 0.02)
        o.location = (sh.x + 0.16, 0, sh.z - 0.2)
        o.scale = (0.08, 0.3, 0.34)
        objs.append(o)
        post(Vector((sh.x + 0.24, 0, sh.z - 0.2)), Vector((sh.x + 0.24, 0, floor_z)))
    if 'bar_top' in props:
        w = p3(J0['wrist'])
        o = cyl(0.02, M['metal'])
        place_between(o, Vector((w.x, -0.72, w.z + 0.01)), Vector((w.x, 0.72, w.z + 0.01)))
        objs.append(o)
        for s in (-1, 1):
            post(Vector((w.x, 0.72 * s, w.z + 0.01)), Vector((w.x, 0.72 * s, w.z + 0.32)), 0.03)
    if 'parallel_bars' in props:
        w = p3(J0['wrist'])
        for s in (-1, 1):
            y = 0.205 * s
            o = cyl(0.022, M['metal'])
            place_between(o, Vector((w.x - 0.38, y, w.z - 0.03)), Vector((w.x + 0.38, y, w.z - 0.03)))
            objs.append(o)
            for x in (w.x - 0.3, w.x + 0.3):
                post(Vector((x, y, w.z - 0.03)), Vector((x, y, floor_z)), 0.026)
    return objs


# ---------------------------------------------------------------- cámara y luces

def setup_camera_lights(points, az, el):
    sc = bpy.context.scene
    c = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
    f = -c
    r = f.cross(Z).normalized()
    u = r.cross(f).normalized()
    xs = [p.dot(r) for p in points]
    ys = [p.dot(u) for p in points]
    w = max(max(xs) - min(xs), max(ys) - min(ys)) * 1.1 + 0.08
    cx = (max(xs) + min(xs)) / 2
    cy = (max(ys) + min(ys)) / 2
    depth = sum(p.dot(f) for p in points) / len(points)
    target = r * cx + u * cy + f * depth
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = w
    cam_data.clip_end = 100
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    cam.location = target + c * 12
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = f.to_track_quat('-Z', 'Y')
    sc.camera = cam

    def light(kind, loc, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(kind, 'AREA')
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(kind, ld)
        sc.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_mode = 'QUATERNION'
        lo.rotation_quaternion = (target - loc).normalized().to_track_quat('-Z', 'Y')

    light('key', target + Vector((1.4, -3.2, 3.4)), 260, 2.4, (1.0, 0.96, 0.9))
    light('fill', target + Vector((-3.0, -2.2, 0.8)), 70, 3.0, (0.82, 0.88, 1.0))
    light('rim', target + Vector((-1.2, 3.4, 2.6)), 240, 1.6, (0.9, 1.0, 0.85))


def shadow_floor(z):
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, z))
    o = bpy.context.active_object
    o.is_shadow_catcher = True
    return o


# ---------------------------------------------------------------- render de una animación

def front_arms(kind, J, t):
    sh = p3(J['shoulder'])
    hip = p3(J['hip'])
    d = (sh - hip).normalized()
    arms = {}
    for side in (-1, 1):
        S3 = sh + Vector((0, 0.19 * side, 0)) - d * 0.035
        if kind == 'lateral':
            a = math.radians(-82 + 80 * t)
            dir1 = Vector((0.12, math.cos(a) * side, math.sin(a))).normalized()
            dir2 = Vector((0.18, math.cos(a + 0.1) * side, math.sin(a + 0.1))).normalized()
        else:  # aperturas: de los lados al frente, a la altura del pecho
            phi = math.radians(8 + 70 * t)
            dir1 = Vector((math.sin(phi), math.cos(phi) * side, -0.08)).normalized()
            phi2 = math.radians(8 + 70 * t + 22)
            dir2 = Vector((math.sin(phi2), math.cos(phi2) * side, -0.05)).normalized()
        E3 = S3 + dir1 * 0.28
        W3 = E3 + dir2 * 0.26
        arms[side] = (S3, E3, W3)
    return arms


def render_anim(key, a):
    reset()
    M = materials()
    frames = a['frames']
    front = a['front']
    allj = [j for fr in frames for k, j in fr.items() if isinstance(j, dict)]
    min_z = min(j['y'] for j in allj) * S
    man = Mannequin(M)
    bench_like = any(p in a['props'] for p in ('bench_flat', 'bench_incline', 'seat'))
    J0 = a['rest']
    hip0 = p3(J0['hip'])
    floor_z = min_z - 0.05
    if bench_like and a['anchor'] in ('hip', 'shoulder'):
        floor_z = min(floor_z, (hip0.z if a['anchor'] == 'hip' else p3(J0['shoulder']).z) - 0.52)
    if front:
        floor_z = min_z - 0.05
    props = build_props(a, M, J0, floor_z)
    shadow_floor(floor_z)

    eq = a['equip']
    bar = Barbell(M) if eq == 'barbell' else None
    dbs = [Dumbbell(M), Dumbbell(M)] if eq in ('dumbbell', 'kettle') else []
    cables = [cyl(0.0065, M['cable']) for _ in range(2)] if eq.startswith('cable') or front == 'fly' else []
    platform = box(M['pad'], 0.015) if 'platform' in a['props'] else None
    handle = cyl(0.015, M['metal']) if key == 'pulldown' else None

    # Punto de anclaje del cable (como en 2D) y su columna.
    w0, w1, h0 = p3(J0['wrist']), p3(a['end']['wrist']), p3(J0['head'])
    anchor = None
    if eq == 'cable_high':
        anchor = Vector((w0.x + 0.2, 0, max(w0.z, w1.z, h0.z) + 0.18))
    elif eq == 'cable_low':
        anchor = Vector((w0.x + 0.3, 0, floor_z + 0.08))
    elif eq == 'cable_front':
        anchor = Vector((max(w0.x, w1.x) + 0.4, 0, w0.z))
    if anchor is not None:
        col = box(M['frame'], 0.008)
        top = max(anchor.z + 0.14, floor_z + 0.3)
        col.location = (anchor.x + 0.07, 0, (top + floor_z) / 2)
        col.scale = (0.07, 0.12, top - floor_z)
        pl = cyl(0.04, M['metal'])
        place_between(pl, anchor + Vector((0, -0.02, 0)), anchor + Vector((0, 0.02, 0)))
        props += [col, pl]
    fly_anchors = None
    if front == 'fly':
        shz = p3(J0['shoulder']).z
        fly_anchors = {s: Vector((p3(J0['shoulder']).x - 0.15, 0.95 * s, shz + 0.12)) for s in (-1, 1)}
        for s, p in fly_anchors.items():
            col = box(M['frame'], 0.008)
            col.location = (p.x, p.y + 0.05 * s, (p.z + 0.12 + floor_z) / 2)
            col.scale = (0.08, 0.08, p.z + 0.12 - floor_z)
            props.append(col)

    # Encuadre: todas las articulaciones de todos los cuadros + accesorios + equipo.
    pts = []
    for fr in frames:
        for k, j in fr.items():
            if isinstance(j, dict):
                for y in (-0.25, 0.25):
                    pts.append(p3(j, y))
        h = p3(fr['head'])
        pts += [h + Vector((0, 0, 0.12)), h + Vector((0.1, 0, 0))]
    for o in props:
        bpy.context.view_layer.update()
        pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    if bar:
        for fr in frames:
            w = p3(fr['wrist'])
            pts += [w + Vector((0, s * 0.6, z)) for s in (-1, 1) for z in (-0.17, 0.17)]
    if 'platform' in a['props']:
        for fr in frames:
            ank = p3(fr['ankle'])
            pts += [ank + Vector((dx, 0, dz)) for dx in (-0.2, 0.2) for dz in (-0.3, 0.3)]
    if anchor is not None:
        pts.append(anchor)
    if fly_anchors:
        pts += list(fly_anchors.values())
    if front:
        for fr in (0.0, 1.0):
            for side, (S3, E3, W3) in front_arms(front, frames[0], fr).items():
                pts += [W3 + Vector((0, 0.05 * side, 0)), E3]
    pts.append(Vector((pts[0].x, 0, floor_z)))
    az, el = (62, 9) if front else (34, 9)
    setup_camera_lights(pts, az, el)

    n = len(frames)
    os.makedirs(os.path.join(OUT, key), exist_ok=True)
    for i, J in enumerate(frames):
        if ENDS and i not in (0, n - 1):
            continue
        t = i / (n - 1)
        arms = front_arms(front, J, t) if front else None
        man.pose(J, arms)
        hands = man.hands()
        if bar:
            bar.place((hands[-1] + hands[1]) / 2)
        for k, dbl in enumerate(dbs):
            side = (-1, 1)[k]
            sd = man.sides[k][1]
            axis = Vector((1, 0, 0)) if front else Vector((0, 1, 0))
            dbl.place(hands[side], axis)
        if platform is not None:
            ank = p3(J['ankle'])
            u = (ank - p3(J['hip'])).normalized()
            place_oriented(platform, ank + u * 0.14, u, 0.55, 0.62, 0.05)
        if handle is not None:
            hm = (hands[-1] + hands[1]) / 2
            place_between(handle, hm + Vector((0, -0.34, 0)), hm + Vector((0, 0.34, 0)))
        for k, cb in enumerate(cables):
            side = (-1, 1)[k]
            target = fly_anchors[side] if fly_anchors else anchor
            start = (hands[-1] + hands[1]) / 2 if handle is not None else hands[side]
            if handle is not None and k == 1:
                cb.scale = (0, 0, 0)
                continue
            place_between(cb, start, target)
        bpy.context.scene.render.filepath = os.path.join(OUT, key, f'f{i:02d}.png')
        bpy.ops.render.render(write_still=True)
    print('OK', key, flush=True)


keys = [k for k in DATA['anims'] if not ONLY or k in ONLY]
for k in keys:
    done = os.path.join(OUT, k)
    if '--resume' in args and os.path.isdir(done) and len(os.listdir(done)) == len(DATA['anims'][k]['frames']):
        continue
    render_anim(k, DATA['anims'][k])
