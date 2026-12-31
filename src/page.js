/* The Navigator as a page of its own: starts the core on the whole document, and joins in with the bar that every lab of the Physics Kits has over it (tools/pages/lab.js).
   The views that other pages show don't have this. AI-generated code. */
(function () {
  'use strict';
  const nav = SRKitNavigatorCore(document, { page: true });
  const { S, byKey } = nav, root = document.documentElement, LIVE = 'https://tonyxtyan.github.io/demo_SRKit_Navigator/';
  const get = (id) => document.getElementById(id);

  // The colours and the style belong to all pages of the kits, and their own script sets them before this one runs. The diagrams that are drawn in the page's colours follow.
  for (const name of ['qmkit-theme', 'physics-kits-look']) window.addEventListener(name, () => nav.drawDynamic(true));

  // ---- a link to the lab as it stands: every control that is not as the page opens with it, by its id. The order is that in which a link sets them, since a choice of ride resets the later ones.
  const FIRST = ['mode', 'drive', 'loopr'];
  const REST = ['stops', 'cap', 'forever', 'view', 'up', 'radius', 'zoom', 'density', 'proc', 'mapgalaxy', 'nmw', 'reach', 'depth', 'futcone', 'rings', 'labels',
    's1across', 's1axis', 's1fade', 's1chart', 's1stars', 's1grid', 's1now', 's1flash', 's1fh', 's1fd', 's1sx', 's1stm', 's1scale', 's1core', 's1lock', 's1stretch',
    'stframe', 'stcount', 'stnow', 'stres', 'sthi', 'sttrav', 'aberr', 'bgstars', 'vrsplat'];
  const value = (id) => {
    const e = get(id);
    if (e.classList.contains('seg')) { const b = e.querySelector('[aria-pressed="true"]'); return b ? Object.values(b.dataset)[0] : ''; }
    return e.type === 'checkbox' ? (e.checked ? 'on' : 'off') : e.value;
  };
  const set = (id, v) => {
    const e = get(id);
    if (value(id) === v) return;
    if (e.classList.contains('seg')) { const b = [...e.querySelectorAll('button')].find((it) => Object.values(it.dataset)[0] === v); if (b && !b.disabled) b.click(); return; }
    if (e.type === 'checkbox') { if (v !== 'on' && v !== 'off') return; e.checked = v === 'on'; }
    else if (e.type === 'range') { if (!(+v >= +e.min && +v <= +e.max)) return; e.value = v; }
    else { if (![...e.options].some((o) => o.value === v && !o.disabled)) return; e.value = v; }
    e.dispatchEvent(new Event(e.type === 'range' ? 'input' : 'change'));
  };
  const opened = Object.fromEntries([...FIRST, ...REST].map((id) => [id, value(id)]));
  const chosen = () => byKey.get(S.mode === 'transit' ? S.sel : S.loopSel);
  const nameOf = (o) => [o.name, o.id].find((n) => n && nav.find(n) === o);   // none for a seeded star, which another visit could not find again
  function query() {
    const q = new URLSearchParams(), o = chosen();
    for (const id of FIRST) if (value(id) !== opened[id]) q.set(id, value(id));
    if (o && nameOf(o) && (S.mode !== 'transit' || o.key !== 'gc')) q.set('to', nameOf(o));
    for (const id of REST) if (value(id) !== opened[id]) q.set(id, value(id));
    if (S.tau) q.set('years', String(+S.tau.toPrecision(12)));
    if (root.dataset.panel === 'hidden') q.set('panel', 'off');
    return String(q);
  }
  function follow(q) {
    if (![...q.keys()].some((k) => k === 'to' || k === 'years' || k in opened)) return;
    nav.stopPlay();
    for (const id of FIRST) if (q.has(id)) set(id, q.get(id));
    const o = q.has('to') && nav.find(q.get('to'));
    if (o) { if (S.mode === 'transit') { S.sel = o.key; S.tau = null; } else S.loopSel = o.key; nav.render(); }
    for (const id of REST) if (q.has(id)) set(id, q.get(id));
    const years = q.has('years') ? Number(q.get('years')) : 0;
    if (Number.isFinite(years) && Math.abs(years) <= 1e9) S.tau = years;
    nav.stopPlay(); nav.drawDynamic(true);
  }

  // ---- the ride's own column goes and comes back
  function side(on = root.dataset.panel !== 'hidden') {
    if (on) root.dataset.panel = 'hidden'; else delete root.dataset.panel;
    window.dispatchEvent(new Event('resize'));
  }
  let asked = new URLSearchParams();
  try { asked = new URLSearchParams(location.search); } catch (e) { /* no address here */ }
  follow(asked);
  if (asked.get('panel') === 'off') side(true);
  window.dispatchEvent(new CustomEvent('lab-ready', { detail: {
    // inside another page, as in Claude's viewer, the address is that page's business, so the link goes to the Navigator's own
    url: () => { const q = query(); return `${window.top === window ? `${location.origin === 'null' ? 'file://' : location.origin}${location.pathname}` : LIVE}${q ? `?${q}` : ''}`; },
    why: () => (!chosen() || nameOf(chosen()) ? '' : 'A link can\'t hold a seeded star: pick one with a name'),
    side: () => side(),
  } }));
})();
