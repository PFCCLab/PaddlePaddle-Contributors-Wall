// PPCard: draws a PaddlePaddle crew card on canvas.
//
// Front: Paddle-blue enamel. The right two thirds are the sea chart every
// card shares (each repository an island, grouped into seas); the owner's
// ports are lit, ringed by ripples (more rings, more commits), and joined by
// their route in the order they first landed. The PaddlePaddle mark is two
// rowers; their stems lean 31 degrees, and so does every stroke on the card.
//
// Back: paper on a plain grid. The logbook (one oar stroke per month since
// August 2016), a row of minted marks, the owner's first commit, a QR seal,
// and the SHA-256 seal in full along the foot, over a guilloche grown from
// that seal, so no two backs match.
//
//   PPCard.ready                         resolves once the mark is loaded
//   PPCard.face(url)                     -> Promise<Image|null>
//   PPCard.render(canvases, c, side, env, cssWidth)
//   PPCard.composite(c, side, env, k)   -> one canvas, corners clipped
//   PPCard.hit(side, env, ux, uy)        -> { kind, ... } | null
//   PPCard.chart(ctx, chart, rect, opts) the sea chart on its own
//   PPCard.badgesOf(c, chart), PPCard.badge(ctx, b, cx, cy, r)   the marks
(function () {
  const W = 1000, H = 631, R = 40, M = 56;
  const SANS = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const NUM = '"SF Pro Display", "SF Pro Text", -apple-system, system-ui, "Segoe UI", "PingFang SC", sans-serif';
  const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
  const BLUE = "#2932E1", DEEP = "#181BBA", RED = "#D9363E", INK = "#1B1F3B";
  const LEAN = Math.tan(31 * Math.PI / 180);
  const CHART = { x: 380, y: 96, w: 576, h: 424 };

  // ------------------------------------------------------------- helpers
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function seeded(s) {
    let a = typeof s === "number" ? s : hash(s);
    return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function rr(x, px, py, pw, ph, r) {
    x.beginPath();
    x.moveTo(px + r, py); x.arcTo(px + pw, py, px + pw, py + ph, r); x.arcTo(px + pw, py + ph, px, py + ph, r);
    x.arcTo(px, py + ph, px, py, r); x.arcTo(px, py, px + pw, py, r); x.closePath();
  }
  // letter-spaced text, drawn glyph by glyph (canvas letterSpacing is not everywhere yet)
  function spacedWidth(x, s, track) { let w = 0; for (const ch of s) w += x.measureText(ch).width + track; return w - track; }
  function spaced(x, s, px, py, track, align) {
    const w = spacedWidth(x, s, track);
    let cx = align === "right" ? px - w : align === "center" ? px - w / 2 : px;
    const a = x.textAlign; x.textAlign = "left";
    for (const ch of s) { x.fillText(ch, cx, py); cx += x.measureText(ch).width + track; }
    x.textAlign = a;
    return w;
  }
  // shrink to fit, then cut with an ellipsis
  function fitText(x, s, max, size, min, weight, family) {
    let z = size;
    for (; z > min; z -= 1) { x.font = `${weight} ${z}px ${family}`; if (x.measureText(s).width <= max) return s; }
    x.font = `${weight} ${min}px ${family}`;
    if (x.measureText(s).width <= max) return s;
    let t = [...s];
    while (t.length > 1 && x.measureText(t.join("") + "…").width > max) t.pop();
    return t.join("") + "…";
  }
  const pad = (n, k) => String(n).padStart(k, "0");
  // the page's language decides the card's words; seals stay in Chinese
  const isEN = () => (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const L = (zh, en) => (isEN() ? en : zh);
  const enYM = (t) => new Date(t * 1000).toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });
  const ym = (t, sep = ".") => { const d = new Date(t * 1000); return d.getUTCFullYear() + sep + pad(d.getUTCMonth() + 1, 2); };
  const ymd = (t) => new Date(t * 1000).toISOString().slice(0, 10).replace(/-/g, ".");
  const num = (n) => n.toLocaleString("en");

  // ---------------------------------------------------------------- assets
  const BASE = (document.currentScript && document.currentScript.src.replace(/[^/]*(\?.*)?$/, "")) || "assets/";
  let MARK = null, MARK_W = 443.3, MARK_H = 266.3, MARK_D = "";
  const ready = fetch(BASE + "mark.svg").then((r) => r.text()).then((t) => {
    const vb = t.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    if (vb) { MARK_W = +vb[1]; MARK_H = +vb[2]; }
    MARK_D = (t.match(/ d="([^"]+)"/) || [])[1] || "";
    MARK = new Path2D(MARK_D);
  }).catch(() => {});
  function mark(x, px, py, w, color) {
    if (!MARK) return;
    const k = w / MARK_W;
    x.save(); x.translate(px, py); x.scale(k, k); x.fillStyle = color; x.fill(MARK, "evenodd"); x.restore();
  }
  const faces = new Map();
  function face(url) {
    if (!url) return Promise.resolve(null);
    if (faces.has(url)) return faces.get(url);
    const p = new Promise((ok) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.decoding = "async";
      const t = setTimeout(() => ok(null), 8000);
      im.onload = () => { clearTimeout(t); ok(im); };
      im.onerror = () => { clearTimeout(t); ok(null); };
      im.src = url;
    });
    faces.set(url, p);
    return p;
  }

  // ----------------------------------------------------------------- chart
  // An island's coastline: a circle bent by three seeded harmonics, so a
  // repository has the same shape on every card.
  function coast(x, cx, cy, r, seed, grow) {
    const g = seeded(seed);
    const p1 = g() * 6.28, p2 = g() * 6.28, p3 = g() * 6.28;
    const a1 = 0.10 + g() * 0.08, a2 = 0.05 + g() * 0.06, a3 = 0.03 + g() * 0.03;
    x.beginPath();
    const N = 56;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const rad = r * (1 + a1 * Math.sin(2 * a + p1) + a2 * Math.sin(3 * a + p2) + a3 * Math.sin(5 * a + p3)) + grow;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.closePath();
  }
  function place(chart, rect, ri) {
    const r = chart.repos[ri];
    if (!r || r.x == null) return null;
    return { x: rect.x + r.x * rect.w, y: rect.y + r.y * rect.h, r: Math.max(2.2, r.r * rect.h) };
  }
  // opts: { visits: Map(ri -> commits), route: [ri], labels: n, seaNames: bool,
  //         hits: [], glow: Map(ri -> 0..1) for the whole-ecosystem view }
  function drawChart(x, chart, rect, opts) {
    const o = opts || {};
    const visits = o.visits || new Map();
    const ink = o.ink || "255,255,255";
    // graticule
    x.save();
    x.strokeStyle = `rgba(${ink},.07)`; x.lineWidth = 1;
    x.beginPath();
    for (let i = 1; i < 8; i++) { const gx = rect.x + (rect.w * i) / 8; x.moveTo(gx, rect.y); x.lineTo(gx, rect.y + rect.h); }
    for (let j = 1; j < 6; j++) { const gy = rect.y + (rect.h * j) / 6; x.moveTo(rect.x, gy); x.lineTo(rect.x + rect.w, gy); }
    x.stroke();
    // graduated frame ticks, like a chart's border
    x.strokeStyle = `rgba(${ink},.28)`;
    x.beginPath();
    for (let i = 0; i <= 32; i++) { const gx = rect.x + (rect.w * i) / 32, t = i % 4 ? 3 : 6; x.moveTo(gx, rect.y); x.lineTo(gx, rect.y + t); x.moveTo(gx, rect.y + rect.h); x.lineTo(gx, rect.y + rect.h - t); }
    for (let j = 0; j <= 24; j++) { const gy = rect.y + (rect.h * j) / 24, t = j % 4 ? 3 : 6; x.moveTo(rect.x, gy); x.lineTo(rect.x + t, gy); x.moveTo(rect.x + rect.w, gy); x.lineTo(rect.x + rect.w - t, gy); }
    x.stroke();
    x.restore();

    if (o.seaNames) {
      x.save();
      x.font = `600 ${o.seaSize || 10}px ${MONO}`;
      x.fillStyle = `rgba(${ink},${o.seaAlpha || 0.2})`;
      x.textBaseline = "middle";
      // each sea's name floats just above its islands, clear of the land
      for (const [key, s] of Object.entries(chart.seas)) {
        const isl = chart.repos.filter((r) => r.sea === key && r.x != null);
        if (!isl.length) continue;
        const lx = isl.reduce((a, r) => a + r.x, 0) / isl.length;
        const ly = Math.min(...isl.map((r) => r.y - r.r)) - 0.04;
        spaced(x, s.en.toUpperCase(), rect.x + lx * rect.w, rect.y + Math.max(0.03, ly) * rect.h, (o.seaSize || 10) * 0.32, "center");
      }
      x.restore();
    }

    const pts = chart.repos.map((_, i) => place(chart, rect, i));
    const k = rect.h / 424; // ripple spacing follows the chart's size
    // ripples first, so islands sit on top of everyone's rings
    x.save();
    x.lineWidth = Math.max(0.8, k);
    for (const [ri, n] of visits) {
      const p = pts[ri]; if (!p) continue;
      const rings = Math.min(6, 1 + Math.floor(Math.log2(n + 1) * 0.75));
      for (let i = 1; i <= rings; i++) {
        coast(x, p.x, p.y, p.r, chart.repos[ri].name, i * 6.5 * k);
        x.strokeStyle = `rgba(${ink},${(0.42 - i * 0.055).toFixed(3)})`;
        x.setLineDash(i > 2 ? [2 * k, 3.5 * k] : []);
        x.stroke();
      }
    }
    x.setLineDash([]);
    x.restore();

    for (let ri = 0; ri < pts.length; ri++) {
      const p = pts[ri]; if (!p) continue;
      const lit = visits.has(ri);
      const glow = o.glow ? o.glow.get(ri) : null;
      if (lit) continue;
      if (glow != null) {
        coast(x, p.x, p.y, p.r, chart.repos[ri].name, 0);
        x.fillStyle = `rgba(${ink},${(0.25 + glow * 0.7).toFixed(3)})`;
        x.fill();
      } else if (p.r < 3.4) {
        x.strokeStyle = `rgba(${ink},.32)`; x.lineWidth = 1;
        x.beginPath(); x.moveTo(p.x - 2.6, p.y); x.lineTo(p.x + 2.6, p.y); x.moveTo(p.x, p.y - 2.6); x.lineTo(p.x, p.y + 2.6); x.stroke();
      } else {
        coast(x, p.x, p.y, p.r, chart.repos[ri].name, 0);
        x.fillStyle = `rgba(${ink},.08)`; x.fill();
        x.strokeStyle = `rgba(${ink},.26)`; x.lineWidth = 0.9; x.stroke();
      }
      if (o.hits) o.hits.push({ kind: "repo", ri, x: p.x, y: p.y, r: Math.max(p.r, 7) });
    }
    for (const [ri] of visits) {
      const p = pts[ri]; if (!p) continue;
      coast(x, p.x, p.y, p.r, chart.repos[ri].name, 0);
      x.fillStyle = `rgba(${ink},.96)`; x.fill();
      if (o.hits) o.hits.push({ kind: "repo", ri, x: p.x, y: p.y, r: Math.max(p.r + 6, 9) });
    }

    // the route: from port to port in landing order
    const route = (o.route || []).filter((ri) => pts[ri]).slice(0, 28);
    if (route.length > 1) {
      x.save();
      x.strokeStyle = `rgba(${ink},.78)`; x.lineWidth = 1.5 * Math.max(1, k); x.setLineDash([5 * k, 4.5 * k]);
      x.beginPath();
      route.forEach((ri, i) => {
        const p = pts[ri];
        if (!i) { x.moveTo(p.x, p.y); return; }
        const q = pts[route[i - 1]];
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, dx = p.x - q.x, dy = p.y - q.y;
        const s = (i % 2 ? 1 : -1) * 0.2;
        x.quadraticCurveTo(mx - dy * s, my + dx * s, p.x, p.y);
      });
      x.stroke();
      x.restore();
    }
    if (route.length) {
      const a = pts[route[0]];
      x.save();
      x.strokeStyle = `rgba(${ink},.95)`; x.fillStyle = BLUE; x.lineWidth = 1.6;
      x.beginPath(); x.arc(a.x, a.y, 5.5, 0, 7); x.fill(); x.stroke();
      x.beginPath(); x.arc(a.x, a.y, 2, 0, 7); x.fillStyle = `rgba(${ink},1)`; x.fill();
      x.restore();
    }

    // names for the busiest ports, kept clear of each other
    const want = o.labels == null ? 4 : o.labels;
    if (want) {
      const order = o.labelOrder || [...visits.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
      const boxes = [];
      x.save();
      x.font = `600 ${o.labelSize || 12.5}px ${MONO}`;
      x.textBaseline = "middle";
      let shown = 0;
      for (const ri of order) {
        if (shown >= want) break;
        const p = pts[ri]; if (!p) continue;
        const s = chart.repos[ri].name.split("/").pop();
        const w = x.measureText(s).width;
        let lx = p.x + p.r + 7, align = "left";
        if (lx + w > rect.x + rect.w - 4) { lx = p.x - p.r - 7; align = "right"; }
        const bx = align === "left" ? lx : lx - w;
        const box = [bx - 3, p.y - 9, w + 6, 18];
        if (boxes.some((b) => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1])) continue;
        boxes.push(box);
        x.textAlign = align;
        x.lineJoin = "round";
        x.lineWidth = 4;
        x.strokeStyle = o.halo || "rgba(36,44,222,.92)";
        x.strokeText(s, lx, p.y);
        x.fillStyle = `rgba(${ink},.96)`;
        x.fillText(s, lx, p.y);
        shown++;
      }
      x.restore();
    }
  }

  // --------------------------------------------------------------- front
  // 海水纹 over a glaze: overlapping scales of concentric arcs; each scale is
  // filled with the glaze itself, so the row in front hides the row behind
  function waves(x, w, h, glaze, S, alpha) {
    x.save();
    x.lineWidth = 0.9;
    for (let row = 0, y = -S; y < h + S; row++, y += S * 0.5) {
      for (let cx = (row % 2 ? S : 0) - S * 2; cx < w + S * 2; cx += S * 2) {
        x.beginPath(); x.arc(cx, y, S, Math.PI, 0); x.closePath();
        x.fillStyle = glaze; x.fill();
        x.strokeStyle = `rgba(255,255,255,${alpha || 0.075})`;
        for (let k = 3; k >= 1; k--) { x.beginPath(); x.arc(cx, y, (S * k) / 3 - 0.5, Math.PI, 0); x.stroke(); }
      }
    }
    x.restore();
  }
  function frontBase(x) {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#3742F2"); g.addColorStop(0.55, BLUE); g.addColorStop(1, "#1C22C2");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // light from the top left
    const r = x.createRadialGradient(160, 40, 10, 160, 40, 620);
    r.addColorStop(0, "rgba(255,255,255,.16)"); r.addColorStop(1, "rgba(255,255,255,0)");
    // the oldest wave on blue-and-white porcelain, then light from the top left
    x.save();
    rr(x, 0, 0, W, H, R); x.clip();
    waves(x, W, H, g, 23);
    x.fillStyle = r; x.fillRect(0, 0, W, H);
    // enamel grain
    const g2 = seeded(7);
    x.fillStyle = "rgba(255,255,255,.035)";
    for (let i = 0; i < 2400; i++) x.fillRect(g2() * W, g2() * H, 1, 1);
    x.fillStyle = "rgba(0,0,0,.05)";
    for (let i = 0; i < 2400; i++) x.fillRect(g2() * W, g2() * H, 1, 1);
    x.restore();
    // the double rule of the back, in white
    x.strokeStyle = "rgba(255,255,255,.26)"; x.lineWidth = 1.3;
    rr(x, 20.5, 20.5, W - 41, H - 41, R - 18); x.stroke();
    x.strokeStyle = "rgba(255,255,255,.14)"; x.lineWidth = 0.7;
    rr(x, 26.5, 26.5, W - 53, H - 53, R - 24); x.stroke();
    x.strokeStyle = "rgba(255,255,255,.3)"; x.lineWidth = 1;
    const o = 33, P = [[0, 14], [0, 0], [14, 0], [14, 9], [5, 9], [5, 5], [9.5, 5]];
    [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]].forEach(([ox, oy, sx, sy]) => {
      x.beginPath(); P.forEach(([u, v], i) => (i ? x.lineTo(ox + u * sx, oy + v * sy) : x.moveTo(ox + u * sx, oy + v * sy))); x.stroke();
    });
  }

  function frontChart(x, c, env, hits) {
    drawChart(x, env.chart, CHART, {
      visits: new Map(c.ports.map((p) => [p[0], p[1]])),
      route: c.route, labels: 4, seaNames: true, hits,
    });
    // compass, top right of the chart
    const cx = CHART.x + CHART.w - 22, cy = CHART.y + 26;
    x.save();
    x.strokeStyle = "rgba(255,255,255,.5)"; x.fillStyle = "rgba(255,255,255,.85)"; x.lineWidth = 1;
    x.beginPath(); x.arc(cx, cy, 12, 0, 7); x.stroke();
    x.beginPath(); x.moveTo(cx, cy - 16); x.lineTo(cx + 3.6, cy); x.lineTo(cx, cy + 3); x.lineTo(cx - 3.6, cy); x.closePath(); x.fill();
    x.font = `600 9px ${MONO}`; x.textAlign = "center"; x.fillText("N", cx, cy - 21);
    x.restore();
  }

  function frontInk(x, c, env, k) {
    x.textBaseline = "alphabetic";
    // wordmark
    mark(x, M, 48, 58, "#fff");
    x.fillStyle = "#fff";
    x.font = `600 25px ${SANS}`;
    x.fillText("飞桨", M + 70, 78);
    const zw = x.measureText("飞桨").width;
    x.font = `500 17px ${SANS}`;
    x.fillStyle = "rgba(255,255,255,.82)";
    x.fillText("PaddlePaddle", M + 70 + zw + 9, 77);
    x.font = `600 11.5px ${MONO}`;
    x.fillStyle = "rgba(255,255,255,.72)";
    spaced(x, L("桨手证 · CREW CARD", "CREW CARD"), W - M, 74, 1.8, "right");

    // portrait
    const ax = M, ay = 160, as = 100;
    x.save();
    rr(x, ax, ay, as, as, 22); x.clip();
    if (env.face) {
      x.fillStyle = "#fff"; x.fillRect(ax, ay, as, as);
      x.drawImage(env.face, ax, ay, as, as);
    } else {
      const g = x.createLinearGradient(ax, ay, ax + as, ay + as);
      g.addColorStop(0, "rgba(255,255,255,.28)"); g.addColorStop(1, "rgba(255,255,255,.12)");
      x.fillStyle = g; x.fillRect(ax, ay, as, as);
      x.fillStyle = "#fff"; x.font = `600 40px ${SANS}`; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText([...c.name][0].toUpperCase(), ax + as / 2, ay + as / 2 + 2);
      x.textAlign = "left"; x.textBaseline = "alphabetic";
    }
    x.restore();
    x.strokeStyle = "rgba(255,255,255,.9)"; x.lineWidth = 3;
    rr(x, ax - 1.5, ay - 1.5, as + 3, as + 3, 23.5); x.stroke();

    // the name seal, in white, beside the portrait
    const ns = { id: "name", text: nameSeal(c), style: "bai" };
    seal(x, ns, ax + as + 18 + 27, ay + as - 27, k || 2, { box: { shape: "square", w: 54, h: 54 }, ink: "#fff", flat: true, alpha: 0.94 });

    // number
    x.fillStyle = "rgba(255,255,255,.62)";
    x.font = `500 17px ${MONO}`;
    x.fillText("No.", M, 336);
    x.fillStyle = "#fff";
    x.font = `600 44px ${MONO}`;
    spaced(x, pad(c.no, 5), M + 42, 338, 3.5);

    // name and title
    const name = fitText(x, c.name, 300, 40, 22, 600, SANS);
    x.fillText(name, M, 396);
    x.fillStyle = "rgba(255,255,255,.94)";
    if (isEN()) {
      x.fillText(fitText(x, c.role.en, 300, 19, 13, 500, SANS), M, 430);
    } else {
      x.fillText(fitText(x, c.role.zh, 300, 19, 14, 500, SERIF), M, 430);
      x.fillStyle = "rgba(255,255,255,.62)";
      x.font = `500 11.5px ${MONO}`;
      spaced(x, fitText(x, c.role.en.toUpperCase(), 290, 11.5, 9, 500, MONO), M, 452, 1.2);
    }

    // stats along the bottom
    const stats = [["登船", "SINCE", isEN() ? enYM(c.since) : ym(c.since)], ["提交", "COMMITS", num(c.c)], ["港口", "PORTS", String(c.ports.length)], ["航龄", "YEARS", String(new Date(c.last * 1000).getUTCFullYear() - new Date(c.since * 1000).getUTCFullYear() + 1)]];
    stats.forEach(([z, e, v], i) => {
      const sx = M + i * 142;
      x.fillStyle = "rgba(255,255,255,.62)";
      if (isEN()) {
        x.font = `500 10.5px ${MONO}`;
        spaced(x, e, sx, 540, 1.4);
      } else {
        x.font = `500 12px ${SANS}`;
        x.fillText(z, sx, 540);
        const zw2 = x.measureText(z).width;
        x.font = `500 9.5px ${MONO}`;
        spaced(x, e, sx + zw2 + 6, 540, 1.2);
      }
      x.fillStyle = "#fff";
      x.font = `600 23px ${MONO}`;
      x.fillText(v, sx, 572);
    });
    x.textAlign = "right";
    x.fillStyle = "rgba(255,255,255,.88)";
    x.font = `500 14px ${SANS}`;
    x.fillText(L("众人划桨开大船", "Many hands, one boat"), W - M, 572);
    x.fillStyle = "rgba(255,255,255,.6)";
    x.font = `500 12px ${MONO}`;
    x.fillText(c.gh ? "@" + c.login : c.login, W - M, 546);
    x.textAlign = "left";
  }

  // ---------------------------------------------------------------- back
  // 青花 · 海水江崖 · 朱印. Porcelain paper in a double cobalt frame with
  // key-fret corners. The owner's first commit is set like an inscription;
  // their marks follow as carved seals with readings beneath, a page from a
  // seal catalogue; the QR, the card's seal in the literal sense, is pressed
  // in cinnabar. Along the foot runs the logbook as 海水江崖: one slanted 立水
  // stripe per month, as tall as that month's commits, crested with waves.
  const SERIF = '"Songti SC", "STSong", "Source Han Serif SC", "Noto Serif SC", "Noto Serif CJK SC", "SimSun", serif';
  const CINNABAR = "188,40,36";
  const PAPER = "#F7F5EF";
  const COB = "41,50,225";
  const SINK = "#15184F"; // ink for text on paper: cobalt gone almost black
  const TIDE = ["#161C92", "#1F27C4", "#2932E1", "#353EE4", "#4851E8"];
  const FI = 30; // inner frame inset
  const year = (t) => new Date(t * 1000).getUTCFullYear();
  const CN = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  const cn = (n) => (n <= 10 ? (n ? CN[n] : "零") : n < 20 ? "十" + CN[n - 10] : n < 100 ? CN[Math.floor(n / 10)] + "十" + (n % 10 ? CN[n % 10] : "") : String(n));
  const cnYear = (y) => [...String(y)].map((d) => CN[+d]).join("");
  const cnDate = (t) => { const d = new Date(t * 1000); return `${cnYear(d.getUTCFullYear())}年${cn(d.getUTCMonth() + 1)}月`; };
  const GAN = "甲乙丙丁戊己庚辛壬癸", ZHI = "子丑寅卯辰巳午未申酉戌亥";
  const ganzhi = (y) => GAN[(y - 4) % 10] + ZHI[(y - 4) % 12];

  function backBase(x, c) {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, PAPER); g.addColorStop(1, "#EFECE3");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // paper fibres
    const rnd = seeded("paper:" + c.id);
    x.save();
    x.lineCap = "round";
    for (let i = 0; i < 1100; i++) {
      const px = rnd() * W, py = rnd() * H, a = rnd() * Math.PI, l = 3 + rnd() * 12;
      x.strokeStyle = i % 9 ? "rgba(120,104,80,.05)" : `rgba(${COB},.05)`;
      x.lineWidth = 0.4 + rnd() * 0.4;
      x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 3, py + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 3, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    // a rosette grown from the seal, faint as a watermark behind the QR seal:
    // change one commit and it changes
    const r2 = seeded(parseInt((c.sum || "1").slice(0, 8), 16) || 1);
    const Rr = 6 + Math.floor(r2() * 5), rr2 = 2 + Math.floor(r2() * (Rr - 3)), d = 0.7 + r2() * 0.8;
    const cx = W - 60 - 59, cy = 203, size = 104, kk = size / (Rr - rr2 + d * rr2);
    x.lineWidth = 0.5;
    for (let layer = 0; layer < 3; layer++) {
      const s = kk * (1 - layer * 0.1), ph = layer * 0.2 + r2() * 0.2;
      x.strokeStyle = `rgba(${COB},${0.08 - layer * 0.018})`;
      x.beginPath();
      for (let i = 0; i <= 2000; i++) {
        const t = (i / 2000) * Math.PI * 2 * rr2;
        const px = cx + s * ((Rr - rr2) * Math.cos(t + ph) + d * rr2 * Math.cos(((Rr - rr2) / rr2) * t));
        const py = cy + s * ((Rr - rr2) * Math.sin(t + ph) - d * rr2 * Math.sin(((Rr - rr2) / rr2) * t));
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.stroke();
    }
    x.restore();
    frame(x);
  }

  // double cobalt rule with key-fret (回纹) corners, as round a porcelain panel
  function frame(x) {
    x.save();
    x.strokeStyle = `rgba(${COB},.8)`; x.lineWidth = 1.6;
    rr(x, 22.5, 22.5, W - 45, H - 45, R - 20); x.stroke();
    x.strokeStyle = `rgba(${COB},.55)`; x.lineWidth = 0.7;
    rr(x, FI - 0.5, FI - 0.5, W - 2 * FI + 1, H - 2 * FI + 1, R - 27); x.stroke();
    const fret = (ox, oy, sx, sy) => {
      const P = [[0, 22], [0, 0], [22, 0], [22, 14], [8, 14], [8, 8], [15, 8]];
      x.beginPath();
      P.forEach(([u, v], i) => { const px = ox + u * sx, py = oy + v * sy; i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.stroke();
    };
    x.strokeStyle = `rgba(${COB},.62)`; x.lineWidth = 1.1; x.lineJoin = "miter";
    const o = FI + 7;
    fret(o, o, 1, 1); fret(W - o, o, -1, 1);
    x.restore();
  }

  // ----------------------------------------------------------------- seals
  // Square seals read in columns, right to left; tall ones top to bottom.
  // 白文 (bai) knocks the characters out of a solid face; 朱文 (zhu) carves
  // them standing, inside a rim.
  const ROLE2 = { pfcc: "水手", core: "舵手", vision: "瞭望", nlp: "信号", speech: "声呐", deploy: "引航", science: "测绘", rec: "制图", tools: "船匠", rl: "调帆", docs: "航志", infra: "轮机", captain: "船长" };
  const CAMP_SEAL = { pir: "中间表示", cinn: "编译器", phi: "算子库", prim: "组合算子", sot: "动转静", dy2st: "动转静", zerodim: "零维", typing: "类型标注", codestyle: "代码风格", kernel: "算子内核", symbolic: "符号推导", fluid: "除旧布新", autoparallel: "自动并行", hardware: "硬件适配", docathon: "文档黑客", happy: "快乐开源", swe: "智能修复", qihang: "启航计划", huhang: "护航计划" };
  const COMMUNITY = ["docathon", "happy", "swe", "qihang", "huhang"];
  function nameSeal(c) {
    const n = (c.name || "").replace(/\s+/g, "");
    if (/^[㐀-鿿]{2,4}$/.test(n)) return n.length === 2 ? n + "之印" : n.length === 3 ? n + "印" : n;
    return (ROLE2[c.role.key] || "桨手") + "之印";
  }
  function sealsOf(c, chart) {
    const y0 = year(c.since), y1 = year(c.last);
    const firstRi = c.route[0], firstRepo = chart.repos[firstRi].name;
    const out = [];
    const add = (id, text, style, note, sub, hit) => out.push({ id, text, style, note, sub, hit });
    add("name", nameSeal(c), "bai", c.name, L(c.role.zh, c.role.en), null);
    add("board", ganzhi(y0) + "登船", "zhu", L(`${ganzhi(y0)}年登船`, `Aboard in ${y0}`), `${L(ym(c.since), enYM(c.since))} · ${firstRepo}`, { kind: "repo", ri: firstRi });
    if (y0 <= 2016) add("founding", "元老", "bai", L("开源元老", "Founding crew"), L("2016 年登船", "Aboard in 2016"), null);
    const hs = c.ev.filter((e) => e.k === "hackathon").sort((a, b) => (a.s || 99) - (b.s || 99));
    const hseal = (e) => e.s ? (cn(e.s).length === 1 ? `黑客${cn(e.s)}期` : `黑客${cn(e.s)}`) : "黑客松";
    const hadd = (e) => add("h" + e.s, hseal(e), "zhu", e.s ? L(`第${cn(e.s)}期黑客松`, `Hackathon S${e.s}`) : L("飞桨黑客松", "Paddle Hackathon"), `${L(`${num(e.n)} 次提交`, `${num(e.n)} commit${e.n === 1 ? "" : "s"}`)}${e.no.length ? ` · No.${e.no[0]}` : ""}`, { kind: "event", key: "hackathon:" + e.s });
    const numbered = hs.filter((e) => e.s);
    if (numbered.length) hadd(numbered[0]);
    if (numbered.length > 1) hadd(numbered[numbered.length - 1]);
    const camps = c.ev.filter((e) => e.k !== "hackathon").sort((a, b) => (COMMUNITY.includes(a.k) ? 0 : 1) - (COMMUNITY.includes(b.k) ? 0 : 1) || b.n - a.n);
    const cadd = (e, i) => add(e.k, CAMP_SEAL[e.k] || chart.campaigns[e.k].zh.slice(0, 4), i % 2 ? "zhu" : "bai", L(chart.campaigns[e.k].zh, chart.campaigns[e.k].en), L(`${num(e.n)} 次提交`, `${num(e.n)} commit${e.n === 1 ? "" : "s"}`), { kind: "event", key: e.k });
    if (camps[0]) cadd(camps[0], 0);
    const T = [[5000, "五千桨"], [2000, "两千桨"], [1000, "千桨"], [500, "五百桨"], [100, "百桨"], [50, "五十桨"], [10, "十桨"], [1, "初桨"]].find((t) => c.c >= t[0]);
    add("commits", T[1], "zhu", L(`${num(c.c)} 次提交`, `${num(c.c)} commit${c.c === 1 ? "" : "s"}`), "COMMITS", null);
    const yrs = y1 - y0 + 1;
    if (yrs >= 2) add("years", yrs <= 10 ? `${cn(yrs)}载同舟` : `${cn(yrs)}载`, "bai", `${y0} — ${y1}`, `${yrs} YEARS`, null);
    if (c.ports.length >= 3) add("ports", `${cn(c.ports.length)}港`, "zhu", L(`停靠 ${c.ports.length} 个仓库`, `${c.ports.length} repositories`), "PORTS", null);
    hs.filter((e) => !e.s).forEach(hadd);
    numbered.slice(1, -1).forEach(hadd);
    camps.slice(1).forEach(cadd);
    const seen = new Set();
    return out.filter((s) => !seen.has(s.id) && seen.add(s.id));
  }
  // the size and outline a seal takes from its text
  function sealBox(s, big) {
    const n = [...s.text].length;
    if (n === 4) return { shape: "square", w: big ? 74 : 60, h: big ? 74 : 60 };
    if (n === 2) return s.style === "zhu" ? { shape: "round", w: 52, h: 52 } : { shape: "rect", w: 34, h: 60 };
    if (n === 3) return s.style === "zhu" ? { shape: "oval", w: 42, h: 72 } : { shape: "rect", w: 32, h: 80 };
    return { shape: "rect", w: 34, h: 28 * n };
  }
  // an outline with the faint wobble of cut stone
  function sealPath(s, shape, w, h, g) {
    s.beginPath();
    if (shape === "round" || shape === "oval") {
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, j = (g() - 0.5) * 0.8;
        const px = Math.cos(a) * (w / 2 + j), py = Math.sin(a) * (h / 2 + j);
        i ? s.lineTo(px, py) : s.moveTo(px, py);
      }
    } else {
      const c = Math.min(w, h) * 0.07, pts = [];
      const edge = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / 3)); for (let i = 0; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t + (g() - 0.5) * 0.7, y0 + (y1 - y0) * t + (g() - 0.5) * 0.7]); } };
      const l = -w / 2, r = w / 2, t = -h / 2, b = h / 2;
      edge(l + c, t, r - c, t); edge(r - c, t, r, t + c); edge(r, t + c, r, b - c); edge(r, b - c, r - c, b);
      edge(r - c, b, l + c, b); edge(l + c, b, l, b - c); edge(l, b - c, l, t + c); edge(l, t + c, l + c, t);
      pts.forEach(([px, py], i) => (i ? s.lineTo(px, py) : s.moveTo(px, py)));
    }
    s.closePath();
  }
  // characters stretched to fill their cells, as a carver fills a seal
  function sealGlyphs(s, text, shape, w, h, style) {
    const chars = [...text];
    const round = shape === "round" || shape === "oval";
    const pad = round ? 0.2 : style === "bai" ? 0.1 : 0.15;
    const iw = w * (1 - 2 * pad) * (round ? 0.82 : 1), ih = h * (1 - 2 * pad);
    const cells = [];
    if (chars.length === 4 && shape === "square") {
      const cw = iw / 2, ch = ih / 2;
      [[cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, -ch / 2], [-cw / 2, ch / 2]].forEach(([cx, cy]) => cells.push({ cx, cy, cw, ch }));
    } else {
      const ch = ih / chars.length;
      chars.forEach((_, i) => cells.push({ cx: 0, cy: -ih / 2 + ch * (i + 0.5), cw: iw, ch }));
    }
    s.textAlign = "left"; s.textBaseline = "alphabetic";
    s.font = `900 100px ${SERIF}`;
    chars.forEach((ch, i) => {
      const cell = cells[i];
      const m = s.measureText(ch);
      const gw = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) || 90, gh = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 90;
      // fill the cell, but never stretch a glyph past 1.4:1 either way (a
      // flat character like 一 stays a stroke, not a slab)
      let sy = (cell.ch * 0.94) / gh, sx = (cell.cw * 0.94) / gw;
      if (sy > sx * 1.4) sy = sx * 1.4;
      if (sx > sy * 1.4) sx = sy * 1.4;
      s.save();
      s.translate(cell.cx, cell.cy);
      s.scale(sx, sy);
      s.fillText(ch, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      s.restore();
    });
  }
  // press a seal: drawn alone, worn a little where the paste was thin, then
  // laid on the paper with multiply so the fibres show through
  function seal(x, s, cx, cy, k, opts) {
    const o = opts || {};
    const box = o.box || sealBox(s, o.big);
    const sc = o.scale || 1;
    const w = box.w * sc, h = box.h * sc;
    const pad = 6, cw = w + pad * 2, ch = h + pad * 2;
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(cw * k)); cv.height = Math.max(1, Math.ceil(ch * k));
    const t = cv.getContext("2d");
    t.scale(k, k); t.translate(cw / 2, ch / 2);
    const g = seeded(s.text + s.id);
    const ink = o.ink || `rgb(${CINNABAR})`;
    t.fillStyle = t.strokeStyle = ink;
    if (s.style === "bai") {
      sealPath(t, box.shape, w, h, g); t.fill();
      t.globalCompositeOperation = "destination-out";
      sealGlyphs(t, s.text, box.shape, w, h, "bai");
      t.globalCompositeOperation = "source-over";
    } else {
      sealPath(t, box.shape, w - 2, h - 2, g);
      t.lineWidth = Math.max(1.6, Math.min(w, h) * 0.075); t.stroke();
      sealGlyphs(t, s.text, box.shape, w, h, "zhu");
    }
    // wear
    t.globalCompositeOperation = "destination-out";
    const n = Math.round((w * h) / 22);
    for (let i = 0; i < n; i++) {
      t.fillStyle = `rgba(0,0,0,${0.3 + g() * 0.7})`;
      t.beginPath(); t.arc((g() - 0.5) * w * 1.05, (g() - 0.5) * h * 1.05, 0.2 + g() * g() * 0.9, 0, 7); t.fill();
    }
    for (let i = 0; i < 3; i++) {
      const px = (g() - 0.5) * w, py = (g() - 0.5) * h, rad = 5 + g() * 10;
      const rg = t.createRadialGradient(px, py, 0, px, py, rad);
      rg.addColorStop(0, "rgba(0,0,0,.28)"); rg.addColorStop(1, "rgba(0,0,0,0)");
      t.fillStyle = rg; t.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    x.save();
    x.globalAlpha = o.alpha || 0.93;
    if (!o.flat) x.globalCompositeOperation = "multiply";
    x.drawImage(cv, cx - cw / 2, cy - ch / 2, cw, ch);
    x.restore();
    return { w, h };
  }

  // the QR, pressed in cinnabar inside a double rim
  function qrSeal(x, text, px, py, size) {
    if (typeof qrcode !== "function") return;
    const q = qrcode(0, "M");
    q.addData(text); q.make();
    const n = q.getModuleCount();
    const inset = 13, cell = (size - inset * 2) / n;
    x.save();
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "rgba(255,255,255,.55)";
    rr(x, px, py, size, size, 4); x.fill();
    x.strokeStyle = `rgba(${CINNABAR},.92)`;
    x.lineWidth = 2.4; rr(x, px + 1.2, py + 1.2, size - 2.4, size - 2.4, 4); x.stroke();
    x.lineWidth = 0.8; rr(x, px + 5.5, py + 5.5, size - 11, size - 11, 2); x.stroke();
    x.fillStyle = `rgba(${CINNABAR},.95)`;
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
      if (q.isDark(r, col)) x.fillRect(px + inset + col * cell, py + inset + r * cell, cell + 0.25, cell + 0.25);
    }
    x.restore();
  }

  // ------------------------------------------------------------------ tide
  // 海水江崖: 立水 stripes, one per month, cycling through five cobalts as
  // on a robe's hem; each stripe as tall as that month's commits; scalloped
  // 平水 along the crest, and a curling wave over the busiest months.
  function tide(x, c, env, hits) {
    const months = env.chart.months;
    const LEFT = FI, Rt = W - FI, B = H - FI, base = 15, top = 168;
    const lean = Math.tan(31 * Math.PI / 180);
    const pitch = (Rt - LEFT - 14) / months;
    const by = new Map(c.months);
    const max = Math.max(1, ...c.months.map((m) => m[1]));
    const hOf = (n) => base + (n ? 8 + (top - base - 8) * Math.sqrt(n / max) : 0);
    x.save();
    rr(x, FI + 0.5, FI + 0.5, W - 2 * FI - 1, H - 2 * FI - 1, R - 27.5); x.clip();
    const stripes = [];
    for (let i = -4; i < months + 26; i++) {
      const n = i >= 0 && i < months ? by.get(i) || 0 : 0;
      stripes.push({ i, n, h: hOf(n), bx: LEFT + 2 + i * pitch });
    }
    // the stripes, then a paper hairline down each one's leading edge
    for (const s of stripes) {
      const col = TIDE[((s.i % 5) + 5) % 5];
      x.fillStyle = col;
      x.beginPath();
      x.moveTo(s.bx, B + 2); x.lineTo(s.bx + pitch, B + 2);
      x.lineTo(s.bx + pitch + s.h * lean, B - s.h); x.lineTo(s.bx + s.h * lean, B - s.h); x.closePath();
      x.fill();
      if (hits && s.n) hits.push({ kind: "month", m: s.i, x: s.bx + (s.h * lean) / 2 + pitch / 2, y: B - s.h / 2, w: Math.max(pitch, 6), h: s.h });
    }
    x.strokeStyle = PAPER; x.lineWidth = 1;
    for (const s of stripes) { x.beginPath(); x.moveTo(s.bx, B + 2); x.lineTo(s.bx + s.h * lean, B - s.h); x.stroke(); }
    // 平水: a scale of foam on every crest, broad enough that neighbours
    // overlap into one rim of waves, each with the two inner arcs of the
    // porcelain wave pattern
    const fr = pitch * 1.55;
    for (const s of stripes) {
      const tx = s.bx + s.h * lean + pitch / 2, ty = B - s.h + fr * 0.35;
      x.fillStyle = TIDE[((s.i % 5) + 5) % 5];
      x.beginPath(); x.arc(tx, ty, fr, Math.PI, 0); x.closePath(); x.fill();
      x.strokeStyle = PAPER;
      x.lineWidth = 0.9;
      x.beginPath(); x.arc(tx, ty, fr, Math.PI, 0); x.stroke();
      x.lineWidth = 0.7;
      x.beginPath(); x.arc(tx, ty, fr * 0.62, Math.PI, 0); x.stroke();
      x.beginPath(); x.arc(tx, ty, fr * 0.26, Math.PI, 0); x.stroke();
    }
    // years along the foot, in paper on the water
    x.fillStyle = "rgba(247,245,239,.9)";
    x.font = `600 8.5px ${MONO}`;
    for (const s of stripes) {
      if (s.i < 0 || s.i >= months) continue;
      const mm = env.chart.first + s.i;
      if (mm % 12 === 0) x.fillText(String(Math.floor(mm / 12)), s.bx + 6 * lean + 2, B - 5);
    }
    // curling waves over the busiest months, kept apart
    const peaks = stripes.filter((s) => s.n).sort((a, b) => b.n - a.n);
    const chosen = [];
    for (const s of peaks) { if (chosen.length >= 3) break; if (chosen.every((q) => Math.abs(q.i - s.i) > 10)) chosen.push(s); }
    chosen.forEach((s, k) => {
      const r = 11 - k * 2;
      const cx = s.bx + s.h * lean + pitch / 2 + r * 0.35, cy = B - s.h - r * 0.75;
      curl(x, cx, cy, r);
    });
    x.restore();
    // where they came aboard, and the busiest month, noted above the water
    const first = stripes.find((s) => s.n);
    if (first) {
      const fx = first.bx + first.h * lean + pitch / 2, fy = B - first.h - 26;
      x.fillStyle = `rgb(${CINNABAR})`;
      x.beginPath(); x.moveTo(fx, fy - 4); x.lineTo(fx + 3.4, fy); x.lineTo(fx, fy + 4); x.lineTo(fx - 3.4, fy); x.closePath(); x.fill();
    }
    if (chosen[0]) {
      const s = chosen[0];
      const px = s.bx + s.h * lean + pitch / 2, py = B - s.h - 30;
      const mm = env.chart.first + s.i;
      x.fillStyle = "rgba(21,24,79,.72)";
      x.font = `500 11px ${SERIF}`;
      const right = px > W - 170;
      x.textAlign = right ? "right" : "left";
      const when = new Date(Date.UTC(Math.floor(mm / 12), mm % 12, 15)).getTime() / 1000;
      x.fillText(L(`${Math.floor(mm / 12)} 年 ${mm % 12 + 1} 月 · ${num(s.n)} 桨`, `${enYM(when)} · ${num(s.n)} strokes`), px + (right ? -14 : 14), py);
      x.textAlign = "left";
    }
  }
  // a wave curling over: a cobalt disc with a paper spiral cut through it
  function curl(x, cx, cy, r) {
    x.save();
    x.fillStyle = TIDE[0];
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.strokeStyle = PAPER; x.lineCap = "round"; x.lineWidth = Math.max(1, r * 0.15);
    x.beginPath();
    const turns = 2.4 * Math.PI;
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * turns, rad = r * 0.8 * (1 - (t / turns) * 0.88);
      const px = cx + Math.cos(t + Math.PI * 0.9) * rad, py = cy + Math.sin(t + Math.PI * 0.9) * rad;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.stroke();
    // foam
    x.fillStyle = PAPER; x.strokeStyle = TIDE[0]; x.lineWidth = 0.8;
    [[-1.25, -0.55, 0.2], [-1.55, -0.05, 0.14], [-1.05, -1.05, 0.12]].forEach(([u, v, s]) => {
      x.beginPath(); x.arc(cx + u * r, cy + v * r, r * s, 0, 7); x.fill(); x.stroke();
    });
    x.restore();
  }

  function backInk(x, c, env, k, hits) {
    x.textBaseline = "alphabetic";
    const X0 = 60, X1 = W - 60;
    // title, and the voyage in Chinese dates
    x.fillStyle = SINK;
    x.font = `600 25px ${SERIF}`;
    const title = L("航海日志", "Logbook");
    x.fillText(title, X0, 86);
    const tw = x.measureText(title).width;
    x.fillStyle = "rgba(21,24,79,.45)";
    x.font = `600 9.5px ${MONO}`;
    if (!isEN()) spaced(x, "LOGBOOK", X0 + tw + 12, 85, 1.8);
    x.fillStyle = "rgba(21,24,79,.62)";
    x.font = `500 12.5px ${SERIF}`;
    x.fillText(fitText(x, `${c.name} · ${L("桨手", "Rower")} No.${pad(c.no, 5)}`, 520, 12.5, 10, 500, SERIF), X0, 109);
    x.textAlign = "right";
    x.fillStyle = SINK;
    x.font = `500 13.5px ${SERIF}`;
    x.fillText(L(`${cnDate(c.since)} — ${cnDate(c.last)}`, `${enYM(c.since)} — ${enYM(c.last)}`), X1, 86);
    x.fillStyle = BLUE;
    x.font = `500 12.5px ${SERIF}`;
    const yrs = year(c.last) - year(c.since) + 1;
    x.fillText(L(`${cn(yrs)}载 · ${cn(Math.min(c.ports.length, 99))}港 · ${num(c.c)} 桨`, `${yrs} year${yrs === 1 ? "" : "s"} · ${c.ports.length} port${c.ports.length === 1 ? "" : "s"} · ${num(c.c)} stroke${c.c === 1 ? "" : "s"}`), X1, 109);
    x.textAlign = "left";

    // the first stroke, set as an inscription
    if (c.first) {
      const [ri, at, text] = c.first;
      x.fillStyle = BLUE;
      x.font = `600 13px ${SERIF}`;
      const head = L("第一桨", "First stroke");
      x.fillText(head, X0, 150);
      const hw = x.measureText(head).width;
      x.fillStyle = "rgba(21,24,79,.5)";
      x.font = `500 10px ${MONO}`;
      x.fillText(`${ymd(at)} · ${env.chart.repos[ri].name}`, X0 + hw + 11, 149.5);
      x.fillStyle = SINK;
      const q = fitText(x, `“${text}”`, 690, 19, 13, "italic 500", SERIF);
      x.fillText(q, X0, 178);
    }

    // seals, a row from a seal catalogue, with readings beneath
    const list = sealsOf(c, env.chart).slice(0, 6);
    const slot = 114, bottom = 286;
    list.forEach((s, i) => {
      const cx = X0 + slot / 2 - 10 + i * slot;
      const box = sealBox(s, i === 0);
      seal(x, s, cx, bottom - box.h / 2, k, { box });
      x.textAlign = "center";
      x.fillStyle = SINK;
      x.fillText(fitText(x, s.note, slot - 12, 11.5, 9, 600, SERIF), cx, bottom + 20);
      x.fillStyle = "rgba(21,24,79,.48)";
      x.fillText(fitText(x, s.sub, slot - 10, 9.5, 8, 500, MONO), cx, bottom + 34);
      x.textAlign = "left";
      if (s.hit && hits) hits.push({ ...s.hit, x: cx, y: bottom - box.h / 2, r: Math.max(box.w, box.h) / 2 + 6 });
    });

    // the QR seal
    const qs = 118, qx = X1 - qs, qy = 144;
    qrSeal(x, env.link || c.id, qx, qy, qs);
    x.fillStyle = SINK;
    x.font = `600 11.5px ${SERIF}`;
    x.textAlign = "center";
    x.fillText(L("扫码验真", "Scan to verify"), qx + qs / 2, qy + qs + 20);
    x.fillStyle = "rgba(21,24,79,.45)";
    x.font = `600 8.5px ${MONO}`;
    if (!isEN()) spaced(x, "SCAN TO VERIFY", qx + qs / 2, qy + qs + 34, 1.3, "center");
    x.textAlign = "left";

    // the seal in full, and the motto
    x.fillStyle = "rgba(21,24,79,.5)";
    x.font = `600 10.5px ${SERIF}`;
    const sealWord = L("封印", "Seal");
    x.fillText(sealWord, X0, 352);
    const sw = x.measureText(sealWord).width;
    x.font = `500 10px ${MONO}`;
    let px = X0 + sw + 8;
    const sum = c.sum || "";
    for (let i = 0; i < 8; i++) px += spaced(x, sum.slice(i * 8, i * 8 + 8), px, 352, 0.5) + 9;
    x.textAlign = "right";
    x.fillStyle = SINK;
    x.font = `600 14px ${SERIF}`;
    x.fillText(L("众人划桨开大船", "Many hands, one boat"), X1, 353);
    x.textAlign = "left";

    tide(x, c, env, hits);
  }
  // ---------------------------------------------------------------- render
  function draw(layers, c, side, env, k) {
    const hits = [];
    const prep = (x) => { x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H); };
    prep(layers.base); prep(layers.chart); prep(layers.ink);
    if (side === 0) { frontBase(layers.base); frontChart(layers.chart, c, env, hits); frontInk(layers.ink, c, env, k); }
    else { backBase(layers.base, c); backInk(layers.ink, c, env, k, hits); }
    return hits;
  }
  const HITS = [[], []];
  function render(canvases, c, side, env, width) {
    if (!(width > 0)) return;
    const k = (width / W) * Math.min(3, window.devicePixelRatio || 1);
    const layers = {};
    for (const key of ["base", "chart", "ink"]) {
      const cv = canvases[key];
      cv.width = Math.round(W * k); cv.height = Math.round(H * k);
      layers[key] = cv.getContext("2d");
    }
    HITS[side] = draw(layers, c, side, env, k);
  }
  function composite(c, side, env, k) {
    const out = document.createElement("canvas");
    out.width = Math.round(W * k); out.height = Math.round(H * k);
    const x = out.getContext("2d");
    const sheets = ["base", "chart", "ink"].map(() => { const cv = document.createElement("canvas"); cv.width = out.width; cv.height = out.height; return cv; });
    const layers = { base: sheets[0].getContext("2d"), chart: sheets[1].getContext("2d"), ink: sheets[2].getContext("2d") };
    draw(layers, c, side, env, k);
    x.save();
    x.scale(k, k); rr(x, 0, 0, W, H, R); x.clip(); x.setTransform(1, 0, 0, 1, 0, 0);
    for (const cv of sheets) x.drawImage(cv, 0, 0);
    x.restore();
    return out;
  }
  // ux, uy in card units (0..W, 0..H)
  function hit(side, env, ux, uy) {
    const list = HITS[side] || [];
    let best = null, bd = Infinity;
    for (const h of list) {
      let d;
      if (h.w) { if (Math.abs(ux - h.x) <= h.w / 2 && Math.abs(uy - h.y) <= h.h / 2) d = Math.abs(ux - h.x); else continue; }
      else { d = Math.hypot(ux - h.x, uy - h.y); if (d > h.r) continue; }
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  window.PPCard = { L, isEN, enYM, waves, sealsOf, seal, sealBox, ready, face, render, composite, hit, chart: drawChart, mark, W, H, BLUE, num, ym, ymd, pad, hash, seeded, place, MARK: () => ({ d: MARK_D, w: MARK_W, h: MARK_H }) };
})();
