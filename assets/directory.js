// The front page: a hand of three cards, the crew wall (every contributor a
// dot, together drawing the PaddlePaddle mark), the shared sea chart, and
// the roster.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const D = JSON.parse($("#dir-data").textContent);
  const chart = D.chart;
  const { num, pad } = PPCard;
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EN = document.documentElement.lang === "en";
  const L = (zh, en) => (EN ? en : zh);
  const commits = (n) => L(`${num(n)} 次提交`, `${num(n)} commit${n === 1 ? "" : "s"}`);
  const live = document.createElement("div");
  live.className = "sr-only"; live.setAttribute("aria-live", "polite");
  document.body.appendChild(live);
  let st = 0;
  const say = (t) => { clearTimeout(st); st = setTimeout(() => { live.textContent = t; }, 400); };

  // ------------------------------------------------------- back button
  // as on a card page: back to the top, or, after a jump down the page,
  // back to where the jump was made from
  const back = document.createElement("button");
  back.className = "back-top"; back.type = "button";
  back.innerHTML = `<span aria-hidden="true">↑</span><span class="bt-t">${L("回到顶部", "Back to top")}</span>`;
  document.body.appendChild(back);
  const btText = $(".bt-t", back);
  let origin = null;
  const onScroll = () => back.classList.toggle("on", window.scrollY > window.innerHeight * 0.7 || !!origin);
  addEventListener("scroll", onScroll, { passive: true });
  function jumpTo(target, from) {
    origin = from ? { y: window.scrollY, el: from } : null;
    btText.textContent = origin ? L("返回刚才的位置", "Back to where you were") : L("回到顶部", "Back to top");
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    const h = target.querySelector("h2");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    onScroll();
  }
  back.addEventListener("click", () => {
    if (origin) {
      const r = origin.el && origin.el.isConnected ? origin.el.getBoundingClientRect() : null;
      const y = r ? window.scrollY + r.top - window.innerHeight / 2 + r.height / 2 : origin.y;
      window.scrollTo({ top: Math.max(0, y), behavior: reduce ? "auto" : "smooth" });
      origin = null;
    } else {
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      $(".nav .brand").focus({ preventScroll: true });
    }
    setTimeout(() => { btText.textContent = L("回到顶部", "Back to top"); onScroll(); }, 600);
  });

  $(".theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("pp-theme", next); } catch {}
    drawCrew(); drawSea();
  });

  // colour families for the wall: seven, not eleven, so they can be told apart
  const FAMILY = {
    core: ["#2932E1", L("框架", "Core")], vision: ["#1E9BFF", L("视觉", "Vision")], nlp: ["#8B5CF6", L("语言与语音", "Language & speech")], speech: ["#8B5CF6"],
    deploy: ["#FF7A45", L("部署", "Deployment")], science: ["#10B5A4", L("科学、推荐与强化学习", "Science, recsys & RL")], rec: ["#10B5A4"], rl: ["#10B5A4"],
    tools: ["#F2B300", L("工具、文档与测试", "Tools, docs & tests")], docs: ["#F2B300"], infra: ["#F2B300"], pfcc: ["#D6336C", L("PFCC 社区", "PFCC community")], captain: ["#D9363E", L("远洋船长（多片海域）", "Ocean captains (many seas)")],
  };

  // -------------------------------------------------------------- hand
  PPCard.ready.then(async () => {
    // the first to board, the busiest (turned over, to show a back), the newest
    const hand = $(".hand");
    const k = Math.min(2, window.devicePixelRatio || 1) * 0.7;
    const faces = await Promise.all(D.hand.map((c) => PPCard.face(c.pic)));
    D.hand.forEach((c, i) => {
      const env = { chart, face: faces[i], link: new URL(`c/${c.id}/?seal=${c.sum.slice(0, 12)}`, location.href).href };
      const cv = PPCard.composite(c, i === 1 ? 1 : 0, env, k);
      cv.setAttribute("aria-hidden", "true");
      const a = document.createElement("a");
      a.href = `c/${c.id}/`;
      a.setAttribute("aria-label", L(`桨手 No.${pad(c.no, 5)} ${c.name}，${c.role.zh}，${num(c.c)} 次提交。打开 TA 的卡片${i === 1 ? "（这里展示的是卡片背面）" : ""}`, `Rower No.${pad(c.no, 5)} ${c.name}, ${c.role.en}, ${commits(c.c)}. Open their card${i === 1 ? " (its back is shown here)" : ""}`));
      a.appendChild(cv);
      hand.appendChild(a);
    });
  });

  // ------------------------------------------------------------ roster
  let rows = [];
  const byId = new Map();
  const crewCount = new Map(); // repo -> people
  fetch(D.data + "roster.json").then((r) => r.json()).then((list) => {
    rows = list.map((r) => ({ id: r[0], login: r[1], gh: r[2], name: r[3], no: r[4], pic: r[5], zh: r[6], en: r[7], key: r[8], c: r[9], since: r[10], last: r[11], top: r[12], all: r[13], letter: r[14], az: r[15] }));
    for (const r of rows) {
      byId.set(r.id, r);
      for (const ri of r.all) crewCount.set(ri, (crewCount.get(ri) || 0) + 1);
      r.hay = [r.name, r.login, r.zh, r.en, ...r.all.map((ri) => chart.repos[ri].name)].join(" ").toLowerCase();
    }
    PPCard.ready.then(() => { layoutCrew(); drawCrew(true); });
    crewCv.setAttribute("role", "img");
    crewCv.setAttribute("aria-label", L(`全员墙：${num(rows.length)} 个点拼成飞桨标识，每个点是一位桨手，按登船先后排列，点越大提交越多。逐一查看请用下方名册。`, `The crew wall: ${num(rows.length)} dots make the PaddlePaddle mark, one for each rower, in boarding order; bigger dots, more commits. Use the roster below to go through them one by one.`));
    seaCv.setAttribute("role", "img");
    seaCv.setAttribute("aria-label", L(`生态海图：${chart.repos.filter((q) => q.x != null).length} 个仓库是 ${Object.keys(chart.seas).length} 片海里的岛，岛越大提交越多。要按仓库筛选名册，请用名册上方的仓库选择框。`, `The chart: ${chart.repos.filter((q) => q.x != null).length} repositories as islands in ${Object.keys(chart.seas).length} seas; bigger islands, more commits. To filter the roster by repository, use the repository picker above the roster.`));
    buildPicker();
    buildLetters();
    drawSea();
    renderRoster();
  });

  // ----------------------------------------------------------- the wall
  const crewCv = $(".crew-canvas"), tip = $(".crew .crew-tip");
  let dots = [], cell = 0, grid = new Map(), hover = -1, t0 = 0, family = null, pinned = null;
  const redraw = () => { t0 = -1e9; frame(performance.now()); };
  function layoutCrew() {
    const m = PPCard.MARK();
    if (!m.d || !rows.length) return;
    const path = new Path2D(m.d);
    const probe = document.createElement("canvas").getContext("2d");
    const inside = (x, y) => probe.isPointInPath(path, x, y, "evenodd");
    // find the hexagonal grid pitch that fits everyone in the mark
    const N = rows.length;
    const count = (s) => { let n = 0; const h = s * 0.866; for (let j = 0, y = h / 2; y < m.h; j++, y += h) for (let x = (j % 2 ? s : s / 2); x < m.w; x += s) if (inside(x, y)) n++; return n; };
    let s = Math.sqrt((m.w * m.h * 0.34) / N);
    while (count(s) < N && s > 0.5) s *= 0.97;
    const pts = [];
    const h = s * 0.866;
    for (let j = 0, y = h / 2; y < m.h; j++, y += h) for (let x = (j % 2 ? s : s / 2); x < m.w; x += s) if (inside(x, y)) pts.push([x, y]);
    // arrival order sweeps across in slanted columns, at the rowers' lean
    const lean = Math.tan(31 * Math.PI / 180);
    pts.sort((a, b) => (a[0] + a[1] * lean) - (b[0] + b[1] * lean));
    const pick = [];
    for (let i = 0; i < N; i++) pick.push(pts[Math.floor((i * pts.length) / N)]);
    const maxC = Math.log1p(Math.max(...rows.map((r) => r.c)));
    const byNo = [...rows].sort((a, b) => a.no - b.no);
    dots = byNo.map((r, i) => { const k = Math.sqrt(Math.log1p(r.c) / maxC); return { r, x: pick[i][0] / m.w, y: pick[i][1] / m.h, k: 0.38 + 0.62 * k, depth: k, fam: (FAMILY[r.key] || FAMILY.tools)[0] }; });
    cell = s / m.w;
    grid = new Map();
    dots.forEach((d, i) => { const key = Math.floor(d.x / cell) + "," + Math.floor(d.y / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i); });
    const ul = $(".legend");
    ul.innerHTML = `<li class="lg-note">${L("点越大、越深，提交越多。按海域看：", "Bigger, deeper dots mean more commits. Show one sea:")}</li>` + Object.values(FAMILY).filter((f) => f[1]).map(([col, label]) => `<li><button type="button" data-col="${col}" aria-pressed="false"><b style="background:${col}"></b>${label}</button></li>`).join("");
    ul.addEventListener("pointerover", (e) => { const b = e.target.closest("button"); if (b && !pinned) { family = b.dataset.col; redraw(); } });
    ul.addEventListener("pointerleave", () => { if (!pinned) { family = null; redraw(); } });
    ul.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      pinned = pinned === b.dataset.col ? null : b.dataset.col; family = pinned;
      for (const x of ul.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x.dataset.col === pinned));
      redraw();
    });
  }
  function drawCrew(animate) {
    if (!dots.length) return;
    const r = crewCv.getBoundingClientRect();
    const k = Math.min(2, window.devicePixelRatio || 1);
    crewCv.width = Math.round(r.width * k); crewCv.height = Math.round(r.height * k);
    if (animate && !reduce) { t0 = performance.now(); requestAnimationFrame(frame); } else { t0 = -1e9; frame(performance.now()); }
  }
  function frame(now) {
    const x = crewCv.getContext("2d");
    const w = crewCv.width, h = crewCv.height;
    x.clearRect(0, 0, w, h);
    const pitch = cell * w;
    const T = 1700, p = Math.min(1, (now - t0) / T);
    const n = dots.length;
    const base = document.documentElement.dataset.theme === "dark" ? "#7d86ff" : "#2932E1";
    for (let i = 0; i < n; i++) {
      const d = dots[i];
      // a wave of arrivals, left to right, in landing order
      const local = Math.max(0, Math.min(1, p * 1.35 - (i / n) * 0.35));
      if (local <= 0) continue;
      const e = 1 - Math.pow(1 - local, 3);
      const rad = (pitch / 2) * d.k * 0.92 * e;
      if (family) { const on = d.fam === family; x.fillStyle = on ? family : base; x.globalAlpha = on ? 1 : 0.16; }
      else { x.fillStyle = base; x.globalAlpha = i === hover ? 1 : 0.3 + 0.7 * d.depth; }
      x.beginPath(); x.arc(d.x * w, d.y * h, Math.max(0.6, rad), 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    if (hover >= 0) {
      const d = dots[hover];
      x.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() || "#000";
      x.lineWidth = 2;
      x.beginPath(); x.arc(d.x * w, d.y * h, pitch * 0.9 + 2, 0, 7); x.stroke();
    }
    if (p < 1) requestAnimationFrame(frame);
  }
  function nearest(e) {
    const r = crewCv.getBoundingClientRect();
    const ux = (e.clientX - r.left) / r.width, uy = (e.clientY - r.top) / r.height;
    const gx = Math.floor(ux / cell), gy = Math.floor(uy / cell);
    let best = -1, bd = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const di of grid.get(gx + i + "," + (gy + j)) || []) {
      const d = dots[di]; const dd = Math.hypot((d.x - ux) * r.width, (d.y - uy) * r.height);
      if (dd < bd) { bd = dd; best = di; }
    }
    return bd < Math.max(10, cell * r.width) ? best : -1;
  }
  // above the point when it fits (inside the panel, below the sticky nav),
  // otherwise below it: near the top of the chart a tip above would be
  // clipped by the panel or hidden under the nav
  function showTip(el, holder, px, py, html, pyBelow = py) {
    el.innerHTML = html; el.hidden = false;
    const hr = holder.getBoundingClientRect();
    const nav = document.querySelector(".nav");
    const navBottom = nav ? nav.getBoundingClientRect().bottom : 0;
    const h = el.offsetHeight, gap = 14;
    const fitsAbove = py - h - gap >= 6 && hr.top + py - h - gap >= navBottom + 6;
    el.style.left = Math.min(hr.width - 130, Math.max(130, px)) + "px";
    el.style.top = (fitsAbove ? py : pyBelow) + "px";
    el.style.transform = fitsAbove ? `translate(-50%, calc(-100% - ${gap}px))` : `translate(-50%, ${gap}px)`;
  }
  crewCv.addEventListener("pointermove", (e) => {
    const i = nearest(e);
    if (i !== hover) { hover = i; t0 = -1e9; frame(performance.now()); }
    if (i < 0) { tip.hidden = true; crewCv.style.cursor = "crosshair"; return; }
    crewCv.style.cursor = "pointer";
    const d = dots[i], r = crewCv.getBoundingClientRect();
    const img = d.r.pic ? `<img src="${esc(d.r.pic.replace(/s=240/, "s=80"))}" alt="" loading="lazy">` : `<span class="ph"></span>`;
    const dotR = (cell * r.width) / 2;
    showTip(tip, crewCv, d.x * r.width, d.y * r.height - dotR, `${img}<span><b>${esc(d.r.name)}</b><span class="no">No.${pad(d.r.no, 5)}</span> · <span>${esc(L(d.r.zh, d.r.en))}</span><br><span>${commits(d.r.c)} · ${d.r.top.map((ri) => esc(chart.repos[ri].name)).join(" · ")}</span></span>`, d.y * r.height + dotR);
  });
  crewCv.addEventListener("pointerleave", () => { hover = -1; tip.hidden = true; t0 = -1e9; frame(performance.now()); });
  crewCv.addEventListener("click", (e) => { const i = nearest(e); if (i >= 0) location.href = `c/${dots[i].r.id}/`; });

  // ------------------------------------------------------------- the sea
  const seaCv = $(".sea-canvas"), seaTip = $(".sea-tip");
  let seaHits = [], seaHover = -1, seaRect = null;
  function drawSea() {
    if (!rows.length) return;
    const r = seaCv.getBoundingClientRect();
    const k = Math.min(2, window.devicePixelRatio || 1);
    seaCv.width = Math.round(r.width * k); seaCv.height = Math.round(r.height * k);
    const x = seaCv.getContext("2d");
    x.setTransform(k, 0, 0, k, 0, 0);
    const g = x.createLinearGradient(0, 0, r.width, r.height);
    g.addColorStop(0, "#3742F2"); g.addColorStop(0.6, "#2932E1"); g.addColorStop(1, "#1C22C2");
    x.fillStyle = g; x.fillRect(0, 0, r.width, r.height);
    PPCard.waves(x, r.width, r.height, g, 26, 0.07);
    const ph = r.height * 0.86, pw = Math.min(r.width * 0.94, ph * chart.aspect);
    const hh = pw / chart.aspect;
    seaRect = { x: (r.width - pw) / 2, y: (r.height - hh) / 2, w: pw, h: hh };
    const maxT = Math.log1p(Math.max(...chart.repos.map((q) => q.total)));
    const glow = new Map(chart.repos.map((q, i) => [i, q.total ? Math.log1p(q.total) / maxT : 0]));
    const order = chart.repos.map((q, i) => [i, q.total]).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const visits = seaHover >= 0 ? new Map([[seaHover, chart.repos[seaHover].total]]) : new Map();
    seaHits = [];
    PPCard.chart(x, chart, seaRect, { visits, glow, labels: r.width > 700 ? 30 : 12, labelOrder: order, labelSize: r.width > 700 ? 12.5 : 10.5, seaNames: true, seaSize: r.width > 700 ? 12 : 9, seaAlpha: 0.32, hits: seaHits });
  }
  function seaAt(e) {
    const r = seaCv.getBoundingClientRect();
    const ux = e.clientX - r.left, uy = e.clientY - r.top;
    let best = -1, bd = Infinity;
    for (const h of seaHits) { const d = Math.hypot(ux - h.x, uy - h.y); if (d < h.r + 4 && d < bd) { bd = d; best = h.ri; } }
    return best;
  }
  seaCv.addEventListener("pointermove", (e) => {
    const ri = seaAt(e);
    if (ri !== seaHover) { seaHover = ri; drawSea(); }
    if (ri < 0) { seaTip.hidden = true; return; }
    const q = chart.repos[ri], p = PPCard.place(chart, seaRect, ri);
    showTip(seaTip, seaCv, p.x, p.y - p.r - 4, `<span><b>${esc(q.name)}</b><span>${esc(L(chart.seas[q.sea].zh, chart.seas[q.sea].en))} · ${commits(q.total)} · ${L(`${num(crewCount.get(ri) || 0)} 位桨手`, `${num(crewCount.get(ri) || 0)} rowers`)}</span><br><span class="no">${L("点击筛选名册", "Click to filter the roster")}</span></span>`, p.y + p.r + 4);
  });
  seaCv.addEventListener("pointerleave", () => { seaHover = -1; seaTip.hidden = true; drawSea(); });
  seaCv.addEventListener("click", (e) => {
    const ri = seaAt(e); if (ri < 0) return;
    repoFilter = ri; renderRoster();
    jumpTo($("#roster"), seaCv);
  });

  let rt = 0;
  addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { drawCrew(); drawSea(); }, 150); });

  // ------------------------------------------------------------ roster
  const groups = $(".roster-groups"), input = $(".search input"), empty = $(".roster-empty"), moreBtn = $(".roster .more"), fbar = $("#roster .filter"), lnav = $(".letters");
  // the roster runs by name, A to Z, unless asked for boarding order; it ranks no one
  let sort = "az", shownN = 80, repoFilter = -1, letter = "";
  function filtered() {
    const q = input.value.trim().toLowerCase();
    let out = rows;
    if (repoFilter >= 0) out = out.filter((r) => r.all.includes(repoFilter));
    if (letter) out = out.filter((r) => r.letter === letter);
    // a crew number ("1096", "01096", "No.1096", "#1096") finds that card
    // first; three or more digits also match handles and names holding them
    const num = q.match(/^(?:no\.?\s*|#)?0*(\d+)$/);
    const n = num ? Number(num[1]) : null;
    if (num) out = out.filter((r) => r.no === n || (num[1].length >= 3 && r.hay.includes(num[1])));
    else if (q) out = out.filter((r) => r.hay.includes(q));
    const sorted = [...out].sort(sort === "no" ? (a, b) => a.no - b.no : (a, b) => a.az - b.az);
    if (n != null) { const i = sorted.findIndex((r) => r.no === n); if (i > 0) sorted.unshift(sorted.splice(i, 1)[0]); }
    return sorted;
  }
  // a select for every island: the chart's filter, reachable without a mouse
  let picker = null;
  function buildPicker() {
    const label = document.createElement("label");
    label.className = "repo-pick";
    const opts = chart.repos.map((q, i) => [i, q.name, crewCount.get(i) || 0]).filter((o) => o[2]).sort((a, b) => a[1].localeCompare(b[1], "en", { sensitivity: "base" }));
    label.innerHTML = `<span class="sr-only">${L("按仓库筛选名册", "Filter the roster by repository")}</span><select><option value="-1">${L("全部仓库", "All repositories")}</option>${opts.map(([i, n, k]) => `<option value="${i}">${esc(n)}${L(`（${num(k)} 人）`, ` (${num(k)})`)}</option>`).join("")}</select>`;
    $(".roster-bar").insertBefore(label, $(".roster-bar .tabs"));
    picker = $("select", label);
    picker.addEventListener("change", () => { repoFilter = +picker.value; renderRoster(); });
  }
  function renderRoster(keep) {
    if (!keep) shownN = 80;
    if (picker) picker.value = String(repoFilter);
    const out = filtered();
    if (!keep) say(L(`找到 ${num(out.length)} 位桨手`, `${num(out.length)} rower${out.length === 1 ? "" : "s"} found`));
    fbar.hidden = repoFilter < 0;
    if (repoFilter >= 0) $(".filter-text", fbar).textContent = L(`在 ${chart.repos[repoFilter].name} 停靠过的 ${num(out.length)} 位桨手`, `${num(out.length)} rower${out.length === 1 ? "" : "s"} who docked at ${chart.repos[repoFilter].name}`);
    const row = (r) => {
      const img = r.pic ? `<img src="${esc(r.pic.replace(/s=240/, "s=64"))}" alt="" loading="lazy">` : `<span class="ph">${esc([...r.name][0].toUpperCase())}</span>`;
      return `<li><a href="c/${esc(r.id)}/"><span class="no">${pad(r.no, 5)}</span><span class="who">${img}<span class="nm"><b>${esc(r.name)}</b><span>${r.gh ? "@" + esc(r.login) : L("无 GitHub 账号", "No GitHub account")}</span></span></span><span class="role">${esc(L(r.zh, r.en))}</span><span class="pl">${r.top.map((ri) => `<code>${esc(chart.repos[ri].name)}</code>`).join("")}</span></a></li>`;
    };
    const shown = out.slice(0, shownN);
    if (sort === "az") {
      // one list under each letter, so the letters are headings a screen reader can walk
      const runs = [];
      for (const r of shown) { const last = runs[runs.length - 1]; if (last && last[0] === r.letter) last[1].push(r); else runs.push([r.letter, [r]]); }
      groups.innerHTML = runs.map(([l, rs]) => `<h3 class="letter">${l === "#" ? L("其他", "Other") : l}</h3><ol class="roster-list">${rs.map(row).join("")}</ol>`).join("");
    } else groups.innerHTML = shown.length ? `<ol class="roster-list">${shown.map(row).join("")}</ol>` : "";
    empty.hidden = out.length > 0;
    moreBtn.hidden = out.length <= shownN;
    moreBtn.textContent = L(`再看 ${num(Math.min(200, out.length - shownN))} 位（共 ${num(out.length)}）`, `Show ${num(Math.min(200, out.length - shownN))} more (${num(out.length)} in all)`);
  }
  moreBtn.addEventListener("click", () => { shownN += 200; renderRoster(true); });
  let it = 0;
  input.addEventListener("input", () => { clearTimeout(it); it = setTimeout(() => renderRoster(), 90); });
  // Ctrl or ⌘ with K goes to the search box; a single key would get in the way of speech input
  const kbd = $(".search kbd"); if (kbd && /Mac|iPhone|iPad/.test(navigator.platform)) kbd.textContent = "⌘K";
  addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); input.focus(); input.select(); } });
  // a button for every first letter there is; pressing one again shows everyone
  function buildLetters() {
    const have = new Set(rows.map((r) => r.letter)), all = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((l) => have.has(l)).concat(have.has("#") ? ["#"] : []);
    lnav.innerHTML = `<button type="button" data-letter="" aria-pressed="true">${L("全部", "All")}</button>` + all.map((l) => `<button type="button" data-letter="${l}" aria-pressed="false"${l === "#" ? ` aria-label="${L("其他：不以字母或汉字开头的名字", "Other: names that start with neither a letter nor a Chinese character")}"` : ""}>${l}</button>`).join("");
    lnav.hidden = false;
    lnav.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      letter = b.dataset.letter === letter ? "" : b.dataset.letter;
      for (const t of lnav.querySelectorAll("button")) t.setAttribute("aria-pressed", String(t.dataset.letter === letter));
      renderRoster();
    });
  }
  // the hero's first button draws someone afresh each time; without the roster it keeps the build's own draw
  const draw = $("#draw");
  if (draw) draw.addEventListener("click", (e) => { if (!rows.length) return; e.preventDefault(); location.href = `c/${rows[Math.floor(Math.random() * rows.length)].id}/`; });
  $(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    sort = b.dataset.sort;
    for (const t of document.querySelectorAll(".tabs button")) t.setAttribute("aria-pressed", String(t === b));
    renderRoster();
  });
  $(".filter-clear", fbar).addEventListener("click", () => { repoFilter = -1; renderRoster(); });
})();
