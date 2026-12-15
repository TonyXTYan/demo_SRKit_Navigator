# Contributing

Thank you for helping with the Relativistic Navigator. Bug reports, physics corrections, documentation and code are all welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree the approach.
- A wrong number that comes from the engine itself may belong in [SRKit's issues](https://github.com/TonyXTYan/SRKit/issues); if unsure, file it here.
- By contributing you agree that your work is released under this repository's licence (`LICENSE`, MIT).
- Write documentation, comments and messages in British English.

## Building and checking

You need SRKit's pinned Rust toolchain (`srkit/rust-toolchain.toml`), Python 3 and Node. The browser checks need Playwright (`npm install --no-save playwright@1 && npx playwright install chromium`); `SKIP_BROWSER=1 tools/check.sh` leaves them out, and CI runs them.

```sh
git clone --recurse-submodules <your fork>
tools/check.sh
```

`tools/check.sh` runs every check CI runs. Please run it before you open a pull request; CI runs it again on the PR.

## Physics rules

These keep the numbers trustworthy, so reviews hold to them.

- **Physics lives in SRKit.** The page computes nothing relativistic itself; `src/srkit-navigator.js` only converts units and names. A change to the physics is a PR to [SRKit](https://github.com/TonyXTYan/SRKit) first; the Navigator then moves its `srkit/` pin to that commit.
- **Oracle.** Every physics number on the page or in the tests is derived in the PR or cited by its row ID in SRKit's oracle (`srkit/oracle/oracle.csv`, rows `SR-nn` and `DT-nn`); do not copy the number itself.
- **Built files.** `relativistic-navigator.html` and `srkit-views.js` are built from `src/` and committed. Never edit them by hand: rebuild them (README, "Building and checking") and commit the result; `tools/check.sh` fails if they differ from the build.
- **Star data.** `src/stars.json` is under ODbL 1.0, not MIT (`STAR-DATA.md`). Regenerate it with `src/build_stars.py`; do not edit it by hand.
- **Say what was checked.** In the PR, separate what you tested from what you argued but did not test.

## Pull requests

- Open pull requests against `main`. Keep each one to a single change; small PRs are reviewed faster.
- Fill in the PR template's checklist.
- CI must pass. The maintainer may ask for a derivation or a test before merging.

## Conduct and security

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.
