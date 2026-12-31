#!/usr/bin/env node
'use strict';

// Browser checks for the page round the panels, which is what every lab of the Physics Kits has:
//  - in each style, on a wide window and a phone's, nothing stands out at the side and no script fails;
//  - the menu for colours and style changes both, and the bar hides and shows the ride's column;
//  - a copied link opens the ride and the controls as they stood;
//  - the way back, the ship-time bar and the row of kits can all be reached.
// Needs Playwright, as browser-smoke.js does (SRG_CHROMIUM selects a browser executable). With PAGE_SHOTS=<dir> it saves screenshots,
// and with PAGE_SHOTS_LOG=1 it writes them into the log too, for runs whose artifacts can't be downloaded.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const html = path.resolve(__dirname, '..', 'relativistic-navigator.html');
const shots = process.env.PAGE_SHOTS || '';
let checks = 0;
const failures = [];
const soft = (condition, message) => { if (condition) checks++; else { failures.push(message); console.log(`FAIL ${message}`); } };   // go on, to see the rest

async function main() {
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const server = http.createServer((request, response) => { response.setHeader('Content-Type', 'text/html'); fs.createReadStream(html).pipe(response); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({
    ...(process.env.SRG_CHROMIUM ? { executablePath: process.env.SRG_CHROMIUM } : {}),
    headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const errors = [];
  const open = async (context, query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + query, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__navigatorTest, null, { timeout: 120000 });
    return page;
  };
  const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const shot = async (page, name, at) => {
    if (!shots) return;
    await page.evaluate((id) => (id ? document.querySelector(id).scrollIntoView({ block: 'start' }) : scrollTo(0, 0)), at);
    await page.waitForTimeout(700);
    await save(page, name);
  };
  const save = async (page, name) => {
    const picture = await page.screenshot({ path: path.join(shots, `${name}.jpg`), type: 'jpeg', quality: 60 });
    if (process.env.PAGE_SHOTS_LOG) console.log(`SHOT ${name} ${picture.toString('base64')}`);
  };
  try {
    for (const [size, width, height] of [['wide', 1440, 900], ['phone', 390, 844]]) for (const [style, look, colours] of [['dark', 'modern', 'dark'], ['light', 'modern', 'light'], ['academic', 'academic', 'light'], ['academic-dark', 'academic', 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await context.addInitScript(([l, c]) => { try { localStorage.setItem('physics-kits-look', l); localStorage.setItem('qmkit-theme', c); } catch (_) {} }, [look, colours]);
      const page = await open(context), name = `${size}-${style}`;
      const root = await page.evaluate(() => ({ ...document.documentElement.dataset, bar: document.querySelector('.labbar').getBoundingClientRect().top }));
      soft(root.look === look && root.theme === colours && root.bar === 0, `${name}: it opens in the style that was chosen on another page`);
      soft(await fits(page), `${name}: nothing stands out at the side`);
      const low = await page.evaluate(() => [...document.querySelectorAll('.side .seg button, .side .btn, [data-panel="chart"] select')].map((e) => e.getBoundingClientRect().height).filter(Boolean));
      soft(low.length > 30 && (look === 'academic' ? Math.max(...low) <= 30 : Math.min(...low) >= 34), `${name}: the rows of buttons are low in the Academic style alone (${Math.min(...low)} to ${Math.max(...low)} px)`);
      await shot(page, `${name}-top`);
      if (size === 'wide' || style === 'dark' || style === 'light') {
        await shot(page, `${name}-spacetime`, '[data-panel="st1"]');
        await shot(page, `${name}-sky`, '.panel.sky');
        await shot(page, `${name}-strip`, '[data-panel="strip"]');
        await shot(page, `${name}-tries`, '#stage-h');
      }
      const end = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) { scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 300)); }   // panels are drawn, and grow, as they come into sight
        const kits = document.querySelector('.below .kits').getBoundingClientRect(), ship = document.getElementById('seatbar').getBoundingClientRect(), bar = document.querySelector('.labbar').getBoundingClientRect();
        const head = document.getElementById('related-labs'), first = document.querySelector('.below .elsewhere li');
        return { kits: kits.bottom, ship: ship.top, bar: bar.top, head: head.getBoundingClientRect().left + parseFloat(getComputedStyle(head).paddingLeft), first: first.getBoundingClientRect().left, page: document.querySelector('.wrap h1').getBoundingClientRect().left };
      });
      soft(Math.abs(end.head - end.first) < 1 && end.first > 8, `${name}: the related labs line up with their heading (${end.first} and ${end.head})`);
      if (look === 'academic') soft(Math.abs(end.page - end.first) < 1, `${name}: the page and what stands below it have one edge (${end.page} and ${end.first})`);
      soft(end.kits <= end.ship + 1, `${name}: the row of kits can be read above the ship-time bar (${end.kits} and ${end.ship})`);
      soft(Math.abs(end.bar) < 1, `${name}: the bar stays at the top`);
      if (shots) await save(page, `${name}-end`);
      await context.close();
    }

    // a finger keeps large buttons, in the Academic style too
    const finger = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const held = await open(finger, '?look=academic');
    const large = await held.evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches, look: document.documentElement.dataset.look,
      least: Math.min(...[...document.querySelectorAll('.wrap .seg button, .wrap .btn, .wrap select')].map((e) => e.getBoundingClientRect().height).filter(Boolean)) }));
    soft(large.coarse && large.look === 'academic' && large.least >= 40, `under a finger the buttons stay large (${JSON.stringify(large)})`);
    await finger.close();

    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce', colorScheme: 'dark', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await open(context);
    // the menu behind the circle
    await page.locator('.labbar .look').click();
    await page.locator('.view label', { hasText: 'Light' }).click();
    await page.locator('.view label', { hasText: 'Academic' }).click();
    soft(await page.evaluate(() => document.documentElement.dataset.theme === 'light' && document.documentElement.dataset.look === 'academic'), 'the menu changes the colours and the style');
    await page.keyboard.press('Escape');
    // the side column
    const wide = () => page.evaluate(() => document.getElementById('main').getBoundingClientRect().width);
    const before = await wide();
    await page.locator('.labbar .side').click();
    soft(!(await page.locator('#side').isVisible()) && await wide() > before + 200 && await page.locator('#map').isVisible(), 'the bar hides the ride\'s column, and the panels have its room');
    await shot(page, 'wide-column-hidden');
    await page.locator('.labbar .side').click();
    soft(await page.locator('#side').isVisible() && Math.abs(await wide() - before) < 1, 'and shows it again');
    await page.locator('#mode button[data-m="transit"]').focus();
    await page.keyboard.press('s');
    soft(!(await page.locator('#side').isVisible()) && await page.evaluate(() => document.activeElement.matches('.labbar .side')), 'S in the ride\'s column hides it, and the focus goes to the button that brings it back');
    await page.locator('#sbtau').focus();
    await page.keyboard.press('s');
    soft(await page.locator('#side').isVisible(), 'S on the ship-time bar brings it back');
    // inside another page the link is the Navigator's own, and a copy that is refused is said
    const framed = await context.newPage();
    framed.on('pageerror', (e) => errors.push(e.message));
    await framed.setContent(`<iframe src="${base}" style="width:1200px;height:700px"></iframe>`);
    const inner = framed.frameLocator('iframe');
    await inner.locator('.labbar .link').click({ timeout: 60000 });
    await inner.locator('.labbar .told', { hasText: /Link copied|doesn't let/ }).waitFor({ timeout: 5000 });
    checks++;
    await framed.close();
    // a link to the lab as it stands
    await page.locator('#dests button[data-k="m31"]').click();
    await page.locator('#drive button[data-a="100"]').click();
    await page.locator('#view button[data-v="ship"]').click();
    await page.locator('#s1chart button[data-c="lc"]').click();
    await page.locator('#s1scale').selectOption('penrose');
    await page.locator('#rings').selectOption('dense');
    await page.locator('#s1flash').uncheck();
    await page.locator('#tflip').click();
    const state = (it) => it.evaluate(() => { const { S, S1 } = window.__navigatorTest, on = (id) => document.getElementById(id).value; return { mode: S.mode, sel: S.sel, g: S.g, view: S.view, tau: S.tau, rings: S.rings, chart: S1.chart, scale: on('s1scale'), flash: document.getElementById('s1flash').checked, gamma: window.__navigatorTest.seat(S.tau).gamma }; });
    const copy = async () => { await page.locator('.labbar .link').click(); await page.waitForTimeout(100); return page.evaluate(() => navigator.clipboard.readText()); };
    const link = await copy(), stood = await state(page);
    const other = await open(context, link.slice(base.length));
    const found = await state(other);
    soft(Math.abs(found.tau / stood.tau - 1) < 1e-11 && Math.abs(found.gamma / stood.gamma - 1) < 1e-9, `a link keeps ship time and speed (${JSON.stringify(found)})`);
    delete found.tau; delete stood.tau; delete found.gamma; delete stood.gamma;
    assert.deepEqual(found, stood, link); checks++;
    await other.close();
    await page.locator('#mode button[data-m="loop"]').click();
    await page.locator('#loopr').selectOption('0');
    await page.locator('#zoom').selectOption('120000');   // what the page opens with, but not what this orbit does
    const frame = await page.evaluate(() => {   // the classic chart isn't shown, but its settings are there
      const trav = document.getElementById('sttrav'), from = document.getElementById('stframe');
      trav.checked = true; trav.dispatchEvent(new Event('change'));
      from.value = [...from.options].find((o) => /Traveller B/.test(o.text)).value; from.dispatchEvent(new Event('change'));
      return from.value;
    });
    const orbit = await open(context, (await copy()).slice(base.length));
    soft(await orbit.evaluate(() => { const { S } = window.__navigatorTest; return S.mode === 'loop' && S.loopR === 0 && S.zoom === 120000; }), 'a link opens an orbit, at the zoom that was chosen');
    soft(await orbit.evaluate(() => document.getElementById('stframe').value) === frame, 'and the frame of a test traveller');
    await orbit.close();
    // the panels, and stars that were picked in the spacetime charts, which a fresh page's lists don't have
    const chart = await open(context);
    await chart.locator('#panels input[value="st"]').check();
    await chart.locator('#panels input[value="notes"]').uncheck();
    const vega = await chart.evaluate(() => {
      const nav = window.__navigatorTest, star = [...nav.byKey.values()].find((o) => o.name === 'Vega');
      nav.s1SetAcross('axis'); nav.s1SetTarget(star.key); nav.STX.pick = star; nav.stSwitch('pick');
      return star.key;
    });
    await chart.locator('.labbar .link').click(); await chart.waitForTimeout(100);
    const sent = (await chart.evaluate(() => navigator.clipboard.readText())).slice(base.length);
    await chart.close();
    const saved = JSON.stringify({ chart: false, card: true, strip: true, st: false, st1: false, pano: true, look: true, plane: true, notes: true, debug: false });
    const visitor = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce', colorScheme: 'dark' });
    await visitor.addInitScript((it) => { localStorage.setItem('nav.panels', it); }, saved);
    const got = await open(visitor, sent);
    const there = await got.evaluate(() => { const { S1, STX, PANEL } = window.__navigatorTest; return { panels: Object.keys(PANEL).filter((k) => PANEL[k]).sort().join(), axis: S1.target, across: S1.across, frame: STX.frame, pick: STX.pick && STX.pick.key, saved: localStorage.getItem('nav.panels') }; });
    assert.deepEqual(there, { panels: 'card,chart,debug,look,pano,plane,st,st1,strip', axis: vega, across: 'axis', frame: 'pick', pick: vega, saved }, sent); checks++;
    soft(await got.locator('#stc').isVisible() && await got.locator('#map').isVisible() && !(await got.locator('#frame-h').isVisible()), 'a link shows the panels that were there, whatever the visitor had');
    await visitor.close();
    const early = await open(context, '?s1across=axis&s1axis=ori');
    soft(await early.evaluate(() => window.__navigatorTest.S1.target) === 'ori', 'a link from before stars were held by name still sets the axis');
    await early.close();
    const odd = await open(context, '?drive=7&to=Nowhere&radius=constructor&years=abc&s1stretch=99');
    soft(await odd.evaluate(() => { const { S } = window.__navigatorTest; return S.g === 1 && S.sel === 'gc' && S.radius === 'lin' && S.tau === 0; }), 'a link with nonsense in it opens the page as usual');
    await odd.close();
    assert.deepEqual(errors, [], 'page errors'); checks++;
    assert.equal(failures.length, 0, `${failures.length} checks failed:\n${failures.join('\n')}`);
    console.log(`Navigator page smoke: ${checks} checks passed.`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
