#!/usr/bin/env bash
# Everything that must pass before a change is committed: the page and the views build from the sources and the pinned
# SRKit, the committed copies are exactly those builds, the parity checks against the original equations, and the
# browser checks (these need Playwright; set SKIP_BROWSER=1 to leave them out).
# Run from anywhere. Needs SRKit's pinned Rust toolchain (srkit/rust-toolchain.toml), Python 3 and Node.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
step() { printf '\n== %s\n' "$*"; }

cd "$root"
[[ -f srkit/tools/build_js.py ]] || { echo 'srkit/ is empty: run git submodule update --init'; exit 1; }
tmp="${TMPDIR:-/tmp}"
step "build";                       python3 -I src/build_srkit.py
python3 -I src/build_nav.py src/navigator.src.html src/stars.json "$tmp/navigator-check.html" --standalone
step "the committed page is this build";  cmp "$tmp/navigator-check.html" relativistic-navigator.html
python3 -I src/build_views.py src/navigator.src.html src/stars.json "$tmp/srkit-views-check.js"
step "the committed views are this build"; cmp "$tmp/srkit-views-check.js" srkit-views.js
step "the committed cockpit is this build"
python3 -I src/build_cockpit.py "$tmp/srkit-cockpit-check.js"
cmp "$tmp/srkit-cockpit-check.js" srkit-cockpit.js
step "Vector guidance"; node test/vector-flight.js
step "parity";                      node test/backend-parity.js; node test/reach-traveller.js; node test/sky-physics.js
if [[ "${SKIP_BROWSER:-}" != 1 ]]; then
  step "cockpit";                   node test/cockpit-smoke.js
  step "cockpit previews";          node test/cockpit-previews.js
  step "browser";                   node test/browser-smoke.js
  step "sky";                       node test/sky-smoke.js
  step "views";                     node test/views-smoke.js
fi
printf '\nall checks passed\n'
