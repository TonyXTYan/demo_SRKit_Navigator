"use strict";
// Station coordinates in light-seconds, seconds, c = 1. u = gamma * velocity.
// Beacons are fixed in this frame. This model is deliberately separate from GR.
// Illustrative fleet. standardTN is the 100% directional thrust rating.
// ramp is the proper time from rest to full wheel momentum at peak torque.
const flightHulls = {
  pioneer: {
    systems: {
      kWh: 0.1,
      generatorKW: 9,
      baseKW: 2,
      gasKg: 4,
      dumps: 10,
      unload: 0.36,
    },
    dryTonnes: 1,
    tankTonnes: 499,
    standardTN: 33.75,
    ramp: 0.12,
    limits: {
      pitch: 90,
      yaw: 90,
      roll: 120,
      forward: 150,
      reverse: 100,
      left: 125,
      right: 125,
      up: 100,
      down: 100,
    },
  },
  argosy: {
    systems: {
      kWh: 0.36,
      generatorKW: 24,
      baseKW: 6,
      gasKg: 18,
      dumps: 12,
      unload: 0.22,
    },
    dryTonnes: 6,
    tankTonnes: 3594,
    standardTN: 130,
    ramp: 0.36,
    limits: {
      pitch: 30,
      yaw: 30,
      roll: 60,
      forward: 125,
      reverse: 75,
      left: 50,
      right: 50,
      up: 50,
      down: 50,
    },
  },
  halo: {
    systems: {
      kWh: 0.28,
      generatorKW: 18,
      baseKW: 3,
      gasKg: 8,
      dumps: 16,
      unload: 0.3,
    },
    dryTonnes: 1,
    tankTonnes: 1999,
    standardTN: 96,
    ramp: 0.2,
    limits: {
      pitch: 60,
      yaw: 60,
      roll: 30,
      forward: 100,
      reverse: 100,
      left: 75,
      right: 75,
      up: 75,
      down: 75,
    },
  },
  vector: {
    systems: {
      kWh: 0.07,
      generatorKW: 8,
      baseKW: 2,
      gasKg: 2,
      dumps: 8,
      unload: 0.48,
    },
    dryTonnes: 1,
    tankTonnes: 239,
    standardTN: 26,
    ramp: 0.08,
    limits: {
      pitch: 120,
      yaw: 60,
      roll: 180,
      forward: 150,
      reverse: 75,
      left: 75,
      right: 75,
      up: 125,
      down: 100,
    },
  },
};

function configureFlight(settings = {}) {
  // Each opposing pair has independent hardware. Guided burns must
  // remain feasible for every attitude along a precomputed trajectory.
  const hull = flightHulls[settings.hull ?? "pioneer"];
  const { dryTonnes, tankTonnes, standardTN, ramp } = hull;
  const wetTonnes = dryTonnes + tankTonnes,
    dry = dryTonnes / wetTonnes;
  const teranewtons = (force) => (force * wetTonnes * 1000 * 299792458) / 1e12;
  const limit = (name) => settings[name] ?? hull.limits[name];
  const rate = (name) => (limit(name) * Math.PI) / 180;
  const power = (name) =>
    (standardTN / teranewtons(1)) *
    (limit(name) / 100) *
    ((settings.throttle ?? 100) / 100);
  const rates = [rate("yaw"), rate("pitch"), rate("roll")];
  const positive = [power("right"), power("up"), power("forward")];
  const negative = [power("left"), power("down"), power("reverse")];
  const capacity = (i, k) => (k < 0 ? negative[i] : positive[i]);
  const drive = Math.min(...positive, ...negative),
    brake = drive,
    cruise = settings.cruise ?? 3,
    zero = [0, 0, 0];
  const norm = (a) => Math.hypot(...a);
  const unit = (a) => scale(a, 1 / (norm(a) || 1));
  const scale = (a, k) => a.map((x) => x * k);
  const plus = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const gamma = (u) => Math.hypot(1, ...u);
  const velocity = (u) => scale(u, 1 / gamma(u));
  const massOf = (s) => s.mass ?? 1;
  const reserve = (s) => Math.log(massOf(s) / dry);
  const fuel = (s) => (massOf(s) - dry) / (1 - dry);
  // Hull swaps are a preview operation. Preserve tank fraction exactly at
  // empty and full, even when the new ship has a different dry mass ratio.
  const massAt = (fraction) =>
    fraction >= 1 ? 1 : dry + (1 - dry) * Math.max(0, fraction);
  // Spatial part of the four-velocity boosted to the reference rest frame.
  function relative(u, reference = zero) {
    const q = norm(
      plus(u, reference, dot(u, reference) / (gamma(reference) + 1) - gamma(u)),
    );
    const g = Math.hypot(1, q);
    return { speed: q / g, gamma: g, rapidity: Math.asinh(q) };
  }
  function coast(s, dt) {
    return {
      p: plus(s.p, velocity(s.u), dt),
      u: s.u,
      mass: massOf(s),
      t: s.t + dt,
      tau: s.tau + dt / gamma(s.u),
    };
  }
  // Ideal photon exhaust. T is the magnitude of proper thrust. The commanded
  // direction n is fixed in station u-space. With transverse u constant,
  // gamma = b cosh(eta), u_parallel = b sinh(eta) and T/m = b d(eta)/d(tau).
  // z = log(m0/m) = b Delta eta. Integrate gamma +/- u_parallel against
  // d(tau) = m0 exp(-z) dz/T. The collinear limit includes a zero exponent.
  function burn(s, f) {
    const T = norm(f),
      n = unit(f),
      m = massOf(s),
      g = gamma(s.u);
    const u0 = dot(s.u, n),
      transverse = plus(s.u, n, -u0),
      b = gamma(transverse);
    const limit = reserve(s),
      factor = m / (2 * T);
    const integral = (k, z) => (k === 0 ? z : -Math.expm1(-k * z) / k);
    const pos = (z) => factor * (g + u0) * integral(1 - 1 / b, z);
    const neg = (z) => factor * (g - u0) * integral(1 + 1 / b, z);
    const time = (z) => pos(z) + neg(z);
    const cost = (du) => b * (Math.asinh((u0 + du) / b) - Math.asinh(u0 / b));
    function at(z) {
      const tau = (-m * Math.expm1(-z)) / T;
      const du =
        0.5 * ((g + u0) * Math.expm1(z / b) - (g - u0) * Math.expm1(-z / b));
      return {
        u: plus(s.u, n, du),
        p: plus(plus(s.p, transverse, tau), n, pos(z) - neg(z)),
        t: s.t + time(z),
        tau: s.tau + tau,
        mass: z >= limit ? dry : m * Math.exp(-z),
      };
    }
    // dt/dz is positive and non-increasing. Newton steps from zero cannot
    // overshoot the solution, even with a nearly exhausted tank.
    function during(dt, end = limit) {
      end = Math.min(end, limit);
      if (dt >= time(end)) return at(end);
      let z = 0;
      for (let i = 0; i < 24; i++) {
        const remaining = dt - time(z);
        if (remaining <= 1e-14) break;
        const slope =
          factor *
          ((g + u0) * Math.exp((1 / b - 1) * z) +
            (g - u0) * Math.exp((-1 / b - 1) * z));
        z = Math.min(end, z + remaining / slope);
      }
      return at(z);
    }
    return { cost, at, during };
  }
  function stoppingState(s) {
    const z = Math.asinh(norm(s.u));
    if (!z) return s;
    if (z > reserve(s) + 1e-11) return null;
    const end = burn(s, scale(unit(s.u), -brake)).at(Math.min(z, reserve(s)));
    end.u = zero;
    return end;
  }
  function advance(s, force, dt, braking = false) {
    const q = norm(s.u);
    const f = braking ? scale(unit(s.u), -brake) : force;
    if (!dt || !norm(f) || !fuel(s)) return coast(s, dt);
    const end = burn(s, f).during(dt, braking ? Math.asinh(q) : undefined);
    if (braking && norm(end.u) < 1e-11) end.u = zero;
    return coast(end, s.t + dt - end.t);
  }

  const direction = (yaw, pitch) => [
    Math.sin(yaw) * Math.cos(pitch),
    Math.cos(yaw) * Math.cos(pitch),
    Math.sin(pitch),
  ];
  const basis = (a, b) => [
    direction(a + Math.PI / 2, 0),
    direction(a, b + Math.PI / 2),
    direction(a, b),
  ];
  // Frames are [right, up, forward] in station coordinates. Keep all three
  // axes, including bank, through vertical flight and inverted maneuvers.
  const cross = ([a, b, c], [x, y, z]) => [
    b * z - c * y,
    c * x - a * z,
    a * y - b * x,
  ];
  function offset([r, u, f], target) {
    const x = dot(r, target),
      y = dot(u, target),
      z = dot(f, target);
    const d = Math.hypot(x, y);
    if (d < 1e-12) return [z < 0 ? Math.PI : 0, 0];
    const k = Math.atan2(d, z) / d;
    return [x * k, y * k];
  }
  // Swing along a great circle in the local tangent plane, then twist
  // around the new nose. Re-orthogonalize to suppress accumulated drift.
  function rotate(axes, yaw, pitch, roll = 0) {
    const a = Math.hypot(yaw, pitch);
    if (!a && !roll) return axes;
    const [r, u, f] = axes;
    const x = yaw / (a || 1),
      y = pitch / (a || 1);
    const tangent = plus(scale(r, x), u, y);
    const nose = unit(plus(scale(f, Math.cos(a)), tangent, Math.sin(a)));
    const delta = plus(scale(tangent, Math.cos(a) - 1), f, -Math.sin(a));
    const right = plus(r, delta, x);
    const banked = plus(
      scale(right, Math.cos(roll)),
      plus(u, delta, y),
      Math.sin(roll),
    );
    const up = unit(cross(banked, nose));
    return [cross(nose, up), up, nose];
  }
  // The auxiliary bus and cold-gas tank are independent of the photon
  // drive. Gas is included in the fixed service mass. All rates use ship time.
  const bus = hull.systems;
  function newSystems() {
    return {
      charge: 0.75,
      gas: 1,
      bias: zero,
      jet: zero,
      offline: false,
      generator: "auto",
      online: true,
      autoDump: true,
      queued: false,
      automatic: false,
      drawKW: bus.baseKW,
      netKW: bus.generatorKW - bus.baseKW,
    };
  }

  // Axes are yaw, pitch, roll in normalized momentum units. The rotor
  // momentum is H_total - H_body. A reversible turn alone changes only
  // H_body. A small offset of the drive from the mass center adds external
  // angular impulse. Model it in body axes, neglecting gyroscopic coupling.
  function disturbance(axes, force, spent) {
    if (!spent) return zero;
    const n = unit(force);
    const [x, y, z] = axes.map((axis) => dot(axis, n));
    // Fixed offset (-0.8, +0.6, 0) in right/up/forward coordinates.
    return scale([0.8 * z, -0.6 * z, -0.8 * y - 0.6 * x], 1.5 * spent);
  }
  const bounded = (v) => (norm(v) > 1 ? unit(v) : v);
  function regulate(sys) {
    if (sys.generator === "auto") {
      if (sys.charge <= 0.65) sys.online = true;
      if (sys.charge >= 0.95) sys.online = false;
    } else sys.online = sys.generator === "on";
  }
  // Refresh instantaneous readings during a paused settings change.
  function refreshPower(sys, rotation) {
    regulate(sys);
    electricity(sys, rotation, 0, 0);
  }
  function auxiliaries(sys, rotation, impulse, h, busy) {
    regulate(sys);
    if (sys.offline && sys.charge >= 0.05) sys.offline = false;
    const before = sys.bias;
    sys.jet = zero;
    if (!sys.offline) {
      // Trim the drive to prevent a residual beyond bank capacity.
      const b = bounded(plus(before, impulse));
      sys.bias = plus(rotation, bounded(plus(b, rotation, -1)));
      const load = norm(sys.bias);
      if (sys.autoDump && !sys.queued && load >= 0.8 && sys.gas > 0) {
        sys.queued = true;
        sys.automatic = true;
      }
      // Matched opposing jets keep the orbit and the planned stop intact.
      // Wait for a settled coast so unloading cannot fight a commanded turn.
      if (sys.queued && !busy && norm(rotation) < 0.001 && load > 1e-9) {
        const delta = Math.min(load, bus.unload * h, sys.gas * bus.dumps);
        sys.jet = scale(unit(sys.bias), -delta / (bus.unload * h));
        sys.bias = delta >= load ? zero : scale(sys.bias, 1 - delta / load);
        sys.gas = Math.max(0, sys.gas - delta / bus.dumps);
      }
      if (sys.gas < 1e-12) sys.gas = 0;
      if (norm(sys.bias) < 1e-9 || !sys.gas) sys.queued = false;
    }
    return norm(plus(sys.bias, before, -1));
  }
  function electricity(sys, rotation, effort, h) {
    const rotor = norm(plus(sys.bias, rotation, -1));
    // Housekeeping, wheel bearing losses, motor torque and RCS valves.
    const draw = sys.offline
      ? 0
      : bus.baseKW * (1 + 2 * rotor ** 2 + 6 * effort + norm(sys.jet));
    const capacity = bus.kWh * 3600;
    const available = sys.online ? bus.generatorKW : 0;
    if (!h) {
      sys.drawKW = draw;
      sys.netKW = Math.min(sys.charge >= 1 ? 0 : Infinity, available - draw);
      return;
    }
    const energy = sys.charge * capacity;
    const stored = Math.min(
      capacity,
      Math.max(0, energy + (available - draw) * h),
    );
    sys.netKW = (stored - energy) / h;
    sys.drawKW = Math.min(draw, available + energy / h);
    sys.charge = stored / capacity;
    if (!stored) sys.offline = true;
  }
  // Intersect the commanded direction with the remaining momentum sphere.
  // Keep its bearing. An opposite turn may still be possible at saturation.
  function limitGoal(goal, bias) {
    if (norm(plus(bias, goal, -1)) <= 1) return goal;
    const n = unit(goal),
      projection = dot(n, bias);
    const remaining = Math.max(0, 1 - dot(bias, bias));
    return scale(n, projection + Math.sqrt(projection ** 2 + remaining));
  }
  function spin(axes, rotation, seconds) {
    if (!norm(rotation) || !seconds) return axes;
    const [x, y, z] = rotation.map((v, i) => v * rates[i]);
    const [r, u, f] = axes;
    const axis = unit(plus(plus(scale(r, y), u, -x), f, -z));
    const angle = Math.hypot(x, y, z) * seconds;
    const rotateAxis = (v) =>
      plus(
        plus(scale(v, Math.cos(angle)), cross(axis, v), Math.sin(angle)),
        axis,
        dot(axis, v) * (1 - Math.cos(angle)),
      );
    const nose = unit(rotateAxis(f));
    const up = unit(cross(rotateAxis(r), nose));
    return [cross(nose, up), up, nose];
  }
  function stoppingNose(axes, rotation) {
    return spin(axes, rotation, (ramp * norm(rotation)) / 2)[2];
  }
  function slew(
    axes,
    { aim, turnX = 0, turnY = 0, roll = 0 },
    seconds,
    rotation = zero,
    sys,
    force = zero,
    spent = 0,
  ) {
    if (seconds <= 0) return { axes, rotation };
    const keyTurn = turnX || turnY;
    const held = keyTurn ? unit([turnX, turnY, roll]) : null;
    // Use proper-time substeps even on coasts, where the renderer may step
    // by a third of a second. Integrate ramp and constant-rate parts separately.
    const count = Math.ceil(seconds * 240),
      h = seconds / count;
    const busy = spent > 0 || keyTurn || roll;
    const portion = spent / count;
    for (let i = 0; i < count; i++) {
      const trim = sys
        ? auxiliaries(sys, rotation, disturbance(axes, force, portion), h, busy)
        : 0;
      if (sys?.offline) {
        axes = spin(axes, rotation, h);
        electricity(sys, rotation, 0, h);
        continue;
      }
      let goal = held;
      if (!keyTurn) {
        const [yaw, pitch] = offset(axes, aim);
        const x = yaw / rates[0],
          y = pitch / rates[1];
        const travel = Math.hypot(x, y);
        if (!sys && travel < 1e-10 && !roll && !norm(rotation)) break;
        // Reserve the next step plus the distance needed to spin back down.
        // v*h + ramp*v^2/2 = travel in normalized axis units.
        const swing = Math.min(
          1 / Math.hypot(1, roll),
          (Math.sqrt(h * h + 2 * ramp * travel) - h) / ramp,
        );
        const k = travel < 1e-10 ? 0 : swing / travel;
        goal = [x * k, y * k, roll * Math.sqrt(Math.max(0, 1 - swing * swing))];
      }
      if (sys) goal = limitGoal(goal, sys.bias);
      const change = plus(goal, rotation, -1);
      const torque = Math.max(0, 1 / ramp - trim / h);
      const duration = torque ? norm(change) / torque : Infinity;
      const next = duration <= h ? goal : plus(rotation, change, h / duration);
      const rampTime = Math.min(duration, h);
      if (rampTime)
        axes = spin(axes, scale(plus(rotation, next), 0.5), rampTime);
      if (h > rampTime) axes = spin(axes, next, h - rampTime);
      if (sys)
        electricity(
          sys,
          next,
          ((trim + norm(plus(next, rotation, -1))) * ramp) / h,
          h,
        );
      rotation = next;
    }
    return { axes, rotation };
  }
  function driveForce(axes, keys) {
    return unit(keys).reduce(
      (f, k, i) => plus(f, axes[i], k * capacity(i, k)),
      zero,
    );
  }
  // Sample a turning burn at the midpoint of each short interval. The
  // actual turn uses the elapsed proper time from the integrated burn.
  function pilot(state, axes, command, keys, dt, rotation = zero, sys) {
    const count = Math.max(1, Math.ceil(dt * 120));
    const h = dt / count;

    for (let i = 0; i < count; i++) {
      // The midpoint predictor must never spend energy or gas twice.
      const mid = slew(
        axes,
        command,
        h / (2 * gamma(state.u)),
        rotation,
        sys && { ...sys, queued: false, autoDump: false },
      );
      const force = driveForce(mid.axes, keys);
      const next = advance(state, force, h);
      const spent = massOf(state) - next.mass;
      ({ axes, rotation } = slew(
        axes,
        command,
        next.tau - state.tau,
        rotation,
        sys,
        force,
        spent,
      ));
      state = next;
    }
    return {
      state,
      axes,
      rotation,
      force: fuel(state) ? driveForce(axes, keys) : zero,
    };
  }

  function observe(state, target, force = zero) {
    const { u, p, t } = state;
    const d = plus(target, p, -1),
      range = norm(d),
      n = unit(d);
    const v = velocity(u),
      speed = norm(v),
      forward = unit(u);
    const along = dot(d, forward),
      closing = dot(v, n);
    const nearest = plus(p, forward, Math.max(0, along));
    const miss = norm(plus(target, nearest, -1));
    const stopped = stoppingState(state);
    const stopping = stopped ? norm(plus(stopped.p, p, -1)) : Infinity,
      margin = along - stopping;
    // Received beacon time is t - range. Differentiate wrt pilot proper time.
    const doppler = gamma(u) + dot(u, n);

    return {
      v,
      speed,
      range,
      closing,
      miss,
      nearest,
      stopping,
      margin,
      closestTime: speed ? Math.max(0, along) / speed : null,
      stopPoint: stopped?.p,
      arrived: range <= 0.05 && !speed,
      fuel: fuel(state),
      fuelTonnes: wetTonnes * (massOf(state) - dry),
      stopFuel: (dry * (gamma(u) + norm(u) - 1)) / (1 - dry),
      thrust: fuel(state) ? norm(force) : 0,
      brakeTime:
        stopped && speed && along > 0 && miss <= 0.05 ? margin / speed : null,
      doppler,
      observed: t - range,
      rapidity: Math.asinh(norm(u)),
      acceleration: fuel(state) ? norm(force) / massOf(state) : 0,
    };
  }

  // Find a constant-force course correction. At cutoff the velocity must
  // point from the *future* ship position to the beacon, allowing for drift
  // during the burn. Reject any course with too little remaining braking room.
  function intercept(start, target, q) {
    let n = unit(plus(target, start.p, -1));
    for (let i = 0; i < 24; i++) {
      const delta = plus(scale(n, q), start.u, -1);
      const f = scale(unit(delta), drive);
      const engine = norm(delta) ? burn(start, f) : null;
      const z = engine ? engine.cost(norm(delta)) : 0;
      if (z + Math.asinh(q) > reserve(start) + 1e-11) return null;
      const end = engine ? engine.at(z) : start;
      const dt = end.t - start.t;
      const stop = stoppingState(end);
      if (!stop) return null;
      const distance = norm(plus(stop.p, end.p, -1));
      const remaining = plus(target, end.p, -1);
      const along = dot(remaining, n);
      if (along < distance - 1e-8) return null;
      if (norm(plus(remaining, n, -along)) < 1e-7)
        return {
          f,
          dt,
          coast: Math.max(0, along - distance) / norm(velocity(end.u)),
        };
      // A weighted update prevents oscillation when the burn covers much
      // of the trip. If the iteration stalls the planner tries a slower pass.
      n = unit(plus(n, unit(remaining)));
    }
    return null;
  }
  function plan(state, target) {
    const legs = [];
    let s = state;
    function leg(kind, f, dt) {
      if (dt < 1e-10) return;
      const end = advance(s, f, dt);
      legs.push({ kind, f, start: s, end });
      s = end;
    }
    const halt = () => {
      const end = stoppingState(s);
      if (!end || !norm(s.u)) return;
      legs.push({ kind: "Brake", f: scale(unit(s.u), -brake), start: s, end });
      s = end;
    };
    const obs = observe(s, target);
    if (obs.arrived || !obs.stopPoint || !fuel(s)) return legs;
    const q = norm(s.u);
    // Keep an aligned coast stable under finite control steps. Never ask
    // the pilot to correct a millisecond-scale miss inside capture tolerance.
    if (obs.brakeTime !== null && (obs.brakeTime <= 12 || q >= cruise - 1e-6)) {
      if (obs.brakeTime > 0) leg("Coast", zero, obs.brakeTime);

      halt();
      if (norm(plus(target, s.p, -1)) <= 0.05) return legs;
    } else if (q > 0) {
      for (const peak of new Set([
        cruise,
        Math.min(cruise, 1.5),
        Math.min(cruise, 0.6),
        Math.min(cruise, q),
      ])) {
        const solution = intercept(s, target, peak);
        if (!solution) continue;
        leg("Burn", solution.f, solution.dt);
        leg("Coast", zero, solution.coast);
        halt();
        return legs;
      }
      halt();
    }
    // Close, receding or over-speed approach. Stop, then fly a straight
    // accelerate/coast/brake profile. This also handles launches from rest.
    const d = plus(target, s.p, -1),
      r = norm(d);
    if (r <= 0.05) return legs;
    // From rest a symmetric pair of burns consumes twice the peak
    // rapidity. Leave room for rounding and coast if fuel limits the peak.
    const limit = Math.min(Math.asinh(cruise), reserve(s) / 2 - 1e-10);
    if (limit < 1e-8) return [];
    const f = scale(unit(d), drive);
    const engine = burn(s, f);
    const distance = (z) => {
      const end = engine.at(z);
      return norm(plus(stoppingState(end).p, s.p, -1));
    };
    let lo = 0,
      hi = limit;
    if (distance(hi) > r) {
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (distance(mid) > r) hi = mid;
        else lo = mid;
      }
    }
    const coastLength = Math.max(0, r - distance(hi));
    leg("Burn", f, engine.at(hi).t - s.t);
    leg("Coast", zero, coastLength / Math.tanh(hi));
    halt();
    return legs;
  }
  // Evaluate from each leg's initial state, independent of render frequency.
  function sample(legs, t) {
    const leg = legs.find((l) => l.end.t > t);
    if (!leg) {
      const last = legs.at(-1).end;
      return coast(last, t - last.t);
    }
    return advance(leg.start, leg.f, t - leg.start.t);
  }
  return {
    relative,
    newSystems,
    refreshPower,
    hulls: flightHulls,
    hull,
    stoppingNose,
    massAt,
    dry,
    wetTonnes,
    fuel,
    teranewtons,
    direction,
    basis,
    rotate,
    offset,
    slew,
    configure: configureFlight,
    capacity,
    pilot,
    drive,
    brake,
    zero,
    unit,
    dot,
    plus,
    gamma,
    observe,
    advance,
    plan,
    sample,
  };
}
const VectorFlight = configureFlight();
if (typeof module !== "undefined") module.exports = VectorFlight;
