# Relativistic Navigator

A single web page for exploring relativistic travel: plan a ride at constant proper acceleration to a real star, the Galactic centre or Andromeda, and see the clocks, the sky, the maps and the spacetime charts as the traveller would, each drawn from what light has actually reached the ship. It doubles as a shareable explainer, so its text is written for general readers.

The page is [`relativistic-navigator.html`](relativistic-navigator.html): one file, with the engine and the star table embedded. Live: <https://tonyxtyan.github.io/demo_SRKit_Navigator/>.

**Branches.** `claude/dev` is the default and working branch: changes go there first (or to a branch off it). `.github/workflows/pages.yml` publishes from `main` only, when a push to `main` changes the page, the cockpit bundle, the preview sources, the workflow or the site tools (or when the workflow is run by hand), so the live page changes only when `main` does. The site is the page as `index.html`, with `LICENSE`, `STAR-DATA.md`, a `sitemap.xml` (`tools/sitemap.py`) and a `previews.json` (`tools/previews_manifest.py`) that lists the noindex Vector cockpit preview built by `tools/cockpit_previews.py`.

The Navigator was part of the [SRKit](https://github.com/TonyXTYan/SRKit) repository (in `navigator/`) until 15 December 2026, when it moved here with its history so that SRKit holds only the engine. SRKit is a git submodule in `srkit/`, pinned to one commit: after cloning, run `git submodule update --init`. To move to a newer engine, check out that commit in `srkit/`, rebuild, run the checks and commit the new pin.

## On SRKit

All of the Navigator's physics runs on SRKit, compiled to WebAssembly and embedded in the page: ride planning and state, orbit clocks and motion, light-cone intersections, the null-coordinate inverses, Doppler and aberration, boosts, reach contours and test travellers. [`src/srkit-navigator.js`](src/srkit-navigator.js) is the whole of the Navigator's side: fifty lines that convert its units (drives in g) and field names. JavaScript keeps the controls, the charts, the sampling and the drawing; the GPU sky shader is a rendering path.

The page needs no separate download and has no JavaScript physics to fall back on: without WebAssembly it says so and stops. The Debug panel names the engine's version and the first digits of its module's SHA-256.

The page began as a design mockup for *The Special Relativity Game* (`docs/design/maps-and-navigation.md` in the game's repository, where its design rationale stays) with its physics in JavaScript. That JavaScript is kept in `test/fixtures/` as an independent reference, and the tests compare the engine with it.

| File | What it is |
| --- | --- |
| `relativistic-navigator.html` | The built page, standalone. Committed so that it can be opened or served directly; CI checks that it is exactly what the sources build |
| `srkit-views.js` | The Navigator's panels as components for other pages: one script, built from the same sources ([Views](#views)). Committed, checked like the page |
| `src/navigator.src.html` | The page's source: styles and markup, with placeholders for the star list, the engine and the page logic |
| `src/navigator-core.js` | The page logic: controls, charts, sampling and drawing, as one function that the page calls with its document and a view calls with its own |
| `src/views.js` | `SRKitViews`: mounts one panel of the core in a shadow root |
| `src/build_views.py` | Builds `srkit-views.js` from the engine, the star list, the page's styles and markup, the core and `views.js` |
| `src/srkit-navigator.js` | The adapter: the Navigator's calls mapped onto SRKit's general API |
| `src/build_srkit.py` | Builds SRKit and joins it with the adapter into the generated `src/srkit-backend.js` (not tracked) |
| `src/build_nav.py` | Injects the star list and the backend; `--standalone` adds the HTML skeleton |
| `src/build_stars.py` | Builds `src/stars.json` from SIMBAD and the IAU Catalog of Star Names |
| `src/stars.json` | 9,715 stars (V ≤ 6.5, plus everything SIMBAD has within 50 ly) in galactic coordinates. Its licence is not the code's: [`STAR-DATA.md`](STAR-DATA.md) |
| `test/` | Comparisons with the original equations, and browser checks: [`test/README.md`](test/README.md) |
| `tools/check.sh` | Every check CI runs, in one script ([Building and checking](#building-and-checking)) |
| `tools/sitemap.py`, `tools/previews_manifest.py` | Write the Pages site's `sitemap.xml` and `previews.json` (used only by `pages.yml`) |
| `.github/workflows/` | `ci.yml` (build, parity and browser checks on every push and pull request) and `pages.yml` (publishes `main`) |

## Building and checking

From the repository root, with Python 3, Node and SRKit's pinned Rust toolchain (`srkit/rust-toolchain.toml`):

```sh
python3 -I src/build_srkit.py
python3 -I src/build_nav.py src/navigator.src.html src/stars.json \
  relativistic-navigator.html --standalone
python3 -I src/build_views.py src/navigator.src.html src/stars.json \
  srkit-views.js
node test/backend-parity.js
node test/reach-traveller.js
node test/sky-physics.js
node test/browser-smoke.js        # needs Playwright
node test/sky-smoke.js            # needs Playwright
node test/views-smoke.js          # needs Playwright
```

`tools/check.sh` runs all of these, and fails if the committed page or `srkit-views.js` is not exactly what the sources build; `SKIP_BROWSER=1 tools/check.sh` leaves out the browser checks (CI runs them). Options of `build_nav.py`: without `--standalone` it writes the page body alone, for a viewer that adds its own HTML skeleton; `--stamp VERSION` writes a build stamp for the Debug panel (version, source commit and branch, build time, source hash; commit the source first so that the stamp names the commit).

To rebuild the star table from fresh downloads (about 4 MB; the second SIMBAD address is the mirror the script falls back to):

```sh
python3 -I src/build_stars.py fetch /path/to/empty/dir
python3 -I src/build_stars.py build /path/to/empty/dir src/stars.json
```

## Flight cockpit

[`srkit-cockpit.js`](srkit-cockpit.js) provides a standalone first-person interface for simulation and game pages. It includes an attitude ball, host-drawn navigation map, instrument readings, mode and action controls, settings, replay transport, touch controls and an optional WebGPU HDR presenter. See the [integration guide](src/cockpit/README.md) for a minimal example, coordinate conventions and build instructions.

## Views

`srkit-views.js` puts single panels of the Navigator in other pages: slides, lessons, articles. It is one script (about 1.5 MB, with the engine and the star table inside) and needs nothing else:

```html
<div id="sky" style="width: 640px; height: 320px"></div>
<script src="srkit-views.js"></script>
<script>
  const view = SRKitViews.mount(document.getElementById('sky'), { panel: 'sky', preset: 1, tau: 0.1 });
  view.update({ tau: 0.5 });   // fly on to the turn-round
  // view.destroy() removes it
</script>
```

The panels are `sky` (the 360° panorama), `look` (look-around), `map` (the maps), `spacetime` (the spacetime chart), `spacetime3d` (the classic 2+1D chart) and `histories` (the ride strip). A view opens on one of the Navigator's "Things to try" presets, or on a ride given by its parts (`dest`, `mode`, `g`, `rt`, `frame`, and the chart's `chart`, `across`, `scale`, `grid`, `target`). `tau` is ship time as a fraction of the ride, 0 at launch and 1 on arrival: moving it smoothly flies the ship. On the same ride, changing `chart`, `across` or `scale` morphs as the page's buttons do, so a slide can step from one chart or scale to the next. `theme` is `dark` (the default) or `light`. The full list is at the top of [`src/views.js`](src/views.js).

How it is built, and why:

- **One drawing code.** The page's script is `src/navigator-core.js`, a function of a document and options. The page calls it with its own document; a view calls it with a document of its own, which finds elements in the view's shadow root, and moves the one panel it shows out of the hidden rest of the page. So a view is drawn by exactly the code that draws the Navigator, and the two cannot drift apart. CI checks that the page's build is unchanged in behaviour (the 61 browser checks) and that a view draws the same pixels as the page's panel for the same ride and size.
- **Shadow roots.** Each view has its own copy of the page's state, element ids and styles, so any number of views can share a page, and the page's styles do not leak out. The other panels are switched off and never drawn.
- **No storage, no global keys.** A view does not read or write the Navigator's saved settings, and its listeners go when it is destroyed.
- **Versioned with the engine.** `SRKitViews.version` is SRKit's version; the views change when the Navigator does. Pages that use them pin a commit of this repository (or, once there are releases, a version) and copy the file.
- **Licences.** The script is MIT, like the rest of the code, but carries the star table, which is ODbL: the notice is at its top, and a page that shows a view should credit SIMBAD as [`STAR-DATA.md`](STAR-DATA.md) says.

## Opening it

- **Desktop:** open `relativistic-navigator.html` in a browser. Everything works except the phone gyro and WebXR. The 360° view loads three.js r128 from jsDelivr, so it needs a network connection.
- **Phone gyro and WebXR headsets:** these need the page served over HTTPS (or `localhost` on the same device) [K: browsers expose device orientation and WebXR only in secure contexts]. Options:
  - serve the folder (`python3 -m http.server 8000`) and put an HTTPS tunnel in front of it;
  - host the file on any HTTPS static host.

  Then:
  - **Phone:** open the page, press "Open 360° view", then "Phone gyro". iOS asks for motion permission. Your heading when you switch it on becomes "ahead"; "Look ahead" re-centres.
  - **Headset:** open the page in the headset's browser (Quest Browser, Safari on Vision Pro) and press "Enter VR". Use the floating panel: touch a button with a fingertip, or look at it and pinch (Vision Pro), or point and pull the trigger. The button lights up and acts when you let go; pinches just off a button snap to it. Pinch on the sky to pick a star. The panel's last line shows where your last pinch landed.
- **Inside the claude.ai viewer,** motion sensors and WebXR are blocked: the page explains this when you press those buttons. Drag-to-look and full screen still work there (full window on phones).

## Sky and galaxy renderers

In **Maps → Galaxy renderer**, choose **Gaussian splats** to try the aggregated galaxy layer in both the top-down and **3D** views. The renderer projects Gaussian groups from the existing Milky Way and Andromeda models, with a screen-space detail budget of up to 1,800 splats, with a coarser preview during map gestures. The models account for roughly 450 billion stars using an average stellar mass of 0.35 solar masses. Catalogue stars and landmarks remain individually selectable. Switch to **Points** to select a seeded waypoint.

Open **View options** in the main sky panel, the 360° overlay or the headset panel to switch between **Gaussian splats** and **Points**. The settings are shared. The experiment projects each resolved galaxy cell as a Gaussian on a quad tangent to the sky, so the glow can stretch with perspective and exceed the GPU point-size limit. Catalogue stars and unresolved cells remain point sources. The screen renders only the diffuse glows at half width and height, then composites them with full-resolution stars and labels. WebXR draws glows directly at the headset resolution. In the sky, Gaussian splats is the default; the maps start on Points. The inline look-around uses the same WebGL renderer as the 360° view when hardware WebGL is available, with a 640-pixel drawing-buffer limit on its long edge. The flat panorama uses Canvas 2D and catches up after motion stops while the inline GPU view is active. The inline Canvas fallback uses a smaller preview during drag or wheel gestures.

**Auto** exposure meters the whole sky at a fixed reference scale, for the baseline exposure. Narrow WebGL views also meter their visible highlights to protect the forward cone from clipping, while the flat panorama keeps the whole-sky exposure. It adapts in stops using elapsed time, with faster darkening and slower brightening. During playback, it looks 100 ms ahead on the planned ride and limits the predicted highlight correction to 3 stops. Manual exposure stays fixed. Choose **Manual** to hold a fixed exposure from −96 to +8 stops. The first switch to Manual starts from the current exposure, and the manual setting is remembered while the page is open.

To compare performance on a GPU, append `?benchmark=1` and use the inline WebGL view, **Open 360° view** or the 3D spacetime view. The readout reports average callback FPS and 95th-percentile callback interval over the last 120 frames, clearing the sample when you toggle renderers. On a 120 Hz display, compare against the 8.33 ms refresh interval at launch, zoomed in, and near the flip. The display reports browser callback cadence, not GPU timing: compare matched camera, pixel ratio, scene and exposure with warm shaders, and confirm on the intended display or headset, since headless software GL and a 60 Hz display cannot certify the target.

## Status

Most rows record what was checked while the page was a mockup in the game's repository, before the port to SRKit; a few add checks made since (the views test, scale morphs). `navigation_maps.py` and the design document the rows mention are in the game's repository, which is private. Headset and phone-sensor hardware have not been tried since the port.

| Item | Status |
| --- | --- |
| 360° view (WebGL sky sphere) | Checked in headless Chromium: dead ahead at the screen centre, not mirrored (looking right brings Hadar, Vela, the LMC and Canopus into view where they belong) |
| 360° sky on the GPU | Checked in headless Chromium (software GL): same sky at rest and squeezed ahead in flight, exposure −5.4 stops at γ ≈ 82 and about −31 at the flip of the Galactic-centre ride. JavaScript about 1–2 ms per frame, worst scan slice 3.4 ms; the old CPU texture took 390–600 ms per update. The Debug panel reports both. Frame rate on real GPUs not yet measured |
| Headset control panel | Shown in the 360° view through the Debug panel, operated with the mouse, simulated rays and simulated fingertips. A press picks its button where it starts; drifting 5 px into the next button keeps it, moving to the middle of another switches. Pinches in a gap or 50 px off the panel snap to the nearest button (2.2° away); a pinch 40 px below the panel does nothing rather than pick a star. Fingertip: hover at 5 cm lights the button, touching and lifting presses it, a hand coming through from behind does nothing, and a fingertip drags the bar (30% → 70%). visionOS gives no gaze before a pinch, so there is no hover highlight for gaze. **Not yet tried on a real headset since the first report.** |
| Playback in a headset | With the page's own frame loop stopped (as in immersive VR), the 360° loop alone advanced ship time 2.35 → 4.67 yr in 2 s |
| Spacetime in 3D / VR | Galactic, momentary-rest and light-cone frames render in the 3D view and match the 2D panel; Enter VR without a headset leaves you on the page with the reason; with simulated rays, dragging 0.8 rad round the ring turned the model 0.80 rad and dragging the plate moved it, and it stayed put; "Highlight" (default on) and "Travellers" (default off) stay in sync between the page checkboxes, the 3D view's buttons and the headset panel; turning travellers off while viewing from one falls back to the galactic frame |
| Keep playing / round trip | "⟳ Loop" beside Play on the page and in the 360° view (and on the headset panel), always in sync. Off: a ride stops on arrival. On: a transit becomes a repeating round trip (19.8 → 39.5 yr to the Galactic centre) and wraps, also with page frames stopped as in a headset. The loop stops after one lap unless it is on. Return mirrors the outbound leg to 4 × 10⁻¹⁵ |
| Sharp point stars and level of detail | Checked in headless Chromium: point stars stay sharp when zoomed; arriving inside the bulge, nearby cells resolve into individual seeded stars over the glow |
| Spacetime explorer 2+1D | Checked in headless Chromium: galactic, ship, test-traveller and picked-star frames; γ shown matches the ride (51,616 at the flip, 2.294 at 0.9c); at rest every frame coincides. Own frame (light-cone coordinates): before departure and on arrival every seen dot lands on the same pixel as in the galactic frame (1 g and 0.01 g, Proxima and the 100,000 ly crossing); in flight its current cone agrees with an independent 3D boost to 10⁻¹⁵ |
| Spacetime 1+1D (distance from you, along an axis) | Checked in headless Chromium and against `navigation_maps.py`. Distance from you (default): every body placed exactly; off the line, reception and ping times match brute-force bisection and the light-cone chart a 3D boost (~10⁻¹⁵); on the line it equals the signed chart folded. Along an axis: toward the destination it equals the signed chart (radar coordinates vs bisection and light-cone chart vs boost, ~10⁻¹⁵); toward another body the Maps panel draws the axis and bodies fade with their distance from it. At the flip of the 1 g crossing, home's radar distance 5.256 ly (SR-100) and light age in your frame 0.4843 yr (SR-97). Chart switches morph point by point in both modes; grids drawn as contours stay right at γ ≈ 13,000; 5–15 ms a draw while playing. Phone width: shorter labels, no overflow. Circular orbits: every body placed exactly (reception and ping by Newton in brackets that always hold; ~10⁻¹⁵ against brute force); the centre's light age γr and radar distance r/γ to rounding; grids and "now"s along your heading, ahead and dotted astern. Hover read-outs for every line (grid lines with value and side, the three "now"s, cones, flashes, worldlines with the time under the pointer) |
| Spacetime: scales, aspect, 2D plane | Checked in headless Chromium and against `navigation_maps.py`. Scales: log axes, log with light at 45°, Penrose (arctan, tanh) in all four charts and both 1D modes; light rays keep ΔY′ ∓ X′ to 6 × 10⁻¹⁴; the Penrose diamond with i⁺, i⁻, i⁰ and ℐ±. Scale switches morph point by point from the old warp and view to the new ones, as chart switches do (frozen halfway in the views test, and ending on the same pixels as a fresh view). The time stretch (light off 45°) by slider, Shift+wheel and Alt+wheel. 2D plane: the four charts on a transit and on both orbits; radar rings along 300 random directions sit on their ping and echo cones (3 × 10⁻¹⁵ ride, 2 × 10⁻¹⁴ orbit); drag turns, Shift-drag pans, wheel zooms about the pointer, double-click fits, chart switches morph; 198 of 493 hover points over the plot name a line or body; no horizontal scroll at 390 px. A transit draw takes 4–21 ms settled and 3–12 ms playing; on an orbit up to 41 ms settled and 32 ms playing (radar chart). The orbit "floating point" bands (axis mode) are gone: bodies are traced by reception time, with directions taken where their light arrives; after arriving at Sirius (light-cone chart, line of flight) home stays on the home side, and on the line every body matches the signed chart to 4 × 10⁻¹⁵ on a round trip too. A zoomed Penrose or log view keeps you at the same place on screen while playing |
| Separate scales, orbit lines, flash densities, Things to try | Every scale and every pairing of separate space and time functions (21), in all four charts and three ways across, on the Proxima ride and the 100 ly orbit: 504 draws, no errors. In each, you are on the plot, the hover's inverse lands within 0.05 px, and every seen body sits on the drawn past cone. On orbits under a scale, redrawing with 25 times the budget changes at most 0.3 % of pixels (the orbit radar chart along the axis: 53 pixels, before 35,387). Flash densities per source up to 10 per grid step: about 25 ms settled and 15 ms playing. All 15 "Try it" presets apply their ride, time and panel settings and scroll to their panel, with no errors and no horizontal scroll at 390 px |
| Ship time steps and beyond the ride | Steps of 0.1 yr to 1 Myr either way, Play/Pause, Launch, Flip and Arrival in the right-hand column. Ship time before launch (waiting at home) and after arrival (at rest there), from −1 Myr to +1 Myr, on a one-way ride, a round trip and an orbit: every panel draws, with no errors and no NaN in the read-outs. Leaving the 2D plane lands exactly on the 1D chart (0.0 px after panning and zooming) |
| Animated changes of the way across, build stamp | Filmed frame by frame in headless Chromium (frozen at 0, ¼, ½, ¾ and 1): distance ↔ axis morph point by point; axis, distance → 2D plane in stages (the lines the 1D chart has move into the plane, then it tilts, then the 3D-only lines fade in; the start frame puts every body on the 1D chart's pixels, 0.00 px); 2D plane → axis or distance the same backwards (lands on the 1D chart to 0.00 px, also after panning and zooming); on a transit and an orbit. Each ends in the mode asked for, also in real time and when the choice changes mid-tilt; no errors. The Debug panel shows the stamp (or "unstamped" for local builds) |
| Layout and theme | The ride strip sits below the sky sphere. Two columns at 1,100 px and up, with the ride, drive, common destinations, theme, trip card and panel switches in a sticky right-hand column (stays at the top while the page scrolls); one column below, with no horizontal scroll at 390 px or 1,000 px. Auto, Dark and Light themes; the maps, sky and spacetime canvases stay on black, and so do the map's zoom buttons and the 360° view's controls |
| Chart zoom and pan, seat-time bar | Checked in headless Chromium: wheel zoom about the cursor, drag pan (a drag never picks a star), a synthetic two-finger pinch, the + and − buttons, "Reset view"; the bar drives every panel in transit and loop mode; no horizontal scroll at 390 px |
| Maps: ship frame, now | Four frames on the Maps panel (renamed from Chart). The "now" positions match an independent Lorentz boost: t′ = 0 on the slice, relative position error ≤ 2 × 10⁻⁸ at γ = 13,421; at rest the view equals the galactic frame. Mid-ride with heading up the galaxy squashes to a line through you; the four frame buttons wrap cleanly at 390 px |
| Maps: ring labels | Light-years on every map except the galactic frame centred on you, which keeps "seen N yr ago". Ship frame, as seen: rings and labels read "looks N ly away" (Galactic centre at 4% of the ride: relay 26,000 yr ago, looks 58,786 ly away = 26,000 × D 2.26); the hover card adds the same line |
| Maps: ship frame, outside view | Galactic positions with the ship's light-age ellipses. At rest the contours are the galactic frame's circles. In flight they flatten ahead and stream astern; on the log scale contours start where their front tip clears the 0.1 ly centre, and labels stagger along the down-right diagonal like the circles'. The ellipse geometry (semi-major γA, semi-minor A, t′ = −A on every point) is checked in `navigation_maps.py`. No horizontal scroll at 390 px |
| Maps: seen from above | Over one lap of the 100 ly orbit round the Sun (300 ly zoom, galactic up), six named stars 20–94 ly off the plane drifted up to 89 px relative to Earth with the old projection and 0 px now, in the galactic, outside-view and orbit-centre frames. At rest all five frames still put M31, the Galactic centre and Omega Centauri at the same pixels. Brightness → Height off the plane dims off-plane stars and fades or drops their labels |
| Maps: future light cone | Checkbox shown only on the outside view, off by default. Orange dashed ellipses mirrored from the past ones, labelled "+N yr" up and to the right, never on the abeam spot of the past label of the same age. Ring labels now stay clear of the zoom buttons |
| Map plane and reach contours | The map plane holds the line of flight, with least tilt from the galactic plane: 54.5° for υ PsA, 86.5° for HIP 3056, 0° for the Galactic centre and for circular orbits. It swings to a new destination over 0.9 s. Ride to the Galactic centre: identical to the previous build to 0 px in all five frames. Six off-plane destinations, all five frames, four stages of the ride: 0 crossings between consecutive reach contours in 467 pairs (46 in the build that sliced by the galactic plane). Plan isochrone through the destination at every stage (gap ~10⁻¹³ px). Circles at launch (radius constant to 0.01 px) |
| Maps: free 3D camera | "3D" button: orthographic camera starting 34° above the map plane; drag turns and tilts, wheel and pinch zoom, "Reset view" levels it. Rings become ellipses; stalks drop from labelled stars to the plane |
| Maps: ring transitions | Frozen at 0, 25, 50, 75 and 100% of the transition: zooming from 120 kly to 3 kly, the old rings expand away and fade while the new ones grow from the centre; switching from the galactic frame to the outside view, circles morph into the ship's ellipses; switching linear to log, shared values glide to their new radii |
| Landmarks and waypoints | Real objects at rounded literature positions and distances; Andromeda's waypoints use the same disc frame as its seeded points (NGC 206 lands beside the 10 kpc waypoint at the south-west end) |
| Reach from here | Checked in headless Chromium and against `navigation_maps.py`: at rest the contours equal the seat-years rings to machine precision; the plan isochrone passes through the destination (relative miss about 10⁻¹⁶); after the flip the brake-now point is the destination. Dynamic density keeps at least three contours astern of the ship at every tested stage, frame and destination |
| Clock table | Checked in headless Chromium: per ship-second, day, month and year for home, destination and the launch-site calendar; at the flip of the Galactic-centre ride one ship-day shows 3.22 s of home and 73.5 yr of the centre |
| Panel toggles | Hiding the chart and sky views cuts a redraw from about 230 ms to 5 ms |
| Lazy drawing, Debug panel | Checked in headless Chromium: off-screen panels skip seat-time redraws and catch up when scrolled into view; a seat-time change at the top costs about 46 ms instead of 427 ms; the slider keeps the same width at all 61 tested seat times (809.6 px at 1280 px wide, 306 px at 390 px) |
| Phone gyro, WebXR | Code paths written to the standard APIs, **not yet tried on a real phone or headset** |
| Physics | The numbers come from `navigation_maps.py` and the navigation rows of the oracle (SRKit's `oracle/oracle.csv`, in `srkit/`: SR-74 to SR-79 and SR-88 to SR-110; the status notes above quote them) |

## Credits

- **Star data:** the SIMBAD database, operated at CDS, Strasbourg, France (Wenger et al. 2000, A&AS 143, 9), under the Open Database License 1.0. Star names: the IAU Catalog of Star Names (IAU Working Group on Star Names), CC BY. Details and terms: [`STAR-DATA.md`](STAR-DATA.md). Masses in the table are a placeholder main-sequence fit from luminosity, used only as label priority.
- **Seeded galaxies:** the Milky Way and Andromeda are procedural component models (described in the game's design document), with landmarks at rounded literature positions.
- **3D library:** three.js r128 (MIT), loaded from jsDelivr at run time for the 360° view.
- **Code:** MIT ([`LICENSE`](LICENSE)); written with Claude Code.


## Vector cockpit

The [preview index](https://tonyxtyan.github.io/previews/) lists [Vector](https://tonyxtyan.github.io/demo_SRKit_Navigator/cockpit/) as the single cockpit. In **Flight**, speed and clock rate flank the attitude ball. The fuel, thrust, battery, reaction wheel and RCS gas gauges show the resources in use. The outer dials show elapsed ship and station time on the left and a north-up minimap on the right. The two clock arcs sweep once per minute on their own clocks. Click the map to expand it. **Science** adds proper acceleration and the selected beacon’s Doppler factor. Both needles use a compressed scale with 1 at the top. Blue means faster received ticks and red means slower ticks.

Press **I** to preview changes while the flight clock is frozen. The scene updates as you change cameras, distance, hull, layout or individual instruments. Choosing a ship or moving the distance slider in cockpit view opens the chase camera. Press I again or Esc to return to flight. Layout and hardware preferences are saved on this device. The former Vector, Relay and Atlas preview URLs redirect here.

### Arrange panel

Press **O** in flight or open **I → Arrange panel**. Flight time freezes while you edit. Enable the instruments you want under **I → Map & instruments** first. Drag an instrument by its face to move it or drag the lower-right corner to resize. A direct drop onto an equal-size dial swaps them. Other displaced instruments move to nearby free cells.

Each grid cell is one mini dial. Set width and height independently from 1 to 8 cells. The shortcuts include **Mini** (1×1), **Normal** (2×2), 3×3, 4×2, 4×4 and 4×6. Try a 4×2 dual clock and 3×3 map. Wide and tall gauges use a linear bar along their long edge with the selected scale. Rectangular widgets use rounded corners. Returning to a square footprint restores the chosen circle or rounded-square face.

Select an instrument from the menu or tab to a dial. Arrow keys move a focused dial and Shift + arrows resize it. On small screens, pan across the empty grid or use **Fit grid** to see it all. **Tidy** packs the instruments together while retaining their sizes. **Undo** reverses one edit. **Done** saves on this device for the current layout. **Cancel** or Esc discards the session.

The cockpit centers the occupied area and scales it to fit, preserving gaps between instruments. Large grids can make small readouts harder to see. Changing the row count or reordering in the settings list returns to automatic placement with the selected sizes. Reset this layout restores its original sizes and placement.

### Maps and custom dials

Press **I → Map & instruments**. Choose **Tracking** for a first look at the 3D map and target dials. The gold pointer shows which way to turn in the ship frame. It turns coral for targets behind the ship. The readout shows range and the angle away from the nose. Closing speed is positive on approach. The timer assumes you follow the director and counts station seconds to the next planned brake, then to the end of that braking leg. Its scale tops out at 60 seconds. The number continues above 60.

Choose **All instruments** to see all seventeen at once. Five full-size instruments share the panel with three groups of four rounded-square minis. **Instrument rows** can be Auto, One row or Two rows. Auto adapts to the available space, including the split map. **Default dial shape** sets the layout’s starting shape. Use the shape icon next to each instrument to choose **Circle**, **Rounded square**, or **Panel default**. A dashed outline follows the default. A solid outline keeps your choice when the default changes. Shapes stay with the instrument when you resize or move it, so a group of four minis can mix both shapes.

Enable individual instruments and drag them into order or use the up and down buttons. **Mini** puts an instrument in a quarter of a full-size space. The first mini starts a group. The next three minis fill it left to right, top to bottom, even if full-size instruments appear between them in the list. You can shrink the clock, target, attitude ball and map too. The small map still opens on click or M.

Choose **Needle**, **Arc** or **Digital** for full-size numeric gauges. Each gauge can override the default. Compact faces simplify the scale to keep the value legible. The clock, target, ball and map have dedicated faces. Layouts save the map, instruments, order, sizes, rows, shape, styles and overlays independently on this device. Reset affects only the current layout.

Press **V** once from the cockpit. **FWD** marks where the nose points in the sky, including while coasting. It turns amber when the drive applies forward thrust. A cyan ring shows the commanded heading while the hull turns toward it. The green circle shows the direction of travel. Try turning while coasting to see the two directions separate. Turn off **Flight markers** to hide these cues or use **X** to hide the whole HUD.

**Speed & clock frame** changes the speed dial, speed tape, γ and clock rate. Choose Station (all beacons are stationary), Launch (the initial velocity), or **Capture current velocity** to create a coasting reference. Capture sets the relative speed to zero and the rate to 1× at that instant. The reference persists across restarts until replaced. The selected frame is saved per layout. The calculator boosts the ship four-velocity into that frame. At relative speed β the clock rate is √(1 − β²). The two elapsed clocks, beacon readings, map, direction markers, braking and flight plan keep their station-frame conventions.

The default speed sweep is tanh(atanh(β)/2), which spreads out the region near c. For a clock rate x the default sweep is log(1 + 99x) / log(100), giving slow clocks more space. The numbers still show speed in c and the clock ratio. Choose **Linear** independently for either dial.

Press **K** to cycle projections, or use the menu on the expanded map. **M** works even with the minimap hidden.

| Map | How to read it |
|---|---|
| Plan | The original north-up XY view. The sector shows the camera heading. |
| Orbit | Drag to rotate a 3D orthographic view. Stems join beacons to the horizontal plane through the ship. The arrow button resets rotation. |
| Elevation | Right is ahead along the horizontal heading. Up is station +Z. Lateral separation is hidden. Both this and Orbit show signed ΔZ in light-seconds. |
| Star chart | The nose is in the center, 90° off axis is halfway to the rim, and the rim is aft. Tap a star to see its catalog name, distance in light-years and spectral type when available. The three local beacons remain the flight destinations. |

Science opens the star chart by default. Its azimuthal equidistant projection uses the [Navigator catalog](STAR-DATA.md) through magnitude 5 on the expanded chart and 2.8 on the minimap. It treats stars as fixed directions with galactic longitude 0° on +Y, 90° on +X and the north galactic pole on +Z. The chart omits aberration, parallax and proper motion. The illustrated windshield is independent of the catalog. Contains information from the SIMBAD database, operated at CDS, Strasbourg, France, which is made available under the ODbL. Proper names from the IAU Catalog of Star Names.

### First rendezvous

1. Press N or select a beacon on the map. T points the nose at it once. Turning does not change momentum. In the opening scene, aiming at Kestrel and coasting misses by about 31.6 light-seconds.
2. Press G for an automatic rendezvous, or select **Director** next to the camera control and hold W. The lilac bars mark the recommended thrust direction. Director cuts forward thrust at the end of the burn. Release W and watch the countdown.
3. In Director mode, hold B during the last three seconds of the coast to arm a timed stop. Hold until the ship stops. B otherwise brakes immediately. G again, a new target, manual thrust, pitch or yaw disengages Auto. Rolling preserves the lock. An overshoot can require stopping and returning. Capture requires rest within 0.05 light-seconds.

| Control | Action |
|---|---|
| Mouse or touch | Drag to steer or click for continuous mouse steering. Esc releases the mouse. Orbit drag moves the camera only. |
| Arrows, Q / E | Pitch and yaw in the ship frame. Roll left / right. |
| J | Cycle hulls and show the exterior. |
| W / S, A / D, Space / C | Forward / reverse, left / right, up / down relative to the hull |
| B | Brake against station-frame velocity |
| Z | Cycle the auxiliary generator through Auto, On and Off |
| U | Queue a wheel unload for the next steady coast or cancel a queued unload |
| L | Cycle manual, heading hold, prograde, retrograde, target lock and director |
| M / Shift+M / Esc | Open map, change map size, return to flight. Compact screens use full map only. |
| K | Cycle Plan, Orbit, Elevation and Star chart |
| V / wheel or + and − | Cycle cockpit, elevated chase and orbit cameras. Adjust exterior distance. |
| X | Hide the HUD for a cinematic view. X, Esc or double-tapping the sky restores it. |
| O | Arrange and resize the instrument panel |
| I | Set spacecraft and individual limits per hull. Customize Flight, Systems, Tracking, Science, All instruments and Minimal layouts. |
| P / R / ] / H | Pause, restart, change time scale, show guide |

On the three distance maps the solid lilac line is the flight plan. The dashed cyan line projects the current coast. The blue ring marks closest approach and the red ring marks where immediate braking would end. The amber dot marks the planned braking point. Close markers may coincide at system scale. Distances and guidance use all three spatial dimensions.

### Steering and maneuvering jets

**Coupled** is the default in cockpit and chase. Move right to yaw right or up to pitch up. Q / E rolls the frame around the nose, so the cursor and thrust keys still follow the hull after a quarter turn or a loop. The horizon stays banked after release. The cyan ring shows the commanded direction, up to 35° ahead. Its dashed line closes as the ship catches up. Select **Drag sky** in I for reversed dragging. Arrow keys turn only while held. Pausing freezes the hull and still allows aim and orbit changes.

Each hull has its own demo tuning. Turn rates are degrees per ship second. Thrust ratings are percentages of the selected hull’s standard thrust.

| Hull | Pitch / yaw / roll | Forward / reverse | Left / right | Up / down |
|---|---|---|---|---|
| Pioneer · courier | 90 / 90 / 120 | 150 / 100 | 125 / 125 | 100 / 100 |
| Argosy · freighter | 30 / 30 / 60 | 125 / 75 | 50 / 50 | 50 / 50 |
| Halo · explorer | 60 / 60 / 30 | 100 / 100 | 75 / 75 | 75 / 75 |
| Vector · spaceplane | 120 / 60 / 180 | 150 / 75 | 75 / 75 | 125 / 100 |

The four hulls have different dry masses, tank capacities, thrust ratings and reaction wheels. These are illustrative gameplay values. The thrust columns assume the stock axis settings and 100% max thrust. TN means teranewtons.

| Hull | Dry (t) | Fuel (t) | Standard (TN) | Forward (TN) | Brake (TN) | Wheel ramp (ship s) |
|---|---:|---:|---:|---:|---:|---:|
| Pioneer | 1 | 499 | 33.75 | 50.625 | 33.75 | 0.12 |
| Argosy | 6 | 3,594 | 130 | 162.5 | 65 | 0.36 |
| Halo | 1 | 1,999 | 96 | 96 | 72 | 0.20 |
| Vector | 1 | 239 | 26 | 39 | 19.5 | 0.08 |

Press **J** to compare hulls in flight. A preview swap keeps the current position, velocity, attitude, clocks, fractional wheel load, battery charge, and percentages of fuel and RCS gas remaining. A half-full Pioneer therefore becomes a half-full Argosy. Guidance recomputes using the new mass and thrust. R restarts with a full tank.

### Reaction wheels

Q/E, the arrow keys, the mouse and the attitude holds share the same wheel bank. The ship spins up gradually. Release the keys and the controller brakes the turn. The pointer controller starts braking in advance of the selected direction. The **Wheels** dial shows the fraction of momentum capacity in use and the dominant axis. A steady turn can use 100% of the available momentum. With no external torque, finishing a turn returns the wheels to their previous load.

**I → Map & instruments → Systems** brings together Battery, Net power, Speed, the attitude ball, Wheels, Residual, RCS gas and the map. Each of these instruments can also be added individually. Open **I → Battery & wheel control** for generator and unloading settings. Both preferences are saved on this device. Pausing or opening settings freezes consumption, charging and unloading.

### Battery and charging

The auxiliary battery starts at 75%. The generator in Auto charges below 65% and cuts out at 95%. On keeps the generator available up to full charge. Off runs the auxiliary bus from the battery. Positive net power in kW means charging. Housekeeping, wheel losses, motor torque and RCS valves consume power in ship time. The main drive has an independent supply. At zero charge the hull retains its angular rate, and wheel control and unloading go offline. Switch the generator on to recover control at 5%. R resets the flight and supplies.

| Hull | Battery | Generator | Idle demand | RCS gas | Full unloads |
|---|---:|---:|---:|---:|---:|
| Pioneer | 100 Wh | 9 kW | 2 kW | 4 kg | 10 |
| Argosy | 360 Wh | 24 kW | 6 kW | 18 kg | 12 |
| Halo | 280 Wh | 18 kW | 3 kW | 8 kg | 16 |
| Vector | 70 Wh | 8 kW | 2 kW | 2 kg | 8 |

### Wheel saturation and unloading

Slightly off-center engine burns add external angular momentum. **Residual** shows the stored momentum that would remain after the hull stops turning. **Wheels** shows the current rotor load including the turn. Once the bank is saturated, commands that would further load it are limited. Turning the other way can still work.

At 80% residual, Auto queues an unload. Once coasting with the hull steady, matched jets apply opposite torque while the wheel motors spin down. This consumes a separate cold-gas reaction control system (RCS) supply and leaves the planned course and main fuel alone. U also queues an unload below the threshold. U again cancels and switches automatic unloading to manual. No gas is spent when turning with the wheels alone.

To try it, choose Systems and Manual unloading, press R and hold W with Pioneer for about four station seconds. Release W, press U and watch the residual and RCS dials. V gives a view of the opposing jets.

This is a simplified demo with fixed inertias, calibrated drive offsets, ideal balanced jets and a regulated generator. It tracks normalized wheel momentum as the difference between total and hull angular momentum in body axes. The drive trims further torque at capacity. The model omits gyroscopic coupling, generator fuel, thermal effects and changes to vehicle mass from the small RCS supply. The RCS reserve is included in fixed service mass.

In **I → Individual limits**, set each turn rate from 30 to 180°/s and each thrust limit from 50 to 200%. At γ = 2 and 1× playback, the ship covers 90° in two station seconds once it has reached 90°/s. T, attitude holds and Auto use the same limits. The main rate selector sets all three rotation axes together. Restore defaults resets just the selected ship. On first load, the previous all-90°/s, all-100% profile is treated as stock. Other saved profiles retain their custom tuning.

The axes share one normalized budget for rotation and another for manual thrust. A diagonal input divides power between axes. Guided thrust uses the lowest directional limit so a scheduled burn stays feasible through any turn. B brakes against station velocity at that same conservative rating. **I → Max thrust** scales every direction from 10% to 100%, including Auto, Director and B. The planner updates the route and stop markers after a hardware or thrust change.

### Fuel and stopping

Open **I** to see the selected hull’s specs, current mass and forecast arrival fuel. The Flight fuel dial shows the percentage and tonnes left. The amber tick shows the minimum fuel level for a stop at the current speed. Below it, the dial turns red, the stop marker disappears and Auto cannot promise a rendezvous. A partial braking burn can still slow the ship until the tank runs dry. Coasting uses no fuel. R restarts with a full tank.

The thrust dial shows actual force in teranewtons (TN) and the current maximum for the command. At idle it shows the forward limit. At full power Pioneer can apply 50.625 TN forward and 33.75 TN for braking. Add **Acceleration** to see the proper acceleration rise during a constant-thrust burn. For example, 33.75 TN produces about 0.225 c/s at 500 t and 0.45 c/s at 250 t.

**I → Guided cruise** lets Auto and Director trade speed for fuel. The planner targets 0.949 c (Fast), 0.832 c (Tour) or 0.600 c (Economy) when the route allows. These are planning targets. Manual flight remains unrestricted. Lowering the maximum thrust alone changes how long a given burn takes. Lowering the peak speed also reduces the cost of accelerating and stopping. Pioneer’s opening Kestrel plan leaves about 5% on Fast, 18% on Tour and 42% on Economy.

### Dynamics and scope

Vector mounts [the shared cockpit](src/cockpit/README.md). The [flight model](src/previews/guidance.js) assumes fixed beacons in a flat station frame with c = 1. It models ideal photon exhaust. In these units proper thrust T gives proper acceleration T/m and dm/dτ = −T. The maximum remaining straight-line change in rapidity is log(m / dry mass). Stopping requires at least as much as the station rapidity asinh(|u|), where u is spatial four-velocity.

The controller specifies the direction of change of u in station axes, with thrust magnitude limited in the instantaneous rest frame. During a fixed-direction burn, u perpendicular to the command stays constant. With b = √(1 + |u_perp|²), write u_parallel = b sinh(η). The burn changes η by log(m_initial / m_final) / b. The model integrates position and time analytically over that interval and solves for the mass at the requested station time. Turning thrust uses short midpoint steps.

The director solves for a burn direction that accounts for sideways travel during acceleration. It tries several cruise momenta, checks braking clearance, and can stop and depart again if necessary. This yields a feasible route without optimizing travel time. ETA is the planned duration in station seconds.

The **Science** layout includes rapidity, proper acceleration, Doppler and the received beacon clock. For station time t, range r and unit direction n from pilot to beacon, the timestamp is t − r and the received tick rate relative to pilot time is γ(1 + v·n). Negative times are signals emitted before the flight began. The ship and station clocks compare elapsed times without signal delay.

The exterior [spacecraft](src/previews/spacecraft.js) is a procedural rigid model rendered with [Three.js r128](src/previews/THREE-LICENSE.txt) in WebGL. The chase and orbit cameras are virtual viewpoints on the current frame. The illustrated sky and ship omit optical distortions. There is no black hole in this preview. A future GR camera would need its own observer frame and light paths, visibility across the horizon, and a physical model of tidal stresses for a finite ship. A rigid camera offset cannot establish what an external observer would see there.

The [sky renderer](src/previews/sky.js) samples the panorama along viewing rays and fills the polar caps with procedural stars. The baked WebP travels with the repo. To regenerate it, run `python3 src/previews/sky.py` with NumPy, SciPy and ffmpeg available.

To try a Pages build in a temporary folder, run the following from the repository root and open `http://127.0.0.1:8000/cockpit/`.

```sh
site=$(mktemp -d)
python3 -I tools/previews_manifest.py "$site" --visibility public
python3 -I tools/cockpit_previews.py "$site"
python3 -m http.server --bind 127.0.0.1 --directory "$site"
```

Run `node test/cockpit-previews.js` to check the manifest, legacy redirects, map controls, flight controls and responsive layouts with Playwright.
