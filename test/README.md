# Navigator checks

Build the page first (the commands are in the Navigator's [README](../README.md#building-and-checking)), or run `tools/check.sh`, which builds and runs all of these (`SKIP_BROWSER=1` leaves out the browser checks). By hand, from the repository root:

```sh
node --test test/page.test.mjs
node test/backend-parity.js
node test/reach-traveller.js
node test/sky-physics.js
node test/browser-smoke.js
node test/page-smoke.js
node test/sky-smoke.js
node test/views-smoke.js
```

The browser checks (`browser-smoke.js`, `page-smoke.js`, `sky-smoke.js`, `views-smoke.js`) need Playwright and use its own Chromium; set `SRG_CHROMIUM` to use another browser, and `NODE_PATH` if Playwright is installed outside the checkout.

`backend-parity.js`, `reach-traveller.js` and `browser-smoke.js` were written for the first port of the Navigator, which used a Navigator-only Rust module. The backend they load now is SRKit's general engine behind `src/srkit-navigator.js`, so they are the acceptance test for the port: 7,145 and 926 assertions against the original equations, and 61 browser checks.

`backend-parity.js` loads the generated embedded WebAssembly adapter in a clean
Node VM. It compares trip plans, ship clocks before/during/after a trip,
light-cone inverses and intersections, orbits, optics and Lorentz boosts with
an independent copy of the original Navigator formulas. It verifies that the
compiled backend is called and that unavailable WebAssembly is an explicit
failure. The legacy fixture is test-only and never loaded by the application.

`reach-traveller.js` checks the conservative reach contour against the original
construction and its rest-frame flip-and-burn limit. Test-traveller emission
times are checked with independent monotone bisection in three dimensions,
including their waiting period before launch.

`sky-physics.js` checks the sky's optics against SRKit: the vertex shader's Doppler factor and aberrated direction, run in float32 as a GPU would, match `optics.observe` from straight ahead to straight behind at rapidities 0.1 to 8, and a Gaussian splat's angular size σ/D matches SRKit's own local magnification of the sky (along and across, since aberration is conformal). So a splat's flux scales as D², like a point star, and its surface brightness as D⁴. It runs the shader's arithmetic in Node, not on a GPU, and fails if the shader lines it transcribes change.

`browser-smoke.js` exercises actual controls, clock states and chart switches
on desktop and a 390 px viewport. It also opens the single-file build with
network requests blocked to verify that its embedded physics backend works
without a separate Wasm download. If a managed browser blocks the file scheme
with `ERR_BLOCKED_BY_ADMINISTRATOR`, the runner explicitly reports that direct
file navigation is unavailable and instead boots the same standalone HTML with
all HTTP requests blocked. Other navigation failures remain failures. It checks
page errors and visible numerical readouts. Device sensors, headset hardware and the optional external three.js
renderer are outside this backend-port smoke test.

`page.test.mjs` checks what stands round the panels, in Node: the shared parts of the Physics Kits are
as they were taken, the page has every part that its scripts ask for, the credits stand, words have the
contrast to be read in every style, and the views have none of the page's theme.

`page-smoke.js` checks the same in a browser: each style on a wide window and a phone's, the menu for
colours and style, the button that hides the ride's column, and that a copied link opens the ride and
the controls as they stood. With `PAGE_SHOTS=<dir>` it saves screenshots.

`views-smoke.js` checks `srkit-views.js` in a browser: every panel mounts, draws, follows ship time and fits its box, with no page errors; for the sky, the map and the spacetime chart, a view draws the same pixels as the same panel of a freshly loaded Navigator page, given the same ride and size (under 1% may differ); `destroy()` removes a view. With `VIEWS_SHOTS=<dir>` it saves screenshots.

The comparison tolerances accommodate binary64 differences between native
JavaScript transcendental functions and Rust `libm`, especially null-coordinate
inversion at high gamma. They are regression tolerances rather than certified
physical error bounds or a frozen bitwise determinism contract.

`sky-smoke.js` exercises the inline and full-window sky controls independently
of the backend suite: no-WebGL fallback, unavailable-CDN retry, focus
containment and restoration, 320 × 240 layout, renderer state, context
restoration (when `WEBGL_lose_context` is exposed), and a switch to 3D spacetime.
Set `SRG_THREE` to a local copy of three.js r128 for an offline run.

Frame rate is not tested here: `?benchmark=1` is a manual check, described in
the README's [Sky and galaxy renderers](../README.md#sky-and-galaxy-renderers).
