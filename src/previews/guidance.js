// Station coordinates in light-seconds, seconds, c = 1. u = gamma * velocity.
// Beacons are fixed in this frame. This model is deliberately separate from GR.
function configureFlight(settings) {
  "use strict";
  // Each opposing pair has independent hardware. Guided burns must
  // remain feasible for every attitude along a precomputed trajectory.
  const rate = (name) => ((settings?.[name] ?? 90) * Math.PI) / 180;
  const power = (name) => (settings?.[name] ?? 100) * 0.0045;
  const rates = [rate("yaw"), rate("pitch"), rate("roll")];
  const positive = [power("right"), power("up"), power("forward")];
  const negative = [power("left"), power("down"), power("reverse")];
  const capacity = (i, k) => (k < 0 ? negative[i] : positive[i]);
  const drive = Math.min(...positive, ...negative),
    brake = 2 * drive,
    cruise = 3,
    zero = [0, 0, 0];
  const norm = (a) => Math.hypot(...a);
  const unit = (a) => scale(a, 1 / (norm(a) || 1));
  const scale = (a, k) => a.map((x) => x * k);
  const plus = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const gamma = (u) => Math.hypot(1, ...u);
  const velocity = (u) => scale(u, 1 / gamma(u));
  const stop = (u) => dot(u, u) / (brake * (gamma(u) + 1));

  // Exact integral under constant station force per unit rest mass. Only the
  // parallel momentum changes. Rationalize the energy difference for short dt.
  function integrate({ p, u, t, tau }, f, dt) {
    const a = norm(f);
    if (!a)
      return {
        p: plus(p, velocity(u), dt),
        u,
        t: t + dt,
        tau: tau + dt / gamma(u),
      };
    const n = scale(f, 1 / a),
      start = dot(u, n),
      end = start + a * dt;
    const transverse = plus(u, n, -start),
      next = plus(u, f, dt);
    const mass = gamma(transverse);
    const elapsed = (Math.asinh(end / mass) - Math.asinh(start / mass)) / a;
    const distance = ((start + end) * dt) / (gamma(u) + gamma(next));
    return {
      p: plus(plus(p, transverse, elapsed), n, distance),
      u: next,
      t: t + dt,
      tau: tau + elapsed,
    };
  }
  function advance(state, force, dt, braking = false) {
    if (!braking) return integrate(state, force, dt);
    const duration = norm(state.u) / brake;
    const next = integrate(
      state,
      scale(unit(state.u), -brake),
      Math.min(duration, dt),
    );
    if (dt < duration) return next;
    next.u = zero;
    return integrate(next, zero, dt - duration);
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
    return { state, axes, rotation, force: driveForce(axes, keys) };
  }

  function observe({ u, p, t }, target, force = zero) {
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
    const stopping = stop(u),
      margin = along - stopping;
    // Received beacon time is t - range. Differentiate wrt pilot proper time.
    const doppler = gamma(u) + dot(u, n);
    const lateral = plus(force, forward, -dot(force, forward));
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
      stopPoint: plus(p, forward, stopping),
      brakeTime: speed && along > 0 && miss <= 0.05 ? margin / speed : null,
      doppler,
      observed: t - range,
      rapidity: Math.asinh(norm(u)),
      acceleration: Math.hypot(norm(force), norm(u) * norm(lateral)),
    };
  }

  // Find a constant-force course correction. At cutoff the velocity must
  // point from the *future* ship position to the beacon, allowing for drift
  // during the burn. Reject any course with too little remaining braking room.
  function intercept(start, target, q) {
    let n = unit(plus(target, start.p, -1));
    for (let i = 0; i < 24; i++) {
      const delta = plus(scale(n, q), start.u, -1);
      const dt = norm(delta) / drive,
        f = scale(unit(delta), drive);
      const end = integrate(start, f, dt);
      const remaining = plus(target, end.p, -1);
      const along = dot(remaining, n);
      if (along < stop(end.u) - 1e-8) return null;
      if (norm(plus(remaining, n, -along)) < 1e-7)
        return {
          f,
          dt,
          coast: Math.max(0, along - stop(end.u)) / norm(velocity(end.u)),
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
      const end = advance(s, f, dt, kind === "Brake");
      legs.push({ kind, f, start: s, end });
      s = end;
    }
    const halt = () =>
      leg("Brake", scale(unit(s.u), -brake), norm(s.u) / brake);
    const obs = observe(s, target);
    if (obs.range <= 0.05 && !obs.speed) return legs;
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
    const energy = Math.min(gamma([cruise]) - 1, r / (1 / drive + 1 / brake));
    const peak = Math.sqrt(energy * (2 + energy));
    leg("Burn", scale(unit(d), drive), peak / drive);
    leg(
      "Coast",
      zero,
      (Math.max(0, r - energy * (1 / drive + 1 / brake)) * (1 + energy)) / peak,
    );
    halt();
    return legs;
  }
  // Evaluate from each leg's initial state, independent of render frequency.
  function sample(legs, t) {
    const leg = legs.find((l) => l.end.t > t);
    if (!leg) {
      const last = legs.at(-1).end;
      return integrate(last, zero, t - last.t);
    }
    return integrate(leg.start, leg.f, t - leg.start.t);
  }
  return {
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
