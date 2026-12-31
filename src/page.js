/* The Navigator as a page of its own: starts the core on the whole document, and joins in with the bar that every lab of the Physics Kits has over it (tools/pages/lab.js).
   The views that other pages show don't have this. AI-generated code. */
(function () {
  'use strict';
  const nav = SRKitNavigatorCore(document, { page: true });
  const { S, S1, STX, PANEL, byKey } = nav, root = document.documentElement, LIVE = 'https://tonyxtyan.github.io/demo_SRKit_Navigator/';
  const get = (id) => document.getElementById(id);

  // The colours and the style belong to all pages of the kits, and their own script sets them before this one runs. The diagrams that are drawn in the page's colours follow.
  for (const name of ['qmkit-theme', 'physics-kits-look']) window.addEventListener(name, () => nav.drawDynamic(true));

  // ---- a link to the lab as it stands: every control that is not as the page opens with it, by its id. The order is that in which a link sets them, since a choice of ride resets the later ones,
  // and the frame of a test traveller is there only once the travellers are.
  const FIRST = ['mode', 'drive', 'loopr'];
  const REST = ['stops', 'cap', 'forever', 'view', 'up', 'radius', 'zoom', 'density', 'proc', 'mapgalaxy', 'nmw', 'reach', 'depth', 'futcone', 'rings', 'labels',
    's1across', 's1fade', 's1chart', 's1stars', 's1grid', 's1now', 's1flash', 's1fh', 's1fd', 's1sx', 's1stm', 's1scale', 's1core', 's1lock', 's1stretch',
    'sttrav', 'stframe', 'stcount', 'stnow', 'stres', 'sthi', 'aberr', 'bgstars', 'vrsplat'];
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
  // Stars that were picked in the spacetime charts have no place in the lists of a page that opens afresh, so a link names them.
  const axis = () => (S1.target && S1.target !== 'dest' ? byKey.get(S1.target) : null);
  const picked = () => (STX.frame === 'pick' && STX.pick && !STX.pick.trav ? STX.pick : null);
  // The panels that are there: a link says which, unless they are those of a first visit.
  const switches = [...document.querySelectorAll('#panels input')], usual = switches.filter((i) => i.defaultChecked).map((i) => i.value).join(',');
  const panels = () => switches.filter((i) => PANEL[i.value]).map((i) => i.value).join(',');
  function query() {
    const q = new URLSearchParams(), o = chosen();
    for (const id of FIRST) if (value(id) !== opened[id]) q.set(id, value(id));
    if (o && nameOf(o) && (S.mode !== 'transit' || o.key !== 'gc')) q.set('to', nameOf(o));
    for (const id of REST) if (value(id) !== opened[id] || (id === 'zoom' && S.mode === 'loop')) q.set(id, value(id));   // each orbit sets a zoom of its own
    if (axis() && nameOf(axis())) q.set('s1axis', nameOf(axis()));
    if (STX.frame === 'pick') { if (STX.pick.trav) q.set('stframe', STX.pick.key); else if (nameOf(picked())) q.set('stpick', nameOf(picked())); else q.delete('stframe'); }
    if (panels() !== usual) q.set('show', panels() || 'none');
    if (S.tau) q.set('years', String(+S.tau.toPrecision(12)));
    if (root.dataset.panel === 'hidden') q.set('panel', 'off');
    return String(q);
  }
  function follow(q) {
    if (![...q.keys()].some((k) => ['to', 'years', 's1axis', 'stpick', 'show', 'panel'].includes(k) || k in opened)) return;
    nav.stopPlay();
    // for this visit alone: the visitor's own choice of panels stays as it was saved
    const show = (q.get('show') || usual).split(','), known = show.filter((k) => switches.some((i) => i.value === k)), there = known.length || q.get('show') === 'none' ? known : usual.split(',');
    for (const i of switches) PANEL[i.value] = there.includes(i.value);
    nav.applyPanels();
    for (const id of FIRST) if (q.has(id)) set(id, q.get(id));
    const o = q.has('to') && nav.find(q.get('to'));
    if (o) { if (S.mode === 'transit') { S.sel = o.key; S.tau = null; } else S.loopSel = o.key; nav.render(); }
    for (const id of REST) if (q.has(id)) set(id, q.get(id));
    // the first links held a place's key, such as gc, in place of its name
    const along = q.has('s1axis') && (byKey.get(q.get('s1axis')) || nav.find(q.get('s1axis'))), from = q.has('stpick') && nav.find(q.get('stpick'));
    if (along) nav.s1SetTarget(along.key);
    if (from) { STX.pick = from; nav.stSwitch('pick'); }
    const years = q.has('years') ? Number(q.get('years')) : 0;
    if (Number.isFinite(years) && Math.abs(years) <= 1e9) S.tau = years;
    nav.stopPlay(); nav.render();
  }

  // ---- the ride's own column goes and comes back
  function side(on = root.dataset.panel !== 'hidden') {
    if (on) root.dataset.panel = 'hidden'; else delete root.dataset.panel;
    window.dispatchEvent(new Event('resize'));
  }
  // inside another page, as in Claude's viewer, the address is that page's business, so the link goes to the Navigator's own
  function address() {
    const q = query(), here = window.top === window ? `${location.origin === 'null' ? 'file://' : location.origin}${location.pathname}` : LIVE;
    return q ? `${here}?${q}` : here;
  }
  const named = (o) => !o || !!nameOf(o);
  const why = () => (named(chosen()) && (S1.across !== 'axis' || named(axis())) && (!PANEL.st || named(picked())) ? '' : 'A link can\'t hold a seeded star: pick one with a name');
  let asked = new URLSearchParams();
  try { asked = new URLSearchParams(location.search); } catch (e) { /* no address here */ }
  follow(asked);
  if (asked.get('panel') === 'off') side(true);
  window.dispatchEvent(new CustomEvent('lab-ready', { detail: {
    url: address, why, side: () => side(),
  } }));

  // The bar puts the link in this page's own address where it can't copy. Inside another page that isn't possible, since the link leads to another site, so there the bar only says so.
  if (window.top !== window) document.addEventListener('click', async (e) => {
    if (!e.target.closest('.labbar .link') || why()) return;
    e.stopPropagation();
    const told = document.querySelector('.labbar .told');
    try { await navigator.clipboard.writeText(address()); told.textContent = 'Link copied'; }
    catch (err) { told.textContent = 'This viewer doesn\'t let the page copy'; }
    setTimeout(() => { told.textContent = ''; }, 4000);
  }, true);

  // The bar hears S and F in the panels and in itself. The ride's column and the ship-time bar are parts of this lab too.
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !e.target.closest || !e.target.closest('#side, #seatbar') || e.target.closest('select, input:not([type=range], [type=checkbox])')) return;
    const button = { s: 'side', f: 'full' }[(e.key || '').toLowerCase()], tool = button && document.querySelector(`.labbar .${button}`);
    if (!tool || tool.hidden) return;
    if (button === 'side' && e.target.closest('#side')) tool.focus();   // the column goes, and the focus with it
    tool.click();
  });
})();
