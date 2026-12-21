// Exercise the deployed layout, including links relative to the project prefix.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const site = fs.mkdtempSync(path.join(os.tmpdir(), "navigator-previews-"));
const prefix = "/demo_SRKit_Navigator/";
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(
    site,
    pathname.slice(prefix.length) +
      (pathname.endsWith("/") ? "index.html" : ""),
  );
  if (
    !pathname.startsWith(prefix) ||
    !file.startsWith(site + path.sep) ||
    !fs.existsSync(file)
  )
    return res.writeHead(404).end();
  res.setHeader(
    "Content-Type",
    {
      ".js": "application/javascript",
      ".json": "application/json",
      ".html": "text/html",
      ".webp": "image/webp",
    }[path.extname(file)],
  );
  fs.createReadStream(file).pipe(res);
});
async function test() {
  const run = (script, ...args) =>
    execFileSync("python3", ["-I", "tools/" + script + ".py", site, ...args], {
      cwd: root,
    });
  run("previews_manifest", "--visibility", "public");
  run("cockpit_previews");
  const { previews } = JSON.parse(
    fs.readFileSync(path.join(site, "previews.json")),
  );
  assert.deepEqual(
    previews.map((p) => p.path),
    ["cockpit/"],
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + prefix;
  const browser = await chromium.launch({
    executablePath: process.env.SRG_CHROMIUM,
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    // Capture the exact eye passed to the sky renderer without changing the page.
    const skySource = fs.readFileSync(
      path.join(site, "cockpit-assets/sky.js"),
      "utf8",
    );
    await page.route("**/sky.js?*", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body:
          skySource +
          `
      const buildActualSky=buildSky;
      buildSky=canvas=>{
        const render=buildActualSky(canvas);
        return (eye,...args)=>{
          window.lastEye=eye;
          render(eye,...args);
        };
      };
    `,
      }),
    );
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    for (const alias of ["vector", "relay", "atlas"]) {
      await page.goto(base + "cockpit-" + alias + "/");
      await page.waitForURL(base + "cockpit/");
    }
    const [p] = previews;
    assert.equal(p.visibility, "public");
    assert.equal(p.label, "Vector cockpit");
    await page.goto(base + p.path);
    assert.equal(
      await page.locator("meta[name=robots]").getAttribute("content"),
      "noindex, nofollow",
    );
    assert.equal(await page.locator("[data-mode]").count(), 0);
    await page
      .locator("#speed")
      .filter({ hasText: "0.643" })
      .waitFor({ state: "attached" });
    const checkLayout = async () => {
      for (const [width, height] of [
        [1280, 800],
        [844, 390],
        [390, 844],
        [900, 700],
        [320, 568],
      ]) {
        await page.setViewportSize({ width, height });
        // Resizing and closing the settings preview are asynchronous. Measure
        // the full cockpit once the flight renderer has handled both events.
        await page.waitForFunction(
          ([w, h]) => {
            const glass = document.getElementById("glass");
            return (
              !document.body.classList.contains("preview") &&
              glass.width === w &&
              glass.height === h
            );
          },
          [width, height],
        );
        const collision = await page.evaluate(() => {
          const scope = document.querySelector("#flight").shadowRoot;
          const boxes = Array.from(
            scope.querySelectorAll(
              "#brand,nav,.utilities,#flightControls,#reticle,#plot,#panel canvas:not(#chart,#ball),#compass,#scope,footer",
            ),
          )
            .map((e) => [e.id || e.tagName, e.getBoundingClientRect()])
            .filter(([, r]) => r.width && r.height);
          for (const [k, r] of boxes) {
            if (
              r.x < 0 ||
              r.right > innerWidth + 1 ||
              r.y < 0 ||
              r.bottom > innerHeight + 1
            )
              return k + " clipped " + JSON.stringify(r);
            for (const [j, s] of boxes)
              if (
                s !== r &&
                r.x < s.right &&
                r.right > s.x &&
                r.y < s.bottom &&
                r.bottom > s.y
              )
                return k + " overlaps " + j;
          }
          return "";
        });
        assert.equal(
          collision,
          "",
          "Vector at " + width + "×" + height + " " + collision,
        );
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    };
    await checkLayout();
    const key = (k) => page.keyboard.press(k);
    const value = async (id) =>
      Number(await page.locator("#" + id).textContent());
    await key("i");
    await page.locator('#fuelDial[aria-label*="100.0%"]').waitFor();
    await page.locator('#thrustDial[aria-label*="MAX 50.63"]').waitFor();
    await page.locator('#wheelDial[aria-label*="IDLE"]').waitFor();
    assert.equal(await page.locator("#tankSize").textContent(), "499 t");
    await page.locator("#cruise").selectOption("0.75");
    await page.locator("#arrivalFuel").filter({ hasText: /^41/ }).waitFor();
    await page.locator("#cruise").selectOption("3");
    await page.locator("#arrivalFuel").filter({ hasText: /^5/ }).waitFor();
    await page.locator("#electrical summary").click();
    await page.locator("#generator").selectOption("off");
    await page.locator('#batteryDial[aria-label*="-2.0 kW"]').waitFor();
    await page.locator("#generator").selectOption("on");
    await page.locator('#batteryDial[aria-label*="+7.0 kW"]').waitFor();
    await page.locator("#generator").selectOption("auto");
    await page.locator("#electrical summary").click();
    await page.locator("#throttle").selectOption("50");
    await page.locator('#thrustDial[aria-label*="MAX 25.31"]').waitFor();
    await page.locator("#stopping").filter({ hasText: "2.2 ls" }).waitFor();
    await page.locator("#throttle").selectOption("100");
    await page.locator("#reference").selectOption("launch");
    await page.locator('#velocityDial[aria-label*="0.000 c LAUNCH"]').waitFor();
    await page.locator('#clockDial[aria-label*="1.000 × LAUNCH"]').waitFor();
    await page.locator("#speedScale").selectOption("linear");
    await page.locator("#clockScale").selectOption("linear");
    await page.locator('#clockDial[data-reading*="unit"]').waitFor();
    await page.locator("#capture").click();
    await page
      .locator('#velocityDial[aria-label*="0.000 c CAPTURE"]')
      .waitFor();
    assert.equal(await page.locator("#relativeSpeed").textContent(), "0.643 c");
    await page.locator("#defaults").click();
    await page.locator('#velocityDial[data-reading*="rapid"]').waitFor();
    await page.locator('#clockDial[data-reading*="log"]').waitFor();
    await key("i");
    await key("m");
    await page.locator("#route button").nth(1).click();
    await key("Escape");
    assert.equal(await page.locator("#target").textContent(), "Aster");
    await page.keyboard.down("w");
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector("#flight").shadowRoot.getElementById("speed")
            .textContent,
        ) > 0.68,
    );
    assert.doesNotMatch(
      await page.locator("#fuelDial").getAttribute("aria-label"),
      /100.0%/,
    );
    assert.match(
      await page.locator("#thrustDial").getAttribute("aria-label"),
      /50.63 TN/,
    );
    await page.keyboard.up("w");
    await key("p");
    const clock = await value("station");
    assert.ok(clock > (await value("ship")));
    await key("m");
    await key("Escape");
    assert.equal(await value("station"), clock);
    assert.equal(await page.locator("#target").textContent(), "Aster");
    await key("r");
    await key("n");
    await key("t");
    assert.equal(await page.locator("#target").textContent(), "Aster");
    await page.locator("#brake").hover();
    await page.mouse.down();
    await page.waitForFunction(
      () =>
        document.querySelector("#flight").shadowRoot.getElementById("speed")
          .textContent === "0.000",
    );
    await page.mouse.up();
    await key("h");
    await page.locator("#guide").waitFor();
    await key("Escape");
    // The default entry is Vector. Opening the map keeps the same flight, even
    // across changes in screen orientation and while the pilot has paused.
    await page.goto(base + "cockpit/");
    const mode = async (name) => {
      await page
        .locator('.deck[data-map="' + name + '"]')
        .waitFor({ state: "attached" });
      await page.waitForFunction(() => {
        const c = document
          .querySelector("#flight")
          .shadowRoot.getElementById("chart");
        return (
          c.width === c.clientWidth &&
          c.height === c.clientHeight &&
          c.height > 48
        );
      });
    };
    await mode("mini");
    for (const id of [
      "timeDial",
      "velocityDial",
      "clockDial",
      "ball",
      "openMap",
    ])
      await page.locator("#" + id).waitFor();
    await page.locator("#openMap").click();
    await mode("split");
    assert.equal((await page.locator("#glass").boundingBox()).width, 640);
    await page.locator("#mapPause").click();
    await page.locator("#mapPause").filter({ hasText: "Resume" }).waitFor();
    const frozen = await value("station");
    await page.locator("#route button").nth(2).click();
    await page.locator("#mapSize").click();
    await mode("full");
    assert.equal((await page.locator("#plot").boundingBox()).width, 1280);
    await key("Escape");
    await mode("mini");
    assert.equal(await page.locator("#target").textContent(), "Meridian");
    assert.equal(await value("station"), frozen);
    await key("Shift+m");
    await mode("full");
    await key("Shift+m");
    await mode("split");
    await page.setViewportSize({ width: 390, height: 844 });
    await mode("full");
    await page.locator("#closeMap").click();
    await mode("mini");
    await key("m");
    await mode("full");
    await key("m");
    await mode("mini");
    await page.setViewportSize({ width: 1280, height: 800 });
    await key("m");
    await mode("split");
    await key("m");
    await mode("mini");
    await key("p");
    await page.waitForFunction(
      (t) =>
        Number(
          document.querySelector("#flight").shadowRoot.getElementById("station")
            .textContent,
        ) > t,
      frozen,
    );
    // Verify persisted preferences and restoration from cinematic mode.
    await key("i");
    // The same scene redraws behind the settings dialog, with no flight time
    // passing. Check pixels as well as the camera and instrument controls.
    const settingsTime = await value("station");
    const clockDial = page.locator("#timeDial");
    assert.match(
      await clockDial.getAttribute("data-reading"),
      /Ship .* · Station /,
    );
    assert.equal(await page.locator("#signalDial").isVisible(), false);
    await page.locator("#preset").selectOption("Science");
    await page.locator("#signalDial[data-reading]").waitFor();
    assert.match(
      await page.locator("#accelDial").getAttribute("data-reading"),
      /c\/s/,
    );
    await page.locator("#view").selectOption("chase");
    const craft = page.locator("#craft");
    const preview = await craft.boundingBox();
    const optionsBox = await page.locator("#options").boundingBox();
    assert.ok(preview.width > 400 && preview.x + preview.width < optionsBox.x);
    const closeShot = await craft.screenshot();
    await page.locator("#distance").press("End");
    assert.ok(!closeShot.equals(await craft.screenshot()));
    assert.equal(await value("station"), settingsTime);
    assert.ok(await page.locator("#options").isVisible());
    await page.locator("#view").selectOption("cockpit");
    await key("Escape");
    await checkLayout();
    await key("i");
    await page.locator("#show-tapes").uncheck();
    await key("Escape");
    await page.reload();
    await page.locator("#relativity").waitFor();
    assert.equal(await page.locator("#preset").inputValue(), "Science");
    assert.equal(await page.locator("#show-tapes").isChecked(), false);
    await key("p");
    // The new page can finish loading before its first instrument update.
    await page
      .locator("#speed")
      .filter({ hasText: "0.643" })
      .waitFor({ state: "attached" });
    const speedBefore = await value("speed");
    await key("v");
    await page.locator('[data-camera="chase"]').waitFor({ state: "attached" });
    await page.locator("#craft").waitFor();
    // At rest relative to the controls the nose cue remains on the projected
    // hull axis, even though there is no steering error to draw.
    const forward = page.locator("#forward");
    await forward.waitFor();
    const nose = await forward.boundingBox();
    const projection = await page.evaluate(() => {
      const [, up, eye] = window.lastEye;
      const focal =
        (6400 * Math.max(innerWidth / 1600, innerHeight / 1050)) /
        (2 * Math.PI);
      // Reset points the ship along +Y.
      return [innerWidth / 2, innerHeight / 2 - (focal * up[1]) / eye[1]];
    });
    assert.ok(Math.abs(nose.x + nose.width / 2 - projection[0]) < 1);
    assert.ok(Math.abs(nose.y + nose.height / 2 - projection[1]) < 1);
    await key("x");
    assert.equal(await forward.isVisible(), false);
    await key("x");
    await key("v");
    assert.equal(await forward.isVisible(), false);
    await page.locator('[data-camera="orbit"]').waitFor({ state: "attached" });
    const before = await page.evaluate(() => JSON.stringify(window.lastEye));
    await page.mouse.move(600, 380);
    await page.mouse.down();
    await page.mouse.move(730, 434);
    await page.mouse.up();
    await page.waitForFunction(
      (b) => JSON.stringify(window.lastEye) !== b,
      before,
    );
    assert.equal(await value("speed"), speedBefore);
    for (const [name, yaw, roll, forward, stop] of [
      ["argosy", 30, 60, 125, 4.0],
      ["halo", 60, 30, 100, 2.0],
      ["vector", 60, 180, 150, 0.893],
      ["pioneer", 90, 120, 150, 1.1],
    ]) {
      await key("j");
      assert.equal(await page.locator("#model").inputValue(), name);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      for (const [axis, limit] of Object.entries({ yaw, roll, forward }))
        assert.equal(
          await page.locator("#limit-" + axis).inputValue(),
          String(limit),
        );
      assert.ok(
        Math.abs(
          parseFloat(await page.locator("#stopping").textContent()) - stop,
        ) < 0.002,
      );
      assert.equal(await value("speed"), speedBefore);
    }
    await key("i");
    await page.locator("#hardware summary").click();
    await page.locator("#limit-yaw").selectOption("120");
    await page.locator("#limit-reverse").selectOption("50");
    assert.equal(await page.locator("#turnRate").inputValue(), "custom");
    await page.locator("#model").selectOption("halo");
    assert.equal(await page.locator("#limit-reverse").inputValue(), "100");
    await page.locator("#model").selectOption("pioneer");
    assert.equal(await page.locator("#limit-reverse").inputValue(), "50");
    await page.locator("#balance").click();
    assert.equal(await page.locator("#turnRate").inputValue(), "custom");
    assert.equal(await page.locator("#limit-yaw").inputValue(), "90");
    assert.equal(await page.locator("#limit-reverse").inputValue(), "100");
    assert.equal(await page.locator("#limit-roll").inputValue(), "120");
    await key("Escape");
    await key("x");
    assert.equal(await page.locator("header").isVisible(), false);
    await key("Escape");
    await page.locator("header").waitFor();
    await key("v");
    assert.equal(await page.locator("#craft").isVisible(), false);
    for (const setting of [
      "heading",
      "prograde",
      "retrograde",
      "target",
      "director",
      "free",
    ]) {
      await key("l");
      assert.equal(await page.locator("#hold").inputValue(), setting);
    }
    await key("r");
    await page.locator("#camera").click();
    await page.keyboard.down("Space");
    await page
      .locator("#status")
      .filter({ hasText: "Up" })
      .waitFor({ state: "attached" });
    await page.keyboard.up("Space");
    assert.equal(await page.locator("#view").inputValue(), "chase");
    // The old release saved equal limits on every visit, even on untouched
    // hulls. Migrate stock entries once and preserve custom hulls intact.
    await page.evaluate(() => {
      const key = "vector.display.1";
      const saved = JSON.parse(localStorage.getItem(key));
      delete saved.hardwareVersion;
      const balanced = {
        pitch: 90,
        yaw: 90,
        roll: 90,
        forward: 100,
        reverse: 100,
        left: 100,
        right: 100,
        up: 100,
        down: 100,
      };
      saved.hardware.pioneer = balanced;
      saved.hardware.argosy = { ...balanced, right: 200 };
      localStorage.setItem(key, JSON.stringify(saved));
    });
    await page.reload();
    const migrated = await page.evaluate(
      () => JSON.parse(localStorage.getItem("vector.display.1")).hardware,
    );
    assert.equal(migrated.pioneer.roll, 120);
    assert.equal(migrated.argosy.right, 200);
    assert.equal(migrated.argosy.pitch, 90);
    // Change maps and instruments on a paused flight. The chart and the
    // tracker follow the same selected beacon across all four projections.
    await key("r");
    await key("p");
    await key("i");
    await page.locator("#editPanel").click();
    await page.locator("#preset").selectOption("Tracking");
    await page.locator('#targetDial[aria-label*="Kestrel"]').waitFor();
    assert.equal(await page.locator("#mapStyle").inputValue(), "orbit");
    await page.locator('#brakeDial[aria-label*="BRAKE IN"]').waitFor();
    await page.locator('#closingDial[aria-label*="CLOSING +"]').waitFor();
    const xOf = async (id) => (await page.locator("#" + id).boundingBox()).x;
    assert.ok((await xOf("targetDial")) > (await xOf("compass")));
    await page.getByRole("button", { name: "Move Target earlier" }).click();
    assert.ok((await xOf("targetDial")) < (await xOf("compass")));
    const dual = page.locator(".dialRow:has(#show-timeDial)");
    const speedRow = page.locator(".dialRow:has(#show-velocityDial)");
    await dual.dragTo(speedRow);
    assert.ok((await xOf("velocityDial")) < (await xOf("timeDial")));
    await page.locator("#dialStyle").selectOption("digital");
    await page.locator("#face-velocityDial").selectOption("needle");
    await page.locator('#velocityDial[data-reading^="needle"]').waitFor();
    await page.locator('#closingDial[data-reading^="digital"]').waitFor();
    for (const id of [
      "signalDial",
      "accelDial",
      "clockDial",
      "fuelDial",
      "thrustDial",
      "wheelDial",
      "powerDial",
      "gasDial",
      "batteryDial",
      "residualDial",
    ])
      await page.locator("#show-" + id).check();
    await key("i");
    await checkLayout();
    await page.reload();
    await page.locator('#closingDial[data-reading^="digital"]').waitFor();
    assert.ok((await xOf("targetDial")) < (await xOf("compass")));
    assert.equal(
      await page.locator("#face-velocityDial").inputValue(),
      "needle",
    );
    await key("p");
    await key("m");
    await mode("split");
    const chart = page.locator("#chart");
    const firstMap = await chart.screenshot();
    const box = await chart.boundingBox();
    await page.mouse.move(box.x + 100, box.y + 90);
    await page.mouse.down();
    await page.mouse.move(box.x + 240, box.y + 160);
    await page.mouse.up();
    assert.ok(!firstMap.equals(await chart.screenshot()));
    await page.locator("#recenter").click();
    assert.ok(firstMap.equals(await chart.screenshot()));
    await key("k");
    assert.equal(await page.locator("#projection").inputValue(), "side");
    await page.locator("#route button").last().click();
    await page.locator('#targetDial[aria-label*="Meridian"]').waitFor();
    await page.locator('#closingDial[aria-label*="CLOSING -"]').waitFor();
    await page.locator("#projection").selectOption("sky");
    await page.locator("#starPick").filter({ hasText: "Tap a star" }).waitFor();
    // Inspect Arcturus using its catalog longitude and latitude at zero bank.
    const star = JSON.parse(
      fs.readFileSync(path.join(root, "src/stars.json")),
    ).stars.find((row) => row[6] === "Arcturus");
    const [l, b] = star.slice(0, 2).map((deg) => (deg * Math.PI) / 180);
    const right = Math.sin(l) * Math.cos(b),
      up = Math.sin(b);
    const field = await chart.boundingBox();
    const radius =
      ((Math.min(field.width, field.height) / 2 - 22) *
        Math.acos(Math.cos(l) * Math.cos(b))) /
      Math.PI;
    await chart.click({
      position: {
        x: field.width / 2 + (radius * right) / Math.hypot(right, up),
        y: field.height / 2 - (radius * up) / Math.hypot(right, up),
      },
    });
    await page.locator("#starPick").filter({ hasText: "Arcturus" }).waitFor();
    assert.equal(await page.locator("#target").textContent(), "Meridian");
    await key("Escape");
    await key("i");
    await page.locator("#defaults").click();
    assert.equal(await page.locator("#mapStyle").inputValue(), "orbit");
    assert.equal(await page.locator("#dialStyle").inputValue(), "arc");
    assert.equal(await page.locator("#signalDial").isVisible(), false);
    await page.locator("#preset").selectOption("All");
    await key("i");
    const panel = page.locator("#panel");
    assert.equal(await panel.getAttribute("data-shape"), "square");
    assert.equal(await panel.getAttribute("data-rows"), "1");
    assert.equal(await panel.locator(".miniDial").count(), 12);
    const rect = (id) => page.locator("#" + id).boundingBox();
    const [normal, topLeft, topRight, bottomLeft, bottomRight] =
      await Promise.all(
        ["timeDial", "fuelDial", "thrustDial", "accelDial", "gasDial"].map(
          rect,
        ),
      );
    assert.equal(topLeft.y, topRight.y);
    assert.equal(topLeft.x, bottomLeft.x);
    assert.equal(bottomRight.x, topRight.x);
    assert.equal(bottomRight.y, bottomLeft.y);
    assert.equal(bottomRight.y + bottomRight.height - topLeft.y, normal.height);
    assert.equal(bottomRight.x + bottomRight.width - topLeft.x, normal.width);
    await checkLayout();
    await key("i");
    // Shape overrides are independent of size, face and the shape chosen
    // for other members of the same four-mini group.
    const shapeOf = (id) =>
      page
        .locator("#" + id)
        .evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    const shape = (id, value) =>
      page.locator("#shape-" + id).selectOption(value);
    await shape("fuelDial", "round");
    await shape("thrustDial", "square");
    await shape("velocityDial", "square");
    await shape("compass", "round");
    await shape("plot", "square");
    assert.equal(await shapeOf("fuelDial"), "50%");
    assert.equal(await shapeOf("thrustDial"), "22%");
    assert.equal(await shapeOf("ball"), "50%");
    await page.setViewportSize({ width: 320, height: 568 });
    assert.ok(
      await page
        .locator(".dialRow")
        .evaluateAll((rows) =>
          rows.every((row) => row.scrollWidth <= row.clientWidth),
        ),
    );
    await key("i");
    await checkLayout();
    await key("i");
    await page.locator("#panelRows").selectOption("2");
    await page.locator("#dialShape").selectOption("round");
    await page.locator("#mini-timeDial").click();
    await page.locator("#mini-compass").click();
    await page.locator("#mini-targetDial").click();
    await page.locator("#mini-plot").click();
    await key("i");
    await page.reload();
    await page.locator("#timeDial.miniDial[data-reading]").waitFor();
    assert.equal(await panel.getAttribute("data-shape"), "round");
    assert.equal(await panel.getAttribute("data-rows"), "2");
    assert.equal(await panel.locator(".miniDial").count(), 16);
    assert.equal(await shapeOf("fuelDial"), "50%");
    assert.equal(await shapeOf("thrustDial"), "22%");
    assert.equal(await shapeOf("velocityDial"), "22%");
    assert.equal(await shapeOf("timeDial"), "50%");
    assert.equal(await shapeOf("plot"), "22%");
    assert.equal(await page.locator("#shape-fuelDial").inputValue(), "round");
    assert.ok((await rect("plot")).y > (await rect("timeDial")).y);
    await checkLayout();
    await page.locator("#openMap").click();
    await mode("split");
    assert.equal((await rect("plot")).width, 640);
    await key("m");
    await mode("mini");
    await key("i");
    assert.equal(await shapeOf("plot"), "22%");
    await shape("thrustDial", "");
    assert.equal(await shapeOf("thrustDial"), "50%");
    await page.locator("#panelRows").selectOption("1");
    assert.equal(await panel.getAttribute("data-rows"), "1");
    await page.locator("#defaults").click();
    assert.equal(await page.locator("#panelRows").inputValue(), "auto");
    assert.equal(await page.locator("#shape-fuelDial").inputValue(), "");
    assert.equal(await shapeOf("fuelDial"), "22%");
    assert.equal(await panel.locator(".miniDial").count(), 12);
    // Edit the actual panel with captured pointer drags. A preview cannot
    // advance the ship clock, persist a partial gesture or activate the map.
    await page.locator("#arrangePanel").click();
    const editor = page.locator("#panelEditor");
    await editor.waitFor();
    const editTime = await value("station");
    const pitch = await page
      .locator("#editGrid")
      .evaluate((el) => parseFloat(el.style.getPropertyValue("--cell")));
    const dragCells = async (id, dx, dy, corner = false) => {
      const tile = page.locator("#tile-" + id + (corner ? " .grip" : ""));
      const b = await tile.boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx * pitch, y + dy * pitch, { steps: 3 });
      await page.mouse.up();
    };
    const dimensions = async (w, h) => {
      assert.equal(await page.locator("#cellsWide").inputValue(), String(w));
      assert.equal(await page.locator("#cellsHigh").inputValue(), String(h));
    };
    await dragCells("timeDial", -1, -1, true);
    await dimensions(1, 1);
    await page.locator("#undoPanel").click();
    await dimensions(2, 2);
    const originalX = await xOf("tile-timeDial");
    await dragCells("timeDial", 4, 0);
    assert.equal(await xOf("tile-velocityDial"), originalX);
    await page.locator("#undoPanel").click();
    await dragCells("plot", 1, 1, true);
    await dimensions(3, 3);
    await page.locator('[data-span="4x6"]').click();
    await dimensions(4, 6);
    await page.locator("#editChoice").selectOption("timeDial");
    await page.locator('[data-span="4x2"]').click();
    await dimensions(4, 2);
    await page.locator("#tile-timeDial").press("Shift+ArrowRight");
    await dimensions(5, 2);
    await page.locator("#cellsWide").selectOption("4");
    assert.equal(await value("station"), editTime);
    await page.locator("#savePanel").click();
    await page.reload();
    await page.locator("#timeDial[data-reading]").waitFor();
    assert.equal(await page.locator("#panelRows").inputValue(), "custom");
    assert.ok(
      (await rect("timeDial")).width > 2 * (await rect("timeDial")).height,
    );
    assert.ok((await rect("plot")).height > 1.5 * (await rect("plot")).width);
    await checkLayout();
    await key("o");
    await editor.waitFor();
    await page.locator("#editChoice").selectOption("plot");
    await dimensions(4, 6);
    await page.locator('[data-span="4x4"]').click();
    await dimensions(4, 4);
    await page.locator("#tidyPanel").click();
    await key("Escape");
    await editor.waitFor({ state: "hidden" });
    assert.ok((await rect("plot")).height > (await rect("plot")).width);
    await page.locator("#openMap").click();
    await mode("split");
    await key("m");
    await mode("mini");
    await key("i");
    await page.locator("#defaults").click();
    assert.equal(await page.locator("#panelRows").inputValue(), "auto");
    await page.locator("#preset").selectOption("Minimal");
    await page.locator("#ball").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#plot").isVisible(), false);
    await key("i");
    await key("m");
    await mode("split");
    await key("m");
    await key("i");
    await page.locator("#preset").selectOption("Science");
    assert.equal(await page.locator("#show-tapes").isChecked(), false);
    await key("i");
    // Step real animation callbacks in station-time increments without waiting
    // three minutes or assuming an exact rendering cadence in CI.
    await page.addInitScript(() => {
      let stamp = performance.now();
      window.requestAnimationFrame = (f) => {
        window.nextFrame = f;
        return 1;
      };
      window.framesForTest = (n) => {
        for (let i = 0; i < n; i++) window.nextFrame((stamp += 80));
      };
    });
    await page.reload();
    const advance = (n) =>
      page.evaluate((count) => window.framesForTest(count), n);
    await advance(3);
    const heading = () =>
      page.evaluate(
        () =>
          (Math.atan2(window.lastEye[2][0], window.lastEye[2][1]) * 180) /
          Math.PI,
      );
    await key("r");
    await page.keyboard.down("q");
    await advance(12);
    await page.keyboard.up("q");
    await advance(3);
    assert.ok(await page.evaluate(() => lastEye[0][2] > 0.99));
    await page.mouse.move(540, 370);
    await page.mouse.down();
    await page.mouse.move(840, 370);
    await page.mouse.up();
    await advance(6);
    assert.ok(
      await page.evaluate(
        () => lastEye[2][2] > 0.3 && Math.abs(lastEye[2][0]) < 0.03,
      ),
    );
    await key("r");
    await page.keyboard.down("e");
    await advance(12);
    await page.keyboard.up("e");
    await advance(3);
    assert.ok(await page.evaluate(() => lastEye[0][2] < -0.99));
    await key("r");
    await key("p");
    await page.mouse.move(240, 390);
    await page.mouse.down();
    await page.mouse.move(1150, 390);
    await advance(1);
    assert.ok(Math.abs(await heading()) < 0.01);
    await key("p");
    await advance(1);
    // First proper-time step spans half the stock 120 ms wheel ramp.
    assert.ok(Math.abs((await heading()) - 1.41) < 0.05);
    await advance(11);
    assert.ok(Math.abs((await heading()) - 35) < 0.01);
    await page.mouse.move(225, 390);
    await page.mouse.up();
    await advance(1);
    assert.ok(Math.abs((await heading()) - 33.59) < 0.05);
    const setLimit = (id, value) =>
      page.locator("#" + id).evaluate((el, v) => {
        el.value = v;
        el.dispatchEvent(new Event("change"));
      }, value);
    await key("r");
    await setLimit("view", "chase");
    await page.keyboard.down("w");
    await advance(2);
    assert.ok(await page.locator("#forward.lit").isVisible());
    await page.keyboard.up("w");
    await advance(2);
    assert.equal(await page.locator("#forward.lit").isVisible(), false);
    assert.ok(await forward.isVisible());
    await setLimit("view", "cockpit");
    await setLimit("limit-down", "50");
    await setLimit("steerMode", "pan");
    await setLimit("turnRate", "30");
    await page.reload();
    assert.equal(await page.locator("#turnRate").inputValue(), "30");
    assert.equal(await page.locator("#limit-down").inputValue(), "50");
    await advance(3);
    assert.ok(parseFloat(await page.locator("#stopping").textContent()) > 0.67);
    await page.mouse.move(510, 410);
    await page.mouse.down();
    await page.mouse.move(654, 410);
    await page.mouse.up();
    await advance(5);
    assert.ok((await heading()) < -6);
    await setLimit("steerMode", "coupled");
    await setLimit("limit-down", "100");
    await key("r");
    await key("t");
    await advance(1);
    assert.ok(Math.abs((await heading()) + 0.445) < 0.08);
    await page.keyboard.down("ArrowRight");
    await advance(2);
    await page.keyboard.up("ArrowRight");
    await advance(5);
    const stopped = await heading();
    await advance(3);
    assert.equal(await heading(), stopped);
    for (const [code, label] of [
      ["w", "Forward"],
      ["s", "Reverse"],
      ["a", "Left"],
      ["d", "Right"],
      ["Space", "Up"],
      ["c", "Down"],
    ]) {
      await page.keyboard.down(code);
      await advance(1);
      assert.equal(await page.locator("#status").textContent(), label);
      await page.keyboard.up(code);
    }
    await setLimit("preset", "Flight");
    await key("r");
    await page.keyboard.down("q");
    await advance(3);
    assert.match(
      await page.locator("#wheelDial").getAttribute("aria-label"),
      /100% ROLL/,
    );
    assert.match(
      await page.locator("#fuelDial").getAttribute("aria-label"),
      /100.0%/,
    );
    await page.keyboard.up("q");
    await advance(4);
    assert.match(
      await page.locator("#wheelDial").getAttribute("aria-label"),
      /0% IDLE/,
    );
    // Saturate with an offset burn. Unload manually on a coast without a
    // velocity change, and check that pause freezes energy and propellant.
    await setLimit("preset", "Systems");
    await setLimit("unload", "manual");
    await key("r");
    await key("]");
    await key("]");
    await page.keyboard.down("w");
    await advance(14);
    await page.keyboard.up("w");
    await advance(1);
    const reading = (id) => page.locator("#" + id).getAttribute("aria-label");
    assert.match(await reading("residualDial"), /100% LIMIT/);
    const beforeDump = await value("speed");
    await key("u");
    await advance(3);
    assert.match(await reading("gasDial"), /DUMPING/);
    await key("p");
    const frozenBattery = await reading("batteryDial"),
      frozenGas = await reading("gasDial");
    await advance(4);
    assert.equal(await reading("batteryDial"), frozenBattery);
    assert.equal(await reading("gasDial"), frozenGas);
    await key("p");
    await advance(40);
    assert.match(await reading("gasDial"), /3.60 kg/);
    assert.match(await reading("residualDial"), /0% MANUAL/);
    assert.equal(await value("speed"), beforeDump);
    await key("z");
    await key("z");
    await advance(2);
    assert.match(await reading("powerDial"), /-2.0 kW GEN OFF/);
    await key("z");
    await setLimit("unload", "auto");
    await setLimit("preset", "Flight");
    // Empty tanks cut off the jets. Even B cannot change momentum for free.
    await key("r");
    await key("]");
    await key("]");
    await page.keyboard.down("w");
    await advance(34);
    assert.equal(await page.locator("#cue").textContent(), "Cannot stop");
    await advance(35);
    assert.equal(await page.locator("#status").textContent(), "Tank empty");
    assert.match(
      await page.locator("#thrustDial").getAttribute("aria-label"),
      /0.00 TN MAX 0.00/,
    );
    await page.keyboard.up("w");
    const exhausted = await value("speed");
    assert.ok(exhausted > 0.9995 && exhausted < 1);
    await page.keyboard.down("b");
    await advance(4);
    await page.keyboard.up("b");
    assert.equal(await value("speed"), exhausted);
    await key("g");
    await advance(2);
    assert.equal(
      await page.locator("#auto").getAttribute("aria-pressed"),
      "false",
    );
    assert.equal(await page.locator("#eta").textContent(), "—");
    await setLimit("model", "argosy");
    await advance(1);
    assert.match(
      await page.locator("#fuelDial").getAttribute("aria-label"),
      /0.0% 0.00 t/,
    );
    await setLimit("model", "pioneer");
    await setLimit("view", "cockpit");
    await setLimit("preset", "Science");
    // Run the guided approaches at the slowest turn setting.
    await key("r");
    await key("]");
    await key("]");
    await key("g");
    await advance(5);
    assert.equal(
      await page.locator("#auto").getAttribute("aria-pressed"),
      "true",
    );
    await key("n");
    await advance(1);
    assert.equal(
      await page.locator("#auto").getAttribute("aria-pressed"),
      "false",
    );
    await key("r");
    await key("]");
    await key("]");
    await key("g");
    await advance(20);
    assert.match(await page.locator("#cue").textContent(), /Brake in/);
    for (let i = 0; i < 10; i++) await advance(49);
    await advance(5);
    assert.equal(await page.locator("#cue").textContent(), "Braking");
    await advance(20);
    assert.equal(await page.locator("#cue").textContent(), "At beacon");
    assert.equal(await value("speed"), 0);
    assert.ok(parseFloat(await page.locator("#range").textContent()) < 0.05);
    await key("r");
    await key("]");
    await key("]");
    for (let i = 0; i < 5; i++) await key("l");
    await page.keyboard.down("w");
    await advance(23);
    await page.keyboard.up("w");
    assert.match(await page.locator("#cue").textContent(), /Brake in/);
    assert.ok(parseFloat(await page.locator("#miss").textContent()) < 0.001);
    // Arm before the braking event, spanning the planned cutoff within a frame.
    for (let i = 0; i < 10; i++) await advance(48);
    await advance(5);
    await page.keyboard.down("b");
    await advance(1);
    assert.match(await page.locator("#cue").textContent(), /Armed/);
    await advance(25);
    await page.keyboard.up("b");
    assert.equal(await page.locator("#cue").textContent(), "At beacon");
    assert.equal(await value("speed"), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Cockpit previews passed on 5 viewport sizes, including maps, star picking, custom dials, time dilation, throttle, brake and beacons.",
    );
  } finally {
    await browser.close();
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    server.close();
    fs.rmSync(site, { recursive: true, force: true });
  });
