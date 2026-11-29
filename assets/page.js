// The card page: the card on its stage (tilt, turn over, click a port, a
// month or a mark), and below it the ports, the wake wall, the marks and
// the log, all filtering the same list. Anything that jumps down the page
// leaves a way back to where it was clicked.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const D = JSON.parse($("#cc-data").textContent);
  const c = D.card, chart = D.chart;
  const repoName = (ri) => chart.repos[ri].name;
  // PaddlePaddle repositories are keyed by bare name, others as "Org/Name"
  const repoURL = (ri) => { const n = repoName(ri); return `https://github.com/${n.includes("/") ? n : "PaddlePaddle/" + n}`; };
  const SEA_ZH = Object.fromEntries(Object.entries(chart.seas).map(([k, v]) => [k, v.zh]));
  const { num, pad } = PPCard;
  const SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  // one polite live region: what a filter or a turn of the card just did
  const live = document.createElement("div");
  live.className = "sr-only"; live.setAttribute("aria-live", "polite");
  document.body.appendChild(live);
  const say = (t) => { live.textContent = ""; setTimeout(() => { live.textContent = t; }, 60); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const ymd = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  const monthOf = (t) => { const d = new Date(t * 1000); return Math.max(0, d.getUTCFullYear() * 12 + d.getUTCMonth() - chart.first); };
  const monthLabel = (m) => { const mm = chart.first + m; return `${Math.floor(mm / 12)} 年 ${mm % 12 + 1} 月`; };
  const evLabel = (key) => {
    if (key.startsWith("hackathon:")) { const s = +key.split(":")[1]; return s ? `第 ${s} 期黑客松` : "黑客松"; }
    const m = chart.campaigns[key]; return m ? `${m.zh}（${m.en}）` : key;
  };
  const evTag = (key) => {
    if (key.startsWith("hackathon:")) { const s = +key.split(":")[1]; return s ? `Hackathon ${s}` : "Hackathon"; }
    return (chart.campaigns[key] || { en: key }).en;
  };

  // ---------------------------------------------------------- theme
  $(".theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("pp-theme", next); } catch {}
  });

  // ------------------------------------------------------- back button
  const back = document.createElement("button");
  back.className = "back-top"; back.type = "button";
  back.innerHTML = '<span aria-hidden="true">↑</span><span class="bt-t">回到顶部</span>';
  document.body.appendChild(back);
  let origin = null; // { y, el } of the click that jumped us down
  function jump(target, from) {
    origin = from ? { y: window.scrollY, el: from } : null;
    $(".bt-t", back).textContent = origin ? "返回刚才的位置" : "回到顶部";
    target.scrollIntoView({ behavior: SMOOTH, block: "start" });
    // keyboard and screen-reader users land where the page went
    const h = target.querySelector("h2");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  back.addEventListener("click", () => {
    if (origin) {
      const el = origin.el;
      const r = el && el.isConnected ? el.getBoundingClientRect() : null;
      const y = r ? window.scrollY + r.top - window.innerHeight / 2 + r.height / 2 : origin.y;
      window.scrollTo({ top: Math.max(0, y), behavior: SMOOTH });
      if (el && el.focus) el.focus({ preventScroll: true });
      origin = null;
    } else {
      window.scrollTo({ top: 0, behavior: SMOOTH });
      // the button is about to hide; hand focus to the top of the page
      $(".nav .brand").focus({ preventScroll: true });
    }
    setTimeout(() => { $(".bt-t", back).textContent = "回到顶部"; }, 600);
  });
  const onScroll = () => back.classList.toggle("on", window.scrollY > window.innerHeight * 0.7 || !!origin);
  addEventListener("scroll", onScroll, { passive: true });

  // ------------------------------------------------------------ filter
  // one filter at a time: { kind: "repo"|"month"|"event", value }
  let filter = null;
  const logSec = $("#log");
  function setFilter(f, from) {
    filter = f && filter && f.kind === filter.kind && f.value === filter.value ? null : f;
    renderLog(true);
    syncPressed();
    say(filter ? `${describe(filter)}，共 ${num(c.lines.filter(match).length)} 条` : "已显示全部提交");
    if (filter) jump(logSec, from);
  }
  function describe(f) {
    if (!f) return "";
    if (f.kind === "repo") return `只看 ${repoName(f.value)} 的提交`;
    if (f.kind === "month") return `只看 ${monthLabel(f.value)} 的提交`;
    return `只看 ${evLabel(f.value)} 的提交`;
  }
  const match = (l) => !filter || (filter.kind === "repo" ? l[0] === filter.value : filter.kind === "month" ? monthOf(l[1]) === filter.value : (l[5] || []).includes(filter.value));
  $(".filter-clear").addEventListener("click", () => setFilter(null));

  // -------------------------------------------------------------- card
  const stage = $(".cc-stage"), card = $(".cc-card"), flip = $(".cc-flip"), hint = $(".cc-hint");
  const faceEl = [$(".cc-front"), $(".cc-back")];
  const cv = (el) => ({ base: $(".l-base", el), chart: $(".l-chart", el), ink: $(".l-ink", el) });
  const env = { chart, face: null, link: location.origin + location.pathname.replace(/index\.html$/, "") + "?seal=" + c.sum.slice(0, 12) };
  let side = 0, turning = false;
  const desc = document.createElement("div");
  desc.id = "cc-desc"; desc.className = "sr-only";
  card.after(desc);
  card.setAttribute("aria-describedby", "cc-desc");
  const label = () => card.setAttribute("aria-label", side ? "桨手证背面。按下翻回正面" : "桨手证正面。按下翻到背面");
  label();
  function describeCard() {
    const ym2 = (t) => { const d = new Date(t * 1000); return `${d.getUTCFullYear()} 年 ${d.getUTCMonth() + 1} 月`; };
    const yrs = new Date(c.last * 1000).getUTCFullYear() - new Date(c.since * 1000).getUTCFullYear() + 1;
    const route = c.route.slice(0, 10).map(repoName).join("、") + (c.route.length > 10 ? ` 等 ${c.route.length} 个` : "");
    const peak = c.months.reduce((a, m) => (m[1] > a[1] ? m : a), [0, 0]);
    const seals = PPCard.sealsOf(c, chart).slice(0, 6).map((s) => `${s.text}（${s.note}）`).join("、");
    const f = c.first;
    desc.textContent = [
      `正面：飞桨桨手证 No.${pad(c.no, 5)}，${c.name}${c.gh ? `（GitHub @${c.login}）` : ""}，${c.role.zh}。${ym2(c.since)}登船，提交 ${num(c.c)} 次，停靠 ${c.ports.length} 个港口，航龄 ${yrs} 年。海图上按登船先后点亮的港口：${route}。`,
      `背面：航海日志，${ym2(c.since)}至${ym2(c.last)}，最忙的是${monthLabel(peak[0])}，${num(peak[1])} 次提交。`,
      f ? `第一桨：${new Date(f[1] * 1000).toISOString().slice(0, 10)}，在 ${repoName(f[0])}：${f[2]}。` : "",
      `印章：${seals}。封印 SHA-256：${c.sum}。`,
    ].join("");
  }
  function paint() {
    const w = card.getBoundingClientRect().width;
    PPCard.render(cv(faceEl[0]), c, 0, env, w);
    PPCard.render(cv(faceEl[1]), c, 1, env, w);
  }
  PPCard.ready.then(async () => {
    describeCard();
    stage.hidden = false;
    paint();
    env.face = await PPCard.face(c.pic);
    if (env.face) paint();
    $(".cc-save").hidden = false;
    $(".cc-copy").hidden = false;
  });
  // repaint when the card changes size (and once it first has one: a page
  // opened in a background tab can lay out at zero width)
  let rt = 0, lastW = 0;
  new ResizeObserver(() => {
    const w = Math.round(card.getBoundingClientRect().width);
    if (!w || w === lastW) return;
    lastW = w; clearTimeout(rt); rt = setTimeout(paint, 80);
  }).observe(card);

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function turn() {
    if (turning) return;
    turning = true;
    side ^= 1;
    label();
    say(side ? "已翻到背面" : "已翻回正面");
    card.classList.add("cc-turning");
    if (reduce) { card.classList.toggle("cc-flipped", !!side); card.classList.toggle("cc-past", !!side); turning = false; return; }
    flip.style.transition = "transform .8s cubic-bezier(.3,.7,.2,1)";
    flip.style.transform = `rotateY(${side * 180}deg)`;
    setTimeout(() => card.classList.toggle("cc-past", !!side), 330);
    setTimeout(() => { turning = false; card.classList.remove("cc-turning"); }, 820);
    hint.classList.add("gone");
  }
  function unit(e) {
    const r = card.getBoundingClientRect();
    // the back is turned twice (the flip, then its own rotateY), so it reads
    // the right way round: screen position maps straight onto either face
    return [((e.clientX - r.left) / r.width) * PPCard.W, ((e.clientY - r.top) / r.height) * PPCard.H];
  }
  function hitAt(e) { const [ux, uy] = unit(e); return PPCard.hit(side, env, ux, uy); }
  function hitText(h) {
    if (!h) return null;
    if (h.kind === "repo") { const p = c.ports.find((q) => q[0] === h.ri); return p ? `${repoName(h.ri)} · ${num(p[1])} 次提交 — 点击查看` : `${repoName(h.ri)} · 还没来过`; }
    if (h.kind === "month") { const m = c.months.find((q) => q[0] === h.m); return `${monthLabel(h.m)} · ${num(m ? m[1] : 0)} 次提交 — 点击查看`; }
    if (h.kind === "event") return `${evLabel(h.key)} — 点击查看`;
    return null;
  }
  const HINT = hint.textContent;
  card.addEventListener("pointermove", (e) => {
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
    if (!reduce && e.pointerType === "mouse") {
      card.classList.add("cc-lit");
      card.style.setProperty("--ry", `${px * 14}deg`);
      card.style.setProperty("--rx", `${-py * 10}deg`);
      card.style.setProperty("--mx", `${(px + 0.5) * 100}%`);
      card.style.setProperty("--my", `${(py + 0.5) * 100}%`);
      card.style.setProperty("--px", px * 2);
      card.style.setProperty("--py", py * 2);
      card.style.setProperty("--gx", `${(px + 0.5) * 100}%`);
      card.style.setProperty("--glare", Math.min(0.9, Math.abs(px) * 1.4 + 0.15));
    }
    const h = hitAt(e);
    const usable = h && (h.kind !== "repo" || c.ports.some((p) => p[0] === h.ri));
    const t = h ? hitText(h) : null;
    hint.textContent = t || HINT;
    hint.classList.toggle("gone", false);
    card.title = usable ? "" : "翻面";
  });
  card.addEventListener("pointerleave", () => {
    card.classList.remove("cc-lit");
    for (const k of ["--rx", "--ry", "--px", "--py", "--glare"]) card.style.setProperty(k, k === "--glare" ? 0 : k.includes("r") ? "0deg" : 0);
    hint.textContent = HINT;
  });
  card.addEventListener("click", (e) => {
    const h = e.detail ? hitAt(e) : null; // keyboard turns the card
    if (h && h.kind === "repo" && c.ports.some((p) => p[0] === h.ri)) return setFilter({ kind: "repo", value: h.ri }, card);
    if (h && h.kind === "month") return setFilter({ kind: "month", value: h.m }, card);
    if (h && h.kind === "event") return setFilter({ kind: "event", value: h.key }, card);
    turn();
  });

  // save both faces, one above the other, on the page colour
  $(".cc-save").addEventListener("click", async () => {
    const k = 2;
    const f = PPCard.composite(c, 0, env, k), b = PPCard.composite(c, 1, env, k);
    const gap = 48 * k, padding = 56 * k;
    const out = document.createElement("canvas");
    out.width = f.width + padding * 2; out.height = f.height * 2 + gap + padding * 2;
    const x = out.getContext("2d");
    x.fillStyle = "#F0F3FF"; x.fillRect(0, 0, out.width, out.height);
    x.shadowColor = "rgba(24,27,186,.28)"; x.shadowBlur = 40 * k; x.shadowOffsetY = 16 * k;
    x.drawImage(f, padding, padding); x.drawImage(b, padding, padding + f.height + gap);
    const a = document.createElement("a");
    a.download = `paddle-crew-${pad(c.no, 5)}-${c.id}.png`;
    try {
      a.href = out.toDataURL("image/png");
      a.click();
    } catch (err) {
      // a portrait that came without CORS headers taints the canvas; save without it
      const keep = env.face; env.face = null;
      const f2 = PPCard.composite(c, 0, env, k);
      env.face = keep;
      x.clearRect(0, 0, out.width, out.height); x.fillStyle = "#F0F3FF"; x.fillRect(0, 0, out.width, out.height);
      x.drawImage(f2, padding, padding); x.drawImage(b, padding, padding + f.height + gap);
      a.href = out.toDataURL("image/png"); a.click();
    }
  });
  // the system share sheet where there is one (WeChat and the rest on a phone);
  // elsewhere "copy link" does the job, so the button stays hidden
  const shareBtn = $(".cc-share");
  if (navigator.share) {
    shareBtn.hidden = false;
    shareBtn.addEventListener("click", () => {
      navigator.share({ title: document.title, text: shareBtn.dataset.text, url: location.href.split("#")[0] }).catch(() => {});
    });
  }
  $(".cc-copy").addEventListener("click", async (e) => {
    const b = e.currentTarget, t = b.textContent;
    try { await navigator.clipboard.writeText(location.href.split("#")[0]); b.textContent = b.dataset.done; } catch { b.textContent = "复制失败"; }
    setTimeout(() => { b.textContent = t; }, 1600);
  });

  // ------------------------------------------------------------- ports
  const portsEl = $(".ports");
  const maxP = Math.max(...c.ports.map((p) => p[1]));
  let portsShown = 8;
  function renderPorts() {
    portsEl.innerHTML = "";
    c.ports.slice(0, portsShown).forEach(([ri, n, t0, t1]) => {
      const li = document.createElement("li");
      li.innerHTML = `<button type="button" data-ri="${ri}" aria-pressed="false"><span class="rn">${repoName(ri)}<span class="sea-n">${SEA_ZH[chart.repos[ri].sea] || ""}</span></span><span class="bar"><span style="width:${Math.max(2, (100 * n) / maxP)}%"></span></span><span class="n">${num(n)}</span><span class="d">${ymd(t0).slice(0, 7)} — ${ymd(t1).slice(0, 7)}</span></button>`;
      $("button", li).addEventListener("click", (e) => setFilter({ kind: "repo", value: ri }, e.currentTarget));
      portsEl.appendChild(li);
    });
    if (c.ports.length > portsShown) {
      const li = document.createElement("li");
      li.innerHTML = `<button type="button" class="more-ports">再看 ${c.ports.length - portsShown} 个港口</button>`;
      $("button", li).addEventListener("click", () => { portsShown = c.ports.length; renderPorts(); syncPressed(); });
      portsEl.appendChild(li);
    }
  }
  renderPorts();

  // -------------------------------------------------------------- wall
  const wall = $(".wall");
  const byMonth = new Map(c.months);
  const y0 = Math.floor((chart.first + c.months[0][0]) / 12), y1 = Math.floor((chart.first + c.months[c.months.length - 1][0]) / 12);
  const counts = c.months.map((m) => m[1]).sort((a, b) => a - b);
  const q = (p) => counts[Math.min(counts.length - 1, Math.floor(p * counts.length))];
  const cuts = [q(0.25), q(0.5), q(0.8)];
  wall.innerHTML = '<span></span>' + Array.from({ length: 12 }, (_, i) => `<span class="ml">${i + 1}<span class="mo">月</span></span>`).join("");
  for (let y = y0; y <= y1; y++) {
    const yl = document.createElement("span"); yl.className = "yl"; yl.textContent = y; wall.appendChild(yl);
    for (let mo = 0; mo < 12; mo++) {
      const m = y * 12 + mo - chart.first;
      const n = byMonth.get(m) || 0;
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.m = m;
      b.setAttribute("aria-pressed", "false");
      b.title = `${y} 年 ${mo + 1} 月 · ${num(n)} 次提交`;
      b.setAttribute("aria-label", b.title);
      if (!n || m < 0) b.disabled = true;
      else b.className = n > cuts[2] ? "l4" : n > cuts[1] ? "l3" : n > cuts[0] ? "l2" : "l1";
      b.addEventListener("click", (e) => setFilter({ kind: "month", value: m }, e.currentTarget));
      wall.appendChild(b);
    }
  }

  // ------------------------------------------------------------- marks
  // every seal the card has earned (the back has room for six), each one a
  // filter where it stands for commits that can be listed
  const marksEl = $(".marks");
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  PPCard.ready.then(() => {
    PPCard.sealsOf(c, chart).forEach((s, i) => {
      const li = document.createElement("li");
      const tag = s.hit ? "button" : "div";
      const key = s.hit ? (s.hit.kind === "repo" ? `repo:${s.hit.ri}` : `event:${s.hit.key}`) : "";
      li.innerHTML = `<${tag} class="mark-item"${s.hit ? ` type="button" data-f="${key}" aria-pressed="false"` : ""}><canvas width="${72 * dpr}" height="${72 * dpr}" aria-hidden="true"></canvas><span><b>${esc(s.note)}</b><span class="s">${esc(s.text)} · ${esc(s.sub)}</span></span></${tag}>`;
      const x = $("canvas", li).getContext("2d");
      x.scale(dpr, dpr);
      const box = PPCard.sealBox(s, i === 0);
      const fit = Math.min(1, 62 / Math.max(box.w, box.h));
      PPCard.seal(x, s, 36, 36, dpr, { box, scale: fit, flat: true });
      if (s.hit) $("button", li).addEventListener("click", (e) => setFilter(s.hit.kind === "repo" ? { kind: "repo", value: s.hit.ri } : { kind: "event", value: s.hit.key }, e.currentTarget));
      marksEl.appendChild(li);
    });
    syncPressed();
  });

  // ---------------------------------------------------------------- log
  const logEl = $(".log"), more = $("#log .more"), chips = $(".chips"), fbar = $("#log .filter");
  let shown = 0;
  const PAGE = 150;
  const topRepos = c.ports.slice(0, 7);
  if (c.ports.length > 1) {
    chips.hidden = false;
    chips.innerHTML = `<button type="button" data-ri="" aria-pressed="true">全部 <small>${num(c.c)}</small></button>` + topRepos.map(([ri, n]) => `<button type="button" data-ri="${ri}" aria-pressed="false">${repoName(ri)} <small>${num(n)}</small></button>`).join("");
    chips.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      filter = b.dataset.ri === "" ? null : { kind: "repo", value: +b.dataset.ri };
      renderLog(true); syncPressed();
      say(filter ? `${describe(filter)}，共 ${num(c.lines.filter(match).length)} 条` : "已显示全部提交");
    });
  }
  function syncPressed() {
    for (const b of portsEl.querySelectorAll("button[data-ri]")) b.setAttribute("aria-pressed", String(!!filter && filter.kind === "repo" && filter.value === +b.dataset.ri));
    for (const b of wall.querySelectorAll("button")) b.setAttribute("aria-pressed", String(!!filter && filter.kind === "month" && filter.value === +b.dataset.m));
    const fk = filter ? (filter.kind === "repo" ? `repo:${filter.value}` : filter.kind === "event" ? `event:${filter.value}` : "") : "";
    for (const b of document.querySelectorAll(".marks button")) b.setAttribute("aria-pressed", String(!!fk && b.dataset.f === fk));
    for (const b of chips.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.ri === "" ? !filter : !!filter && filter.kind === "repo" && filter.value === +b.dataset.ri));
    fbar.hidden = !filter;
    $(".filter-text", fbar).textContent = describe(filter) + (filter ? `：${num(c.lines.filter(match).length)} 条` : "");
  }
  function renderLog(reset) {
    if (reset) { logEl.innerHTML = ""; shown = 0; }
    const rows = c.lines.filter(match);
    const yearCount = new Map();
    for (const l of rows) { const y = new Date(l[1] * 1000).getUTCFullYear(); yearCount.set(y, (yearCount.get(y) || 0) + 1); }
    let lastYear = shown ? new Date(rows[shown - 1][1] * 1000).getUTCFullYear() : null;
    const frag = document.createDocumentFragment();
    for (const l of rows.slice(shown, shown + PAGE)) {
      const [ri, t, text, pr, sha, ev] = l;
      const y = new Date(t * 1000).getUTCFullYear();
      if (y !== lastYear) {
        const h = document.createElement("li");
        h.className = "yr";
        h.innerHTML = `<b>${y}</b><span>${num(yearCount.get(y))} 次提交</span>`;
        frag.appendChild(h);
        lastYear = y;
      }
      const li = document.createElement("li");
      li.className = "ln";
      const rn = repoName(ri);
      const tags = (ev || []).map((k) => `<span class="tag">${esc(evTag(k))}</span>`).join("");
      const link = pr ? `<a href="${repoURL(ri)}/pull/${pr}">#${pr}</a>` : `<a href="${repoURL(ri)}/commit/${sha}">${sha.slice(0, 7)}</a>`;
      li.innerHTML = `<span class="dt">${ymd(t).slice(5).replace("-", ".")}</span><span class="rp">${rn}</span><span class="tx">${tags}${esc(text)}</span><span class="lk">${link}</span>`;
      frag.appendChild(li);
    }
    logEl.appendChild(frag);
    shown = Math.min(rows.length, shown + PAGE);
    more.hidden = shown >= rows.length;
    more.textContent = `再看 ${num(Math.min(PAGE, rows.length - shown))} 条（共 ${num(rows.length)}）`;
  }
  more.addEventListener("click", () => renderLog(false));
  renderLog(true);

  // ------------------------------------------------------------ verify
  for (const pre of document.querySelectorAll(".verify .code")) pre.innerHTML = pre.innerHTML.replace("{commits}", new URL("commits.txt", location.href).href);
})();
