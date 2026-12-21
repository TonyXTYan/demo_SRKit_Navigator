"""Install the Vector cockpit alongside Navigator after previews_manifest.py."""
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / 'src/previews'
legacy = ('cockpit-vector/', 'cockpit-relay/', 'cockpit-atlas/')
redirect = """<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="refresh" content="0; url=../cockpit/">
<title>Vector cockpit</title>
<a href="../cockpit/">Continue to the Vector cockpit</a></html>
"""


def install(site):
    manifest = site / 'previews.json'
    data = json.loads(manifest.read_text(encoding='utf-8'))
    branch, sha = data['source'].rsplit('@', 1)
    assets = site / 'cockpit-assets'
    assets.mkdir(exist_ok=True)
    for file in (src / 'sky.webp', src / 'sky.js', src / 'preview.js', src / 'guidance.js',
                 src / 'charts.js', src / 'panel.js', src / 'instruments.js', root / 'src/stars.json', root / 'STAR-DATA.md',
                 src / 'spacecraft.js', src / 'three-r128.min.js', src / 'THREE-LICENSE.txt',
                 root / 'srkit-cockpit.js'):
        shutil.copyfile(file, assets / file.name)
    page = (src / 'index.html').read_text(encoding='utf-8').replace(
        '{{styles}}', (src / 'theme.css').read_text(encoding='utf-8'))
    page = page.replace('{{version}}', sha)
    path = 'cockpit/'
    (site / path).mkdir(exist_ok=True)
    (site / path / 'index.html').write_text(page, encoding='utf-8')
    # Preserve old bookmarks without advertising duplicate previews.
    for alias in legacy:
        (site / alias).mkdir(exist_ok=True)
        (site / alias / 'index.html').write_text(redirect, encoding='utf-8')
    entry = dict(path=path, label='Vector cockpit', branch=branch, sha=sha, visibility='public')
    data['previews'] = [p for p in data['previews'] if p['path'] not in (*legacy, path)] + [entry]
    manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    install(Path(sys.argv[1]))
