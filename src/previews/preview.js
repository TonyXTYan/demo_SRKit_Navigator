(() => {
  "use strict";
  const TAU = 2 * Math.PI,
    rad = TAU / 360;
  const clamp = (v, a, b) => Math.min(b, Math.max(v, a));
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
  let F = VectorFlight;
  const renderSky = buildSky(sky);
  const state = () => ({ p: position, u: momentum, t: station, tau: proper });
  const target = () => beacons[selected].pos;
  let auto = null,
    route = [],
    obs,
    desired,
    eye,
    viewYaw,
    orbit,
    renderCraft;
  let camera = "cockpit",
    cinematic = false;
  const craft = document.getElementById("craft"),
    options = el("options");
  const panel = el("panel");
  panel.append(el("compass"), el("plot"));
  el("flightControls").append(el("readings"));
  const layouts = {
    Flight: ["relativity", "physics"],
    Science: [],
    Minimal: [
      "targetReadings",
      "relativity",
      "dials",
      "physics",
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
    dials: "Speed and clock rate",
    physics: "Acceleration and Doppler dials",
    compass: "Attitude ball",
    readings: "Ship and station clock",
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
  const model = el("model"),
    steerMode = el("steerMode");
  for (const select of [model, steerMode]) {
    if (Array.from(select.options).some((o) => o.value === saved[select.id]))
      select.value = saved[select.id];
  }
  steerMode.onchange = persist;
  const turnRate = el("turnRate");
  const rotations = ["pitch", "yaw", "roll"];
  const translations = ["forward", "reverse", "left", "right", "up", "down"];
  // Rates in degrees per ship second and six independent thrust percentages.
  const defaults = {
    pioneer: {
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
    argosy: {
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
    halo: {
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
    vector: {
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
  };
  const hardware = {};
  const rates = [30, 60, 90, 120, 180];
  const levels = [50, 75, 100, 125, 150, 200];
  for (const [id, stock] of Object.entries(defaults)) {
    const spec = (hardware[id] = { ...stock });
    const prior = saved.hardware?.[id];
    // The previous version wrote a balanced preset on every visit. Migrate
    // those stock entries once, preserving any customized hull as a whole.
    if (
      !saved.hardwareVersion &&
      prior &&
      rotations.every((k) => prior[k] === 90) &&
      translations.every((k) => prior[k] === 100)
    )
      continue;
    for (const key of Object.keys(stock)) {
      const angular = rotations.includes(key);
      const old = prior?.[key] ?? (angular ? saved.turnRate : undefined);
      if ((angular ? rates : levels).includes(old)) spec[key] = old;
    }
  }
  function tune() {
    const spec = hardware[model.value];
    F = VectorFlight.configure(spec);
    const name = model.selectedOptions[0].text.split(" · ")[0];
    const isStock = Object.keys(spec).every(
      (k) => spec[k] === defaults[model.value][k],
    );
    el("balance").textContent = "Restore " + name + " defaults";
    el("tuning").textContent =
      (isStock ? "Stock" : "Custom") +
      " · " +
      spec.forward +
      "% forward · " +
      spec.reverse +
      "% reverse";
    el("shipName").textContent = name;
    turnRate.options[0].text =
      rotations.map((k) => spec[k]).join(" / ") + "°/s";
    turnRate.value = rotations.every((k) => spec[k] === spec.yaw)
      ? spec.yaw
      : "custom";
    for (const key of Object.keys(spec)) el("limit-" + key).value = spec[key];
    el("available").textContent =
      "Guided thrust uses the weakest direction (" +
      Math.min(...translations.map((k) => spec[k])) +
      "%). Braking uses twice that power.";
    if (position) {
      route = F.plan(state(), target());
      if (auto) auto = route.length ? route : null;
    }
    persist();
  }
  for (const [group, keys, values, suffix] of [
    ["rotations", rotations, rates, "°/s"],
    ["translations", translations, levels, "%"],
  ]) {
    for (const key of keys) {
      const label = document.createElement("label");
      label.textContent = key[0].toUpperCase() + key.slice(1);
      const select = document.createElement("select");
      select.id = "limit-" + key;
      for (const n of values) select.add(new Option(n + suffix, n));
      select.onchange = () => {
        hardware[model.value][key] = +select.value;
        tune();
      };
      label.append(select);
      el(group).append(label);
    }
  }
  turnRate.onchange = () => {
    for (const key of rotations) hardware[model.value][key] = +turnRate.value;
    tune();
  };
  el("balance").onclick = () => {
    hardware[model.value] = { ...defaults[model.value] };
    tune();
  };
  model.onchange = () => {
    tune();
    if (camera === "cockpit") setCamera("chase");
  };
  tune();
  const prefs = () => profiles[el("preset").value];
  function persist() {
    try {
      localStorage.setItem(
        "vector.display.1",
        JSON.stringify({
          profiles,
          hardware,
          hardwareVersion: 2,
          model: model.value,
          steerMode: steerMode.value,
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
      orbit = F.rotate(axes, -0.32, -0.2);
      releasePointer();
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
  el("distance").oninput = () => {
    zoom();
    if (camera === "cockpit") setCamera("chase");
  };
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
    if (length(v) > 1e-10) aim = F.unit(v);
  }
  function cancel(manual = false) {
    if (auto || (manual && el("hold").value !== "free")) {
      aim = axes[2];
      el("hold").value = "free";
    }
    auto = null;
  }
  el("hold").onchange = () => {
    aim = axes[2];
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
    if (mode !== "mini") releasePointer();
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
  const world = document.getElementById("world");
  function previewSize() {
    world.classList.toggle("preview", options.open);
    if (!options.open) {
      world.style.transform = "";
      return;
    }
    const box = options.getBoundingClientRect();
    const portrait = matchMedia(
      "(max-width:720px) and (orientation:portrait)",
    ).matches;
    const factor = portrait
      ? (box.top - 20) / innerHeight
      : (box.left - 24) / innerWidth;
    const dx = portrait ? ((1 - factor) * innerWidth) / 2 : 12;
    const dy = portrait ? 10 : ((1 - factor) * innerHeight) / 2;
    world.style.transform =
      "translate(" + dx + "px," + dy + "px) scale(" + factor + ")";
  }
  options.addEventListener("close", previewSize);
  function resize() {
    previewSize();
    if (mapMode === "split" && compactMap.matches) return setMap("full");
    width = mapMode === "split" ? innerWidth / 2 : innerWidth;
    sky.style.width = craft.style.width = glass.style.width = width + "px";
    height = innerHeight;
    dpr = Math.min(devicePixelRatio, 2);
    glass.width = Math.round(width * dpr);
    glass.height = Math.round(height * dpr);
    unit = Math.max(width / 1600, height / 1050);
  }
  function reset() {
    yaw = pitch = station = proper = 0;
    axes = basis(0, 0);
    aim = axes[2];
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
        if (mapMode !== "mini") setMap("mini");
        options.showModal();
        previewSize();
        break;
      case "auto":
        engage();
        break;
      case "model":
        model.selectedIndex = (model.selectedIndex + 1) % model.options.length;
        tune();
        if (camera === "cockpit") setCamera("chase");
        notify(model.selectedOptions[0].text);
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
        aim = axes[2];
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
    KeyJ: "model",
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
  function releasePointer() {
    if (document.pointerLockElement === glass) document.exitPointerLock();
  }
  function clearInput() {
    releasePointer();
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
    if (e.code === "Escape" && document.pointerLockElement === glass) {
      releasePointer();
      return;
    }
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
  function look(dx, dy) {
    if (!dx && !dy) return;
    const k = TAU / (6400 * unit);
    if (camera === "orbit") {
      orbit = F.rotate(orbit, -dx * k, dy * k);
      return;
    }
    cancel(true);
    const gain = steerMode.value === "coupled" ? k : -k;
    const [a, b] = beaconAim ? [0, 0] : F.offset(axes, aim);
    beaconAim = false;
    const x = a + gain * dx,
      y = b - gain * dy;
    const scale = Math.min(1, (35 * rad) / (Math.hypot(x, y) || 1));
    aim = F.rotate(axes, x * scale, y * scale)[2];
  }
  glass.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || document.pointerLockElement === glass)
      return;
    glass.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
  };
  glass.onpointermove = (e) => {
    if (drag?.id !== e.pointerId || document.pointerLockElement === glass)
      return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.distance += Math.hypot(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    look(dx, dy);
  };
  glass.addEventListener("pointerup", (e) => {
    if (
      drag?.id !== e.pointerId ||
      drag.distance > 3 ||
      e.pointerType !== "mouse" ||
      camera === "orbit" ||
      steerMode.value !== "coupled" ||
      cinematic ||
      !glass.requestPointerLock
    )
      return;
    glass.requestPointerLock()?.catch(() => {});
  });
  glass.onlostpointercapture = () => (drag = null);
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement === glass) look(e.movementX, e.movementY);
  });
  document.addEventListener("pointerlockchange", () => {
    drag = null;
    if (document.pointerLockElement === glass)
      notify("Mouse coupled · Esc to release");
  });
  document.addEventListener("pointerlockerror", () => notify("Drag to steer"));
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

    const start = axes;
    if (steering || hold !== "free") beaconAim = false;
    if (hold === "director") {
      if (route[0]?.kind === "Burn") orient(route[0].f);
      else if (route[0]?.kind === "Coast") orient(momentum);
    } else if (hold === "target") orient(relative());
    else if (hold === "prograde" || hold === "retrograde")
      orient(scale(momentum, hold === "prograde" ? 1 : -1));

    let force = manualBrake ? scale(F.unit(momentum), -F.brake) : F.zero;
    const command = { aim, turnX, turnY, roll: held("KeyQ") - held("KeyE") };
    let next, rotation;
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
          axes,
          rotation,
          force,
        } = F.pilot(state(), start, command, keys, dt));
      } else next = F.advance(state(), force, dt, manualBrake);
      route = F.plan(next, target());
      if (manualBrake && !length(next.u)) force = F.zero;
    }
    const budget = next.tau - proper;
    if (!rotation) ({ axes, rotation } = F.slew(start, command, budget));
    if (steering) aim = axes[2];
    yaw = azimuth(axes[2]);
    pitch = elevation(axes[2]);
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
    eye =
      camera === "orbit"
        ? orbit
        : camera === "chase"
          ? F.rotate(axes, 0, -0.28)
          : axes;
    viewYaw = azimuth(eye[2]);
    if (camera !== "cockpit" && mapMode !== "full") {
      renderCraft({
        w: width,
        h: height,
        dpr,
        axes,
        eye,
        zoom: +el("distance").value,
        drive: axes.map((axis, i) => {
          const component = F.dot(force, axis);
          return component / (F.capacity(i, component) * (braking ? 2 : 1));
        }),
        rotation,
        model: model.value,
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
    if (mapMode !== "full" && !cinematic) {
      if (prefs().dials) {
        dial("velocityDial", "SPEED", speed, speed.toFixed(3) + " c");
        dial(
          "clockDial",
          "CLOCK RATE",
          1 / gamma,
          (1 / gamma).toFixed(3) + " ×",
        );
      }
      if (prefs().readings) timeDial();
      if (prefs().physics) {
        const a = obs.acceleration,
          d = obs.doppler;
        dial(
          "accelDial",
          "ACCEL",
          a / (1 + a),
          a.toFixed(2) + " c/s",
          "#cba8ff",
          true,
        );
        dial(
          "signalDial",
          "DOPPLER",
          d / (1 + d),
          d.toFixed(2) + " ×",
          d >= 1 ? "#81cfff" : "#ff897d",
          true,
        );
      }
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
    // Fit the beacons inside the circular face, centered on the pilot.
    const radius = Math.min(w, h) / 2;
    const range = Math.max(
      ...points.map((p) => Math.hypot(p[0] - position[0], p[1] - position[1])),
    );
    const pad = Math.min(55, w / 5, h / 5);
    const z = mini
      ? (radius * 0.63) / range
      : Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    const centerX = mini ? position[0] : (x1 + x0) / 2;
    const centerY = mini ? position[1] : (y1 + y0) / 2;
    const xy = ([x, y]) => [
      w / 2 + z * (x - centerX),
      h / 2 - z * (y - centerY),
    ];
    const [cx, cy] = xy(position);
    if (mini) {
      for (let i = 0; i < 60; i++) {
        const angle = (TAU * i) / 60;
        const x = radius * Math.sin(angle),
          y = -radius * Math.cos(angle);
        const r = i % 5 === 0 ? 0.86 : 0.91;
        line(
          c,
          cx + x * r,
          cy + y * r,
          cx + x * 0.955,
          cy + y * 0.955,
          i % 5 ? "#58788e" : "#badeef",
          i % 5 ? 1 : 1.5,
        );
      }
      ship(c, cx, cy - radius * 0.9, 0, radius * 0.056, "#86f1dc");
      c.save();
      c.beginPath();
      c.arc(cx, cy, radius * 0.83, 0, TAU);
      c.clip();
      c.fillStyle = "#061422";
      c.fillRect(0, 0, w, h);
    }
    const grid = "#95c9ff28";
    const spacing = mini ? radius * 0.2 : 42;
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
    const half = Math.atan((width * TAU) / (2 * 6400 * unit));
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
      circle(c, x, y, mini ? Math.min(3, radius * 0.045) : 4, color, true);
      if (!mini || i === selected)
        circle(c, x, y, mini ? Math.min(6, radius * 0.09) : 9, color);
      if (mini) continue;
      c.font = "bold 13px monospace";
      c.textAlign = x > w - 62 ? "right" : x < 62 ? "left" : "center";
      c.fillStyle = color;
      c.fillText(b.name, x, y - 14);
      targets[i].querySelector("output").textContent =
        length(diff(b.pos, position)).toFixed(1) + " ls";
    }
    ship(c, cx, cy, yaw, mini ? Math.min(8, radius * 0.115) : 11, "#83f4ff");
    if (mini) {
      c.restore();
      circle(c, cx, cy, radius * 0.83, "#628397aa");
    }
  }
  function elapsed(seconds) {
    const ticks = Math.floor(seconds * 10);
    const pair = (n) => String(n).padStart(2, "0");
    const minutes = Math.floor(ticks / 600);
    const s = pair(Math.floor(ticks / 10) % 60);
    return minutes < 60
      ? pair(minutes) + ":" + s + "." + (ticks % 10)
      : Math.floor(minutes / 60) + ":" + pair(minutes % 60) + ":" + s;
  }
  function timeDial() {
    const canvas = el("timeDial");
    const shipTime = elapsed(proper),
      stationTime = elapsed(station);
    const display = "Ship " + shipTime + " · Station " + stationTime;
    if (canvas.dataset.reading === display) return;
    canvas.dataset.reading = display;
    canvas.setAttribute("aria-label", display);
    const c = canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 200, 200);
    c.clearRect(-200, -200, 400, 400);
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let i = 0; i < 60; i++) {
      const a = (i * TAU) / 60,
        x = Math.sin(a),
        y = -Math.cos(a);
      const major = i % 5 === 0;
      const r = major ? 139 : 146;
      line(
        c,
        154 * x,
        154 * y,
        r * x,
        r * y,
        major ? "#c3dded" : "#557187",
        major ? 4 : 2,
      );
    }
    line(c, -92, 0, 92, 0, "#5d7d91aa", 2);
    for (const [label, time, text, r, color, y] of [
      ["SHIP", proper, shipTime, 187, "#86f1dc", -52],
      ["STATION", station, stationTime, 169, "#ffc384", 52],
    ]) {
      const a = (TAU * (time % 60)) / 60 - Math.PI / 2;
      circle(c, 0, 0, r, color + "38");
      c.beginPath();
      c.arc(0, 0, r, -Math.PI / 2, a);
      c.strokeStyle = color;
      c.lineWidth = 6;
      c.stroke();
      circle(c, r * Math.cos(a), r * Math.sin(a), 9, color, true);
      c.font = "bold 27px monospace";
      c.fillStyle = color;
      c.fillText(label, 0, y - 23);
      c.font = "bold 48px monospace";
      c.fillStyle = "#f4faff";
      c.fillText(text, 0, y + 19, 236);
    }
  }
  function dial(id, label, value, display, color, compressed = false) {
    const canvas = el(id);
    // The needle and readout only need repainting when the displayed value changes.
    if (canvas.dataset.reading === display) return;
    canvas.dataset.reading = display;
    canvas.setAttribute("aria-label", label + " " + display);
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 400, 400);
    c.save();
    c.translate(200, 200);
    color ??= id === "velocityDial" ? "#86f1dc" : "#ffc384";
    const sweep = TAU * 0.74;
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
    }
    // The extra gauges compress an unbounded scale, with 1 at twelve o'clock.
    for (const n of compressed ? [0.25, 0.5, 1, 2, 4] : [0.2, 0.4, 0.6, 0.8]) {
      const t = compressed ? n / (1 + n) : n;
      const a = sweep * (t - 0.5);
      c.fillStyle = "#d7e6f2";
      c.fillText(String(n), 130 * Math.sin(a), -130 * Math.cos(a));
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
    c.fillRect(-102, 35, 204, 45);
    c.fillStyle = "#f4faff";
    c.font = "bold 40px monospace";
    c.fillText(display, 0, 58, 202);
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
    const project = (p) => {
      const a = F.dot(eye[0], p),
        b = F.dot(eye[1], p),
        z = F.dot(eye[2], p);
      if (z <= 0 && Math.hypot(a, b) < 1e-10)
        return length(p) < 1e-10 ? [x, y] : [x + width, y];
      const k = px / Math.max(z, 0.001 * Math.hypot(a, b));
      return [x + a * k, y - b * k];
    };
    renderSky(eye, width, height, px, dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    if (cinematic) return;
    g.textBaseline = "middle";
    g.textAlign = "center";
    g.font = "12px monospace";
    g.shadowColor = "#020915";
    g.shadowBlur = 4;
    // Keep the tape and off-screen cues above the row of instruments,
    // including the second row on phones. Offsets stay in unscaled pixels.
    const lowerEdge = Math.max(y, panel.offsetTop - 25);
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
      const bank = Math.atan2(axes[0][2], axes[1][2]) / rad;
      if (Math.abs(bank) > 0.5 && Math.abs(pitch) < 89.9 * rad) {
        g.font = "bold 12px monospace";
        g.fillText(
          "BANK " + Math.round(Math.abs(bank)) + "° " + (bank > 0 ? "L" : "R"),
          x,
          top + 36,
        );
      }
    }
    if (
      prefs().tapes &&
      width > 810 &&
      height > 675 &&
      (!prefs().relativity || height > 970)
    ) {
      const tapeBottom =
        mapMode === "mini" ? el("flightControls").offsetTop - 10 : lowerEdge;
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
          if (Math.abs(y - yy) < 18 || yy > tapeBottom) continue;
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
        w = clamp(dy, top + 36, lowerEdge);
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
    const lag = length(F.offset(axes, aim));
    if (camera !== "orbit" && el("hold").value === "free" && lag > 0.4 * rad) {
      const [nx, ny] = project(axes[2]);
      const [ax, ay] = project(aim);
      const u = clamp(ax, 28, width - 28);
      const w = clamp(ay, top + 32, Math.max(y, lowerEdge - 16));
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
    const left = 28;
    const tx = clamp(a, left, width - 28),
      ty = clamp(b, top + 36, lowerEdge);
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
    // Keep the scene live while tuning, without advancing the flight.
    if (!guide.open)
      step(options.open ? 0 : clamp((now - last) / 1000, 0, 0.08));
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
