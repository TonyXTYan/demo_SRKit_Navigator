#!/usr/bin/env node
'use strict';
// The sky's optics against SRKit, in Node.
//
// The 360° view draws every source in one vertex shader (SKY_VS in src/navigator-core.js): points and Gaussian splats
// share the Doppler factor D, the aberrated direction, the colour temperature T·D and the flux (L/R²)·D²; a splat adds
// an angular size σ/D. This test
//   1. checks that those lines of GLSL are still in the source, so a change to the shader makes this test fail until
//      its transcription below is brought up to date;
//   2. runs the transcription in float32, as the GPU would, and compares the direction and D with SRKit's
//      optics.observe at several rapidities, from straight ahead to straight behind;
//   3. checks the splat size against SRKit's own mapping: aberration is conformal, so a small patch of sky is scaled
//      by the same factor dθ'/dθ = sinθ'/sinθ = 1/D in both directions. With the flux scaled by D² and the area by
//      1/D², a splat's surface brightness goes as D⁴, and its total, as for a point star, as D².
// It runs the shader's arithmetic in Node, not on a GPU.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const backendPath = path.resolve(__dirname, '../src/srkit-backend.js');
const context = vm.createContext({ console });
vm.runInContext(fs.readFileSync(backendPath, 'utf8'), context, { filename: backendPath });
const N = context.SRKitNavigator;
assert.ok(N && typeof N.observe === 'function', 'SRKit backend exposes observe');

// 1. The shader lines this file transcribes.
const core = fs.readFileSync(path.resolve(__dirname, '../src/navigator-core.js'), 'utf8');
for (const line of [
  'D = 0.5 * (uEp * (1.0 + a) + uEm * (1.0 - a));',
  'D = 0.5 * (uEp * ((br * br + bu * bu) / oma) + uEm * oma);',
  'float F = min((lc / Rf2) * Ds, 1e20) * Ds * gs;',
  'float sigR = cell > 0.0 ? 0.5 * cell * inversesqrt(Rf2) / D : 0.0;',
  'float t2 = min(a > -0.5 ? s / (1.0 + a) : (1.0 - a) / max(s, 1e-30), 1e18);',
  'float tp = uEm * t2;',
  'float den = 1.0 + tp * tp; float k = s > 0.0 ? (2.0 * tp / den) / s : 0.0;',
  'fp = (1.0 - tp * tp) / den; rp = br * k; up = bu * k;',
  'float area = max(6.2831853 * sigR * sigR * ${(SKY_REF * SKY_REF).toFixed(4)}, 1e-35);',
  'float peak = min(Fk / area, 1e20);',
  'vCol = bb(temp * D);',
]) assert.ok(core.includes(line), `shader line has changed; update test/sky-physics.js: ${line}`);
assert.equal((core.match(/vCol = bb\(temp \* D\);/g) || []).length, 1, 'one colour line for points and splats');

// 2. The transcription, rounded to float32 after every operation.
const f = Math.fround;
function gpu(phi, a, br, bu) {
  const uEp = f(Math.exp(phi)), uEm = f(Math.exp(-phi));
  a = f(a); br = f(br); bu = f(bu);
  let D = 1;
  if (phi > 0) {
    if (a > -0.95) D = f(0.5 * f(f(uEp * f(1 + a)) + f(uEm * f(1 - a))));
    else { const oma = f(1 - a); D = f(0.5 * f(f(uEp * f(f(f(br * br) + f(bu * bu)) / oma)) + f(uEm * oma))); }
  }
  let fp = a, rp = br, up = bu;
  if (phi > 0) {
    const s = f(Math.hypot(br, bu));
    const t2 = f(Math.min(a > -0.5 ? f(s / f(1 + a)) : f(f(1 - a) / Math.max(s, 1e-30)), 1e18));
    const tp = f(uEm * t2), den = f(1 + f(tp * tp)), k = s > 0 ? f(f(f(2 * tp) / den) / s) : 0;
    fp = f(f(1 - f(tp * tp)) / den); rp = f(br * k); up = f(bu * k);
  }
  return { D, fp, rp, up };
}
const angle = (x, y) => {   // angle between two directions, accurate at small angles
  const c = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return Math.atan2(Math.hypot(...c), x[0] * y[0] + x[1] * y[1] + x[2] * y[2]);
};

const PHIS = [0.1, 0.5, 1, 2, 3, 5, 8];
const THETAS = [0, 1e-4, 0.01, 0.3, 1, Math.PI / 2, 2, 2.8, 3, 3.1, Math.PI - 1e-3, Math.PI - 1e-5];
let checks = 0, worstDir = 0, worstD = 0, worstSize = 0;
for (const phi of PHIS) {
  for (const th of THETAS) {
    for (const psi of [0.3, 2.1]) {
      const a = Math.cos(th), br = Math.sin(th) * Math.cos(psi), bu = Math.sin(th) * Math.sin(psi);
      const ref = N.observe(phi, a, br, bu, true), g = gpu(phi, a, br, bu);
      // D, relative; float32 has 6e-8 relative precision and a few operations
      const eD = Math.abs(g.D / ref.D - 1);
      assert.ok(eD < 2e-6, `D at phi ${phi}, theta ${th}: shader ${g.D}, SRKit ${ref.D}`);
      // direction, as an angle compared with the angle to the forward axis (aberration crowds the sky forward)
      const dir = angle([g.fp, g.rp, g.up], [ref.f, ref.r, ref.u]);
      const scale = Math.max(ref.thp, 1e-7);
      assert.ok(dir < 2e-6 * Math.max(1, scale) || dir / scale < 2e-6, `direction at phi ${phi}, theta ${th}: off by ${dir} rad`);
      worstD = Math.max(worstD, eD); worstDir = Math.max(worstDir, dir);
      checks += 2;
      // 3. the splat's size: dθ'/dθ and sinθ'/sinθ both equal 1/D (exact arithmetic, SRKit's own numbers)
      if (th > 1e-3 && th < Math.PI - 1e-3) {
        const h = 1e-6 * Math.min(th, Math.PI - th);
        const up = N.observe(phi, Math.cos(th + h), Math.sin(th + h) * Math.cos(psi), Math.sin(th + h) * Math.sin(psi), true);
        const dn = N.observe(phi, Math.cos(th - h), Math.sin(th - h) * Math.cos(psi), Math.sin(th - h) * Math.sin(psi), true);
        const radial = (up.thp - dn.thp) / (2 * h), across = Math.sin(ref.thp) / Math.sin(th);
        for (const [name, m] of [['along', radial], ['across', across]]) {
          const e = Math.abs(m * ref.D - 1);
          assert.ok(e < 1e-5, `splat scale ${name} at phi ${phi}, theta ${th}: ${m} vs 1/D = ${1 / ref.D}`);
          worstSize = Math.max(worstSize, e);
          checks++;
        }
      }
    }
  }
}

// The flux: points and splats both carry (L/R²)·D² (shared line above); a splat spreads it over 2πσ'², σ' = σ/D,
// so its peak surface brightness scales as D⁴. Checked on the formulas as transcribed.
for (const phi of PHIS) for (const th of [0, 1, 3]) {
  const D = N.observe(phi, Math.cos(th), Math.sin(th), 0, true).D, lc = 1, R = 100, cell = 2, sig0 = 0.5 * cell / R;
  const F = (lc / (R * R)) * D * D, sigR = sig0 / D, peak = F / (2 * Math.PI * sigR * sigR), peak0 = (lc / (R * R)) / (2 * Math.PI * sig0 * sig0);
  assert.ok(Math.abs(F / ((lc / (R * R)) * D ** 2) - 1) < 1e-12 && Math.abs(peak / (peak0 * D ** 4) - 1) < 1e-12);
  checks++;
}

console.log(`SRKit sky optics: ${checks} checks passed at rapidities ${PHIS.join(', ')}; ` +
  `worst float32 D ${worstD.toExponential(1)}, direction ${worstDir.toExponential(1)} rad, splat scale ${worstSize.toExponential(1)}`);
