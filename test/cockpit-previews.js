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
  assert.equal(previews.length, 3);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + prefix;
  const browser = await chromium.launch({
    executablePath: process.env.SRG_CHROMIUM,
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    for (const p of previews) {
      assert.equal(p.visibility, "public");
      assert.ok(p.label);
      await page.goto(base + p.path);
      assert.equal(
        await page.locator("meta[name=robots]").getAttribute("content"),
        "noindex, nofollow",
      );
      const id = p.path.split("-")[1].slice(0, -1);
      assert.equal(
        await page
          .locator("[data-mode][aria-pressed=true]")
          .getAttribute("data-mode"),
        id,
      );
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
          id + " at " + width + "×" + height + " " + collision,
        );
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const key = (k) => page.keyboard.press(k);
    const value = async (id) =>
      Number(await page.locator("#" + id).textContent());
    await page.locator("#route button").nth(1).click();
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
    await page.locator("[data-mode=relay]").click();
    assert.equal(page.url(), base + "cockpit-relay/");
    await page.goBack();
    assert.equal(
      await page.locator("[data-mode=atlas]").getAttribute("aria-pressed"),
      "true",
    );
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
    // The default entry is Vector. Opening Atlas keeps the same flight, even
    // across changes in screen orientation and while the pilot has paused.
    await page.goto(base + "cockpit/");
    const mode = async (name) => {
      await page
        .locator("[data-mode=vector][aria-pressed=true]")
        .waitFor({ state: "attached" });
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
    assert.deepEqual(errors, []);
    console.log(
      "Cockpit previews passed on 5 viewport sizes, including mode history, time dilation, throttle, brake and beacons.",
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
