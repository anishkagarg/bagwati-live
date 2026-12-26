"""Checks every material: files match metadata, sizes match the level, edges tile, normals are unit length, maps stay under budget."""
import json, pathlib, numpy as np
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent / 'materials'; bad = []; size = dict(low=512, medium=1024, high=2048)
for d in sorted(p for p in root.iterdir() if p.is_dir()):
    m = json.loads((d / 'metadata.json').read_text())
    for level, files in m['qualityLevels'].items():
        total = 0
        for kind, f in files.items():
            p = d / f; total += p.stat().st_size; a = np.asarray(Image.open(p).convert('RGB'), float); want = size[p.parent.name]
            if a.shape[:2] != (want, want): bad.append(f'{d.name}/{f} is {a.shape[:2]}')
            for ax in (0, 1):  # the jump across the seam must look like any other neighbouring pair of rows
                step = np.abs(np.diff(a, axis=ax)).mean(axis=(1 - ax, 2)); seam = np.abs(np.take(a, 0, ax) - np.take(a, -1, ax)).mean()
                if seam > np.percentile(step, 99) * 1.4 + 1: bad.append(f'{d.name}/{f} seam {seam:.1f} vs {np.percentile(step, 99):.1f}')
            if kind.startswith('normal'):
                l = np.linalg.norm(a / 127.5 - 1, axis=2)
                if abs(l - 1).mean() > .03 or a[..., 2].min() < 127: bad.append(f'{d.name}/{f} normals not unit')
        if level == 'low' and total > 600e3: bad.append(f'{d.name} low is {total / 1e3:.0f} KB')
        print(d.name, level, f'{total / 1024:.0f} KB')
print('FAIL\n' + '\n'.join(bad) if bad else 'textures ok'); raise SystemExit(bool(bad))
