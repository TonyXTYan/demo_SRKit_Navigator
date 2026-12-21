"""Install the interactive cockpit previews alongside Navigator after previews_manifest.py."""
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / 'src/previews'
layouts = {'Vector': 'Default flight deck', 'Relay': 'Analog instruments', 'Atlas': 'Navigation chart'}


def install(site):
    manifest = site / 'previews.json'
    data = json.loads(manifest.read_text(encoding='utf-8'))
    branch, sha = data['source'].rsplit('@', 1)
    assets = site / 'cockpit-assets'
    assets.mkdir(exist_ok=True)
    for file in (src / 'sky.webp', src / 'preview.js', root / 'srkit-cockpit.js'):
        shutil.copyfile(file, assets / file.name)
    page = (src / 'index.html').read_text(encoding='utf-8').replace(
        '{{styles}}', (src / 'theme.css').read_text(encoding='utf-8'))
    page = page.replace('{{version}}', sha)
    for name, description in layouts.items():
        path = f'cockpit-{name.lower()}/'
        (site / path).mkdir(exist_ok=True)
        (site / path / 'index.html').write_text(
            page.replace('{{name}}', name).replace('{{layout}}', name.lower()), encoding='utf-8')
        entry = dict(path=path, label=f'{name} cockpit · {description}', branch=branch,
                     sha=sha, visibility='public')
        data['previews'] = [p for p in data['previews'] if p['path'] != path] + [entry]
    # Stable entry point for pilots without a specific layout in mind.
    (site / 'cockpit').mkdir(exist_ok=True)
    shutil.copyfile(site / 'cockpit-vector/index.html', site / 'cockpit/index.html')
    manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    install(Path(sys.argv[1]))
