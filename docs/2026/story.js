/* Venice acqua alta, the 2026 study: all interactive figures.
   Plain canvas for charts, three.js for the Adriatic basin. Data in ./data/*.json comes
   straight from ai-assisted-2026/src/07_counterfactuals_export.py. */
(async function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const C = {};
  ['ink', 'lagoon', 'panel', 'line', 'stone', 'muted', 'brick', 'verdigris', 'gold', 'sky', 'violet'].forEach((k) => {
    C[k] = getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim();
  });
  const MONO = '11px "IBM Plex Mono", ui-monospace, monospace';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const load = (f) => fetch('data/' + f).then((r) => r.json());
  const [week, model, events, bathy, tm, sl, mose] = await Promise.all(
    ['week.json', 'model.json', 'events.json', 'bathy.json', 'timemachine.json', 'sealevel.json', 'mose.json'].map(load));

  // ---------------------------------------------------------------- helpers
  const redraws = [];
  function prep(c, square) {
    // The design height lives in data-h: the height attribute itself is overwritten with device pixels below.
    if (!c.dataset.h) c.dataset.h = c.getAttribute('height');
    const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth;
    const h = square ? w : Math.round(Math.min(+c.dataset.h, Math.max(190, innerHeight * 0.6), Math.max(190, w * 0.8)));
    c.style.height = h + 'px'; c.width = Math.round(w * d); c.height = Math.round(h * d);
    const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
    return { x, w, h };
  }
  const lin = (d0, d1, r0, r1) => (v) => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  function frame(x, w, h, o) {
    // o: {m:[t,r,b,l], xd, yd, xt:[[v,label]], yt:[v], yl}
    const [mt, mr, mb, ml] = o.m, sx = lin(o.xd[0], o.xd[1], ml, w - mr), sy = lin(o.yd[0], o.yd[1], h - mb, mt);
    x.font = MONO; x.lineWidth = 1; x.textBaseline = 'middle';
    (o.yt || []).forEach((v) => {
      x.strokeStyle = v === 0 ? 'rgba(236,230,216,0.28)' : 'rgba(236,230,216,0.09)';
      x.beginPath(); x.moveTo(ml, sy(v)); x.lineTo(w - mr, sy(v)); x.stroke();
      x.fillStyle = C.muted; x.textAlign = 'right'; x.fillText(v, ml - 6, sy(v));
    });
    x.textAlign = 'center'; x.textBaseline = 'top';
    (o.xt || []).forEach(([v, l]) => {
      x.strokeStyle = 'rgba(236,230,216,0.09)'; x.beginPath(); x.moveTo(sx(v), mt); x.lineTo(sx(v), h - mb); x.stroke();
      x.fillStyle = C.muted; x.fillText(l, sx(v), h - mb + 6);
    });
    if (o.yl) { x.save(); x.fillStyle = C.muted; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(o.yl, ml, 4); x.restore(); }
    return { sx, sy };
  }
  function path(x, xs, ys, sx, sy, color, width, dash) {
    x.beginPath(); let pen = false;
    for (let i = 0; i < ys.length; i++) {
      if (ys[i] == null) { pen = false; continue; }
      const px = sx(xs ? xs[i] : i), py = sy(ys[i]);
      pen ? x.lineTo(px, py) : x.moveTo(px, py); pen = true;
    }
    x.strokeStyle = color; x.lineWidth = width || 1.5; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]);
  }
  function hline(x, sx, sy, xd, v, color, label) {
    x.strokeStyle = color; x.setLineDash([5, 4]); x.lineWidth = 1; x.beginPath(); x.moveTo(sx(xd[0]), sy(v)); x.lineTo(sx(xd[1]), sy(v)); x.stroke(); x.setLineDash([]);
    if (label) { x.fillStyle = color; x.font = MONO; x.textAlign = 'right'; x.textBaseline = 'bottom'; x.fillText(label, sx(xd[1]) - 4, sy(v) - 3); }
  }
  function legend(x, items, px, py) {
    x.font = MONO; x.textAlign = 'left'; x.textBaseline = 'middle';
    items.forEach(([label, color, dash]) => {
      x.strokeStyle = color; x.lineWidth = 2; x.setLineDash(dash || []); x.beginPath(); x.moveTo(px, py); x.lineTo(px + 18, py); x.stroke(); x.setLineDash([]);
      x.fillStyle = C.stone; x.fillText(label, px + 24, py); px += 34 + x.measureText(label).width;
    });
  }
  const dayLabel = (t0, h) => { const d = new Date(Date.parse(t0.replace(' ', 'T')) + h * 36e5); return d.getUTCDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]; };
  const fmt = (v, n) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(n == null ? 0 : n);
  const visible = new Map();
  const io = new IntersectionObserver((es) => es.forEach((e) => visible.set(e.target, e.isIntersecting)), { rootMargin: '100px' });
  const watch = (el) => { io.observe(el); visible.set(el, false); return () => visible.get(el); };
  function buttons(host, items, onPick, multi) {
    host.innerHTML = '';
    items.forEach((it) => {
      const b = document.createElement('button'); b.className = 'btn' + (it.on ? ' on' : ''); b.type = 'button';
      b.innerHTML = (it.color ? '<i style="background:' + it.color + '"></i>' : '') + it.label; b.setAttribute('aria-pressed', !!it.on);
      b.onclick = () => {
        if (multi) { b.classList.toggle('on'); } else { host.querySelectorAll('.btn').forEach((o) => { o.classList.remove('on'); o.setAttribute('aria-pressed', false); }); b.classList.add('on'); }
        b.setAttribute('aria-pressed', b.classList.contains('on')); onPick(it.key, b.classList.contains('on'));
      };
      host.appendChild(b);
    });
  }

  // ---------------------------------------------------------------- chapter nav
  const navLinks = {};
  const navIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { Object.values(navLinks).forEach((a) => a.classList.remove('here')); navLinks[e.target.id].classList.add('here'); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('section[data-nav]').forEach((s) => {
    const a = document.createElement('a'); a.href = '#' + s.id; a.textContent = s.dataset.nav; $('#chapnav').appendChild(a); navLinks[s.id] = a; navIO.observe(s);
  });

  // ---------------------------------------------------------------- 1. three weeks in 2012
  (function () {
    let which = 'tide';
    const c = $('#week');
    function draw() {
      const { x, w, h } = prep(c), n = week.obs.length;
      const xt = []; for (let i = 0; i < n; i += 72) xt.push([i, dayLabel(week.t0, i)]);
      const { sx, sy } = frame(x, w, h, { m: [26, 12, 26, 38], xd: [0, n - 1], yd: [-40, 160], xt, yt: [-40, 0, 40, 80, 120, 160], yl: 'cm above the 1897 datum' });
      hline(x, sx, sy, [0, n - 1], 110, C.brick, '110 cm');
      path(x, null, week.obs, sx, sy, C.stone, 1.6);
      path(x, null, week[which], sx, sy, which === 'tide' ? C.gold : C.verdigris, 1.6);
      let s = 0, k = 0; week.obs.forEach((o, i) => { if (o != null && week[which][i] != null) { s += (o - week[which][i]) ** 2; k++; } });
      legend(x, [['observed', C.stone], [which === 'tide' ? 'tide only' : 'tide + weather', which === 'tide' ? C.gold : C.verdigris]], 150, 10);
      x.fillStyle = C.stone; x.textAlign = 'right'; x.textBaseline = 'middle'; x.font = MONO; x.fillText('error in these weeks: ' + Math.sqrt(s / k).toFixed(1) + ' cm', w - 14, 10);
    }
    $('#weekctl').querySelectorAll('.btn').forEach((b) => b.onclick = () => { $('#weekctl').querySelectorAll('.btn').forEach((o) => o.classList.remove('on')); b.classList.add('on'); which = b.dataset.m; draw(); });
    redraws.push(draw); draw();
  })();

  // ---------------------------------------------------------------- 2. orrery + tide composer
  (function () {
    const SYN = 708.734;                                   // synodic month, hours
    const align = { M2: 30, S2: 30, K2: 30, N2: 150, K1: 96, O1: 96, P1: 96 };
    const cols = { M2: C.gold, S2: C.brick, N2: '#d9c79a', K2: '#f0a58f', K1: C.verdigris, O1: C.sky, P1: C.violet };
    const cons = model.constituents.filter((r) => align[r[0]] != null).map((r) => ({ name: r[0], amp: r[1], T: r[3], on: true }));
    let t = SYN * 0.5, playing = false;
    buttons($('#constctl'), cons.map((k) => ({ key: k.name, label: k.name + ' ' + k.amp.toFixed(1) + ' cm', color: cols[k.name], on: true })), (key, on) => { cons.find((k) => k.name === key).on = on; draw(); }, true);
    const tide = (tt) => cons.reduce((s, k) => s + (k.on ? k.amp * Math.cos(2 * Math.PI * (tt - align[k.name]) / k.T) : 0), 0);
    const oc = $('#orrery'), tc = $('#tidecurve');
    function phaseName(f) { return ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'][Math.round(f * 8) % 8]; }
    function draw() {
      // --- orrery: the Sun is far off to the left
      let { x, w, h } = prep(oc, true); const cx = w / 2, cy = h / 2, R = w * 0.36, th = 2 * Math.PI * t / SYN;
      const g = x.createLinearGradient(0, 0, w * 0.5, 0); g.addColorStop(0, 'rgba(230,185,85,0.22)'); g.addColorStop(1, 'rgba(230,185,85,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = C.gold; x.font = MONO; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText('← sunlight', 10, 10);
      x.strokeStyle = C.line; x.setLineDash([3, 5]); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke(); x.setLineDash([]);
      const mx = cx - R * Math.cos(th), my = cy - R * Math.sin(th);
      // tidal bulges (hugely exaggerated): lunar along the Moon line, solar along the Sun line
      const m2 = cons.find((k) => k.name === 'M2').on, s2 = cons.find((k) => k.name === 'S2').on;
      x.save(); x.translate(cx, cy);
      if (s2) { x.fillStyle = 'rgba(226,105,74,0.35)'; x.beginPath(); x.ellipse(0, 0, 44, 33, 0, 0, 7); x.fill(); }
      if (m2) { x.rotate(th); x.fillStyle = 'rgba(92,192,173,0.45)'; x.beginPath(); x.ellipse(0, 0, 52, 30, 0, 0, 7); x.fill(); }
      x.restore();
      x.fillStyle = '#1d5565'; x.beginPath(); x.arc(cx, cy, 27, 0, 7); x.fill();
      x.fillStyle = C.stone; x.beginPath(); x.arc(cx, cy, 27, Math.PI / 2, Math.PI * 1.5); x.globalAlpha = 0.16; x.fill(); x.globalAlpha = 1;
      x.fillStyle = C.stone; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Earth', cx, cy);
      x.fillStyle = '#39474a'; x.beginPath(); x.arc(mx, my, 13, 0, 7); x.fill();
      x.fillStyle = C.stone; x.beginPath(); x.arc(mx, my, 13, Math.PI / 2, Math.PI * 1.5); x.fill();   // lit half faces the Sun
      x.strokeStyle = C.gold; x.lineWidth = 1.5; x.beginPath(); x.arc(mx, my, 18, 0, 7); x.stroke();
      x.fillStyle = C.muted; x.fillText(phaseName(t / SYN), cx, h - 16);
      // --- 15 days of tide from here
      ({ x, w, h } = prep(tc)); const N = 360, xs = [], ys = [];
      for (let i = 0; i <= N; i++) { xs.push(i); ys.push(tide(t + i)); }
      const xt = []; for (let d = 0; d <= 15; d += 3) xt.push([d * 24, 'day ' + d]);
      const { sx, sy } = frame(x, w, h, { m: [22, 10, 24, 34], xd: [0, N], yd: [-80, 80], xt, yt: [-80, -40, 0, 40, 80], yl: 'astronomical tide, cm' });
      cons.forEach((k) => { if (k.on) path(x, xs, xs.map((i) => k.amp * Math.cos(2 * Math.PI * (t + i - align[k.name]) / k.T)), sx, sy, cols[k.name], 0.7); });
      path(x, xs, ys, sx, sy, C.stone, 2);
      const day = ys.slice(0, 25); $('#moonread').textContent = 'range over the next day: ' + (Math.max(...day) - Math.min(...day)).toFixed(0) + ' cm';
    }
    function pick(e) { const r = oc.getBoundingClientRect(); const a = Math.atan2(-(e.clientY - r.top - r.height / 2), -(e.clientX - r.left - r.width / 2)); t = ((a / (2 * Math.PI) + 1) % 1) * SYN; draw(); }
    let drag = false;
    oc.addEventListener('pointerdown', (e) => { drag = true; oc.setPointerCapture(e.pointerId); pick(e); });
    oc.addEventListener('pointermove', (e) => drag && pick(e));
    oc.addEventListener('pointerup', () => drag = false);
    const seen = watch(oc);
    $('#moonplay').onclick = (e) => { playing = !playing; e.target.textContent = playing ? 'Pause' : 'Play'; if (playing) tick(); };
    function tick() { if (!playing) return; if (seen()) { t = (t + 1.5) % SYN; draw(); } requestAnimationFrame(tick); }
    redraws.push(draw); draw();
  })();

  // ---------------------------------------------------------------- 3. storms: 3-D Adriatic + charts
  const evKeys = Object.keys(events.events);
  const evShort = (k) => events.events[k].label.replace(/ \(.*/, '');
  (function () {
    let key = '2019-11-12', ev = events.events[key], T = 60, playing = !still;
    const comp = [['tide', 'Tide', C.gold], ['base', 'Mean level', '#8aa3bd'], ['seasonal', 'Season', C.violet], ['wind', 'Wind', C.verdigris], ['pressure', 'Pressure', C.sky]];
    const at = (a, t) => { const i = Math.max(0, Math.min(a.length - 2, Math.floor(t))), f = t - i; return a[i] == null || a[i + 1] == null ? (a[i] == null ? a[i + 1] : a[i]) : a[i] + (a[i + 1] - a[i]) * f; };
    const nla = events.lats.length, nlo = events.lons.length;
    function wind(lon, lat, t) {
      const st = ev.field_step_h, ti = Math.max(0, Math.min(ev.u.length - 2, Math.floor(t / st))), tf = Math.min(1, t / st - ti);
      const fx = (lon - events.lons[0]) / 0.5, fy = (lat - events.lats[0]) / 0.5, i = Math.max(0, Math.min(nlo - 2, Math.floor(fx))), j = Math.max(0, Math.min(nla - 2, Math.floor(fy))), a = fx - i, b = fy - j;
      const s = (F, tt) => { const r = F[tt]; return (r[j * nlo + i] * (1 - a) + r[j * nlo + i + 1] * a) * (1 - b) + (r[(j + 1) * nlo + i] * (1 - a) + r[(j + 1) * nlo + i + 1] * a) * b; };
      return [(s(ev.u, ti) * (1 - tf) + s(ev.u, ti + 1) * tf) / 10, (s(ev.v, ti) * (1 - tf) + s(ev.v, ti + 1) * tf) / 10];
    }
    // --- charts
    const c1 = $('#evchart'), c2 = $('#evbars');
    function drawCharts() {
      let { x, w, h } = prep(c1); const n = ev.obs.length, tot = ev.tide.map((v, i) => v + ev.base[i]);
      const all = ev.obs.concat(ev.pred, tot).filter((v) => v != null), lo = Math.floor(Math.min(...all) / 20) * 20, hi = Math.ceil(Math.max(...all, 120) / 20) * 20;
      const xt = []; for (let i = 0; i < n; i += 24) xt.push([i, dayLabel(ev.t0, i)]);
      const yt = []; for (let v = lo; v <= hi; v += 40) yt.push(v);
      const { sx, sy } = frame(x, w, h, { m: [24, 10, 24, 36], xd: [0, n - 1], yd: [lo, hi], xt, yt });
      hline(x, sx, sy, [0, n - 1], 110, C.brick, '110');
      path(x, null, tot, sx, sy, C.gold, 1.2, [3, 3]); path(x, null, ev.pred, sx, sy, C.verdigris, 1.8); path(x, null, ev.obs, sx, sy, C.stone, 1.8);
      legend(x, [['observed', C.stone], ['model', C.verdigris], ['tide only', C.gold, [3, 3]]], 40, 10);
      x.strokeStyle = C.stone; x.globalAlpha = 0.6; x.beginPath(); x.moveTo(sx(T), 22); x.lineTo(sx(T), h - 24); x.stroke(); x.globalAlpha = 1;
      // --- signed bars for the current hour
      ({ x, w, h } = prep(c2)); const rowH = (h - 26) / comp.length, zero = 120, sc = lin(0, 100, 0, Math.max(60, w - zero - 110));
      x.font = MONO; x.textBaseline = 'middle';
      x.fillStyle = C.muted; x.textAlign = 'left'; x.fillText('what the model adds at this hour, cm', 8, 9);
      comp.forEach(([k, label, col], r) => {
        const v = at(ev[k], T) || 0, y = 22 + r * rowH;
        x.fillStyle = C.muted; x.textAlign = 'right'; x.fillText(label, zero - 34, y + rowH / 2);
        x.fillStyle = col; const bw = sc(Math.abs(v)); x.fillRect(v >= 0 ? zero : zero - Math.min(bw, 28), y + 3, v >= 0 ? bw : Math.min(bw, 28), rowH - 6);
        x.fillStyle = C.stone; x.textAlign = 'left'; x.fillText(fmt(v), zero + (v >= 0 ? bw : 0) + 6, y + rowH / 2);
      });
      x.strokeStyle = 'rgba(236,230,216,0.3)'; x.beginPath(); x.moveTo(zero, 20); x.lineTo(zero, h - 4); x.stroke();
      const o = at(ev.obs, T), p = at(ev.pred, T), d = new Date(Date.parse(ev.t0.replace(' ', 'T')) + T * 36e5);
      $('#evread').textContent = d.toISOString().slice(0, 13).replace('T', ' ') + ' h UTC · observed ' + (o == null ? '—' : o.toFixed(0)) + ' cm · model ' + (p == null ? '—' : p.toFixed(0)) + ' cm';
    }
    buttons($('#evctl'), evKeys.map((k) => ({ key: k, label: events.events[k].label, on: k === key })), (k) => { key = k; ev = events.events[k]; T = Math.max(0, ev.peak_hour - 30); $('#evtime').value = T; drawCharts(); });
    $('#evtime').oninput = (e) => { T = +e.target.value; drawCharts(); };
    $('#evplay').textContent = playing ? 'Pause' : 'Play';
    $('#evplay').onclick = (e) => { playing = !playing; e.target.textContent = playing ? 'Pause' : 'Play'; };
    redraws.push(drawCharts);

    // --- the 3-D basin
    const host = $('#scene'); let three = null;
    try { if (!window.THREE) throw 0; three = buildScene(); } catch (err) { host.insertAdjacentHTML('beforeend', '<p class="muted" style="padding:1rem">The 3-D view needs WebGL, which is not available here. The charts on the right still work.</p>'); }
    function buildScene() {
      const T3 = THREE, renderer = new T3.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); host.prepend(renderer.domElement);
      const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(40, 1, 0.1, 100);
      scene.add(new T3.AmbientLight(0xffffff, 0.75)); const sun = new T3.DirectionalLight(0xfff1d6, 0.7); sun.position.set(-4, 6, 3); scene.add(sun);
      const la = bathy.lats, lo = bathy.lons, nla2 = la.length, nlo2 = lo.length;
      const X = (lon) => (lon - 16) * 0.74, Z = (lat) => -(lat - 42.75);
      // sea floor and land
      const pos = new Float32Array(nla2 * nlo2 * 3), col = new Float32Array(nla2 * nlo2 * 3), idx = [];
      const cA = new T3.Color('#0e3d49'), cB = new T3.Color('#04141a'), lA = new T3.Color('#2b3b3b'), lB = new T3.Color('#6b7468'), tmp = new T3.Color();
      for (let j = 0; j < nla2; j++) for (let i = 0; i < nlo2; i++) {
        const z = bathy.z[j][i], k = (j * nlo2 + i) * 3;
        pos[k] = X(lo[i]); pos[k + 2] = Z(la[j]);
        pos[k + 1] = z >= 0 ? 0.14 + Math.min(z, 2400) / 2400 * 0.22 : Math.max(z, -1300) / 1300 * 0.95 - 0.03;
        z >= 0 ? tmp.copy(lA).lerp(lB, Math.min(1, z / 1800)) : tmp.copy(cA).lerp(cB, Math.min(1, -z / 900));
        col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
      }
      for (let j = 0; j < nla2 - 1; j++) for (let i = 0; i < nlo2 - 1; i++) { const a = j * nlo2 + i; idx.push(a, a + 1, a + nlo2, a + 1, a + nlo2 + 1, a + nlo2); }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      scene.add(new T3.Mesh(g, new T3.MeshLambertMaterial({ vertexColors: true })));
      // water surface: only where there is sea
      const wpos = new Float32Array(nla2 * nlo2 * 3), wcol = new Float32Array(nla2 * nlo2 * 3), widx = [], sAx = new Float32Array(nla2 * nlo2);
      for (let j = 0; j < nla2; j++) for (let i = 0; i < nlo2; i++) { const k = (j * nlo2 + i) * 3; wpos[k] = X(lo[i]); wpos[k + 2] = Z(la[j]); sAx[j * nlo2 + i] = Math.max(0, Math.min(1, (la[j] - 40.0) / 5.6)); }
      for (let j = 0; j < nla2 - 1; j++) for (let i = 0; i < nlo2 - 1; i++) {
        if (bathy.z[j][i] < 0 || bathy.z[j][i + 1] < 0 || bathy.z[j + 1][i] < 0 || bathy.z[j + 1][i + 1] < 0) { const a = j * nlo2 + i; widx.push(a, a + 1, a + nlo2, a + 1, a + nlo2 + 1, a + nlo2); }
      }
      const wg = new T3.BufferGeometry(); wg.setAttribute('position', new T3.BufferAttribute(wpos, 3)); wg.setAttribute('color', new T3.BufferAttribute(wcol, 3)); wg.setIndex(widx);
      scene.add(new T3.Mesh(wg, new T3.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: T3.DoubleSide })));
      const wLow = new T3.Color('#1f7f86'), wMid = new T3.Color(C.verdigris), wHigh = new T3.Color(C.brick);
      // wind streaks
      const NP = 700, pp = new Float32Array(NP * 6), pc = new Float32Array(NP * 6), P = [];
      const spawn = () => ({ lon: 12 + Math.random() * 8, lat: 39.5 + Math.random() * 6.5, age: Math.random() * 60 });
      for (let i = 0; i < NP; i++) P.push(spawn());
      const pg = new T3.BufferGeometry(); pg.setAttribute('position', new T3.BufferAttribute(pp, 3)); pg.setAttribute('color', new T3.BufferAttribute(pc, 3));
      scene.add(new T3.LineSegments(pg, new T3.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, blending: T3.AdditiveBlending, depthWrite: false })));
      const pin = new T3.Mesh(new T3.SphereGeometry(0.05, 16, 12), new T3.MeshBasicMaterial({ color: C.gold })); scene.add(pin);
      const vx = X(12.34), vz = Z(45.43);
      let az = 0.5, el = 0.86, dragging = null;
      host.addEventListener('pointerdown', (e) => { dragging = [e.clientX, az]; host.setPointerCapture(e.pointerId); });
      host.addEventListener('pointermove', (e) => { if (dragging) az = dragging[1] - (e.clientX - dragging[0]) * 0.006; });
      host.addEventListener('pointerup', () => dragging = null);
      function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      resize(); redraws.push(resize);
      const v3 = new T3.Vector3();
      return function render(now) {
        const Rr = host.clientWidth < 520 ? 14 : 10.9; cam.position.set(Rr * Math.sin(az) * Math.cos(el), Rr * Math.sin(el), Rr * Math.cos(az) * Math.cos(el) + 0.2); cam.lookAt(0, 0, 0.1);
        const surge = (at(ev.wind, T) || 0) + (at(ev.pressure, T) || 0), tide = at(ev.tide, T) || 0, mean = (at(ev.base, T) || 0) + (at(ev.seasonal, T) || 0), K = 0.0026;
        for (let n = 0; n < nla2 * nlo2; n++) {
          const s = sAx[n], eta = mean + surge * Math.pow(s, 1.6) + tide * (0.25 + 0.75 * s);                       // cm, schematic along-axis shape
          wpos[n * 3 + 1] = 0.02 + eta * K + 0.006 * Math.sin(now / 700 + wpos[n * 3] * 5 + wpos[n * 3 + 2] * 3);
          const f = Math.max(0, Math.min(1, (eta - 40) / 110)); f < 0.5 ? tmp.copy(wLow).lerp(wMid, f * 2) : tmp.copy(wMid).lerp(wHigh, f * 2 - 1);
          wcol[n * 3] = tmp.r; wcol[n * 3 + 1] = tmp.g; wcol[n * 3 + 2] = tmp.b;
        }
        wg.attributes.position.needsUpdate = true; wg.attributes.color.needsUpdate = true; wg.computeVertexNormals();
        for (let i = 0; i < NP; i++) {
          const p = P[i], [u, v] = wind(p.lon, p.lat, T), sp = Math.hypot(u, v), k = 0.0045;
          p.lon += u * k / 0.74; p.lat += v * k; p.age++;
          if (p.age > 70 || p.lon < 12 || p.lon > 20 || p.lat < 39.5 || p.lat > 46) { Object.assign(p, spawn(), { age: 0 }); }
          const y = 0.5, tail = 9;
          pp[i * 6] = X(p.lon); pp[i * 6 + 1] = y; pp[i * 6 + 2] = Z(p.lat);
          pp[i * 6 + 3] = X(p.lon - u * k * tail / 0.74); pp[i * 6 + 4] = y; pp[i * 6 + 5] = Z(p.lat - v * k * tail);
          const b = Math.min(1, 0.25 + sp / 16) * Math.min(1, p.age / 8);
          pc[i * 6] = b; pc[i * 6 + 1] = b * 0.95; pc[i * 6 + 2] = b * 0.8; pc[i * 6 + 3] = 0; pc[i * 6 + 4] = 0; pc[i * 6 + 5] = 0;
        }
        pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
        const vy = 0.05 + (mean + surge + tide) * K; pin.position.set(vx, vy + 0.05, vz);
        v3.set(vx, vy + 0.1, vz).project(cam); const tag = $('#vtag'); tag.style.left = ((v3.x + 1) / 2 * host.clientWidth) + 'px'; tag.style.top = ((1 - v3.y) / 2 * host.clientHeight) + 'px';
        const o = at(ev.obs, T); tag.textContent = 'Venice ' + (o == null ? '' : fmt(o) + ' cm');
        renderer.render(scene, cam);
      };
    }
    const seen = watch(host); let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (seen()) {
        if (playing) { T += dt * 5; if (T > ev.obs.length - 1) T = 0; $('#evtime').value = T; drawCharts(); }
        if (three) three(now);
      }
      requestAnimationFrame(loop);
    }
    T = ev.peak_hour - 30; $('#evtime').value = T; drawCharts(); if (three) three(0); requestAnimationFrame(loop);
  })();

  // ---------------------------------------------------------------- 4. seiche lab
  (function () {
    const c = $('#pulse'), q = model.kern.q, k3 = model.kern.c, T1 = model.physics.T1_h;
    function draw() {
      const sp = +$('#sspeed').value, dur = +$('#sdur').value; $('#sspeedo').textContent = sp + ' m/s'; $('#sduro').textContent = dur + ' h';
      const N = 204, P0 = 12, r = new Array(N + P0).fill(0);
      for (let t = 0; t < N; t++) { let s = 0; for (let k = Math.max(0, t - dur + 1); k <= t && k < q.length; k++) s += q[k] * sp * sp + k3[k] * sp * sp * sp; r[t + P0] = s; }
      const { x, w, h } = prep(c), hi = Math.max(60, Math.ceil(Math.max(...r) / 20) * 20), xs = r.map((_, i) => i - P0);
      const xt = []; for (let i = 0; i <= N; i += 24) xt.push([i, i + ' h']);
      const yt = []; for (let v = -20; v <= hi; v += 20) yt.push(v);
      const { sx, sy } = frame(x, w, h, { m: [24, 12, 26, 38], xd: [-P0, N], yd: [-25, hi], xt, yt, yl: 'surge at Venice, cm' });
      x.fillStyle = 'rgba(230,185,85,0.13)'; x.fillRect(sx(0), 24, sx(dur) - sx(0), h - 50);
      x.fillStyle = C.gold; x.font = MONO; x.textAlign = 'left'; x.textBaseline = 'top'; x.textBaseline = 'bottom'; x.fillText('wind blowing', sx(0) + 5, h - 42);
      for (let n = 1; dur + n * T1 < N; n++) { const px = sx(dur + n * T1); x.strokeStyle = C.brick; x.beginPath(); x.moveTo(px, sy(-25)); x.lineTo(px, sy(-25) - 12); x.stroke(); }
      const off = model.pulse.hours.indexOf(0);
      path(x, xs.slice(0, 132), model.pulse.fir.slice(off - P0, off + 120), sx, sy, C.muted, 1.2, [2, 4]);
      path(x, xs, r, sx, sy, C.verdigris, 2.2);
      let pk = 0; r.forEach((v, i) => { if (v > r[pk]) pk = i; });
      x.fillStyle = C.stone; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('peak ' + r[pk].toFixed(0) + ' cm after ' + (pk - P0) + ' h', Math.min(sx(pk - P0) + 14, w - 170), sy(r[pk]) + 4);
    }
    $('#sspeed').oninput = draw; $('#sdur').oninput = draw; redraws.push(draw); draw();
  })();

  // ---------------------------------------------------------------- 5. scoreboard
  (function () {
    const c = $('#board'), B = Object.fromEntries(model.board.map((b) => [b.key, b]));
    const rows = [
      { name: 'Prophet, 9 tidal seasonalities', note: 'the 2020 study', v: model.prophet2020.rmse_test, r2: model.prophet2020.r2_test, col: C.muted, hits: '–' },
      ...['tide', 'blackbox', 'ib', 'fir', 'osc', 'osc+gbm'].map((k) => ({ name: B[k].name, note: B[k].note, v: B[k].test.rmse, r2: B[k].test.r2, hits: B[k].test.hits, col: k === 'osc' ? C.verdigris : k === 'blackbox' ? C.brick : '#6f8f96' })),
    ];
    function draw() {
      const { x, w, h } = prep(c), narrow = w < 620, l = narrow ? 12 : 330, rw = 150, rowH = (h - 34) / rows.length, sc = lin(0, 17, 0, w - l - rw - 16);
      x.font = MONO; x.textBaseline = 'middle'; x.fillStyle = C.muted; x.textAlign = 'left'; x.fillText('hourly error on 2010–2015, cm', l, 12); x.textAlign = 'right'; x.fillText('R²    floods caught', w - 10, 12);
      rows.forEach((r, i) => {
        const y = 30 + i * rowH, bh = narrow ? rowH * 0.34 : rowH * 0.5, by = narrow ? y + rowH * 0.5 : y + (rowH - bh) / 2;
        x.textAlign = 'left'; x.fillStyle = C.stone; x.font = '14px "IBM Plex Sans", sans-serif';
        x.fillText(r.name, narrow ? l : 10, narrow ? y + rowH * 0.22 : y + rowH / 2 - 8);
        if (!narrow) { x.fillStyle = C.muted; x.font = MONO; x.fillText(r.note, 10, y + rowH / 2 + 10); }
        x.fillStyle = r.col; x.fillRect(l, by, sc(r.v), bh);
        x.fillStyle = C.stone; x.font = MONO; x.fillText(r.v.toFixed(1), l + sc(r.v) + 6, by + bh / 2);
        x.textAlign = 'right'; x.fillText(r.r2.toFixed(2) + '       ' + (r.hits === '–' ? '    –   ' : String(r.hits).padStart(2, ' ') + ' / 49'), w - 10, by + bh / 2);
      });
    }
    redraws.push(draw); draw();
  })();

  // ---------------------------------------------------------------- 6. sea level: Venice vs Trieste, and the time machine
  (function () {
    const c = $('#sl');
    function draw() {
      const { x, w, h } = prep(c), xt = []; for (let y = 1880; y <= 2020; y += 20) xt.push([y, y]);
      const { sx, sy } = frame(x, w, h, { m: [24, 14, 26, 38], xd: [1875, 2026], yd: [-10, 40], xt, yt: [-10, 0, 10, 20, 30, 40], yl: 'cm above the 1890–1925 mean' });
      x.fillStyle = 'rgba(226,105,74,0.10)'; x.fillRect(sx(1930), 24, sx(1970) - sx(1930), h - 50);
      x.fillStyle = C.brick; x.font = MONO; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText('groundwater pumping', (sx(1930) + sx(1970)) / 2, 28);
      x.beginPath(); sl.years.forEach((y, i) => i ? x.lineTo(sx(y), sy(sl.venice[i])) : x.moveTo(sx(y), sy(sl.venice[i])));
      for (let i = sl.years.length - 1; i >= 0; i--) x.lineTo(sx(sl.years[i]), sy(sl.trieste[i])); x.closePath(); x.fillStyle = 'rgba(230,185,85,0.16)'; x.fill();
      path(x, sl.years, sl.trieste, sx, sy, C.sky, 1.6); path(x, sl.years, sl.venice, sx, sy, C.gold, 1.8);
      legend(x, [['Venice', C.gold], ['Trieste', C.sky]], 250, 10);
      x.fillStyle = C.stone; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('gap after 1970: Venice sank ' + sl.did_cm.toFixed(1) + ' cm more', sx(1958), sy(-6));
    }
    redraws.push(draw); draw();

    const tc = $('#tmchart'), ann = tm.annual_mean, evy = tm.events_per_year.filter((r) => r[1] != null);
    $('#tmn').textContent = tm.n_high_waters.toLocaleString('en-US');
    const perYear = (M, thr) => tm.counts.reduce((s, n, i) => s + (tm.bin0 + i + 0.5 + M >= thr ? n : 0), 0) / tm.years;
    const recent = ann.slice(-10).reduce((s, r) => s + r[1], 0) / 10;
    function when(M) {
      for (let i = 4; i < ann.length; i++) { const m = (ann[i][1] + ann[i - 1][1] + ann[i - 2][1] + ann[i - 3][1] + ann[i - 4][1]) / 5; if (m >= M) return 'around ' + ann[i - 2][0]; }
      return 'not yet. It is ' + (M - recent).toFixed(0) + ' cm above the last ten years';
    }
    function drawTm() {
      const M = +$('#tm').value, n110 = perYear(M, 110), n140 = perYear(M, 140);
      $('#tmo').textContent = fmt(M) + ' cm on the 1897 datum'; $('#tm110').textContent = n110 < 10 ? n110.toFixed(1) : n110.toFixed(0); $('#tm140').textContent = n140 < 10 ? n140.toFixed(1) : n140.toFixed(0); $('#tmwhen').textContent = when(M);
      const { x, w, h } = prep(tc), top = Math.max(30, Math.min(700, Math.ceil(n110 * 1.25 / 10) * 10)), xt = []; for (let y = 1930; y <= 2020; y += 15) xt.push([y, y]);
      const yt = [0, top / 2, top];
      const { sx, sy } = frame(x, w, h, { m: [24, 12, 26, 38], xd: [1923, 2026.5], yd: [0, top], xt, yt, yl: 'high waters ≥ 110 cm per year' });
      const bw = Math.max(1.5, (sx(1925) - sx(1924)) * 0.75);
      evy.forEach(([y, lag, sea]) => {
        if (sea != null) { x.fillStyle = 'rgba(92,192,173,0.45)'; x.fillRect(sx(y) - bw / 2, sy(Math.min(sea, top)), bw, sy(0) - sy(Math.min(sea, top))); }
        x.fillStyle = C.stone; x.fillRect(sx(y) - bw / 2, sy(Math.min(lag, top)), bw, sy(0) - sy(Math.min(lag, top)));
      });
      hline(x, sx, sy, [1923, 2026.5], Math.min(n110, top), C.brick);
      const lab = 'at this mean level: ' + (n110 < 10 ? n110.toFixed(1) : n110.toFixed(0)) + ' per year', ly = Math.max(34, sy(Math.min(n110, top)) - 10);
      x.font = MONO; x.fillStyle = 'rgba(6,24,30,0.85)'; x.fillRect(sx(1924), ly - 8, x.measureText(lab).width + 10, 16); x.fillStyle = C.brick; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(lab, sx(1924) + 5, ly);
      legend(x, [['in the lagoon', C.stone], ['open sea, since 2020', 'rgba(92,192,173,0.7)']], 250, 10);
    }
    $('#tm').oninput = drawTm; redraws.push(drawTm); drawTm();
  })();

  // ---------------------------------------------------------------- 7. do(): DAG + Piazza San Marco
  (function () {
    const seaShare = sl.trieste.slice(-10).reduce((a, b) => a + b, 0) / sl.venice.slice(-10).reduce((a, b) => a + b, 0);
    const nodes = [
      { k: 'tide', label: 'Tide', c: C.gold, x: 13, y: 30 }, { k: 'wind', label: 'Wind', c: C.verdigris, x: 38, y: 30 },
      { k: 'pressure', label: 'Pressure', c: C.sky, x: 63, y: 30 }, { k: 'unres', label: 'Unresolved', c: C.brick, x: 88, y: 30 },
      { k: 'season', label: 'Season', c: C.violet, x: 13, y: 86 }, { k: 'sea', label: 'Sea rise', c: '#8aa3bd', x: 38, y: 86 },
      { k: 'land', label: 'Sinking', c: '#b9a27a', x: 63, y: 86 }, { k: 'mose', label: 'MOSE gates', c: C.stone, x: 88, y: 86 },
    ];
    const on = { tide: true, wind: true, pressure: true, unres: true, season: true, sea: true, land: true, mose: false };
    let key = '2019-11-12';
    const dag = $('#dag');
    function values() {
      const e = events.events[key], i = e.peak_hour;
      return { tide: e.tide[i], wind: e.wind[i], pressure: e.pressure[i], unres: e.obs[i] - e.pred[i], season: e.seasonal[i], sea: e.base[i] * seaShare, land: e.base[i] * (1 - seaShare) };
    }
    function build() {
      const v = values();
      let svg = '<svg viewBox="0 0 100 90" preserveAspectRatio="none" aria-hidden="true"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="2.4" markerHeight="2.4" orient="auto"><path d="M0 0L10 5L0 10z" fill="' + C.muted + '"/></marker></defs>';
      const line = (x1, y1, x2, y2, off) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + C.muted + '" stroke-width="0.35" vector-effect="non-scaling-stroke" marker-end="url(#ah)" opacity="' + (off ? 0.25 : 0.9) + '"/>';
      svg += line(13, 9, 13, 21) + line(60, 9, 40, 21) + line(63, 9, 63, 21) + line(66, 9, 86, 21);
      nodes.forEach((n) => { if (n.k === 'mose' && !on.mose) return; svg += n.y < 50 ? line(n.x, 33, 50 + (n.x - 50) * 0.25, 47, !on[n.k]) : line(n.x, 72.5, 50 + (n.x - 50) * 0.25, 58, !on[n.k]); });
      dag.innerHTML = svg + '</svg>' +
        '<div class="node root" style="left:13%;top:6%">Moon &amp; Sun</div><div class="node root" style="left:63%;top:6%;width:34%">one storm system</div>' +
        '<div class="node out" style="left:50%;top:58%">Water level in Venice</div>';
      nodes.forEach((n) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'node' + (on[n.k] || n.k === 'mose' ? '' : ' off'); b.style.cssText = 'left:' + n.x + '%;top:' + (n.y < 50 ? 30 : 87) + '%;width:22%;--c:' + n.c;
        b.setAttribute('aria-pressed', on[n.k]); b.innerHTML = '<span>' + n.label + '</span><b>' + (n.k === 'mose' ? (on.mose ? 'raised' : 'down') : fmt(v[n.k]) + ' cm') + '</b>';
        b.onclick = () => { on[n.k] = !on[n.k]; build(); draw(); }; dag.appendChild(b);
      });
    }
    const c = $('#marco');
    const pct = (L) => { const t = tm.flooded_pct; if (L < 80) return 0; if (L <= t[0][0]) return t[0][1] * (L - 80) / 10; for (let i = 1; i < t.length; i++) if (L <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (L - t[i - 1][0]) / 10; return 90; };
    function draw() {
      const v = values(); let L = Object.keys(v).reduce((s, k) => s + (on[k] ? v[k] : 0), 0); const natural = L; if (on.mose && L > 90) L = 90;
      const { x, w, h } = prep(c), sy = lin(-50, 270, h - 6, 6), gx = (f) => 44 + f * (w - 44);
      // ground profile, cm above datum: lagoon bed, quay, piazza dipping towards the basilica
      const prof = [[0, -200], [0.2, -200], [0.2, 108], [0.3, 104], [0.5, 90], [0.74, 82], [0.8, 86], [1, 92]];
      const ground = (f) => { for (let i = 1; i < prof.length; i++) if (f <= prof[i][0]) { const a = prof[i - 1], b = prof[i]; return b[0] === a[0] ? b[1] : a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); } return 92; };
      // buildings: silhouettes, not to scale
      x.fillStyle = '#16404b';
      x.fillRect(gx(0.23), sy(104) - 150, gx(0.36) - gx(0.23), 150);                                       // Doge's Palace
      for (let i = 0; i < 6; i++) { x.clearRect(gx(0.238 + i * 0.02), sy(104) - 52, (gx(0.02) - gx(0)) * 0.6, 52); }
      x.fillRect(gx(0.43), 0, gx(0.49) - gx(0.43), sy(92));                                                  // Campanile, cut by the frame
      x.fillRect(gx(0.72), sy(84) - 120, gx(0.98) - gx(0.72), 120);                                          // Basilica
      for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(gx(0.765 + i * 0.085), sy(84) - 120, (gx(0.04) - gx(0)), Math.PI, 0); x.fill(); }
      for (let i = 0; i < 5; i++) { x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); const ax = gx(0.745 + i * 0.047), aw = (gx(0.016) - gx(0)); x.rect(ax - aw, sy(84) - 44, aw * 2, 44); x.arc(ax, sy(84) - 44, aw, Math.PI, 0); x.fill(); x.restore(); }
      // water
      x.fillStyle = 'rgba(92,192,173,0.55)'; x.beginPath(); x.moveTo(gx(0), sy(L));
      for (let f = 0; f <= 1.001; f += 0.01) x.lineTo(gx(f), sy(Math.max(L, ground(f))));
      for (let f = 1; f >= 0; f -= 0.01) x.lineTo(gx(f), sy(ground(f))); x.closePath(); x.fill();
      x.strokeStyle = C.verdigris; x.lineWidth = 1.5; x.beginPath(); x.moveTo(gx(0), sy(L)); x.lineTo(gx(0.2), sy(L)); x.stroke();
      // ground
      x.fillStyle = '#2a4a50'; x.beginPath(); x.moveTo(gx(0.2), h); prof.slice(2).forEach(([f, z]) => x.lineTo(gx(f), sy(z))); x.lineTo(gx(1), h); x.closePath(); x.fill();
      x.fillStyle = '#0a2228'; x.fillRect(gx(0), sy(-48), gx(0.2) - gx(0), h);
      // raised walkway (passerella), usable up to about 120 cm
      x.strokeStyle = C.stone; x.lineWidth = 2; x.beginPath(); x.moveTo(gx(0.52), sy(122)); x.lineTo(gx(0.7), sy(122)); x.stroke(); x.lineWidth = 1;
      [0.53, 0.61, 0.69].forEach((f) => { x.beginPath(); x.moveTo(gx(f), sy(122)); x.lineTo(gx(f), sy(ground(f))); x.stroke(); });
      // a person, 170 cm, standing on the pavement
      const px = gx(0.62), g0 = ground(0.62); x.strokeStyle = C.stone; x.fillStyle = C.stone; x.lineWidth = 2.5; x.lineCap = 'round';
      x.beginPath(); x.arc(px, sy(g0 + 158), 6.5, 0, 7); x.fill();
      x.beginPath(); x.moveTo(px, sy(g0 + 148)); x.lineTo(px, sy(g0 + 82)); x.lineTo(px - 6, sy(g0)); x.moveTo(px, sy(g0 + 82)); x.lineTo(px + 6, sy(g0)); x.moveTo(px - 9, sy(g0 + 100)); x.lineTo(px, sy(g0 + 138)); x.lineTo(px + 9, sy(g0 + 100)); x.stroke(); x.lineWidth = 1; x.lineCap = 'butt';
      if (L > g0) { x.fillStyle = 'rgba(92,192,173,0.5)'; x.fillRect(px - 14, sy(L), 28, sy(g0) - sy(L)); }
      // tide staff
      x.font = MONO; x.textAlign = 'right'; x.textBaseline = 'middle';
      for (let cm = -40; cm <= 260; cm += 10) { x.strokeStyle = C.muted; x.beginPath(); x.moveTo(cm % 50 === 0 ? 30 : 36, sy(cm)); x.lineTo(42, sy(cm)); x.stroke(); if (cm % 50 === 0) { x.fillStyle = C.muted; x.fillText(cm, 27, sy(cm)); } }
      x.fillStyle = C.gold; x.beginPath(); x.moveTo(42, sy(L)); x.lineTo(52, sy(L) - 5); x.lineTo(52, sy(L) + 5); x.fill();
      x.fillStyle = C.muted; x.textAlign = 'left'; x.fillText('lagoon', gx(0.02), sy(-30)); x.fillText('Piazza San Marco', gx(0.5), h - 12);
      $('#dolevel').textContent = fmt(L) + ' cm'; $('#dolevel').style.color = L >= 110 ? C.brick : L >= 80 ? C.gold : C.verdigris;
      const depth = Math.max(0, L - 85), p = pct(L);
      $('#dotext').textContent = (L < 80 ? 'The square is dry.' : depth < 1 ? 'Water is coming up through the drains.' : 'About ' + depth.toFixed(0) + ' cm of water in the square, ' + p.toFixed(0) + '% of footways flooded.') +
        (on.mose && natural > 90 ? ' The sea outside stands at ' + fmt(natural) + ' cm.' : '') + ' Observed peak: ' + (v.tide + v.wind + v.pressure + v.unres + v.season + v.sea + v.land).toFixed(0) + ' cm.';
    }
    buttons($('#doev'), evKeys.map((k) => ({ key: k, label: evShort(k), on: k === key })), (k) => { key = k; build(); draw(); });
    redraws.push(draw); build(); draw();
  })();

  // ---------------------------------------------------------------- 8. MOSE
  (function () {
    const a = $('#mose1'), b = $('#mose2');
    function draw() {
      let { x, w, h } = prep(a); const L = mose.lagoon_vs_sea, top = 20;
      let f = frame(x, w, h, { m: [26, 10, 26, 34], xd: [2019.4, 2025.6], yd: [0, top], xt: L.map((r) => [r[0], r[0]]), yt: [0, 5, 10, 15, 20], yl: 'tides ≥ 110 cm per year' });
      const bw = (f.sx(2021) - f.sx(2020)) * 0.32;
      L.forEach(([y, lag, sea]) => {
        x.fillStyle = C.verdigris; x.fillRect(f.sx(y) - bw - 1, f.sy(sea), bw, f.sy(0) - f.sy(sea));
        x.fillStyle = C.stone; x.fillRect(f.sx(y) + 1, f.sy(lag) - (lag ? 0 : 1.5), bw, f.sy(0) - f.sy(lag) + (lag ? 0 : 1.5));
        x.font = MONO; x.textAlign = 'center'; x.textBaseline = 'bottom'; x.fillStyle = C.verdigris; x.fillText(sea, f.sx(y) - bw / 2 - 1, f.sy(sea) - 2); x.fillStyle = C.stone; x.fillText(lag, f.sx(y) + bw / 2 + 1, f.sy(lag) - 3);
      });
      legend(x, [['open sea', C.verdigris], ['lagoon', C.stone]], w - 190, 10);
      ({ x, w, h } = prep(b)); const P = Object.entries(mose.per_year).map(([y, n]) => [+y, n]);
      f = frame(x, w, h, { m: [26, 10, 26, 34], xd: [2019.4, 2026.6], yd: [0, 50], xt: P.map((r) => [r[0], r[0]]), yt: [0, 10, 20, 30, 40, 50], yl: 'barrier raisings per year' });
      const bw2 = (f.sx(2021) - f.sx(2020)) * 0.6;
      P.forEach(([y, n]) => { x.fillStyle = C.gold; x.fillRect(f.sx(y) - bw2 / 2, f.sy(n), bw2, f.sy(0) - f.sy(n)); x.fillStyle = C.stone; x.font = MONO; x.textAlign = 'center'; x.textBaseline = 'bottom'; x.fillText(n, f.sx(y), f.sy(n) - 2); });
    }
    redraws.push(draw); draw();
  })();

  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => redraws.forEach((f) => f()), 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => redraws.forEach((f) => f()));
})();
