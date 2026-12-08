"""
Banner con foto para los correos del disparador.
Foto + capa de color del programa con degradado + título en Poppins blanco,
renderizado a 2x (1300 px de ancho; se muestra a 650 px en el correo).

Uso:   python3 tools/banner_foto.py EJEMPLO_VERTICAL      (o EJEMPLO_HORIZONTAL)
Luego: convertir el JPG a base64 en src/img_header_<ID>.html (ver README).
Requiere: Pillow, numpy y Poppins-Regular.ttf / Poppins-Bold.ttf en ./fonts
          (Poppins se descarga de Google Fonts, licencia OFL).

Tipos de degradado:
  · vertical   → opacidad lineal de arriba (a0) a abajo (a1). Uniforme en horizontal.
                 Útil para replicar el banner de una web con texto abajo a la izquierda.
  · horizontal → opacidad 0 hasta 'desde' y máxima desde 'hasta' (fracciones del ancho),
                 con transición suave (smoothstep). lado='derecha' = color a la derecha.
                 Útil cuando la persona de la foto está a un lado y el título va al otro.

Autor: Carlos Joel Santiago Ormeño Mendívil · © 2026 Todos los derechos reservados.
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FUENTES = os.environ.get('FUENTES', os.path.join(os.path.dirname(__file__), '..', 'fonts')) + os.sep

PROGRAMAS = {
    # Foto con el sujeto a la derecha: capa vertical y título abajo a la izquierda.
    'EJEMPLO_VERTICAL': {
        'foto': 'mi_foto_banner.jpg',                  # foto original (no incluida en el repo)
        'recorte': (0.0, 0.0, 1300.0, 668.0),          # x, y, ancho, alto en la foto original
        'tamano': (1300, 668),                         # se muestra a 650 × 334
        'color': (0, 80, 88),                          # #005058
        'degradado': {'tipo': 'vertical', 'a0': 0.33, 'a1': 1.00},
        # (fuente, tamaño px a 2x, texto, x, y)
        'lineas': [
            ('Poppins-Regular.ttf', 50.8, 'Maestría 100% virtual', 194.0, 324.0),
            ('Poppins-Bold.ttf',    74.5, 'Nombre del programa',   192.0, 390.0),
        ],
        'salida': 'banner_vertical',
    },
    # Foto con el sujeto a la izquierda: color desde la derecha y título a la derecha.
    'EJEMPLO_HORIZONTAL': {
        'foto': 'mi_foto_banner.jpg',
        'recorte': (0.0, 0.0, 1024.0, 458.4),
        'tamano': (1300, 582),                         # se muestra a 650 × 291
        'color': (189, 23, 20),                        # #BD1714
        'degradado': {'tipo': 'horizontal', 'lado': 'derecha', 'desde': 0.27, 'hasta': 0.50, 'max': 0.95},
        'bloque_texto': {                              # posición calculada, centrado en vertical
            'x': 604, 'centro_y': 291,
            'eyebrow': ('Poppins-Regular.ttf', 38, 'Maestría 100% virtual'),
            'titulo': ('Poppins-Bold.ttf', 52, ['Nombre del programa', 'en dos o tres líneas']),
            'interlineado': 1.18, 'separacion': 14,
        },
        'calidad': 86,
        'salida': 'banner_horizontal',
    },
}


def _alfa(p, ancho, alto):
    d = p['degradado']
    if d['tipo'] == 'vertical':
        return np.linspace(d['a0'], d['a1'], alto, dtype=np.float32)[:, None, None] * np.ones((1, ancho, 1), np.float32)
    x = np.linspace(0, 1, ancho, dtype=np.float32)
    if d.get('lado', 'derecha') == 'izquierda':
        x = 1 - x
    t = np.clip((x - d['desde']) / (d['hasta'] - d['desde']), 0, 1)
    a = d['max'] * t * t * (3 - 2 * t)                 # smoothstep
    return a[None, :, None] * np.ones((alto, 1, 1), np.float32)


def _lineas_bloque(b):
    """Convierte un bloque (eyebrow + título) en líneas con posición, centrado en vertical."""
    fe, se, te = b['eyebrow']
    ft, st, tl = b['titulo']
    alto_e = ImageFont.truetype(FUENTES + fe, se).getbbox('Maestría')[3]
    paso = st * b['interlineado']
    y = b['centro_y'] - (alto_e + b['separacion'] + paso * len(tl)) / 2
    lineas = [(fe, se, te, b['x'], y)]
    y += alto_e + b['separacion'] - st * 0.25          # compensa el espacio superior de Poppins
    for t in tl:
        lineas.append((ft, st, t, b['x'], y))
        y += paso
    return lineas


def construir(p):
    ancho, alto = p['tamano']
    x, y, w, h = p['recorte']
    foto = Image.open(p['foto']).convert('RGB')
    base = foto.resize((ancho, alto), Image.LANCZOS, box=(x, y, x + w, y + h))
    arr = np.asarray(base).astype(np.float32)
    alfa = _alfa(p, ancho, alto)
    color = np.array(p['color'], np.float32)[None, None, :]
    img = Image.fromarray((arr * (1 - alfa) + color * alfa).clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    for fuente, tam, texto, tx, ty in (p.get('lineas') or _lineas_bloque(p['bloque_texto'])):
        d.text((tx, ty), texto, font=ImageFont.truetype(FUENTES + fuente, tam), fill=(255, 255, 255))
    img.save(p['salida'] + '.jpg', quality=p.get('calidad', 84), optimize=True, progressive=True, subsampling=0)
    return img


if __name__ == '__main__':
    for nombre in (sys.argv[1:] or ['EJEMPLO_HORIZONTAL']):
        print(nombre, construir(PROGRAMAS[nombre]).size)
