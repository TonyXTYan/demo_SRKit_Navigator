// What every page of the Physics Kits has round a lab, for the Navigator's page: the bar, the colours and styles, and the row of kits. src/build_nav.py runs this and puts each part
// in the place that the page's source keeps for it, <!--SHARED_NAME-->.
//
//     node tools/site.mjs     writes the parts as JSON: { HEAD, CSS, BAR, BELOW }
//
// All of it comes from tools/pages/, which is a copy: change it on the branch labs-shared that its pin.json names, never here. The Navigator is no kit, so it has no kit.json.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { address, base, belowCss, dressed, fonts, foot, look, over, readMore } from "./pages/parts.mjs";

const CODE = "https://github.com/TonyXTYan/demo_SRKit_Navigator";
const own = readFileSync(new URL("../src/page.css", import.meta.url), "utf8");

/** Labs of the kits that go with this one: [kit, lab, its title]. */
export const RELATED = [["SRKit", "twins", "Twin paradox"], ["SRKit", "sky", "The sky at nearly the speed of light"], ["SRKit", "diagram", "Whose now is it?"], ["SRKit", "horizon", "Out of light's reach"], ["SRKit", "hail", "Hail a ship with light"]];

const DOCS = { to: `${CODE}#readme`, words: "How the Navigator is built on SRKit, how it was checked, and what hasn't been tried" };
const related = `<section class="related" aria-labelledby="related-labs">
<h2 id="related-labs">Related labs</h2>
<ul class="elsewhere">
${RELATED.map(([kit, lab, title]) => `<li><a href="${address(kit, lab)}">${title}</a> <span>${kit}</span></li>`).join("\n")}
</ul>
</section>`;

/** The kits' colours and type, from their own sheet. The page has a sheet for its views too, which other pages use, so these stand in front of it by a stronger selector, and page.css says what
 *  each of the page's names is in them. */
export const colours = () => base().split("\n").filter((line) => /^(:root|\[data-theme)[^{]*\{ (--|color-scheme)/.test(line))
  .map((line) => line.replace(/^:root, \[data-theme="dark"\]/, ':root[data-theme="dark"][data-theme]').replace(/^\[data-theme="light"\]/, ':root[data-theme="light"][data-theme]')).join("\n");

export const parts = () => ({
  HEAD: `${fonts()}\n${dressed()}`,
  CSS: `<style>\n${colours()}\n${belowCss()}\n${own.trim()}\n</style>`,
  BAR: over({ page: "<header></header>", kit: "SRKit", home: "https://tonyxtyan.github.io/SRKit/", read: { docs: DOCS }, look, own: ['<a class="word" href="#stage-h">Things to try</a>'] }),
  BELOW: `<div class="below" data-kit="SRKit">\n${readMore({ docs: DOCS, links: [[CODE, "The page, its views for other pages, and their sources"], ["https://github.com/TonyXTYan/SRKit", "SRKit, the engine under it, for Rust, JavaScript and Python"]] })}\n${related}\n${foot({ kit: "", links: [[`${CODE}#readme`, "Documentation"], [CODE, "Code"], [`${CODE}/blob/main/STAR-DATA.md`, "Star data"]] })}\n</div>`,
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(parts()));
