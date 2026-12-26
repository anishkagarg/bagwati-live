"""Flat close-up of each bag's material for the material card, lit from the top left. Run after textures.py."""
import re, pathlib, numpy as np
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent; (root / 'swatches').mkdir(exist_ok=True)
for id, c, tex in re.findall(r"id: '(\w+)'.*?c: \[([\d, ]+)\].*?tex: '(\w+)'", (root / 'src/main.js').read_text()):
    d = root / 'materials' / tex / 'medium'; w = 380 if tex == 'croc' else 420; box = (120, 120, 120 + w, 120 + round(w * 176 / 464))
    a = np.asarray(Image.open(d / 'basecolor.webp').convert('L').crop(box).resize((464, 176)), float)[..., None] / 170
    n = np.asarray(Image.open(d / 'normal.webp').convert('RGB').crop(box).resize((464, 176)), float) / 127.5 - 1
    light = np.clip(n @ [-.5, .55, .67], 0, None)[..., None] / .67; shine = 0 if tex == 'suede' else (np.clip(n @ [-.27, .3, .915], 0, None)[..., None] ** 26) * (26 if tex == 'croc' else 9)
    Image.fromarray(np.clip(np.array([int(x) for x in c.split(',')]) * a * (.35 + .65 * light) + shine, 0, 255).astype(np.uint8)).save(root / 'swatches' / f'{id}.webp', quality=86)
