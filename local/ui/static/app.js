
// Desktop app on macOS: ask the OS for the microphone before the first
// getUserMedia (otherwise the stream is silent with no prompt).
(() => {
  const md = navigator.mediaDevices;
  const ask = window.companionLocal && window.companionLocal.micAccess;
  if (!md || !md.getUserMedia || typeof ask !== 'function') return;
  const orig = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => {
    if (c && c.audio) { try { await ask(); } catch (_) {} }
    return orig(c);
  };
})();
function _clipPoly(poly, nx, ny, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const fa = nx * a[0] + ny * a[1] - c;
    const fb = nx * b[0] + ny * b[1] - c;
    if (fa <= 0) out.push(a);
    if ((fa <= 0) !== (fb <= 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}
function _graphEdge(edges, map, adj, a, b) {
  if (!a || !b) return;
  const ka = `${Math.round(a[0] * 2)},${Math.round(a[1] * 2)}`;
  const kb = `${Math.round(b[0] * 2)},${Math.round(b[1] * 2)}`;
  if (ka === kb) return;
  const key = ka < kb ? ka + "|" + kb : kb + "|" + ka;
  if (map.has(key)) return;
  const edge = { a, b, ka, kb, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  map.set(key, edge);
  edges.push(edge);
}
function vividColor(hex, sat) {
  const m = /^#([0-9a-fA-F]{6})$/.exec((hex || "").trim());
  if (!m || sat === 1) return hex;
  let r = parseInt(m[1].substr(0, 2), 16) / 255,
      g = parseInt(m[1].substr(2, 2), 16) / 255,
      b = parseInt(m[1].substr(4, 2), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  s = Math.min(1, s * sat);
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
}
  let rr, gg, bb;
  if (s === 0) { rr = gg = bb = l; }
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    rr = hue2rgb(p, q, h + 1/3); gg = hue2rgb(p, q, h); bb = hue2rgb(p, q, h - 1/3);
  }
  return `rgb(${Math.round(rr*255)},${Math.round(gg*255)},${Math.round(bb*255)})`;
}
function buildVoronoiGraph(w, h) {
  const pad = 50;
  const n = Math.max(50, Math.min(220, Math.round(w * h / 8000)));
  const sites = Array.from({ length: n }, () => ({
    x: 30 + Math.random() * (w - 60),
    y: 30 + Math.random() * (h - 60),
  }));
  const edges = [], map = new Map();
  for (let i = 0; i < sites.length; i++) {
    const s = sites[i];
    let poly = [[-pad, -pad], [w + pad, -pad], [w + pad, h + pad], [-pad, h + pad]];
    for (let j = 0; j < sites.length && poly.length >= 3; j++) {
      if (i === j) continue;
      const t = sites[j];
      const dx = t.x - s.x, dy = t.y - s.y;
      if (!dx && !dy) continue;
      poly = _clipPoly(poly, dx, dy,
        dx * (s.x + t.x) / 2 + dy * (s.y + t.y) / 2);
    }
    for (let k = 0; k < poly.length; k++) {
      _graphEdge(edges, map, null, poly[k], poly[(k + 1) % poly.length]);
    }
  }
  const adj = new Map();
  edges.forEach((e, i) => {
    for (const key of [e.ka, e.kb]) {
      const list = adj.get(key) || [];
      list.push(i);
      adj.set(key, list);
    }
  });
  return { edges, adj };
}
function buildCircuitGraph(w, h) {
  const sx = 70, sy = 54;
  const cols = Math.max(2, Math.ceil(w / sx)), rows = Math.max(2, Math.ceil(h / sy));
  const nodes = [], nodeAt = new Map();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      const p = [c * sx + 35, r * sy + 27];
      nodeAt.set(key, p);
      nodes.push(p);
    }
  }
  const edges = [], map = new Map();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = nodeAt.get(`${r},${c}`);
      if (c + 1 < cols && Math.random() < 0.58) {
        _graphEdge(edges, map, null, a, nodeAt.get(`${r},${c + 1}`));
      }
      if (r + 1 < rows && Math.random() < 0.58) {
        _graphEdge(edges, map, null, a, nodeAt.get(`${r + 1},${c}`));
      }
    }
  }
  const adj = new Map();
  edges.forEach((e, i) => {
    for (const key of [e.ka, e.kb]) {
      const list = adj.get(key) || [];
      list.push(i);
      adj.set(key, list);
    }
  });
  return { edges, adj, nodes };
}
function _pickLight(graph, avoid) {
  if (!graph || !graph.edges.length) return null;
  let fallback = null, bestD = -1;
  for (let tries = 0; tries < 32; tries++) {
    const e = graph.edges[Math.floor(Math.random() * graph.edges.length)];
    const flip = Math.random() < 0.5;
    const fromKey = flip ? e.kb : e.ka;
    const from = e.ka === fromKey ? e.a : e.b;
    const cand = {
      edge: e, fromKey, toKey: flip ? e.ka : e.kb,
      pos: 0, speed: 15 + Math.random() * 30, wait: Math.random() * 2,
      trail: [], state: "moving", fade: 1,
    };
    if (!avoid) return cand;
    const d = Math.hypot(from[0] - avoid.x, from[1] - avoid.y);
    if (d >= (avoid.min || 0)) return cand;
    if (d > bestD) { bestD = d; fallback = cand; }
  }
  return fallback;
}
function floatShape(kind) {
  const V = [], E = [], F = [];
  const add = (x, y, z) => { V.push([x, y, z]); return V.length - 1; };
  const edge = (a, b) => E.push([a, b]);
  const loop = (arr) => arr.forEach((a, i) => edge(a, arr[(i + 1) % arr.length]));
  if (kind === "box") {
    const v = [
      [-0.85, -0.85, -0.85], [0.85, -0.85, -0.85],
      [0.85, 0.85, -0.85], [-0.85, 0.85, -0.85],
      [-0.85, -0.85, 0.85], [0.85, -0.85, 0.85],
      [0.85, 0.85, 0.85], [-0.85, 0.85, 0.85],
    ].map(([x, y, z]) => add(x, y, z));
    loop([v[0], v[1], v[2], v[3]]);
    loop([v[4], v[5], v[6], v[7]]);
    for (let i = 0; i < 4; i++) edge(v[i], v[i + 4]);
    F.push([v[0], v[1], v[2], v[3]], [v[4], v[5], v[6], v[7]],
      [v[0], v[1], v[5], v[4]], [v[1], v[2], v[6], v[5]],
      [v[2], v[3], v[7], v[6]], [v[3], v[0], v[4], v[7]]);
  } else if (kind === "pyramid") {
    const base = [[-0.9, 0.7, -0.9], [0.9, 0.7, -0.9],
      [0.9, 0.7, 0.9], [-0.9, 0.7, 0.9]].map(([x, y, z]) => add(x, y, z));
    const apex = add(0, -1.2, 0);
    loop(base);
    for (const b of base) edge(b, apex);
    F.push(base.slice().reverse(), ...base.map((b, i) => [b, base[(i + 1) % 4], apex]));
  } else if (kind === "tetra") {
    const v = [[0.9, 0.9, 0.9], [-0.9, -0.9, 0.9],
      [-0.9, 0.9, -0.9], [0.9, -0.9, -0.9]].map(([x, y, z]) => add(x, y, z));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) edge(v[i], v[j]);
    F.push([v[0], v[1], v[2]], [v[0], v[1], v[3]],
      [v[0], v[2], v[3]], [v[1], v[2], v[3]]);
  } else if (kind === "octa") {
    const v = [[0.95, 0, 0], [-0.95, 0, 0], [0, 0.95, 0],
      [0, -0.95, 0], [0, 0, 0.95], [0, 0, -0.95]].map(([x, y, z]) => add(x, y, z));
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      if ((i >> 1) === (j >> 1)) continue;
      edge(v[i], v[j]);
    }
    F.push([v[0], v[2], v[4]], [v[0], v[2], v[5]], [v[0], v[3], v[4]],
      [v[0], v[3], v[5]], [v[1], v[2], v[4]], [v[1], v[2], v[5]],
      [v[1], v[3], v[4]], [v[1], v[3], v[5]]);
  } else if (kind === "sphere") {
    const rows = 6, cols = 9, grid = [];
    for (let i = 0; i <= rows; i++) {
      const lat = -Math.PI / 2 + Math.PI * i / rows;
      grid[i] = [];
      for (let j = 0; j < cols; j++) {
        const lon = 2 * Math.PI * j / cols;
        grid[i][j] = add(Math.cos(lat) * Math.cos(lon),
          Math.sin(lat), Math.cos(lat) * Math.sin(lon));
      }
    }
    for (let i = 0; i <= rows; i++) loop(grid[i]);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      edge(grid[i][j], grid[i + 1][j]);
    }
  } else if (kind === "torus") {
    const rows = 8, cols = 10, grid = [];
    for (let i = 0; i < rows; i++) {
      const u = 2 * Math.PI * i / rows;
      grid[i] = [];
      for (let j = 0; j < cols; j++) {
        const v = 2 * Math.PI * j / cols;
        const rr = 1 + 0.38 * Math.cos(v);
        grid[i][j] = add(rr * Math.cos(u), 0.38 * Math.sin(v), rr * Math.sin(u));
      }
    }
    for (let i = 0; i < rows; i++) loop(grid[i]);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      edge(grid[i][j], grid[(i + 1) % rows][j]);
    }
  } else if (kind === "cylinder") {
    const n = 12, top = [], bot = [];
    for (let j = 0; j < n; j++) {
      const a = 2 * Math.PI * j / n;
      top.push(add(0.8 * Math.cos(a), -0.9, 0.8 * Math.sin(a)));
      bot.push(add(0.8 * Math.cos(a), 0.9, 0.8 * Math.sin(a)));
    }
    loop(top); loop(bot);
    for (let j = 0; j < n; j++) {
      edge(top[j], bot[j]);
      F.push([top[j], top[(j + 1) % n], bot[(j + 1) % n], bot[j]]);
    }
    F.push(top.slice(), bot.slice().reverse());
  } else {
    const n = 12, base = [];
    for (let j = 0; j < n; j++) {
      const a = 2 * Math.PI * j / n;
      base.push(add(0.85 * Math.cos(a), 0.85, 0.85 * Math.sin(a)));
    }
    const apex = add(0, -1.2, 0);
    loop(base);
    for (let j = 0; j < n; j++) {
      edge(base[j], apex);
      F.push([base[j], base[(j + 1) % n], apex]);
    }
    F.push(base.slice().reverse());
  }
  return { v: V, e: E, f: F };
}
function _advanceLight(light, graph, h, dt) {
  if (!light) return;
  if (light.state === "waiting") {
    light.wait -= dt;
    if (light.wait <= 0) {
      const fresh = _pickLight(graph, light.avoid);
      if (fresh) {
        Object.assign(light, fresh);
        light.wait = 0;
        light.fade = 0;
        light.trail = [];
      }
    }
    return;
  }
  if (light.wait > 0) { light.wait -= dt; return; }
  light.pos += light.speed * dt;
  light.fade = Math.min(1, (light.fade ?? 1) + dt / 0.35);
  for (let guard = 0; guard < 24; guard++) {
    const e = light.edge, vertex = light.toKey;
    const vy = e.ka === vertex ? e.a[1] : e.b[1];
    const pool = (graph.adj.get(vertex) || [])
      .filter(i => graph.edges[i] !== e);
    const dead = !pool.length;
    const remaining = e.len - light.pos;
    if (dead) {
      if (remaining > 0) {
        // Fade exactly over the last stretch so the light is already gone
        // when it reaches the dead end — no visible pop at the endpoint.
        const fadeDist = Math.max(1, light.speed * 0.55);
        light.fade = Math.min(light.fade, remaining / fadeDist);
      } else {
        light.pos = e.len;
        light.fade = 0;
        light.state = "waiting";
        light.wait = 0.25 + Math.random() * 0.75;
        light.trail = [];
        const end = e.ka === light.toKey ? e.a : e.b;
        light.avoid = {
          x: end[0], y: end[1],
          min: Math.max(140, Math.min(280, h * 0.35)),
        };
      }
      return;
    }
    if (remaining > 1e-6) return;
    const ne = graph.edges[pool[Math.floor(Math.random() * pool.length)]];
    const vxp = e.ka === vertex ? e.a[0] : e.b[0];
    if (Array.isArray(light.trail)) {
      light.trail.push([vxp, vy]);
      if (light.trail.length > 140) light.trail.shift();
    }
    light.pos -= e.len;
    light.edge = ne;
    light.fromKey = vertex;
    light.toKey = ne.ka === vertex ? ne.kb : ne.ka;
  }
}
function updateMeshCells(cells, tt, t, dt, max = 25) {
  const active = [];
  for (const c of cells) {
    const s = Math.sin(tt * c.sp + c.ph);
    const inten = (s - c.thr) / (1 - c.thr);
    if (inten > 0) active.push([inten, c]);
  }
  active.sort((a, b) => b[0] - a[0]);
  let chosen = 0;
  for (const c of cells) {
    if (c.target === 1) {
      if (t >= c.until) c.target = 0;
      else chosen++;
    }
  }
  for (const [, c] of active) {
    if (chosen >= max) break;
    if (c.target === 1 || c.level > 0.01) continue;
    c.target = 1;
    c.until = t + 8000 + Math.random() * 9000;
    chosen++;
  }
  const ease = 1 - Math.exp(-dt / 9000);
  for (const c of cells) c.level += (c.target - c.level) * ease;
}
let _mermaidLoadPromise = null;
let _mermaidReady = false;
function paintRibbonMode() {
  const sel = $("#set-ribbons-mode");
  if (!sel) return;
  if (!sel.options.length) {
    sel.innerHTML = RIBBON_MODES.map(m =>
      `<option value="${m.id}">${escHtml(m.name)}</option>`).join("");
  }
  sel.value = currentRibbonMode();
  const cb = $("#set-ribbons");
  if (cb) cb.checked = currentRibbonMode() !== "none";
}
let bgWavesRAF = 0;
function startParticleBackdrop(mode) {
  const cv = document.getElementById("bg-waves");
  if (!cv) return 0;
  const ctx = cv.getContext("2d", { alpha: true, desynchronized: true });
  if (!ctx) return 0;
  cv._wavesStarted = true;
  const root = document.documentElement;
  let W = 0, H = 0, ratio = 1, raf = 0, last = 0;
  let colorA = "#7aa2ff", colorB = "#7aa2ff", lastTheme = null, frameNo = 0;
  let fx = { glow: 1, sat: 1, alpha: 1 };
  let parts = [];
  let hexes = [];
  let floaters = [];
  let falls = [];
  let graph = null, lights = [];
  const num = (v, d) => {
    const f = parseFloat(v);
    return Number.isFinite(f) ? Math.min(2.5, Math.max(0, f)) : d;
  };
  const readLook = () => {
    const cs = getComputedStyle(root);
    fx = {
      glow: num(cs.getPropertyValue("--ribbon-glow"), 1),
      sat: num(cs.getPropertyValue("--ribbon-sat"), 1),
      alpha: num(cs.getPropertyValue("--ribbon-alpha"), 1),
    };
    colorA = vividColor(cs.getPropertyValue("--ribbon").trim() || "#7aa2ff", fx.sat);
    colorB = vividColor(cs.getPropertyValue("--accent").trim() || colorA, fx.sat);
  };
  readLook();
  const rgba = (color, a) => {
    const m = /^\s*#([0-9a-fA-F]{6})\s*$/.exec(color || "");
    if (m) {
      const n = parseInt(m[1], 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const r = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color || "");
    if (r) return `rgba(${r[1]},${r[2]},${r[3]},${a})`;
    return `rgba(122,162,255,${a})`;
  };
  const resize = () => {
    const r = cv.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 1.25);
    W = cv.width = Math.max(1, Math.round(r.width * ratio));
    H = cv.height = Math.max(1, Math.round(r.height * ratio));
    const w = W / ratio, h = H / ratio;
    if (mode === "starfield") {
      const n = Math.max(60, Math.min(220, Math.round(w * h / 14000)));
      parts = Array.from({ length: n }, () => {
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.06 + Math.random() * 0.16;
        return {
          x: Math.random() * w, y: Math.random() * h,
          r: 0.5 + Math.random() * 1.2,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          tw: 0.5 + Math.random() * 2, ph: Math.random() * Math.PI * 2,
        };
      });
    } else if (mode === "network") {
      // floating vector points; each connects to its 5 nearest neighbours
      const n = Math.max(30, Math.min(64, Math.round(w * h / 28000)));
      parts = Array.from({ length: n }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: 1.2 + Math.random() * 1.4,
        vx: (Math.random() - 0.5) * 0.10,
        vy: (Math.random() - 0.5) * 0.10,
        ph: Math.random() * Math.PI * 2,
      }));
    } else if (mode === "dotmatrix") {
      const step = Math.max(18, Math.min(30, Math.round(Math.min(w, h) / 38)));
      parts = [];
      for (let y = step / 2; y < h; y += step) {
        for (let x = step / 2; x < w; x += step) {
          parts.push({
            x, y, base: 1.1 + Math.random() * 0.8,
            ph: Math.random() * Math.PI * 2,
            sp: 0.22 + Math.random() * 0.55,
            thr: 0.48 + Math.random() * 0.32,
          });
        }
      }
      falls = [];
      for (let x = step / 2; x < w; x += step) {
        falls.push({
          x, y: Math.random() * h,
          speed: 0.7 + Math.random() * 1.1,
          wait: Math.floor(Math.random() * 120),
          len: 4 + Math.floor(Math.random() * 5),
        });
      }
    } else if (mode === "voronoi" || mode === "circuit") {
      graph = mode === "voronoi" ? buildVoronoiGraph(w, h) : buildCircuitGraph(w, h);
      lights = Array.from({ length: mode === "circuit" ? 28 : 24 },
        () => _pickLight(graph)).filter(Boolean);
    } else if (mode === "hexmesh") {
      const R = Math.max(20, Math.min(34, Math.round(Math.min(w, h) / 28)));
      const dx = Math.sqrt(3) * R, dy = 1.5 * R;
      hexes = [];
      for (let row = 0, y = -R; y < h + R; row++, y += dy) {
        const off = (row % 2) ? dx / 2 : 0;
        for (let x = -dx; x < w + dx; x += dx) {
          const cx = x + off;
          const pts = [];
          for (let k = 0; k < 6; k++) {
            const ang = Math.PI / 180 * (60 * k - 30);
            pts.push([cx + R * Math.cos(ang), y + R * Math.sin(ang)]);
          }
          hexes.push({
            cx, cy: y, pts,
            ph: Math.random() * Math.PI * 2,
            sp: 0.03 + Math.random() * 0.05,
            thr: 0.45 + Math.random() * 0.30,
            level: 0, target: 0, until: 0,
          });
        }
      }
    } else if (mode === "floatinghex") {
      const n = Math.max(14, Math.min(26, Math.round(w * h / 65000)));
      const kinds = ["box", "pyramid", "tetra", "octa",
        "sphere", "torus", "cylinder", "cone"];
      floaters = Array.from({ length: n }, () => {
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        return {
          x: Math.random() * w, y: Math.random() * h,
          R: 18 + Math.random() * 44,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          rx: Math.random() * Math.PI * 2,
          ry: Math.random() * Math.PI * 2,
          rz: Math.random() * Math.PI * 2,
          vrx: (Math.random() - 0.5) * 0.16,
          vry: (Math.random() - 0.5) * 0.16,
          vrz: (Math.random() - 0.5) * 0.12,
          ph: Math.random() * Math.PI * 2,
          sp: 0.12 + Math.random() * 0.18,
          off: 0.06 + Math.random() * 0.06,
          offAng: Math.random() * Math.PI * 2,
          alt: Math.random() < 0.35,
          geo: floatShape(kind),
        };
      });
    }
  };
  resize();
  window.addEventListener("resize", resize);
  const draw = (t) => {
    if (root.getAttribute("data-theme") !== lastTheme || ++frameNo % 15 === 0) {
      lastTheme = root.getAttribute("data-theme");
      readLook();
    }
    const alphaMult = fx.alpha <= 1 ? fx.alpha : 1 + (fx.alpha - 1) * 10;
    const glowBoost = fx.glow === 0 ? 1 : 0.75 + 0.25 * fx.glow;
    const glowScale = fx.glow > 1 ? 1 + (fx.glow - 1) * 0.35 : 1;
    const w = W / ratio, h = H / ratio;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.scale(ratio, ratio);
    if (mode === "voronoi" || mode === "circuit") {
      if (graph) {
        const dt = Math.min(0.12, (t - (draw._lightPrev || t)) / 1000);
        draw._lightPrev = t;
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(colorA,
          Math.min(1, 0.085 * alphaMult * glowBoost));
        ctx.beginPath();
        for (const e of graph.edges) {
          ctx.moveTo(e.a[0], e.a[1]);
          ctx.lineTo(e.b[0], e.b[1]);
        }
        ctx.stroke();
        for (const light of lights) {
          _advanceLight(light, graph, h, dt);
          if (!light || light.state === "waiting") continue;
          const fade = light.fade ?? 1;
          const e = light.edge;
          const f = Math.min(1, light.pos / (e.len || 1));
          // pos is measured from fromKey, not always from edge.a. Ignoring
          // that made flipped edges run backwards and blink at junctions.
          const from = e.ka === light.fromKey ? e.a : e.b;
          const to = e.ka === light.fromKey ? e.b : e.a;
          const hx = from[0] + (to[0] - from[0]) * f;
          const hy = from[1] + (to[1] - from[1]) * f;
          light.trail.push([hx, hy]);
          if (light.trail.length > 140) light.trail.shift();
          for (let i = 1; i < light.trail.length; i++) {
            const a = light.trail[i - 1], b = light.trail[i];
            // Never bridge a respawn or a multi-edge catch-up jump.
            if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 36) continue;
            const g = i / light.trail.length;
            ctx.strokeStyle = rgba(colorB,
              Math.min(1, g * g * 0.55 * fade * alphaMult * glowBoost));
            ctx.lineWidth = (0.6 + g * 1.4) * glowScale;
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
            ctx.stroke();
          }
          ctx.fillStyle = rgba(colorB,
            Math.min(1, 0.9 * fade * alphaMult * glowBoost));
          ctx.beginPath();
          ctx.arc(hx, hy, 1.4 * glowScale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (mode === "dotmatrix") {
      const tt = t / 1000;
      for (const p of parts) {
        const s = Math.sin(tt * p.sp + p.ph);
        const inten = Math.max(0, (s - p.thr) / (1 - p.thr));
        const r = p.base * (1 + inten * 0.9);
        ctx.fillStyle = rgba(inten > 0.2 ? colorB : colorA,
          Math.min(1, (0.10 + inten * 0.34) * alphaMult * glowBoost));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const f of falls) {
        if (f.wait > 0) { f.wait--; continue; }
        f.y += f.speed;
        if (f.y > h + 40) {
          f.y = -20;
          f.wait = Math.floor(Math.random() * 120);
          f.speed = 0.7 + Math.random() * 1.1;
        }
        for (let k = 0; k < f.len; k++) {
          const yy = f.y - k * 6;
          if (yy < 0 || yy > h) continue;
          const a = (1 - k / f.len) * 0.24;
          ctx.fillStyle = rgba(k === 0 ? colorB : colorA,
            Math.min(1, a * alphaMult * glowBoost));
          ctx.fillRect(f.x, yy, 1.6, 4);
        }
      }
    } else if (mode === "floatinghex") {
      const tt = t / 1000;
      const dt = Math.min(0.12, (t - (draw._floatPrev || t)) / 1000);
      draw._floatPrev = t;
      for (const f of floaters) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rx += f.vrx * dt;
        f.ry += f.vry * dt;
        f.rz += f.vrz * dt;
        if (f.x < -f.R) f.x = w + f.R;
        if (f.x > w + f.R) f.x = -f.R;
        if (f.y < -f.R) f.y = h + f.R;
        if (f.y > h + f.R) f.y = -f.R;
        const breath = 0.5 + 0.5 * Math.sin(tt * f.sp + f.ph);
        const e = breath * breath * (3 - 2 * breath);
        const scale = f.R * (1 + e * 0.06);
        const ox = Math.cos(f.offAng) * f.R * f.off;
        const oy = Math.sin(f.offAng) * f.R * f.off;
        const cx = Math.cos(f.rx), sx = Math.sin(f.rx);
        const cy = Math.cos(f.ry), sy = Math.sin(f.ry);
        const cz = Math.cos(f.rz), sz = Math.sin(f.rz);
        const pts = [], zs = [];
        for (const [vx0, vy0, vz0] of f.geo.v) {
          const x1 = vx0 * cy + vz0 * sy;
          const z1 = -vx0 * sy + vz0 * cy;
          const y2 = vy0 * cx - z1 * sx;
          const z2 = vy0 * sx + z1 * cx;
          const x3 = x1 * cz - y2 * sz;
          const y3 = x1 * sz + y2 * cz;
          const persp = 1 / (1 - z2 * 0.18);
          pts.push([f.x + x3 * scale * persp, f.y + y3 * scale * persp]);
          zs.push(z2);
        }
        const trace = (idx, offX = 0, offY = 0) => {
          ctx.beginPath();
          idx.forEach((i, k) => {
            const [px, py] = pts[i];
            if (k) ctx.lineTo(px + offX, py + offY);
            else ctx.moveTo(px + offX, py + offY);
          });
          ctx.closePath();
        };
        ctx.strokeStyle = rgba(f.alt ? colorB : colorA,
          Math.min(1, e * 0.06 * alphaMult * glowBoost));
        ctx.lineWidth = 0.7 * glowScale;
        ctx.beginPath();
        for (const [a, b] of f.geo.e) {
          ctx.moveTo(pts[a][0] + ox, pts[a][1] + oy);
          ctx.lineTo(pts[b][0] + ox, pts[b][1] + oy);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(f.alt ? colorB : colorA,
          Math.min(1, (0.10 + e * 0.11) * alphaMult * glowBoost));
        ctx.lineWidth = 0.9 * glowScale;
        ctx.beginPath();
        for (const [a, b] of f.geo.e) {
          ctx.moveTo(pts[a][0], pts[a][1]);
          ctx.lineTo(pts[b][0], pts[b][1]);
        }
        ctx.stroke();
      }
    } else if (mode === "hexmesh") {
      const tt = t / 1000;
      ctx.beginPath();
      for (const hx of hexes) {
        for (let k = 0; k < 6; k++) {
          const [vx, vy] = hx.pts[k];
          if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      }
      ctx.strokeStyle = rgba(colorA,
        Math.min(1, 0.10 * alphaMult * glowBoost));
      ctx.lineWidth = 0.8 * glowScale;
      ctx.stroke();
      const dt = Math.min(120, t - (draw._meshPrev || t));
      draw._meshPrev = t;
      updateMeshCells(hexes, tt, t, dt);
      ctx.fillStyle = rgba(colorB, 1);
      for (const hx of hexes) {
        if (hx.level <= 0.005) continue;
        const e = hx.level * hx.level * (3 - 2 * hx.level);
        ctx.globalAlpha = Math.min(1, e * 0.55 * alphaMult * glowBoost);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const [vx, vy] = hx.pts[k];
          if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (mode === "topography") {
      // Nested slowly-warping contour rings: cheap to draw, reads like a
      // topographic map, and stays subtle behind content.
      const tt = t / 1000;
      const rings = Math.max(10, Math.min(18, Math.round(h / 55)));
      const cx = w * 0.34, cy = h * 0.52;
      ctx.lineWidth = 0.8 * (fx.glow > 1 ? 1 + (fx.glow - 1) * 0.35 : 1);
      for (let k = 0; k < rings; k++) {
        const baseR = 34 + k * (Math.min(w, h) * 0.045);
        const wob = 10 + (k % 3) * 4;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.06; a += 0.06) {
          const r = baseR
            + Math.sin(a * 3 + tt * 0.18 + k * 0.55) * wob
            + Math.sin(a * 5 - tt * 0.13 + k * 0.9) * (wob * 0.55);
          const x = cx + Math.cos(a) * r * 1.7;
          const y = cy + Math.sin(a) * r;
          if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(k % 4 === 0 ? colorB : colorA,
          Math.min(1, (0.10 + (k % 3) * 0.025) * alphaMult * glowBoost));
        ctx.stroke();
      }
    } else if (mode === "network") {
      const tt = t / 1000;
      for (const p of parts) {
        p.x += p.vx + Math.sin(tt * 0.5 + p.ph) * 0.008;
        p.y += p.vy + Math.cos(tt * 0.45 + p.ph) * 0.008;
        if (p.x < 0) { p.x = 0; p.vx = Math.abs(p.vx); }
        if (p.x > w) { p.x = w; p.vx = -Math.abs(p.vx); }
        if (p.y < 0) { p.y = 0; p.vy = Math.abs(p.vy); }
        if (p.y > h) { p.y = h; p.vy = -Math.abs(p.vy); }
      }
      const maxD = Math.max(120, Math.min(w, h) * 0.26);
      ctx.lineWidth = 1;
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i], near = [];
        for (let j = i + 1; j < parts.length; j++) {
          const b = parts[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < maxD) near.push([d, b]);
        }
        near.sort((x, y) => x[0] - y[0]);
        for (const [d, b] of near.slice(0, 5)) {
          ctx.strokeStyle = rgba(colorB,
            Math.min(1, (1 - d / maxD) * 0.24 * alphaMult * glowBoost));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      for (const p of parts) {
        ctx.fillStyle = rgba(colorA, Math.min(1, 0.78 * alphaMult * glowBoost));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgba(colorB, Math.min(1, 0.50 * alphaMult * glowBoost));
        ctx.lineWidth = 0.8 * (fx.glow > 1 ? 1 + (fx.glow - 1) * 0.35 : 1);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 2.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const tt = t / 1000;
      for (const p of parts) {
        p.x += p.vx + Math.sin(tt * 0.7 + p.ph) * 0.015;
        p.y += p.vy + Math.cos(tt * 0.6 + p.ph) * 0.015;
        if (p.x < -4) p.x = w + 4; if (p.x > w + 4) p.x = -4;
        if (p.y < -4) p.y = h + 4; if (p.y > h + 4) p.y = -4;
        const a = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(tt * p.tw + p.ph));
        ctx.fillStyle = rgba(colorA, Math.min(1, a * alphaMult * glowBoost));
        ctx.beginPath();
        ctx.arc(p.x, p.y,
          p.r * (fx.glow > 1 ? 1 + (fx.glow - 1) * 0.2 : 1),
          0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  const minInterval = 1000 / 30;
  const frame = (t) => {
    if (!cv._wavesStarted) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    if (t - last < minInterval) return;
    last = t;
    draw(t);
  };
  cv._wavesStop = () => {
    cv._wavesStarted = false;
    cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("resize", resize);
  };
  raf = requestAnimationFrame(frame);
  return raf;
}
function startWaveRenderer(canvasId, alphaScale, requireVisualizerTab) {
  const cv = document.getElementById(canvasId);
  if (!cv || cv._wavesStarted) return cv ? null : null;
  const ctx = cv.getContext("2d", { alpha: true, desynchronized: true });
  if (!ctx) return null;
  cv._wavesStarted = true;
  let W = 0, H = 0;
  let ratio = 1;
  const resize = () => {
    const r = cv.getBoundingClientRect();
    // Cap the backing-store scale: 2x/3x displays otherwise pay 4-9x the
    // fill cost for a backdrop that is intentionally soft.
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    W = cv.width = Math.max(1, Math.round(r.width * ratio));
    H = cv.height = Math.max(1, Math.round(r.height * ratio));
  };
  resize();
  window.addEventListener("resize", resize);
  const rootEl = document.documentElement;
  const readRibbon = () => {
    const rs = getComputedStyle(rootEl);
    return (rs.getPropertyValue("--ribbon").trim()
      || rs.getPropertyValue("--accent").trim() || "#7aa2ff");
  };
  let accent = readRibbon();
  let lastTheme = rootEl.getAttribute("data-theme");
  let waveFrame = 0;
  // ribbon FX: glow (alpha multiplier) + vivid (saturation multiplier),
  // tunable per theme via --ribbon-glow / --ribbon-sat
  const readFx = () => {
    const rs = getComputedStyle(rootEl);
    const num = (v, d) => {
      const f = parseFloat(v);
      return Number.isFinite(f) ? Math.min(2.5, Math.max(0, f)) : d;
    };
    return {
      glow: num(rs.getPropertyValue("--ribbon-glow"), 1),
      sat: num(rs.getPropertyValue("--ribbon-sat"), 1),
      alpha: num(rs.getPropertyValue("--ribbon-alpha"), 1),
    };
  };
  let ribbonFx = readFx();
  const start = performance.now();
  // 4 ribbon layers, each an independent phase/speed/opacity — organic
  // overlap like the XMB background
  const bands = [
    { amp: 40, speed: 0.00014, phase: 0.9, width: 1.8, alpha: 0.12, yOff: 0.08 },
    { amp: 52, speed: 0.00011, phase: 2.4, width: 1.4, alpha: 0.10, yOff: 0.18 },
    { amp: 46, speed: 0.00016, phase: 0.0, width: 2.2, alpha: 0.16, yOff: 0.30 },
    { amp: 62, speed: 0.00012, phase: 1.7, width: 1.6, alpha: 0.11, yOff: 0.44 },
    { amp: 62, speed: 0.00020, phase: 3.1, width: 1.2, alpha: 0.08, yOff: 0.58 },
    { amp: 38, speed: 0.00024, phase: 4.6, width: 3.0, alpha: 0.13, yOff: 0.72 },
    { amp: 55, speed: 0.00010, phase: 5.9, width: 1.0, alpha: 0.07, yOff: 0.50 },
    { amp: 50, speed: 0.00013, phase: 4.1, width: 1.6, alpha: 0.11, yOff: 0.84 },
    { amp: 42, speed: 0.00018, phase: 2.8, width: 2.0, alpha: 0.12, yOff: 0.93 },
  ];
  const tick = (t) => {
    if (document.hidden) return;
    if (requireVisualizerTab && !$("#tab-visualizer")?.classList.contains("active")) return;
    // theme switch = new ribbon color: re-read when data-theme changes.
    // Custom-theme color dragging never changes data-theme, so also
    // re-check the computed value every 15th frame (cheap, catches drags).
    const th = rootEl.getAttribute("data-theme");
    if (th !== lastTheme) { lastTheme = th; accent = readRibbon(); ribbonFx = readFx(); }
    else if (++waveFrame % 15 === 0) {
      const rb = readRibbon(); if (rb !== accent) accent = rb;
      const fx = readFx();
      if (fx.glow !== ribbonFx.glow || fx.sat !== ribbonFx.sat ||
          fx.alpha !== ribbonFx.alpha) ribbonFx = fx;
    }
    // self-heal size: the tab starts hidden, so the first measure was 0x0
    const r = cv.getBoundingClientRect();
    if (Math.round(r.width * devicePixelRatio) !== W || Math.round(r.height * devicePixelRatio) !== H) resize();
    ctx.clearRect(0, 0, W, H);
    const time = t - start;
    ctx.save();
    ctx.scale(ratio, ratio);
    const w = W / ratio, h = H / ratio;
    // Bound path segments so a wide window does not multiply the CPU cost.
    const step = Math.max(12, Math.ceil(w / 220));
    for (const b of bands) {
      const path = () => {
        ctx.beginPath();
        const yBase = h * b.yOff;
        for (let x = -20; x <= w + 20; x += step) {
          const y = yBase
            + Math.sin(x * 0.006 + time * b.speed * 2 + b.phase) * b.amp
            + Math.sin(x * 0.0021 - time * b.speed * 1.4 + b.phase * 2) * b.amp * 0.45;
          if (x <= 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      };
      const ribbonColor = vividColor(accent, ribbonFx.sat);
      // FX (halo + breathing) ONLY when the theme actually tunes glow/sat —
      // defaults render exactly like the original plain ribbons
      const fxOn = (ribbonFx.glow !== 1 || ribbonFx.sat !== 1);
      // same glow fade in/out as the llama-swap core (flow-core-pulse):
      // each band breathes on the same 2.4s rhythm, staggered by phase
      const breathe = (!fxOn || ribbonFx.glow === 0)
        ? 1 : (0.7 + 0.3 * Math.sin(time * (2 * Math.PI / 2400) + b.phase));
      // glow 0 = halo off but core stays full plain brightness
      const glowBoost = ribbonFx.glow === 0 ? 1 : (0.75 + 0.25 * ribbonFx.glow);
      // Opacity control: 1 = original ribbon, >1 ramps aggressively so
      // the high end actually becomes opaque instead of barely shifting.
      const alphaMult = ribbonFx.alpha <= 1
        ? ribbonFx.alpha : 1 + (ribbonFx.alpha - 1) * 10;
      const baseAlpha = Math.min(
        1, b.alpha * alphaScale * alphaMult *
        (fxOn ? glowBoost * breathe : 1));
      // pass 1 — glow fade: nested soft shells (wide→narrow, faint→less
      // faint) so the halo FADES out instead of ending in a hard edge.
      // No shadowBlur (it tanks the frame rate); layered round strokes
      // approximate the same blurred falloff, like the visualizer halos.
      if (fxOn && ribbonFx.glow > 0.02) {
        const shells = [[7, 0.10], [4.5, 0.20], [2.5, 0.32]];
        for (const [wm, am] of shells) {
          path();
          ctx.strokeStyle = ribbonColor;
          ctx.shadowBlur = 0;
          ctx.globalAlpha = Math.min(0.5, baseAlpha * am * ribbonFx.glow * breathe);
          ctx.lineWidth = b.width * wm;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }
      // pass 2 — crisp core line
      path();
      ctx.shadowBlur = 0;
      ctx.lineCap = "round";
      ctx.strokeStyle = ribbonColor;
      ctx.globalAlpha = baseAlpha;
      ctx.lineWidth = b.width;
      ctx.stroke();
    }
    ctx.restore();
  };
  // requestAnimationFrame instead of setInterval: no queued callbacks and
  // the browser can naturally slow us down on a loaded machine. Ambient
  // background ribbons run at 30fps; the visualizer stays at 60fps.
  const minInterval = requireVisualizerTab ? 1000 / 60 : 1000 / 30;
  let last = 0;
  let raf = 0;
  const frame = (t) => {
    if (!cv._wavesStarted) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    if (t - last < minInterval) return;
    last = t;
    tick(t);
  };
  cv._wavesStop = () => {
    cv._wavesStarted = false;
    cancelAnimationFrame(raf);
    raf = 0;
  };
  raf = requestAnimationFrame(frame);
  return raf;
}
const CHAT_HLJS_AUTO = [
  "xml", "javascript", "typescript", "python", "bash", "shell", "json", "yaml",
  "css", "sql", "go", "rust", "java", "cpp", "c", "csharp", "php", "ruby",
  "markdown", "ini", "diff", "dockerfile", "powershell", "kotlin", "swift",
];
function _mermaidEnsure() {
  if (window.mermaid) return Promise.resolve(true);
  if (_mermaidLoadPromise) return _mermaidLoadPromise;
  _mermaidLoadPromise = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "/static/vendor/mermaid/mermaid.min.js";
    s.async = true;
    s.onload = () => resolve(!!window.mermaid);
    s.onerror = () => { _mermaidLoadPromise = null; resolve(false); };
    document.head.appendChild(s);
  });
  return _mermaidLoadPromise;
}
function _mermaidInit() {
  const m = window.mermaid;
  if (!m) return false;
  if (_mermaidReady) return true;
  try {
    m.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "dark",
      fontFamily: getComputedStyle(document.body).fontFamily || "sans-serif",
    });
    _mermaidReady = true;
  } catch (_) {}
  return _mermaidReady;
}
function _hostDepRow(d) {
  const ok = !!d.satisfied;
  const badge = ok
    ? '<span class="status-ok"><i class="fa-solid fa-circle-check"></i> ok</span>'
    : '<span class="status-warn"><i class="fa-solid fa-triangle-exclamation"></i> missing</span>';
  const ver = d.version ? ` <span class="hint">${escHtml(String(d.version))}</span>` : "";
  let action = "";
  if (!ok && d.installable) {
    action = `<button type="button" class="small" data-host-dep-install="${escHtml(d.id)}"><i class="fa-solid fa-download"></i> Install</button>`;
  } else if (!ok && d.url) {
    action = `<a class="small" href="${escHtml(d.url)}" target="_blank" rel="noopener">Guide</a>`;
  }
  const reason = (!ok && d.reason)
    ? `<div class="hint" style="margin:2px 0 0">${escHtml(d.reason)}${d.install_command ? ` <code>${escHtml(d.install_command)}</code>` : ""}</div>`
    : "";
  return `<div data-host-dep-row="${escHtml(d.id)}" style="display:flex;gap:8px;align-items:flex-start;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">
    <div style="min-width:0"><div><b>${escHtml(d.name)}</b> ${badge}${ver}</div>${reason}</div>
    <div style="flex:none;display:flex;gap:6px;align-items:center">${action}</div>
  </div>`;
}
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function currentRibbonMode() {
  let mode = localStorage.getItem("ui-ribbons-mode");
  if (!mode) mode = localStorage.getItem("ui-ribbons") === "0" ? "none" : "ribbons";
  return RIBBON_MODES.some(m => m.id === mode) ? mode : "ribbons";
}
const RIBBON_MODES = [
  { id: "ribbons", name: "Ribbons" },
  { id: "starfield", name: "Starfield" },
  { id: "network", name: "Point Map" },
  { id: "topography", name: "Topography" },
  { id: "dotmatrix", name: "Dot Matrix" },
  { id: "hexmesh", name: "Hex Mesh" },
  { id: "floatinghex", name: "Floating Shapes" },
  { id: "voronoi", name: "Voronoi" },
  { id: "circuit", name: "Circuit Board" },
  { id: "none", name: "None" },
];
function applyRibbons() {
  paintRibbonMode();
  const mode = currentRibbonMode();
  const cv = document.getElementById("bg-waves");
  stopBackground();
  if (!cv) return;
  if (mode === "none") { cv.style.display = "none"; return; }
  cv.style.display = "";
  if (mode === "starfield" || mode === "network" || mode === "topography" ||
      mode === "dotmatrix" || mode === "hexmesh" ||
      mode === "floatinghex" || mode === "voronoi" || mode === "circuit") {
    bgWavesRAF = startParticleBackdrop(mode);
    return;
  }
  bgWavesRAF = startWaveRenderer("bg-waves", 0.55, false);
}
function armed(btn, label) {
  if (!btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "Sure?";
    toast(`${label}: click again to confirm`, "warn");
    setTimeout(() => {
      delete btn.dataset.armed;
      if (!btn.disabled) btn.textContent = label;
    }, 6000);
    return false;
  }
  delete btn.dataset.armed;
  return true;
}
function _fmtReset(sec) {
  sec = Math.max(0, Number(sec) || 0);
  if (sec >= 86400) return `${Math.ceil(sec / 86400)}d`;
  if (sec >= 3600) return `${Math.ceil(sec / 3600)}h`;
  if (sec >= 60) return `${Math.ceil(sec / 60)}m`;
  return `${Math.max(1, Math.round(sec))}s`;
}
let appSettings = null;
function chatCodeHtml(code, lang) {
  const hl = window.hljs;
  const l = String(lang || "").trim().split(/\s+/)[0].toLowerCase();
  // Mermaid fences become diagram containers; mermaid.run() turns the text
  // into an SVG after the block is in the DOM (see renderMermaidIn).
  if (l === "mermaid" || l === "mmd") {
    return `<pre class="mermaid">${escHtml(String(code))}</pre>`;
  }
  // Safety cap: a pathologically large block is escaped, not highlighted.
  if (String(code).length > 160000) {
    const langClsBig = l ? ` language-${escHtml(l)}` : "";
    return `<pre class="chat-code"><code class="hljs${langClsBig}">${escHtml(String(code))}</code></pre>`;
  }
  let inner;
  try {
    if (hl && l && hl.getLanguage(l)) {
      inner = hl.highlight(String(code), { language: l, ignoreIllegals: true }).value;
    } else if (hl) {
      inner = hl.highlightAuto(String(code), CHAT_HLJS_AUTO).value;
    } else {
      inner = escHtml(code);
    }
  } catch (_) {
    inner = escHtml(code);
  }
  const langCls = l ? ` language-${escHtml(l)}` : "";
  return `<pre class="chat-code"><code class="hljs${langCls}">${inner}</code></pre>`;
}
function chatMd(src) {
  const parts = String(src || "").split("```");
  let out = "";
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const nl = parts[i].indexOf("\n");
      const info = (nl >= 0 ? parts[i].slice(0, nl) : "").trim();
      const code = (nl >= 0 ? parts[i].slice(nl + 1) : parts[i]).replace(/\n$/, "");
      out += chatCodeHtml(code, info);
    } else {
      out += escHtml(parts[i])
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .split(/\n{2,}/).map(p => p.trim() ? `<p>${p.replace(/\n/g, "<br>")}</p>` : "").join("");
    }
  }
  return out || "<p></p>";
}
async function renderMermaidIn(root) {
  if (!root || !root.querySelector("pre.mermaid:not([data-processed])")) return;
  if (!(await _mermaidEnsure()) || !_mermaidInit()) return;
  const nodes = root.querySelectorAll("pre.mermaid:not([data-processed])");
  if (!nodes.length) return;
  try {
    await window.mermaid.run({ nodes: Array.from(nodes) });
  } catch (_) {
    nodes.forEach(n => {
      if (!n.getAttribute("data-processed")) n.setAttribute("data-processed", "error");
    });
  }
}
let _hostDepsCache = {};
function audioBufferToWav(buffer, targetRate){
  // mixdown to mono + linear resample to targetRate + 16-bit PCM WAV.
  // Pure JS (no OfflineAudioContext) — Firefox renders empty buffers for
  // OfflineAudioContext on some configs, which produced silent WAVs.
  const src = buffer.getChannelData(0);
  const srcRate = buffer.sampleRate;
  // mixdown other channels if present
  let mono;
  if(buffer.numberOfChannels > 1){
    mono = new Float32Array(src.length);
    for(let c = 0; c < buffer.numberOfChannels; c++){
      const d = buffer.getChannelData(c);
      for(let i = 0; i < d.length; i++) mono[i] += d[i] / buffer.numberOfChannels;
    }
  } else {
    mono = src;
  }
  const n = Math.max(1, Math.round(mono.length * targetRate / srcRate));
  const res = new Float32Array(n);
  for(let i = 0; i < n; i++){
    const j = Math.floor(i * (mono.length - 1) / (n - 1 || 1));
    res[i] = mono[Math.min(j, mono.length - 1)];
  }
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const ws = (o, s)=>{ for(let i=0;i<s.length;i++) v.setUint8(o+i, s.charCodeAt(i)); };
  ws(0, "RIFF"); v.setUint32(4, 36 + n*2, true); ws(8, "WAVE");
  ws(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, targetRate, true); v.setUint32(28, targetRate*2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, "data"); v.setUint32(40, n*2, true);
  let o = 44;
  for(let i=0;i<n;i++, o+=2){ const x = Math.max(-1, Math.min(1, res[i])); v.setInt16(o, x < 0 ? x*0x8000 : x*0x7FFF, true); }
  return Promise.resolve(new Blob([buf], { type: "audio/wav" }));
}
async function loadHostDepsPanel(sel) {
  const box = typeof sel === "string" ? $(sel) : sel;
  if (!box) return;
  try {
    const data = await api("GET", "/api/host-deps");
    const deps = (data && data.deps) || [];
    _hostDepsCache = Object.fromEntries(deps.map(d => [d.id, d]));
    box.innerHTML = deps.map(_hostDepRow).join("") || '<p class="hint" style="margin:0">No dependencies.</p>';
    if (sel === "#asst-local-host-deps" && _asst.cfg) _asstRenderDesktopState(_asst.cfg);
  } catch (e) {
    box.innerHTML = `<p class="status-bad" style="margin:0">${escHtml(_friendlyError(e))}</p>`;
  }
}
function stopBackground() {
  cancelAnimationFrame(bgWavesRAF);
  bgWavesRAF = 0;
  const cv = document.getElementById("bg-waves");
  if (!cv) return;
  cv._wavesStarted = false;
  if (cv._wavesStop) cv._wavesStop();
}
function loadingSpinner(label) {
  return `<div class="loading-spinner"><i class="fa-solid fa-spinner fa-spin"></i><span>${escHtml(label || "Loading…")}</span></div>`;
}
/* Llama Harness UI */
const $ = (sel) => document.querySelector(sel);

/* Safe binder: one missing/stale element must never kill the rest of
   the UI (a stale cached index.html used to throw here and left every
   button below it dead with zero feedback). */
function on(sel, evt, fn) {
  const el = document.querySelector(sel);
  if (!el) { console.warn("[ui] missing element, skipped:", sel); return; }
  el.addEventListener(evt, fn);
}
console.log("[ui] app.js loaded");

/* Service worker: if the farm is restarting and you reload, it serves an
   animated "starting…" page and reloads once /health answers. */
try {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }
} catch (_) {}

/* Never surface implementation errors to the user. API errors keep their
   message (they are actionable); Reference/Type/Syntax errors and other
   engine-level failures become a generic, refresh-oriented message. */
function _friendlyError(e) {
  const msg = String((e && e.message) || e || "").trim();
  const name = String((e && e.name) || "");
  const impl = name === "ReferenceError" || name === "TypeError"
    || name === "SyntaxError"
    || /before initialization|is not defined|is not a function|Cannot read propert|Unexpected token/i.test(msg);
  if (impl) {
    try { console.error("[ui] internal error", e); } catch (_) {}
    return "Something went wrong loading this view. Refresh and try again.";
  }
  return msg || "Something went wrong.";
}

/* Reconnect overlay — shown when a fetch fails at the network level (the app
   is restarting / briefly unreachable). It polls /health and reloads once the
   farm answers. The service worker covers the same case on a full reload. */
let _farmReconnectEl = null, _farmReconnectTimer = 0, _farmReconnectAt = 0;
/* Don't flash the reconnect overlay on transient failures in the first
   seconds after a page load/restart-reload; the app may still be settling. */
let _farmBootQuietUntil = Date.now() + 4000;
let _farmReloadedAt = 0;
try { _farmReloadedAt = Number(sessionStorage.getItem("farm_reloaded_at") || 0); } catch (_) {}
if (Date.now() - _farmReloadedAt < 20000) {
  // Just came back from the reconnect screen: give the app real boot time
  // instead of flashing the overlay on the first failed fetch.
  _farmBootQuietUntil = Math.max(_farmBootQuietUntil, Date.now() + 12000);
}
let _farmLastFail = null;
function _farmDiag(event, data) {
  try {
    const item = {
      event: String(event || "event"), at: Date.now(),
      perf: Math.round(performance.now()),
      href: location.pathname,
      sinceReload: _farmReloadedAt ? (Date.now() - _farmReloadedAt) : null,
      sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
      vis: document.visibilityState, readyState: document.readyState,
      lastFail: _farmLastFail, data: data || null,
    };
    const body = JSON.stringify(item);
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/client-log",
        new Blob([body], { type: "application/json" }));
      return;
    }
    fetch("/client-log", { method: "POST", body,
      headers: { "content-type": "application/json" }, keepalive: true })
      .catch(() => {});
  } catch (_) {}
}
try {
  const nav = (performance.getEntriesByType &&
    performance.getEntriesByType("navigation")[0]) || {};
  _farmDiag("boot", { navType: nav.type || "", reloadedAt: _farmReloadedAt || 0 });
} catch (_) {}

function _isNetworkError(e) {
  const n = String((e && e.name) || "");
  if (n === "AbortError" || n === "TimeoutError") return false;
  const m = String((e && e.message) || e || "");
  return n === "TypeError" ||
    /NetworkError|Failed to fetch|Load failed|Network request failed|connection (refused|reset)|ERR_CONNECTION|ERR_NETWORK/i.test(m);
}

function _farmSwitching() {
  return Date.now() < (window._farmSwitchGuardUntil || 0);
}
function _farmShowReconnect(opts) {
  opts = opts || {};
  if (_farmReconnectEl) return;
  if (!opts.restarting && _farmSwitching()) return;
  if (!opts.restarting && Date.now() < _farmBootQuietUntil) return;
  const el = document.createElement("div");
  el.id = "farm-reconnect";
  el.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:radial-gradient(1200px 700px at 50% -10%,#16233a 0%,#0b0f14 55%);color:#e7eef7;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden";
  el.innerHTML = `
    <style>
      #farm-reconnect .rc-bg{position:fixed;inset:-20%;filter:blur(10px);animation:rcDrift 14s ease-in-out infinite alternate;
        background:radial-gradient(closest-side,rgba(78,161,255,.16),transparent 70%) 20% 30%/45% 45% no-repeat,
                   radial-gradient(closest-side,rgba(139,92,246,.16),transparent 70%) 80% 70%/50% 50% no-repeat}
      @keyframes rcDrift{from{transform:translate3d(-2%,-1%,0) scale(1)}to{transform:translate3d(3%,2%,0) scale(1.08)}}
      #farm-reconnect .rc-card{position:relative;text-align:center;padding:40px 44px;max-width:540px}
      #farm-reconnect .rc-ring{width:112px;height:112px;margin:0 auto 26px;position:relative}
      #farm-reconnect .rc-ring i{position:absolute;inset:0;border-radius:50%;border:2px solid transparent;
        border-top-color:#4ea1ff;border-right-color:#8b5cf6;animation:rcSpin 1.15s linear infinite}
      #farm-reconnect .rc-ring i:nth-child(2){inset:12px;border-top-color:#8b5cf6;border-right-color:transparent;
        border-left-color:#4ea1ff;animation-duration:1.7s;animation-direction:reverse}
      #farm-reconnect .rc-ring i:nth-child(3){inset:24px;border-top-color:#4ea1ff;border-right-color:transparent;
        border-bottom-color:#8b5cf6;animation-duration:2.3s}
      #farm-reconnect .rc-ring b{position:absolute;inset:34px;border-radius:50%;
        background:linear-gradient(135deg,#4ea1ff,#8b5cf6);box-shadow:0 0 28px rgba(78,161,255,.55);
        animation:rcPulse 1.9s ease-in-out infinite}
      @keyframes rcSpin{to{transform:rotate(360deg)}}
      @keyframes rcPulse{0%,100%{transform:scale(.9);opacity:.85}50%{transform:scale(1.06);opacity:1}}
      #farm-reconnect h1{margin:0 0 8px;font-size:22px;font-weight:650}
      #farm-reconnect p{margin:0;color:#7d8aa0;font-size:14px}
      #farm-reconnect .rc-bar{margin:26px auto 0;width:240px;height:4px;border-radius:4px;background:#1b2432;overflow:hidden}
      #farm-reconnect .rc-bar span{display:block;height:100%;width:38%;border-radius:4px;
        background:linear-gradient(90deg,#4ea1ff,#8b5cf6);animation:rcSlide 1.4s ease-in-out infinite}
      @keyframes rcSlide{0%{transform:translateX(-110%)}100%{transform:translateX(370%)}}
      #farm-reconnect .rc-slow{margin-top:14px;font-size:12px;color:#5f6b7f;opacity:0;transition:opacity .5s}
      #farm-reconnect .rc-slow.on{opacity:1}
    </style>
    <div class="rc-bg"></div>
    <div class="rc-card">
      <div class="rc-ring"><i></i><i></i><i></i><b></b></div>
      <h1>${opts.title || "Reconnecting to Llama RPC Farm…"}</h1>
      <p id="rc-msg">${opts.msg || "The server is restarting. Waiting for it to come back up."}</p>
      <div class="rc-bar"><span></span></div>
      <p class="rc-slow" id="rc-slow">This usually takes ~20–30s after a restart.</p>
    </div>`;
  document.body.appendChild(el);
  _farmReconnectEl = el;
  _farmReconnectAt = Date.now();
  _farmDiag("overlay_show", { opts: opts, at: _farmReconnectAt });
  const restarting = !!opts.restarting;
  let sawDown = false, upStreak = 0;
  const tick = async () => {
    let up = false;
    try {
      const r = await fetch("/health?t=" + Date.now(), { cache: "no-store" });
      let data = null;
      try { data = await r.json(); } catch (_) {}
      const ready = !(data && data.ready === false);
      up = !!(r && (r.ok || r.status < 500) && ready);
    } catch (_) { up = false; }
    _farmDiag("health_poll", { up: up, streak: upStreak,
      elapsed: Date.now() - _farmReconnectAt });
    if (up) {
      upStreak++;
      // Require two consecutive healthy polls: one can catch uvicorn mid-boot
      // and reload straight back into a starting process (a second overlay).
      // For a restart, also wait until the old process actually died.
      if (upStreak >= 3 && (!restarting || sawDown)) {
        // Drop the service worker for this one navigation: its offline
        // "starting" page would otherwise race the reload and show a second
        // reconnect screen. The reloaded page re-registers it immediately.
        try {
          const regs = await navigator.serviceWorker?.getRegistrations?.();
          await Promise.all((regs || []).map(r => r.unregister()));
        } catch (_) {}
        _farmDiag("overlay_reload", { upStreak: upStreak,
          elapsed: Date.now() - _farmReconnectAt });
        try { sessionStorage.setItem("farm_reloaded_at", String(Date.now())); } catch (_) {}
        location.reload(); return;
      }
    } else {
      sawDown = true;
      upStreak = 0;
    }
    const slow = el.querySelector("#rc-slow");
    if (slow && Date.now() - _farmReconnectAt > 12000) slow.classList.add("on");
    _farmReconnectTimer = setTimeout(tick, 1500);
  };
  _farmReconnectTimer = setTimeout(tick, restarting ? 1200 : 800);
}

function _farmHideReconnect() {
  if (_farmReconnectTimer) { try { clearTimeout(_farmReconnectTimer); } catch (_) {} }
  _farmReconnectTimer = 0;
  if (_farmReconnectEl) { try { _farmReconnectEl.remove(); } catch (_) {} }
  _farmReconnectEl = null;
}

/* Auto path (a fetch failed): don't cover the UI on one transient blip. Wait a
   moment and probe /health; only if the app is genuinely unreachable do we show
   the overlay. A single endpoint hiccup (or an aborted stream) is ignored. */
let _farmReconnectProbe = 0;
function _farmScheduleReconnect() {
  if (_farmReconnectEl || _farmReconnectProbe) return;
  if (_farmSwitching()) return;
  _farmReconnectProbe = setTimeout(async () => {
    _farmReconnectProbe = 0;
    if (_farmReconnectEl) return;
    let ok = false;
    const ac = new AbortController();
    const t = setTimeout(() => { try { ac.abort(); } catch (_) {} }, 2500);
    try {
      const r = await fetch("/health?probe=" + Date.now(),
                            { cache: "no-store", signal: ac.signal });
      let data = null;
      try { data = await r.json(); } catch (_) {}
      ok = r.status < 500 && !(data && data.ready === false);
    } catch (_) { ok = false; }
    finally { clearTimeout(t); }
    _farmDiag("probe", { ok: ok, ms: Math.round(performance.now()) });
    if (!ok) _farmShowReconnect();
  }, 1200);
}

/* Cover every fetch (including the streaming chat path), not just api(). */
try {
  const _origFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    try { return await _origFetch(...args); }
    catch (e) {
      // only our own server going away raises the overlay; a failed
      // cross-origin fetch (a catalog, a model host) must not
      let same = true;
      try { same = new URL(String((args[0] && args[0].url) || args[0]), location.href).origin === location.origin; } catch (_) {}
      const u = String((args[0] && (args[0].url || args[0])) || "");
      const isStream = /\/stream(\?|$)/.test(u) || u.indexOf("/ws/") >= 0;
      if (same && !isStream && _isNetworkError(e) && !_farmSwitching()) {
        _farmScheduleReconnect();
      }
      throw e;
    }
  };
} catch (_) {}

let _uiErrorToastAt = 0;
function _uiSurfaceError(e) {
  try { console.error("[ui] uncaught", e); } catch (_) {}
  try {
    _farmDiag("ui_error", { name: String((e && e.name) || ""),
      message: String((e && e.message) || e || "").slice(0, 500),
      stack: String((e && e.stack) || "").slice(0, 1500) });
  } catch (_) {}
  if (_isNetworkError(e)) {
    if (!_farmSwitching()) _farmScheduleReconnect();
    return;
  }
  try {
    const now = Date.now();
    if (now - _uiErrorToastAt > 8000 && typeof toast === "function") {
      _uiErrorToastAt = now;
      toast("Something went wrong. Refresh and try again.", "bad");
    }
  } catch (_) {}
}
window.addEventListener("error", (ev) => _uiSurfaceError(ev.error || ev.message));
window.addEventListener("unhandledrejection", (ev) => _uiSurfaceError(ev.reason));

/* Embedded companion (cookie set by the desktop/mobile shell): tag <body> so
   the layout CSS can keep fixed-height panes from clipping the composer under
   the global status strip. Works even for companion builds that predate it. */
try {
  if (/(?:^|;\s*)farm_companion=1(?:;|$)/.test(document.cookie || "")) {
    document.body.classList.add("companion");
  }
} catch (_) {}

/* Access-key identity: persisted locally, attached to every API call.
   Set once via the key modal (or pre-seeded by pasting the generated
   token). Keys scope model visibility server-side; loopback console
   needs none. */
let _accessKey = null;
const _assistantClientId = (crypto.randomUUID ? crypto.randomUUID()
  : (Math.random().toString(36).slice(2) + Date.now().toString(36)));
let _farmSession = null;
try {
  _accessKey = localStorage.getItem("farm-access-key") || null;
  _farmSession = localStorage.getItem("farm-session") || null;
} catch (_) {}
// /?key=<launch token>: adopt it before the first request (each launch has a
// new token, so a stored one is stale) and clean the address bar. No reload.
try {
  const qs = new URLSearchParams(window.location.search);
  const k = (qs.get("key") || "").trim();
  if (k) {
    _accessKey = k;
    try { localStorage.setItem("farm-access-key", k); } catch (_) {}
    qs.delete("key");
    const clean = qs.toString();
    history.replaceState(null, "", window.location.pathname + (clean ? "?" + clean : ""));
  }
} catch (_) {}

const _VENDOR_ASSET_V = (() => {
  try {
    const s = [...document.scripts].find(x => /\/static\/app\.js/.test(x.src));
    return s ? (new URL(s.src).searchParams.get("v") || "") : "";
  } catch (_) { return ""; }
})();
const _vendorLoads = {};
function loadVendor(name) {
  if (_vendorLoads[name]) return _vendorLoads[name];
  const files = {
    highlight: [["hljs", "/static/vendor/highlight/highlight.min.js"]],
    xterm: [["Terminal", "/static/vendor/xterm/xterm.js"],
            ["FitAddon", "/static/vendor/xterm/addon-fit.js"]],
    ace: [["ace", "/static/vendor/ace/ace.min.js"],
          [null, "/static/vendor/ace/ext-searchbox.min.js"],
          [null, "/static/vendor/ace/mode-json.min.js"],
          [null, "/static/vendor/ace/mode-yaml.min.js"],
          [null, "/static/vendor/ace/theme-monokai.min.js"]],
  }[name] || [];
  _vendorLoads[name] = (async () => {
    for (const [globalName, src] of files) {
      if (globalName && window[globalName]) continue;
      await new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = src + (_VENDOR_ASSET_V ? "?v=" + encodeURIComponent(_VENDOR_ASSET_V) : "");
        el.onload = resolve;
        el.onerror = () => reject(new Error("failed to load " + src));
        document.head.appendChild(el);
      });
    }
    return true;
  })();
  return _vendorLoads[name];
}


async function copyText(text) {
  text = String(text == null ? "" : text);
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return; } catch (_) {}
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } finally { ta.remove(); }
  if (!ok) throw new Error("copy failed");
}
function setAccessKey(k) {
  _accessKey = (k || "").trim() || null;
  try {
    if (_accessKey) localStorage.setItem("farm-access-key", _accessKey);
    else localStorage.removeItem("farm-access-key");
  } catch (_) {}
}

async function api(method, url, body, signal) {
  // no-store: Firefox heuristically caches API GETs. Agent/engine version
  // probes then stick on stale values (e.g. "Agent on latest" forever,
  // disabled button that appears to do nothing after a release).
  const opts = { method, cache: "no-store",
                 headers: { "Content-Type": "application/json" } };
  if (_accessKey) opts.headers["Authorization"] = `Bearer ${_accessKey}`;
  if (_farmSession) opts.headers["X-Farm-Session"] = _farmSession;
  opts.headers["X-Assistant-Client"] = _assistantClientId;
  if (body !== undefined) opts.body = JSON.stringify(body);
  if (signal) opts.signal = signal;
  let res;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    if (_isNetworkError(e)) _farmScheduleReconnect();
    throw e;
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => ({ detail: res.statusText }));
    const err = new Error(detail.detail || res.statusText);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/* EventSource cannot send headers, and the Harness accepts its launch token
   only in the Authorization header. This drop-in streams Server-Sent Events
   over fetch with the same headers api() uses (onopen/onmessage/onerror,
   readyState, close()). */
class AuthEventSource {
  constructor(url) {
    this.url = url; this.readyState = 0; this.onopen = null; this.onmessage = null; this.onerror = null;
    this._ctl = new AbortController();
    this._run();
  }
  close() { this.readyState = 2; try { this._ctl.abort(); } catch (_) {} }
  async _run() {
    const headers = { "Accept": "text/event-stream", "X-Assistant-Client": _assistantClientId };
    if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
    try {
      const res = await fetch(this.url, { headers, cache: "no-store", signal: this._ctl.signal });
      if (!res.ok || !res.body) throw new Error("stream HTTP " + res.status);
      this.readyState = 1;
      if (this.onopen) this.onopen();
      const reader = res.body.getReader(); const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
          const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:"))
            .map((l) => l.slice(5).replace(/^ /, "")).join("\n");
          if (data && this.onmessage) this.onmessage({ data });
        }
      }
    } catch (_) { /* aborted or network error */ }
    if (this.readyState === 2 && this._ctl.signal.aborted) return;
    this.readyState = 2;
    if (this.onerror) this.onerror(new Event("error"));
  }
}

const fmtBytes = (b) => b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : (b / 1e6).toFixed(0) + " MB";

/* Accordion section state: keeps which sections are open across re-renders
   (e.g. the scan list re-renders on a timer) AND across page loads (persisted
   to the backend config/accordion_state.json). State lives on the container
   element so it survives innerHTML replacement. */
let archPersisted = {};   // key -> open, loaded from backend
let archPersistLoaded = false;
async function loadArchPersisted() {
  try { archPersisted = await api("GET", "/api/accordion"); }
  catch (_) { archPersisted = {}; }
  archPersistLoaded = true;
}

function _toastHost() {
  let host = $("#toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "toast-host";
    document.body.appendChild(host);
  }
  return host;
}

/* In-app confirmation. NEVER use window.confirm(): Firefox's "prevent
   this page from creating additional dialogs" checkbox makes it return
   false permanently, silently disabling every confirm-gated button
   (agent/engine update, delete, …) until the page is reloaded. */
function uiConfirm(message, okLabel = "Continue") {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:20px";
    const box = document.createElement("div");
    box.style.cssText = "max-width:480px;width:100%;background:var(--surface,#1b1f2a);color:var(--text,#e6e9ef);border:1px solid var(--border-soft,#333);border-radius:12px;padding:18px;box-shadow:0 12px 48px #000a";
    const msg = document.createElement("div");
    msg.style.cssText = "white-space:pre-line;line-height:1.45;margin-bottom:16px";
    msg.textContent = message;
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
    const cancel = document.createElement("button");
    cancel.type = "button"; cancel.className = "small"; cancel.textContent = "Cancel";
    const ok = document.createElement("button");
    ok.type = "button"; ok.className = "small danger"; ok.textContent = okLabel;
    const onkey = (e) => { if (e.key === "Escape") done(false); };
    const done = (v) => {
      document.removeEventListener("keydown", onkey);
      back.remove(); resolve(v);
    };
    cancel.onclick = () => done(false);
    ok.onclick = () => done(true);
    back.onclick = (e) => { if (e.target === back) done(false); };
    document.addEventListener("keydown", onkey);
    row.append(cancel, ok); box.append(msg, row); back.append(box);
    document.body.appendChild(back);
    ok.focus();
  });
}


function toast(msg, kind = "info", ms = 6000) {
  const host = _toastHost();
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.textContent = msg;
  host.appendChild(el);
  // only transient toasts are capped — sticky notices stay until dismissed
  const transient = [...host.children].filter(
    c => !c.classList.contains("toast-persistent"));
  while (transient.length > 5) transient.shift().remove();
  setTimeout(() => el.remove(), ms);
  console.log("[ui]", kind, msg);
}


/* ---------------- tabs ---------------- */
function triggerTabEnter(tabEl) {
  tabEl.classList.add("entering");
  // force reflow so animation restarts if re-entering same tab quickly
  void tabEl.offsetWidth;
  clearTimeout(tabEl._enteringTimer);
  tabEl._enteringTimer = setTimeout(() => tabEl.classList.remove("entering"), 520);
}

// programmatic tab switch (same code path as a nav click)
function switchToTab(name) {
  const btn = document.querySelector(`nav button[data-tab="${name}"]`);
  if (btn) btn.click();
}

document.querySelectorAll("nav button").forEach((btn) => {
  btn.addEventListener("click", (ev) => {
    const tabName = btn.dataset.tab;
    if (!tabName) return;
    if (btn.hidden || btn.closest(".nav-sec.collapsible")?.hidden) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    const tabEl = $(`#tab-${tabName}`);
    if (!tabEl) return;               // non-tab nav button / stale panel
    document.querySelectorAll("nav button").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    btn.classList.add("active");
    tabEl.classList.add("active");
    triggerTabEnter(tabEl);
    if (tabName === "assistant") { loadAssistant(); _asstLoadBackendPicker(); loadUsageSummary(); }
    if (tabName === "addons-mcp") loadAddonsMcp();
    if (tabName === "addons-skills") loadAddonsSkills();
    if (tabName === "addons-prompts") loadAddonsPrompts();
    if (tabName === "addons-agents") { loadAddonsAgents(); _asstLoadBackendPicker(); }
    if (tabName === "addons-plugins") loadAddonsPlugins();
    if (tabName === "addons-rag") {
      loadMemoryHub();
      if (document.getElementById("memory-viz-canvas")?._vizRaf) startVizActivityPolling();
    } else {
      stopVizActivityPolling();
    }
    if (tabName === "addons-terminal") loadTerminalAddon();
    if (tabName.startsWith("addons-")) loadAddonCompatibility(tabEl);
    if (tabName === "settings") { loadSettings(); renderThemeGrid(); }
  });
});


/* ---------------- on page load ---------------- */
window.addEventListener("DOMContentLoaded", async () => {
  // load persisted accordion state in the background (don't block first paint)
  loadArchPersisted();
  // The Harness is the start page; companion clients reveal the page only
  // once it is selected (see the companion-boot CSS in the template).
  const _companionBoot = !!window.__FARM_COMPANION__;
  const firstBtn = document.querySelector('nav button[data-tab="assistant"]');
  if (firstBtn) firstBtn.click();
  _asstLoadAssistantName();
  setTimeout(_asstLoadAssistantName, 1500);
  if (_companionBoot) {
    requestAnimationFrame(() =>
      document.documentElement.classList.remove("companion-boot"));
  }
  try { window.__me = await api("GET", "/api/auth/me").catch(() => null); } catch (_) {}
});


/* ---------------- settings ---------------- */
/* theme registry: each pair = [darkSuffix, lightSuffix, displayName, swatchColors] */
const THEMES = [
  { id: "obsidian", name: "Obsidian", dark: "obsidian-dark", light: "obsidian-light",
    swatch: ["#0a0b0e", "#b7a4ff", "#a855f7"] },
  { id: "labradorite", name: "Labradorite", dark: "labradorite-dark", light: "labradorite-light",
    swatch: ["#0b1114", "#4fd1c5", "#ffc857"] },
  { id: "steel", name: "Hematite", dark: "steel-dark", light: "steel-light",
    swatch: ["#1b1d20", "#c7cfda", "#ff9a3c"] },
  { id: "smokyquartz", name: "Smoky Quartz", dark: "smokyquartz-dark", light: "smokyquartz-light",
    swatch: ["#1b1815", "#c9a27e", "#a9c6d8"] },
  { id: "moonstone", name: "Moonstone", dark: "moonstone-dark", light: "moonstone-light",
    swatch: ["#141923", "#d6e2ff", "#c9b6ff"] },

  { id: "pearl", name: "Pearl", dark: "pearl-dark", light: "pearl-light",
    swatch: ["#2a2630", "#f2d6e6", "#bcd8e6"] },
  { id: "nord", name: "Blue Agate", dark: "nord-dark", light: "nord-light",
    swatch: ["#2e3440", "#88c0d0", "#a3be8c"] },
  { id: "sodalite", name: "Sodalite", dark: "sodalite-dark", light: "sodalite-light",
    swatch: ["#0a1430", "#5b8cff", "#d6d9e8"] },
  { id: "sapphire", name: "Sapphire", dark: "sapphire-dark", light: "sapphire-light",
    swatch: ["#081a3d", "#3d8bff", "#ffc857"] },
  { id: "arctic", name: "Aquamarine", dark: "arctic-dark", light: "arctic-light",
    swatch: ["#20344d", "#6fd3ff", "#d8ecff"] },
  { id: "larimar", name: "Larimar", dark: "larimar-dark", light: "larimar-light",
    swatch: ["#041a2b", "#5fe0d0", "#ffc857"] },
  { id: "tropical", name: "Turquoise", dark: "tropical-dark", light: "tropical-light",
    swatch: ["#04262c", "#2ee6c8", "#ff8a5c"] },
  { id: "everforest", name: "Moss Agate", dark: "everforest-dark", light: "everforest-light",
    swatch: ["#2a2f38", "#a7c080", "#dbbc7f"] },
  { id: "emerald", name: "Emerald", dark: "emerald-dark", light: "emerald-light",
    swatch: ["#0d3527", "#2fe89a", "#ffd166"] },
  { id: "peridot", name: "Peridot", dark: "peridot-dark", light: "peridot-light",
    swatch: ["#1a2208", "#b6e33e", "#ff9b54"] },
  { id: "bloodstone", name: "Bloodstone", dark: "bloodstone-dark", light: "bloodstone-light",
    swatch: ["#0c1a12", "#e0455a", "#58d6a6"] },
  { id: "tourmaline", name: "Tourmaline", dark: "tourmaline-dark", light: "tourmaline-light",
    swatch: ["#0e2018", "#ff4f9a", "#4fe0a0"] },
  { id: "tanzanite", name: "Tanzanite", dark: "tanzanite-dark", light: "tanzanite-light",
    swatch: ["#140f2e", "#8f7bff", "#c9d2e6"] },
  { id: "lavender", name: "Amethyst", dark: "lavender-dark", light: "lavender-light",
    swatch: ["#2f2a50", "#c4b5fd", "#f4b5fd"] },
  { id: "cyberpunk", name: "Fluorite", dark: "cyberpunk-dark", light: "cyberpunk-light",
    swatch: ["#0d0714", "#f9f002", "#00f0ff"] },
  { id: "rhodonite", name: "Rhodonite", dark: "rhodonite-dark", light: "rhodonite-light",
    swatch: ["#2a0c18", "#e84a86", "#d6b26a"] },
  { id: "sakura", name: "Rose Quartz", dark: "sakura-dark", light: "sakura-light",
    swatch: ["#2b1622", "#ff8ac2", "#ff9ecf"] },
  { id: "garnet", name: "Garnet", dark: "garnet-dark", light: "garnet-light",
    swatch: ["#2a0a0a", "#c1272d", "#e0a458"] },
  { id: "ruby", name: "Ruby", dark: "ruby-dark", light: "ruby-light",
    swatch: ["#41100d", "#ef2a33", "#ffc857"] },
  { id: "fireopal", name: "Fire Opal", dark: "fireopal-dark", light: "fireopal-light",
    swatch: ["#2a0d06", "#ff6b2c", "#43e0d0"] },
  { id: "tigerseye", name: "Tiger's Eye", dark: "tigerseye-dark", light: "tigerseye-light",
    swatch: ["#20130a", "#e08a2e", "#ffd98a"] },
  { id: "topaz", name: "Topaz", dark: "topaz-dark", light: "topaz-light",
    swatch: ["#2b1a06", "#ffb627", "#4fd8c8"] },
  { id: "amberterm", name: "Amber Terminal", genre: "retro", dark: "amberterm-dark", light: "amberterm-light",
    swatch: ["#140f06", "#ffb000", "#ff7a00"] },
  { id: "c64", name: "Commodore 64", genre: "retro", dark: "c64-dark", light: "c64-light",
    swatch: ["#14123a", "#8f88ff", "#6f68ff"] },
  { id: "gameboy", name: "Game Boy", genre: "retro", dark: "gameboy-dark", light: "gameboy-light",
    swatch: ["#0d1708", "#9fe05a", "#6fcf3f"] },
  { id: "vaporwave", name: "Vaporwave", genre: "retro", dark: "vaporwave-dark", light: "vaporwave-light",
    swatch: ["#160b2e", "#ff71ce", "#01cdfe"] },
  { id: "blueprint", name: "Blueprint", genre: "retro", dark: "blueprint-dark", light: "blueprint-light",
    swatch: ["#061d36", "#58c7ff", "#9adcff"] },
  { id: "oscilloscope", name: "Oscilloscope", genre: "retro", dark: "oscilloscope-dark", light: "oscilloscope-light",
    swatch: ["#04140b", "#4dff88", "#8affb0"] },
  { id: "nes", name: "8-Bit NES", genre: "retro", dark: "nes-dark", light: "nes-light",
    swatch: ["#17181a", "#e60012", "#9a9a9a"] },
  { id: "floppy", name: "Floppy Disk", genre: "retro", dark: "floppy-dark", light: "floppy-light",
    swatch: ["#1a1d24", "#7aa2ff", "#ff8a5c"] },
  { id: "wii", name: "Wii", genre: "retro", dark: "wii-dark", light: "wii-light",
    swatch: ["#1c1f24", "#38bdf8", "#7dd3fc"] },
  { id: "nds", name: "Nintendo DS", genre: "retro", dark: "nds-dark", light: "nds-light",
    swatch: ["#171a21", "#2f8df0", "#6aa9ff"] },
  { id: "n3ds", name: "Nintendo 3DS", genre: "retro", dark: "n3ds-dark", light: "n3ds-light",
    swatch: ["#1a1418", "#ff3b4e", "#ff6b7a"] },
  { id: "gamecube", name: "GameCube", genre: "retro", dark: "gamecube-dark", light: "gamecube-light",
    swatch: ["#171329", "#a78bfa", "#ff9e3d"] },
  { id: "ps2", name: "PlayStation 2", genre: "retro", dark: "ps2-dark", light: "ps2-light",
    swatch: ["#10151f", "#2d7dff", "#7aa2ff"] },
  { id: "ps1", name: "PlayStation", genre: "retro", dark: "ps1-dark", light: "ps1-light",
    swatch: ["#1a1a1c", "#e60012", "#3b82f6"] },
  { id: "snes", name: "Super Nintendo", genre: "retro", dark: "snes-dark", light: "snes-light",
    swatch: ["#1b1926", "#8b6cf0", "#6aa9ff"] },
  { id: "n64", name: "Nintendo 64", genre: "retro", dark: "n64-dark", light: "n64-light",
    swatch: ["#1b1b1b", "#e60012", "#2d7dff"] },
  { id: "dreamcast", name: "Dreamcast", genre: "retro", dark: "dreamcast-dark", light: "dreamcast-light",
    swatch: ["#161b1f", "#ff6b00", "#ff9a5a"] },
  { id: "xbox", name: "Xbox", genre: "retro", dark: "xbox-dark", light: "xbox-light",
    swatch: ["#141a14", "#7bd84a", "#a3e635"] },
  { id: "psp", name: "PSP", genre: "retro", dark: "psp-dark", light: "psp-light",
    swatch: ["#16181d", "#7aa2ff", "#c0c8d8"] },
  { id: "genesis", name: "Genesis", genre: "retro", dark: "genesis-dark", light: "genesis-light",
    swatch: ["#17141a", "#ff3b5c", "#3b82f6"] },
  { id: "dbz", name: "Dragon Ball Z", genre: "shows", dark: "dbz-dark", light: "dbz-light",
    swatch: ["#10182b", "#ff8a00", "#3b82f6"] },
  { id: "naruto", name: "Naruto", genre: "shows", dark: "naruto-dark", light: "naruto-light",
    swatch: ["#1b1208", "#ff8c1a", "#ffd166"] },
  { id: "onepiece", name: "One Piece", genre: "shows", dark: "onepiece-dark", light: "onepiece-light",
    swatch: ["#101b2a", "#e63946", "#ffd166"] },
  { id: "sailormoon", name: "Sailor Moon", genre: "shows", dark: "sailormoon-dark", light: "sailormoon-light",
    swatch: ["#24122b", "#ff8ac2", "#ffd166"] },
  { id: "pokemon", name: "Pokémon", genre: "shows", dark: "pokemon-dark", light: "pokemon-light",
    swatch: ["#1a1710", "#ffcb05", "#3d7dca"] },
  { id: "adventuretime", name: "Adventure Time", genre: "shows", dark: "adventuretime-dark", light: "adventuretime-light",
    swatch: ["#101c24", "#7fffd4", "#ff6ec7"] },
  { id: "rickmorty", name: "Rick & Morty", genre: "shows", dark: "rickmorty-dark", light: "rickmorty-light",
    swatch: ["#0e1b18", "#97ce4c", "#00b0c8"] },
  { id: "simpsons", name: "The Simpsons", genre: "shows", dark: "simpsons-dark", light: "simpsons-light",
    swatch: ["#171a2e", "#ffd90f", "#4f9dff"] },
  { id: "spongebob", name: "SpongeBob", genre: "shows", dark: "spongebob-dark", light: "spongebob-light",
    swatch: ["#0c1e2a", "#ffd93d", "#3bb3d9"] },
  { id: "strangerthings", name: "Stranger Things", genre: "shows", dark: "strangerthings-dark", light: "strangerthings-light",
    swatch: ["#0e0a0a", "#e50914", "#ff2d55"] },
  { id: "breakingbad", name: "Breaking Bad", genre: "shows", dark: "breakingbad-dark", light: "breakingbad-light",
    swatch: ["#131810", "#ffd54f", "#7cb342"] },
  { id: "got", name: "Game of Thrones", genre: "shows", dark: "got-dark", light: "got-light",
    swatch: ["#12161c", "#c9a227", "#b22222"] },
  { id: "office", name: "The Office", genre: "shows", dark: "office-dark", light: "office-light",
    swatch: ["#1b1f24", "#4a90e2", "#a0a8b8"] },
  { id: "batmantas", name: "Batman: TAS", genre: "shows", dark: "batmantas-dark", light: "batmantas-light",
    swatch: ["#12141a", "#ffd166", "#4f6bff"] },
  { id: "avatar", name: "Avatar: TLA", genre: "shows", dark: "avatar-dark", light: "avatar-light",
    swatch: ["#0b1f2a", "#4dd0e1", "#ff8a3d"] },
  { id: "dune", name: "Dune", genre: "books", dark: "dune-dark", light: "dune-light",
    swatch: ["#1a1206", "#e08a2e", "#4f9dff"] },
  { id: "neuromancer", name: "Neuromancer", genre: "books", dark: "neuromancer-dark", light: "neuromancer-light",
    swatch: ["#081418", "#00e5ff", "#ff2d95"] },
  { id: "foundation", name: "Foundation", genre: "books", dark: "foundation-dark", light: "foundation-light",
    swatch: ["#101728", "#d4af37", "#5b8dff"] },
  { id: "martian", name: "The Martian", genre: "books", dark: "martian-dark", light: "martian-light",
    swatch: ["#1a0e0a", "#ff6b3d", "#9aa8b8"] },
  { id: "lotr", name: "The Lord of the Rings", genre: "books", dark: "lotr-dark", light: "lotr-light",
    swatch: ["#121a10", "#d4af37", "#7ec850"] },
  { id: "harrypotter", name: "Harry Potter", genre: "books", dark: "harrypotter-dark", light: "harrypotter-light",
    swatch: ["#1a0e12", "#d4af37", "#a32638"] },
  { id: "nameofthewind", name: "The Name of the Wind", genre: "books", dark: "nameofthewind-dark", light: "nameofthewind-light",
    swatch: ["#1a1208", "#d99a4e", "#6aa9ff"] },
  { id: "mistborn", name: "Mistborn", genre: "books", dark: "mistborn-dark", light: "mistborn-light",
    swatch: ["#15171c", "#6fa8ff", "#c97c3d"] },
  { id: "witcher", name: "The Witcher", genre: "books", dark: "witcher-dark", light: "witcher-light",
    swatch: ["#14140f", "#d4af37", "#b22222"] },
  { id: "warhammer40k", name: "Warhammer 40,000", genre: "books", dark: "warhammer40k-dark", light: "warhammer40k-light",
    swatch: ["#120c0c", "#d4af37", "#b22222"] },
  { id: "firstlaw", name: "The First Law", genre: "books", dark: "firstlaw-dark", light: "firstlaw-light",
    swatch: ["#141416", "#b08d57", "#8b1a1a"] },
  { id: "asoiaf", name: "A Song of Ice and Fire", genre: "books", dark: "asoiaf-dark", light: "asoiaf-light",
    swatch: ["#0e1520", "#6fa8ff", "#d94a3d"] },
  { id: "hungergames", name: "The Hunger Games", genre: "books", dark: "hungergames-dark", light: "hungergames-light",
    swatch: ["#16130e", "#ff8c1a", "#c0c0c0"] },
  { id: "darkmaterials", name: "His Dark Materials", genre: "books", dark: "darkmaterials-dark", light: "darkmaterials-light",
    swatch: ["#101420", "#d4af37", "#5b8dff"] },
  { id: "discworld", name: "Discworld", genre: "books", dark: "discworld-dark", light: "discworld-light",
    swatch: ["#1b1026", "#d4af37", "#8b5cf6"] },
  { id: "netflix", name: "Netflix", genre: "famous", dark: "netflix-dark", light: "netflix-light",
    swatch: ["#141414", "#e50914", "#b20710"] },
  { id: "youtube", name: "YouTube", genre: "famous", dark: "youtube-dark", light: "youtube-light",
    swatch: ["#0f0f0f", "#ff0000", "#ff0000"] },
  { id: "facebook", name: "Facebook", genre: "famous", dark: "facebook-dark", light: "facebook-light",
    swatch: ["#18191a", "#1877f2", "#1877f2"] },
  { id: "twitter", name: "Twitter", genre: "famous", dark: "twitter-dark", light: "twitter-light",
    swatch: ["#000000", "#1d9bf0", "#1d9bf0"] },
  { id: "pornhub", name: "The Hub", genre: "famous", dark: "pornhub-dark", light: "pornhub-light",
    swatch: ["#1b1b1b", "#ffa31a", "#ffa31a"] },
  { id: "spotify", name: "Spotify", genre: "famous", dark: "spotify-dark", light: "spotify-light",
    swatch: ["#121212", "#1db954", "#1ed760"] },
  { id: "discord", name: "Discord", genre: "famous", dark: "discord-dark", light: "discord-light",
    swatch: ["#1e1f22", "#5865f2", "#5865f2"] },
  { id: "reddit", name: "Reddit", genre: "famous", dark: "reddit-dark", light: "reddit-light",
    swatch: ["#0b1416", "#ff4500", "#ff8717"] },
  { id: "twitch", name: "Twitch", genre: "famous", dark: "twitch-dark", light: "twitch-light",
    swatch: ["#0e0e10", "#9146ff", "#bf94ff"] },
  { id: "instagram", name: "Instagram", genre: "famous", dark: "instagram-dark", light: "instagram-light",
    swatch: ["#000000", "#e1306c", "#ff9f43"] },
];

function currentTheme() {
  return localStorage.getItem("ui-theme-family") || "nord";
}
const THEME_GENRE_DEFAULT = "geology";
function currentThemeGenre() {
  return localStorage.getItem("theme-genre") || THEME_GENRE_DEFAULT;
}
function themeRandomOn() {
  return localStorage.getItem("ui-theme-random") === "1";
}
function paintRandomChip() {
  const b = $("#set-theme-random");
  if (b) b.setAttribute("aria-pressed", String(themeRandomOn()));
}
function currentMode() {
  const m = localStorage.getItem("ui-theme-mode");
  return m === "light" ? "light" : "dark";
}

function saveThemeToBackend(family, mode) {
  api("POST", "/api/settings", {
    model_dir: $("#set-model-dir")?.value.trim() || "store://llm-models",
    llama_bin: $("#set-llama-bin")?.value.trim() || "~/llama.cpp/build/bin",
    theme_family: family, theme_mode: mode,
    ribbon_mode: currentRibbonMode(),
    ribbon_random: themeRandomOn(),
  }).catch(err => console.warn("[settings] theme save failed:", err.message));
}

function applyServerUiSettings(s) {
  if (!s) return;
  const family = s.theme_family || "nord";
  const mode = s.theme_mode === "light" ? "light" : "dark";
  if (family !== currentTheme() || mode !== currentMode()) {
    localStorage.setItem("ui-theme-family", family);
    localStorage.setItem("ui-theme-mode", mode);
    applyTheme(family, mode, false);
  }
  if (typeof s.ribbon_random === "boolean") {
    localStorage.setItem("ui-theme-random", s.ribbon_random ? "1" : "0");
    paintRandomChip();
  }
  if (s.ribbon_mode && !themeRandomOn()) {
    const rb = RIBBON_MODES.some(m => m.id === s.ribbon_mode)
      ? s.ribbon_mode : "ribbons";
    localStorage.setItem("ui-ribbons-mode", rb);
    localStorage.setItem("ui-ribbons", rb === "none" ? "0" : "1");
    applyRibbons();
  } else if (themeRandomOn()) {
    applyRibbons();
  }
}

function applyTheme(family, mode, persist = true) {
  family = family || currentTheme();
  if (["mynecraft", "mocha", "cobalt"].includes(family)) family = "obsidian";
  if (family === "fiery") family = "ruby";  // retired theme → replacement
  if (family === "wicked") family = "topaz";  // retired theme → replacement
  mode = mode || currentMode();
  if (mode !== "light") mode = "dark";
  if (family.startsWith("custom:")) {
    // user-made themes are absolute palettes: the mode toggle never touches them
    const c = customThemes[family.slice(7)];
    if (!c) {
      // Custom list may not have loaded yet on boot. Never overwrite the
      // saved choice here — loadCustomThemes() applies it (or falls back
      // only if the theme really was deleted).
      return;
    }
    // custom themes ride on the base tokens + inline overrides
    document.documentElement.dataset.theme = "custom";
    const all = { ...c.tokens, ...derivedTokens(c.tokens) };
    for (const [k, v] of Object.entries(all)) document.documentElement.style.setProperty(k, v);
    localStorage.setItem("ui-theme-family", family);
    paintModeChips(family);
    renderThemeGrid();
    if (persist) saveThemeToBackend(family, mode);
    return;
  }
  const fam = THEMES.find(t => t.id === family) || THEMES[0];
  clearInlineTheme();
  document.documentElement.dataset.theme = mode === "light" ? fam.light : fam.dark;
  localStorage.setItem("ui-theme-family", fam.id);
  localStorage.setItem("ui-theme-mode", mode);
  paintModeChips(fam.id);
  renderThemeGrid();
  if (persist) saveThemeToBackend(fam.id, mode);
}
/* sync the segmented control + reflect custom themes (mode chips disabled) */
function paintModeChips(family) {
  const seg = $("#theme-mode-seg");
  if (!seg) return;
  const isCustom = (family || currentTheme()).startsWith("custom:");
  const mode = currentMode();
  seg.querySelectorAll("button").forEach(b => {
    b.classList.toggle("active", b.dataset.mode === mode);
    b.disabled = isCustom;   // customs are absolute — nothing to switch
  });
  seg.style.opacity = isCustom ? "0.45" : "1";
  seg.title = isCustom ? "Custom themes are absolute — the toggle doesn't apply" : "";
}

function hexToRgba(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return `rgba(0,0,0,${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* Derived palette tokens are not user-edited in the builder but must follow
   the custom colors. Otherwise switching to a custom theme leaves these on
   the base theme (the "looks like nord" bug). */
const THEME_DERIVED = ["--accent-dim", "--ribbon-dim", "--ok-dim",
  "--warn-dim", "--bad-dim", "--header-blur", "--row-hover", "--bar-track"];

function derivedTokens(tokens) {
  return {
    "--accent-dim": hexToRgba(tokens["--accent"], 0.14),
    "--ribbon-dim": hexToRgba(tokens["--ribbon"], 0.14),
    "--ok-dim": hexToRgba(tokens["--ok"], 0.14),
    "--warn-dim": hexToRgba(tokens["--warn"], 0.14),
    "--bad-dim": hexToRgba(tokens["--bad"], 0.14),
    "--header-blur": hexToRgba(tokens["--bg"], 0.85),
    "--row-hover": hexToRgba(tokens["--text"], 0.03),
    "--bar-track": hexToRgba(tokens["--bg"], 0.4),
  };
}

function clearInlineTheme() {
  for (const t of THEME_TOKENS) document.documentElement.style.removeProperty(t.var);
  for (const f of THEME_FX) document.documentElement.style.removeProperty(f.var);
  for (const d of THEME_DERIVED) document.documentElement.style.removeProperty(d);
}

/* ---- custom theme builder ---- */
// Every color token a theme owns. The builder modal edits exactly these;
// live preview writes them straight onto documentElement.
const THEME_TOKENS = [
  { var: "--bg", label: "Background" },
  { var: "--surface", label: "Surface (cards/sidebar)" },
  { var: "--raised", label: "Raised" },
  { var: "--hover", label: "Hover" },
  { var: "--inset", label: "Inset" },
  { var: "--border", label: "Border" },
  { var: "--border-soft", label: "Border soft" },
  { var: "--border-strong", label: "Border strong" },
  { var: "--text", label: "Text" },
  { var: "--text-2", label: "Text secondary" },
  { var: "--muted", label: "Muted" },
  { var: "--accent", label: "Accent" },
  { var: "--ribbon", label: "Ribbons" },
  { var: "--ok", label: "Success" },
  { var: "--warn", label: "Warning" },
  { var: "--bad", label: "Danger" },
];
let customThemes = {};   // id -> {name, tokens}
let themeDraft = null;   // {id|null, name, tokens} while the modal is open

async function loadCustomThemes() {
  try {
    const r = await api("GET", "/api/themes/custom");
    customThemes = (r && r.themes) || {};
  } catch (_) { customThemes = {}; }
  renderThemeGrid();
  // A stored custom theme can't paint until this list arrives. Apply it
  // now, or fall back only if it was actually deleted.
  const fam = currentTheme();
  if (fam.startsWith("custom:")) {
    if (customThemes[fam.slice(7)]) applyTheme(fam, currentMode(), false);
    else {
      localStorage.setItem("ui-theme-family", "nord");
      applyTheme("nord", currentMode(), false);
    }
  }
}

// numeric (non-color) theme settings — ribbon FX, tuned with sliders
const THEME_FX = [
  { var: "--ribbon-glow", label: "glow", min: 0, max: 2 },
  { var: "--ribbon-sat", label: "vivid", min: 0, max: 2.5 },
  { var: "--ribbon-alpha", label: "opacity", min: 0.2, max: 2.5 },
];
function cssToHex(v, fallback) {
  // getComputedStyle returns rgb()/rgba(), color inputs need #rrggbb
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(v || "");
  if (m) {
    const h = (n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, "0");
    return ("#" + h(m[1]) + h(m[2]) + h(m[3])).toLowerCase();
  }
  const h = /#([0-9a-fA-F]{6})/.exec(v || "");
  return h ? ("#" + h[1]).toLowerCase() : (fallback || "#000000");
}
function computedTokens() {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const t of THEME_TOKENS) out[t.var] = cssToHex(cs.getPropertyValue(t.var), "#000000");
  for (const f of THEME_FX) out[f.var] = (cs.getPropertyValue(f.var) || "1").trim() || "1";
  return out;
}

let themeCssCache = null;   // raw style.css text, fetched once for seeding
async function seedTokensFrom(key) {
  // key: "current" | built-in theme id | "custom:<id>"
  if (key === "current") return computedTokens();
  if (key.startsWith("custom:")) {
    const c = customThemes[key.slice(7)];
    if (!c) return computedTokens();
    const out = { ...c.tokens };
    for (const f of THEME_FX) out[f.var] = out[f.var] ?? "1";   // pre-FX saves
    return out;
  }
  const fam = THEMES.find(t => t.id === key);
  if (!fam) return computedTokens();
  try {
    if (!themeCssCache) {
      const r = await fetch("/static/style.css");
      themeCssCache = await r.text();
    }
    const m = themeCssCache.match(
      new RegExp(`:root\\[data-theme="${fam.dark}"\\]\\s*\\{([^}]*)\\}`));
    if (!m) return computedTokens();
    const out = {};
    for (const t of THEME_TOKENS) {
      const vm = m[1].match(new RegExp(`${t.var}:\\s*(#[0-9a-fA-F]{6})`));
      out[t.var] = vm ? vm[1].toLowerCase() : themeDraft.tokens[t.var];
    }
    // FX sliders are global tuning, not per-built-in: keep the draft's
    for (const f of THEME_FX) out[f.var] = themeDraft.tokens[f.var] ?? "1";
    return out;
  } catch (_) {
    return computedTokens();
  }
}

function paintDraftInputs() {
  const box = $("#theme-builder-rows");
  for (const t of THEME_TOKENS) {
    const inp = box.querySelector(`input[data-tok="${t.var}"]`);
    if (inp) inp.value = themeDraft.tokens[t.var];
    const hex = box.querySelector(`[data-hex="${t.var}"]`);
    if (hex) hex.textContent = themeDraft.tokens[t.var];
  }
}

function previewDraft() {
  // Paint the WHOLE draft (not just the one edited token): switching to
  // data-theme=custom otherwise drops every token the draft did not set,
  // which made the page snap back to nord on the first edit.
  document.documentElement.dataset.theme = "custom";
  const all = { ...themeDraft.tokens, ...derivedTokens(themeDraft.tokens) };
  for (const [k, v] of Object.entries(all)) document.documentElement.style.setProperty(k, v);
}

function paintDraftFx() {
  const els = {
    "--ribbon-glow": ["#theme-fx-glow", "#theme-fx-glow-v"],
    "--ribbon-sat": ["#theme-fx-sat", "#theme-fx-sat-v"],
    "--ribbon-alpha": ["#theme-fx-alpha", "#theme-fx-alpha-v"],
  };
  for (const f of THEME_FX) {
    const s = $(els[f.var][0]), lab = $(els[f.var][1]);
    const v = parseFloat(themeDraft.tokens[f.var]);
    const num = Number.isFinite(v) ? v : 1;
    if (s) s.value = num;
    if (lab) lab.textContent = Math.round(num * 100) + "%";
  }
}

function openThemeBuilder(editId) {
  const existing = editId ? customThemes[editId] : null;
  const base = computedTokens();   // whatever is on screen right now
  themeDraft = {
    id: editId || null,
    name: existing ? existing.name : "My theme",
    tokens: existing ? { ...base, ...existing.tokens } : base,
  };
  $("#theme-builder-name").value = themeDraft.name;
  const box = $("#theme-builder-rows");
  box.innerHTML = "";
  for (const t of THEME_TOKENS) {
    const row = document.createElement("label");
    row.className = "theme-token-row";
    row.innerHTML = `<input type="color" value="${escHtml(themeDraft.tokens[t.var])}" data-tok="${t.var}" aria-label="${t.label}">
      <span class="theme-token-name">${t.label}</span>
      <code class="theme-token-hex" data-hex="${t.var}">${escHtml(themeDraft.tokens[t.var])}</code>`;
    box.appendChild(row);
  }
  box.oninput = (e) => {
    const inp = e.target.closest("input[type=color]");
    if (!inp || !themeDraft) return;
    const v = inp.dataset.tok;
    themeDraft.tokens[v] = inp.value;
    const hex = box.querySelector(`[data-hex="${v}"]`);
    if (hex) hex.textContent = inp.value;
    // LIVE preview: paint the whole draft so nothing falls back to base
    previewDraft();
  };
  $("#theme-builder-name").oninput = (e) => { if (themeDraft) themeDraft.name = e.target.value; };
  // template picker: current look + every built-in + saved customs
  const seed = $("#theme-builder-seed");
  seed.innerHTML = `<option value="current">Current page colors</option>`
    + THEMES.map(t => `<option value="${t.id}">${escHtml(t.name)}</option>`).join("")
    + Object.entries(customThemes)
      .filter(([id]) => id !== (themeDraft.id || ""))
      .map(([id, c]) => `<option value="custom:${id}">${escHtml(c.name)} (custom)</option>`).join("");
  seed.value = "current";
  seed.onchange = async () => {
    if (!themeDraft) return;
    themeDraft.tokens = await seedTokensFrom(seed.value);
    paintDraftInputs();
    previewDraft();   // whole page follows the template instantly
  };
  // ribbon FX sliders: same live treatment as the color wheels
  const fxEls = {
    "--ribbon-glow": ["#theme-fx-glow", "#theme-fx-glow-v"],
    "--ribbon-sat": ["#theme-fx-sat", "#theme-fx-sat-v"],
    "--ribbon-alpha": ["#theme-fx-alpha", "#theme-fx-alpha-v"],
  };
  paintDraftFx();
  for (const f of THEME_FX) {
    const s = $(fxEls[f.var][0]);
    if (s) s.oninput = () => {
      if (!themeDraft) return;
      themeDraft.tokens[f.var] = String(s.value);
      const lab = $(fxEls[f.var][1]);
      if (lab) lab.textContent = Math.round(parseFloat(s.value) * 100) + "%";
      previewDraft();
    };
  }
  const _origSeedChange = seed.onchange;
  seed.onchange = async () => { await _origSeedChange(); paintDraftFx(); };
  $("#theme-builder-delete").hidden = !existing;
  const wrap = $("#theme-builder-wrap");
  const title = $("#theme-builder-title");
  if (title) title.textContent = existing ? `Edit theme: ${existing.name}` : "Build a custom theme";
  themeBuilderShow(true);
}
function themeBuilderShow(show) {
  // inline collapsible panel (NOT a modal) so the live preview stays visible
  const wrap = $("#theme-builder-wrap");
  if (!wrap) return;
  wrap.open = !!show;
  // While a draft is open, the external picker is locked: changing the
  // active theme would fight the live preview. Save/cancel unlocks it.
  for (const sel of ["#theme-grid", "#theme-mode-seg", "#theme-genre",
                    "#set-theme-random"]) {
    const el = $(sel);
    if (el) el.classList.toggle("theme-locked", !!show);
  }
  if (show) wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function saveThemeBuilder() {
  if (!themeDraft) return;
  const name = ($("#theme-builder-name").value || "").trim() || "Custom";
  try {
    const saved = await api("POST", "/api/themes/custom",
      { id: themeDraft.id || "", name, tokens: themeDraft.tokens });
    customThemes[saved.id] = { name: saved.name, tokens: saved.tokens };
    themeDraft = null;
    themeBuilderShow(false);
    localStorage.setItem("ui-theme-family", "custom:" + saved.id);
    applyTheme("custom:" + saved.id);
  } catch (e) {
    toast("Could not save theme: " + (e.message || e), "bad");
  }
}

async function deleteThemeBuilder(e) {
  if (!themeDraft || !themeDraft.id) return;
  // two-click arm instead of native confirm() (browsers block/suppress it —
  // the delete button would die silently with zero feedback)
  const btn = e && e.currentTarget;
  const label = btn ? btn.textContent : "Delete";
  if (btn && !armed(btn, label)) return;
  try {
    await api("DELETE", "/api/themes/custom/" + encodeURIComponent(themeDraft.id));
  } catch (e2) {
    toast("Could not delete theme: " + (e2.message || e2), "bad");
    if (btn) { btn.disabled = false; btn.textContent = label; }
    return;
  }
  if (btn) { btn.disabled = false; btn.textContent = label; }
  const wasActive = currentTheme() === "custom:" + themeDraft.id;
  delete customThemes[themeDraft.id];
  themeDraft = null;
  themeBuilderShow(false);
  if (wasActive) { localStorage.setItem("ui-theme-family", "nord"); applyTheme("nord"); }
  else renderThemeGrid();
}

function cancelThemeBuilder() {
  // revert the live preview to whatever is actually saved/selected
  themeDraft = null;
  themeBuilderShow(false);
  clearInlineTheme();
  applyTheme(currentTheme());
}

function themeSwatchDots(tokens) {
  const dots = [tokens["--bg"], tokens["--accent"], tokens["--ribbon"]];
  return `<span class="theme-dots">${dots.map(c =>
    `<span style="background:${c}"></span>`).join("")}</span>`;
}

function renderThemeGrid() {
  const grid = $("#theme-grid");
  if (!grid) return;
  const fam = currentTheme();
  const genre = currentThemeGenre();
  grid.innerHTML = "";
  for (const t of THEMES) {
    if ((t.genre || THEME_GENRE_DEFAULT) !== genre) continue;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "theme-swatch" + (t.id === fam ? " active" : "");
    el.innerHTML = `<span class="theme-dots">${t.swatch.map(c =>
      `<span style="background:${c}"></span>`).join("")}</span>
      <span class="theme-name">${escHtml(t.name)}</span>`;
    el.onclick = () => {
      if (themeDraft) return;
      localStorage.setItem("ui-theme-family", t.id);
      applyTheme(t.id);
      saveThemeToBackend(t.id, currentMode());
    };
    grid.appendChild(el);
  }
  // custom themes (persisted in config/custom_themes.json)
  for (const [id, c] of Object.entries(customThemes)) {
    const key = "custom:" + id;
    const el = document.createElement("div");
    el.className = "theme-swatch theme-custom" + (key === fam ? " active" : "");
    el.innerHTML = `${themeSwatchDots(c.tokens)}
      <span class="theme-name">${escHtml(c.name)}</span>
      <span class="theme-mini-btns">
        <button type="button" class="theme-mini-btn" data-act="edit" title="Edit"><i class="fa-solid fa-pen"></i></button>
        <button type="button" class="theme-mini-btn" data-act="apply" title="Apply"><i class="fa-solid fa-check"></i></button>
      </span>`;
    el.querySelector('[data-act="apply"]').onclick = (e) => {
      e.stopPropagation();
      if (themeDraft) return;
      localStorage.setItem("ui-theme-family", key);
      applyTheme(key);
    };
    // clicking anywhere on the card (not just ✓) applies the theme
    el.style.cursor = "pointer";
    el.onclick = () => {
      if (themeDraft) return;
      localStorage.setItem("ui-theme-family", key);
      applyTheme(key);
    };
    el.querySelector('[data-act="edit"]').onclick = (e) => {
      e.stopPropagation();
      if (themeDraft) return;
      openThemeBuilder(id);
    };
    grid.appendChild(el);
  }
  // "+" tile: build your own
  const add = document.createElement("button");
  add.type = "button";
  add.className = "theme-swatch theme-add";
  add.title = "Build a custom theme";
  add.innerHTML = `<span class="theme-add-plus"><i class="fa-solid fa-plus"></i></span>
    <span class="theme-name">Custom…</span>`;
  add.onclick = () => { if (!themeDraft) openThemeBuilder(null); };
  grid.appendChild(add);
}

// boot theme: localStorage for instant paint, then backend overrides
// if it differs (theme was saved from another browser). Never POST during
// boot: RIBBON_MODES is declared below and the backend may not be ready.
applyTheme(currentTheme(), currentMode(), false);
paintRandomChip();
loadCustomThemes();
api("GET", "/api/settings").then(applyServerUiSettings).catch(() => {});
on("#theme-builder-cancel", "click", cancelThemeBuilder);
on("#theme-builder-save", "click", saveThemeBuilder);
on("#theme-builder-delete", "click", deleteThemeBuilder);
// The <summary> is another entry point to the builder. Treat it exactly
// like the "+" tile: opening it creates a draft and locks theme selection.
$("#theme-builder-wrap > summary")?.addEventListener("click", (e) => {
  const wrap = $("#theme-builder-wrap");
  if (wrap?.open) return;          // native close; toggle handler cancels draft
  e.preventDefault();
  if (!themeDraft) openThemeBuilder(null);
});
$("#theme-builder-wrap")?.addEventListener("toggle", (e) => {
  if (!e.currentTarget.open && themeDraft) cancelThemeBuilder();
});
// (light-mode checkbox was replaced by the segmented #theme-mode-seg control)


let _usageData = null;
let _usagePromise = null;
let _usageModalAll = false;

function _usageUsd(n, digits) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return "$" + Number(n).toFixed(digits == null ? 2 : digits);
}

function _usagePill(label, value, cls, title) {
  return `<div class="usage-pill ${cls || ""}"${title ? ` title="${escHtml(title)}"` : ""}>` +
    `<span class="usage-label">${escHtml(label)}</span>` +
    `<span class="usage-value">${escHtml(value)}</span></div>`;
}

function _usageProviderPills(data, detail) {
  const out = [];
  const providers = data?.providers || [];
  for (const p of providers) {
    if (p.id === "ollama" && p.status === "ok") {
      const b = p.balance || {};
      const avail = (Number(b.included_usd) || 0) + (Number(b.purchased_usd) || 0);
      const note = [
        b.included_usd != null ? `included ${_usageUsd(b.included_usd)} / ${_usageUsd(b.allowance_usd)}` : "",
        b.purchased_usd != null ? `purchased ${_usageUsd(b.purchased_usd)}` : "",
        p.usage_24h?.requests != null ? `24h ${p.usage_24h.requests} req · ${_usageUsd(p.usage_24h.usd, 4)}` : "",
      ].filter(Boolean).join(" · ");
      out.push({label: "Ollama", value: _usageUsd(avail), cls: avail <= 0 ? "usage-bad" : "", title: note});
    } else if (p.id === "openrouter" && p.status === "ok") {
      const left = p.limit_remaining;
      const value = left != null ? `${_usageUsd(left)} left` : `${_usageUsd(p.usage)} used`;
      const note = [
        p.limit != null ? `key limit ${_usageUsd(p.limit)}` : "no key cap",
        p.usage != null ? `used ${_usageUsd(p.usage)}` : "",
      ].filter(Boolean).join(" · ");
      out.push({label: "OpenRouter", value, cls: left != null && left <= 0 ? "usage-bad" : "", title: note});
    } else if (p.id === "deepseek" && p.status === "ok") {
      const b = (p.balances || [])[0];
      if (b) {
        out.push({label: "DeepSeek", value: `${b.total == null ? "—" : b.total} ${b.currency || ""}`.trim(),
                  cls: b.total != null && b.total <= 0 ? "usage-bad" : "",
                  title: `granted ${b.granted ?? "—"} · topped up ${b.topped_up ?? "—"}`});
      }
    }
  }
  if (detail) {
    const bad = providers.filter(p => p.status !== "ok");
    if (bad.length) out.push({label: "Other providers", value: `${bad.length} not exposed`, cls: "usage-warn",
                              title: bad.map(p => p.name).join(", ")});
  }
  return out;
}

function _asstSelectedHarness() {
  const val = String($("#asst-chat")?.value || "");
  const m = val.match(/^harness:([^:]+)(?::(.+))?$/);
  if (m) return {id: m[1], model: m[2] || ""};
  if (typeof _asstHarnessBackend !== "undefined" &&
      _asstHarnessBackend && _asstHarnessBackend !== "farm") {
    return {id: _asstHarnessBackend, model: String(_asstHarnessModel || "")};
  }
  return null;
}

function _usageSelectedModel() {
  const h = _asstSelectedHarness();
  if (h) return {harness: h.id, model: h.model};
  const model = String($("#asst-chat")?.value || (_asst.cfg || {}).chat_model || "");
  return {harness: "", model};
}

function _usageProviderText(p) {
  const name = p.name || p.id || "Provider";
  if (p.status === "not_configured") return `${name}: not configured`;
  if (p.status === "error") return `${name}: usage unavailable (${p.message || p.reason || "error"})`;
  if (p.id === "ollama") {
    const b = p.balance || {}, u = p.usage_24h || {};
    const avail = (Number(b.included_usd) || 0) + (Number(b.purchased_usd) || 0);
    return `Ollama: ${_usageUsd(avail)} available · 24h ${_usageUsd(u.usd, 4)}`;
  }
  if (p.id === "openrouter") {
    if (p.limit_remaining != null) {
      return `OpenRouter: ${_usageUsd(p.limit_remaining)} left · ${_usageUsd(p.usage)} used`;
    }
    return `OpenRouter: ${_usageUsd(p.usage)} used · account balance needs a management key`;
  }
  if (p.id === "deepseek") {
    const b = (p.balances || [])[0];
    return b ? `DeepSeek: ${b.total ?? "—"} ${b.currency || ""} total`.trim()
             : "DeepSeek: balance not returned";
  }
  return `${name}: ${p.message || "usage not exposed"}`;
}

function _usageHarnessLabel(id) {
  const d = (_asstHarnessBackends || []).find(x => x && x.id === id);
  if (d && d.label) return d.label;
  return String(id || "Harness").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function _usageRateLabel(type) {
  const t = String(type || "");
  if (t === "five_hour") return "5h";
  if (t === "seven_day") return "week";
  if (t === "seven_day_opus") return "week Opus";
  if (t === "seven_day_sonnet") return "week Sonnet";
  if (t === "overage" || t === "seven_day_overage_included") return "extra";
  return t.replace(/_/g, " ") || "rate";
}

function _usageEpoch(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n < 1e12 ? n * 1000 : n);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
}

function _usageHarnessBits(hu) {
  const bits = [];
  const tokens = hu.quota && hu.quota.token_count
    ? Number(hu.quota.token_count.totalTokens) : 0;
  if (tokens > 0) bits.push(_asstFmtTokens(tokens) + " tokens");
  const used = Number(hu.used), size = Number(hu.size);
  if (used >= 0 && size > 0) bits.push(Math.round(used / size * 100) + "% ctx");
  const r = hu.rate_limits || {};
  const pct = (w) => (w && w.utilization != null) ? Number(w.utilization) : null;
  const five = pct(r.five_hour);
  const week = pct(r.seven_day);
  if (five != null) bits.push(`5h ${five}%`);
  if (week != null) bits.push(`week ${week}%`);
  const extra = r.extra_usage ? pct(r.extra_usage) : null;
  if (extra != null) bits.push(`extra ${extra}%`);
  const one = hu.rate_limit;
  if (one && one.utilization != null) {
    const name = _usageRateLabel(one.rateLimitType);
    bits.push(`${name} ${Number(one.utilization)}%`);
  }
  return bits;
}

function _usageSelectedText() {
  const sel = _usageSelectedModel();
  if (sel.harness) {
    const label = _usageHarnessLabel(sel.harness);
    const hu = _asstHarnessUsage[sel.harness];
    if (!hu) return `${label}: usage appears after the first turn`;
    const bits = _usageHarnessBits(hu);
    return bits.length ? `${label}: ${bits.join(" · ")}`
                       : `${label}: usage reported`;
  }
  const model = sel.model;
  if (String(model).startsWith("harness:")) {
    return "Cloud harness: usage appears after the first turn";
  }
  const d = _usageData;
  if (!d) return "Usage loading…";
  if (d.error) return "Usage unavailable";
  let pid = "";
  if (String(model).startsWith("ollama:")) pid = "ollama";
  else if (String(model).startsWith("prov:")) pid = String(model).split(":")[1] || "";
  if (pid) {
    const p = (d.providers || []).find(x => x.id === pid);
    if (p) return _usageProviderText(p);
    return `${pid}: usage not exposed`;
  }
  const w = d.farm?.windows?.day;
  if (!w) return "Usage unavailable";
  return w.limit > 0
    ? `Farm key: ${Math.max(0, w.remaining)} of ${w.limit} requests left today`
    : `Farm key: ${w.used} requests today`;
}

function _usageRenderSelected() {
  const text = _usageSelectedText();
  const el = $("#asst-input-usage");
  if (!el) return;
  const span = el.querySelector("span");
  if (span) span.textContent = text;
  el.title = text;
}

function _usageRender() {
  const data = _usageData;
  const strips = [$("#endpoints-usage-strip")];
  const updated = $("#endpoints-usage-updated");
  const ts = data?.generated_at ? new Date(data.generated_at * 1000).toLocaleTimeString() : "";
  if (updated) updated.textContent = ts ? `Updated ${ts}` : "";
  const stamp = $("#usage-modal-ts");
  if (stamp) stamp.textContent = ts ? `Updated ${ts}` : "";
  if (!data) {
    strips.forEach(el => { if (el) { el.innerHTML = '<span class="hint">Loading usage…</span>'; el.hidden = false; } });
    _usageRenderSelected();
    return;
  }
  if (data.error) {
    strips.forEach(el => { if (el) { el.innerHTML = `<span class="status-bad">${escHtml(data.error)}</span>`; el.hidden = false; } });
    _usageRenderSelected();
    return;
  }
  const pills = [];
  const w = data.farm?.windows?.day;
  if (w) {
    const value = w.limit > 0 ? `${Math.max(0, w.remaining)} / ${w.limit}` : `${w.used} used`;
    const cls = w.limit > 0 && w.remaining <= 0 ? "usage-bad" : (w.limit > 0 && w.remaining <= w.limit * 0.1 ? "usage-warn" : "");
    pills.push({label: "Farm today", value, cls, title: `${w.used} of ${w.limit || "unlimited"} requests · resets in ${_fmtReset(w.reset_in)}`});
  }
  const a = data.assistant;
  if (a) {
    const value = a.limit > 0 ? `${_asstFmtTokens(a.used)} / ${_asstFmtTokens(a.limit)} tokens` : `${_asstFmtTokens(a.used)} tokens`;
    const cls = a.limit > 0 && a.remaining <= 0 ? "usage-bad" : (a.limit > 0 && a.remaining <= a.limit * 0.1 ? "usage-warn" : "");
    pills.push({label: "Harness today", value, cls, title: `${a.calls} calls · ${a.remaining == null ? "unlimited" : _asstFmtTokens(a.remaining) + " left"}`});
  }
  pills.push(..._usageProviderPills(data, true));
  const html = pills.map(p => _usagePill(p.label, p.value, p.cls, p.title)).join("");
  strips.forEach(el => { if (el) { el.innerHTML = html || '<span class="hint">No usage sources configured.</span>'; el.hidden = false; } });
  _usageRenderDetail(data);
  const pmodal = $("#asst-provider-modal");
  if (pmodal && !pmodal.classList.contains("hidden") &&
      $("#asst-ollama-admin")?.hidden) {
    _asstRenderProviderUsage($("#asst-provider-id")?.value || "");
  }
  _usageRenderSelected();
}

function _usageDetailRow(title, rows, note) {
  const body = rows.map(([k, v]) => `<div class="usage-kv"><span>${escHtml(k)}</span><b>${escHtml(v)}</b></div>`).join("");
  return `<div class="usage-modal-row"><h4>${escHtml(title)}</h4>${body}${note ? `<div class="usage-modal-note">${escHtml(note)}</div>` : ""}</div>`;
}

function _usageWhen(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

function _usageProviderDetailRow(p) {
  if (p.id === "ollama" && p.status === "ok") {
    const b = p.balance || {}, u = p.usage_24h || {};
    return _usageDetailRow("Ollama Cloud", [
      ["Included", `${_usageUsd(b.included_usd)} / ${_usageUsd(b.allowance_usd)}`],
      ["Purchased", _usageUsd(b.purchased_usd)],
      ["24h spend", `${_usageUsd(u.usd, 4)} · ${u.requests ?? "—"} req`],
      ["24h tokens", `${_asstFmtTokens(u.input_tokens || 0)} in / ${_asstFmtTokens(u.output_tokens || 0)} out`],
    ], b.period_until ? `Included period ends ${b.period_until}` : "");
  }
  if (p.id === "openrouter" && p.status === "ok") {
    return _usageDetailRow("OpenRouter", [
      ["Key limit", p.limit == null ? "none" : _usageUsd(p.limit)],
      ["Remaining", p.limit_remaining == null ? "not exposed" : _usageUsd(p.limit_remaining)],
      ["Usage", p.usage == null ? "—" : _usageUsd(p.usage)],
    ], p.limit_remaining == null ? "Account balance needs an OpenRouter management key." : "");
  }
  if (p.id === "deepseek" && p.status === "ok") {
    const balances = p.balances || [];
    const kv = balances.length ? balances.map(b => [
      `Balance ${b.currency || ""}`.trim(),
      `${b.total ?? "—"} total · ${b.granted ?? "—"} granted · ${b.topped_up ?? "—"} topped up`,
    ]) : [["Balance", "not returned"]];
    return _usageDetailRow("DeepSeek", kv, p.is_available ? "Available" : "Balance may be insufficient");
  }
  return _usageDetailRow(p.name || p.id || "Provider", [
    ["Status", p.status || "unknown"],
    ["Reason", p.reason || "—"],
  ], p.message || "");
}

function _usageHarnessDetail(sel) {
  const label = _usageHarnessLabel(sel.harness);
  const hu = _asstHarnessUsage[sel.harness];
  if (!hu) {
    return `<div class="usage-modal-row"><h4>${escHtml(label)}</h4>` +
      `<div class="usage-modal-note">No ACP usage yet. It appears after the first turn.</div></div>`;
  }
  const rows = [];
  const q = hu.quota || {};
  const tc = q.token_count || {};
  const kv = [];
  if (tc.totalTokens != null) kv.push(["Tokens this turn", _asstFmtTokens(tc.totalTokens)]);
  if (tc.inputTokens != null) kv.push(["Input", _asstFmtTokens(tc.inputTokens)]);
  if (tc.cachedInputTokens != null) kv.push(["Cached input", _asstFmtTokens(tc.cachedInputTokens)]);
  if (tc.outputTokens != null) kv.push(["Output", _asstFmtTokens(tc.outputTokens)]);
  const used = Number(hu.used), size = Number(hu.size);
  if (used >= 0 && size > 0) {
    kv.push(["Context", `${_asstFmtTokens(used)} / ${_asstFmtTokens(size)} (${Math.round(used / size * 100)}%)`]);
  }
  if (hu.model) kv.push(["Model", hu.model]);
  if (kv.length) rows.push(_usageDetailRow(label, kv, "Measured by the ACP agent"));
  const r = hu.rate_limits || {};
  const limits = [];
  const addLimit = (name, w) => {
    if (!w || w.utilization == null) return;
    const reset = w.resets_at ? ` · resets ${_usageWhen(w.resets_at)}` : "";
    limits.push([name, `${Number(w.utilization)}% used${reset}`]);
  };
  addLimit("5-hour", r.five_hour);
  addLimit("Weekly · all models", r.seven_day);
  for (const w of (r.model_scoped || [])) addLimit(`Weekly · ${w.display_name || "model"}`, w);
  if (!(r.model_scoped || []).length) {
    addLimit("Weekly · Opus", r.seven_day_opus);
    addLimit("Weekly · Sonnet", r.seven_day_sonnet);
  }
  addLimit("Weekly · OAuth apps", r.seven_day_oauth_apps);
  addLimit("Extra usage", r.extra_usage);
  const one = hu.rate_limit;
  if (one && one.utilization != null) {
    const reset = _usageEpoch(one.resetsAt);
    limits.push([_usageRateLabel(one.rateLimitType),
      `${Number(one.utilization)}% used${reset ? " · resets " + reset : ""}`]);
  }
  if (limits.length) {
    rows.push(_usageDetailRow("Rate limits", limits,
      "Reported by the ACP adapter when available"));
  }
  const models = (q.model_usage || []).filter(x => x && x.model).map(x => [
    x.model, _asstFmtTokens((x.token_count || {}).totalTokens || 0) + " tokens",
  ]);
  if (models.length) rows.push(_usageDetailRow("Models this turn", models));
  if (!rows.length) {
    rows.push(_usageDetailRow(label, [["Status", "usage reported"]],
      "The agent did not include token or limit details in this update."));
  }
  return `<div class="usage-modal-grid">${rows.join("")}</div>`;
}

function _usageRenderDetail(data) {
  const body = $("#usage-modal-body");
  if (!body) return;
  const title = $("#usage-modal-title");
  const sel = _usageSelectedModel();
  const all = _usageModalAll;
  if (!all && sel.harness) {
    if (title) title.innerHTML = '<i class="fa-solid fa-gauge-high"></i> ' +
      escHtml(_usageHarnessLabel(sel.harness)) + " usage";
    body.innerHTML = _usageHarnessDetail(sel);
    return;
  }
  if (!all && String(sel.model).startsWith("prov:")) {
    const pid = String(sel.model).split(":")[1] || "";
    const p = ((data && data.providers) || []).find(x => x.id === pid);
    if (title) title.innerHTML = '<i class="fa-solid fa-gauge-high"></i> ' +
      escHtml(p ? (p.name || pid) : pid) + " usage";
    body.innerHTML = p
      ? `<div class="usage-modal-grid">${_usageProviderDetailRow(p)}</div>`
      : `<p class="hint">No usage data for ${escHtml(pid || "this provider")} yet.</p>`;
    return;
  }
  if (!data) { body.innerHTML = '<span class="hint">Loading…</span>'; return; }
  if (data.error) { body.innerHTML = `<p class="status-bad">${escHtml(data.error)}</p>`; return; }
  if (title) title.innerHTML = '<i class="fa-solid fa-gauge-high"></i> ' +
    (all ? "All usage" : "Usage");
  const rows = [];
  const farm = data.farm || {};
  if (farm.windows) {
    const kv = [];
    for (const period of ["day", "week", "month"]) {
      const w = farm.windows[period];
      if (!w) continue;
      const left = w.limit > 0 ? `${Math.max(0, w.remaining)} left` : "unlimited";
      kv.push([period, `${w.used}${w.limit > 0 ? " / " + w.limit : ""} · ${left} · ${_fmtReset(w.reset_in)}`]);
    }
    rows.push(_usageDetailRow("Farm requests", kv, `Identity: ${farm.identity || data.key_name || "—"}`));
  }
  const a = data.assistant || {};
  rows.push(_usageDetailRow("Harness tokens today", [
    ["Used", _asstFmtTokens(a.used || 0)],
    ["Limit", a.limit > 0 ? _asstFmtTokens(a.limit) : "unlimited"],
    ["Remaining", a.limit > 0 ? _asstFmtTokens(a.remaining || 0) : "unlimited"],
    ["Calls", String(a.calls || 0)],
  ]));
  if (all) {
    for (const p of data.providers || []) rows.push(_usageProviderDetailRow(p));
  }
  body.innerHTML = `<div class="usage-modal-grid">${rows.join("")}</div>`;
}

function _usageOpen(all) {
  _usageModalAll = !!all;
  _usageRenderDetail(_usageData);
  const m = $("#usage-modal");
  if (!m) return;
  m.classList.remove("hidden");
  m.setAttribute("aria-hidden", "false");
}

async function loadUsageSummary(force) {
  if (_usagePromise && !force) return _usagePromise;
  _usagePromise = (async () => {
    try {
      _usageData = await api("GET", "/api/assistant/usage/summary" + (force ? "?refresh=1" : ""));
    } catch (e) {
      _usageData = {error: (e && e.message) || String(e)};
    } finally {
      _usagePromise = null;
      _usageRender();
    }
  })();
  return _usagePromise;
}

on("#asst-input-usage", "click", () => _usageOpen(false));
on("#asst-input-usage", "keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); _usageOpen(false); }
});
on("#asst-chat", "change", _usageRenderSelected);
on("#usage-modal-close", "click", () => {
  const m = $("#usage-modal"); if (m) { m.classList.add("hidden"); m.setAttribute("aria-hidden", "true"); }
});
on("#usage-modal-backdrop", "click", () => {
  const m = $("#usage-modal"); if (m) { m.classList.add("hidden"); m.setAttribute("aria-hidden", "true"); }
});
on("#usage-modal-refresh", "click", async () => { await loadUsageSummary(true); _usageOpen(_usageModalAll); });


function _hfHint(set) {
  const hint = $("#set-hf-token-hint");
  if (hint) hint.textContent = set
    ? "Token saved — gated models will use it. Paste a new one to replace."
    : "Not set — gated downloads will fail.";
}

async function loadSettings() {
  try {
    const s = await api("GET", "/api/settings");
    const skDir = $("#set-skills-dir");
    if (skDir) skDir.value = s.skills_dir || "";
    const plainHttp = $("#set-addons-plain-http");
    if (plainHttp) plainHttp.checked = s.addons_plain_http !== false;
    const skEff = $("#set-skills-dir-effective");
    if (skEff) skEff.textContent = "Effective: " + (s.skills_dir_effective || "");
    const tok = $("#set-hf-token");
    if (tok) tok.value = ""; // never fill the real token — placeholder shows state
    _hfHint(s.hf_token_set);
    const okey = $("#set-ollama-key");
    if (okey) okey.value = "";
    const ohint = $("#set-ollama-hint");
    if (ohint) {
      const n = Array.isArray(s.ollama_models) ? s.ollama_models.length : 0;
      ohint.textContent = s.ollama_api_key_set
        ? `Key saved${n ? ` — ${n} cloud model(s) loaded` : " — load models to refresh"}.`
        : "Not configured — the Harness stays on local models.";
    }
    if (s.ollama_api_key_set) loadOllamaStatus();
    else {
      const ou = $("#set-ollama-usage");
      if (ou) ou.textContent = "";
    }
    appSettings = s;
    applyServerUiSettings(s);
  } catch (err) { /* defaults fine */ }
}

on("#set-save", "click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true; btn.textContent = "saving…";
  const box = $("#set-status");
  try {
    const payload = {
      skills_dir: ($("#set-skills-dir")?.value || "").trim(),
      addons_plain_http: !!$("#set-addons-plain-http")?.checked,
      theme_family: currentTheme(),
      theme_mode: currentMode(),
      ribbon_mode: currentRibbonMode(),
      ribbon_random: themeRandomOn(),
    };
    // only send the token when the user typed one — empty keeps the saved one
    const tok = $("#set-hf-token")?.value.trim();
    if (tok) payload.hf_token = tok;
    const saved = await api("POST", "/api/settings", payload);
    appSettings = saved;
    const skEff = $("#set-skills-dir-effective");
    if (skEff) skEff.textContent = "Effective: " + (saved.skills_dir_effective || "");
    _hfHint(saved.hf_token_set);
    const tokInput = $("#set-hf-token");
    if (tokInput) tokInput.value = "";
    box.innerHTML = `<p class="status-ok">Saved${tok ? " (HF token updated)." : "."}</p>`;
    toast("Settings saved", "ok");
  } catch (err) {
    box.innerHTML = `<p class="status-bad">${escHtml(err.message)}</p>`;
    toast(err.message, "bad");
  }
  btn.disabled = false; btn.textContent = "Save";
});

on("#set-hf-token-toggle", "click", () => {
  const inp = $("#set-hf-token");
  if (!inp) return;
  inp.type = inp.type === "password" ? "text" : "password";
});

on("#set-hf-token-clear", "click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const saved = await api("POST", "/api/settings", { clear_hf_token: true });
    const inp = $("#set-hf-token");
    if (inp) inp.value = "";
    _hfHint(false);
    toast(saved.hf_token_set ? "HF token cleared" : "No token was saved", saved.hf_token_set ? "warn" : "ok");
  } catch (err) { toast(err.message, "bad"); }
  btn.disabled = false;
});

async function loadOllamaStatus() {
  const el = $("#set-ollama-usage");
  if (!el) return;
  try {
    const s = await api("GET", "/api/assistant/cloud/status");
    if (!s.configured) { el.textContent = ""; return; }
    if (s.error) { el.textContent = "Ollama Cloud: " + s.error; return; }
    const b = s.balance || {}, u = s.usage_24h || {};
    const usd = (n) => "$" + Number(n || 0).toFixed(2);
    const bits = [];
    if (b.included_usd != null) {
      bits.push("Included " + usd(b.included_usd) +
        (b.allowance_usd != null ? " / " + usd(b.allowance_usd) : ""));
    }
    if (b.session_percent != null) bits.push(`Session ${b.session_percent}%`);
    if (b.weekly_percent != null) bits.push(`Weekly ${b.weekly_percent}%`);
    if (b.purchased_usd != null) bits.push("Purchased " + usd(b.purchased_usd));
    if (u.requests != null) {
      bits.push(`24h: ${u.requests} req · $` +
        Number(u.usd || 0).toFixed(4));
    }
    if (u.input_tokens != null || u.output_tokens != null) {
      bits.push(_asstFmtTokens((u.input_tokens || 0) +
        (u.output_tokens || 0)) + " tokens");
    }
    const ctxs = (_asst.cfg || {}).cloud_contexts || {};
    const ctxBits = Object.entries(ctxs).slice(0, 4).map(([name, n]) =>
      name + " " + _asstFmtTokens(Number(n) || 0));
    if (ctxBits.length) bits.push("ctx: " + ctxBits.join(", "));
    el.textContent = bits.join(" · ");
  } catch (e) {
    el.textContent = "";
  }
}


/* ---------------- collapsible close animation ----------------
   Native <details> un-opens instantly; intercept the toggle, play the
   close animation, then actually close. Applies to every details element
   on the page (theme builder, defaults, model advanced, accordions). */
document.addEventListener("click", (e) => {
  const sum = e.target.closest("details > summary");
  if (!sum) return;
  const d = sum.parentElement;
  if (!d || !d.open) return;          // opening animates via CSS keyframes
  e.preventDefault();
  d.classList.add("details-closing");
  setTimeout(() => {
    d.classList.remove("details-closing");
    d.open = false;
  }, 170);
}, true);

/* ---------------- init ---------------- */
// Heavy, feature-specific vendor bundles load after first paint. The dashboard
// and login do not need either one.
setTimeout(() => loadVendor("highlight").catch(() => {}), 900);
setTimeout(() => loadVendor("xterm").catch(() => {}), 1800);
setTimeout(() => loadVendor("ace").catch(() => {}), 2600);  // global persistent load-failure notices (top right)
// Random applies to the background style, not the color theme. Pick a new
// one on every page load when enabled (None is intentionally excluded).
if (themeRandomOn()) {
  const pool = RIBBON_MODES.filter(m => m.id !== "none");
  const pick = pool[Math.floor(Math.random() * pool.length)];
  localStorage.setItem("ui-ribbons-mode", pick.id);
  localStorage.setItem("ui-ribbons", "1");
}
applyRibbons();   // global ribbon backdrop behind every page (toggleable)
on("#set-ribbons-mode", "change", () => {
  const sel = $("#set-ribbons-mode");
  const mode = RIBBON_MODES.some(m => m.id === sel.value) ? sel.value : "ribbons";
  localStorage.setItem("ui-ribbons-mode", mode);
  // keep the legacy key in sync for older builds/tabs
  localStorage.setItem("ui-ribbons", mode === "none" ? "0" : "1");
  applyRibbons();
  saveThemeToBackend(currentTheme(), currentMode());
});
document.querySelectorAll("#theme-mode-seg button").forEach(b => {
  b.addEventListener("click", () => {
    if (themeDraft) return;
    applyTheme(currentTheme(), b.dataset.mode);
  });
});
const themeRandomBtn = $("#set-theme-random");
if (themeRandomBtn) {
  themeRandomBtn.addEventListener("click", () => {
    if (themeDraft) return;
    const on = !themeRandomOn();
    localStorage.setItem("ui-theme-random", on ? "1" : "0");
    paintRandomChip();
    if (on) {
      const pool = RIBBON_MODES.filter(m => m.id !== "none");
      const pick = pool[Math.floor(Math.random() * pool.length)];
      localStorage.setItem("ui-ribbons-mode", pick.id);
      localStorage.setItem("ui-ribbons", "1");
      applyRibbons();
    }
    saveThemeToBackend(currentTheme(), currentMode());
  });
}
const themeGenreSel = $("#theme-genre");
if (themeGenreSel) {
  themeGenreSel.value = currentThemeGenre();
  themeGenreSel.addEventListener("change", () => {
    if (themeDraft) return;
    localStorage.setItem("theme-genre", themeGenreSel.value);
    renderThemeGrid();
  });
}
/* ===================== Farm Addons · MCP ===================== */
let _addonsAce = null;
let _addonsEditingId = null;
let _addonsServers = [];
let _skillsScopedUrl = null;
let _addonsRegResults = [];      // full fetched catalog (accumulated)
let _addonsRegFiltered = [];     // after search + filters
let _addonsRegPage = 1;
let _addonsRegPageSize = 20;
let _addonsRegBusy = false;
let _addonsRegLoaded = false;
let _addonsRegServerSearches = new Set();
let _addonsRegPopularityLoaded = false;
let _addonsRegPopularityBusy = false;

function addonsAceInit() {
  if (_addonsAce) return _addonsAce;
  if (typeof ace === "undefined") return null;
  try { ace.config.set("basePath", "/static/vendor/ace"); } catch (_) {}
  const ed = ace.edit("addons-code");
  ed.setTheme("ace/theme/monokai");
  ed.session.setMode("ace/mode/json");
  ed.setOptions({ fontSize: "13px", showPrintMargin: false, wrap: true,
                  tabSize: 2, useSoftTabs: true });
  _addonsAce = ed;
  return ed;
}

function renderAddonsRuntimes(rt) {
  const host = $("#addons-runtimes");
  if (!host) return;
  const parts = [];
  for (const k of ["npx", "uvx", "pipx", "docker"]) {
    const v = rt[k] || {};
    const hint = (v.hint && v.hint.command) ? ` title="${escHtml(v.hint.command)}"` : "";
    parts.push(`<span class="serving-ind ${v.present ? "" : "status-warn"}" style="margin-right:8px"${hint}>${k}: ${v.present ? "ready" : "missing"}${v.version ? " · " + escHtml(String(v.version).slice(0, 24)) : ""}</span>`);
  }
  host.innerHTML = "Runtimes — " + parts.join("");
}

function renderAddonsUpdates(pending) {
  const host = $("#addons-updates");
  if (!host) return;
  if (!pending || !pending.length) { host.textContent = "Updates: up to date."; return; }
  host.innerHTML = "Updates available: " + pending.map(u =>
    `<span class="serving-ind">${escHtml(u.namespace || u.id)} ${escHtml(u.from_version || "?")} → ${escHtml(u.to_version || "?")}</span>`).join(" ");
}

function renderAddonsServers(servers, status) {
  const host = $("#addons-servers");
  if (!host) return;
  const byId = {};
  for (const st of (status || [])) byId[st.id] = st;
  if (!servers.length) {
    host.innerHTML = '<span class="hint">No servers yet — install one from the registry or add a custom server.</span>';
    return;
  }
  host.innerHTML = servers.map(s => {
    const st = byId[s.id] || {};
    const running = st.status === "connected";
    const state = st.status || "stopped";
    const err = st.error || "";
    const deps = Array.isArray(s.dependencies) ? s.dependencies : [];
    const depState = s.dep_state || {};
    const needsSetup = !!s.needs_setup || deps.length > 0;
    const depBits = deps.map(d => {
      const info = depState[d.id] || {};
      return `<span class="serving-ind ${info.url ? "" : "status-warn"}" title="${escHtml(d.image || "")}">${escHtml(d.id)}: ${info.url ? escHtml(info.url) : "not provisioned"}</span>`;
    }).join(" ");
    return `
    <div class="mcp-card">
      <div class="mcp-row">
        <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-plug"></i></div>
        <div style="flex:1;min-width:0">
          <div class="mcp-row" style="gap:8px">
            <b>${escHtml(s.display_name || s.namespace || s.id)}</b>
            <span class="serving-ind ${running ? "" : "status-warn"}">${escHtml(state)}</span>
            <span class="addon-chip">${st.tools || 0} tools</span>
          </div>
          <div class="hint" style="margin-top:2px">${escHtml(s.namespace || "")} · ${escHtml(s.transport || "stdio")}${s.runtime ? " · " + escHtml(s.runtime) : ""}${s.version ? " · v" + escHtml(s.version) : ""}</div>
        </div>
      </div>
      ${depBits ? `<div class="hint" style="margin-top:8px">Services: ${depBits}</div>` : ""}
      ${s.dep_error ? `<div class="status-bad" style="margin-top:6px;font-size:0.85em">${escHtml(s.dep_error)}</div>` : ""}
      ${err ? `<div class="status-bad" style="margin-top:6px;font-size:0.85em">${escHtml(err)}</div>` : ""}
      <div class="mcp-actions">
        ${needsSetup ? `<button class="small" data-addons-act="setup" data-id="${escHtml(s.id)}"><i class="fa-solid fa-toolbox"></i> Set up</button>` : ""}
        <button class="small" data-addons-act="start" data-id="${escHtml(s.id)}" ${running ? "disabled" : ""}><i class="fa-solid fa-play"></i> Start</button>
        <button class="small" data-addons-act="stop" data-id="${escHtml(s.id)}" ${running ? "" : "disabled"}><i class="fa-solid fa-stop"></i> Stop</button>
        <button class="small" data-addons-act="restart" data-id="${escHtml(s.id)}"><i class="fa-solid fa-rotate"></i> Restart</button>
        <button class="small" data-addons-act="edit" data-id="${escHtml(s.id)}"><i class="fa-solid fa-pen"></i> Edit</button>
        <button class="small" data-addons-act="tools" data-id="${escHtml(s.id)}"><i class="fa-solid fa-wrench"></i> Tools</button>
        <button class="small" data-addons-act="logs" data-id="${escHtml(s.id)}"><i class="fa-solid fa-file-lines"></i> Logs</button>
        <button class="small danger" data-addons-act="delete" data-id="${escHtml(s.id)}"><i class="fa-solid fa-trash"></i> Delete</button>
      </div>
    </div>`;
  }).join("");
  host.querySelectorAll("[data-addons-act]").forEach(btn => {
    btn.onclick = () => addonsServerAction(btn.dataset.addonsAct, btn.dataset.id);
  });
}

async function addonsServerAction(action, id) {
  const s = _addonsServers.find(x => String(x.id) === String(id));
  if (action === "edit") return openAddonsEditor(s);
  if (action === "setup") {
    toast("setting up services (Docker)… this can take a minute", "info", 15000);
    try {
      const r = await api("POST", `/api/addons/mcp/servers/${encodeURIComponent(id)}/setup`);
      toast(r.ok ? "services ready" : (r.error || "setup failed"), r.ok ? "ok" : "bad");
      loadAddonsMcp();
    } catch (e) { toast(e.message, "bad"); }
    return;
  }
  if (action === "delete") {
    if (!await uiConfirm(`Delete MCP server '${s ? (s.display_name || s.namespace) : id}'? This stops it and removes its config.`)) return;
    try { await api("DELETE", `/api/addons/mcp/servers/${encodeURIComponent(id)}`); toast("deleted", "ok"); loadAddonsMcp(); }
    catch (e) { toast(e.message, "bad"); }
    return;
  }
  if (action === "logs") {
    try {
      const r = await api("GET", `/api/addons/mcp/servers/${encodeURIComponent(id)}/logs?lines=400`);
      $("#addons-logs-title").innerHTML = `<i class="fa-solid fa-terminal"></i> Logs · ${escHtml(s ? (s.display_name || s.namespace) : id)}`;
      $("#addons-logs-out").textContent = (r.lines || []).join("\n") || "(no output yet)";
      $("#addons-logs-modal").classList.remove("hidden");
    } catch (e) { toast(e.message, "bad"); }
    return;
  }
  if (action === "tools") {
    try {
      const r = await api("GET", `/api/addons/mcp/servers/${encodeURIComponent(id)}/tools`);
      $("#addons-logs-title").innerHTML = `<i class="fa-solid fa-screwdriver-wrench"></i> Tools · ${escHtml(s ? (s.display_name || s.namespace) : id)}`;
      $("#addons-logs-out").textContent = JSON.stringify(r.tools || [], null, 2);
      $("#addons-logs-modal").classList.remove("hidden");
    } catch (e) { toast(e.message, "bad"); }
    return;
  }
  // start / stop / restart
  try {
    await api("POST", `/api/addons/mcp/servers/${encodeURIComponent(id)}/${action}`);
    toast(`${action} ok`, "ok");
    loadAddonsMcp();
  } catch (e) { toast(e.message, "bad"); }
}

/* ---- registry catalog: search + filters + numbered pagination ---- */
function _addonsRegKey(it) { return `${it.name}@${it.version || ""}`; }

const _addonsRegState = { runtime: "", transport: "", status: "", sort: "relevance", launchable: false };

function _addonsRegFilters() {
  return {
    q: ($("#addons-reg-q")?.value || "").trim().toLowerCase(),
    runtime: _addonsRegState.runtime,
    transport: _addonsRegState.transport,
    status: _addonsRegState.status,
    launchable: _addonsRegState.launchable,
  };
}

function setupAddonsFilters() {
  document.querySelectorAll(".addons-filter-chips[data-reg-group]").forEach(group => {
    const key = group.dataset.regGroup;
    const buttons = [...group.querySelectorAll("button[data-reg-value]")];
    buttons.forEach(btn => {
      btn.addEventListener("click", () => {
        _addonsRegState[key] = btn.dataset.regValue || "";
        buttons.forEach(b => b.classList.toggle("active", b === btn));
        applyAddonsRegistryFilters(true);
      });
    });
  });
  const toggle = document.getElementById("addons-reg-chip-launchable");
  if (toggle) {
    toggle.addEventListener("click", () => {
      _addonsRegState.launchable = !_addonsRegState.launchable;
      toggle.classList.toggle("active", _addonsRegState.launchable);
      applyAddonsRegistryFilters(true);
    });
  }
}

function applyAddonsRegistryFilters(resetPage = true) {
  const f = _addonsRegFilters();
  _addonsRegFiltered = _addonsRegResults.filter(it => {
    if (f.q) {
      const hay = `${it.name || ""} ${it.description || ""}`.toLowerCase();
      if (!hay.includes(f.q)) return false;
    }
    if (f.runtime && !(it.runtimes || []).includes(f.runtime)) return false;
    if (f.transport && !(it.transports || []).includes(f.transport)) return false;
    if (f.status && (it.status || "active") !== f.status) return false;
    if (f.launchable && !it.has_launchable) return false;
    return true;
  });

  const sort = _addonsRegState.sort || "relevance";
  const byName = (a, b) => (a.name || "").localeCompare(b.name || "");
  if (sort === "az") {
    _addonsRegFiltered.sort(byName);
  } else if (sort === "new") {
    _addonsRegFiltered.sort((a, b) =>
      (b.published_at || "").localeCompare(a.published_at || "") || byName(a, b));
  } else if (sort === "recent") {
    _addonsRegFiltered.sort((a, b) =>
      (b.updated_at || "").localeCompare(a.updated_at || "") || byName(a, b));
  } else if (sort === "popular") {
    _addonsRegFiltered.sort((a, b) =>
      (b.downloads ?? -1) - (a.downloads ?? -1) || byName(a, b));
    if (!_addonsRegPopularityLoaded && !_addonsRegPopularityBusy) {
      loadAddonsPopularity();
    }
  } else if (f.q) {
    // relevance: exact/leaf name match, then name substring, then description
    const score = (it) => {
      const n = (it.name || "").toLowerCase();
      const d = (it.description || "").toLowerCase();
      const leaf = n.split("/").pop();
      if (n === f.q || leaf === f.q) return 0;
      if (n.includes(f.q)) return 1;
      if (d.includes(f.q)) return 2;
      return 3;
    };
    _addonsRegFiltered.sort((a, b) => score(a) - score(b) || byName(a, b));
  }
  // "relevance" with no query keeps the registry's catalog order.

  if (resetPage) _addonsRegPage = 1;
  renderAddonsRegistryPage();
  // Always consult the live registry for real queries: the prefetched
  // catalog is capped/alphabetical, so matches beyond it (e.g. many
  // io.github.* servers) are only found server-side.
  if (f.q.length >= 3) {
    addonsRegistryServerSearchFallback(f.q);
  }
}

function renderAddonsRegistryPage() {
  const host = $("#addons-reg-results");
  const footer = $("#addons-reg-footer");
  const countEl = $("#addons-reg-count");
  if (!host) return;
  const q = ($("#addons-reg-q")?.value || "").trim();
  const total = _addonsRegFiltered.length;
  const size = _addonsRegPageSize;
  const pages = Math.max(1, Math.ceil(total / size));
  if (_addonsRegPage > pages) _addonsRegPage = pages;
  if (_addonsRegPage < 1) _addonsRegPage = 1;
  const start = (Math.min(_addonsRegPage, pages) - 1) * size;
  const slice = _addonsRegFiltered.slice(start, start + size);

  host.innerHTML = slice.map(it => {
    const key = _addonsRegKey(it);
    const opts = (it.options || []).map(o => {
      if (o.supported === false) {
        return `<span class="hint" title="${escHtml(o.reason || "unsupported")}">unsupported (${escHtml(o.runtime)})</span>`;
      }
      const miss = o.runtime_present === false
        ? ` <span class="hint" title="${escHtml(o.reason || "")}">needs ${escHtml(o.runtime)}</span>` : "";
      return `<button class="small" data-reg-add="${escHtml(key)}" data-reg-rt="${escHtml(o.runtime)}">Add (${escHtml(o.runtime)})</button>${miss}`;
    }).join(" ");
    const tags = [];
    for (const rt of (it.runtimes || [])) tags.push(rt);
    for (const tr of (it.transports || [])) if (!tags.includes(tr)) tags.push(tr);
    const tagStr = tags.map(t => `<span class="serving-ind" style="margin-right:4px">${escHtml(t)}</span>`).join("");
    return `<div class="server-chip" style="display:block; margin-bottom:6px; padding:8px 10px">
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
        <b>${escHtml(it.name)}</b>
        <span class="hint">v${escHtml(it.version || "?")}</span>
        ${it.status && it.status !== "active" ? `<span class="status-warn">${escHtml(it.status)}</span>` : ""}
        ${tagStr}
        ${it.downloads != null ? `<span class="hint" title="npm weekly / PyPI monthly downloads">${_fmtNum(it.downloads)} dl</span>` : ""}
        <span style="flex:1"></span>${opts || '<span class="hint">no launchable package</span>'}
      </div>
      <div class="hint" style="margin-top:4px">${escHtml(it.description || "")}</div>
    </div>`;
  }).join("") || `<span class="hint">${q ? `No matches for “${escHtml(q)}” — check spelling.` : "No servers loaded yet."}</span>`;

  host.querySelectorAll("[data-reg-add]").forEach(btn => {
    btn.onclick = () => addonsDraftFromRegistryKey(btn.dataset.regAdd, btn.dataset.regRt);
  });

  if (footer) footer.style.display = "flex";
  if (countEl) {
    if (total) {
      countEl.textContent = `${start + 1}–${start + slice.length} of ${total} match${total === 1 ? "" : "es"} · ${_addonsRegResults.length} fetched`;
    } else if (q) {
      const live = _addonsRegServerSearches.has(q.toLowerCase());
      countEl.textContent = `No matches for “${q}” · ${live ? "live registry checked" : "searching live registry…"}`;
    } else {
      countEl.textContent = `0 of ${_addonsRegResults.length} fetched`;
    }
  }
  renderAddonsPager(pages);
  const ps = $("#addons-reg-pagesize");
  if (ps) ps.value = String(_addonsRegPageSize);
}

function renderAddonsPager(pages) {
  const host = $("#addons-reg-pager");
  if (!host) return;
  const cur = _addonsRegPage;
  const nums = [];
  const push = (n) => { if (!nums.includes(n)) nums.push(n); };
  push(1);
  for (let n = cur - 2; n <= cur + 2; n++) if (n >= 1 && n <= pages) push(n);
  push(pages);
  nums.sort((a, b) => a - b);
  const bits = [];
  bits.push(`<button class="small" data-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>Prev</button>`);
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) bits.push('<span class="hint">…</span>');
    bits.push(`<button class="small" data-page="${n}" ${n === cur ? 'style="background:var(--accent-dim);color:var(--accent);border-color:var(--accent)"' : ""}>${n}</button>`);
    prev = n;
  }
  bits.push(`<button class="small" data-page="${cur + 1}" ${cur >= pages ? "disabled" : ""}>Next</button>`);
  host.innerHTML = bits.join("");
  host.querySelectorAll("[data-page]").forEach(b => {
    b.onclick = () => {
      const n = Number(b.dataset.page);
      if (!n || n < 1 || n > pages) return;
      _addonsRegPage = n;
      renderAddonsRegistryPage();
    };
  });
}

function renderRegistryLoading(fetched, pages, startedAt) {
  const host = $("#addons-reg-results");
  const countEl = $("#addons-reg-count");
  const secs = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;
  if (host) {
    const n = Number(fetched || 0).toLocaleString();
    host.innerHTML = `
      <div class="addons-loading">
        <span class="addons-spinner"></span>
        <div>
          <b>Loading the full MCP registry…</b>
          <div class="hint">${fetched ? `${n} servers · page ${pages}` : "contacting the registry"} · ${secs}s elapsed</div>
          <div class="hint">The registry has ~80,000 servers; the first load can take up to a minute, then it is cached.</div>
        </div>
      </div>`;
  }
  if (countEl) countEl.textContent = fetched ? `loading… ${Number(fetched).toLocaleString()} servers` : "loading…";
}

async function loadAddonsRegistryCatalog(force = false) {
  if (_addonsRegBusy) return;
  _addonsRegBusy = true;
  const startedAt = Date.now();
  _addonsRegResults = [];
  _addonsRegLoaded = false;
  renderRegistryLoading(0, 0, startedAt);
  const headers = {};
  if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
  try {
    const qs = new URLSearchParams({ q: "", refresh: force ? "true" : "false" });
    const resp = await fetch("/api/addons/mcp/registry/stream?" + qs.toString(), { headers });
    if (!resp.ok) throw new Error((await resp.text()).slice(0, 300) || resp.statusText);
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const seen = new Set();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch (_) { continue; }
        if (ev.event === "page") {
          for (const it of (ev.items || [])) {
            const k = _addonsRegKey(it);
            if (!seen.has(k)) { seen.add(k); _addonsRegResults.push(it); }
          }
          renderRegistryLoading(_addonsRegResults.length, ev.pages || 0, startedAt);
        } else if (ev.event === "error") {
          throw new Error(ev.error || "registry stream error");
        }
      }
    }
    _addonsRegLoaded = true;
    _addonsRegPopularityLoaded = false;
    applyAddonsRegistryFilters(false);
    toast(`catalog loaded (${_addonsRegResults.length.toLocaleString()} servers)`, "ok");
  } catch (e) {
    const host = $("#addons-reg-results");
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  } finally {
    _addonsRegBusy = false;
  }
}

async function addonsRegistryServerSearchFallback(q) {
  if (!q || q.length < 3) return;
  if (_addonsRegServerSearches.has(q)) return;
  _addonsRegServerSearches.add(q);
  try {
    const params = new URLSearchParams({ q, all: "true", max_items: "200" });
    const r = await api("GET", "/api/addons/mcp/registry/search?" + params.toString());
    const seen = new Set(_addonsRegResults.map(_addonsRegKey));
    let added = 0;
    for (const it of (r.results || [])) {
      const k = _addonsRegKey(it);
      if (!seen.has(k)) { seen.add(k); _addonsRegResults.push(it); added++; }
    }
    if (added) { _addonsRegPopularityLoaded = false; applyAddonsRegistryFilters(true); }
  } catch (_) { /* catalog search is best-effort */ }
}

function _fmtNum(n) {
  n = Number(n) || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

async function loadAddonsPopularity() {
  if (_addonsRegPopularityBusy) return;
  _addonsRegPopularityBusy = true;
  const countEl = $("#addons-reg-count");
  if (countEl) countEl.textContent = "computing downloads (npm / PyPI)…";
  try {
    const r = await api("GET", "/api/addons/mcp/registry/popularity");
    const scores = r.scores || {};
    let hit = 0;
    for (const it of _addonsRegResults) {
      const k = _addonsRegKey(it);
      if (Object.prototype.hasOwnProperty.call(scores, k)) {
        it.downloads = scores[k];
        hit++;
      }
    }
    _addonsRegPopularityLoaded = true;
    applyAddonsRegistryFilters(false);
    toast(hit ? `downloads loaded for ${hit} servers` : "no package download data for this catalog",
          hit ? "ok" : "info");
  } catch (e) {
    toast(e.message, "bad");
  } finally {
    _addonsRegPopularityBusy = false;
  }
}

function addonsDraftFromRegistryKey(key, runtime) {
  const it = _addonsRegResults.find(x => _addonsRegKey(x) === key);
  if (!it) return;
  const opt = (it.options || []).find(o => o.runtime === runtime) || (it.options || [])[0] || {};
  if (opt.supported === false) { toast(opt.reason || "unsupported package", "bad"); return; }
  if (opt.runtime_present === false) toast(`${opt.runtime} is not installed — start will fail until it is`, "bad", 9000);
  const isRemote = opt.runtime === "remote";
  const env = {};
  for (const ev of (opt.env || [])) env[ev.name] = "";
  openAddonsEditor({
    display_name: it.name.split("/").pop(),
    namespace: it.name.split("/").pop(),
    transport: opt.transport || (isRemote ? "http" : "stdio"),
    runtime: opt.runtime || runtime || "npx",
    command: isRemote ? "" : (opt.command || "npx"),
    args: isRemote ? [] : (opt.args || []),
    url: opt.url || "",
    env,
    registry_name: it.name,
    version: it.version || "",
    source: "registry",
    enabled: true,
    auto_update: true,
    env_schema: (opt.env || []),
    dependencies: /searxng/i.test(it.name) ? [{
      id: "searxng", kind: "docker", image: "searxng/searxng:latest",
      container_port: 8080, host_port: null, env: {}, volumes: [],
      healthcheck: { path: "/search?q=test&format=json", expect: "results" },
      wires: [{ env: "SEARXNG_URL", value: "http://127.0.0.1:{host_port}" }],
      auto_start: true,
    }] : [],
  });
}


/* ---- dependency / env structured editor ---- */
function addonsEmptyEnvRow() {
  return `<div class="row" data-env-row style="gap:6px; margin-bottom:6px; align-items:center">
    <input data-env-key placeholder="KEY" style="width:190px">
    <input data-env-val placeholder="value" style="flex:1; min-width:160px">
    <span class="hint" data-env-meta></span>
    <button type="button" class="small" data-env-del>×</button>
  </div>`;
}
function addonsEmptyDepRow() {
  return `<div class="server-chip" data-dep-row style="display:block; padding:8px; margin-bottom:6px">
    <div class="row" style="gap:6px; flex-wrap:wrap; align-items:center">
      <input data-dep-id placeholder="id" value="service" style="width:110px">
      <input data-dep-image placeholder="image (e.g. searxng/searxng:latest)" style="flex:1; min-width:220px">
      <input data-dep-cport type="number" placeholder="container port" value="8080" style="width:120px">
      <input data-dep-hport type="number" placeholder="host port (auto)" style="width:140px">
      <input data-dep-health placeholder="health path" style="flex:1; min-width:180px">
      <input data-dep-wire placeholder="wire env var" style="width:130px">
      <button type="button" class="small" data-dep-del>×</button>
    </div>
  </div>`;
}
function renderAddonsEnvRows(schema, keys, values) {
  const host = $("#addons-env-rows");
  if (!host) return;
  const rows = [];
  const seen = new Set();
  const add = (name, required, secret, value) => {
    if (name && seen.has(name)) return;
    if (name) seen.add(name);
    rows.push(`<div class="row" data-env-row style="gap:6px; margin-bottom:6px; align-items:center">
      <input data-env-key placeholder="KEY" value="${escHtml(name || "")}" style="width:190px">
      <input data-env-val placeholder="${secret ? "value (blank keeps stored)" : "value"}" value="${escHtml(value || "")}" style="flex:1; min-width:160px">
      <span class="hint" data-env-meta>${required ? "required" : ""}${secret ? " · secret" : ""}</span>
      <button type="button" class="small" data-env-del>×</button>
    </div>`);
  };
  for (const sc of (schema || [])) add(sc.name, !!sc.required, !!sc.secret, "");
  for (const k of (keys || [])) add(k, false, false, "");
  for (const [k, v] of Object.entries(values || {})) add(k, false, false, v);
  host.innerHTML = rows.join("") || '<span class="hint">no variables</span>';
  host.querySelectorAll("[data-env-del]").forEach(b =>
    b.onclick = () => b.closest("[data-env-row]").remove());
}
function readAddonsEnvRows() {
  const env = {}; const schema = [];
  document.querySelectorAll("#addons-env-rows [data-env-row]").forEach(row => {
    const key = row.querySelector("[data-env-key]").value.trim();
    const val = row.querySelector("[data-env-val]").value;
    const meta = row.querySelector("[data-env-meta]").textContent;
    if (!key) return;
    if (val !== "") env[key] = val;
    schema.push({ name: key, required: meta.includes("required"),
                  secret: meta.includes("secret") });
  });
  return { env, schema };
}
function renderAddonsDepRows(deps) {
  const host = $("#addons-dep-rows");
  if (!host) return;
  host.innerHTML = (deps || []).map(d => {
    const hc = d.healthcheck || {};
    const wire = (d.wires && d.wires[0] && d.wires[0].env) || "";
    return `<div class="server-chip" data-dep-row style="display:block; padding:8px; margin-bottom:6px">
      <div class="row" style="gap:6px; flex-wrap:wrap; align-items:center">
        <input data-dep-id placeholder="id" value="${escHtml(d.id || "service")}" style="width:110px">
        <input data-dep-image placeholder="image" value="${escHtml(d.image || "")}" style="flex:1; min-width:220px">
        <input data-dep-cport type="number" placeholder="container port" value="${d.container_port || 8080}" style="width:120px">
        <input data-dep-hport type="number" placeholder="host port (auto)" value="${d.host_port || ""}" style="width:140px">
        <input data-dep-health placeholder="health path" value="${escHtml(hc.path || "")}" style="flex:1; min-width:180px">
        <input data-dep-wire placeholder="wire env var" value="${escHtml(wire)}" style="width:130px">
        <button type="button" class="small" data-dep-del>×</button>
      </div>
    </div>`;
  }).join("") || '<span class="hint">no services</span>';
  host.querySelectorAll("[data-dep-del]").forEach(b =>
    b.onclick = () => b.closest("[data-dep-row]").remove());
}
function readAddonsDepRows() {
  const out = [];
  document.querySelectorAll("#addons-dep-rows [data-dep-row]").forEach(row => {
    const image = row.querySelector("[data-dep-image]").value.trim();
    if (!image) return;
    const id = row.querySelector("[data-dep-id]").value.trim() || "service";
    const cport = Number(row.querySelector("[data-dep-cport]").value) || 8080;
    const hpRaw = row.querySelector("[data-dep-hport]").value.trim();
    const health = row.querySelector("[data-dep-health]").value.trim();
    const wire = row.querySelector("[data-dep-wire]").value.trim();
    out.push({
      id, kind: "docker", image, container_port: cport,
      host_port: hpRaw ? Number(hpRaw) : null,
      env: {}, volumes: [],
      healthcheck: health ? { path: health, expect: "results" } : {},
      wires: wire ? [{ env: wire, value: "http://127.0.0.1:{host_port}" }] : [],
      auto_start: true,
    });
  });
  return out;
}

function openAddonsEditor(server) {
  _addonsEditingId = server && server.id ? server.id : null;
  const s = server || {};
  $("#addons-modal-title").textContent = _addonsEditingId ? "Edit MCP server" : "New MCP server";
  $("#addons-f-name").value = s.display_name || s.namespace || "";
  $("#addons-f-ns").value = s.namespace || "";
  $("#addons-f-transport").value = s.transport || "stdio";
  $("#addons-f-runtime").value = s.runtime || "npx";
  $("#addons-f-enabled").checked = s.enabled !== false;
  $("#addons-f-autoupdate").checked = !!s.auto_update;
  const sandboxEl = $("#addons-f-sandbox");
  if (sandboxEl) sandboxEl.value = s.sandbox || "";
  for (const id of ["addons-f-enabled", "addons-f-autoupdate"]) {
    const el = document.getElementById(id);
    if (el) el.closest(".hw-chip")?.classList.toggle("active", el.checked);
  }
  const env = {};
  for (const k of (s.env_keys || [])) env[k] = "";
  if (s.env && typeof s.env === "object") Object.assign(env, s.env);
  const spec = {
    display_name: s.display_name || s.namespace || "",
    namespace: s.namespace || "",
    transport: s.transport || "stdio",
    runtime: s.runtime || "npx",
    command: s.command || (s.runtime === "uvx" ? "uvx" : s.runtime === "docker" ? "docker" : "npx"),
    args: s.args || [],
    cwd: s.cwd || "",
    url: s.url || "",
    env,
    enabled: s.enabled !== false,
    auto_update: !!s.auto_update,
    sandbox: s.sandbox || "",
    registry_name: s.registry_name || "",
    version: s.version || "",
    source: s.source || "manual",
    env_schema: Array.isArray(s.env_schema) ? s.env_schema : [],
    dependencies: Array.isArray(s.dependencies) ? s.dependencies : [],
  };
  renderAddonsEnvRows(Array.isArray(s.env_schema) ? s.env_schema : [],
                       s.env_keys || [], s.env || {});
  renderAddonsDepRows(Array.isArray(s.dependencies) ? s.dependencies : []);
  $("#addons-modal").classList.remove("hidden");
  const ed = addonsAceInit();
  if (ed) {
    ed.setValue(JSON.stringify(spec, null, 2), -1);
    ed.clearSelection();
    setTimeout(() => ed.resize(true), 30);
  }
  $("#addons-modal-note").textContent = _addonsEditingId
    ? "Blank env values keep the stored secret."
    : "Blank env values are ignored.";
}

function _addonsReadSpec() {
  const ed = addonsAceInit();
  const raw = ed ? ed.getValue() : "{}";
  let spec;
  try { spec = JSON.parse(raw); } catch (e) {
    toast("invalid JSON: " + e.message, "bad");
    return null;
  }
  spec.display_name = $("#addons-f-name").value.trim() || spec.display_name;
  spec.namespace = $("#addons-f-ns").value.trim() || spec.namespace;
  spec.transport = $("#addons-f-transport").value || spec.transport;
  spec.runtime = $("#addons-f-runtime").value || spec.runtime;
  spec.enabled = $("#addons-f-enabled").checked;
  spec.auto_update = $("#addons-f-autoupdate").checked;
  const sandbox = ($("#addons-f-sandbox")?.value || "").trim();
  if (sandbox) spec.sandbox = sandbox; else delete spec.sandbox;
  const envData = readAddonsEnvRows();
  spec.env = envData.env;
  spec.env_schema = envData.schema;
  spec.dependencies = readAddonsDepRows();
  return spec;
}

async function addonsSaveEditor() {
  const spec = _addonsReadSpec();
  if (!spec) return;
  if (!_addonsEditingId && spec.source === "registry") {
    const ok = await uiConfirm(
      `Install "${spec.registry_name || spec.namespace}" from the registry?\n\n` +
      "MCP servers run code on this computer as you. Only install " +
      "publishers you trust.");
    if (!ok) return;
    spec.confirmed = true;
  }
  try {
    if (_addonsEditingId) {
      await api("PATCH", `/api/addons/mcp/servers/${encodeURIComponent(_addonsEditingId)}`, spec);
    } else {
      await api("POST", "/api/addons/mcp/servers", spec);
    }
    toast("server saved", "ok");
    $("#addons-modal").classList.add("hidden");
    loadAddonsMcp();
  } catch (e) { toast(e.message, "bad"); }
}

async function addonsValidate() {
  const spec = _addonsReadSpec();
  if (!spec) return;
  try {
    const r = await api("POST", "/api/addons/mcp/validate", spec);
    $("#addons-modal-note").textContent = r.ok
      ? `OK — ${r.runtime || r.transport}${r.preview ? ": " + r.preview : ""}`
      : `Not runnable: ${r.error || "unknown error"}`;
  } catch (e) { toast(e.message, "bad"); }
}

async function _addonsTextFetch(url) {
  const headers = {};
  if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
  if (_farmSession) headers["X-Farm-Session"] = _farmSession;
  const r = await fetch(url, { headers, credentials: "include", cache: "no-store" });
  if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
  return r.text();
}

function _addonsAuthHeaders(extra) {
  const h = Object.assign({}, extra || {});
  if (_accessKey) h["Authorization"] = `Bearer ${_accessKey}`;
  if (_farmSession) h["X-Farm-Session"] = _farmSession;
  h["X-Assistant-Client"] = _assistantClientId;
  return h;
}

async function addonsBackupDownload() {
  const msg = $("#addons-backup-msg");
  try {
    const r = await fetch("/api/addons/backup.zip", {
      headers: _addonsAuthHeaders(), credentials: "include", cache: "no-store",
    });
    if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "farm-addons-backup.zip";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (msg) msg.textContent = "backup downloaded";
  } catch (e) {
    if (msg) msg.textContent = "backup failed: " + e.message;
    toast(e.message, "bad");
  }
}

async function addonsBackupRestore(file) {
  if (!file) return;
  const msg = $("#addons-backup-msg");
  const memory = $("#addons-backup-memory")?.checked ? "true" : "false";
  const configFlag = $("#addons-backup-config")?.checked ? "true" : "false";
  if (msg) msg.textContent = "restoring…";
  try {
    const buf = await file.arrayBuffer();
    const r = await fetch(
      `/api/addons/backup/restore?restore_memory=${memory}&restore_config=${configFlag}`, {
        method: "POST",
        headers: _addonsAuthHeaders({ "Content-Type": "application/zip" }),
        credentials: "include",
        body: buf,
      });
    const txt = await r.text();
    if (!r.ok) throw new Error(txt.slice(0, 300) || r.statusText);
    let res = {}; try { res = JSON.parse(txt); } catch (_) {}
    const n = (res.skills || []).length;
    const errs = (res.errors || []).length;
    if (msg) msg.textContent =
      `restored ${n} skill(s)` + (errs ? `, ${errs} warning(s)` : "") +
      (res.config ? ", config" : "");
    toast("restore complete", "ok");
    loadAddonsMcp();
  } catch (e) {
    if (msg) msg.textContent = "restore failed: " + e.message;
    toast(e.message, "bad");
  }
}

on("#addons-backup-download", "click", addonsBackupDownload);
on("#addons-backup-restore-btn", "click", () => $("#addons-backup-file")?.click());
on("#addons-backup-file", "change", (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) addonsBackupRestore(f);
  e.target.value = "";
});

let _addonsSkillMdText = "";

async function addonsShowSkillMd() {
  try {
    const txt = await _addonsTextFetch("/api/addons/skill-md");
    _addonsSkillMdText = txt;
    const out = $("#addons-skillmd-out");
    if (out) out.textContent = txt;
    $("#addons-skillmd-modal")?.classList.remove("hidden");
  } catch (e) { toast(e.message, "bad"); }
}

function addonsDownloadSkillMd() {
  if (!_addonsSkillMdText) return;
  const blob = new Blob([_addonsSkillMdText], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "SKILL.md";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

let _addonsClientsText = "";

async function addonsShowClients() {
  try {
    const txt = await _addonsTextFetch("/api/addons/clients");
    const data = JSON.parse(txt);
    const parts = ["# Llama Harness — MCP client configuration", ""];
    if (data.url) parts.push(`Endpoint: \`${data.url}\``, "");
    if (data.tls_ca_url) parts.push(`Local CA: \`${data.tls_ca_url}\``, "");
    for (const c of (data.clients || [])) {
      parts.push(`## ${c.name}`, "", "```" + (c.language || ""), c.snippet || "", "```", "");
    }
    if (data.note) parts.push(`> ${data.note}`);
    _addonsClientsText = parts.join("\n");
    const out = $("#addons-clients-out");
    if (out) out.textContent = _addonsClientsText;
    $("#addons-clients-modal")?.classList.remove("hidden");
  } catch (e) { toast(e.message, "bad"); }
}

function addonsDownloadClients() {
  if (!_addonsClientsText) return;
  const blob = new Blob([_addonsClientsText], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "farm-addons-clients.md";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function renderAddonsRuntimeBanner(rt) {
  const host = $("#addons-runtime-banner");
  if (!host) return;
  const required = new Set();
  for (const s of (_addonsServers || [])) {
    for (const k of [s.runtime, s.command]) {
      if (!k) continue;
      const name = String(k).split("/").pop().toLowerCase();
      if (rt[name]) required.add(name);
    }
  }
  const missing = [...required].filter(n => rt[n] && !rt[n].present);
  if (!missing.length) { host.style.display = "none"; host.innerHTML = ""; return; }
  host.style.display = "block";
  host.innerHTML =
    `<b><i class="fa-solid fa-triangle-exclamation"></i> Missing backend${missing.length > 1 ? "s" : ""}: ${missing.map(escHtml).join(", ")}</b>` +
    missing.map(n => {
      const h = (rt[n] && rt[n].hint) || {};
      const cmd = h.command || "";
      return `<div style="margin-top:4px">${escHtml(h.label || n)} — <code>${escHtml(cmd)}</code>` +
        ` <button class="small" data-copy-cmd="${escHtml(cmd)}">Copy</button>` +
        (h.url ? ` · <a href="${escHtml(h.url)}" target="_blank" rel="noopener">docs</a>` : "") + `</div>`;
    }).join("") +
    `<div style="margin-top:6px"><button class="small" id="addons-recheck-runtimes">Re-check</button></div>`;
  host.querySelectorAll("[data-copy-cmd]").forEach(b => {
    b.onclick = async () => {
      try { await copyText(b.dataset.copyCmd); toast("install command copied", "ok"); }
      catch (_) { toast("clipboard unavailable", "bad"); }
    };
  });
  const rc = $("#addons-recheck-runtimes");
  if (rc) rc.onclick = () => loadAddonsMcp();
}

let _addonCompat = null;
async function loadAddonCompatibility(tabEl) {
  if (!tabEl) return;
  let box = tabEl.querySelector(".addon-compat");
  if (!box) {
    box = document.createElement("div");
    box.className = "addon-compat hint";
    tabEl.prepend(box);
  }
  try {
    if (!_addonCompat) _addonCompat = await api("GET", "/api/addons/compatibility");
    const c = _addonCompat || {};
    const bad = (c.addons || []).filter(a => a.supported === false);
    const manual = (c.addons || []).filter(a => a.mode === "manual");
    const bits = [`<b>Compatibility</b> · ${escHtml(c.platform || "?")}/${escHtml(c.arch || "?")}`];
    if (bad.length) {
      bits.push(`<span class="status-bad">Unavailable here: ${bad.map(a => `${escHtml(a.name)} — ${escHtml(a.reason || "unsupported")}`).join("; ")}</span>`);
    }
    if (manual.length) {
      bits.push(`<span class="status-warn">Manual setup: ${manual.map(a => escHtml(a.name)).join(", ")}</span>`);
    }
    if (!bad.length && !manual.length) bits.push('<span class="status-ok">all addons available</span>');
    box.innerHTML = bits.join(" · ");
  } catch (e) {
    box.remove();
  }
}

async function loadAddonsMcp() {
  try { await loadVendor("ace"); } catch (_) {}
  const statusEl = $("#addons-status");
  try {
    const st = await api("GET", "/api/addons/status");
    if (statusEl) statusEl.textContent = `${st.connected}/${(st.servers || []).length} running`;
    const mstats = $("#addons-mcp-stats");
    if (mstats) {
      const total = (st.servers || []).length;
      const host = String(st.endpoint || "").replace(/^https?:\/\//, "").replace(/\/mcp\/?$/, "");
      mstats.innerHTML = [
        _memStat("Servers connected", `${st.connected || 0}/${total}`, "fa-plug"),
        _memStat("Tools", st.tools || 0, "fa-wrench"),
        _memStat("Endpoint", host || "—", "fa-link"),
      ].join("");
    }
    const ep = $("#addons-endpoint-input");
    if (ep) ep.value = st.endpoint || "";
    renderAddonsRuntimes(st.runtimes || {});
    renderAddonsUpdates(st.pending_updates || []);
    const r = await api("GET", "/api/addons/mcp/servers").catch(() => ({ servers: [], status: [] }));
    _addonsServers = r.servers || [];
    renderAddonsServers(_addonsServers, r.status || st.servers || []);
    renderAddonsRuntimeBanner(st.runtimes || {});
    if (!_addonsRegLoaded && !_addonsRegBusy) loadAddonsRegistryCatalog();
  } catch (e) {
    if (statusEl) statusEl.textContent = "error";
    const host = $("#addons-servers");
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  }
}


const _addonsRegApplyDebounced = (() => {
  let t = null;
  return () => { clearTimeout(t); t = setTimeout(() => applyAddonsRegistryFilters(true), 180); };
})();
on("#addons-reg-q", "input", _addonsRegApplyDebounced);
on("#addons-reg-q", "keydown", (e) => {
  if (e.key === "Enter") {
    applyAddonsRegistryFilters(true);
    addonsRegistryServerSearchFallback(
      ($("#addons-reg-q")?.value || "").trim().toLowerCase());
  }
});
setupAddonsFilters();
on("#addons-reg-pagesize", "change", () => {
  _addonsRegPageSize = Number($("#addons-reg-pagesize")?.value) || 20;
  applyAddonsRegistryFilters(false);
});
on("#addons-reg-refresh", "click", () => {
  _addonsRegResults = [];
  _addonsRegServerSearches.clear();
  _addonsRegLoaded = false;
  loadAddonsRegistryCatalog(true);
});
on("#addons-custom-new", "click", () => openAddonsEditor(null));
on("#addons-env-add", "click", () => {
  const host = $("#addons-env-rows");
  if (!host) return;
  if (!host.querySelector("[data-env-row]")) host.innerHTML = "";
  host.insertAdjacentHTML("beforeend", addonsEmptyEnvRow());
  const row = host.lastElementChild;
  row?.querySelector("[data-env-del]")?.addEventListener("click", () => row.remove());
});
on("#addons-dep-add", "click", () => {
  const host = $("#addons-dep-rows");
  if (!host) return;
  if (!host.querySelector("[data-dep-row]")) host.innerHTML = "";
  host.insertAdjacentHTML("beforeend", addonsEmptyDepRow());
  const row = host.lastElementChild;
  row?.querySelector("[data-dep-del]")?.addEventListener("click", () => row.remove());
});
on("#addons-modal-close", "click", () => $("#addons-modal").classList.add("hidden"));
on("#addons-modal-backdrop", "click", () => $("#addons-modal").classList.add("hidden"));
on("#addons-save", "click", addonsSaveEditor);
on("#addons-validate", "click", addonsValidate);
on("#addons-copy-endpoint", "click", async () => {
  try { await copyText($("#addons-endpoint-input").value); toast("endpoint copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#addons-skillmd-btn", "click", addonsShowSkillMd);
on("#addons-skillmd-close", "click", () => $("#addons-skillmd-modal")?.classList.add("hidden"));
on("#addons-skillmd-backdrop", "click", () => $("#addons-skillmd-modal")?.classList.add("hidden"));
on("#addons-skillmd-copy", "click", async () => {
  try { await copyText(_addonsSkillMdText); toast("SKILL.md copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#addons-skillmd-download", "click", addonsDownloadSkillMd);
on("#addons-clients-btn", "click", addonsShowClients);
on("#addons-clients-close", "click", () => $("#addons-clients-modal")?.classList.add("hidden"));
on("#addons-clients-backdrop", "click", () => $("#addons-clients-modal")?.classList.add("hidden"));
on("#addons-clients-copy", "click", async () => {
  try { await copyText(_addonsClientsText); toast("client config copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#addons-clients-download", "click", addonsDownloadClients);
on("#addons-logs-close", "click", () => $("#addons-logs-modal").classList.add("hidden"));
on("#addons-logs-backdrop", "click", () => $("#addons-logs-modal").classList.add("hidden"));

/* ===================== Farm Addons · Skills ===================== */
let _addonsSkillViewSlug = "";
let _addonsSkillsClientsText = "";
let _addonsSkillViewText = "";
let _addonsSkillsList = [];

function addonsSkillsMsg(text, kind) {
  const el = $("#addons-skills-msg");
  if (!el) return;
  el.textContent = text || "";
  el.className = kind === "bad" ? "status-bad" : "hint";
}

function _fmtBytes(n) {
  n = Number(n) || 0;
  if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(1) + " KB";
  return n + " B";
}

function renderAddonsSkills(list) {
  const host = $("#addons-skills-list");
  if (!host) return;
  if (!list.length) {
    host.innerHTML = '<span class="hint">No skills installed yet — install from a URL, upload a zip, or add one.</span>';
    return;
  }
  host.innerHTML = list.map(s => `
    <div class="skill-card">
      <div class="mcp-row">
        <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-book"></i></div>
        <div style="flex:1;min-width:0">
          <div class="mcp-row" style="gap:8px">
            <b>${escHtml(s.name)}</b>
            <span class="hint">${escHtml(s.slug)}</span>
            <span class="addon-chip">${s.files} files</span>
            <span class="addon-chip">${_fmtBytes(s.size)}</span>
            ${s.builtin ? '<span class="addon-chip">built-in · read-only</span>' : ''}
          </div>
          <div class="hint" style="margin-top:2px">${escHtml(s.description || "")}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="small" data-skill-view="${escHtml(s.slug)}"><i class="fa-solid fa-eye"></i> View</button>
          ${s.builtin ? '' : `<button class="small danger" data-skill-del="${escHtml(s.slug)}"><i class="fa-solid fa-trash"></i> Delete</button>`}
        </div>
      </div>
    </div>
  `).join("");
  host.querySelectorAll("[data-skill-view]").forEach(b => {
    b.onclick = () => addonsSkillView(b.dataset.skillView);
  });
  host.querySelectorAll("[data-skill-del]").forEach(b => {
    b.onclick = async () => {
      if (!await uiConfirm(`Delete skill '${b.dataset.skillDel}'?`)) return;
      try {
        await api("DELETE", `/api/addons/skills/${encodeURIComponent(b.dataset.skillDel)}`);
        toast("deleted", "ok"); loadAddonsSkills();
      } catch (e) { toast(e.message, "bad"); }
    };
  });
}

async function loadAddonsLearning() {
  const host = $("#addons-learning-list");
  if (!host) return;
  try {
    const r = await api("GET", "/api/assistant/learning");
    renderAddonsLearning(r.candidates || []);
  } catch (e) {
    host.innerHTML = '<span class="hint">No learned-skill candidates '
      + '(assistant memory unavailable).</span>';
  }
}

function renderAddonsLearning(items) {
  const host = $("#addons-learning-list");
  if (!host) return;
  if (!items.length) {
    host.innerHTML = '<span class="hint">No candidates yet — scans run '
      + 'automatically as work completes.</span>';
    return;
  }
  host.innerHTML = items.map((c) => `
    <div class="skill-card">
      <div class="mcp-row">
        <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
        <div style="flex:1;min-width:0">
          <div class="mcp-row" style="gap:8px;flex-wrap:wrap">
            <b>${escHtml(c.name || "")}</b>
            <span class="addon-chip">${escHtml(c.eval || "structural")}${c.score ? " · " + Math.round(Number(c.score) * 100) + "%" : ""}</span>
            ${c.source_card ? `<span class="hint">from ${escHtml(String(c.source_card).slice(0, 8))}</span>` : ""}
          </div>
          <div class="hint" style="margin-top:2px">${escHtml(c.description || "")}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="small" data-learning-promote-addon="${escHtml(c.id || "")}"><i class="fa-solid fa-plus"></i> Promote</button>
          <button class="small danger" data-learning-dismiss-addon="${escHtml(c.id || "")}"><i class="fa-solid fa-xmark"></i> Dismiss</button>
        </div>
      </div>
    </div>`).join("");
  host.querySelectorAll("[data-learning-promote-addon]").forEach((b) => {
    b.onclick = async () => {
      try {
        await api("POST", "/api/assistant/learning/"
          + encodeURIComponent(b.dataset.learningPromoteAddon) + "/promote", {});
        toast("Skill promoted", "ok");
        loadAddonsSkills();
      } catch (e) { toast("Promote failed: " + (e.message || e), "bad"); }
    };
  });
  host.querySelectorAll("[data-learning-dismiss-addon]").forEach((b) => {
    b.onclick = async () => {
      try {
        await api("POST", "/api/assistant/learning/"
          + encodeURIComponent(b.dataset.learningDismissAddon) + "/dismiss", {});
        toast("Candidate dismissed", "ok");
        loadAddonsLearning();
      } catch (e) { toast("Dismiss failed: " + (e.message || e), "bad"); }
    };
  });
}

let _addonsPluginCatalog = [];
let _addonsPluginsInstalled = [];
let _addonsPluginInstalling = new Set();

function renderAddonsPlugins(list) {
  const host = $("#addons-plugins-list");
  if (!host) return;
  if (!list.length) {
    host.innerHTML = '<span class="hint">No plugins installed yet — install from a URL, upload a zip, import a path, or use the registry.</span>';
    return;
  }
  host.innerHTML = list.map((x) => `
    <div class="skill-card">
      <div class="mcp-row">
        <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-plug"></i></div>
        <div style="flex:1;min-width:0">
          <div class="mcp-row" style="gap:8px; flex-wrap:wrap">
            <b>${escHtml(x.name || x.id)}</b>
            <span class="hint">${escHtml(x.id)}</span>
            ${x.version ? `<span class="addon-chip">${escHtml(x.version)}</span>` : ""}
            <span class="addon-chip">${escHtml(x.format || "farm")}</span>
            <span class="addon-chip">${x.enabled === false ? "disabled" : "enabled"}</span>
            <span class="addon-chip">timeout ${Number(x.timeout_ms) || 60000}ms</span>
            ${x.package ? `<span class="hint">${escHtml(x.package)}</span>` : ""}
          </div>
        </div>
        <div style="display:flex;gap:6px">
          <a class="small" href="/api/addons/plugins/${encodeURIComponent(x.id)}/download" download><i class="fa-solid fa-download"></i> Download</a>
          <button class="small danger" data-plugin-uninstall="${escHtml(x.id)}"><i class="fa-solid fa-trash"></i> Uninstall</button>
        </div>
      </div>
    </div>`).join("");
}

function renderAddonsPluginStats(list) {
  const host = $("#addons-plugins-stats");
  if (!host) return;
  const enabled = list.filter((x) => x.enabled !== false).length;
  const npm = list.filter((x) => x.package).length;
  host.innerHTML = [
    _memStat("Installed plugins", list.length, "fa-plug"),
    _memStat("Enabled", enabled, "fa-circle-check"),
    _memStat("npm packages", npm, "fa-download"),
    _memStat("Registry entries", _addonsPluginCatalog.length || "…", "fa-store"),
  ].join("");
}

async function loadAddonsPlugins() {
  const host = $("#addons-plugins-list");
  if (host) host.innerHTML = '<span class="hint">loading…</span>';
  try {
    const p = await api("GET", "/api/addons/plugins");
    const list = p.plugins || [];
    _addonsPluginsInstalled = list;
    const status = $("#addons-plugins-status");
    if (status) status.textContent = `${list.length} installed`;
    const dir = $("#addons-plugins-dir");
    if (dir) dir.textContent = p.dir ? "Store: " + p.dir : "";
    renderAddonsPlugins(list);
    renderAddonsPluginStats(list);
    const c = await api("GET", "/api/addons/commands");
    const ta = $("#addons-commands-json");
    if (ta) ta.value = JSON.stringify(c.commands || [], null, 2);
    loadAddonsPluginCatalog(false);
  } catch (e) {
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(e.message || e)}</span>`;
  }
}

let _addonsPluginFilter = "";
let _addonsPluginCompat = "";
let _addonsPluginPage = 1;
let _addonsPluginPageSize = 20;

function renderAddonsPluginFilters() {
  const host = $("#addons-plugins-reg-filters");
  if (!host) return;
  const counts = new Map();
  for (const x of (_addonsPluginCatalog || [])) {
    for (const t of (x.tags || [])) counts.set(t, (counts.get(t) || 0) + 1);
  }
  const tags = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12).map((x) => x[0]);
  if (_addonsPluginFilter && !tags.includes(_addonsPluginFilter) &&
      !["", "__npm", "__source"].includes(_addonsPluginFilter)) {
    _addonsPluginFilter = "";
  }
  const chip = (value, label, count) => {
    const active = _addonsPluginFilter === value ? " active" : "";
    return `<button type="button" class="hw-chip${active}" data-plugin-filter="${escHtml(value)}">${escHtml(label)}${count === undefined ? "" : ` <span class="hint">${count}</span>`}</button>`;
  };
  const npmCount = (_addonsPluginCatalog || []).filter((x) => x.npm).length;
  const srcCount = (_addonsPluginCatalog || []).length - npmCount;
  host.innerHTML =
    `<div class="addons-filter-chips"><span class="addons-filter-label"><i class="fa-solid fa-download"></i> Install</span>` +
      `<span class="filter-seg">${chip("", "any")}${chip("__npm", "npm", npmCount)}${chip("__source", "source only", srcCount)}</span></div>` +
    `<div class="addons-filter-chips"><span class="addons-filter-label"><i class="fa-solid fa-tags"></i> Tag</span>` +
      `<span class="filter-seg">${chip("", "all")}${tags.map((t) => chip(t, t, counts.get(t))).join("")}</span></div>` +
    `<div class="addons-filter-chips"><span class="addons-filter-label"><i class="fa-solid fa-circle-check"></i> Compatibility</span>` +
      `<span class="filter-seg">` +
      ["", "likely", "partial"].map((v) => {
        const label = v || "any";
        const n = v ? (_addonsPluginCatalog || []).filter((x) => x.compat === v).length : undefined;
        const active = _addonsPluginCompat === v ? " active" : "";
        return `<button type="button" class="hw-chip${active}" data-plugin-compat="${v}">${label}${n === undefined ? "" : ` <span class="hint">${n}</span>`}</button>`;
      }).join("") + `</span></div>`;
}

async function loadAddonsPluginCatalog(force) {
  const host = $("#addons-plugins-reg-results");
  if (host && force) host.innerHTML = '<span class="hint">refreshing catalog…</span>';
  try {
    const r = await api("GET", "/api/addons/plugins/catalog" + (force ? "?refresh=1" : ""));
    _addonsPluginCatalog = r.plugins || [];
    _addonsPluginPage = 1;
    renderAddonsPluginFilters();
    renderAddonsPluginCatalog();
  } catch (e) {
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(e.message || e)}</span>`;
  }
}

function renderAddonsPluginCatalog() {
  const host = $("#addons-plugins-reg-results");
  if (!host) return;
  const q = ($("#addons-plugins-reg-q")?.value || "").toLowerCase().trim();
  const filter = _addonsPluginFilter;
  const compat = _addonsPluginCompat;
  const rows = (_addonsPluginCatalog || []).filter((x) => {
    if (x.compat === "unsupported") return false;
    if (q && !(x.name + " " + x.description + " " + (x.tags || []).join(" "))
        .toLowerCase().includes(q)) return false;
    if (compat && x.compat !== compat) return false;
    if (filter === "__npm" && !x.npm) return false;
    if (filter === "__source" && x.npm) return false;
    if (filter && !["__npm", "__source"].includes(filter) &&
        !(x.tags || []).includes(filter)) return false;
    return true;
  });
  const size = _addonsPluginPageSize;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  if (_addonsPluginPage > pages) _addonsPluginPage = pages;
  const startIdx = (Math.max(1, _addonsPluginPage) - 1) * size;
  const pageRows = rows.slice(startIdx, startIdx + size);
  const count = $("#addons-plugins-reg-count");
  if (count) {
    const start = rows.length ? startIdx + 1 : 0;
    const end = rows.length ? Math.min(startIdx + size, rows.length) : 0;
    count.textContent = rows.length
      ? `${start.toLocaleString()}–${end.toLocaleString()} of ${rows.length.toLocaleString()} supported plugins`
      : "0 supported plugins";
  }
  const stats = $("#addons-plugins-stats");
  if (stats) {
    const stat = stats.querySelector(".mem-stat:last-child .v");
    if (stat) stat.textContent = _addonsPluginCatalog.length;
  }
  renderAddonsPluginPager(pages);
  if (!rows.length) { host.innerHTML = '<span class="hint">no matching plugins</span>'; return; }
  host.innerHTML = pageRows.map((x) => {
    const badges = [x.npm ? "npm" : "", ...(x.tags || [])].filter(Boolean)
      .slice(0, 5).map((t) => `<span class="serving-ind">${escHtml(t)}</span>`).join(" ");
    const pkgs = new Set(_addonsPluginsInstalled.map((p) =>
      String(p.package || "").toLowerCase()));
    const ids = new Set(_addonsPluginsInstalled.map((p) =>
      String(p.id || "").toLowerCase()));
    const installed = x.npm && (pkgs.has(String(x.npm).toLowerCase()) ||
      ids.has(String(x.id || "").toLowerCase()));
    const busy = x.npm && _addonsPluginInstalling.has(x.npm);
    const install = installed
      ? '<span class="serving-ind"><i class="fa-solid fa-circle-check"></i> installed</span>'
      : (x.npm
        ? `<button class="small" data-plugin-catalog-install="${escHtml(x.npm)}" ${busy ? "disabled" : ""}>` +
          (busy ? '<i class="fa-solid fa-spinner fa-spin"></i> Installing…'
                : '<i class="fa-solid fa-download"></i> Install') + '</button>'
        : '<span class="hint">no npm package</span>');
    return `<div class="server-chip" style="display:block; margin-bottom:6px; padding:8px 10px">
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
        <b>${escHtml(x.name)}</b>
        <span class="hint">${escHtml(x.id)}</span>
        ${badges}
        <span class="serving-ind" title="${escHtml(x.compat_reason || "")}" style="color:${x.compat === "likely" ? "var(--ok)" : x.compat === "partial" ? "var(--warn)" : "var(--bad)"}">${escHtml(x.compat || "likely")}</span>
        <span style="flex:1"></span>
        ${install}
        ${x.repo ? `<a class="small" href="${escHtml(x.repo)}" target="_blank" rel="noopener">open</a>` : ""}
      </div>
      <div class="hint" style="margin-top:4px">${escHtml((x.tagline || x.description || "").slice(0, 300))}</div>
    </div>`;
  }).join("");
}

function renderAddonsPluginPager(pages) {
  const host = $("#addons-plugins-reg-pager");
  if (!host) return;
  const cur = _addonsPluginPage;
  const nums = [];
  const push = (n) => { if (!nums.includes(n)) nums.push(n); };
  push(1);
  for (let n = cur - 2; n <= cur + 2; n++) if (n >= 1 && n <= pages) push(n);
  push(pages);
  nums.sort((a, b) => a - b);
  const bits = [];
  bits.push(`<button class="small" data-plugin-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>Prev</button>`);
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) bits.push('<span class="hint">…</span>');
    bits.push(`<button class="small" data-plugin-page="${n}" ${n === cur ? 'style="background:var(--accent-dim);color:var(--accent);border-color:var(--accent)"' : ""}>${n.toLocaleString()}</button>`);
    prev = n;
  }
  bits.push(`<button class="small" data-plugin-page="${cur + 1}" ${cur >= pages ? "disabled" : ""}>Next</button>`);
  host.innerHTML = pages > 1 ? bits.join("") : "";
}

async function addonsPluginInstall(payload, label) {
  const msg = $("#addons-plugins-msg");
  const pkg = payload.package || "";
  if (pkg) _addonsPluginInstalling.add(pkg);
  if (msg) msg.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Installing ' +
    escHtml(label || "plugin") + '…';
  renderAddonsPluginCatalog();
  try {
    await api("POST", "/api/addons/plugins/install", payload);
    if (msg) msg.innerHTML = '<i class="fa-solid fa-circle-check"></i> Installed ' +
      escHtml(label || "plugin") + '.';
    await loadAddonsPlugins();
  } catch (e) {
    if (msg) msg.textContent = "Install failed: " + (e.message || e);
  } finally {
    if (pkg) _addonsPluginInstalling.delete(pkg);
    renderAddonsPluginCatalog();
  }
}

async function addonsPluginClients() {
  try {
    const r = await api("GET", "/api/addons/plugins/client-config");
    const out = $("#addons-plugins-clients-out");
    if (out) out.textContent = r.text || "";
    $("#addons-plugins-clients-modal")?.classList.remove("hidden");
  } catch (e) { toast(e.message || "client config failed", "bad"); }
}

let _addonsAgentsList = [];
let _addonsAgentsScopedUrl = null;

let _addonsAssigned = {};
let _addonsEditing = null;
let _addonsAgentRoles = [];

function renderAddonsAgents(list) {
  const host = $("#addons-agents-list");
  if (!host) return;
  if (!list.length) {
    host.innerHTML = '<span class="hint">No agents yet — create a private role above, or ask the Harness.</span>';
    return;
  }
  host.innerHTML = list.map(a => {
    const model = _addonsAssigned[a.id] || a.model || "";
    return `
    <div class="skill-card">
      <div class="mcp-row">
        <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-robot"></i></div>
        <div style="flex:1;min-width:0">
          <div class="mcp-row" style="gap:8px;flex-wrap:wrap">
            <b>${escHtml(a.name || a.id)}</b>
            <span class="hint">${escHtml(a.id)}</span>
            <span class="addon-chip">${a.builtin ? "built-in role" : "private"}</span>
            ${model ? `<span class="addon-chip">${escHtml(model)}</span>` : ""}
            ${a.owner_name ? `<span class="hint">${escHtml(a.owner_name)}</span>` : ""}
          </div>
          <div class="hint" style="margin-top:2px">${escHtml(a.description || "")}</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="small" data-agent-view="${escHtml(a.id)}"><i class="fa-solid fa-eye"></i> View</button>
          <button class="small" data-agent-edit="${escHtml(a.id)}"><i class="fa-solid fa-pen"></i> Edit</button>
          ${a.builtin ? "" : `<button class="small danger" data-agent-del="${escHtml(a.id)}"><i class="fa-solid fa-trash"></i> Delete</button>`}
        </div>
      </div>
    </div>`;
  }).join("");
  host.querySelectorAll("[data-agent-view]").forEach(b => {
    b.onclick = () => addonsAgentView(b.dataset.agentView);
  });
  host.querySelectorAll("[data-agent-edit]").forEach(b => {
    b.onclick = () => addonsAgentEdit(b.dataset.agentEdit);
  });
  host.querySelectorAll("[data-agent-del]").forEach(b => {
    b.onclick = async () => {
      if (!await uiConfirm(`Delete private agent '${b.dataset.agentDel}'?`)) return;
      try {
        await api("DELETE", `/api/addons/agents/${encodeURIComponent(b.dataset.agentDel)}`);
        toast("deleted", "ok"); loadAddonsAgents(); _syncAgentRoles();
      } catch (e) { toast(e.message, "bad"); }
    };
  });
}

async function addonsAgentEdit(slug) {
  const modal = $("#addons-agent-edit-modal");
  if (!modal) return;
  _addonsEditing = slug;
  try {
    if (!_asst.cfg) _asst.cfg = await api("GET", "/api/assistant/config");
    if (!Array.isArray(_asstHarnessBackends)) {
      const hb = await api("GET", "/api/assistant/harness-backends")
        .catch(() => ({ definitions: [] }));
      _asstHarnessBackends = hb.definitions || [];
    }
  } catch (_) {}
  const item = _addonsAgentsList.find(a => String(a.id) === String(slug)) || {};
  const role = _addonsAgentRoles.find(r => String(r.id) === String(slug)) || {};
  const sel = $("#addons-agent-edit-model");
  const baseOpts = _asstModelOptionsHtml((_asst.cfg || {}).chat, false, true);
  const cur = _addonsAssigned[slug] || item.model || "";
  if (sel) {
    sel.innerHTML = `<option value="">Same as Chat</option>${baseOpts}`;
    if (cur) {
      const o = [...sel.options].find(x => x.value === cur);
      if (o) o.selected = true;
    }
    _modelPickerAttach(sel, "Agent model");
    _modelPickerSync(sel);
  }
  const title = $("#addons-agent-edit-title");
  if (title) title.innerHTML = '<i class="fa-solid fa-pen"></i> Edit ' + escHtml(item.name || role.name || slug);
  const desc = $("#addons-agent-edit-desc");
  if (desc) {
    desc.textContent = (item.description || role.description || "")
      + (item.builtin || role.builtin ? " · built-in role (model only)" : "");
  }
  const msg = $("#addons-agent-edit-msg");
  if (msg) msg.textContent = "";
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  setTimeout(() => $("#addons-agent-edit-model")?.focus(), 0);
}

async function saveAddonsAgentModel() {
  if (!_addonsEditing) return;
  const sel = $("#addons-agent-edit-model");
  const msg = $("#addons-agent-edit-msg");
  const value = sel ? sel.value : "";
  const map = { ..._addonsAssigned };
  if (value) map[_addonsEditing] = value;
  else delete map[_addonsEditing];
  try {
    await api("POST", "/api/assistant/settings", {
      settings: { agent_models: map, board_unified_model: false },
    });
    _addonsAssigned = map;
    if (msg) msg.textContent = "saved";
    renderAddonsAgents(_addonsAgentsList);
    setTimeout(() => {
      const c = $("#addons-agent-edit-modal");
      if (c) {
        c.classList.add("hidden");
        c.setAttribute("aria-hidden", "true");
      }
      _addonsEditing = null;
    }, 500);
  } catch (e) {
    if (msg) msg.textContent = e.message || String(e);
  }
}

async function loadAddonsAgents() {
  const statusEl = $("#addons-agents-status");
  const host = $("#addons-agents-list");
  if (host) host.innerHTML = '<span class="hint">loading…</span>';
  try {
    let r;
    try {
      r = await api("GET", "/api/addons/agents");
    } catch (e) {
      // Old backend without the agents addon router yet: show the same roles
      // from the Harness profile registry so the tab is useful before restart.
      if (!/not found|404/i.test(String(e.message || e))) throw e;
      const fallback = await api("GET", "/api/assistant/agent-profiles");
      r = {
        agents: (fallback.profiles || []).map(p => ({
          id: p.id, name: p.name || p.id,
          description: p.description || "",
          model: p.model || "",
          builtin: !p.custom,
          custom: !!p.custom,
          owner_name: p.custom ? "private" : "farm",
        })),
        agents_url: "/agents",
      };
    }
    _addonsAgentsList = r.agents || [];
    try {
      const [roles, st] = await Promise.all([
        api("GET", "/api/assistant/agent-roles"),
        api("GET", "/api/assistant/settings"),
      ]);
      _addonsAgentRoles = roles.roles || [];
      _addonsAssigned = { ...(((st || {}).settings || {}).agent_models || {}) };
      const have = new Set(_addonsAgentsList.map(a => String(a.id)));
      _addonsAgentRoles.forEach(p => {
        if (have.has(String(p.id))) return;
        have.add(String(p.id));
        _addonsAgentsList.push({
          id: p.id, name: p.name || p.id,
          description: p.description || "",
          model: p.model || "",
          builtin: true,
        });
      });
    } catch (_) {}
    _addonsAgentsList.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    try {
      if (!_asst.cfg) _asst.cfg = await api("GET", "/api/assistant/config");
      const hb = await api("GET", "/api/assistant/harness-backends")
        .catch(() => null);
      if (hb && Array.isArray(hb.definitions)) {
        _asstHarnessBackends = hb.definitions;
        _asstHarnessStatusLoaded = true;
        _asstPruneHarnessSelections();
      }
      const msel = $("#addons-agents-model");
      if (msel) {
        const prev = msel.value || "";
        msel.innerHTML = '<option value="">Same as Chat</option>'
          + _asstModelOptionsHtml((_asst.cfg || {}).chat, false, true);
        msel.value = prev;
        _modelPickerAttach(msel, "Agent model");
        _modelPickerSync(msel);
      }
    } catch (_) {}
    if (statusEl) statusEl.textContent = `${_addonsAgentsList.length} agent${_addonsAgentsList.length === 1 ? "" : "s"}`;
    _addonsAgentsScopedUrl = r.agents_plain_scoped_url ||
      (r.agents_scoped_url ? (location.origin + r.agents_scoped_url) : null);
    const serve = $("#addons-agents-serve-url");
    if (serve) serve.value = _addonsAgentsScopedUrl ||
      r.agents_plain_url || (location.origin + (r.agents_url || "/agents"));
    renderAddonsAgents(_addonsAgentsList);
  } catch (e) {
    if (statusEl) statusEl.textContent = "error";
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  }
}

async function addonsExportAgents() {
  try {
    const headers = {};
    if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
    const r = await fetch("/api/addons/agents/export.zip", { headers });
    if (!r.ok) throw new Error((await r.text()).slice(0, 200) || r.statusText);
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "farm-agents.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast("agents pack downloaded", "ok");
  } catch (e) { toast(e.message, "bad"); }
}

async function addonsAgentView(slug) {
  const modal = $("#addons-agent-view-modal");
  const title = $("#addons-agent-view-title");
  const pre = $("#addons-agents-view");
  if (title) title.innerHTML = '<i class="fa-solid fa-robot"></i> ' + escHtml(slug);
  try {
    const r = await api("GET", `/api/addons/agents/${encodeURIComponent(slug)}`);
    if (pre) pre.textContent = r.content || "(no content)";
  } catch (e) {
    const item = _addonsAgentsList.find(a => String(a.id) === String(slug)) || {};
    if (pre) pre.textContent = (item.description || "") + "\n\n" + String(e.message || e);
  }
  if (modal) {
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
  }
}

async function addonsCreateAgent() {
  const msg = $("#addons-agents-msg");
  const payload = {
    name: ($("#addons-agents-name")?.value || "").trim(),
    description: ($("#addons-agents-desc")?.value || "").trim(),
    body: ($("#addons-agents-body")?.value || "").trim(),
    model: ($("#addons-agents-model")?.value || "").trim(),
    edit: $("#addons-agents-edit")?.value || "ask",
    terminal: $("#addons-agents-terminal")?.value || "ask",
  };
  if (!payload.name || !payload.description || !payload.body) {
    if (msg) msg.textContent = "name, description and prompt body are required";
    return;
  }
  if (msg) msg.textContent = "creating…";
  try {
    const r = await api("POST", "/api/addons/agents", payload);
    if (msg) msg.textContent = `created ${r.slug}`;
    $("#addons-agents-name").value = "";
    $("#addons-agents-desc").value = "";
    $("#addons-agents-body").value = "";
    $("#addons-agents-model").value = "";
    _modelPickerSync($("#addons-agents-model"));
    toast("agent created", "ok");
    loadAddonsAgents();
    _syncAgentRoles();
  } catch (e) {
    if (msg) msg.textContent = e.message || String(e);
  }
}

async function loadAddonsSkills() {
  const statusEl = $("#addons-skills-status");
  try {
    const r = await api("GET", "/api/addons/skills");
    const list = r.skills || [];
    _addonsSkillsList = list;
    if (statusEl) statusEl.textContent = `${list.length} skill${list.length === 1 ? "" : "s"}`;
    const sstats = $("#addons-skills-stats");
    if (sstats) {
      const totalFiles = list.reduce((a, s2) => a + (Number(s2.files) || 0), 0);
      sstats.innerHTML = [
        _memStat("Installed skills", list.length, "fa-book"),
        _memStat("Files", totalFiles, "fa-file-lines"),
        _memStat("Served at", (r.skills_plain_url || r.skills_url || "/skills"), "fa-link"),
      ].join("");
    }
    const store = $("#addons-skills-store");
    if (store) {
      store.textContent = r.dir
        ? `Store: ${r.dir}${r.repo ? " · git repo: " + r.repo : ""}`
        : "";
    }
    const serveUrl = r.skills_plain_url ||
      (location.origin + (r.skills_url || "/skills"));
    _skillsScopedUrl = r.skills_plain_scoped_url ||
      (r.skills_scoped_url ? (location.origin + r.skills_scoped_url) : null);
    const serveInput = $("#addons-skills-serve-url");
    if (serveInput) serveInput.value = serveUrl;
    const snippetEl = $("#addons-skills-snippet");
    if (snippetEl) snippetEl.textContent = JSON.stringify({ skills: [_skillsScopedUrl || serveUrl] }, null, 2);
    renderAddonsSkills(list);
    loadSkillsIndex();
  } catch (e) {
    if (statusEl) statusEl.textContent = "error";
    const host = $("#addons-skills-list");
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  }
  loadAddonsLearning();
}

async function addonsSkillView(slug) {
  try {
    const r = await api("GET", `/api/addons/skills/${encodeURIComponent(slug)}`);
    _addonsSkillViewSlug = slug;
    _addonsSkillViewText = r.content || "";
    const del = $("#addons-skill-view-delete");
    if (del) {
      const ro = !!r.builtin;
      del.classList.toggle("hidden", ro);
      del.disabled = ro;
    }
    const name = (r.meta && r.meta.name) || slug;
    $("#addons-skill-view-title").innerHTML = `<i class="fa-solid fa-book"></i> ${escHtml(name)}`;
    renderMarkdownBlock($("#addons-skill-view-out"), _addonsSkillViewText);
    $("#addons-skill-view-modal").classList.remove("hidden");
  } catch (e) { toast(e.message, "bad"); }
}

async function addonsInstallSkill(kind) {
  const url = kind === "path" ? "" : ($("#addons-skills-url")?.value || "").trim();
  const path = kind === "path" ? ($("#addons-skills-path")?.value || "").trim() : "";
  if (!url && !path) { addonsSkillsMsg("Enter a URL or a local path.", "bad"); return; }
  addonsSkillsMsg("installing…");
  try {
    const r = await api("POST", "/api/addons/skills/install", url ? { url } : { path });
    const errs = r.errors || [];
    addonsSkillsMsg(
      `installed: ${(r.installed || []).join(", ") || "none"}` +
      (errs.length ? " · errors: " + errs.join("; ") : ""),
      errs.length ? "bad" : "");
    loadAddonsSkills();
  } catch (e) { addonsSkillsMsg(e.message, "bad"); }
}

async function addonsUploadSkill(file) {
  if (!file) return;
  addonsSkillsMsg("uploading…");
  try {
    const buf = await file.arrayBuffer();
    const headers = { "Content-Type": "application/zip" };
    if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
    const r = await fetch(
      `/api/addons/skills/upload?filename=${encodeURIComponent(file.name)}`,
      { method: "POST", headers, body: buf });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || "upload failed");
    const errs = j.errors || [];
    addonsSkillsMsg(
      `installed: ${(j.installed || []).join(", ") || "none"}` +
      (errs.length ? " · errors: " + errs.join("; ") : ""),
      errs.length ? "bad" : "");
    loadAddonsSkills();
  } catch (e) { addonsSkillsMsg(e.message, "bad"); }
}

async function addonsExportSkills() {
  try {
    const headers = {};
    if (_accessKey) headers["Authorization"] = `Bearer ${_accessKey}`;
    const r = await fetch("/api/addons/skills/export.zip", { headers });
    if (!r.ok) throw new Error((await r.text()).slice(0, 200) || r.statusText);
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "farm-addons-skills.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast("skills pack downloaded", "ok");
  } catch (e) { toast(e.message, "bad"); }
}

async function addonsCreateSkill() {
  const name = ($("#addons-skill-name")?.value || "").trim();
  const description = ($("#addons-skill-desc")?.value || "").trim();
  const body = ($("#addons-skill-body")?.value || "");
  const license = ($("#addons-skill-license")?.value || "").trim();
  const msg = $("#addons-skill-create-msg");
  if (!name || !description) { if (msg) msg.textContent = "name and description are required"; return; }
  try {
    await api("POST", "/api/addons/skills", { name, description, body, license });
    $("#addons-skill-create-modal").classList.add("hidden");
    for (const sel of ["#addons-skill-name", "#addons-skill-desc",
                       "#addons-skill-body", "#addons-skill-license"]) {
      const el = $(sel); if (el) el.value = "";
    }
    toast("skill created", "ok");
    loadAddonsSkills();
  } catch (e) { if (msg) msg.textContent = e.message; }
}

on("#addons-plugins-upload", "click", () => $("#addons-plugins-file")?.click());
on("#addons-plugins-file", "change", async () => {
  const f = $("#addons-plugins-file")?.files?.[0];
  const msg = $("#addons-plugins-msg");
  if (!f) return;
  const fd = new FormData();
  fd.append("file", f);
  try {
    const r = await fetch("/api/addons/plugins/import", {
      method: "POST", credentials: "include", body: fd,
      headers: _addonsAuthHeaders(),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
    if (msg) msg.textContent = "Plugin installed.";
    const inp = $("#addons-plugins-file"); if (inp) inp.value = "";
    await loadAddonsPlugins();
  } catch (e) { if (msg) msg.textContent = "Upload failed: " + (e.message || e); }
});
on("#addons-plugins-install-url", "click", () => {
  const url = ($("#addons-plugins-url")?.value || "").trim();
  if (url) addonsPluginInstall({ url }, url);
});
on("#addons-plugins-import-path", "click", () => {
  const path = ($("#addons-plugins-path")?.value || "").trim();
  if (path) addonsPluginInstall({ path }, path);
});
on("#addons-plugins-install-npm", "click", () => {
  const pkg = ($("#addons-plugins-npm")?.value || "").trim();
  if (pkg) addonsPluginInstall({ package: pkg }, pkg);
});
on("#addons-plugins-reg-refresh", "click", () => { _addonsPluginPage = 1; loadAddonsPluginCatalog(true); });
on("#addons-plugins-reg-filters", "click", (ev) => {
  const c = ev.target.closest("[data-plugin-compat]");
  if (c) {
    _addonsPluginCompat = c.dataset.pluginCompat || "";
    _addonsPluginPage = 1;
    renderAddonsPluginFilters();
    renderAddonsPluginCatalog();
    return;
  }
  const b = ev.target.closest("[data-plugin-filter]");
  if (!b) return;
  _addonsPluginFilter = b.dataset.pluginFilter || "";
  _addonsPluginPage = 1;
  renderAddonsPluginFilters();
  renderAddonsPluginCatalog();
});
on("#addons-plugins-reg-q", "input", () => { _addonsPluginPage = 1; renderAddonsPluginCatalog(); });
on("#addons-plugins-reg-pagesize", "change", () => {
  _addonsPluginPageSize = Number($("#addons-plugins-reg-pagesize")?.value) || 20;
  _addonsPluginPage = 1;
  renderAddonsPluginCatalog();
});
on("#addons-plugins-reg-pager", "click", (ev) => {
  const b = ev.target.closest("[data-plugin-page]");
  if (!b || b.disabled) return;
  const n = Number(b.dataset.pluginPage);
  if (!n || n < 1) return;
  _addonsPluginPage = n;
  renderAddonsPluginCatalog();
});
on("#addons-plugins-reg-results", "click", (ev) => {
  const b = ev.target.closest("[data-plugin-catalog-install]");
  if (b) addonsPluginInstall({ package: b.dataset.pluginCatalogInstall },
                              b.dataset.pluginCatalogInstall);
});
on("#addons-plugins-list", "click", async (ev) => {
  const b = ev.target.closest("[data-plugin-uninstall]");
  if (b) {
    const id = b.dataset.pluginUninstall;
    if (!await uiConfirm(`Uninstall plugin '${id}'?`)) return;
    api("DELETE", "/api/addons/plugins/" + encodeURIComponent(id))
      .then(() => { toast("plugin uninstalled", "ok"); loadAddonsPlugins(); })
      .catch((e) => toast(e.message || "uninstall failed", "bad"));
  }
});
on("#addons-plugins-clients-btn", "click", addonsPluginClients);
on("#addons-plugins-clients-close", "click", () => $("#addons-plugins-clients-modal")?.classList.add("hidden"));
on("#addons-plugins-clients-backdrop", "click", () => $("#addons-plugins-clients-modal")?.classList.add("hidden"));
on("#addons-plugins-clients-copy", "click", () => copyText($("#addons-plugins-clients-out")?.textContent || ""));
on("#addons-commands-save", "click", async () => {
  const msg = $("#addons-commands-msg");
  try {
    const data = JSON.parse($("#addons-commands-json")?.value || "[]");
    if (!Array.isArray(data)) throw new Error("JSON must be an array");
    await api("PUT", "/api/addons/commands", { commands: data });
    if (msg) msg.textContent = "Saved.";
    await loadAddonsPlugins();
  } catch (e) { if (msg) msg.textContent = "Save failed: " + (e.message || e); }
});
async function loadAddonsPrompts() {
  const msg = $("#addons-prompts-msg");
  if (msg) msg.textContent = "";
  try {
    const r = await api("GET", "/api/addons/prompts");
    const items = r.prompts || [];
    const host = $("#addons-prompts-list");
    if (host) {
      host.innerHTML = items.length ? items.map(p => `
        <div class="card" style="margin:8px 0; padding:10px 12px">
          <div class="row" style="align-items:flex-start; gap:10px; flex-wrap:wrap">
            <div style="flex:1; min-width:220px">
              <b>${escHtml(p.name || p.slug)}</b>
              <div class="hint">${escHtml(p.description || "")}</div>
              <div class="hint"><code>/${escHtml(p.slug)}</code>${p.source ? " · " + escHtml(p.source) : ""}</div>
            </div>
            <button class="small" data-prompt-del="${escHtml(p.slug)}"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`).join("") : '<span class="hint">No prompts installed yet.</span>';
      host.querySelectorAll("[data-prompt-del]").forEach(b => b.onclick = async () => {
        if (!(await window.farmConfirm({ title: "Delete prompt?", body: "Delete prompt " + b.dataset.promptDel + "?", ok: "Delete", danger: true }))) return;
        try { await api("DELETE", "/api/addons/prompts/" + encodeURIComponent(b.dataset.promptDel)); toast("prompt deleted", "ok"); loadAddonsPrompts(); }
        catch (e) { toast(e.message || "delete failed", "bad"); }
      });
    }
  } catch (e) {
    if (msg) msg.textContent = e.message || "could not load prompts";
  }
  loadPromptCatalog();
}

const _promptCat = {page: 1, q: "", category: "", sort: "new", perPage: 20};
let _promptCatLoaded = false;

async function loadPromptCatalog(refresh = false) {
  try {
    const qs = new URLSearchParams({
      page: String(_promptCat.page), per_page: String(_promptCat.perPage),
      q: _promptCat.q, category: _promptCat.category, sort: _promptCat.sort,
    });
    if (refresh) qs.set("refresh", "true");
    const c = await api("GET", "/api/addons/prompts/catalog?" + qs.toString());
    const host = $("#addons-prompts-catalog");
    const catSel = $("#addons-prompts-cat-category");
    if (catSel && !_promptCatLoaded) {
      catSel.innerHTML = '<option value="">all categories</option>' +
        (c.categories || []).map(x => `<option value="${escHtml(x)}">${escHtml(x)}</option>`).join("");
      _promptCatLoaded = true;
    }
    if (host) {
      host.innerHTML = (c.prompts || []).map(p => {
        const badges = [p.category, p.industry, p.usecase, p.source]
          .filter(Boolean)
          .map(x => `<span class="serving-ind">${escHtml(x)}</span>`).join(" ");
        return `<div class="server-chip" style="display:block; margin-bottom:6px; padding:8px 10px">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
            <b>${escHtml(p.name || p.id)}</b>
            ${badges}
            <span style="flex:1"></span>
            <button class="small" data-prompt-install="${escHtml(p.id)}">Install</button>
          </div>
          <div class="hint" style="margin-top:4px">${escHtml((p.description || "").slice(0, 320))}</div>
        </div>`;
      }).join("") || '<span class="hint">No matching prompts.</span>';
      host.querySelectorAll("[data-prompt-install]").forEach(b => b.onclick = async () => {
        try { await api("POST", "/api/addons/prompts/install", {id: b.dataset.promptInstall}); toast("prompt installed", "ok"); loadAddonsPrompts(); }
        catch (e) { toast(e.message || "install failed", "bad"); }
      });
    }
    const total = Number(c.count || 0);
    const size = Number(c.per_page || _promptCat.perPage || 20);
    const cur = Math.max(1, Number(c.page || 1));
    const pages = Math.max(1, Number(c.pages || 1));
    const start = total ? (cur - 1) * size + 1 : 0;
    const end = total ? Math.min(start + size - 1, total) : 0;
    if ($("#addons-prompts-cat-count")) $("#addons-prompts-cat-count").textContent = total
      ? `${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()} prompts`
      : "0 prompts";
    const pager = $("#addons-prompts-cat-pager");
    if (pager) {
      const nums = [];
      const push = (n) => { if (!nums.includes(n)) nums.push(n); };
      push(1);
      for (let n = cur - 2; n <= cur + 2; n++) if (n >= 1 && n <= pages) push(n);
      push(pages);
      nums.sort((a, b) => a - b);
      const bits = [`<button class="small" data-pcat-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>Prev</button>`];
      let prev = 0;
      for (const n of nums) {
        if (prev && n - prev > 1) bits.push('<span class="hint">…</span>');
        bits.push(`<button class="small" data-pcat-page="${n}" ${n === cur ? 'style="background:var(--accent-dim);color:var(--accent);border-color:var(--accent)"' : ""}>${n.toLocaleString()}</button>`);
        prev = n;
      }
      bits.push(`<button class="small" data-pcat-page="${cur + 1}" ${cur >= pages ? "disabled" : ""}>Next</button>`);
      pager.innerHTML = bits.join("");
      pager.querySelectorAll("[data-pcat-page]").forEach(b => b.onclick = () => {
        const n = Number(b.dataset.pcatPage);
        if (!n || n < 1 || n > pages) return;
        _promptCat.page = n;
        loadPromptCatalog();
      });
    }
  } catch (_) {}
}

on("#addons-prompts-cat-q", "input", () => {
  _promptCat.q = $("#addons-prompts-cat-q")?.value || "";
  _promptCat.page = 1;
  clearTimeout(window._promptCatTimer);
  window._promptCatTimer = setTimeout(() => loadPromptCatalog(), 250);
});
on("#addons-prompts-cat-category", "change", () => {
  _promptCat.category = $("#addons-prompts-cat-category")?.value || "";
  _promptCat.page = 1; loadPromptCatalog();
});
on("#addons-prompts-cat-sort", "change", () => {
  _promptCat.sort = $("#addons-prompts-cat-sort")?.value || "new";
  _promptCat.page = 1; loadPromptCatalog();
});
on("#addons-prompts-cat-pagesize", "change", () => {
  _promptCat.perPage = Number($("#addons-prompts-cat-pagesize")?.value || 20) || 20;
  _promptCat.page = 1; loadPromptCatalog();
});

on("#addons-prompts-create", "click", async () => {
  try {
    await api("POST", "/api/addons/prompts", {
      name: $("#addons-prompts-name")?.value || "",
      description: $("#addons-prompts-desc")?.value || "",
      body: $("#addons-prompts-body")?.value || "",
    });
    toast("prompt created", "ok");
    if ($("#addons-prompts-name")) $("#addons-prompts-name").value = "";
    if ($("#addons-prompts-desc")) $("#addons-prompts-desc").value = "";
    if ($("#addons-prompts-body")) $("#addons-prompts-body").value = "";
    loadAddonsPrompts();
  } catch (e) { toast(e.message || "create failed", "bad"); }
});
on("#addons-prompts-install-url", "click", async () => {
  try {
    await api("POST", "/api/addons/prompts/install", {url: $("#addons-prompts-url")?.value || ""});
    toast("prompt installed", "ok"); loadAddonsPrompts();
  } catch (e) { toast(e.message || "install failed", "bad"); }
});
on("#addons-prompts-upload", "click", () => $("#addons-prompts-file")?.click());
on("#addons-prompts-file", "change", async (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  try {
    const res = await fetch("/api/addons/prompts/upload", {method: "POST", body: f});
    if (!res.ok) throw new Error(await res.text());
    toast("prompt uploaded", "ok"); loadAddonsPrompts();
  } catch (err) { toast(err.message || "upload failed", "bad"); }
  e.target.value = "";
});
on("#addons-prompts-catalog-refresh", "click", () => { _promptCatLoaded = false; loadPromptCatalog(true); });
on("#addons-prompts-clients", "click", async () => {
  try {
    const r = await api("GET", "/api/addons/prompts/client-config");
    showAddonsTextModal("Prompt library client config", r.text || "");
  } catch (e) { toast(e.message || "client config failed", "bad"); }
});
on("#addons-prompts-export", "click", async () => {
  const a = document.createElement("a");
  a.href = "/api/addons/prompts/export.zip";
  a.download = "farm-prompts.zip";
  a.click();
});
on("#addons-skills-install", "click", () => addonsInstallSkill("url"));
on("#addons-skills-import-path", "click", () => addonsInstallSkill("path"));
on("#addons-skills-upload-btn", "click", () => $("#addons-skills-file")?.click());
on("#addons-skills-file", "change", (e) => {
  const f = e.target.files && e.target.files[0];
  addonsUploadSkill(f);
  e.target.value = "";
});
on("#addons-skills-copy-url", "click", () => {
  copyText($("#addons-skills-serve-url")?.value || "");
});
on("#addons-skills-copy-snippet", "click", () => {
  copyText($("#addons-skills-snippet")?.textContent || "");
});
function _skillsClientsDetail(served) {
  // served: [{name, files:[...]}] from the catalog index.json (exact file
  // lists). Fall back to the locally loaded list (slug/name/description/
  // files-count) when the catalog isn't reachable (e.g. placeholder key).
  const bySlug = {};
  for (const s of (_addonsSkillsList || [])) bySlug[s.slug || s.name] = s;
  const src = (served && served.length) ? served : (_addonsSkillsList || []);
  return src.map(s => {
    const name = s.name || s.slug || "";
    const meta = bySlug[name] || bySlug[s.slug] || {};
    const desc = s.description || meta.description || "";
    let files = "";
    if (Array.isArray(s.files)) files = s.files.join(", ");
    else if (s.files || meta.files) files = `${s.files || meta.files} file(s)`;
    return { name, desc, files };
  });
}

function addonsSkillsClientsText(base, served) {
  base = (base || ($("#addons-skills-serve-url")?.value
    || (location.origin + "/skills"))).replace(/\/+$/, "");
  // The catalog authenticates via a DERIVED skills token (HMAC of the key),
  // never the raw API key. If no scoped URL is available, show the shape with
  // a placeholder.
  if (_skillsScopedUrl) base = _skillsScopedUrl;
  if (!/\/skills\/k\/[^/]+$/.test(base)) {
    base = base.replace(/\/skills\/?$/, "") + "/skills/k/<skills-token>";
  }
  const details = _skillsClientsDetail(served);
  const detailLines = details.length
    ? details.flatMap(d => {
        const head = `- **${d.name}**${d.desc ? ` — ${d.desc}` : ""}`;
        return d.files ? [head, `  - files: \`${d.files}\``] : [head];
      })
    : ["_(this key's catalog currently serves no skills)_"];
  const plain = base.replace(/\/skills\/k\/[^/]+$/, "/skills");
  return [
    "# Llama Harness — Skills client setup", "",
    "## 1) Install (recommended: local folder)", "",
    "Fetch once with your **own farm key in an Authorization header**. The key is",
    "not written into any URL or config file; only the skill files are stored.", "",
    "Plain endpoint: `" + plain + "`", "",
    "```bash",
    "KEY=\"<farm-key>\"   # your own farm access key",
    "fetch_skills() {",
    "  dest=\"$1\"; mkdir -p \"$dest\"",
    "  curl -fsSL \"" + plain + "/export.zip\" -H \"Authorization: Bearer $KEY\" -o /tmp/farm-skills.zip",
    "  unzip -o /tmp/farm-skills.zip -d \"$dest\"",
    "}",
    "```", "",
    "## 2) OpenCode (v2)", "",
    "Global default folder is scanned automatically — no config needed:", "",
    "```bash", "fetch_skills ~/.config/opencode/skills", "```", "",
    "If you use a custom folder, add `\"skills\": [\"<that-folder>\"]` to",
    "`~/.config/opencode/opencode.jsonc` (a path, no key). Restart OpenCode and",
    "verify with `opencode debug skill`.", "",
    "## 3) Claude Code", "", "```bash", "fetch_skills ~/.claude/skills", "```", "",
    "## 4) Codex (OpenAI Codex CLI)", "", "```bash", "fetch_skills ~/.codex/skills", "```", "",
    "## 5) Cursor (project-local)", "", "```bash", "fetch_skills .cursor/skills", "```", "",
    "## 6) Gemini CLI", "", "```bash", "fetch_skills ~/.gemini/skills", "```", "",
    "## 7) Hermes Agent", "", "```bash", "fetch_skills ~/.hermes/skills", "```", "",
    "## 8) OpenClaw", "", "```bash", "fetch_skills ~/.openclaw/skills", "```", "",
    "## 9) Any other client that scans a skills folder", "", "```bash",
    "fetch_skills \"/path/to/your/skills\"", "```", "",
    "The archive contains `<slug>/SKILL.md` plus references/scripts/assets.", "",
    "## Optional: auto-updating remote URL", "",
    "Some clients can read a remote catalog directly. That URL is scoped and",
    "carries a **derived HMAC token** (not your API key):", "",
    "Endpoint: `" + base + "`", "",
    "It updates automatically, but the token lives in the client config — use the",
    "local-folder method above if you prefer no token in any file.", "",
    "### Skills this URL serves (" + details.length + ")", "",
    ...detailLines, "",
    "## Notes", "",
    "- Local sync uses your key only in a request header; nothing secret is saved.",
    "- Header auth also works directly on the plain `/skills` endpoint.",
  ].join("\n");
}
async function addonsShowSkillsClients() {
  let base = ($("#addons-skills-serve-url")?.value
    || (location.origin + "/skills")).replace(/\/+$/, "");
  if (_skillsScopedUrl) base = _skillsScopedUrl;
  if (!/\/skills\/k\/[^/]+$/.test(base)) {
    base = base.replace(/\/skills\/?$/, "") + "/skills/k/<skills-token>";
  }
  let served = [];
  if (base.indexOf("<skills-token>") === -1) {
    try {
      const r = await fetch(base + "/index.json",
        { cache: "no-store", credentials: "include" });
      if (r.ok) served = (await r.json()).skills || [];
    } catch (_) {}
  }
  _addonsSkillsClientsText = addonsSkillsClientsText(base, served);
  const out = $("#addons-skills-clients-out");
  if (out) out.textContent = _addonsSkillsClientsText;
  $("#addons-skills-clients-modal")?.classList.remove("hidden");
}
function addonsDownloadSkillsClients() {
  if (!_addonsSkillsClientsText) return;
  const blob = new Blob([_addonsSkillsClientsText], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "farm-skills-clients.md";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
on("#addons-skills-clients-btn", "click", addonsShowSkillsClients);
on("#addons-skills-copy-scoped", "click", async () => {
  try {
    if (!_skillsScopedUrl) {
      const r = await api("GET", "/api/addons/skills");
      _skillsScopedUrl = r.skills_plain_scoped_url ||
        (r.skills_scoped_url ? (location.origin + r.skills_scoped_url) : null);
    }
    if (!_skillsScopedUrl) { toast("scoped URL unavailable", "bad"); return; }
    await copyText(_skillsScopedUrl);
    toast("scoped skills URL copied", "ok");
  } catch (e) { toast(e.message, "bad"); }
});
on("#addons-skills-clients-close", "click", () => $("#addons-skills-clients-modal")?.classList.add("hidden"));
on("#addons-skills-clients-backdrop", "click", () => $("#addons-skills-clients-modal")?.classList.add("hidden"));
on("#addons-skills-clients-copy", "click", () => copyText(_addonsSkillsClientsText));
on("#addons-skills-clients-download", "click", addonsDownloadSkillsClients);
on("#addons-agents-create", "click", addonsCreateAgent);
on("#addons-agents-refresh", "click", loadAddonsAgents);
on("#addons-agent-edit-save", "click", saveAddonsAgentModel);
document.querySelectorAll("[data-agent-modal-close]").forEach(b => { b.addEventListener("click", () => { document.querySelectorAll("#addons-agent-view-modal, #addons-agent-edit-modal").forEach(m => { m.classList.add("hidden"); m.setAttribute("aria-hidden", "true"); }); _addonsEditing = null; }); });
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if ($("#addons-agent-edit-modal")?.classList.contains("hidden") === false) { $("#addons-agent-edit-modal").classList.add("hidden"); _addonsEditing = null; } if ($("#addons-agent-view-modal")?.classList.contains("hidden") === false) { $("#addons-agent-view-modal").classList.add("hidden"); } });
on("#addons-agents-export", "click", addonsExportAgents);
on("#addons-agents-copy-url", "click", async () => {
  const url = $("#addons-agents-serve-url")?.value || "";
  try { await copyText(url); toast("copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#addons-skills-export", "click", addonsExportSkills);
function _curatorProposalHtml(p) {
  const kind = p.kind || "";
  const slugs = p.slugs || [];
  const sug = p.suggested || {};
  const sid = escHtml(p.id || "");
  let extra = "";
  if (kind === "metadata") {
    if (sug.description) {
      extra += `<div class="hint" style="margin-top:4px"><b>Suggested:</b> ${escHtml(sug.description)}</div>`;
    }
    extra += '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">';
    if (sug.description && slugs[0]) {
      extra += `<button type="button" class="small" data-curator-act="description" data-slug="${escHtml(slugs[0])}" data-text="${escHtml(sug.description)}"><i class="fa-solid fa-check"></i> Apply description</button>`;
    }
    if (slugs[0]) {
      extra += `<button type="button" class="small" data-curator-act="view" data-slug="${escHtml(slugs[0])}"><i class="fa-solid fa-eye"></i> View</button>`;
    }
    extra += "</div>";
  } else if (kind === "duplicate") {
    const archive = sug.archive || slugs[1] || "";
    extra += '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center">';
    extra += `<select data-curator-archive-for="${sid}" title="Which duplicate to archive">`
      + slugs.map((x) => `<option value="${escHtml(x)}"${x === archive ? " selected" : ""}>Archive ${escHtml(x)}</option>`).join("")
      + "</select>";
    extra += `<button type="button" class="small danger" data-curator-act="archive-select" data-id="${sid}"><i class="fa-solid fa-trash"></i> Archive selected</button>`;
    slugs.forEach((x) => {
      extra += `<button type="button" class="small" data-curator-act="view" data-slug="${escHtml(x)}"><i class="fa-solid fa-eye"></i> ${escHtml(x)}</button>`;
    });
    extra += "</div>";
  } else if (kind === "stale") {
    extra += '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">';
    if (slugs[0]) {
      extra += `<button type="button" class="small" data-curator-act="touch" data-slug="${escHtml(slugs[0])}"><i class="fa-solid fa-rotate"></i> Mark reviewed</button>`;
      extra += `<button type="button" class="small danger" data-curator-act="archive" data-slug="${escHtml(slugs[0])}"><i class="fa-solid fa-trash"></i> Archive</button>`;
      extra += `<button type="button" class="small" data-curator-act="view" data-slug="${escHtml(slugs[0])}"><i class="fa-solid fa-eye"></i> View</button>`;
    }
    extra += "</div>";
  }
  return `<div class="skill-card" style="margin-bottom:8px">
    <div class="mcp-row">
      <div class="addon-hero-icon" style="width:34px;height:34px;font-size:15px"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
      <div style="flex:1;min-width:0">
        <div class="mcp-row" style="gap:8px;flex-wrap:wrap">
          <b>${escHtml(p.title || "")}</b>
          <span class="addon-chip">${escHtml(kind)}</span>
          <span class="hint">${escHtml(slugs.join(", "))}</span>
        </div>
        <div class="hint" style="margin-top:2px">${escHtml(p.detail || "")}</div>
        ${extra}
      </div>
    </div>
  </div>`;
}

function renderCurator(proposals) {
  const host = $("#addons-skills-curator");
  if (!host) return;
  if (!proposals.length) {
    host.innerHTML = '<span class="hint">No proposals — skills look clean.</span>';
    return;
  }
  host.innerHTML = proposals.map(_curatorProposalHtml).join("");
  host.querySelectorAll("[data-curator-act]").forEach((b) => {
    b.onclick = async () => {
      const act = b.dataset.curatorAct;
      const slug = b.dataset.slug || "";
      try {
        if (act === "view") { addonsSkillView(slug); return; }
        if (act === "description") {
          if (!await uiConfirm(`Apply the suggested description to '${slug}'?`)) return;
          await api("POST", `/api/addons/skills/${encodeURIComponent(slug)}/description`,
                    { description: b.dataset.text || "" });
          toast("Description updated", "ok");
        } else if (act === "touch") {
          await api("POST", `/api/addons/skills/${encodeURIComponent(slug)}/touch`, {});
          toast("Marked reviewed", "ok");
        } else if (act === "archive") {
          if (!await uiConfirm(`Archive skill '${slug}'? This deletes it.`)) return;
          await api("DELETE", `/api/addons/skills/${encodeURIComponent(slug)}`);
          toast("Skill archived", "ok");
        } else if (act === "archive-select") {
          const id = b.dataset.id || "";
          const sel = host.querySelector(`select[data-curator-archive-for="${id}"]`);
          const victim = sel ? sel.value : "";
          if (!victim) return;
          if (!await uiConfirm(`Archive skill '${victim}'? This deletes it.`)) return;
          await api("DELETE", `/api/addons/skills/${encodeURIComponent(victim)}`);
          toast("Skill archived", "ok");
        }
        await loadAddonsSkills();
        await runCuratorScan();
      } catch (e) { toast("Curator action failed: " + (e.message || e), "bad"); }
    };
  });
}

async function runCuratorScan() {
  const host = $("#addons-skills-curator");
  if (host) host.innerHTML = '<span class="hint">scanning…</span>';
  try {
    const r = await api("POST", "/api/addons/skills/curator/scan");
    renderCurator(r.proposals || []);
  } catch (e) {
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  }
}
on("#addons-skills-curator-scan", "click", runCuratorScan);
on("#addons-skills-custom", "click", () => {
  const m = $("#addons-skill-create-msg"); if (m) m.textContent = "";
  $("#addons-skill-create-modal")?.classList.remove("hidden");
});
on("#addons-skill-create-close", "click", () => $("#addons-skill-create-modal")?.classList.add("hidden"));
on("#addons-skill-create-backdrop", "click", () => $("#addons-skill-create-modal")?.classList.add("hidden"));
on("#addons-skill-create-save", "click", addonsCreateSkill);
on("#addons-skill-view-close", "click", () => $("#addons-skill-view-modal")?.classList.add("hidden"));
on("#addons-skill-view-backdrop", "click", () => $("#addons-skill-view-modal")?.classList.add("hidden"));
on("#addons-skill-view-copy", "click", async () => {
  try { await copyText(_addonsSkillViewText); toast("copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#addons-skill-view-download", "click", () => {
  if (!_addonsSkillViewText) return;
  const blob = new Blob([_addonsSkillViewText], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "SKILL.md";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
});
on("#addons-skill-view-delete", "click", async () => {
  if (!_addonsSkillViewSlug) return;
  if (!await uiConfirm(`Delete skill '${_addonsSkillViewSlug}'?`)) return;
  try {
    await api("DELETE", `/api/addons/skills/${encodeURIComponent(_addonsSkillViewSlug)}`);
    $("#addons-skill-view-modal")?.classList.add("hidden");
    toast("deleted", "ok");
    loadAddonsSkills();
  } catch (e) { toast(e.message, "bad"); }
});


/* ---- Skills index: all skills via server-side pagination/search ---- */
let _skillsPage = 1;
let _skillsPageSize = 20;
let _skillsTotal = 0;
let _skillsBusy = false;
let _skillsBuildTimer = null;
let _skillsCategoriesLoaded = false;

function _skillsFilters() {
  return {
    q: ($("#addons-skills-reg-q")?.value || "").trim(),
    verified: !!$("#addons-skills-verified")?.checked,
    category: $("#addons-skills-cat")?.value || "",
  };
}

function _skillsPageParams(page) {
  const f = _skillsFilters();
  const p = new URLSearchParams({
    q: f.q, page: String(page), per_page: String(_skillsPageSize),
    verified: f.verified ? "true" : "false",
  });
  if (f.category) p.set("category", f.category);
  return p;
}

function renderSkillsIndexStatus(st) {
  const count = $("#addons-skills-reg-count");
  if (!count) return;
  if (st.building) {
    count.textContent = `building full index… ${st.done_files}/${st.total_files} sitemaps · ${Number(st.count).toLocaleString()} skills so far`;
  } else if (st.error) {
    count.textContent = `index error: ${st.error}`;
  } else if (st.count) {
    count.textContent = `${Number(st.count).toLocaleString()} skills indexed`;
  } else {
    count.textContent = "skills index not built";
  }
}

function scheduleSkillsIndexPoll() {
  clearTimeout(_skillsBuildTimer);
  _skillsBuildTimer = setTimeout(async () => {
    try {
      const st = await api("GET", "/api/addons/skills/index/status");
      renderSkillsIndexStatus(st);
      if (st.building) { scheduleSkillsIndexPoll(); return; }
      if (st.error) { addonsSkillsMsg("Index build failed: " + st.error, "bad"); return; }
      loadSkillCategories();
      loadSkillsIndexPage(1);
    } catch (_) {
      scheduleSkillsIndexPoll();
    }
  }, 2000);
}

async function loadSkillsIndex() {
  try {
    const st = await api("GET", "/api/addons/skills/index/status");
    renderSkillsIndexStatus(st);
    if (st.count === 0 && !st.building) {
      try {
        await api("POST", "/api/addons/skills/index/build");
        toast("building full skills index in the background…", "info", 8000);
      } catch (e) {
        addonsSkillsMsg("Index not built: " + e.message, "bad");
        return;
      }
    }
    if (st.building || st.count === 0) {
      scheduleSkillsIndexPoll();
    } else {
      loadSkillCategories();
      loadSkillsIndexPage(1);
    }
  } catch (e) {
    addonsSkillsMsg(e.message, "bad");
  }
}

async function loadSkillsIndexPage(page) {
  if (_skillsBusy) return;
  _skillsBusy = true;
  const host = $("#addons-skills-reg-results");
  if (host && page === 1) host.innerHTML = '<span class="hint">loading skills…</span>';
  try {
    const r = await api("GET", "/api/addons/skills/index?" +
                        _skillsPageParams(page).toString());
    _skillsTotal = r.total || 0;
    _skillsPage = r.page || page;
    renderSkillsIndexPage(r.items || []);
  } catch (e) {
    if (host) host.innerHTML = `<span class="status-bad">${escHtml(_friendlyError(e))}</span>`;
  } finally {
    _skillsBusy = false;
  }
}

function renderSkillsIndexPage(items) {
  const host = $("#addons-skills-reg-results");
  if (!host) return;
  host.innerHTML = items.map(it => {
    const badges = [it.source, it.verified ? "verified" : "", it.category || ""]
      .filter(Boolean)
      .map(x => `<span class="serving-ind">${escHtml(x)}</span>`).join(" ");
    return `<div class="server-chip" style="display:block; margin-bottom:6px; padding:8px 10px">
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap">
        <b>${escHtml(it.name || it.slug)}</b>
        <span class="hint">${escHtml(it.slug || "")}</span>
        ${badges}
        <span style="flex:1"></span>
        ${it.raw_url ? `<button class="small" data-skill-install-url="${escHtml(it.raw_url)}" data-skill-install-name="${escHtml(it.name || it.slug)}">Install</button>` : '<span class="hint">no install URL</span>'}
        ${it.page_url ? `<a class="small" href="${escHtml(it.page_url)}" target="_blank" rel="noopener">open</a>` : ""}
      </div>
      <div class="hint" style="margin-top:4px">${escHtml((it.description || "").slice(0, 300))}</div>
    </div>`;
  }).join("") || '<span class="hint">no matching skills</span>';
  host.querySelectorAll("[data-skill-install-url]").forEach(b => {
    b.onclick = () => addonsInstallRegistry(b.dataset.skillInstallUrl,
                                           b.dataset.skillInstallName);
  });
  const count = $("#addons-skills-reg-count");
  const total = _skillsTotal;
  const size = _skillsPageSize;
  const start = total ? (_skillsPage - 1) * size + 1 : 0;
  const end = total ? Math.min(start + size - 1, total) : 0;
  if (count) {
    count.textContent = total
      ? `${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()} skills`
      : "0 skills";
  }
  renderSkillsIndexPager(Math.max(1, Math.ceil(total / size)));
}

function renderSkillsIndexPager(pages) {
  const host = $("#addons-skills-reg-pager");
  if (!host) return;
  const cur = _skillsPage;
  const nums = [];
  const push = (n) => { if (!nums.includes(n)) nums.push(n); };
  push(1);
  for (let n = cur - 2; n <= cur + 2; n++) if (n >= 1 && n <= pages) push(n);
  push(pages);
  nums.sort((a, b) => a - b);
  const bits = [];
  bits.push(`<button class="small" data-sk-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>Prev</button>`);
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) bits.push('<span class="hint">…</span>');
    bits.push(`<button class="small" data-sk-page="${n}" ${n === cur ? 'style="background:var(--accent-dim);color:var(--accent);border-color:var(--accent)"' : ""}>${n.toLocaleString()}</button>`);
    prev = n;
  }
  bits.push(`<button class="small" data-sk-page="${cur + 1}" ${cur >= pages ? "disabled" : ""}>Next</button>`);
  host.innerHTML = bits.join("");
  host.querySelectorAll("[data-sk-page]").forEach(b => {
    b.onclick = () => {
      const n = Number(b.dataset.skPage);
      if (!n || n < 1 || n > pages) return;
      loadSkillsIndexPage(n);
    };
  });
}

async function loadSkillCategories() {
  if (_skillsCategoriesLoaded) return;
  try {
    const r = await api("GET", "/api/addons/skills/index/categories");
    const sel = $("#addons-skills-cat");
    if (sel) {
      const cur = sel.value;
      sel.innerHTML = '<option value="">all categories</option>' +
        (r.categories || []).map(c => `<option>${escHtml(c)}</option>`).join("");
      if ((r.categories || []).includes(cur)) sel.value = cur;
    }
    _skillsCategoriesLoaded = true;
  } catch (_) {}
}

async function addonsInstallRegistry(url, name) {
  if (!url) return;
  addonsSkillsMsg(`installing ${name || url}…`);
  try {
    const r = await api("POST", "/api/addons/skills/install", { url });
    const errs = r.errors || [];
    addonsSkillsMsg(
      `installed: ${(r.installed || []).join(", ") || "none"}` +
      (errs.length ? " · errors: " + errs.join("; ") : ""),
      errs.length ? "bad" : "");
    loadAddonsSkills();
  } catch (e) {
    addonsSkillsMsg(e.message, "bad");
  }
}

const _skillsApplyDebounced = (() => {
  let t = null;
  return () => { clearTimeout(t); t = setTimeout(() => loadSkillsIndexPage(1), 200); };
})();
on("#addons-skills-reg-q", "input", _skillsApplyDebounced);
on("#addons-skills-verified", "change", () => loadSkillsIndexPage(1));
on("#addons-skills-cat", "change", () => loadSkillsIndexPage(1));
on("#addons-skills-pagesize", "change", () => {
  _skillsPageSize = Number($("#addons-skills-pagesize")?.value) || 20;
  loadSkillsIndexPage(1);
});
const _ADDONS_TEXT_HINT = 'Hand this to your AI. Replace <code>&lt;farm-key&gt;</code> with an access key.';
function _setAddonsTextHint(text) {
  const h = $("#addons-text-hint");
  if (!h) return;
  if (!text) { h.hidden = true; h.textContent = ""; return; }
  h.hidden = false;
  h.textContent = text;
}
function showAddonsTextModal(title, text, hint) {
  const m = $("#addons-text-modal");
  if (m && m.parentElement !== document.body) document.body.appendChild(m);
  const t = $("#addons-text-title");
  if (t) t.innerHTML = '<i class="fa-solid fa-code"></i> ' + escHtml(title);
  const o = $("#addons-text-out");
  if (o) { o.style.whiteSpace = "pre-wrap"; o.textContent = text || ""; }
  const h = $("#addons-text-hint");
  if (h) {
    if (hint === undefined) { h.hidden = false; h.innerHTML = _ADDONS_TEXT_HINT; }
    else if (!hint) { h.hidden = true; h.textContent = ""; }
    else { h.hidden = false; h.textContent = hint; }
  }
  if (m) m.classList.remove("hidden");
}
on("#addons-text-close", "click", () => $("#addons-text-modal")?.classList.add("hidden"));
on("#addons-text-backdrop", "click", () => $("#addons-text-modal")?.classList.add("hidden"));
on("#addons-text-copy", "click", async () => {
  const o = $("#addons-text-out");
  if (!o) return;
  try { await copyText(o.textContent); toast("copied", "ok"); }
  catch (_) { toast("clipboard unavailable", "bad"); }
});
on("#qdrant-clients-btn", "click", async () => {
  try {
    const r = await api("GET", "/api/addons/qdrant/client-config");
    showAddonsTextModal("Qdrant client config (proxy only)", r.text);
  } catch (e) { toast(e.message, "bad"); }
});
on("#qdrant-uninstall", "click", async () => {
  if (!await uiConfirm("Uninstall Qdrant (remove container)? Data on the storage path is preserved.")) return;
  try {
    const r = await api("POST", "/api/addons/qdrant/uninstall");
    toast(r.ok ? "Qdrant uninstalled (data kept)" : "Uninstall failed", r.ok ? "ok" : "bad");
    loadAddonsRag();
  } catch (e) { toast(e.message, "bad"); }
});

on("#addons-skills-reg-refresh", "click", () => loadSkillsIndexPage(_skillsPage));

// ---------- Farm Addons: Memory (hub) ----------
async function refreshMemoryNavVisibility() {
  try {
    const a = await api("GET", "/api/addons/memory/access");
    const btn = document.querySelector('nav button[data-tab="addons-rag"]');
    const show = !!a.show;
    if (btn) btn.style.display = show ? "" : "none";
    if (!show && btn && btn.classList.contains("active")) {
      document.querySelector('nav button[data-tab="dashboard"]')?.click();
    }
  } catch (_) {}
}
setTimeout(refreshMemoryNavVisibility, 900);

function _memPill(text, tone) {
  const rgb = tone === "ok" ? "52,211,153" : tone === "warn" ? "251,191,36" : "148,163,184";
  return `<span style="display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:.78em;background:rgba(${rgb},.13);color:rgb(${rgb});border:1px solid rgba(${rgb},.35)"><span style="width:7px;height:7px;border-radius:50%;background:rgb(${rgb})"></span>${escHtml(text)}</span>`;
}
function _memChip(text) {
  return `<span style="display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:.78em;background:var(--surface);border:1px solid var(--border-soft);color:var(--muted)">${escHtml(text)}</span>`;
}
function _memStat(label, value, icon) {
  return `<div class="mem-stat"><i class="fa-solid ${icon}" style="color:var(--accent);font-size:16px"></i><div><div class="hint" style="line-height:1.1">${escHtml(label)}</div><div class="v">${escHtml(String(value))}</div></div></div>`;
}
function _memHubCard(o) {
  const open = o.open ? ` data-memory-open="${o.open}"` : "";
  return `<div class="card mem-card"${open} style="margin:0; padding:16px; cursor:${o.open ? "pointer" : "default"}; display:flex; flex-direction:column; gap:12px; min-height:176px">` +
    `<div style="display:flex; align-items:flex-start; gap:12px">` +
    `<div style="width:42px; height:42px; border-radius:12px; display:flex; align-items:center; justify-content:center; font-size:18px; background:var(--accent-dim); color:var(--accent); flex:0 0 auto"><i class="fa-solid fa-${o.icon}"></i></div>` +
    `<div style="flex:1; min-width:0"><div style="font-weight:650; font-size:1.02em">${escHtml(o.title)}</div><div class="hint" style="margin-top:2px">${escHtml(o.desc || "")}</div></div>` +
    (o.open ? `<i class="fa-solid fa-chevron-right" style="opacity:.4; margin-top:12px"></i>` : "") +
    `</div>` +
    `<div style="display:flex; flex-wrap:wrap; gap:6px">${_memPill(o.status, o.tone || "ok")}${(o.chips || []).map(_memChip).join("")}</div>` +
    `<div class="hint" style="margin-top:auto; padding-top:10px; border-top:1px solid var(--border-soft); display:flex; align-items:center; justify-content:space-between; gap:8px"><span>${escHtml(o.note || "")}</span>${o.open ? `<span style="color:var(--accent); white-space:nowrap; font-weight:600">Open →</span>` : ""}</div>` +
    `</div>`;
}

async function loadMemoryHub() {
  const hub = $("#memory-hub");
  if (hub) hub.style.display = "";
  document.querySelectorAll("[id^='memory-panel-']").forEach(el => { el.style.display = "none"; });
  document.querySelectorAll("[data-memory-back]").forEach(b => {
    if (b._memBound) return;
    b._memBound = true;
    b.addEventListener("click", loadMemoryHub);
  });
  const host = $("#memory-options");
  const statsHost = $("#memory-hub-stats");
  if (host) host.innerHTML = '<span class="hint">loading…</span>';
  if (statsHost) statsHost.innerHTML = "";
  try {
    const [rag, cols, graphs, acc, brain] = await Promise.all([
      api("GET", "/api/addons/rag/providers").catch(() => ({ providers: [] })),
      api("GET", "/api/addons/qdrant/collections").catch(() => ({ collections: [] })),
      api("GET", "/api/addons/graph/providers").catch(() => ({ providers: [] })),
      api("GET", "/api/addons/memory/access").catch(() => ({ qdrant: false, obsidian: false, admin: false })),
      api("GET", "/api/assistant/brain").catch(() => ({})),
    ]);
    const q = (rag.providers || []).find(p => p.id === "qdrant") || {};
    const o = (graphs.providers || []).find(p => p.id === "obsidian") || {};
    const nCols = (cols.collections || []).length;
    const accQ = !!acc.qdrant, accO = !!acc.obsidian;
    const obsAllowed = accO && o.allowed !== false && !!o.id;
    const obsReady = obsAllowed && !!o.running;
    let nNotes = null;
    if (obsReady) {
      try {
        const nn = await api("GET", "/api/addons/graph/obsidian/notes3d");
        nNotes = (nn.points || []).length;
      } catch (_) {}
    }
    const brainOk = !!(brain && brain.memory);
    const brainActive = brainOk && (((brain.memory.active) || 0) > 0
      || ((brain.memory.episodes) || 0) > 0);
    if (statsHost) {
      const running = (q.running ? 1 : 0) + (obsReady ? 1 : 0);
      statsHost.innerHTML = [
        _memStat("Providers running", running, "fa-server"),
        _memStat("Qdrant collections", accQ ? nCols : "—", "fa-database"),
        _memStat("Obsidian notes", nNotes == null ? "—" : nNotes, "fa-file-lines"),
        _memStat("Harness brain", brainOk ? (brain.memory.active || 0) : "n/a", "fa-brain"),
        _memStat("Episodes", brainOk ? (brain.memory.episodes || 0) : "n/a", "fa-clock-rotate-left"),
      ].join("");
    }
    const cards = [];
    if (accQ) cards.push(_memHubCard({
      open: "rag", icon: "database", title: "RAG", desc: "Qdrant vector store",
      status: q.running ? "running" : (q.installed ? "stopped" : "not installed"),
      tone: q.running ? "ok" : (q.installed ? "warn" : "bad"),
      chips: [nCols + " collection(s)"].concat(q.running ? ["Docker"] : []),
      note: "Install / manage Qdrant and collections."
    }));
    if (obsAllowed) cards.push(_memHubCard({
      open: "graph", icon: "sitemap", title: "Graph", desc: "Obsidian vault",
      status: o.running ? "running" : (o.installed ? "stopped" : "not installed"),
      tone: o.running ? "ok" : (o.installed ? "warn" : "bad"),
      chips: (o.running ? ["vault linked"] : ["not running"]).concat(nNotes != null ? [nNotes + " notes"] : []),
      note: "Obsidian provider and client config."
    }));
    const hasSrc = (nCols > 0) || obsReady || brainActive;
    cards.push(_memHubCard({
      icon: "brain", title: "Harness brain", desc: "File-first memory (per user)",
      status: brainOk ? "file-backed" : "API unavailable",
      tone: brainOk ? "ok" : "warn",
      chips: brainOk
        ? [`${brain.memory.active || 0} facts`, `${brain.memory.episodes || 0} episodes`]
        : ["restart UI / check Assistant access"],
      note: brainOk ? "Manage in Harness → Settings → Memory."
        : "The file store is local; the brain API isn't loaded on this process."
    }));
    if (accQ || accO) cards.push(_memHubCard({
      open: "viz", icon: "share-nodes", title: "Memory Visualize", desc: "3D Points + Brain",
      status: hasSrc ? "ready" : "no sources",
      tone: hasSrc ? "ok" : "warn",
      chips: [nCols + " Qdrant"].concat(obsReady ? ["Obsidian"] : [])
        .concat(brainActive ? ["Harness brain"] : []).concat(["Points", "Brain"]),
      note: "Explore collections/notes/brain; live activity fires regions."
    }));
    if (!cards.length) {
      if (host) host.innerHTML = '<span class="hint">No memory access for this key.</span>';
      return;
    }
    if (host) {
      host.innerHTML = cards.join("");
      host.querySelectorAll("[data-memory-open]").forEach(c => {
        c.addEventListener("click", () => openMemoryPanel(c.dataset.memoryOpen));
      });
    }
  } catch (e) { if (host) host.textContent = _friendlyError(e); }
}

on("#memory-hub-refresh", "click", () => loadMemoryHub());

function openMemoryPanel(id) {
  const hub = $("#memory-hub");
  if (hub) hub.style.display = "none";
  document.querySelectorAll("[id^='memory-panel-']").forEach(el => { el.style.display = "none"; });
  const panel = $(`#memory-panel-${id}`);
  if (panel) panel.style.display = "";
  if (id === "rag") loadRagProviders();
  if (id === "graph") loadMemoryGraph();
  if (id === "viz") loadVizCollections();
}


async function loadMemoryGraph() {
  const host = $("#memory-graph-providers");
  const st = $("#memory-graph-status");
  if (host) host.textContent = "loading…";
  try {
    const r = await api("GET", "/api/addons/graph/providers");
    const ps = (r.providers || []).filter(p => p.allowed !== false);
    if (st) st.textContent = ps.length + (ps.length === 1 ? " provider" : " providers");
    if (!host) return;
    if (!ps.length) {
      host.innerHTML = '<span class="hint">No graph providers installed yet.</span>';
      return;
    }
    host.innerHTML = ps.map(p =>
      `<div class="card" data-graph-open="${p.id}" style="margin:0 0 8px; padding:12px; border:1px solid var(--border-soft); cursor:pointer">` +
      `<div style="display:flex; align-items:center; gap:10px"><i class="fa-solid fa-diagram-project" style="color:var(--accent)"></i>` +
      `<b>${p.name}</b><i class="fa-solid fa-chevron-right" style="margin-left:auto; opacity:.55"></i></div>` +
      `<div class="hint" style="margin-top:4px">${p.description || ""}</div></div>`
    ).join("");
    host.querySelectorAll("[data-graph-open]").forEach(b =>
      b.addEventListener("click", () => openGraphProvider(b.dataset.graphOpen)));
  } catch (e) { if (host) host.textContent = _friendlyError(e); }
}

async function openGraphProvider(id) {
  const host = $("#memory-graph-providers");
  if (!host) return;
  host.innerHTML = "loading…";
  const enc = encodeURIComponent(id);
  try {
    const st = await api("GET", `/api/addons/graph/${enc}/status`);
    let cfg = {};
    try { cfg = await api("GET", `/api/addons/graph/${enc}/config`); } catch (_) {}
    host.innerHTML =
      `<button class="small" id="graph-back" style="margin-bottom:8px"><i class="fa-solid fa-arrow-left"></i> Providers</button>` +
      `<div class="card" style="margin:0; padding:12px; border:1px solid var(--border-soft)">` +
      `<div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap">` +
      `<b>${escHtml(id)}</b>` +
      `<span class="serving-ind">${st.running ? "running" : (st.installed ? "stopped" : "not installed")}</span>` +
      `<span class="hint">${escHtml(st.os || "")}</span></div>` +
      `<div class="row" style="gap:6px; margin-top:8px; flex-wrap:wrap">` +
      (!st.installed ? `<button class="small" data-graph-act="install"><i class="fa-solid fa-download"></i> Install</button>` : "") +
      (st.installed && !st.running ? `<button class="small" data-graph-act="start"><i class="fa-solid fa-play"></i> Start</button>` : "") +
      (st.running ? `<button class="small" data-graph-act="stop"><i class="fa-solid fa-stop"></i> Stop</button>` : "") +
      `<button class="small" data-graph-client><i class="fa-solid fa-code"></i> Client config</button>` +
      (st.installed ? `<button class="small danger" data-graph-act="uninstall"><i class="fa-solid fa-trash"></i> Uninstall</button>` : "") +
      `</div>` +
      `<div class="row" style="gap:8px; margin-top:10px; flex-wrap:wrap">` +
      `<label style="flex:1; min-width:220px">Vault dir <input id="graph-cfg-vault" value="${escHtml(st.vault_dir || "")}" style="width:100%"></label>` +
      `<label>REST port <input id="graph-cfg-port" type="number" value="${st.rest_port || 27124}" style="width:110px"></label>` +
      `<label>Insecure port <input id="graph-cfg-insecure" type="number" value="${st.insecure_port || 27123}" style="width:110px"></label>` +
      `<label>API key <input id="graph-cfg-key" type="text" placeholder="(set — blank keep)" style="width:200px"></label></div>` +
      `<div class="row" style="gap:8px; margin-top:8px">` +
      `<button class="small" id="graph-cfg-save"><i class="fa-solid fa-floppy-disk"></i> Save</button>` +
      `<span id="graph-msg" class="hint"></span></div>` +
      `</div>`;
    $("#graph-back").onclick = () => loadMemoryGraph();
    host.querySelectorAll("[data-graph-act]").forEach(b => {
      b.onclick = async () => {
        const act = b.dataset.graphAct;
        if (act === "uninstall" && !await uiConfirm("Uninstall Obsidian (remove app files)? The vault is preserved.")) return;
        try {
          const r = await api("POST", `/api/addons/graph/${enc}/${act}`);
          toast(`${act}: ${r.ok ? "ok" : (r.error || "failed")}`, r.ok ? "ok" : "bad");
          openGraphProvider(id);
        } catch (e) { toast(e.message, "bad"); }
      };
    });
    const gclient = host.querySelector("[data-graph-client]");
    if (gclient) gclient.onclick = async () => {
      try {
        const r = await api("GET", `/api/addons/graph/${enc}/client-config`);
        showAddonsTextModal(id + " client config", r.text);
      } catch (e) { toast(e.message, "bad"); }
    };
    const save = $("#graph-cfg-save");
    if (save) save.onclick = async () => {
      const body = {
        vault_dir: $("#graph-cfg-vault")?.value,
        rest_port: Number($("#graph-cfg-port")?.value) || undefined,
        insecure_port: Number($("#graph-cfg-insecure")?.value) || undefined,
      };
      const k = $("#graph-cfg-key")?.value;
      if (k) body.api_key = k;
      Object.keys(body).forEach(x => { if (body[x] === "" || body[x] === undefined) delete body[x]; });
      try {
        await api("PATCH", `/api/addons/graph/${enc}/config`, body);
        const m = $("#graph-msg"); if (m) m.textContent = "Saved";
        toast("Obsidian config saved", "ok");
      } catch (e) { toast(e.message, "bad"); }
    };
  } catch (e) { host.textContent = e.message; }
}


async function loadVizCollections() {
  const list = $("#memory-viz-list");
  const st = $("#memory-viz-status");
  if (list) list.textContent = "loading…";
  try {
    const r = await api("GET", "/api/addons/qdrant/collections");
    const names = r.collections || [];
    let obs = false;
    try {
      const g = await api("GET", "/api/addons/graph/providers");
      const o = (g.providers || []).find(p => p.id === "obsidian");
      obs = !!(o && o.running && o.allowed !== false);
    } catch (_) {}
    let brain = false;
    let brainErr = "";
    try {
      const b = await api("GET", "/api/assistant/brain");
      brain = !!(b && b.memory);
      if (!brain) brainErr = "no brain data";
    } catch (e) { brainErr = (e && e.message) || "unavailable"; }
    const palette = _vizPalette();
    let html = "";
    names.forEach((n, i) => {
      const color = palette[i % palette.length];
      html += `<label class="hw-chip" style="display:flex; align-items:center; gap:8px; padding:6px 8px; margin:0 0 6px; cursor:pointer; width:100%">
        <input type="checkbox" data-viz-coll="${escHtml(n)}" checked>
        <span style="width:10px; height:10px; border-radius:50%; background:${color}; box-shadow:0 0 8px ${color}"></span>
        <span style="flex:1; overflow-wrap:anywhere">${escHtml(n)}</span></label>`;
    });
    if (obs) {
      const color = palette[names.length % palette.length];
      html += `<label class="hw-chip" style="display:flex; align-items:center; gap:8px; padding:6px 8px; margin:0 0 6px; cursor:pointer; width:100%">
        <input type="checkbox" data-viz-obs="1" checked>
        <span style="width:10px; height:10px; border-radius:50%; background:${color}; box-shadow:0 0 8px ${color}"></span>
        <span style="flex:1">Obsidian vault</span></label>`;
    }
    if (brain) {
      const color = palette[(names.length + (obs ? 1 : 0)) % palette.length];
      html += `<label class="hw-chip" style="display:flex; align-items:center; gap:8px; padding:6px 8px; margin:0 0 6px; cursor:pointer; width:100%">
        <input type="checkbox" data-viz-brain="1" checked>
        <span style="width:10px; height:10px; border-radius:50%; background:${color}; box-shadow:0 0 8px ${color}"></span>
        <span style="flex:1">Harness brain</span></label>`;
    } else if (brainErr) {
      html += `<label class="hw-chip" title="Harness brain unavailable: ${escHtml(brainErr)}" style="display:flex; align-items:center; gap:8px; padding:6px 8px; margin:0 0 6px; width:100%; opacity:.55; cursor:not-allowed">
        <input type="checkbox" disabled>
        <span style="width:10px; height:10px; border-radius:50%; background:var(--muted)"></span>
        <span style="flex:1">Harness brain <span class="hint">(unavailable)</span></span></label>`;
    }
    if (st) st.textContent = names.length + " collections" + (obs ? " + Obsidian" : "")
      + (brain ? " + Harness brain" : (brainErr ? " + brain unavailable" : ""));
    if (!list) return;
    if (!html) {
      list.innerHTML = '<span class="hint">No memory providers installed/granted.</span>';
      return;
    }
    list.innerHTML = html;
  } catch (e) { if (list) list.textContent = _friendlyError(e); }
}
function _rgba(color, a) {
  color = String(color || "").trim();
  if (color[0] === "#") {
    let h = color.slice(1);
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    const n = parseInt(h, 16);
    if (h.length === 6 && !isNaN(n)) {
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
  }
  const m = color.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1].split(",").map(x => x.trim());
    if (p.length >= 3) return `rgba(${p[0]},${p[1]},${p[2]},${a})`;
  }
  return `rgba(128,128,128,${a})`;
}

function _desat(color, amount) {
  color = String(color || "").trim();
  let r, g, b;
  if (color[0] === "#") {
    let h = color.slice(1);
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    const n = parseInt(h, 16);
    if (h.length !== 6 || isNaN(n)) return color;
    r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255;
  } else {
    const m = color.match(/rgba?\(([^)]+)\)/i);
    if (!m) return color;
    const p = m[1].split(",").map(x => parseFloat(x));
    r = p[0]; g = p[1]; b = p[2];
  }
  const L = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (c) => Math.round(c + (L - c) * amount);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

function _themeVars() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, fb) => (cs.getPropertyValue(n) || "").trim() || fb;
  return {
    bg: v("--bg", "#0b0f17"), surface: v("--surface", "#101217"),
    raised: v("--raised", "#161a21"), text: v("--text", "#e6edf7"),
    text2: v("--text-2", "#aab3c2"), muted: v("--muted", "#717b8b"),
    accent: v("--accent", "#82aaff"), ribbon: v("--ribbon", "#ad82ff"),
    border: v("--border-soft", "#303b59"),
  };
}

function _vizPalette() {
  const t = _themeVars();
  return [t.accent, t.ribbon, "#f472b6", "#34d399", "#fbbf24", "#fb7185",
          "#60a5fa", "#22d3ee", "#c084fc", "#4ade80", "#f97316", "#e879f9"];
}

// ---- click-to-focus detail panel (shared by Points + Brain visualizers) ----
let _vizExitFocus = null;
let _vizFocusEscBound = false;
let _vizFocusLastPicker = null;

function _vizBindFocusKeys() {
  if (_vizFocusEscBound) return;
  _vizFocusEscBound = true;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && _vizExitFocus) _vizExitFocus();
  });
  const exit = document.getElementById("memory-viz-focus-exit");
  if (exit) exit.addEventListener("click", () => {
    if (_vizExitFocus) _vizExitFocus();
  });
}

function _vizHideFocus() {
  _vizExitFocus = null;
  _vizFocusLastPicker = null;
  const p = document.getElementById("memory-viz-focus");
  if (p) p.style.display = "none";
}

// neighbors: [{ label, coll, onPick }]; onPick/onExit are renderer callbacks.
function _vizShowFocus({ label, coll, neighbors, onPick, onExit }) {
  _vizBindFocusKeys();
  const p = document.getElementById("memory-viz-focus");
  if (!p) return;
  p.style.display = "";
  _vizExitFocus = onExit || null;
  const title = document.getElementById("memory-viz-focus-title");
  const meta = document.getElementById("memory-viz-focus-meta");
  const list = document.getElementById("memory-viz-focus-list");
  if (title) title.textContent = label || "(untitled)";
  const n = neighbors.length;
  if (meta) {
    meta.textContent = (coll ? coll + " · " : "") +
      (n ? n + " direct connection" + (n === 1 ? "" : "s") : "no direct connections");
  }
  if (!list) return;
  if (!n) {
    list.innerHTML = '<div class="hint">This point has no links. Click another node or zoom back out.</div>';
    return;
  }
  const MAX = 80;
  list.innerHTML = neighbors.slice(0, MAX).map((nb, i) =>
    `<button class="small viz-focus-link" data-focus-idx="${i}" ` +
    `style="display:flex; align-items:center; gap:8px; width:100%; text-align:left; ` +
    `background:var(--raised); border:1px solid var(--border-soft); padding:5px 8px">` +
    `<span style="width:8px; height:8px; border-radius:50%; background:var(--accent); flex:0 0 8px"></span>` +
    `<span style="flex:1; overflow-wrap:anywhere">${escHtml(String(nb.label || "").slice(0, 120))}</span>` +
    (nb.coll ? `<span class="hint" style="flex:0 0 auto">${escHtml(nb.coll)}</span>` : "") +
    `</button>`).join("") +
    (n > MAX ? `<div class="hint">+${n - MAX} more…</div>` : "");
  list.querySelectorAll("[data-focus-idx]").forEach(btn => {
    btn.addEventListener("click", () => {
      const nb = neighbors[Number(btn.dataset.focusIdx)];
      if (nb && nb.onPick) nb.onPick();
    });
  });
}

// Build index -> [neighbour indices] from an edge list.
function _vizAdjacency(edges, N) {
  const adj = new Map();
  for (const [a, b] of edges) {
    let la = adj.get(a); if (!la) { la = []; adj.set(a, la); } la.push(b);
    let lb = adj.get(b); if (!lb) { lb = []; adj.set(b, lb); } lb.push(a);
  }
  return adj;
}

// Click-pair detection that does not depend on the native dblclick event.
// The first click starts the zoom/centre animation, so by the time a slow
// double-click (Firefox) fires, the node may have moved out from under the
// cursor and a second hit-test misses. Compare the previous click's node and
// position instead.
function _vizTapTracker() {
  let last = { i: null, x: 0, y: 0, t: 0 };
  const tap = (mx, my, pick) => {
    const now = performance.now();
    if (last.i != null && now - last.t < 500 &&
        Math.hypot(mx - last.x, my - last.y) < 14) {
      const idx = last.i;
      last = { i: null, x: 0, y: 0, t: 0 };
      return { double: true, idx };
    }
    const i = pick(mx, my);
    last = { i, x: mx, y: my, t: now };
    return { double: false, idx: i };
  };
  tap.reset = () => { last = { i: null, x: 0, y: 0, t: 0 }; };
  return tap;
}

// Small LRU-ish cache so revisiting a point (or following neighbours in the
// same document) is instant instead of refetching + rebuilding the document.
const _vizDetailCache = new Map();
function _vizCacheSet(key, val) {
  if (_vizDetailCache.size >= 60) {
    _vizDetailCache.delete(_vizDetailCache.keys().next().value);
  }
  _vizDetailCache.set(key, val);
}

// Double-click a node -> rich detail modal (payload + reconstructed document).
async function _vizOpenPoint(point) {
  if (!point) return;
  const modal = $("#memory-point-modal");
  const body = $("#memory-point-modal-body");
  const title = $("#memory-point-modal-title");
  if (!modal || !body) return;
  if (title) title.innerHTML = '<i class="fa-solid fa-magnifying-glass-chart"></i> ' +
    escHtml(String(point.label || "Memory point").slice(0, 120));
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  const coll = String(point.coll || "");
  const id = String(point.id == null ? "" : point.id);
  const cacheKey = coll + "\u0000" + id;
  const cached = _vizDetailCache.get(cacheKey);
  if (cached) { _vizRenderPointModal(cached); return; }
  body.innerHTML = '<div class="hint">Loading details…</div>';
  try {
    let args;
    if (coll === "obsidian") {
      const r = await api("GET", `/api/addons/graph/obsidian/note?path=${encodeURIComponent(id)}`);
      args = { kind: "obsidian", coll, data: r };
    } else if (coll === "brain") {
      const r = await api("GET", `/api/assistant/brain/record?id=${encodeURIComponent(id)}`);
      args = { kind: "brain", coll, data: r };
    } else {
      const r = await api("GET", `/api/addons/qdrant/collections/${encodeURIComponent(coll)}/points/${encodeURIComponent(id)}/detail`);
      args = { kind: "qdrant", coll, data: r };
    }
    _vizCacheSet(cacheKey, args);
    _vizRenderPointModal(args);
  } catch (e) {
    body.innerHTML = `<div class="hint" style="color:var(--bad,#f87171)">${escHtml(_friendlyError(e))}</div>`;
  }
}

function _vizRenderPointModal({ kind, coll, data }) {
  const body = $("#memory-point-modal-body");
  if (!body) return;
  const kv = (k, v) => (v == null || v === "")
    ? "" : `<div style="display:flex; gap:8px; margin:2px 0"><span class="hint" style="flex:0 0 110px">${escHtml(k)}</span><span style="overflow-wrap:anywhere">${escHtml(String(v))}</span></div>`;
  const pre = (txt, maxh) => `<pre class="log-box" style="white-space:pre-wrap; max-height:${maxh}; overflow:auto">${escHtml(txt || "")}</pre>`;
  let html = "";
  if (kind === "qdrant") {
    const p = data.payload || {};
    const doc = data.document;
    const hi = data.highlight;
    html += kv("collection", coll);
    html += kv("source", p.source);
    html += kv("title", p.title);
    html += kv("chunk", p.chunk_index != null ? `${(Number(p.chunk_index) | 0) + 1} / ${p.chunk_count || "?"}` : "");
    html += kv("vector", data.vector_dim ? data.vector_dim + "-d" : "");
    html += kv("point id", data.id);
    html += kv("headings", Array.isArray(p.headings) && p.headings.length ? p.headings.join(" › ") : "");
    html += `<div style="margin-top:10px"><b>Chunk at this point</b>${pre(p.text || "", "24vh")}</div>`;
    if (doc && doc.text) {
      const text = String(doc.text || "");
      let start = hi && Number.isFinite(hi.start) ? hi.start : -1;
      let end = hi && Number.isFinite(hi.end) ? hi.end : -1;
      const head = `<div style="margin-top:12px"><b>Source document</b> <span class="hint">${escHtml(doc.title || doc.source || "")} · ${escHtml(String(doc.chunks || ""))} chunks</span>`;
      if (start >= 0 && end >= start && start <= text.length) {
        end = Math.min(end, text.length);
        html += head + `<pre class="log-box" style="white-space:pre-wrap; max-height:42vh; overflow:auto">` +
          escHtml(text.slice(0, start)) +
          `<mark style="background:var(--accent-dim); color:var(--accent); padding:0 2px; border-radius:3px">` +
          escHtml(text.slice(start, end)) + `</mark>` +
          escHtml(text.slice(end)) + `</pre></div>`;
      } else {
        html += head + pre(text, "42vh") + `</div>`;
      }
    } else {
      html += `<div class="hint" style="margin-top:8px">No parent document — this point was not ingested with a doc_id.</div>`;
    }
    html += `<details style="margin-top:12px"><summary class="hint">Raw payload</summary>${pre(JSON.stringify(p, null, 2), "30vh")}</details>`;
  } else if (kind === "obsidian") {
    html += kv("note", data.path);
    html += kv("size", data.size != null ? data.size + " chars" : "");
    html += `<div style="margin-top:10px"><b>Note</b>${pre(data.text || "", "64vh")}</div>`;
  } else {
    html += kv("kind", data.kind);
    html += kv("scope", data.scope);
    html += kv("origin", data.origin);
    if (Number.isFinite(Number(data.created)) && Number(data.created) > 0) {
      html += kv("created", new Date(Number(data.created) * 1000).toLocaleString());
    }
    html += `<div style="margin-top:10px"><b>Memory</b>${pre(data.text || "", "56vh")}</div>`;
    html += `<details style="margin-top:10px"><summary class="hint">Raw record</summary>${pre(JSON.stringify(data, null, 2), "30vh")}</details>`;
  }
  body.innerHTML = html || '<div class="hint">No details.</div>';
}

(function _vizBindPointModal() {
  const close = () => {
    const m = document.getElementById("memory-point-modal");
    if (m) { m.classList.add("hidden"); m.setAttribute("aria-hidden", "true"); }
  };
  const bind = () => {
    const c = document.getElementById("memory-point-modal-close");
    const b = document.getElementById("memory-point-modal-backdrop");
    if (c) c.addEventListener("click", close);
    if (b) b.addEventListener("click", close);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind, { once: true });
  } else { bind(); }
})();

let _vizActivity = { ids: new Set(), colls: new Set(), at: 0, freshUntil: 0 };
let _vizRev = 0;
let _vizActivityTimer = null;
let _vizDataRev = null;
let _vizRerenderTimer = null;
let _vizRerendering = false;
let _vizDataStale = false;
function _scheduleVizRefresh() {
  // Data changed: append only NEW points. Never rebuild the graph here.
  _vizDataStale = true;
  if (_vizRerenderTimer) return;
  _vizRerenderTimer = setTimeout(async () => {
    _vizRerenderTimer = null;
    const canvas = document.getElementById("memory-viz-canvas");
    if (!canvas || !canvas.offsetParent) return;
    try { await runMemoryViz({ append: true }); } catch (_) {}
  }, 1500);
}
async function _vizRefreshIfStale() {
  const canvas = document.getElementById("memory-viz-canvas");
  if (!_vizDataStale || !canvas || !canvas.offsetParent) return;
  _vizDataStale = false;
  try { await runMemoryViz({ keepView: true }); } catch (_) {}
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) _vizRefreshIfStale();
});
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest('nav button[data-tab="addons-rag"]')) {
    setTimeout(_vizRefreshIfStale, 250);
  }
});

function _vizActivityActive() {
  // Light only when specific point ids were actually read/written; a
  // collection-level ping with no ids must not glow the whole graph.
  return Date.now() < _vizActivity.freshUntil && _vizActivity.ids.size > 0;
}
function stopVizActivityPolling() {
  if (_vizActivityTimer) {
    clearInterval(_vizActivityTimer);
    _vizActivityTimer = null;
  }
}

async function startVizActivityPolling() {
  if (_vizActivityTimer) clearInterval(_vizActivityTimer);
  const tick = async () => {
    if (document.hidden || !$("#tab-addons-rag")?.classList.contains("active")) return;
    try {
      const r = await api("GET", "/api/addons/qdrant/activity");
      if ((r.ids || []).length) {
        _vizActivity.ids = new Set(r.ids.map(String));
        _vizRev++;
      } else if (_vizActivity.ids.size) {
        _vizActivity.ids = new Set();
        _vizRev++;
      }
      if ((r.collections || []).length) _vizActivity.colls = new Set(r.collections);
      if ((r.ids || []).length || (r.collections || []).length) {
        const age = Math.max(0, (r.now || Date.now()) - r.last);
        // Only keep the brain "hot" while proxy reads are actually
        // happening: one poll interval plus jitter, not a long tail.
        _vizActivity.freshUntil = Date.now() + Math.max(0, 2000 - age);
      } else {
        _vizActivity.freshUntil = 0;
      }
      if (_vizDataRev === null) _vizDataRev = r.data_rev;
      else if (r.data_rev !== undefined && r.data_rev !== _vizDataRev) {
        _vizDataRev = r.data_rev;
        _scheduleVizRefresh();
      }
    } catch (e) { /* ignore */ }
  };
  tick();
  _vizActivityTimer = setInterval(tick, 1500);
}

function _drawNeuronFiring(ctx, sx, sy, act, th, glow, ts, maxDist, drawLinks,
                           realEdges) {
  if (!act.length) return;
  const tt = ts || 0;
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = th.accent;
  ctx.fillStyle = th.accent;
  if (drawLinks) {
  // links: only REAL graph edges incident to an active point.
  const links = [], seen = new Set(), A = act.length;
  const actSet = new Set(act);
  if (realEdges && realEdges.length) {
    for (const e of realEdges) {
      const ia2 = e[0], ib2 = e[1];
      if (!actSet.has(ia2) && !actSet.has(ib2)) continue;
      const key = ia2 < ib2 ? ia2 + "-" + ib2 : ib2 + "-" + ia2;
      if (seen.has(key)) continue;
      seen.add(key);
      const dx = sx[ib2] - sx[ia2], dy = sy[ib2] - sy[ia2];
      if (Math.hypot(dx, dy) <= maxDist) links.push([ia2, ib2]);
      if (links.length >= 80) break;
    }
  } else {
    for (let a = 0; a < A; a++) {
      const ia = act[a];
      let b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
      for (let b = 0; b < A; b++) {
        if (b === a) continue;
        const ib = act[b];
        const dx = sx[ia] - sx[ib], dy = sy[ia] - sy[ib];
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = b; }
        else if (d < d2) { d2 = d; b2 = b; }
      }
      for (const b of [b1, b2]) {
        if (b < 0) continue;
        const ia2 = act[a], ib2 = act[b];
        const key = ia2 < ib2 ? ia2 + "-" + ib2 : ib2 + "-" + ia2;
        if (seen.has(key)) continue;
        seen.add(key);
        const dx = sx[ib2] - sx[ia2], dy = sy[ib2] - sy[ia2];
        if (Math.hypot(dx, dy) <= maxDist) links.push([ia2, ib2]);
      }
    }
  }
  for (const [ia, ib] of links) {
    const dx = sx[ib] - sx[ia], dy = sy[ib] - sy[ia];
    ctx.globalAlpha = 0.10 * glow;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx[ia], sy[ia]); ctx.lineTo(sx[ib], sy[ib]); ctx.stroke();
    for (const off of [0, 0.5]) {
      const t = ((tt / 800 + ((ia + ib) % 11) * 0.09 + off) % 1);
      const px = sx[ia] + dx * t, py = sy[ia] + dy * t;
      ctx.globalAlpha = 0.9 * glow * (0.4 + 0.6 * Math.sin(Math.PI * t));
      ctx.beginPath(); ctx.arc(px, py, 2.0, 0, 6.2832); ctx.fill();
    }
  }
  }
  for (const i of act) {
    const ph = (i % 13) * 0.5;
    const t = ((tt / 900 + ph) % 1);
    const rr = 3 + t * 12;
    ctx.globalAlpha = (1 - t) * 0.30 * glow;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(sx[i], sy[i], rr, 0, 6.2832); ctx.stroke();
    const flash = 0.65 + 0.35 * Math.sin(tt / 110 + ph * 3);
    ctx.globalAlpha = glow * flash;
    ctx.beginPath(); ctx.arc(sx[i], sy[i], 2.2 + 1.2 * flash, 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}


function _boltLinks3D(P, act, maxD, realEdges) {
  const A = act.length, out = [], seen = new Set();
  const md2 = maxD * maxD;
  const actSet = new Set(act);
  if (realEdges && realEdges.length) {
    for (const e of realEdges) {
      const ia = e[0], ib = e[1];
      if (!actSet.has(ia) && !actSet.has(ib)) continue;
      const i3 = ia * 3, j3 = ib * 3;
      const dx = P[i3] - P[j3], dy = P[i3+1] - P[j3+1], dz = P[i3+2] - P[j3+2];
      if (dx*dx + dy*dy + dz*dz > md2) continue;
      const key = ia < ib ? ia + "-" + ib : ib + "-" + ia;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([ia, ib]);
      if (out.length >= 80) return out;
    }
    return out;
  }
  for (let a = 0; a < A; a++) {
    const ia = act[a], i3 = ia * 3;
    let b1 = -1, d1 = Infinity, b2 = -1, d2 = Infinity;
    for (let b = 0; b < A; b++) {
      if (b === a) continue;
      const ib = act[b], j3 = ib * 3;
      const dx = P[i3] - P[j3], dy = P[i3 + 1] - P[j3 + 1],
            dz = P[i3 + 2] - P[j3 + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = b; }
      else if (d < d2) { d2 = d; b2 = b; }
    }
    for (const b of [b1, b2]) {
      if (b < 0) continue;
      const ib = act[b], j3 = ib * 3;
      const dx = P[i3] - P[j3], dy = P[i3 + 1] - P[j3 + 1],
            dz = P[i3 + 2] - P[j3 + 2];
      if (dx * dx + dy * dy + dz * dz > md2) continue;
      const key = ia < ib ? ia + "-" + ib : ib + "-" + ia;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([ia, ib]);
      if (out.length >= 80) return out;
    }
  }
  return out;
}

function _drawLightning(ctx, sx, sy, act, links, th, glow, ts) {
  // Jagged bolts between precomputed active pairs; used by Brain mode.
  if (!act.length) return;
  const tt = ts || 0;
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = th.accent;
  ctx.fillStyle = th.accent;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const [ia, ib] of links) {
    const dx = sx[ib] - sx[ia], dy = sy[ib] - sy[ia];
    const len = Math.hypot(dx, dy);
    if (len < 2) continue;
    const nx = -dy / len, ny = dx / len;
    const seed = ((ia * 131 + ib * 17) % 997) / 997;
    const phase = tt / 150 + seed * 6.2832;
    const nseg = Math.max(4, Math.min(14, Math.round(len / 24)));
    const pts = [];
    for (let k = 0; k <= nseg; k++) {
      const t = k / nseg;
      const env = Math.sin(Math.PI * t);  // tapered ends
      const j = (Math.sin(phase + k * 2.7 + seed * 13) +
                 0.6 * Math.sin(phase * 1.7 + k * 5.1)) *
                (2.2 + len * 0.03) * env;
      pts.push([sx[ia] + dx * t + nx * j, sy[ia] + dy * t + ny * j]);
    }
    const stroke = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
    };
    ctx.globalAlpha = 0.16 * glow;
    ctx.lineWidth = 6;
    stroke();
    ctx.globalAlpha = (0.7 + 0.3 * Math.sin(phase * 2)) * glow;
    ctx.lineWidth = 1.5;
    stroke();
    const t = ((tt / 650 + seed) % 1);
    const k = Math.min(nseg - 1, Math.floor(t * nseg));
    const ft = t * nseg - k;
    const px = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * ft;
    const py = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * ft;
    ctx.globalAlpha = 0.9 * glow * (0.35 + 0.65 * Math.sin(Math.PI * t));
    ctx.beginPath(); ctx.arc(px, py, 1.9, 0, 6.2832); ctx.fill();
  }
  for (const i of act) {
    const ph = (i % 13) * 0.5;
    const flash = 0.5 + 0.5 * Math.sin(tt / 95 + ph * 4);
    ctx.globalAlpha = glow * flash * 0.5;
    ctx.beginPath(); ctx.arc(sx[i], sy[i], 1.4 + 1.3 * flash, 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function _vizNext(canvas, frame) {
  const id = requestAnimationFrame(frame);
  if (canvas) canvas._vizRaf = id;
  return id;
}

function _vizHash01(v, salt) {
  const str = String(v == null ? "" : v) + ":" + String(salt || 0);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}
function _vizHashInt(v, n) {
  return Math.floor(_vizHash01(v, 7) * Math.max(1, n | 0)) % Math.max(1, n | 0);
}

function renderCloud3D(canvasId, points, opts) {
  opts = opts || {};
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  let N = points.length;
  if (!N) return;
  const CAP = Math.max(N, 20000);
  if (canvas._vizRaf) { cancelAnimationFrame(canvas._vizRaf); canvas._vizRaf = 0; }
  if (canvas._vizMo) { try { canvas._vizMo.disconnect(); } catch (_) {} canvas._vizMo = null; }
  const GEN = (canvas._vizGen || 0) + 1;
  canvas._vizGen = GEN;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const rect = canvas.getBoundingClientRect();
  const w = rect.width || 800, h = rect.height || 500;
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const th = _themeVars();
  const mo = new MutationObserver(() => Object.assign(th, _themeVars()));
  mo.observe(document.documentElement,
    { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
  canvas._vizMo = mo;

  const tx = new Float32Array(CAP), ty = new Float32Array(N), tz = new Float32Array(N);
  const x0 = new Float32Array(CAP), y0 = new Float32Array(N), z0 = new Float32Array(N);
  const cx = new Float32Array(CAP), cy = new Float32Array(N), cz = new Float32Array(N);
  const col = new Array(CAP), lab = new Array(CAP);
  const idA = new Array(CAP), collA = new Array(CAP);
  const idIndex = new Map();
  for (let i = 0; i < N; i++) {
    const p = points[i];
    const _id = String(p.id != null ? p.id : i);
    idA[i] = _id;
    tx[i] = p.x; ty[i] = p.y; tz[i] = p.z;
    const u = _vizHash01(_id, 21) * 2 - 1;
    const a = _vizHash01(_id, 22) * Math.PI * 2;
    const r = 1.7 + _vizHash01(_id, 23);
    const s = Math.sqrt(1 - u * u);
    x0[i] = r * s * Math.cos(a); y0[i] = r * s * Math.sin(a); z0[i] = r * u;
    cx[i] = x0[i]; cy[i] = y0[i]; cz[i] = z0[i];
    col[i] = th.accent;
    lab[i] = p.label || "";
    collA[i] = p.coll || "";
    idIndex.set(idA[i], i);
  }
  // semantic kNN edges via 3D grid
  const CELL = 0.16, K = 2, grid = new Map();
  const gkey = (a, b, c) => a + "," + b + "," + c;
  for (let i = 0; i < N; i++) {
    const k = gkey(Math.floor(points[i].x / CELL), Math.floor(points[i].y / CELL), Math.floor(points[i].z / CELL));
    let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(i);
  }
  const edges = [], seen = new Set();
  for (let i = 0; i < N; i++) {
    const ix = Math.floor(points[i].x / CELL), iy = Math.floor(points[i].y / CELL), iz = Math.floor(points[i].z / CELL);
    const cand = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const a = grid.get(gkey(ix + dx, iy + dy, iz + dz));
      if (a) for (const j of a) if (j !== i) cand.push(j);
    }
    if (cand.length > 12) cand.sort((a, b) => {
      const da = (points[a].x - points[i].x) ** 2 + (points[a].y - points[i].y) ** 2 + (points[a].z - points[i].z) ** 2;
      const db = (points[b].x - points[i].x) ** 2 + (points[b].y - points[i].y) ** 2 + (points[b].z - points[i].z) ** 2;
      return da - db;
    });
    for (let k = 0; k < Math.min(K, cand.length); k++) {
      const j = cand[k], e = i < j ? i + "-" + j : j + "-" + i;
      if (seen.has(e)) continue; seen.add(e); edges.push([i, j]);
    }
  }
  const adj = _vizAdjacency(edges, N);
  _vizHideFocus();

  const sxA = new Float32Array(CAP), syA = new Float32Array(N), dA = new Float32Array(N);
  const view = (opts.keepView && canvas._vizView) ||
    { yaw: 0.6, pitch: -0.22, zoom: 1, hover: null };
  canvas._vizView = view;
  view.hover = null;
  const scale = Math.min(w, h) * 0.55;
  let auto = true, drag = null, raf = 0, lastT = 0, glow = 0;
  let suppressClick = false;
  let focusIdx = null, focusLast = null, focusAmt = 0, focusNeighbors = new Set();
  const FOCUS_ZOOM = 3.2;
  let actCache = [], actRev = -1;
  const t0 = performance.now();
  const entrance = (opts.entranceMs != null ? opts.entranceMs : 1400);
  const targetMs = N > 8000 ? 34 : N > 3000 ? 24 : 16;

  function frame(ts) {
    if (canvas._vizGen !== GEN) { raf = 0; mo.disconnect(); return; }
    if (!canvas.offsetParent) { raf = 0; mo.disconnect(); return; }
    if (lastT && ts - lastT < targetMs) {
      raf = _vizNext(canvas, frame); return;
    }
    const dt = Math.min(60, ts - (lastT || ts)); lastT = ts;
    if (auto) view.yaw += dt * 0.00013;
    const elapsed = ts - t0;
    const cyaw = Math.cos(view.yaw), syaw = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const dist = 3.2;
    focusAmt += ((focusIdx != null ? 1 : 0) - focusAmt) * Math.min(1, (dt || 16) / 220);
    const zEff = view.zoom * (1 + (FOCUS_ZOOM - 1) * focusAmt);
    for (let i = 0; i < N; i++) {
      const delay = Math.min(800, i * (800 / Math.max(1, N)));
      const tt = Math.max(0, Math.min(1, (elapsed - delay) / entrance));
      const e = 1 - Math.pow(1 - tt, 3);
      const ax = x0[i] + (tx[i] - x0[i]) * e;
      const ay = y0[i] + (ty[i] - y0[i]) * e;
      const az = z0[i] + (tz[i] - z0[i]) * e;
      cx[i] = ax; cy[i] = ay; cz[i] = az;
      const x1 = ax * cyaw - az * syaw;
      const z1 = ax * syaw + az * cyaw;
      const y1 = ay * cp - z1 * sp;
      const z2 = ay * sp + z1 * cp;
      const persp = dist / (dist + z2 * 0.6);
      sxA[i] = w / 2 + x1 * scale * zEff * persp;
      syA[i] = h / 2 - y1 * scale * zEff * persp;
      dA[i] = z2;
    }
    // Keep the focused node centred while zoomed (fades back on exit).
    if (focusLast != null && focusAmt > 0.001) {
      const offx = (w / 2 - sxA[focusLast]) * focusAmt;
      const offy = (h / 2 - syA[focusLast]) * focusAmt;
      for (let i = 0; i < N; i++) { sxA[i] += offx; syA[i] += offy; }
      if (focusIdx == null && focusAmt < 0.02) { focusAmt = 0; focusLast = null; }
    }
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) / 1.1);
    bg.addColorStop(0, th.surface); bg.addColorStop(1, th.bg);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const ep = Math.max(0, Math.min(1, (elapsed - 250) / 1200));
    const edgeStep = N > 12000 ? 6 : N > 6000 ? 3 : N > 3000 ? 2 : 1;
    if (edges.length && ep > 0) {
      ctx.strokeStyle = _rgba(th.text2, 0.09 * ep);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let e = 0; e < edges.length; e += edgeStep) {
        const a = edges[e][0], b = edges[e][1];
        ctx.moveTo(sxA[a], syA[a]); ctx.lineTo(sxA[b], syA[b]);
      }
      ctx.stroke();
    }

    const hotTarget = _vizActivityActive() ? 1 : 0;
    const fadeMs = hotTarget > glow ? 380 : 900;
    glow += (hotTarget - glow) * Math.min(1, (dt || 16) / fadeMs);
    const hot = glow > 0.02;
    // faint additive halo only
    const idleCol = _desat(th.accent, 0.72);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = idleCol;
    const breath = 0.9 + 0.1 * Math.sin(ts / 650);
    if (N <= 7000) {
      ctx.globalAlpha = 0.045 * ep * breath * (1 - 0.3 * glow);
      const gr = (N > 4000 ? 2.4 : 3.2) * breath;
      ctx.beginPath();
      for (let i = 0; i < N; i++) { ctx.moveTo(sxA[i] + gr, syA[i]); ctx.arc(sxA[i], syA[i], gr, 0, 6.2832); }
      ctx.fill();
    }
    // solid cores: normal blending keeps the accent hue (no white blowout)
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = idleCol;
    ctx.globalAlpha = (0.20 + 0.26 * ep) * (1 - 0.55 * glow);
    const cr = N > 6000 ? 0.9 : 1.4;
    if (N > 3500) {
      for (let i = 0; i < N; i++) {
        ctx.fillRect(sxA[i] - cr, syA[i] - cr, cr * 2, cr * 2);
      }
    } else {
      ctx.beginPath();
      for (let i = 0; i < N; i++) { ctx.moveTo(sxA[i] + cr, syA[i]); ctx.arc(sxA[i], syA[i], cr, 0, 6.2832); }
      ctx.fill();
    }
    if (hot) {
      if (actRev !== _vizRev) {
        actRev = _vizRev;
        actCache = [];
        for (const id of _vizActivity.ids) {
          const i = idIndex.get(id);
          if (i !== undefined) actCache.push(i);
        }
      }
      _drawNeuronFiring(ctx, sxA, syA, actCache, th, glow, ts, 460, false,
                        edges);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // Focused subgraph: the clicked node plus its direct neighbours.
    if (focusLast != null && focusAmt > 0.01) {
      const fa = focusAmt;
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = th.accent;
      ctx.globalAlpha = 0.55 * fa;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const [a, b] of edges) {
        const aIn = a === focusLast || focusNeighbors.has(a);
        const bIn = b === focusLast || focusNeighbors.has(b);
        if (aIn && bIn) { ctx.moveTo(sxA[a], syA[a]); ctx.lineTo(sxA[b], syA[b]); }
      }
      ctx.stroke();
      ctx.fillStyle = th.accent;
      for (const j of focusNeighbors) {
        ctx.globalAlpha = 0.85 * fa;
        ctx.beginPath(); ctx.arc(sxA[j], syA[j], 2.4, 0, 6.2832); ctx.fill();
      }
      if (focusIdx != null) {
        ctx.globalAlpha = 0.95 * fa;
        ctx.strokeStyle = th.text; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(sxA[focusIdx], syA[focusIdx], 7, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = th.accent;
        ctx.beginPath(); ctx.arc(sxA[focusIdx], syA[focusIdx], 3, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (focusIdx != null) {
        const txt = String(lab[focusIdx] || "").slice(0, 70);
        ctx.font = "12px system-ui, sans-serif";
        const tw = Math.min(430, ctx.measureText(txt).width + 18);
        let bx = sxA[focusIdx] + 10, by = syA[focusIdx] + 10;
        if (bx + tw > w) bx = w - tw - 8;
        if (by > h - 30) by = h - 34;
        ctx.fillStyle = _rgba(th.surface, 0.96);
        ctx.strokeStyle = _rgba(th.accent, 0.7);
        ctx.fillRect(bx, by, tw, 24); ctx.strokeRect(bx, by, tw, 24);
        ctx.fillStyle = th.text; ctx.textAlign = "left";
        ctx.fillText(txt, bx + 9, by + 16);
      }
    }
    if (view.hover != null && view.hover < N) {
      const i = view.hover;
      ctx.strokeStyle = th.text; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(sxA[i], syA[i], 5.5, 0, 6.2832); ctx.stroke();
      const txt = String(lab[i] || "").slice(0, 70);
      ctx.font = "12px system-ui, sans-serif";
      const tw = Math.min(430, ctx.measureText(txt).width + 18);
      let bx = sxA[i] + 10, by = syA[i] + 10;
      if (bx + tw > w) bx = w - tw - 8;
      if (by > h - 30) by = h - 34;
      ctx.fillStyle = _rgba(th.surface, 0.96);
      ctx.strokeStyle = _rgba(th.accent, 0.5);
      ctx.fillRect(bx, by, tw, 24); ctx.strokeRect(bx, by, tw, 24);
      ctx.fillStyle = th.text; ctx.textAlign = "left";
      ctx.fillText(txt, bx + 9, by + 16);
    }
    raf = _vizNext(canvas, frame);
  }

  function pickNode(mx, my) {
    let best = null, bd = 12 * 12;
    for (let i = 0; i < N; i++) {
      const dx = sxA[i] - mx, dy = syA[i] - my, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }
  function focusOn(i) {
    focusIdx = i; focusLast = i; auto = false;
    const nb = (adj.get(i) || []);
    focusNeighbors = new Set(nb);
    _vizShowFocus({
      label: lab[i] || idA[i], coll: collA[i],
      neighbors: nb.map(j => ({
        label: lab[j] || idA[j], coll: collA[j], onPick: () => focusOn(j),
      })),
      onExit: clearFocus,
    });
  }
  function clearFocus() {
    focusIdx = null;
    _vizHideFocus();
  }
  const tap = _vizTapTracker();
  canvas.onmousedown = (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
    suppressClick = false; auto = false; canvas.style.cursor = "grabbing";
  };
  window.onmouseup = () => { drag = null; canvas.style.cursor = "grab"; };
  canvas.onmousemove = (e) => {
    if (drag) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) {
        suppressClick = true; tap.reset();
      }
      view.yaw = drag.yaw + (e.clientX - drag.x) * 0.008;
      view.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.006));
      return;
    }
    const r = canvas.getBoundingClientRect();
    view.hover = pickNode(e.clientX - r.left, e.clientY - r.top);
  };
  canvas.onclick = (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const r = canvas.getBoundingClientRect();
    const hit = tap(e.clientX - r.left, e.clientY - r.top, pickNode);
    if (hit.double) {
      const idx = hit.idx;
      _vizOpenPoint({ id: idA[idx], coll: collA[idx], label: lab[idx] });
      return;
    }
    if (hit.idx == null) clearFocus(); else focusOn(hit.idx);
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    view.zoom = Math.max(0.12, Math.min(90, view.zoom * Math.exp(-e.deltaY * 0.0012)));
  };
  // Native dblclick is unreliable here (the zoom moves the node); the click
  // pair above opens the modal. Suppress the browser default only.
  canvas.ondblclick = (e) => { e.preventDefault(); };
  function append(newPoints) {
    const add = (newPoints || []).filter(p => p && !idIndex.has(String(p.id)));
    if (!add.length) return true;
    if (N + add.length > CAP) return false;
    const start = N;
    for (const p of add) {
      const _id = String(p.id != null ? p.id : N);
      if (idIndex.has(_id)) continue;
      const i = N++;
      idA[i] = _id;
      tx[i] = p.x; ty[i] = p.y; tz[i] = p.z;
      const u = _vizHash01(_id, 21) * 2 - 1;
      const a = _vizHash01(_id, 22) * Math.PI * 2;
      const r = 1.7 + _vizHash01(_id, 23);
      const ss = Math.sqrt(1 - u * u);
      x0[i] = r * ss * Math.cos(a); y0[i] = r * ss * Math.sin(a); z0[i] = r * u;
      cx[i] = x0[i]; cy[i] = y0[i]; cz[i] = z0[i];
      col[i] = th.accent; lab[i] = p.label || ""; collA[i] = p.coll || "";
      idIndex.set(_id, i);
    }
    for (let i = start; i < N; i++) {
      const best = [];
      for (let j = 0; j < start; j++) {
        const dx = tx[i]-tx[j], dy = ty[i]-ty[j], dz = tz[i]-tz[j];
        best.push([j, dx*dx+dy*dy+dz*dz]);
      }
      best.sort((a,b) => a[1]-b[1]);
      for (const [j] of best.slice(0, 2)) {
        edges.push([i, j]);
        let ai = adj.get(i); if (!ai) { ai = []; adj.set(i, ai); }
        ai.push(j);
        let aj = adj.get(j); if (!aj) { aj = []; adj.set(j, aj); }
        aj.push(i);
      }
    }
    return true;
  }
  canvas._vizAppend = append;

  canvas.style.cursor = "grab";
  if (raf) cancelAnimationFrame(raf);
  raf = _vizNext(canvas, frame);
}


function _brainEdges(pts) {
  const N = pts.length, CELL = 0.16, K = 2, grid = new Map();
  const key = (a, b, c) => a + "," + b + "," + c;
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(pts[i].x / CELL), Math.floor(pts[i].y / CELL), Math.floor(pts[i].z / CELL));
    let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(i);
  }
  const edges = [], seen = new Set();
  for (let i = 0; i < N; i++) {
    const ix = Math.floor(pts[i].x / CELL), iy = Math.floor(pts[i].y / CELL), iz = Math.floor(pts[i].z / CELL);
    const cand = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const a = grid.get(key(ix + dx, iy + dy, iz + dz));
      if (a) for (const j of a) if (j !== i) cand.push(j);
    }
    if (cand.length > 12) {
      cand.sort((a, b) => {
        const da = (pts[a].x - pts[i].x) ** 2 + (pts[a].y - pts[i].y) ** 2 + (pts[a].z - pts[i].z) ** 2;
        const db = (pts[b].x - pts[i].x) ** 2 + (pts[b].y - pts[i].y) ** 2 + (pts[b].z - pts[i].z) ** 2;
        return da - db;
      });
    }
    for (let k = 0; k < Math.min(K, cand.length); k++) {
      const j = cand[k], e = i < j ? i + "-" + j : j + "-" + i;
      if (seen.has(e)) continue; seen.add(e); edges.push([i, j]);
    }
  }
  return edges;
}


let _BRAIN_MESH = null;
function _brainMesh() {
  if (_BRAIN_MESH) return _BRAIN_MESH;
  const segs = [], verts = [];
  function addSurface(fn, latN, lonN, lonStep, filter) {
    const P = [];
    for (let i = 0; i <= latN; i++) {
      P[i] = [];
      for (let j = 0; j <= lonN; j++) P[i][j] = fn(i / latN, j / lonN);
    }
    for (let i = 0; i <= latN; i++) {
      for (let j = 0; j < lonN; j++) segs.push([P[i][j], P[i][j + 1]]);
    }
    for (let j = 0; j <= lonN; j += lonStep) {
      for (let i = 0; i < latN; i++) segs.push([P[i][j], P[i + 1][j]]);
    }
    for (let i = 0; i <= latN; i++) {
      for (let j = 0; j <= lonN; j++) {
        if ((i === 0 || i === latN) && j > 0) continue;
        const pt = P[i][j];
        if (!filter || filter(pt)) verts.push(pt);
      }
    }
  }
  // Cerebrum: one continuous mass (no two-cheek split), frontal taper,
  // temporal-lobe bulge, midline longitudinal fissure groove.
  addSurface((u, v) => {
    const theta = u * Math.PI, phi = v * 2 * Math.PI;
    const nx = Math.sin(theta) * Math.cos(phi);
    const ny = Math.cos(theta);
    const nz = Math.sin(theta) * Math.sin(phi);
    const front = Math.max(0, nz), back = Math.max(0, -nz);
    let ax = 0.72, ay = 0.46, az = 0.82;
    ax *= 1 - 0.18 * front * front;
    ay *= 1 - 0.10 * front;
    ax *= 1 - 0.10 * back * back;
    const temp = Math.max(0, -ny) * Math.max(0, 1 - Math.abs(nz - 0.10) / 0.55);
    ax += 0.09 * temp;
    const gyri = 1 + 0.03 * Math.sin(7 * phi) * Math.sin(4 * theta)
      + 0.02 * Math.sin(13 * phi) * Math.sin(6 * theta + 1);
    let x = nx * ax * gyri;
    let y = ny * ay * gyri;
    let z = nz * az * gyri;
    const mid = Math.max(0, 1 - Math.abs(nx) / 0.16) * Math.max(0, ny);
    y -= 0.07 * mid;
    if (ny < -0.5) y *= 0.95;
    return { x, y, z };
  }, 22, 40, 3, null);
  // Cerebellum: tucked under the back-bottom.
  addSurface((u, v) => {
    const theta = u * Math.PI, phi = v * 2 * Math.PI;
    const r = 1 + 0.02 * Math.sin(12 * phi);
    return {
      x: Math.sin(theta) * Math.cos(phi) * 0.34 * r,
      y: -0.36 + Math.cos(theta) * 0.20 * r,
      z: -0.52 + Math.sin(theta) * Math.sin(phi) * 0.24 * r,
    };
  }, 10, 24, 3, null);
  // Brainstem: below, slightly forward of the cerebellum.
  addSurface((u, v) => {
    const y = -0.28 - u * 0.5;
    const r = 0.13 - u * 0.04;
    const phi = v * 2 * Math.PI;
    return { x: Math.cos(phi) * r, y, z: -0.28 + Math.sin(phi) * r * 0.8 };
  }, 6, 16, 4, null);
  _BRAIN_MESH = { segs, verts };
  return _BRAIN_MESH;
}

const BRAIN_REGIONS = (() => {
  const n = 10, out = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = ga * i;
    out.push({ n: "region " + (i + 1), x: Math.cos(th) * r, y: y, z: Math.sin(th) * r,
               rx: 0.3, ry: 0.3, rz: 0.3 });
  }
  return out;
})();


function renderBrain3D(canvasId, points, opts) {
  opts = opts || {};
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  let N = points.length;
  if (!N) return;
  const CAP = Math.max(N, 20000);
  if (canvas._vizRaf) { cancelAnimationFrame(canvas._vizRaf); canvas._vizRaf = 0; }
  if (canvas._vizMo) { try { canvas._vizMo.disconnect(); } catch (_) {} canvas._vizMo = null; }
  const GEN = (canvas._vizGen || 0) + 1;
  canvas._vizGen = GEN;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const rect = canvas.getBoundingClientRect();
  const w = rect.width || 800, h = rect.height || 500;
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const th = _themeVars();
  const mo = new MutationObserver(() => Object.assign(th, _themeVars()));
  mo.observe(document.documentElement,
    { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
  canvas._vizMo = mo;

  const mesh = _brainMesh();
  const segs = mesh.segs, V = mesh.verts;
  const col = new Array(CAP), lab = new Array(CAP);
  const idA = new Array(CAP), collA = new Array(CAP);
  const idIndex = new Map();
  const VL = Math.max(1, V.length);
  const vdir = new Array(VL);
  for (let k = 0; k < VL; k++) {
    const v = V[k];
    const m = Math.hypot(v.x, v.y, v.z) || 1;
    vdir[k] = [v.x / m, v.y / m, v.z / m];
  }
  const NB = 6, neighbors = new Array(VL);
  for (let k = 0; k < VL; k++) {
    const v = V[k], arr = [];
    for (let j = 0; j < VL; j++) {
      if (j === k) continue;
      const dx = v.x - V[j].x, dy = v.y - V[j].y, dz = v.z - V[j].z;
      arr.push([j, dx * dx + dy * dy + dz * dz]);
    }
    arr.sort((a, b) => a[1] - b[1]);
    neighbors[k] = arr.slice(0, NB).map(a => a[0]);
  }
  const P = new Float32Array(CAP * 3);
  for (let i = 0; i < N; i++) {
    const _id = String(points[i].id != null ? points[i].id : i);
    idA[i] = _id;
    let dx = points[i].x, dy = points[i].y, dz = points[i].z;
    const dm = Math.hypot(dx, dy, dz);
    let best = _vizHashInt(_id, VL), bd = -2;
    if (dm > 1e-6) {
      dx /= dm; dy /= dm; dz /= dm;
      for (let k = 0; k < VL; k++) {
        const d = dx * vdir[k][0] + dy * vdir[k][1] + dz * vdir[k][2];
        if (d > bd) { bd = d; best = k; }
      }
    }
    const v = V[best] || { x: 0, y: 0, z: 0 };
    const nb = neighbors[best] || [];
    let px = v.x, py = v.y, pz = v.z;
    if (nb.length >= 2) {
      const n1 = V[nb[_vizHashInt(_id, nb.length)]];
      const n2 = V[nb[_vizHashInt(_id + "b", nb.length)]];
      let a = _vizHash01(_id, 11), b = _vizHash01(_id, 12);
      if (a + b > 1) { a = 1 - a; b = 1 - b; }
      px = v.x + a * (n1.x - v.x) + b * (n2.x - v.x);
      py = v.y + a * (n1.y - v.y) + b * (n2.y - v.y);
      pz = v.z + a * (n1.z - v.z) + b * (n2.z - v.z);
    } else if (nb.length === 1) {
      const n1 = V[nb[0]], t = _vizHash01(_id, 13);
      px = v.x + t * (n1.x - v.x);
      py = v.y + t * (n1.y - v.y);
      pz = v.z + t * (n1.z - v.z);
    }
    P[i * 3] = px;
    P[i * 3 + 1] = py;
    P[i * 3 + 2] = pz;
    col[i] = th.accent;
    lab[i] = points[i].label || "";
    collA[i] = points[i].coll || "";
    idIndex.set(idA[i], i);
  }
  const edges = _brainEdges(points);
  const adj = _vizAdjacency(edges, N);
  _vizHideFocus();

  const sxP = new Float32Array(CAP), syP = new Float32Array(CAP), dzP = new Float32Array(CAP);
  const view = (opts.keepView && canvas._vizView) ||
    { yaw: 0.7, pitch: -0.18, zoom: 1, hover: null };
  canvas._vizView = view;
  view.hover = null;
  const scale = Math.min(w, h) * 0.33;
  let auto = true, drag = null, raf = 0, lastT = 0, glow = 0;
  let suppressClick = false;
  let focusIdx = null, focusLast = null, focusAmt = 0, focusNeighbors = new Set();
  let panX = 0, panY = 0;
  const FOCUS_ZOOM = 3.4;
  let actCache = [], actRev = -1;
  const buckets = [[], [], []];
  const t0 = performance.now();
  const entrance = (opts.entranceMs != null ? opts.entranceMs : 1600);
  const targetMs = N > 8000 ? 34 : N > 3000 ? 24 : 16;

  function frame(ts) {
    if (canvas._vizGen !== GEN) { raf = 0; mo.disconnect(); return; }
    if (!canvas.offsetParent) { raf = 0; mo.disconnect(); return; }
    if (lastT && ts - lastT < targetMs) {
      raf = _vizNext(canvas, frame); return;
    }
    const dt = Math.min(60, ts - (lastT || ts)); lastT = ts;
    if (auto) view.yaw += dt * 0.00012;
    const elapsed = ts - t0;
    const shellIn = Math.min(1, elapsed / 700);
    const cyaw = Math.cos(view.yaw), syaw = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    focusAmt += ((focusIdx != null ? 1 : 0) - focusAmt) * Math.min(1, (dt || 16) / 220);
    const zEff = view.zoom * (1 + (FOCUS_ZOOM - 1) * focusAmt);
    if (focusIdx == null && focusAmt < 0.02) { focusAmt = 0; }

    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) / 1.1);
    bg.addColorStop(0, th.surface); bg.addColorStop(1, th.bg);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    // shell: bucket lines by depth for depth-aware alpha
    buckets[0].length = 0; buckets[1].length = 0; buckets[2].length = 0;
    for (let s = 0; s < segs.length; s++) {
      const a = segs[s][0], b = segs[s][1];
      const rax = a.x * cyaw - a.z * syaw;
      const raz = a.x * syaw + a.z * cyaw;
      const ray = a.y * cp - raz * sp;
      const raz2 = a.y * sp + raz * cp;
      const rbx = b.x * cyaw - b.z * syaw;
      const rbz = b.x * syaw + b.z * cyaw;
      const rby = b.y * cp - rbz * sp;
      const rbz2 = b.y * sp + rbz * cp;
      const pa = 3.0 / (3.0 + raz2 * 0.9), pb = 3.0 / (3.0 + rbz2 * 0.9);
      const ax = w / 2 + panX + rax * scale * zEff * pa;
      const ay = h / 2 + panY - ray * scale * zEff * pa;
      const bx = w / 2 + panX + rbx * scale * zEff * pb;
      const by = h / 2 + panY - rby * scale * zEff * pb;
      const d = (raz2 + rbz2) / 2;
      const bi = d < -0.25 ? 0 : d < 0.35 ? 1 : 2;
      buckets[bi].push(ax, ay, bx, by);
    }
    const alphas = [0.05, 0.12, 0.24];
    for (let bi = 0; bi < 3; bi++) {
      const arr = buckets[bi];
      if (!arr.length) continue;
      ctx.strokeStyle = _rgba(th.accent, alphas[bi] * shellIn * (1 - 0.35 * glow));
      ctx.lineWidth = bi === 2 ? 1.1 : 0.8;
      ctx.beginPath();
      for (let k = 0; k < arr.length; k += 4) {
        ctx.moveTo(arr[k], arr[k + 1]);
        ctx.lineTo(arr[k + 2], arr[k + 3]);
      }
      ctx.stroke();
    }

    // points
    for (let i = 0; i < N; i++) {
      const delay = Math.min(800, i * (800 / Math.max(1, N)));
      const tt = Math.max(0, Math.min(1, (elapsed - delay) / entrance));
      const e = 1 - Math.pow(1 - tt, 3);
      const px0 = P[i * 3] * e, py0 = P[i * 3 + 1] * e,
            pz0 = P[i * 3 + 2] * e;
      const x1 = px0 * cyaw - pz0 * syaw;
      const z1 = px0 * syaw + pz0 * cyaw;
      const y1 = py0 * cp - z1 * sp;
      const z2 = py0 * sp + z1 * cp;
      const persp = 3.0 / (3.0 + z2 * 0.9);
      sxP[i] = w / 2 + x1 * scale * zEff * persp;
      syP[i] = h / 2 - y1 * scale * zEff * persp;
      dzP[i] = z2;
    }
    if (focusLast != null && focusAmt > 0.001) {
      panX = (w / 2 - sxP[focusLast]) * focusAmt;
      panY = (h / 2 - syP[focusLast]) * focusAmt;
      for (let i = 0; i < N; i++) { sxP[i] += panX; syP[i] += panY; }
      if (focusIdx == null && focusAmt < 0.02) { panX = 0; panY = 0; focusLast = null; }
    } else { panX = 0; panY = 0; }

    const ep = Math.max(0, Math.min(1, (elapsed - 350) / 1100));
    // faint semantic edges (behind the points) so connections read in Brain mode
    if (edges.length && ep > 0 && N <= 8000) {
      const edgeStep = N > 3000 ? 2 : 1;
      ctx.strokeStyle = _rgba(th.text2, 0.10 * ep);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let e = 0; e < edges.length; e += edgeStep) {
        const a = edges[e][0], b = edges[e][1];
        ctx.moveTo(sxP[a], syP[a]); ctx.lineTo(sxP[b], syP[b]);
      }
      ctx.stroke();
    }

    const pulse = 0.8 + 0.2 * Math.sin(ts / 650);
    const hotTarget = _vizActivityActive() ? 1 : 0;
    const fadeMs = hotTarget > glow ? 380 : 900;
    glow += (hotTarget - glow) * Math.min(1, (dt || 16) / fadeMs);
    const hot = glow > 0.02;
    // faint additive halo only
    const idleCol = _desat(th.accent, 0.72);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = idleCol;
    if (N <= 7000) {
      ctx.globalAlpha = 0.045 * ep * pulse * (1 - 0.3 * glow);
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const dep = Math.max(0, Math.min(1, (dzP[i] + 1.2) / 2.4));
        const gr = 2.0 + 2.4 * (1 - dep);
        ctx.moveTo(sxP[i] + gr, syP[i]); ctx.arc(sxP[i], syP[i], gr, 0, 6.2832);
      }
      ctx.fill();
    }
    // solid cores: normal blending keeps the accent hue
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = idleCol;
    ctx.globalAlpha = (0.20 + 0.26 * ep) * (1 - 0.5 * glow);
    if (N > 3500) {
      for (let i = 0; i < N; i++) {
        const dep = Math.max(0, Math.min(1, (dzP[i] + 1.2) / 2.4));
        const cr = 0.8 + 1.1 * (1 - dep);
        ctx.fillRect(sxP[i] - cr, syP[i] - cr, cr * 2, cr * 2);
      }
    } else {
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const dep = Math.max(0, Math.min(1, (dzP[i] + 1.2) / 2.4));
        const cr = 0.8 + 1.1 * (1 - dep);
        ctx.moveTo(sxP[i] + cr, syP[i]); ctx.arc(sxP[i], syP[i], cr, 0, 6.2832);
      }
      ctx.fill();
    }
    if (hot) {
      if (actRev !== _vizRev) {
        actRev = _vizRev;
        actCache = [];
        for (const id of _vizActivity.ids) {
          const i = idIndex.get(id);
          if (i !== undefined) actCache.push(i);
        }
      }
      let act = actCache;
      if (act.length > 120) {
        const step = act.length / 120, sampled = [];
        for (let k = 0; k < 120; k++) sampled.push(act[Math.floor(k * step)]);
        act = sampled;
      }
      const bolts = _boltLinks3D(P, act, 2.5, edges);
      _drawLightning(ctx, sxP, syP, act, bolts, th, glow, ts);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // Focused subgraph: clicked node + its direct neighbours.
    if (focusLast != null && focusAmt > 0.01) {
      const fa = focusAmt;
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = th.accent;
      ctx.globalAlpha = 0.6 * fa;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const [a, b] of edges) {
        const aIn = a === focusLast || focusNeighbors.has(a);
        const bIn = b === focusLast || focusNeighbors.has(b);
        if (aIn && bIn) { ctx.moveTo(sxP[a], syP[a]); ctx.lineTo(sxP[b], syP[b]); }
      }
      ctx.stroke();
      ctx.fillStyle = th.accent;
      for (const j of focusNeighbors) {
        ctx.globalAlpha = 0.9 * fa;
        ctx.beginPath(); ctx.arc(sxP[j], syP[j], 2.6, 0, 6.2832); ctx.fill();
      }
      if (focusIdx != null) {
        ctx.globalAlpha = 0.95 * fa;
        ctx.strokeStyle = th.text; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(sxP[focusIdx], syP[focusIdx], 7, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = th.accent;
        ctx.beginPath(); ctx.arc(sxP[focusIdx], syP[focusIdx], 3, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (focusIdx != null) {
        const txt = String(lab[focusIdx] || "").slice(0, 70);
        ctx.font = "12px system-ui, sans-serif";
        const tw = Math.min(430, ctx.measureText(txt).width + 18);
        let bx2 = sxP[focusIdx] + 10, by2 = syP[focusIdx] + 10;
        if (bx2 + tw > w) bx2 = w - tw - 8;
        if (by2 > h - 30) by2 = h - 34;
        ctx.fillStyle = _rgba(th.surface, 0.96);
        ctx.strokeStyle = _rgba(th.accent, 0.7);
        ctx.fillRect(bx2, by2, tw, 24); ctx.strokeRect(bx2, by2, tw, 24);
        ctx.fillStyle = th.text; ctx.textAlign = "left";
        ctx.fillText(txt, bx2 + 9, by2 + 16);
      }
    }

    if (view.hover != null && view.hover < N) {
      const i = view.hover;
      ctx.strokeStyle = th.text; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(sxP[i], syP[i], 6, 0, 6.2832); ctx.stroke();
      const txt = String(lab[i] || "").slice(0, 70);
      ctx.font = "12px system-ui, sans-serif";
      const tw = Math.min(430, ctx.measureText(txt).width + 18);
      let bx2 = sxP[i] + 10, by2 = syP[i] + 10;
      if (bx2 + tw > w) bx2 = w - tw - 8;
      if (by2 > h - 30) by2 = h - 34;
      ctx.fillStyle = _rgba(th.surface, 0.96);
      ctx.strokeStyle = _rgba(th.accent, 0.5);
      ctx.fillRect(bx2, by2, tw, 24); ctx.strokeRect(bx2, by2, tw, 24);
      ctx.fillStyle = th.text; ctx.textAlign = "left";
      ctx.fillText(txt, bx2 + 9, by2 + 16);
    }
    raf = _vizNext(canvas, frame);
  }

  function pickNode(mx, my) {
    let best = null, bd = 13 * 13;
    for (let i = 0; i < N; i++) {
      const dx = sxP[i] - mx, dy = syP[i] - my, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }
  function focusOn(i) {
    focusIdx = i; focusLast = i; auto = false;
    const nb = (adj.get(i) || []);
    focusNeighbors = new Set(nb);
    _vizShowFocus({
      label: lab[i] || idA[i], coll: collA[i],
      neighbors: nb.map(j => ({
        label: lab[j] || idA[j], coll: collA[j], onPick: () => focusOn(j),
      })),
      onExit: clearFocus,
    });
  }
  function clearFocus() {
    focusIdx = null;
    _vizHideFocus();
  }
  const tap = _vizTapTracker();
  canvas.onmousedown = (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
    suppressClick = false; auto = false; canvas.style.cursor = "grabbing";
  };
  window.onmouseup = () => { drag = null; canvas.style.cursor = "grab"; };
  canvas.onmousemove = (e) => {
    if (drag) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) {
        suppressClick = true; tap.reset();
      }
      view.yaw = drag.yaw + (e.clientX - drag.x) * 0.008;
      view.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.006));
      return;
    }
    const r = canvas.getBoundingClientRect();
    view.hover = pickNode(e.clientX - r.left, e.clientY - r.top);
  };
  canvas.onclick = (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const r = canvas.getBoundingClientRect();
    const hit = tap(e.clientX - r.left, e.clientY - r.top, pickNode);
    if (hit.double) {
      const idx = hit.idx;
      _vizOpenPoint({ id: idA[idx], coll: collA[idx], label: lab[idx] });
      return;
    }
    if (hit.idx == null) clearFocus(); else focusOn(hit.idx);
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    view.zoom = Math.max(0.2, Math.min(30, view.zoom * Math.exp(-e.deltaY * 0.0012)));
  };
  canvas.ondblclick = (e) => { e.preventDefault(); };
  function append(newPoints) {
    const add = (newPoints || []).filter(p => p && !idIndex.has(String(p.id)));
    if (!add.length) return true;
    if (N + add.length > CAP) return false;
    const start = N;
    for (const p of add) {
      const _id = String(p.id != null ? p.id : N);
      if (idIndex.has(_id)) continue;
      const i = N++;
      idA[i] = _id;
      let dx = p.x, dy = p.y, dz = p.z;
      const dm = Math.hypot(dx, dy, dz);
      let best = _vizHashInt(_id, VL), bd = -2;
      if (dm > 1e-6) {
        dx /= dm; dy /= dm; dz /= dm;
        for (let k = 0; k < VL; k++) {
          const d = dx * vdir[k][0] + dy * vdir[k][1] + dz * vdir[k][2];
          if (d > bd) { bd = d; best = k; }
        }
      }
      const v = V[best] || { x: 0, y: 0, z: 0 };
      const nb = neighbors[best] || [];
      let px = v.x, py = v.y, pz = v.z;
      if (nb.length >= 2) {
        const n1 = V[nb[_vizHashInt(_id, nb.length)]];
        const n2 = V[nb[_vizHashInt(_id + "b", nb.length)]];
        let a = _vizHash01(_id, 11), b = _vizHash01(_id, 12);
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        px = v.x + a * (n1.x - v.x) + b * (n2.x - v.x);
        py = v.y + a * (n1.y - v.y) + b * (n2.y - v.y);
        pz = v.z + a * (n1.z - v.z) + b * (n2.z - v.z);
      } else if (nb.length === 1) {
        const n1 = V[nb[0]], t = _vizHash01(_id, 13);
        px = v.x + t * (n1.x - v.x);
        py = v.y + t * (n1.y - v.y);
        pz = v.z + t * (n1.z - v.z);
      }
      P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
      col[i] = th.accent; lab[i] = p.label || ""; collA[i] = p.coll || "";
      idIndex.set(_id, i);
    }
    for (let i = start; i < N; i++) {
      const best = [];
      for (let j = 0; j < start; j++) {
        const dx = P[i*3]-P[j*3], dy = P[i*3+1]-P[j*3+1], dz = P[i*3+2]-P[j*3+2];
        best.push([j, dx*dx+dy*dy+dz*dz]);
      }
      best.sort((a,b) => a[1]-b[1]);
      for (const [j] of best.slice(0, 2)) {
        edges.push([i, j]);
        let ai = adj.get(i); if (!ai) { ai = []; adj.set(i, ai); }
        ai.push(j);
        let aj = adj.get(j); if (!aj) { aj = []; adj.set(j, aj); }
        aj.push(i);
      }
    }
    return true;
  }
  canvas._vizAppend = append;

  canvas.style.cursor = "grab";
  if (raf) cancelAnimationFrame(raf);
  raf = _vizNext(canvas, frame);
}

document.querySelectorAll("#chips-viz-mode .hw-chip").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll("#chips-viz-mode .hw-chip").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
  });
});

async function runMemoryViz(opts) {
  opts = opts || {};
  const _canvas = document.getElementById("memory-viz-canvas");
  const meta = $("#memory-viz-meta");
  const st = $("#memory-viz-status");
  const legend = $("#memory-viz-legend");
  const chosen = [...document.querySelectorAll("[data-viz-coll]:checked")].map(c => c.dataset.vizColl);
  const obsOn = !!document.querySelector("[data-viz-obs]:checked");
  const brainOn = !!document.querySelector("[data-viz-brain]:checked");
  if (!chosen.length && !obsOn && !brainOn) { if (meta) meta.textContent = "Select at least one memory layer."; return; }
  const layers = chosen.length + (obsOn ? 1 : 0) + (brainOn ? 1 : 0);
  const maxTotal = Number($("#memory-viz-max")?.value || 0) || 0;
  const perColl = maxTotal > 0 ? Math.max(10, Math.floor(maxTotal / Math.max(1, layers))) : 0;
  if (meta) meta.textContent = "projecting…";
  const palette = _vizPalette();
  const all = [];
  let dim = 0, method = "";
  const counts = [];
  try {
    for (let ci = 0; ci < chosen.length; ci++) {
      const name = chosen[ci];
      const color = palette[ci % palette.length];
      const q = perColl > 0 ? `?max=${perColl}` : "";
      const r = await api("GET", `/api/addons/qdrant/collections/${encodeURIComponent(name)}/points3d${q}`);
      dim = dim || r.dim || 0;
      method = r.method || method;
      const arr = r.points || [];
      for (const p of arr) all.push({ x: p.x, y: p.y, z: p.z, label: p.label, color, id: p.id, coll: name });
      counts.push([name, arr.length]);
    }
    if (obsOn) {
      try {
        const r = await api("GET", "/api/addons/graph/obsidian/notes3d");
        const arr = (r.points || []).slice(0, perColl > 0 ? perColl : 99999);
        for (const p of arr) {
          all.push({ x: p.x, y: p.y, z: p.z, label: p.label,
                     color: palette[chosen.length % palette.length],
                     id: p.id, coll: "obsidian" });
        }
        counts.push(["Obsidian vault", arr.length]);
      } catch (e) {
        counts.push(["Obsidian: " + (e.message || "unavailable"), 0]);
      }
    }
    if (brainOn) {
      try {
        const q = perColl > 0 ? `?max=${perColl}` : "";
        const r = await api("GET", `/api/assistant/brain/points3d${q}`);
        const arr = r.points || [];
        const color = palette[(chosen.length + (obsOn ? 1 : 0)) % palette.length];
        for (const p of arr) {
          all.push({ x: p.x, y: p.y, z: p.z, label: p.label,
                     color, id: p.id, coll: "brain" });
        }
        counts.push(["Harness brain", arr.length]);
      } catch (e) {
        counts.push(["Harness brain: " + (e.message || "unavailable"), 0]);
      }
    }
    if (all.length < 2) { if (meta) meta.textContent = "Not enough points to graph."; return; }
    const mode = document.querySelector("#chips-viz-mode .hw-chip.active")?.dataset.vizMode || "points";
    const sig = JSON.stringify([chosen, obsOn, brainOn, maxTotal, mode]);
    if (opts.append && _canvas && _canvas._vizAppend && _canvas._vizSig === sig) {
      const known = _canvas._vizIds || new Set();
      const fresh = all.filter(p => !known.has(String(p.id)));
      if (!fresh.length) { _vizDataStale = false; return; }
      if (_canvas._vizAppend(fresh)) {
        fresh.forEach(p => known.add(String(p.id)));
        _canvas._vizIds = known;
        if (meta) meta.textContent = `${all.length} points · ${layers} layer(s) · ${dim ? dim + "-d" : "obsidian links"}`;
        _vizDataStale = false;
        return;
      }
    }
    if (meta) meta.textContent = `${all.length} points · ${layers} layer(s) · ${dim ? dim + "-d" : "obsidian links"}`;
    if (st) st.textContent = (chosen.length + (obsOn ? 1 : 0) + (brainOn ? 1 : 0)) + " layers";
    if (legend) legend.innerHTML = counts.map(([n, c], i) => {
      const color = palette[i % palette.length];
      return `<div style="display:flex; align-items:center; gap:8px; margin:3px 0"><span style="width:10px; height:10px; border-radius:50%; background:${color}"></span><span style="overflow-wrap:anywhere">${escHtml(n)}</span><span class="hint" style="margin-left:auto">${c}</span></div>`;
    }).join("");
    if (_canvas) {
      _canvas._vizIds = new Set(all.map(p => String(p.id)));
      _canvas._vizSig = sig;
    }
    if (mode === "brain") renderBrain3D("memory-viz-canvas", all, {
      entranceMs: opts.keepView ? 0 : 1600, keepView: !!opts.keepView });
    else renderCloud3D("memory-viz-canvas", all, {
      entranceMs: opts.keepView ? 0 : 1500, keepView: !!opts.keepView });
    _vizDataStale = false;
    startVizActivityPolling();
  } catch (e) { if (meta) meta.textContent = e.message; }
}

on("#memory-viz-refresh", "click", () => loadVizCollections());

on("#memory-graph-refresh", "click", () => loadMemoryGraph());
on("#memory-viz-run", "click", () => runMemoryViz());

// ---------- Farm Addons: RAG (Qdrant) ----------
async function loadRagProviders() {
  const card = $("#rag-providers-card");
  if (card) card.style.display = "";
  document.querySelectorAll("[id^='rag-panel-']").forEach(el => { el.style.display = "none"; });
  const host = $("#rag-providers");
  if (!host) return;
  try {
    const r = await api("GET", "/api/addons/rag/providers");
    const ps = r.providers || [];
    if (!ps.length) { host.textContent = "No RAG providers available."; return; }
    host.innerHTML = ps.map(p => {
      const st = p.running ? "running"
        : p.installed ? "stopped"
        : p.available ? "not installed" : "docker missing";
      return `<div class="card" data-rag-open="${p.id}" style="margin:0; padding:12px; border:1px solid var(--border-soft); cursor:pointer">` +
        `<div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap">` +
        `<i class="fa-solid fa-database" style="color:var(--accent)"></i>` +
        `<b style="font-size:1.02em">${p.name}</b>` +
        `<span class="serving-ind">${st}</span>` +
        `<i class="fa-solid fa-chevron-right" style="margin-left:auto; opacity:.55"></i></div>` +
        `<div class="hint" style="margin-top:4px">${p.description || ""}</div></div>`;
    }).join("");
    host.querySelectorAll("[data-rag-open]").forEach(b =>
      b.addEventListener("click", () => openRagProvider(b.dataset.ragOpen)));
  } catch (e) { host.textContent = e.message; }
}

function openRagProvider(id) {
  const card = $("#rag-providers-card");
  if (card) card.style.display = "none";
  document.querySelectorAll("[id^='rag-panel-']").forEach(el => { el.style.display = "none"; });
  const panel = $(`#rag-panel-${id}`);
  if (panel) panel.style.display = "";
  if (id === "qdrant") loadAddonsRag();
}

function ragBackToProviders() { loadRagProviders(); }

on("#rag-back", "click", ragBackToProviders);

async function loadAddonsRag() {
  try {
    const s = await api("GET", "/api/addons/qdrant/status");
    const st = $("#qdrant-status");
    if (st) st.textContent = s.docker?.available
      ? `Docker ok · container ${s.container?.status || "?"}`
      : "Docker not installed";
    const banner = $("#qdrant-banner");
    if (banner) {
      if (!s.docker?.available) {
        const ins = s.docker?.install || {};
        banner.style.display = "";
        banner.innerHTML = `Docker is required for Qdrant. Install for <b>${ins.os || ""}</b>: ` +
          `<a href="${ins.generic || ins.linux || "https://docs.docker.com/get-docker/"}" target="_blank" rel="noopener">Get Docker</a>` +
          (ins.note ? ` — ${ins.note}` : "");
      } else if (!s.container?.running) {
        banner.style.display = "";
        banner.innerHTML = "Qdrant container is not running. Click <b>Install / start Qdrant</b>.";
      } else {
        banner.style.display = "none";
      }
    }
    const instEl = $("#qdrant-install");
    if (instEl) instEl.style.display = s.container.running ? "none" : "";
    const stopEl = $("#qdrant-stop");
    if (stopEl) stopEl.style.display = s.container.running ? "" : "none";
    const restEl = $("#qdrant-restart");
    if (restEl) restEl.style.display = s.container.exists ? "" : "none";
    const unEl = $("#qdrant-uninstall");
    if (unEl) unEl.style.display = s.container.exists ? "" : "none";
    const dash = $("#qdrant-dashboard");
    if (dash) {
      if (s.dashboard) { dash.style.display = ""; dash.href = s.dashboard; }
      else { dash.style.display = "none"; dash.href = "#"; }
    }
    await loadQdrantCollections();
    await loadQdrantConfig();
    await loadRagIngest();
  } catch (e) { toast(e.message, "bad"); }
}

async function loadQdrantCollections() {
  const host = $("#qdrant-collections");
  if (!host) return;
  try {
    const r = await api("GET", "/api/addons/qdrant/collections");
    const names = r.collections || [];
    const cnt = $("#qdrant-collections-count");
    if (cnt) cnt.textContent = names.length + (names.length === 1 ? " collection" : " collections");
    if (!names.length) {
      host.innerHTML = '<span class="hint">No collections (or none granted to this key).</span>';
      return;
    }
    host.innerHTML = names.map(n =>
      `<div class="server-chip" style="display:flex; align-items:center; gap:10px; padding:8px 10px">` +
      `<i class="fa-solid fa-layer-group" style="color:var(--accent)"></i>` +
      `<b style="flex:1; overflow-wrap:anywhere">${n}</b>` +
      `<button class="small danger" data-qdrant-del="${n}"><i class="fa-solid fa-trash"></i> Delete</button></div>`
    ).join("");
    host.querySelectorAll("[data-qdrant-del]").forEach(b => {
      b.addEventListener("click", async () => {
        const name = b.dataset.qdrantDel;
        if (!await uiConfirm(`Delete collection "${name}"? This cannot be undone.`)) return;
        try {
          await api("DELETE", `/api/addons/qdrant/collections/${encodeURIComponent(name)}`);
          toast("Deleted", "ok"); loadQdrantCollections();
        } catch (e) { toast(e.message, "bad"); }
      });
    });
  } catch (e) { host.textContent = e.message; }
}

async function _qdrantAction(url, okMsg) {
  try { await api("POST", url); if (okMsg) toast(okMsg, "ok"); await loadAddonsRag(); }
  catch (e) { toast(e.message, "bad"); }
}

async function loadQdrantConfig() {
  const set = (id, v) => { const el = $(id); if (el && v !== undefined && v !== null) el.value = v; };
  try {
    const c = await api("GET", "/api/addons/qdrant/config");
    set("#qdrant-cfg-container", c.container);
    set("#qdrant-cfg-image", c.image);
    set("#qdrant-cfg-http", c.http_port);
    set("#qdrant-cfg-grpc", c.grpc_port);
    set("#qdrant-cfg-restart", c.restart);
    set("#qdrant-cfg-storage", c.storage_dir);
    set("#qdrant-cfg-bindmode", c.bind_mode);
    set("#qdrant-cfg-extra", (c.extra_args || []).join(" "));
    set("#qdrant-cfg-bindhost", c.bind_host || "127.0.0.1");
    const ak = $("#qdrant-cfg-apikey");
    if (ak) { ak.value = ""; ak.placeholder = c.api_key_set ? "(set — leave blank to keep)" : "(auto-generated on install)"; }
  } catch (e) { /* config endpoint is admin-only */ }
}

on("#qdrant-cfg-save", "click", async () => {
  const body = {
    container: $("#qdrant-cfg-container")?.value,
    image: $("#qdrant-cfg-image")?.value,
    http_port: Number($("#qdrant-cfg-http")?.value) || undefined,
    grpc_port: Number($("#qdrant-cfg-grpc")?.value) || undefined,
    restart: $("#qdrant-cfg-restart")?.value,
    storage_dir: $("#qdrant-cfg-storage")?.value,
    bind_mode: $("#qdrant-cfg-bindmode")?.value,
    extra_args: ($("#qdrant-cfg-extra")?.value || "").trim(),
    bind_host: $("#qdrant-cfg-bindhost")?.value,
    api_key: $("#qdrant-cfg-apikey")?.value,
  };
  Object.keys(body).forEach(k => { if (body[k] === "" || body[k] === undefined) delete body[k]; });
  try {
    await api("PATCH", "/api/addons/qdrant/config", body);
    const m = $("#qdrant-cfg-msg"); if (m) m.textContent = "Saved — click Recreate to apply.";
    toast("Docker config saved", "ok");
  } catch (e) { toast(e.message, "bad"); }
});

on("#qdrant-recreate", "click", async () => {
  if (!await uiConfirm("Recreate the Qdrant container with the saved config? Data on the storage bind is preserved.")) return;
  try {
    const r = await api("POST", "/api/addons/qdrant/recreate");
    toast(r.ok ? "Recreated" : "Recreate failed", r.ok ? "ok" : "bad");
    await loadAddonsRag();
  } catch (e) { toast(e.message, "bad"); }
});

on("#qdrant-install", "click", () => _qdrantAction("/api/addons/qdrant/install", "Qdrant started"));
on("#qdrant-stop", "click", () => _qdrantAction("/api/addons/qdrant/stop", "Qdrant stopped"));
on("#qdrant-restart", "click", () => _qdrantAction("/api/addons/qdrant/restart", "Qdrant restarted"));
on("#qdrant-refresh", "click", () => loadAddonsRag());
on("#qdrant-create", "click", async () => {
  const name = ($("#qdrant-new-name")?.value || "").trim();
  const size = Number($("#qdrant-new-size")?.value) || 768;
  const distance = $("#qdrant-new-distance")?.value || "Cosine";
  if (!name) { toast("Collection name required", "bad"); return; }
  try {
    await api("POST", "/api/addons/qdrant/collections", { name, size, distance });
    $("#qdrant-new-name").value = "";
    toast("Created " + name, "ok"); loadQdrantCollections();
  } catch (e) { toast(e.message, "bad"); }
});
async function loadRagIngest() {
  const sel = $("#rag-ingest-model");
  if (!sel) return;
  try {
    const r = await api("GET", "/api/addons/rag/embedding-models");
    const models = r.models || [];
    const cur = sel.value;
    sel.innerHTML = models.length
      ? models.map(m => `<option value="${escHtml(m.id)}">${escHtml(m.id)}${m.likely_embedding ? " · embedding" : ""}</option>`).join("")
      : '<option value="">no models served</option>';
    if (cur && models.some(m => m.id === cur)) sel.value = cur;
    else {
      const emb = models.find(m => m.likely_embedding);
      if (emb) sel.value = emb.id;
    }
  } catch (e) {
    sel.innerHTML = `<option value="">models unavailable: ${escHtml(_friendlyError(e))}</option>`;
  }
  try {
    const c = await api("GET", "/api/addons/qdrant/collections");
    const dl = $("#rag-ingest-coll-list");
    if (dl) dl.innerHTML = (c.collections || []).map(n => `<option value="${escHtml(n)}"></option>`).join("");
  } catch (_) {}
}

async function ragIngestRun() {
  const model = $("#rag-ingest-model")?.value || "";
  const collection = ($("#rag-ingest-collection")?.value || "").trim();
  const type = $("#rag-ingest-source-type")?.value || "file";
  const value = ($("#rag-ingest-source-value")?.value || "").trim();
  const msg = $("#rag-ingest-msg");
  if (!model) { toast("pick an embedding model", "bad"); return; }
  if (!collection) { toast("collection name required", "bad"); return; }
  if (!value) { toast("source is empty", "bad"); return; }
  const source = type === "url" ? { type: "url", url: value }
    : type === "text" ? { type: "text", text: value, label: "pasted" }
    : { type: "file", path: value };
  const payload = {
    collection, model, sources: [source],
    chunk_size: Number($("#rag-ingest-chunk")?.value) || 900,
    overlap: Number($("#rag-ingest-overlap")?.value) || 0,
    distance: $("#rag-ingest-distance")?.value || "Cosine",
  };
  if (msg) msg.textContent = "ingesting…";
  try {
    const r = await api("POST", "/api/addons/rag/ingest", payload);
    if (msg) msg.textContent = `Ingested ${r.upserted} chunks (dim ${r.dim}) into ${r.collection}.`;
    toast("Ingested " + r.upserted + " chunks", "ok");
    loadQdrantCollections(); loadRagIngest();
  } catch (e) {
    if (msg) msg.textContent = "failed: " + e.message;
    toast(e.message, "bad");
  }
}

on("#rag-ingest-run", "click", ragIngestRun);

on("#qdrant-logs-btn", "click", async () => {
  const pre = $("#qdrant-logs");
  if (!pre) return;
  try {
    const r = await api("GET", "/api/addons/qdrant/logs?tail=200");
    pre.style.display = "";
    pre.textContent = (r.out || "") + (r.err ? "\n" + r.err : "");
  } catch (e) { toast(e.message, "bad"); }
});


/* ---------------- Farm Addons: Terminals ---------------- */
async function loadTerminalAddon() {
  const st = $("#term-addon-status");
  const docker = $("#term-addon-docker");
  try {
    const s = await api("GET", "/api/addons/terminal/status");
    {
      try {
        const cfg = await api("GET", "/api/addons/terminal/config");
        const inp = $("#term-addon-storage");
        if (inp && !inp.value) inp.value = cfg.storage_dir || "";
      } catch (_) {}
    }
    const c = s.container || {};
    if (st) {
      st.textContent = c.running ? (s.healthy ? "running" : "starting") : (c.exists ? "stopped" : "not installed");
      st.className = "serving-ind " + (c.running && s.healthy ? "status-ok" : (c.exists ? "status-warn" : ""));
    }
    if (docker) {
      docker.innerHTML = s.docker?.available
        ? `Container <code>${escHtml(c.name || "")}</code> · port ${escHtml(String(c.port || ""))} · ${escHtml(String(s.storage || ""))}`
        : `Docker unavailable — ${escHtml(s.docker?.install?.note || "install Docker first")}`;
      if (s.docker?.available) {
        const egress = (s.allowed_domains || []).length
          ? `egress only: ${(s.allowed_domains || []).join(", ")}`
          : "egress: unrestricted";
        docker.innerHTML += ` · ${escHtml(egress)}`;
      }
    }
  } catch (e) {
    if (st) { st.textContent = "error"; st.className = "serving-ind status-bad"; }
    if (docker) docker.textContent = e.message || String(e);
  }
}

async function _termAddonAction(path, body) {
  const out = $("#term-addon-out");
  try {
    if (out) { out.style.display = "block"; out.textContent = "working…"; }
    const r = await api("POST", path, body || {});
    if (out) out.textContent = JSON.stringify(r, null, 2);
    toast("done", "ok");
  } catch (e) {
    if (out) out.textContent = e.message || String(e);
    toast(e.message || "failed", "bad");
  }
  loadTerminalAddon();
}

on("#term-addon-save-storage", "click", async () => {
  const input = $("#term-addon-storage");
  const storage_dir = (input?.value || "").trim();
  if (!storage_dir) { toast("Enter a host storage path", "bad"); return; }
  try {
    await api("PATCH", "/api/addons/terminal/config", { storage_dir });
    toast("Storage saved — recreate the container to apply", "ok");
    loadTerminalAddon();
  } catch (e) { toast("Save failed: " + (e.message || e), "bad"); }
});
on("#term-addon-recreate", "click", async () => {
  if (!await uiConfirm("Recreate the Open Terminal container with the saved config? Running commands will stop; existing storage data is kept.")) return;
  _termAddonAction("/api/addons/terminal/recreate");
});
on("#term-addon-install", "click", () => _termAddonAction("/api/addons/terminal/install"));
on("#term-addon-stop", "click", () => _termAddonAction("/api/addons/terminal/stop"));
on("#term-addon-restart", "click", () => _termAddonAction("/api/addons/terminal/restart"));
on("#term-addon-uninstall", "click", async () => {
  const purge = !!$("#term-addon-purge")?.checked;
  if (!await uiConfirm(purge ? "Uninstall and DELETE all sandbox home data?" : "Uninstall the terminal container? Home data is kept.")) return;
  _termAddonAction("/api/addons/terminal/uninstall?purge=" + (purge ? "true" : "false"));
});

function _termOutputText(res) {
  const r = (res && res.result !== undefined) ? res.result : res;
  if (typeof r === "string") return r;
  if (r && Array.isArray(r.output)) {
    return r.output.map(x => typeof x === "string" ? x : (x.data ?? x.text ?? JSON.stringify(x))).join("");
  }
  if (r && r.output && typeof r.output === "string") return r.output;
  try { return JSON.stringify(r, null, 2); } catch (_) { return String(r); }
}

on("#term-run", "click", async () => {
  const out = $("#term-output");
  const cmd = ($("#term-cmd")?.value || "").trim();
  if (!cmd) { toast("Enter a command", "bad"); return; }
  if (out) out.textContent = "running…";
  try {
    const r = await api("POST", "/api/addons/terminal/exec", {
      command: cmd,
      session_id: ($("#term-session")?.value || "addon-page"),
      timeout: Number($("#term-timeout")?.value || 30),
    });
    if (out) out.textContent = _termOutputText(r) || "(no output)";
  } catch (e) {
    if (out) out.textContent = e.message || String(e);
  }
});

/* ---------------- Assistant (per-user multi-modal chat) ---------------- */
const _asstHarnessUsage = (() => {
  try {
    const v = JSON.parse(localStorage.getItem("asst-harness-usage-v1") || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (_) { return {}; }
})();

function _asstSaveHarnessUsage() {
  try {
    localStorage.setItem("asst-harness-usage-v1", JSON.stringify(_asstHarnessUsage));
  } catch (_) {}
}
const _asst = { cfg: null, history: [], images: [], audio: null, docs: [],
  busy: false, loaded: false, streaming: false,
  rec: null, recChunks: [], recStream: null, recording: false, ensured: false,
  settingsReady: false, pinnedDocs: [], skillsSel: null, promptsSel: null, mcpSel: null,
  followStream: true,
  pluginSel: null, pluginTools: [], pluginPlugins: [], farmPlugins: [],
  clientId: _assistantClientId,
  settingsStream: null, commands: [], outbox: [],
  drawerPushed: false,
  chatId: null, chatList: [], chatFilter: "", abort: null,
  deletedChatIds: new Set(),
  stopRequested: false, requestActive: false,
  streamRetry: 0, retryTimer: null };

const _asstListState = {
  chats: { page: 1, size: 8, max: 8 },
  artifacts: { page: 1, size: 8, max: 20 },
  agents: { page: 1, size: 3, max: 3 },
  automations: { page: 1, size: 4, max: 5 },
  notifications: { page: 1, size: 6, max: 6 },
};
const _asstListQuery = { artifacts: "", agents: "", automations: "", notifications: "" };

function _asstPageInfo(kind, total) {
  const st = _asstListState[kind] || { page: 1, size: 20 };
  const pages = Math.max(1, Math.ceil(total / st.size));
  st.page = Math.max(1, Math.min(st.page, pages));
  const start = (st.page - 1) * st.size;
  return { page: st.page, pages, start, end: Math.min(total, start + st.size), size: st.size, total };
}

function _asstPagerHtml(kind, total, label) {
  const info = _asstPageInfo(kind, total);
  if (info.pages <= 1) return "";
  const dis = (b) => b ? "disabled" : "";
  const bits = [
    `<button type="button" class="small" data-asst-page-kind="${kind}" data-asst-page="1" ${dis(info.page <= 1)} title="First page">First</button>`,
    `<button type="button" class="small" data-asst-page-kind="${kind}" data-asst-page="${info.page - 1}" ${dis(info.page <= 1)} title="Previous page">‹</button>`,
    `<span class="asst-pager-label">Page ${info.page} / ${info.pages}</span>`,
    `<button type="button" class="small" data-asst-page-kind="${kind}" data-asst-page="${info.page + 1}" ${dis(info.page >= info.pages)} title="Next page">›</button>`,
    `<button type="button" class="small" data-asst-page-kind="${kind}" data-asst-page="${info.pages}" ${dis(info.page >= info.pages)} title="Last page">Last</button>`,
    `<span class="hint asst-pager-range">${label || `${info.start + 1}–${info.end} of ${info.total}`}</span>`,
  ];
  return bits.join("");
}

function _asstPagerHost(hostId) {
  const sel = String(hostId || "");
  if (!sel) return null;
  return $(sel.startsWith("#") || sel.startsWith(".") || sel.includes("[")
    ? sel : "#" + sel);
}

function _asstWirePager(hostId, kind, total, rerender) {
  const host = _asstPagerHost(hostId);
  if (!host) return;
  host.querySelectorAll("[data-asst-page]").forEach((b) => {
    b.onclick = () => {
      const n = Number(b.dataset.asstPage);
      const info = _asstPageInfo(kind, total);
      if (!n || n < 1 || n > info.pages) return;
      _asstListState[kind].page = n;
      rerender();
    };
  });
}

function _asstBindWheelPager(hostId, kind, total, rerender) {
  const host = _asstPagerHost(hostId);
  if (!host) return;
  host._asstWheel = { kind, total, rerender };
  if (host._asstWheelBound) return;
  host._asstWheelBound = true;
  host.addEventListener("wheel", (e) => {
    const st = host._asstWheel;
    if (!st || Math.abs(e.deltaY) < 1) return;
    const info = _asstPageInfo(st.kind, st.total);
    if (info.pages <= 1) return;
    if (e.deltaY > 0 && info.page < info.pages) {
      e.preventDefault();
      _asstListState[st.kind].page = info.page + 1;
      st.rerender();
    } else if (e.deltaY < 0 && info.page > 1) {
      e.preventDefault();
      _asstListState[st.kind].page = info.page - 1;
      st.rerender();
    }
  }, { passive: false });
}

function _asstFitRendered(kind, host, total, rerender, step = 1) {
  const st = _asstListState[kind];
  if (!st || !host || !total || host.clientHeight <= 0) return;
  if (host.scrollHeight <= host.clientHeight + 2) {
    st.manual = true;
    return;
  }
  if (st.size <= step) return;
  st.size = Math.max(1, st.size - step);
  st.page = Math.min(st.page, Math.max(1, Math.ceil(total / st.size)));
  st.manual = true;
  requestAnimationFrame(rerender);
}

function _asstMatches(text, q) {
  return !q || String(text || "").toLowerCase().includes(q);
}

let _assistantMarkedRenderer = null;
function _assistantMarkedRendererGet() {
  if (_assistantMarkedRenderer) return _assistantMarkedRenderer;
  if (!window.marked || !window.marked.Renderer) return null;
  const r = new window.marked.Renderer();
  r.code = function (code, info) { return chatCodeHtml(code, info); };
  _assistantMarkedRenderer = r;
  return r;
}
// Reusable markdown renderer (chat, standalone blocks, previews). Returns
// sanitized HTML; falls back to the minimal chatMd parser if marked is absent.
function renderMarkdown(src) {
  try {
    // Fail closed: marked output is raw HTML, so it is only used when
    // DOMPurify is loaded; otherwise fall back to the escaping chatMd parser.
    if (window.marked && window.DOMPurify) {
      const renderer = _assistantMarkedRendererGet();
      const opts = { breaks: true, gfm: true };
      if (renderer) opts.renderer = renderer;
      const html = window.marked.parse(String(src || ""), opts);
      return window.DOMPurify.sanitize(html);
    }
  } catch (_) {}
  return (typeof chatMd === "function") ? chatMd(src) : escHtml(src || "");
}
function assistantMd(src) {
  return renderMarkdown(src);
}
// Render a Markdown block in its own element: `src` may be supplied, otherwise
// the element's current textContent is used. Adds .md-block for the shared
// markdown/code/mermaid styles and renders any diagram fences.
function renderMarkdownBlock(el, src) {
  if (!el) return null;
  const text = src == null ? String(el.textContent || "") : String(src);
  el.classList.add("md-block");
  el.innerHTML = renderMarkdown(text);
  renderMermaidIn(el);
  return el;
}
window.renderMarkdown = renderMarkdown;
window.renderMarkdownBlock = renderMarkdownBlock;

function _asstSetStatus(msg, cls) {
  if (msg === "ready" && !window.__farmReadyLogged) {
    window.__farmReadyLogged = true;
    try { _farmDiag("app_ready", { perf: Math.round(performance.now()) }); } catch (_) {}
  }
  const el = $("#asst-status");
  if (!el) return;
  el.textContent = msg;
  el.className = "serving-ind" + (cls ? " " + cls : "");
}


function _asstProviderLabel(pid) {
  const p = (_asst.providers || []).find(x => x.id === pid) ||
    (_asst.providerCatalog || []).find(x => x.id === pid);
  return (p && (p.name || p.id)) || pid || "Provider";
}

function _asstModelDisplayLabel(v) {
  if (String(v).startsWith("ollama:")) return String(v).slice("ollama:".length);
  if (String(v).startsWith("prov:")) {
    const rest = String(v).slice(5);
    const i = rest.indexOf(":");
    return i >= 0 ? rest.slice(i + 1) : rest;
  }
  return v;
}

function _asstModelOptionsHtml(list, withNone, withHarness) {
  const all = list || [];
  const groups = new Map();
  for (const v of all) {
    let key = "Local", label = v;
    if (String(v).startsWith("ollama:")) {
      key = "Ollama Cloud";
      label = _asstModelDisplayLabel(v);
    } else if (String(v).startsWith("prov:")) {
      const rest = String(v).slice(5);
      const i = rest.indexOf(":");
      const pid = i >= 0 ? rest.slice(0, i) : rest;
      key = _asstProviderLabel(pid);
      label = _asstModelDisplayLabel(v);
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ value: v, label });
  }
  const opt = (v, label) =>
    `<option value="${escHtml(v)}">${escHtml(label || v)}</option>`;
  const parts = [];
  if (withNone) parts.push('<option value="">(none)</option>');
  for (const [label, rows] of groups.entries()) {
    parts.push(`<optgroup label="${escHtml(label)}">` +
      rows.map(r => opt(r.value, r.label)).join("") + "</optgroup>");
  }
  if (withHarness && Array.isArray(_asstHarnessBackends)) {
    const hs = _asstHarnessBackends.filter(d => d && d.available && d.id);
    // Each harness is its own provider group, built from what the host
    // actually advertises (ACP configOptions or legacy models). Never a
    // hardcoded catalog.
    hs.forEach(d => {
      const base = (d.label || d.id) + (d.host ? " · " + d.host : "");
      const models = Array.isArray(d.models) ? d.models : [];
      const rows = [];
      rows.push(`<option value="harness:${escHtml(d.id)}">${escHtml(base)} · Auto</option>`);
      models.forEach(m => {
        const mv = String(m.value || "");
        if (!mv) return;
        const name = String(m.name || mv);
        const label = mv === "default"
          ? "Auto" + (m.description ? " (" + m.description + ")" : "")
          : name;
        rows.push(`<option value="harness:${escHtml(d.id)}:${escHtml(mv)}">${escHtml(label)}</option>`);
      });
      parts.push(`<optgroup label="${escHtml(base)}">` + rows.join("") + "</optgroup>");
    });
  }
  return parts.join("");
}

let _modelPickerTarget = null;

function _modelPickerRow(label, desc, active) {
  return `<button type="button" class="model-picker-item" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--panel,#171a20);color:inherit;font:inherit;text-align:left;cursor:pointer">
    <i class="fa-solid ${active ? "fa-circle-check" : "fa-circle"}" style="color:${active ? "var(--accent)" : "var(--muted,#777)"}"></i>
    <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(label)}</span>
    ${desc ? `<span class="hint" style="white-space:nowrap">${escHtml(desc)}</span>` : ""}
  </button>`;
}

function _modelPickerAttach(sel, title) {
  if (!sel) return;
  if (title) sel.__mpTitle = title;
  if (sel.dataset.mpAttached) return;
  sel.dataset.mpAttached = "1";
  sel.style.display = "none";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "model-picker-btn";
  btn.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin-top:4px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--panel,#171a20);color:inherit;font:inherit;text-align:left;cursor:pointer";
  sel.insertAdjacentElement("afterend", btn);
  const sync = () => {
    const o = sel.selectedOptions && sel.selectedOptions[0];
    btn.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(o ? o.textContent : "(choose model)")}</span><i class="fa-solid fa-chevron-down" style="opacity:.65"></i>`;
  };
  sel.__mpBtn = btn;
  sel.addEventListener("change", sync);
  try { new MutationObserver(sync).observe(sel, { childList: true, subtree: true }); } catch (_) {}
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    _modelPickerOpen(sel);
  });
  sync();
}

function _modelPickerSync(sel) {
  if (!sel || !sel.__mpBtn) return;
  const o = sel.selectedOptions && sel.selectedOptions[0];
  const span = sel.__mpBtn.querySelector("span");
  if (span) span.textContent = o ? o.textContent : "(choose model)";
}

function _modelPickerGroups(sel) {
  const groups = [], top = [];
  [...sel.children].forEach(ch => {
    if (ch.tagName === "OPTGROUP") {
      groups.push({ label: ch.label || "Models", options: [...ch.querySelectorAll("option")] });
    } else if (ch.tagName === "OPTION") {
      top.push(ch);
    }
  });
  if (top.length) groups.unshift({ label: "Default", options: top });
  if (!groups.length) groups.push({ label: "Models", options: [...sel.options] });
  return groups;
}

function _modelPickerShowProviders() {
  const sel = _modelPickerTarget;
  if (!sel) return;
  const groups = _modelPickerGroups(sel);
  const host = $("#model-picker-providers");
  const models = $("#model-picker-models");
  if (!host || !models) return;
  host.hidden = false;
  host.style.display = "flex";
  models.hidden = true;
  models.style.display = "none";
  const back = $("#model-picker-back");
  if (back) { back.hidden = true; back.style.display = "none"; }
  host.innerHTML = groups.map((g, i) => {
    const active = [...g.options].some(o => o.value === sel.value);
    return `<button type="button" data-mp-group="${i}" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--panel,#171a20);color:inherit;font:inherit;text-align:left;cursor:pointer">
      <i class="fa-solid fa-layer-group" style="color:var(--muted,#777)"></i>
      <span style="flex:1">${escHtml(g.label)}</span>
      <span class="hint">${g.options.length} model${g.options.length === 1 ? "" : "s"}${active ? " · current" : ""}</span>
    </button>`;
  }).join("");
  host.querySelectorAll("[data-mp-group]").forEach(b => {
    b.onclick = () => _modelPickerShowModels(groups[+b.dataset.mpGroup]);
  });
}

function _modelPickerShowModels(group) {
  const sel = _modelPickerTarget;
  if (!sel) return;
  const host = $("#model-picker-providers");
  const models = $("#model-picker-models");
  if (!host || !models) return;
  host.hidden = true;
  host.style.display = "none";
  models.hidden = false;
  models.style.display = "flex";
  const back = $("#model-picker-back");
  if (back) { back.hidden = false; back.style.display = "inline-flex"; }
  models.innerHTML = group.options.length
    ? group.options.map(o => {
        const active = o.value === sel.value;
        return `<span data-mp-option="${escHtml(o.value)}">${_modelPickerRow(o.textContent, active ? "current" : "", active)}</span>`;
      }).join("")
    : '<span class="hint">No options available for this select.</span>';
  models.querySelectorAll("[data-mp-option]").forEach(row => {
    row.querySelector("button")?.addEventListener("click", () => {
      sel.value = row.dataset.mpOption;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      _modelPickerClose();
    });
  });
  const t = $("#model-picker-title");
  if (t) {
    t.textContent = (group.label === "Models" || group.label === "Default")
      ? (sel.__mpTitle || "Choose model") : group.label;
  }
}

async function _modelPickerOpen(sel) {
  _modelPickerTarget = sel;
  if (sel && sel.id === "asst-agent" && !sel.options.length) {
    try { await _asstLoadAgentProfiles(); } catch (_) {}
  }
  const modal = $("#model-picker-modal");
  if (!modal) return;
  const groups = _modelPickerGroups(sel);
  if (groups.length === 1) {
    _modelPickerShowModels(groups[0]);
  } else {
    const t = $("#model-picker-title");
    if (t) t.textContent = sel.__mpTitle || "Choose model";
    _modelPickerShowProviders();
  }
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function _modelPickerClose() {
  const modal = $("#model-picker-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  _modelPickerTarget = null;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-model-picker-close]")) _modelPickerClose();
  if (e.target.closest("#model-picker-back")) _modelPickerShowProviders();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#model-picker-modal")?.classList.contains("hidden")) {
    _modelPickerClose();
  }
});

function _asstFillModelSelect(id, list, withNone) {
  const sel = $(id);
  if (!sel) return;
  const cur = sel.value;
  const all = list || [];
  sel.innerHTML = _asstModelOptionsHtml(all, withNone, id === "#asst-chat" || id === "#asst-vision") ||
    '<option value="">(none)</option>';
  if (id === "#asst-extract-model") {
    const first = sel.querySelector('option[value=""]');
    if (first) first.textContent = "Same as chat";
  }
  if (cur && id === "#asst-decision" && !all.includes(cur) &&
      (cur === "local:laya" || cur === "__chat__")) {
    sel.insertAdjacentHTML("beforeend", `<option value="${escHtml(cur)}">${escHtml(cur === "__chat__" ? "Use current chat model (local fallback)" : "Local Laya")}</option>`);
    sel.value = cur;
  } else if (cur && (all.includes(cur) || String(cur).startsWith("harness:"))) {
    sel.value = cur;
  } else if (cur) {
    // Keep the user's chosen model even when it is not in the current list
    // (e.g. it was killed/unloaded). Never silently switch to a different
    // model — show it as unavailable and let the server report it.
    const opt = document.createElement("option");
    opt.value = cur;
    opt.textContent = _asstModelDisplayLabel(cur) + " · unavailable";
    sel.appendChild(opt);
    sel.value = cur;
  } else if (withNone) {
    sel.value = "";
  } else {
    sel.value = all[0] || "";
  }
  _modelPickerSync(sel);
}

function _asstAnnotateVisionSelects() {
  const c = _asst.cfg || {};
  const chatSel = $("#asst-chat");
  if (!chatSel) return;
  const visSet = new Set(c.vision || []);
  chatSel.querySelectorAll("option").forEach(o => {
    if (visSet.has(o.value)) o.textContent = _asstModelDisplayLabel(o.value) + " · vision";
  });
}

function _asstRefreshModelSelects() {
  const c = _asst.cfg || {};
  _asstFillModelSelect("#asst-chat", c.chat);
  _asstFillModelSelect("#asst-vision", c.vision, true);
  _asstFillModelSelect("#asst-audio", c.audio, true);
  _asstFillModelSelect("#asst-tts", c.tts, true);
  _asstFillModelSelect("#asst-embed", c.embedding, true);
  _asstFillModelSelect("#asst-decision", c.decision, true);
  if (_isStandalone()) {
    const dsel = $("#asst-decision");
    if (dsel && ![...dsel.options].some(o => o.value === "__chat__")) {
      dsel.insertAdjacentHTML("beforeend",
        '<option value="__chat__">Use current chat model (local fallback)</option>');
    }
    if (dsel && ![...dsel.options].some(o => o.value === "local:laya")) {
      dsel.insertAdjacentHTML("beforeend",
        '<option value="local:laya">Local Laya (install in Local settings)</option>');
    }
    if (dsel && !dsel.value) dsel.value = "__chat__";
  }
  _asstFillModelSelect("#asst-extract-model", c.chat);
  _asstFillModelSelect("#asst-dream-model", c.chat);
  _asstAnnotateVisionSelects();
  [["#asst-chat", "Chat model"], ["#asst-extract-model", "Extraction model"], ["#asst-dream-model", "Dream model"],
   ["#asst-vision", "Vision model"],
   ["#asst-audio", "Audio model"], ["#asst-tts", "TTS model"],
   ["#asst-embed", "Embedding model"],
   ["#asst-decision", "Decision model"],
   ["#asst-agent", "Agent profile"]].forEach(([id, title]) => {
    _modelPickerAttach($(id), title);
  });
  try { _asstRenderAgentModels(); } catch (_) {}
  try { _usageRenderSelected(); } catch (_) {}
}

function _asstModelSig(c) {
  c = c || {};
  return JSON.stringify([c.chat || [], c.vision || [], c.audio || [],
                         c.tts || [], c.embedding || [], c.decision || []]);
}
async function _asstReloadConfig(force) {
  try {
    const c = await api("GET", "/api/assistant/config");
    if (!c) return;
    const changed = _asstModelSig(c) !== _asstModelSig(_asst.cfg);
    _asst.cfg = c;
    if (changed || force) {
      _asstRenderConfig();
      _asstRefreshModelSelects();
    }
  } catch (_) {}
}
let _asstModelPollTimer = null;
function _asstModelPollStart() {
  if (_asstModelPollTimer) return;
  _asstModelPollTimer = setInterval(() => {
    if (document.visibilityState === "hidden") return;
    if (document.querySelector("#tab-assistant.active")) _asstReloadConfig(false);
  }, 30000);
}

function _asstRenderConfig() {
  const c = _asst.cfg || {};
  // the standalone empty state depends on whether any chat model exists
  if (!(_asst.history || []).length && document.body.dataset.farmMode === "standalone") {
    try { _asstRenderHistory(); } catch (_) {}
  }
  _asst.farmPlugins = Array.isArray(c.installed_plugins) ? c.installed_plugins : [];
  _asstFillModelSelect("#asst-chat", c.chat);
  _asstFillModelSelect("#asst-extract-model", c.chat);
  _asstFillModelSelect("#asst-dream-model", c.chat);
  const agentLabel = $("#asst-agent-label");
  if (agentLabel) agentLabel.hidden = !c.desktop_agent;
  _asstLoadCommands();
  if (c.desktop_agent) {
    _asstLoadAgentProfiles();
    _asstLoadCustomEditors();
    _asstLoadPluginCatalog();
  }
  _asstAnnotateVisionSelects();
  _asstFillModelSelect("#asst-vision", c.vision, true);
  _asstFillModelSelect("#asst-audio", c.audio, true);
  _asstFillModelSelect("#asst-tts", c.tts, true);
  _asstFillModelSelect("#asst-embed", c.embedding, true);
  _asstFillModelSelect("#asst-decision", c.decision, true);
  const colls = Array.from(new Set([...(c.collections || []), ...(c.collections_granted || [])]));
  const csel = $("#asst-collection");
  if (csel) {
    const cur = csel.value;
    csel.innerHTML = '<option value="">(none)</option>' +
      colls.map(n => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join("");
    if (cur && colls.includes(cur)) csel.value = cur;
  }
  _asstRenderTools();
  _asstUpdateMemoryUi();
  _asstUpdateActions();
  _asstUpdateFeatureGates();
  _asstUpdateContextBudget();
  const desktopTab = $("#asst-side-desktop-tab");
  if (desktopTab) desktopTab.hidden = false;
  _asstRenderDesktopState(c);
  const cloudSec = document.querySelector('[data-asst-sec="cloud"]');
  const cloudPanel = document.querySelector('[data-asst-panel="cloud"]');
  const admin = !!c.cloud_admin;
  if (cloudSec) cloudSec.hidden = false;
  // Keep the Cloud API panel hidden unless it is the selected section; it used
  // to be forced visible, which showed Models and Cloud API stacked on open.
  if (cloudPanel) cloudPanel.hidden =
    !(cloudSec && cloudSec.classList.contains("active"));
  const ollamaAdmin = $("#asst-ollama-admin");
  if (ollamaAdmin) ollamaAdmin.hidden = !admin;
  const conc = $("#asst-cloud-concurrency");
  if (conc && c.cloud_concurrency) conc.value = c.cloud_concurrency;
  if (admin) _asstRenderCloudAdmin(!!c.cloud_configured);
  _asstRenderCloudModelCards();
  _asstLoadProviders().catch(() => {});
}

async function _asstLoadPluginCatalog() {
  if (!(_asst.cfg || {}).desktop_agent_connected) {
    _asst.pluginTools = [];
    _asst.pluginPlugins = [];
    _asstRenderTools();
    _asstUpdateFeatureGates();
    return;
  }
  try {
    const p = await api("GET", "/api/assistant/desktop/plugin-catalog");
    _asst.pluginTools = Array.isArray(p.tools) ? p.tools : [];
    _asst.pluginPlugins = Array.isArray(p.plugins) ? p.plugins : [];
    const sig = JSON.stringify({
      tools: _asst.pluginTools.map(t => [t.id, t.tool]),
      plugins: _asst.pluginPlugins.map(p => [p.id, p.name]),
    });
    if (sig !== _asstPluginCatalogSig) {
      _asstPluginCatalogSig = sig;
      _asstRenderTools();
      _asstUpdateFeatureGates();
    }
  } catch (_) {
    _asst.pluginTools = [];
    _asst.pluginPlugins = [];
    _asstRenderTools();
    _asstUpdateFeatureGates();
  }
}

let _asstHarnessCardsSig = "";
let _asstPluginCatalogSig = "";

function _asstRenderMachineChip(c) {
  const chip = $("#asst-machine-chip");
  if (!chip) return;
  const target = (c && c.terminal_target) || "sandbox";
  const home = _isStandalone() ? "This computer" : "Farm";
  let label = home;
  if (target === "sandbox") {
    label = _isStandalone() ? "Docker sandbox · Open Terminal" : home + " · Open Terminal";
  } else if (target === "farm") {
    label = _isStandalone() ? "This computer" : "Farm native";
  } else {
    const hid = String((c && c.desktop_agent_selected) || "");
    const h = ((c && c.desktop_agent_harnesses) || []).find(x => x.id === hid);
    label = (h && (h.name || h.host)) || hid || home;
  }
  const text = chip.querySelector("span");
  if (text) text.textContent = label;
  chip.title = "Current machine: " + label;
}

function _asstRenderDesktopState(c) {
  _asstRenderMachineChip(c);
  const desktop = $("#asst-desktop-agent");
  if (desktop) desktop.hidden = false;
  const host = $("#asst-harness-cards");
  if (_isStandalone()) {
    const target = c.terminal_target || "farm";
    const localSel = target !== "sandbox";
    const sandboxSel = target === "sandbox";
    const docker = _hostDepsCache.docker || {};
    const dockerReady = !!docker.ready;
    if (host) host.innerHTML = `
      <div class="asst-harness-card${localSel ? " sel" : ""}" data-harness-id="local" role="button" tabindex="0">
        <div class="hn"><span class="asst-harness-dot live"></span>This computer</div>
        <div class="hd">local shell · ${escHtml(c.workspace || "home")}</div></div>
      <div class="asst-harness-card${sandboxSel ? " sel" : ""}${dockerReady ? "" : " dim"}" data-harness-id="sandbox" role="button" tabindex="0">
        <div class="hn"><span class="asst-harness-dot ${dockerReady ? "live" : ""}"></span>Docker sandbox</div>
        <div class="hd">${dockerReady ? "Open Terminal · Linux bash" : "Docker required · install in Local settings"}</div></div>`;
    const hint = $("#asst-desktop-agent-hint");
    if (hint) hint.textContent = sandboxSel
      ? "Commands run in the local Docker sandbox. Install/start Docker in Harness Settings → Local if this fails."
      : "Commands run locally on this computer. Choose Docker sandbox for an isolated Linux shell; there is no farm or companion in local mode.";
    ["#asst-git-status", "#asst-git-diff", "#asst-fs-root"].forEach(x => {
      const b = $(x); if (b) b.disabled = true;
    });
    return;
  }
  const list = c.desktop_agent_harnesses || [];
  const sel = c.desktop_agent_selected || "";
  const target = c.terminal_target || "sandbox";
  const noneSel = target === "sandbox";
  const farmSel = target === "farm" && !!c.farm_native_admin;
  const sig = JSON.stringify({
    sel, noneSel,
    list: list.map(h => [h.id, h.name, h.workspace, h.connected]),
  });
  if (host && sig !== _asstHarnessCardsSig) {
    _asstHarnessCardsSig = sig;
    const none = `<div class="asst-harness-card${noneSel ? " sel" : ""}" data-harness-id="none" role="button" tabindex="0">
      <div class="hn"><span class="asst-harness-dot live"></span>Open Terminal</div>
      <div class="hd">farm Docker sandbox</div></div>` +
      (c.farm_native_admin
        ? `<div class="asst-harness-card${farmSel ? " sel" : ""}" data-harness-id="farm-native" role="button" tabindex="0">
            <div class="hn"><span class="asst-harness-dot live"></span>Farm native (admin)</div>
            <div class="hd">farm host shell · service user</div></div>`
        : "");
    const cards = list.map(h => {
      const cls = "asst-harness-card" + (h.id === sel && target === "companion" ? " sel" : "");
      return `<div class="${cls}" data-harness-id="${escHtml(h.id)}" role="button" tabindex="0">
        <div class="hn"><span class="asst-harness-dot live"></span>${escHtml(h.name || h.id)}</div>
        <div class="hd">online${h.workspace ? " · " + escHtml(h.workspace) : " · terminal home (no workspace)"}</div>
      </div>`;
    }).join("");
    host.innerHTML = none + cards;
  }
  const hint = $("#asst-desktop-agent-hint");
  if (hint) {
    if (farmSel) {
      hint.textContent = "Using the farm host native shell (admin). Commands run as the farm service user, not in Docker.";
    } else if (noneSel) {
      hint.textContent = "Using the farm Open Terminal sandbox.";
    } else if (c.desktop_agent_connected) {
      hint.textContent = c.desktop_agent_workspace
        ? "Workspace: " + c.desktop_agent_workspace
        : "Connected. Terminal runs in the companion home folder; choose a workspace in the companion for file/git tools.";
      _asstLoadPermissions();
      _asstLoadPluginCatalog();
    } else {
      hint.textContent = "No live companion — using Open Terminal. Open the companion on that machine to connect.";
    }
  }
  // Only the companion backend requires a desktop workspace; farm-native
  // and the sandbox can browse/status their own chat workspace.
  const noWs = target === "companion" && !c.desktop_agent_workspace;
  ["#asst-git-status", "#asst-git-diff", "#asst-code-index", "#asst-fs-root"].forEach(x => {
    const b = $(x);
    if (b) b.disabled = !!noWs;
  });
}

async function _asstSelectHarness(id) {
  window._farmSwitchGuardUntil = Date.now() + 8000;
  _farmDiag("switch_backend", { to: id, from: (_asst.cfg || {}).terminal_target });
  const cfg = _asst.cfg || (_asst.cfg = {});
  if (_isStandalone()) {
    const target = id === "sandbox" ? "sandbox" : "farm";
    cfg.terminal_target = target;
    cfg.desktop_agent_selected = "none";
    cfg.desktop_agent_connected = false;
    _asstRenderDesktopState(cfg);
    _asstScheduleSave(true);
    try { await api("POST", "/api/assistant/terminal-target", { target }); } catch (_) {}
    toast(target === "sandbox" ? "Using Docker sandbox" : "Using this computer", "ok");
    return;
  }
  try {
    // Paint the selection immediately; backend sync is not on the critical path.
    if (id === "farm-native") {
      cfg.terminal_target = "farm";
      cfg.desktop_agent_selected = "none";
      cfg.desktop_agent_connected = false;
      cfg.desktop_agent_workspace = "";
      _asstRenderDesktopState(cfg);
      _asstScheduleSave(true);
      toast("Using farm native terminal", "ok");
      try { _asstIndexStatus(); } catch (_) {}
      try { _asstDesktopPanel(""); } catch (_) {}
      await api("POST", "/api/assistant/terminal-target", { target: "farm" });
      try {
        await api("POST", "/api/assistant/companion/harnesses/select", { id: "none" });
      } catch (_) {}
      try {
        _asst.cfg = await api("GET", "/api/assistant/config");
        _asstRenderConfig();
      } catch (_) {}
      try { await _asstIndexStatus(); } catch (_) {}
      return;
    }
    if (id === "none") {
      cfg.terminal_target = "sandbox";
      cfg.desktop_agent_selected = "none";
      cfg.desktop_agent_connected = false;
      _asstRenderDesktopState(cfg);
      _asstScheduleSave(true);
      toast("Using Open Terminal", "ok");
      await api("POST", "/api/assistant/terminal-target", { target: "sandbox" });
      await api("POST", "/api/assistant/companion/harnesses/select", { id: "none" });
      return;
    }
    const h = (cfg.desktop_agent_harnesses || []).find(x => x.id === id);
    cfg.desktop_agent_selected = id;
    cfg.terminal_target = "companion";
    cfg.desktop_agent_connected = id !== "none" && !!(h && h.connected);
    cfg.desktop_agent_workspace = h ? (h.workspace || "") : "";
    _asstRenderDesktopState(cfg);
    const t = $("#asst-terminal-toggle");
    if (t && !t.checked) t.checked = true;
    _asstScheduleSave(true);
    toast("Machine selected", "ok");
    if (_asst.chatId) _asstSaveHistory();
    _asstRefreshHarnessState();
    await api("POST", "/api/assistant/terminal-target", { target: "companion" });
    await api("POST", "/api/assistant/companion/harnesses/select", { id });
  } catch (e) {
    toast("Could not select machine: " + (e.message || e), "bad");
    try {
      _asst.cfg = await api("GET", "/api/assistant/config");
      _asstRenderConfig();
    } catch (_) {}
  } finally {
    window._farmSwitchGuardUntil = Date.now() + 4000;
    _farmDiag("switch_backend_done", { target: id,
      now: (_asst.cfg || {}).terminal_target });
  }
}

async function _asstRefreshHarnessState() {
  if (!_asst.loaded) return;
  if (document.hidden || !document.querySelector("#tab-assistant.active")) return;
  try {
    const r = await api("GET", "/api/assistant/companion/harnesses");
    const cfg = _asst.cfg || {};
    cfg.desktop_agent_harnesses = r.harnesses || [];
    cfg.desktop_agent_selected = r.selected || "";
    const h = cfg.desktop_agent_harnesses.find(
      x => x.id === cfg.desktop_agent_selected);
    cfg.desktop_agent_connected = cfg.desktop_agent_selected !== "none" &&
      !!(h && h.connected);
    cfg.desktop_agent_workspace = h ? (h.workspace || "") : "";
    _asstRenderDesktopState(cfg);
  } catch (_) {}
}

function _asstRenderCloudAdmin(configured) {
  const hint = $("#asst-cloud-hint");
  if (!hint) return;
  hint.textContent = configured
    ? "Key saved in the vault — cloud models are available to grant in Access."
    : "Not configured — the Harness stays on local models.";
  const usage = $("#asst-cloud-usage");
  if (configured) _asstLoadCloudAdminStatus();
  else if (usage) usage.textContent = "";
}

async function _asstLoadCloudAdminStatus() {
  const el = $("#asst-cloud-usage");
  if (!el) return;
  try {
    const s = await api("GET", "/api/assistant/cloud/status");
    if (!s.configured) { el.textContent = ""; return; }
    if (s.error) { el.textContent = "Ollama Cloud: " + s.error; return; }
    const b = s.balance || {}, u = s.usage_24h || {};
    const usd = (n) => "$" + Number(n || 0).toFixed(2);
    const bits = [];
    if (b.included_usd != null) {
      bits.push("Included " + usd(b.included_usd) +
        (b.allowance_usd != null ? " / " + usd(b.allowance_usd) : ""));
    }
    if (b.session_percent != null) bits.push(`Session ${b.session_percent}%`);
    if (b.weekly_percent != null) bits.push(`Weekly ${b.weekly_percent}%`);
    if (b.purchased_usd != null) bits.push("Purchased " + usd(b.purchased_usd));
    if (u.requests != null) {
      bits.push(`24h: ${u.requests} req · $` +
        Number(u.usd || 0).toFixed(4));
    }
    if (u.input_tokens != null || u.output_tokens != null) {
      bits.push(_asstFmtTokens((u.input_tokens || 0) +
        (u.output_tokens || 0)) + " tokens");
    }
    el.textContent = bits.join(" · ");
  } catch (_) {
    el.textContent = "";
  }
}

function _asstDesktopPanel(html) {
  const el = $("#asst-desktop-panel");
  if (el) el.innerHTML = html;
}

async function _asstDesktopGitStatus() {
  const tgt = String((_asst.cfg || {}).terminal_target || "sandbox");
  if (tgt !== "companion") {
    _asstDesktopPanel("Loading git status…");
    try {
      const r = await api("GET", "/api/assistant/repo/status?chat_id=" +
        encodeURIComponent(_asstChatId()));
      _asstDesktopPanel(`<pre style="max-height:240px;overflow:auto;white-space:pre-wrap">${escHtml(r.output || "(clean)")}</pre>`);
    } catch (e) { _asstDesktopPanel("Status: " + escHtml(String(e.message || e))); }
    return;
  }
  _asstDesktopPanel("Loading git status…");
  try {
    const d = await api("GET", "/api/assistant/desktop/git/status");
    const files = d.files || [];
    _asstDesktopPanel(
      `<b>Branch:</b> ${escHtml(d.branch || "(detached)")}` +
      (files.length ? "<br>" + files.map(f =>
        `<code>${escHtml(f.status)}</code> ${escHtml(f.path)}`).join("<br>")
        : "<br>No changes."));
  } catch (e) {
    const m = String(e.message || e);
    _asstDesktopPanel(/not a git repo|not a git repository|exit status 128/i.test(m)
      ? "This workspace is not a Git repository. Choose a repo folder to use Status/Diff/Index."
      : "Git status failed: " + escHtml(m));
  }
}

async function _asstDesktopGitDiff() {
  const tgt = String((_asst.cfg || {}).terminal_target || "sandbox");
  if (tgt !== "companion") {
    _asstDesktopPanel("Loading diff…");
    try {
      const r = await api("GET", "/api/assistant/repo/diff?chat_id=" +
        encodeURIComponent(_asstChatId()));
      _asstDesktopPanel(`<pre style="max-height:240px;overflow:auto;white-space:pre-wrap">${escHtml(r.output || "(no diff)")}</pre>`);
    } catch (e) { _asstDesktopPanel("Diff: " + escHtml(String(e.message || e))); }
    return;
  }
  _asstDesktopPanel("Loading diff…");
  try {
    const d = await api("GET", "/api/assistant/desktop/git/diff");
    _asstDesktopPanel(`<pre style="max-height:240px;overflow:auto;white-space:pre-wrap">${escHtml(d.diff || "(no diff)")}</pre>`);
  } catch (e) {
    const m = String(e.message || e);
    _asstDesktopPanel(/not a git repo|not a git repository|exit status 128/i.test(m)
      ? "This workspace is not a Git repository. Choose a repo folder to use Status/Diff/Index."
      : "Git diff failed: " + escHtml(m));
  }
}

async function _asstIndexStatus() {
  const el = $("#asst-index-status");
  if (!el) return;
  try {
    const r = await api("GET", "/api/assistant/repo/index/status?chat_id=" +
      encodeURIComponent(_asstChatId()));
    const a = (r && r.active) || {};
    const tgt = String((_asst.cfg || {}).terminal_target || (r && r.target) || "sandbox");
    const ws = String((r && r.workspace) || _asst.activeChatMeta?.workspace || "").trim();
    let label = "workspace: not set";
    if (ws) label = "workspace: " + ws;
    if (ws && r && r.workspace_ok === false && tgt !== "companion") {
      label += " (not accessible on this machine)";
    }
    el.textContent = label + " · " + (a.collection
      ? "code index: " + a.collection + " · " + (a.files || 0) + " files"
      : "code index: not built");
  } catch (_) { el.textContent = ""; }
}
async function _asstCodeIndex() {
  _asstIndexStatus();
  _asstDesktopPanel("Indexing this workspace…");
  try {
    const r = await api("POST", "/api/assistant/repo/index", {
      chat_id: _asstChatId(),
    });
    const entry = (r && r.code_index) || {};
    _asstDesktopPanel("Indexed " + (entry.files || 0) + " files into " +
      escHtml(entry.collection || "the code lane") + ".");
    _farmDiag("index_ok", { files: entry.files || 0,
      collection: entry.collection || "" });
    _asstIndexStatus();
  } catch (e) {
    const msg = String(e.message || e);
    _asstDesktopPanel("Index failed: " + escHtml(msg));
    _farmDiag("index_error", { message: msg,
      chat_id: _asstChatId(),
      target: String((_asst.cfg || {}).terminal_target || "") });
  }
}
async function _asstFarmBrowse(path = "") {
  const cid = _asstChatId();
  const old = $("#asst-fs-modal"); if (old) old.remove();
  const back = document.createElement("div");
  back.id = "asst-fs-modal"; back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-fs-close></div>
    <div class="modal-dialog asst-fs-dialog" role="dialog" aria-modal="true" aria-label="Farm workspace files">
      <div class="modal-header">
        <h3><i class="fa-solid fa-folder-tree"></i> Farm workspace</h3>
        <button type="button" class="small" data-fs-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="asst-fs-body">
        <div class="asst-fs-head"><span class="hint" id="asst-farm-crumb">/</span>
          <button type="button" class="small" id="asst-farm-use"><i class="fa-solid fa-check"></i> Use this folder</button>
        </div>
        <div id="asst-farm-list" class="asst-fs-tree"><span class="hint">Loading…</span></div>
        <div id="asst-farm-preview" class="asst-fs-preview hint"></div>
      </div>
    </div>`;
  _asstMountModal(back);
  const close = () => back.remove();
  back.querySelectorAll("[data-fs-close]").forEach(el => el.addEventListener("click", close));
  const list = $("#asst-farm-list"), crumb = $("#asst-farm-crumb");
  let cur = { path: "", abs: "" };
  const load = async (rel) => {
    list.innerHTML = '<span class="hint">Loading…</span>';
    try {
      const r = await api("GET", "/api/assistant/repo/files?chat_id=" +
        encodeURIComponent(cid) + "&path=" + encodeURIComponent(rel || ""));
      cur = { path: r.path || "", abs: r.abs || "" };
      const use = $("#asst-farm-use");
      const sandbox = r.backend === "sandbox";
      if (use) {
        use.disabled = sandbox;
        use.title = sandbox ? "Open Terminal files are read-only here" : "";
      }
      crumb.textContent = (sandbox ? "sandbox: " : "") +
        ((r.workspace || "") + "/" + (r.path || "")).replace(/\/+$/, "/") +
        (r.git === false && !sandbox && (r.path || "").length
          ? "  (not a git repo — Index needs a repo)" : "") +
        (r.workspace_set === false && !sandbox
          ? "  (choose a folder to set this chat's workspace)" : "");
      const rows = ['<button type="button" class="asst-fs-row dir" data-nav=".."><i class="fa-solid fa-arrow-up"></i><span>..</span></button>'];
      for (const e of (r.entries || [])) {
        rows.push(`<button type="button" class="asst-fs-row ${e.type === "dir" ? "dir" : ""}" data-nav="${escHtml(e.path)}" data-file="${e.type === "file" ? "1" : ""}">` +
          `<i class="fa-solid ${e.type === "dir" ? "fa-folder" : "fa-file"}"></i><span>${escHtml(e.name)}</span></button>`);
      }
      list.innerHTML = rows.join("") || '<span class="hint">Empty folder.</span>';
    } catch (e) {
      list.innerHTML = `<span class="status-bad">${escHtml(String(e.message || e))}</span>`;
    }
  };
  list.addEventListener("click", async (ev) => {
    const row = ev.target.closest ? ev.target.closest("[data-nav]") : null;
    if (!row) return;
    const nav = row.dataset.nav;
    const rel = cur.path ? cur.path.replace(/\/+$/, "") : "";
    let next = nav === ".."
      ? rel.split("/").slice(0, -1).join("/")
      : (rel ? rel + "/" : "") + nav;
    if (row.dataset.file) {
      try {
        const r = await api("GET", "/api/assistant/repo/files?chat_id=" +
          encodeURIComponent(cid) + "&path=" + encodeURIComponent(next));
        $("#asst-farm-preview").innerHTML =
          `<pre style="max-height:280px;overflow:auto;white-space:pre-wrap">${escHtml(r.content || "")}</pre>`;
      } catch (e) {
        const pv = $("#asst-farm-preview"); if (pv) pv.textContent = String(e.message || e);
      }
      return;
    }
    load(next);
  });
  $("#asst-farm-use")?.addEventListener("click", async () => {
    if (!cur.abs) return;
    try {
      let useId = cid || _asstChatId();
      if (!useId) {
        // No chat open yet: create one so the folder has somewhere to live.
        const title = (cur.abs.split(/[\\/]/).filter(Boolean).pop() || "New chat").slice(0, 60);
        const c = await api("POST", "/api/assistant/chats", { title: title });
        useId = String((c && c.id) || "");
        if (!useId) throw new Error("could not create a chat");
        _asst.chatId = useId;
        _asst.activeChatMeta = c;
      }
      await api("POST", "/api/assistant/chats/" + encodeURIComponent(useId) + "/workspace",
        { workspace: cur.abs });
      if (_asst.activeChatMeta) _asst.activeChatMeta.workspace = cur.abs;
      close();
      try { await _asstSelectChat(useId); } catch (_) {}
      _asstIndexStatus();
    } catch (e) {
      const pv = $("#asst-farm-preview"); if (pv) pv.textContent = String(e.message || e);
    }
  });
  load(path);
}

async function _asstDesktopBrowse(path = "") {
  const old = $("#asst-fs-modal");
  if (old) old.remove();
  const back = document.createElement("div");
  back.id = "asst-fs-modal";
  back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-fs-close></div>
    <div class="modal-dialog asst-fs-dialog" role="dialog" aria-modal="true" aria-label="Workspace files">
      <div class="modal-header">
        <h3><i class="fa-solid fa-folder-tree"></i> Workspace files</h3>
        <button type="button" class="small" data-fs-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="asst-fs-body">
        <div class="asst-fs-head"><span class="hint">Click folders to expand · click files to preview</span></div>
        <div id="asst-fs-tree" class="asst-fs-tree"><span class="hint">Loading…</span></div>
        <div id="asst-fs-preview" class="asst-fs-preview hint"></div>
      </div>
    </div>`;
  _asstMountModal(back);
  const close = () => back.remove();
  back.querySelectorAll("[data-fs-close]").forEach((el) =>
    el.addEventListener("click", close));
  const onkey = (e) => { if (e.key === "Escape") { document.removeEventListener("keydown", onkey); close(); } };
  document.addEventListener("keydown", onkey);
  const tree = $("#asst-fs-tree");
  if (!tree) return;
  tree.innerHTML = "";
  try {
    tree.appendChild(await _asstFsDirRow("", "Workspace", 0, true));
  } catch (e) {
    tree.innerHTML = `<span class="status-bad">Browse failed: ${escHtml(e.message || e)}</span>`;
  }
}

function _asstFsAbsolute(rel) {
  const root = String((_asst.cfg || {}).desktop_agent_workspace || "");
  const absoluteRoot = /^([A-Za-z]:[\\/]|\/)/.test(root);
  if (!root || !absoluteRoot) return String(rel || "");
  if (!rel) return root;
  const sep = root.includes("\\") ? "\\" : "/";
  return root.replace(/[\\/]+$/, "") + sep +
    String(rel).replace(/[\\/]+/g, sep);
}

async function _asstFsDirRow(path, label, depth, open = false) {
  const wrap = document.createElement("div");
  wrap.className = "asst-fs-node";
  const row = document.createElement("button");
  row.type = "button";
  row.className = "asst-fs-row dir";
  row.style.paddingLeft = (6 + depth * 16) + "px";
  row.innerHTML = `<i class="fa-solid fa-chevron-right asst-fs-caret"></i>` +
    `<i class="fa-solid fa-folder asst-fs-icon"></i>` +
    `<span>${escHtml(label || path || "Workspace")}</span>` +
    `<span class="asst-fs-use" title="Use this folder as the workspace" role="button"><i class="fa-solid fa-check"></i> Use</span>`;
  row.querySelector(".asst-fs-use")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    _asstDesktopSetWorkspace(_asstFsAbsolute(path));
  });
  const kids = document.createElement("div");
  kids.className = "asst-fs-kids";
  kids.hidden = true;
  let loaded = false;
  const load = async () => {
    if (loaded) return;
    loaded = true;
    kids.innerHTML = `<div class="hint" style="padding-left:${6 + (depth + 1) * 16}px">Loading…</div>`;
    try {
      const d = await api("GET", "/api/assistant/desktop/fs?path=" +
        encodeURIComponent(path));
      const entries = d.entries || [];
      kids.innerHTML = "";
      for (const x of entries) {
        if (x.type === "dir") {
          kids.appendChild(await _asstFsDirRow(x.path, x.name,
            depth + 1, false));
        } else {
          kids.appendChild(_asstFsFileRow(x, depth + 1));
        }
      }
      if (!entries.length) {
        kids.innerHTML = `<div class="hint" style="padding-left:${6 + (depth + 1) * 16}px">Empty folder</div>`;
      }
    } catch (e) {
      kids.innerHTML = `<div class="status-bad" style="padding-left:${6 + (depth + 1) * 16}px">${escHtml(e.message || e)}</div>`;
    }
  };
  row.addEventListener("click", async () => {
    const willOpen = kids.hidden;
    kids.hidden = !willOpen;
    row.classList.toggle("open", willOpen);
    if (willOpen) await load();
  });
  wrap.append(row, kids);
  if (open) {
    kids.hidden = false;
    row.classList.add("open");
    await load();
  }
  return wrap;
}

async function _asstDesktopSetWorkspace(path) {
  try {
    const r = await api("POST", "/api/assistant/desktop/workspace",
      { path: String(path || "") });
    const next = String(r.workspace || path || "");
    if (_asst.cfg) {
      _asst.cfg.desktop_agent_workspace = next;
      const hint = $("#asst-desktop-agent-hint");
      if (hint) hint.textContent = next
        ? "Workspace: " + next
        : "Using the companion home folder.";
    }
    $("#asst-fs-modal")?.remove();
    if (_asst.chatId) _asstSaveHistory();
    toast("Workspace changed", "ok");
    _asstRefreshHarnessState();
  } catch (e) {
    toast("Could not change workspace: " + (e.message || e), "bad");
  }
}

function _asstFsFileRow(x, depth) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "asst-fs-row file";
  row.style.paddingLeft = (6 + depth * 16) + "px";
  row.innerHTML = `<i class="fa-solid fa-file asst-fs-icon"></i>` +
    `<span>${escHtml(x.name || x.path)}</span>` +
    `<span class="asst-fs-size">${_asstFmtBytes(x.size)}</span>`;
  row.addEventListener("click", () => _asstDesktopRead(x.path));
  return row;
}

async function _asstDesktopRead(path) {
  const preview = $("#asst-fs-preview");
  const target = preview || $("#asst-desktop-panel");
  if (!target) return;
  target.innerHTML = "Loading file…";
  try {
    const d = await api("GET", "/api/assistant/desktop/file?path=" +
      encodeURIComponent(path));
    const text = d.encoding === "base64" ? "(binary file)" : (d.content || "");
    target.innerHTML =
      `<div class="asst-fs-preview-head"><code>${escHtml(path)}</code>` +
      ` <span class="hint">${_asstFmtBytes(d.size)}${d.truncated ? " · truncated" : ""}</span></div>` +
      `<pre style="max-height:300px;overflow:auto;white-space:pre-wrap">${escHtml(text)}</pre>`;
  } catch (e) {
    target.innerHTML = `<span class="status-bad">Read failed: ${escHtml(e.message || e)}</span>`;
  }
}

async function _asstLoadProviders(force = false) {
  if (_asst.providersLoaded && !force) {
    _asstRenderProviderCards();
    return;
  }
  const host = $("#asst-provider-cards");
  if (host && !(_asst.providerCatalog || []).length) {
    host.innerHTML = '<span class="hint">Loading providers…</span>';
  }
  const needCatalog = !(_asst.providerCatalog || []).length;
  const [p, cat] = await Promise.all([
    api("GET", "/api/assistant/providers").catch(() => ({ providers: [] })),
    needCatalog
      ? api("GET", "/api/assistant/providers/catalog").catch(() => ({ providers: [] }))
      : Promise.resolve(null),
  ]);
  _asst.providers = Array.isArray(p.providers) ? p.providers : [];
  if (cat) _asst.providerCatalog = cat.providers || [];
  _asst.providersLoaded = true;
  _asstRenderProviderCards();
  _asstRefreshModelSelects();
}


function _asstRenderProviderCards() {
  const host = $("#asst-provider-cards");
  if (!host) return;
  if (!(_asst.providerCatalog || []).length && !(_asst.providers || []).length) {
    host.innerHTML = '<span class="hint">Loading providers…</span>';
    return;
  }
  const configured = new Map((_asst.providers || []).map(p => [p.id, p]));
  const rows = [...(_asst.providerCatalog || [])];
  for (const p of (_asst.providers || [])) {
    if (!rows.some(x => x.id === p.id)) rows.push(p);
  }
  const ollamaOn = !!(_asst.cfg && _asst.cfg.cloud_configured);
  host.innerHTML = rows.map(p => {
    const isOllama = p.id === "ollama";
    const isInternal = !!p.internal || p.id === "anthropic";
    const saved = configured.get(p.id);
    const connected = isOllama ? ollamaOn : !!saved;
    const status = isOllama
      ? (ollamaOn ? '<span class="asst-provider-status on"><span class="pulse"></span> connected</span>'
                  : '<span class="asst-provider-status">not configured</span>')
      : saved
        ? `<span class="asst-provider-status on"><span class="pulse"></span> ${(saved.models || []).length} model(s)</span>`
        : '<span class="asst-provider-status">not configured</span>';
    return `<button type="button" class="server-chip asst-provider-card${connected ? " connected" : ""}" data-provider-card="${escHtml(p.id)}">
      <b>${escHtml((saved && saved.name) || p.name || p.id)}</b>
      <span class="chip-sub">${escHtml(isInternal ? "Farm-managed bridge" : (p.base_url || ""))}</span>
      ${status}
      <span class="hint" style="font-size:11px">${escHtml(p.note || (p.models || []).slice(0, 2).join(", "))}</span>
    </button>`;
  }).join("");
  host.querySelectorAll("[data-provider-card]").forEach(b => {
    b.onclick = () => _asstOpenProviderCard(b.dataset.providerCard);
  });
}

function _asstRenderModelCards(hostSel, models, contexts, emptyText) {
  const host = $(hostSel);
  if (!host) return;
  host.innerHTML = (models || []).length ? models.map(name => {
    const ctx = Number((contexts || {})[name]) || 0;
    return `<div class="server-chip" style="cursor:default">` +
      `<b>${escHtml(name)}</b>` +
      `<span class="chip-sub">${ctx ? _asstFmtTokens(ctx) + " ctx" : "model"}</span>` +
      `</div>`;
  }).join("") : `<span class="hint">${escHtml(emptyText || "No models loaded yet.")}</span>`;
}

function _asstRenderCloudModelCards() {
  const c = _asst.cfg || {};
  const models = (c.chat || [])
    .filter(m => String(m).startsWith("ollama:"))
    .map(m => String(m).slice("ollama:".length));
  _asstRenderModelCards("#asst-cloud-models", models,
    c.cloud_contexts || {}, "No Cloud models loaded yet.");
}

function _asstRenderProviderModelCards(pid) {
  const models = _asstProviderModels($("#asst-provider-models")?.value);
  _asstRenderModelCards("#asst-provider-model-cards", models,
    _asst.providerModelDetails || {}, "No models loaded yet.");
}

function _asstRenderProviderUsage(pid) {
  const host = $("#asst-provider-usage");
  if (!host || !pid) return;
  if (!_usageData) {
    host.textContent = "Loading usage…";
    loadUsageSummary();
    return;
  }
  const p = (_usageData.providers || []).find(x => x.id === pid);
  host.textContent = p ? _usageProviderText(p)
                       : "Usage not available for this provider.";
}

function _asstOpenProviderModal() {
  const m = $("#asst-provider-modal");
  if (!m) return;
  m.classList.remove("hidden");
  m.setAttribute("aria-hidden", "false");
}

function _asstCloseProviderModal() {
  const m = $("#asst-provider-modal");
  if (!m) return;
  m.classList.add("hidden");
  m.setAttribute("aria-hidden", "true");
}

// Local Omni provider (standalone): install/start/stop on the local engine.
function _asstPill(ok, text) {
  return `<span class="serving-ind ${ok ? "status-ok" : "status-warn"}">${ok ? '<i class="fa-solid fa-check"></i> ' : ""}${escHtml(text)}</span>`;
}
async function _asstLoadLocalModels() {
  let b;
  try { b = await api("GET", "/api/assistant/brain"); } catch (_) { return; }
  const r = (b && b.retrieval) || {};
  const le = r.local_embed || {};
  const ep = $("#asst-local-embed-pill"), rp = $("#asst-local-rerank-pill");
  if (ep) ep.innerHTML = _asstPill(!!le.available, le.available ? "embedding ready" : "embedding not downloaded");
  if (rp) rp.innerHTML = _asstPill(r.rerank_mode === "onnx", r.rerank_mode === "onnx" ? "reranker ready" : "reranker not downloaded");
  const btn = $("#asst-local-models-download");
  if (btn) btn.innerHTML = (le.available && r.rerank_mode === "onnx")
    ? '<i class="fa-solid fa-rotate"></i> Download again' : '<i class="fa-solid fa-download"></i> Download local models';
}
function _asstLoadLocalProvider() {
  _asstLoadOmni();
  _asstLoadLocalModels();
  try { _asstLoadLocalLaya(); } catch (_) {}
}
async function _asstLoadOmni() {
  const eng = $("#asst-omni-engine"), st = $("#asst-omni-status");
  let o;
  try { o = await api("GET", "/api/standalone/omni"); }
  catch (e) { if (st) st.textContent = "Unknown: " + (e.message || e); return; }
  const f = (o.engine || {}).found || {};
  if (eng) {
    const where = f.exe ? ` · <code>${escHtml(f.exe)}</code>` : "";
    const src = f.source === "chosen" ? "the one you chose" : f.source === "profile" ? "installed for the Harness" : "found in the usual place";
    eng.innerHTML = f.ok
      ? `${_asstPill(true, "llama.cpp b" + f.build)} <span class="hint">${escHtml(src)} · ${escHtml((f.devices || []).join("; ") || "CPU")}${where}</span>`
      : f.exe
        ? `${_asstPill(false, "llama.cpp b" + f.build + " is too old")} <span class="hint">needs b${o.engine.min_build}+${where}. Choose a newer llama-server below, or Install downloads a private copy.</span>`
        : `<span class="hint">no llama.cpp chosen. Point to your llama-server below, or Install downloads the right build for this computer.</span>`;
  }
  const ps = $("#asst-engine-path-status");
  if (ps) ps.textContent = f.missing_choice
    ? `Your chosen llama-server is missing or this app is not allowed to read it: ${f.missing_choice}` : "";
  const pin = $("#asst-engine-path");
  if (pin && document.activeElement !== pin) pin.value = (o.engine || {}).chosen || "";
  const rb = $("#asst-engine-reset");
  if (rb) rb.hidden = !(o.engine || {}).chosen;
  const bb = $("#asst-engine-browse");
  if (bb) bb.hidden = !(window.companionLocal && window.companionLocal.pickFile);
  if (st) {
    st.innerHTML = o.running
      ? `${_asstPill(true, "running")} <span class="hint">${escHtml(o.model)} on ${escHtml(o.machine || "this computer")} · pick it in the chat model menu</span>`
      : o.installed
        ? `${_asstPill(false, "installed, stopped")} <span class="hint">${escHtml(o.error || "")}</span>`
        : `<span class="hint">not installed · ${escHtml(o.size || "")}</span>`;
  }
  const terms = $("#asst-omni-terms");
  if (terms) terms.textContent = o.license || "";
  $("#asst-omni-install").hidden = !!o.installed;
  $("#asst-omni-start").hidden = !o.installed || !!o.running;
  $("#asst-omni-stop").hidden = !o.running;
  return o;
}
async function _asstStreamNdjson(url, log) {
  const headers = {};
  if (_accessKey) headers.Authorization = `Bearer ${_accessKey}`;
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(await resp.text() || resp.statusText);
  const reader = resp.body.getReader();
  const dec = new TextDecoder();
  let buf = "", final = null, lastPct = {};
  const add = (m) => { if (!log) return; log.textContent += m + "\n"; log.scrollTop = log.scrollHeight; };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let ev; try { ev = JSON.parse(line); } catch { add(line); continue; }
      if (ev.event === "progress") {
        if (ev.pct >= 0 && ev.pct % 10 === 0 && lastPct[ev.file] !== ev.pct) {
          lastPct[ev.file] = ev.pct;
          add(`  ${ev.file}: ${ev.pct}% (${(ev.done / 1e6).toFixed(0)} MB)`);
        }
      } else if (ev.event === "log") add(ev.message);
      else if (ev.event === "done") final = ev;
    }
  }
  return final || { ok: false, error: "install stream ended early" };
}
document.addEventListener("click", async (e) => {
  const t = e.target instanceof Element ? e.target : null;
  if (t && t.closest("#asst-engine-browse")) {
    const r = await window.companionLocal.pickFile({ title: "Choose llama-server", program: "llama-server" });
    if (r && r.path) { $("#asst-engine-path").value = r.path; $("#asst-engine-use").click(); }
    return;
  }
  if (t && t.closest("#asst-engine-use, #asst-engine-reset")) {
    const reset = !!t.closest("#asst-engine-reset");
    const ps = $("#asst-engine-path-status");
    const path = ($("#asst-engine-path").value || "").trim();
    if (!reset && !path) { if (ps) ps.textContent = "Enter the path to llama-server first."; return; }
    if (ps) ps.textContent = reset ? "Switching back…" : "Checking that it runs…";
    try {
      const r = reset ? await api("DELETE", "/api/standalone/engine/binary")
        : await api("POST", "/api/standalone/engine/binary", { path });
      if (r && r.ok === false) { if (ps) ps.textContent = r.error || "Not usable"; return; }
      toast(reset ? "Using the default llama.cpp" : "Using your llama-server", "ok");
    } catch (err) { if (ps) ps.textContent = String(err.message || err); return; }
    _asstLoadOmni();
    return;
  }
  if (t && t.closest("#asst-local-open-models")) {
    e.preventDefault();
    try { _asstSelectSection("cloud"); } catch (_) {}
    _asstOpenProviderCard("local-omni");
    return;
  }
  const btn = t && t.closest("#asst-omni-install, #asst-omni-start, #asst-omni-stop");
  if (!btn) return;
  const log = $("#asst-omni-log");
  btn.disabled = true;
  try {
    if (btn.id === "asst-omni-install") {
      if (!confirm("Install LFM3-Omni-2B (vision & audio)?\n\nDownloads about 1.6 GB (plus the local engine if this computer needs one).\n\nLFM Open License v1.0: free for individuals and organizations under USD 10M annual revenue.")) return;
      if (log) { log.style.display = "block"; log.textContent = ""; }
      const r = await _asstStreamNdjson("/api/standalone/omni/install/stream", log);
      toast(r.ok ? "Local Omni is running" : ("Install failed: " + (r.error || "")), r.ok ? "ok" : "bad");
    } else if (btn.id === "asst-omni-start") {
      const r = await api("POST", "/api/standalone/omni/start");
      if (!r.ok) toast("Could not start: " + (r.error || ""), "bad");
    } else {
      await api("POST", "/api/standalone/omni/stop");
    }
  } catch (err) {
    toast(String(err.message || err), "bad");
  } finally {
    btn.disabled = false;
    await _asstLoadOmni();
    try { await _asstLoadProviders(true); } catch (_) {}
    try { _asstRenderProviderCards(); } catch (_) {}
  }
});

function _asstOpenProviderCard(id) {
  const modalTitle = $("#asst-provider-modal-title");
  if ($("#asst-omni-panel")) $("#asst-omni-panel").hidden = id !== "local-omni";
  if (id === "local-omni") {
    if (modalTitle) modalTitle.innerHTML = '<i class="fa-solid fa-microchip"></i> Local · this computer';
    $("#asst-ollama-admin").hidden = true;
    $("#asst-provider-form").hidden = true;
    _asstOpenProviderModal();
    _asstLoadLocalProvider();
    return;
  }
  if (id === "ollama") {
    const admin = !!(_asst.cfg && _asst.cfg.cloud_admin);
    if (!admin) {
      toast((_asst.cfg && _asst.cfg.cloud_configured)
        ? "Ollama Cloud is connected."
        : "Add an Ollama Cloud key in Settings → General to use Ollama Cloud.", "warn");
      return;
    }
    if (modalTitle) modalTitle.innerHTML = '<i class="fa-solid fa-cloud"></i> Ollama Cloud';
    $("#asst-ollama-admin").hidden = false;
    $("#asst-provider-form").hidden = true;
    _asstRenderCloudModelCards();
    _asstOpenProviderModal();
    return;
  }
  const saved = (_asst.providers || []).find(p => p.id === id);
  const preset = (_asst.providerCatalog || []).find(p => p.id === id);
  const source = saved || preset;
  if (!source) return;
  if (modalTitle) modalTitle.textContent = (source.name || source.id) + " provider";
  $("#asst-ollama-admin").hidden = true;
  $("#asst-provider-form").hidden = false;
  $("#asst-provider-id").value = source.id || "";
  $("#asst-provider-name").value = source.name || "";
  $("#asst-provider-url").value = source.base_url || "";
  const internal = !!source.internal || source.id === "anthropic" ||
    /anthropic|claude/i.test(String(source.id || "") + " " + String(source.name || ""));
  for (const sel of ["#asst-provider-id", "#asst-provider-name", "#asst-provider-url"]) {
    const label = $(sel)?.closest("label");
    if (label) label.style.display = internal ? "none" : "";
  }
  $("#asst-provider-key").value = "";
  $("#asst-provider-models").value = (source.models || []).map(m => typeof m === "string" ? m : (m.id || "")).filter(Boolean).join(", ");
  if ($("#asst-provider-emb")) $("#asst-provider-emb").value = ((saved && saved.embedding_models) || []).join(", ");
  if ($("#asst-provider-vision")) $("#asst-provider-vision").value = ((saved && saved.vision_models) || []).join(", ");
  _asst.providerModelDetails = Object.assign({}, (saved && saved.model_contexts) || {});
  const hint = $("#asst-provider-hint");
  const detected = Object.keys(_asst.providerModelDetails).length;
  if (hint) hint.textContent = ((saved && saved.api_key_set) ? "Saved key kept unless you enter a new one. " : "") +
    (detected ? detected + " model context size(s) saved." : (source.note || ""));
  _asstRenderProviderUsage(source.id);
  _asstRenderProviderModelCards(source.id);
  _asstOpenProviderModal();
}

function _asstProviderModels(v) {
  return String(v || "").split(/[,\n]/).map(x => x.trim()).filter(Boolean);
}

function _asstProviderReset() {
  for (const id of ["asst-provider-id", "asst-provider-name", "asst-provider-url", "asst-provider-key", "asst-provider-models", "asst-provider-emb", "asst-provider-vision"]) {
    const el = $("#" + id); if (el) el.value = "";
  }
  _asst.providerModelDetails = {};
  _asstRenderModelCards("#asst-provider-model-cards", [], {}, "No models loaded yet.");
  const usage = $("#asst-provider-usage"); if (usage) usage.textContent = "";
  const hint = $("#asst-provider-hint"); if (hint) hint.textContent = "";
}

async function _asstDiscoverProviderModels() {
  const base_url = ($("#asst-provider-url")?.value || "").trim();
  const api_key = ($("#asst-provider-key")?.value || "").trim();
  const hint = $("#asst-provider-hint");
  if (!base_url) { toast("Enter a provider base URL", "bad"); return; }
  if (hint) hint.textContent = "Discovering…";
  try {
    const r = await api("POST", "/api/assistant/providers/discover", { base_url, api_key });
    const models = r.models || [];
    _asst.providerModelDetails = {};
    for (const d of (r.model_details || [])) {
      if (d && d.id && d.context) _asst.providerModelDetails[d.id] = d.context;
    }
    $("#asst-provider-models").value = models.join(", ");
    _asstRenderProviderModelCards($("#asst-provider-id")?.value || "");
    const detected = Object.keys(_asst.providerModelDetails).length;
    if (hint) hint.textContent = "Found " + models.length + " model(s)" +
      (detected ? " · " + detected + " context size(s) detected" : " · using provider default context");
  } catch (e) {
    if (hint) hint.textContent = "Discovery failed";
    toast("Model discovery failed: " + (e.message || e), "bad");
  }
}

async function _asstSaveProvider() {
  const id = ($("#asst-provider-id")?.value || "").trim();
  const name = ($("#asst-provider-name")?.value || "").trim() || id;
  const base_url = ($("#asst-provider-url")?.value || "").trim();
  const api_key = ($("#asst-provider-key")?.value || "").trim();
  const models = _asstProviderModels($("#asst-provider-models")?.value);
  if (!id || !base_url || !models.length) {
    toast("Provider ID, base URL, and at least one model are required", "bad");
    return;
  }
  const saved = (_asst.providers || []).find(p => p.id === id);
  const presetAuth = ((_asst.providerCatalog || []).find(p => p.id === id) || {}).auth;
  // Local servers (Ollama, LM Studio) and other loopback bases need no key.
  const keyless = presetAuth === "none" || /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/i.test(base_url);
  if (!api_key && !(saved && saved.api_key_set) && !keyless) {
    toast("API key is required for a new provider", "bad");
    return;
  }
  const model_details = models.map(m => {
    const d = { id: m };
    const ctx = Number(_asst.providerModelDetails?.[m] || 0);
    if (ctx > 0) d.context = ctx;
    return d;
  });
  const preset = (_asst.providerCatalog || []).find(p => p.id === id);
  const baseEntry = saved || preset || {};
  const inModels = (v) => _asstProviderModels(v).filter(m => models.includes(m));
  const entry = { id, name, base_url, api_key, models, model_details,
    embedding_models: inModels($("#asst-provider-emb")?.value),
    vision_models: inModels($("#asst-provider-vision")?.value),
    kind: baseEntry.kind || "openai", internal: !!baseEntry.internal };
  const next = (_asst.providers || []).filter(p => p.id !== id).concat(entry);
  try {
    const r = await api("PUT", "/api/assistant/providers", { providers: next });
    _asst.providers = r.providers || next;
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    _asstProviderReset();
    _asstCloseProviderModal();
    toast("Provider saved", "ok");
  } catch (e) {
    toast("Provider save failed: " + (e.message || e), "bad");
  }
}

async function _asstDeleteProvider(id) {
  if (!id) return;
  const next = (_asst.providers || []).filter(p => p.id !== id);
  try {
    const r = await api("PUT", "/api/assistant/providers", { providers: next });
    _asst.providers = r.providers || next;
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    _asstProviderReset();
    _asstCloseProviderModal();
    toast("Provider deleted", "ok");
  } catch (e) {
    toast("Provider delete failed: " + (e.message || e), "bad");
  }
}

async function _asstLoadCustomEditors() {
  try {
    const a = await api("GET", "/api/assistant/agent-profiles?custom=1");
    const ag = $("#asst-custom-agents");
    if (ag) ag.value = JSON.stringify(a.profiles || [], null, 2);
  } catch (_) {}
}

async function _asstSaveCustom(kind) {
  try {
    const data = JSON.parse($("#asst-custom-agents")?.value || "[]");
    if (!Array.isArray(data)) throw new Error("JSON must be an array");
    await api("PUT", "/api/assistant/agent-profiles", { profiles: data });
    await _asstLoadAgentProfiles();
    await _asstLoadCustomEditors();
    toast("Saved profiles", "ok");
  } catch (e) { toast("Save failed: " + (e.message || e), "bad"); }
}

async function _asstLoadPermissions() {
  const host = $("#asst-perm-rules");
  if (!host) return;
  try {
    const r = await api("GET", "/api/assistant/permissions");
    const rules = r.rules || [];
    host.textContent = rules.length
      ? rules.map(x => `${x.effect}: ${x.action} ${x.resource}`).join("\n")
      : "No saved approvals.";
  } catch (_) {}
}

on("#asst-provider-models", "input", () => {
  _asstRenderProviderModelCards($("#asst-provider-id")?.value || "");
});
on("#asst-provider-save", "click", _asstSaveProvider);
on("#asst-provider-discover", "click", _asstDiscoverProviderModels);
on("#asst-provider-reset", "click", _asstProviderReset);
on("#asst-provider-delete", "click", () => _asstDeleteProvider(($("#asst-provider-id")?.value || "").trim()));
on("#asst-provider-close", "click", _asstCloseProviderModal);
document.querySelectorAll("[data-provider-close]").forEach(el => el.addEventListener("click", _asstCloseProviderModal));
on("#asst-custom-agents-save", "click", () => _asstSaveCustom("agents"));
on("#asst-log", "click", (e) => {
  const retry = e.target.closest("[data-asst-retry]");
  if (retry) { _asstRetrySend(_asst.lastFailed); return; }
  const details = e.target.closest("[data-asst-err-details]");
  if (details) {
    const pre = details.closest(".chat-err-card")?.querySelector(".chat-err-details");
    if (pre) pre.hidden = !pre.hidden;
  }
});
on("#asst-harness-cards", "click", (e) => {
  const card = e.target.closest("[data-harness-id]");
  if (card) {
    _asstSelectHarness(card.dataset.harnessId);
    setTimeout(() => { try { _asstIndexStatus(); } catch (_) {} }, 300);
  }
});
on("#asst-harness-cards", "keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const card = e.target.closest("[data-harness-id]");
  if (card) { e.preventDefault(); _asstSelectHarness(card.dataset.harnessId); }
});
on("#asst-code-index", "click", _asstCodeIndex);
document.querySelectorAll('[data-asst-side="desktop"]').forEach(b =>
  b.addEventListener("click", () => setTimeout(_asstIndexStatus, 200)));
on("#asst-git-status", "click", _asstDesktopGitStatus);
on("#asst-git-diff", "click", _asstDesktopGitDiff);
on("#asst-repo-auto", "change", async (e) => {
  _asstScheduleSave(true);
  try {
    await api("POST", "/api/assistant/repo/auto", {
      enabled: !!e.target.checked,
      chat_id: _asstChatId(),
    });
    _asstIndexStatus();
  } catch (err) {
    _asstDesktopPanel("Auto-reindex: " + escHtml(String(err.message || err)));
    if (e.target) e.target.checked = false;
  }
});
on("#asst-fs-root", "click", () => {
  const tgt = String((_asst.cfg || {}).terminal_target || "sandbox");
  if (tgt === "companion") _asstDesktopBrowse("");
  else _asstFarmBrowse("");
});
on("#asst-desktop-panel", "click", (e) => {
  const dir = e.target.closest("[data-asst-browse]");
  if (dir) { _asstDesktopBrowse(dir.dataset.asstBrowse); return; }
  const file = e.target.closest("[data-asst-file]");
  if (file) _asstDesktopRead(file.dataset.asstFile);
});
on("#asst-perm-clear", "click", async () => {
  try {
    await api("DELETE", "/api/assistant/permissions");
    await _asstLoadPermissions();
    toast("Saved approvals cleared", "ok");
  } catch (e) { toast("Could not clear approvals: " + e.message, "bad"); }
});

async function _asstLoadAgentProfiles() {
  const sel = $("#asst-agent");
  if (!sel) return;
  try {
    const r = await api("GET", "/api/assistant/agent-profiles");
    const cur = sel.value || _asst.agentProfile || "";
    const profiles = r.profiles || [];
    if ((_asst.cfg || {}).desktop_agent) {
      try {
        const p = await api("GET", "/api/assistant/desktop/plugin-catalog");
        profiles.push(...(p.agents || []));
      } catch (_) {}
    }
    sel.innerHTML = profiles.map(p =>
      `<option value="${escHtml(p.id)}">${escHtml(p.name || p.id)}</option>`).join("");
    if (cur && profiles.some(p => p.id === cur)) sel.value = cur;
    _modelPickerAttach(sel, "Agent profile");
    _modelPickerSync(sel);
    // If the picker was opened before profiles finished loading, refresh it.
    if (_modelPickerTarget === sel &&
        !$("#model-picker-modal")?.classList.contains("hidden")) {
      const groups = _modelPickerGroups(sel);
      if (groups.length === 1) _modelPickerShowModels(groups[0]);
      else _modelPickerShowProviders();
    }
  } catch (_) {}
}

/* The desktop companion (Electron) loads the farm view with ?companion=1 and
   intercepts llama-harness:// navigations in its main process; that is
   how /login and /local reach the app shell from the sandboxed page. Android
   has no such handler, so the commands are desktop-only. */
function _asstDesktopCompanion() {
  return !!window.__FARM_COMPANION__ && /Electron\//.test(navigator.userAgent || "");
}

async function _asstLoadCommands() {
  try {
    const r = await api("GET", "/api/assistant/commands");
    let rows = r.commands || [];
    if ((_asst.cfg || {}).desktop_agent) {
      try {
        const p = await api("GET", "/api/assistant/desktop/plugin-catalog");
        rows = rows.concat(p.commands || []);
      } catch (_) {}
    }
    try {
      const m = await api("GET", "/api/assistant/mcp-prompts");
      rows = rows.concat(m.commands || []);
    } catch (_) {}
    if (!rows.some(c => c.name === "back")) {
      rows.unshift({ name: "back", description: "Return from a sub-agent to the main chat" });
    }
    if (!rows.some(c => c.name === "new")) {
      rows.unshift({ name: "new", description: "Start a new chat" });
    }
    if (!rows.some(c => c.name === "model")) {
      rows.splice(1, 0, { name: "model", description: "Switch the base chat model" });
    }
    _asst.commands = rows;
  } catch (_) { _asst.commands = []; }
}

function _asstCommandMenu() {
  const menu = $("#asst-command-menu");
  const input = $("#asst-input");
  if (!menu || !input) return;
  const val = String(input.value || "");
  if (!val.startsWith("/") || val.includes(" ")) { menu.hidden = true; return; }
  const q = val.slice(1).toLowerCase();
  const rows = (_asst.commands || []).filter(c =>
    !q || String(c.name || "").toLowerCase().includes(q));
  if (!rows.length) { menu.hidden = true; return; }
  menu.innerHTML = rows.slice(0, 12).map(c =>
    `<button type="button" data-cmd="${escHtml(c.name)}">/${escHtml(c.name)}` +
    `<small>${escHtml(c.description || "")}</small></button>`).join("");
  menu.querySelectorAll("[data-cmd]").forEach(b => {
    b.addEventListener("mousedown", (e) => {
      e.preventDefault();
      input.value = "/" + b.dataset.cmd + " ";
      input.focus();
      menu.hidden = true;
    });
  });
  menu.hidden = false;
}

function _asstMountModal(el) {
  const main = document.getElementById("asst-main");
  if (main) {
    if (el.parentElement !== main) main.appendChild(el);
    el.classList.add("asst-inline-modal");
  } else {
    document.body.appendChild(el);
  }
}

function _asstOpenModelPicker() {
  document.getElementById("asst-model-picker")?.remove();
  const models = ((_asst.cfg || {}).chat || []).filter(Boolean);
  if (!models.length) { toast("No chat models available", "bad"); return; }
  const cur = $("#asst-chat")?.value || "";
  const back = document.createElement("div");
  back.id = "asst-model-picker";
  back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-model-close></div>
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="Choose chat model" style="max-width:620px">
      <div class="modal-header"><h3><i class="fa-solid fa-microchip"></i> Base chat model</h3>
        <button type="button" class="small" data-model-close><i class="fa-solid fa-xmark"></i></button></div>
      <div class="modal-body">
        <input id="asst-model-filter" placeholder="Filter models…" autocomplete="off" style="width:100%;margin-bottom:10px">
        <div id="asst-model-list" style="display:flex;flex-direction:column;gap:5px;max-height:55vh;overflow:auto"></div>
      </div>
    </div>`;
  _asstMountModal(back);
  const input = back.querySelector("#asst-model-filter");
  const list = back.querySelector("#asst-model-list");
  const paint = () => {
    const q = String(input.value || "").trim().toLowerCase();
    const shown = models.filter(m => !q || m.toLowerCase().includes(q));
    list.innerHTML = shown.map(m => `
      <button type="button" class="small" data-model-pick="${escHtml(m)}"
        style="text-align:left;justify-content:flex-start;${m === cur ? "border-color:var(--accent);color:var(--accent)" : ""}">
        <i class="fa-solid fa-${m === cur ? "circle-check" : "circle"}"></i> ${escHtml(m)}
      </button>`).join("") || '<div class="hint">No matches.</div>';
    list.querySelectorAll("[data-model-pick]").forEach(b => b.addEventListener("click", () => {
      const sel = $("#asst-chat");
      if (sel) {
        sel.value = b.dataset.modelPick;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      close();
      toast("Model: " + b.dataset.modelPick, "ok");
    }));
  };
  const close = () => back.remove();
  back.querySelectorAll("[data-model-close]").forEach(el => el.addEventListener("click", close));
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    if (e.key === "Enter") {
      e.preventDefault();
      list.querySelector("[data-model-pick]")?.click();
    }
  });
  paint();
  setTimeout(() => input.focus(), 20);
}

function _asstSelectedSkills() {
  const all = ((_asst.cfg || {}).skills || []).map(s => s.slug).filter(Boolean);
  if (_asst.skillsSel === null) return all;
  return all.filter(s => _asst.skillsSel.has(s));
}

function _asstSelectedPrompts() {
  const all = ((_asst.cfg || {}).prompts || []).map(p => p.slug).filter(Boolean);
  if (_asst.promptsSel === null) return all;
  return all.filter(s => _asst.promptsSel.has(s));
}

function _asstSelectedMcp() {
  const all = ((_asst.cfg || {}).mcp || []).map(s => s.namespace).filter(Boolean);
  if (_asst.mcpSel === null) return all;
  return all.filter(n => _asst.mcpSel.has(n));
}

function _asstSelectedPluginTools() {
  const all = (_asst.pluginTools || []).map((t) =>
    String(t.id || "") + ":" + String(t.tool || "")).filter(Boolean);
  if (_asst.pluginSel === null) return all;
  return all.filter((k) => _asst.pluginSel.has(k));
}

function _asstUpdateFeatureGates() {
  const c = _asst.cfg || {};
  const toolsBtn = document.querySelector('[data-asst-side="tools"]');
  const artsBtn = document.querySelector('[data-asst-side="artifacts"]');
  const hasTools = true;
  const hasTerminal = !!c.terminal_installed;
  if (toolsBtn) toolsBtn.hidden = !hasTools;
  if (artsBtn) artsBtn.hidden = !hasTerminal;
  const toolsPane = $("#asst-side-tools");
  const artsPane = $("#asst-side-artifacts");
  if (!hasTools && toolsPane) toolsPane.hidden = true;
  if (!hasTerminal && artsPane) artsPane.hidden = true;
  const term = $("#asst-terminal-toggle");
  if (term) {
    if (!hasTerminal) term.checked = false;
    term.disabled = !hasTerminal;
  }
  const active = document.querySelector("[data-asst-side].active")?.dataset.asstSide;
  if ((active === "tools" && !hasTools) ||
      (active === "artifacts" && !hasTerminal)) {
    _asstSideTab("chats");
  }
  const memBtn = document.querySelector('[data-asst-sec="memory"]');
  const memPanel = document.querySelector('[data-asst-panel="memory"]');
  const memOk = !!c.memory_available;
  if (memBtn) memBtn.hidden = !memOk;
  if (!memOk && memPanel) memPanel.hidden = true;
  if (!memOk && memBtn?.classList.contains("active")) _asstSelectSection("models");
}

function _asstUpdateContextSummary() {
  const el = $("#asst-context-summary");
  if (!el) return;
  const sk = _asstSelectedSkills().length;
  const pr = _asstSelectedPrompts().length;
  const mc = _asstSelectedMcp().length;
  el.innerHTML = `${sk} skill${sk === 1 ? "" : "s"} · ${pr} prompt${pr === 1 ? "" : "s"} · ${mc} MCP server${mc === 1 ? "" : "s"}`;
}

async function _asstUpdateContextBudget() {
  const el = $("#asst-context-budget");
  if (!el) return;
  const model = $("#asst-chat")?.value || "";
  if (!model) {
    el.textContent = "Pick a chat model to see its context budget.";
    return;
  }
  // Standalone has no farm model fleet; the provider endpoint owns the
  // context window. Do not call the farm-only capacity route.
  if (_isStandalone()) {
    el.textContent = "Local provider — context is managed by the configured endpoint.";
    return;
  }
  if (model.startsWith("harness:")) {
    el.textContent = "Cloud harness — the agent manages its own model and context.";
    return;
  }
  if (model.startsWith("ollama:")) {
    el.innerHTML = "Ollama Cloud model — provider context, auto-compacting at ~32k tokens.";
    return;
  }
  try {
    const r = await api("GET", "/api/assistant/agents?model=" +
      encodeURIComponent(model));
    const c = r.capacity || {};
    const pct = Number($("#asst-compact-pct")?.value || 90) || 90;
    const per = c.context_per_slot || 0;
    const bits = [];
    if (c.context_total) bits.push(`<b>${_asstFmtTokens(c.context_total)}</b> total / replica`);
    if (per) bits.push(`<b>${_asstFmtTokens(per)}</b> per agent`);
    if (c.replicas > 1) bits.push(`${c.replicas} replicas`);
    if (c.total) bits.push(`${c.total} slots (1 main + ${c.subagents} sub)`);
    if (c.parallel) bits.push(`parallel ${c.parallel}`);
    let html = bits.length ? bits.join(" · ") : "Context info unavailable for this model.";
    if (per) {
      const compact = Math.floor(per * Math.min(100, Math.max(50, pct)) / 100);
      html += `<br>Auto-compact at ${pct}% ≈ <b>${_asstFmtTokens(compact)}</b> tokens / agent.`;
    }
    el.innerHTML = html;
  } catch (e) {
    el.textContent = "Could not load context info: " + (e.message || e);
  }
}

function _asstRenderAgentRoles() {
  const host = $("#asst-agent-roles-pick");
  if (!host) return;
  const count = $("#asst-agent-roles-count");
  if (count) count.textContent = String(_asstAgentRoles.length);
  if (!_asstAgentRoles.length) {
    host.innerHTML = _asstAgentRolesLoaded
      ? '<span class="hint">No agent roles available for this key.</span>'
      : '<span class="hint">Loading agents…</span>';
    return;
  }
  host.innerHTML = _asstAgentRoles.map(p => {
    const id = String(p.id || "");
    const model = String(p.model || "").trim();
    const custom = p.custom ? " · custom" : "";
    return `<div class="asst-tool" title="${escHtml(p.description || id)}">
      <span class="asst-tool-body"><span class="asst-tool-name">${escHtml(p.name || id)} <span class="hint">${escHtml(id)}</span></span>
      <span class="asst-tool-desc">${escHtml(p.description || "")}${model ? " · " + escHtml(model) : ""}${custom}</span></span>
    </div>`;
  }).join("");
}

function _asstRenderAgentModels() {
  const host = $("#asst-agent-model-list");
  if (!host) return;
  if (!_asstAgentRoles.length) {
    host.innerHTML = _asstAgentRolesLoaded
      ? '<span class="hint">No agent roles available for this key.</span>'
      : '<span class="hint">Loading roles…</span>';
    return;
  }
  const baseOpts = _asstModelOptionsHtml((_asst.cfg || {}).chat, false, true);
  host.innerHTML = _asstAgentRoles.map(p => {
    const id = String(p.id || "");
    const name = String(p.name || id);
    const cur = String(_asstAgentModels[id] || "");
    const sameSel = cur === "" ? " selected" : "";
    return `<label class="asst-agent-model-row" style="display:block;margin:10px 0">
      <span class="asst-tool-name">${escHtml(name)} <span class="hint">${escHtml(id)}</span></span>
      <select data-agent-model="${escHtml(id)}" style="margin-top:4px">
        <option value=""${sameSel}>Same as Chat</option>${baseOpts}
      </select>
    </label>`;
  }).join("");
  host.querySelectorAll("[data-agent-model]").forEach(sel => {
    const id = sel.dataset.agentModel;
    const cur = String(_asstAgentModels[id] || "");
    if (cur) {
      const opt = [...sel.options].find(o => o.value === cur);
      if (opt) opt.selected = true;
    }
  });
  host.querySelectorAll("[data-agent-model]").forEach(sel => {
    sel.addEventListener("change", () => {
      const id = sel.dataset.agentModel;
      if (sel.value) {
        _asstAgentModels[id] = sel.value;
        const unified = $("#asst-board-unified");
        if (unified) unified.checked = false;
      } else {
        delete _asstAgentModels[id];
      }
      _asstScheduleSave(true);
    });
    _modelPickerAttach(sel, "Agent model");
  });
}

async function _asstLoadAgentRoles() {
  try {
    const r = await api("GET", "/api/assistant/agent-roles");
    _asstAgentRoles = (r.roles || []).slice().sort((a, b) =>
      String(a.id || "").localeCompare(String(b.id || "")));
    _asstAgentRolesLoaded = true;
    _asstRenderAgentRoles();
    _asstRenderAgentModels();
    _asstUpdateFeatureGates();
  } catch (_) {
    _asstAgentRolesLoaded = true;
    _asstRenderAgentRoles();
    _asstRenderAgentModels();
  }
}

// Farm Addons is the canonical role catalog; after any role mutation refresh
// the Harness Tools → Agents list so the two never drift.
function _syncAgentRoles() {
  _asstAgentRolesLoaded = false;
  try { _asstLoadAgentRoles(); } catch (_) {}
}

function _asstRenderTools() {
  const c = _asst.cfg || {};
  const skHost = $("#asst-skills-pick");
  if (skHost) {
    const skills = c.skills || [];
    const skCount = $("#asst-skills-count");
    if (skCount) skCount.textContent = String(skills.length);
    if (!skills.length) skHost.innerHTML = '<span class="hint">No skills available for this key.</span>';
    else skHost.innerHTML = skills.map(s => {
      const slug = s.slug || "";
      const on = _asst.skillsSel === null || _asst.skillsSel.has(slug);
      return `<label class="asst-tool" title="${escHtml(s.description || "")}">
        <input type="checkbox" data-asst-skill="${escHtml(slug)}" ${on ? "checked" : ""}>
        <span class="asst-tool-body"><span class="asst-tool-name">${escHtml(s.name || slug)}</span><span class="asst-tool-desc">${escHtml(s.description || "")}</span></span>
      </label>`;
    }).join("");
    skHost.querySelectorAll("[data-asst-skill]").forEach(cb => {
      cb.addEventListener("change", () => {
        _asst.skillsSel = new Set([...skHost.querySelectorAll("[data-asst-skill]:checked")].map(x => x.dataset.asstSkill));
        _asstUpdateContextSummary();
        _asstScheduleSave(true);
      });
    });
  }
  const prHost = $("#asst-prompts-pick");
  if (prHost) {
    const items = c.prompts || [];
    const prCount = $("#asst-prompts-count");
    if (prCount) prCount.textContent = String(items.length);
    if (!items.length) prHost.innerHTML = '<span class="hint">No prompts available for this key.</span>';
    else prHost.innerHTML = items.map(p => {
      const slug = p.slug || "";
      const on = _asst.promptsSel === null || _asst.promptsSel.has(slug);
      return `<label class="asst-tool" title="${escHtml(p.description || "")}">
        <input type="checkbox" data-asst-prompt="${escHtml(slug)}" ${on ? "checked" : ""}>
        <span class="asst-tool-body"><span class="asst-tool-name">${escHtml(p.name || slug)}</span><span class="asst-tool-desc">${escHtml(p.description || "")}</span></span>
      </label>`;
    }).join("");
    prHost.querySelectorAll("[data-asst-prompt]").forEach(cb => {
      cb.addEventListener("change", () => {
        _asst.promptsSel = new Set([...prHost.querySelectorAll("[data-asst-prompt]:checked")].map(x => x.dataset.asstPrompt));
        _asstUpdateContextSummary();
        _asstLoadCommands();
        _asstScheduleSave(true);
      });
    });
  }
  const mcHost = $("#asst-mcp-pick");
  if (mcHost) {
    const rows = c.mcp || [];
    const mcCount = $("#asst-mcp-count");
    if (mcCount) mcCount.textContent = String(rows.length);
    if (!rows.length) mcHost.innerHTML = '<span class="hint">No MCP servers available for this key.</span>';
    else mcHost.innerHTML = rows.map(s => {
      const ns = s.namespace || "";
      const on = _asst.mcpSel === null || _asst.mcpSel.has(ns);
      const n = (s.tools || []).length;
      return `<label class="asst-tool" title="${escHtml(ns)}">
        <input type="checkbox" data-asst-mcp="${escHtml(ns)}" ${on ? "checked" : ""}>
        <span class="asst-tool-body"><span class="asst-tool-name">${escHtml(ns)}</span><span class="asst-tool-desc">${n} tool${n === 1 ? "" : "s"} · ${escHtml(s.status || "")}</span></span>
      </label>`;
    }).join("");
    mcHost.querySelectorAll("[data-asst-mcp]").forEach(cb => {
      cb.addEventListener("change", () => {
        _asst.mcpSel = new Set([...mcHost.querySelectorAll("[data-asst-mcp]:checked")].map(x => x.dataset.asstMcp));
        _asstUpdateContextSummary();
        _asstScheduleSave(true);
      });
    });
  }
  const plHost = $("#asst-plugins-pick");
  if (plHost) {
    const tools = _asst.pluginTools || [];
    const plugins = (_asst.pluginPlugins || []).length
      ? _asst.pluginPlugins : (_asst.farmPlugins || []);
    const loaded = !!((_asst.pluginTools || []).length ||
      (_asst.pluginPlugins || []).length ||
      (_asst.cfg || {}).desktop_agent_connected);
    const plCount = $("#asst-plugins-count");
    if (plCount) plCount.textContent = String(plugins.length || tools.length);
    const names = new Map(plugins.map((p) =>
      [String(p.id || ""), String(p.name || p.id || "")]));
    if (!tools.length) {
      plHost.innerHTML = plugins.length
        ? plugins.map((p) => `<div class="asst-tool"><span class="asst-tool-body"><span class="asst-tool-name">${escHtml(p.name || p.id || p.package)}</span><span class="asst-tool-desc">${loaded ? "Loaded · no callable tools (hooks/transform only)" : "Installed · connect a companion to use it"}</span></span></div>`).join("")
        : '<span class="hint">No plugin tools loaded. Connect a companion with plugins enabled.</span>';
    } else {
      plHost.innerHTML = tools.map((t) => {
        const pid = String(t.id || "");
        const tool = String(t.tool || "");
        const key = pid + ":" + tool;
        const on = _asst.pluginSel === null || _asst.pluginSel.has(key);
        const pname = names.get(pid) || pid;
        return `<label class="asst-tool" title="${escHtml(t.description || tool)}">
          <input type="checkbox" data-asst-plugin-tool="${escHtml(key)}" ${on ? "checked" : ""}>
          <span class="asst-tool-body"><span class="asst-tool-name">${escHtml(pname)} · ${escHtml(tool)}</span><span class="asst-tool-desc">${escHtml(t.description || "")}</span></span>
        </label>`;
      }).join("");
      plHost.querySelectorAll("[data-asst-plugin-tool]").forEach((cb) => {
        cb.addEventListener("change", () => {
          _asst.pluginSel = new Set([...plHost.querySelectorAll("[data-asst-plugin-tool]:checked")].map((x) => x.dataset.asstPluginTool));
          _asstUpdateContextSummary();
          _asstScheduleSave(true);
        });
      });
    }
  }
  _asstUpdateContextSummary();
}

document.querySelectorAll("[data-asst-tools-all]").forEach(b => {
  b.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    const c = _asst.cfg || {};
    if (b.dataset.asstToolsAll === "skills") _asst.skillsSel = new Set((c.skills || []).map(s => s.slug));
    else if (b.dataset.asstToolsAll === "prompts") _asst.promptsSel = new Set((c.prompts || []).map(p => p.slug));
    else if (b.dataset.asstToolsAll === "plugins") _asst.pluginSel = new Set((_asst.pluginTools || []).map(t => String(t.id || "") + ":" + String(t.tool || "")));
    else _asst.mcpSel = new Set((c.mcp || []).map(s => s.namespace));
    _asstRenderTools();
    _asstScheduleSave(true);
  });
});
document.querySelectorAll("[data-asst-tools-none]").forEach(b => {
  b.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.asstToolsNone === "skills") _asst.skillsSel = new Set();
    else if (b.dataset.asstToolsNone === "prompts") _asst.promptsSel = new Set();
    else if (b.dataset.asstToolsNone === "plugins") _asst.pluginSel = new Set();
    else _asst.mcpSel = new Set();
    _asstRenderTools();
    _asstScheduleSave(true);
  });
});

let _asstThinkingTimer = null;
let _asstThinkLabel = "Thinking";
const _AST_THINK_PHRASES = ["Thinking", "Pondering", "Brainstorming",
  "Reasoning", "Gathering context", "Connecting the dots",
  "Working through it", "Formulating a plan", "Checking the details"];

function _asstThinkingHtml() {
  return `<div class="asst-thinking" role="status" aria-live="polite">
    <span class="asst-thinking-dots"><i></i><i></i><i></i></span>
    <span class="asst-thinking-label asst-phrase-in">${escHtml(_asstThinkLabel)}</span>
  </div>`;
}

function _asstStartThinking() {
  _asstStopThinking();
  let idx = 0;
  _asstThinkLabel = _AST_THINK_PHRASES[0];
  _asstThinkingTimer = setInterval(() => {
    idx = (idx + 1) % _AST_THINK_PHRASES.length;
    _asstThinkLabel = _AST_THINK_PHRASES[idx];
    const el = document.querySelector("#asst-log .asst-thinking-label");
    if (el) {
      el.textContent = _asstThinkLabel;
      el.classList.remove("asst-phrase-in");
      void el.offsetWidth;
      el.classList.add("asst-phrase-in");
    }
  }, 2400);
}

function _asstStopThinking() {
  if (_asstThinkingTimer) clearInterval(_asstThinkingTimer);
  _asstThinkingTimer = null;
}

function _asstUpdateMemoryUi() {
  const c = _asst.cfg || {};
  const el = $("#asst-memory-status");
  if (!el) return;
  if (!c.memory_available) {
    el.innerHTML = `<span class="status-bad">Memory disabled</span> — ${escHtml(c.memory_reason || "Qdrant is not available")}. Install/start Qdrant in the Memory tab.`;
  } else if (!(c.embedding || []).length) {
    el.innerHTML = `<span class="status-warn">Memory needs an embedding model</span> — pick one in Settings → Models.`;
  } else {
    const coll = $("#asst-collection")?.value || "";
    el.innerHTML = coll ? `Memory on — recalling from <b>${escHtml(coll)}</b>.` : "Memory on — pick a collection to recall documents.";
  }
}

async function _asstLoadBrain() {
  const status = $("#asst-brain-status");
  if (!status) return;
  try {
    const r = await api("GET", "/api/assistant/brain");
    const m = r.memory || {};
    const b = r.budget || {};
    status.innerHTML = `File store: <b>${m.active || 0}</b> active · `
      + `<b>${m.episodes || 0}</b> episodes · <b>${m.superseded || 0}</b> superseded`;
    const bEl = $("#asst-brain-budget");
    if (bEl) {
      const per = Object.entries(b.models || {})
        .map(([k, v]) => `${escHtml(k)} ${v.used || 0}`).join(" · ");
      bEl.innerHTML = `Tokens today: <b>${b.used || 0}</b>`
        + (b.limit ? "/" + b.limit : " (no cap)")
        + ` over ${b.calls || 0} call(s)` + (per ? ` · ${per}` : "");
      const inp = $("#asst-budget-limit");
      if (inp && document.activeElement !== inp) inp.value = b.limit || "";
    }
    const sEl = $("#asst-brain-scopes");
    if (sEl) {
      const sc = r.scopes || [];
      sEl.innerHTML = "Scopes: "
        + (sc.length ? sc.map(escHtml).join(", ") : "none granted");
    }
    if (r.extraction && $("#asst-extract-status")) {
      $("#asst-extract-status").textContent = r.extraction.pending
        + " episode(s) pending"
        + (r.extraction.model ? " · " + r.extraction.model : "");
    }
    const retrieval = r.retrieval || {};
    if ($("#asst-memory-graph")) $("#asst-memory-graph").checked = !!retrieval.graph;
    if ($("#asst-memory-rerank")) $("#asst-memory-rerank").checked = !!retrieval.rerank;
    const dl = $("#asst-rerank-download");
    if (dl) {
      dl.hidden = !(r.retrieval && r.retrieval.can_download);
      dl.innerHTML = (retrieval.rerank_mode === "onnx")
        ? '<i class="fa-solid fa-rotate"></i> Re-download ONNX'
        : '<i class="fa-solid fa-download"></i> Download ONNX model';
    }
    const edl = $("#asst-embed-download");
    if (edl) {
      // standalone only: the server sends local_embed there and nowhere else
      const le = retrieval.local_embed;
      edl.hidden = !le || !!le.available;
    }
    const rstatus = $("#asst-rerank-status");
    if (rstatus) {
      const rmode = retrieval.rerank_mode === "onnx" ? "ONNX" : "lexical fallback";
      rstatus.textContent = retrieval.rerank
        ? ("reranker: " + rmode)
        : ("reranker: off · " + rmode + " ready");
    }
  } catch (e) {
    status.textContent = "Brain unavailable: " + _friendlyError(e);
  }
}

function _asstUpdateActions() {
  const c = _asst.cfg || {};
  const set = (id, ok, why) => {
    const b = $(id); if (!b) return;
    b.disabled = !ok;
    b.title = ok ? "" : why;
  };
  const canImage = !!(c.vision && c.vision.length);
  const canDoc = !!(c.memory_available && (c.embedding || []).length);
  set("#asst-plus-btn", canImage || canDoc,
      "No vision model or memory embedding — configure one in Settings → Models");
  set("#asst-audio-btn", !!(c.audio && c.audio.length), "No audio model available — configure one in Settings → Models");
  set("#asst-tts-btn", !!(c.tts && c.tts.length), "No TTS model available — configure one in Settings → Models");
  set("#asst-voice-btn", !!(c.tts && c.tts.length),
      "No TTS/omni model for hands-free voice — configure one in Settings → Models");
  const plus = $("#asst-plus-btn");
  if (plus && !plus.disabled) plus.title = "Queue an image or document";
  const mic = $("#asst-audio-btn");
  if (mic && !mic.disabled) mic.title = "Voice input — records, transcribes, and puts the text in the box";
  try { _asstTtsPaint(); } catch (_) {}
  try { _asstVoicePaint(); } catch (_) {}
}

/* ---------------------------------------------------------------- TTS mode
   Read assistant replies aloud. A speak button sits next to the mic and is a
   per-chat toggle (persisted in localStorage, so one chat can speak while
   another stays silent). It is a strict one-at-a-time queue: a new block is
   only enqueued when nothing is playing, so audio can never back up, and the
   WAV object URL is revoked the moment playback finishes (no blob buildup).

   Speech goes through the farm's own POST /api/tts, which forwards to
   llama.cpp's /v1/audio/speech via the 8090 gateway and hands back a WAV data
   URI — the same path the Speech tab uses. The TTS model is chosen in
   Settings → Models. */
const _asstTts = { on: false, queue: [], busy: false, audio: null,
                   url: null, gen: 0, unlocked: false, warned: false,
                   pending: "", streamed: false };
// llama.cpp exposes no TTS speed knob (LFM3 takes only lang/voice), so the
// only lever is client playbackRate (pitch-preserved). Raise for faster speech.
const _ASST_TTS_RATE = 1.8;
/* A reply is spoken many seconds after the toggle/mic click, and browsers gate
   <audio>.play() behind a user gesture. Unlock media playback during that click
   with a silent clip, or the reply is dropped by autoplay with no error. */
const _ASST_SILENT_WAV = "data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
let _asstTtsUnlockEl = null;
function _asstTtsUnlock() {
  if (_asstTts.unlocked) return;
  try {
    const a = new Audio(_ASST_SILENT_WAV);
    a.volume = 0;
    _asstTtsUnlockEl = a;
    const pr = a.play();
    if (pr && pr.then) pr.then(() => { _asstTts.unlocked = true; }).catch(() => {});
  } catch (_) {}
}

function _asstTtsKey() {
  return "asst-tts-" + (_asst.chatId || "new");
}

function _asstTtsLoad() {
  try { _asstTts.on = localStorage.getItem(_asstTtsKey()) === "1"; }
  catch (_) { _asstTts.on = false; }
}

function _asstTtsSave() {
  try {
    if (_asstTts.on) localStorage.setItem(_asstTtsKey(), "1");
    else localStorage.removeItem(_asstTtsKey());
  } catch (_) {}
}

function _asstTtsPaint() {
  const btn = $("#asst-tts-btn");
  if (btn) {
    btn.classList.toggle("active", !!_asstTts.on);
    btn.setAttribute("aria-pressed", _asstTts.on ? "true" : "false");
    const c = _asst.cfg || {};
    const has = !!(c.tts && c.tts.length);
    btn.title = !has
      ? "No TTS model available — configure one in Settings → Models"
      : (_asstTts.on ? "Reading replies aloud — click to stop"
                     : "Read replies aloud");
  }
}

/* Drop anything pending and silence the current clip. Called on toggle-off,
   Stop generating, chat switch and every new user send. */
function _asstTtsStop() {
  _asstTts.queue.length = 0;
  _asstTts.gen++;                       // invalidate in-flight synthesis
  const a = _asstTts.audio;
  _asstTts.audio = null;
  if (a) {
    try { a.pause(); } catch (_) {}
    try { a.removeAttribute("src"); a.load(); } catch (_) {}
  }
  const u = _asstTts.url;
  _asstTts.url = null;
  if (u) { try { URL.revokeObjectURL(u); } catch (_) {} }
  _asstTts.busy = false;
}

/* Strip what should not be spoken: fenced code, inline code, tables, raw
   HTML, link targets. Markdown read aloud is unusable otherwise. */
function _asstTtsClean(text) {
  let t = String(text || "");
  // Speak-friendly normalization: the LFM TTS mangles unicode punctuation,
  // fractions, degree signs and symbols ("¾", "–", "°F") — spell them out
  // before filtering markdown, or the audio garbles ("stroke") for a line.
  t = t.replace(/°\s*F/gi, " degrees Fahrenheit").replace(/°\s*C/gi, " degrees Celsius");
  t = t.replace(/°/g, " degrees ");
  t = t.replace(/½/g, " half ").replace(/⅓/g, " one third ")
       .replace(/⅔/g, " two thirds ").replace(/¼/g, " one quarter ")
       .replace(/¾/g, " three quarters ").replace(/⅛/g, " one eighth ")
       .replace(/⅜/g, " three eighths ").replace(/⅝/g, " five eighths ")
       .replace(/⅞/g, " seven eighths ");
  t = t.replace(/\s*[–—−]\s*/g, ", ");
  t = t.replace(/[×✕✖]/g, " by ");
  t = t.replace(/&/g, " and ");
  t = t.replace(/\+/g, " and ");
  t = t.replace(/%/g, " percent ");
  t = t.replace(/\btbsp\b/gi, " tablespoons ").replace(/\btsp\b/gi, " teaspoons ");
  t = t.replace(/^\s*\d+[.)]\s+/gm, " ");          // numbered list markers
  t = t.replace(/^[\u2022\u25CF\u25AA•·]\s*/gm, " "); // bullet glyphs
  t = t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/gu, " "); // emoji
  t = t.replace(/```[\s\S]*?```/g, " ");
  t = t.replace(/`[^`]*`/g, " ");
  t = t.replace(/^\s*\|.*\|\s*$/gm, " ");
  t = t.replace(/<[^>]+>/g, " ");
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/^[#>*\-+]+\s*/gm, " ");
  t = t.replace(/[*_~]+/g, " ");
  t = t.replace(/\s+([,.;:!?])/g, "$1");
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

/* One worker drains the queue; a block is only added when nothing is
   playing, which is what keeps it from backing up. */
async function _asstTtsDrain() {
  if (_asstTts.busy) return;
  _asstTts.busy = true;
  const gen = _asstTts.gen;
  const model = ($("#asst-tts")?.value || (_asst.cfg || {}).tts_model || "")
    || (((_asst.cfg || {}).tts) || [])[0] || "";
  const synth = async (text) => {
    if (!model || !text || gen !== _asstTts.gen) return null;
    try {
      const r = await api("POST", "/api/tts",
                          { model, input: text, voice: "female",
                            response_format: "wav" });
      const data = (r && r.audio) || "";
      if (!data || gen !== _asstTts.gen) return null;
      if (!data.startsWith("data:")) return data;
      // data: URI -> blob URL so we can revoke it after playback.
      const [meta, b64] = data.split(",", 2);
      const mime = (meta.match(/data:([^;]+)/) || [])[1] || "audio/wav";
      const bin = atob(b64 || "");
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([buf], { type: mime }));
    } catch (e) {
      // A failed clip must not stall the queue or spam the transcript.
      try { console.warn("[tts]", e); } catch (_) {}
      return null;
    }
  };
  const play = async (url) => {
    if (!url || gen !== _asstTts.gen) return;
    _asstTts.url = url;
    const a = new Audio(url);
    // llama.cpp exposes no TTS speed param, so speed up playback client-side
    // (pitch-preserved) — this is what makes the read feel less sluggish.
    try { a.preservesPitch = true; a.playbackRate = _ASST_TTS_RATE; } catch (_) {}
    _asstTts.audio = a;
    await new Promise((resolve) => {
      const done = () => {
        try { URL.revokeObjectURL(url); } catch (_) {}
        if (_asstTts.url === url) _asstTts.url = null;
        if (_asstTts.audio === a) _asstTts.audio = null;
        resolve();
      };
      a.onended = done;
      a.onerror = (e) => {
        try { console.warn("[tts] audio element error", e); } catch (_) {}
        done();
      };
      const pr = a.play();
      if (pr && pr.catch) pr.catch((err) => {
        try { console.warn("[tts] play blocked:", (err && err.name) || err); } catch (_) {}
        if (!_asstTts.warned) {
          _asstTts.warned = true;
          try { toast("Tap the page once to allow spoken replies", "bad"); } catch (_) {}
        }
        done();
      });
    });
  };
  try {
    // Keep TWO synthesis requests in flight so a 2-slot model renders the
    // next clip while the current one is still being made/played (tradeoff:
    // uses both slots, so there is almost no gap between sentences). With a
    // single slot the requests just serialize on the server — still correct.
    const PREFETCH = 2;
    const inflight = [];
    const fill = () => {
      while (inflight.length < PREFETCH && _asstTts.queue.length
             && gen === _asstTts.gen) {
        const t = _asstTts.queue.shift();
        inflight.push({ text: t, promise: synth(t) });
      }
    };
    fill();
    while (inflight.length && gen === _asstTts.gen) {
      const url = await inflight.shift().promise;
      fill();                         // top back up to two synths running
      if (url) await play(url);
      if (inflight.length && gen === _asstTts.gen) {
        await new Promise((r) => setTimeout(r, 60));
      }
    }
  } finally {
    if (gen === _asstTts.gen) _asstTts.busy = false;
    // A block may have arrived while the last clip was resolving.
    if (_asstTts.queue.length && gen === _asstTts.gen) _asstTtsDrain();
  }
}

function _asstTtsQueueOne(text) {
  const clean = _asstTtsClean(text);
  if (!clean) return false;
  _asstTts.queue.push(clean);
  return true;
}

/* One sentence per clip: short inputs are what the LFM TTS handles cleanly —
   feeding it a whole multi-paragraph answer is what made it "stroke out". */
function _asstTtsChunks(text) {
  let raw = String(text || "").replace(/\r\n/g, "\n");
  raw = raw.replace(/```[\s\S]*?```/g, "\n\n");   // drop fenced code
  const out = [];
  const hard = (s) => {
    s = String(s || "").trim();
    while (s.length > 240) {          // run-on sentence: wrap on a space
      let cut = s.lastIndexOf(" ", 240);
      if (cut < 120) cut = 240;
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (s) out.push(s);
  };
  for (const p of raw.split(/\n+/)) {
    const sentences = p.match(/[^.!?]+[.!?]+["')\]]*|\S[^.!?]*$/g) || [p];
    for (const s of sentences) hard(s);
  }
  // Merge tiny fragments (headers, list-leads) — a 1-3 word clip is what the
  // LFM TTS tends to garble. Clean each piece BEFORE joining: joining first
  // moves "###" / "- " off line-start so the markdown stripper would miss it.
  const merged = [];
  for (const c of out) {
    const cc = _asstTtsClean(c);
    if (!cc) continue;
    if (merged.length && (cc.length < 40 || merged[merged.length - 1].length < 40)
        && merged[merged.length - 1].length + cc.length + 1 <= 220) {
      merged[merged.length - 1] = (merged[merged.length - 1] + " " + cc).trim();
    } else {
      merged.push(cc);
    }
  }
  if (merged.length > 1 && merged[merged.length - 1].length < 40) {
    const last = merged.pop();
    merged[merged.length - 1] = (merged[merged.length - 1] + " " + last).trim();
  }
  if (!merged.length) {
    const only = _asstTtsClean(raw);
    return only ? [only] : [];
  }
  return merged;
}

/* Enqueue a finished reply (non-streaming path) as one clip per sentence. */
function _asstTtsSay(text) {
  if (!_asstTts.on && !_asstVoice.on) return;
  let queued = 0;
  for (const part of _asstTtsChunks(text)) if (_asstTtsQueueOne(part)) queued++;
  if (!queued) {
    try { console.debug("[tts] reply had no speakable text", String(text || "").length); } catch (_) {}
    return;
  }
  try { console.debug("[tts] queued", queued, "sentence(s)"); } catch (_) {}
  _asstTtsDrain().catch(() => {});
}

/* ---- streaming: speak each sentence as the model emits it ----
   Buffer content deltas and flush on a sentence boundary, so playback starts
   long before the turn ends and every clip is a single sentence. Code fences
   are held until closed so code is never read aloud. */
function _asstTtsStreamReset() {
  _asstTts.pending = "";
  _asstTts.streamed = false;
}

function _asstTtsSentenceCut(s) {
  let cut = -1;
  const re = /[.!?]+["')\]]*(\s+|$)|\n+/g;
  let m;
  while ((m = re.exec(s))) {
    const end = m.index + m[0].length;
    // A newline (list item / line break) is always a safe boundary; sentence
    // punctuation needs >=12 chars to skip "e.g." / "U.S." style stubs.
    if (m[0].indexOf("\n") !== -1 || end >= 12) cut = end;
  }
  return cut;
}

function _asstTtsStream(cc) {
  if (!_asstTts.on && !_asstVoice.on) return;
  _asstTts.pending += cc;
  if (((_asstTts.pending.match(/```/g) || []).length % 2) === 1) return; // inside a code fence
  const cut = _asstTtsSentenceCut(_asstTts.pending);
  if (cut <= 0) return;
  const chunk = _asstTts.pending.slice(0, cut);
  // Hold tiny fragments (a bare header / list-lead); wait for more text so
  // the TTS gets a sentence-sized clip instead of a 1-3 word one it garbles.
  if (_asstTtsClean(chunk).length < 40) return;
  _asstTts.pending = _asstTts.pending.slice(cut);
  if (_asstTtsQueueOne(chunk)) {
    _asstTts.streamed = true;
    _asstTtsDrain().catch(() => {});
  }
}

function _asstTtsStreamFlush() {
  const rest = _asstTts.pending;
  _asstTts.pending = "";
  if (rest && (_asstTts.on || _asstVoice.on) && _asstTtsQueueOne(rest)) {
    _asstTts.streamed = true;
    _asstTtsDrain().catch(() => {});
  }
}

on("#asst-tts-btn", "click", () => {
  _asstTtsUnlock();
  if ($("#asst-tts-btn")?.disabled) return;
  _asstTts.on = !_asstTts.on;
  _asstTtsSave();
  _asstTtsPaint();
  if (!_asstTts.on) _asstTtsStop();
  toast(_asstTts.on ? "Reading replies aloud" : "Read-aloud off", "ok");
});

/* ------------------------------------------------------- hands-free voice
   Ears + mouth on the omni model, brain on the normal chat model:
   mic (VAD) -> POST /api/audio (ASR on the omni) -> set the composer and
   asstSend() (the NORMAL chat model runs the tool loop) -> its reply is
   spoken by the existing TTS read-aloud queue. Listening pauses while a turn
   is generating or a clip is playing, so the mic never hears the reply. */
const _asstVoice = { on: false, stream: null, ac: null, analyser: null,
                     raf: 0, rec: null, chunks: [], speechAt: 0,
                     silenceAt: 0, sending: false, cooldownUntil: 0,
                     vad: null, timer: 0, mode: "rms",
                     pausing: false, resuming: false, warm: false,
                     resumeFails: 0 };
const _AV_THRESH = 0.013;       // energy-VAD fallback only
const _AV_SILENCE_MS = 850;
const _AV_MIN_SPEECH_MS = 350;

function _asstVoiceBusy() {
  return !!(_asst.busy || _asst.requestActive || _asstVoice.sending ||
            _asstTts.busy || Date.now() < _asstVoice.cooldownUntil);
}

/* PCM float32 (mono, -1..1) -> 16-bit WAV blob. Silero VAD hands back raw
   Float32Array at 16 kHz, so we wrap it ourselves instead of asking the
   (possibly absent) AudioContext to re-decode. */
function _float32ToWav(samples, sampleRate) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true);
  v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true); o += 2;
  }
  return new Blob([buf], { type: "audio/wav" });
}

const _asstVoiceScripts = {};
function _asstVoiceLoadScript(src) {
  if (_asstVoiceScripts[src]) return _asstVoiceScripts[src];
  _asstVoiceScripts[src] = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("failed to load " + src));
    document.head.appendChild(s);
  });
  return _asstVoiceScripts[src];
}

/* Silero VAD v6 (MIT) on ONNX Runtime Web, vendored under /static/vendor.
   Neural speech/non-speech with hysteresis + pre-roll beats a fixed RMS gate
   in noise; the energy loop stays as a fallback if the wasm bundle fails. */
let _asstVoiceSilero = null;
async function _asstVoiceEnsureSilero() {
  if (_asstVoiceSilero) return _asstVoiceSilero;
  await _asstVoiceLoadScript("/static/vendor/ort/ort.wasm.min.js");
  await _asstVoiceLoadScript("/static/vendor/vad/bundle.min.js");
  if (!window.vad || !window.vad.MicVAD) throw new Error("VAD bundle not available");
  _asstVoiceSilero = window.vad.MicVAD;
  return _asstVoiceSilero;
}

async function _asstVoiceHandleSamples(samples) {
  if (!_asstVoice.on || !samples || !samples.length) return;
  if (_asstVoiceBusy()) return;
  try { await _asstVoiceUtterance(_float32ToWav(samples, 16000)); }
  catch (e) { try { console.warn("[voice]", e); } catch (_) {} }
}

function _asstVoiceModel() {
  const audio = ($("#asst-audio")?.value || "").trim();
  const tts = ($("#asst-tts")?.value || "").trim();
  const audioList = ((_asst.cfg || {}).audio) || [];
  // Prefer the omni/TTS model for ears when it can accept audio input.
  if (tts && audioList.includes(tts)) return tts;
  return audio || tts;
}

function _asstVoicePaint() {
  const btn = $("#asst-voice-btn");
  if (!btn) return;
  btn.classList.toggle("active", !!_asstVoice.on);
  btn.setAttribute("aria-pressed", _asstVoice.on ? "true" : "false");
  btn.title = _asstVoice.on
    ? "Hands-free voice on — click to stop"
    : "Hands-free voice (speak; replies aloud)";
}

function _asstVoiceStopRec() {
  try {
    if (_asstVoice.rec && _asstVoice.rec.state === "recording")
      _asstVoice.rec.stop();
  } catch (_) {}
}

function _asstVoiceStop() {
  _asstVoice.on = false;
  try { cancelAnimationFrame(_asstVoice.raf); } catch (_) {}
  _asstVoice.raf = 0;
  if (_asstVoice.timer) { try { clearTimeout(_asstVoice.timer); } catch (_) {} }
  _asstVoice.timer = 0;
  _asstVoiceStopRec();
  _asstVoice.rec = null;
  const vad = _asstVoice.vad;
  _asstVoice.vad = null;
  if (vad) {
    try { vad.pause(); } catch (_) {}
    try { vad.destroy?.(); } catch (_) {}
  }
  try { _asstVoice.stream?.getTracks().forEach(t => t.stop()); } catch (_) {}
  _asstVoice.stream = null;
  try { _asstVoice.ac?.close(); } catch (_) {}
  _asstVoice.ac = null;
  _asstVoice.analyser = null;
  _asstVoice.mode = "rms";
  try { _asstVoiceBoot(false); } catch (_) {}
  _asstVoicePaint();
}

function _asstVoiceMicError(e) {
  return e?.name === "NotAllowedError" ? "denied"
    : e?.name === "NotFoundError" ? "no microphone found"
    : e?.name === "NotReadableError" ? "mic busy"
    : (e?.message || "unavailable");
}

/* Small non-blocking banner while the detector boots (first run downloads
   ~13 MB of wasm + model). Removed the moment voice is ready or stops. */
function _asstVoiceBoot(show, text) {
  let el = document.getElementById("asst-voice-boot");
  if (!show) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "asst-voice-boot";
    el.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99998;display:flex;align-items:center;gap:10px;background:#121a26;color:#e7eef7;border:1px solid #24344a;border-radius:12px;padding:10px 16px;font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45)";
    el.innerHTML = '<span class="asst-vb-spin"></span><span id="asst-vb-msg"></span>';
    const st = document.createElement("style");
    st.textContent = "#asst-voice-boot .asst-vb-spin{width:14px;height:14px;border-radius:50%;border:2px solid #2b3b52;border-top-color:#4ea1ff;animation:asstVbSpin .8s linear infinite}@keyframes asstVbSpin{to{transform:rotate(360deg)}}";
    document.head.appendChild(st);
    document.body.appendChild(el);
  }
  const m = el.querySelector("#asst-vb-msg");
  if (m) m.textContent = text || "Starting hands-free voice…";
}

/* Warm the detector on pointer-down so the click's MicVAD.new shares the
   in-flight fetches; keeps the first activation snappy. */
function _asstVoiceWarm() {
  if (_asstVoice.warm) return;
  _asstVoice.warm = true;
  _asstVoiceEnsureSilero().then(() => {
    try {
      const ort = window.ort;
      if (!ort) return;
      ort.env.wasm.wasmPaths = "/static/vendor/ort/";
      ort.env.wasm.numThreads = 1;
      ort.InferenceSession.create("/static/vendor/vad/silero_vad_v6.onnx",
                                  { executionProviders: ["wasm"] }).catch(() => {});
    } catch (_) {}
  }).catch(() => { _asstVoice.warm = false; });
}

/* The detector is fast now, but the LFM voice model itself cold-loads through
   llama-swap (~30 s first time). Warm it and show a small banner so the first
   spoken turn doesn't look frozen. The banner only appears if the warm is not
   instant, so an already-loaded model never flashes it. */
async function _asstVoiceWarmModel() {
  const model = _asstVoiceModel();
  if (!model || !_asstVoice.on) return;
  const t0 = Date.now();
  let banner = 0;
  try {
    const p = api("POST", "/api/assistant/warm",
                  { models: [model], chat_id: _asst.chatId || "", backend: "farm" });
    banner = setTimeout(() => {
      if (_asstVoice.on) _asstVoiceBoot(true,
        "Loading the voice model… first use can take ~30 seconds.");
    }, 800);
    await p;
  } catch (e) {
    try { console.warn("[voice] model warm failed:", e?.message || e); } catch (_) {}
  } finally {
    if (banner) { try { clearTimeout(banner); } catch (_) {} }
    if (_asstVoice.on) { try { _asstVoiceBoot(false); } catch (_) {} }
  }
  try { console.debug("[voice] warmed", model, Math.round((Date.now() - t0) / 1000) + "s"); } catch (_) {}
}

async function _asstVoiceStartRms() {
  // Energy-VAD fallback: used only if the Silero bundle fails to load.
  try {
    _asstVoice.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true,
               noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) { throw new Error("Microphone " + _asstVoiceMicError(e)); }
  const AC = window.AudioContext || window.webkitAudioContext;
  _asstVoice.ac = new AC();
  const src = _asstVoice.ac.createMediaStreamSource(_asstVoice.stream);
  _asstVoice.analyser = _asstVoice.ac.createAnalyser();
  _asstVoice.analyser.fftSize = 1024;
  src.connect(_asstVoice.analyser);
  _asstVoice.mode = "rms";
  _asstVoicePump();
}

async function _asstVoiceStart() {
  if (_asstVoice.on) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    toast("Microphone API unavailable — open via localhost/HTTPS", "bad");
    return;
  }
  if (!_asstVoiceModel()) {
    toast("Select a TTS/omni model (Settings → Models) for voice", "bad");
    return;
  }
  // Claim the toggle now so a second click during load stops instead of
  // starting a second detector.
  _asstVoice.on = true;
  _asstTts.on = true;          // voice implies spoken replies
  _asstTtsSave(); _asstTtsPaint(); _asstVoicePaint();
  _asstSetStatus("loading ears…", "status-warn");
  _asstVoiceBoot(true, "Starting hands-free voice — loading the speech detector…");
  try {
    const MicVAD = await _asstVoiceEnsureSilero();
    const vad = await MicVAD.new({
      baseAssetPath: "/static/vendor/vad/",
      onnxWASMBasePath: "/static/vendor/ort/",
      model: "v6",
      startOnLoad: false,
      // Silero's own hysteresis + pre-roll: 400 ms before speech onset (stops
      // clipped first words), 250 ms minimum, 700 ms redemption for pauses.
      preSpeechPadMs: 400,
      minSpeechMs: 250,
      redemptionMs: 700,
      positiveSpeechThreshold: 0.5,
      negativeSpeechThreshold: 0.35,
      onSpeechStart: () => {
        try { _asstSetStatus("hearing you…", "status-ok"); } catch (_) {}
      },
      onVADMisfire: () => {
        try { _asstSetStatus("ready", "status-ok"); } catch (_) {}
      },
      onSpeechEnd: (audio) => { _asstVoiceHandleSamples(audio).catch(() => {}); },
    });
    if (!_asstVoice.on) { try { vad.pause(); vad.destroy?.(); } catch (_) {} _asstVoiceBoot(false); return; }
    await vad.start();
    _asstVoice.vad = vad;
    _asstVoice.mode = "silero";
    _asstVoicePump();
    _asstVoiceBoot(false);
    toast("Hands-free voice on — speak, then pause", "ok");
    _asstVoiceWarmModel().catch(() => {});
    return;
  } catch (e) {
    // Load/wasm failure: fall back to the energy VAD rather than kill voice.
    try { console.warn("[voice] Silero VAD unavailable, using energy VAD:", e); } catch (_) {}
    _asstVoiceBoot(true, "Using the basic detector…");
  }
  try {
    await _asstVoiceStartRms();
    _asstVoiceBoot(false);
    toast("Hands-free voice on — speak, then pause", "ok");
    _asstVoiceWarmModel().catch(() => {});
  } catch (e) {
    _asstVoiceStop();
    toast(e?.message || "Microphone unavailable", "bad");
  }
}

function _asstVoiceStartRec() {
  try {
    const isFF = /firefox/i.test(navigator.userAgent);
    const prefs = isFF
      ? ["audio/ogg;codecs=opus", "audio/ogg", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
      : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    const mime = prefs.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_) { return false; } }) || "";
    const rec = new MediaRecorder(_asstVoice.stream, mime ? { mimeType: mime } : undefined);
    _asstVoice.rec = rec;
    _asstVoice.chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) _asstVoice.chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(_asstVoice.chunks, { type: rec.mimeType || mime || "audio/webm" });
      _asstVoice.chunks = [];
      _asstVoice.rec = null;
      _asstVoiceUtterance(blob).catch(() => {});
    };
    rec.start(200);
  } catch (_) {
    _asstVoice.rec = null;
  }
}

async function _asstVoicePump() {
  if (!_asstVoice.on) return;
  const vad = _asstVoice.vad;
  if (vad) {
    // Don't let the detector record our own spoken reply.
    const pause = !!_asstTts.busy;
    if (pause && vad.listening && !_asstVoice.pausing) {
      _asstVoice.pausing = true;
      try { await vad.pause(); } catch (_) {}
      finally { _asstVoice.pausing = false; }
    } else if (!pause && !vad.listening && !_asstVoice.resuming) {
      _asstVoice.resuming = true;
      try {
        await vad.start();
      } catch (e) {
        // The library flips `listening` true before getUserMedia; a rejected
        // resume would otherwise look live forever with no audio stream.
        vad.listening = false;
        _asstVoice.resumeFails = (_asstVoice.resumeFails || 0) + 1;
        try { console.warn("[voice] mic resume failed; will retry:", e?.message || e); } catch (_) {}
        if (_asstVoice.resumeFails >= 3) {
          // Silero won't re-acquire the mic: swap to the energy VAD rather
          // than staying deaf for the rest of the session.
          _asstVoice.resumeFails = 0;
          _asstVoice.vad = null;
          try { await vad.destroy?.(); } catch (_) {}
          try { await _asstVoiceStartRms(); } catch (_) {}
          return;   // RMS pump takes over; don't schedule another here
        }
      } finally { _asstVoice.resuming = false; }
    }
    _asstVoice.timer = setTimeout(_asstVoicePump, 300);
    return;
  }
  _asstVoiceRmsTick();
}

function _asstVoiceRmsTick() {
  if (!_asstVoice.on || _asstVoice.mode !== "rms") return;
  _asstVoice.raf = requestAnimationFrame(_asstVoiceRmsTick);
  const an = _asstVoice.analyser;
  if (!an) return;
  const busy = _asstVoiceBusy();
  const buf = new Uint8Array(an.fftSize);
  an.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / buf.length);
  const now = performance.now();
  if (busy) {
    if (_asstVoice.rec) _asstVoiceStopRec();
    _asstVoice.speechAt = 0;
    _asstVoice.silenceAt = 0;
    return;
  }
  if (rms > _AV_THRESH) {
    if (!_asstVoice.rec) {
      _asstVoice.speechAt = now;
      _asstVoice.silenceAt = 0;
      _asstVoiceStartRec();
    } else {
      _asstVoice.silenceAt = 0;
    }
  } else if (_asstVoice.rec) {
    if (!_asstVoice.silenceAt) _asstVoice.silenceAt = now;
    if (now - _asstVoice.silenceAt > _AV_SILENCE_MS) {
      if (now - _asstVoice.speechAt >= _AV_MIN_SPEECH_MS)
        _asstVoiceStopRec();
      else {
        // Too short (a click): discard the clip without sending.
        _asstVoice.sending = true;
        _asstVoiceStopRec();
        setTimeout(() => { _asstVoice.sending = false; }, 50);
      }
    }
  }
}

async function _asstVoiceUtterance(blob) {
  if (!_asstVoice.on || !blob || !blob.size) return;
  _asstVoice.sending = true;
  try {
    let payload = blob;
    if (!/^audio\/(wav|x-wav|wave|mpeg|mp3|flac)/i.test(blob.type)) {
      const ab = await blob.arrayBuffer();
      const buf = await _asstVoice.ac.decodeAudioData(ab);
      payload = await audioBufferToWav(buf, 16000);
    }
    const dataUri = await _fileDataUrl(payload);
    _asstSetStatus("listening…", "status-warn");
    const text = await _asstTranscribe(dataUri, _asstVoiceModel());
    if (!text) { _asstSetStatus("ready", "status-ok"); return; }
    // Send to the NORMAL chat model (tools run there); the omni only did ears.
    const input = $("#asst-input");
    if (input) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    try { _asstTtsStop(); } catch (_) {}
    await asstSend();
  } catch (e) {
    try { console.warn("[voice]", e); } catch (_) {}
    toast("Voice: " + (e?.message || e), "bad");
  } finally {
    _asstVoice.sending = false;
    _asstVoice.cooldownUntil = Date.now() + 400;
  }
}

on("#asst-voice-btn", "pointerdown", () => {
  if (!_asstVoice.on) _asstVoiceWarm();
});
on("#asst-voice-btn", "click", () => {
  _asstTtsUnlock();
  if (_asstVoice.on) { _asstVoiceStop(); toast("Hands-free voice off", "ok"); }
  else _asstVoiceStart();
});

function _asstOpenImage(src) {
  if (!src) return;
  document.querySelector(".asst-img-overlay")?.remove();
  const ov = document.createElement("div");
  ov.className = "asst-img-overlay";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  const img = document.createElement("img");
  img.src = src;
  img.alt = "Full size image";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "asst-img-close";
  close.setAttribute("aria-label", "Close image");
  close.innerHTML = '<i class="fa-solid fa-xmark"></i>';
  const dismiss = () => {
    ov.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => { if (e.key === "Escape") dismiss(); };
  close.addEventListener("click", dismiss);
  ov.addEventListener("click", (e) => { if (e.target === ov) dismiss(); });
  document.addEventListener("keydown", onKey);
  ov.append(img, close);
  document.body.appendChild(ov);
}

document.addEventListener("click", (e) => {
  const img = e.target.closest("#asst-log img");
  if (!img) return;
  e.preventDefault();
  _asstOpenImage(img.currentSrc || img.src);
});

let _asstAskEl = null;

function _asstAskClose() {
  if (_asstAskEl) {
    _asstAskEl.remove();
    _asstAskEl = null;
  }
}

// Model-initiated question: a modal with selectable options (single or multi)
// plus a "type your own" field. The streamed reply is paused server-side until
// the user answers; Skip resolves it without waiting for the timeout.
function _asstShowQuestion(q) {
  if (!q || !q.id) return;
  _asstAskClose();
  const items = (Array.isArray(q.questions) && q.questions.length)
    ? q.questions
    : [{ header: q.header, question: q.question, options: q.options,
         allow_custom: q.allow_custom, multi_select: q.multi_select }];
  const n = items.length;
  const paginated = n > 1;
  let cur = 0;
  const states = items.map(item => ({
    item: item || {}, selected: new Set(), optHost: null, customEl: null,
  }));
  const back = document.createElement("div");
  back.className = "ask-backdrop";
  back.innerHTML = `
    <div class="ask-modal" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      <div class="ask-head" id="ask-title"></div>
      <div class="ask-progress" hidden>
        <span class="ask-progress-label"></span>
        <div class="ask-progress-track"><div class="ask-progress-fill"></div></div>
      </div>
      <div class="ask-questions"></div>
      <div class="ask-actions">
        <button type="button" class="small ask-skip">Skip</button>
        <span class="ask-nav-spacer"></span>
        <button type="button" class="small ask-back" hidden>Back</button>
        <button type="button" class="small ask-send">Next</button>
      </div>
    </div>`;
  const head = back.querySelector(".ask-head");
  const progress = back.querySelector(".ask-progress");
  const progressLabel = back.querySelector(".ask-progress-label");
  const progressFill = back.querySelector(".ask-progress-fill");
  const host = back.querySelector(".ask-questions");
  const send = back.querySelector(".ask-send");
  const backBtn = back.querySelector(".ask-back");
  head.textContent = q.title || (paginated ? "A few questions" : "Question");
  const sync = () => {
    states.forEach(st => {
      st.optHost?.querySelectorAll(".ask-option").forEach(b => {
        const on = st.selected.has(b.dataset.value);
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    });
  };
  states.forEach((st, idx) => {
    const item = st.item || {};
    const multi = !!item.multi_select;
    const allowCustom = true;
    const box = document.createElement("div");
    box.className = "ask-item";
    box.hidden = idx !== 0;
    const itemHead = document.createElement("div");
    itemHead.className = "ask-item-head";
    itemHead.textContent = item.header || "";
    if (itemHead.textContent.trim()) box.appendChild(itemHead);
    const qEl = document.createElement("div");
    qEl.className = "ask-item-q";
    qEl.textContent = item.question || "";
    box.appendChild(qEl);
    const optHost = document.createElement("div");
    optHost.className = "ask-options";
    box.appendChild(optHost);
    st.optHost = optHost;
    (Array.isArray(item.options) ? item.options : []).forEach(o => {
      const label = typeof o === "string" ? o : ((o && (o.label || o.value)) || "");
      const desc = (o && o.description) || "";
      if (!label) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ask-option";
      b.dataset.value = label;
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = `<span class="ask-option-label">${escHtml(label)}</span>` +
        (desc ? `<span class="ask-option-desc">${escHtml(desc)}</span>` : "");
      b.addEventListener("click", () => {
        if (multi) {
          if (st.selected.has(label)) st.selected.delete(label);
          else st.selected.add(label);
        } else {
          st.selected.clear();
          st.selected.add(label);
          if (st.customEl) st.customEl.value = "";
        }
        sync();
        // Single-choice = a complete answer: advance after a beat (not on the
        // last step, where the user must confirm with Send answers).
        if (!multi && paginated && idx < n - 1) {
          const from = idx;
          setTimeout(() => { if (cur === from) showStep(from + 1); }, 220);
        }
      });
      optHost.appendChild(b);
    });
    if (allowCustom) {
      const ta = document.createElement("textarea");
      ta.className = "ask-custom";
      ta.rows = 2;
      ta.placeholder = "Type your own answer…";
      ta.addEventListener("input", () => {
        if (!multi && ta.value.trim()) st.selected.clear();
        sync();
      });
      box.appendChild(ta);
      st.customEl = ta;
    }
    host.appendChild(box);
  });
  function showStep(i) {
    cur = Math.max(0, Math.min(i, n - 1));
    states.forEach((st, idx) => {
      const box = st.optHost?.closest(".ask-item");
      if (box) box.hidden = idx !== cur;
    });
    progress.hidden = !paginated;
    progressLabel.textContent = `Question ${cur + 1} of ${n}`;
    progressFill.style.width = `${((cur + 1) / n) * 100}%`;
    backBtn.hidden = cur === 0;
    send.textContent = cur === n - 1
      ? (paginated ? "Send answers" : "Send answer") : "Next";
    const box = host.children[cur];
    (box?.querySelector(".ask-option, .ask-custom") || send).focus();
  }
  async function submit(skip) {
    send.disabled = true;
    const answers = states.map(st => ({
      selected: skip ? [] : [...st.selected],
      custom: skip ? "" : (st.customEl ? st.customEl.value.trim() : ""),
    }));
    try {
      await api("POST", "/api/assistant/answer", {
        question_id: q.id,
        answers,
      });
      _asstAskClose();
      toast(skip ? "Questions skipped" : (paginated ? "Answers sent" : "Answer sent"), "ok");
    } catch (e) {
      const m = String(e.message || e);
      if (/expired or unknown|already answered/i.test(m)) {
        // answered from another window (the TUI or a second tab)
        _asstAskClose();
        toast("That question was already answered", "ok");
        return;
      }
      toast("Could not send answer: " + m, "bad");
      send.disabled = false;
    }
  }
  back.querySelector(".ask-skip").addEventListener("click", () => submit(true));
  send.addEventListener("click", () => {
    if (paginated && cur < n - 1) showStep(cur + 1);
    else submit(false);
  });
  backBtn.addEventListener("click", () => showStep(cur - 1));
  back.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); submit(true); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (paginated && cur < n - 1) showStep(cur + 1);
      else submit(false);
    }
  });
  _asstMountModal(back);
  _asstAskEl = back;
  back.dataset.qid = q.id;
  sync();
  showStep(0);
}

function _asstIsMarkdown(src) {
  const t = String(src || "");
  return /```|^\s{0,3}#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|^\s*\|.*\||\*\*|__|\[[^\]]+\]\(|^\s*>|`[^`]+`/m.test(t);
}


function _asstAnswerHtml(src) {
  const t = String(src || "");
  return _asstIsMarkdown(t)
    ? `<div class="md-block">${renderMarkdown(t)}</div>`
    : `<div class="asst-plain">${escHtml(t).replace(/\n/g, "<br>")}</div>`;
}

const _ASST_THINK_SEP = "\n\n<!-- thinking-block -->\n\n";
function _asstThinkParts(src) {
  return String(src || "").split(_ASST_THINK_SEP)
    .map(x => x.trim()).filter(Boolean);
}
function _asstReasoningBodyHtml(src) {
  return _asstThinkParts(src)
    .map(p => `<div class="asst-think-block md-block">${assistantMd(p)}</div>`)
    .join("");
}
function _asstReasoningHtml(src, open = false) {
  const parts = _asstThinkParts(src);
  return parts.map((p, i) =>
    `<details class="chat-reasoning"${open ? " open" : ""}>` +
    `<summary>Thinking${parts.length > 1 ? " " + (i + 1) : ""}…</summary>` +
    `<div class="chat-reasoning-body">${assistantMd(p)}</div></details>`
  ).join("");
}

function _asstToolMeta(t) {
  const name = String(t?.name || "tool");
  let args = (t && String(t.rawArgs || "").trim()) ? t.rawArgs : t?.args;
  if (args && typeof args === "object") {
    try { args = JSON.stringify(args); } catch (_) { args = String(args); }
  }
  args = String(args || "").trim();
  const st = String(t?.status || "").toLowerCase();
  const queued = st === "queued" || st === "pending";
  const output = (t?.output == null) ? "" : String(t.output);
  const running = !queued && t?.output == null &&
    (!st || !["completed", "failed", "error"].includes(st));
  const failed = !running && /^\[error\]|^\[exit [1-9]/i.test(output.trim());
  return { name, args, output, running, queued, failed,
           status: queued ? "queued"
             : (running ? "running" : (failed ? "failed" : "done")) };
}

function _asstToolStateHtml(meta) {
  if (meta?.queued) {
    return '<i class="fa-regular fa-clock"></i> queued';
  }
  if (meta?.running) {
    return '<i class="fa-solid fa-circle-notch fa-spin"></i> running';
  }
  if (meta?.failed) {
    return '<i class="fa-solid fa-circle-xmark"></i> error';
  }
  if (meta?.warn) {
    return `<i class="fa-solid fa-circle-exclamation"></i> done · ${meta.warn} error${meta.warn === 1 ? "" : "s"}`;
  }
  return '<i class="fa-solid fa-circle-check"></i> done';
}

function _asstToolGroupLabel(metas) {
  const counts = new Map();
  for (const m of metas) counts.set(m.name, (counts.get(m.name) || 0) + 1);
  return [...counts.entries()].map(([name, n]) =>
    name + (n > 1 ? ` ×${n}` : "")).join(", ");
}

function _asstToolRowHtml(t, i = 0) {
  const m = _asstToolMeta(t);
  const body = m.running
    ? '<div class="hint asst-tool-running">running…</div>'
    : (m.output ? `<pre>${escHtml(m.output.slice(0, 4000))}</pre>` : "");
  return `<details class="asst-tool-line ${m.status} asst-row-in" style="--i:${i}">` +
    `<summary><span class="asst-tool-name">${escHtml(m.name)}</span>` +
    (m.args ? `<code>${escHtml(m.args)}</code>` : "") +
    `<span class="asst-tool-state">${_asstToolStateHtml(m)}</span></summary>` +
    `<div class="asst-tool-body">${body}</div></details>`;
}

function _asstToolGroupHtml(tools, open = false) {
  const metas = (Array.isArray(tools) ? tools : []).map(_asstToolMeta);
  if (!metas.length) return "";
  const running = metas.some(m => m.running);
  const failedCount = metas.filter(m => m.failed).length;
  const failed = !running && failedCount > 0 &&
    (failedCount === metas.length || metas[metas.length - 1].failed);
  const state = { running, failed,
                  warn: !running && !failed ? failedCount : 0 };
  return `<details class="asst-tool-batch ${running ? "running" : (failed ? "failed" : "done")} asst-trace-in"${open ? " open" : ""}>` +
    `<summary><span class="asst-tool-caret">▸</span>` +
    `<span class="asst-tool-batch-title">${metas.length} tool call${metas.length === 1 ? "" : "s"}</span>` +
    `<span class="asst-tool-batch-names">${escHtml(_asstToolGroupLabel(metas))}</span>` +
    `<span class="asst-tool-batch-state">${_asstToolStateHtml(state)}</span></summary>` +
    `<div class="asst-tool-batch-list">${metas.map(_asstToolRowHtml).join("")}</div></details>`;
}

function _asstToolTraceHtml(tools, opts = {}) {
  return _asstToolGroupHtml(tools, !!opts.open);
}


function _asstOrderSegments(segments) {
  return (segments || []).filter(seg =>
    seg && (seg.type === "tool" || String(seg.text || "").trim()));
}

function _asstSegmentsHtml(segments, opts = {}) {
  let html = "";
  let group = [];
  const flush = () => {
    if (!group.length) return;
    html += _asstToolGroupHtml(group, !!opts.openGroups);
    group = [];
  };
  for (const seg of _asstOrderSegments(segments)) {
    if (!seg) continue;
    if (seg.type === "tool") {
      // Live segments keep the mutable tool row under `row`; persisted
      // segments are already flattened.
      group.push(seg.row || seg);
      continue;
    }
    flush();
    if (seg.type === "reasoning") {
      html += _asstReasoningHtml(String(seg.text || ""));
      continue;
    }
    html += _asstAnswerHtml(String(seg.text || ""));
  }
  flush();
  return html;
}

function _asstAddMessage(role, text, images, opts = {}) {
  const log = $("#asst-log");
  if (!log) return null;
  const div = document.createElement("div");
  div.className = `chat-msg chat-${role}`;
  if (role === "user") {
    const imgs = Array.isArray(images) ? images : (images ? [images] : []);
    const showText = text && !(imgs.length && text === "[image]");
    const imgsHtml = imgs.length
      ? `<div class="asst-msg-images">${imgs.map(src => `<img class="asst-msg-image" src="${escHtml(src)}" alt="attached image" title="Click to enlarge">`).join("")}</div>`
      : "";
    div.innerHTML = (showText ? `<div>${escHtml(text).replace(/\n/g, "<br>")}</div>` : "") + imgsHtml;
  } else {
    const reasoning = String(opts.reasoning || "");
    const reasonHtml = reasoning ? _asstReasoningHtml(reasoning) : "";
    const segs = Array.isArray(opts.segments) ? opts.segments : [];
    // Legacy messages may only have the flat tools list. It is a duplicate
    // summary of completed calls; ordered segments are the source of truth.
    div.innerHTML = reasonHtml + (segs.length
      ? _asstSegmentsHtml(segs)
      : _asstAnswerHtml(text));
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "asst-msg-copy";
    copy.title = "Copy message";
    copy.innerHTML = '<i class="fa-solid fa-copy"></i>';
    copy.addEventListener("click", async () => {
      try { await copyText(text); toast("copied", "ok"); }
      catch (_) { toast("copy unavailable", "bad"); }
    });
    div.appendChild(copy);
  }
  log.appendChild(div);
  if (role !== "user") renderMermaidIn(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

function _asstRenderHistory() {
  const log = $("#asst-log");
  if (!log) return;
  log.innerHTML = "";
  const _c = _asst.cfg || {};
  if (!_asst.history.length && _asst.cfg && document.body.dataset.farmMode === "standalone" &&
      !(_c.chat || []).length) {
    // Standalone with no provider: say so and open Providers (spec §6).
    log.innerHTML = `<div class="asst-empty">
      <h3>Connect a model provider</h3>
      <p class="hint">This Harness runs on your computer. Add an OpenAI-compatible provider (OpenAI, OpenRouter, Ollama, LM Studio, …) to start chatting.</p>
      <div class="asst-suggestions">
        <button type="button" class="asst-suggestion" data-open-providers>Open model providers</button>
      </div>
    </div>`;
    log.querySelector("[data-open-providers]")?.addEventListener("click", () => {
      _asstOpenSettings();
      _asstSelectSection("cloud");
    });
    return;
  }
  if (!_asst.history.length) {
    log.innerHTML = `<div class="asst-empty">
      <h3>How can I help?</h3>
      <p class="hint">Ask anything, attach files, dictate speech, or enable tools from the side panel.</p>
      <div class="asst-suggestions">
        ${["What can you help me with?", "Help me plan a small project", "Explain a technical concept simply"].map(t => `<button type="button" class="asst-suggestion">${escHtml(t)}</button>`).join("")}
      </div>
    </div>`;
    log.querySelectorAll(".asst-suggestion").forEach(b => {
      b.addEventListener("click", () => {
        const input = $("#asst-input");
        if (!input) return;
        input.value = b.textContent;
        _asstAutoGrow();
        input.focus();
      });
    });
    return;
  }
  const total = _asst.history.length;
  const limit = Math.max(20, _asst.renderLimit || 60);
  const start = Math.max(0, total - limit);
  if (start > 0) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "small";
    more.style.cssText = "margin:8px auto;display:block";
    more.textContent = `Show ${Math.min(start, 60)} earlier messages (${start} hidden)`;
    more.addEventListener("click", () => {
      _asst.renderLimit = limit + 60;
      _asstRenderHistory();
    });
    log.appendChild(more);
  }
  _asst.history.slice(start).forEach(m => {
    if (m.role === "system" ||
        String(m.content || "").startsWith("[farm-doc-context]")) return;
    _asstAddMessage(
      m.role === "assistant" ? "assistant" : "user",
      m.content, m.images, { reasoning: m.reasoning, tools: m.tools,
                             segments: m.segments });
  });
}

function _asstSideTab(name) {
  if (name === "tools") _asstLoadAgentRoles();
  const wrap = $("#asst-wrap");
  if (wrap && wrap.classList.contains("side-collapsed")) {
    _asstSetSideCollapsed(false);
  }
  document.querySelectorAll("[data-asst-side]").forEach(b => {
    b.classList.toggle("active", b.dataset.asstSide === name);
  });
  const chats = $("#asst-side-chats");
  const tools = $("#asst-side-tools");
  if (chats) chats.hidden = name !== "chats";
  if (tools) tools.hidden = name !== "tools";
  const arts = $("#asst-side-artifacts");
  if (arts) arts.hidden = name !== "artifacts";
  const agents = $("#asst-side-agents");
  if (agents) agents.hidden = name !== "agents";
  const desktop = $("#asst-side-desktop");
  if (desktop) desktop.hidden = name !== "desktop";
  const autos = $("#asst-side-automations");
  if (autos) autos.hidden = name !== "automations";
  const tasks = $("#asst-side-tasks");
  if (tasks) tasks.hidden = name !== "tasks";
  if (_asstListState[name]) _asstListState[name].manual = false;
  if (name === "chats") _asstRenderChatList();
  if (name === "artifacts") _asstLoadArtifacts();
  if (name === "tasks") _asstLoadTodos();
  if (name === "automations") { _asstLoadAutomations(); _asstAutoPollStart(); }
  else { _asstAutoPollStop(); }
  if (name === "agents") {
    if (_asstAgentRows.length) _asstRenderAgents();
    _asstLoadAgents();
    _asstAgentsEnsureStream();
    _asstAgentsPollStart();
  } else {
    _asstAgentsPollStop();
  }
  try { localStorage.setItem("asst-side-tab", name); } catch (_) {}
}

let _asstListResizeTimer = null;
window.addEventListener("resize", () => {
  if (_asstListResizeTimer) clearTimeout(_asstListResizeTimer);
  _asstListResizeTimer = setTimeout(() => {
    _asstListResizeTimer = null;
    Object.values(_asstListState).forEach(st => { st.manual = false; });
    const active = document.querySelector("[data-asst-side].active")?.dataset.asstSide || "";
    if (active === "chats") _asstRenderChatList();
    if (active === "artifacts") _asstRenderArtifacts();
    if (active === "agents") _asstRenderAgents();
    if (active === "automations") _asstRenderAutomations();
    if ($("#asst-notif-modal")) _asstRenderNotifications();
  }, 120);
});

function _asstSideStorageKey() {
  return window.matchMedia("(max-width:720px)").matches
    ? "asst-side-collapsed-mobile" : "asst-side-collapsed";
}

function _asstAndroidCompanion() {
  return /LlamaFarmCompanion/i.test(String(navigator.userAgent || ""));
}

function _asstSetSideCollapsed(collapsed, fromHistory) {
  const wrap = $("#asst-wrap");
  if (!wrap) return;
  // The web/desktop Harness keeps the side panel permanently visible. Only
  // the Android (Gradle) companion keeps the off-canvas drawer + gestures.
  if (!_asstAndroidCompanion()) collapsed = false;
  const mobile = window.matchMedia("(max-width:720px)").matches;
  collapsed = !!collapsed;
  if (mobile && _asstAndroidCompanion()) {
    if (!collapsed && !_asst.drawerPushed) {
      try { history.pushState({ asstDrawer: 1 }, ""); } catch (_) {}
      _asst.drawerPushed = true;
    } else if (collapsed && _asst.drawerPushed && !fromHistory) {
      _asst.drawerPushed = false;
      try { history.back(); } catch (_) {}
    } else if (collapsed) {
      _asst.drawerPushed = false;
    }
  }
  wrap.classList.toggle("side-collapsed", collapsed);
  const scrim = $("#asst-drawer-scrim");
  if (scrim) scrim.setAttribute("aria-hidden", collapsed ? "true" : "false");
  const toggle = $("#asst-side-toggle");
  if (toggle) toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
  const btn = $("#asst-side-collapse");
  if (btn) {
    btn.innerHTML = collapsed
      ? '<i class="fa-solid fa-angles-right"></i>'
      : '<i class="fa-solid fa-angles-left"></i>';
    btn.title = collapsed ? "Expand panel" : "Collapse panel";
  }
  try { localStorage.setItem(_asstSideStorageKey(), collapsed ? "1" : "0"); } catch (_) {}
}

function _asstSyncComposerPlaceholder() {
  const input = $("#asst-input");
  if (!input) return;
  input.placeholder = window.matchMedia("(max-width:720px)").matches
    ? "Message…"
    : "Message... (Enter to send, Shift+Enter for a new line)";
}

function _asstSyncMobileChrome() {
  const mobile = window.matchMedia("(max-width:720px)").matches;
  const btn = $("#asst-side-toggle");
  if (btn) {
    btn.innerHTML = mobile
      ? '<i class="fa-solid fa-bars"></i>'
      : '<i class="fa-solid fa-table-columns"></i>';
    btn.title = mobile ? "Chats, tools, artifacts, agents" : "Show/hide Chats and Tools";
  }
  _asstSyncComposerPlaceholder();
}

function _asstInitSide() {
  const mobile = window.matchMedia("(max-width:720px)").matches;
  const android = _asstAndroidCompanion();
  let tab = "chats", collapsed = android && mobile;
  try {
    tab = localStorage.getItem("asst-side-tab") || "chats";
    const saved = localStorage.getItem(_asstSideStorageKey());
    if (android && saved !== null) collapsed = saved === "1";
  } catch (_) {}
  _asstSideTab(["chats", "tools", "artifacts", "agents", "tasks", "automations", "desktop"].includes(tab) ? tab : "chats");
  _asstSetSideCollapsed(collapsed);
  _asstSyncMobileChrome();
}

// Mobile navigation gestures: swipe right opens a drawer, swipe left closes.
// The hamburger buttons are hidden on phones; a swipe from the left edge opens
// the farm nav (or the Harness panel when there is no farm sidebar), and a
// swipe inside the Harness opens its Chats/Tools panel.
function _initMobileSwipeNav() {
  if (!('ontouchstart' in window)) return;
  const mqNav = window.matchMedia('(max-width: 880px)');
  const mqHarness = window.matchMedia('(max-width: 720px)');
  let sx = 0, sy = 0, t0 = 0, tracking = false, edge = false, target = null;
  const ignore = (el) => {
    try {
      return !!(el && el.closest &&
        el.closest('input,textarea,select,pre,table,[contenteditable="true"],.asst-composer,.flow-canvas'));
    } catch (_) { return false; }
  };
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || ignore(e.target)) { tracking = false; return; }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; t0 = Date.now();
    tracking = true; edge = sx <= 28; target = e.target;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    if (Date.now() - t0 > 900) return;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const companion = document.body.classList.contains('companion');
    const wrap = document.getElementById('asst-wrap');
    const harnessOpen = !!(wrap && !wrap.classList.contains('side-collapsed'));
    const inHarness = !!(target && target.closest &&
      target.closest('#tab-assistant.active'));
    if (mqHarness.matches && inHarness && (!edge || companion)) {
      if (dx > 0 && !harnessOpen) { _asstSetSideCollapsed(false); return; }
      if (dx < 0 && harnessOpen) { _asstSetSideCollapsed(true); return; }
    }
    if (!companion && mqNav.matches) {
      const hidden = document.body.classList.contains('sidebar-hidden');
      if (dx > 0 && edge && hidden) {
        document.body.classList.remove('sidebar-hidden');
        return;
      }
      if (dx < 0 && !hidden) document.body.classList.add('sidebar-hidden');
    }
  }, { passive: true });
}
_initMobileSwipeNav();

function _asstNearBottom(el, threshold = 80) {
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
}

function _asstAutoGrow() {
  const el = $("#asst-input");
  if (!el) return;
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 220) + "px";
}

function _asstSetStop(mode) {
  const stop = $("#asst-stop-btn");
  const send = $("#asst-send");
  const hidden = mode === "hidden";
  if (stop) {
    stop.hidden = hidden;
    stop.disabled = mode !== "enabled";
  }
  if (send) {
    send.style.display = "";
    send.title = hidden ? "Send" : "Queue message";
    send.setAttribute("aria-label", hidden ? "Send message" : "Queue message");
    send.classList.toggle("asst-send-queueing", !hidden);
  }
}

function _asstFmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(1)} GB`;
}

let _asstArtifactRows = [];
let _asstArtifactSel = new Set();
let _asstArtifactSource = new Map();
let _asstArtifactSelectMode = false;

function _asstArtifactUpdateBulk() {
  const total = _asstArtifactRows.length;
  const n = _asstArtifactSel.size;
  const box = $("#asst-artifacts-bulk");
  if (box) box.hidden = !_asstArtifactSelectMode || !total;
  const toggle = $("#asst-artifacts-select-toggle");
  if (toggle) toggle.innerHTML = _asstArtifactSelectMode
    ? '<i class="fa-solid fa-xmark"></i> Cancel'
    : '<i class="fa-solid fa-square-check"></i> Select';
  const all = $("#asst-artifacts-select-all");
  if (all) all.disabled = !total;
  const count = $("#asst-artifacts-selcount");
  if (count) count.textContent = `${n} selected`;
  const dl = $("#asst-artifacts-download");
  const del = $("#asst-artifacts-delete");
  const showCount = n > 1 || (n > 0 && n === total);
  const suffix = showCount ? ` (${n})` : "";
  if (dl) {
    dl.disabled = !n;
    dl.innerHTML = '<i class="fa-solid fa-download"></i> Download' + suffix;
  }
  if (del) {
    del.disabled = !n;
    del.innerHTML = '<i class="fa-solid fa-trash"></i> Delete' + suffix;
  }
}

function _asstArtifactSelectedRows() {
  return _asstArtifactRows.filter(a => _asstArtifactSel.has(a.key || a.path));
}

function _asstArtifactPaintRow(row, on) {
  if (!row) return;
  row.classList.toggle("selected", !!on);
  row.setAttribute("aria-checked", on ? "true" : "false");
}

function _asstArtifactToggle(key) {
  if (_asstArtifactSel.has(key)) _asstArtifactSel.delete(key);
  else _asstArtifactSel.add(key);
  const on = _asstArtifactSel.has(key);
  document.querySelectorAll("[data-artifact-row]").forEach(r => {
    if (r.dataset.artifactRow === key) _asstArtifactPaintRow(r, on);
  });
  _asstArtifactUpdateBulk();
}

function _asstArtifactSelectedPaths() {
  return _asstArtifactSelectedRows();
}

function _asstArtifactSaveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name || "artifact";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function _asstLoadArtifacts() {
  const host = $("#asst-artifacts-list");
  if (!host) return;
  host.innerHTML = '<span class="hint">Loading…</span>';
  try {
    const cfg = _asst.cfg || {};
    const sources = [
      ["terminal", "/api/addons/terminal/artifacts"],
    ];
    if (cfg.farm_native_admin) sources.push(["native", "/api/assistant/native/artifacts"]);
    if (cfg.desktop_agent_connected) sources.push(["desktop", "/api/assistant/desktop/artifacts"]);
    const lists = await Promise.all(sources.map(([src, url]) =>
      api("GET", url).then(r => (r.artifacts || []).map(a =>
        Object.assign({}, a, { source: src, key: src + ":" + a.path }))).catch(() => [])));
    _asstArtifactRows = lists.flat();
    _asstArtifactSource = new Map(_asstArtifactRows.map(a => [a.key || a.path, a.source || "terminal"]));
    const live = new Set(_asstArtifactRows.map(a => a.key || a.path));
    [..._asstArtifactSel].forEach(p => { if (!live.has(p)) _asstArtifactSel.delete(p); });
    _asstRenderArtifacts();
  } catch (e) {
    host.innerHTML = `<span class="status-bad">${escHtml(e.message || e)}</span>`;
  }
}

let _asstArtifactListSig = "";

function _asstRenderArtifacts() {
  const host = $("#asst-artifacts-list");
  if (!host) return;
  const q = String(_asstListQuery.artifacts || "").toLowerCase();
  const allRows = (_asstArtifactRows || []).filter(a =>
    _asstMatches([a.path, a.source].join(" "), q));
  const pager = $("#asst-artifacts-pager");
  if (!allRows.length) {
    host.innerHTML = q
      ? '<span class="hint">No matching artifacts.</span>'
      : '<span class="hint">No artifacts yet. Ask the assistant to save a file under <code>artifacts/</code>.</span>';
    if (pager) pager.innerHTML = "";
    _asstArtifactListSig = "";
    _asstArtifactUpdateBulk();
    return;
  }
  const info = _asstPageInfo("artifacts", allRows.length);
  const rows = allRows.slice(info.start, info.end);
  const sig = JSON.stringify([q, info.page, info.size,
    [..._asstArtifactSel], rows.map(a =>
      [a.key || a.path, a.size, a.modified, a.source])]);
  if (sig === _asstArtifactListSig && host.children.length) return;
  _asstArtifactListSig = sig;
  host.innerHTML = rows.map(a => {
    const key = a.key || a.path;
    const sel = _asstArtifactSel.has(key);
    return `
      <div class="asst-artifact selectable${sel ? " selected" : ""}" data-artifact-row="${escHtml(key)}" role="checkbox" aria-checked="${sel ? "true" : "false"}" tabindex="0">
        <div class="asst-artifact-main">
          <div class="asst-artifact-name">${escHtml(a.path)}</div>
          <div class="asst-artifact-meta">${_asstFmtBytes(a.size)} · ${_asstChatAgo(a.modified)} · ${a.source === "desktop" ? "companion" : a.source === "native" ? "native" : "sandbox"}</div>
        </div>
        <div class="asst-artifact-actions">
          <button type="button" data-artifact-dl="${escHtml(key)}" title="Download"><i class="fa-solid fa-download"></i></button>
          <button type="button" class="del" data-artifact-del="${escHtml(key)}" title="Delete"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>`;
  }).join("");
  host.querySelectorAll("[data-artifact-row]").forEach(row => {
    row.addEventListener("click", (ev) => {
      if (ev.target.closest(".asst-artifact-actions")) return;
      const key = row.dataset.artifactRow;
      const item = _asstArtifactRows.find(a => (a.key || a.path) === key);
      if (!_asstArtifactSelectMode) {
        if (item) _asstDownloadArtifact(item);
        return;
      }
      _asstArtifactToggle(key);
    });
    row.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        _asstArtifactToggle(row.dataset.artifactRow);
      }
    });
  });
  host.querySelectorAll("[data-artifact-dl]").forEach(b => {
    b.addEventListener("click", () => {
      const item = _asstArtifactRows.find(a => (a.key || a.path) === b.dataset.artifactDl);
      if (item) _asstDownloadArtifact(item);
    });
  });
  host.querySelectorAll("[data-artifact-del]").forEach(b => {
    b.addEventListener("click", () => {
      const item = _asstArtifactRows.find(a => (a.key || a.path) === b.dataset.artifactDel);
      if (item) _asstDeleteArtifacts([item]);
    });
  });
  _asstArtifactUpdateBulk();
  if (pager) pager.innerHTML = _asstPagerHtml("artifacts", allRows.length);
  _asstWirePager("asst-artifacts-pager", "artifacts", allRows.length, _asstRenderArtifacts);
  _asstBindWheelPager("asst-artifacts-list", "artifacts", allRows.length, _asstRenderArtifacts);
  _asstFitRendered("artifacts", host, allRows.length, _asstRenderArtifacts, 1);
}

async function _asstDownloadArtifact(item) {
  try {
    const path = item.path;
    const source = item.source || "terminal";
    if (source === "native") {
      const r = await fetch("/api/assistant/native/artifacts/download?path=" + encodeURIComponent(path),
        { headers: _addonsAuthHeaders(), credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      _asstArtifactSaveBlob(await r.blob(), String(path).split("/").pop() || "artifact");
      return;
    }
    if (source === "desktop") {
      const f = await api("GET", "/api/assistant/desktop/file?path=" +
        encodeURIComponent(path));
      let bytes;
      if (f.encoding === "base64") {
        const bin = atob(String(f.content || ""));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else {
        bytes = new TextEncoder().encode(String(f.content || ""));
      }
      _asstArtifactSaveBlob(new Blob([bytes]), String(path).split("/").pop() || "artifact");
      return;
    }
    const url = "/api/addons/terminal/artifacts/download?path=" + encodeURIComponent(path);
    const r = await fetch(url, { headers: _addonsAuthHeaders(), credentials: "include", cache: "no-store" });
    if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
    _asstArtifactSaveBlob(await r.blob(), String(path).split("/").pop() || "artifact");
  } catch (e) {
    toast("download failed: " + (e.message || e), "bad");
  }
}

async function _asstDownloadSelectedArtifacts() {
  const rows = _asstArtifactSelectedRows();
  if (!rows.length) return;
  if (rows.length === 1) return _asstDownloadArtifact(rows[0]);
  const native = rows.filter(a => a.source === "native").map(a => a.path);
  const desktop = rows.filter(a => a.source === "desktop").map(a => a.path);
  const terminal = rows.filter(a => !["desktop", "native"].includes(a.source)).map(a => a.path);
  try {
    if (native.length) {
      const r = await fetch("/api/assistant/native/artifacts/zip", {
        method: "POST",
        headers: _addonsAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "include", cache: "no-store",
        body: JSON.stringify({ paths: native }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      _asstArtifactSaveBlob(await r.blob(), "native-artifacts.zip");
    }
    if (desktop.length) {
      const r = await fetch("/api/assistant/desktop/artifacts/zip", {
        method: "POST",
        headers: _addonsAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "include", cache: "no-store",
        body: JSON.stringify({ paths: desktop }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      _asstArtifactSaveBlob(await r.blob(), "companion-artifacts.zip");
    }
    if (terminal.length) {
      const r = await fetch("/api/addons/terminal/artifacts/zip", {
        method: "POST",
        headers: _addonsAuthHeaders({ "Content-Type": "application/json" }),
        credentials: "include", cache: "no-store",
        body: JSON.stringify({ paths: terminal }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      _asstArtifactSaveBlob(await r.blob(), "artifacts.zip");
    }
  } catch (e) {
    toast("download failed: " + (e.message || e), "bad");
  }
}

async function _asstDeleteArtifacts(items) {
  if (!items.length) return;
  let ok = 0, fail = 0;
  const native = items.filter(a => a.source === "native").map(a => a.path);
  const desktop = items.filter(a => a.source === "desktop").map(a => a.path);
  const terminal = items.filter(a => !["desktop", "native"].includes(a.source)).map(a => a.path);
  for (const p of native) {
    try {
      const r = await fetch("/api/assistant/native/artifacts?path=" + encodeURIComponent(p),
        { method: "DELETE", headers: _addonsAuthHeaders(), credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      ok++;
      _asstArtifactSel.delete(p);
    } catch (_) { fail++; }
  }
  if (desktop.length) {
    try {
      const r = await api("POST", "/api/assistant/desktop/artifacts/delete",
        { paths: desktop });
      ok += (r.deleted || []).length;
      fail += (r.errors || []).length;
      desktop.forEach(p => _asstArtifactSel.delete(p));
    } catch (_) {
      fail += desktop.length;
    }
  }
  for (const p of terminal) {
    try {
      const url = "/api/addons/terminal/artifacts?path=" + encodeURIComponent(p);
      const r = await fetch(url, { method: "DELETE", headers: _addonsAuthHeaders(), credentials: "include", cache: "no-store" });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300) || r.statusText);
      ok++;
      _asstArtifactSel.delete(p);
    } catch (_) {
      fail++;
    }
  }
  _asstArtifactSel.clear();
  toast(`deleted ${ok} artifact${ok === 1 ? "" : "s"}${fail ? ` (${fail} failed)` : ""}`, fail ? "bad" : "ok");
  _asstLoadArtifacts();
}


let _asstNotifications = [];

function _asstNotifBadge() {
  const b = $("#asst-notif-badge");
  if (!b) return;
  b.hidden = !_asstNotifications.length;
  b.textContent = String(_asstNotifications.length);
}

let _asstNotifPollTimer = null;
function _asstNotifPollStart() {
  if (_asstNotifPollTimer) return;
  _asstNotifPollTimer = setInterval(async () => {
    if (document.visibilityState === "hidden") return;
    try {
      const r = await api("GET", "/api/assistant/notifications/count");
      const c = Number(r.count || 0);
      if (c !== _asstNotifications.length) await _asstLoadNotifications();
    } catch (_) {}
  }, 3000);
}

async function _asstLoadNotifications() {
  try {
    const r = await api("GET", "/api/assistant/notifications");
    _asstNotifications = r.notifications || [];
    _asstNotifBadge();
    if ($("#asst-notif-modal")) _asstRenderNotifications();
  } catch (_) {}
}

function _asstCloseNotifications() {
  $("#asst-notif-modal")?.remove();
}

function _asstCloseRunResult() {
  $("#asst-run-result-modal")?.remove();
}
function _asstOpenRunResult(n) {
  _asstCloseRunResult();
  const back = document.createElement("div");
  back.id = "asst-run-result-modal";
  back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-run-close></div>
    <div class="modal-dialog" role="dialog" aria-modal="true" style="max-width:820px; width:min(96vw,820px)">
      <div class="modal-header"><h3><i class="fa-solid fa-bell"></i> ${escHtml(n?.name || "Automation result")}</h3>
        <button type="button" class="small" data-run-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="modal-body" style="max-height:70vh; overflow:auto">
        <div class="hint">${escHtml(n?.status || "")}${n?.outcome ? " · " + escHtml(n.outcome) : ""} · ${_asstChatAgo((n?.ts || 0) / 1000)}</div>
        <div class="md-block" style="margin-top:8px">${renderMarkdown(String(n?.summary || n?.status || ""))}</div>
      </div>
    </div>`;
  _asstMountModal(back);
  back.querySelectorAll("[data-run-close]").forEach(el => el.onclick = _asstCloseRunResult);
}

function _asstRenderNotifications() {
  const m = $("#asst-notif-modal");
  if (!m) return;
  const host = m.querySelector(".asst-notif-list");
  if (!host) return;
  const q = String(_asstListQuery.notifications || "").toLowerCase();
  const allRows = (_asstNotifications || []).filter(n =>
    _asstMatches([n.name, n.summary, n.status, n.outcome].join(" "), q));
  const pager = m.querySelector("#asst-notif-pager");
  if (!allRows.length) {
    host.innerHTML = q
      ? '<div class="hint">No matching notifications.</div>'
      : '<div class="hint">No notifications.</div>';
    if (pager) pager.innerHTML = "";
    return;
  }
  const info = _asstPageInfo("notifications", allRows.length);
  const rows = allRows.slice(info.start, info.end);
  host.innerHTML = rows.map(n => `
    <div class="notif-card" data-notif="${escHtml(n.id)}">
      <div class="notif-main">
        <button type="button" class="notif-name notif-run-title" data-notif-run="${escHtml(n.id)}" title="Open the full result">${escHtml(n.name || "Automation")}</button>
        <div class="notif-sum">${escHtml(n.summary || n.status || "")}</div>
        <div class="notif-meta">${escHtml(n.status || "")}${n.outcome ? " · " + escHtml(n.outcome) : ""} · ${_asstChatAgo((n.ts || 0) / 1000)}</div>
      </div>
      <div class="notif-actions">
        <button type="button" class="small" data-notif-open="${escHtml(n.id)}">View</button>
        <button type="button" class="small" data-notif-dismiss="${escHtml(n.id)}">Dismiss</button>
      </div>
    </div>`).join("");
  host.querySelectorAll("[data-notif-run]").forEach(b => b.onclick = () => {
    const n = _asstNotifications.find(x => x.id === b.dataset.notifRun);
    _asstOpenRunResult(n);
  });
  host.querySelectorAll("[data-notif-open]").forEach(b => b.onclick = () => {
    const n = _asstNotifications.find(x => x.id === b.dataset.notifOpen);
    _asstOpenRunResult(n);
  });
  host.querySelectorAll("[data-notif-dismiss]").forEach(b => b.onclick = async () => {
    try {
      await api("DELETE", "/api/assistant/notifications/" +
        encodeURIComponent(b.dataset.notifDismiss));
      _asstNotifications = _asstNotifications.filter(x => x.id !== b.dataset.notifDismiss);
      _asstNotifBadge();
      _asstRenderNotifications();
    } catch (e) { toast(e.message || e, "bad"); }
  });
  if (pager) pager.innerHTML = _asstPagerHtml("notifications", allRows.length);
  _asstWirePager("#asst-notif-pager", "notifications", allRows.length,
                 _asstRenderNotifications);
  _asstBindWheelPager("#asst-notif-modal .asst-notif-list", "notifications",
                     allRows.length, _asstRenderNotifications);
  _asstFitRendered("notifications", host, allRows.length,
                   _asstRenderNotifications, 1);
}

async function _asstOpenNotifications() {
  _asstCloseNotifications();
  const back = document.createElement("div");
  back.id = "asst-notif-modal";
  back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-notif-close></div>
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="Notifications" style="max-width:760px">
      <div class="modal-header"><h3><i class="fa-solid fa-bell"></i> Notifications</h3>
        <div style="display:flex;gap:6px"><button type="button" class="small" id="asst-notif-clear">Clear all</button>
        <button type="button" class="small" data-notif-close><i class="fa-solid fa-xmark"></i></button></div></div>
      <div class="modal-body">
        <input type="search" id="asst-notif-search" placeholder="Search notifications…" autocomplete="off" class="asst-chat-search">
        <div class="asst-notif-list notif-list"></div>
        <div id="asst-notif-pager" class="asst-pager"></div>
      </div>
    </div>`;
  _asstMountModal(back);
  back.querySelectorAll("[data-notif-close]").forEach(el =>
    el.onclick = _asstCloseNotifications);
  back.querySelector("#asst-notif-clear").onclick = async () => {
    try {
      await api("DELETE", "/api/assistant/notifications");
      _asstNotifications = [];
      _asstNotifBadge();
      _asstRenderNotifications();
    } catch (e) { toast(e.message || e, "bad"); }
  };
  const nsearch = back.querySelector("#asst-notif-search");
  if (nsearch) {
    nsearch.value = _asstListQuery.notifications || "";
    nsearch.oninput = () => {
      _asstListQuery.notifications = nsearch.value.trim();
      _asstListState.notifications.page = 1;
      _asstListState.notifications.manual = false;
      _asstRenderNotifications();
    };
  }
  _asstRenderNotifications();
}

let _asstAutoJobs = [];
let _asstAutoSig = "";
let _asstAutoEditId = "";

function _asstAutoFmt(ts) {
  const n = Number(ts || 0);
  if (!n) return "never";
  try { return new Date(n * 1000).toLocaleString(); } catch (_) { return "never"; }
}

function _asstAutoSyncFields() {
  const trigger = $("#asst-auto-trigger")?.value || "cron";
  const cronWrap = $("#asst-auto-cron-wrap");
  const onceWrap = $("#asst-auto-once-wrap");
  const eventWrap = $("#asst-auto-event-wrap");
  if (cronWrap) cronWrap.style.display = trigger === "cron" ? "" : "none";
  if (onceWrap) onceWrap.style.display = trigger === "once" ? "" : "none";
  if (eventWrap) eventWrap.style.display = trigger === "event" ? "" : "none";
  const target = $("#asst-auto-target")?.value || "sandbox";
  const agent = target === "agent";
  const companion = target === "companion";
  const commandWrap = $("#asst-auto-command-wrap");
  const promptWrap = $("#asst-auto-prompt-wrap");
  const modelWrap = $("#asst-auto-model-wrap");
  const harnessWrap = $("#asst-auto-harness-wrap");
  const timeoutWrap = $("#asst-auto-timeout-wrap");
  if (timeoutWrap) timeoutWrap.style.display = agent ? "none" : "";
  if (commandWrap) commandWrap.style.display = agent ? "none" : "";
  if (promptWrap) promptWrap.style.display = agent ? "" : "none";
  if (modelWrap) modelWrap.style.display = agent ? "" : "none";
  if (harnessWrap) harnessWrap.style.display = companion ? "" : "none";
  if (companion) {
    const sel = $("#asst-auto-harness");
    if (sel) {
      const cur = sel.value;
      const list = (_asst.cfg || {}).desktop_agent_harnesses || [];
      sel.innerHTML = '<option value="">Use currently selected companion</option>' +
        list.map(h => `<option value="${escHtml(h.id)}">${escHtml(h.name || h.id)}${h.connected ? "" : " · offline"}</option>`).join("");
      if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
    }
  }
}

function _asstAutoOpen(job) {
  _asstAutoEditId = job?.id || "";
  $("#asst-auto-title").innerHTML = `<i class="fa-solid fa-clock-rotate-left"></i> ` +
    (job ? "Edit automation" : "New automation");
  $("#asst-auto-name").value = job?.name || "";
  $("#asst-auto-cron").value = job?.cron || "0 3 * * *";
  $("#asst-auto-trigger").value = job?.trigger_type || "cron";
  $("#asst-auto-event").value = job?.trigger_event || "chat_created";
  $("#asst-auto-once").value = job?.trigger_type === "once" ? (job.cron || "").slice(0, 16) : "";
  $("#asst-auto-kind").value = job?.kind || "task";
  $("#asst-auto-target").value = job?.target || "sandbox";
  $("#asst-auto-command").value = job?.command || "";
  $("#asst-auto-prompt").value = job?.prompt || "";
  if ($("#asst-auto-deliver")) $("#asst-auto-deliver").value = job?.deliver || "inbox";
  if ($("#asst-auto-chatid")) $("#asst-auto-chatid").value = job?.chat_id || "";
  {
    const list = (Array.isArray((_asst.cfg || {}).chat) && _asst.cfg.chat.length)
      ? _asst.cfg.chat.slice() : [];
    if (!list.length) {
      const src = $("#asst-chat");
      if (src) src.querySelectorAll("option").forEach(o => { if (o.value) list.push(o.value); });
    }
    const cur = job?.model || ($("#asst-chat")?.value || "");
    if (cur && !list.includes(cur)) list.unshift(cur);
    _asstFillModelSelect("#asst-auto-model", list, false);
    const sel = $("#asst-auto-model");
    if (sel) sel.value = cur || (list[0] || "");
  }
  $("#asst-auto-workspace").value = job?.workspace || "";
  $("#asst-auto-harness").value = job?.harness_id || "";
  $("#asst-auto-timeout").value = job?.timeout || 60;
  $("#asst-auto-offline").value = job?.offline_policy || "skip";
  $("#asst-auto-tokens").value = job?.max_tokens || 0;
  $("#asst-auto-enabled").checked = job ? job.enabled !== false : true;
  $("#asst-auto-msg").textContent = "";
  _asstAutoSyncFields();
  const autoModal = $("#asst-auto-modal");
  if (autoModal) _asstMountModal(autoModal);
  autoModal?.classList.remove("hidden");
  $("#asst-auto-modal")?.setAttribute("aria-hidden", "false");
  setTimeout(() => $("#asst-auto-name")?.focus(), 0);
}

function _asstAutoClose() {
  $("#asst-auto-modal")?.classList.add("hidden");
  $("#asst-auto-modal")?.setAttribute("aria-hidden", "true");
}

function _asstAutoTraceHtml(trace) {
  return (trace || []).map(ev => {
    if (!ev) return "";
    if (ev.kind === "reasoning") {
      return `<details class="chat-reasoning"><summary>Thinking…</summary><div class="chat-reasoning-body">${assistantMd(String(ev.text || ""))}</div></details>`;
    }
    if (ev.kind === "tool") {
      return _asstToolTraceHtml([{ name: ev.name, args: ev.args, output: ev.output || "" }]);
    }
    return `<div class="md-block">${assistantMd(String(ev.text || ""))}</div>`;
  }).join("") || '<div class="hint">Waiting for the agent…</div>';
}

let _asstAutoLiveTimer = null;
async function _asstAutoLive(jobId) {
  if (!jobId) return;
  showAddonsTextModal("Automation live", "Starting…",
                      "Live output — updates while the run is active.");
  const m = $("#addons-text-modal");
  const t = $("#addons-text-title");
  const o = $("#addons-text-out");
  if (!m || !o) return;
  if (t) t.innerHTML = '<i class="fa-solid fa-tower-broadcast"></i> Automation live';
  m.dataset.autoLive = jobId;
  if (_asstAutoLiveTimer) clearInterval(_asstAutoLiveTimer);
  let seenRunning = false, ticks = 0;
  const tick = async () => {
    if (m.classList.contains("hidden") || m.dataset.autoLive !== jobId) {
      clearInterval(_asstAutoLiveTimer); _asstAutoLiveTimer = null; return;
    }
    ticks += 1;
    try {
      const r = await api("GET", `/api/assistant/automations/${encodeURIComponent(jobId)}/live`);
      if (r.running) seenRunning = true;
      const out = String(r.output || "");
      const tr = Array.isArray(r.trace) ? r.trace : [];
      if (tr.length) {
        o.style.whiteSpace = "normal";
        o.innerHTML = _asstAutoTraceHtml(tr);
      } else {
        o.style.whiteSpace = "pre-wrap";
        o.textContent = out.trim() ? out : (r.running ? "Running… (no output yet)" : "No output.");
      }
      o.scrollTop = o.scrollHeight;
      if (!r.running && (seenRunning || ticks > 8)) {
        if (t) t.innerHTML = '<i class="fa-solid fa-circle-check"></i> Automation finished';
        _setAddonsTextHint("");
        clearInterval(_asstAutoLiveTimer); _asstAutoLiveTimer = null;
      }
    } catch (e) {
      o.textContent = "Live view failed: " + (e.message || e);
      clearInterval(_asstAutoLiveTimer); _asstAutoLiveTimer = null;
    }
  };
  tick();
  _asstAutoLiveTimer = setInterval(tick, 1000);
}

let _asstAutoPollTimer = null;
function _asstAutoPollStart() {
  if (_asstAutoPollTimer) return;
  _asstAutoPollTimer = setInterval(() => {
    const pane = $("#asst-side-automations");
    if (!pane || pane.hidden || document.visibilityState === "hidden") return;
    _asstLoadAutomations(true);
  }, 4000);
}
function _asstAutoPollStop() {
  if (_asstAutoPollTimer) { clearInterval(_asstAutoPollTimer); _asstAutoPollTimer = null; }
}

function _asstCloseAutoHistory() {
  $("#asst-auto-history-modal")?.remove();
}
async function _asstOpenAutomationHistory(jobId, jobName) {
  let runs = [];
  try {
    const r = await api("GET", `/api/assistant/automations/${encodeURIComponent(jobId)}/runs`);
    runs = r.runs || [];
  } catch (e) { toast(e.message || e, "bad"); return; }
  _asstCloseAutoHistory();
  const total = runs.length;
  const rows = runs.map((x, i) => {
    const n = total - i;   // newest run = highest number
    const when = new Date((x.started || 0) * 1000).toLocaleString();
    const status = [x.status, x.outcome].filter(Boolean).join(" · ");
    const preview = String(x.output || x.error || "").replace(/\s+/g, " ").trim().slice(0, 140);
    return `<div class="notif-card" data-history-run="${i}" style="cursor:pointer">
      <div class="notif-main">
        <div class="notif-name">Run ${n} · ${escHtml(when)}</div>
        <div class="notif-sum">${escHtml(status)}${preview ? " — " + escHtml(preview) : ""}</div>
      </div>
    </div>`;
  }).join("") || '<div class="hint">No runs yet.</div>';
  const back = document.createElement("div");
  back.id = "asst-auto-history-modal";
  back.className = "modal";
  back.innerHTML = `
    <div class="modal-backdrop" data-history-close></div>
    <div class="modal-dialog" role="dialog" aria-modal="true" style="max-width:820px; width:min(96vw,820px)">
      <div class="modal-header"><h3><i class="fa-solid fa-list"></i> ${escHtml(jobName || "Automation")} · History</h3>
        <button type="button" class="small" data-history-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="modal-body" style="max-height:70vh; overflow:auto"><div class="notif-list">${rows}</div></div>
    </div>`;
  _asstMountModal(back);
  back.querySelectorAll("[data-history-close]").forEach(el => el.onclick = _asstCloseAutoHistory);
  back.querySelectorAll("[data-history-run]").forEach(el => el.onclick = () => {
    const i = Number(el.dataset.historyRun);
    const x = runs[i] || {};
    _asstOpenRunResult({
      name: `${jobName || "Automation"} · Run ${total - i}`,
      summary: x.output || x.error || "(no output)",
      status: x.status, outcome: x.outcome, ts: x.started,
    });
  });
}

function _asstRenderAutomations() {
  const host = $("#asst-auto-list");
  if (!host) return;
  const q = String(_asstListQuery.automations || "").toLowerCase();
  const allRows = (_asstAutoJobs || []).filter(j =>
    _asstMatches([j.name, j.kind, j.target, j.harness_id, j.command,
      j.prompt, j.last_status, j.cron].join(" "), q));
  const pager = $("#asst-auto-pager");
  if (!allRows.length) {
    host.innerHTML = q
      ? '<span class="hint">No matching automations.</span>'
      : '<span class="hint">No automations yet. Create one to run a task or heartbeat on a schedule.</span>';
    if (pager) pager.innerHTML = "";
    host.dataset.autoRendered = "1";
    _asstAutoSig = "";
    return;
  }
  const info = _asstPageInfo("automations", allRows.length);
  const rows = allRows.slice(info.start, info.end);
  const sig = JSON.stringify([_asstListQuery.automations,
    _asstListState.automations.page, rows.map(j =>
    [j.id, !!j.running, !!j.enabled, j.last_status, j.last_run, j.next_run])]);
  if (sig === _asstAutoSig && host.dataset.autoRendered === "1") return;
  _asstAutoSig = sig;
  host.innerHTML = rows.map(j => `
    <div class="server-chip${j.running ? " auto-running" : ""}" data-auto-card="${escHtml(j.id)}" style="display:block;margin-bottom:6px;padding:8px 10px">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <b>${escHtml(j.name || "Automation")}</b>
        <span class="serving-ind">${escHtml(j.target || "sandbox")}${j.harness_id ? " · " + escHtml(j.harness_id) : ""}</span>
        ${j.running ? '<span class="serving-ind auto-live-ind" title="Running now — click the card to watch live"><i class="fa-solid fa-circle-notch fa-spin"></i> running</span>' : ""}
        <span class="hint">${escHtml(j.kind || "task")} · ${j.enabled ? "enabled" : "paused"}</span>
        <span style="flex:1"></span>
        <button class="small" data-auto-run="${escHtml(j.id)}"><i class="fa-solid fa-play"></i> Run</button>
        <button class="small" data-auto-history="${escHtml(j.id)}"><i class="fa-solid fa-list"></i> History</button>
        <button class="small" data-auto-toggle="${escHtml(j.id)}">${j.enabled ? "Pause" : "Resume"}</button>
        <button class="small" data-auto-edit="${escHtml(j.id)}"><i class="fa-solid fa-pen"></i></button>
        <button class="small danger" data-auto-del="${escHtml(j.id)}"><i class="fa-solid fa-trash"></i></button>
      </div>
      <div class="hint">${j.trigger_type === "event" ? "event: " + escHtml(j.trigger_event || "") : (j.trigger_type === "once" ? "once: " + escHtml(j.cron || "") : escHtml(j.cron || ""))} · next ${escHtml(_asstAutoFmt(j.next_run))} · last ${escHtml(_asstAutoFmt(j.last_run))}${j.last_status ? " · " + escHtml(j.last_status) : ""}</div>
      ${j.command ? `<div class="hint"><code>${escHtml(j.command.slice(0, 240))}</code></div>` : ""}
      ${j.prompt ? `<div class="hint">${escHtml(j.prompt.slice(0, 240))}</div>` : ""}
      ${j.last_output ? `<details class="hint" style="margin-top:4px"><summary>Last output</summary><pre style="max-height:180px;overflow:auto;white-space:pre-wrap">${escHtml(String(j.last_output).slice(0, 4000))}</pre></details>` : ""}
    </div>`).join("");
  host.dataset.autoRendered = "1";
  host.querySelectorAll("[data-auto-edit]").forEach(b => b.onclick = () =>
    _asstAutoOpen(_asstAutoJobs.find(j => j.id === b.dataset.autoEdit)));
  host.querySelectorAll("[data-auto-del]").forEach(b => b.onclick = async () => {
    if (!await uiConfirm("Delete this automation?")) return;
    try { await api("DELETE", "/api/assistant/automations/" + encodeURIComponent(b.dataset.autoDel)); _asstLoadAutomations(); }
    catch (e) { toast(e.message || e, "bad"); }
  });
  host.querySelectorAll("[data-auto-toggle]").forEach(b => b.onclick = async () => {
    try { await api("POST", "/api/assistant/automations/" + encodeURIComponent(b.dataset.autoToggle) + "/toggle", {}); _asstLoadAutomations(); }
    catch (e) { toast(e.message || e, "bad"); }
  });
  host.querySelectorAll("[data-auto-history]").forEach(b => b.onclick = () => {
    const j = _asstAutoJobs.find(x => x.id === b.dataset.autoHistory);
    _asstOpenAutomationHistory(b.dataset.autoHistory, j?.name || "Automation");
  });
  host.querySelectorAll("[data-auto-card]").forEach(card => {
    card.onclick = (e) => {
      if (e.target.closest("button, a, summary, input, select")) return;
      const j = _asstAutoJobs.find(x => x.id === card.dataset.autoCard);
      if (j && j.running) _asstAutoLive(j.id);
    };
  });
  host.querySelectorAll("[data-auto-run]").forEach(b => b.onclick = async () => {
    toast("Automation started — it runs in the background", "info");
    try { await api("POST", "/api/assistant/automations/" + encodeURIComponent(b.dataset.autoRun) + "/run", {}); _asstLoadAutomations(true); }
    catch (e) { toast(e.message || e, "bad"); }
  });
  if (pager) pager.innerHTML = _asstPagerHtml("automations", allRows.length);
  _asstWirePager("asst-auto-pager", "automations", allRows.length, _asstRenderAutomations);
  _asstBindWheelPager("asst-auto-list", "automations", allRows.length, _asstRenderAutomations);
  _asstFitRendered("automations", host, allRows.length, _asstRenderAutomations, 1);
}

async function _asstLoadAutomations(silent) {
  const host = $("#asst-auto-list");
  if (host && !silent) {
    host.textContent = "Loading…";
    host.dataset.autoRendered = "";
  }
  try {
    const r = await api("GET", "/api/assistant/automations");
    _asstAutoJobs = r.jobs || [];
    _asstRenderAutomations();
  } catch (e) {
    if (host && !silent) host.innerHTML = `<span class="status-bad">${escHtml(e.message || e)}</span>`;
  }
}

async function _asstSaveAutomation() {
  const msg = $("#asst-auto-msg");
  const target = $("#asst-auto-target")?.value || "sandbox";
  const body = {
    name: $("#asst-auto-name")?.value || "",
    cron: (($("#asst-auto-trigger")?.value === "once")
      ? ($("#asst-auto-once")?.value || "")
      : ($("#asst-auto-cron")?.value || "")),
    trigger_type: $("#asst-auto-trigger")?.value || "cron",
    trigger_event: $("#asst-auto-event")?.value || "",
    kind: $("#asst-auto-kind")?.value || "task",
    target,
    command: $("#asst-auto-command")?.value || "",
    prompt: $("#asst-auto-prompt")?.value || "",
    deliver: $("#asst-auto-deliver")?.value || "inbox",
    chat_id: $("#asst-auto-chatid")?.value || "",
    model: $("#asst-auto-model")?.value || "",
    harness_id: $("#asst-auto-harness")?.value || "",
    workspace: $("#asst-auto-workspace")?.value || "",
    offline_policy: $("#asst-auto-offline")?.value || "skip",
    max_tokens: Number($("#asst-auto-tokens")?.value || 0) || 0,
    timeout: Number($("#asst-auto-timeout")?.value || 60) || 60,
    enabled: !!$("#asst-auto-enabled")?.checked,
  };
  try {
    if (_asstAutoEditId) {
      await api("PATCH", "/api/assistant/automations/" + encodeURIComponent(_asstAutoEditId), body);
    } else {
      await api("POST", "/api/assistant/automations", body);
    }
    _asstAutoClose();
    toast("Automation saved", "ok");
    _asstLoadAutomations();
  } catch (e) {
    if (msg) msg.textContent = e.message || String(e);
  }
}

/* ---------------- Master todo list (update_todos tool) ---------------- */
let _asstTodos = [];

function _asstTodoKey(t) {
  return String((t && t.content) || "").toLowerCase().replace(/\s+/g, " ").trim();
}
// Merge a todo update into the existing list so steps persist for the chat's
// lifetime. Completed/cancelled items are kept and an empty update never wipes
// the checklist; only deleting the chat clears it.
function _asstMergeTodos(prev, next) {
  const prevArr = Array.isArray(prev) ? prev : [];
  const nextArr = Array.isArray(next) ? next : [];
  if (!nextArr.length) return prevArr;
  const byKey = new Map();
  nextArr.forEach(t => { const k = _asstTodoKey(t); if (k) byKey.set(k, t); });
  const out = [], seen = new Set();
  prevArr.forEach(t => {
    const k = _asstTodoKey(t);
    if (!k) return;
    if (byKey.has(k)) { out.push(byKey.get(k)); } else { out.push(t); }
    seen.add(k);
  });
  nextArr.forEach(t => {
    const k = _asstTodoKey(t);
    if (k && !seen.has(k)) { out.push(t); seen.add(k); }
  });
  return out.slice(-50);
}

function _asstRenderTodos() {
  const box = $("#asst-todos");
  const list = $("#asst-todos-list");
  const count = $("#asst-todos-count");
  const badge = $("#asst-tasks-badge");
  const label = $("#asst-tasks-chat");
  const tab = document.querySelector('[data-asst-side="tasks"]');
  const pane = $("#asst-side-tasks");
  if (!box || !list) return;
  // The Tasks tab is ALWAYS available; only its contents are chat-scoped.
  if (tab) tab.hidden = false;
  if (!_asst.chatId) {
    if (badge) { badge.hidden = true; badge.textContent = ""; }
    if (count) count.textContent = "";
    if (label) label.textContent = "Tasks";
    box.hidden = false;
    box.classList.remove("all-done");
    if (!(_asstTodos || []).length) {
      list.innerHTML = '<div class="asst-todos-empty hint"><i class="fa-regular fa-square-check"></i> Open or start a chat to see its tasks.</div>';
    }
    return;
  }
  const todos = _asstTodos || [];
  const title = String(_asst.activeChatMeta?.title || "").trim();
  if (label) label.textContent = title ? "Tasks · " + title : "Tasks for this chat";
  if (!todos.length) {
    box.hidden = false;
    box.classList.remove("all-done");
    list.innerHTML = `<div class="asst-todos-empty hint"><i class="fa-regular fa-square-check"></i> ` +
      (_asst.chatId
        ? "No tasks for this chat yet. They appear when the assistant uses update_todos."
        : "Open or start a chat to see its tasks.") + "</div>";
    if (count) count.textContent = "";
    if (badge) { badge.hidden = true; badge.textContent = ""; }
    return;
  }
  box.hidden = false;
  box.classList.remove("all-done");
  const done = todos.filter(t => t.status === "completed").length;
  const allDone = todos.every(t => t.status === "completed" || t.status === "cancelled");
  if (count) count.textContent = `${done}/${todos.length} done`;
  if (badge) {
    badge.hidden = false;
    badge.textContent = String(todos.length);
    badge.title = `${done}/${todos.length} done`;
  }
  list.innerHTML = todos.map(t => {
    const st = t.status || "pending";
    const icon = st === "completed" ? "fa-circle-check"
      : st === "in_progress" ? "fa-circle-half-stroke"
      : st === "cancelled" ? "fa-circle-xmark" : "fa-circle";
    return `<div class="asst-todo ${escHtml(st)}"><i class="fa-solid ${icon}"></i><span>${escHtml(t.content || "")}</span></div>`;
  }).join("");
  if (allDone) box.classList.add("all-done");
}

async function _asstLoadTodos() {
  const cid = _asst.chatId || "";
  let rows = null;
  try {
    const r = await api("GET", "/api/assistant/todos?chat_id=" +
      encodeURIComponent(cid));
    rows = r.todos || [];
  } catch (_) {
    rows = [];
  }
  // Chat switched while this fetch was in flight; never overwrite the new
  // chat's tasks with the previous chat's response.
  if (cid !== (_asst.chatId || "")) return;
  // Keep completed tasks visible until the chat is deleted.
  _asstTodos = _asstMergeTodos(_asstTodos, rows);
  _asstRenderTodos();
}

/* ---------------- Sub-agents panel ---------------- */
let _asstAgentRows = [];
let _asstChatAgentTimer = null;

function _asstChatAgentsRunning() {
  return (_asstAgentRows || []).some(a =>
    !_asstAgentTerminal(a.status) &&
    (!a.parent_chat || a.parent_chat === (_asst.chatId || "")));
}

function _asstWatchChatAgents() {
  if (_asstChatAgentTimer) return;
  const tick = async () => {
    try { await _asstLoadAgents(true); } catch (_) {}
    if (_asst.requestActive) return;
    if (_asstChatAgentsRunning()) {
      _asstSetStatus("sub-agents running…", "status-warn");
      return;
    }
    if (_asstChatAgentTimer) {
      clearInterval(_asstChatAgentTimer);
      _asstChatAgentTimer = null;
    }
    _asstSetStatus("ready", "status-ok");
  };
  _asstChatAgentTimer = setInterval(tick, 2000);
  tick();
}
let _asstAgentRoles = [];
let _asstAgentRolesLoaded = false;
let _asstAgentModels = {};
let _asstAgentCap = null;
let _asstAgentSel = null;
let _asstAgentStream = null;
let _asstAgentRefreshTimer = null;
let _asstAgentSelectMode = false;
let _asstAgentSelIds = new Set();
let _asstAgentVisibleIds = new Set();
const _asstAgentReported = new Set();

function _asstAgentTerminal(st) {
  return st === "done" || st === "error" || st === "cancelled";
}

function _asstAgentVisible(a) {
  if (!a) return false;
  // Chat surfaces show only agents owned by this chat. Board-card workers and
  // automation runs belong to their own panes, not the finished chat.
  if (!_asst.chatId) return false;
  return a.parent_chat === _asst.chatId;
}

function _asstAgentMeta(a) {
  let s = a.model || "";
  if (a.agent_profile) s += ` · ${a.agent_profile}`;
  if (a.board_card_id) s += ` · card ${String(a.board_card_id).slice(0, 8)}`;
  if (a.automation_id) s += " · automation";
  return s;
}

function _asstFmtTokens(n) {
  n = Number(n) || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k";
  return String(Math.round(n));
}

let _asstAgentsPollTimer = null;
let _asstAgentsLoadRetry = 0;
let _asstAgentsRetryTimer = null;

function _asstAgentsPollStart() {
  if (_asstAgentsPollTimer) return;
  _asstAgentsPollTimer = setInterval(() => {
    if (document.visibilityState === "hidden") return;
    const pane = $("#asst-side-agents");
    const wrap = $("#asst-wrap");
    if (!pane || pane.hidden) return;
    if (wrap && wrap.classList.contains("side-collapsed")) return;
    _asstLoadAgents(true);   // silent patch, no DOM rebuild
  }, 4000);
}

function _asstAgentsPollStop() {
  if (_asstAgentsPollTimer) clearInterval(_asstAgentsPollTimer);
  _asstAgentsPollTimer = null;
}

function _asstAgentCardFields(a) {
  const used = Number(a.context_used) || 0;
  const budget = Number(a.context_budget) || 0;
  const pct = budget ? Math.min(100, Math.max(0, Math.round(used / budget * 100))) : 0;
  const ctx = (budget || used)
    ? `${_asstFmtTokens(used)} / ${_asstFmtTokens(budget)} ctx` : "ctx —";
  const td = Number(a.todo_done) || 0;
  const tt = Number(a.todo_total) || 0;
  const tpct = tt ? Math.round(td / tt * 100) : 0;
  return { pct, ctx, td, tt, tpct };
}

function _asstShortText(s, n = 22) {
  const val = String(s || "").trim();
  return val.length > n ? val.slice(0, Math.max(1, n - 1)) + "…" : val;
}

function _asstAgentCardInner(a) {
  const f = _asstAgentCardFields(a);
  return `<div class="asst-agent-top">
      <div class="asst-agent-name" title="${escHtml(a.name || "agent")}">${escHtml(_asstShortText(a.name || "agent", 28))}</div>
      <span class="asst-agent-status ${escHtml(a.status || "queued")}">${escHtml(a.status || "queued")}</span>
    </div>
    <div class="asst-agent-meta">${escHtml(_asstAgentMeta(a))}</div>
    <div class="asst-agent-task">${escHtml(String(a.task || "").slice(0, 160))}</div>
    <div class="asst-agent-ctxbar"><span style="width:${f.pct}%"></span></div>
    <div class="asst-agent-ctxmeta">${escHtml(f.ctx)}</div>
    ${f.tt ? `<div class="asst-agent-todos"><span class="asst-agent-todotext">${f.td}/${f.tt} todos</span><span class="asst-agent-todobar"><span style="width:${f.tpct}%"></span></span></div>` : ""}
    ${a.result && _asstAgentTerminal(a.status) ? `<div class="asst-agent-result">${escHtml(String(a.result).slice(0, 220))}</div>` : ""}`;
}

async function _asstLoadAgents(silent) {
  const host = $("#asst-agents-list");
  if (!host) return;
  if (_asstAgentsRetryTimer) {
    clearTimeout(_asstAgentsRetryTimer);
    _asstAgentsRetryTimer = null;
  }
  const model = $("#asst-chat")?.value || "";
  try {
    const qs = [];
    if (model) qs.push("model=" + encodeURIComponent(model));
    if (_asst.chatId) qs.push("chat_id=" + encodeURIComponent(_asst.chatId));
    const r = await api("GET", "/api/assistant/agents" +
      (qs.length ? "?" + qs.join("&") : ""));
    _asstAgentRows = (r.agents || []).filter(_asstAgentVisible);
    _asstAgentCap = r.capacity || null;
    const capEl = $("#asst-agents-cap");
    if (capEl) {
      const cap = _asstAgentCap;
      const active = _asstAgentRows.filter(a => !_asstAgentTerminal(a.status)).length;
      capEl.textContent = cap
        ? `${active}/${cap.subagents} active · ${Math.max(0, cap.subagents - active)} idle`
        : "Sub-agents";
    }
    _asstAgentsLoadRetry = 0;
    if (silent) _asstPatchAgents();
    else _asstRenderAgents();
    _asstRenderAgentLive();
  } catch (e) {
    if (silent) return;
    _asstAgentsLoadRetry = Math.min(3, _asstAgentsLoadRetry + 1);
    if (_asstAgentsLoadRetry <= 3) {
      const delay = 500 * (2 ** (_asstAgentsLoadRetry - 1));
      host.innerHTML = `<span class="hint">Reconnecting to agents… (${_asstAgentsLoadRetry}/3)</span>`;
      _asstAgentsRetryTimer = setTimeout(() => {
        _asstAgentsRetryTimer = null;
        const pane = $("#asst-side-agents");
        if (pane && !pane.hidden) _asstLoadAgents(false);
      }, delay);
    } else {
      host.innerHTML = `<span class="status-bad">${escHtml(e.message || e)}</span>`;
    }
  }
}

// Silent live refresh: update text/widths/status in place; only rebuild the
// card list when the id set/order actually changes (new/removed agents).
function _asstPatchAgents() {
  if (_asstListQuery.agents || _asstListState.agents.page > 1) {
    _asstRenderAgents();
    return;
  }
  const host = $("#asst-agents-list");
  if (!host) return;
  const rows = _asstAgentRows;
  const els = [...host.querySelectorAll(".asst-agent[data-agent-id]")];
  const sameSet = els.length === rows.length &&
    els.every((el, i) => el.dataset.agentId === rows[i].id);
  if (!sameSet) { _asstRenderAgents(); return; }
  rows.forEach((a, i) => {
    const el = els[i];
    const f = _asstAgentCardFields(a);
    const name = el.querySelector(".asst-agent-name");
    if (name) name.textContent = a.name || "agent";
    const st = el.querySelector(".asst-agent-status");
    if (st) {
      st.textContent = a.status || "queued";
      st.className = "asst-agent-status " + (a.status || "queued");
    }
    const meta = el.querySelector(".asst-agent-meta");
    if (meta) meta.textContent = _asstAgentMeta(a);
    const task = el.querySelector(".asst-agent-task");
    if (task) task.textContent = String(a.task || "").slice(0, 160);
    const bar = el.querySelector(".asst-agent-ctxbar span");
    if (bar) bar.style.width = f.pct + "%";
    const ctx = el.querySelector(".asst-agent-ctxmeta");
    if (ctx) ctx.textContent = f.ctx;
    const todoText = el.querySelector(".asst-agent-todotext");
    if (f.tt && !todoText) {
      el.innerHTML = _asstAgentCardInner(a);
      return;
    }
    if (todoText) todoText.textContent = `${f.td}/${f.tt} todos`;
    const todoBar = el.querySelector(".asst-agent-todobar span");
    if (todoBar) todoBar.style.width = f.tpct + "%";
    const resEl = el.querySelector(".asst-agent-result");
    const wantRes = a.result && _asstAgentTerminal(a.status);
    if (wantRes && !resEl) { el.innerHTML = _asstAgentCardInner(a); return; }
    if (resEl) resEl.textContent = String(a.result || "").slice(0, 220);
  });
}

let _asstAgentLiveSig = "";

function _asstRenderAgentLive() {
  const host = $("#asst-agent-live");
  if (!host) return;
  // The live bar is for work in flight. Finished agents move to the Agents
  // panel and their report is posted in the chat; never leave done/error
  // cards pinned here.
  const rows = (_asstAgentRows || []).filter(a =>
    _asstAgentVisible(a) && !_asstAgentTerminal(a.status));
  host.hidden = !rows.length;
  if (!rows.length) {
    _asstAgentLiveSig = "";
    host.innerHTML = "";
    return;
  }
  const liveSig = JSON.stringify(rows.map(a => [a.id, a.status, a.name]));
  if (liveSig === _asstAgentLiveSig && host.children.length) return;
  _asstAgentLiveSig = liveSig;
  host.innerHTML = '<span class="asst-agent-live-label">Sub-agents</span>' +
    rows.map((a) => {
      const st = a.status || "queued";
      const running = !_asstAgentTerminal(st);
      const icon = running
        ? '<i class="fa-solid fa-circle-notch fa-spin"></i>'
        : st === "error" ? '<i class="fa-solid fa-circle-xmark"></i>'
        : '<i class="fa-solid fa-circle-check"></i>';
      return `<button type="button" class="asst-agent-live-card ${escHtml(st)}" data-live-agent="${escHtml(a.id)}" title="${escHtml(a.task || a.name || "")}">` +
        icon + `<span class="name" title="${escHtml(a.name || a.id)}">${escHtml(_asstShortText(a.name || a.id, 24))}</span>` +
        `<span class="status">${escHtml(st)}</span></button>`;
    }).join("");
  host.querySelectorAll("[data-live-agent]").forEach(b => {
    b.addEventListener("click", () => _asstOpenAgent(b.dataset.liveAgent));
  });
}

let _asstAgentListSig = "";

function _asstRenderAgents() {
  const host = $("#asst-agents-list");
  if (!host) return;
  _asstAgentRows = _asstAgentRows.filter(_asstAgentVisible);
  const q = String(_asstListQuery.agents || "").toLowerCase();
  const allRows = _asstAgentRows.filter(a =>
    _asstMatches([a.name, a.task, a.status, a.model, a.result].join(" "), q));
  const pager = $("#asst-agents-pager");
  if (!allRows.length) {
    host.innerHTML = q
      ? '<span class="hint">No matching sub-agents.</span>'
      : '<span class="hint">No sub-agents yet. Ask for parallel work and the model can spawn them.</span>';
    if (pager) pager.innerHTML = "";
    _asstAgentListSig = "";
    _asstAgentVisibleIds = new Set();
    _asstAgentSelIds.clear();
    // Reset the bulk controls even when the list is now empty (mass delete).
    _asstAgentBulkRender();
    return;
  }
  const info = _asstPageInfo("agents", allRows.length);
  const rows = allRows.slice(info.start, info.end);
  const sig = JSON.stringify([q, info.page, info.size, _asstAgentSelectMode,
    [..._asstAgentSelIds], rows.map(a =>
      [a.id, a.name, a.status, a.task, a.model, a.todo_done,
       a.todo_total, a.result, a.board_card_id])]);
  if (sig === _asstAgentListSig && host.children.length) {
    _asstRenderAgentLive();
    return;
  }
  _asstAgentListSig = sig;
  const allIds = new Set(allRows.map(a => a.id));
  _asstAgentVisibleIds = new Set(rows.map(a => a.id));
  _asstAgentSelIds = new Set([..._asstAgentSelIds].filter(id => allIds.has(id)));
  host.innerHTML = rows.map(a => {
    const sel = _asstAgentSelectMode && _asstAgentSelIds.has(a.id) ? " selected" : "";
    return `<div class="asst-agent${sel}" data-agent-id="${escHtml(a.id)}">${_asstAgentCardInner(a)}</div>`;
  }).join("");
  host.querySelectorAll("[data-agent-id]").forEach(el => {
    el.addEventListener("click", () => {
      if (_asstAgentSelectMode) {
        const id = el.dataset.agentId;
        if (_asstAgentSelIds.has(id)) _asstAgentSelIds.delete(id);
        else _asstAgentSelIds.add(id);
        el.classList.toggle("selected", _asstAgentSelIds.has(id));
        _asstAgentBulkRender();
        return;
      }
      _asstOpenAgent(el.dataset.agentId);
    });
  });
  _asstAgentBulkRender();
  _asstRenderAgentLive();
  if (pager) pager.innerHTML = _asstPagerHtml("agents", allRows.length);
  _asstWirePager("asst-agents-pager", "agents", allRows.length, _asstRenderAgents);
  _asstBindWheelPager("asst-agents-list", "agents", allRows.length, _asstRenderAgents);
  const _agentCols = Math.max(1, Math.floor((host.clientWidth || 300) / 218));
  _asstFitRendered("agents", host, allRows.length, _asstRenderAgents, _agentCols);
}

// Patch one card in place (SSE-live). Returns false when the card is new and
// the list must be rendered once.
function _asstPatchAgentCard(a) {
  const host = $("#asst-agents-list");
  if (!host) return false;
  let el = null;
  host.querySelectorAll(".asst-agent[data-agent-id]").forEach(x => {
    if (x.dataset.agentId === a.id) el = x;
  });
  if (!el) return false;
  const f = _asstAgentCardFields(a);
  const name = el.querySelector(".asst-agent-name");
  if (name) name.textContent = a.name || "agent";
  const st = el.querySelector(".asst-agent-status");
  if (st) {
    st.textContent = a.status || "queued";
    st.className = "asst-agent-status " + (a.status || "queued");
  }
  const meta = el.querySelector(".asst-agent-meta");
  if (meta) meta.textContent = a.model || "";
  const task = el.querySelector(".asst-agent-task");
  if (task) task.textContent = String(a.task || "").slice(0, 160);
  const bar = el.querySelector(".asst-agent-ctxbar span");
  if (bar) bar.style.width = f.pct + "%";
  const ctx = el.querySelector(".asst-agent-ctxmeta");
  if (ctx) ctx.textContent = f.ctx;
  const todoText = el.querySelector(".asst-agent-todotext");
  if (f.tt && !todoText) {
    el.innerHTML = _asstAgentCardInner(a);
    return true;
  }
  if (todoText) todoText.textContent = `${f.td}/${f.tt} todos`;
  const todoBar = el.querySelector(".asst-agent-todobar span");
  if (todoBar) todoBar.style.width = f.tpct + "%";
  const resEl = el.querySelector(".asst-agent-result");
  const wantRes = a.result && _asstAgentTerminal(a.status);
  if (wantRes && !resEl) { el.innerHTML = _asstAgentCardInner(a); return true; }
  if (resEl) resEl.textContent = String(a.result || "").slice(0, 220);
  return true;
}

function _asstAgentBulkRender() {
  const toggle = $("#asst-agent-select-toggle");
  if (toggle) toggle.innerHTML = _asstAgentSelectMode
    ? '<i class="fa-solid fa-xmark"></i> Cancel'
    : '<i class="fa-solid fa-square-check"></i> Select';
  const del = $("#asst-agent-delete");
  if (del) {
    del.disabled = !_asstAgentSelIds.size;
    del.innerHTML = `<i class="fa-solid fa-trash"></i> Delete${_asstAgentSelIds.size ? ` (${_asstAgentSelIds.size})` : ""}`;
  }
}

function _asstSelectAllAgents() {
  const q = String(_asstListQuery.agents || "").toLowerCase();
  const rows = (_asstAgentRows || []).filter(_asstAgentVisible)
    .filter(a => _asstMatches([a.name, a.task, a.status, a.model, a.result].join(" "), q));
  _asstAgentSelectMode = true;
  _asstAgentSelIds = new Set(rows.map(a => a.id));
  document.querySelectorAll("#asst-agents-list [data-agent-id]").forEach(el => {
    el.classList.toggle("selected", _asstAgentSelIds.has(el.dataset.agentId));
  });
  _asstAgentBulkRender();
}

async function _asstDeleteSelectedAgents() {
  const ids = [..._asstAgentSelIds];
  if (!ids.length) return;
  if (!await uiConfirm(`Delete ${ids.length} agent${ids.length === 1 ? "" : "s"}?`)) return;
  let ok = 0;
  for (const id of ids) {
    try { await api("DELETE", "/api/assistant/agents/" + encodeURIComponent(id)); ok++; }
    catch (_) {}
  }
  _asstAgentRows = _asstAgentRows.filter(a => !ids.includes(a.id));
  _asstAgentSelIds.clear();
  _asstAgentSelectMode = false;
  if (_asstAgentSel && ids.includes(_asstAgentSel)) _asstAgentClose();
  _asstRenderAgents();
  toast(`${ok} agent${ok === 1 ? "" : "s"} deleted`, ok === ids.length ? "ok" : "bad");
}

function _asstAgentsUpsert(a) {
  if (!a || !a.id) return;
  const i = _asstAgentRows.findIndex(x => x.id === a.id);
  if (i >= 0) _asstAgentRows[i] = Object.assign({}, _asstAgentRows[i], a);
  else _asstAgentRows.unshift(a);
  // Late reports are appended server-side (survives a closed client) and
  // arrive as a chats/saved event; never post a duplicate here.
  const cap = _asstAgentCap;
  const capEl = $("#asst-agents-cap");
  if (capEl && cap) {
    const active = _asstAgentRows.filter(x => !_asstAgentTerminal(x.status)).length;
    capEl.textContent =
      `${active}/${cap.subagents} active · ${Math.max(0, cap.subagents - active)} idle`;
  }
  if (!_asstPatchAgentCard(a)) _asstRenderAgents();
  else _asstRenderAgentLive();
}

function _asstAgentsEvent(ev) {
  if (!ev || !ev.type) return;
  if (ev.type === "agents") {
    const incoming = (ev.agents || []).filter(_asstAgentVisible);
    const ids = new Set(incoming.map(a => a.id));
    // The stream snapshot only carries live in-memory agents. Keep completed
    // cards that came from persisted history so they are not wiped on reload.
    const keep = _asstAgentRows.filter(a =>
      _asstAgentVisible(a) && !ids.has(a.id) && _asstAgentTerminal(a.status));
    _asstAgentRows = [...incoming, ...keep];
    _asstPatchAgents();
    _asstRenderAgentLive();
    if (!_asst.requestActive) {
      if (_asstChatAgentsRunning()) {
        _asstSetStatus("sub-agents running…", "status-warn");
        _asstWatchChatAgents();
      } else if (_asstChatAgentTimer) {
        clearInterval(_asstChatAgentTimer);
        _asstChatAgentTimer = null;
        _asstSetStatus("ready", "status-ok");
      }
    }
    return;
  }
  if (ev.type === "agent") {
    if (!_asstAgentVisible(ev.agent)) return;
    _asstAgentsUpsert(ev.agent);
    if (_asstAgentSel === ev.agent.id) _asstAgentRefreshSoon();
    return;
  }
  if ((ev.type === "agent_delta" || ev.type === "agent_step") &&
      _asstAgentSel === ev.id) {
    _asstAgentRefreshSoon();
  }
}

async function _asstAgentsEnsureStream() {
  if (_asstAgentStream) return;
  const ctrl = new AbortController();
  _asstAgentStream = ctrl;
  try {
    const res = await fetch("/api/assistant/agents/stream", {
      headers: _addonsAuthHeaders(), credentials: "include",
      cache: "no-store", signal: ctrl.signal,
    });
    if (!res.ok) { _asstAgentStream = null; return; }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const ln of lines) {
        const t = ln.trim();
        if (!t.startsWith("data:")) continue;
        try { _asstAgentsEvent(JSON.parse(t.slice(5).trim())); } catch (_) {}
      }
    }
  } catch (_) {
  } finally {
    if (_asstAgentStream === ctrl) _asstAgentStream = null;
    // SSE dropped (server restart / network): reconnect while the tab is open.
    const pane = $("#asst-side-agents");
    if (pane && !pane.hidden && document.visibilityState !== "hidden") {
      setTimeout(() => { if (!_asstAgentStream) _asstAgentsEnsureStream(); }, 2000);
    }
  }
}

function _asstAgentRefreshSoon() {
  if (_asstAgentRefreshTimer) return;
  _asstAgentRefreshTimer = setTimeout(() => {
    _asstAgentRefreshTimer = null;
    _asstAgentRefreshDetail();
  }, 400);
}

function _asstAgentRenderLog(a) {
  const parts = [];
  if (Array.isArray(a.todos) && a.todos.length) {
    const done = a.todos.filter(t => t.status === "completed").length;
    parts.push(`<div class="agent-todos"><div class="agent-todos-head">Todos ${done}/${a.todos.length}</div>` +
      a.todos.map(t => {
        const st = t.status || "pending";
        const icon = st === "completed" ? "fa-circle-check"
          : st === "in_progress" ? "fa-circle-half-stroke"
          : st === "cancelled" ? "fa-circle-xmark" : "fa-circle";
        return `<div class="agent-todo ${escHtml(st)}"><i class="fa-solid ${icon}"></i><span>${escHtml(t.content || "")}</span></div>`;
      }).join("") + `</div>`);
  }
  if (a.result) {
    parts.push(`<div class="agent-result"><div class="agent-result-head">Result</div><div class="md-block">${renderMarkdown(a.result)}</div></div>`);
  }
  for (const m of (a.messages || [])) {
    if (m.role === "assistant" && m.content) {
      parts.push(`<div class="agent-msg assistant"><div class="md-block">${renderMarkdown(m.content)}</div></div>`);
    } else if (m.role === "user") {
      parts.push(`<div class="agent-msg user"><div>${escHtml(m.content)}</div></div>`);
    }
  }
  for (const s of (a.steps || [])) {
    parts.push(`<div class="agent-step ${escHtml(s.kind || "")}"><b>${escHtml(s.name || s.kind || "")}</b>` +
      (s.text ? `<pre>${escHtml(String(s.text).slice(0, 4000))}</pre>` : "") + `</div>`);
  }
  if (a.live) {
    parts.push(`<div class="agent-live"><div class="md-block">${renderMarkdown(a.live)}</div></div>`);
  }
  if (a.error) parts.push(`<div class="status-bad">${escHtml(a.error)}</div>`);
  if (!parts.length) parts.push('<div class="hint">Waiting for the agent…</div>');
  return parts.join("");
}

function _asstAgentClose() {
  const main = $("#asst-main");
  if (main) main.classList.remove("agent-view-open");
  const view = $("#asst-agent-view");
  if (view) view.hidden = true;
  _asstAgentSel = null;
}

function _asstAgentFillView(a) {
  const view = $("#asst-agent-view");
  if (!view) return;
  const title = view.querySelector("#asst-agent-view-title");
  const chip = view.querySelector("#asst-agent-view-chip");
  const sub = view.querySelector("#asst-agent-view-sub");
  const log = view.querySelector("#asst-agent-view-log");
  const cancelBtn = view.querySelector("#asst-agent-view-cancel");
  if (title) { title.textContent = _asstShortText(a.name || "agent", 40); title.title = a.name || "agent"; }
  if (chip) {
    chip.textContent = a.status || "";
    chip.className = "agent-chip " + (a.status || "");
  }
  const ctxA = (a.context_budget || a.context_used)
    ? ` · ${_asstFmtTokens(a.context_used || 0)} / ${_asstFmtTokens(a.context_budget || 0)} ctx`
    : "";
  if (sub) sub.textContent = `${a.model || ""}${ctxA}${a.task ? " · " + a.task : ""}`;
  if (cancelBtn) cancelBtn.disabled = _asstAgentTerminal(a.status);
  if (log) {
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    log.innerHTML = _asstAgentRenderLog(a);
    if (near) log.scrollTop = log.scrollHeight;
  }
}

async function _asstOpenAgent(id) {
  let a;
  try {
    a = (await api("GET", "/api/assistant/agents/" + encodeURIComponent(id))).agent;
  } catch (e) {
    toast("Could not open agent: " + (e.message || e), "bad");
    return;
  }
  _asstAgentSel = id;
  const main = $("#asst-main");
  const view = $("#asst-agent-view");
  if (!main || !view) return;
  main.classList.add("agent-view-open");
  view.hidden = false;
  _asstAgentFillView(a);
  const back = view.querySelector("#asst-agent-back");
  if (back) back.onclick = _asstAgentClose;
  const cancelBtn = view.querySelector("#asst-agent-view-cancel");
  if (cancelBtn) cancelBtn.onclick = async () => {
    try { await api("POST", "/api/assistant/agents/" + encodeURIComponent(id) + "/cancel", {}); }
    catch (e) { toast(e.message || e, "bad"); }
  };
  const log = view.querySelector("#asst-agent-view-log");
  if (log) log.scrollTop = log.scrollHeight;
}

async function _asstAgentRefreshDetail() {
  if (!_asstAgentSel) return;
  const view = $("#asst-agent-view");
  if (!view || view.hidden) return;
  try {
    const a = (await api("GET", "/api/assistant/agents/" +
      encodeURIComponent(_asstAgentSel))).agent;
    _asstAgentFillView(a);
  } catch (_) {}
}


async function _asstOpenBoard() {
  try {
    const r = await api("GET", "/api/assistant/agents/board?chat_id=" +
      encodeURIComponent(_asst.chatId || ""));
    const back = document.createElement("div");
    back.className = "agent-backdrop";
    back.innerHTML = `
      <div class="agent-modal" role="dialog" aria-modal="true" aria-label="Shared run board">
        <div class="agent-head"><span class="agent-title"><i class="fa-solid fa-clipboard-list"></i> Shared board</span></div>
        <div class="agent-sub">Run ${escHtml(r.run_id || "")} · shared contract + events</div>
        <div class="agent-log board-log"></div>
        <div class="agent-actions"><button type="button" class="small board-close">Close</button></div>
      </div>`;
    const log = back.querySelector(".board-log");
    const parts = [];
    if (r.contract) {
      parts.push(`<details class="board-contract" open><summary>Contract</summary><div class="md-block">${renderMarkdown(r.contract)}</div></details>`);
    }
    const evs = r.events || [];
    if (!evs.length) parts.push('<div class="hint">No board events yet.</div>');
    for (const ev of evs) {
      const files = (ev.files && ev.files.length) ? `<div class="hint">${escHtml(ev.files.join(", "))}</div>` : "";
      parts.push(`<div class="board-event"><div class="board-event-head"><b>${escHtml(ev.agent || "agent")}</b> <span class="board-event-type">${escHtml(ev.type || "")}</span></div><div class="board-event-text">${escHtml(ev.text || "")}</div>${files}</div>`);
    }
    log.innerHTML = parts.join("");
    const close = () => back.remove();
    back.querySelectorAll("[data-chief-answer-go]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.chiefAnswerGo;
        const input = back.querySelector(`[data-chief-answer="${id}"]`);
        try {
          await api("POST", "/api/assistant/decisions/" + encodeURIComponent(id),
                    { choice: (input && input.value || "").trim() });
          toast("Decision recorded", "good");
          close();
        } catch (e) {
          toast("Decision failed: " + (e.message || e), "bad");
        }
      };
    });
    back.querySelector(".board-close").onclick = close;
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    _asstMountModal(back);
  } catch (e) {
    toast("Could not open board: " + (e.message || e), "bad");
  }
}

on("#asst-agents-refresh", "click", _asstLoadAgents);
on("#asst-agent-roles-refresh", "click", _asstLoadAgentRoles);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && _asstAgentSel) _asstAgentClose();
});
on("#asst-agent-select-toggle", "click", () => {
  _asstAgentSelectMode = !_asstAgentSelectMode;
  if (!_asstAgentSelectMode) _asstAgentSelIds.clear();
  _asstRenderAgents();
});
on("#asst-agent-select-all", "click", _asstSelectAllAgents);
on("#asst-agent-delete", "click", _asstDeleteSelectedAgents);
on("#asst-agents-board", "click", _asstOpenBoard);

async function _asstOpenChief() {
  try {
    const r = await api("GET", "/api/assistant/chief");
    const counts = Object.entries(r.counts || {}).filter(([, v]) => v)
      .map(([k, v]) => `${k}=${v}`).join(", ") || "none";
    const mem = r.memory || {};
    const core = r.core || {};
    const budget = r.budget || {};
    const decisions = (r.decisions || []).map((d) =>
      `<div class="board-event"><div class="board-event-head"><b>decision</b> ${escHtml(String(d.id || "").slice(0, 8))}</div><div class="board-event-text">${escHtml(d.question || "")}</div><div class="agent-actions" style="flex-wrap:wrap"><input type="text" data-chief-answer="${escHtml(d.id || "")}" placeholder="Your answer…" style="flex:1; min-width:140px"><button type="button" class="small" data-chief-answer-go="${escHtml(d.id || "")}">Answer</button></div></div>`
    ).join("");
    const attn = (r.attention || []).map((a) =>
      `<div class="board-event"><div class="board-event-head"><b>${escHtml(a.status || "")}</b> ${escHtml(a.card_id || "")}</div><div class="board-event-text">${escHtml(a.title || "")} ${escHtml(a.error || "")}</div></div>`
    ).join("") || '<div class="hint">Nothing blocked, failed, or stalled.</div>';
    const coreHtml = ["charter", "standing_orders", "open_loops", "watchlist"]
      .filter((k) => core[k]).map((k) =>
        `<details class="board-contract"><summary>${escHtml(k.replace(/_/g, " "))}</summary><div class="md-block">${renderMarkdown(core[k])}</div></details>`
      ).join("");
    const back = document.createElement("div");
    back.className = "agent-backdrop";
    back.innerHTML = `
      <div class="agent-modal" role="dialog" aria-modal="true" aria-label="Chief of Staff">
        <div class="agent-head"><span class="agent-title"><i class="fa-solid fa-user-tie"></i> Chief of Staff</span></div>
        <div class="agent-sub">Cards: ${escHtml(counts)} · Agents: ${r.running || 0} active, ${(r.failed_agents || []).length} failed · Notifications: ${r.notifications || 0}</div>
        <div class="agent-sub">Memory: ${mem.active || 0} active · ${mem.episodes || 0} episodes · ${mem.superseded || 0} superseded</div>
        <div class="agent-sub">Tokens today: ${budget.used || 0}${budget.limit ? "/" + budget.limit : " (no cap)"} over ${budget.calls || 0} call(s) · ${decisions ? (r.decisions || []).length + " decision(s) waiting" : "no pending decisions"}</div>
        <div class="agent-log board-log">${decisions}${attn}${coreHtml}</div>
        <div class="agent-actions" style="flex-wrap:wrap">
          <input type="text" id="asst-chief-directive" placeholder="Standing directive…" style="flex:1; min-width:180px">
          <button type="button" class="small" id="asst-chief-send">Record</button>
          <button type="button" class="small board-close">Close</button>
        </div>
      </div>`;
    const close = () => back.remove();
    back.querySelector(".board-close").onclick = close;
    back.querySelector("#asst-chief-send").onclick = async () => {
      const input = back.querySelector("#asst-chief-directive");
      const text = (input.value || "").trim();
      if (!text) return;
      try {
        await api("POST", "/api/assistant/chief/directive", { text });
        toast("Directive recorded", "good");
        close();
      } catch (e) {
        toast("Directive failed: " + (e.message || e), "bad");
      }
    };
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    _asstMountModal(back);
  } catch (e) {
    toast("Could not load chief: " + (e.message || e), "bad");
  }
}
on("#asst-agents-chief", "click", _asstOpenChief);

function _asstChatAgo(ts) {
  const s = Math.max(0, Date.now() / 1000 - (Number(ts) || 0));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

let _asstKnownChatIds = null;
let _asstChatSel = new Set();
let _asstChatSelectMode = false;
let _asstVisibleChatIds = new Set();

function _asstSelectAllVisibleChats() {
  const q = (_asst.chatFilter || "").toLowerCase();
  const rows = (_asst.chatList || []).filter(c => _asstMatches(c.title, q));
  if (!rows.length) return;
  _asstChatSelectMode = true;
  _asstChatSel = new Set(rows.map(c => c.id));
  document.querySelectorAll("#asst-chat-list [data-chat-id]").forEach((el) => {
    el.classList.toggle("selected", _asstChatSel.has(el.dataset.chatId));
  });
  _asstChatBulkRender();
}

function _asstChatBulkRender() {
  const bar = $("#asst-chat-bulk");
  if (!bar) return;
  const n = _asstChatSel.size;
  bar.hidden = !_asstChatSelectMode ||
    (!n && !_asstVisibleChatIds.size);
  const toggle = $("#asst-chat-select-toggle");
  if (toggle) toggle.innerHTML = _asstChatSelectMode
    ? '<i class="fa-solid fa-xmark"></i> Cancel'
    : '<i class="fa-solid fa-square-check"></i> Select';
  const count = $("#asst-chat-bulk-count");
  if (count) count.textContent = `${n} selected`;
  const exp = $("#asst-chat-export");
  const del = $("#asst-chat-delete");
  if (exp) {
    exp.innerHTML = _asstChatSelectMode
      ? `<i class="fa-solid fa-download"></i> Export${n ? ` (${n})` : ""}`
      : '<i class="fa-solid fa-download"></i> Export';
    exp.disabled = _asstChatSelectMode && !n;
  }
  if (del) {
    del.innerHTML = _asstChatSelectMode
      ? `<i class="fa-solid fa-trash"></i> Delete${n ? ` (${n})` : ""}`
      : '<i class="fa-solid fa-trash"></i> Delete';
    del.disabled = _asstChatSelectMode && !n;
  }
}

async function _asstExportSelectedChats() {
  const ids = [..._asstChatSel];
  if (!ids.length) return;
  const chats = [];
  for (const id of ids) {
    try {
      chats.push(await api("GET", `/api/assistant/chats/${encodeURIComponent(id)}/export`));
    } catch (_) {}
  }
  if (!chats.length) { toast("Nothing to export", "bad"); return; }
  const blob = new Blob([JSON.stringify({ version: 1, chats }, null, 2)],
    { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "farm-chats-export.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast(`${chats.length} chat${chats.length === 1 ? "" : "s"} exported`, "ok");
}

async function _asstDeleteSelectedChats() {
  const ids = [..._asstChatSel];
  if (!ids.length) return;
  if (!await uiConfirm(`Delete ${ids.length} chat${ids.length === 1 ? "" : "s"}?`)) return;
  let last = null;
  for (const id of ids) _asst.deletedChatIds.add(id);
  try { last = await api("POST", "/api/assistant/chats/bulk-delete", { ids }); }
  catch (_) {}
  _asstChatSel.clear();
  _asstChatSelectMode = false;
  // Local-first: drop the rows immediately so the bulk bar resets even if the
  // server response is slow or omits the refreshed list.
  _asst.chatList = (_asst.chatList || []).filter(c => !ids.includes(c.id));
  if (last) {
    _asst.chatList = (last.chats && last.chats.chats) || [];
    const active = last.chats && last.chats.active;
    if (active) await _asstSelectChat(active);
    else {
      _asst.chatId = null;
      _asst.history = [];
      _asst.pinnedDocs = [];
      _asstTodos = [];
      _asstRenderTodos();
      _asstRenderHistory();
      _asstRenderAttachments();
    }
  }
  _asstRenderChatList();
  toast(`${ids.length} chat${ids.length === 1 ? "" : "s"} deleted`, "ok");
}


function _isStandalone() {
  return document.body && document.body.dataset.farmMode === "standalone";
}

function _asstChatBackend(c) {
  let name = "This computer";
  const hid = String(c.harness_id || "");
  if (hid && hid !== "none") {
    const h = ((_asst.cfg || {}).desktop_agent_harnesses || []).find(x => x.id === hid);
    name = h ? (h.name || h.host || hid) : hid;
  }
  const ws = String(c.workspace || "");
  if (ws && ws !== "none") name += " · " + ws;
  return name;
}

let _asstChatListSig = "";

function _asstUpsertChatSummary(c) {
  if (!c || !c.id) return;
  const list = _asst.chatList || (_asst.chatList = []);
  const i = list.findIndex(x => x.id === c.id);
  if (i >= 0) list[i] = Object.assign({}, list[i], c);
  else list.unshift(c);
}

function _asstPatchChatRow(c) {
  if (!c || !c.id) return false;
  _asstUpsertChatSummary(c);
  const el = [...document.querySelectorAll("#asst-chat-list [data-chat-id]")]
    .find(x => x.dataset.chatId === c.id);
  if (!el) return false;
  el.classList.toggle("active", c.id === _asst.chatId);
  const title = el.querySelector(".asst-chat-item-title");
  if (title) title.textContent = c.title || "New chat";
  const metas = el.querySelectorAll(".asst-chat-item-meta");
  if (metas[0]) {
    metas[0].textContent = `${c.message_count || 0} msg · ${_asstChatAgo(c.updated)}`;
  }
  if (metas[1]) metas[1].textContent = _asstChatBackend(c);
  return true;
}

function _asstRenderChatList() {
  const host = $("#asst-chat-list");
  if (!host) return;
  const q = (_asst.chatFilter || "").toLowerCase();
  const allRows = (_asst.chatList || []).filter(c =>
    _asstMatches(c.title, q));
  const pager = $("#asst-chat-pager");
  if (!allRows.length) {
    host.innerHTML = q ? '<span class="hint">No matching chats.</span>' : emptyStateHTML("fa-comments", "No chats yet", "Start a conversation with your Harness.", "New chat", "new-chat");
    if (pager) pager.innerHTML = "";
    _asstChatListSig = "";
    _asstKnownChatIds = new Set();
    _asstVisibleChatIds = new Set();
    _asstChatSel.clear();
    // Empty branch still has to reset the bulk bar; otherwise a mass delete
    // that empties the list leaves "Delete (N)" frozen on screen.
    _asstChatBulkRender();
    return;
  }
  const info = _asstPageInfo("chats", allRows.length);
  const rows = allRows.slice(info.start, info.end);
  const sig = JSON.stringify([q, info.page, info.size, _asst.chatId,
    _asstChatSelectMode, [..._asstChatSel], rows.map(c =>
      [c.id, c.title, c.message_count, c.updated, c.workspace, c.harness_id])]);
  if (sig === _asstChatListSig && host.children.length) return;
  _asstChatListSig = sig;
  const prev = _asstKnownChatIds;
  const next = new Set(rows.map(c => c.id));
  const allIds = new Set(allRows.map(c => c.id));
  _asstVisibleChatIds = next;
  _asstChatSel = new Set([..._asstChatSel].filter(id => allIds.has(id)));
  host.innerHTML = rows.map(c => {
    const enter = (prev && !prev.has(c.id)) ? " asst-chat-item-enter" : "";
    const active = c.id === _asst.chatId ? " active" : "";
    const sel = _asstChatSelectMode && _asstChatSel.has(c.id) ? " selected" : "";
    return `
    <div class="asst-chat-item${active}${enter}${sel}" data-chat-id="${escHtml(c.id)}">
      <div class="asst-chat-item-main">
        <div class="asst-chat-item-title">${escHtml(c.title || "New chat")}</div>
        <div class="asst-chat-item-meta">${c.message_count || 0} msg · ${_asstChatAgo(c.updated)}</div>
        <div class="asst-chat-item-meta" title="${escHtml(_asstChatBackend(c))}">${escHtml(_asstChatBackend(c))}</div>
      </div>
      <button type="button" class="asst-chat-item-del" data-chat-del="${escHtml(c.id)}" title="Delete chat"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
  }).join("");
  _asstKnownChatIds = next;
  host.querySelectorAll("[data-chat-id]").forEach(el => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-chat-del]")) return;
      if (_asstChatSelectMode) {
        const id = el.dataset.chatId;
        if (_asstChatSel.has(id)) _asstChatSel.delete(id);
        else _asstChatSel.add(id);
        el.classList.toggle("selected", _asstChatSel.has(id));
        _asstChatBulkRender();
        return;
      }
      _asstSelectChat(el.dataset.chatId);
    });
  });
  _asstChatBulkRender();
  host.querySelectorAll("[data-chat-del]").forEach(b => {
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      _asstDeleteChat(b.dataset.chatDel);
    });
  });
  if (pager) pager.innerHTML = _asstPagerHtml("chats", allRows.length);
  _asstWirePager("asst-chat-pager", "chats", allRows.length, _asstRenderChatList);
  _asstBindWheelPager("asst-chat-list", "chats", allRows.length, _asstRenderChatList);
  _asstFitRendered("chats", host, allRows.length, _asstRenderChatList, 1);
}

async function _asstRefreshChatList() {
  try {
    const r = await api("GET", "/api/assistant/chats");
    _asst.chatList = r.chats || [];
    _asstRenderChatList();
  } catch (_) {}
}

async function _asstRestoreChatDesktop(c) {
  if (!(_asst.cfg || {}).desktop_agent_connected) return;
  const hid = String(c.harness_id || "");
  const ws = String(c.workspace || "");
  try {
    if (hid) {
      await api("POST", "/api/assistant/companion/harnesses/select", { id: hid });
      _asst.cfg.desktop_agent_selected = hid;
    }
    const r = await api("POST", "/api/assistant/companion/workspace",
      { workspace: ws, harness_id: hid });
    const next = String((r && r.workspace) || ws || "");
    _asst.cfg.desktop_agent_workspace = next;
    const hint = $("#asst-desktop-agent-hint");
    if (hint) hint.textContent = next
      ? "Workspace: " + next
      : "Using the companion home folder.";
  } catch (_) {}
}

async function _asstSelectChat(id) {
  if (!id) return;
  // Re-selecting the chat that is currently streaming must not reload the
  // persisted (incomplete) transcript over the live DOM.
  if (_asst.busy || _asst.requestActive) {
    toast("Finish or stop the current response before switching chats", "warn");
    _asstRenderChatList();
    return;
  }
  try { if (window.__lrfBoardClose) window.__lrfBoardClose(); } catch (_) {}
  // Leaving a chat silences whatever it was reading aloud.
  try { _asstTtsStop(); } catch (_) {}
  try {
    const c = await api("GET", `/api/assistant/chats/${encodeURIComponent(id)}`);
    _asst.activeChatMeta = c;
    _asstTurnCheck(id);
    _asst.chatId = c.id;
    _asst.history = c.messages || [];
    _asst.pinnedDocs = c.pinned_docs || [];
    _asstRenderHistory();
    _asstRenderAttachments();
    _asstRenderChatList();
    // Per-chat read-aloud state is keyed by chat id.
    try { _asstTtsLoad(); _asstTtsPaint(); } catch (_) {}
    _asstRestoreChatDesktop(c);
    _asstEnsureDocContext().catch(() => {});
    _asstLoadTodos();
    _asstAgentClose();
    _asstAgentRows = [];
  _asstAgentReported.clear();
    _asstRenderAgents();
    _asstLoadAgents();
    _asstAgentsEnsureStream();
  } catch (e) {
    toast("Could not open chat: " + (e.message || e), "bad");
  }
}

function _asstChatId() {
  return String(_asst.chatId || _asst.activeChatMeta?.id || "");
}
async function _asstTurnCheck(id) {
  const btn = $("#asst-resume");
  if (!btn) return;
  if (!id) { btn.hidden = true; return; }
  try {
    const r = await api("GET", "/api/assistant/turns/" + encodeURIComponent(id));
    btn.dataset.chatId = id;
    btn.hidden = !(r && r.resumable);
  } catch (_) { btn.hidden = true; }
}
async function _asstResumeTurn() {
  const btn = $("#asst-resume");
  const id = (btn && btn.dataset.chatId) || _asst.activeChatMeta?.id || "";
  if (!id) return;
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Resuming…'; }
  try {
    const resp = await fetch("/api/assistant/turns/" + encodeURIComponent(id) + "/resume",
      { method: "POST", credentials: "include", headers: _addonsAuthHeaders({}) });
    if (resp.body) {
      const rd = resp.body.getReader();
      for (;;) { const { done } = await rd.read(); if (done) break; }
    }
  } catch (_) {}
  try { await _asstSelectChat(id); } catch (_) {}
  if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-play"></i> Resume'; }
  _asstTurnCheck(id);
}
async function _asstLoadChats() {
  try {
    const r = await api("GET", "/api/assistant/chats");
    _asst.chatList = r.chats || [];
    // Always open a fresh local chat. History is not created on the server
    // until the user sends the first message.
    _asst.chatId = null;
    _asst.activeChatMeta = null;
    _asst.history = [];
    _asst.pinnedDocs = [];
    _asstTodos = [];
    _asstRenderTodos();
    _asstRenderHistory();
    _asstRenderAttachments();
    _asstRenderChatList();
  } catch (_) {
    _asst.history = [];
    _asstRenderHistory();
    _asstRenderChatList();
  }
}

async function _asstHandleRemoteChatDeleted(ids) {
  const deleted = (ids || []).map(String).filter(Boolean);
  if (!deleted.length) {
    _asstRefreshChatList();
    return;
  }
  for (const id of deleted) _asst.deletedChatIds.add(id);
  _asst.chatList = (_asst.chatList || []).filter(c => !_asst.deletedChatIds.has(c.id));
  if (!deleted.includes(_asst.chatId)) {
    _asstRenderChatList();
    return;
  }
  try { _asst.abort?.abort(); } catch (_) {}
  _asst.abort = null;
  _asst.busy = false;
  _asst.streaming = false;
  _asst.requestActive = false;
  _asst.chatId = null;
  _asst.activeChatMeta = null;
  _asst.history = [];
  _asst.pinnedDocs = [];
  _asstTodos = [];
  _asstAgentClose();
  _asstAgentRows = [];
  _asstAgentReported.clear();
  _asstRenderTodos();
  _asstRenderHistory();
  _asstRenderAttachments();
  _asstRenderAgents();
  _asstRenderChatList();
  toast("Chat deleted", "warn");
  await _asstNewChat(true);
}

async function _asstNewChat(silent = false) {
  if (_asst.busy || _asst.requestActive || _asst.streaming) {
    toast("Finish or stop the current response before starting a new chat", "warn");
    return;
  }
  try { _asstTtsStop(); } catch (_) {}
  _asst.chatId = null;
  _asst.activeChatMeta = null;
  _asst.history = [];
  _asst.pinnedDocs = [];
  _asstTodos = [];
  _asstRenderTodos();
  _asstAgentClose();
  _asstAgentRows = [];
  _asstAgentReported.clear();
  _asstRenderAgents();
  _asstRenderHistory();
  _asstRenderAttachments();
  _asstRenderChatList();
  try { _asstTtsLoad(); _asstTtsPaint(); } catch (_) {}
  if (!silent) toast("New chat", "ok");
}

async function _asstUndoChat() {
  if (!_asst.chatId) return;
  if (_asst.busy || _asst.requestActive || _asst.streaming) {
    toast("Finish or stop the current response first", "warn");
    return;
  }
  const msgs = _asst.history || [];
  let lastUser = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i] && msgs[i].role === "user") { lastUser = i; break; }
  }
  if (lastUser <= 0) { toast("Nothing to undo", "warn"); return; }
  try {
    await api("POST", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}/revert`, { index: lastUser });
    await _asstSelectChat(_asst.chatId);
    await _asstRefreshChatList();
    toast("Reverted last turn", "ok");
  } catch (e) { toast("Could not revert: " + (e.message || e), "bad"); }
}

async function _asstForkChat() {
  if (!_asst.chatId) return;
  try {
    const c = await api("POST", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}/fork`, {});
    await _asstRefreshChatList();
    await _asstSelectChat(c.id);
    toast("Forked chat", "ok");
  } catch (e) { toast("Could not fork: " + (e.message || e), "bad"); }
}

async function _asstExportChat() {
  if (!_asst.chatId) return;
  try {
    const data = await api("GET", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}/export`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (data.title || "chat").replace(/[^a-z0-9._ -]+/gi, "_") + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { toast("Could not export: " + (e.message || e), "bad"); }
}

async function _asstImportChat(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const c = await api("POST", "/api/assistant/chats/import", {
      version: data.version || 1,
      title: data.title || file.name.replace(/\.json$/i, ""),
      messages: data.messages || [],
      pinned_docs: data.pinned_docs || [],
    });
    await _asstRefreshChatList();
    await _asstSelectChat(c.id);
    toast("Chat imported", "ok");
  } catch (e) { toast("Could not import: " + (e.message || e), "bad"); }
}

async function _asstClearChat() {
  if (!_asst.chatId) return;
  if (_asst.busy || _asst.requestActive || _asst.streaming) {
    toast("Finish or stop the current response first", "warn");
    return;
  }
  try {
    const c = await api("POST", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}/clear`, {});
    _asst.history = [];
    _asst.pinnedDocs = [];
    _asstTodos = [];
    _asstRenderTodos();
    _asstAgentClose();
    _asstAgentRows = [];
  _asstAgentReported.clear();
    _asstRenderAgents();
    _asstRenderHistory();
    _asstRenderAttachments();
    await _asstRefreshChatList();
    toast("Chat cleared", "ok");
  } catch (e) {
    toast("Could not clear chat: " + (e.message || e), "bad");
  }
}

async function _asstDeleteChat(id = "") {
  const cid = id || _asst.chatId;
  if (!cid) return;
  const wasActive = cid === _asst.chatId;
  _asst.deletedChatIds.add(cid);
  _asst.chatList = (_asst.chatList || []).filter(c => c.id !== cid);
  if (wasActive) {
    // Local-first: remove the chat and open a fresh local chat immediately.
    // Stop any live stream first so it cannot write into the new chat.
    try { _asst.abort?.abort(); } catch (_) {}
    _asst.abort = null;
    _asst.busy = false; _asst.streaming = false; _asst.requestActive = false;
    await _asstNewChat(true);
  } else {
    _asstRenderChatList();
  }
  toast("Chat deleted", "warn");
  try {
    const r = await api("DELETE", `/api/assistant/chats/${encodeURIComponent(cid)}`);
    _asst.chatList = (r.chats && r.chats.chats) || _asst.chatList;
    _asstRenderChatList();
  } catch (e) {
    toast("Could not delete chat: " + (e.message || e), "bad");
    _asst.deletedChatIds.delete(cid);
    _asstRefreshChatList();
  }
}

async function _asstSaveHistory() {
  if (_asst.chatId && _asst.deletedChatIds.has(_asst.chatId)) return;
  const payload = () => ({
    messages: _asst.history.map(m => ({
      role: m.role, content: m.content,
      ...(m.reasoning ? { reasoning: m.reasoning } : {}),
      ...(Array.isArray(m.segments) && m.segments.length
        ? { segments: m.segments }
        : (Array.isArray(m.tools) && m.tools.length ? { tools: m.tools } : {})),
    })),
    pinned_docs: (_asst.pinnedDocs || []).map(d => d.doc_id),
    workspace: String((_asst.cfg || {}).desktop_agent_workspace || ""),
    harness_id: String((_asst.cfg || {}).desktop_agent_selected || ""),
  });
  try {
    if (!_asst.chatId) {
      // Create the backing chat without clearing the message we are saving.
      const c = await api("POST", "/api/assistant/chats", { title: "" });
      _asst.chatId = c.id;
      _asst.chatList = [c, ...(_asst.chatList || []).filter(x => x.id !== c.id)];
      _asstRenderChatList();
    }
    let saved = null;
    try {
      saved = await api("POST", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}`, payload());
    } catch (e) {
      if (e.status !== 404) throw e;
      // Local state is authoritative: the server lost this chat (restart,
      // compaction, sync race). Recreate the backing chat and replay the
      // local messages instead of dropping the conversation.
      const c = await api("POST", "/api/assistant/chats", { title: _asst.activeChatMeta?.title || "" });
      _asst.chatId = c.id;
      _asst.activeChatMeta = c;
      _asst.chatList = [c, ...(_asst.chatList || []).filter(x => x.id !== c.id)];
      saved = await api("POST", `/api/assistant/chats/${encodeURIComponent(_asst.chatId)}`, payload());
    }
    if (saved && saved.id) {
      const count = Array.isArray(saved.messages)
        ? saved.messages.length : (_asst.history || []).length;
      const row = (_asst.chatList || []).find(x => x.id === saved.id);
      if (row) {
        row.title = saved.title || row.title || "New chat";
        row.message_count = count;
        row.updated = saved.updated || Date.now() / 1000;
        row.active = true;
      } else {
        _asst.chatList = [{
          id: saved.id, title: saved.title || "New chat",
          message_count: count, updated: saved.updated || Date.now() / 1000,
          active: true,
        }, ...(_asst.chatList || [])];
      }
      if (_asst.activeChatMeta) {
        _asst.activeChatMeta.title = saved.title || _asst.activeChatMeta.title;
      }
      if (!_asstPatchChatRow(saved)) _asstRenderChatList();
    }
  } catch (_) {}
}

function _asstSetLoading(show, title, detail, retry = false) {
  const el = $("#asst-loading");
  if (!el) return;
  el.classList.toggle("hidden", !show);
  document.body.classList.toggle("asst-loading-active", !!show);
  const t = $("#asst-loading-title");
  const d = $("#asst-loading-detail");
  const r = $("#asst-loading-retry");
  if (t && title) t.textContent = title;
  if (d && detail != null) d.textContent = detail;
  if (r) r.hidden = !retry;
}

async function loadAssistant() {
  const first = !_asst.loaded;
  if (first) {
    _asstSetLoading(true, "Loading chat…",
      "Loading history, tools, and settings…");
  }
  try {
    const wasLoaded = _asst.loaded;
    _asst.loaded = true;
    // Independent reads: start them together instead of paying four serial
    // round-trips (chats list -> active chat -> config -> settings).
    const cfgP = api("GET", "/api/assistant/config");
    const chatsP = wasLoaded ? Promise.resolve() : _asstLoadChats();
    const settingsP = api("GET", "/api/assistant/settings").catch(() => null);
    const cfg = await cfgP;
    _asst.cfg = cfg;
    _asstRenderConfig();
    // A chat may have loaded before cfg; now that desktop capabilities are
    // known, apply the active chat's harness/workspace selection.
    if (_asst.activeChatMeta) {
      _asstRestoreChatDesktop(_asst.activeChatMeta).catch(() => {});
    }
    const sr = await settingsP;
    if (sr) {
      _asstApplySettings(sr.settings || {});
      _asst.settingsReady = true;
    }
    await chatsP;
    _asstLoadBackendPicker();
    _asstLoadNotifications();
    // Restore this chat's read-aloud toggle now that cfg (TTS models) is known.
    try { _asstTtsLoad(); _asstTtsPaint(); } catch (_) {}
    loadUsageSummary();
    _asstStartSettingsStream();
    if (!_asst.harnessTimer) {
      _asst.harnessTimer = setInterval(_asstRefreshHarnessState, 5000);
    }
    _asstSetStatus("ready", "status-ok");
    _asstSetLoading(false);
    _asstEnsureDocContext().catch(() => {});
    _asstEnsureCollection();
  } catch (e) {
    _asst.loaded = false;
    _asstSetStatus("error", "status-bad");
    _asstSetLoading(true, "Could not load chat",
      (e && e.message) || "Check that the Harness is running and retry.", true);
  }
}

window.farmCompanionResume = async function () {
  try { if (typeof _asstRefreshChatList === "function") _asstRefreshChatList(); } catch (_) {}
  try { if (typeof _asstRefreshHarnessState === "function") _asstRefreshHarnessState(); } catch (_) {}
  try {
    if (!_asst.busy && _asst.chatId && !($("#asst-input")?.value || "").trim()) {
      const c = await api("GET", "/api/assistant/chats/" +
        encodeURIComponent(_asst.chatId));
      const next = JSON.stringify(c.messages || []);
      if (next !== JSON.stringify(_asst.history || [])) {
        _asst.history = c.messages || [];
        _asst.pinnedDocs = c.pinned_docs || [];
        _asstRenderHistory();
        _asstRenderAttachments();
      }
    }
  } catch (_) {}
  try { if (typeof _asstLoadTodos === "function") _asstLoadTodos(); } catch (_) {}
  try {
    if (!$("#asst-side-artifacts")?.hidden &&
        typeof _asstLoadArtifacts === "function") _asstLoadArtifacts();
  } catch (_) {}
  try {
    if (!$("#asst-side-agents")?.hidden &&
        typeof _asstLoadAgents === "function") _asstLoadAgents();
  } catch (_) {}
};

async function _asstEnsureCollection() {
  if (_asst.ensured) return;
  const c = _asst.cfg || {};
  if (!c.memory_available) return;
  try {
    const e = await api("POST", "/api/assistant/memory/ensure", {});
    if (!e || !e.collection) return;
    _asst.ensured = true;
    const known = (c.collections || []).includes(e.collection);
    if (e.created || !known) {
      _asst.cfg = await api("GET", "/api/assistant/config");
      _asstRenderConfig();
    }
    const sel = $("#asst-collection");
    if (sel && !sel.value) { sel.value = e.collection; _asstUpdateMemoryUi(); }
    if (e.created) toast(`Created your memory collection ${e.collection}`, "ok");
  } catch (_) { /* retry next open */ }
}

function _asstRenderAttachments() {
  const host = $("#asst-attachments");
  const mode = $("#asst-mode");
  if (!host) return;
  host.innerHTML = "";
  (_asst.images || []).forEach((src, idx) => {
    const chip = document.createElement("span");
    chip.className = "asst-chip";
    chip.innerHTML = `<img src="${escHtml(src)}" alt=""> image ${idx + 1} <button class="small" data-rm-image="${idx}" title="Remove"><i class="fa-solid fa-xmark"></i></button>`;
    host.appendChild(chip);
  });
  if (_asst.audio) {
    const chip = document.createElement("span");
    chip.className = "asst-chip";
    chip.textContent = "audio";
    const b = document.createElement("button");
    b.className = "small"; b.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    b.onclick = () => { _asst.audio = null; _asstRenderAttachments(); };
    chip.appendChild(b);
    host.appendChild(chip);
  }
  if (_asst.docs && _asst.docs.length) {
    const chip = document.createElement("span");
    chip.className = "asst-chip";
    chip.textContent = `${_asst.docs.length} document(s): ` + _asst.docs.map(f => f.name).join(", ").slice(0, 90);
    const b = document.createElement("button");
    b.className = "small"; b.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    b.onclick = () => { _asst.docs = []; _asstRenderAttachments(); };
    chip.appendChild(b);
    host.appendChild(chip);
  }
  (function () {
    for (const d of (_asst.pinnedDocs || [])) {
      const chip = document.createElement("span");
      chip.className = "asst-chip";
      chip.innerHTML = `<i class="fa-solid fa-file-lines"></i> ${escHtml(d.title || d.doc_id)}`;
      const b = document.createElement("button");
      b.className = "small"; b.title = "Remove from this chat's context";
      b.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      b.onclick = () => {
        _asst.pinnedDocs = _asst.pinnedDocs.filter(x => x !== d);
        _asstRenderAttachments();
      };
      chip.appendChild(b);
      host.appendChild(chip);
    }
  })();
  host.querySelectorAll('[data-rm-image]').forEach(b => {
    b.onclick = () => {
      _asst.images = (_asst.images || []).filter((_, i) => String(i) !== b.dataset.rmImage);
      _asstRenderAttachments();
    };
  });
  if (mode) mode.textContent = (_asst.images || []).length ? "vision" : (_asst.audio ? "audio → text" : "");
}

function _fileDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result || ""));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}
function _fileB64(file) {
  return _fileDataUrl(file).then(u => u.split(",", 2)[1] || "");
}
function _fileImageDataUrl(file, maxDim = 1600, quality = 0.88) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || 1, h = img.naturalHeight || 1;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        res(c.toDataURL("image/jpeg", quality));
      } catch (e) { rej(e); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("image decode failed")); };
    img.src = url;
  });
}

async function _asstTranscribe(dataUri, model) {
  const r = await api("POST", "/api/audio", { model, audio: dataUri, language: "English" });
  return String((r?.choices?.[0]?.message?.content) || "").trim();
}

function _asstInsertTranscript(text) {
  const t = String(text || "").trim();
  if (!t) return;
  const input = $("#asst-input");
  if (!input) return;
  const cur = String(input.value || "").replace(/\s+$/, "");
  input.value = cur ? cur + " " + t : t;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
  try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) {}
}

async function _asstTranscribeToInput(dataUri) {
  const model = $("#asst-audio")?.value || "";
  if (!model) { toast("Pick an audio model to transcribe", "bad"); return; }
  _asstSetStatus("transcribing…", "status-warn");
  try {
    const transcript = await _asstTranscribe(dataUri, model);
    if (!transcript) throw new Error("no speech detected");
    _asstInsertTranscript(transcript);
    _asstSetStatus("ready", "status-ok");
    toast("Transcribed — edit and send", "ok");
  } catch (e) {
    _asstSetStatus("error", "status-bad");
    toast("transcription failed: " + (e?.message || e), "bad");
  }
}

function _asstOutboxSave() {
  try { localStorage.setItem("asst-outbox-v1", JSON.stringify(_asst.outbox)); }
  catch (_) {}
}

function _asstOutboxRender() {
  const el = $("#asst-outbox");
  if (!el) return;
  const items = _asst.outbox || [];
  const n = items.length;
  el.hidden = !n;
  if (!n) { el.innerHTML = ""; return; }
  const offline = items.some(x => x.reason === "offline");
  const note = offline ? "Waiting for network"
    : _asst.busy ? "Sends after the current reply"
    : "Ready to send";
  el.innerHTML = `
    <div class="asst-queue-head">
      <span class="asst-queue-title">
        <i class="fa-solid fa-layer-group"></i> Queued
        <span class="asst-queue-count">${n}</span>
      </span>
      <span class="asst-queue-note">${escHtml(note)}</span>
      <span class="asst-queue-head-actions">
        ${(!_asst.busy && navigator.onLine) ? '<button type="button" id="asst-outbox-send">Send next</button>' : ""}
        <button type="button" id="asst-outbox-clear">Clear all</button>
      </span>
    </div>
    <div class="asst-queue-list">
      ${items.map((item, i) => `
        <div class="asst-queue-item">
          <span class="asst-queue-index">${i + 1}</span>
          <span class="asst-queue-text" title="${escHtml(item.text)}">${escHtml(item.text)}</span>
          <button type="button" class="asst-queue-remove" data-outbox-remove="${i}" title="Remove from queue" aria-label="Remove queued message">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>`).join("")}
    </div>`;
  el.querySelectorAll("[data-outbox-remove]").forEach(b => {
    b.addEventListener("click", () => {
      _asst.outbox.splice(Number(b.dataset.outboxRemove), 1);
      _asstOutboxSave(); _asstOutboxRender();
    });
  });
  $("#asst-outbox-send")?.addEventListener("click", _asstOutboxFlush);
  $("#asst-outbox-clear")?.addEventListener("click", () => {
    _asst.outbox = []; _asstOutboxSave(); _asstOutboxRender();
  });
}

function _asstOutboxAdd(text, reason = "") {
  const t = String(text || "").trim();
  if (!t) return;
  _asst.outbox.push({ text: t, ts: Date.now(), chat: _asst.chatId || "",
                      reason: reason || (navigator.onLine ? "busy" : "offline") });
  _asstOutboxSave();
  _asstOutboxRender();
}

async function _asstOutboxFlush() {
  if (!navigator.onLine) { toast("Still offline", "warn"); return; }
  if (_asst.busy) { toast("Wait for the current reply first", "warn"); return; }
  const item = (_asst.outbox || [])[0];
  if (!item) return;
  const input = $("#asst-input");
  if (input) input.value = item.text;
  _asst.outbox.shift();
  _asstOutboxSave();
  _asstOutboxRender();
  await asstSend();
}

try {
  _asst.outbox = JSON.parse(localStorage.getItem("asst-outbox-v1") || "[]");
  if (!Array.isArray(_asst.outbox)) _asst.outbox = [];
} catch (_) { _asst.outbox = []; }

async function asstSend(opts = {}) {
  if (!opts.retry) {
    _asst.streamRetry = 0;
    if (_asst.retryTimer) {
      clearTimeout(_asst.retryTimer);
      _asst.retryTimer = null;
    }
  }
  const input = $("#asst-input");
  let text = (input?.value || "").trim();
  if (text === "/back" && _asstAgentSel) {
    if (input) { input.value = ""; _asstAutoGrow(); }
    _asstAgentClose();
    return;
  }
  if (text === "/new" || text === "/chat") {
    if (input) { input.value = ""; _asstAutoGrow(); }
    await _asstNewChat();
    return;
  }
  if (text === "/model" || text === "/models") {
    if (input) { input.value = ""; _asstAutoGrow(); }
    _asstOpenModelPicker();
    return;
  }
  if (text.startsWith("/model ")) {
    const id = text.slice(7).trim();
    if (input) { input.value = ""; _asstAutoGrow(); }
    const sel = $("#asst-chat");
    if (sel && [...sel.options].some(o => o.value === id)) {
      sel.value = id;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      toast("Model: " + id, "ok");
    } else {
      toast("Unknown chat model: " + id, "bad");
    }
    return;
  }
  if (_asst.busy || _asst.requestActive || _asst.streaming) {
    if (text && !(_asst.images || []).length && !(_asst.docs || []).length && !_asst.audio) {
      _asstOutboxAdd(text, "busy");
      if (input) { input.value = ""; _asstAutoGrow(); }
      toast("Message queued — it will send after this reply", "ok");
    } else if (text) {
      toast("Wait for this reply before attaching new content", "warn");
    }
    return;
  }
  if (!navigator.onLine) {
    if (text) {
      _asstOutboxAdd(text);
      if (input) { input.value = ""; _asstAutoGrow(); }
      toast("Offline — message queued", "warn");
    }
    return;
  }
  // Saving settings should never delay the visible send/thinking state; the
  // chat payload carries the current selections explicitly.
  _asstFlushSettings().catch(() => {});
  const _chatSel = $("#asst-chat")?.value || "";
  let _savedBackend = String(_asstHarnessBackend || "");
  let _savedHarnessModel = String(_asstHarnessModel || "");
  const _pickedHarness = _chatSel.match(/^harness:([^:]+)(?::(.+))?$/);
  if (_pickedHarness) {
    _savedBackend = _pickedHarness[1];
    _savedHarnessModel = _pickedHarness[2] || "";
    _asstHarnessBackend = _savedBackend;
    _asstHarnessModel = _savedHarnessModel;
  }
  const _isHarness = !!(_savedBackend && _savedBackend !== "farm");
  if (!_isHarness && _chatSel &&
      (((_asst.cfg || {}).chat) || []).length &&
      !((_asst.cfg || {}).chat || []).includes(_chatSel)) {
    toast("Model '" + _chatSel + "' is not available — reload it or pick another.",
          "bad", 8000);
  }
  const harnessBackend = _isHarness ? _savedBackend : "";
  const harnessModel = _isHarness ? _savedHarnessModel : "";
  const chatModel = _isHarness
    ? (_asstLastFarmModel || ((_asst.cfg || {}).chat || [])[0] || "")
    : _chatSel;
  const visionModel = $("#asst-vision")?.value || "";
  const audioModel = $("#asst-audio")?.value || "";
  const hasImages = !!(_asst.images || []).length;
  // A cloud harness selected as the vision model carries its own backend.
  let turnBackend = harnessBackend;
  let turnHarnessModel = harnessModel;
  if (hasImages && String(visionModel).startsWith("harness:")) {
    const vp = String(visionModel).split(":");
    turnBackend = vp[1] || turnBackend;
    turnHarnessModel = vp[2] || "";
  }
  const hasDocs = !!(_asst.docs || []).length;
  const capability = hasImages ? "vision" : "chat";
  const model = hasImages ? (visionModel || chatModel) : chatModel;
  if (!model && !_isHarness) { toast("Pick a chat model", "bad"); return; }
  if (!text && !hasImages && !hasDocs && !_asst.audio) {
    toast("Type a message, attach an image, or record audio", "bad");
    return;
  }

  const sendBtn = $("#asst-send");
  const resetSend = () => {
    _asst.busy = false;
    _asst.stopRequested = false;
    _asst.abort = null;
    _asst.requestActive = false;
    _asstSetStop("hidden");
    if (sendBtn) sendBtn.disabled = false;
  };
  // A new turn silences anything still reading the previous one.
  try { _asstTtsStop(); } catch (_) {}
  _asstTtsStreamReset();
  _asst.busy = true;
  _asst.stopRequested = false;
  _asst.requestActive = true;
  _asst.abort = new AbortController();
  _asstSetStop("enabled");
  // Keep Send enabled while a reply is active: clicking/Enter queues a message.
  if (sendBtn) sendBtn.disabled = false;

  const memColl = $("#asst-collection")?.value || "";
  const memEmbed = $("#asst-embed")?.value || "";
  if (_asst.audio) {
    if (!audioModel) { toast("Pick an audio model to transcribe", "bad"); resetSend(); return; }
    _asstSetStatus("transcribing…", "status-warn");
    try {
      const transcript = await _asstTranscribe(_asst.audio, audioModel);
      text = (transcript || "").trim();
    } catch (e) {
      toast("transcription failed: " + e.message, "bad");
      _asstSetStatus("error", "status-bad");
      resetSend();
      return;
    }
  }

  let ingestedDocs = false;
  let ingestErr = null;
  if ((_asst.docs || []).length) {
    _asstSetStatus("ingesting documents…", "status-warn");
    try {
      await _asstIngestDocs(true);
      ingestedDocs = true;
    } catch (err) {
      ingestErr = err;
    }
  }
  if (!text && !hasImages) {
    if (ingestedDocs) text = "Please review the attached document(s).";
    else {
      toast("document ingest failed: " + ((ingestErr && ingestErr.message) || ingestErr || "unknown error"), "bad");
      _asstSetStatus("error", "status-bad");
      resetSend();
      return;
    }
  } else if (ingestErr) {
    toast("documents failed to ingest — sending the rest: " + (ingestErr.message || ingestErr), "bad");
  }
  const images = [...(_asst.images || [])];
  const userText = text || (capability === "vision" ? "[image]" : "");
  _asst.lastSend = { rawText: text, userContent: userText, images: [...images] };
  const userMsg = { role: "user", content: userText };
  if (images.length) userMsg.images = images;
  _asst.history.push(userMsg);
  _asstRenderHistory();
  await _asstSaveHistory();
  if (input) { input.value = ""; _asstAutoGrow(); }
  _asst.audio = null; _asst.images = []; _asstRenderAttachments();

  _asst.followStream = true;
  const holder = document.createElement("div");
  holder.className = "chat-msg chat-assistant";
  _asstStartThinking();
  holder.innerHTML = _asstThinkingHtml();
  $("#asst-log").appendChild(holder);
  $("#asst-log").scrollTop = $("#asst-log").scrollHeight;

  const body = {
    model, capability,
    decision_model: $("#asst-decision")?.value || "",
    agent: $("#asst-agent")?.value || "",
    backend: turnBackend,
    harness_model: turnHarnessModel,
    messages: _asst.history
      .filter(m => m.role !== "assistant" || String(m.content || "").trim())
      .map(m => ({ role: m.role, content: m.content })),
    system_prompt: $("#asst-system")?.value || "",
    images,
    skills: _asstSelectedSkills(),
    mcp_servers: _asstSelectedMcp(),
    plugin_tools: _asstSelectedPluginTools(),
    terminal_enabled: !!$("#asst-terminal-toggle")?.checked,
    collection: memColl,
    embedding_model: memEmbed,
    memory_k: 4,
    pinned_docs: (_asst.pinnedDocs || []).map(d => d.doc_id),
    chat_id: _asst.chatId || "",
  };

  _asstSetStatus("generating…", "status-warn");
  let full = "", reasoning = "", usedModel = "";
  let lastSeq = 0;
  let streamSkel = null, renderRaf = 0;
  let recalled = [], toolTrace = [];
  // Function scope (not inside the try) so the Stop/catch path can rebuild
  // the partial transcript from it instead of throwing a ReferenceError.
  let timeline = [], tlText = null;
  let memHtml = () => "";
  const t0 = performance.now();
  try {
    if (_asst.stopRequested) {
      const err = new Error("stopped");
      err.name = "AbortError";
      throw err;
    }
    _asst.requestActive = true;
    _asstSetStop("enabled");
    const res = await fetch("/api/assistant/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: _asst.abort ? _asst.abort.signal : undefined,
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(d.detail || res.statusText);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    // One ordered timeline is the source of truth for the final transcript.
    // Tool rows may still be patched in place while streaming, but their
    // position is fixed here by the server-assigned event order.
    timeline = []; tlText = null;
    const pushTextDelta = (t) => {
      if (!t) return;
      if (!tlText) {
        tlText = { kind: "text", text: "" };
        timeline.push(tlText);
      }
      tlText.text += t;
    };
    const pushToolSegment = (row) => {
      tlText = null;
      timeline.push({ kind: "tool", row });
    };
    let lastMemSig = "";
    const memSig = () => recalled.map(h =>
      `${h.source || ""}|${h.chunk_index ?? ""}|${String(h.text || h.context || "").slice(0, 80)}`).join("~");
    memHtml = () => recalled.length
      ? `<details class="hint" style="margin-bottom:6px"><summary>Recalled ${recalled.length} chunk(s)</summary>${recalled.map(h => {
          let where = h.source || "";
          if (h.chunk_index != null) where += ` · chunk ${h.chunk_index + 1}/${h.chunk_count || "?"}`;
          if (h.headings && h.headings.length) where += " · " + h.headings.join(" › ");
          const body = String(h.context || h.text || "").slice(0, 700);
          const doc = h.doc_id ? ` <span class="hint">(doc ${escHtml(h.doc_id)})</span>` : "";
          return `<div style="margin:2px 0"><b>${escHtml(where)}</b> — ${escHtml(body)}${doc}</div>`;
        }).join("")}</details>`
      : "";

    // Live blocks are appended in true stream order. Tool calls stay in one
    // group only while nothing (text or thinking) separates them.
    const live = {
      body: null, mem: null,
      reasonEl: null, reasonMd: null, reasonEntry: null,
      toolGroup: null, toolList: null, groupRows: [], rowRec: new Map(),
      answerEl: null, answerMd: null, answerEntry: null,
    };
    const ensureBody = () => {
      if (live.body) return;
      holder.innerHTML = "";
      const body = document.createElement("div");
      body.className = "asst-stream-body";
      const mem = document.createElement("div");
      body.appendChild(mem);
      holder.appendChild(body);
      live.body = body;
      live.mem = mem;
    };
    const toolHtml = () => _asstToolTraceHtml(toolTrace, { open: false });
    const closeTools = () => { live.toolGroup = null; live.toolList = null; live.groupRows = []; };
    const closeAnswer = () => { live.answerEl = null; live.answerMd = null; live.answerEntry = null; };
    const closeReason = () => { live.reasonEl = null; live.reasonMd = null; live.reasonEntry = null; };
    const startReason = () => {
      ensureBody(); closeTools(); closeAnswer();
      const el = document.createElement("details");
      el.className = "chat-reasoning asst-fade-in";
      el.open = false;
      el.innerHTML = '<summary>Thinking…</summary><div class="chat-reasoning-body"></div>';
      const body = el.querySelector(".chat-reasoning-body");
      const md = document.createElement("div");
      md.className = "md-block asst-think-block";
      body.appendChild(md);
      live.body.appendChild(el);
      live.reasonEl = el; live.reasonMd = md;
      const entry = { kind: "reasoning", text: "", md };
      timeline.push(entry);
      live.reasonEntry = entry;
      return entry;
    };
    const startAnswer = () => {
      ensureBody(); closeTools(); closeReason();
      const wrap = document.createElement("div");
      wrap.className = "chat-answer";
      const md = document.createElement("div");
      md.className = "md-block asst-stream-md asst-streaming";
      wrap.appendChild(md);
      live.body.appendChild(wrap);
      live.answerEl = wrap; live.answerMd = md;
      const entry = { kind: "text", text: "", md, el: wrap,
                      rawRendered: 0, rawCarry: "" };
      timeline.push(entry);
      live.answerEntry = entry;
      return entry;
    };
    const groupState = () => {
      const metas = live.groupRows.map(_asstToolMeta);
      const running = metas.some(m => m.running);
      const failedCount = metas.filter(m => m.failed).length;
      const failed = !running && failedCount > 0 &&
        (failedCount === metas.length ||
         (metas.length > 0 && metas[metas.length - 1].failed));
      return { metas, running, failed,
               warn: !running && !failed ? failedCount : 0 };
    };
    const syncGroupHeader = () => {
      if (!live.toolGroup) return;
      const { metas, running, failed, warn } = groupState();
      live.toolGroup.classList.toggle("running", running);
      live.toolGroup.classList.toggle("failed", failed);
      live.toolGroup.classList.toggle("done", !running && !failed);
      live.toolGroup._title.textContent =
        `${metas.length} tool call${metas.length === 1 ? "" : "s"}`;
      live.toolGroup._names.textContent = _asstToolGroupLabel(metas);
      live.toolGroup._state.innerHTML =
        _asstToolStateHtml({ running, failed, warn });
      const stateName = running ? "running" : (failed ? "failed" : "done");
      if (live.groupStateName === "running" && stateName === "done") {
        live.toolGroup.classList.add("asst-batch-done");
        setTimeout(() => live.toolGroup?.classList.remove("asst-batch-done"), 700);
      }
      live.groupStateName = stateName;
    };
    const ensureToolGroup = () => {
      ensureBody(); closeAnswer(); closeReason();
      if (live.toolGroup) return;
      const el = document.createElement("details");
      el.className = "asst-tool-batch asst-trace-in";
      el.open = false;
      el.innerHTML = '<summary><span class="asst-tool-caret">▸</span>' +
        '<span class="asst-tool-batch-title"></span>' +
        '<span class="asst-tool-batch-names"></span>' +
        '<span class="asst-tool-batch-state"></span></summary>' +
        '<div class="asst-tool-batch-list"></div>';
      live.body.appendChild(el);
      el._title = el.querySelector(".asst-tool-batch-title");
      el._names = el.querySelector(".asst-tool-batch-names");
      el._state = el.querySelector(".asst-tool-batch-state");
      live.toolGroup = el;
      live.toolList = el.querySelector(".asst-tool-batch-list");
      live.groupRows = [];
      live.groupStateName = "";
    };
    const updateToolRow = (rec, m) => {
      if (!rec) return;
      rec.el.classList.toggle("running", m.running);
      rec.el.classList.toggle("queued", m.queued);
      rec.el.classList.toggle("failed", !m.running && !m.queued && m.failed);
      rec.el.classList.toggle("done", !m.running && !m.queued && !m.failed);
      if (rec.lastStatus !== m.status) {
        rec.lastStatus = m.status;
        if (m.status === "done") {
          rec.el.classList.add("asst-line-done");
          setTimeout(() => rec.el.classList.remove("asst-line-done"), 550);
        }
      }
      rec.name.textContent = m.name;
      if (rec.argSig !== m.args) {
        rec.argSig = m.args;
        rec.code.hidden = !m.args;
        rec.code.textContent = m.args;
      }
      const sig = m.status + "|" + m.output;
      if (rec.sig !== sig) {
        rec.sig = sig;
        rec.state.innerHTML = _asstToolStateHtml(m);
        rec.body.innerHTML = m.running
          ? '<div class="hint asst-tool-running">running…</div>'
          : (m.output ? `<pre>${escHtml(m.output.slice(0, 4000))}</pre>` : "");
      }
    };
    const addToolRow = (row) => {
      ensureToolGroup();
      const el = document.createElement("details");
      el.className = "asst-tool-line asst-row-in asst-live-row";
      el.style.setProperty("--i", String(Math.min(live.groupRows.length, 8)));
      el.innerHTML = '<summary><span class="asst-tool-name"></span>' +
        '<code hidden></code><span class="asst-tool-state"></span></summary>' +
        '<div class="asst-tool-body"></div>';
      live.toolList.appendChild(el);
      const rec = {
        el, name: el.querySelector(".asst-tool-name"),
        code: el.querySelector("code"), state: el.querySelector(".asst-tool-state"),
        body: el.querySelector(".asst-tool-body"), argSig: null, sig: null,
      };
      live.rowRec.set(row, rec);
      live.groupRows.push(row);
      setTimeout(() => el.classList.remove("asst-row-in"), 320);
      updateToolRow(rec, _asstToolMeta(row));
      syncGroupHeader();
    };
    const refreshToolRow = (row) => {
      const rec = live.rowRec.get(row);
      if (!rec || !live.groupRows.includes(row)) { addToolRow(row); return; }
      updateToolRow(rec, _asstToolMeta(row));
      syncGroupHeader();
    };
    const appendStreamWords = (entry, text) => {
      if (text.length < (entry.rawRendered || 0)) {
        entry.rawRendered = 0;
        entry.rawCarry = "";
        entry.md.innerHTML = "";
      }
      if (text.length === (entry.rawRendered || 0)) return;
      let chunk = (entry.rawCarry || "") + text.slice(entry.rawRendered || 0);
      entry.rawRendered = text.length;
      const cut = Math.max(chunk.lastIndexOf(" "), chunk.lastIndexOf("\n"));
      if (cut < 0 && chunk.length < 80) { entry.rawCarry = chunk; return; }
      const emit = cut >= 0 ? chunk.slice(0, cut + 1) : chunk;
      entry.rawCarry = cut >= 0 ? chunk.slice(cut + 1) : "";
      let wordIndex = 0;
      for (const part of (emit.match(/\s+|\S+/g) || [])) {
        if (/^\s+$/.test(part)) {
          entry.md.appendChild(document.createTextNode(part));
        } else {
          const span = document.createElement("span");
          span.className = "asst-word-in";
          span.style.animationDelay = Math.min(wordIndex++ * 12, 180) + "ms";
          span.textContent = part;
          entry.md.appendChild(span);
        }
      }
    };
    const doRender = () => {
      renderRaf = 0;
      const logEl = $("#asst-log");
      ensureBody();
      const ms = memSig();
      if (ms !== lastMemSig) { lastMemSig = ms; live.mem.innerHTML = memHtml(); }
      if (live.reasonEntry) {
        const re = live.reasonEntry;
        const rt = String(re.text || "");
        if (rt.length !== (re.plainLen || 0)) {
          if (rt.length < (re.plainLen || 0)) {
            re.md.textContent = rt;
          } else {
            re.md.appendChild(
              document.createTextNode(rt.slice(re.plainLen || 0)));
          }
          re.plainLen = rt.length;
        }
      }
      if (live.answerEntry) {
        // Render markdown while streaming, not only at the end. Reparse on a
        // small length/time threshold so headings, lists, and paragraphs are
        // readable mid-stream without parsing on every animation frame.
        const entry = live.answerEntry;
        const txt = String(entry.text || "");
        const nowMs = performance.now();
        // Streaming: append plain text as it arrives (no whole-block
        // re-render). This never duplicates/drops text or reflows the code
        // box; the final highlighted markdown render happens on completion.
        if (txt.length !== (entry.plainLen || 0)) {
          if (txt.length < (entry.plainLen || 0)) {
            entry.md.textContent = txt;
          } else {
            entry.md.appendChild(
              document.createTextNode(txt.slice(entry.plainLen || 0)));
          }
          entry.plainLen = txt.length;
        }
        holder.classList.remove("thinking");
        holder.classList.add("answering");
      } else if (live.reasonEntry) {
        holder.classList.add("thinking");
      }
      if (_asst.followStream !== false) logEl.scrollTop = logEl.scrollHeight;
    };
    const render = () => {
      if (renderRaf) return;
      renderRaf = requestAnimationFrame(doRender);
    };
    let sawDone = false;
    const consumeLine = (ln) => {
      const t = String(ln || "").trim();
      if (!t.startsWith("data:")) return;
      const payload = t.slice(5).trim();
      if (!payload) return;
      if (payload === "[DONE]") { sawDone = true; return; }
      let ev; try { ev = JSON.parse(payload); } catch (_) { return; }
      if (typeof ev.seq === "number") {
        if (ev.seq <= lastSeq) return;
        lastSeq = ev.seq;
      }
      if (ev.error) throw new Error(ev.error);
      if (ev.ask_user) { _asstShowQuestion(ev.ask_user); return; }
      if (ev.model_info) { usedModel = String(ev.model_info.id || ""); return; }
      if (ev.usage) {
        const picked = _asstSelectedHarness();
        const backend = String(ev.usage.backend || "")
          || (picked ? picked.id : String(_asstHarnessBackend || ""));
        if (backend && backend !== "farm") {
          const prev = _asstHarnessUsage[backend] || {};
          _asstHarnessUsage[backend] = Object.assign({}, prev, ev.usage, {
            backend,
            model: usedModel || String(ev.usage.model || "")
              || String(prev.model || "") || (picked ? picked.model : ""),
            ts: Date.now(),
          });
          _asstSaveHarnessUsage();
          _usageRenderSelected();
          const um = $("#usage-modal");
          if (um && !um.classList.contains("hidden")) _usageRenderDetail(_usageData);
        }
        return;
      }
      if (ev.agents_wait) {
        _asstSetStatus("waiting for sub-agents…", "status-warn");
        return;
      }
      if (ev.reasoning_start) {
        if (String(reasoning || "").trim()) reasoning += _ASST_THINK_SEP;
        startReason();
        return;
      }
      if (ev.reasoning_done) {
        if (live.reasonEntry) {
          try { live.reasonMd.innerHTML =
            _asstReasoningBodyHtml(live.reasonEntry.text); } catch (_) {}
        }
        closeReason(); return;
      }
      if (ev.todos) {
        const cid = ev.todos.chat_id || "";
        if (!cid || cid === (_asst.chatId || "")) {
          _asstTodos = _asstMergeTodos(_asstTodos, ev.todos.todos || []);
          _asstRenderTodos();
        }
        return;
      }
      if (Array.isArray(ev.memory)) { recalled = ev.memory; render(); return; }
      if (ev.tool_call_delta) {
        const d = ev.tool_call_delta;
        let row = toolTrace.find(t => t.output == null &&
          ((d.id && t.streamId === d.id) ||
           (d.index != null && t.streamIndex === d.index)));
        if (!row) {
          row = { name: d.name || "tool", args: {}, rawArgs: "",
                  output: null, streamId: d.id || "", streamIndex: d.index,
                  status: "queued" };
          toolTrace.push(row);
          pushToolSegment(row);
          addToolRow(row);
        }
        if (d.name) row.name = d.name;
        if (d.id) row.streamId = d.id;
        row.rawArgs = d.arguments || "";
        refreshToolRow(row);
        render(); return;
      }
      if (ev.tool_call) {
        const tc = ev.tool_call;
        let row = (tc.id && toolTrace.find(t => t.streamId === tc.id))
          || toolTrace.find(t => t.output == null &&
             (tc.index != null && t.streamIndex === tc.index));
        if (!row) {
          row = { name: tc.name || "tool", args: {}, rawArgs: "",
                  output: null, streamId: tc.id || "", streamIndex: tc.index,
                  status: "pending" };
          toolTrace.push(row);
          pushToolSegment(row);
          addToolRow(row);
        }
        if (tc.name) row.name = tc.name;
        if (tc.arguments && typeof tc.arguments === "object") row.args = tc.arguments;
        row.rawArgs = "";
        // Backend executes tool calls one at a time. Only the call just
        // announced may be running; everything else still waiting is queued.
        toolTrace.forEach(t => {
          if (t !== row && t.output == null &&
              !["completed", "failed", "error"].includes(String(t.status || "").toLowerCase())) {
            t.status = "queued";
          }
        });
        row.status = "running";
        refreshToolRow(row);
        render(); return;
      }
      if (ev.tool_update) {
        const u = ev.tool_update || {};
        let row = u.id ? toolTrace.find(t => t.streamId === u.id) : null;
        if (!row) {
          row = { name: u.name || "tool", args: {}, rawArgs: "", output: null,
                  streamId: u.id || "", status: u.status || "pending" };
          toolTrace.push(row);
          pushToolSegment(row);
          addToolRow(row);
        }
        if (u.name) row.name = u.name;
        if (u.arguments && typeof u.arguments === "object"
            && Object.keys(u.arguments).length) {
          row.args = u.arguments;
          row.rawArgs = "";
        }
        if (u.status) {
          const st = String(u.status).toLowerCase();
          row.status = st === "pending" ? "queued" : st;
        }
        if (u.output != null && u.output !== "" && u.output !== "[]") {
          row.output = typeof u.output === "string" ? u.output : JSON.stringify(u.output);
        }
        const st = String(row.status || "").toLowerCase();
        if (["completed", "failed", "error"].includes(st) && row.output == null) {
          row.output = "";
        }
        refreshToolRow(row);
        render(); return;
      }
      if (ev.tool_result) {
        const tr = ev.tool_result;
        const byId = tr.id ? toolTrace.find(t => t.streamId === tr.id && t.output == null) : null;
        const row = byId || [...toolTrace].reverse().find(t => t.name === tr.name && t.output == null);
        if (row) {
          row.output = tr.output || "";
          row.status = "completed";
          refreshToolRow(row);
        } else {
          const orphan = { name: ev.tool_result.name || "tool", args: {}, output: ev.tool_result.output || "" };
          toolTrace.push(orphan);
          pushToolSegment(orphan);
          addToolRow(orphan);
        }
        if (["spawn_agents", "wait_agents", "cancel_agent"].includes(ev.tool_result.name)) {
          _asstLoadAgents();
        }
        render(); return;
      }
      // OpenAI/llama.cpp SSE contract: text arrives in delta.content;
      // the terminal finish chunk has an empty delta, then [DONE].
      const d = (ev.choices && ev.choices[0] && ev.choices[0].delta) || {};
      const rd = (typeof d.reasoning_content === "string" && d.reasoning_content)
        || (typeof d.reasoning === "string" ? d.reasoning : "");
      let cc = d.content;
      if (Array.isArray(cc)) {
        cc = cc.map(x => (x && typeof x === "object") ? (x.text || "") : String(x)).join("");
      }
      if (rd) {
        reasoning += rd;
        if (!live.reasonEntry) startReason();
        live.reasonEntry.text += rd;
      }
      if (cc) {
        full += cc;
        if (!live.answerEntry) startAnswer();
        live.answerEntry.text += cc;
        _asstTtsStream(cc);          // speak complete sentences as they arrive
      }
      if (cc || rd) render();
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const ln of lines) consumeLine(ln);
    }
    buf += dec.decode();
    if (buf.trim()) consumeLine(buf);
    if (!sawDone && !_asst.stopRequested) {
      throw new Error("response interrupted — the connection dropped before completion");
    }
    // The SSE turn is over, so no tool can still be running. Close any row
    // whose result event was lost or never emitted.
    toolTrace.forEach((t) => {
      if (t.output == null) t.output = "[finished — no output returned]";
      refreshToolRow(t);
    });
    const segments = timeline.map(e => e.kind === "tool"
      ? { type: "tool", row: e.row }
      : e.kind === "reasoning"
        ? { type: "reasoning", text: e.text }
        : { type: "text", text: e.text });
    if (!full && !reasoning) full = "The model returned no text. Retry the message or switch models.";
    // Flush the last coalesced delta before tearing down the RAF handle. A
    // pending frame used to be cancelled here, dropping the final paragraph.
    if (renderRaf) { cancelAnimationFrame(renderRaf); renderRaf = 0; }
    doRender();
    // The persisted segments are the canonical transcript. Rebuild the final
    // live DOM from them so it is byte-for-byte the same view a refresh shows;
    // this also prevents any live-only duplicate/legacy tool blocks.
    const finalAnswer = full
      ? _asstAnswerHtml(full)
      : (reasoning ? '<p class="hint">No final text was returned.</p>'
                   : _asstAnswerHtml(full));
    holder.innerHTML = memHtml() + (segments.length
      ? _asstSegmentsHtml(segments)
      : ((reasoning ? _asstReasoningHtml(reasoning) : "") +
         `<div class="chat-answer">${finalAnswer}</div>`));
    holder.classList.remove("thinking");
    holder.classList.add("answering");
    renderMermaidIn(holder);
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    let displayModel = model;
    if (usedModel) {
      // The external harness reported the model it actually used; show that
      // even when the picker is stale, instead of the farm model label.
      const def = (_asstHarnessBackends || []).find(d =>
        (d.models || []).some(x => String(x.value) === usedModel
          || String(x.name || "").toLowerCase() === usedModel.toLowerCase()));
      let mname = usedModel;
      const hit = def && (def.models || []).find(x => String(x.value) === usedModel
        || String(x.name || "").toLowerCase() === usedModel.toLowerCase());
      if (hit) mname = hit.name || hit.value;
      displayModel = (def ? (def.label || def.id) : "Cloud harness") + " · " + mname;
    } else if (_isHarness) {
      const def = (_asstHarnessBackends || []).find(d => d.id === harnessBackend);
      let mname = "";
      if (harnessModel) {
        const hit = (def && def.models || []).find(x => String(x.value) === harnessModel);
        mname = hit ? (hit.name || hit.value) : harnessModel;
      }
      displayModel = (def ? (def.label || def.id) : harnessBackend)
        + (mname ? " · " + mname : " · Auto");
    }
    const meta = document.createElement("div");
    meta.className = "chat-meta";
    meta.textContent = `${displayModel} · ${secs}s`;
    holder.appendChild(meta);
    const segPayload = segments.map(seg => seg.type === "tool"
      ? { type: "tool", name: (seg.row && seg.row.name) || "tool",
          args: (seg.row && (seg.row.rawArgs || seg.row.args)) || "",
          output: String((seg.row && seg.row.output) || "").slice(0, 8000) }
      : { type: seg.type, text: String(seg.text || "") });
    _asst.history.push({ role: "assistant", content: full,
                         ...(reasoning ? { reasoning } : {}),
                         ...(toolTrace.length ? { tools: toolTrace.map(t => ({
                           name: t.name || "tool", args: t.args || {},
                           output: String(t.output || "").slice(0, 8000),
                         })) } : {}),
                         ...(segPayload.length ? { segments: segPayload } : {}) });
    _asstSaveHistory();
    // Read-aloud: speak the finished reply. Enqueued only after the turn
    // lands, so a stopped or failed turn never speaks. Some reasoning models
    // stream the whole answer in the thinking channel with empty content;
    // fall back to it rather than going silent.
    _asstTtsStreamFlush();
    if (!_asstTts.streamed) {
      try { _asstTtsSay(full || reasoning); } catch (_) {}
    }
    _asst.lastSend = null;
    _asst.lastFailed = null;
    _asst.streamRetry = 0;
    await _asstLoadAgents(true).catch(() => {});
    if (_asstChatAgentsRunning()) {
      _asstSetStatus("sub-agents running…", "status-warn");
      _asstWatchChatAgents();
    } else {
      _asstSetStatus("ready", "status-ok");
    }
  } catch (e) {
    if (renderRaf) { cancelAnimationFrame(renderRaf); renderRaf = 0; }
    toolTrace.forEach((t) => {
      if (t.output == null) t.output = "[stopped before result]";
    });
    const stopped = _asst.stopRequested || e?.name === "AbortError" ||
      /abort/i.test(String(e?.message || e));
    if (stopped) {
      // Rebuild from the live timeline. `segments` is declared inside the try
      // (after the stream), so it is NOT in scope in catch — referencing it
      // threw and silently skipped the save, losing the partial answer on
      // reload. Build it here from the function-scoped `timeline` instead.
      const segs = timeline.map(e => e.kind === "tool"
        ? { type: "tool", row: e.row }
        : e.kind === "reasoning"
          ? { type: "reasoning", text: e.text }
          : { type: "text", text: e.text });
      holder.innerHTML = memHtml() + (segs.length
        ? _asstSegmentsHtml(segs)
        : ((reasoning
            ? `<details class="chat-reasoning"><summary>Thinking…</summary><div class="chat-reasoning-body">${assistantMd(reasoning)}</div></details>`
            : "") + `<div class="chat-answer">${_asstAnswerHtml(full || "_(stopped)_")}</div>`));
      renderMermaidIn(holder);
      if (full || reasoning || segs.length) {
        const segPayload = segs.map(seg => seg.type === "tool"
          ? { type: "tool", name: (seg.row && seg.row.name) || "tool",
              args: (seg.row && (seg.row.rawArgs || seg.row.args)) || "",
              output: String((seg.row && seg.row.output) || "").slice(0, 8000) }
          : { type: seg.type, text: String(seg.text || "") });
        _asst.history.push({ role: "assistant", content: full,
                             ...(reasoning ? { reasoning } : {}),
                             ...(toolTrace.length ? { tools: toolTrace.map(t => ({
                               name: t.name || "tool", args: t.args || {},
                               output: String(t.output || "").slice(0, 8000),
                             })) } : {}),
                             ...(segPayload.length ? { segments: segPayload } : {}) });
        await _asstSaveHistory();
      }
      _asstSetStatus("stopped", "status-warn");
    } else {
      const msg = (e && e.message) ? String(e.message) : String(e || "request failed");
      const stack = (e && e.stack) ? String(e.stack) : msg;
      _asst.lastFailed = _asst.lastSend;
      const retryable = /interrupted|connection|network|fetch|unexpected|timeout|temporar/i.test(msg);
      if (_asst.lastSend && retryable && _asst.streamRetry < 5 && !toolTrace.length) {
        _asst.streamRetry++;
        const attempt = _asst.streamRetry;
        const delay = Math.min(30000, 1500 * (2 ** (attempt - 1))) +
          Math.floor(Math.random() * 400);
        _asstSetStatus(`reconnecting… ${attempt}/5`, "status-warn");
        holder.innerHTML = `<p class="hint">Connection dropped — retrying ${attempt}/5 in ${(delay / 1000).toFixed(1)}s…</p>`;
        _asst.retryTimer = setTimeout(() => {
          _asst.retryTimer = null;
          _asstRetrySend(_asst.lastFailed, true);
        }, delay);
        return;
      }
      holder.innerHTML =
        `<div class="chat-err-card" style="border:1px solid var(--bad,#d05);border-radius:10px;padding:10px 12px">` +
        `<p class="status-bad" style="margin:0 0 8px"><b>Request failed.</b> ${escHtml(msg)}</p>` +
        `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">` +
        (_asst.lastFailed ? `<button type="button" class="small" data-asst-retry>Retry</button>` : "") +
        `<button type="button" class="small" data-asst-err-details>Details</button>` +
        `</div>` +
        `<pre class="chat-err-details" hidden style="white-space:pre-wrap;margin:8px 0 0;font-size:11px;opacity:.75">${escHtml(stack)}</pre>` +
        `</div>`;
      _asstSetStatus("error", "status-bad");
      toast(msg, "bad");
    }
  } finally {
    const stopped = _asst.stopRequested;
    if (renderRaf) { cancelAnimationFrame(renderRaf); renderRaf = 0; }
    _asstAskClose();
    _asstStopThinking();
    _asst.abort = null;
    _asst.stopRequested = false;
    _asst.requestActive = false;
    _asstSetStop("hidden");
    _asst.busy = false;
    if (sendBtn) sendBtn.disabled = false;
    if (!$("#asst-side-artifacts")?.hidden) _asstLoadArtifacts();
    if (!stopped && navigator.onLine && (_asst.outbox || []).length) {
      setTimeout(() => { _asstOutboxFlush().catch(() => {}); }, 250);
    }
  }
}

async function _asstRetrySend(info, auto = false) {
  if (!info) return;
  if (!auto) {
    _asst.streamRetry = 0;
    if (_asst.retryTimer) {
      clearTimeout(_asst.retryTimer);
      _asst.retryTimer = null;
    }
  }
  const content = info.userContent;
  // Remove the failed turn's user message (and any empty assistant shell) so
  // the retry doesn't duplicate history.
  for (let i = _asst.history.length - 1; i >= 0; i--) {
    const m = _asst.history[i];
    if (m.role === "assistant") {
      _asst.history.splice(i, 1);
      continue;
    }
    if (m.role === "user" && m.content === content) {
      _asst.history.splice(i, 1);
      break;
    }
    break;
  }
  _asst.lastFailed = null;
  _asstRenderHistory();
  try { await _asstSaveHistory(); } catch (_) {}
  _asst.images = Array.isArray(info.images) ? [...info.images] : [];
  _asstRenderAttachments();
  const input = $("#asst-input");
  if (input) {
    input.value = info.rawText || "";
    _asstAutoGrow();
    input.focus();
  }
  await asstSend({ retry: true });
}

async function _asstEnsureDocContext(docIds) {
  const ids = (docIds || (_asst.pinnedDocs || []).map(d => d.doc_id))
    .map(x => String(x || "")).filter(Boolean);
  if (!ids.length) return false;
  const sel = $("#asst-collection")?.value || "";
  if (!sel) return false;
  const covered = _asst.history.some(m =>
    m.role === "system" &&
    String(m.content || "").startsWith("[farm-doc-context]") &&
    ids.every(id => String(m.content || "").includes(id)));
  if (covered) return true;
  try {
    const ctx = await api("POST", "/api/assistant/docs/context", {
      collection: sel, doc_ids: ids,
    });
    if (!ctx || !ctx.text) return false;
    _asst.history.push({
      role: "system",
      content: "[farm-doc-context] " + ids.join(",") + "\n" + ctx.text,
    });
    await _asstSaveHistory();
    return true;
  } catch (_) {
    return false;
  }
}

async function _asstIngestDocs(quiet = false) {
  if (!_asst.docs.length) return null;
  const c = _asst.cfg || {};
  if (!c.memory_available) throw new Error("Memory is disabled — " + (c.memory_reason || "Qdrant not available"));
  const sel = $("#asst-collection")?.value || "";
  const model = $("#asst-embed")?.value || "";
  if (!sel) throw new Error("Pick a memory collection in Settings → Memory");
  if (!model) throw new Error("Pick an embedding model in Settings → Models");
  _asstSetStatus("ingesting documents…", "status-warn");
  const files = [];
  for (const f of _asst.docs) files.push({ filename: f.name, data_b64: await _fileB64(f) });
  const r = await api("POST", "/api/assistant/ingest", { collection: sel, model, files });
  _asst.docs = [];
  for (const d of (r.documents || [])) {
    if (!d || !d.doc_id) continue;
    if (!_asst.pinnedDocs.some(x => x.doc_id === d.doc_id)) {
      _asst.pinnedDocs.push({
        doc_id: d.doc_id,
        title: d.title || d.source || d.doc_id,
        chunks: d.chunks || 0,
      });
    }
  }
  _asstRenderAttachments();
  const newIds = (r.documents || []).map(d => d.doc_id).filter(Boolean);
  if (newIds.length) await _asstEnsureDocContext(newIds);
  _asstSetStatus("ready", "status-ok");
  toast(`Ingested ${r.upserted} chunks into ${r.collection} — attached once to this chat's context`, "ok");
  if (!quiet && (r.documents || []).length) {
    _asstAddMessage("assistant",
      "📄 **Added to this chat's context:** " +
      (r.documents || []).map(d => d.title || d.source || d.doc_id).join(", ") +
      ". Ask me anything about it (e.g. \"summarize this\").");
  }
  return r;
}

on("#asst-loading-retry", "click", () => { _asst.loaded = false; loadAssistant(); });
on("#asst-send", "click", asstSend);
on("#asst-input", "keydown", (e) => {
  if (e.key === "Escape") {
    // Esc stops the active turn without touching the input or history.
    const b = $("#asst-stop-btn");
    if (_asst.busy && _asst.requestActive && b) {
      e.preventDefault();
      b.click();
    }
    return;
  }
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    asstSend();
  }
});
on("#asst-stop-btn", "click", () => {
  if (_asst.retryTimer) {
    clearTimeout(_asst.retryTimer);
    _asst.retryTimer = null;
  }
  _asst.streamRetry = 0;
  if (!_asst.busy || !_asst.requestActive) return;
  _asst.stopRequested = true;
  _asstAskClose();
  // Stopping the turn also stops the read-aloud queue.
  try { _asstTtsStop(); } catch (_) {}
  try { _asst.abort?.abort(); } catch (_) {}
  // Also cancel sub-agents and close their upstream Ollama streams. Ollama
  // has no cancel API, so aborting each request is the terminate signal.
  try {
    fetch("/api/assistant/stop", {
      method: "POST", credentials: "include", keepalive: true,
      headers: _addonsAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ chat_id: _asst.chatId || "" }),
    }).catch(() => {});
  } catch (_) {}
  toast("Stopping…", "ok");
});
on("#asst-chat-search", "input", () => {
  _asst.chatFilter = ($("#asst-chat-search")?.value || "").trim();
  _asstListState.chats.page = 1;
  _asstListState.chats.manual = false;
  _asstRenderChatList();
});
on("#asst-artifacts-search", "input", () => {
  _asstListQuery.artifacts = ($("#asst-artifacts-search")?.value || "").trim();
  _asstListState.artifacts.page = 1;
  _asstListState.artifacts.manual = false;
  _asstRenderArtifacts();
});
on("#asst-agent-search", "input", () => {
  _asstListQuery.agents = ($("#asst-agent-search")?.value || "").trim();
  _asstListState.agents.page = 1;
  _asstListState.agents.manual = false;
  _asstRenderAgents();
});
on("#asst-auto-search", "input", () => {
  _asstListQuery.automations = ($("#asst-auto-search")?.value || "").trim();
  _asstListState.automations.page = 1;
  _asstListState.automations.manual = false;
  _asstRenderAutomations();
});
on("#asst-input", "input", () => { _asstAutoGrow(); _asstCommandMenu(); });
window.addEventListener("online", _asstOutboxRender);
window.addEventListener("offline", _asstOutboxRender);
_asstOutboxRender();
on("#asst-input", "blur", () => setTimeout(() => { $("#asst-command-menu")?.setAttribute("hidden", ""); }, 120));
document.querySelectorAll("[data-asst-side]").forEach(b => {
  b.addEventListener("click", () => _asstSideTab(b.dataset.asstSide));
});
_asstInitSide();
on("#asst-chat-new", "click", _asstNewChat);
on("#asst-chat-select-toggle", "click", () => {
  _asstChatSelectMode = !_asstChatSelectMode;
  if (!_asstChatSelectMode) _asstChatSel.clear();
  _asstRenderChatList();
});
on("#asst-chat-select-all", "click", _asstSelectAllVisibleChats);

on("#asst-chat-refresh", "click", _asstRefreshChatList);
on("#asst-notif-btn", "click", _asstOpenNotifications);
on("#asst-tasks-refresh", "click", _asstLoadTodos);
on("#asst-auto-refresh", "click", _asstLoadAutomations);
on("#asst-auto-new", "click", () => _asstAutoOpen(null));
on("#asst-auto-close", "click", _asstAutoClose);
on("#asst-auto-backdrop", "click", _asstAutoClose);
on("#asst-auto-trigger", "change", _asstAutoSyncFields);
on("#asst-auto-target", "change", _asstAutoSyncFields);
on("#asst-auto-harness", "change", () => {
  const id = $("#asst-auto-harness")?.value || "";
  const h = ((_asst.cfg || {}).desktop_agent_harnesses || [])
    .find(x => x.id === id);
  if (h && h.workspace) $("#asst-auto-workspace").value = h.workspace;
});
on("#asst-auto-save", "click", _asstSaveAutomation);
on("#asst-artifacts-refresh", "click", _asstLoadArtifacts);
on("#asst-artifacts-select-toggle", "click", () => {
  _asstArtifactSelectMode = !_asstArtifactSelectMode;
  if (!_asstArtifactSelectMode) _asstArtifactSel.clear();
  document.querySelectorAll("[data-artifact-row]").forEach(r => {
    _asstArtifactPaintRow(r, _asstArtifactSel.has(r.dataset.artifactRow));
  });
  _asstArtifactUpdateBulk();
});
on("#asst-artifacts-select-all", "click", () => {
  const q = String(_asstListQuery.artifacts || "").toLowerCase();
  const rows = _asstArtifactRows.filter(a =>
    _asstMatches([a.path, a.source].join(" "), q));
  _asstArtifactSelectMode = true;
  _asstArtifactSel = new Set(rows.map(a => a.key || a.path));
  document.querySelectorAll("[data-artifact-row]").forEach(r => {
    _asstArtifactPaintRow(r, _asstArtifactSel.has(r.dataset.artifactRow));
  });
  _asstArtifactUpdateBulk();
});
on("#asst-artifacts-download", "click", _asstDownloadSelectedArtifacts);
on("#asst-artifacts-delete", "click", () => _asstDeleteArtifacts(_asstArtifactSelectedPaths()));
on("#asst-chat-undo", "click", _asstUndoChat);
on("#asst-chat-fork", "click", _asstForkChat);
on("#asst-chat-export", "click", () => {
  if (_asstChatSelectMode && _asstChatSel.size) _asstExportSelectedChats();
  else _asstExportChat();
});
on("#asst-chat-import", "click", () => $("#asst-chat-import-file")?.click());
on("#asst-chat-import-file", "change", (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  _asstImportChat(f);
});
on("#asst-chat-clear", "click", _asstClearChat);
on("#asst-chat-delete", "click", () => {
  if (_asstChatSelectMode && _asstChatSel.size) _asstDeleteSelectedChats();
  else _asstDeleteChat();
});
on("#asst-plus-btn", "click", () => $("#asst-plus-file")?.click());
on("#asst-plus-file", "change", async (e) => {
  const files = Array.from(e.target.files || []);
  e.target.value = "";
  if (!files.length) return;
  const c = _asst.cfg || {};
  const images = files.filter(f => (f.type || "").startsWith("image/"));
  const docs = files.filter(f => !(f.type || "").startsWith("image/"));
  let queued = false;
  if (images.length) {
    if (!(c.vision && c.vision.length)) {
      toast("No vision model available — configure one in Settings → Models", "bad");
    } else {
      const urls = await Promise.all(images.map(f => _fileImageDataUrl(f)));
      _asst.images = [...(_asst.images || []), ...urls];
      queued = true;
      toast(`${images.length} image(s) queued`, "ok");
    }
  }
  if (docs.length) {
    if (!(c.memory_available && (c.embedding || []).length)) {
      toast("Memory is disabled or no embedding model — configure in Settings", "bad");
    } else {
      _asst.docs = [...(_asst.docs || []), ...docs];
      queued = true;
      toast(`${docs.length} document(s) queued — will ingest on send`, "ok");
    }
  }
  if (queued) _asstRenderAttachments();
});
on("#asst-audio-btn", "click", async () => {
  const btn = $("#asst-audio-btn");
  if (_asst.recording && _asst.rec) { _asst.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    toast("Microphone API unavailable — open the dashboard via localhost/HTTPS, or use the Audio test tab", "bad");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (e) {
    const why = e?.name === "NotAllowedError" ? "denied (see the browser prompt / padlock)"
      : e?.name === "NotFoundError" ? "no microphone found"
      : e?.name === "NotReadableError" ? "mic busy (another app holds it)"
      : (e?.message || "unavailable");
    toast("Microphone " + why, "bad");
    return;
  }
  _asst.recStream = stream;
  _asst.recChunks = [];
  const isFF = /firefox/i.test(navigator.userAgent);
  const prefs = isFF
    ? ["audio/ogg;codecs=opus", "audio/ogg", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
    : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  const mime = prefs.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_) { return false; } }) || "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  _asst.rec = rec;
  rec.ondataavailable = (e) => { if (e.data.size) _asst.recChunks.push(e.data); };
  rec.onstop = async () => {
    const blob = new Blob(_asst.recChunks, { type: rec.mimeType || mime || "audio/webm" });
    _asst.recChunks = [];
    if (_asst.recStream) { _asst.recStream.getTracks().forEach(t => t.stop()); _asst.recStream = null; }
    _asst.rec = null; _asst.recording = false;
    if (btn) { btn.classList.remove("active"); btn.innerHTML = '<i class="fa-solid fa-microphone"></i>'; }
    try {
      let payload = blob;
      // llama.cpp's ASR decoder only reads WAV/MP3/FLAC → re-encode in-browser
      if (!/^audio\/(wav|x-wav|wave|mpeg|mp3|flac)/i.test(blob.type)) {
        const ab = await blob.arrayBuffer();
        const acx = new (window.AudioContext || window.webkitAudioContext)();
        const buf = await acx.decodeAudioData(ab);
        payload = await audioBufferToWav(buf, 16000);
        try { await acx.close(); } catch (_) {}
      }
      const dataUri = await _fileDataUrl(payload);
      await _asstTranscribeToInput(dataUri);
    } catch (e) {
      toast("Could not convert recording to WAV: " + (e.message || e), "bad");
    }
  };
  rec.start(250);
  _asst.recording = true;
  if (btn) { btn.classList.add("active"); btn.innerHTML = '<i class="fa-solid fa-stop"></i>'; }
  toast("Recording… click Stop when done", "ok");
});
on("#asst-collection", "change", _asstUpdateMemoryUi);
on("#asst-budget-save", "click", async () => {
  const v = Number($("#asst-budget-limit")?.value || 0) || 0;
  try {
    await api("POST", "/api/assistant/budget", { limit: v });
    toast("Daily token cap saved", "ok");
    _asstLoadBrain();
  } catch (e) { toast("Budget failed: " + (e.message || e), "bad"); }
});
on("#asst-rerank-download", "click", async () => {
  const msg = $("#asst-brain-msg");
  if (msg) msg.textContent = "Downloading ONNX model (~91 MB)…";
  try {
    const r = await api("POST", "/api/assistant/brain/rerank/download",
                        { force: true });
    if (msg) msg.textContent = r.available
      ? `Reranker ready (${r.dir})`
      : "Download finished, but the model did not load.";
    _asstLoadBrain();
  } catch (e) {
    if (msg) msg.textContent = "Download failed: " + (e.message || e);
  }
});
on("#asst-embed-download", "click", async () => {
  const msg = $("#asst-brain-msg");
  if (msg) msg.textContent = "Downloading local embedding model (~23 MB)…";
  try {
    const r = await api("POST", "/api/assistant/brain/embed/download", {});
    if (msg) msg.textContent = r.available
      ? "Local embeddings ready: pick " + r.model + " as the embedding model."
      : "Download finished, but the model did not load.";
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    _asstLoadBrain();
  } catch (e) {
    if (msg) msg.textContent = "Download failed: " + (e.message || e);
  }
});
on("#asst-brain-extract", "click", async () => {
  const msg = $("#asst-brain-msg");
  if (msg) msg.textContent = "Extracting facts…";
  try {
    const r = await api("POST", "/api/assistant/brain/extract", {});
    if (msg) msg.textContent = r.skipped
      ? ("Extraction: " + r.skipped)
      : `Extracted ${r.facts || 0} fact(s) from ${r.episodes || 0} episode(s).`;
    _asstLoadBrain();
  } catch (e) { if (msg) msg.textContent = "Extraction failed: " + (e.message || e); }
});
on("#asst-create-collection", "click", async () => {
  const name = ($("#asst-new-collection")?.value || "").trim();
  const model = $("#asst-embed")?.value || "";
  if (!name) { toast("Collection name required", "bad"); return; }
  if (!model) { toast("Pick an embedding model", "bad"); return; }
  try {
    const r = await api("POST", "/api/assistant/memory/create", { name, model });
    toast(r.created ? `Created ${name} (dim ${r.dim})` : `${name} already exists`, "ok");
    $("#asst-new-collection").value = "";
    await loadAssistant();
  } catch (e) { toast(e.message, "bad"); }
});
on("#asst-clear-memory", "click", async () => {
  const name = $("#asst-collection")?.value || "";
  if (!name) { toast("Pick a collection", "bad"); return; }
  if (!await uiConfirm(`Clear all points in "${name}"? This cannot be undone.`)) return;
  try { const r = await api("POST", "/api/assistant/memory/clear", { name }); toast(`Cleared ${r.deleted} points`, "ok"); }
  catch (e) { toast(e.message, "bad"); }
});
on("#asst-delete-memory", "click", async () => {
  const name = $("#asst-collection")?.value || "";
  if (!name) { toast("Pick a collection", "bad"); return; }
  if (!await uiConfirm(`Delete collection "${name}"? It will be recreated empty.`)) return;
  try { const r = await api("POST", "/api/assistant/memory/delete", { name }); toast(r.recreated ? "Collection reset" : "Collection deleted", "ok"); }
  catch (e) { toast(e.message, "bad"); }
});

/* Assistant settings modal */
let _asstSettingsTrigger = null;
function _asstOpenSettings() {
  _asstSettingsTrigger = document.activeElement;
  const m = $("#asst-settings-modal");
  if (!m) return;
  const active = document.querySelector("[data-asst-sec].active")?.dataset.asstSec
    || "welcome";
  _asstSelectSection(active);
  try { _asstLoadBackendPicker(); } catch (_) {}
  try { _asstLoadAgentProfiles(); } catch (_) {}
  if (!_asstAgentRolesLoaded) { try { _asstLoadAgentRoles(); } catch (_) {} }
  _asstMountModal(m);
  m.classList.remove("hidden", "modal-closing");
  m.setAttribute("aria-hidden", "false");
  setTimeout(() => $("#asst-settings-close")?.focus(), 0);
}
function _asstCloseSettings() {
  const m = $("#asst-settings-modal");
  if (!m) return;
  m.classList.add("modal-closing");
  m.setAttribute("aria-hidden", "true");
  setTimeout(() => {
    m.classList.add("hidden");
    m.classList.remove("modal-closing");
    try { _asstSettingsTrigger?.focus?.(); } catch (_) {}
  }, 160);
}
function _asstRepoChatId() {
  return String(_asst.activeChatMeta?.id || "");
}
function _asstRepoWs() {
  return String(_asst.activeChatMeta?.workspace || "").trim();
}
function _asstRepoOut(text) {
  const el = $("#asst-repo-out");
  if (el) el.textContent = String(text == null ? "" : text).slice(0, 200000);
}
function _asstRepoPaint() {
  const el = $("#asst-repo-ws");
  if (!el) return;
  const ws = _asstRepoWs();
  el.textContent = "Workspace: " + (ws || "none — set it with /workspace or the picker");
}
(async function () {
  const q = (s) => document.querySelector(s);
  if (!q("#asst-repo-status")) return;
  q("#asst-repo-status").addEventListener("click", async () => {
    _asstRepoOut("Loading status…");
    try {
      const r = await api("GET", "/api/assistant/repo/status?chat_id=" +
        encodeURIComponent(_asstRepoChatId()));
      _asstRepoOut((r && (r.output || r.detail)) || JSON.stringify(r, null, 2));
    } catch (e) { _asstRepoOut("Status failed: " + (e.message || e)); }
  });
  q("#asst-repo-diff").addEventListener("click", async () => {
    _asstRepoOut("Loading diff…");
    try {
      const path = String(q("#asst-repo-path")?.value || "").trim();
      const r = await api("GET", "/api/assistant/repo/diff?chat_id=" +
        encodeURIComponent(_asstRepoChatId()) +
        (path ? "&path=" + encodeURIComponent(path) : ""));
      _asstRepoOut((r && (r.output || r.detail)) || JSON.stringify(r, null, 2));
    } catch (e) { _asstRepoOut("Diff failed: " + (e.message || e)); }
  });
  q("#asst-repo-index").addEventListener("click", async () => {
    _asstRepoOut("Indexing…");
    try {
      const r = await api("POST", "/api/assistant/repo/index", {
        chat_id: _asstRepoChatId(),
      });
      _asstRepoOut(JSON.stringify(r, null, 2));
    } catch (e) { _asstRepoOut("Index failed: " + (e.message || e)); }
  });
})();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#asst-settings-modal")?.classList.contains("hidden")) {
    _asstCloseSettings();
  }
});
function _asstSelectSection(sec) {
  document.querySelectorAll("[data-asst-sec]").forEach(b =>
    b.classList.toggle("active", b.dataset.asstSec === sec));
  document.querySelectorAll("[data-asst-panel]").forEach(p => {
    p.hidden = p.dataset.asstPanel !== sec;
  });
  if (sec === "memory") { try { _asstLoadBrain(); } catch (_) {} }

  if (sec === "local") { try { _asstLoadLocal(); } catch (_) {} }
  if (sec === "agents") {
    if (!_asstAgentRolesLoaded) { try { _asstLoadAgentRoles(); } catch (_) {} }
    else { try { _asstRenderAgentModels(); } catch (_) {} }
  }
}

/* Harness Settings → Local (standalone only; SPEC-COMPANION-STANDALONE-MODE-001 phase 6) */
let _asstLocalDiag = null;
const _ASST_LOCAL_PILL = { ok: "status-ok", warn: "status-warn", fail: "status-bad" };

function _asstLocalCard(id, title, sub, status, on) {
  return `<button type="button" class="server-chip asst-provider-card${on ? " connected" : ""}" data-local-card="${escHtml(id)}">
      <b>${escHtml(title)}</b>
      <span class="chip-sub">${escHtml(sub)}</span>
      ${status}
    </button>`;
}

function _asstLocalStatus(on, text) {
  return on ? `<span class="asst-provider-status on"><span class="pulse"></span> ${escHtml(text)}</span>`
            : `<span class="asst-provider-status">${escHtml(text)}</span>`;
}

// Addons launcher. Lives on <body> above every other modal (Settings
// included): mounting it inside #asst-main left it in a 0x0 box whenever the
// assistant pane was not on screen. Handlers are delegated from document so
// they work wherever the markup sits relative to this script.
function _asstOpenAddons() {
  const m = $("#asst-addons-modal");
  if (!m) return;
  if (m.parentElement !== document.body) document.body.appendChild(m);
  m.classList.remove("hidden", "modal-closing", "asst-inline-modal");
  m.style.zIndex = "1100";
  m.setAttribute("aria-hidden", "false");
  m.querySelector("#asst-addons-close")?.focus();
}
function _asstCloseAddons() {
  const m = $("#asst-addons-modal");
  if (!m) return;
  m.classList.add("hidden");
  m.setAttribute("aria-hidden", "true");
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" &&
      !$("#asst-addons-modal")?.classList.contains("hidden")) {
    e.stopImmediatePropagation();
    _asstCloseAddons();
  }
}, true);
document.addEventListener("click", (e) => {
  const t = e.target instanceof Element ? e.target : null;
  if (!t || !t.closest("#asst-addons-modal")) return;
  if (t.closest("#asst-addons-close") || t.id === "asst-addons-backdrop") {
    _asstCloseAddons();
    return;
  }
  const b = t.closest("[data-addon-goto]");
  if (!b) return;
  const tab = b.dataset.addonGoto;
  _asstCloseAddons();
  try { _asstCloseSettings(); } catch (_) {}
  const btn = document.querySelector(`button[data-tab="${tab}"]`);
  if (btn && !btn.hidden) btn.click();
  else toast("That addon is not available here", "bad");
});

// Local mode has no farm navigation around the addon pages: give each one a
// way back to Harness Settings (Local), where the Addons launcher lives.
function _asstAddonBackBars() {
  if (!_isStandalone()) return;
  document.querySelectorAll('section[id^="tab-addons-"], div[id^="tab-addons-"]').forEach(panel => {
    if (panel.querySelector(":scope > .asst-addon-back")) return;
    const bar = document.createElement("div");
    bar.className = "asst-addon-back";
    bar.innerHTML = `<button type="button" class="small" data-asst-addon-back><i class="fa-solid fa-arrow-left"></i> Back to Settings</button>`;
    panel.prepend(bar);
  });
}
function _asstBackToSettings() {
  document.querySelector('button[data-tab="assistant"]')?.click();
  setTimeout(() => {
    try { _asstOpenSettings(); _asstSelectSection("local"); } catch (_) {}
  }, 60);
}
document.addEventListener("click", (e) => {
  const t = e.target instanceof Element ? e.target : null;
  if (t && t.closest("[data-asst-addon-back]")) { _asstBackToSettings(); return; }
  if (t && t.closest('button[data-tab^="addons-"], [data-addon-goto]')) _asstAddonBackBars();
}, true);

async function _asstLoadLocal() {
  const host = $("#asst-local-cards");
  if (!host) return;
  // These panels have their own endpoints: load them now, not after the
  // (slow on Windows: Docker/Qdrant probes) overview, which may also fail.
  _asstLoadLocalLaya();
  try { loadHostDepsPanel("#asst-local-host-deps"); } catch (_) {}
  let o;
  try { o = await api("GET", "/api/standalone/overview"); }
  catch (e) { host.innerHTML = `<span class="hint">Could not load: ${escHtml(e.message || e)}</span>`; return; }
  const a = o.addons || {};
  const perm = o.permissions || {};
  const provs = o.providers || [];
  const cat = o.catalogs || null;
  host.innerHTML = [
    _asstLocalCard("cloud", "Model providers", provs.map(p => p.name || p.id).join(", ") || "none yet",
      _asstLocalStatus(o.chat_models > 0, o.chat_models > 0 ? o.chat_models + " chat model(s)" : "add a provider"), o.chat_models > 0),
    _asstLocalCard("memory", "Memory", o.memory.qdrant ? "file + vector" : "file memory",
      _asstLocalStatus(true, (o.embedding_models || []).length ? "embeddings ready" : "no embedding model"), true),
    _asstLocalCard("addons", "Addons", `${a.skills || 0} skills · ${a.mcp || 0} MCP · ${a.prompts || 0} prompts · ${a.plugins || 0} plugins`,
      _asstLocalStatus(true, "open addons"), true),
    ...(cat ? [_asstLocalCard("catalogs", "Catalogs", cat.summary || "",
      _asstLocalStatus(!!cat.ok, cat.ok ? "verified" : (cat.status || "not cached")), !!cat.ok)] : []),
    _asstLocalCard("desktop", "Permissions", perm.bypass ? "bypass on" : "asks before risky tools",
      _asstLocalStatus(!perm.bypass, `${perm.rules || 0} saved rule(s)`), !perm.bypass),
    _asstLocalCard("data", "Data", o.data_dir || "",
      _asstLocalStatus(true, `${o.backups || 0} backup(s)`), true),
  ].join("");
  host.querySelectorAll("[data-local-card]").forEach(b => {
    b.onclick = () => {
      const id = b.dataset.localCard;
      if (id === "addons") {
        _asstOpenAddons();
      } else if (id === "data") {
        $("#asst-local-backups")?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (id === "catalogs") {
        $("#asst-local-catalogs")?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        _asstSelectSection(id);
      }
    };
  });
  _asstRenderLocalIndex(o.memory_index);
  const restore = o.restore_pending
    ? `Restore of ${o.restore_pending} is staged: restart the app to apply it.` : "";
  const lr = o.last_restore;
  const bs = $("#asst-local-backup-status");
  if (bs) bs.textContent = restore || (lr ? (lr.ok ? `Restored ${lr.restored}; previous data kept as ${lr.previous}.` : `Last restore failed: ${lr.error}`) : "");
  _asstLoadLocalBackups();
  _asstLoadLocalQdrant();
  _asstLoadLocalObsidian();
  _asstRenderLocalCatalogs(cat);
}

const _ASST_CATALOG_LABEL = { "mcp-registry": "MCP Registry", skills: "Skills", plugins: "Plugins" };

function _asstRenderLocalCatalogs(cat) {
  const host = $("#asst-local-catalogs");
  if (!host || !cat) return;
  host.innerHTML = (cat.items || []).map(c => {
    const st = c.ok ? "ok" : c.status === "tampered" ? "fail" : "warn";
    const when = c.created ? new Date(c.created * 1000).toLocaleString() : "";
    const detail = c.ok ? `updated ${when}` : c.status === "tampered"
      ? "failed verification; not used" : c.bundled ? "bundled copy" : "fetched on first browse";
    return `<div class="row" style="gap:8px; align-items:center; flex-wrap:wrap; margin:4px 0">
      <span class="serving-ind ${_ASST_LOCAL_PILL[st]}">${escHtml(c.ok ? "verified" : c.status)}</span>
      <b style="font-size:12.5px">${escHtml(_ASST_CATALOG_LABEL[c.name] || c.name)}</b>
      <span class="hint">${escHtml(detail)}</span>
      ${c.can_rollback ? `<button type="button" class="small" data-catalog-rollback="${escHtml(c.name)}">Roll back</button>` : ""}
    </div>`;
  }).join("");
  host.querySelectorAll("[data-catalog-rollback]").forEach(btn => btn.onclick = async () => {
    const name = btn.dataset.catalogRollback;
    if (!confirm(`Roll back the ${_ASST_CATALOG_LABEL[name] || name} catalog to the previous version?`)) return;
    try { await api("POST", `/api/standalone/catalogs/${encodeURIComponent(name)}/rollback`, {}); toast("Catalog rolled back", "ok"); _asstLoadLocal(); }
    catch (e) { toast("Rollback failed: " + (e.message || e), "bad"); }
  });
}

async function _asstLoadLocalBackups() {
  const host = $("#asst-local-backups");
  if (!host) return;
  let r;
  try { r = await api("GET", "/api/standalone/backups"); } catch (_) { return; }
  const rows = r.backups || [];
  host.innerHTML = rows.length ? rows.map(b => `<div class="row" style="gap:8px; align-items:center; flex-wrap:wrap; margin:4px 0">
      <b style="font-size:12.5px">${escHtml(b.name)}</b>
      <span class="hint">${escHtml(new Date(b.created).toLocaleString())} · ${_fmtBytes ? _fmtBytes(b.bytes) : b.bytes + " B"}</span>
      <a class="small" href="/api/standalone/backups/${encodeURIComponent(b.name)}" download>Download</a>
      <button type="button" class="small" data-backup-restore="${escHtml(b.name)}">Restore</button>
      <button type="button" class="small danger" data-backup-delete="${escHtml(b.name)}">Delete</button>
    </div>`).join("") : '<span class="hint">No backups yet.</span>';
  host.querySelectorAll("[data-backup-restore]").forEach(btn => btn.onclick = async () => {
    const name = btn.dataset.backupRestore;
    if (!confirm(`Restore ${name}?\n\nIt is applied the next time the app starts. Your current data is kept as a backup first.`)) return;
    try { await api("POST", `/api/standalone/backups/${encodeURIComponent(name)}/restore`, {}); toast("Restore staged: restart the app to apply it", "ok"); _asstLoadLocal(); }
    catch (e) { toast("Restore failed: " + (e.message || e), "bad"); }
  });
  host.querySelectorAll("[data-backup-delete]").forEach(btn => btn.onclick = async () => {
    const name = btn.dataset.backupDelete;
    if (!confirm(`Delete ${name}? This cannot be undone.`)) return;
    try { await api("DELETE", `/api/standalone/backups/${encodeURIComponent(name)}`); _asstLoadLocalBackups(); }
    catch (e) { toast("Delete failed: " + (e.message || e), "bad"); }
  });
}

async function _asstLoadLocalLaya() {
  const st = $("#asst-local-laya-status");
  const btn = $("#asst-local-laya-install");
  if (!st) return;
  try {
    const r = await api("GET", "/api/standalone/laya");
    if (btn) btn.hidden = !!r.installed;
    if (r.installed) {
      const where = r.source === "venv" ? "isolated venv" : "system Python";
      const ver = r.version ? ` ${r.version}` : "";
      st.innerHTML = `<span class="serving-ind ${_ASST_LOCAL_PILL.ok}"><i class="fa-solid fa-check"></i> Local Laya${escHtml(ver)} installed</span>
        <span class="hint" title="${escHtml(r.python || "")}">${escHtml(where)} · choose it under Settings → Models → Decision</span>`;
    } else {
      st.textContent = r.error
        ? `Not installed (last attempt: ${r.error}).`
        : "Optional: isolated Laya venv + checkpoint (~several GB).";
    }
  } catch (e) { st.textContent = "Unknown: " + (e.message || e); }
}
on("#asst-local-laya-install", "click", async () => {
  if (!confirm("Install Local Laya?\n\nCreates an isolated Python venv, installs laya + torch, and downloads its checkpoint on first decision. This is several GB and may take a while.")) return;
  const st = $("#asst-local-laya-status");
  const log = $("#asst-local-laya-log");
  const btn = $("#asst-local-laya-install");
  if (btn) btn.disabled = true;
  if (log) { log.style.display = "block"; log.textContent = ""; }
  const add = (m) => {
    if (!log) return;
    log.textContent += m + "\n";
    log.scrollTop = log.scrollHeight;
  };
  if (st) st.textContent = "Installing laya + torch… this can take several minutes.";
  try {
    const headers = {};
    if (_accessKey) headers.Authorization = `Bearer ${_accessKey}`;
    const resp = await fetch("/api/standalone/laya/install/stream", {headers});
    if (!resp.ok) throw new Error(await resp.text() || resp.statusText);
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "", final = null;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buf += dec.decode(value, {stream: true});
      const lines = buf.split("\n"); buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch { add(line); continue; }
        if (ev.event === "log") add(ev.message || "")
        else if (ev.event === "done") final = ev;
      }
    }
    if (!final || !final.ok) throw new Error((final && final.error) || "install failed");
    toast(final.already ? "Local Laya already detected" : "Local Laya installed", "ok");
  } catch (e) {
    add("ERROR: " + (e.message || e));
    toast("Local Laya install failed: " + (e.message || e), "bad");
  } finally { if (btn) btn.disabled = false; _asstLoadLocalLaya(); }
});

async function _asstLoadLocalObsidian() {
  const st = $("#asst-local-obsidian-status");
  const btn = $("#asst-local-obsidian-install");
  if (!st) return;
  try {
    const o = await api("GET", "/api/addons/graph/obsidian/status");
    const running = !!o.running;
    const installed = !!(o.installed || o.binary || o.appimage);
    const vault = o.vault_dir || "";
    if (btn) btn.hidden = running || installed;
    st.textContent = running ? ("Running" + (vault ? " · " + vault : ""))
      : installed ? ("Installed" + (vault ? " · " + vault : "") + (o.vault ? "" : " · start it to use graph memory"))
      : "Not installed. Memory notes work without it; install only for the graph UI.";
  } catch (e) { st.textContent = "Unknown: " + (e.message || e); }
}

async function _asstLoadLocalQdrant() {
  const st = $("#asst-local-qdrant-status");
  const btn = $("#asst-local-qdrant-install");
  if (!st) return;
  try {
    const q = await api("GET", "/api/addons/qdrant/status");
    const c = q.container || {};
    const docker = (q.docker || {}).available;
    if (btn) btn.hidden = !!q.external || !docker || !!c.exists;
    st.textContent = q.external
      ? (q.auth_required ? `Using existing Qdrant at ${q.detected_url} (API key required)`
                         : `Using existing Qdrant at ${q.detected_url}`)
      : !docker ? "Docker is not installed, so vector memory is off. File memory still works."
      : c.running ? `Running: ${c.name} on ${q.url}`
      : c.exists ? `${c.name} is stopped.` : "Not installed.";
  } catch (e) { st.textContent = "Unknown: " + (e.message || e); }
}

function _asstRenderLocalIndex(ix) {
  const st = $("#asst-local-index-status");
  if (!st || !ix) return;
  const d = ix.documents || {};
  const parts = [];
  parts.push(`${d.documents || 0} document(s)`);
  if (d.pending) parts.push(`${d.pending} waiting to be indexed`);
  if (ix.qdrant === false && d.pending) parts.push("Qdrant is offline; they index when it is back");
  if (ix.last) parts.push("last indexed " + new Date(ix.last * 1000).toLocaleString());
  const err = d.error || ix.error;
  st.textContent = parts.join(" · ") + (err ? ` · ${err}` : "") +
    (ix.vault ? ` · Notes: ${ix.vault}` : "");
}

on("#asst-local-reindex", "click", async () => {
  const st = $("#asst-local-index-status");
  if (st) st.textContent = "Indexing…";
  try {
    const r = await api("POST", "/api/standalone/memory/reindex", {});
    const res = r.result || {};
    toast(res.qdrant === false ? "Qdrant is not available; indexing waits for it (Run diagnostics in Local for the reason)"
      : `Indexed ${res.indexed || 0} document(s)`, res.qdrant === false ? "bad" : "ok");
    _asstRenderLocalIndex(r.status);
  } catch (e) { toast("Re-index failed: " + (e.message || e), "bad"); }
});

on("#asst-local-obsidian-install", "click", async () => {
  if (!confirm("Install Obsidian?\n\nThis downloads the official Obsidian desktop app and its Local REST API plugin for this computer. It is optional; file memory and memory notes work without it.")) return;
  const st = $("#asst-local-obsidian-status");
  if (st) st.textContent = "Installing…";
  try {
    const r = await api("POST", "/api/addons/graph/obsidian/install", {});
    if (r && r.ok === false) throw new Error(r.error || "install failed");
    toast("Obsidian installed", "ok");
  } catch (e) { toast("Obsidian install failed: " + (e.message || e), "bad"); }
  _asstLoadLocalObsidian();
});

on("#asst-local-qdrant-install", "click", async () => {
  // Docker installs need explicit consent (spec §8).
  if (!confirm("Install Qdrant?\n\nThis downloads the qdrant/qdrant Docker image and starts a container named llama-farm-standalone-qdrant on 127.0.0.1:6433. It stays on this computer.")) return;
  const st = $("#asst-local-qdrant-status");
  if (st) st.textContent = "Installing…";
  try {
    const r = await api("POST", "/api/addons/qdrant/install", {});
    if (r && r.ok === false) throw new Error(r.error || "install failed");
    toast("Qdrant installed", "ok");
  } catch (e) { toast("Qdrant install failed: " + (e.message || e), "bad"); }
  _asstLoadLocalQdrant();
});

on("#asst-local-models-download", "click", async () => {
  const st = $("#asst-local-models-status");
  const btn = $("#asst-local-models-download");
  if (btn) btn.disabled = true;
  try {
    if (st) st.textContent = "Downloading embedding model (~23 MB)…";
    await api("POST", "/api/assistant/brain/embed/download", {});
    if (st) st.textContent = "Downloading reranker (~91 MB)…";
    await api("POST", "/api/assistant/brain/rerank/download", { force: true });
    if (st) st.textContent = "Local embedding and reranker ready.";
    _asstLoadLocalModels();
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    if (typeof _asstLoadBrain === "function") _asstLoadBrain();
  } catch (e) {
    if (st) st.textContent = "Download failed: " + (e.message || e);
  } finally { if (btn) btn.disabled = false; }
});

on("#asst-local-diag-run", "click", async () => {
  const host = $("#asst-local-diag");
  const st = $("#asst-local-diag-status");
  if (st) st.textContent = "Checking…";
  try {
    _asstLocalDiag = await api("GET", "/api/standalone/diagnostics");
  } catch (e) { if (st) st.textContent = "Diagnostics failed: " + (e.message || e); return; }
  const d = _asstLocalDiag;
  if (st) st.textContent = d.status === "ok" ? "All good." : d.status === "warn" ? "Working, with optional items." : "Needs attention.";
  if (host) host.innerHTML = (d.checks || []).map(c => `<div style="margin:6px 0">
      <div class="row" style="gap:8px; align-items:center; flex-wrap:wrap">
        <span class="serving-ind ${_ASST_LOCAL_PILL[c.status] || ""}">${escHtml(c.status)}</span>
        <b style="font-size:12.5px">${escHtml(c.label)}</b>
        <span class="hint">${escHtml(c.detail || "")}</span>
      </div>
      ${c.fix ? `<div class="hint" style="margin:2px 0 0 4px">${escHtml(c.fix)}</div>` : ""}
    </div>`).join("");
});

on("#asst-local-diag-copy", "click", async () => {
  if (!_asstLocalDiag) { $("#asst-local-diag-run")?.click(); return; }
  const d = _asstLocalDiag;
  const text = ["Local Harness diagnostics", new Date(d.generated * 1000).toISOString(), ""]
    .concat((d.checks || []).map(c => `[${c.status}] ${c.label}: ${c.detail || ""}${c.fix ? "\n    fix: " + c.fix : ""}`)).join("\n");
  try { await navigator.clipboard.writeText(text); toast("Diagnostics copied", "ok"); }
  catch (_) { toast("Copy failed", "bad"); }
});

on("#asst-local-backup", "click", async () => {
  const st = $("#asst-local-backup-status");
  if (st) st.textContent = "Backing up…";
  try {
    const b = await api("POST", "/api/standalone/backups", {});
    if (st) st.textContent = `Saved ${b.name}.`;
    _asstLoadLocalBackups();
  } catch (e) { if (st) st.textContent = "Backup failed: " + (e.message || e); }
});

let _asstHb = null;

function _asstHbTone(d) {
  if (d && d.available) return ["status-ok", "available"];
  const code = String((d && d.code) || "");
  if (code === "harness_offline") return ["status-warn", "offline"];
  if (code === "backend_auth_required") return ["status-warn", "sign-in required"];
  if (code === "backend_not_granted") return ["status-warn", "not granted"];
  if (code === "backend_unavailable") return ["status-warn", "not available"];
  return ["status-warn", code || "unavailable"];
}

function _asstRenderHarnessBackends() {
  const list = $("#asst-hb-list");
  const statusEl = $("#asst-hb-status");
  const hintEl = $("#asst-hb-hint");
  if (!list) return;
  const data = _asstHb || {};
  // The farm backend is the built-in default and always on; it never needs a
  // card on the cloud harnesses page.
  const defs = (data.definitions || [])
    .filter(d => d && d.id && d.id !== "farm");
  const instances = data.instances || [];
  const defaultId = String(data.default || "");
  if (statusEl) {
    statusEl.textContent = `${defs.length} backend${defs.length === 1 ? "" : "s"} · default ${defaultId || "farm"}`;
  }
  if (!defs.length) {
    list.innerHTML = '<p class="hint">No cloud harnesses yet. Install one on a connected machine (for example <code>npm i -g @agentclientprotocol/claude-agent-acp</code>), then Refresh.</p>';
    return;
  }
  list.innerHTML = defs.map(d => {
    const id = String(d.id || "");
    const tone = _asstHbTone(d);
    const inst = instances.filter(i => i.definition === id);
    const hosts = inst.map(i =>
      escHtml(i.harness_name || i.harness_id || "host") +
      (i.version ? " · v" + escHtml(i.version) : "") +
      (i.auth && i.auth !== "signed_in" ? " · " + escHtml(i.auth) : "")
    ).join("<br>") || '<span class="hint">No host advertises this backend.</span>';
    const caps = Object.keys(d.capabilities || {}).filter(k => d.capabilities[k]).slice(0, 8).join(", ");
    const isDefault = id === defaultId;
    return `<div class="card" style="padding:12px;display:flex;flex-direction:column;gap:6px">
      <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
        <b>${escHtml(d.label || id)}</b><span class="hint">${escHtml(id)}</span>
        ${isDefault ? '<span class="addon-chip">default</span>' : ""}
      </div>
      <div class="hint">${escHtml(d.driver || "")}${caps ? " · " + escHtml(caps) : ""}</div>
      ${(Array.isArray(d.models) && d.models.length)
        ? `<div class="hint" style="font-size:11px">Models: ${escHtml(d.models.map(m => m.name || m.value).join(", "))}</div>` : ""}
      <div class="${tone[0]}">${escHtml(tone[1])}</div>
      <div class="hint" style="font-size:11px">${hosts}</div>
      ${(() => {
        const signedOut = inst.some(i => String(i.auth || "") === "signed_out")
          || String(d.code || "") === "backend_auth_required";
        if (!d.available && d.install_hint) {
          return `<div class="hint" style="font-size:11px">Install on a host: <code>${escHtml(d.install_hint)}</code>
            <button type="button" class="small" data-hb-copy="${escHtml(d.install_hint)}">Copy</button></div>`
            + (d.login_hint ? `<div class="hint" style="font-size:11px">Then sign in: <code>${escHtml(d.login_hint)}</code>
              <button type="button" class="small" data-hb-copy="${escHtml(d.login_hint)}">Copy</button></div>` : "");
        }
        if (signedOut && d.login_hint) {
          return `<div class="hint" style="font-size:11px">Installed but signed out. Sign in on the host: <code>${escHtml(d.login_hint)}</code>
            <button type="button" class="small" data-hb-copy="${escHtml(d.login_hint)}">Copy</button></div>`;
        }
        return "";
      })()}
      <button type="button" class="small" data-hb-use="${escHtml(id)}" ${d.available ? "" : "disabled"}>${isDefault ? "Default" : "Use as default"}</button>
    </div>`;
  }).join("");
  list.querySelectorAll("[data-hb-use]").forEach(b => {
    b.onclick = async () => {
      try {
        await api("POST", "/api/assistant/harness-backends/select",
          { definition: b.dataset.hbUse });
        toast("Default cloud harness set", "ok");
        _asstLoadHarnessBackends(true);
        _asstLoadBackendPicker();
      } catch (e) { toast(e.message || String(e), "bad"); }
    };
  });
  if (hintEl) {
    hintEl.textContent = "A chat keeps the backend it started with. If the hosting machine's companion is offline the harness shows offline and is never substituted for another backend.";
  }
  list.querySelectorAll("[data-hb-copy]").forEach(b => {
    b.onclick = async () => {
      try { await copyText(b.dataset.hbCopy); toast("command copied", "ok"); }
      catch (_) { toast("clipboard unavailable", "bad"); }
    };
  });
}

async function _asstLoadHarnessBackends(force) {
  const list = $("#asst-hb-list");
  const statusEl = $("#asst-hb-status");
  if (!list) return;
  if (statusEl) statusEl.textContent = "Loading…";
  try {
    const r = await api("GET", "/api/assistant/harness-backends");
    _asstHb = r || {};
    _asstRenderHarnessBackends();
  } catch (e) {
    if (statusEl) statusEl.textContent = "error";
    list.innerHTML = `<p class="status-bad">${escHtml(e.message || e)}</p>`;
  }
}
on("#asst-hb-refresh", "click", () => {
  _asstLoadHarnessBackends(true);
  _asstLoadBackendPicker();
});

// var (not let): early startup hooks can touch these before this point; let
// would put them in the temporal dead zone and abort the Harness load.
var _asstBackendDefault = "farm";
var _asstHarnessBackends = [];
var _asstHarnessStatusLoaded = false;
var _asstLastFarmModel = "";
var _asstHarnessBackend = "";
var _asstHarnessModel = "";
function _asstAvailableHarnessIds() {
  return new Set((_asstHarnessBackends || [])
    .filter(d => d && d.available && d.id)
    .map(d => String(d.id)));
}

function _asstPruneHarnessSelections() {
  if (!_asstHarnessStatusLoaded) return;
  const avail = _asstAvailableHarnessIds();
  const gone = (v) => {
    const s = String(v || "");
    if (!s.startsWith("harness:")) return false;
    const id = s.split(":")[1] || "";
    return !avail.has(id);
  };
  let changed = false;
  // Saved chat default: drop back to farm when its harness is gone.
  if (_asstHarnessBackend && _asstHarnessBackend !== "farm" &&
      !avail.has(_asstHarnessBackend)) {
    _asstHarnessBackend = "farm";
    _asstHarnessModel = "";
    changed = true;
  }
  // Per-role assignments.
  Object.keys(_asstAgentModels || {}).forEach(role => {
    if (gone(_asstAgentModels[role])) { delete _asstAgentModels[role]; changed = true; }
  });
  Object.keys(_addonsAssigned || {}).forEach(role => {
    if (gone(_addonsAssigned[role])) { delete _addonsAssigned[role]; changed = true; }
  });
  // Any picker still pointing at a vanished harness falls back.
  ["#asst-chat", "#asst-vision", "#addons-agents-model",
   "#addons-agent-edit-model"].forEach(id => {
    const sel = $(id);
    if (!sel || !gone(sel.value)) return;
    if (id === "#asst-chat") {
      sel.value = _asstLastFarmModel || ((_asst.cfg || {}).chat || [])[0] || "";
    } else {
      sel.value = "";
    }
    _modelPickerSync(sel);
    changed = true;
  });
  if (changed) {
    try {
      api("POST", "/api/assistant/settings", {
        settings: {
          harness_backend: _asstHarnessBackend || "farm",
          harness_model: _asstHarnessModel || "",
          agent_models: { ...(_asstAgentModels || {}) },
        },
      }).catch(() => {});
    } catch (_) {}
  }
  return changed;
}

async function _asstLoadBackendPicker() {
  try {
    const r = await api("GET", "/api/assistant/harness-backends");
    _asstBackendDefault = String(r.default || "farm");
    const hosts = r.instances || [];
    _asstHarnessBackends = (r.definitions || [])
      .filter(d => d && d.id && d.id !== "farm")
      .map(d => {
        const h = hosts.filter(i => i.definition === d.id)
          .map(i => i.harness_name).filter(Boolean);
        return Object.assign({}, d, { host: h.join(", ") });
      });
    _asstHarnessStatusLoaded = true;
    _asstPruneHarnessSelections();
    if (((_asst.cfg || {}).chat || []).length) {
      _asstFillModelSelect("#asst-chat", (_asst.cfg || {}).chat || []);
    }
    if (((_asst.cfg || {}).vision || []).length) {
      _asstFillModelSelect("#asst-vision", (_asst.cfg || {}).vision || [], true);
    }
    try { _asstRenderAgentModels(); } catch (_) {}
    const hb = String((_asst.cfg || {}).harness_backend || "");
    const hm = String((_asst.cfg || {}).harness_model || "");
    _asstHarnessBackend = hb || "farm";
    _asstHarnessModel = hm;
    const sel = $("#asst-chat");
    if (hb && hb !== "farm" && sel) {
      const want = "harness:" + hb + (hm ? ":" + hm : "");
      if ([...sel.options].some(o => o.value === want)) sel.value = want;
      else if ([...sel.options].some(o => o.value === "harness:" + hb)) {
        sel.value = "harness:" + hb;
      }
    }
    _asstUpdateContextBudget();
  } catch (_) {}
}


on("#asst-resume", "click", _asstResumeTurn);
on("#asst-settings-btn", "click", _asstOpenSettings);
on("#asst-settings-close", "click", _asstCloseSettings);
on("#asst-settings-done", "click", _asstCloseSettings);
on("#asst-settings-backdrop", "click", _asstCloseSettings);
document.querySelectorAll("[data-asst-sec]").forEach(b => {
  b.onclick = () => {
    _asstSelectSection(b.dataset.asstSec);
    if (b.dataset.asstSec === "harness-backends") _asstLoadHarnessBackends();
  };
});
document.querySelectorAll("[data-asst-goto]").forEach(b => {
  b.onclick = () => {
    _asstSelectSection(b.dataset.asstGoto);
    if (b.dataset.asstGoto === "harness-backends") _asstLoadHarnessBackends();
  };
});

/* Assistant settings persistence (per user) */
let _asstSaveTimer = null;

function _asstCollectSettings() {
  const v = (id) => $(id)?.value;
  const _selChat = v("#asst-chat") || "";
  const _isH = !!(_asstHarnessBackend && _asstHarnessBackend !== "farm");
  const _lcmS = (typeof window._lcmGetState === "function")
    ? window._lcmGetState() : null;
  return {
    ...(_lcmS ? { continue_mode: _lcmS.enabled,
                  continue_order: _lcmS.order } : {}),
    chat_model: _isH ? (_asstLastFarmModel || "") : _selChat,
    harness_backend: _asstHarnessBackend || "farm",
    harness_model: _asstHarnessModel || "",
    agent_profile: v("#asst-agent") || "",
    vision_model: v("#asst-vision") || "",
    audio_model: v("#asst-audio") || "",
    tts_model: v("#asst-tts") || "",
    embedding_model: v("#asst-embed") || "",
    decision_model: v("#asst-decision") || "",
    collection: v("#asst-collection") || "",
    parallel_tools: (v("#asst-parallel-tools") || "auto"),
    prompt_cache: (v("#asst-prompt-cache") || "auto"),
    strict_tools: !!$("#asst-strict-tools")?.checked,
    auto_reindex: !!$("#asst-repo-auto")?.checked,
    memory_graph: !!$("#asst-memory-graph")?.checked,
    memory_rerank: !!$("#asst-memory-rerank")?.checked,
    extract_model: v("#asst-extract-model") || "",
    auto_dream_enabled: !!$("#asst-auto-dream")?.checked,
    dream_model: v("#asst-dream-model") || "",
    dream_interval_hours: Number($("#asst-dream-interval")?.value) || 0,
    system_prompt: v("#asst-system") || "",
    assistant_name: v("#asst-name") || "",
    skills: _asstSelectedSkills(),
    prompts: _asstSelectedPrompts(),
    mcp_servers: _asstSelectedMcp(),
    plugin_tools: _asstSelectedPluginTools(),
    terminal: !!$("#asst-terminal-toggle")?.checked,
    terminal_target: (_asst.cfg || {}).terminal_target || "sandbox",
    desktop_harness: (_asst.cfg || {}).desktop_agent_selected || "",
    bypass_permissions: !!$("#asst-bypass-perms")?.checked,
    board_unified_model: !!$("#asst-board-unified")?.checked,
    agent_models: { ..._asstAgentModels },
    context_compact_percent: Number($("#asst-compact-pct")?.value || 90) || 90,
    context_compaction: v("#asst-compaction-mode") || "summarize",
  };
}

function _asstApplyAssistantName(name) {
  const label = String(name || "").trim() || "Harness";
  const title = $("#asst-page-title");
  const nav = $("#asst-nav-label");
  if (title) title.textContent = label;
  if (nav) nav.textContent = label;
  const btn = document.querySelector('[data-tab="assistant"]');
  if (btn) btn.title = label + " — chat, vision, audio dictation, memory, tools";
}

async function _asstLoadAssistantName() {
  try {
    const r = await api("GET", "/api/assistant/settings");
    const name = (r && r.settings && r.settings.assistant_name) || "";
    _asstApplyAssistantName(name);
  } catch (_) {}
}

function _asstApplySettings(s) {
  if (!s) return;
  _asstApplyAssistantName(s.assistant_name);
  const setSel = (id, val) => {
    const el = $(id);
    if (!el || val == null || val === "") return;
    if ([...el.options].some(o => o.value === val)) el.value = val;
  };
  setSel("#asst-chat", s.chat_model);
  _asstHarnessBackend = String(s.harness_backend || "farm");
  _asstHarnessModel = String(s.harness_model || "");
  const _chatSel = $("#asst-chat");
  if (s.harness_backend && s.harness_backend !== "farm" && _chatSel) {
    const want = "harness:" + s.harness_backend
      + (s.harness_model ? ":" + s.harness_model : "");
    if ([..._chatSel.options].some(o => o.value === want)) _chatSel.value = want;
    else if ([..._chatSel.options].some(o => o.value === "harness:" + s.harness_backend)) {
      _chatSel.value = "harness:" + s.harness_backend;
    }
  } else if (s.chat_model) {
    _asstLastFarmModel = s.chat_model;
  }
  _asst.agentProfile = s.agent_profile || "";
  setSel("#asst-agent", s.agent_profile);
  setSel("#asst-vision", s.vision_model);
  setSel("#asst-audio", s.audio_model);
  setSel("#asst-tts", s.tts_model);
  setSel("#asst-embed", s.embedding_model);
  setSel("#asst-decision", s.decision_model);
  setSel("#asst-collection", s.collection);
  if (s.memory_graph != null && $("#asst-memory-graph")) $("#asst-memory-graph").checked = !!s.memory_graph;
  if (s.memory_rerank != null && $("#asst-memory-rerank")) $("#asst-memory-rerank").checked = !!s.memory_rerank;
  if ($("#asst-extract-model")) $("#asst-extract-model").value = s.extract_model || "";
  if (s.auto_dream_enabled != null && $("#asst-auto-dream")) $("#asst-auto-dream").checked = !!s.auto_dream_enabled;
  if ($("#asst-dream-model")) $("#asst-dream-model").value = s.dream_model || "";
  if ($("#asst-dream-interval")) $("#asst-dream-interval").value = s.dream_interval_hours || "";
  if (s.assistant_name != null && $("#asst-name")) $("#asst-name").value = s.assistant_name;
  _asstApplyAssistantName(s.assistant_name);
  if (s.system_prompt != null && $("#asst-system")) $("#asst-system").value = s.system_prompt;
  if (s.parallel_tools && $("#asst-parallel-tools")) $("#asst-parallel-tools").value = s.parallel_tools;
  if (s.prompt_cache && $("#asst-prompt-cache")) $("#asst-prompt-cache").value = s.prompt_cache;
  if ($("#asst-strict-tools")) $("#asst-strict-tools").checked = s.strict_tools === true;
  if ($("#asst-repo-auto")) $("#asst-repo-auto").checked = s.auto_reindex === true;
  if (Array.isArray(s.skills)) _asst.skillsSel = new Set(s.skills);
  if (Array.isArray(s.prompts)) _asst.promptsSel = new Set(s.prompts);
  if (Array.isArray(s.mcp_servers)) _asst.mcpSel = new Set(s.mcp_servers);
  if (Array.isArray(s.plugin_tools)) _asst.pluginSel = new Set(s.plugin_tools);
  if (s.terminal != null && $("#asst-terminal-toggle")) $("#asst-terminal-toggle").checked = !!s.terminal;
  if (s.terminal_target && _asst.cfg) {
    _asst.cfg.terminal_target = s.terminal_target;
    _asstRenderDesktopState(_asst.cfg);
  }
  if (s.bypass_permissions != null && $("#asst-bypass-perms")) $("#asst-bypass-perms").checked = !!s.bypass_permissions;
  _asstAgentModels = (s.agent_models && typeof s.agent_models === "object")
    ? { ...s.agent_models } : {};
  if ($("#asst-board-unified")) {
    $("#asst-board-unified").checked = s.board_unified_model === true;
  }
  _asstRenderAgentModels();
  if (s.context_compact_percent != null && $("#asst-compact-pct")) {
    $("#asst-compact-pct").value = String(s.context_compact_percent);
  }
  if (s.context_compaction && $("#asst-compaction-mode")) {
    $("#asst-compaction-mode").value = s.context_compaction === "truncate"
      ? "truncate" : "summarize";
  }
  ["#asst-chat", "#asst-vision", "#asst-audio", "#asst-tts", "#asst-embed",
   "#asst-decision", "#asst-agent"].forEach(id => _modelPickerSync($(id)));
  _asstRenderTools();
  _asstLoadCommands();
  _asstUpdateFeatureGates();
  _asstUpdateMemoryUi();
  _asstUpdateContextBudget();
  try {
    if ((s.continue_mode !== undefined || Array.isArray(s.continue_order))
        && typeof window._lcmApply === "function") {
      window._lcmApply(!!s.continue_mode,
                Array.isArray(s.continue_order) ? s.continue_order : []);
    }
  } catch (_) {}
}

let _asstSpEl = null;
function _asstSpClose() {
  if (_asstSpEl) { _asstSpEl.remove(); _asstSpEl = null; }
}
async function _asstFetchSystemPrompt(extra) {
  const r = await api("POST", "/api/assistant/system-prompt", {
    skills: _asstSelectedSkills(),
    mcp_servers: _asstSelectedMcp(),
    plugin_tools: _asstSelectedPluginTools(),
    terminal_enabled: !!$("#asst-terminal-toggle")?.checked,
    collection: $("#asst-collection")?.value || "",
    embedding_model: $("#asst-embed")?.value || "",
    pinned_docs: _asst.pinnedDocs || [],
    system_prompt: extra != null ? extra : ($("#asst-system")?.value || ""),
  });
  return r.prompt || "";
}
// Expandable system-prompt inspector: shows the exact assembled prompt and
// lets the user append their own instructions in a roomier editor.
async function _asstOpenSystemPrompt() {
  _asstSpClose();
  const back = document.createElement("div");
  back.className = "sp-backdrop";
  back.innerHTML = `
    <div class="sp-modal" role="dialog" aria-modal="true" aria-labelledby="sp-title">
      <div class="sp-head" id="sp-title"><i class="fa-solid fa-scroll"></i> Full system prompt</div>
      <p class="hint" style="margin:0 0 8px">Exactly what the model receives. Your extra instructions are appended at the end.</p>
      <pre class="sp-preview" tabindex="0">Loading…</pre>
      <label class="sp-label">Add your own instructions (appended to the prompt)
        <textarea class="sp-extra" rows="5" placeholder="Optional extra instructions…"></textarea>
      </label>
      <div class="sp-actions">
        <button type="button" class="small sp-refresh"><i class="fa-solid fa-rotate"></i> Refresh preview</button>
        <button type="button" class="small sp-close">Close</button>
        <button type="button" class="small sp-save">Save &amp; close</button>
      </div>
    </div>`;
  const preview = back.querySelector(".sp-preview");
  const extra = back.querySelector(".sp-extra");
  extra.value = $("#asst-system")?.value || "";
  const load = async () => {
    preview.textContent = "Loading…";
    try { preview.textContent = await _asstFetchSystemPrompt(extra.value); }
    catch (e) { preview.textContent = "Could not load prompt: " + (e.message || e); }
  };
  back.querySelector(".sp-refresh").addEventListener("click", load);
  back.querySelector(".sp-close").addEventListener("click", _asstSpClose);
  back.querySelector(".sp-save").addEventListener("click", () => {
    const field = $("#asst-system");
    if (field) field.value = extra.value;
    _asstSpClose();
    _asstScheduleSave(true);
    toast("System prompt saved", "ok");
  });
  back.addEventListener("keydown", (e) => { if (e.key === "Escape") _asstSpClose(); });
  _asstMountModal(back);
  _asstSpEl = back;
  load();
}

function _asstDoSaveSettings(keepalive) {
  // Never write before the saved settings have been fetched/applied: a
  // pagehide flush on an unopened Assistant tab would overwrite the user's
  // model choices with empty selects.
  if (!_asst.settingsReady) return Promise.resolve();
  try {
    return fetch("/api/assistant/settings", {
      method: "POST", keepalive: !!keepalive, credentials: "include",
      headers: _addonsAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        settings: _asstCollectSettings(),
        client_id: _asst.clientId,
      }),
    }).catch(() => {});
  } catch (_) { return Promise.resolve(); }
}

function _asstScheduleSave(immediate) {
  clearTimeout(_asstSaveTimer);
  if (immediate) { _asstDoSaveSettings(false); return; }
  _asstSaveTimer = setTimeout(() => _asstDoSaveSettings(false), 300);
}

function _asstFlushSettings() {
  clearTimeout(_asstSaveTimer);
  return _asstDoSaveSettings(true);
}

function _asstStartSettingsStream() {
  if (_asst.settingsStream) return;
  try {
    const es = new AuthEventSource("/api/assistant/settings/stream");
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (!msg) return;
        const mine = msg.client_id && msg.client_id === _asst.clientId;
        if (msg.type === "settings" && msg.settings) {
          if (mine || !_asst.loaded) return;
          _asstApplySettings(msg.settings);
          _asst.settingsReady = true;
          return;
        }
        if (msg.type === "models") {
          _asstReloadConfig(true).catch(() => {});
          return;
        }
        if (msg.type === "notification" && msg.notification) {
          const n = msg.notification;
          _asstNotifications.unshift(Object.assign({ id: n.id || String(Date.now()) },
            n, { ts: n.ts || Date.now() / 1000 }));
          _asstNotifBadge();
          if ($("#asst-notif-modal")) _asstRenderNotifications();
          // No live toast: automation results belong in the bell/inbox only.
          return;
        }
        if (msg.type === "theme") {
          if (mine) return;
          api("GET", "/api/settings").then((s) => {
            appSettings = s;
            applyServerUiSettings(s);
          }).catch(() => {});
          return;
        }
        if (msg.type === "todos") {
          const cid = String(msg.chat_id || "");
          if (!cid || cid === (_asst.chatId || "")) {
            _asstTodos = _asstMergeTodos(_asstTodos, Array.isArray(msg.todos) ? msg.todos : []);
            _asstRenderTodos();
          }
          return;
        }
        if (msg.type === "chats") {
          if (mine || !_asst.loaded) return;
          if (msg.action === "deleted") {
            const ids = Array.isArray(msg.chat_ids) && msg.chat_ids.length
              ? msg.chat_ids : (msg.chat_id ? [msg.chat_id] : []);
            _asstHandleRemoteChatDeleted(ids).catch(() => {});
            return;
          }
          if (msg.chat && (msg.action === "saved" || msg.action === "created")) {
            if (msg.action === "saved" && _asstPatchChatRow(msg.chat)) {
              // one row changed: do not rebuild the whole list
            } else {
              _asstUpsertChatSummary(msg.chat);
              _asstRenderChatList();
            }
          } else {
            _asstRefreshChatList();
          }
          if (msg.auto_continue && msg.chat_id === _asst.chatId &&
              !_asst.busy && !_asst.requestActive && !_asst.streaming) {
            const inp = $("#asst-input");
            if (inp) { inp.value = String(msg.auto_continue); _asstAutoGrow(); }
            toast("Sub-agent finished — continuing", "ok");
            asstSend().catch(() => {});
            return;
          }
          if (msg.chat_id && msg.chat_id === _asst.chatId) {
            if (msg.action === "cleared") _asstSelectChat(msg.chat_id);
            else if (msg.action === "saved" &&
                     !_asst.busy && !_asst.streaming) {
              _asstSelectChat(msg.chat_id);
            }
          }
          return;
        }
        if (msg.type === "ask_user" && msg.ask_user) {
          _asstShowQuestion(msg.ask_user);
          return;
        }
        if (msg.type === "ask_user_resolved" && msg.id) {
          if (_asstAskEl && _asstAskEl.dataset.qid === String(msg.id)) _asstAskClose();
          return;
        }
        if (msg.type === "artifacts") {
          if (_asst.loaded && !$("#asst-side-artifacts")?.hidden) {
            _asstLoadArtifacts();
          }
        }
        if (msg.type === "desktop_harnesses") {
          _asstRefreshHarnessState();
        }
      } catch (_) {}
    };
    es.onopen = () => {
      _asst.settingsStreamRetry = 0;
      clearTimeout(_asst.settingsReconnectTimer);
      _asst.settingsReconnectTimer = null;
    };
    es.onerror = () => {
      // Rebuild the stream with capped backoff so live settings/chat/
      // notification sync can never stay dead.
      if (es.readyState !== 2) return;
      if (_asst.settingsStream !== es) return;
      _asst.settingsStream = null;
      const n = Math.min(6, (_asst.settingsStreamRetry || 0) + 1);
      _asst.settingsStreamRetry = n;
      const delay = Math.min(30000, 1000 * (1 << (n - 1)));
      clearTimeout(_asst.settingsReconnectTimer);
      _asst.settingsReconnectTimer = setTimeout(() => {
        _asst.settingsReconnectTimer = null;
        _asstStartSettingsStream();
      }, delay);
    };
    _asst.settingsStream = es;
  } catch (_) {}
}


["#asst-chat", "#asst-vision", "#asst-audio", "#asst-tts", "#asst-embed",
 "#asst-decision", "#asst-collection"].forEach(sel => {
  on(sel, "change", () => {
    _asstScheduleSave(true);
    if (sel === "#asst-chat") {
      const val = $(sel)?.value || "";
      const m = val.match(/^harness:([^:]+)(?::(.+))?$/);
      if (m) {
        _asstHarnessBackend = m[1];
        _asstHarnessModel = m[2] || "";
      } else {
        _asstLastFarmModel = val;
        _asstHarnessBackend = "farm";
        _asstHarnessModel = "";
      }
      _asstUpdateContextBudget();
    }
  });
});
on("#asst-terminal-toggle", "change", () => { _asstUpdateContextSummary(); _asstScheduleSave(true); });
on("#asst-bypass-perms", "change", () => { _asstFlushSettings(); });
on("#asst-compact-pct", "change", () => { _asstScheduleSave(true); _asstUpdateContextBudget(); });
on("#asst-compaction-mode", "change", () => { _asstScheduleSave(true); });
on("#asst-memory-graph", "change", () => { _asstScheduleSave(true); });
on("#asst-memory-rerank", "change", () => { _asstScheduleSave(true); });
on("#asst-extract-model", "change", () => { _asstScheduleSave(true); });
on("#asst-auto-dream", "change", () => { _asstScheduleSave(true); });
on("#asst-dream-model", "change", () => { _asstScheduleSave(true); });
on("#asst-dream-interval", "change", () => { _asstScheduleSave(true); });

on("#asst-dream-reset", "click", async () => {
  if (!confirm("Reset dream memory? This supersedes dream-derived memories, clears the short-term block, and deletes dream snapshots.")) return;
  try {
    const r = await api("POST", "/api/assistant/memory/dream/reset", { snapshots: true });
    if (r && r.ok) toast(`Reset: ${r.reset_memories || 0} memorie(s), ${r.snapshots_removed || 0} snapshot(s)`, "ok");
    else toast("Reset failed: " + ((r && r.error) || "unknown"), "bad");
  } catch (e) { toast("Reset failed: " + (e.message || e), "bad"); }
});
on("#asst-dream-now", "click", async () => {
  const b = $("#asst-dream-now");
  const hint = $("#asst-dream-status");
  if (b) b.disabled = true;
  if (hint) hint.textContent = "dreaming\u2026";
  try {
    const r = await api("POST", "/api/assistant/memory/dream", { force: true });
    if (r && r.ok) {
      const msg = `Dream: ${r.insights || 0} insight(s), ${r.questions || 0} question(s), ${r.written || 0} written` +
        (r.index_path ? ` \u00b7 ${r.index_path}` : "");
      toast(msg, "ok");
      if (hint) hint.textContent = "last dream: just now";
    } else if (r && r.error) {
      toast("Dream failed: " + r.error, "bad");
      if (hint) hint.textContent = "dream failed";
    } else {
      const sk = (r && r.skipped) || "unknown";
      toast("Dream skipped: " + sk, "warn");
      if (hint) hint.textContent = "skipped: " + sk;
    }
  } catch (e) {
    toast("Dream failed: " + (e.message || e), "bad");
    if (hint) hint.textContent = "dream failed";
  } finally { if (b) b.disabled = false; }
});
on("#asst-log", "scroll", () => {
  const el = $("#asst-log");
  _asst.followStream = _asstNearBottom(el, 32);
});
on("#asst-system", "input", () => _asstScheduleSave(false));
on("#asst-name", "input", (e) => {
  _asstApplyAssistantName(e.currentTarget.value);
  _asstScheduleSave(false);
});
on("#asst-system-expand", "click", _asstOpenSystemPrompt);
on("#asst-cloud-save", "click", async (e) => {
  const btn = e.currentTarget;
  const inp = $("#asst-cloud-key");
  const key = (inp?.value || "").trim();
  if (!key) { toast("Paste an Ollama Cloud API key first", "warn"); return; }
  btn.disabled = true;
  const hint = $("#asst-cloud-hint");
  if (hint) hint.textContent = "Testing Ollama Cloud…";
  try {
    const r = await api("POST", "/api/assistant/cloud/models",
      { api_key: key });
    if (inp) inp.value = "";
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    if (hint) {
      hint.textContent = `Key saved — ${r.models.length} cloud model(s). Grant them in Access.`;
    }
    _asstCloseProviderModal();
    toast(`Ollama Cloud ready (${r.models.length} models)`, "ok");
  } catch (err) {
    if (hint) hint.textContent = "Ollama Cloud: " + err.message;
    toast(err.message, "bad");
  }
  btn.disabled = false;
});
on("#asst-cloud-clear", "click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    await api("DELETE", "/api/assistant/cloud/models");
    _asst.cfg = await api("GET", "/api/assistant/config");
    _asstRenderConfig();
    _asstCloseProviderModal();
    toast("Ollama Cloud key cleared", "warn");
  } catch (err) { toast(err.message, "bad"); }
  btn.disabled = false;
});
window.matchMedia("(max-width:720px)").addEventListener?.("change", (e) => {
  if (e.matches) _asstSetSideCollapsed(true);
  _asstSyncMobileChrome();
});
window.addEventListener("popstate", () => {
  if (window.matchMedia("(max-width:720px)").matches &&
      !$("#asst-wrap")?.classList.contains("side-collapsed")) {
    _asstSetSideCollapsed(true, true);
  }
});
on("#asst-drawer-scrim", "click", () => _asstSetSideCollapsed(true));

// Android-style edge swipe: open from the left edge, swipe the drawer left to
// close. Taps/scrim and the system Back button (popstate) also close it.
(function () {
  let sx = 0, sy = 0, active = false;
  document.addEventListener("touchstart", (e) => {
    if (!window.matchMedia("(max-width:720px)").matches) return;
    const t = e.touches && e.touches[0];
    if (!t || !e.target.closest || !e.target.closest("#asst-shell")) return;
    sx = t.clientX; sy = t.clientY; active = true;
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!active) return;
    active = false;
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
    if (dy > 48) return;
    const wrap = $("#asst-wrap");
    if (!wrap) return;
    const closed = wrap.classList.contains("side-collapsed");
    if (closed && sx <= 26 && dx >= 48) _asstSetSideCollapsed(false);
    else if (!closed && dx <= -48) _asstSetSideCollapsed(true);
  }, { passive: true });
})();
window.addEventListener("pagehide", _asstFlushSettings);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") _asstFlushSettings();
});
// Theme sync must work even when the Assistant tab has not been opened yet.
setTimeout(_asstStartSettingsStream, 1200);
setTimeout(_asstModelPollStart, 2500);
setTimeout(_asstNotifPollStart, 1500);

/* =====================================================================
   Farm UI polish module: command palette, status strip, dashboard widgets,
   calm-motion, shortcuts, unified confirm, toast/activity.
   ===================================================================== */
(function () {
  function navTo(name) {
    const b = document.querySelector(`nav button[data-tab="${name}"]`);
    if (b) b.click();
  }
  // Respect the same gating as the sidebar: hidden tabs/actions stay hidden.
  function tabVisible(name) {
    const b = document.querySelector(`nav button[data-tab="${name}"]`);
    return !!(b && !b.hidden && b.offsetParent !== null);
  }

  /* ---------- unified confirm ---------- */
  let _cfResolve = null;
  function closeConfirm(v) {
    $("#confirm-modal")?.classList.add("hidden");
    if (_cfResolve) { const r = _cfResolve; _cfResolve = null; r(v); }
  }
  function confirmAction(opts) {
    const o = opts || {};
    return new Promise((resolve) => {
      _cfResolve = resolve;
      $("#cf-title").textContent = o.title || "Confirm";
      $("#cf-body").textContent = o.body || "";
      const ok = $("#cf-ok");
      ok.textContent = o.ok || "Confirm";
      ok.className = "small " + (o.danger === false ? "" : "danger");
      $("#confirm-modal").classList.remove("hidden");
      setTimeout(() => ok.focus(), 0);
    });
  }
  document.querySelectorAll("#confirm-modal [data-cf-cancel]").forEach(el => el.addEventListener("click", () => closeConfirm(false)));
  on("#cf-ok", "click", () => closeConfirm(true));

  /* ---------- activity feed ---------- */
  const ACTIVITY = [];
  function addActivity(msg, kind) {
    const t = String(msg || "").trim();
    if (!t) return;
    const k = kind === "bad" || kind === "warn" || kind === "ok" ? kind : "info";
    ACTIVITY.unshift({ t, k, at: Date.now() });
    if (ACTIVITY.length > 30) ACTIVITY.length = 30;
    renderActivity();
  }
  function renderActivity() {
    const host = $("#dash-activity");
    if (!host) return;
    if (!ACTIVITY.length) { host.innerHTML = '<span class="hint">Waiting for activity…</span>'; return; }
    host.innerHTML = ACTIVITY.slice(0, 20).map((a) => {
      const d = new Date(a.at);
      const hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      return `<div class="dash-act ${escHtml(a.k)}"><span class="da-dot">●</span><time>${hh}</time><span>${escHtml(a.t)}</span></div>`;
    }).join("");
  }
  // Patch toast: dedupe rapid identical toasts + record activity.
  const _origToast = toast;
  let _lastToast = "", _lastToastAt = 0;
  toast = function (msg, kind = "info", ms = 6000) {
    addActivity(msg, kind);
    const now = Date.now();
    if (msg === _lastToast && now - _lastToastAt < 1500) return;
    _lastToast = msg; _lastToastAt = now;
    return _origToast(msg, kind, ms);
  };

  /* ---------- command palette ---------- */
  let _cmdRows = [], _cmdSel = 0, _cmdCache = { models: null, machines: null };
  const CMD_ACTIONS = [];
  async function armClick(sel, body) {
    const ok = await confirmAction({ title: "Are you sure?", body, ok: "Continue", danger: true });
    if (!ok) return;
    const b = $(sel);
    if (!b) return;
    b.click();
    setTimeout(() => b.click(), 60); // first click arms the inline confirm
  }
  function refreshPaletteIfOpen() {
    if ($("#cmd-palette")?.classList.contains("hidden")) return;
    _cmdRows = buildCmdRows();
    renderPalette();
  }
  function buildCmdRows() {
    const groups = [];
    const tabs = [];
    document.querySelectorAll("nav button[data-tab]").forEach((b) => {
      if (b.hidden || b.offsetParent === null) return;
      const label = (b.querySelector("span")?.textContent || b.textContent || "").trim();
      if (label) tabs.push({ g: "Tabs", t: label, ic: "fa-arrow-right", run: () => b.click() });
    });
    const admin = !!(window.__me && window.__me.admin);
    groups.push(...CMD_ACTIONS.filter((a) => !a.admin || admin), ...tabs);
    return groups;
  }
  function openPalette() {
    _cmdRows = buildCmdRows();
    _cmdSel = 0;
    $("#cmd-input").value = "";
    $("#cmd-palette").classList.remove("hidden");
    renderPalette();
    setTimeout(() => $("#cmd-input")?.focus(), 0);
  }
  function closePalette() { $("#cmd-palette")?.classList.add("hidden"); }
  function paletteMatches() {
    const q = ($("#cmd-input")?.value || "").trim().toLowerCase();
    if (!q) return _cmdRows;
    return _cmdRows.filter((r) => (r.t + " " + r.g).toLowerCase().includes(q));
  }
  function renderPalette() {
    const rows = paletteMatches();
    if (_cmdSel >= rows.length) _cmdSel = Math.max(0, rows.length - 1);
    const host = $("#cmd-results");
    if (!rows.length) { host.innerHTML = '<div class="cmd-empty">No matches.</div>'; $("#cmd-count").textContent = "0"; return; }
    let html = "", lastG = "";
    rows.forEach((r, i) => {
      if (r.g !== lastG) { html += `<div class="cmd-group">${escHtml(r.g)}</div>`; lastG = r.g; }
      html += `<button type="button" class="cmd-row${i === _cmdSel ? " sel" : ""}" data-ci="${i}" role="option" aria-selected="${i === _cmdSel}"><i class="fa-solid ${escHtml(r.ic || "fa-angle-right")} ci"></i><span class="ct">${escHtml(r.t)}</span><span class="ch">${escHtml(r.g)}</span></button>`;
    });
    host.innerHTML = html;
    $("#cmd-count").textContent = rows.length + " result" + (rows.length === 1 ? "" : "s");
    host.querySelectorAll("[data-ci]").forEach((b) => {
      b.onclick = () => runPaletteRow(rows[Number(b.dataset.ci)]);
    });
    host.querySelector(".cmd-row.sel")?.scrollIntoView({ block: "nearest" });
  }
  function runPaletteRow(r) {
    closePalette();
    try { r.run(); } catch (e) { toast(String(e.message || e), "bad"); }
  }
  on("#fs-palette", "click", openPalette);
  on("#cmd-palette [data-cmd-close]", "click", closePalette);
  on("#cmd-input", "input", () => { _cmdSel = 0; renderPalette(); });
  on("#cmd-input", "keydown", (e) => {
    const rows = paletteMatches();
    if (e.key === "ArrowDown") { e.preventDefault(); _cmdSel = Math.min(rows.length - 1, _cmdSel + 1); renderPalette(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); _cmdSel = Math.max(0, _cmdSel - 1); renderPalette(); }
    else if (e.key === "Enter") { e.preventDefault(); if (rows[_cmdSel]) runPaletteRow(rows[_cmdSel]); }
    else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
  });

  /* ---------- status strip ---------- */
  // version chip: fetched once (nothing else in the strip is live locally)
  api("GET", "/api/app-version").then((ver) => {
    const ev = $("#fs-version");
    const v = ver && (ver.current || ver.version || "");
    if (ev && v) ev.textContent = "v" + String(v);
  }).catch(() => {});

  /* ---------- calm motion ---------- */
  function calmOn() {
    const saved = localStorage.getItem("farm-calm");
    if (saved === "1") return true;
    if (saved === "0") return false;
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function applyCalm() {
    const on = calmOn();
    document.documentElement.classList.toggle("calm-motion", on);
    try { if (on) stopBackground(); else applyRibbons(); } catch (_) {}
    const b = $("#fs-calm");
    if (b) { b.classList.toggle("active", on); b.title = on ? "Background motion off — click for full motion" : "Reduce background motion"; }
  }
  function toggleCalm() { localStorage.setItem("farm-calm", calmOn() ? "0" : "1"); applyCalm(); }
  // Exposed for the Settings → Motion checkbox (no status-bar button).
  window.__farmCalmOn = calmOn;
  window.__farmSetCalm = function (on) { localStorage.setItem("farm-calm", on ? "1" : "0"); applyCalm(); };
  applyCalm();

  document.addEventListener("visibilitychange", () => {
    try {
      if (document.visibilityState === "hidden") stopBackground();
      else if (!calmOn()) applyRibbons();
    } catch (_) {}
  });

  /* ---------- command palette hotkey ---------- */
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); openPalette(); }
  });

  window.farmConfirm = confirmAction;
  window.farmPalette = openPalette;
})();

/* Settings search */
(function () {
  const input = document.getElementById("settings-search");
  const tab = document.getElementById("tab-settings");
  if (!input || !tab) return;
  function apply() {
    const q = input.value.trim().toLowerCase();
    let shown = 0, total = 0;
    tab.querySelectorAll(":scope > .card").forEach((card) => {
      if (card.id === "settings-search-card") return;
      total++;
      const hit = !q || card.textContent.toLowerCase().includes(q);
      card.style.display = hit ? "" : "none";
      if (hit) shown++;
    });
    const c = document.getElementById("settings-search-count");
    if (c) c.textContent = q ? `${shown}/${total} sections` : "";
  }
  input.addEventListener("input", apply);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { input.value = ""; apply(); } });
})();

/* Remember Downloads / HF filters */
(function () {
  const ids = ["hf-query", "hf-store", "hf-company", "hf-collection", "hf-company-search"];
  const restore = () => ids.forEach((id) => {
    const el = document.getElementById(id); if (!el) return;
    const v = localStorage.getItem("farm-hf-" + id);
    if (v != null && !el.value) el.value = v;
  });
  ids.forEach((id) => {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener("change", () => localStorage.setItem("farm-hf-" + id, el.value || ""));
    el.addEventListener("input", () => localStorage.setItem("farm-hf-" + id, el.value || ""));
  });
  restore(); setTimeout(restore, 1500); setTimeout(restore, 4000);
})();

/* Gauge deltas (▲/▼ vs previous totals) */

/* Skeleton loaders: upgrade every loadingSpinner() call to a skeleton. */
(function () {
  if (typeof loadingSpinner !== "function") return;
  loadingSpinner = function (label) {
    return '<div class="ui-skeleton-wrap" role="status" aria-live="polite">' +
      '<span class="hint">' + escHtml(label || "Loading…") + '</span>' +
      '<div class="ui-skel"></div><div class="ui-skel" style="width:72%"></div>' +
      '<div class="ui-skel" style="width:46%"></div></div>';
  };
})();

/* ================= Batch 2: unified confirm, empty states, diagnostics ================= */

/* Replace inline two-click arming with the unified confirm modal everywhere. */
(function () {
  if (typeof armed !== "function" || typeof window.farmConfirm !== "function") return;
  armed = function (btn, label) {
    if (btn.dataset.cfConfirmed === "1") {
      delete btn.dataset.cfConfirmed;
      delete btn.dataset.armed;
      return true;
    }
    const body = (btn.getAttribute && btn.getAttribute("title")) || "";
    window.farmConfirm({ title: label || "Are you sure?", body, ok: "Continue", danger: true }).then((ok) => {
      if (!ok) return;
      btn.dataset.cfConfirmed = "1";
      btn.click();
    });
    return false;
  };
})();

/* Reusable empty state with a CTA. */
function emptyStateHTML(icon, title, body, btn, action) {
  return '<div class="empty-state"><div class="es-icon"><i class="fa-solid ' + icon + '"></i></div>' +
    '<div class="es-title">' + escHtml(title) + '</div>' +
    '<p class="hint">' + escHtml(body) + '</p>' +
    (btn ? '<button type="button" class="small" data-empty-action="' + escHtml(action) + '">' + escHtml(btn) + '</button>' : '') +
    '</div>';
}
window.emptyStateHTML = emptyStateHTML;
document.addEventListener("click", function (e) {
  const b = e.target.closest("[data-empty-action]");
  if (!b) return;
  const a = b.dataset.emptyAction;
  if (a === "hf-focus") { const q = $("#hf-query"); if (q) { q.focus(); q.scrollIntoView({ block: "center" }); } }
  else if (a === "groups-new") { $("#grp-add")?.click(); }
  else if (a === "new-chat") { $("#asst-chat-new")?.click(); }
  else if (a === "models-downloads") { document.querySelector('nav button[data-tab="downloads"]')?.click(); setTimeout(() => $("#hf-query")?.focus(), 150); }
  else if (a === "machines-add") { document.querySelector("#machine-form")?.scrollIntoView({ behavior: "smooth", block: "center" }); document.querySelector("#machine-form input, #machine-form select")?.focus(); }
});


/* ===================== Help & documentation (auth-gated) ===================== */
(function () {
  function tabVis(name) {
    const b = document.querySelector(`nav button[data-tab="${name}"]`);
    return !!(b && !b.hidden && b.offsetParent !== null);
  }
  function isAdmin() { return !!(window.__me && window.__me.admin); }
  function gateOK(g) {
    if (!g) return true;
    if (g === "admin") return isAdmin();
    if (typeof g === "function") { try { return !!g(); } catch (_) { return false; } }
    return tabVis(g);
  }

  const DOCS = [
    /* ---------------- Basics ---------------- */
    { id: "start-here", cat: "Basics", title: "Start here", icon: "fa-map-signs", gate: null, search: "start here quickstart tasks provider model harness memory troubleshoot",
      body: `<p>Pick the job you are trying to do. Each step opens a short page; the full docs are also searchable by the Harness.</p>
      <div class="docs-task-grid">
        <button type="button" class="docs-task" data-doc-go="cloud"><b>Add a model provider</b><span>Local models, OpenAI-compatible APIs, cloud harnesses.</span></button>
        <button type="button" class="docs-task" data-doc-go="harness"><b>Use the Harness</b><span>Chat, tools, vision, documents, agents.</span></button>
        <button type="button" class="docs-task" data-doc-go="harness-memory"><b>Set up memory</b><span>Notes, Qdrant collections, Obsidian.</span></button>
        <button type="button" class="docs-task" data-doc-go="troubleshooting"><b>Fix a problem</b><span>Ports, Docker, interrupted replies.</span></button>
      </div>
      <h4>First run, in order</h4>
      <ol><li><b>Providers</b>: the installer sets up local models; add any API providers in Harness Settings → Providers.</li>
      <li><b>Models</b>: choose the chat, vision, audio and embedding models in Harness Settings → Models.</li>
      <li><b>Memory</b>: Qdrant and Obsidian run on this computer; check them under Add-ons → Memory.</li>
      <li><b>Terminal</b>: pick this computer or the Docker sandbox in the Machine tab.</li></ol>` },
    { id: "overview", cat: "Basics", title: "Overview", icon: "fa-compass", gate: null, search: "start intro overview local",
      body: `<p>Llama Harness is an AI workspace that runs on this computer: chat with tools, memory, sub-agents, a Kanban board, automations and a terminal.</p>
      <ul><li>Models come from local engines (llama.cpp, Ollama) or any provider you add.</li>
      <li>The sidebar has the Harness, the add-ons (MCP, Skills, Prompts, Agents, Plugins, Memory, Terminals) and Settings.</li>
      <li>Search (top bar or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>) jumps anywhere.</li>
      <li>Press <kbd>?</kbd> or the <b>Help</b> button for this documentation.</li></ul>` },
    { id: "appearance", cat: "Basics", title: "Appearance & motion", icon: "fa-palette", gate: null, search: "theme dark light motion animations calms reduce accessibility background sidebar",
      body: `<p>Choose a theme family and light/dark mode under <b>Settings → Theme</b>; themes apply instantly and sync to other signed-in clients.</p>
      <ul><li><b>Motion</b> (same Theme section) switches the animated background and ambient effects on or off. It is remembered on this device and also honors your OS <code>prefers-reduced-motion</code> setting.</li>
      <li>The setting is client-local (<code>localStorage</code>), so a calm dashboard stays calm across theme changes and reloads.</li></ul>` },
    /* ---------------- Harness ---------------- */
    { id: "harness", cat: "Harness", title: "Harness chat", icon: "fa-wand-magic-sparkles", gate: "assistant", search: "chat composer vision audio dictation documents memory tools model commands name retry reconnect reliability",
      body: `<p>One per-user chat with tools, vision, dictation and document memory.</p>
      <ul><li>Pick the chat model in Settings → Models; set an <b>Assistant name</b> in Settings → Generation. The name is injected into the system prompt so the model introduces itself correctly.</li>
      <li><b>+</b> queues images (vision) or documents (memory). The mic transcribes into the box (no auto-send).</li>
      <li>Type <code>/</code> for commands (e.g. <code>/model</code>, <code>/session</code>).</li>
      <li>The selected model/provider usage appears next to <b>Type / for commands</b>; click it for detail.</li>
      <li>Live sync reconnects automatically. If a reply is cut off, the error card offers <b>Retry</b> (and <b>Details</b>); a finished turn is saved server-side.</li></ul>` },
    { id: "harness-tools", cat: "Harness", title: "Skills, MCP & plugins", icon: "fa-puzzle-piece", gate: "assistant", search: "skills mcp servers prompts plugins tools permissions grants selection",
      body: `<p>Only checked Skills and MCP servers are offered to the native model. Skills are scoped to your key; MCP servers expose tools; Prompts become slash commands; Plugins add tools and hooks.</p>
      <div class="docs-note">Cloud harnesses receive the local MCP endpoint, which mirrors the native tools as <code>farm_&lt;name&gt;</code> and exposes your MCP servers. Per-chat MCP selection is not yet applied to ACP sessions.</div>` },
    { id: "docs-tools", cat: "Harness", title: "Docs tools", icon: "fa-book-open", gate: "assistant", search: "docs documentation read search list help tool farm_docs_list farm_docs_search farm_docs_read",
      body: `<p>The Harness can read its own documentation. Three read-only tools are available to native models, cloud provider models, ACP cloud harnesses (as <code>farm_docs_*</code>), and sub-agents:</p>
      <ul><li><code>docs_list</code> — list installed pages with slug, title, description, size.</li>
      <li><code>docs_search</code> — keyword search, returning slug, line, score, and a snippet.</li>
      <li><code>docs_read</code> — read a page by slug, optionally one section heading.</li></ul>
      <div class="docs-note">Use these only for questions about Llama Harness itself — setup, settings, add-ons and the Harness. For upstream llama.cpp, model releases, general programming, or library docs, ask the Harness to use web search or an MCP docs server instead.</div>` },
    { id: "harness-memory", cat: "Harness", title: "Memory (RAG)", icon: "fa-brain", gate: "assistant", search: "memory qdrant collection rag obsidian documents recall ingest",
      body: `<p>Memory is tool-driven: the model calls <code>search_memory</code> when it needs stored context. Pick a collection, upload docs from the composer. Qdrant and Obsidian run on this computer.</p>` },
    { id: "harness-terminal", cat: "Harness", title: "Terminal & artifacts", icon: "fa-terminal", gate: "assistant", search: "terminal sandbox open terminal companion harness artifacts download zip",
      body: `<p>The model can run terminal commands on this computer or in the Docker Open Terminal sandbox. Files saved to the artifacts folder appear in the Artifacts tab (download/ZIP/delete).</p>
      <div class="docs-note">The sandbox is a convenience boundary, not a hard security boundary.</div>` },
    { id: "harness-agents", cat: "Harness", title: "Sub-agents & todos", icon: "fa-sitemap", gate: "assistant", search: "agents sub-agents todos tasks capacity reports profiles",
      body: `<p>Independent subtasks run as background sub-agents with their own context and tool loop. The Agents panel shows status/slots/context; completed runs return a report. Todos show the live checklist.</p><p>The same panel has an <b>Agents / Board</b> switch: Board opens the Harness-authored Kanban board (claims, deps, epics, auto-dispatch).</p><p>Cloud harnesses ask through <code>farm_ask_user</code>, which opens the normal question modal.</p>` },
    { id: "automations", cat: "Harness", title: "Automations", icon: "fa-clock-rotate-left", gate: "assistant", search: "automations cron once event heartbeat scheduled tasks runs history",
      body: `<p>Schedule tasks or heartbeats (cron, one-time, or event triggers). Each run has a history you can open, and results can notify you.</p>` },
    { id: "usage", cat: "Harness", title: "Usage & limits", icon: "fa-gauge-high", gate: "assistant", search: "usage limits remaining quota balance credits ollama openrouter deepseek tokens budget provider unsupported",
      body: `<p>At-a-glance usage combines today's Harness token budget, Ollama Cloud, and provider balances. The selected provider's line sits next to <code>Type / for commands</code>; click it for detail.</p>
      <ul>      <li><b>Harness</b>: tokens used today vs the daily cap.</li>
      <li><b>Ollama Cloud</b>: included/purchased balance and 24h spend.</li>
      <li><b>OpenRouter</b>: per-key remaining/usage. <b>DeepSeek</b>: total/granted/topped-up.</li>
      <li><b>OpenAI / Anthropic</b>: spend only, with an Admin API key. <b>Gemini / Qwen / OpenCode</b>: not exposed; shown explicitly.</li></ul>
      <div class="docs-note">Summary is cached 60s; the detail modal has Refresh. ACP harness usage appears after the first turn when the adapter emits it.</div>` },
    { id: "cloud", cat: "Harness", title: "Cloud providers", icon: "fa-cloud", gate: "assistant", search: "cloud ollama openrouter openai deepseek qwen gemini opencode anthropic provider keys usage balance remaining",
      body: `<p>Add cloud providers in Harness Settings → Providers: Ollama Cloud, OpenRouter, OpenAI, DeepSeek, Qwen, Gemini, OpenCode, and Anthropic (through a local bridge). Keys are stored encrypted on this computer.</p>
      <p>Each provider modal now shows a usage line and cards for the loaded models. Ollama/OpenRouter/DeepSeek expose balances; OpenAI/Anthropic need an Admin key; Gemini/Qwen/OpenCode are marked not exposed.</p>` },
    { id: "addons-mcp", cat: "Addons", title: "MCP host", icon: "fa-server", gate: "addons-mcp", search: "mcp model context protocol host servers tools registry grants",
      body: `<p>Run MCP servers on this computer behind one endpoint. The Harness can call their tools.</p><p>ACP cloud harnesses use the same endpoint, including native tools mirrored as <code>farm_&lt;name&gt;</code> and <code>farm_ask_user</code>. Per-chat MCP selection does not yet scope ACP sessions.</p>` },
    { id: "addons-skills", cat: "Addons", title: "Skills host", icon: "fa-graduation-cap", gate: "addons-skills", search: "skills host catalog export zip scoped tokens opencode sync",
      body: `<p>Keep private Agent Skills in a local catalog; export zips and share them with OpenCode.</p>` },
    { id: "addons-prompts", cat: "Addons", title: "Prompt library", icon: "fa-scroll", gate: "addons-prompts", search: "prompts library catalog promptmd slash commands host",
      body: `<p>Browse a public prompt catalog, install reusable prompts, and serve them as slash commands in the Harness.</p>` },
    { id: "addons-plugins", cat: "Addons", title: "Plugins catalog", icon: "fa-plug-circle-bolt", gate: "addons-plugins", search: "plugins catalog opencode desktop plugins install grants",
      body: `<p>Plugin catalog (OpenCode-style packages work without OpenCode installed). Plugin tools go through the permission policy.</p>` },
    { id: "addons-memory", cat: "Addons", title: "Memory addon", icon: "fa-brain", gate: "addons-rag", search: "memory qdrant obsidian raft brain visualizer collections pools",
      body: `<p>The memory stack: Qdrant, the Obsidian graph, and the live Points/Brain visualizer.</p>` },
    { id: "addons-terminal", cat: "Addons", title: "Terminals", icon: "fa-terminal", gate: "addons-terminal", search: "terminal open terminal sandbox docker per user artifacts egress",
      body: `<p>The Open Terminal sandbox (needs Docker). Set an egress allowlist if needed.</p>` },
    { id: "host-deps", cat: "Help", title: "Host dependencies", icon: "fa-screwdriver-wrench", gate: "admin", search: "host deps docker node uv pipx git install detect",
      body: `<p>Docker/Node/uv/pipx/git are detected and (optionally) installed on this computer with OS-aware recipes.</p>` },
    /* ---------------- Help ---------------- */
    { id: "troubleshooting", cat: "Help", title: "Troubleshooting", icon: "fa-life-ring", gate: null, search: "port in use docker model not found interrupted download failed",
      body: `<h4>Port already in use</h4><p>Another program holds a port the Harness needs. The error names the port: close that program and retry.</p>
      <h4>Docker not running</h4><p>The sandbox and Qdrant need Docker. Start Docker Desktop (or the Docker service) and retry under Harness Settings → Local.</p>
      <h4>Model not found</h4><p>Pick a model from a configured provider in Harness Settings → Models.</p>
      <h4>Response interrupted</h4><p>A dropped stream is detected even without the final frame. In the web Harness use the error card's <b>Retry</b>; in the TUI use <code>/retry</code>. Live sync reconnects on its own.</p>
      <h4>Download failed</h4><p>Retry from Harness Settings → Local; partial downloads resume.</p>` },
    { id: "faq", cat: "Help", title: "FAQ", icon: "fa-circle-question", gate: null, search: "faq cpu data privacy common questions",
      body: `<p><b>Does anything leave this computer?</b> Only requests to providers you add. <b>Can I run CPU-only?</b> Yes; local models run slower. <b>Where is my data?</b> In the folder you chose at install.</p>` },
    { id: "tui", cat: "Help", title: "Terminal UI (lrf)", icon: "fa-keyboard", gate: null, search: "tui lrf harness commands session model search settings export mouse copy retry reconnect outbox interrupted",
      body: `<p>The <code>lrf</code>/<code>harness</code> TUI shares the Harness. Commands include <code>/session</code>, <code>/model</code>, <code>/search</code>, <code>/settings</code> (including <b>Assistant name</b>), <code>/export</code>, and <code>/retry</code>. Mouse capture is on by default: the wheel scrolls and clicking tool/thinking/agent cards expands them. For terminal-native selection/copy use <code>LRF_MOUSE=0</code> (or hold Shift while dragging in most terminals). Ctrl/Cmd+K opens commands.</p>
      <ul><li><code>/model</code> shows Local, Ollama Cloud, all configured providers, and every unconfigured provider preset; picking one opens its setup. Unavailable cloud harnesses are listed with their install/login hint.</li>
      <li>Memory maintenance: <code>/memory status</code>, <code>/memory extract</code>, <code>/memory download</code>, plus ensure/create/clear/delete.</li>
      <li>Provider balances and the selected-provider usage strip are web-only for now; use the web Usage card.</li>
      <li>Live sync and the agent side panel reconnect automatically with capped backoff after a restart.</li>
            <li>Transient reads retry; if a reply is cut off before any text, the message is kept in a local outbox and <code>/retry</code> works even after relaunching.</li></ul>` },
    { id: "license", cat: "Help", title: "License", icon: "fa-scale-balanced", gate: null, search: "license agpl mit llama.cpp llama-swap",
      body: `<p>This app is AGPL-3.0; llama.cpp is MIT under its own terms. Network use of modified versions must offer corresponding source.</p>` },
  ];
  let cur = localStorage.getItem("farm-docs-topic") || "overview";

  function visible(q) {
    q = String(q || "").trim().toLowerCase();
    return DOCS.filter((d) => gateOK(d.gate) &&
      (!q || (d.title + " " + (d.search || "") + " " + d.body).toLowerCase().includes(q)));
  }
  function render() {
    const list = visible($("#docs-search")?.value || "");
    const nav = $("#docs-nav"), content = $("#docs-content");
    if (!nav || !content) return;
    if (!list.length) { nav.innerHTML = '<span class="docs-empty">No topics.</span>'; content.innerHTML = '<div class="docs-empty">No matching help.</div>'; return; }
    if (!list.some((d) => d.id === cur)) cur = list[0].id;
    let navHtml = "", lastCat = "";
    for (const d of list) {
      if (d.cat && d.cat !== lastCat) { navHtml += `<div class="docs-cat">${escHtml(d.cat)}</div>`; lastCat = d.cat; }
      navHtml += `<button type="button" data-doc="${d.id}" class="${d.id === cur ? "sel" : ""}"><i class="fa-solid ${d.icon}"></i>${escHtml(d.title)}</button>`;
    }
    nav.innerHTML = navHtml;
    nav.querySelectorAll("[data-doc]").forEach((b) => {
      b.onclick = () => { cur = b.dataset.doc; localStorage.setItem("farm-docs-topic", cur); render(); };
    });
    const d = list.find((x) => x.id === cur) || list[0];
    const related = DOCS.filter((x) => gateOK(x.gate) && x.cat === d.cat && x.id !== d.id).slice(0, 6);
    const relatedHtml = related.length
      ? `<div class="docs-related"><b>Related</b> ${related.map((x) =>
          `<button type="button" class="docs-related-link" data-doc-go="${x.id}">${escHtml(x.title)}</button>`).join("")}</div>`
      : "";
    const ask = tabVis("assistant")
      ? `<button type="button" class="docs-ask" data-ask-doc="${d.id}"><i class="fa-solid fa-wand-magic-sparkles"></i> Ask the Harness about this</button>`
      : "";
    content.innerHTML = `<h3><i class="fa-solid ${d.icon}" style="color:var(--accent)"></i> ${escHtml(d.title)}</h3>` +
      d.body + `<div class="docs-footer">${ask}${relatedHtml}</div>`;
    content.querySelectorAll("[data-doc-go]").forEach((b) => {
      b.onclick = () => { cur = b.dataset.docGo; localStorage.setItem("farm-docs-topic", cur); render(); };
    });
    content.querySelectorAll("[data-ask-doc]").forEach((b) => {
      b.onclick = () => askHarnessAbout(b.dataset.askDoc, d);
    });
  }
  function askHarnessAbout(id, d) {
    closeDocs();
    const tab = document.querySelector('nav button[data-tab="assistant"]');
    if (!tab || tab.hidden) { toast("Your key does not have the Harness surface", "warn"); return; }
    tab.click();
    setTimeout(() => {
      const input = document.querySelector("#asst-input");
      if (!input) { toast("Open the Harness to ask", "warn"); return; }
      input.value = `Use docs_search and docs_read to explain the "${d.title}" help topic (slug: ${id}). Focus on what I should do next.`;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    }, 350);
  }
  function openDocs() {
    if (!$("#login-modal")?.classList.contains("hidden")) return;
    $("#docs-modal")?.classList.remove("hidden");
    render();
    setTimeout(() => $("#docs-search")?.focus(), 0);
  }
  function closeDocs() { $("#docs-modal")?.classList.add("hidden"); }

  on("#fs-help", "click", openDocs);
  document.querySelectorAll("#docs-modal [data-docs-close]").forEach((el) => el.addEventListener("click", closeDocs));
  on("#docs-search", "input", render);
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target?.tagName || "")) || e.target?.isContentEditable;
    if (!typing && e.key === "?") { e.preventDefault(); openDocs(); }
    if (e.key === "Escape" && !$("#docs-modal")?.classList.contains("hidden")) closeDocs();
  });
  window.openFarmDocs = openDocs;
})();

/* User page credential switcher: API key / URL / URL+key, side by side. */
(function () {
  const card = $("#acc-my-key-card");
  if (!card) return;
  let mode = localStorage.getItem("farm-cred-mode") || "key";
  function values() {
    const key = card.dataset.credKey || "";
    const url = card.dataset.credUrl || "";
    return { key, url, both: `URL: ${url}\nKey: ${key}` };
  }
  function render() {
    const v = values();
    const val = mode === "url" ? v.url : mode === "both" ? v.both : v.key;
    const el = $("#acc-cred-value");
    if (el) { el.textContent = val; el.style.whiteSpace = mode === "both" ? "pre-wrap" : "nowrap"; }
    card.querySelectorAll("[data-cred]").forEach((b) => b.classList.toggle("active", b.dataset.cred === mode));
    const btn = $("#acc-cred-copy");
    if (btn) btn.innerHTML = '<i class="fa-solid fa-copy"></i> Copy' + (mode === "url" ? " URL" : mode === "both" ? " both" : " key");
  }
  window.__renderCred = render;
  card.querySelectorAll("[data-cred]").forEach((b) => {
    b.onclick = () => { mode = b.dataset.cred; localStorage.setItem("farm-cred-mode", mode); render(); };
  });
  on("#acc-cred-copy", "click", async () => {
    const v = values();
    const val = mode === "url" ? v.url : mode === "both" ? v.both : v.key;
    try { await copyText(val); toast("copied", "ok"); }
    catch (_) { toast("clipboard unavailable", "bad"); }
  });
  render();
})();

/* Settings → Motion: nice on/off chip-switch for animations. */
(function () {
  const b = document.getElementById("set-calm");
  if (!b) return;
  const lbl = document.getElementById("set-calm-label");
  function sync() {
    const animOn = !(window.__farmCalmOn && window.__farmCalmOn());
    b.setAttribute("aria-pressed", animOn ? "true" : "false");
    if (lbl) lbl.textContent = animOn ? "Animations on" : "Animations off";
  }
  b.addEventListener("click", () => {
    const animOn = b.getAttribute("aria-pressed") === "true";
    // calm is the inverse of "animations on": pass the CURRENT animOn so the
    // state flips (on -> off, off -> on).
    if (window.__farmSetCalm) window.__farmSetCalm(animOn);
    sync();
  });
  sync();
})();


/* Calm must win even if a theme change tries to restart the background. */
(function () {
  if (typeof applyRibbons !== "function") return;
  const orig = applyRibbons;
  applyRibbons = function () {
    if (window.__farmCalmOn && window.__farmCalmOn()) {
      try { stopBackground(); } catch (_) {}
      const cv = document.getElementById("bg-waves");
      if (cv) cv.style.display = "none";
      return;
    }
    return orig.apply(this, arguments);
  };
})();

try {
  _modelPickerAttach($("#addons-agent-edit-model"), "Agent model");
  _modelPickerAttach($("#asst-auto-model"), "Automation model");
} catch (_) {}

setInterval(() => {
  try {
    const onAssistant = document.querySelector('#tab-assistant.active');
    const settingsOpen = !$("#asst-settings-modal")?.classList.contains("hidden");
    if (onAssistant || settingsOpen) _asstLoadBackendPicker();
  } catch (_) {}
}, 30000);

// Add-on pages open from Settings → Local (they are not in the sidebar).
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-open-tab]");
  if (!b) return;
  const t = document.querySelector(`nav button[data-tab="${b.dataset.openTab}"]`);
  if (t) t.click();
});

// Top-bar Settings button: toggles between Settings and the Harness.
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("#fs-settings");
  if (!b) return;
  const onHarness = !!document.querySelector('nav button[data-tab="assistant"].active');
  const t = document.querySelector(`nav button[data-tab="${onHarness ? "settings" : "assistant"}"]`);
  if (t) t.click();
  _fsSettingsLabel();
});
function _fsSettingsLabel() {
  const b = document.getElementById("fs-settings");
  if (!b) return;
  const onHarness = !!document.querySelector('nav button[data-tab="assistant"].active');
  // only shown off the Harness: the Harness has its own Settings button
  b.hidden = onHarness;
  b.innerHTML = '<i class="fa-solid fa-arrow-left"></i> Back to Harness';
}
document.addEventListener("click", () => setTimeout(_fsSettingsLabel, 0));
setTimeout(_fsSettingsLabel, 0);

// ---- Local Omni llama-server settings (Settings → Local) ----
async function _omniCfgLoad() {
  if (!$("#omni-ctx")) return;
  try {
    const r = await api("GET", "/api/standalone/omni/config");
    const c = r.config || {};
    const opts = ['<option value="">default</option>'].concat((r.cache_types || []).map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`)).join("");
    $("#omni-ck").innerHTML = opts; $("#omni-cv").innerHTML = opts;
    $("#omni-ctx").value = c.ctx || ""; $("#omni-parallel").value = c.parallel || 0;
    $("#omni-ngl").value = c.ngl || ""; $("#omni-fa").value = c.flash_attn || "";
    $("#omni-ck").value = c.cache_k || ""; $("#omni-cv").value = c.cache_v || "";
    $("#omni-flags").value = c.flags || "";
    $("#omni-jinja").checked = c.jinja !== false;
    const m = r.model || {};
    if (m.max_ctx) $("#omni-ctx").max = m.max_ctx;
    const est = () => {
      const el = $("#omni-estimate");
      if (!el || !m.kv_elems_per_token) return;
      const kb = m.kv_bytes || {}, half = m.kv_elems_per_token / 2;
      const ctx = Number($("#omni-ctx").value || 0);
      const kv = ctx * half * ((kb[$("#omni-ck").value] || 2) + (kb[$("#omni-cv").value] || 2));
      const gb = (b) => (b / 1024 ** 3).toFixed(1);
      el.textContent = `Needs about ${gb(m.weights + kv)} GB (model ${gb(m.weights)} + KV cache ${gb(kv)})`
        + (m.max_ctx ? ` · Omni's max context: ${m.max_ctx.toLocaleString()}` : "")
        + (m.max_ctx && ctx > m.max_ctx ? " — above the max" : "");
    };
    ["#omni-ctx", "#omni-ck", "#omni-cv"].forEach(id => { const el = $(id); if (el) el.oninput = el.onchange = est; });
    est();
    $("#omni-reset").onclick = () => {
      const d = r.defaults || {};
      $("#omni-ctx").value = d.ctx; $("#omni-parallel").value = d.parallel;
      $("#omni-ngl").value = d.ngl || ""; $("#omni-fa").value = d.flash_attn || "";
      $("#omni-ck").value = d.cache_k || ""; $("#omni-cv").value = d.cache_v || "";
      $("#omni-jinja").checked = d.jinja !== false; $("#omni-flags").value = "";
      est();
    };
  } catch (_) {}
}
document.addEventListener("click", async (e) => {
  if (e.target.closest && e.target.closest('[data-asst-sec="local"],[data-asst-goto="local"]')) setTimeout(_omniCfgLoad, 0);
  if (!(e.target.closest && e.target.closest("#omni-save"))) return;
  const st = $("#omni-cfg-status");
  if (st) st.textContent = "Saving and restarting Omni…";
  try {
    const r = await api("POST", "/api/standalone/omni/config", {
      ctx: Number($("#omni-ctx").value || 0) || 32768,
      parallel: Number($("#omni-parallel").value || 0),
      ngl: $("#omni-ngl").value.trim(), flash_attn: $("#omni-fa").value,
      cache_k: $("#omni-ck").value, cache_v: $("#omni-cv").value,
      jinja: !!$("#omni-jinja")?.checked,
      flags: $("#omni-flags").value.trim(),
    });
    const s = r.status || {};
    if (st) st.textContent = s.running ? "Saved. Omni restarted." : (s.error ? "Saved, but Omni did not start: " + s.error : "Saved.");
    toast("Omni settings saved", "ok");
  } catch (err) {
    if (st) st.textContent = "";
    toast("Omni settings: " + (err.message || err), "bad");
  }
});


// Desktop app: offer the switch back to farm mode (the two modes share nothing;
// the app asks to confirm, then restarts).
(() => {
  const sw = window.companionLocal && window.companionLocal.switchMode;
  const row = document.getElementById("asst-mode-switch");
  if (!row || typeof sw !== "function") return;
  row.hidden = false;
  document.getElementById("asst-mode-farm")?.addEventListener("click", () => sw("farm"));
})();

/* ---------- Continue mode (local Harness settings) ---------- */
(function () {
  const st = { order: [], chat: [], enabled: false, loaded: false };
  const q = (x) => document.querySelector(x);
  const esc = (v) => String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const label = (v) => {
    try { if (typeof _asstModelDisplayLabel === "function") return _asstModelDisplayLabel(v); } catch (_) {}
    return v;
  };
  const group = (v) => {
    v = String(v || "");
    if (v.startsWith("ollama:")) return "Ollama Cloud";
    if (v.startsWith("prov:")) {
      const pid = v.slice(5).split(":")[0];
      try { if (typeof _asstProviderLabel === "function") return _asstProviderLabel(pid); } catch (_) {}
      return "Providers";
    }
    return "Local";
  };
  function opts(cur) {
    const seen = new Set(), groups = new Map();
    for (const v of (st.chat || [])) {
      if (String(v).startsWith("harness:")) continue;
      seen.add(v);
      const k = group(v);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(v);
    }
    let html = '<option value="">(select model)</option>';
    for (const [k, arr] of groups) {
      html += '<optgroup label="' + esc(k) + '">';
      for (const v of arr) {
        html += '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") +
          ">" + esc(label(v)) + "</option>";
      }
      html += "</optgroup>";
    }
    let hs = [];
    try { hs = (typeof _asstHarnessBackends !== "undefined" ? _asstHarnessBackends : []) || []; } catch (_) {}
    for (const d of hs) {
      if (!d || !d.available || !d.id) continue;
      const base = (d.label || d.id) + (d.host ? " · " + d.host : "");
      const av = "harness:" + d.id;
      seen.add(av);
      let rows = '<option value="' + esc(av) + '"' + (cur === av ? " selected" : "") +
        ">" + esc(base + " · Auto") + "</option>";
      for (const m of (d.models || [])) {
        const mv = String(m.value || ""); if (!mv) continue;
        const val = av + ":" + mv; seen.add(val);
        const nm = mv === "default"
          ? "Auto" + (m.description ? " (" + m.description + ")" : "")
          : String(m.name || mv);
        rows += '<option value="' + esc(val) + '"' + (cur === val ? " selected" : "") +
          ">" + esc(nm) + "</option>";
      }
      html += '<optgroup label="' + esc(base) + '">' + rows + "</optgroup>";
    }
    if (cur && !seen.has(cur)) {
      html += '<option value="' + esc(cur) + '" selected>' + esc(cur) + " · unavailable</option>";
    }
    return html;
  }
  function render() {
    const box = q("#lcm-list"); if (!box) return;
    if (!st.order.length) {
      box.innerHTML = '<p class="hint" style="margin:0">No fallbacks yet.</p>';
      return;
    }
    box.innerHTML = st.order.map((v, i) =>
      '<div class="row" style="align-items:center; gap:6px">' +
        '<span class="hint" style="width:20px; text-align:right">' + (i + 1) + '</span>' +
        '<select class="lcm-sel" style="flex:1" data-i="' + i + '">' + opts(v) + '</select>' +
        '<button type="button" class="small lcm-up" data-i="' + i + '" title="Up" ' + (i === 0 ? "disabled" : "") + '>↑</button>' +
        '<button type="button" class="small lcm-down" data-i="' + i + '" title="Down" ' + (i === st.order.length - 1 ? "disabled" : "") + '>↓</button>' +
        '<button type="button" class="small danger lcm-del" data-i="' + i + '" title="Remove">✕</button>' +
      "</div>").join("");
    try {
      (box.querySelectorAll("select.lcm-sel") || []).forEach((sel) => {
        if (typeof _modelPickerAttach === "function") {
          _modelPickerAttach(sel, "Continue mode · model");
        }
      });
    } catch (_) {}
  }
  async function load() {
    try {
      const [sr, cfg] = await Promise.all([
        api("GET", "/api/assistant/settings"),
        api("GET", "/api/assistant/config"),
      ]);
      const s = (sr && sr.settings) || {};
      st.chat = (cfg && cfg.chat) || [];
      try {
        if (typeof _asstLoadBackendPicker === "function") await _asstLoadBackendPicker();
      } catch (_) {}
      st.order = Array.isArray(s.continue_order) ? s.continue_order.slice() : [];
      st.enabled = !!s.continue_mode;
      st.loaded = true;
      const en = q("#lcm-enabled"); if (en) en.checked = st.enabled;
      render();
    } catch (e) { /* ignore until logged in */ }
  }
  async function save() {
    const en = q("#lcm-enabled");
    st.enabled = !!(en && en.checked);
    try {
      await api("POST", "/api/assistant/settings",
        { settings: { continue_mode: st.enabled, continue_order: st.order },
          client_id: (typeof _asst !== "undefined" && _asst.clientId) || "" });
      const s = q("#lcm-status");
      if (s) { s.textContent = "Saved"; setTimeout(() => { s.textContent = ""; }, 1500); }
    } catch (e) {
      const s = q("#lcm-status");
      if (s) s.textContent = "Save failed: " + (e && e.message ? e.message : e);
    }
  }
  let lcmSaveTimer = 0;
  function lcmAutoSave() {
    clearTimeout(lcmSaveTimer);
    lcmSaveTimer = setTimeout(() => { save(); }, 400);
  }
  document.addEventListener("click", (ev) => {
    if (ev.target.closest && ev.target.closest("#lcm-add")) {
      st.order.push(""); render(); lcmAutoSave(); return;
    }
    if (ev.target.closest && ev.target.closest("#lcm-save")) { save(); return; }
    const up = ev.target.closest && ev.target.closest("#lcm-list .lcm-up");
    const dn = ev.target.closest && ev.target.closest("#lcm-list .lcm-down");
    const del = ev.target.closest && ev.target.closest("#lcm-list .lcm-del");
    if (up || dn) {
      const i = parseInt((up || dn).dataset.i, 10);
      const j = up ? i - 1 : i + 1;
      if (j >= 0 && j < st.order.length) {
        const t = st.order[i]; st.order[i] = st.order[j]; st.order[j] = t; render(); lcmAutoSave();
      }
    } else if (del) {
      st.order.splice(parseInt(del.dataset.i, 10), 1); render(); lcmAutoSave();
    }
  });
  document.addEventListener("change", (ev) => {
    if (ev.target && ev.target.classList && ev.target.classList.contains("lcm-sel")) {
      st.order[parseInt(ev.target.dataset.i, 10)] = ev.target.value;
      lcmAutoSave();
    } else if (ev.target && ev.target.id === "lcm-enabled") {
      save();
    }
  });
  try { load(); } catch (_) {}
  window._lcmGetState = () => (st.loaded
    ? { enabled: !!((q("#lcm-enabled") || {}).checked),
        order: st.order.slice() } : null);
  window._lcmApply = (enabled, order) => {
    if (Array.isArray(order)) st.order = order.slice();
    if (typeof enabled === "boolean") st.enabled = enabled;
    if (!st.loaded) st.loaded = true;
    const en = q("#lcm-enabled");
    if (en) en.checked = st.enabled;
    render();
  };
  setTimeout(load, 1200);
})();

