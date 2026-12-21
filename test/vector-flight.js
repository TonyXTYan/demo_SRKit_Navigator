"use strict";
const assert = require("node:assert/strict");
const F = require("../src/previews/guidance.js");
const state = (u) => ({ u, p: [0, 0, 0], t: 0, tau: 0 });
const norm = (a) => Math.hypot(...a);
const near = (a, b, tol = 1e-8) =>
  assert.ok(Math.abs(a - b) < tol, a + " differs from " + b);

// Six body-relative directions, a shared drive budget, and proper-time
// steering across north and on simultaneous pitch + yaw inputs.
const rad = Math.PI / 180;
const attitude = [1.2, -0.32];
for (const i of [0, 1, 2]) {
  for (const sign of [-1, 1]) {
    const keys = F.zero.slice();
    keys[i] = sign;
    const burn = F.pilot(
      state(F.zero),
      attitude,
      attitude,
      keys,
      90 * rad,
      0.2,
    );
    near(F.dot(F.basis(...attitude)[i], burn.force), sign * F.drive);
    near(norm(burn.state.u), 0.2 * F.drive);
  }
}
const diagonal = F.pilot(
  state(F.zero),
  attitude,
  attitude,
  [1, -1, 1],
  90 * rad,
  0.2,
);
near(norm(diagonal.force), F.drive);
near(norm(diagonal.state.u), F.drive * 0.2);
near(F.slew([179 * rad, 0], [-177 * rad, 0], 3 * rad)[0], -178 * rad);
near(norm(F.slew([0, 0], [1, 1], 0.2)), 0.2);
near(norm(F.slew([0, 0], [1, 1], 0)), 0);
const moving = state([0, Math.sqrt(3), 0]);
const turning = F.pilot(moving, [0, 0], [1, 1], [0, 0, 1], 90 * rad, 0.32);
near(norm(turning.attitude), turning.state.tau * 90 * rad);
assert.ok(turning.state.tau < 0.16);
assert.ok(
  turning.state.u[0] > 0 && turning.state.u[0] < turning.force[0] * 0.32,
);
let fine = { state: moving, attitude: [0, 0] };
for (let i = 0; i < 64; i++)
  fine = F.pilot(fine.state, fine.attitude, [1, 1], [0, 0, 1], 90 * rad, 0.005);
near(norm(F.plus(fine.state.u, turning.state.u, -1)), 0, 1e-6);
near(norm(F.plus(fine.state.p, turning.state.p, -1)), 0, 1e-6);

const start = state([
  Math.sin(-0.061) * Math.cos(-0.032) * 0.84,
  Math.cos(-0.061) * Math.cos(-0.032) * 0.84,
  Math.sin(-0.032) * 0.84,
]);
const beacon = [-36, 152, 12];
const opening = F.observe(start, beacon);
near(opening.miss, 31.5807410436);
near(opening.closestTime, 238.574451761);
const trip = F.plan(start, beacon);
assert.deepEqual(
  trip.map((l) => l.kind),
  ["Burn", "Coast", "Brake"],
);
const coast = F.observe(trip[0].end, beacon);
near(coast.miss, 0, 1e-6);
near(coast.brakeTime, trip[1].end.t - trip[0].end.t);
near(norm(F.plus(trip[2].end.p, beacon, -1)), 0, 1e-6);
assert.equal(F.plan(state([0, 0, 0]), F.zero).length, 0);
assert.equal(F.plan(state([20, 0, 0]), [1, 0, 0])[0].kind, "Brake");

// Independently integrate velocity and proper time by midpoint quadrature.
for (const f of [
  [0.45, 0, 0],
  [0, 0.45, 0],
  [0, 0, -0.45],
]) {
  const s = state([2, -3, 4]),
    exact = F.advance(s, f, 7);
  let sum = [0, 0, 0],
    tau = 0;
  for (let i = 0; i < 20000; i++) {
    const u = F.plus(s.u, f, ((i + 0.5) * 7) / 20000);
    const dtau = 7 / 20000 / F.gamma(u);
    sum = F.plus(sum, u, dtau);
    tau += dtau;
  }
  near(tau, exact.tau);
  near(norm(F.plus(sum, exact.p, -1)), 0);
}
for (const speed of [0.1, 0.5, 0.99, 0.99999]) {
  const s = state([speed / Math.sqrt(1 - speed ** 2), 0, 0]);
  const approach = F.observe(s, [100, 0, 0], [0.45, 0, 0]);
  near(approach.doppler, Math.sqrt((1 + speed) / (1 - speed)));
  near(approach.acceleration, 0.45);
  near(approach.rapidity, Math.atanh(speed));
  near(F.observe(s, [-100, 0, 0]).doppler, 1 / approach.doppler);
  near(
    F.observe(s, [0, 100, 0], [0, 0.45, 0]).acceleration,
    0.45 * F.gamma(s.u),
  );
  const stopped = F.advance(s, F.zero, 1e3, true);
  near(stopped.p[0], approach.stopping);
  assert.deepEqual(stopped.u, F.zero);
}
let seed = 36;
const random = () =>
  ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
const vector = (k) => Array.from({ length: 3 }, () => k * random());
for (let i = 0; i < 1000; i++) {
  const s = state(vector(i % 3 === 0 ? 35 : 1));
  const target = vector(i % 4 === 0 ? 0.4 : 160);
  const legs = F.plan(s, target);
  const last = legs.at(-1).end;
  assert.ok(norm(F.plus(last.p, target, -1)) <= 0.050001);
  assert.deepEqual(last.u, F.zero);
  assert.ok(last.tau > 0 && last.tau <= last.t);
  for (const l of legs) {
    assert.ok(l.start.t < l.end.t);
    const mid = F.sample(legs, (l.end.t + l.start.t) / 2);
    const x = F.advance(mid, l.f, l.end.t - mid.t, l.kind === "Brake");
    near(norm(F.plus(x.p, l.end.p, -1)), 0, 1e-6);
    near(x.tau, l.end.tau, 1e-6);
    near(norm(F.plus(x.u, l.end.u, -1)), 0, 1e-6);
  }
  const o = F.observe(s, target);
  const a = F.advance(s, F.zero, 1e-6);
  const b = F.advance(s, F.zero, -1e-6);
  near(
    (F.observe(a, target).observed - F.observe(b, target).observed) /
      (a.tau - b.tau),
    o.doppler,
    1e-5,
  );
}
console.log(
  "Vector guidance passed six-axis thrust, rate limits, 1,000 approaches, braking, proper-time and beacon signal checks.",
);
