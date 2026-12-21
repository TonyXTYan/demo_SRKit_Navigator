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
    wheels,
    systems,
    mass,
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
  const state = () => ({
    p: position,
    u: momentum,
    mass,
    t: station,
    tau: proper,
  });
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
    Flight: ["relativity"],
    Tracking: ["relativity"],
    Systems: ["relativity"],
    Science: [],
    All: ["relativity"],
    Minimal: ["targetReadings", "relativity", "tapes", "trajectory"],
  };
  const instruments = buildInstruments({ el, panel, deck, line, circle, ship });
  const groups = {
    director: "Flight director",
    targetReadings: "Target telemetry",
    relativity: "Relativity",
    trajectory: "Map predictions",
    tapes: "Heading and tapes",
    markers: "Flight markers",
  };
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("vector.display.1")) || {};
  } catch {}
  const profiles = {};
  for (const [name, off] of Object.entries(layouts)) {
    profiles[name] = instruments.profile(name, saved.profiles?.[name]);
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
  const defaults = Object.fromEntries(
    Object.entries(VectorFlight.hulls).map(([name, hull]) => [
      name,
      hull.limits,
    ]),
  );
  const launch = scale(direction(-0.061, -0.032), 0.84);
  const captured = saved.captured;
  let reference =
    Array.isArray(captured) &&
    captured.length === 3 &&
    captured.every(Number.isFinite) &&
    length(captured) < 2500
      ? captured
      : null;
  el("reference").querySelector('[value="saved"]').disabled = !reference;
  el("capture").onclick = () => {
    reference = [...momentum];
    el("reference").querySelector('[value="saved"]').disabled = false;
    prefs().reference = "saved";
    el("reference").value = "saved";
    persist();
  };
  const throttle = el("throttle");
  if (Array.from(throttle.options).some((o) => o.value === saved.throttle))
    throttle.value = saved.throttle;
  throttle.onchange = tune;
  const cruise = el("cruise");
  if (Array.from(cruise.options).some((o) => o.value === saved.cruise))
    cruise.value = saved.cruise;
  cruise.onchange = tune;
  const generator = el("generator"),
    unload = el("unload");
  for (const setting of [generator, unload]) {
    if ([...setting.options].some((o) => o.value === saved[setting.id]))
      setting.value = saved[setting.id];
    setting.onchange = () => {
      configureSystems();
      persist();
    };
  }
  function configureSystems() {
    systems.generator = generator.value;
    systems.autoDump = unload.value === "auto";
    if (!systems.autoDump && systems.automatic) systems.queued = false;
    if (!systems.queued) systems.jet = F.zero;
    F.refreshPower(systems, wheels);
  }
  function dump() {
    if (!systems.gas) {
      notify("RCS tank empty");
      return;
    }
    if (length(systems.bias) < 1e-9) {
      notify("No residual momentum");
      return;
    }
    if (systems.autoDump && systems.queued) {
      unload.value = "manual";
      systems.autoDump = false;
      persist();
    }
    systems.queued = !systems.queued;
    systems.automatic = false;
    if (!systems.queued) systems.jet = F.zero;
    notify(
      systems.queued
        ? "Unload queued · Coast and release steering"
        : "Unload cancelled",
    );
  }
  el("dump").onclick = dump;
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
    const previous = F;
    F = VectorFlight.configure({
      ...spec,
      hull: model.value,
      throttle: +throttle.value,
      cruise: +cruise.value,
    });
    if (position && F.hull !== previous.hull) {
      mass = F.massAt(previous.fuel(state()));
      F.refreshPower(systems, wheels);
    }
    const { dryTonnes, tankTonnes, ramp } = F.hull;
    show("dryMass", dryTonnes + " t");
    show("tankSize", tankTonnes.toLocaleString("en-US") + " t");
    show("spinTime", ramp.toFixed(2) + " s");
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
      "Guidance and braking use the weakest direction at any attitude. Max thrust scales all six limits.";
    if (position) {
      route = F.plan(state(), target());
      if (auto && !route.length) cancel();
      else if (auto) auto = route;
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
          throttle: throttle.value,
          cruise: cruise.value,
          generator: generator.value,
          unload: unload.value,
          captured: reference,
          model: model.value,
          steerMode: steerMode.value,
          preset: el("preset").value,
        }),
      );
    } catch {}
  }
  function applyLayout() {
    if (prefs().reference === "saved" && !reference)
      prefs().reference = "station";
    instruments.apply(prefs());
    updateMap();

    for (const key of Object.keys(groups)) {
      const enabled = prefs()[key];
      el("show-" + key).checked = enabled;
      deck.classList.toggle("hide-" + key, !enabled);
    }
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
    profiles[el("preset").value] = instruments.profile(el("preset").value);
    for (const k of Object.keys(groups))
      prefs()[k] = !layouts[el("preset").value].includes(k);
    applyLayout();
  };
  el("preset").onchange = applyLayout;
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
    // Switching cameras can precede the first rendered chase frame.
    el("forward").hidden = true;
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
      notify(
        F.observe(state(), target()).arrived
          ? "At " + beacons[selected].name
          : "Insufficient fuel for rendezvous",
      );
      return;
    }
    clearInput();
    auto = legs;
    el("hold").value = "director";
  }
  const format = (x) => (x >= 1000 ? x.toFixed(0) : x.toFixed(x < 1 ? 3 : 1));
  // Keep subluminal readings below 1 even in an opposing captured frame.
  const speedText = (beta) =>
    beta.toFixed(
      Math.max(
        3,
        Math.ceil(-Math.log10(Math.max(1e-12, 2 * (1 - Math.abs(beta))))),
      ),
    );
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
    const arrived = obs.arrived;
    const blocked = !leg && !arrived;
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
    if (blocked)
      cue = !obs.fuel
        ? "Tank empty"
        : !obs.stopPoint
          ? "Cannot stop"
          : "No fuel for plan";
    show(
      "instruction",
      blocked
        ? !obs.fuel
          ? "Coasting · R to reset"
          : !obs.stopPoint
            ? "Insufficient brake fuel"
            : "R to restart"
        : instruction,
    );
    show("cue", cue);
    el("director").classList.toggle("warn", warning || blocked);
    el("auto").setAttribute("aria-pressed", String(!!auto));
    show("auto", auto ? "Auto on" : "Auto");
    show("miss", format(obs.miss) + " ls");
    show(
      "stopping",
      obs.stopPoint ? format(obs.stopping) + " ls" : "Out of reach",
    );
    show("destination", beacons[selected].name + " · Station");
    show("range", format(obs.range) + " ls");
    show("relativeSpeed", speedText(obs.speed) + " c");
    show(
      "closing",
      (obs.closing > 0 ? "+" : "") + speedText(obs.closing) + " c",
    );
    show(
      "eta",
      blocked
        ? "—"
        : arrived
          ? "Arrived"
          : duration(route.at(-1).end.t - station),
    );
    show("doppler", obs.doppler.toFixed(3) + " ×");
    el("doppler").style.color = obs.doppler >= 1 ? "#84cfff" : "#ff937b";
    show("seenClock", obs.observed.toFixed(2) + " s");
    show("rapidity", obs.rapidity.toFixed(3));
    show("accel", obs.acceleration.toFixed(3) + " c/s");
  }

  // All map sizes share a projection, selection and flight state.
  const compactMap = matchMedia("(max-width: 810px), (max-height: 560px)");
  let mapMode = "mini";
  const charts = buildCharts({ el, beacons, select, line, circle, ship });
  el("mapStyle").innerHTML = el("projection").innerHTML;
  function updateMap() {
    el("projection").value = el("mapStyle").value = prefs().map;
    charts.setStyle(prefs().map);
    persist();
  }
  el("mapStyle").onchange = el("projection").onchange = (event) => {
    prefs().map = event.target.value;
    updateMap();
    event.target.blur();
  };
  instruments.bind(prefs, persist);
  const editing = el("panelEditor");
  function arrangePanel() {
    clearInput();
    if (mapMode !== "mini") setMap("mini");
    if (!prefs().instruments.length) {
      action("settings");
      el("editPanel").click();
      return;
    }
    options.close();
    previewSize();
    instruments.edit();
  }
  el("arrangePanel").onclick = arrangePanel;
  applyLayout();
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
    instruments.arrange();
  }
  function reset() {
    yaw = pitch = station = proper = 0;
    axes = basis(0, 0);
    aim = axes[2];
    beaconAim = false;
    position = [0, 0, 0];
    momentum = launch;
    mass = 1;
    wheels = F.zero;
    systems = F.newSystems();
    configureSystems();
    paused = false;
    rate = 1;
    trail = [position];
    cancel(true);
    select(0);
    clearInput();
  }
  function action(key) {
    switch (key) {
      case "dump":
        dump();
        break;
      case "generator":
        generator.selectedIndex =
          (generator.selectedIndex + 1) % generator.length;
        generator.onchange();
        notify("Generator · " + generator.selectedOptions[0].text);
        break;
      case "projection": {
        const menu = el("projection");
        menu.selectedIndex = (menu.selectedIndex + 1) % menu.length;
        prefs().map = menu.value;
        updateMap();
        if (mapMode === "mini") notify(menu.selectedOptions[0].text);
        break;
      }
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
    KeyU: "dump",
    KeyZ: "generator",
    KeyK: "projection",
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
    if (editing.open) return;
    if (guide.open || options.open) {
      if (!e.repeat && e.code === "KeyO" && options.open)
        el("arrangePanel").click();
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
    if (e.code === "KeyO" && !cinematic) {
      if (!e.repeat) arrangePanel();
      return;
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
    const previousLeg = route[0];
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
        } = F.pilot(state(), start, command, keys, dt, wheels, systems));
      } else next = F.advance(state(), force, dt, manualBrake);
      route = F.plan(next, target());
      if (manualBrake && !length(next.u)) force = F.zero;
    }
    const budget = next.tau - proper;
    if (!rotation) {
      // A render step can straddle the cutoff of an Auto or Director leg.
      // Use actual mass loss rather than the instantaneous plume at its end.
      const spent = Math.max(0, mass - next.mass);
      const burnDirection = manualBrake
        ? scale(momentum, -1)
        : previousLeg?.kind === "Burn" || previousLeg?.kind === "Brake"
          ? previousLeg.f
          : force;

      ({ axes, rotation } = F.slew(
        start,
        command,
        budget,
        wheels,
        systems,
        burnDirection,
        spent,
      ));
    }
    wheels = rotation;
    if (steering) aim = F.stoppingNose(axes, wheels);
    yaw = azimuth(axes[2]);
    pitch = elevation(axes[2]);
    ({ p: position, u: momentum, mass, t: station, tau: proper } = next);
    if (!F.fuel(next)) force = F.zero;
    obs = F.observe(next, target(), force);
    const v = obs.v;
    const frame = prefs().reference;
    const ref =
      frame === "launch" ? launch : frame === "saved" ? reference : F.zero;
    const { speed, gamma, rapidity } = F.relative(momentum, ref);
    const frameName = {
      station: "Station",
      launch: "Launch",
      saved: "Capture",
    }[frame];
    const unloading = length(systems.jet) > 0;
    const residual = length(systems.bias);
    const warning =
      !systems.gas && residual >= 0.8
        ? "RCS empty"
        : systems.offline
          ? "Wheels offline · Z"
          : systems.charge < 0.15
            ? "Low battery · Z"
            : unloading
              ? "Unloading"
              : systems.queued
                ? "Dump queued"
                : residual >= 0.999
                  ? "Saturated · U"
                  : residual >= 0.8
                    ? "Unload · U"
                    : "";
    if (options.open) {
      const aux = F.hull.systems;
      show("soc", (100 * systems.charge).toFixed(1) + "%");
      show("pack", (aux.kWh * 1000).toFixed(0) + " Wh");
      show("gas", (aux.gasKg * systems.gas).toFixed(2) + " kg");
      show("storedH", (residual * 100).toFixed(1) + "%");
      show("busLoad", systems.drawKW.toFixed(1) + " kW");
      show("busSupply", (systems.online ? aux.generatorKW : 0) + " kW");
      show("dump", systems.queued ? "Cancel unload · U" : "Unload wheels · U");
      el("dump").disabled = !systems.gas || residual < 1e-9;
      show(
        "dumpHint",
        !systems.gas
          ? "RCS empty · R to reset"
          : systems.offline
            ? "Wheels offline until 5% charge"
            : systems.queued
              ? "Resume and coast without steering to unload."
              : systems.autoDump
                ? "Automatic unloading starts at 80% residual on a steady coast."
                : "Press U to queue an unload, then coast without steering.",
      );
      const tn = (f) => F.teranewtons(obs.fuel ? f : 0).toFixed(2) + " TN";
      show(
        "arrivalFuel",
        route.length
          ? (100 * F.fuel(route.at(-1).end)).toFixed(2) + "%"
          : obs.arrived
            ? (100 * obs.fuel).toFixed(2) + "%"
            : "—",
      );
      show("maxForward", tn(F.capacity(2, 1)));
      show("maxBrake", tn(F.drive));
      show(
        "engineInfo",
        (F.wetTonnes * mass).toFixed(2) +
          " t total · " +
          obs.fuelTonnes.toFixed(2) +
          " t fuel remaining",
      );
      show(
        "frameInfo",
        frameName +
          " · " +
          (length(ref) / F.gamma(ref)).toFixed(4) +
          " c in station frame · Ship speed " +
          speedText(speed) +
          " c",
      );
    }
    desired = route[0]?.kind === "Burn" ? F.unit(route[0].f) : null;

    const armed = manualBrake && !length(force) && route[0]?.kind === "Coast";
    const braking =
      (manualBrake && !armed && length(force) > 0) ||
      (auto && route[0]?.kind === "Brake");
    const thrust = !braking && length(force) > 0;
    // Keep the forward axis clear of the heading tape on wide displays.
    const clearance = height <= 560 ? 56 : width <= 810 ? 151 : 112;
    const chasePitch = Math.min(
      0.28,
      Math.atan(
        Math.min(height * 0.32, height / 2 - clearance) / focalLength(),
      ),
    );
    eye =
      camera === "orbit"
        ? orbit
        : camera === "chase"
          ? F.rotate(axes, 0, -chasePitch)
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
        focal: camera === "chase" ? focalLength() : null,
        lift: cinematic
          ? 0
          : clamp(height * 0.71 - panel.offsetTop, 0, height * 0.11),
        drive: axes.map((axis, i) => {
          const component = F.dot(force, axis);
          return component / F.capacity(i, component);
        }),
        model: model.value,
        jet: systems.jet,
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
      : !obs.fuel
        ? "Tank empty"
        : braking
          ? "Braking"
          : thrust
            ? auto || hold === "director"
              ? "Thrust"
              : manualLabel
            : !obs.speed
              ? "At rest"
              : "Coasting";
    el("status").textContent = status;
    const forwardThrust = thrust && F.dot(force, axes[2]) > 1e-6;
    el("power").classList.toggle("lit", forwardThrust);
    el("forward").classList.toggle("lit", forwardThrust);
    el("brake").classList.toggle("lit", !!braking);
    el("extra").classList.toggle("alert", !!warning);
    el("extra").textContent =
      warning ||
      (frame === "station" ? "" : frameName + " · ") + "γ " + gamma.toFixed(3);
    const readout = speedText(speed);
    const guided =
      auto ||
      manualBrake ||
      (hold === "director" && keys[2] > 0 && !keys[0] && !keys[1]);
    const maxThrust = !obs.fuel
      ? 0
      : guided
        ? F.drive
        : obs.thrust || F.capacity(2, 1);
    hud.render({
      values: [readout, proper.toFixed(1), station.toFixed(1)],
      attitude: prefs().instruments.includes("compass") && {
        axes,
        velocity: v,
        target: relative(),
        thrust: length(force) ? force : null,
      },
    });
    if (mapMode !== "full" && !cinematic)
      instruments.draw({
        speed,
        readout,
        speedText,
        frameName,
        rapidity,
        maxThrust,
        wheels,
        systems,
        engine: F,
        gamma,
        proper,
        station,
        obs,
        axes,
        offset: relative(),
        name: beacons[selected].name,
        route,
      });
    if (mapMode !== "mini") {
      el("mapStatus").textContent =
        status + " · " + speedText(obs.speed) + " c · " + bearing(yaw);
      const button = el("mapPause"),
        text = paused ? "Resume" : "Pause";
      if (button.textContent !== text) button.textContent = text;
    }
    if (
      !cinematic &&
      (prefs().instruments.includes("plot") || mapMode !== "mini")
    )
      charts.draw({
        engine: F,
        mapMode,
        dpr,
        position,
        axes,
        yaw,
        viewYaw,
        width,
        unit,
        trajectory: prefs().trajectory,
        obs,
        route,
        station,
        trail,
        selected,
        targets,
      });
    if (mapMode !== "full") windshield(v, speed, readout, frameName);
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
  function focalLength() {
    return (6400 * unit) / TAU;
  }
  function windshield(v, speed, readout, frameName) {
    const x = width / 2,
      y = height / 2,
      px = focalLength();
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
      for (const [sign, value, label, number] of [
        [-1, speed * 100, frameName.toUpperCase() + " / c", readout],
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
        g.fillText(number, xx, y, 64);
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
    const [nx, ny] = project(axes[2]);
    if (camera === "chase") {
      const marker = el("forward");
      marker.style.left = nx + "px";
      marker.style.top = ny + "px";
      if (marker.hidden) marker.hidden = false;
    }
    const lag = length(F.offset(axes, aim));
    if (camera !== "orbit" && el("hold").value === "free" && lag > 0.4 * rad) {
      const [ax, ay] = project(aim);
      const u = clamp(ax, 28, width - 28);
      const w = clamp(ay, top + 32, Math.max(y, lowerEdge - 16));
      const cyan = "#82ebff";
      g.save();
      g.setLineDash([4, 5]);
      line(g, nx, ny, u, w, "#82ebffab", 1.5);
      g.setLineDash([]);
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
    // Keep the diamond on the beacon, but reserve space for FWD when
    // tracking it. Put the text outside the wing on the nearer side.
    const nearNose =
      camera === "chase" && Math.abs(ty - ny) < 48 && Math.abs(tx - nx) < 130;
    const side =
      tx > width - 140 || (nearNose && tx < nx - 24 && tx > 112) ? -1 : 1;
    const labelX = nearNose
      ? nx + side * Math.max(48, (tx - nx) * side + 23)
      : tx + side * 23;
    g.textAlign = side === 1 ? "left" : "right";
    g.fillStyle = color;
    g.font = "bold 13px monospace";
    g.fillText(beacons[selected].name.toUpperCase(), labelX, ty - 7);
    g.font = "12px monospace";
    g.fillStyle = "#fff";
    g.fillText(length(relative()).toFixed(1) + " ls", labelX, ty + 10);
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
      step(
        options.open || editing.open ? 0 : clamp((now - last) / 1000, 0, 0.08),
      );
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
