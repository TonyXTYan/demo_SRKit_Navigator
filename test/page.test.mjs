// The page as it is published: the shared parts are the ones that tools/pages/pin.json names, the page has every part that its scripts ask for, once, the credits stand,
// words can be read in every style, and nothing of the page's theme is in the views that other pages show. Run after the build: node --test test/page.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RELATED, colours, parts } from "../tools/site.mjs";
import { changed } from "../tools/pages/take.mjs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const page = read("relativistic-navigator.html"), core = read("src/navigator-core.js"), own = read("src/page.js"), source = read("src/navigator.src.html");
const markup = page.slice(page.indexOf("<body>"), page.indexOf('id="stars">')).replace(/<(script|style)>[\s\S]*?<\/\1>/g, "");

test("the shared pages are as they were taken", () => {
  // take.mjs also wants a kit.json, which only a kit has.
  assert.deepEqual(changed().filter((it) => !it.startsWith("kit.json: there is none")), []);
});

test("the page has every part that its scripts ask for, once", () => {
  const has = [...markup.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  assert.equal(new Set(has).size, has.length, "an id twice");
  const wants = [...core.matchAll(/getElementById\('([\w-]+)'\)/g)].map(([, id]) => id).filter((id) => id !== "stars");
  const lists = ["FIRST", "REST"].flatMap((name) => [...new RegExp(`const ${name} = \\[([^\\]]+)\\]`).exec(own)[1].matchAll(/'([\w-]+)'/g)].map(([, id]) => id));
  assert.ok(wants.length > 100 && lists.length > 35);
  for (const id of [...wants, ...lists]) assert.ok(has.includes(id), `the page has no ${id}`);
  for (const [, target] of markup.matchAll(/\s(?:for|aria-controls|aria-labelledby)="([^"]+)"/g)) assert.ok(has.includes(target), `nothing is called ${target}`);
});

test("the core never takes the root of the page, where the shared pages keep the style and the state of the bar, for a part of its own", () => {
  for (const [, selector] of core.matchAll(/querySelector(?:All)?\(['`]([^'`]+)['`]/g)) for (const one of selector.split(", ")) assert.doesNotMatch(one, /^\[data-(?:look|panel|theme|kit|colours)\]/, one);
});

test("it has the bar with a way back to SRKit's labs, the looks and the row of kits", () => {
  for (const [name, part] of Object.entries(parts())) assert.ok(page.includes(part), name);
  assert.equal(markup.split('class="head labbar"').length, 2);
  assert.match(markup, /class="all" id="all" href="https:\/\/tonyxtyan\.github\.io\/SRKit\/"/);
  assert.equal(markup.split('<footer class="kits">').length, 2);
  for (const [kit, name] of RELATED) assert.ok(markup.includes(`https://tonyxtyan.github.io/${kit}/lab/${name}/`), name);
  assert.ok(!page.includes("<!--SHARED_"));
});

test("the page says how many stars its table has", () => {
  assert.ok(markup.includes(`${JSON.parse(read("src/stars.json")).stars.length.toLocaleString("en-GB")} real stars`));
});

test("the credits are where they were", () => {
  for (const words of ["Star data: the SIMBAD database, operated at CDS, Strasbourg, France (Wenger et al. 2000), under the Open Database License 1.0; star names from the IAU Catalog of Star Names (CC BY).",
    "an open-source relativity engine (MIT licence)"]) assert.ok(markup.includes(words), words);
});

test("the views have the markup and the styles of the page's source, and nothing of its theme", () => {
  const views = read("srkit-views.js");
  const style = /<style>\n([\s\S]*?)<\/style>\n/.exec(source)[1];
  assert.ok(views.includes(JSON.stringify(style).slice(1, 200)));
  for (const words of ["SHARED_", "labbar", "physics-kits-look", "qmkit-theme"]) assert.ok(!views.includes(words), words);
});

test("words can be read in every style, on the page and over the black of space", () => {
  const light = (colour) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };
  const find = (text, from, name) => { assert.ok(text.includes(from), from); return new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(text.slice(text.indexOf(from)))[1]; };
  const shared = colours(), theme = read("src/page.css");
  // What the core draws on black it reads from the root, where only colours that it doesn't ask for may change.
  const root = [...`${shared}\n${theme}`.matchAll(/^:root[^{]*\{([^}]*)\}/gm)].flatMap(([, rules]) => [...rules.matchAll(/(--[\w-]+):/g)].map(([, name]) => name));
  for (const [, name] of core.matchAll(/css\('(--[\w-]+)'\)/g)) assert.ok(!root.includes(name), `${name} changes under the maps`);
  for (const name of ["dark", "light"]) {
    const from = `:root[data-theme="${name}"][data-theme] {`, own = `[data-theme="${name}"] .wrap {`, paper = find(shared, from, "paper");
    for (const it of ["ink", "soft"]) assert.ok(ratio(find(shared, from, it), paper) > 4.5, `${it}, ${name}`);
    for (const it of ["home", "dest"]) assert.ok(ratio(name === "light" ? find(theme, own, it) : find(source, ":root {", it), paper) > 4.5, `${it}, ${name}`);
    assert.ok(ratio(name === "light" ? find(theme, own, "seat") : find(source, ":root {", "seat"), paper) > 3, `the ship's lines, ${name}`);
  }
  const over = ".mapnav, .vr {";
  for (const paper of ["bg", "button", "chosen"]) assert.ok(ratio(find(theme, over, "ink"), find(theme, over, paper)) > 4.5, paper);
});
