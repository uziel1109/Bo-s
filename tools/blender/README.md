# Animaciones 3D y medallas (Blender)

Requiere `bpy` (Blender como módulo de Python) y Pillow: `pip install bpy pillow`.

1. Exportar las posiciones de la animación 2D:
   `npx esbuild src/renderer/src/lib/exerciseRig.ts --bundle --format=esm --outfile=tools/blender/rig.mjs && node tools/blender/dump.mjs 14 > anims.json`
2. Renderizar los cuadros: `python tools/blender/render_exercises.py anims.json frames --size 360 --samples 10 --resume`
3. Crear las tiras WebP de la app: `python tools/blender/make_sheets.py frames src/renderer/src/assets/exercises --size 260`
4. Medallas de las ligas: `python tools/blender/render_medals.py medallas --size 320`, luego convertir a WebP en `src/renderer/src/assets/ranks/`.

Cada tira tiene 14 cuadros, de la posición inicial a la final; la app la recorre de ida y vuelta.
Si falta la tira de un ejercicio, la app usa la figura dibujada.
