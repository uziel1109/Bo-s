"""Modela y renderiza las medallas de las ligas (Hule → Leyenda) para el sistema de rangos de BODY OS.

Cada medalla es un disco de pesa con su escudo; cuanto más alta la liga, mejor el metal y más piezas
(anillo, aletas, picos, gema, alas y corona).

Uso: python render_medals.py carpeta_salida [--size 320] [--samples 48]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[1:]
OUT = args[0]
SIZE = int(args[args.index('--size') + 1]) if '--size' in args else 320
SAMPLES = int(args[args.index('--samples') + 1]) if '--samples' in args else 48

TIERS = [
    # clave, color base, metálico, rugosidad, nivel de adornos
    ('hule', (0.05, 0.05, 0.055), 0.0, 0.7, 0),
    ('bronce', (0.55, 0.30, 0.15), 1.0, 0.35, 1),
    ('plata', (0.75, 0.77, 0.80), 1.0, 0.25, 2),
    ('oro', (0.95, 0.70, 0.22), 1.0, 0.22, 3),
    ('platino', (0.55, 0.85, 0.82), 1.0, 0.2, 4),
    ('diamante', (0.45, 0.62, 1.0), 1.0, 0.18, 5),
    ('maestro', (0.62, 0.32, 0.95), 1.0, 0.2, 6),
    ('leyenda', (0.95, 0.18, 0.20), 1.0, 0.18, 7),
]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x = SIZE
    sc.render.resolution_y = SIZE
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    try:
        sc.view_settings.view_transform = 'Standard'
    except TypeError:
        pass
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.5, 0.52, 0.56, 1)
    bg.inputs[1].default_value = 0.6


def mat(name, color, metal, rough, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if emit:
        p.inputs['Emission Color'].default_value = (*color, 1)
        p.inputs['Emission Strength'].default_value = emit
    return m


def put(o, m):
    o.data.materials.append(m)
    for poly in o.data.polygons:
        poly.use_smooth = True
    return o


def bevel(o, w=0.02, seg=3):
    b = o.modifiers.new('b', 'BEVEL')
    b.width = w
    b.segments = seg
    return o


def cyl(r, depth, m, loc=(0, 0, 0), verts=64):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=(math.pi / 2, 0, 0))
    return bevel(put(bpy.context.active_object, m), 0.015)


def torus(R, r, m, loc=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=loc, rotation=(math.pi / 2, 0, 0), major_segments=96, minor_segments=16)
    return put(bpy.context.active_object, m)


def blade(m, length, width, angle, base_r, thick=0.06, y=0.0):
    """Aleta/pico: prisma afilado que sale del disco en `angle` grados."""
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=width, radius2=0.0, depth=length, location=(0, 0, 0))
    o = bpy.context.active_object
    o.scale = (1, thick / width, 1)
    a = math.radians(angle)
    d = Vector((math.cos(a), 0, math.sin(a)))
    o.location = d * (base_r + length / 2 - 0.05) + Vector((0, y, 0))
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    return bevel(put(o, m), 0.01, 2)


def wing(m, side, m2):
    """Ala de tres plumas a cada lado (Maestro y Leyenda)."""
    for k, (ang, ln) in enumerate([(12, 0.85), (-8, 0.75), (-28, 0.6)]):
        a = ang if side > 0 else 180 - ang
        blade(m if k % 2 == 0 else m2, ln, 0.16, a, 0.78, 0.05, y=0.04)


def medal(key, color, metal, rough, level):
    reset()
    base = mat('base', color, metal, rough)
    dark = mat('oscuro', tuple(c * 0.35 for c in color), metal, rough + 0.1)
    rubber = mat('hule', (0.035, 0.035, 0.04), 0.0, 0.75)
    steel = mat('acero', (0.8, 0.82, 0.85), 1.0, 0.2)
    gem = mat('gema', (0.6, 0.85, 1.0) if key != 'leyenda' else (1.0, 0.35, 0.3), 0.0, 0.05, emit=1.2)

    # Blasón detrás del disco: rombo (Plata+), estrella de 8 puntas (Platino+).
    def diamond(m, size, rot, y):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.active_object
        o.location = (0, y, 0.05)
        o.rotation_euler = (0, math.radians(rot), 0)
        o.scale = (size, 0.08, size)
        return bevel(put(o, m), 0.03)

    if level >= 2:
        diamond(dark, 1.95, 45, 0.12)
    if level >= 4:
        diamond(base, 1.85, 0, 0.16)
    if level >= 6:  # alas: plumas largas a cada lado
        for side in (1, -1):
            for k, (ang, ln, w) in enumerate([(22, 1.7, 0.24), (6, 1.6, 0.23), (-10, 1.4, 0.21), (-26, 1.15, 0.18)]):
                blade(base if k % 2 == 0 else dark, ln, w, ang if side > 0 else 180 - ang, 0.75, 0.05, y=0.2)

    # Disco de pesa: cara de hule, aros de metal, centro de acero.
    face = mat('cara', color, metal, min(0.6, rough + 0.2)) if level else rubber
    cyl(0.84, 0.16, face)
    torus(0.82, 0.07, dark if level else steel)
    if level >= 1:
        torus(0.5, 0.045, dark)
    cyl(0.24, 0.22, steel)
    cyl(0.13, 0.24, rubber)
    for a in (45, 135, 225, 315):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.active_object
        r = math.radians(a)
        o.location = (math.cos(r) * 0.7, -0.09, math.sin(r) * 0.7)
        o.rotation_euler = (0, -r, 0)
        o.scale = (0.18, 0.03, 0.05)
        bevel(put(o, dark if level else steel), 0.01)
    # Estrellas de la liga en el aro (1 por nivel, máx. 3) para Bronce, Oro…
    if level >= 3:  # corona de picos arriba
        for a in (65, 90, 115):
            blade(base, 0.5 if a == 90 else 0.36, 0.15, a, 0.84)
    if level >= 5:  # gema sobre la corona
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.16, location=(0, -0.05, 1.3))
        put(bpy.context.active_object, gem)
    if level >= 7:  # laurel inferior
        for i in range(7):
            a = 215 + i * 18.3
            blade(base, 0.24, 0.09, a, 0.9)

    # Cámara frontal ortográfica y luces de estudio.
    sc = bpy.context.scene
    cd = bpy.data.cameras.new('c')
    cd.type = 'ORTHO'
    cd.ortho_scale = 4.6 if level >= 6 else 3.1 if level >= 2 else 2.4
    cam = bpy.data.objects.new('c', cd)
    sc.collection.objects.link(cam)
    cam.location = (0.0, -8, 0.2 if level >= 5 else 0.1 if level >= 3 else 0)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    for name, loc, e, s in [('key', (2.5, -4, 3), 500, 3), ('fill', (-3, -3, -1), 180, 4), ('rim', (0, 3, 3), 400, 2)]:
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = e
        ld.size = s
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_mode = 'QUATERNION'
        lo.rotation_quaternion = (Vector((0, 0, 0)) - Vector(loc)).normalized().to_track_quat('-Z', 'Y')
    sc.render.filepath = os.path.join(OUT, f'{key}.png')
    bpy.ops.render.render(write_still=True)
    print('OK', key, flush=True)


os.makedirs(OUT, exist_ok=True)
for t in TIERS:
    medal(*t)
