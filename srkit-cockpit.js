/* SRKit Cockpit
MIT License

Copyright (c) 2026 Tony Yan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => {
"use strict";
const shell = "<div class=\"shade\"></div>\n<header>\n  <span data-slot=\"brand\"></span>\n  <nav class=\"glass\" aria-label=\"Flight mode\">\n    <span data-slot=\"modes\"></span>\n  </nav>\n  <div class=\"utilities\">\n    <button id=\"fps\" data-action=\"fps\" title=\"View settings (I)\">\u2014 FPS</button>\n    <div class=\"glass\">\n      <button\n        id=\"pause\"\n        data-action=\"pause\"\n        title=\"Pause (P)\"\n        aria-label=\"Pause\"\n      >\n        <svg><path d=\"M8 5v14M16 5v14\" stroke-width=\"3\" /></svg>\n      </button>\n      <button\n        id=\"reset\"\n        data-action=\"reset\"\n        title=\"Restart (R)\"\n        aria-label=\"Restart\"\n      >\n        <svg><path d=\"M4 10a8 8 0 1 1 1.4 7M4 4v6h6\" /></svg>\n      </button>\n      <button\n        id=\"settings\"\n        data-action=\"settings\"\n        title=\"View settings (I)\"\n        aria-label=\"View settings\"\n        aria-haspopup=\"dialog\"\n      >\n        <svg>\n          <path d=\"M3 6h4m5 0h9M3 17h10m5 0h3\" />\n          <circle cx=\"9.5\" cy=\"6\" r=\"2.5\" />\n          <circle cx=\"15.5\" cy=\"17\" r=\"2.5\" />\n        </svg>\n      </button>\n      <button\n        id=\"help\"\n        data-action=\"help\"\n        title=\"Flight guide (H)\"\n        aria-label=\"Flight guide\"\n      >\n        <svg>\n          <circle cx=\"12\" cy=\"12\" r=\"9\" />\n          <path d=\"M9.5 9a2.5 2.5 0 1 1 4.1 2c-1 .8-1.6 1.2-1.6 2.4m0 3v.2\" />\n        </svg>\n      </button>\n    </div>\n  </div>\n</header>\n<div id=\"mission\"></div>\n<span data-slot=\"context\"></span>\n<div id=\"reticle\"><i></i></div>\n<div id=\"toast\" role=\"status\"></div>\n<div id=\"compass\">\n  <canvas\n    id=\"ball\"\n    width=\"264\"\n    height=\"264\"\n    aria-label=\"Ship attitude, motion and thrust\"\n  ></canvas\n  ><small>ATTITUDE</small>\n</div>\n<section id=\"readings\">\n  <div class=\"row\">\n    <span id=\"status\">Coasting</span><span id=\"extra\"></span\n    ><button id=\"steering\" data-action=\"steering\" title=\"Switch steering (M)\">\n      Coupled\n    </button>\n  </div>\n  <div class=\"instruments\"></div>\n</section>\n<div id=\"scope\">\n  <canvas id=\"map\" width=\"380\" height=\"264\" aria-label=\"Navigation\"></canvas\n  ><small id=\"mapTitle\"></small>\n</div>\n<footer>\n  <span data-slot=\"shortcuts\"></span>\n  <div id=\"transport\" class=\"glass\">\n    <button id=\"play\" data-action=\"play\">Pause</button\n    ><input type=\"range\" id=\"seek\" aria-label=\"Replay position\" step=\"1\" />\n    <output id=\"playhead\" for=\"seek\"></output\n    ><button id=\"return\" data-action=\"return\" title=\"Return to flight (Y)\">\n      Return\n    </button>\n  </div>\n  <div class=\"glass\">\n    <span data-slot=\"tracking\"></span>\n    <button id=\"rate\" data-action=\"rate\" title=\"Change time scale (])\">\n      1\u00d7\n    </button>\n    <button\n      id=\"full\"\n      data-action=\"full\"\n      aria-label=\"Toggle fullscreen\"\n      title=\"Fullscreen (F)\"\n    >\n      <svg><path d=\"M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5\" /></svg>\n    </button>\n  </div>\n</footer>\n<div id=\"touch\">\n  <div id=\"stick\"><b></b></div>\n  <div>\n    <button data-key=\"Space\">\u2191</button><button data-key=\"KeyC\">\u2193</button>\n  </div>\n</div>\n<dialog id=\"options\" aria-labelledby=\"opt-title\">\n  <button class=\"dismiss\" aria-label=\"Close settings\">\u00d7</button>\n  <span data-slot=\"settings\"></span>\n</dialog>\n<dialog id=\"guide\">\n  <button id=\"close\" data-action=\"close\" aria-label=\"Close guide\">\u00d7</button>\n  <span data-slot=\"guide\"></span>\n</dialog>\n";
const css = ".deck {\n  color-scheme: dark;\n  --mint: #86f1dc;\n  --gold: #ffbe71;\n  --pad: clamp(16px, 3vw, 52px);\n  --line: #ffffff24;\n  --mono: \"SFMono-Regular\", Consolas, \"Liberation Mono\", monospace;\n}\n* {\n  box-sizing: border-box;\n}\n.deck {\n  margin: 0;\n  pointer-events: none;\n  color: #f0f6ff;\n  font:\n    14px system-ui,\n    sans-serif;\n  overflow: hidden;\n  user-select: none;\n  touch-action: none;\n}\n.shade {\n  position: fixed;\n  inset: 0;\n}\nbutton,\ninput,\nselect,\ndialog,\na {\n  pointer-events: auto;\n}\n.shade {\n  background:\n    linear-gradient(\n      #02060cba,\n      transparent 22%,\n      transparent 64%,\n      #02070ece 90%,\n      #02060bfa\n    ),\n    radial-gradient(ellipse, #0000 54%, #02081152);\n}\nheader,\nfooter {\n  position: fixed;\n  left: var(--pad);\n  right: var(--pad);\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n}\nheader {\n  top: max(22px, env(safe-area-inset-top));\n}\n#brand {\n  display: flex;\n  align-items: center;\n  font-size: 23px;\n  font-weight: 690;\n  letter-spacing: -0.7px;\n  gap: 10px;\n  line-height: 1.15;\n}\n#brand svg,\nsmall {\n  color: var(--mint);\n}\nsmall,\nlabel {\n  display: block;\n  font: 11px var(--mono);\n  letter-spacing: 2px;\n}\n#brand small {\n  font-size: 9px;\n  letter-spacing: 2.1px;\n  margin-top: 4px;\n  color: #a7bdca;\n}\nbutton {\n  cursor: pointer;\n  color: inherit;\n  border: 0;\n  background: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 8px;\n  font: 500 13px system-ui;\n  white-space: nowrap;\n  padding: 9px 12px;\n  transition: background 0.15s;\n  border-radius: 8px;\n}\nbutton:hover {\n  background: #c5eaff1a;\n  color: white;\n}\nbutton:focus-visible {\n  outline: 2px solid var(--mint);\n}\nbutton svg,\n.shortcuts svg {\n  width: 18px;\n  height: 18px;\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 1.7;\n  stroke-linecap: round;\n  stroke-linejoin: round;\n}\n.glass,\n.utilities,\n.shortcuts,\n.shortcuts span,\n.row,\n.instruments {\n  display: flex;\n  align-items: center;\n}\n.glass {\n  background: #081019ad;\n  border: 1px solid var(--line);\n  border-radius: 12px;\n  padding: 4px;\n  backdrop-filter: blur(14px);\n  color: #c0ccd6;\n  gap: 2px;\n}\n.glass button {\n  min-height: 36px;\n}\nnav {\n  position: absolute;\n  left: 50%;\n  transform: translateX(-50%);\n}\nnav button {\n  padding-inline: 16px;\n}\n[aria-pressed=\"true\"] {\n  background: #7bffe61c;\n  color: var(--mint);\n  box-shadow: inset 0 0 0 1px #98ffef2e;\n}\n.utilities {\n  gap: 10px;\n}\n#fps {\n  font: 12px var(--mono);\n  color: #cedde7;\n  letter-spacing: 0.6px;\n}\n#fps:before,\n#status:before {\n  content: \"\";\n  display: inline-block;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--mint);\n  box-shadow: 0 0 9px #81ffdc90;\n}\n#reticle {\n  pointer-events: none;\n  position: fixed;\n  top: 50%;\n  left: 50%;\n  transform: translate(-50%, -50%);\n  border-radius: 50%;\n  width: 24px;\n  height: 24px;\n  display: grid;\n  place-items: center;\n  background: radial-gradient(#efefef 1px, transparent 2px);\n  filter: drop-shadow(0 1px 2px #000);\n}\n#reticle:before,\n#reticle:after {\n  content: \"\";\n  position: absolute;\n  border: 1px solid #defaffb3;\n  width: 5px;\n  height: 9px;\n  border-width: 0 1.5px 0 0;\n  left: -4px;\n}\n#reticle:after {\n  left: auto;\n  right: -4px;\n  transform: rotate(180deg);\n}\n#reticle i {\n  border: 1px solid #ffffff55;\n  width: 23px;\n  height: 23px;\n  border-radius: 50%;\n}\n#readings {\n  position: fixed;\n  bottom: 109px;\n  left: var(--pad);\n  text-shadow:\n    0 1px 3px #000,\n    0 1px 12px black;\n  pointer-events: none;\n}\n.row {\n  gap: 15px;\n  text-transform: uppercase;\n  letter-spacing: 1.6px;\n  font: 11px var(--mono);\n  letter-spacing: 1.55px;\n  margin-bottom: 16px;\n}\n#status {\n  color: var(--mint);\n}\n#status:before {\n  margin-right: 8px;\n  background: currentColor;\n}\n#status.hot,\n#extra {\n  color: var(--gold);\n}\n.instruments {\n  color: #b8c5cf;\n  font: 15px var(--mono);\n}\n.instruments div {\n  padding: 0 clamp(19px, 2.3vw, 38px);\n  border-left: 1px solid #ffffff36;\n}\n.instruments div:first-child {\n  padding-left: 0;\n  border: none;\n}\nlabel {\n  text-transform: uppercase;\n  color: #c8d2de;\n  margin-bottom: 5px;\n  letter-spacing: 1.6px;\n}\nstrong {\n  font: 500 clamp(23px, 2.3vw, 36px) var(--mono);\n  letter-spacing: -1.5px;\n  color: white;\n}\nfooter {\n  bottom: max(16px, env(safe-area-inset-bottom));\n  border-top: 1px solid var(--line);\n  padding-top: 13px;\n}\n.shortcuts {\n  gap: clamp(10px, 1.5vw, 30px);\n  font-size: 13px;\n  color: #d1d9e2;\n}\n.shortcuts span {\n  gap: 4px;\n}\n.shortcuts svg {\n  margin-right: 3px;\n}\nkbd {\n  font: 12px var(--mono);\n  border: 1px solid #ffffff42;\n  background: #ffffff0d;\n  border-radius: 5px;\n  padding: 4px 6px;\n  color: white;\n}\nkbd:last-of-type {\n  margin-right: 4px;\n}\n.launch {\n  padding: 6px;\n  gap: 3px;\n  color: inherit;\n}\n.launch kbd {\n  padding-inline: 10px;\n}\n#rate {\n  min-width: 53px;\n}\n#scope {\n  position: fixed;\n  right: var(--pad);\n  bottom: 95px;\n  text-align: center;\n  pointer-events: none;\n}\n#scope small {\n  font: 10px var(--mono);\n  letter-spacing: 2px;\n  color: #b7c6d4;\n  margin-top: -3px;\n}\n#map {\n  width: 180px;\n  display: block;\n  filter: drop-shadow(0 2px 6px #000);\n}\n#toast,\n#mission {\n  position: fixed;\n  left: 50%;\n  transform: translateX(-50%);\n  border-radius: 9px;\n  font-size: 13px;\n  background: #070e18df;\n  box-shadow: 0 3px 20px #0003;\n  border: 1px solid var(--line);\n  text-align: center;\n  padding: 10px 16px;\n  max-width: 90vw;\n  width: max-content;\n}\n#mission {\n  top: 84px;\n  color: #ffe3b9;\n}\n#toast {\n  top: 60%;\n  pointer-events: none;\n}\n#toast:empty,\n#mission:empty,\n#touch {\n  display: none;\n}\ndialog {\n  color: #e7eff9;\n  background: #0c131ded;\n  border: 1px solid #c4e0ff33;\n  border-radius: 18px;\n  max-height: 86dvh;\n  width: min(520px, 94vw);\n  padding: 28px;\n  backdrop-filter: blur(25px);\n  touch-action: pan-y;\n  user-select: text;\n}\ndialog::backdrop {\n  background: #01040b91;\n}\ndialog p,\n.keys {\n  font-size: 14px;\n  line-height: 1.55;\n  color: #c0cfdb;\n}\nh1 {\n  margin: 12px 0;\n}\nh2 {\n  font-size: 17px;\n}\n#close {\n  position: absolute;\n  right: 12px;\n  top: 6px;\n  font-size: 24px;\n}\n.keys {\n  display: grid;\n  grid-template-columns: auto 1fr;\n  gap: 8px 15px;\n}\n.keys b {\n  font: 14px/1.55 var(--mono);\n  color: white;\n}\n.credit {\n  font-size: 12px;\n  margin-bottom: 0;\n}\na {\n  color: var(--mint);\n}\n@media (max-width: 975px) {\n  nav button {\n    padding-inline: 9px;\n  }\n  #fps {\n    padding: 3px;\n  }\n  .utilities {\n    gap: 4px;\n  }\n  .glass button {\n    padding: 8px;\n  }\n  .shortcuts span:nth-child(3) {\n    display: none;\n  }\n}\n@media (max-width: 810px) {\n  header {\n    top: 14px;\n  }\n  #brand {\n    font-size: 19px;\n    gap: 6px;\n  }\n  #brand svg {\n    width: 35px;\n  }\n  #brand small {\n    font-size: 8px;\n  }\n  nav {\n    top: 54px;\n    width: max-content;\n  }\n  nav button {\n    font-size: 12px;\n    gap: 4px;\n  }\n  #mission {\n    top: 124px;\n  }\n  #readings {\n    bottom: 96px;\n  }\n  .instruments {\n    font-size: 11px;\n  }\n  .instruments div {\n    padding: 0 13px;\n  }\n  label {\n    font-size: 9px;\n  }\n  strong {\n    font-size: 21px;\n  }\n  .row {\n    font-size: 10px;\n    margin-bottom: 9px;\n  }\n  #scope {\n    bottom: 165px;\n  }\n  #map {\n    width: 115px;\n  }\n  #scope small {\n    display: none;\n  }\n  .shortcuts span {\n    display: none;\n  }\n  .launch kbd,\n  #lock span {\n    display: none;\n  }\n  .launch {\n    background: #132b30;\n    color: var(--mint);\n    padding: 11px;\n  }\n}\n@media (pointer: coarse) {\n  #touch {\n    display: flex;\n    align-items: center;\n    position: fixed;\n    bottom: 156px;\n    left: var(--pad);\n    right: var(--pad);\n    justify-content: space-between;\n    pointer-events: none;\n  }\n  #stick,\n  #touch button {\n    background: #111b287a;\n    border: 1px solid #ffffff47;\n    border-radius: 50%;\n    display: grid;\n    place-items: center;\n    pointer-events: auto;\n    touch-action: none;\n  }\n  #stick {\n    width: 92px;\n    height: 92px;\n  }\n  #stick b {\n    width: 36px;\n    height: 36px;\n    background: #bee6fa47;\n    border-radius: 50%;\n    border: 1px solid #daffffa8;\n  }\n  #touch button {\n    width: 42px;\n    height: 42px;\n    margin-top: 5px;\n    font-size: 18px;\n  }\n  .shortcuts span,\n  .launch kbd {\n    display: none;\n  }\n  .launch {\n    background: #132b30;\n    color: var(--mint);\n    padding: 11px;\n  }\n  #toast {\n    top: 55%;\n  }\n}\n@media (max-height: 560px) {\n  #readings {\n    bottom: 69px;\n  }\n  .row {\n    margin-bottom: 5px;\n  }\n  footer {\n    bottom: 5px;\n    padding-top: 4px;\n  }\n  header {\n    top: 5px;\n  }\n  nav {\n    top: 0;\n  }\n  #touch {\n    bottom: 130px;\n  }\n  #mission {\n    top: 56px;\n  }\n  #brand small,\n  #fps,\n  nav svg {\n    display: none;\n  }\n}\n@media (max-height: 560px) and (max-width: 640px) {\n  nav {\n    top: 43px;\n  }\n  #mission {\n    top: 92px;\n  }\n}\n\n.setting {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  justify-content: space-between;\n}\n.setting input {\n  min-width: 0;\n  flex: 1;\n  accent-color: var(--mint);\n}\n.setting label {\n  margin: 0;\n  text-transform: uppercase;\n}\noutput {\n  font: 14px var(--mono);\n}\n#benchmark {\n  background: var(--mint);\n  color: #041714;\n  font-weight: 650;\n}\n#result {\n  color: var(--mint);\n  font: 13px/1.5 var(--mono);\n}\n@media (max-width: 360px) {\n  nav button {\n    padding-inline: 6px !important;\n  }\n  .instruments div {\n    padding-inline: 9px;\n  }\n  #fps {\n    font-size: 10px;\n  }\n  .utilities button {\n    padding: 6px;\n  }\n}\n\n@media (max-width: 390px) {\n  .launch {\n    padding: 9px;\n  }\n  .shortcuts {\n    gap: 4px;\n  }\n  footer .glass button {\n    padding: 6px;\n  }\n  #rate {\n    min-width: 38px;\n  }\n}\n[hidden] {\n  display: none !important;\n}\n#steering {\n  pointer-events: auto;\n  text-transform: uppercase;\n  font: inherit;\n  letter-spacing: 1px;\n  color: #cbd9e7;\n  padding: 4px 7px;\n  border: 1px solid #ffffff35;\n  background: #0813218a;\n}\n#steering[data-mode=\"detached\"] {\n  color: var(--gold);\n}\n#options {\n  margin: auto var(--pad) auto auto;\n  width: min(398px, calc(100vw - 32px));\n  padding: 24px;\n  max-height: calc(100dvh - 40px);\n  background: linear-gradient(160deg, #111e2cf7, #080e18f7);\n  box-shadow: 0 12px 80px #0009;\n  scrollbar-width: thin;\n}\n#options::backdrop {\n  background: #0002;\n}\n#options h1 {\n  font-size: 24px;\n  font-weight: 600;\n  margin: 8px 0 18px;\n}\n.dismiss {\n  position: absolute;\n  right: 12px;\n  top: 12px;\n  color: #b8cddd;\n  font-size: 22px;\n}\n#panes,\n.presets {\n  display: flex;\n  gap: 4px;\n}\n#panes {\n  background: #060b13;\n  border-radius: 10px;\n  padding: 4px;\n  margin: 0 0 21px;\n}\n#panes button,\n.presets button {\n  flex: 1;\n  padding: 9px 4px;\n}\n.option {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  margin: 16px 0 9px;\n}\n.option label {\n  font: 500 14px system-ui;\n  letter-spacing: 0;\n  text-transform: none;\n  margin: 0;\n  color: #edf4fa;\n}\n#lightDefaults,\n#options select,\n.presets button,\n#defaults {\n  background: #172435;\n  color: #d5e7f3;\n  border: 1px solid #ffffff22;\n  border-radius: 7px;\n  padding: 7px 9px;\n  font: 13px system-ui;\n}\n#options select {\n  max-width: 53%;\n}\n#options p,\n#options .keys {\n  font-size: 13px;\n  line-height: 1.5;\n  color: #afc2d5;\n}\n#options input {\n  accent-color: var(--mint);\n  cursor: pointer;\n}\n#options input[type=\"range\"] {\n  width: 100%;\n  margin: 4px 0 8px;\n}\n#options input[type=\"checkbox\"] {\n  width: 18px;\n  height: 18px;\n}\n#options button:hover {\n  background: #294756;\n}\n#options #enterVR {\n  background: var(--mint);\n  color: #07221e;\n  font-weight: 650;\n  width: 100%;\n}\n#options button:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n#options #defaults {\n  display: block;\n  margin-top: 18px;\n  width: 100%;\n}\n#dimensions,\n#padName {\n  font: 12px var(--mono);\n  color: var(--mint);\n}\n@media (max-width: 1040px) {\n  nav button {\n    padding-inline: 8px;\n  }\n  .shortcuts span:nth-child(3) {\n    display: none;\n  }\n}\n@media (min-width: 811px) and (max-width: 955px) {\n  #fps {\n    display: none;\n  }\n}\n@media (max-width: 470px) {\n  #options {\n    margin: auto;\n  }\n  #readings .row {\n    gap: 7px;\n    font-size: 9px;\n  }\n}\n@media (max-width: 410px) {\n  #fps {\n    display: none;\n  }\n}\n#out {\n  position: fixed;\n  left: var(--pad);\n  top: 84px;\n  padding: 9px 14px;\n  color: var(--mint);\n}\n#weapon {\n  color: var(--gold);\n}\n#weapon[aria-pressed=\"true\"] {\n  color: #72eaff;\n}\n.launch b {\n  font-weight: 500;\n}\n#transport,\n.replaying .shortcuts,\n.replaying #lock,\n.replaying #touch,\n.replaying #out,\n.replaying #steering {\n  display: none;\n}\n.replaying #transport {\n  display: flex;\n  flex: 1;\n  min-width: 0;\n}\n#seek {\n  flex: 1;\n  accent-color: var(--mint);\n  min-width: 20px;\n  cursor: pointer;\n}\n#play {\n  width: 62px;\n  color: var(--mint);\n}\n#playhead {\n  font: 12px var(--mono);\n  white-space: nowrap;\n}\n#return {\n  color: var(--gold);\n}\n@media (max-width: 1160px) {\n  .shortcuts span:nth-child(3) {\n    display: none;\n  }\n}\n@media (max-width: 980px) {\n  .shortcuts span:nth-child(2) {\n    display: none;\n  }\n}\n@media (max-width: 810px) {\n  #out {\n    top: 182px;\n  }\n  .shortcuts {\n    gap: 4px;\n  }\n  footer .launch {\n    padding: 9px 6px;\n    font-size: 12px;\n  }\n  footer .glass button {\n    padding: 6px;\n  }\n  footer #rate {\n    min-width: 34px;\n  }\n}\n@media (max-width: 470px) {\n  footer #full {\n    display: none;\n  }\n  #playhead {\n    font-size: 10px;\n  }\n  #play {\n    width: 44px;\n  }\n  .replaying footer {\n    gap: 3px;\n  }\n}\n@media (max-width: 370px) {\n  footer .launch {\n    padding: 9px 4px;\n    font-size: 11px;\n  }\n  .shortcuts {\n    gap: 2px;\n  }\n}\n@media (max-height: 560px) and (min-width: 641px) {\n  #out {\n    top: 56px;\n  }\n}\n#compass {\n  position: fixed;\n  left: var(--pad);\n  bottom: 95px;\n  pointer-events: none;\n  text-align: center;\n}\n#compass small {\n  font: 10px var(--mono);\n  color: #b7c6d4;\n  margin-top: -3px;\n}\n#ball {\n  width: 125px;\n  display: block;\n  filter: drop-shadow(0 2px 6px #000);\n}\n#compass:not([hidden]) + #readings {\n  left: calc(var(--pad) + 150px);\n  bottom: 116px;\n}\n@media (max-width: 950px) {\n  #ball {\n    width: 106px;\n  }\n  #compass:not([hidden]) + #readings {\n    left: calc(var(--pad) + 118px);\n  }\n}\n@media (max-width: 810px), (pointer: coarse) {\n  #compass:not([hidden]) + #readings {\n    left: var(--pad);\n    bottom: 96px;\n  }\n  #compass,\n  #scope {\n    bottom: 170px;\n  }\n  #compass small,\n  #scope small {\n    display: none;\n  }\n  #ball {\n    width: 84px;\n  }\n  #map {\n    width: 115px;\n  }\n}\n@media (pointer: coarse) {\n  #touch {\n    bottom: 176px;\n  }\n  #compass {\n    left: calc(var(--pad) + 94px);\n    bottom: 180px;\n  }\n  #scope {\n    right: calc(var(--pad) + 46px);\n    bottom: 180px;\n  }\n}\n@media (max-width: 400px) and (pointer: coarse) {\n  #compass {\n    left: 100px;\n  }\n  #scope {\n    right: 51px;\n  }\n  #ball {\n    width: 70px;\n  }\n  #map {\n    width: 98px;\n  }\n  #stick {\n    width: 76px;\n    height: 76px;\n  }\n}\n@media (max-height: 560px) {\n  #compass:not([hidden]) + #readings {\n    left: calc(var(--pad) + 84px);\n    bottom: 64px;\n  }\n  #scope,\n  #compass {\n    bottom: 60px;\n  }\n  #ball {\n    width: 72px;\n  }\n  #map {\n    width: 104px;\n  }\n  #scope small,\n  #compass small {\n    display: none;\n  }\n  #touch {\n    bottom: 128px;\n  }\n  #compass {\n    left: var(--pad);\n  }\n  #scope {\n    right: var(--pad);\n    display: block;\n  }\n  #toast {\n    top: 54%;\n    padding: 5px 10px;\n  }\n}\n";
// All inputs use the host's rest-frame axes. The ball looks forward along
// the ship nose, independent of a free-look camera or headset.
function attitudeBall(canvas) {
  const c = canvas.getContext("2d"),
    tau = 2 * Math.PI;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const circle = (x, y, r) => {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
  };
  const grid = [];
  for (let i = -2; i <= 2; i++) {
    const el = (i * Math.PI) / 6;
    grid.push(
      Array.from({ length: 121 }, (_, k) => {
        const a = (k * tau) / 120;
        return [
          Math.cos(a) * Math.cos(el),
          Math.sin(a) * Math.cos(el),
          Math.sin(el),
        ];
      }),
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    grid.push(
      Array.from({ length: 61 }, (_, k) => {
        const el = (k * Math.PI) / 60 - Math.PI / 2;
        return [
          Math.cos(a) * Math.cos(el),
          Math.sin(a) * Math.cos(el),
          Math.sin(el),
        ];
      }),
    );
  }
  return function draw({ axes, velocity, target, thrust, aim }) {
    const [r, u, f] = axes,
      R = 51;
    const s = canvas.width / 132;
    c.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height / 2);
    c.clearRect(-66, -66, 132, 132);
    circle(0, 0, 60);
    c.fillStyle = "#060f19cc";
    c.fill();
    c.strokeStyle = "#c5eaff52";
    c.lineWidth = 0.75;
    c.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i * tau) / 60;
      c.beginPath();
      c.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      c.lineTo(
        Math.cos(a) * (i % 5 ? 56 : 59),
        Math.sin(a) * (i % 5 ? 56 : 59),
      );
      c.strokeStyle = i % 5 ? "#accbd07a" : "#cee5ef";
      c.stroke();
    }
    c.save();
    circle(0, 0, R);
    c.clip();
    c.fillStyle = "#733f2c";
    c.fillRect(-R, -R, 2 * R, 2 * R);
    // The projected equator is half an ellipse. Its signed minor axis
    // determines how much of the northern hemisphere faces the pilot.
    c.save();
    c.rotate(Math.atan2(r[2], u[2]));
    c.beginPath();
    c.arc(0, 0, R, Math.PI, tau);
    for (let k = 0; k <= 64; k++) {
      const a = (k * Math.PI) / 64;
      c.lineTo(R * Math.cos(a), R * f[2] * Math.sin(a));
    }
    c.fillStyle = "#205987";
    c.fill();
    c.restore();
    const shade = c.createRadialGradient(-11, -14, 3, 0, 0, R);
    shade.addColorStop(0, "#c7f7ff21");
    shade.addColorStop(0.68, "#020b191f");
    shade.addColorStop(1, "#0007199f");
    c.fillStyle = shade;
    c.fillRect(-R, -R, 2 * R, 2 * R);
    for (const [i, row] of grid.entries()) {
      c.beginPath();
      let front = false;
      for (const v of row) {
        if (dot(v, f) < -0.0001) {
          front = false;
          continue;
        }
        const x = dot(v, r) * R,
          y = -dot(v, u) * R;
        if (front) c.lineTo(x, y);
        else c.moveTo(x, y);
        front = true;
      }
      c.strokeStyle = i === 2 ? "#e3f6ff" : "#d5e8ff69";
      c.lineWidth = i === 2 ? 1.2 : 0.65;
      c.stroke();
    }
    c.restore();
    circle(0, 0, R);
    c.strokeStyle = "#c3edff77";
    c.lineWidth = 0.75;
    c.stroke();
    c.save();
    c.lineWidth = 1.8;
    c.shadowColor = "#011";
    c.shadowBlur = 4;
    const line = (x, y, a, b) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(a, b);
      c.stroke();
    };
    function mark(d, kind, color) {
      if (!d || Math.hypot(...d) < 1e-6) return;
      const x = dot(d, r),
        y = -dot(d, u),
        back = dot(d, f) < 0;
      const len = Math.hypot(x, y);
      if (back && len < 0.001) return;
      const scale = back ? (R - 1) / len : R / Math.hypot(...d);
      const a = x * scale,
        b = y * scale;
      c.globalAlpha = back ? 0.62 : 1;
      c.strokeStyle = c.fillStyle = color;
      if (kind === "thrust") {
        if (back) c.setLineDash([3, 3]);
        line(0, 0, a, b);
        c.setLineDash([]);
        circle(a, b, 3.5);
        if (back) c.stroke();
        else c.fill();
      } else if (kind === "target") {
        c.beginPath();
        c.moveTo(a, b - 7);
        c.lineTo(a + 7, b);
        c.lineTo(a, b + 7);
        c.lineTo(a - 7, b);
        c.closePath();
        c.stroke();
      } else if (kind === "aim") {
        circle(a, b, 2.5);
        c.fill();
      } else {
        circle(a, b, 4);
        c.stroke();
        if (kind === "pro") {
          line(a - 8, b, a - 4, b);
          line(a + 4, b, a + 8, b);
          line(a, b - 4, a, b - 8);
        } else {
          line(a - 3, b - 3, a + 3, b + 3);
          line(a + 3, b - 3, a - 3, b + 3);
        }
      }
    }
    mark(velocity, "pro", "#b6ff8c");
    mark(
      velocity?.map((x) => -x),
      "retro",
      "#ffa796",
    );
    mark(target, "target", "#ffcb6f");
    mark(aim, "aim", "#fff");
    mark(thrust, "thrust", "#54faff");
    c.globalAlpha = 1;
    c.strokeStyle = "#fff";
    line(-17, 0, -10, 0);
    line(10, 0, 17, 0);
    line(0, 8, 0, 12);
    c.restore();
  };
}

// Motion in the pilot's chosen local reference frame. The two directions
// along a boost are invariant under aberration. Keep them separate from
// thrust, the nose and the camera. The host supplies its eye projection.
function drawHeading(
  ctx,
  { velocity, view, project, arrows = true, inset = 28 },
) {
  const speed = velocity && Math.hypot(...velocity);
  if (!speed || speed < 1e-6) return;
  const dir = Array.from(velocity, (x) => x / speed);
  const { width: w, height: h } = ctx.canvas;
  const dot = (v) => dir[0] * v[0] + dir[1] * v[1] + dir[2] * v[2];
  const inside = (p) =>
    p && p[0] > 24 && p[0] < w - 24 && p[1] > 24 && p[1] < h - 24;
  const forward = project(dir);
  const backward = project(dir.map((x) => -x));
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ctx.fillStyle = "#44ee44";
  ctx.shadowColor = "#001509";
  ctx.shadowBlur = 4;
  ctx.lineCap = "round";
  if (inside(forward) || inside(backward)) {
    const pro = inside(forward);
    const [x, y] = pro ? forward : backward;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    const stroke = (a, b, c, d) => {
      ctx.moveTo(x + a, y + b);
      ctx.lineTo(x + c, y + d);
    };
    if (pro) {
      stroke(-20, 0, -8, 0);
      stroke(8, 0, 20, 0);
      stroke(0, -15, 0, -8);
    } else {
      const k = 8 * Math.SQRT1_2;
      stroke(-k, -k, k, k);
      stroke(-k, k, k, -k);
    }
    ctx.stroke();
  }
  // Match the first-person HUD: only prograde gets an edge arrow.
  if (arrows && !inside(forward)) {
    const right = dot(view[0]),
      down = -dot(view[1]),
      len = Math.hypot(right, down);
    const dx = len > 1e-7 ? right / len : 0,
      dy = len > 1e-7 ? down / len : 1;
    const dist = Math.min(
      (w / 2 - 28) / (Math.abs(dx) || 1e-9),
      (h / 2 - Math.min(inset, h * 0.36)) / (Math.abs(dy) || 1e-9),
    );
    const x = w / 2 + dist * dx,
      y = h / 2 + dist * dy;
    ctx.beginPath();
    ctx.moveTo(x + 14 * dx, y + 14 * dy);
    ctx.lineTo(x - 7 * dy, y + 7 * dx);
    ctx.lineTo(x + 7 * dy, y - 7 * dx);
    ctx.closePath();
    ctx.fill();
    ctx.font = "bold 12px monospace";
    ctx.textAlign = dx > 0.3 ? "right" : dx < -0.3 ? "left" : "center";
    ctx.textBaseline = dy > 0.3 ? "bottom" : dy < -0.3 ? "top" : "middle";
    const angle =
      (Math.acos(Math.max(-1, Math.min(1, dot(view[2])))) * 180) / Math.PI;
    ctx.fillText("PRO " + Math.round(angle) + "°", x - 10 * dx, y - 10 * dy);
  }
  ctx.restore();
}

// Full-screen flight UI. The host supplies named templates and simulation
// callbacks. No physics, renderer or coordinate chart is assumed here.
function mountFlightUI(
  host,
  {
    metrics = [],
    onMode = () => {},
    onAction = () => {},
    onSeek = () => {},
    styles = "",
    touch = false,
  } = {},
) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  if (root.childNodes.length) throw Error("Cockpit needs an empty shadow root");
  const style = document.createElement("style");
  style.textContent = css + "\n" + styles;
  const deck = document.createElement("div");
  deck.className = "deck";
  deck.innerHTML = shell;
  root.append(style, deck);
  const byId = (id) => root.querySelector("#" + id);
  for (const slot of root.querySelectorAll("[data-slot]")) {
    const source = host.querySelector(
      'template[data-content="' + slot.dataset.slot + '"]',
    );
    slot.replaceWith(source?.content.cloneNode(true) ?? "");
  }
  for (const svg of root.querySelectorAll("svg:not([viewBox])"))
    svg.setAttribute("viewBox", "0 0 24 24");
  const modes = root.querySelectorAll("[data-mode]");
  if (!modes.length) root.querySelector("nav").hidden = true;
  for (const id of ["settings", "fps", "steering"])
    byId(id).hidden = !byId("opt-title");
  byId("help").hidden = !byId("guide").querySelector("h1");
  byId("touch").hidden = !touch;
  byId("seek").oninput = (e) => onSeek(+e.target.value);
  root.querySelector(".dismiss").onclick = () => byId("options").close();
  byId("close").onclick = () => byId("guide").close();
  for (const b of modes) b.onclick = () => onMode(b.dataset.mode);
  for (const b of root.querySelectorAll("[data-action]")) {
    if (b.id !== "close") b.onclick = () => onAction(b.dataset.action);
  }
  const outputs = metrics.map(([id, name, unit]) => {
    const box = document.createElement("div"),
      label = document.createElement("label"),
      value = document.createElement("strong");
    label.textContent = name;
    value.id = id;
    box.append(label, value, " " + unit);
    root.querySelector(".instruments").append(box);
    return value;
  });
  const ball = attitudeBall(byId("ball"));
  const map = byId("map").getContext("2d");
  return {
    root,
    destroy() {
      root.replaceChildren();
    },
    playback({ paused, rate, ended = false }) {
      byId("play").textContent = paused ? (ended ? "Again" : "Play") : "Pause";
      byId("pause").innerHTML = paused
        ? '<svg viewBox="0 0 24 24"><path d="M6 4v16l13-8z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>';
      byId("pause").setAttribute("aria-label", paused ? "Resume" : "Pause");
      byId("pause").title = paused ? "Resume (P)" : "Pause (P)";
      byId("rate").textContent = rate + "×";
    },
    replay(enabled) {
      deck.classList.toggle("replaying", enabled);
    },
    transport({ position, min, max, label, play }) {
      const seek = byId("seek");
      seek.min = min;
      seek.max = max;
      seek.value = position;
      byId("playhead").textContent = label;
      byId("play").textContent = play;
    },
    mode(value) {
      for (const b of modes)
        b.setAttribute("aria-pressed", String(b.dataset.mode === value));
    },
    render({ values = [], attitude, navigation }) {
      outputs.forEach((o, i) => {
        if (o.textContent !== values[i]) o.textContent = values[i];
      });
      byId("compass").hidden = !attitude;
      if (attitude) ball(attitude);
      byId("scope").hidden = !navigation;
      if (navigation) {
        byId("mapTitle").textContent = navigation.title;
        map.canvas.setAttribute("aria-label", navigation.description);
        byId("scope").classList.toggle("chart", !!navigation.chart);
        map.save();
        navigation.draw(map);
        map.restore();
      }
    },
    panel(id) {
      const dialog = byId("options");
      for (const b of root.querySelectorAll("[data-pane]")) {
        byId(b.dataset.pane).hidden = b.dataset.pane !== id;
        b.setAttribute("aria-pressed", b.dataset.pane === id);
      }
      dialog.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
    },
  };
}

// The scene supplies extended sRGB divided by encoded peak white. Copy it
// before WebGL discards the drawing buffer. No CPU readback or frame queue.
function createHDR(canvas, report) {
  const high = matchMedia("(dynamic-range: high)");
  let active = null,
    requested = false,
    revision = 0,
    failed = "";
  function status() {
    report(
      failed
        ? "SDR fallback · " + failed
        : !requested
          ? "Standard dynamic range"
          : !active
            ? "Checking extended output…"
            : high.matches
              ? "HDR · extended output"
              : "Extended output enabled · display HDR not detected. Highlights may clip.",
    );
  }
  function changed() {
    if (requested) {
      requested = false;
      enable(true);
    }
  }
  high.addEventListener?.("change", changed);
  function dispose() {
    canvas.hidden = true;
    if (active) {
      const { ctx, device, texture } = active;
      active = null;
      ctx.unconfigure();
      texture?.destroy();
      device.destroy();
    }
  }
  function fail(reason) {
    dispose();
    failed = reason;
    status();
  }
  async function enable(value) {
    if (requested === value) return;
    requested = value;
    const id = ++revision;
    dispose();
    failed = "";
    status();
    if (!value) return;
    let device, ctx;
    try {
      if (!high.matches) throw Error("HDR display not detected");
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw Error("WebGPU unavailable");
      if (adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter)
        throw Error("Hardware WebGPU required");
      device = await adapter.requestDevice();
      if (id !== revision) {
        device.destroy();
        return;
      }
      ctx = canvas.getContext("webgpu");
      if (!ctx) throw Error("WebGPU canvas unavailable");
      ctx.configure({
        device,
        format: "rgba16float",
        colorSpace: "srgb",
        alphaMode: "opaque",
        toneMapping: { mode: "extended" },
      });
      if (
        ctx.getConfiguration &&
        ctx.getConfiguration()?.toneMapping?.mode !== "extended"
      )
        throw Error("Extended tone mapping unavailable");
      const module = device.createShaderModule({
        code: `
        @group(0) @binding(0) var image: texture_2d<f32>;
        @group(0) @binding(1) var<uniform> scale: f32;
        @vertex fn vs(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f{
          let p=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
          return vec4f(p[i],0,1);
        }
        @fragment fn fs(@builtin(position) pos:vec4f) -> @location(0) vec4f {
          return vec4f(textureLoad(image,vec2i(pos.xy),0).rgb*scale,1);
        }`,
      });
      const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: "rgba16float" }],
        },
      });
      const scale = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      active = { device, ctx, pipeline, scale };
      device.lost.then(() => {
        if (active?.device === device) fail("WebGPU device lost");
      });
      device.addEventListener("uncapturederror", () => {
        if (active?.device === device) fail("WebGPU presentation error");
      });
      status();
    } catch (e) {
      ctx?.unconfigure();
      device?.destroy();
      if (id === revision) fail(e.message);
    }
  }
  function present(source, peak) {
    const { device, ctx, pipeline, scale } = active;
    const { width, height } = source;
    try {
      if (
        !active.texture ||
        width !== canvas.width ||
        height !== canvas.height
      ) {
        if (Math.max(width, height) > device.limits.maxTextureDimension2D)
          throw Error("Resolution exceeds WebGPU limit");
        active.texture?.destroy();
        canvas.width = width;
        canvas.height = height;
        active.texture = device.createTexture({
          size: [width, height],
          format: "rgba8unorm",
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
        active.bind = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: active.texture.createView() },
            { binding: 1, resource: { buffer: scale } },
          ],
        });
      }
      device.queue.writeBuffer(
        scale,
        0,
        new Float32Array([1.055 * peak ** (1 / 2.4) - 0.055]),
      );
      device.queue.copyExternalImageToTexture(
        { source },
        { texture: active.texture },
        [width, height],
      );
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0, 0, 0, 1],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, active.bind);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      canvas.hidden = false;
    } catch (e) {
      fail(e.message);
    }
  }
  status();
  return {
    enable,
    present,
    destroy() {
      high.removeEventListener?.("change", changed);
      revision++;
      dispose();
    },
    get ready() {
      return !!active;
    },
  };
}

globalThis.SRKitCockpit = Object.freeze({mount: mountFlightUI, attitudeBall, drawHeading, createHDR});
})();
