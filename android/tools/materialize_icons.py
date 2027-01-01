#!/usr/bin/env python3
"""Restore launcher icon PNGs from the checked-in base64 asset before compiling resources."""
import base64
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSET = ROOT / 'android' / 'tools' / 'ic_launcher_assets.json'

data = json.loads(ASSET.read_text(encoding='utf-8'))
if data.get('format') != 'png-base64':
    raise SystemExit('unsupported icon asset format')
for density, encoded in data['densities'].items():
    if density not in {'mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'}:
        raise SystemExit('unknown density: ' + density)
    target = ROOT / 'android' / 'res' / ('mipmap-' + density) / 'ic_launcher.png'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(base64.b64decode(encoded, validate=True))
print('launcher icons restored: ' + ', '.join(sorted(data['densities'])))
