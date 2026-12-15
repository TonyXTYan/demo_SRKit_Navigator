# AGENTS.md

Notes for coding agents (Claude Code reads this through `CLAUDE.md`). The human entry point is `README.md`, which has the build, the checks and the sibling repositories.

- This is the Relativistic Navigator, one web page on SRKit. It was `navigator/` in `TonyXTYan/SRKit` until 15 Dec 2026. SRKit is the submodule `srkit/`, pinned to one commit; physics changes belong in SRKit, then the pin moves here.
- Branches: `claude/dev` is the working branch and the default; Pages publishes `main` (`.github/workflows/pages.yml`). Work on a branch; nothing is pushed or merged to `main` until Tony says it is ready.
- `relativistic-navigator.html` and `srkit-views.js` are built files, committed on purpose: never edit them by hand. Rebuild from `src/` and run `tools/check.sh` (`SKIP_BROWSER=1` without Playwright); it fails if the committed copies differ from the build.
- `src/stars.json` is not under the MIT licence (SIMBAD, ODbL 1.0; `STAR-DATA.md`). Other repositories build their star tables from it.
- Every physics number cites a row of SRKit's oracle (`srkit/oracle/oracle.csv`) or a check. Say when a claim is inferred rather than tested.
