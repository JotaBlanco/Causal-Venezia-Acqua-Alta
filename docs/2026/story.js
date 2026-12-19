/* Figures for the 2026 Venice study. Canvas 2-D for charts, three.js for the relief.
   Data in ./data/*.json is written by ai-assisted-2026/src/07_counterfactuals_export.py.
   Colour is used only for data. Each quantity keeps one colour on the whole page. */
(async function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const INK = '#191919', MUTED = '#666666', GRID = '#ececec', AXIS = '#b8b8b8', PAPER = '#ffffff';
  const K = { model: '#257de0', tide: '#f47230', wind: '#00b894', pressure: '#6a4ce2', mean: '#f2a600', season: '#ee7fac', sink: '#008a17', unres: '#ec4647', obs: INK };
  const FONT = '11px -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const load = (f) => fetch('data/' + f).then((r) => r.json());
  const [week, model, events, bathy, tm, sl, mose] = await Promise.all(
    ['week.json', 'model.json', 'events.json', 'bathy.json', 'timemachine.json', 'sealevel.json', 'mose.json'].map(load));

  // ------------------------------------------------------------------ drawing helpers
  const redraws = [];
  function prep(c, square) {
    if (!c.dataset.h) c.dataset.h = c.getAttribute('height');          // the attribute is overwritten with device pixels below
    const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth;
    const h = square ? w : Math.round(Math.min(+c.dataset.h, Math.max(190, innerHeight * 0.62), Math.max(190, w * 0.8)));
    c.style.height = h + 'px'; c.width = Math.round(w * d); c.height = Math.round(h * d);
    const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.lineJoin = 'round'; x.lineCap = 'round';
    return { x, w, h };
  }
  const lin = (d0, d1, r0, r1) => (v) => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  function frame(x, w, h, o) {
    const [mt, mr, mb, ml] = o.m, sx = lin(o.xd[0], o.xd[1], ml, w - mr), sy = (o.ys || lin)(o.yd[0], o.yd[1], h - mb, mt);
    x.font = FONT; x.lineWidth = 1;
    (o.yt || []).forEach((v) => {
      const y = Math.round(sy(v)) + 0.5; x.strokeStyle = GRID; x.beginPath(); x.moveTo(ml, y); x.lineTo(w - mr, y); x.stroke();
      x.fillStyle = MUTED; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(o.yf ? o.yf(v) : v, ml - 7, y);
    });
    if (o.zero != null) { const y = Math.round(sy(o.zero)) + 0.5; x.strokeStyle = AXIS; x.beginPath(); x.moveTo(ml, y); x.lineTo(w - mr, y); x.stroke(); }
    x.textAlign = 'center'; x.textBaseline = 'top';
    (o.xt || []).forEach(([v, l]) => { const px = Math.round(sx(v)) + 0.5; x.strokeStyle = AXIS; x.beginPath(); x.moveTo(px, h - mb); x.lineTo(px, h - mb + 4); x.stroke(); x.fillStyle = MUTED; x.fillText(l, px, h - mb + 7); });
    x.strokeStyle = AXIS; x.beginPath(); x.moveTo(ml, h - mb + 0.5); x.lineTo(w - mr, h - mb + 0.5); x.stroke();
    if (o.yl) { x.fillStyle = MUTED; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(o.yl, ml, o.ylY || 2); }
    return { sx, sy, ix: lin(ml, w - mr, o.xd[0], o.xd[1]), l: ml, r: w - mr, t: mt, b: h - mb };
  }
  function path(x, xs, ys, sx, sy, color, width, dash) {
    x.beginPath(); let pen = false;
    for (let i = 0; i < ys.length; i++) {
      if (ys[i] == null) { pen = false; continue; }
      const px = sx(xs ? xs[i] : i), py = sy(ys[i]); pen ? x.lineTo(px, py) : x.moveTo(px, py); pen = true;
    }
    x.strokeStyle = color; x.lineWidth = width || 2; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]);
  }
  function wash(x, xs, ys, sx, sy, base, color) {
    x.beginPath(); x.moveTo(sx(xs[0]), sy(base)); ys.forEach((v, i) => x.lineTo(sx(xs[i]), sy(v == null ? base : v))); x.lineTo(sx(xs[xs.length - 1]), sy(base)); x.closePath();
    x.globalAlpha = 0.12; x.fillStyle = color; x.fill(); x.globalAlpha = 1;
  }
  function refline(x, f, v, label) {          // threshold: dashed, secondary ink, named with its number
    const y = Math.round(f.sy(v)) + 0.5; x.strokeStyle = MUTED; x.lineWidth = 1.5; x.setLineDash([6, 4]); x.beginPath(); x.moveTo(f.l, y); x.lineTo(f.r, y); x.stroke(); x.setLineDash([]);
    x.font = FONT; x.fillStyle = MUTED; x.textAlign = 'right'; x.textBaseline = 'bottom'; x.fillText(label, f.r - 2, y - 3);
  }
  function legend(x, items, px, py) {
    x.font = FONT; x.textAlign = 'left'; x.textBaseline = 'middle';
    items.forEach(([label, color, dash, dot]) => {
      if (dot) { x.fillStyle = color; x.beginPath(); x.arc(px + 5, py, 4, 0, 7); x.fill(); px += 14; }
      else { x.strokeStyle = color; x.lineWidth = 2; x.setLineDash(dash || []); x.beginPath(); x.moveTo(px, py); x.lineTo(px + 18, py); x.stroke(); x.setLineDash([]); px += 23; }
      x.fillStyle = INK; x.fillText(label, px, py); px += 14 + x.measureText(label).width;
    });
  }
  function dot(x, px, py, color) { x.fillStyle = PAPER; x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill(); x.fillStyle = color; x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); }
  function crosshair(x, f, px) { x.strokeStyle = AXIS; x.lineWidth = 1; x.beginPath(); x.moveTo(Math.round(px) + 0.5, f.t); x.lineTo(Math.round(px) + 0.5, f.b); x.stroke(); }
  function bar(x, bx, by, bw, bh, color, vertical) {      // square at the baseline, 4px rounded at the data end
    x.fillStyle = color; x.beginPath();
    if (x.roundRect) { vertical ? x.roundRect(bx, by, bw, bh, [4, 4, 0, 0]) : x.roundRect(bx, by, bw, bh, [0, 4, 4, 0]); } else x.rect(bx, by, bw, bh);
    x.fill();
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const tAt = (t0, h) => new Date(Date.parse(t0.replace(' ', 'T')) + h * 36e5);
  const dayLabel = (t0, h) => { const d = tAt(t0, h); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
  const stamp = (t0, h) => { const d = tAt(t0, h); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':00 UTC'; };
  const sgn = (v, n) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(n || 0);
  const row = (color, label, value) => '<div class="r"><span>' + (color ? '<i style="background:' + color + '"></i>' : '') + label + '</span><span>' + value + '</span></div>';

  // hover: draw(mx, my) returns tooltip html or null
  const tip = $('#tip');
  function hover(c, draw) {
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect(), html = draw(e.clientX - r.left, e.clientY - r.top);
      if (!html) { tip.style.display = 'none'; return; }
      tip.innerHTML = html; tip.style.display = 'block';
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = Math.min(innerWidth - tw - 8, e.clientX + 14) + 'px'; tip.style.top = Math.max(8, Math.min(innerHeight - th - 8, e.clientY - th - 10)) + 'px';
    });
    c.addEventListener('pointerleave', () => { tip.style.display = 'none'; draw(); });
    redraws.push(() => draw()); draw();
  }
  const visible = new Map();
  const io = new IntersectionObserver((es) => es.forEach((e) => visible.set(e.target, e.isIntersecting)), { rootMargin: '80px' });
  const watch = (el) => { io.observe(el); return () => visible.get(el); };
  function buttons(host, items, onPick, multi) {
    host.innerHTML = '';
    items.forEach((it) => {
      const b = document.createElement('button'); b.className = 'btn' + (it.on ? ' on' : ''); b.type = 'button';
      b.innerHTML = (it.color ? '<i style="background:' + it.color + '"></i>' : '') + it.label; b.setAttribute('aria-pressed', !!it.on);
      b.onclick = () => {
        if (multi) b.classList.toggle('on'); else { host.querySelectorAll('.btn').forEach((o) => { o.classList.remove('on'); o.setAttribute('aria-pressed', false); }); b.classList.add('on'); }
        b.setAttribute('aria-pressed', b.classList.contains('on')); onPick(it.key, b.classList.contains('on'));
      };
      host.appendChild(b);
    });
  }

  // ------------------------------------------------------------------ section navigation
  const navLinks = {};
  const navIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { Object.values(navLinks).forEach((a) => a.classList.remove('here')); navLinks[e.target.id].classList.add('here'); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('section[data-nav]').forEach((s) => {
    const a = document.createElement('a'); a.href = '#' + s.id; a.textContent = s.dataset.nav; a.title = s.querySelector('h2').textContent.replace(/^\d+/, ''); $('#chapnav').appendChild(a); navLinks[s.id] = a; navIO.observe(s);
  });

  // ------------------------------------------------------------------ Figure 1
  (function () {
    let which = 'tide'; const c = $('#week'), n = week.obs.length;
    const name = () => (which === 'tide' ? 'Tide only' : 'Tide + surge model'), col = () => (which === 'tide' ? K.tide : K.model);
    function draw(mx) {
      const { x, w, h } = prep(c), xt = []; for (let i = 0; i < n; i += 72) xt.push([i, dayLabel(week.t0, i)]);
      const f = frame(x, w, h, { m: [26, 14, 26, 36], xd: [0, n - 1], yd: [-40, 160], xt, yt: [-40, 0, 40, 80, 120, 160], zero: 0, yl: 'cm' });
      refline(x, f, 110, 'flood threshold 110 cm');
      path(x, null, week[which], f.sx, f.sy, col(), 2); path(x, null, week.obs, f.sx, f.sy, K.obs, 1.5);
      let s = 0, k = 0; week.obs.forEach((o, i) => { if (o != null && week[which][i] != null) { s += (o - week[which][i]) ** 2; k++; } });
      legend(x, [['Observed', K.obs], [name(), col()]], 70, 9);
      x.fillStyle = MUTED; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText('RMSE in this window ' + Math.sqrt(s / k).toFixed(1) + ' cm', f.r, 9);
      if (mx == null || mx < f.l || mx > f.r) return null;
      const i = Math.max(0, Math.min(n - 1, Math.round(f.ix(mx)))); crosshair(x, f, f.sx(i));
      dot(x, f.sx(i), f.sy(week[which][i]), col()); dot(x, f.sx(i), f.sy(week.obs[i]), K.obs);
      return '<b>' + stamp(week.t0, i) + '</b>' + row(K.obs, 'Observed', week.obs[i].toFixed(0) + ' cm') + row(col(), name(), week[which][i].toFixed(0) + ' cm') + row('', 'Error', sgn(week[which][i] - week.obs[i]) + ' cm');
    }
    $('#weekctl').querySelectorAll('.btn').forEach((b) => b.onclick = () => { $('#weekctl').querySelectorAll('.btn').forEach((o) => o.classList.remove('on')); b.classList.add('on'); which = b.dataset.m; draw(); });
    hover(c, draw);
  })();

  // ------------------------------------------------------------------ Figure 2
  (function () {
    const SYN = 708.734, align = { M2: 30, S2: 30, K2: 30, N2: 150, K1: 96, O1: 96, P1: 96 };
    const cols = { M2: '#257de0', S2: '#f47230', K1: '#00b894', O1: '#f2a600', P1: '#ee7fac', K2: '#008a17', N2: '#6a4ce2' };
    const cons = model.constituents.filter((r) => align[r[0]] != null).map((r) => ({ name: r[0], amp: r[1], T: r[3], on: true }));
    let t = SYN * 0.5, playing = false;
    const tide = (tt) => cons.reduce((s, k) => s + (k.on ? k.amp * Math.cos(2 * Math.PI * (tt - align[k.name]) / k.T) : 0), 0);
    const oc = $('#orrery'), tc = $('#tidecurve');
    const phase = (f) => ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'][Math.round(f * 8) % 8];
    function drawOrrery() {
      const { x, w, h } = prep(oc, true), cx = w / 2, cy = h / 2, R = w * 0.37, th = 2 * Math.PI * t / SYN;
      x.font = FONT; x.strokeStyle = AXIS; x.lineWidth = 1;
      for (let i = -2; i <= 2; i++) { const y = cy + i * 34; x.beginPath(); x.moveTo(6, y); x.lineTo(34, y); x.lineTo(28, y - 3); x.moveTo(34, y); x.lineTo(28, y + 3); x.stroke(); }   // sunlight arrows
      x.fillStyle = MUTED; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText('Sun', 6, cy + 86);
      x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
      const mx = cx - R * Math.cos(th), my = cy - R * Math.sin(th), m2 = cons.find((k) => k.name === 'M2').on, s2 = cons.find((k) => k.name === 'S2').on;
      x.save(); x.translate(cx, cy); x.lineWidth = 2;
      if (s2) { x.strokeStyle = cols.S2; x.beginPath(); x.ellipse(0, 0, 40, 31, 0, 0, 7); x.stroke(); }
      if (m2) { x.rotate(th); x.strokeStyle = cols.M2; x.beginPath(); x.ellipse(0, 0, 50, 29, 0, 0, 7); x.stroke(); }
      x.restore();
      x.fillStyle = INK; x.beginPath(); x.arc(cx, cy, 24, 0, 7); x.fill();
      x.fillStyle = PAPER; x.beginPath(); x.arc(cx, cy, 24, Math.PI / 2, Math.PI * 1.5); x.fill(); x.strokeStyle = INK; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, 24, 0, 7); x.stroke();
      x.fillStyle = INK; x.beginPath(); x.arc(mx, my, 11, 0, 7); x.fill();
      x.fillStyle = PAPER; x.beginPath(); x.arc(mx, my, 11, Math.PI / 2, Math.PI * 1.5); x.fill(); x.strokeStyle = INK; x.beginPath(); x.arc(mx, my, 11, 0, 7); x.stroke();
      x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText('Earth', cx, cy + 56); x.fillText('Moon', mx, my + 16);
      x.fillStyle = MUTED; x.textBaseline = 'bottom'; x.fillText(phase(t / SYN) + ', day ' + (t / 24).toFixed(1) + ' of 29.5', cx, h - 4);
      x.textAlign = 'left'; x.textBaseline = 'top';
      if (m2) legend(x, [['lunar bulge (M2)', cols.M2]], 6, 10); if (s2) legend(x, [['solar bulge (S2)', cols.S2]], 6, 26);
    }
    function drawCurve(mx) {
      const { x, w, h } = prep(tc), N = 360, xs = [], ys = []; for (let i = 0; i <= N; i++) { xs.push(i); ys.push(tide(t + i)); }
      const xt = []; for (let d = 0; d <= 15; d += 3) xt.push([d * 24, 'day ' + d]);
      const f = frame(x, w, h, { m: [22, 26, 26, 36], xd: [0, N], yd: [-80, 80], xt, yt: [-80, -40, 0, 40, 80], zero: 0, yl: 'cm about mean level' });
      cons.forEach((k) => { if (k.on) path(x, xs, xs.map((i) => k.amp * Math.cos(2 * Math.PI * (t + i - align[k.name]) / k.T)), f.sx, f.sy, cols[k.name], 1); });
      path(x, xs, ys, f.sx, f.sy, INK, 2);
      const day = ys.slice(0, 25); $('#moonread').textContent = 'Range over the first day: ' + (Math.max(...day) - Math.min(...day)).toFixed(0) + ' cm';
      if (mx == null || mx < f.l || mx > f.r) return null;
      const i = Math.max(0, Math.min(N, Math.round(f.ix(mx)))); crosshair(x, f, f.sx(i)); dot(x, f.sx(i), f.sy(ys[i]), INK);
      return '<b>day ' + (i / 24).toFixed(1) + '</b>' + row(INK, 'Sum', sgn(ys[i]) + ' cm') + cons.filter((k) => k.on).map((k) => row(cols[k.name], k.name, sgn(k.amp * Math.cos(2 * Math.PI * (t + i - align[k.name]) / k.T)) + ' cm')).join('');
    }
    const all = () => { drawOrrery(); drawCurve(); };
    buttons($('#constctl'), cons.map((k) => ({ key: k.name, label: k.name + ' ' + k.amp.toFixed(1), color: cols[k.name], on: true })), (key, on) => { cons.find((k) => k.name === key).on = on; all(); }, true);
    function pick(e) { const r = oc.getBoundingClientRect(), a = Math.atan2(-(e.clientY - r.top - r.height / 2), -(e.clientX - r.left - r.width / 2)); t = ((a / (2 * Math.PI) + 1) % 1) * SYN; all(); }
    let drag = false;
    oc.addEventListener('pointerdown', (e) => { drag = true; oc.setPointerCapture(e.pointerId); pick(e); });
    oc.addEventListener('pointermove', (e) => drag && pick(e)); oc.addEventListener('pointerup', () => drag = false);
    const seen = watch(oc);
    $('#moonplay').onclick = (e) => { playing = !playing; e.target.textContent = playing ? 'Pause' : 'Play'; if (playing) tick(); };
    function tick() { if (!playing) return; if (seen()) { t = (t + 1.2) % SYN; all(); } requestAnimationFrame(tick); }
    redraws.push(drawOrrery); drawOrrery(); hover(tc, drawCurve);
  })();

  // ------------------------------------------------------------------ Figure 3: relief + event charts
  const evKeys = Object.keys(events.events), evShort = (k) => events.events[k].label.replace(/ \(.*/, '');
  function contour(get, nx, ny, level, out) {       // marching squares; pushes [x1,y1,x2,y2] in grid coordinates
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = get(i, j), b = get(i + 1, j), c = get(i + 1, j + 1), d = get(i, j + 1), p = [];
      if ((a < level) !== (b < level)) p.push(i + (level - a) / (b - a), j);
      if ((b < level) !== (c < level)) p.push(i + 1, j + (level - b) / (c - b));
      if ((d < level) !== (c < level)) p.push(i + (level - d) / (c - d), j + 1);
      if ((a < level) !== (d < level)) p.push(i, j + (level - a) / (d - a));
      if (p.length >= 4) out.push(p[0], p[1], p[2], p[3]); if (p.length === 8) out.push(p[4], p[5], p[6], p[7]);
    }
  }
  (function () {
    let key = '2019-11-12', ev = events.events[key], T = 60, playing = !still;
    const at = (a, t) => { const i = Math.max(0, Math.min(a.length - 2, Math.floor(t))), f = t - i; return a[i] == null || a[i + 1] == null ? (a[i] == null ? a[i + 1] : a[i]) : a[i] + (a[i + 1] - a[i]) * f; };
    const nla = events.lats.length, nlo = events.lons.length;
    const fieldAt = (F, t, cell) => { const st = ev.field_step_h, ti = Math.max(0, Math.min(F.length - 2, Math.floor(t / st))), tf = Math.min(1, Math.max(0, t / st - ti)); return F[ti][cell] * (1 - tf) + F[ti + 1][cell] * tf; };
    function wind(lon, lat, t) {
      const fx = (lon - events.lons[0]) / 0.5, fy = (lat - events.lats[0]) / 0.5, i = Math.max(0, Math.min(nlo - 2, Math.floor(fx))), j = Math.max(0, Math.min(nla - 2, Math.floor(fy))), a = fx - i, b = fy - j;
      const s = (F) => (fieldAt(F, t, j * nlo + i) * (1 - a) + fieldAt(F, t, j * nlo + i + 1) * a) * (1 - b) + (fieldAt(F, t, (j + 1) * nlo + i) * (1 - a) + fieldAt(F, t, (j + 1) * nlo + i + 1) * a) * b;
      return [s(ev.u) / 10, s(ev.v) / 10];
    }
    const c1 = $('#evchart'), c2 = $('#evsurge'), n = () => ev.obs.length;
    let f1 = null;
    function drawLevel(mx) {
      const { x, w, h } = prep(c1), tot = ev.tide.map((v, i) => v + ev.base[i] + ev.seasonal[i]);
      const all = ev.obs.concat(ev.pred, tot).filter((v) => v != null), lo = Math.floor(Math.min(...all) / 40) * 40, hi = Math.ceil(Math.max(...all, 120) / 40) * 40;
      const xt = []; for (let i = 0; i < n(); i += 24) xt.push([i, dayLabel(ev.t0, i)]); const yt = []; for (let v = lo; v <= hi; v += 40) yt.push(v);
      const f = f1 = frame(x, w, h, { m: [26, 12, 26, 36], xd: [0, n() - 1], yd: [lo, hi], xt, yt, zero: 0, yl: 'cm', ylY: 14 });
      refline(x, f, 110, '110 cm');
      path(x, null, tot, f.sx, f.sy, K.tide, 1.5); path(x, null, ev.pred, f.sx, f.sy, K.model, 2); path(x, null, ev.obs, f.sx, f.sy, K.obs, 1.5);
      legend(x, [['Observed', K.obs], ['Model', K.model], ['Tide + mean level', K.tide]], 36, 7);
      const hx = mx != null && mx >= f.l && mx <= f.r ? f.ix(mx) : null, tt = hx == null ? T : hx;
      crosshair(x, f, f.sx(tt)); const o = at(ev.obs, tt), p = at(ev.pred, tt); if (p != null) dot(x, f.sx(tt), f.sy(p), K.model); if (o != null) dot(x, f.sx(tt), f.sy(o), K.obs);
      if (hx == null) return null;
      return '<b>' + stamp(ev.t0, Math.round(hx)) + '</b>' + row(K.obs, 'Observed', o == null ? 'no data' : o.toFixed(0) + ' cm') + row(K.model, 'Model', p.toFixed(0) + ' cm') + row(K.tide, 'Tide + mean level', at(tot, tt).toFixed(0) + ' cm');
    }
    function drawSurge(mx) {
      const { x, w, h } = prep(c2), xs = ev.wind.map((_, i) => i), both = ev.wind.concat(ev.pressure), lo = Math.min(-20, Math.floor(Math.min(...both) / 20) * 20), hi = Math.max(60, Math.ceil(Math.max(...both) / 20) * 20);
      const xt = []; for (let i = 0; i < n(); i += 24) xt.push([i, dayLabel(ev.t0, i)]); const yt = []; for (let v = lo; v <= hi; v += 20) yt.push(v);
      const f = frame(x, w, h, { m: [26, 12, 26, 36], xd: [0, n() - 1], yd: [lo, hi], xt, yt, zero: 0, yl: 'cm', ylY: 14 });
      wash(x, xs, ev.wind, f.sx, f.sy, 0, K.wind); wash(x, xs, ev.pressure, f.sx, f.sy, 0, K.pressure);
      path(x, null, ev.pressure, f.sx, f.sy, K.pressure, 2); path(x, null, ev.wind, f.sx, f.sy, K.wind, 2);
      legend(x, [['Wind term', K.wind], ['Pressure term', K.pressure]], 36, 7);
      const hx = mx != null && mx >= f.l && mx <= f.r ? f.ix(mx) : null, tt = hx == null ? T : hx;
      crosshair(x, f, f.sx(tt)); dot(x, f.sx(tt), f.sy(at(ev.pressure, tt)), K.pressure); dot(x, f.sx(tt), f.sy(at(ev.wind, tt)), K.wind);
      if (hx == null) return null;
      return '<b>' + stamp(ev.t0, Math.round(hx)) + '</b>' + row(K.wind, 'Wind term', sgn(at(ev.wind, tt)) + ' cm') + row(K.pressure, 'Pressure term', sgn(at(ev.pressure, tt)) + ' cm');
    }
    function readout() {
      const o = at(ev.obs, T), p = at(ev.pred, T);
      $('#evread').textContent = stamp(ev.t0, Math.floor(T)) + ' · observed ' + (o == null ? 'n/a' : o.toFixed(0) + ' cm') + ' · model ' + (p == null ? 'n/a' : p.toFixed(0) + ' cm') + ' · ' + ev.gauge.replace(/ \(.*/, '');
    }
    const drawCharts = () => { drawLevel(); drawSurge(); readout(); };
    const setT = (v) => { T = Math.max(0, Math.min(n() - 1, v)); $('#evtime').value = T; };
    c1.addEventListener('pointerdown', (e) => { if (!f1) return; const r = c1.getBoundingClientRect(), v = f1.ix(e.clientX - r.left); if (v >= 0 && v <= n() - 1) { setT(v); playing = false; $('#evplay').textContent = 'Play'; drawCharts(); } });
    buttons($('#evctl'), evKeys.map((k) => ({ key: k, label: events.events[k].label, on: k === key })), (k) => { key = k; ev = events.events[k]; setT(ev.peak_hour - 30); drawCharts(); });
    $('#evtime').oninput = (e) => { T = +e.target.value; drawCharts(); };
    $('#evplay').textContent = playing ? 'Pause' : 'Play';
    $('#evplay').onclick = (e) => { playing = !playing; e.target.textContent = playing ? 'Pause' : 'Play'; };
    setT(ev.peak_hour - 30); hover(c1, drawLevel); hover(c2, drawSurge); readout();

    $('#scale').innerHTML = '<span>Sea surface relative to mean level, cm</span><div class="bar"></div><div class="ticks"><span>−100</span><span>0</span><span>+100</span></div>';
    const host = $('#scene'); let render = null;
    try { if (!window.THREE) throw 0; render = buildScene(); } catch (err) { if (err) console.error(err); host.insertAdjacentHTML('beforeend', '<p style="padding:1rem;color:#666;font-size:0.85rem">The relief needs WebGL, which is not available in this browser. The charts are unaffected.</p>'); }

    function buildScene() {
      const T3 = THREE, renderer = new T3.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0xffffff, 1); host.prepend(renderer.domElement);
      const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(26, 1, 0.1, 100);
            const la = bathy.lats, lo = bathy.lons, NY = la.length, NX = lo.length, dl = lo[1] - lo[0];
      const X = (lon) => (lon - 16) * 0.74, Z = (lat) => -(lat - 42.75), HW = 0.0026;          // HW: scene units per cm of water
      const landY = (z) => 0.05 + Math.min(z, 2600) / 2600 * 0.2, seaY = (z) => Math.max(z, -1300) / 1300 * 0.42 - 0.02;
      // relief with the hillshade computed here and baked into vertex colours (light from the north-west, the cartographic
      // convention): slope over a 3-cell window, so the shading reads as landform and not as grid noise
      const pos = new Float32Array(NY * NX * 3), col = new Float32Array(NY * NX * 3), idx = [], tmp = new T3.Color();
      const s0 = new T3.Color('#e6e9eb'), s1 = new T3.Color('#a3acb4'), zr = (j, i) => bathy.z[Math.max(0, Math.min(NY - 1, j))][Math.max(0, Math.min(NX - 1, i))], zs = new Float32Array(NY * NX);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { let a = 0; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) a += zr(j + dj, i + di); zs[j * NX + i] = a / 25; }
      const zc = (j, i) => zs[Math.max(0, Math.min(NY - 1, j)) * NX + Math.max(0, Math.min(NX - 1, i))];
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const z = bathy.z[j][i], k = (j * NX + i) * 3; pos[k] = X(lo[i]); pos[k + 2] = Z(la[j]); pos[k + 1] = z >= 0 ? landY(z) : seaY(z);
        const zf = z >= 0 ? 1 / 420 : 1 / 700, dzx = (zc(j, i + 2) - zc(j, i - 2)) * zf, dzy = (zc(j + 2, i) - zc(j - 2, i)) * zf;
        const sh = Math.tanh((dzx - dzy) * 0.5);                       // > 0 on slopes facing north-west
        if (z >= 0) { const g = 0.94 + sh * 0.2 - Math.min(0.05, z / 40000); tmp.setRGB(Math.min(1, g), Math.min(1, g * 0.995), Math.min(1, g * 0.98)); }
        else { tmp.copy(s0).lerp(s1, Math.min(1, Math.sqrt(-z / 1300))); tmp.multiplyScalar(1 + sh * 0.12); }
        col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
      }
      for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i; idx.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1); }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 3)); g.setIndex(idx);
      scene.add(new T3.Mesh(g, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.DoubleSide })));
      // coastline as an ink line
      const segs = []; contour((i, j) => bathy.z[j][i], NX, NY, -0.5, segs);
      const cp = new Float32Array(segs.length / 2 * 3);
      for (let s = 0; s < segs.length / 2; s++) { cp[s * 3] = X(lo[0] + segs[s * 2] * dl); cp[s * 3 + 1] = 0.052; cp[s * 3 + 2] = Z(la[0] + segs[s * 2 + 1] * dl); }
      const cg = new T3.BufferGeometry(); cg.setAttribute('position', new T3.BufferAttribute(cp, 3));
      scene.add(new T3.LineSegments(cg, new T3.LineBasicMaterial({ color: 0x191919 })));
      // sea surface, every second grid point, sea cells only
      const WX = Math.ceil(NX / 2), WY = Math.ceil(NY / 2), wpos = new Float32Array(WX * WY * 3), wcol = new Float32Array(WX * WY * 3), widx = [], sAx = new Float32Array(WX * WY);
      for (let j = 0; j < WY; j++) for (let i = 0; i < WX; i++) { const k = (j * WX + i) * 3; wpos[k] = X(lo[i * 2]); wpos[k + 2] = Z(la[j * 2]); sAx[j * WX + i] = Math.max(0, Math.min(1, (la[j * 2] - 40.0) / 5.6)); }
      const sea = (i, j) => bathy.z[Math.min(NY - 1, j * 2)][Math.min(NX - 1, i * 2)] < 0;
      const basin = new Uint8Array(WX * WY), stack = [Math.round((43.5 - la[0]) / dl / 2) * WX + Math.round((14.8 - lo[0]) / dl / 2)];
      while (stack.length) { const k = stack.pop(), i = k % WX, j = (k / WX) | 0; if (basin[k] || !sea(i, j)) continue; basin[k] = 1; if (i > 0) stack.push(k - 1); if (i < WX - 1) stack.push(k + 1); if (j > 0) stack.push(k - WX); if (j < WY - 1) stack.push(k + WX); }
      for (let j = 0; j < WY - 1; j++) for (let i = 0; i < WX - 1; i++) if (sea(i, j) || sea(i + 1, j) || sea(i, j + 1) || sea(i + 1, j + 1)) { const a = j * WX + i; if (!(basin[a] || basin[a + 1] || basin[a + WX] || basin[a + WX + 1])) continue; widx.push(a, a + WX, a + 1, a + 1, a + WX, a + WX + 1); }
      const wg = new T3.BufferGeometry(); wg.setAttribute('position', new T3.BufferAttribute(wpos, 3)); wg.setAttribute('color', new T3.BufferAttribute(wcol, 3)); wg.setIndex(widx);
      scene.add(new T3.Mesh(wg, new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, side: T3.DoubleSide, depthWrite: false })));
      const cLo = new T3.Color('#257de0'), cMid = new T3.Color('#efefef'), cHi = new T3.Color('#ec4647');
      // wind: particles with fading trails
      const NP = 900, TR = 14, tp = new Float32Array(NP * TR * 6), tc = new Float32Array(NP * TR * 8), P = [];
      const spawn = () => ({ lon: 12 + Math.random() * 8, lat: 39.5 + Math.random() * 6.5, age: 0, life: 60 + Math.random() * 60, h: [] });
      for (let i = 0; i < NP; i++) { const p = spawn(); p.age = Math.random() * p.life; P.push(p); }
      const tg = new T3.BufferGeometry(); tg.setAttribute('position', new T3.BufferAttribute(tp, 3)); tg.setAttribute('color', new T3.BufferAttribute(tc, 4));
      scene.add(new T3.LineSegments(tg, new T3.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: false })));
      // isobars
      const MAXI = 6000, ip = new Float32Array(MAXI * 6), ig = new T3.BufferGeometry(); ig.setAttribute('position', new T3.BufferAttribute(ip, 3));
      scene.add(new T3.LineSegments(ig, new T3.LineBasicMaterial({ color: 0x7a7a7a, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false })));
      const pin = new T3.Mesh(new T3.CylinderGeometry(0.012, 0.012, 1, 8), new T3.MeshBasicMaterial({ color: 0x191919 })); scene.add(pin);
      // place labels
      const places = [['Venice', 12.34, 45.43, 1], ['Trieste', 13.77, 45.65], ['Ancona', 13.51, 43.62], ['Split', 16.44, 43.51], ['Bari', 16.87, 41.13], ['Otranto', 18.49, 40.15]];
      const lab = $('#labels'); lab.innerHTML = places.map((p) => '<span' + (p[3] ? ' class="main" style="transform:translate(calc(-100% - 8px),-50%)"' : '') + '>' + p[0] + '</span>').join('') + '<span class="low">L</span>';
      const spans = lab.querySelectorAll('span');
      let az = 0.2, el = 1.05, dragging = null;
      host.addEventListener('pointerdown', (e) => { dragging = [e.clientX, e.clientY, az, el]; host.setPointerCapture(e.pointerId); });
      host.addEventListener('pointermove', (e) => { if (dragging) { az = dragging[2] - (e.clientX - dragging[0]) * 0.006; el = Math.max(0.35, Math.min(1.5, dragging[3] + (e.clientY - dragging[1]) * 0.005)); } });
      host.addEventListener('pointerup', () => dragging = null);
      function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      resize(); redraws.push(resize);
      const v3 = new T3.Vector3(), pgrid = new Float32Array(nla * nlo), YW = 0.3;
      const proj = (x, y, z, s) => { v3.set(x, y, z).project(cam); s.style.left = ((v3.x + 1) / 2 * host.clientWidth) + 'px'; s.style.top = ((1 - v3.y) / 2 * host.clientHeight) + 'px'; };
      function advect() {
        for (let i = 0; i < NP; i++) {
          const p = P[i], [u, v] = wind(p.lon, p.lat, T), sp = Math.hypot(u, v), k = 0.0038;
          p.h.unshift(p.lon, p.lat); if (p.h.length > (TR + 1) * 2) p.h.length = (TR + 1) * 2;
          p.lon += u * k / 0.74; p.lat += v * k; p.age++;
          if (p.age > p.life || p.lon < 12 || p.lon > 20 || p.lat < 39.5 || p.lat > 46) Object.assign(p, spawn());
          const a0 = Math.min(1, 0.12 + sp / 14) * Math.min(1, p.age / 10, (p.life - p.age) / 10);
          for (let s = 0; s < TR; s++) {
            const o = (i * TR + s) * 6, oc = (i * TR + s) * 8;
            const ok = p.h.length >= (s + 1) * 2 && p.age > s;
            const x1 = !ok ? p.lon : s === 0 ? p.lon : p.h[(s - 1) * 2], y1 = !ok ? p.lat : s === 0 ? p.lat : p.h[(s - 1) * 2 + 1], x2 = ok ? p.h[s * 2] : x1, y2 = ok ? p.h[s * 2 + 1] : y1;
            tp[o] = X(x1); tp[o + 1] = YW; tp[o + 2] = Z(y1); tp[o + 3] = X(ok ? x2 : x1); tp[o + 4] = YW; tp[o + 5] = Z(ok ? y2 : y1);
            const a = ok ? a0 * (1 - s / TR) : 0, b = ok ? a0 * (1 - (s + 1) / TR) : 0;
            tc[oc] = 0.1; tc[oc + 1] = 0.1; tc[oc + 2] = 0.1; tc[oc + 3] = a; tc[oc + 4] = 0.1; tc[oc + 5] = 0.1; tc[oc + 6] = 0.1; tc[oc + 7] = b;
          }
        }
      }
      for (let i = 0; i < 40; i++) advect();
      return function (now) {
        const fit = Math.max(1, 1.15 / cam.aspect), Rr = 13.6 * fit;
        cam.position.set(Rr * Math.sin(az) * Math.cos(el), Rr * Math.sin(el), Rr * Math.cos(az) * Math.cos(el)); cam.lookAt(0, 0, 0.15); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
        const surge = (at(ev.wind, T) || 0) + (at(ev.pressure, T) || 0), tide = at(ev.tide, T) || 0;
        for (let k = 0; k < WX * WY; k++) {
          const s = sAx[k], eta = surge * Math.pow(s, 1.6) + tide * (0.25 + 0.75 * s);                  // cm above mean level; schematic along the axis
          wpos[k * 3 + 1] = 0.07 + Math.max(-0.05, eta * HW);
          const f = Math.max(-1, Math.min(1, eta / 100)); f < 0 ? tmp.copy(cMid).lerp(cLo, -f) : tmp.copy(cMid).lerp(cHi, f);
          wcol[k * 3] = tmp.r; wcol[k * 3 + 1] = tmp.g; wcol[k * 3 + 2] = tmp.b;
        }
        wg.attributes.position.needsUpdate = true; wg.attributes.color.needsUpdate = true;
        advect(); tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true;
        // isobars every 4 hPa from the interpolated pressure field
        let pmin = 1e9, pcell = 0; for (let cidx = 0; cidx < nla * nlo; cidx++) { pgrid[cidx] = 900 + fieldAt(ev.p, T, cidx) / 10; if (pgrid[cidx] < pmin) { pmin = pgrid[cidx]; pcell = cidx; } }
        const isos = []; for (let L = 972; L <= 1040; L += 4) contour((i, j) => pgrid[j * nlo + i], nlo, nla, L, isos);
        const ns = Math.min(MAXI, isos.length / 4);
        for (let s = 0; s < ns; s++) for (let e = 0; e < 2; e++) { const o = s * 6 + e * 3; ip[o] = X(events.lons[0] + isos[s * 4 + e * 2] * 0.5); ip[o + 1] = YW; ip[o + 2] = Z(events.lats[0] + isos[s * 4 + e * 2 + 1] * 0.5); }
        ig.setDrawRange(0, ns * 2); ig.attributes.position.needsUpdate = true;
        // Venice gauge: a staff from the datum to the current level
        const lev = (at(ev.obs, T) != null ? at(ev.obs, T) : at(ev.pred, T)) || 0, top = 0.07 + Math.max(0, lev) * HW + 0.06;
        pin.scale.y = top - 0.05; pin.position.set(X(12.34), 0.05 + (top - 0.05) / 2, Z(45.43));
        places.forEach((p, i) => proj(X(p[1]), i === 0 ? top : 0.09, Z(p[2]), spans[i]));
        spans[0].textContent = 'Venice ' + sgn(lev) + ' cm';
        const low = spans[places.length]; if (pmin < 1004) { low.style.display = ''; proj(X(events.lons[pcell % nlo]), YW, Z(events.lats[Math.floor(pcell / nlo)]), low); low.textContent = 'L ' + pmin.toFixed(0); } else low.style.display = 'none';
        renderer.render(scene, cam);
      };
    }
    const seen = watch(host); let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (seen()) { if (playing) { T += dt * 4; if (T > n() - 1) T = 0; $('#evtime').value = T; drawCharts(); } if (render) render(now); }
      requestAnimationFrame(loop);
    }
    if (render) render(0); requestAnimationFrame(loop);
  })();

  // ------------------------------------------------------------------ Figure 4
  (function () {
    const c = $('#pulse'), q = model.kern.q, k3 = model.kern.c, T1 = model.physics.T1_h, N = 204, P0 = 12, off = model.pulse.hours.indexOf(0);
    function draw(mx) {
      const sp = +$('#sspeed').value, dur = +$('#sdur').value; $('#sspeedo').textContent = sp + ' m/s'; $('#sduro').textContent = dur + ' h';
      const r = new Array(N + P0).fill(0);
      for (let t = 0; t < N; t++) { let s = 0; for (let k = Math.max(0, t - dur + 1); k <= t && k < q.length; k++) s += q[k] * sp * sp + k3[k] * sp * sp * sp; r[t + P0] = s; }
      const { x, w, h } = prep(c), hi = Math.max(60, Math.ceil(Math.max(...r) / 20) * 20), xs = r.map((_, i) => i - P0), ref = sp === 15 && dur === 24;
      const xt = []; for (let i = 0; i <= N; i += 24) xt.push([i, i + ' h']); const yt = []; for (let v = -20; v <= hi; v += 20) yt.push(v);
      const f = frame(x, w, h, { m: [26, 14, 26, 36], xd: [-P0, N], yd: [-25, hi], xt, yt, zero: 0, yl: 'cm' });
      x.fillStyle = '#f3f3f3'; x.fillRect(f.sx(0), f.t, f.sx(dur) - f.sx(0), f.b - f.t - 1);
      frame(x, w, h, { m: [26, 14, 26, 36], xd: [-P0, N], yd: [-25, hi], yt, zero: 0 });
      x.fillStyle = MUTED; x.font = FONT; x.textAlign = 'left'; x.textBaseline = 'bottom'; x.fillText('wind on', f.sx(0) + 4, f.b - 5);
      for (let k = 1; dur + k * T1 < N; k++) { const px = f.sx(dur + k * T1); x.strokeStyle = INK; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, f.b); x.lineTo(px, f.b - 8); x.stroke(); }
      if (ref) path(x, xs.slice(0, 132), model.pulse.fir.slice(off - P0, off + 120), f.sx, f.sy, K.tide, 1.5);
      path(x, xs, r, f.sx, f.sy, K.model, 2);
      legend(x, ref ? [['Oscillator model', K.model], ['Unconstrained regression', K.tide]] : [['Oscillator model', K.model]], 70, 9);
      let pk = 0; r.forEach((v, i) => { if (v > r[pk]) pk = i; }); dot(x, f.sx(pk - P0), f.sy(r[pk]), K.model);
      x.fillStyle = INK; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(r[pk].toFixed(0) + ' cm at ' + (pk - P0) + ' h', f.sx(pk - P0) + 10, f.sy(r[pk]) - 2);
      if (mx == null || mx < f.l || mx > f.r) return null;
      const i = Math.max(0, Math.min(N + P0 - 1, Math.round(f.ix(mx)) + P0)); crosshair(x, f, f.sx(i - P0)); dot(x, f.sx(i - P0), f.sy(r[i]), K.model);
      return '<b>' + (i - P0) + ' h after onset</b>' + row(K.model, 'Oscillator model', sgn(r[i], 1) + ' cm') + (ref && i < 132 ? row(K.tide, 'Unconstrained', sgn(model.pulse.fir[off - P0 + i], 1) + ' cm') : '') + (i - P0 > dur ? row('', 'Since wind stopped', ((i - P0 - dur) / T1).toFixed(2) + ' periods') : '');
    }
    $('#sspeed').oninput = () => draw(); $('#sdur').oninput = () => draw(); hover(c, draw);
  })();

  // ------------------------------------------------------------------ Figure 5
  (function () {
    const c = $('#board'), B = Object.fromEntries(model.board.map((b) => [b.key, b]));
    const names = { tide: 'Astronomical tide only', blackbox: 'Gradient boosting, no physics', ib: 'Tide + local pressure', fir: 'Tide + unconstrained lag regression', osc: 'Tide + oscillator model', 'osc+gbm': 'Tide + oscillator + gradient boosting' };
    const rows = [{ name: 'Prophet, 9 tidal seasonalities (2020)', v: model.prophet2020.rmse_test, r2: model.prophet2020.r2_test, hits: null, tr: model.prophet2020.rmse_train }]
      .concat(['tide', 'blackbox', 'ib', 'fir', 'osc', 'osc+gbm'].map((k) => ({ name: names[k], v: B[k].test.rmse, r2: B[k].test.r2, hits: B[k].test.hits, fa: B[k].test.false_alarms, tr: B[k].train.rmse, key: k })));
    let geo = null;
    function draw(mx, my) {
      const { x, w, h } = prep(c), narrow = w < 640, l = narrow ? 8 : 268, rw = 150, top = 26, rowH = (h - top - 4) / rows.length, sc = lin(0, 17, 0, w - l - rw - 40), bh = Math.min(20, rowH * (narrow ? 0.36 : 0.56));
      geo = { top, rowH }; x.font = FONT; x.textBaseline = 'middle'; x.fillStyle = MUTED; x.textAlign = 'left'; x.fillText('RMSE, cm', l, 10); x.textAlign = 'right'; x.fillText('R²', w - 92, 10); x.fillText('Days detected', w - 2, 10);
      const hi = my != null && my > top ? Math.floor((my - top) / rowH) : -1;
      rows.forEach((r, i) => {
        const y = top + i * rowH, by = narrow ? y + rowH * 0.52 : y + (rowH - bh) / 2, cy = by + bh / 2;
        if (i === hi) { x.fillStyle = '#f6f6f6'; x.fillRect(0, y, w, rowH); }
        x.strokeStyle = GRID; x.lineWidth = 1; x.beginPath(); x.moveTo(0, Math.round(y) + 0.5); x.lineTo(w, Math.round(y) + 0.5); x.stroke();
        x.textAlign = 'left'; x.fillStyle = INK; x.font = (r.key === 'osc' ? '600 ' : '') + '13px -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif'; x.fillText(r.name, 8, narrow ? y + rowH * 0.26 : cy);
        bar(x, l, by, sc(r.v), bh, r.key === 'osc' ? K.model : '#b9c0c7'); x.font = FONT; x.fillStyle = INK; x.fillText(r.v.toFixed(1), l + sc(r.v) + 7, cy);
        x.textAlign = 'right'; x.fillText(r.r2.toFixed(2), w - 92, cy); x.fillText(r.hits == null ? 'not measured' : r.hits + ' of 49', w - 2, cy);
      });
      if (hi < 0 || hi >= rows.length) return null; const r = rows[hi];
      return '<b>' + r.name + '</b>' + row('', 'RMSE test 2010–2015', r.v.toFixed(2) + ' cm') + row('', 'RMSE train 1983–2009', r.tr.toFixed(2) + ' cm') + row('', 'R² test', r.r2.toFixed(3)) + (r.hits == null ? '' : row('', 'Days ≥ 110 cm detected', r.hits + ' of 49') + row('', 'False alarms', r.fa));
    }
    hover(c, draw);
  })();

  // ------------------------------------------------------------------ Figure 6
  (function () {
    const c = $('#sl');
    const gy = [], gv = [], gt = [], gd = [];                          // series with a null wherever a year is missing
    sl.years.forEach((y, i) => { if (i && y - sl.years[i - 1] > 1) { gy.push(y - 0.5); gv.push(null); gt.push(null); gd.push(null); } gy.push(y); gv.push(sl.venice[i]); gt.push(sl.trieste[i]); gd.push(sl.diff[i]); });
    function draw(mx) {
      const { x, w, h } = prep(c), split = Math.round(h * 0.6), xt = []; for (let y = 1880; y <= 2020; y += 20) xt.push([y, y]);
      const f = frame(x, w, split, { m: [22, 58, 14, 36], xd: [1875, 2026], yd: [-10, 40], yt: [-10, 0, 10, 20, 30, 40], zero: 0, yl: 'cm, relative to 1890–1925' });
      const band = (ff) => { x.fillStyle = '#f3f3f3'; x.fillRect(ff.sx(1930), ff.t, ff.sx(1970) - ff.sx(1930), ff.b - ff.t - 1); };
      band(f); frame(x, w, split, { m: [22, 58, 14, 36], xd: [1875, 2026], yd: [-10, 40], yt: [-10, 0, 10, 20, 30, 40], zero: 0 });
      x.fillStyle = MUTED; x.font = FONT; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText('groundwater extraction', (f.sx(1930) + f.sx(1970)) / 2, f.t + 3);
      path(x, gy, gt, f.sx, f.sy, K.tide, 2); path(x, gy, gv, f.sx, f.sy, K.model, 2);
      const last = sl.years.length - 1; x.fillStyle = INK; x.textAlign = 'left'; x.textBaseline = 'middle';
      dot(x, f.sx(sl.years[last]), f.sy(sl.venice[last]), K.model); dot(x, f.sx(sl.years[last]), f.sy(sl.trieste[last]), K.tide);
      x.fillStyle = INK; x.fillText('Venice', f.r + 8, f.sy(sl.venice[last])); x.fillText('Trieste', f.r + 8, f.sy(sl.trieste[last]));
      x.save(); x.translate(0, split);
      const g = frame(x, w, h - split, { m: [22, 58, 24, 36], xd: [1875, 2026], yd: [-10, 20], xt, yt: [-10, 0, 10, 20], zero: 0, yl: 'Venice − Trieste, cm', ylY: 4 });
      band(g); frame(x, w, h - split, { m: [22, 58, 24, 36], xd: [1875, 2026], yd: [-10, 20], yt: [-10, 0, 10, 20], zero: 0 });
      wash(x, gy, gd, g.sx, g.sy, 0, K.sink); path(x, gy, gd, g.sx, g.sy, K.sink, 2);
      x.restore();
      if (mx == null || mx < f.l || mx > f.r) return null;
      let i = 0, best = 1e9; sl.years.forEach((y, k) => { const d = Math.abs(f.sx(y) - mx); if (d < best) { best = d; i = k; } });
      const px = f.sx(sl.years[i]); crosshair(x, { t: f.t, b: h - 24 }, px); dot(x, px, f.sy(sl.venice[i]), K.model); dot(x, px, f.sy(sl.trieste[i]), K.tide); dot(x, px, split + g.sy(sl.diff[i]), K.sink);
      return '<b>' + sl.years[i] + '</b>' + row(K.model, 'Venice', sgn(sl.venice[i], 1) + ' cm') + row(K.tide, 'Trieste', sgn(sl.trieste[i], 1) + ' cm') + row(K.sink, 'Difference', sgn(sl.diff[i], 1) + ' cm');
    }
    hover(c, draw);
  })();

  // ------------------------------------------------------------------ Figure 7
  (function () {
    const c = $('#tmchart'), ann = tm.annual_mean, evy = Object.fromEntries(tm.events_per_year.map((r) => [r[0], r[1]]));
    $('#tmn').textContent = tm.n_high_waters.toLocaleString('en-US');
    const perYear = (M, thr) => tm.counts.reduce((s, n, i) => s + (tm.bin0 + i + 0.5 + M >= thr ? n : 0), 0) / tm.years;
    const dec = [];                                                     // observed decades before the barriers
    for (let d = 1930; d <= 2010; d += 10) { const a = ann.filter((r) => r[0] >= d && r[0] < d + 10), e = a.map((r) => evy[r[0]]).filter((v) => v != null); if (a.length >= 8 && e.length >= 8) dec.push({ d, m: a.reduce((s, r) => s + r[1], 0) / a.length, n: e.reduce((s, v) => s + v, 0) / e.length }); }
    const recent = ann.slice(-10).reduce((s, r) => s + r[1], 0) / 10, xs = []; for (let M = 0; M <= 120; M++) xs.push(M);
    const c110 = xs.map((M) => perYear(M, 110)), c140 = xs.map((M) => perYear(M, 140)), logs = (a, b, r0, r1) => { const f = lin(Math.log10(a), Math.log10(b), r0, r1); return (v) => f(Math.log10(Math.max(v, a))); };
    function draw(mx) {
      const M = +$('#tm').value; $('#tmo').textContent = sgn(M) + ' cm (' + sgn(M - recent) + ' cm relative to 2016–2025)';
      const { x, w, h } = prep(c), xt = []; for (let v = 0; v <= 120; v += 20) xt.push([v, v]);
      const f = frame(x, w, h, { m: [26, 16, 40, 44], xd: [0, 120], yd: [0.1, 1000], ys: logs, xt, yt: [0.1, 1, 10, 100, 1000], yl: 'high waters per year' });
      x.fillStyle = MUTED; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText('mean level, cm above the 1897 datum', (f.l + f.r) / 2, f.b + 22);
      const clip = (ys) => ys.map((v) => (v < 0.1 ? null : v));
      path(x, xs, clip(c140), f.sx, f.sy, K.tide, 2); path(x, xs, clip(c110), f.sx, f.sy, K.model, 2);
      const placed = []; dec.slice().reverse().forEach((p) => { if (p.n < 0.1) return; const px = f.sx(p.m), py = f.sy(p.n); dot(x, px, py, INK); if (placed.some((q) => Math.abs(q[0] - px) < 60 && Math.abs(q[1] - py) < 16)) return; placed.push([px, py]); x.fillStyle = MUTED; x.textAlign = 'right'; x.textBaseline = 'bottom'; x.fillText(p.d + 's', px - 6, py - 3); });
      legend(x, [['≥ 110 cm', K.model], ['≥ 140 cm', K.tide], ['Observed decades, ≥ 110 cm', INK, null, true]], f.l + 140, 9);
      const mm = mx != null && mx >= f.l && mx <= f.r ? Math.round(f.ix(mx)) : M, n110 = perYear(mm, 110), n140 = perYear(mm, 140);
      crosshair(x, f, f.sx(mm)); if (n110 >= 0.1) dot(x, f.sx(mm), f.sy(n110), K.model); if (n140 >= 0.1) dot(x, f.sx(mm), f.sy(n140), K.tide);
      if (mm === M) { x.fillStyle = INK; x.textAlign = mm > 85 ? 'right' : 'left'; x.textBaseline = 'top'; const tx = f.sx(mm) + (mm > 85 ? -8 : 8); x.fillText((n110 < 10 ? n110.toFixed(1) : n110.toFixed(0)) + ' per year ≥ 110 cm', tx, f.t + 4); x.fillText((n140 < 10 ? n140.toFixed(1) : n140.toFixed(0)) + ' per year ≥ 140 cm', tx, f.t + 19); }
      if (mx == null || mx < f.l || mx > f.r) return null;
      return '<b>Mean level ' + sgn(mm) + ' cm</b>' + row(K.model, '≥ 110 cm', (n110 < 10 ? n110.toFixed(1) : n110.toFixed(0)) + ' per year') + row(K.tide, '≥ 140 cm', (n140 < 10 ? n140.toFixed(1) : n140.toFixed(0)) + ' per year');
    }
    $('#tm').oninput = () => draw();
    c.addEventListener('pointerdown', (e) => { const r = c.getBoundingClientRect(), w = c.clientWidth, v = Math.round(lin(44, w - 16, 0, 120)(e.clientX - r.left)); if (v >= 0 && v <= 120) { $('#tm').value = v; draw(); } });
    hover(c, draw);
  })();

  // ------------------------------------------------------------------ Figure 8
  (function () {
    const seaShare = sl.trieste.slice(-10).reduce((a, b) => a + b, 0) / sl.venice.slice(-10).reduce((a, b) => a + b, 0);
    const nodes = [
      { k: 'tide', label: 'Tide', c: K.tide, x: 13, top: 1 }, { k: 'wind', label: 'Wind', c: K.wind, x: 38, top: 1 }, { k: 'pressure', label: 'Pressure', c: K.pressure, x: 63, top: 1 }, { k: 'unres', label: 'Unresolved', c: K.unres, x: 88, top: 1 },
      { k: 'season', label: 'Seasonal cycle', c: K.season, x: 13 }, { k: 'sea', label: 'Sea-level rise', c: K.mean, x: 38 }, { k: 'land', label: 'Subsidence', c: K.sink, x: 63 }, { k: 'mose', label: 'Barriers', c: INK, x: 88 },
    ];
    const on = { tide: true, wind: true, pressure: true, unres: true, season: true, sea: true, land: true, mose: false };
    let key = '2019-11-12'; const dag = $('#dag'), c = $('#marco');
    function values() { const e = events.events[key], i = e.peak_hour; return { tide: e.tide[i], wind: e.wind[i], pressure: e.pressure[i], unres: e.obs[i] - e.pred[i], season: e.seasonal[i], sea: e.base[i] * seaShare, land: e.base[i] * (1 - seaShare) }; }
    function build() {
      const v = values(), ln = (x1, y1, x2, y2, off) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + (off ? '#c8c8c8' : INK) + '" stroke-width="1" vector-effect="non-scaling-stroke" marker-end="url(#' + (off ? 'ahx' : 'ah') + ')"/>';
      const mk = (id, col) => '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="2.2" markerHeight="2.2" orient="auto"><path d="M0 0L10 5L0 10z" fill="' + col + '"/></marker>';
      let svg = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>' + mk('ah', INK) + mk('ahx', '#c8c8c8') + '</defs>';
      svg += ln(13, 9, 13, 20) + ln(58, 9, 40, 20) + ln(63, 9, 63, 20) + ln(68, 9, 86, 20);
      nodes.forEach((n) => { if (n.k === 'mose' && !on.mose) return; svg += n.top ? ln(n.x, 35, 50 + (n.x - 50) * 0.3, 48, !on[n.k]) : ln(n.x, 75, 50 + (n.x - 50) * 0.3, 60, !on[n.k]); });
      dag.innerHTML = svg + '</svg><div class="node root" style="left:13%;top:5%">Moon and Sun</div><div class="node root" style="left:63%;top:5%;width:30%">Storm</div><div class="node out" style="left:50%;top:54%">Level at Venice</div>';
      nodes.forEach((n) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'node' + (on[n.k] || n.k === 'mose' ? '' : ' off'); b.style.cssText = 'left:' + n.x + '%;top:' + (n.top ? 27.5 : 82.5) + '%';
        b.setAttribute('aria-pressed', on[n.k]); b.innerHTML = '<span><i style="background:' + n.c + '"></i>' + n.label + '</span><b>' + (n.k === 'mose' ? (on.mose ? 'raised' : 'not raised') : sgn(v[n.k]) + ' cm') + '</b>';
        b.onclick = () => { on[n.k] = !on[n.k]; build(); draw(); }; dag.appendChild(b);
      });
    }
    const pct = (L) => { const t = tm.flooded_pct; if (L < 80) return 0; if (L <= t[0][0]) return t[0][1] * (L - 80) / 10; for (let i = 1; i < t.length; i++) if (L <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (L - t[i - 1][0]) / 10; return 90; };
    const prof = [[0.16, 108], [0.3, 104], [0.5, 90], [0.76, 82], [0.82, 86], [1, 92]];
    const ground = (f) => { if (f < 0.16) return -400; for (let i = 1; i < prof.length; i++) if (f <= prof[i][0]) { const a = prof[i - 1], b = prof[i]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); } return 92; };
    function draw() {
      const v = values(), order = ['land', 'sea', 'season', 'tide', 'pressure', 'wind', 'unres'], colr = { land: K.sink, sea: K.mean, season: K.season, tide: K.tide, pressure: K.pressure, wind: K.wind, unres: K.unres };
      const full = Object.values(v).reduce((a, b) => a + b, 0); let L = order.reduce((s, k) => s + (on[k] ? v[k] : 0), 0); const natural = L; if (on.mose && L > 90) L = 90;
      const { x, w, h } = prep(c), sy = lin(-60, 270, h - 4, 8), X0 = 86, gx = (f) => X0 + f * (w - X0 - 6), px1 = (n) => gx(n) - gx(0);
      x.font = FONT;
      // water first, then the section drawn over it in ink
      x.fillStyle = 'rgba(37,125,224,0.16)'; x.beginPath(); x.moveTo(gx(0), sy(L)); for (let f = 0; f <= 1.0001; f += 0.005) x.lineTo(gx(f), sy(Math.max(L, ground(f)))); for (let f = 1; f >= 0; f -= 0.005) x.lineTo(gx(f), sy(Math.max(-60, ground(f)))); x.closePath(); x.fill();
      x.strokeStyle = K.model; x.lineWidth = 1.5; x.beginPath(); let pen = false; for (let f = 0; f <= 1.0001; f += 0.005) { if (L > ground(f)) { pen ? x.lineTo(gx(f), sy(L)) : x.moveTo(gx(f), sy(L)); pen = true; } else pen = false; } x.stroke();
      x.strokeStyle = INK; x.lineWidth = 1.5; x.beginPath(); x.moveTo(gx(0.16), h); x.lineTo(gx(0.16), sy(108)); prof.slice(1).forEach(([f, z]) => x.lineTo(gx(f), sy(z))); x.stroke();
      x.lineWidth = 1; x.fillStyle = PAPER;
      const outline = () => { x.globalAlpha = 0.86; x.fill(); x.globalAlpha = 1; x.stroke(); };
      // Doge's Palace: arcade, loggia, wall
      const dx = gx(0.19), dw = px1(0.17), dg = sy(ground(0.27)); x.beginPath(); x.rect(dx, dg - 150, dw, 150); outline();
      for (let i = 0; i < 6; i++) { const ax = dx + dw * (i + 0.5) / 6, r = dw / 16; x.beginPath(); x.moveTo(ax - r, dg); x.lineTo(ax - r, dg - 30); x.arc(ax, dg - 30, r, Math.PI, 0); x.lineTo(ax + r, dg); x.stroke(); }
      x.beginPath(); x.moveTo(dx, dg - 52); x.lineTo(dx + dw, dg - 52); x.moveTo(dx, dg - 84); x.lineTo(dx + dw, dg - 84); x.stroke();
      for (let i = 0; i < 12; i++) { const ax = dx + dw * (i + 0.5) / 12; x.beginPath(); x.moveTo(ax, dg - 52); x.lineTo(ax, dg - 84); x.stroke(); }
      // Campanile, cut by the frame
      const cx = gx(0.44), cw = px1(0.055), cg = sy(ground(0.46)); x.beginPath(); x.rect(cx, -4, cw, cg + 4); outline(); x.beginPath(); x.moveTo(cx + cw / 3, 0); x.lineTo(cx + cw / 3, cg); x.moveTo(cx + 2 * cw / 3, 0); x.lineTo(cx + 2 * cw / 3, cg); x.stroke();
      // Basilica: five portals, three domes
      const bx = gx(0.74), bw = px1(0.25), bg = sy(ground(0.8)); x.beginPath(); x.rect(bx, bg - 96, bw, 96); outline();
      for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(bx + bw * (0.2 + i * 0.3), bg - 96, bw * 0.13, Math.PI, 0); x.closePath(); outline(); }
      for (let i = 0; i < 5; i++) { const ax = bx + bw * (i + 0.5) / 5, r = bw / 13; x.beginPath(); x.moveTo(ax - r, bg); x.lineTo(ax - r, bg - 38); x.arc(ax, bg - 38, r, Math.PI, 0); x.lineTo(ax + r, bg); x.stroke(); }
      // raised walkway at about 120 cm
      x.lineWidth = 1.5; x.beginPath(); x.moveTo(gx(0.53), sy(122)); x.lineTo(gx(0.7), sy(122)); x.stroke(); x.lineWidth = 1; [0.54, 0.615, 0.69].forEach((f) => { x.beginPath(); x.moveTo(gx(f), sy(122)); x.lineTo(gx(f), sy(ground(f))); x.stroke(); });
      // person, 170 cm
      const px = gx(0.64), g0 = ground(0.64); x.lineWidth = 2; x.fillStyle = INK; x.beginPath(); x.arc(px, sy(g0 + 160), 5.5, 0, 7); x.fill();
      x.beginPath(); x.moveTo(px, sy(g0 + 150)); x.lineTo(px, sy(g0 + 84)); x.lineTo(px - 5, sy(g0)); x.moveTo(px, sy(g0 + 84)); x.lineTo(px + 5, sy(g0)); x.moveTo(px - 8, sy(g0 + 104)); x.lineTo(px, sy(g0 + 140)); x.lineTo(px + 8, sy(g0 + 104)); x.stroke(); x.lineWidth = 1;
      // tide staff with the terms stacked on it
      x.textAlign = 'right'; x.textBaseline = 'middle';
      for (let cm = -50; cm <= 260; cm += 10) { const y = Math.round(sy(cm)) + 0.5; x.strokeStyle = AXIS; x.beginPath(); x.moveTo(cm % 50 === 0 ? 30 : 35, y); x.lineTo(40, y); x.stroke(); if (cm % 50 === 0) { x.fillStyle = MUTED; x.fillText(cm, 26, y); } }
      let pos = 0, neg = 0; order.forEach((k) => { if (!on[k]) return; const a = v[k] >= 0 ? pos : neg, b = a + v[k]; if (v[k] >= 0) pos = b; else neg = b; x.fillStyle = colr[k]; const y1 = sy(Math.max(a, b)), y2 = sy(Math.min(a, b)); x.fillRect(v[k] >= 0 ? 46 : 60, y1 + 1, 12, Math.max(0, y2 - y1 - 2)); });
      const yl = Math.round(sy(L)) + 0.5; x.strokeStyle = INK; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(40, yl); x.lineTo(gx(0.16), yl); x.stroke(); x.setLineDash([]);
      x.fillStyle = INK; x.textAlign = 'left'; x.textBaseline = 'bottom'; x.font = '600 13px -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif'; x.fillText(sgn(L) + ' cm', gx(0) + 2, yl - 4);
      x.font = FONT; x.fillStyle = MUTED; x.textBaseline = 'top'; x.fillText('lagoon', gx(0) + 2, yl + 5); x.textBaseline = 'bottom'; x.textAlign = 'right'; x.fillText('Piazza San Marco, pavement at 82–90 cm. Buildings not to scale.', gx(1), h - 6);
      const depth = Math.max(0, L - 85), p = pct(L);
      $('#dotext').textContent = 'Observed peak ' + full.toFixed(0) + ' cm. Selected terms: ' + sgn(L) + ' cm' + (on.mose && natural > 90 ? ' in the lagoon (' + sgn(natural) + ' cm outside the barriers)' : '') + '. ' +
        (L < 80 ? 'The square is dry.' : depth < 1 ? 'Water reaches the lowest drains of the square.' : 'About ' + depth.toFixed(0) + ' cm of water in the square; ' + p.toFixed(0) + '% of footways flooded.');
    }
    buttons($('#doev'), evKeys.map((k) => ({ key: k, label: evShort(k), on: k === key })), (k) => { key = k; build(); draw(); });
    redraws.push(draw); build(); draw();
  })();

  // ------------------------------------------------------------------ Figure 9
  (function () {
    const a = $('#mose1'), b = $('#mose2'), L = mose.lagoon_vs_sea, P = Object.entries(mose.per_year).map(([y, n]) => [+y, n]);
    function drawA(mx) {
      const { x, w, h } = prep(a), f = frame(x, w, h, { m: [46, 10, 26, 30], xd: [2019.4, 2025.6], yd: [0, 20], xt: L.map((r) => [r[0], r[0]]), yt: [0, 5, 10, 15, 20], yl: 'tides ≥ 110 cm per year', ylY: 24 });
      const bw = Math.min(24, (f.sx(2021) - f.sx(2020)) * 0.3); x.font = FONT; x.textAlign = 'center'; x.textBaseline = 'bottom';
      L.forEach(([y, lag, sea]) => {
        bar(x, f.sx(y) - bw - 1, f.sy(sea), bw, f.b - f.sy(sea), K.model, true); if (lag) bar(x, f.sx(y) + 1, f.sy(lag), bw, f.b - f.sy(lag), K.tide, true);
        x.fillStyle = INK; x.fillText(sea, f.sx(y) - bw / 2 - 1, f.sy(sea) - 3); x.fillText(lag, f.sx(y) + bw / 2 + 1, f.sy(lag) - 3);
      });
      legend(x, [['Offshore platform', K.model, null, true], ['Lagoon, Punta della Salute', K.tide, null, true]], f.l, 7);
      if (mx == null) return null; const r = L.find((q) => Math.abs(f.sx(q[0]) - mx) < bw + 6); if (!r) return null;
      return '<b>' + r[0] + '</b>' + row(K.model, 'Offshore platform', r[2]) + row(K.tide, 'Lagoon', r[1]);
    }
    function drawB(mx) {
      const { x, w, h } = prep(b), f = frame(x, w, h, { m: [46, 10, 26, 30], xd: [2019.4, 2026.6], yd: [0, 50], xt: P.map((r) => [r[0], r[0]]), yt: [0, 10, 20, 30, 40, 50], yl: 'barrier raisings per year', ylY: 24 });
      const bw = Math.min(24, (f.sx(2021) - f.sx(2020)) * 0.5); x.font = FONT; x.textAlign = 'center'; x.textBaseline = 'bottom';
      P.forEach(([y, n]) => { bar(x, f.sx(y) - bw / 2, f.sy(n), bw, f.b - f.sy(n), '#8d98a3', true); x.fillStyle = INK; x.fillText(n, f.sx(y), f.sy(n) - 3); });
      if (mx == null) return null; const r = P.find((q) => Math.abs(f.sx(q[0]) - mx) < bw); if (!r) return null;
      const yr = mose.closures.filter((q) => q[0].slice(0, 4) === String(r[0])), mxs = Math.max(...yr.map((q) => Math.max(q[3] || 0, q[4] || 0)));
      return '<b>' + r[0] + '</b>' + row('', 'Raisings', r[1]) + row('', 'Highest sea level', mxs + ' cm') + (r[0] === 2020 ? row('', 'From', '3 October') : '') + (r[0] === 2026 ? row('', 'Until', '27 November') : '');
    }
    hover(a, drawA); hover(b, drawB);
  })();

  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => redraws.forEach((f) => f()), 120); });
})();
