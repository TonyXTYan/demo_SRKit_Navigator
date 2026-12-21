"use strict";
// Coordinates and spans are in mini cells. Packing is deterministic so a drag
// preview can always be recalculated from its start, including on reversal.
const PanelGrid = (() => {
  const limit = 8;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(n, lo));
  const overlap = (a, b) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function bounds(grid) {
    const cells = Object.values(grid);
    const x = Math.min(...cells.map((c) => c.x));
    const y = Math.min(...cells.map((c) => c.y));
    const w = Math.max(...cells.map((c) => c.x + c.w)) - x;
    const h = Math.max(...cells.map((c) => c.y + c.h)) - y;
    return { x, y, w, h };
  }
  function read(ids, grid) {
    if (!ids.length || !grid) return null;
    const clean = {};
    for (const id of ids) {
      const { x, y, w, h } = grid[id] || {};
      if (
        ![x, y, w, h].every(Number.isInteger) ||
        x < 0 ||
        y < 0 ||
        x > 200 ||
        y > 200 ||
        w < 1 ||
        h < 1 ||
        w > limit ||
        h > limit ||
        Object.values(clean).some((other) => overlap(other, grid[id]))
      )
        return null;
      clean[id] = { x, y, w, h };
    }
    return clean;
  }
  // Only corners or the boundaries of occupied rectangles can be the
  // closest legal origin. Use squared distance to break ties consistently.
  function place(grid, cell, cols, rows, packing = false) {
    const occupied = Object.values(grid);
    const { x, y, w, h } = cell;
    const xs = new Set([0, cols - w, x]),
      ys = new Set([0, rows - h, y]);
    for (const c of occupied) {
      xs.add(c.x + c.w).add(c.x - w);
      ys.add(c.y + c.h).add(c.y - h);
    }
    let best,
      score = Infinity;
    for (const top of ys)
      for (const left of xs) {
        if (left < 0 || left + w > cols || top < 0 || top + h > rows) continue;
        const d = packing
          ? top * cols + left
          : (left - x) ** 2 + (top - y) ** 2;
        const candidate = { x: left, y: top, w, h };
        if (d < score && !occupied.some((c) => overlap(c, candidate))) {
          best = candidate;
          score = d;
        }
      }
    return best;
  }
  function change(grid, id, update, cols, rows) {
    const old = grid[id];
    const cell = { ...old, ...update };
    cell.w = clamp(cell.w, 1, limit);
    cell.h = clamp(cell.h, 1, limit);
    cell.x = clamp(cell.x, 0, cols - cell.w);
    cell.y = clamp(cell.y, 0, rows - cell.h);
    const out = { ...grid, [id]: cell };
    const displaced = Object.keys(grid).filter(
      (k) => k !== id && overlap(grid[k], cell),
    );
    for (const k of displaced) delete out[k];
    for (const k of displaced) {
      const c = grid[k];
      const swap =
        c.w === old.w && c.h === old.h && cell.x === c.x && cell.y === c.y;
      const spot =
        place(out, swap ? old : c, cols, rows) ||
        place(out, c, cols, rows + Object.keys(grid).length * limit);
      out[k] = spot;
    }
    return out;
  }
  function pack(ids, grid, lines) {
    const area = ids.reduce((sum, k) => sum + grid[k].w * grid[k].h, 0);
    const height = Math.max(2 * lines, ...ids.map((k) => grid[k].h));
    const cols = Math.max(
      Math.ceil(area / height),
      ...ids.map((k) => grid[k].w),
    );
    const out = {};
    for (const id of ids) {
      const { w, h } = grid[id];
      // Prefer the first free cell in reading order, then grow to the right.
      const cell = { x: 0, y: 0, w, h };
      out[id] =
        place(out, cell, cols, height, true) ||
        place(out, cell, ids.length * limit, height, true);
    }
    return out;
  }
  return { read, change, pack, bounds, limit };
})();

function buildPanelEditor({ el, panel, names, render, commit }) {
  const dialog = el("panelEditor"),
    board = el("editGrid"),
    rail = panel.parentElement;
  const handles = el("tiles");
  const history = [];
  let grid, active, pitch, cols, rows, drag, overview;
  const same = (a, b) =>
    Object.keys(a).every((id) =>
      ["x", "y", "w", "h"].every((k) => a[id][k] === b[id][k]),
    );
  function paint() {
    board.style.setProperty("--cell", pitch + "px");
    board.classList.toggle("overview", pitch < 36);
    board.style.width = cols * pitch + "px";
    board.style.height = rows * pitch + "px";
    render(grid, pitch, 0, 0);
    for (const tile of handles.children) {
      const id = tile.dataset.dial;
      const { x, y, w, h } = grid[id];
      tile.style.left = x * pitch + "px";
      tile.style.top = y * pitch + "px";
      tile.style.width = w * pitch + "px";
      tile.style.height = h * pitch + "px";
      tile.setAttribute("aria-pressed", String(id === active));
      tile.setAttribute("aria-label", names[id] + ", " + w + " by " + h);
    }
    const { w, h } = grid[active];
    el("editChoice").value = active;
    el("cellsWide").value = w;
    el("cellsHigh").value = h;
    el("undoPanel").disabled = !history.length;
    for (const b of dialog.querySelectorAll("[data-span]"))
      b.setAttribute("aria-pressed", String(b.dataset.span === w + "x" + h));
  }
  function fit() {
    if (!dialog.open) return;
    const viewport = el("gridViewport");
    const zoom = el("fitGrid");
    const available = Math.floor(
      Math.min(
        (viewport.clientWidth - 16) / cols,
        (viewport.clientHeight - 16) / rows,
      ),
    );
    zoom.hidden = available >= 44;
    zoom.textContent = overview ? "Zoom in" : "Fit grid";
    pitch = Math.max(overview ? 8 : 44, Math.min(100, available));
    paint();
  }
  function reveal() {
    el("tile-" + active).scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }
  function edit(next, before = grid) {
    if (!same(before, next)) history.push(before);
    grid = next;
    const b = PanelGrid.bounds(grid);
    cols = Math.max(cols, b.x + b.w);
    rows = Math.max(rows, b.y + b.h);
    fit();
    reveal();
  }
  function change(patch) {
    edit(PanelGrid.change(grid, active, patch, cols, rows));
  }
  function open(initial) {
    overview = false;
    grid = initial;
    active = Object.keys(grid)[0];
    history.length = 0;
    const b = PanelGrid.bounds(grid);
    cols = Math.max(16, b.x + b.w + 2);
    rows = Math.max(8, b.y + b.h + 2);
    handles.replaceChildren();
    el("editChoice").replaceChildren();
    for (const id of Object.keys(grid)) {
      el("editChoice").add(new Option(names[id], id));
      const tile = document.createElement("button");
      tile.id = "tile-" + id;
      tile.dataset.dial = id;
      tile.title = names[id];
      tile.innerHTML = '<span class="grip" title="Drag to resize"></span>';
      tile.onclick = () => {
        active = id;
        paint();
      };
      tile.onkeydown = (e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        active = id;
        const dx =
          Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
        const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
        const { x, y, w, h } = grid[id];
        change(
          e.shiftKey ? { w: w + dx, h: h + dy } : { x: x + dx, y: y + dy },
        );
      };
      handles.append(tile);
    }
    board.prepend(panel);
    panel.inert = true;
    dialog.showModal();
    fit();
    el("gridViewport").scrollTo(0, 0);
  }
  function finish(save) {
    drag = null;
    dialog.close();
    panel.inert = false;
    rail.append(panel);
    commit(save && history.length ? grid : null);
  }
  handles.onpointerdown = (e) => {
    const tile = e.target.closest("[data-dial]");
    if (drag || !tile || !e.isPrimary || e.button !== 0) return;
    active = tile.dataset.dial;
    tile.setPointerCapture(e.pointerId);
    drag = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      grid,
      id: active,
      resize: e.target.classList.contains("grip"),
    };
    tile.classList.add("moving");
    paint();
  };
  function preview(e) {
    if (drag?.pointer !== e.pointerId) return;
    const { id, grid: start } = drag;
    const { x, y, w, h } = start[id];
    const dx = Math.round((e.clientX - drag.x) / pitch);
    const dy = Math.round((e.clientY - drag.y) / pitch);
    const next = PanelGrid.change(
      start,
      id,
      drag.resize ? { w: w + dx, h: h + dy } : { x: x + dx, y: y + dy },
      cols,
      rows,
    );
    if (!same(next, grid)) {
      grid = next;
      paint();
    }
  }
  handles.onpointermove = preview;
  handles.onpointerup = (e) => {
    if (drag?.pointer !== e.pointerId) return;
    preview(e);
    const start = drag.grid;
    el("tile-" + drag.id).classList.remove("moving");
    drag = null;
    edit(grid, start);
  };
  handles.onlostpointercapture = (e) => {
    if (drag?.pointer !== e.pointerId) return;
    el("tile-" + drag.id).classList.remove("moving");
    grid = drag.grid;
    drag = null;
    paint();
  };
  el("editChoice").onchange = (e) => {
    active = e.target.value;
    paint();
    reveal();
  };
  for (const [key, id] of [
    ["w", "cellsWide"],
    ["h", "cellsHigh"],
  ]) {
    for (let n = 1; n <= PanelGrid.limit; n++) el(id).add(new Option(n, n));
    el(id).onchange = (e) => change({ [key]: +e.target.value });
  }
  for (const b of dialog.querySelectorAll("[data-span]"))
    b.onclick = () => {
      const [w, h] = b.dataset.span.split("x").map(Number);
      change({ w, h });
    };
  el("fitGrid").onclick = () => {
    overview = !overview;
    fit();
    reveal();
  };
  el("tidyPanel").onclick = () => {
    const ids = Object.keys(grid).sort(
      (a, b) => grid[a].y - grid[b].y || grid[a].x - grid[b].x,
    );
    const packed = PanelGrid.pack(ids, grid, 2);
    edit(packed);
  };
  el("undoPanel").onclick = () => {
    if (history.length) {
      grid = history.pop();
      paint();
      reveal();
    }
  };
  el("cancelPanel").onclick = () => finish(false);
  el("savePanel").onclick = () => finish(true);
  dialog.oncancel = (e) => {
    e.preventDefault();
    finish(false);
  };
  return { open, fit, dialog };
}
