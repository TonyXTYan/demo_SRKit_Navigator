// Station coordinates in light-seconds, seconds, c = 1. u = gamma * velocity.
// Beacons are fixed in this frame. This model is deliberately separate from GR.
function configureFlight(settings) {
  "use strict";
  // Each opposing pair has independent hardware. Guided burns must
  // remain feasible for every attitude along a precomputed trajectory.
  const rate = (name) => ((settings?.[name] ?? 90) * Math.PI) / 180;
  const power = (name) =>
    (settings?.[name] ?? 100) * 0.0045 * ((settings?.throttle ?? 100) / 100);
  const rates = [rate("yaw"), rate("pitch"), rate("roll")];
  const positive = [power("right"), power("up"), power("forward")];
  const negative = [power("left"), power("down"), power("reverse")];
  const capacity = (i, k) => (k < 0 ? negative[i] : positive[i]);
  const drive = Math.min(...positive, ...negative),
    brake = drive,
    wetTonnes = 50,
    dry = 1 / wetTonnes,
    cruise = 3,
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
  // One unit of thrust is the wet mass (50 t) times c per second.
  const teranewtons = (force) => (force * wetTonnes * 1000 * 299792458) / 1e12;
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
  function slew(axes, { aim, turnX = 0, turnY = 0, roll = 0 }, seconds) {
    if (seconds <= 0) return { axes, rotation: zero };
    // Held keys command a constant angular velocity in the hull frame.
    // Use a single rotation so a combined turn is independent of frame rate.
    if (turnX || turnY) {
      const rotation = unit([turnX, turnY, roll]);
      const [x, y, z] = rotation.map((v, i) => v * rates[i]);
      const [r, u, f] = axes;
      const axis = unit(plus(plus(scale(r, y), u, -x), f, z));
      const angle = Math.hypot(x, y, z) * seconds;
      const rotateAxis = (v) =>
        plus(
          plus(scale(v, Math.cos(angle)), cross(axis, v), Math.sin(angle)),
          axis,
          dot(axis, v) * (1 - Math.cos(angle)),
        );
      const nose = unit(rotateAxis(f));
      const up = unit(cross(rotateAxis(r), nose));
      return { axes: [cross(nose, up), up, nose], rotation };
    }
    // Normalize in units of actuator capacity. This preserves the pointer
    // bearing even with different pitch and yaw limits.
    const [x, y] = offset(axes, aim);
    const travel = Math.hypot(x / rates[0], y / rates[1]);
    const swing = Math.min(travel, seconds / Math.hypot(1, roll));
    const twist =
      roll *
      rates[2] *
      Math.sqrt(Math.max(0, seconds * seconds - swing * swing));
    const k = swing / (travel || 1);
    const step = [x * k, y * k, twist];
    return {
      axes: rotate(axes, ...step),
      rotation: step.map((a, i) => a / (rates[i] * seconds)),
    };
  }
  function driveForce(axes, keys) {
    return unit(keys).reduce(
      (f, k, i) => plus(f, axes[i], k * capacity(i, k)),
      zero,
    );
  }
  // Sample a turning burn at the midpoint of each short interval. The
  // actual turn uses the elapsed proper time from the integrated burn.
  function pilot(state, axes, command, keys, dt) {
    const count = Math.max(1, Math.ceil(dt * 120));
    const h = dt / count;
    let rotation = zero;
    for (let i = 0; i < count; i++) {
      const mid = slew(axes, command, h / (2 * gamma(state.u)));
      const next = advance(state, driveForce(mid.axes, keys), h);
      ({ axes, rotation } = slew(axes, command, next.tau - state.tau));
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
      for (const peak of [
        Math.max(q, cruise),
        Math.max(q, 1.5),
        Math.max(q, 0.6),
        q,
      ]) {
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
