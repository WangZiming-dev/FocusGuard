#!/usr/bin/env python3
"""从 1024x1024 源图生成 electron-builder 所需的全部图标格式。

用法: python3 scripts/make-icons.py
输出: build/icon.icns / build/icon.ico / build/icon.png / build/icon-256.png
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print('需要 Pillow: pip3 install pillow')
    sys.exit(1)

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / 'build'
SRC = BUILD / 'icon-source' / 'icon-clean.png'

if not SRC.exists():
    print(f'找不到源图: {SRC}')
    sys.exit(1)

img = Image.open(SRC).convert('RGBA')
if img.size != (1024, 1024):
    img = img.resize((1024, 1024), Image.LANCZOS)

# --- 通用 PNG / Windows PNG ---
img.resize((512, 512), Image.LANCZOS).save(BUILD / 'icon.png')
img.resize((256, 256), Image.LANCZOS).save(BUILD / 'icon-256.png')
img.resize((64, 64), Image.LANCZOS).save(BUILD / 'icon-64.png')

# --- Windows ICO (多尺寸) ---
sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
img.save(BUILD / 'icon.ico', format='ICO', sizes=sizes)

# --- macOS ICNS (iconset + iconutil) ---
iconset = BUILD / 'icon.iconset'
if iconset.exists():
    shutil.rmtree(iconset)
iconset.mkdir()

pairs = [
    ('icon_16x16.png', 16),
    ('icon_16x16@2x.png', 32),
    ('icon_32x32.png', 32),
    ('icon_32x32@2x.png', 64),
    ('icon_128x128.png', 128),
    ('icon_128x128@2x.png', 256),
    ('icon_256x256.png', 256),
    ('icon_256x256@2x.png', 512),
    ('icon_512x512.png', 512),
    ('icon_512x512@2x.png', 1024),
]
for name, size in pairs:
    img.resize((size, size), Image.LANCZOS).save(iconset / name)

if sys.platform == 'darwin':
    out = BUILD / 'icon.icns'
    if out.exists():
        out.unlink()
    subprocess.run(['iconutil', '-c', 'icns', str(iconset), '-o', str(out)], check=True)
    print(f'生成: {out} ({out.stat().st_size // 1024} KB)')
else:
    print('非 macOS 环境，跳过 icns（Windows/Linux 打包不需要）')

for name in ['icon.png', 'icon-256.png', 'icon.ico']:
    p = BUILD / name
    print(f'生成: {p} ({p.stat().st_size // 1024} KB)')
