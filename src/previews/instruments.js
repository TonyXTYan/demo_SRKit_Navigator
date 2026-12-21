"use strict";
// Vector's saved layouts contain instrument IDs in reading order. The shared
// attitude ball and map keep their own renderers when moved along the rail.
function buildInstruments({ el, panel, deck, line, circle, ship }) {
  const TAU = 2 * Math.PI;
  const names = {
    timeDial: "Dual clock",
    accelDial: "Acceleration",
    fuelDial: "Fuel",
    thrustDial: "Thrust",
    wheelDial: "Reaction wheels",
    batteryDial: "Battery",
    powerDial: "Net power",
    residualDial: "Residual momentum",
    gasDial: "RCS gas",
    velocityDial: "Speed",
    compass: "Attitude ball",
    clockDial: "Clock rate",
    signalDial: "Doppler",
    targetDial: "Target",
    closingDial: "Closing speed",
    brakeDial: "Brake timer",
    plot: "Map",
  };
  const legacy = {
    timeDial: "readings",
    accelDial: "physics",
    velocityDial: "dials",
    compass: "compass",
    clockDial: "dials",
    signalDial: "physics",
    plot: "plot",
  };
  const stock = {
    Flight: [
      "timeDial",
      "batteryDial",
      "fuelDial",
      "velocityDial",
      "compass",
      "clockDial",
      "thrustDial",
      "wheelDial",
      "gasDial",
      "plot",
    ],
    Science: Object.keys(legacy),
    Systems: [
      "batteryDial",
      "powerDial",
      "velocityDial",
      "compass",
      "wheelDial",
      "residualDial",
      "gasDial",
      "plot",
    ],
    Tracking: [
      "timeDial",
      "velocityDial",
      "compass",
      "targetDial",
      "closingDial",
      "brakeDial",
      "plot",
    ],
    All: [
      "timeDial",
      "fuelDial",
      "thrustDial",
      "accelDial",
      "gasDial",
      "velocityDial",
      "compass",
      "batteryDial",
      "powerDial",
      "wheelDial",
      "residualDial",
      "targetDial",
      "clockDial",
      "signalDial",
      "closingDial",
      "brakeDial",
      "plot",
    ],
    Minimal: [],
  };
  const gauges = [
    "velocityDial",
    "accelDial",
    "fuelDial",
    "thrustDial",
    "wheelDial",
    "batteryDial",
    "powerDial",
    "residualDial",
    "gasDial",
    "clockDial",
    "signalDial",
    "closingDial",
    "brakeDial",
  ];
  const shapes = ["round", "square"];
  const styles = ["needle", "arc", "digital"];
  function profile(name, old) {
    const map =
      name === "Science" ? "sky" : name === "Tracking" ? "orbit" : "plan";
    // Older saves toggled pairs of instruments, so expand those switches once.
    const instruments = Array.isArray(old?.instruments)
      ? [...new Set(old.instruments.filter((k) => Object.hasOwn(names, k)))]
      : old
        ? Object.keys(legacy).filter((k) =>
            typeof old[legacy[k]] === "boolean"
              ? old[legacy[k]]
              : stock[name].includes(k),
          )
        : [...stock[name]];
    // Upgrade the old stock Flight row without rearranging a custom panel.
    if (
      name === "Flight" &&
      !old?.systemsVersion &&
      ((!old?.speedScale &&
        instruments.join() ===
          "timeDial,velocityDial,compass,clockDial,plot") ||
        (!old?.wheelVersion &&
          instruments.join() ===
            "timeDial,fuelDial,velocityDial,compass,clockDial,thrustDial,plot") ||
        instruments.join() ===
          "timeDial,fuelDial,velocityDial,compass,clockDial,thrustDial,wheelDial,plot")
    )
      instruments.splice(0, instruments.length, ...stock.Flight);
    const dialShapes = {};
    for (const id of Object.keys(names))
      if (shapes.includes(old?.shapes?.[id])) dialShapes[id] = old.shapes[id];
    const faces = {};
    for (const id of gauges)
      if (styles.includes(old?.faces?.[id])) faces[id] = old.faces[id];
    const grid = PanelGrid.read(instruments, old?.grid);
    return {
      grid,
      instruments,
      systemsVersion: 1,
      panelRows:
        grid && old.panelRows === "custom"
          ? "custom"
          : ["1", "2"].includes(old?.panelRows)
            ? old.panelRows
            : "auto",
      shapes: dialShapes,
      dialShape: shapes.includes(old?.dialShape)
        ? old.dialShape
        : name === "All"
          ? "square"
          : "round",
      minis: Array.isArray(old?.minis)
        ? Object.keys(names).filter((id) => old.minis.includes(id))
        : name === "All"
          ? gauges.filter((id) => id !== "velocityDial")
          : [],
      faces,
      reference: ["launch", "saved"].includes(old?.reference)
        ? old.reference
        : "station",
      speedScale: old?.speedScale === "linear" ? "linear" : "rapid",
      clockScale: old?.clockScale === "linear" ? "linear" : "log",
      map: ["plan", "orbit", "side", "sky"].includes(old?.map) ? old.map : map,
      style: styles.includes(old?.style)
        ? old.style
        : ["Tracking", "Systems", "All"].includes(name)
          ? "arc"
          : "needle",
    };
  }
  for (const id of Object.keys(names)) {
    if (el(id)) continue;
    const canvas = document.createElement("canvas");
    canvas.id = id;
    canvas.width = canvas.height = 400;
    canvas.setAttribute("aria-label", names[id]);
    panel.append(canvas);
  }
  const rows = {};
  let current, editor, visibleGrid;
  function repack(profile) {
    if (profile.panelRows === "custom") profile.panelRows = "auto";
    if (
      profile.grid &&
      Object.values(profile.grid).every((c) => c.w === c.h && c.w <= 2)
    )
      profile.grid = null;
  }
  function resizeCell(profile, id, w, h) {
    const { grid } = profile;
    if (!grid) return;
    const b = PanelGrid.bounds(grid);
    profile.grid = PanelGrid.change(
      grid,
      id,
      { w, h },
      Math.max(16, b.x + b.w + 2),
      Math.max(8, b.y + b.h + 2),
    );
  }
  const settings = [
    "reference",
    "speedScale",
    "clockScale",
    "panelRows",
    "dialShape",
  ];
  function bind(prefs, save) {
    const refresh = () => {
      apply(prefs());
      save();
    };
    editor = buildPanelEditor({
      el,
      panel,
      names,
      render: renderGrid,
      commit: (grid) => {
        if (grid) {
          const p = prefs();
          p.grid = grid;
          p.panelRows = "custom";
          p.instruments.sort(
            (a, b) => grid[a].y - grid[b].y || grid[a].x - grid[b].x,
          );
          p.minis = [
            ...p.minis.filter((k) => !grid[k]),
            ...p.instruments.filter((k) => grid[k].w === 1 && grid[k].h === 1),
          ];
        }
        refresh();
      },
    });
    el("editPanel").onclick = () =>
      el("preset").scrollIntoView({ block: "start" });
    for (const key of settings)
      el(key).onchange = () => {
        prefs()[key] = el(key).value;
        if (key === "panelRows") repack(prefs());
        refresh();
      };
    el("dialStyle").onchange = () => {
      prefs().style = el("dialStyle").value;
      refresh();
    };
    function move(id, at) {
      const order = prefs().instruments;
      if (!order.includes(id) || at < 0 || at >= order.length) return;
      order.splice(order.indexOf(id), 1);
      order.splice(at, 0, id);
      repack(prefs());
      refresh();
    }
    let dragged;
    for (const [id, title] of Object.entries(names)) {
      const row = (rows[id] = document.createElement("div"));
      row.className = "dialRow";
      row.innerHTML =
        '<input type="checkbox" id="show-' +
        id +
        '"><label for="show-' +
        id +
        '">' +
        title +
        "</label>";
      const toggle = row.firstChild;
      toggle.onchange = () => {
        const order = prefs().instruments;
        const p = prefs();
        if (toggle.checked) {
          order.push(id);
          if (p.grid) {
            const b = PanelGrid.bounds(p.grid);
            const n = p.minis.includes(id) ? 1 : 2;
            p.grid[id] = { x: 0, y: b.y + b.h, w: n, h: n };
            resizeCell(p, id, n, n);
          }
        } else {
          order.splice(order.indexOf(id), 1);
          if (p.grid) delete p.grid[id];
          if (!order.length) repack(p);
        }
        refresh();
        toggle.focus({ preventScroll: true });
      };
      function override(kind, setting, choices, fallback) {
        const menu = document.createElement("select");
        menu.id = kind + "-" + id;
        menu.setAttribute("aria-label", title + " " + kind);
        menu.innerHTML =
          '<option value="">' + fallback + "</option>" + el(choices).innerHTML;
        menu.onchange = () => {
          if (menu.value) prefs()[setting][id] = menu.value;
          else delete prefs()[setting][id];
          refresh();
        };
        return menu;
      }
      if (gauges.includes(id))
        row.append(override("face", "faces", "dialStyle", "Default"));
      const picker = document.createElement("span");
      picker.className = "shapePicker";
      picker.append(override("shape", "shapes", "dialShape", "Panel default"));
      row.append(picker);
      const mini = document.createElement("button");
      mini.id = "mini-" + id;
      mini.className = "miniToggle";
      mini.textContent = "Mini";
      mini.setAttribute("aria-label", title + " mini dial");
      mini.onclick = () => {
        const profile = prefs();
        profile.minis = profile.minis.includes(id)
          ? profile.minis.filter((other) => other !== id)
          : [...profile.minis, id];
        const n = profile.minis.includes(id) ? 1 : 2;
        resizeCell(profile, id, n, n);
        refresh();
      };
      row.append(mini);
      for (const delta of [-1, 1]) {
        const b = document.createElement("button");
        b.textContent = delta < 0 ? "↑" : "↓";
        b.title = "Move " + title + (delta < 0 ? " earlier" : " later");
        b.setAttribute("aria-label", b.title);
        b.onclick = () => {
          move(id, prefs().instruments.indexOf(id) + delta);
          (b.disabled ? toggle : b).focus({ preventScroll: true });
        };
        row.append(b);
      }
      row.ondragstart = (e) => {
        dragged = id;
        e.dataTransfer.setData("text/plain", id);
        e.dataTransfer.effectAllowed = "move";
      };
      row.ondragend = () => {
        dragged = null;
      };
      row.ondragover = (e) => {
        if (dragged && row.draggable) {
          e.preventDefault();
          row.classList.add("drop");
        }
      };
      row.ondragleave = () => row.classList.remove("drop");
      row.ondrop = (e) => {
        e.preventDefault();
        row.classList.remove("drop");
        if (dragged) move(dragged, prefs().instruments.indexOf(id));
        dragged = null;
      };
    }
  }
  function apply(profile) {
    current = profile;
    const { instruments: order, faces, style } = profile;
    panel.dataset.shape = profile.dialShape;
    el("arrangePanel").disabled = !order.length;
    deck.classList.toggle("hide-plot", !order.includes("plot"));
    for (const key of settings) el(key).value = profile[key];
    el("dialStyle").value = style;
    const ids = [
      ...order,
      ...Object.keys(names).filter((id) => !order.includes(id)),
    ];
    for (const id of ids) {
      const index = order.indexOf(id),
        on = index >= 0;
      const row = rows[id];
      if (id !== "plot") el(id).hidden = !on;
      const mini = profile.minis.includes(id);
      el(id).classList.toggle("miniDial", mini);
      const shape = row.querySelector(".shapePicker select");
      shape.disabled = !on;
      shape.value = profile.shapes[id] || "";
      const resolved = shape.value || profile.dialShape;
      el(id).dataset.shape = resolved;
      const picker = shape.parentElement;
      picker.dataset.shape = resolved;
      picker.classList.toggle("inherited", !shape.value);
      shape.title =
        names[id] +
        " · " +
        (shape.value ? "" : "Panel default · ") +
        (resolved === "square" ? "Rounded square" : "Circle");
      // Force dedicated faces and cached readings to repaint on layout edits.
      delete el(id).dataset.reading;
      row.draggable = on;
      row.firstChild.checked = on;
      const [size, before, after] = row.querySelectorAll("button");
      size.disabled = !on;
      size.setAttribute("aria-pressed", String(mini));
      const cell = profile.grid?.[id];
      size.textContent =
        cell && !mini && (cell.w !== 2 || cell.h !== 2)
          ? cell.w + "×" + cell.h
          : "Mini";
      before.disabled = index <= 0;
      after.disabled = !on || index === order.length - 1;
      if (gauges.includes(id)) {
        const menu = row.querySelector(":scope > select");
        menu.value = faces[id] || "";
        menu.disabled = !on;
      }
      const list = el("dialRows");
      const at = list.children[ids.indexOf(id)];
      if (at !== row) list.insertBefore(row, at || null);
    }
    arrange();
  }

  function position(id, x, y, w, h, mini) {
    const dial = el(id),
      side = Math.min(w, h);
    const face = mini || side < 96 ? (side < 60 ? "tiny" : "compact") : "full";
    const rect = w !== h;
    const aspect = w / h;
    if (dial.dataset.size !== face || dial.dataset.aspect !== String(aspect)) {
      dial.dataset.size = face;
      dial.dataset.aspect = aspect;
      dial.classList.toggle("rectDial", rect);
      delete dial.dataset.reading;
      if (dial.tagName === "CANVAS") {
        dial.width = Math.round(400 * Math.max(1, aspect));
        dial.height = Math.round(400 * Math.max(1, 1 / aspect));
      }
    }
    for (const [key, value] of Object.entries({ face: side, x, y, w, h }))
      dial.style.setProperty("--" + key, value + "px");
  }
  function renderGrid(grid, pitch, originX, originY) {
    const gap = Math.min(pitch - 1, 10, Math.max(2, Math.round(pitch * 0.1)));
    for (const [id, { x, y, w, h }] of Object.entries(grid)) {
      position(
        id,
        originX + x * pitch + gap / 2,
        originY + y * pitch + gap / 2,
        w * pitch - gap,
        h * pitch - gap,
        w === 1 && h === 1,
      );
    }
  }
  function arrange() {
    if (editor.dialog.open) return editor.fit();
    const split = deck.dataset.map === "split";
    const width = innerWidth / (split ? 2 : 1);
    const ids = current.instruments.filter((id) => !split || id !== "plot");
    const slots = [];
    let group;
    for (const id of ids) {
      if (!current.minis.includes(id)) slots.push([id]);
      else {
        if (!group || group.length === 4) slots.push((group = []));
        group.push(id);
      }
    }
    const count = slots.length;
    const wrap =
      current.panelRows === "auto"
        ? count > 3 && width / count < Math.min(128, innerHeight * 0.15)
        : current.panelRows === "2";
    const lines = count > 1 && wrap ? 2 : 1;
    panel.dataset.rows = lines;
    if (!count) {
      deck.style.setProperty("--panel-height", "0px");
      visibleGrid = {};
      return;
    }
    if (current.grid) {
      visibleGrid =
        current.panelRows === "custom"
          ? Object.fromEntries(ids.map((k) => [k, current.grid[k]]))
          : PanelGrid.pack(ids, current.grid, lines);
      const b = PanelGrid.bounds(visibleGrid);
      const maxHeight = Math.min(
        innerHeight * 0.31,
        innerHeight * 0.5 - (innerHeight <= 560 ? 80 : 155),
      );
      const pitch = Math.max(
        1,
        Math.floor(Math.min(108, (width * 0.97) / b.w, maxHeight / b.h)),
      );
      deck.style.setProperty("--panel-height", b.h * pitch + "px");
      renderGrid(visibleGrid, pitch, -(b.x + b.w / 2) * pitch, -b.y * pitch);
      return;
    }
    // Preserve existing layouts until an edit is committed. Also record
    // their mini-cell coordinates as the starting point for the editor.
    visibleGrid = {};
    const cols = Math.ceil(count / lines);
    const gap = Math.min(
      16,
      Math.floor(width * 0.012),
      Math.floor(width / cols / 10),
    );
    const maxHeight = innerHeight <= 560 ? 0.3 : lines === 2 ? 0.28 : 0.2;
    const size = Math.floor(
      Math.min(
        (width * 0.965 + gap) / cols - gap,
        (innerHeight * maxHeight + gap) / lines - gap,
        210,
      ),
    );
    const pitch = size + gap;
    const small = (size - Math.min(7, Math.ceil(size * 0.045))) / 2;
    deck.style.setProperty("--panel-height", lines * pitch - gap + "px");
    slots.forEach((slot, i) => {
      const row = Math.floor(i / cols),
        n = row ? count - cols : cols;
      const left = ((i % cols) - n / 2) * pitch + gap / 2;
      slot.forEach((id, j) => {
        const mini = current.minis.includes(id),
          side = mini ? small : size;
        const dx = j % 2,
          dy = Math.floor(j / 2);
        visibleGrid[id] = {
          x: 2 * (i % cols) + cols - n + dx,
          y: 2 * row + dy,
          w: mini ? 1 : 2,
          h: mini ? 1 : 2,
        };
        position(
          id,
          left + dx * (size - side),
          row * pitch + dy * (size - side),
          side,
          side,
          mini,
        );
      });
    });
  }
  function draw({
    speed,
    readout,
    speedText,
    frameName,
    rapidity,
    maxThrust,
    wheels,
    systems,
    engine,
    gamma,
    proper,
    station,
    obs,
    axes,
    offset,
    name,
    route,
  }) {
    const aux = engine.hull.systems;
    const net = systems.netKW;
    const residual = Math.min(1, Math.hypot(...systems.bias));
    const dumping = Math.hypot(...systems.jet) > 0;
    const power = (net > 0.05 ? "+" : "") + net.toFixed(1) + " kW";
    const a = obs.acceleration,
      d = obs.doppler;
    for (const id of current.instruments) {
      switch (id) {
        case "timeDial":
          timeDial(proper, station);
          break;
        case "velocityDial":
          dial(
            id,
            "SPEED",
            current.speedScale === "rapid" ? Math.tanh(rapidity / 2) : speed,
            readout + " c",
            "#86f1dc",
            current.speedScale === "rapid" ? "rapid" : "unit",
            frameName.toUpperCase(),
          );
          break;
        case "clockDial":
          dial(
            id,
            "CLOCK RATE",
            current.clockScale === "log" ? logRate(1 / gamma) : 1 / gamma,
            (1 / gamma).toFixed(3) + " ×",
            "#ffc384",
            current.clockScale === "log" ? "log" : "unit",
            frameName.toUpperCase(),
          );
          break;
        case "fuelDial":
          dial(
            id,
            "FUEL",
            obs.fuel,
            (100 * obs.fuel).toFixed(1) + "%",
            !obs.stopPoint || !obs.fuel
              ? "#ff8879"
              : obs.fuel < 0.15
                ? "#ffd289"
                : "#86f1dc",
            "percent",
            obs.fuelTonnes.toFixed(2) + " t",
            Math.min(1, obs.stopFuel),
          );
          break;
        case "thrustDial":
          dial(
            id,
            "THRUST",
            maxThrust ? obs.thrust / maxThrust : 0,
            engine.teranewtons(obs.thrust).toFixed(2) + " TN",
            "#91ccff",
            "percent",
            "MAX " + engine.teranewtons(maxThrust).toFixed(2),
          );
          break;
        case "batteryDial":
          dial(
            id,
            "BATTERY",
            systems.charge,
            (100 * systems.charge).toFixed(1) + "%",
            systems.offline || systems.charge < 0.15
              ? "#ff907e"
              : net >= 0
                ? "#86f1dc"
                : "#ffd08c",
            "percent",
            systems.offline ? "OFFLINE" : power,
            0.15,
          );
          break;
        case "powerDial": {
          const fullScale = 10 * aux.baseKW;
          const fraction = net / fullScale;
          dial(
            id,
            "NET POWER",
            0.5 + 0.5 * Math.max(-1, Math.min(1, fraction)),
            power,
            net >= 0 ? "#86f1dc" : "#ffad85",
            "signed",
            systems.online ? "GEN ON" : "GEN OFF",
            0,
            fullScale,
          );
          break;
        }
        case "residualDial":
          dial(
            id,
            "RESIDUAL",
            residual,
            Math.round(residual * 100) + "%",
            residual >= 0.995
              ? "#ff897d"
              : residual >= 0.8
                ? "#ffcb86"
                : "#c4acff",
            "percent",
            dumping
              ? "DUMPING"
              : systems.queued
                ? "QUEUED"
                : residual >= 0.995
                  ? "LIMIT"
                  : systems.autoDump
                    ? "AUTO"
                    : "MANUAL",
            0.8,
          );
          break;
        case "gasDial":
          dial(
            id,
            "RCS GAS",
            systems.gas,
            (systems.gas * aux.gasKg).toFixed(2) + " kg",
            !systems.gas ? "#ff897d" : dumping ? "#ffcb86" : "#92d6ff",
            "percent",
            dumping
              ? "DUMPING"
              : systems.queued
                ? "QUEUED"
                : systems.gas
                  ? Math.round(100 * systems.gas) + "%"
                  : "EMPTY",
          );
          break;
        case "wheelDial": {
          const rotor = engine.plus(systems.bias, wheels, -1);
          const load = Math.min(1, Math.hypot(...rotor));
          const magnitude = rotor.map(Math.abs);
          const axis = magnitude.indexOf(Math.max(...magnitude));
          const detail = systems.offline
            ? "OFFLINE"
            : residual >= 0.995 && load >= 0.995
              ? "LIMIT"
              : load < 0.005
                ? "IDLE"
                : ["YAW", "PITCH", "ROLL"][axis];
          dial(
            id,
            "WHEELS",
            load,
            Math.round(load * 100) + "%",
            residual >= 0.995 && load >= 0.995
              ? "#ff897d"
              : load > 0.995
                ? "#ffcb86"
                : "#c6acff",
            "percent",
            detail,
          );
          break;
        }
        case "accelDial":
          dial(
            id,
            "ACCEL",
            a / (1 + a),
            a.toFixed(2) + " c/s",
            "#cba8ff",
            "ratio",
          );
          break;
        case "signalDial":
          dial(
            id,
            "DOPPLER",
            d / (1 + d),
            d.toFixed(2) + " ×",
            d >= 1 ? "#81cfff" : "#ff897d",
            "ratio",
          );
          break;
        case "targetDial":
          targetDial(axes, offset, name, obs.range);
          break;
        case "closingDial": {
          const v = obs.closing;
          dial(
            id,
            "CLOSING",
            (v + 1) / 2,
            (v > 0 ? "+" : "") + speedText(v) + " c",
            v >= 0 ? "#89dcff" : "#ff9179",
            "signed",
          );
          break;
        }
        case "brakeDial": {
          if (!route.length && !obs.arrived) {
            dial(id, "NO PLAN", 0, "FUEL", "#ff8879", "time");
            break;
          }
          const leg = route.find((l) => l.kind === "Brake");
          const brake = leg && leg === route[0];
          const remaining = leg
            ? Math.max(0, (brake ? leg.end : leg.start).t - station)
            : 0;
          dial(
            id,
            !leg ? "AT BEACON" : brake ? "STOP IN" : "BRAKE IN",
            Math.min(1, remaining / 60),
            remaining.toFixed(1) + " s",
            !leg ? "#86f1dc" : remaining <= 3 ? "#ff907e" : "#d2b4ff",
            "time",
          );
          break;
        }
      }
    }
  }
  // Non-square instruments use the long axis for a scale and keep the
  // typography proportional. The drawing surface has 400 units on its short side.
  function strip(
    canvas,
    label,
    display,
    detail,
    color,
    value,
    signed = false,
    mark = 0,
  ) {
    const c = canvas.getContext("2d"),
      { width: w, height: h } = canvas;
    const wide = w > h;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.lineCap = "round";
    const x = wide ? w / 2 : w * 0.44;
    const max = wide ? w - 64 : 295;
    function text(str, y, size, tint) {
      c.font = "bold " + size + "px monospace";
      c.fillStyle = tint;
      c.fillText(str, x, y, max);
    }
    text(label, wide ? 71 : h * 0.22, wide ? 58 : 51, color);
    text(
      display,
      wide ? (detail ? 166 : 184) : h * 0.48,
      wide ? 114 : 95,
      "#f4faff",
    );
    if (detail) text(detail, wide ? 260 : h * 0.72, wide ? 49 : 48, "#b9d5e9");
    const xy = (t) =>
      wide ? [60 + t * (w - 120), 335] : [357, h - 60 - t * (h - 120)];
    const zero = signed ? 0.5 : 0;
    line(c, ...xy(0), ...xy(1), "#45647b99", 26);
    if (value !== zero) line(c, ...xy(zero), ...xy(value), color, 26);
    function tick(t, tint) {
      const [a, b] = xy(t);
      line(
        c,
        a - (wide ? 0 : 24),
        b - (wide ? 24 : 0),
        a + (wide ? 0 : 24),
        b + (wide ? 24 : 0),
        tint,
        9,
      );
    }
    if (signed) tick(0.5, "white");
    if (mark > 0) tick(mark, "#ffb447");
    circle(c, ...xy(value), 10, "#fff", true);
  }
  // Nose-relative bearing is unaffected by an independent exterior camera.
  function targetDial(axes, offset, name, range) {
    const canvas = el("targetDial");
    const [x, y, z] = axes.map((a) => VectorFlight.dot(a, offset));
    const angle = (Math.atan2(Math.hypot(x, y), z) * 360) / TAU;
    const bearing = Math.atan2(x, y);
    const at = range < 0.05;
    const label =
      name +
      " · " +
      range.toFixed(2) +
      " ls · " +
      (at ? "In range" : angle.toFixed(1) + "° off nose");
    const key = label + " · " + bearing.toFixed(3) + " rad";
    if (canvas.dataset.reading === key) return;
    canvas.dataset.reading = key;
    canvas.setAttribute("aria-label", label);
    const c = canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 200, 200);
    c.clearRect(-200, -200, 400, 400);
    c.textAlign = "center";
    c.textBaseline = "middle";
    const color = at || angle < 0.5 ? "#8cffe2" : z < 0 ? "#ff907e" : "#ffd088";
    if (canvas.width !== canvas.height) {
      strip(
        canvas,
        name.toUpperCase(),
        range.toFixed(1) + " ls",
        at
          ? "IN RANGE"
          : angle.toFixed(1) + "° " + (z < 0 ? "BEHIND" : "OFF NOSE"),
        color,
        angle / 180,
      );
      if (!at && angle >= 0.5) {
        const wide = canvas.width > canvas.height;
        ship(
          c,
          wide ? 65 : 174,
          wide ? 68 : canvas.height * 0.1,
          bearing,
          28,
          color,
        );
      }
      return;
    }
    const compact = canvas.dataset.size !== "full";
    for (let i = 0; i < 60; i += compact ? 5 : 1) {
      const a = (TAU * i) / 60,
        u = Math.sin(a),
        v = -Math.cos(a),
        r = i % 5 ? 178 : 162;
      line(
        c,
        188 * u,
        188 * v,
        r * u,
        r * v,
        i % 5 ? "#496983" : "#a4c4dc",
        i % 5 ? 2 : 4,
      );
    }
    circle(c, 0, 0, 149, "#89dbff56");
    if (!at && angle >= 0.5)
      ship(
        c,
        168 * Math.sin(bearing),
        -168 * Math.cos(bearing),
        bearing,
        26,
        color,
      );
    if (compact) {
      c.fillStyle = color;
      c.font = "bold 47px monospace";
      c.fillText(name.toUpperCase(), 0, -64, 214);
      c.fillStyle = "#f4faff";
      c.font = "bold 72px monospace";
      c.fillText(range.toFixed(1) + "ls", 0, 0, 286);
      c.fillStyle = color;
      c.font = "bold 48px monospace";
      c.fillText(at ? "HERE" : Math.round(angle) + "°", 0, 70);
      return;
    }
    c.fillStyle = color;
    c.font = "bold 32px monospace";
    c.fillText(name.toUpperCase(), 0, -78);
    c.fillStyle = "#f4faff";
    c.font = "bold 56px monospace";
    c.fillText(range.toFixed(range < 10 ? 2 : 1) + " ls", 0, -15, 256);
    c.fillStyle = color;
    c.font = "bold 32px monospace";
    c.fillText(at ? "IN RANGE" : angle.toFixed(1) + "°", 0, 44);
    c.font = "bold 24px monospace";
    c.fillText(at ? "TARGET" : z < 0 ? "BEHIND" : "OFF NOSE", 0, 88);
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
  function timeDial(proper, station) {
    const canvas = el("timeDial");
    const shipTime = elapsed(proper),
      stationTime = elapsed(station);
    const display = "Ship " + shipTime + " · Station " + stationTime;
    if (canvas.dataset.reading === display) return;
    canvas.dataset.reading = display;
    canvas.setAttribute("aria-label", display);
    if (canvas.width !== canvas.height) {
      const c = canvas.getContext("2d"),
        { width: w, height: h } = canvas;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      c.textBaseline = "middle";
      c.textAlign = "center";
      const wide = w > h;
      for (const [i, label, val, time, color] of [
        [0, "SHIP", shipTime, proper, "#86f1dc"],
        [1, "STATION", stationTime, station, "#ffc384"],
      ]) {
        const x = wide ? (w * (i + 0.5)) / 2 : w / 2,
          y = wide ? h / 2 : (h * (i + 0.5)) / 2;
        const span = wide ? w / 2 - 42 : w - 52;
        c.font = "bold 52px monospace";
        c.fillStyle = color;
        c.fillText(label, x, y - 82, span);
        c.font = "bold 90px monospace";
        c.fillStyle = "#fff";
        c.fillText(val, x, y, span);
        line(c, x - span / 2, y + 83, x + span / 2, y + 83, "#395469", 13);
        line(
          c,
          x - span / 2,
          y + 83,
          x - span / 2 + (span * (time % 60)) / 60,
          y + 83,
          color,
          13,
        );
      }
      return;
    }
    const c = canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 200, 200);
    c.clearRect(-200, -200, 400, 400);
    c.textAlign = "center";
    c.textBaseline = "middle";
    const compact = canvas.dataset.size !== "full";
    for (let i = 0; !compact && i < 60; i++) {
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
      if (compact) {
        c.font = "bold 50px monospace";
        c.fillStyle = color;
        c.fillText(label, 0, y < 0 ? -118 : 35, 218);
        c.font = "bold 75px monospace";
        c.fillStyle = "#f4faff";
        c.fillText(text, 0, y < 0 ? -50 : 100, y < 0 ? 305 : 258);
        continue;
      }
      c.font = "bold 27px monospace";
      c.fillStyle = color;
      c.fillText(label, 0, y - 23);
      c.font = "bold 48px monospace";
      c.fillStyle = "#f4faff";
      c.fillText(text, 0, y + 19, 236);
    }
  }
  // Use the whole widget for the reading. Tiny faces omit secondary text
  // and graduations, retaining the warning mark and the signed zero point.
  const shortLabels = {
    "CLOCK RATE": "RATE",
    "NET POWER": "POWER",
    "RCS GAS": "RCS",
    BATTERY: "BATT",
    RESIDUAL: "RESID",
    "BRAKE IN": "BRAKE",
    "STOP IN": "STOP",
    "AT BEACON": "HERE",
    CLOSING: "CLOSE",
  };
  function compactDial(c, style, label, value, display, color, signed, mark) {
    const square = c.canvas.dataset.shape === "square";
    const tiny = c.canvas.dataset.size === "tiny";
    const zero = signed ? 0.5 : 0;
    const text = display.replace(/ /g, "").replace(/(\.0)0(?=[^0-9])/, "$1");
    c.lineCap = "round";
    if (square || style === "digital") {
      const half = square ? 140 : 113;
      const x = (t) => (2 * t - 1) * half;
      const y = square ? 113 : 88;
      line(c, -half, y, half, y, "#42596b", 22);
      if (value !== zero) line(c, x(zero), y, x(value), y, color, 22);
      if (signed) line(c, 0, y - 15, 0, y + 15, "#fff", 6);
      if (mark > 0) line(c, x(mark), y - 20, x(mark), y + 20, "#ffb447", 9);
      if (style === "needle")
        line(c, x(value), y - 23, x(value), y + 23, "#fff", 10);
    } else {
      const angle = (t) => -Math.PI / 2 + (t - 0.5) * TAU * 0.77;
      for (const [from, to, tint] of [
        [0, 1, "#42596b"],
        [zero, value, color],
      ]) {
        c.beginPath();
        c.arc(0, 0, 178, angle(from), angle(to), to < from);
        c.strokeStyle = tint;
        c.lineWidth = 20;
        c.stroke();
      }
      const tick = (t, tint) => {
        const x = Math.cos(angle(t)),
          y = Math.sin(angle(t));
        line(c, x * 145, y * 145, x * 193, y * 193, tint, 11);
      };
      if (signed) tick(0.5, "#fff");
      if (mark > 0) tick(mark, "#ffb447");
      if (style === "needle") tick(value, "#fff");
    }
    c.fillStyle = color;
    c.font = tiny ? "bold 70px monospace" : "bold 53px monospace";
    c.fillText(
      shortLabels[label] || label,
      0,
      square ? -89 : -63,
      square ? 337 : 264,
    );
    c.fillStyle = "#f4faff";
    c.font = "bold 94px monospace";
    c.fillText(text, 0, 13, square ? 364 : 309);
  }
  const logRate = (x) => Math.log1p(99 * x) / Math.log(100);
  function dial(
    id,
    label,
    value,
    display,
    color,
    scale = "unit",
    detail = "",
    mark = 0,
    tickMultiplier = 1,
  ) {
    const canvas = el(id);
    const style = current.faces[id] || current.style;
    const key = [
      style,
      label,
      display,
      detail,
      color,
      scale,
      value.toFixed(4),
      mark.toFixed(4),
      tickMultiplier,
    ].join(" ");
    if (canvas.dataset.reading === key) return;
    canvas.dataset.reading = key;
    canvas.setAttribute("aria-label", label + " " + display + " " + detail);
    if (canvas.width !== canvas.height) {
      strip(
        canvas,
        label,
        display,
        detail,
        color,
        value,
        scale === "signed",
        mark,
      );
      return;
    }
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 400, 400);
    c.save();
    c.translate(200, 200);

    const sweep = TAU * 0.74;
    c.textAlign = "center";
    c.textBaseline = "middle";
    if (canvas.dataset.size !== "full") {
      compactDial(
        c,
        style,
        label,
        value,
        display,
        color,
        scale === "signed",
        mark,
      );
      c.restore();
      return;
    }
    if (detail) {
      c.font = "bold 26px monospace";
      c.fillStyle = "#bbe1f6";
      c.fillText(
        detail,
        0,
        style === "needle" ? 98 : style === "arc" ? 54 : 119,
        200,
      );
    }
    if (mark > 0) {
      const a = (mark - 0.5) * sweep;
      const x = Math.sin(a),
        y = -Math.cos(a);
      if (style === "digital")
        line(c, 250 * (mark - 0.5), 52, 250 * (mark - 0.5), 65, "#ffb447", 6);
      else line(c, 144 * x, 144 * y, 197 * x, 197 * y, "#ffb447", 9);
    }
    if (style !== "needle") {
      const start = -Math.PI / 2 - sweep / 2;
      const end = start + sweep * value;
      const origin = scale === "signed" ? -Math.PI / 2 : start;
      if (style === "arc") {
        c.lineCap = "round";
        for (const [a, b, tint, thickness] of [
          [start, start + sweep, "#65849b56", 21],
          [origin, end, color, 21],
        ]) {
          c.beginPath();
          c.arc(0, 0, 166, a, b, b < a);
          c.strokeStyle = tint;
          c.lineWidth = thickness;
          c.stroke();
        }
        circle(c, 166 * Math.cos(end), 166 * Math.sin(end), 8, "#fff", true);
        for (let i = 0; i <= 20; i++) {
          const a = start + (sweep * i) / 20,
            x = Math.cos(a),
            y = Math.sin(a);
          line(
            c,
            x * 140,
            y * 140,
            x * (i % 5 ? 134 : 121),
            y * (i % 5 ? 134 : 121),
            "#95b1c4",
            3,
          );
        }
        c.fillStyle = color;
        c.font = "bold 29px monospace";
        c.fillText(label, 0, 116, 211);
        c.fillStyle = "#f4faff";
        c.font = "bold 61px monospace";
        c.fillText(display, 0, 1, 252);
      } else {
        circle(c, 0, 0, 178, color + "66");
        c.fillStyle = color;
        c.font = "bold 30px monospace";
        c.fillText(label, 0, -87, 228);
        c.font = "bold 80px monospace";
        c.fillText(display, 0, -5, 298);
        for (let i = 0; i < 28; i++) {
          const t = (i + 0.5) / 28;
          c.fillStyle =
            t >= Math.min(value, scale === "signed" ? 0.5 : 0) &&
            t <= Math.max(value, scale === "signed" ? 0.5 : 0)
              ? color
              : "#3b5365";
          c.fillRect(-125 + 9 * i, 68, 6, 23);
        }
        if (scale === "signed") line(c, 0, 62, 0, 97, "#ffffff", 3);
      }
      c.restore();
      return;
    }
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
    const ticks = {
      unit: [0.2, 0.4, 0.6, 0.8],
      rapid: [0.3, 0.6, 0.8, 0.95, 0.99],
      log: [0.01, 0.03, 0.1, 0.3, 0.6],
      percent: [20, 40, 60, 80],
      ratio: [0.25, 0.5, 1, 2, 4],
      signed: [-0.8, -0.4, 0, 0.4, 0.8],
      time: [10, 20, 30, 40, 50],
    };
    for (const n of ticks[scale]) {
      const t =
        scale === "rapid"
          ? Math.tanh(Math.atanh(n) / 2)
          : scale === "log"
            ? logRate(n)
            : scale === "percent"
              ? n / 100
              : scale === "ratio"
                ? n / (1 + n)
                : scale === "signed"
                  ? (1 + n) / 2
                  : scale === "time"
                    ? n / 60
                    : n;
      const a = sweep * (t - 0.5);
      line(
        c,
        151 * Math.sin(a),
        -151 * Math.cos(a),
        180 * Math.sin(a),
        -180 * Math.cos(a),
        t <= value ? color : "#9eb6cc",
        4,
      );
      c.fillStyle = "#d7e6f2";
      c.fillText(
        String(n * tickMultiplier).replace(/^0\./, "."),
        128 * Math.sin(a),
        -128 * Math.cos(a),
        54,
      );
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
    circle(c, 0, -157, 7, color, true);
    circle(c, 0, 0, 13, color, true);
    c.restore();
    c.fillStyle = "#081725";
    c.fillRect(-102, 35, 204, 45);
    c.fillStyle = "#f4faff";
    c.font = "bold 40px monospace";
    c.fillText(display, 0, 58, 202);
    c.font = "bold 26px monospace";
    c.fillStyle = color;
    c.fillText(label, 0, detail ? 137 : 128);
    c.restore();
  }
  return {
    profile,
    apply,
    arrange,
    bind,
    draw,
    edit: () => editor.open(visibleGrid),
  };
}
