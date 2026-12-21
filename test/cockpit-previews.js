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
    for (const [width, height] of [
      [1280, 800],
      [844, 390],
      [390, 844],
      [900, 700],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height });
      const collision = await page.evaluate(() => {
        const scope = document.querySelector("#flight").shadowRoot;
        const boxes = Array.from(
          scope.querySelectorAll(
            "#brand,nav,.utilities,#readings,#plot,#dials canvas,#compass,#scope,footer",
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
            return k + " clipped";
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
    const key = (k) => page.keyboard.press(k);
    const value = async (id) =>
      Number(await page.locator("#" + id).textContent());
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
    for (const id of ["velocityDial", "clockDial", "ball", "openMap"])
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
    await page.locator("#preset").selectOption("Science");
    await page.locator("#show-tapes").uncheck();
    await key("Escape");
    await page.reload();
    await page.locator("#relativity").waitFor();
    assert.equal(await page.locator("#preset").inputValue(), "Science");
    assert.equal(await page.locator("#show-tapes").isChecked(), false);
    await key("p");
    const speedBefore = await value("speed");
    await key("v");
    await page.locator('[data-camera="chase"]').waitFor({ state: "attached" });
    await page.locator("#craft").waitFor();
    await key("v");
    await page.locator('[data-camera="orbit"]').waitFor({ state: "attached" });
    const before = await page.locator("#sky").getAttribute("style");
    await page.mouse.move(600, 380);
    await page.mouse.down();
    await page.mouse.move(730, 434);
    await page.mouse.up();
    await page.waitForFunction(
      (b) => document.querySelector("#sky").getAttribute("style") !== b,
      before,
    );
    assert.equal(await value("speed"), speedBefore);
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
    // Read actual heading from the panorama, independently of the aim ring.
    const heading = () =>
      page.evaluate(() => {
        const sky = document.querySelector("#sky").style;
        const width = parseFloat(sky.backgroundSize);
        return (
          (((innerWidth - width) / 2 - parseFloat(sky.backgroundPositionX)) *
            360) /
          width
        );
      });
    await key("r");
    await key("p");
    await page.mouse.move(1040, 390);
    await page.mouse.down();
    await page.mouse.move(160, 390);
    await advance(1);
    assert.ok(Math.abs(await heading()) < 0.01);
    await key("p");
    await advance(1);
    // 90 degrees per proper second at initial gamma ~1.306.
    assert.ok(Math.abs((await heading()) - 5.51) < 0.05);
    await advance(8);
    assert.ok(Math.abs((await heading()) - 35) < 0.01);
    await page.mouse.move(950, 390);
    await page.mouse.up();
    await advance(1);
    assert.ok(Math.abs((await heading()) - 29.49) < 0.05);
    await page.locator("#turnRate").evaluate((el) => {
      el.value = "30";
      el.dispatchEvent(new Event("change"));
    });
    await page.reload();
    assert.equal(await page.locator("#turnRate").inputValue(), "30");
    await advance(3);
    await key("r");
    await key("t");
    await advance(1);
    assert.ok(Math.abs((await heading()) + 1.74) < 0.08);
    await page.keyboard.down("ArrowRight");
    await advance(2);
    await page.keyboard.up("ArrowRight");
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
    await advance(3);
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
    await page.keyboard.down("b");
    await advance(1);
    assert.match(await page.locator("#cue").textContent(), /Armed/);
    await advance(25);
    await page.keyboard.up("b");
    assert.equal(await page.locator("#cue").textContent(), "At beacon");
    assert.equal(await value("speed"), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Cockpit previews passed on 5 viewport sizes, including legacy links, time dilation, throttle, brake and beacons.",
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
