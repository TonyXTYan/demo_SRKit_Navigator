"""Build the Relativistic Navigator mockup.

Usage: python3 -I build_nav.py <navigator.src.html> <stars.json> <out.html> [--standalone] [--stamp VERSION]

Injects the star list, the engine (srkit-backend.js) and the page logic (navigator-core.js) into the template. With --standalone, wraps the page in its own HTML skeleton so it runs as an
ordinary web page (needed for phone gyro and WebXR, which the claude.ai artifact viewer blocks).

With --stamp VERSION, writes a build stamp that the page's Debug panel shows: the artifact version it is published as,
the git commit and branch, byte comparisons of the template, core, star catalogue and packager against that commit,
separate input hashes (including the generated backend), and the build time (UTC). Matching bytes alone do not
verify how the generated backend was compiled. Commit the source first, then build with the stamp.
"""
import datetime
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

src, data, out = sys.argv[1:4]
opts = sys.argv[4:]
standalone = '--standalone' in opts
version = opts[opts.index('--stamp') + 1] if '--stamp' in opts else None
def read_text_input(path):
    # Preserve the exact raw byte evidence and the previous universal-newline
    # behaviour of open(..., encoding='utf-8') for the injected text.
    content = Path(path).read_bytes()
    return content, content.decode('utf-8').replace('\r\n', '\n').replace('\r', '\n')


raw = Path(src).read_bytes()
s = raw.decode('utf-8')
backend_path = os.path.join(os.path.dirname(os.path.abspath(src)), 'srkit-backend.js')
core_path = os.path.join(os.path.dirname(os.path.abspath(src)), 'navigator-core.js')
backend_raw, backend = read_text_input(backend_path)
core_raw, core = read_text_input(core_path)
assert '</script' not in core.lower()
assert s.count('/*SRKIT_BACKEND*/') == 1 and s.count('/*NAVIGATOR_CORE*/') == 1
s = s.replace('/*SRKIT_BACKEND*/', backend.replace('</', '<\\/')).replace('/*NAVIGATOR_CORE*/', core)
catalogue_raw, catalogue = read_text_input(data)
j = catalogue.replace('</', '<\\/')
assert s.count('/*STARS_JSON*/') == 1 and s.count('/*BUILD_INFO*/') == 1
info = None
if version is not None:
    d = os.path.dirname(os.path.abspath(src))

    def run_git(*args):
        try:
            return subprocess.run(['git', '-C', d, *args], capture_output=True)
        except OSError:
            return None

    def git(*args):
        result = run_git(*args)
        return result.stdout.decode('utf-8', errors='replace').strip() if result and result.returncode == 0 else ''

    full_commit = git('rev-parse', 'HEAD')
    commit = full_commit[:12]
    branch = git('rev-parse', '--abbrev-ref', 'HEAD')
    top = git('rev-parse', '--show-toplevel')

    def input_info(path, content):
        rel = None
        if top:
            try:
                # Never disclose an absolute path (or a path outside this checkout).
                rel = Path(path).resolve().relative_to(Path(top).resolve()).as_posix()
            except ValueError:
                pass
        result = run_git('show', f'{full_commit}:{rel}') if full_commit and rel is not None else None
        at_head = bool(result and result.returncode == 0 and result.stdout == content)
        return {'path': rel, 'sha256': hashlib.sha256(content).hexdigest(), 'at_head': at_head}

    inputs = {
        'template': input_info(src, raw),
        'core': input_info(core_path, core_raw),
        'catalogue': input_info(data, catalogue_raw),
        'packager': input_info(__file__, Path(__file__).read_bytes()),
        'backend': input_info(backend_path, backend_raw),
    }
    tracked_clean = all(inputs[key]['at_head'] for key in ('template', 'core', 'catalogue', 'packager'))
    # The usual generated backend is untracked. Even when it is tracked and
    # byte-identical, that is not proof it was built from the pinned SRKit.
    at_head = tracked_clean and inputs['backend']['at_head']
    remote = git('config', '--get', 'remote.origin.url')
    info = {'version': version, 'commit': commit or None, 'branch': branch or None, 'clean': at_head,
            'tracked_clean': tracked_clean, 'inputs': inputs, 'backend_build_verified': False,
            'built': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC'),
            'src': hashlib.sha256(raw + core.encode('utf-8') + backend.encode('utf-8') + j.encode('utf-8')).hexdigest()[:12],
            'path': inputs['template']['path'],
            'repo': remote.split('@')[-1].replace(':', '/').removesuffix('.git').split('github.com/')[-1] if 'github.com' in remote else None}
page = s.replace('/*STARS_JSON*/', j).replace('/*BUILD_INFO*/null', json.dumps(info).replace('</', '<\\/'))
if standalone:
    page = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
            '<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}'
            'body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>'
            + page + '</body></html>\n')
open(out, 'w', encoding='utf-8').write(page)
print(f'{out}: {len(page) / 1e6:.2f} MB{" (standalone)" if standalone else ""}' + (f'; stamp {json.dumps(info)}' if info else ''))
