const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SRG_CHROMIUM,
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setContent(`<style>button{display:none!important}</style>
      <span id="speed">outside</span><div id="deck">
      <template data-content="brand"><div id="brand">Flight</div></template>
      <template data-content="modes"><button data-mode="test">Fly</button></template>
      <template data-content="settings"><h1 id="opt-title">Settings</h1>
        <button data-pane="view">View</button><section id="view">Options</section></template>
      <template data-content="shortcuts"><button data-action="scan">Scan</button></template>
      </div>`);
    await page.addScriptTag({
      path: path.join(__dirname, "../srkit-cockpit.js"),
    });
    await page.evaluate(() => {
      window.events = [];
      window.ui = SRKitCockpit.mount(document.querySelector("#deck"), {
        metrics: [["speed", "Speed", "c"]],
        onMode: (id) => events.push(id),
        onAction: (a) => events.push(a),
        onSeek: (v) => events.push(v),
      });
      ui.mode("test");
      window.state = {
        values: ["0.400"],
        attitude: {
          axes: [
            [1, 0, 0],
            [0, 0, 1],
            [0, 1, 0],
          ],
          velocity: [1, 0, 0],
          target: [0, 1, 0],
          thrust: [0, 0, 1],
        },
        navigation: {
          title: "SHIP",
          description: "Ship map",
          draw(c) {
            c.fillRect(0, 0, 8, 8);
          },
        },
      };
      ui.render(state);
    });
    const run = (s) => page.evaluate(s);
    const headings = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext("2d");
      const view = [
        [1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ];
      const project = ([x, y, z]) =>
        y <= 0 ? null : [200 + (100 * x) / y, 150 - (100 * z) / y];
      const lit = (x, y) => ctx.getImageData(x, y, 1, 1).data[1] > 150;
      return [
        [0, 0.8, 0],
        [0, -0.8, 0],
        [1, 0, 0],
        [0, 0, 0],
      ].map((velocity) => {
        ctx.clearRect(0, 0, 400, 300);
        SRKitCockpit.drawHeading(ctx, { velocity, view, project });
        return [lit(217, 150), lit(200, 150), lit(377, 150)];
      });
    });
    assert.deepEqual(headings, [
      [true, false, false],
      [false, true, false],
      [false, false, true],
      [false, false, false],
    ]);
    assert.equal(
      await run('document.querySelector("#speed").textContent'),
      "outside",
    );
    assert.equal(
      await run('ui.root.getElementById("speed").textContent'),
      "0.400",
    );
    assert.equal(
      await run('ui.root.querySelector("[data-mode]").ariaPressed'),
      "true",
    );
    assert.equal(
      await run(
        'ui.root.getElementById("map").getContext("2d").getImageData(2,2,1,1).data[3]',
      ),
      255,
    );
    await page.getByText("Fly", { exact: true }).click();
    await page.getByText("Scan", { exact: true }).click();
    assert(
      await run(`const img=ui.root.getElementById('ball');const before=img.toDataURL();
      state.attitude.axes=[[0,1,0],[1,0,0],[0,0,1]];ui.render(state);before!==img.toDataURL()`),
    );
    await run('ui.panel("view")');
    await page.getByLabel("Close settings").click();
    await run(
      'ui.replay(true);ui.transport({position:4,min:0,max:100,label:"4",play:"Play"})',
    );
    await page.getByLabel("Replay position").press("ArrowRight");
    assert.deepEqual(await run("events"), ["test", "scan", 5]);
    await run(
      'ui.destroy();ui=SRKitCockpit.mount(document.querySelector("#deck"));ui.render({values:[]});',
    );
    assert(
      await run(
        'ui.root.getElementById("scope").hidden && ui.root.getElementById("compass").hidden',
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Cockpit isolation, mode, instruments, action, settings, replay and remount passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
