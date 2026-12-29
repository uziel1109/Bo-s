"""Une los cuadros renderizados de cada ejercicio en una tira WebP horizontal para la app.

Uso: python make_sheets.py carpeta_cuadros src/renderer/src/assets/exercises [--size 300]
"""
import os
import sys

from PIL import Image

src, out = sys.argv[1], sys.argv[2]
size = int(sys.argv[sys.argv.index('--size') + 1]) if '--size' in sys.argv else 300
os.makedirs(out, exist_ok=True)
for key in sorted(os.listdir(src)):
    files = sorted(f for f in os.listdir(os.path.join(src, key)) if f.endswith('.png'))
    if len(files) < 14:
        continue
    sheet = Image.new('RGBA', (size * len(files), size), (0, 0, 0, 0))
    for i, f in enumerate(files):
        im = Image.open(os.path.join(src, key, f)).convert('RGBA').resize((size, size), Image.LANCZOS)
        sheet.paste(im, (i * size, 0))
    sheet.save(os.path.join(out, f'{key}.webp'), 'WEBP', quality=72, method=6)
    print(key, os.path.getsize(os.path.join(out, f'{key}.webp')) // 1024, 'KB')
