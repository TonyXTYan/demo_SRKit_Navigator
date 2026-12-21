"use strict";
const assert = require("node:assert/strict");
const fleet = require("../src/previews/guidance.js");
// Isotropic test rig for axis and mixed-input comparisons.
const F = fleet.configure({ forward: 100, right: 100, left: 100, roll: 90 });
const state = (u) => ({ u, p: [0, 0, 0], t: 0, tau: 0 });
const norm = (a) => Math.hypot(...a);
const near = (a, b, tol = 1e-8) =>
  assert.ok(Math.abs(a - b) < tol, a + " differs from " + b);

// Six body-relative directions, a shared drive budget, and proper-time
// steering across north and on simultaneous pitch + yaw inputs.
const rad = Math.PI / 180;
const attitude = F.basis(1.2, -0.32);
const origin = F.basis(0, 0);
const straight = { aim: attitude[2] };
const tuned = F.configure({
  right: 150,
  left: 75,
  up: 125,
  down: 50,
  forward: 200,
  reverse: 100,
  yaw: 120,
  pitch: 30,
  roll: 60,
});
for (const i of [0, 1, 2]) {
  for (const sign of [-1, 1]) {
    const keys = F.zero.slice();
    keys[i] = sign;
    const burn = F.pilot(state(F.zero), attitude, straight, keys, 0.2);
    near(F.dot(attitude[i], burn.force), sign * F.drive);
    near(Math.asinh(norm(burn.state.u)), -Math.log(burn.state.mass));
    near(burn.state.mass, 1 - F.drive * burn.state.tau);
    const gain = (sign < 0 ? [0.75, 0.5, 1] : [1.5, 1.25, 2])[i];
    const manual = tuned.pilot(state(F.zero), attitude, straight, keys, 0.2);
    near(F.dot(attitude[i], manual.force), sign * F.drive * gain);
  }
}
near(tuned.drive, F.drive / 2);
near(tuned.brake, F.brake / 2);
const diagonal = F.pilot(state(F.zero), attitude, straight, [1, -1, 1], 0.2);
near(norm(diagonal.force), F.drive);
near(diagonal.state.mass, 1 - F.drive * diagonal.state.tau);
const north = F.slew(
  F.basis(179 * rad, 0),
  { aim: F.direction(-177 * rad, 0) },
  0.4,
);
near(Math.atan2(north.axes[2][0], north.axes[2][1]), -177 * rad);
const target = { aim: F.direction(1, 1) };
const gap = (axes) => norm(F.offset(origin, axes[2]));
near(gap(F.slew(origin, target, 0.2).axes), 90 * (0.2 - F.hull.ramp / 2) * rad);
near(gap(F.slew(origin, target, 0).axes), 0);
const quarter = 1 + F.hull.ramp / 2;
const bank = F.slew(origin, { aim: origin[2], roll: 1 }, quarter).axes;
near(F.dot(bank[0], origin[1]), 1);
near(F.dot(bank[2], origin[2]), 1);
near(F.dot(F.slew(bank, { turnX: 1 }, quarter).axes[2], origin[1]), 1);
near(F.dot(F.slew(bank, { turnY: 1 }, quarter).axes[2], origin[0]), -1);
near(
  F.dot(F.slew(origin, { turnY: 1 }, quarter + 0.25).axes[2], origin[2]),
  Math.cos(112.5 * rad),
);
near(
  gap(tuned.slew(origin, { turnX: 1 }, 0.25 + F.hull.ramp / 2).axes),
  30 * rad,
);
near(
  gap(tuned.slew(origin, { turnY: 1 }, 0.25 + F.hull.ramp / 2).axes),
  7.5 * rad,
);
near(
  tuned.slew(origin, { roll: -1, aim: origin[2] }, 0.5 + F.hull.ramp / 2)
    .axes[0][2],
  -0.5,
);
const mixed = tuned.slew(origin, { turnX: 1, turnY: 1, roll: 1 }, F.hull.ramp);
near(norm(mixed.rotation), 1);
for (const k of mixed.rotation) near(k, 1 / Math.sqrt(3));
const moving = state([0, Math.sqrt(3), 0]);
const turning = F.pilot(moving, origin, target, [0, 0, 1], 0.32);
near(gap(turning.axes), (turning.state.tau - F.hull.ramp / 2) * 90 * rad);
assert.ok(turning.state.tau < 0.16);
assert.ok(
  turning.state.u[0] > 0 && turning.state.u[0] < turning.force[0] * 0.32,
);
let fine = { state: moving, axes: origin };
for (let i = 0; i < 64; i++)
  fine = F.pilot(
    fine.state,
    fine.axes,
    target,
    [0, 0, 1],
    0.005,
    fine.rotation,
  );
near(norm(F.plus(fine.state.u, turning.state.u, -1)), 0, 1e-6);
near(norm(F.plus(fine.state.p, turning.state.p, -1)), 0, 1e-6);
const start = state([
  Math.sin(-0.061) * Math.cos(-0.032) * 0.84,
  Math.cos(-0.061) * Math.cos(-0.032) * 0.84,
  Math.sin(-0.032) * 0.84,
]);
const beacon = [-36, 152, 12];
for (const hull of Object.keys(fleet.hulls)) {
  const model = fleet.configure({ hull });
  const { limits, ramp, standardTN, tankTonnes, dryTonnes } = model.hull;
  near(
    model.teranewtons(model.capacity(2, 1)),
    (standardTN * limits.forward) / 100,
  );
  near(model.wetTonnes, tankTonnes + dryTonnes);
  for (const fraction of [0, 0.3, 1])
    near(model.fuel({ mass: model.massAt(fraction) }), fraction);
  for (const [command, i] of [
    [{ turnX: 1 }, 0],
    [{ turnY: 1 }, 1],
    [{ aim: origin[2], roll: 1 }, 2],
  ]) {
    const half = model.slew(origin, command, ramp / 2);
    near(half.rotation[i], 0.5);
    const full = model.slew(half.axes, command, 1, half.rotation);
    near(full.rotation[i], 1);
    assert.deepEqual(model.slew(full.axes, command, 0, full.rotation), full);
    const aim = model.stoppingNose(full.axes, full.rotation);
    const settled = model.slew(full.axes, { aim }, ramp + 0.2, full.rotation);
    near(norm(settled.rotation), 0, 1e-7);
    near(norm(model.offset(settled.axes, aim)), 0, 1e-7);
    const empty = { ...start, mass: model.dry };
    const spin = model.pilot(empty, origin, command, [0, 0, 1], 1);
    near(spin.state.mass, model.dry);
    near(spin.rotation[i], 1);
    assert.deepEqual(spin.state.u, start.u);
  }
  // Supply and wheel dynamics use elapsed ship time. No state changes
  // when paused, including in the midpoint preview of a turning burn.
  const aux = model.hull.systems;
  const bus = model.newSystems();
  const idle = { aim: origin[2] };
  const wait = (t) => model.slew(origin, idle, t, F.zero, bus);
  const initial = structuredClone(bus);
  wait(0);
  assert.deepEqual(bus, initial);
  wait(1);
  near(bus.charge, 0.75 + (aux.generatorKW - aux.baseKW) / (3600 * aux.kWh));
  bus.generator = "off";
  const charge = bus.charge;
  const quiet = model.pilot(start, origin, idle, F.zero, 0.75, F.zero, bus);
  near(bus.charge, charge - (quiet.state.tau * aux.baseKW) / (3600 * aux.kWh));
  // A wheel-only roll consumes electricity and returns momentum on release.
  const roll = model.slew(origin, { ...idle, roll: 1 }, 1, F.zero, bus);
  const release = model.slew(roll.axes, idle, 1, roll.rotation, bus);
  near(norm(release.rotation), 0);
  near(norm(bus.bias), 0);
  near(bus.gas, 1);
  assert.ok(
    bus.charge <
      charge - ((quiet.state.tau + 2) * aux.baseKW) / (3600 * aux.kWh),
  );
  bus.charge = 0.00001;
  wait(0.1);
  assert.equal(bus.charge, 0);
  assert.ok(bus.offline);
  const unpowered = model.slew(origin, { turnX: 1 }, 0.4, F.zero, bus);
  near(norm(unpowered.rotation), 0);
  const drift = model.slew(origin, idle, 0.1, [0, 0, 0.5], bus);
  near(drift.rotation[2], 0.5);
  bus.generator = "auto";
  wait(0.1);
  assert.ok(bus.offline && bus.charge > 0 && bus.online);
  wait(5);
  assert.ok(!bus.offline);
  bus.charge = 0.94999;
  wait(0.1);
  assert.ok(!bus.online);
  bus.charge = 0.65;
  wait(0.1);
  assert.ok(bus.online);
  bus.generator = "on";
  bus.charge = 1;
  wait(0.1);
  near(bus.netKW, 0);
  // A forward burn at an offset produces a persistent bias. Saturation
  // blocks further loading along one bearing but allows reversal.
  bus.autoDump = false;
  model.slew(origin, idle, 8, F.zero, bus, origin[2], 0.8);
  near(norm(bus.bias), 1);
  near(bus.gas, 1);
  const blocked = model.slew(origin, { turnX: -1 }, 0.5, F.zero, bus);
  const free = model.slew(origin, { turnX: 1 }, 0.5, F.zero, bus);
  near(norm(blocked.rotation), 0);
  near(free.rotation[0], 1);
  bus.queued = true;
  // A simultaneous engine burn delays the requested unload.
  model.slew(origin, idle, 0.1, F.zero, bus, origin[2], 0.01);
  near(bus.gas, 1);
  wait(1);
  near(norm(bus.bias), 1 - aux.unload);
  near(bus.gas, 1 - aux.unload / aux.dumps);
  near(norm(bus.jet), 1);
  wait(6);
  near(norm(bus.bias), 0);
  assert.ok(!bus.queued);
  near(bus.gas, 1 - 1 / aux.dumps);
  // Trigger Auto at 80%, test depletion of the independent RCS supply.
  bus.gas = 0.01;
  bus.autoDump = true;
  model.slew(origin, idle, 6, F.zero, bus, origin[2], 0.6);
  assert.ok(bus.queued);
  wait(2);
  near(bus.gas, 0);
  near(norm(bus.bias), 0.9 - 0.01 * aux.dumps);
  assert.ok(!bus.queued);
  near(norm(bus.jet), 0);
  const baseline = model.advance(start, F.zero, 1);
  const coastSys = { ...model.newSystems(), bias: [0.85, 0, 0] };
  const unloaded = model.pilot(
    start,
    origin,
    idle,
    F.zero,
    1,
    F.zero,
    coastSys,
  );
  assert.ok(coastSys.gas < 1);
  near(norm(F.plus(unloaded.state.p, baseline.p, -1)), 0);
  assert.deepEqual(unloaded.state.u, baseline.u);
  near(unloaded.state.mass, baseline.mass);
  let lastFuel = 0;
  for (const cruise of [3, 1.5, 0.75]) {
    const engine = fleet.configure({ hull, cruise });
    const route = engine.plan(start, beacon);
    const last = route.at(-1).end;
    assert.ok(engine.observe(last, beacon).arrived);
    assert.ok(engine.fuel(last) > lastFuel);
    lastFuel = engine.fuel(last);
    const checkpoint = route.at(-1).start;
    const stopped = engine.advance(checkpoint, engine.zero, 100, true);
    near(norm(engine.plus(stopped.p, last.p, -1)), 0, 1e-6);
  }
}
const opening = F.observe(start, beacon);
near(tuned.observe(start, beacon).stopping, 2 * opening.stopping);
const custom = tuned.plan(start, beacon);
near(norm(F.plus(custom.at(-1).end.p, beacon, -1)), 0, 1e-6);
near(norm(custom.at(-1).end.u), 0);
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

// Independent midpoint integration in proper time for a noncollinear burn.
// T/m = sqrt(1+|u_transverse|^2) * d(eta)/d(tau).
for (const axis of [0, 1, 2]) {
  const f = F.zero.slice();
  f[axis] = axis === 2 ? -0.45 : 0.45;
  const s = state([2, -3, 4]),
    exact = F.advance(s, f, 7);
  const transverse = s.u.slice();
  transverse[axis] = 0;
  const b = F.gamma(transverse),
    eta = Math.asinh(s.u[axis] / b);
  const h = exact.tau / 20000;
  let p = F.zero,
    t = 0;
  for (let i = 0; i < 20000; i++) {
    const mass = 1 - (i + 0.5) * h * Math.abs(f[axis]);
    const u = s.u.slice();
    u[axis] = b * Math.sinh(eta - (Math.sign(f[axis]) * Math.log(mass)) / b);
    p = F.plus(p, u, h);
    t += F.gamma(u) * h;
  }
  near(t, 7);
  near(norm(F.plus(p, exact.p, -1)), 0);
  near(exact.mass, 1 - 0.45 * exact.tau);
}
const limited = F.configure({ throttle: 25, forward: 200 });
near(limited.drive, F.drive / 4);
near(limited.brake, limited.drive);
near(limited.capacity(2, 1), F.drive / 2);
near(limited.observe(start, beacon).stopping, 4 * opening.stopping);
const thin = { ...start, mass: 0.5 };
near(F.observe(thin, beacon, [0.45, 0, 0]).acceleration, 0.9);
near(F.observe(thin, beacon).stopping, opening.stopping / 2);
const dry = F.advance(start, [0.45, 0, 0], 100);
near(dry.mass, F.dry);
assert.equal(F.observe(dry, beacon, [0.45, 0, 0]).acceleration, 0);
assert.equal(F.observe(dry, beacon).stopPoint, undefined);
assert.deepEqual(F.advance(dry, F.zero, 10, true), F.advance(dry, F.zero, 10));
assert.deepEqual(F.plan(dry, beacon), []);
near(F.relative(start.u, start.u).speed, 0);
near(F.relative([0.75, 0, 0], [-0.75, 0, 0]).speed, 1.2 / 1.36);
near(F.relative([0.75, 0, 0], [0, 0.75, 0]).gamma, 1.25 ** 2);
const threshold = { ...start, mass: F.dry * Math.exp(opening.rapidity) };
const barely = F.advance(threshold, F.zero, 20, true);
near(barely.mass, F.dry);
near(norm(barely.u), 0);
const low = { ...threshold, mass: threshold.mass * 0.9 };
const depleted = F.advance(low, F.zero, 20, true);
near(depleted.mass, F.dry);
near(Math.asinh(norm(depleted.u)), -Math.log(0.9));
assert.equal(F.plan(low, beacon).length, 0);
for (const speed of [0.1, 0.5, 0.99, 0.99999]) {
  const s = state([speed / Math.sqrt(1 - speed ** 2), 0, 0]);
  const approach = F.observe(s, [100, 0, 0], [0.45, 0, 0]);
  near(approach.doppler, Math.sqrt((1 + speed) / (1 - speed)));
  near(approach.acceleration, 0.45);
  near(approach.rapidity, Math.atanh(speed));
  near(F.observe(s, [-100, 0, 0]).doppler, 1 / approach.doppler);
  near(F.observe(s, [0, 100, 0], [0, 0.45, 0]).acceleration, 0.45);
  const stopped = F.advance(s, F.zero, 1e3, true);
  if (approach.stopFuel <= 1) {
    near(stopped.p[0], approach.stopping);
    near(stopped.mass, Math.exp(-approach.rapidity));
    assert.deepEqual(stopped.u, F.zero);
  } else {
    assert.equal(approach.stopping, Infinity);
    assert.ok(stopped.u[0] > 0);
    near(stopped.mass, F.dry);
  }
}
let seed = 36;
const random = () =>
  ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
const vector = (k) => Array.from({ length: 3 }, () => k * random());
for (let i = 0; i < 1000; i++) {
  const s = state(vector(i % 3 === 0 ? 12 : 1));
  const target = vector(i % 4 === 0 ? 0.4 : 160);
  const legs = F.plan(s, target);
  const last = legs.at(-1).end;
  assert.ok(norm(F.plus(last.p, target, -1)) <= 0.050001);
  assert.deepEqual(last.u, F.zero);
  assert.ok(last.tau > 0 && last.tau <= last.t);
  for (const l of legs) {
    assert.ok(l.start.t < l.end.t);
    assert.ok(norm(l.f) <= F.drive + 1e-10);
    assert.ok(l.end.mass >= F.dry && l.end.mass <= (l.start.mass ?? 1));
    near(
      l.end.mass,
      (l.start.mass ?? 1) - norm(l.f) * (l.end.tau - l.start.tau),
    );
    const mid = F.sample(legs, (l.end.t + l.start.t) / 2);
    const x = F.advance(mid, l.f, l.end.t - mid.t, l.kind === "Brake");
    near(norm(F.plus(x.p, l.end.p, -1)), 0, 1e-6);
    near(x.tau, l.end.tau, 1e-6);
    near(x.mass, l.end.mass);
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
