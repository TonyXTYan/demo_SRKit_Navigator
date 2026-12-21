"use strict";
// Distance maps project the same station-frame points and predicted legs.
// The star chart is angular, centered on the hull even in an exterior view.
function buildCharts({ el, beacons, select, line, circle, ship }) {
  const F = VectorFlight,
    TAU = Math.PI * 2,
    rad = TAU / 360;
  const diff = (a, b) => F.plus(a, b, -1);
  const length = (v) => Math.hypot(...v);
  const canvas = el("chart");
  const hints = {
    plan: "North up · XY",
    orbit: "Drag to rotate · ΔZ in ls",
    side: "Ahead → · Height ↑",
    sky: "Nose · 90° ring · Aft rim",
  };
  let style, spin, tilt, drag;
  let stars,
    selectedStar,
    starPixels = [],
    markers = [];
  function reset() {
    spin = -32 * rad;
    tilt = 31 * rad;
  }
  reset();
  el("recenter").onclick = reset;
  function setStyle(value) {
    style = value;
    drag = null;
    el("plot").dataset.style = value;
    el("mapHint").textContent = hints[value];
    el("openMap").querySelector("span").textContent = {
      plan: "MAP",
      orbit: "3D",
      side: "SIDE",
      sky: "SKY",
    }[value];
    canvas.setAttribute(
      "aria-label",
      el("projection").selectedOptions[0].text + " · " + hints[value],
    );
    if (style === "sky" && !stars) loadStars();
  }
  canvas.onpointerdown = (e) => {
    if (style !== "orbit" || !e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, spin, tilt, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    spin = drag.spin - dx * 0.009;
    tilt = Math.max(-85 * rad, Math.min(85 * rad, drag.tilt - dy * 0.009));
  };
  canvas.onpointercancel = () => (drag = null);
  function closest(points, e, limit) {
    let hit = -1;
    points.forEach(([x, y], i) => {
      const d = Math.hypot(x - e.offsetX, y - e.offsetY);
      if (d < limit) {
        limit = d;
        hit = i;
      }
    });
    return hit;
  }
  canvas.onclick = (e) => {
    if (drag?.moved) {
      drag = null;
      return;
    }
    const hit = closest(markers, e, style === "sky" ? 12 : 21);
    if (hit !== -1) select(hit);
    else if (style === "sky" && stars?.length) {
      const i = closest(starPixels, e, 12);
      selectedStar = stars[i];
      el("starPick").textContent = selectedStar
        ? [selectedStar.name, selectedStar.distance + " ly", selectedStar.type]
            .filter(Boolean)
            .join(" · ")
        : "Tap a star to inspect";
    }
  };
  async function loadStars() {
    stars = [];
    el("starPick").textContent = "Loading stars…";
    try {
      const response = await fetch("../cockpit-assets/stars.json");
      if (!response.ok) throw new Error("Star catalog unavailable");
      const data = await response.json();
      stars = data.stars
        .filter((row) => row[3] <= 5)
        .sort((a, b) => a[3] - b[3])
        .map(([l, b, distance, mag, ci, , name, id, type]) => ({
          dir: F.direction(l * rad, b * rad),
          distance,
          name: name || id,
          type,
          mag,
          color:
            ci > 1.1
              ? "#ffc693"
              : ci > 0.55
                ? "#ffe9c7"
                : ci < 0.05
                  ? "#a4c9ff"
                  : "#deeeff",
        }));
      el("starPick").textContent = "Tap a star to inspect";
    } catch {
      stars = null;
      el("starPick").textContent = "Catalog offline · Beacons only";
    }
  }

  // Cache the all-sky field while attitude is fixed. Catalog stars are distant
  // reference directions. Local stations use the actual displacement each frame.
  const field = document.createElement("canvas");
  let fieldKey;
  function skyPoint(axes, cx, cy, r, v) {
    const x = F.dot(axes[0], v),
      y = F.dot(axes[1], v),
      z = F.dot(axes[2], v);
    const lateral = Math.hypot(x, y);
    const radius = (r * Math.atan2(lateral, z)) / Math.PI;
    if (lateral < 1e-12) return [cx + radius, cy];
    return [cx + (radius * x) / lateral, cy - (radius * y) / lateral];
  }
  function starField(c, axes, cx, cy, r, mini, dpr, points) {
    const project = (v) => skyPoint(axes, cx, cy, r, v);
    const key = [
      canvas.width,
      canvas.height,
      mini,
      dpr,
      r,
      ...axes.flat(),
      stars?.length,
    ].join(",");
    if (key !== fieldKey) {
      fieldKey = key;
      if (field.width !== canvas.width || field.height !== canvas.height) {
        field.width = canvas.width;
        field.height = canvas.height;
      }
      const g = field.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, 2 * cx, 2 * cy);
      const halo = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      halo.addColorStop(0, "#14334a");
      halo.addColorStop(0.5, "#081d32");
      halo.addColorStop(1, "#040b17");
      circle(g, cx, cy, r, halo, true);
      for (let i = 0; i < 12; i++) {
        const a = (TAU * i) / 12;
        line(
          g,
          cx,
          cy,
          cx + r * Math.sin(a),
          cy - r * Math.cos(a),
          "#9acaff22",
        );
      }
      for (let i = 1; i <= 6; i++)
        circle(g, cx, cy, (r * i) / 6, i % 3 ? "#9ecfff25" : "#87e5ff88");
      starPixels = [];
      for (const star of stars || []) {
        if (mini && star.mag > 2.8) break;
        const [x, y] = project(star.dir);
        starPixels.push([x, y]);
        g.globalAlpha = Math.min(1, 1.22 - star.mag * 0.15);
        circle(
          g,
          x,
          y,
          Math.max(0.6, 2.2 - star.mag * 0.35) * (mini ? 0.55 : 1),
          star.color,
          true,
        );
        if (!mini && star.mag < 1.3)
          circle(g, x, y, 5, star.color + "25", true);
      }
      g.globalAlpha = 1;
      if (!mini) {
        g.fillStyle = "#8cc4dc";
        g.font = "11px monospace";
        g.fillText("90°", cx + 5, cy - r * 0.5 - 5);
        g.fillText("UP", cx - 6, cy - r - 6);
      }
    }
    c.drawImage(field, 0, 0, canvas.width / dpr, canvas.height / dpr);
    if (mini || !stars?.length) return;
    const occupied = points.map(([x, y]) => [x - 46, y - 29, 92, 41]);
    occupied.push([cx - 14, cy - 14, 28, 28], [cx, cy - r * 0.5 - 18, 30, 18]);
    const labels = stars.slice(0, r < 140 ? 4 : 23);
    if (selectedStar) labels.unshift(selectedStar);
    c.font = "12px monospace";
    c.textAlign = "left";
    for (const star of new Set(labels)) {
      const [x, y] = project(star.dir),
        picked = star === selectedStar;
      if (picked) circle(c, x, y, 7, "#85ffdf");
      const width = c.measureText(star.name).width;
      const left = x + width + 12 < 2 * cx ? x + 8 : x - width - 8,
        top = y - 9;
      if (
        !picked &&
        occupied.some(
          ([a, b, w, h]) =>
            left < a + w && left + width > a && top < b + h && top + 16 > b,
        )
      )
        continue;
      occupied.push([left - 2, top, width + 4, 16]);
      c.fillStyle = picked ? "#85ffdf" : "#b0c9de";
      c.fillText(star.name, left, y + 4);
    }
  }
  function draw({
    engine,
    mapMode,
    dpr,
    position,
    axes,
    yaw,
    viewYaw,
    width,
    unit,
    trajectory,
    obs,
    route,
    station,
    trail,
    selected,
    targets,
  }) {
    const w = canvas.clientWidth,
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
    const mini = mapMode === "mini",
      radius = Math.min(w, h) / 2;
    const rectangle = mini && Math.abs(w - h) > 1;
    const orbit = style === "orbit",
      sky = style === "sky",
      side = style === "side";
    const right = side
      ? F.direction(yaw, 0)
      : orbit
        ? F.direction(spin + Math.PI / 2, 0)
        : [1, 0, 0];
    const up = side
      ? [0, 0, 1]
      : orbit
        ? F.direction(spin, Math.PI / 2 - tilt)
        : [0, 1, 0];
    const project = (v) => [F.dot(right, v), F.dot(up, v)];
    const rel = beacons.map((b) => diff(b.pos, position));
    const foot = rel.map(([x, y]) => [x, y, 0]);
    const points = [F.zero, ...rel, ...(orbit ? foot : [])].map(project);
    const bounds = (i) => {
      const a = points.map((p) => p[i]);
      return [Math.min(...a), Math.max(...a)];
    };
    const [x0, x1] = bounds(0),
      [y0, y1] = bounds(1);
    const pad = Math.min(58, w / 5, h / 4);
    const range = Math.max(1, ...points.map(length));
    const z = rectangle
      ? Math.min(
          (w * 0.4) / Math.max(1, Math.abs(x0), Math.abs(x1)),
          (h * 0.4) / Math.max(1, Math.abs(y0), Math.abs(y1)),
        )
      : mini
        ? (radius * 0.63) / range
        : Math.min(
            (w - 2 * pad) / Math.max(1, x1 - x0),
            (h - 2 * pad) / Math.max(1, y1 - y0),
          );
    const cx = mini || sky ? w / 2 : w / 2 - (z * (x0 + x1)) / 2;
    const cy = mini || sky ? h / 2 : h / 2 + (z * (y0 + y1)) / 2;
    const xy = (p) => {
      const [x, y] = project(diff(p, position));
      return [cx + z * x, cy - z * y];
    };
    if (mini && !rectangle) {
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
    if (sky) {
      const r = mini ? radius * 0.795 : Math.max(1, radius - 22);
      markers = rel.map((v) => skyPoint(axes, cx, cy, r, v));
      starField(c, axes, cx, cy, r, mini, dpr, markers);
    } else {
      markers = beacons.map((b) => xy(b.pos));
      const spacing = mini ? radius * 0.2 : 42;
      if (orbit) {
        const sin = Math.sin(tilt);
        const extent = Math.hypot(w, h);
        // Project lines parallel to the actual station axes, including at
        // negative elevations. Fade the grid as it turns edge-on.
        const plane = (x, y) => [
          cx + x * right[0] + y * right[1],
          cy - x * up[0] - y * up[1],
        ];
        c.globalAlpha = Math.min(1, Math.abs(sin) * 4);
        for (
          let i = -Math.ceil(extent / spacing);
          i <= Math.ceil(extent / spacing);
          i++
        ) {
          const d = i * spacing;
          line(
            c,
            ...plane(d, -extent),
            ...plane(d, extent),
            i ? grid : "#9fffe475",
          );
          line(
            c,
            ...plane(-extent, d),
            ...plane(extent, d),
            i ? grid : "#ffad9860",
          );
        }
        c.globalAlpha = 1;
        for (let r = spacing * 2; r < extent; r += spacing * 2) {
          c.beginPath();
          c.ellipse(cx, cy, r, r * Math.abs(sin), 0, 0, TAU);
          c.strokeStyle = "#80caff45";
          c.lineWidth = 1;
          c.stroke();
        }
        for (const [i, v] of foot.entries()) {
          const base = xy(F.plus(position, v));
          const color = selected === i ? "#ffd28c" : "#9fbddc";
          c.setLineDash([3, 3]);
          line(c, ...base, ...markers[i], color);
          c.setLineDash([]);
          circle(c, ...base, mini ? 2 : 4, color);
        }
        if (!mini) {
          c.font = "bold 11px monospace";
          c.textAlign = "center";
          for (const [label, v, color] of [
            ["X", [1, 0, 0], "#ff9e8c"],
            ["Y", [0, 1, 0], "#8afadd"],
            ["Z", [0, 0, 1], "#91c5ff"],
          ]) {
            const [dx, dy] = project(v);
            line(c, 48, 48, 48 + dx * 28, 48 - dy * 28, color, 1.6);
            c.fillStyle = color;
            c.fillText(label, 48 + dx * 37, 52 - dy * 37);
          }
        }
      } else {
        for (let x = cx % spacing; x < w; x += spacing)
          line(c, x, 0, x, h, grid);
        for (let y = cy % spacing; y < h; y += spacing)
          line(c, 0, y, w, y, grid);
        for (let r = spacing * 2; r < Math.hypot(w, h); r += spacing * 2)
          circle(c, cx, cy, r, grid);
        if (side) {
          line(c, 0, cy, w, cy, "#94d2f488");
          line(c, cx, 0, cx, h, "#94d2f488");
        }
      }
      if (!mini) {
        const step = 10 ** Math.floor(Math.log10(96 / z));
        const distance = Math.floor(96 / z / step) * step;
        c.fillStyle = "#afd3e4";
        c.font = "12px monospace";
        c.textAlign = "left";
        c.fillText(distance + " ls", 10, h - 18);
        line(c, 10, h - 10, 10 + distance * z, h - 10, c.fillStyle, 2);
      }
      if (style === "plan") {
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
      }
      if (trajectory) {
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
              engine.sample(route, begin + ((leg.end.t - begin) * i) / steps).p,
            );
            line(c, ...prev, ...pt, "#c8a0ff", mini ? 1 : 2);
            prev = pt;
          }
          if (!mini && leg.kind === "Coast")
            circle(c, ...prev, 5, "#ffc579", true);
        }
        if (!mini) {
          if (obs.stopPoint) circle(c, ...xy(obs.stopPoint), 6, "#ff8e73");
          if (obs.closestTime > 0) circle(c, ...xy(obs.nearest), 4, "#89e8fc");
        }
      }
      for (let i = 1; i < trail.length; i++)
        line(c, ...xy(trail[i - 1]), ...xy(trail[i]), "#5fffe1", 2);
    }
    const [dx, dy] = project(axes[2]);
    if (sky) {
      const span = mini ? 4 : 11;
      line(c, cx - span, cy, cx + span, cy, "#87fff1", 2);
      line(c, cx, cy - span, cx, cy + span, "#87fff1", 2);
    } else
      ship(
        c,
        cx,
        cy,
        Math.atan2(dx, dy),
        mini ? Math.min(8, radius * 0.115) : 11,
        "#83f4ff",
      );
    const occupied = markers.map(([x, y]) => [x - 10, y - 10, 20, 20]);
    occupied.push([cx - 10, cy - 10, 20, 20]);
    // Place the active label first. At conjunction, leave the others
    // selectable in the route list instead of drawing overlapping names.
    const indices = beacons
      .map((_, i) => i)
      .sort((i, j) => (j === selected) - (i === selected));
    for (const i of indices) {
      const b = beacons[i];
      const [x, y] = markers[i],
        color = i === selected ? "#ffce81" : "#a6c5f2";

      circle(c, x, y, mini ? Math.min(3, radius * 0.045) : 4, color, true);
      if (!mini || i === selected)
        circle(c, x, y, mini ? Math.min(6, radius * 0.09) : 9, color);
      if (mini && !(rectangle && w >= 190 && h >= 110 && i === selected))
        continue;
      targets[i].querySelector("output").textContent =
        length(diff(b.pos, position)).toFixed(1) + " ls";

      const compact = h < 245,
        tall = orbit || side;
      const labelWidth = compact ? 60 : 76,
        labelHeight = tall ? 32 : 17;
      const offset = rel[i][2] >= 0 || sky ? -1 : 1;
      const left = Math.max(0, Math.min(w - labelWidth, x - labelWidth / 2));
      const candidates = [offset, -offset].map((sign) => [
        left,
        sign < 0 ? y - labelHeight - 12 : y + 12,
      ]);
      candidates.push(
        [x + 13, y - labelHeight / 2],
        [x - 13 - labelWidth, y - labelHeight / 2],
      );
      if (sky) candidates.push([left, y - labelHeight - 35], [left, y + 35]);
      const place = candidates.find(
        ([x, y]) =>
          x >= 0 &&
          x + labelWidth <= w &&
          y >= 0 &&
          y + labelHeight <= h &&
          !occupied.some(
            ([a, b, w, h]) =>
              x < a + w &&
              x + labelWidth > a &&
              y < b + h &&
              y + labelHeight > b,
          ),
      );
      if (!place) continue;
      occupied.push([...place, labelWidth, labelHeight]);
      const [lx, ly] = place;
      if (sky && Math.abs(ly + labelHeight / 2 - y) > 35)
        line(c, x, y + Math.sign(ly - y) * 10, x, ly + labelHeight / 2, color);
      c.fillStyle = "#051020dc";
      c.beginPath();
      c.roundRect(lx, ly, labelWidth, labelHeight, 5);
      c.fill();
      c.textAlign = "center";
      c.fillStyle = color;
      c.font = compact ? "bold 11px monospace" : "bold 13px monospace";
      c.fillText(b.name, lx + labelWidth / 2, ly + 13);
      if (tall) {
        const dz = rel[i][2];
        c.font = compact ? "10px monospace" : "11px monospace";
        c.fillText(
          "ΔZ " + (dz >= 0 ? "+" : "") + dz.toFixed(1),
          lx + labelWidth / 2,
          ly + 26,
          labelWidth - 4,
        );
      }
    }
    if (mini && !rectangle) {
      c.restore();
      circle(c, cx, cy, radius * 0.83, "#628397aa");
    }
  }
  return { draw, setStyle };
}
