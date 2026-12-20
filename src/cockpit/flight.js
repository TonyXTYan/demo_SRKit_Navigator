// Full-screen flight UI. The host supplies named templates and simulation
// callbacks. No physics, renderer or coordinate chart is assumed here.
function mountFlightUI(
  host,
  {
    metrics = [],
    onMode = () => {},
    onAction = () => {},
    onSeek = () => {},
    styles = "",
    touch = false,
  } = {},
) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  if (root.childNodes.length) throw Error("Cockpit needs an empty shadow root");
  const style = document.createElement("style");
  style.textContent = css + "\n" + styles;
  const deck = document.createElement("div");
  deck.className = "deck";
  deck.innerHTML = shell;
  root.append(style, deck);
  const byId = (id) => root.querySelector("#" + id);
  for (const slot of root.querySelectorAll("[data-slot]")) {
    const source = host.querySelector(
      'template[data-content="' + slot.dataset.slot + '"]',
    );
    slot.replaceWith(source?.content.cloneNode(true) ?? "");
  }
  for (const svg of root.querySelectorAll("svg:not([viewBox])"))
    svg.setAttribute("viewBox", "0 0 24 24");
  const modes = root.querySelectorAll("[data-mode]");
  if (!modes.length) root.querySelector("nav").hidden = true;
  for (const id of ["settings", "fps", "steering"])
    byId(id).hidden = !byId("opt-title");
  byId("help").hidden = !byId("guide").querySelector("h1");
  byId("touch").hidden = !touch;
  byId("seek").oninput = (e) => onSeek(+e.target.value);
  root.querySelector(".dismiss").onclick = () => byId("options").close();
  byId("close").onclick = () => byId("guide").close();
  for (const b of modes) b.onclick = () => onMode(b.dataset.mode);
  for (const b of root.querySelectorAll("[data-action]")) {
    if (b.id !== "close") b.onclick = () => onAction(b.dataset.action);
  }
  const outputs = metrics.map(([id, name, unit]) => {
    const box = document.createElement("div"),
      label = document.createElement("label"),
      value = document.createElement("strong");
    label.textContent = name;
    value.id = id;
    box.append(label, value, " " + unit);
    root.querySelector(".instruments").append(box);
    return value;
  });
  const ball = attitudeBall(byId("ball"));
  const map = byId("map").getContext("2d");
  return {
    root,
    destroy() {
      root.replaceChildren();
    },
    playback({ paused, rate, ended = false }) {
      byId("play").textContent = paused ? (ended ? "Again" : "Play") : "Pause";
      byId("pause").innerHTML = paused
        ? '<svg viewBox="0 0 24 24"><path d="M6 4v16l13-8z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>';
      byId("pause").setAttribute("aria-label", paused ? "Resume" : "Pause");
      byId("pause").title = paused ? "Resume (P)" : "Pause (P)";
      byId("rate").textContent = rate + "×";
    },
    replay(enabled) {
      deck.classList.toggle("replaying", enabled);
    },
    transport({ position, min, max, label, play }) {
      const seek = byId("seek");
      seek.min = min;
      seek.max = max;
      seek.value = position;
      byId("playhead").textContent = label;
      byId("play").textContent = play;
    },
    mode(value) {
      for (const b of modes)
        b.setAttribute("aria-pressed", String(b.dataset.mode === value));
    },
    render({ values = [], attitude, navigation }) {
      outputs.forEach((o, i) => {
        if (o.textContent !== values[i]) o.textContent = values[i];
      });
      byId("compass").hidden = !attitude;
      if (attitude) ball(attitude);
      byId("scope").hidden = !navigation;
      if (navigation) {
        byId("mapTitle").textContent = navigation.title;
        map.canvas.setAttribute("aria-label", navigation.description);
        byId("scope").classList.toggle("chart", !!navigation.chart);
        map.save();
        navigation.draw(map);
        map.restore();
      }
    },
    panel(id) {
      const dialog = byId("options");
      for (const b of root.querySelectorAll("[data-pane]")) {
        byId(b.dataset.pane).hidden = b.dataset.pane !== id;
        b.setAttribute("aria-pressed", b.dataset.pane === id);
      }
      dialog.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
    },
  };
}
