(() => {
  "use strict";
  const TAU = 2 * Math.PI,
    rad = TAU / 360;
  const clamp = (v, a, b) => Math.min(b, Math.max(v, a));
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const direction = (yaw, pitch) => [
    Math.sin(yaw) * Math.cos(pitch),
    Math.cos(yaw) * Math.cos(pitch),
    Math.sin(pitch),
  ];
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
  let layout,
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
    onMode: (id) => change(id, true),
    onAction: action,
  });
  const el = (id) => hud.root.getElementById(id),
    deck = hud.root.querySelector(".deck");
  const controls = new Set(),
    guide = el("guide");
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
    selected = index;
    el("target").textContent = beacons[index].name;
    targets.forEach((b, i) => b.setAttribute("aria-pressed", i === index));
  }
  const relative = () => diff(beacons[selected].pos, position);
  function change(id, push) {
    layout = id;
    deck.dataset.layout = id;
    hud.mode(id);
    document.title =
      id[0].toUpperCase() + id.slice(1) + " · Navigator cockpit preview";
    if (push) history.pushState(null, "", "../cockpit-" + id + "/");
    setMap("mini");
  }
  function resize() {
    if (mapMode === "split" && compactMap.matches) return setMap("full");
    width = mapMode === "split" ? innerWidth / 2 : innerWidth;
    sky.style.width = glass.style.width = width + "px";
    height = innerHeight;
    dpr = Math.min(devicePixelRatio, 2);
    glass.width = Math.round(width * dpr);
    glass.height = Math.round(height * dpr);
    unit = Math.max(width / 1600, height / 1050);
    sky.style.backgroundSize = 6400 * unit + "px " + 2048 * unit + "px";
  }
  function reset() {
    yaw = pitch = station = proper = 0;
    position = [0, 0, 0];
    momentum = scale(direction(-0.061, -0.032), 0.84);
    paused = false;
    rate = 1;
    trail = [position];
    select(0);
    clearInput();
  }
  function action(key) {
    switch (key) {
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
        yaw = azimuth(relative());
        pitch = elevation(relative());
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
  window.addEventListener("blur", clearInput);
  window.addEventListener("keydown", (e) => {
    if (guide.open || e.ctrlKey || e.altKey || e.metaKey) return;

    if (
      layout === "vector" &&
      (e.code === "KeyM" || (e.code === "Escape" && mapMode !== "mini"))
    ) {
      e.preventDefault();
      if (!e.repeat) toggleMap(e.code === "KeyM" && e.shiftKey);
      return;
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
    yaw = turn(yaw + ((drag.clientX - e.clientX) * TAU) / (6400 * unit));
    pitch = clamp(
      pitch + ((e.clientY - drag.clientY) * TAU) / (6400 * unit),
      -1.56,
      1.56,
    );
    drag = e;
  };
  glass.onlostpointercapture = () => (drag = null);
  window.onresize = resize;
  window.onpopstate = () =>
    change(
      location.pathname.match(/cockpit-(vector|relay|atlas)/)?.[1] ||
        document.body.dataset.layout,
      false,
    );

  function step(seconds) {
    const held = (k) => Number(controls.has(k));
    yaw = turn(yaw + seconds * (held("ArrowRight") - held("ArrowLeft")));
    pitch = clamp(
      pitch + seconds * (held("ArrowUp") - held("ArrowDown")),
      -1.56,
      1.56,
    );
    axes = [
      direction(yaw + Math.PI / 2, 0),
      direction(yaw, pitch + Math.PI / 2),
      direction(yaw, pitch),
    ];
    const braking = held("KeyB") || held("brake");
    const thrust = (held("KeyW") || held("power")) - held("KeyS");
    const dt = paused ? 0 : seconds * rate;
    // Apply station-frame force per unit mass to spatial four-velocity u = gamma * beta.
    const u0 = length(momentum);
    if (braking && u0)
      momentum = scale(momentum, Math.max(0, 1 - (dt * 0.9) / u0));
    else if (thrust)
      momentum = diff(momentum, scale(axes[2], -dt * 0.45 * thrust));
    const gamma = Math.hypot(1, ...momentum);
    const v = scale(momentum, 1 / gamma);
    position = diff(position, scale(v, -dt));
    station += dt;
    proper += dt / gamma;
    if (length(diff(position, trail.at(-1))) > 1) {
      trail.push(position);
      if (trail.length > 256) trail.shift();
    }
    const status = paused
      ? "Paused"
      : braking
        ? "Braking"
        : thrust
          ? "Thrust"
          : gamma === 1
            ? "At rest"
            : "Coasting";
    el("status").textContent = status;
    el("power").classList.toggle("lit", !!thrust);
    el("brake").classList.toggle("lit", !!braking);
    el("extra").textContent = "γ " + gamma.toFixed(3);
    const speed = length(v);
    hud.render({
      values: [speed.toFixed(3), proper.toFixed(1), station.toFixed(1)],
      attitude: {
        axes,
        velocity: v,
        target: relative(),
        thrust: !braking && thrust ? scale(axes[2], thrust) : null,
      },
      navigation:
        layout !== "relay"
          ? null
          : {
              title: "LOCAL RADAR",
              description: "Top-down map, nose up",
              draw: radar,
            },
    });
    if (layout !== "atlas" && mapMode !== "full") {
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
    if (layout !== "relay") chart();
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
  function radar(c) {
    c.clearRect(0, 0, 380, 264);
    const accent = layout === "relay" ? "#ffbd6f" : "#84ffe6";
    c.translate(190, 132);
    circle(c, 0, 0, 124, "#040f18ad", true);
    for (let i = 1; i <= 4; i++) circle(c, 0, 0, i * 31, accent + "62");
    for (let i = 0; i < 48; i++) {
      c.rotate(TAU / 48);
      line(c, 0, -124, 0, i % 6 === 0 ? 0 : -116, accent + "66", 1.8);
    }
    c.rotate(-yaw);
    const zoom = 108 / Math.max(10, length(relative()));
    for (const [i, b] of beacons.entries()) {
      const [x, y] = scale(diff(b.pos, position), zoom);
      if (Math.hypot(x, y) > 120) continue;
      if (i === selected) {
        line(c, 0, 0, x, -y, accent, 2);
        circle(c, x, -y, 11, accent);
      }
      circle(c, x, -y, 5, i === selected ? accent : "#fff", true);
    }
    ship(c, 0, 0, yaw, 16, "white");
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
    const mini = layout === "vector" && mapMode === "mini";
    const expanded = mapMode !== "mini";
    const pad = mini ? 13 : expanded ? Math.min(55, w / 5, h / 5) : 30;
    const z = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
    const xy = ([x, y]) => [
      w / 2 + z * (x - (x1 + x0) / 2),
      h / 2 - z * (y - (y1 + y0) / 2),
    ];
    const [cx, cy] = xy(position),
      [tx, ty] = xy(beacons[selected].pos);
    const grid = "#95c9ff28";
    const spacing = mini ? 18 : expanded ? 42 : 24;
    for (let x = cx % spacing; x < w; x += spacing) line(c, x, 0, x, h, grid);
    for (let y = cy % spacing; y < h; y += spacing) line(c, 0, y, w, y, grid);
    for (let r = spacing * 2; r < Math.hypot(w, h); r += spacing * 2)
      circle(c, cx, cy, r, grid);
    if (expanded) {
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
      yaw - Math.PI / 2 - half,
      yaw - Math.PI / 2 + half,
    );
    c.fill();
    c.setLineDash([5, 5]);
    line(c, cx, cy, tx, ty, "#ffcf7e", 1.5);
    c.setLineDash([]);
    for (let i = 1; i < trail.length; i++)
      line(c, ...xy(trail[i - 1]), ...xy(trail[i]), "#5fffe1", 2);
    for (const [i, b] of beacons.entries()) {
      const [x, y] = xy(b.pos),
        color = i === selected ? "#ffce81" : "#a6c5f2";
      markers[i] = [x, y];
      circle(c, x, y, mini ? 3 : 4, color, true);
      if (!mini || i === selected) circle(c, x, y, mini ? 6 : 9, color);
      if (mini) continue;
      c.font = expanded ? "bold 13px monospace" : "11px monospace";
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
    // The needle and readout only need repainting when the displayed value or theme changes.
    const stamp = layout + display;
    if (canvas.dataset.reading === stamp) return;
    canvas.dataset.reading = stamp;
    canvas.setAttribute("aria-label", label + " " + display);
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 400, 400);
    c.save();
    c.translate(200, 200);
    const vector = layout === "vector";
    const color = vector && id === "velocityDial" ? "#86f1dc" : "#ffc384",
      sweep = TAU * 0.74;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = vector ? "26px monospace" : "21px monospace";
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
        i / 50 <= value ? color : vector ? "#537083" : "#887461",
        i % 5 ? 2 : 4,
      );
      if (i % (vector ? 10 : 5) === 0 && (!vector || (i > 0 && i < 50))) {
        c.fillStyle = vector ? "#d7e6f2" : "#f9e6ce";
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
    line(c, 0, 22, 0, vector ? -106 : -153, vector ? color : "#ff783e", 6);
    circle(c, 0, 0, 13, color, true);
    c.restore();
    if (vector) {
      c.fillStyle = "#081725";
      c.fillRect(-91, 35, 182, 45);
    }
    c.fillStyle = vector ? "#f4faff" : "#fff2dc";
    c.font = vector ? "bold 40px monospace" : "bold 34px monospace";
    c.fillText(display, 0, vector ? 58 : 73);
    c.font = vector ? "bold 26px monospace" : "22px monospace";
    c.fillStyle = color;
    c.fillText(label, 0, 128);
    c.restore();
  }
  function windshield(v) {
    const x = width / 2,
      y = height / 2,
      px = (6400 * unit) / TAU;
    const top =
      height <= 560 ? 30 : width <= 810 && mapMode !== "split" ? 146 : 111;
    const accent = { vector: "#91ffe9", relay: "#ffc483", atlas: "#93dafa" }[
      layout
    ];
    const project = (p) => [
      x + turn(azimuth(p) - yaw) * px,
      y + (pitch - elevation(p)) * px,
    ];
    // Ease into the edge of the panoramic artwork at steep pitch.
    const limit = 1024 * unit - y;
    const offset = limit * Math.tanh((pitch * px) / limit);
    sky.style.backgroundPosition =
      x - 3200 * unit - yaw * px + "px " + (y - 1024 * unit + offset) + "px";
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    g.textBaseline = "middle";
    g.textAlign = "center";
    g.font = "12px monospace";
    g.shadowColor = "#020915";
    g.shadowBlur = 4;
    if (height > 560) {
      const span = Math.min(
          225,
          layout === "atlas" && width > 810 ? width * 0.17 : x - 36,
        ),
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
    if (layout === "vector" && width > 810 && height > 610) {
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
    const [a, b] = project(relative());
    const bottom =
      height <= 560
        ? 102
        : layout === "relay"
          ? Math.min(height * 0.43, 300)
          : 170;
    const left =
      layout === "atlas" && width > 810 && height > 560
        ? Math.min(340, width * 0.265) + width * 0.03 + 24
        : 28;
    const tx = clamp(a, left, width - 28),
      ty = clamp(b, top + 36, Math.max(y, height - bottom));
    const color = layout === "relay" ? "#ffba74" : "#ffd493";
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
      view: axes,
      project: (p) => scale(project(p), dpr),
      inset: 140 * dpr,
    });
  }
  reset();
  change(document.body.dataset.layout, false);
  hud.playback({ paused, rate });
  let last = performance.now();
  function frame(now) {
    if (!guide.open) step(clamp((now - last) / 1000, 0, 0.08));
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
