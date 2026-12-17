#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    ...(process.env.SRG_CHROMIUM ? { executablePath: process.env.SRG_CHROMIUM } : {}),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const sample = async (cpu) => {
      const page = await browser.newPage({ viewport: { width: 850, height: 950 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const errors = [];
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://**/*', route => route.abort());
      await page.addInitScript(cpu => {
        const raw = HTMLCanvasElement.prototype.getContext;
        const sources = new WeakSet();
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function(source,...args) {
          if (sources.has(source)) window.mapGPUBlits = (window.mapGPUBlits || 0) + 1;
          return drawImage.call(this,source,...args);
        };
        HTMLCanvasElement.prototype.getContext = function(type, options) {
          if (type === 'webgl2' && options?.failIfMajorPerformanceCaveat) {
            if (cpu) return null;
            const g = raw.call(this,type,{ ...options, failIfMajorPerformanceCaveat: false });
            if (g && !this.id) {
              sources.add(this);
              const draw = g.drawArrays;
              g.drawArrays = function(...args) {
                window.mapGPU = (window.mapGPU || 0) + 1;
                return draw.apply(this,args);
              };
            }
            return g;
          }
          return raw.call(this,type,options);
        };
      }, cpu);
      await page.goto(pathToFileURL(path.resolve(__dirname,'../relativistic-navigator.html')).href, {waitUntil:'domcontentloaded', timeout:10000});
      await page.waitForFunction(() => !!window.__navigatorTest);
      await page.locator('#map').scrollIntoViewIfNeeded();
      const sample = await page.evaluate(async () => {
        const c = document.querySelector('#map'), select = document.querySelector('#mapgalaxy');
        select.value = 'splats';
        select.dispatchEvent(new Event('change'));
        await new Promise(resolve => requestAnimationFrame(resolve));
        return { passes: window.mapGPU || 0, blits: window.mapGPUBlits || 0, note: document.querySelector('#map-splat-note').value,
          pixels: Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data) };
      });
      assert.deepEqual(errors, []);
      await page.close();
      return sample;
    };
    const gpu = await sample(false), cpu = await sample(true);
    assert(gpu.passes >= 2, `Expected GPU pyramid draws, got ${gpu.passes}`);
    assert(gpu.blits > 0, "Expected GPU output composited onto the map");
    assert.equal(cpu.passes,0);
    assert.equal(cpu.blits,0);
    assert.equal(gpu.note,cpu.note);
    assert.match(gpu.note,/^[1-9][\d,]* splats/);
    assert.equal(gpu.pixels.length,cpu.pixels.length);
    let max = 0, changed = 0;
    for (let i=0;i<cpu.pixels.length;i++) {
      const d = Math.abs(gpu.pixels[i]-cpu.pixels[i]);
      max = Math.max(max,d); if (d) changed++;
    }
    assert(max <= 2, `GPU/CPU parity: max byte error ${max}, changed channels ${changed}`);
    console.log(`Map compositor: ${gpu.passes} GPU passes, no-WebGL fallback, max byte error ${max}, changed channels ${changed}`);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
