#!/usr/bin/env python3
"""Gera ícones PNG da PWA (192/512/maskable/apple-touch) a partir da marca.
Uso: python3 scripts/generate-icons.py  (requer Pillow)
Nota: o push por snapshot do conector GitHub só aceita UTF-8, por isso
os PNG não vão no repositório; o manifest usa o favicon.svg."""
from PIL import Image, ImageDraw

def icon(size, path, maskable=False):
    img = Image.new('RGB', (size, size), (10, 46, 92))
    d = ImageDraw.Draw(img, 'RGBA')
    s = size / 64
    cols = [(13,34,9,17,(255,255,255,174)),(27.5,25,9,26,(255,255,255,230)),(42,15,9,36,(50,213,131,255))]
    for x,y,w,h,c in cols:
        d.rounded_rectangle([x*s, y*s, (x+w)*s, (y+h)*s], radius=2.5*s, fill=c)
    img.save(path)

if __name__ == '__main__':
    icon(192, 'public/icon-192.png')
    icon(512, 'public/icon-512.png')
    icon(512, 'public/icon-maskable-512.png', True)
    icon(180, 'public/apple-touch-icon.png')
    print('ícones gerados em public/')
