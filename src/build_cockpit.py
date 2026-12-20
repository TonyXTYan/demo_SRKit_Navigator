"""Build the standalone, engine-independent cockpit script."""

import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parent.parent
src = root / "src/cockpit"
parts = [
    "/* SRKit Cockpit\n" + (root / "LICENSE").read_text() + "*/",
    '(() => {\n"use strict";',
    "const shell = " + json.dumps((src / "shell.html").read_text()) + ";",
    "const css = " + json.dumps((src / "fullscreen.css").read_text()) + ";",
    *((src / name).read_text() for name in ("ball.js", "heading.js", "flight.js", "hdr.js")),
    "globalThis.SRKitCockpit = Object.freeze({mount: mountFlightUI, attitudeBall, drawHeading, createHDR});",
    "})();\n",
]
Path(sys.argv[1]).write_text("\n".join(parts))
