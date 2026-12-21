(() => {
  "use strict";
  const TAU = 2 * Math.PI,
    rad = TAU / 360;
  const clamp = (v, a, b) => Math.min(b, Math.max(v, a));
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const { direction, basis } = VectorFlight;
  const azimuth = ([x, y]) => Math.atan2(x, y);
  const elevation = ([x, y, z]) => Math.atan2(z, Math.hypot(x, y));
  const length = (v) => Math.hypot(...v);
  const scale = (v, s) => v.map((x) => x * s);
  const diff = (v, p) => v.map((x, i) => x - p[i]);
  const bearing = (yaw) =>
    String(((Math.round(yaw / rad) % 360) + 360) % 360).padStart(3, "0") + "°";
  const beacons = [
    { name: "Kestrel", pos: [-36, 152, 12] },
    { name: "Aster", pos: [94, 84, 25] },
    { name: "Meridian", pos: [-100, -52, -16] },
  ];
  let aim,
    beaconAim,
    yaw,
    pitch,
    position,
    momentum,
    station,
    proper,
    paused,
    rate,
    selected,
    axes,
    trail;
  let width, height, unit, dpr, drag;
  const sky = document.querySelector("#sky"),
    glass = document.querySelector("#glass"),
    g = glass.getContext("2d");
  const hud = SRKitCockpit.mount(document.querySelector("#flight"), {
    styles: document.querySelector("#theme").textContent,
    metrics: [
      ["speed", "Velocity", "c"],
      ["ship", "Ship time", "s"],
      ["station", "Station", "s"],
    ],
    onAction: action,
  });
  const el = (id) => hud.root.getElementById(id),
    deck = hud.root.querySelector(".deck");
  const controls = new Set(),
    guide = el("guide");
  const F = VectorFlight;
  const state = () => ({ p: position, u: momentum, t: station, tau: proper });
  const target = () => beacons[selected].pos;
  let auto = null,
    route = [],
    obs,
    desired,
    eye,
    viewYaw,
    viewPitch,
    renderCraft;
  let camera = "cockpit",
    orbitYaw,
    orbitPitch,
    cinematic = false;
  const craft = document.getElementById("craft"),
    options = el("options");
  const layouts = {
    Flight: ["relativity"],
    Science: [],
    Minimal: [
      "targetReadings",
      "relativity",
      "dials",
      "plot",
      "tapes",
      "readings",
      "compass",
      "trajectory",
    ],
  };
  const groups = {
    director: "Flight director",
    targetReadings: "Target telemetry",
    relativity: "Relativity",
    trajectory: "Map predictions",
    tapes: "Heading and tapes",
    markers: "Flight markers",
    dials: "Speed and clock dials",
    compass: "Attitude ball",
    readings: "Elapsed clocks",
    plot: "Minimap",
  };
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("vector.display.1")) || {};
  } catch {}
  const profiles = {};
  for (const [name, off] of Object.entries(layouts)) {
    profiles[name] = {};
    for (const key of Object.keys(groups)) {
      const stored = saved.profiles?.[name]?.[key];
      profiles[name][key] =
        typeof stored === "boolean" ? stored : !off.includes(key);
    }
  }
  el("preset").value = Object.hasOwn(layouts, saved.preset)
    ? saved.preset
    : "Flight";
  const turnRate = el("turnRate");
  if ([30, 60, 90, 120, 180].includes(saved.turnRate))
    turnRate.value = saved.turnRate;
  turnRate.onchange = () => persist();
  const prefs = () => profiles[el("preset").value];
  function persist() {
    try {
      localStorage.setItem(
        "vector.display.1",
        JSON.stringify({
          profiles,
          turnRate: +turnRate.value,
          preset: el("preset").value,
        }),
      );
    } catch {}
  }
  function applyLayout() {
    for (const key of Object.keys(groups)) {
      const enabled = prefs()[key];
      el("show-" + key).checked = enabled;
      deck.classList.toggle("hide-" + key, !enabled);
    }
    persist();
  }
  for (const [key, label] of Object.entries(groups)) {
    const row = document.createElement("div");
    row.className = "option";
    row.innerHTML =
      '<label for="show-' +
      key +
      '">' +
      label +
      '</label><input id="show-' +
      key +
      '" type="checkbox">';
    row.lastChild.onchange = (e) => {
      prefs()[key] = e.target.checked;
      applyLayout();
    };
    el("switches").append(row);
  }
  el("defaults").onclick = () => {
    for (const k of Object.keys(groups))
      prefs()[k] = !layouts[el("preset").value].includes(k);
    applyLayout();
  };
  el("preset").onchange = applyLayout;
  applyLayout();
  let noticeTimer;
  function notify(text) {
    el("notice").textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (el("notice").textContent = ""), 2400);
  }
  function cinema(value) {
    if (value) {
      setMap("mini");
      options.close();
      guide.close();
    }
    cinematic = value;
    deck.hidden = value;
    glass.style.cursor = value ? "none" : "grab";
  }
  function setCamera(mode) {
    if (mode !== "cockpit" && !renderCraft) {
      try {
        renderCraft = buildSpacecraft(craft);
      } catch {
        mode = "cockpit";
        notify("Exterior cameras need WebGL");
      }
    }
    if (mode === "orbit" && camera !== "orbit") {
      orbitYaw = turn(yaw - 0.32);
      orbitPitch = clamp(pitch - 0.2, -1.54, 1.54);
    }
    camera = mode;
    craft.hidden = mode === "cockpit";
    deck.dataset.camera = el("view").value = mode;
    el("camera").querySelector("span").textContent =
      el("view").selectedOptions[0].text;
    drag = null;
  }
  el("view").onchange = (e) => setCamera(e.target.value);
  function zoom(change = 0) {
    const d = el("distance");
    d.value = Number(d.value) + change;
    el("zoomValue").textContent = (Number(d.value) / 10).toFixed(2) + " hulls";
  }
  el("distance").oninput = () => zoom();
  zoom();
  glass.onwheel = (e) => {
    if (camera !== "cockpit") {
      e.preventDefault();
      zoom(Math.sign(e.deltaY) * 1.5);
    }
  };
  glass.ondblclick = () => {
    if (cinematic) cinema(false);
  };
  let tapTime = -Infinity;
  glass.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch" || !cinematic) return;
    if (e.timeStamp - tapTime < 340) cinema(false);
    tapTime = e.timeStamp;
  });
  function orient(v) {
    if (length(v) > 1e-10) aim = [azimuth(v), elevation(v)];
  }
  function cancel(manual = false) {
    if (auto || (manual && el("hold").value !== "free")) {
      aim = [yaw, pitch];
      el("hold").value = "free";
    }
    auto = null;
  }
  el("hold").onchange = () => {
    aim = [yaw, pitch];
    auto = null;
    el("hold").blur();
  };
  function engage() {
    if (auto) {
      cancel();
      return;
    }
    const legs = F.plan(state(), target());
    if (!legs.length) {
      notify("At " + beacons[selected].name);
      return;
    }
    clearInput();
    auto = legs;
    el("hold").value = "director";
  }
  const format = (x) => (x >= 1000 ? x.toFixed(0) : x.toFixed(x < 1 ? 3 : 1));
  const duration = (t) =>
    t > 60
      ? Math.floor(t / 60) + "m " + Math.floor(t % 60) + "s"
      : Math.max(0, t).toFixed(1) + " s";
  function show(id, text) {
    if (el(id).textContent !== text) el(id).textContent = text;
  }
  function displayPlan(armed, braking) {
    const leg = route[0],
      kind = leg?.kind;
    const time = leg ? leg.end.t - station : 0;
    const warning = kind === "Brake" || (kind === "Coast" && time <= 3);
    const arrived = !leg;
    const angle = desired
      ? Math.acos(clamp(F.dot(axes[2], desired), -1, 1)) / rad
      : 0;
    let cue = arrived
      ? "At beacon"
      : kind === "Burn"
        ? "Burn · " + duration(time)
        : kind === "Coast"
          ? (armed ? "Armed · " : "Brake in ") + duration(time)
          : braking
            ? "Braking"
            : "Brake now";
    const instruction = arrived
      ? "At rest"
      : kind === "Burn"
        ? auto
          ? "Auto · thrusting"
          : el("hold").value === "director"
            ? "Director · hold W"
            : angle > 1
              ? "Turn " + angle.toFixed(1) + "° to bars"
              : "Aligned · hold W"
        : kind === "Coast"
          ? auto
            ? "Auto · coasting"
            : armed
              ? "Keep holding B"
              : warning && el("hold").value === "director"
                ? "Hold B for timed stop"
                : "Coast · release thrust"
          : obs.margin < -0.05 && obs.closing > 0
            ? "Overshoot · recover"
            : "Full stop · " + duration(time);
    show("instruction", instruction);
    show("cue", cue);
    el("director").classList.toggle("warn", warning);
    el("auto").setAttribute("aria-pressed", String(!!auto));
    show("auto", auto ? "Auto on" : "Auto");
    show("miss", format(obs.miss) + " ls");
    show("stopping", format(obs.stopping) + " ls");
    show("destination", beacons[selected].name + " · Station");
    show("range", format(obs.range) + " ls");
    show("relativeSpeed", obs.speed.toFixed(3) + " c");
    show(
      "closing",
      (obs.closing > 0 ? "+" : "") + obs.closing.toFixed(3) + " c",
    );
    show("eta", arrived ? "Arrived" : duration(route.at(-1).end.t - station));
    show("doppler", obs.doppler.toFixed(3) + " ×");
    el("doppler").style.color = obs.doppler >= 1 ? "#84cfff" : "#ff937b";
    show("seenClock", obs.observed.toFixed(2) + " s");
    show("rapidity", obs.rapidity.toFixed(3));
    show("accel", obs.acceleration.toFixed(3) + " c/s");
  }

  // The chart stays in station coordinates in all three sizes.
  const compactMap = matchMedia("(max-width: 810px), (max-height: 560px)");
  let mapMode = "mini";
  const markers = [];
  function setMap(mode) {
    mapMode = compactMap.matches && mode === "split" ? "full" : mode;
    deck.dataset.map = mapMode;
    el("mapSize").textContent = mapMode === "split" ? "Full map" : "Split view";
    resize();
  }
  function toggleMap(large = false) {
    const next = large
      ? mapMode === "full"
        ? compactMap.matches
          ? "mini"
          : "split"
        : "full"
      : mapMode === "mini"
        ? "split"
        : "mini";
    setMap(next);
    el(mapMode === "mini" ? "openMap" : "closeMap").focus({
      preventScroll: true,
    });
  }
  el("openMap").onclick = el("closeMap").onclick = () => toggleMap();
  el("mapSize").onclick = () => toggleMap(true);
  el("chart").onclick = (e) => {
    const hit = markers.findIndex(
      ([x, y]) => Math.hypot(x - e.offsetX, y - e.offsetY) < 21,
    );
    if (hit !== -1) select(hit);
  };
  const targets = beacons.map(({ name }, index) => {
    const b = document.createElement("button");
    b.innerHTML = "<i>◇</i>" + name + "<output></output>";
    b.onclick = () => select(index);
    el("route").append(b);
    return b;
  });
  function select(index) {
    cancel();
    selected = index;
    route = F.plan(state(), target());
    el("target").textContent = beacons[index].name;
    targets.forEach((b, i) => b.setAttribute("aria-pressed", i === index));
  }
  const relative = () => diff(beacons[selected].pos, position);
  function resize() {
    if (mapMode === "split" && compactMap.matches) return setMap("full");
    width = mapMode === "split" ? innerWidth / 2 : innerWidth;
    sky.style.width = craft.style.width = glass.style.width = width + "px";
    height = innerHeight;
    dpr = Math.min(devicePixelRatio, 2);
    glass.width = Math.round(width * dpr);
    glass.height = Math.round(height * dpr);
    unit = Math.max(width / 1600, height / 1050);
    sky.style.backgroundSize = 6400 * unit + "px " + 2048 * unit + "px";
  }
  function reset() {
    yaw = pitch = station = proper = 0;
    aim = [0, 0];
    beaconAim = false;
    position = [0, 0, 0];
    momentum = scale(direction(-0.061, -0.032), 0.84);
    paused = false;
    rate = 1;
    trail = [position];
    cancel(true);
    select(0);
    clearInput();
  }
  function action(key) {
    switch (key) {
      case "settings":
        clearInput();
        options.showModal();
        break;
      case "auto":
        engage();
        break;
      case "camera":
        setCamera(
          { cockpit: "chase", chase: "orbit", orbit: "cockpit" }[camera],
        );
        break;
      case "cinema":
        cinema(!cinematic);
        break;
      case "lock": {
        const hold = el("hold");
        cancel();
        aim = [yaw, pitch];
        hold.selectedIndex = (hold.selectedIndex + 1) % hold.options.length;
        break;
      }
      case "pause":
        paused = !paused;
        break;
      case "reset":
        reset();
        break;
      case "rate":
        rate = rate === 4 ? 0.25 : rate * 2;
        break;
      case "aim":
        cancel(true);
        orient(relative());
        beaconAim = true;
        break;
      case "target":
        select((selected + 1) % beacons.length);
        break;
      case "full":
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
        break;
      case "help":
        clearInput();
        guide.showModal();
        break;
    }
    hud.playback({ paused, rate });
  }
  const actions = {
    KeyG: "auto",
    KeyV: "camera",
    KeyX: "cinema",
    KeyL: "lock",
    KeyI: "settings",
    KeyP: "pause",
    KeyR: "reset",
    KeyF: "full",
    KeyT: "aim",
    KeyH: "help",
    BracketRight: "rate",
    KeyN: "target",
  };
  function clearInput() {
    controls.clear();
    drag = null;
  }
  // Pointer clicks should leave Space available for lift. Preserve native
  // activation when a pilot deliberately tabs to a button.
  deck.addEventListener(
    "click",
    (e) => {
      if (e.detail) e.target.closest("button")?.blur();
    },
    true,
  );
  window.addEventListener("blur", clearInput);
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (guide.open || options.open) {
      if (!e.repeat && e.code === "KeyI" && options.open) options.close();
      return;
    }
    if (
      cinematic &&
      ["Escape", "KeyX", "KeyI", "KeyM", "KeyH"].includes(e.code)
    ) {
      cinema(false);
      e.preventDefault();
      if (["Escape", "KeyX"].includes(e.code)) return;
    }
    if (e.code === "Minus" || e.code === "Equal") {
      zoom(e.code === "Minus" ? 1 : -1);
      return;
    }
    if (e.composedPath()[0]?.tagName === "SELECT" && e.code.startsWith("Arrow"))
      return;

    if (e.code === "KeyM" || (e.code === "Escape" && mapMode !== "mini")) {
      e.preventDefault();
      if (!e.repeat) toggleMap(e.code === "KeyM" && e.shiftKey);
      return;
    }
    if (e.code === "Space") {
      if (e.composedPath()[0]?.matches("button,select,input")) return;
      e.preventDefault();
    }
    if (actions[e.code]) {
      e.preventDefault();
      if (!e.repeat) action(actions[e.code]);
    } else controls.add(e.code);
  });
  window.addEventListener("keyup", (e) => controls.delete(e.code));
  for (const [id, code] of [
    ["power", "KeyW"],
    ["brake", "KeyB"],
  ]) {
    const b = el(id);
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      controls.add(id);
    };
    b.onlostpointercapture = () => controls.delete(id);
    b.onkeydown = (e) => {
      if (["Enter", "Space"].includes(e.code)) controls.add(code);
    };
    b.onkeyup = b.onblur = () => controls.delete(code);
  }
  glass.onpointerdown = (e) => {
    glass.setPointerCapture(e.pointerId);
    drag = e;
  };
  glass.onpointermove = (e) => {
    if (drag?.pointerId !== e.pointerId) return;
    const dx = ((drag.clientX - e.clientX) * TAU) / (6400 * unit);
    const dy = ((e.clientY - drag.clientY) * TAU) / (6400 * unit);
    if (camera === "orbit") {
      orbitYaw = turn(orbitYaw + dx);
      orbitPitch = clamp(orbitPitch + dy, -1.56, 1.56);
    } else {
      cancel(true);
      // Limit pending mouse travel so a fast sweep cannot queue a long
      // spin or wrap to the opposite side. A new drag takes over from T.
      const lead = 35 * rad;
      const [a, b] = beaconAim ? [yaw, pitch] : aim;
      beaconAim = false;
      aim = F.slew(
        [yaw, pitch],
        [a + clamp(dx, -Math.PI / 2, Math.PI / 2), b + dy],
        lead,
      );
    }
    drag = e;
  };
  glass.onlostpointercapture = () => (drag = null);
  window.onresize = resize;
  const positive = ["Right", "Up", "Forward"];
  const negative = ["Left", "Down", "Reverse"];
  function step(seconds) {
    const held = (k) => Number(controls.has(k));
    const turnX = held("ArrowRight") - held("ArrowLeft"),
      turnY = held("ArrowUp") - held("ArrowDown");
    const manualBrake = held("KeyB") || held("brake");
    const keys = [
      held("KeyD") - held("KeyA"),
      held("Space") - held("KeyC"),
      (held("KeyW") || held("power")) - held("KeyS"),
    ];
    const steering = turnX || turnY;
    if (steering) cancel(true);
    if (manualBrake || length(keys)) cancel();
    const hold = el("hold").value;
    const dt = paused ? 0 : seconds * rate;
    const limit = +turnRate.value * rad;
    const start = [yaw, pitch];
    if (steering || hold !== "free") beaconAim = false;
    if (steering) {
      aim = [yaw + turnX, pitch + turnY];
    } else if (hold === "director") {
      if (route[0]?.kind === "Burn") orient(route[0].f);
      else if (route[0]?.kind === "Coast") orient(momentum);
    } else if (hold === "target") orient(relative());
    else if (hold === "prograde" || hold === "retrograde")
      orient(scale(momentum, hold === "prograde" ? 1 : -1));

    let force = manualBrake ? scale(F.unit(momentum), -F.brake) : F.zero;
    let next, attitude;
    if (auto) {
      next = F.sample(auto, station + dt);
      route = auto.filter((l) => l.end.t > next.t);
      force = route[0]?.f || F.zero;
      if (!route.length) {
        cancel();
        notify("Stopped at " + beacons[selected].name);
      }
    } else if (
      hold === "director" &&
      manualBrake &&
      route[0]?.kind === "Coast" &&
      route[0].end.t - station <= 3
    ) {
      // In the three-second approach window the pilot can arm a timed
      // stop by holding B. Release cancels. Outside this window B is immediate.
      const delay = route[0].end.t - station;
      next = F.advance(state(), F.zero, Math.min(delay, dt));
      if (delay <= dt) next = F.advance(next, force, dt - delay, true);
      else force = F.zero;
      route = F.plan(next, target());
    } else if (
      hold === "director" &&
      keys[2] > 0 &&
      !keys[0] &&
      !keys[1] &&
      !manualBrake
    ) {
      // Director limits a held forward command to the requested burn. A
      // single rendered frame may span cutoff and the start of coasting.
      const leg = route[0];
      const burnTime =
        leg?.kind === "Burn" ? Math.min(dt, leg.end.t - station) : 0;
      force = burnTime > 0 ? leg.f : F.zero;
      next = F.advance(state(), force, burnTime);
      if (burnTime < dt) {
        next = F.advance(next, F.zero, dt - burnTime);
        force = F.zero;
      }
      route = F.plan(next, target());
    } else {
      if (!manualBrake && length(keys)) {
        ({
          state: next,
          attitude,
          force,
        } = F.pilot(state(), start, aim, keys, limit, dt));
      } else next = F.advance(state(), force, dt, manualBrake);
      route = F.plan(next, target());
      if (manualBrake && !length(next.u)) force = F.zero;
    }
    const budget = limit * (next.tau - proper);
    [yaw, pitch] = attitude || F.slew(start, aim, budget);
    if (steering) aim = [yaw, pitch]; // release stops keyboard steering immediately
    axes = basis(yaw, pitch);
    const rotation =
      budget > 0
        ? [turn(yaw - start[0]) / budget, (pitch - start[1]) / budget]
        : [0, 0];
    ({ p: position, u: momentum, t: station, tau: proper } = next);
    obs = F.observe(next, target(), force);
    const gamma = F.gamma(momentum),
      v = obs.v;
    desired = route[0]?.kind === "Burn" ? F.unit(route[0].f) : null;

    const armed = manualBrake && !length(force) && route[0]?.kind === "Coast";
    const braking =
      (manualBrake && !armed && length(momentum) > 0) ||
      (auto && route[0]?.kind === "Brake");
    const thrust = !braking && length(force) > 0;
    viewYaw = camera === "orbit" ? orbitYaw : yaw;
    viewPitch =
      camera === "orbit"
        ? orbitPitch
        : camera === "chase"
          ? clamp(pitch - 0.28, -1.56, 1.56)
          : pitch;
    eye = basis(viewYaw, viewPitch);
    if (camera !== "cockpit" && mapMode !== "full") {
      renderCraft({
        w: width,
        h: height,
        dpr,
        axes,
        eye,
        zoom: +el("distance").value,
        drive: axes.map(
          (axis) => F.dot(force, axis) / (braking ? F.brake : F.drive),
        ),
        rotation,
        pitch,
        clock: proper,
      });
    }
    displayPlan(armed, braking);
    if (length(diff(position, trail.at(-1))) > 1) {
      trail.push(position);
      if (trail.length > 256) trail.shift();
    }
    const manualLabel = keys
      .map((k, i) => (k ? (k > 0 ? positive : negative)[i] : ""))
      .filter(Boolean)
      .join(" + ");
    const status = paused
      ? "Paused"
      : braking
        ? "Braking"
        : thrust
          ? auto || hold === "director"
            ? "Thrust"
            : manualLabel
          : gamma === 1
            ? "At rest"
            : "Coasting";
    el("status").textContent = status;
    el("power").classList.toggle("lit", thrust && F.dot(force, axes[2]) > 1e-6);
    el("brake").classList.toggle("lit", !!braking);
    el("extra").textContent = "γ " + gamma.toFixed(3);
    const speed = length(v);
    hud.render({
      values: [speed.toFixed(3), proper.toFixed(1), station.toFixed(1)],
      attitude: {
        axes,
        velocity: v,
        target: relative(),
        thrust: length(force) ? force : null,
      },
    });
    if (mapMode !== "full" && prefs().dials && !cinematic) {
      dial("velocityDial", "SPEED", speed, speed.toFixed(3) + " c");
      dial("clockDial", "CLOCK RATE", 1 / gamma, (1 / gamma).toFixed(3) + " ×");
    }
    if (mapMode !== "mini") {
      el("mapStatus").textContent =
        status + " · " + speed.toFixed(3) + " c · " + bearing(yaw);
      const button = el("mapPause"),
        text = paused ? "Resume" : "Pause";
      if (button.textContent !== text) button.textContent = text;
    }
    if (!cinematic && (prefs().plot || mapMode !== "mini")) chart();
    if (mapMode !== "full") windshield(v);
  }

  function line(c, x, y, x2, y2, color, w = 1) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x2, y2);
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  }
  function circle(c, x, y, r, color, fill = false) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.lineWidth = 1;
    if (fill) {
      c.fillStyle = color;
      c.fill();
    } else {
      c.strokeStyle = color;
      c.stroke();
    }
  }
  function ship(c, x, y, angle, size, color) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -size);
    c.lineTo(size * 0.7, size * 0.7);
    c.lineTo(0, size * 0.35);
    c.lineTo(-size * 0.7, size * 0.7);
    c.fill();
    c.restore();
  }
  function chart() {
    const canvas = el("chart"),
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const points = [position, ...beacons.map((b) => b.pos)];
    const bounds = (i) => {
      const a = points.map((p) => p[i]);
      return [Math.min(...a), Math.max(...a)];
    };
    const [x0, x1] = bounds(0),
      [y0, y1] = bounds(1);
    const mini = mapMode === "mini";
    const pad = mini ? 13 : Math.min(55, w / 5, h / 5);
    const z = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    const xy = ([x, y]) => [
      w / 2 + z * (x - (x1 + x0) / 2),
      h / 2 - z * (y - (y1 + y0) / 2),
    ];
    const [cx, cy] = xy(position);
    const grid = "#95c9ff28";
    const spacing = mini ? 18 : 42;
    for (let x = cx % spacing; x < w; x += spacing) line(c, x, 0, x, h, grid);
    for (let y = cy % spacing; y < h; y += spacing) line(c, 0, y, w, y, grid);
    for (let r = spacing * 2; r < Math.hypot(w, h); r += spacing * 2)
      circle(c, cx, cy, r, grid);
    if (!mini) {
      const step = 10 ** Math.floor(Math.log10(96 / z));
      const distance = Math.floor(96 / z / step) * step;
      c.fillStyle = "#afd3e4";
      c.font = "12px monospace";
      c.textAlign = "left";
      c.fillText(distance + " ls", 10, h - 18);
      line(c, 10, h - 10, 10 + distance * z, h - 10, c.fillStyle, 2);
    }
    c.fillStyle = "#68caff1c";
    c.beginPath();
    c.moveTo(cx, cy);
    const half = (width * TAU) / (2 * 6400 * unit);
    c.arc(
      cx,
      cy,
      Math.hypot(w, h),
      viewYaw - Math.PI / 2 - half,
      viewYaw - Math.PI / 2 + half,
    );
    c.fill();
    if (prefs().trajectory) {
      // The thin dashed line is unpowered flight. The solid lilac path
      // follows the exact director plan. Red marks where full braking ends.
      c.setLineDash([5, 5]);
      const future = F.plus(
        position,
        obs.v,
        Math.max(30, obs.closestTime || 0),
      );
      line(c, cx, cy, ...xy(future), "#89e8fc", 1.5);
      c.setLineDash([]);
      let prev = [cx, cy];
      for (const leg of route) {
        const begin = Math.max(station, leg.start.t),
          steps = leg.kind === "Coast" ? 1 : 16;
        for (let i = 1; i <= steps; i++) {
          const pt = xy(
            F.sample(route, begin + ((leg.end.t - begin) * i) / steps).p,
          );
          line(c, ...prev, ...pt, "#c8a0ff", mini ? 1 : 2);
          prev = pt;
        }
        if (!mini && leg.kind === "Coast")
          circle(c, ...prev, 5, "#ffc579", true);
      }
      if (!mini) {
        const [sx, sy] = xy(obs.stopPoint);
        circle(c, sx, sy, 6, "#ff8e73");
        if (obs.closestTime > 0) circle(c, ...xy(obs.nearest), 4, "#89e8fc");
      }
    }
    for (let i = 1; i < trail.length; i++)
      line(c, ...xy(trail[i - 1]), ...xy(trail[i]), "#5fffe1", 2);
    for (const [i, b] of beacons.entries()) {
      const [x, y] = xy(b.pos),
        color = i === selected ? "#ffce81" : "#a6c5f2";
      markers[i] = [x, y];
      circle(c, x, y, mini ? 3 : 4, color, true);
      if (!mini || i === selected) circle(c, x, y, mini ? 6 : 9, color);
      if (mini) continue;
      c.font = "bold 13px monospace";
      c.textAlign = x > w - 62 ? "right" : x < 62 ? "left" : "center";
      c.fillStyle = color;
      c.fillText(b.name, x, y - 14);
      targets[i].querySelector("output").textContent =
        length(diff(b.pos, position)).toFixed(1) + " ls";
    }
    ship(c, cx, cy, yaw, mini ? 7 : 11, "#83f4ff");
  }
  function dial(id, label, value, display) {
    const canvas = el(id);
    // The needle and readout only need repainting when the displayed value changes.
    if (canvas.dataset.reading === display) return;
    canvas.dataset.reading = display;
    canvas.setAttribute("aria-label", label + " " + display);
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 400, 400);
    c.save();
    c.translate(200, 200);
    const color = id === "velocityDial" ? "#86f1dc" : "#ffc384",
      sweep = TAU * 0.74;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "26px monospace";
    for (let i = 0; i <= 50; i++) {
      const a = sweep * (i / 50 - 0.5),
        x = Math.sin(a),
        y = -Math.cos(a),
        r = i % 5 ? 166 : 152;
      line(
        c,
        180 * x,
        180 * y,
        r * x,
        r * y,
        i / 50 <= value ? color : "#537083",
        i % 5 ? 2 : 4,
      );
      if (i % 10 === 0 && i > 0 && i < 50) {
        c.fillStyle = "#d7e6f2";
        c.fillText(String(i / 50), 131 * x, 131 * y);
      }
    }
    c.beginPath();
    c.arc(
      0,
      0,
      189,
      -Math.PI / 2 - sweep / 2,
      -Math.PI / 2 + sweep * (value - 0.5),
    );
    c.strokeStyle = color;
    c.lineWidth = 6;
    c.stroke();
    c.save();
    c.rotate((value - 0.5) * sweep);
    line(c, 0, 22, 0, -106, color, 6);
    circle(c, 0, 0, 13, color, true);
    c.restore();
    c.fillStyle = "#081725";
    c.fillRect(-91, 35, 182, 45);
    c.fillStyle = "#f4faff";
    c.font = "bold 40px monospace";
    c.fillText(display, 0, 58);
    c.font = "bold 26px monospace";
    c.fillStyle = color;
    c.fillText(label, 0, 128);
    c.restore();
  }
  function windshield(v) {
    const x = width / 2,
      y = height / 2,
      px = (6400 * unit) / TAU;
    const top = height <= 560 ? 30 : width <= 810 ? 94 : 55;
    const accent = "#91ffe9";
    const project = (p) => [
      x + turn(azimuth(p) - viewYaw) * px,
      y + (viewPitch - elevation(p)) * px,
    ];
    // Ease into the edge of the panoramic artwork at steep pitch.
    const limit = 1024 * unit - y;
    const offset = limit * Math.tanh((viewPitch * px) / limit);
    sky.style.backgroundPosition =
      x -
      3200 * unit -
      viewYaw * px +
      "px " +
      (y - 1024 * unit + offset) +
      "px";
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    if (cinematic) return;
    g.textBaseline = "middle";
    g.textAlign = "center";
    g.font = "12px monospace";
    g.shadowColor = "#020915";
    g.shadowBlur = 4;
    if (prefs().tapes && height > 560) {
      const span = Math.min(225, x - 36),
        spacing = span / 28;
      for (let i = -28; i <= 28; i++) {
        const angle = Math.round(yaw / rad) + i,
          xx = x + (angle - yaw / rad) * spacing;
        g.globalAlpha = clamp((span - Math.abs(xx - x)) / 45, 0, 1);
        line(g, xx, top, xx, top + (angle % 5 === 0 ? 10 : 4), accent);
        if (angle % 10 === 0 && Math.abs(xx - x) > 30) {
          g.fillStyle = "#cedee9";
          g.fillText(bearing(angle * rad), xx, top - 14);
        }
      }
      g.globalAlpha = 1;
      g.fillStyle = accent;
      g.font = "bold 15px monospace";
      g.fillText(bearing(yaw), x, top - 14);
      ship(g, x, top + 16, 0, 6, accent);
    }
    if (
      prefs().tapes &&
      width > 810 &&
      height > 610 &&
      (!prefs().relativity || height > 915)
    ) {
      for (const [sign, value, label, readout] of [
        [-1, length(v) * 100, "SPEED  /  c", length(v).toFixed(3)],
        [1, pitch / rad, "PITCH", Math.round(pitch / rad) + "°"],
      ]) {
        const xx = x + sign * Math.min(width * 0.36, height * 0.69);
        g.fillStyle = accent;
        g.font = "11px monospace";
        g.fillText(label, xx, y - 117);
        for (let i = Math.floor(value) - 10; i <= value + 10; i++) {
          if (sign < 0 && (i < 0 || i > 100)) continue;
          const yy = y + (value - i) * 9;
          if (Math.abs(y - yy) < 18) continue;
          line(
            g,
            xx - sign * 27,
            yy,
            xx - sign * (i % 5 === 0 ? 9 : 19),
            yy,
            accent + "d9",
          );
          if (i % 5 === 0) g.fillText(i, xx + sign * 11, yy);
        }
        g.fillStyle = "#06151cd9";
        g.fillRect(xx - 34, y - 14, 68, 28);
        g.strokeStyle = accent;
        g.strokeRect(xx - 34, y - 14, 68, 28);
        g.font = "bold 16px monospace";
        g.fillStyle = accent;
        g.fillText(readout, xx, y);
      }
    }
    if (prefs().director && desired) {
      const [dx, dy] = project(desired);
      const u = clamp(dx, 32, width - 32),
        w = clamp(dy, top + 36, Math.max(y, height - 184));
      const color = "#d4aeff";
      if (u !== dx || w !== dy)
        ship(g, u, w, Math.atan2(dx - u, w - dy), 12, color);
      else
        for (const sign of [-1, 1]) {
          line(g, u + sign * 8, w, u + sign * 27, w, color, 3);
          line(g, u + sign * 8, w, u + sign * 8, w - sign * 10, color, 3);
        }
    }
    if (!prefs().markers) return;
    // The windshield remains attached to the hull. Show the commanded
    // heading ahead of the nose until they merge. Keep orbit independent.
    const lag = Math.hypot(turn(aim[0] - yaw), aim[1] - pitch);
    if (camera !== "orbit" && el("hold").value === "free" && lag > 0.4 * rad) {
      const [nx, ny] = project(axes[2]);
      const [ax, ay] = project(direction(...aim));
      const u = clamp(ax, 28, width - 28);
      const w = clamp(ay, top + 32, Math.max(y, height - 120));
      const cyan = "#82ebff";
      g.save();
      g.setLineDash([4, 5]);
      line(g, nx, ny, u, w, "#82ebffab", 1.5);
      g.setLineDash([]);
      if (camera === "chase") circle(g, nx, ny, 4, cyan, true);
      if (ax !== u || ay !== w)
        ship(g, u, w, Math.atan2(ax - u, w - ay), 11, cyan);
      else circle(g, u, w, 8, cyan);
      if (lag > 2 * rad) {
        g.font = "bold 12px monospace";
        g.fillStyle = cyan;
        g.fillText(
          "AIM " + Math.round(lag / rad) + "°",
          clamp(u, 58, width - 58),
          w + 22,
        );
      }
      g.restore();
    }
    const [a, b] = project(relative());
    const bottom = height <= 560 ? 102 : 170;
    const left = 28;
    const tx = clamp(a, left, width - 28),
      ty = clamp(b, top + 36, Math.max(y, height - bottom));
    const color = "#ffd493";
    g.save();
    g.translate(tx, ty);
    if (a === tx && b === ty) {
      g.rotate(Math.PI / 4);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.strokeRect(-9, -9, 18, 18);
    } else ship(g, 0, 0, Math.atan2(a - tx, ty - b), 12, color);
    g.restore();
    const side = tx > width - 140 ? -1 : 1;
    g.textAlign = side === 1 ? "left" : "right";
    g.fillStyle = color;
    g.font = "bold 13px monospace";
    g.fillText(beacons[selected].name.toUpperCase(), tx + side * 23, ty - 7);
    g.font = "12px monospace";
    g.fillStyle = "#fff";
    g.fillText(length(relative()).toFixed(1) + " ls", tx + side * 23, ty + 10);
    g.setTransform(1, 0, 0, 1, 0, 0);
    SRKitCockpit.drawHeading(g, {
      velocity: v,
      view: eye,
      project: (p) => scale(project(p), dpr),
      inset: 140 * dpr,
    });
  }
  reset();
  setCamera("cockpit");
  deck.classList.add("vector");
  setMap("mini");
  hud.playback({ paused, rate });
  let last = performance.now();
  function frame(now) {
    if (!guide.open && !options.open) step(clamp((now - last) / 1000, 0, 0.08));
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
