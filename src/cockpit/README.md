# SRKit Cockpit

Use the standalone [srkit-cockpit.js](../../srkit-cockpit.js) in a full-window first-person page. Copy the script from a pinned commit, or embed its contents in an offline build. It needs no star catalogue, engine, storage or network. The host keeps its scene canvas, input routing, physics and recording. The cockpit renders instruments from a host snapshot and sends interactions back as callbacks.

```html
<div id="flight">
  <template data-content="brand"><div id="brand">Flight</div></template>
  <template data-content="modes"><button data-mode="orbit">Orbit</button></template>
  <template data-content="shortcuts"><button data-action="fire">Fire</button></template>
</div>
<script src="srkit-cockpit.js"></script>
<script>
  const hud = SRKitCockpit.mount(document.getElementById("flight"), {
    metrics: [["speed", "Speed", "c"], ["clock", "Ship time", "s"]],
    onMode: mode => console.log("Mode", mode),
    onAction: action => console.log("Action", action),
    onSeek: tick => console.log("Replay tick", tick)
  });
  hud.mode("orbit");
  hud.playback({paused: false, rate: 1});
  hud.render({
    values: ["0.410", "12.8"],
    attitude: {
      axes: [[1,0,0], [0,0,1], [0,1,0]],
      velocity: [0,.41,0], target: [.2,.8,.1], thrust: [1,0,0], aim: [0,1,0]
    },
    navigation: {
      title: "SHIP", description: "Position in the arena",
      draw(ctx) {
        ctx.clearRect(0,0,380,264);
        ctx.fillStyle = "#86f1dc";
        ctx.fillRect(186,128,8,8);
      }
    }
  });
</script>
```

## Adapting an app

- Mount once on an empty host or one with trusted HTML templates. The returned `root` is an open shadow root. Use it for local bindings and for labels such as `status`, `mission`, `toast` and `fps`. The optional `styles` string adds app-specific CSS inside the root. Call `destroy()` before remounting.
- `render` takes formatted values in metric order. Omit `attitude` or `navigation` to hide that instrument. The navigation callback owns the 380 × 264 canvas contents. Pass `chart: true` for a rectangular chart style hook. Supply positions or histories in your own units.
- For the attitude ball supply orthonormal right, up and forward vectors, with right × up equal to minus forward. The grid uses +Z north. Convert **all** vectors from a Y-up, −Z-forward app with `([x,y,z]) => [x,-z,y]`. Use the ship axes even in free look. The optional `aim`, `target`, `velocity` and `thrust` vectors are in that same basis. For just the ball use `const draw = SRKitCockpit.attitudeBall(squareCanvas)` and call `draw(attitude)` each frame.
- Template names are `brand`, `modes`, `context`, `shortcuts`, `tracking`, `settings` and `guide`. Mode buttons use `data-mode`. Custom buttons use `data-action`. Standard actions are `pause`, `reset`, `full`, `rate`, `play`, `return`, `settings`, `fps`, `steering` and `help`. Set `touch: true` to provide a stick and lift buttons for host pointer handlers. The component installs no keyboard handlers.
- Supply an `h1` in the guide and a heading with id `opt-title` in settings. To open the guide call `hud.root.getElementById("guide").showModal()`. Settings use buttons with `data-pane` naming section IDs. Call `hud.panel(id)` to show the corresponding section. The host handles pausing and releasing mouse capture.
- `hud.replay(true)` replaces shortcuts with the seek controls. Update `hud.transport({position, min, max, label, play})` using integer ticks and strings for the clock and button. `hud.playback({paused, rate, ended})` updates pause and rate indicators. Use `hud.replay(false)` to return to live flight.

## Heading overlay

Call `SRKitCockpit.drawHeading(ctx, {velocity, view, project})` after clearing the HUD canvas. Pass local velocity, camera axes in right, up, forward order and a function projecting a unit vector to canvas pixels or null behind the eye. The winged circle marks prograde and the crossed circle marks retrograde. For offscreen prograde the arrow gives the shortest turn and angle from the camera. Set `inset` in pixels to reserve vertical space for instruments or `arrows: false` for stereo. At rest neither marker is drawn.

## Optional HDR presentation

Create a separate hidden overlay canvas and call `SRKitCockpit.createHDR(canvas, report)` with a status callback. Call `enable(true)` on the result. While `ready` is false render normally in SDR. The presenter requires a high dynamic range display, a hardware WebGPU adapter and extended tone mapping. When ready, render extended sRGB divided by the encoded reference peak `1.055 * peak ** (1/2.4) - 0.055` into the WebGL canvas, then call `present(webglCanvas, peak)` immediately in the frame. Peak is a linear multiplier of SDR white. The copy retains 8-bit source precision and expands into an RGBA16F presentation surface. Give the overlay the same CSS bounds and disable its pointer events. Call `destroy()` to release the device and listener.

## Build

Run `python3 -I src/build_cockpit.py srkit-cockpit.js` and `node test/cockpit-smoke.js` from the repository root. The generated file includes the MIT notice, CSS, markup, and scripts. The component is independent of the Navigator trip planner and the views bundle.
