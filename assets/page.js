// The card page: the card on its stage (tilt, turn over, click a port, a
// month or a mark), and below it the ports, the wake wall, the marks and
// the log, all filtering the same list. Anything that jumps down the page
// leaves a way back to where it was clicked.
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const EN = document.documentElement.lang === "en";
  const L = (zh, en) => (EN ? en : zh);
  // the card's data and the chart are files shared by both languages
  const boot = JSON.parse($("#cc-boot").textContent);
  let c, chart;
  try {
    [c, chart] = await Promise.all([boot.card, boot.chart].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })));
  } catch (err) {
    const log = $("#log .log");
    if (log) log.innerHTML = `<li class="ln">${L("卡片数据没能加载，请刷新重试。", "The card's data did not load. Please reload the page.")}</li>`;
    return;
  }
  const repoName = (ri) => chart.repos[ri].name;
  // PaddlePaddle repositories are keyed by bare name, others as "Org/Name"
  const repoURL = (ri) => { const n = repoName(ri); return `https://github.com/${n.includes("/") ? n : "PaddlePaddle/" + n}`; };
  const SEA_NAME = Object.fromEntries(Object.entries(chart.seas).map(([k, v]) => [k, L(v.zh, v.en)]));
  const enYM = (t) => new Date(t * 1000).toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });
  const commits = (n) => L(`${PPCard.num(n)} 次提交`, `${PPCard.num(n)} commit${n === 1 ? "" : "s"}`);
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
  const monthLabel = (m) => { const mm = chart.first + m; return L(`${Math.floor(mm / 12)} 年 ${mm % 12 + 1} 月`, enYM(Date.UTC(Math.floor(mm / 12), mm % 12, 15) / 1000)); };
  const evLabel = (key) => {
    if (key.startsWith("hackathon:")) { const s = +key.split(":")[1]; return s ? L(`第 ${s} 期黑客松`, `Hackathon season ${s}`) : L("黑客松", "Paddle Hackathon"); }
    const m = chart.campaigns[key]; return m ? L(`${m.zh}（${m.en}）`, m.en) : key;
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
  back.innerHTML = `<span aria-hidden="true">↑</span><span class="bt-t">${L("回到顶部", "Back to top")}</span>`;
  document.body.appendChild(back);
  let origin = null; // { y, el } of the click that jumped us down
  function jump(target, from) {
    origin = from ? { y: window.scrollY, el: from } : null;
    $(".bt-t", back).textContent = origin ? L("返回刚才的位置", "Back to where you were") : L("回到顶部", "Back to top");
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
    setTimeout(() => { $(".bt-t", back).textContent = L("回到顶部", "Back to top"); }, 600);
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
    say(filter ? L(`${describe(filter)}，共 ${num(c.lines.filter(match).length)} 条`, `${describe(filter)}: ${commits(c.lines.filter(match).length)}`) : L("已显示全部提交", "Showing all commits"));
    if (filter) jump(logSec, from);
  }
  function describe(f) {
    if (!f) return "";
    if (f.kind === "repo") return L(`只看 ${repoName(f.value)} 的提交`, `Only commits in ${repoName(f.value)}`);
    if (f.kind === "month") return L(`只看 ${monthLabel(f.value)} 的提交`, `Only commits in ${monthLabel(f.value)}`);
    return L(`只看 ${evLabel(f.value)} 的提交`, `Only ${evLabel(f.value)} commits`);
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
  const label = () => card.setAttribute("aria-label", side ? L("桨手证背面。按下翻回正面", "Crew card, back. Press to turn it back") : L("桨手证正面。按下翻到背面", "Crew card, front. Press to turn it over"));
  label();
  function describeCard() {
    const ym2 = (t) => { const d = new Date(t * 1000); return L(`${d.getUTCFullYear()} 年 ${d.getUTCMonth() + 1} 月`, enYM(t)); };
    const yrs = new Date(c.last * 1000).getUTCFullYear() - new Date(c.since * 1000).getUTCFullYear() + 1;
    const route = c.route.slice(0, 10).map(repoName).join(L("、", ", ")) + (c.route.length > 10 ? L(` 等 ${c.route.length} 个`, `, ${c.route.length} in all`) : "");
    const peak = c.months.reduce((a, m) => (m[1] > a[1] ? m : a), [0, 0]);
    const seals = PPCard.sealsOf(c, chart).slice(0, 6).map((s) => L(`${s.text}（${s.note}）`, `${s.text} (${s.note})`)).join(L("、", "; "));
    const f = c.first;
    desc.textContent = EN ? [
      `Front: PaddlePaddle crew card No.${pad(c.no, 5)}, ${c.name}${c.gh ? ` (GitHub @${c.login})` : ""}, ${c.role.en}. Aboard since ${ym2(c.since)}, ${commits(c.c)} at ${c.ports.length} port${c.ports.length === 1 ? "" : "s"} over ${yrs} year${yrs === 1 ? "" : "s"}. Ports lit on the chart, in the order first reached: ${route}. `,
      `Back: logbook from ${ym2(c.since)} to ${ym2(c.last)}; the busiest month was ${monthLabel(peak[0])}, with ${commits(peak[1])}. `,
      f ? `First stroke: ${new Date(f[1] * 1000).toISOString().slice(0, 10)}, in ${repoName(f[0])}: ${f[2]}. ` : "",
      `Seals: ${seals}. Seal, SHA-256: ${c.sum}.`,
    ].join("") : [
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
    // the buttons need the card, not the portrait: a slow avatar only
    // repaints the card once it arrives
    $(".cc-share").hidden = false;
    $(".cc-copy").hidden = false;
    env.face = await PPCard.face(c.pic);
    if (env.face) { paint(); posterBlob = null; }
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
    say(side ? L("已翻到背面", "Turned to the back") : L("已翻回正面", "Turned to the front"));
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
    const see = L(" — 点击查看", " — click to see them");
    if (h.kind === "repo") { const p = c.ports.find((q) => q[0] === h.ri); return p ? `${repoName(h.ri)} · ${commits(p[1])}${see}` : `${repoName(h.ri)} · ${L("还没来过", "not visited yet")}`; }
    if (h.kind === "month") { const m = c.months.find((q) => q[0] === h.m); return `${monthLabel(h.m)} · ${commits(m ? m[1] : 0)}${see}`; }
    if (h.kind === "event") return `${evLabel(h.key)}${see}`;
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
    card.title = usable ? "" : L("翻面", "Turn over");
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

  // ------------------------------------------------------------- share
  // "Share" opens a panel holding a portrait poster: both faces, who it is,
  // and a QR back to this page. The poster is an <img>, so in WeChat (which
  // has no Web Share) a long press saves or forwards it; where the system
  // share sheet takes files, "send" hands it the poster with words and link.
  const SERIF = '"Songti SC", "STSong", "Source Han Serif SC", "Noto Serif SC", "Noto Serif CJK SC", "SimSun", serif';
  const SANS = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';
  const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
  const INK = "#15184F";
  const pageURL = () => location.href.split("#")[0].split("?")[0];
  const shareBtn = $(".cc-share"), shareText = shareBtn.dataset.text;
  const dialog = $("dialog.share"), posterBox = $(".share-poster"), posterImg = $("img", posterBox);
  const fileName = `paddle-crew-${pad(c.no, 5)}-${c.id}.png`;
  let posterBlob = null;
  function drawPoster(withFace) {
    const W = 1080, P = 60, cw = W - P * 2, k = cw / PPCard.W, ch = Math.round(PPCard.H * k);
    const top = 210, y0 = top + ch * 2 + 40 + 72, H = y0 + 250;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#F7F5EF"); g.addColorStop(1, "#ECE9DF");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.textBaseline = "alphabetic";
    x.fillStyle = INK; x.font = `600 56px ${SERIF}`;
    x.fillText(L("众人划桨开大船", "Many hands, one boat"), P, 120);
    x.fillStyle = "rgba(21,24,79,.55)"; x.font = `500 26px ${SANS}`;
    x.fillText(L("飞桨 PaddlePaddle 贡献者墙", "PaddlePaddle Contributors"), P, 166);
    x.textAlign = "right"; x.fillStyle = "#2932E1"; x.font = `600 28px ${MONO}`;
    x.fillText(`No.${pad(c.no, 5)}`, W - P, 120);
    x.textAlign = "left";
    const e2 = Object.assign({}, env, { face: withFace ? env.face : null });
    const front = PPCard.composite(c, 0, e2, k), back = PPCard.composite(c, 1, e2, k);
    x.save();
    x.shadowColor = "rgba(24,27,186,.26)"; x.shadowBlur = 40; x.shadowOffsetY = 16;
    x.drawImage(front, P, top); x.drawImage(back, P, top + ch + 40);
    x.restore();
    // who it is, and a QR back to this page
    const qs = 190, qx = W - P - qs, qy = y0 - 18;
    const maxW = qx - P - 40;
    let size = 44;
    do { x.font = `600 ${size}px ${SANS}`; } while (x.measureText(c.name).width > maxW && --size > 26);
    x.fillStyle = INK;
    x.fillText(c.name, P, y0 + 34);
    const since = new Date(c.since * 1000).getUTCFullYear();
    // the line under the name shrinks to stay clear of the QR code (English runs longer)
    const line = L(`${c.role.zh} · ${since} 年登船 · ${num(c.c)} 次提交`, `${c.role.en} · aboard since ${since} · ${commits(c.c)}`);
    let ls = 27;
    do { x.font = `500 ${ls}px ${SANS}`; } while (x.measureText(line).width > maxW && --ls > 18);
    x.fillStyle = "rgba(21,24,79,.72)";
    x.fillText(line, P, y0 + 88, maxW);
    x.fillStyle = "rgba(21,24,79,.5)"; x.font = `500 23px ${SANS}`;
    x.fillText(L("扫码查看 TA 的桨手证", "Scan for the crew card"), P, y0 + 140);
    if (typeof qrcode === "function") {
      const q = qrcode(0, "M"); q.addData(pageURL()); q.make();
      const n = q.getModuleCount(), cell = (qs - 24) / n;
      x.fillStyle = "#fff"; x.beginPath(); x.roundRect(qx, qy, qs, qs, 14); x.fill();
      x.fillStyle = INK;
      for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) x.fillRect(qx + 12 + col * cell, qy + 12 + r * cell, cell + 0.4, cell + 0.4);
    }
    return cv;
  }
  const toBlob = (cv) => new Promise((ok, no) => { try { cv.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png"); } catch (e) { no(e); } });
  async function makePoster() {
    // a portrait served without CORS headers taints the canvas: then go without it
    try { return await toBlob(drawPoster(true)); } catch { return toBlob(drawPoster(false)); }
  }
  const sendBtn = $(".share-send");
  function setupSend() {
    const file = new File([posterBlob], fileName, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      sendBtn.hidden = false; sendBtn.textContent = L("发送给…", "Send to…");
      sendBtn.onclick = () => navigator.share({ files: [file], title: document.title, text: `${shareText} ${pageURL()}` }).catch(() => {});
    } else if (navigator.share) {
      sendBtn.hidden = false; sendBtn.textContent = L("发送链接…", "Send link…");
      sendBtn.onclick = () => navigator.share({ title: document.title, text: shareText, url: pageURL() }).catch(() => {});
    }
  }
  shareBtn.addEventListener("click", async () => {
    dialog.showModal();
    if (posterBlob) return;
    posterBox.classList.add("busy");
    posterBlob = await makePoster();
    posterImg.src = URL.createObjectURL(posterBlob);
    posterImg.alt = L(`${c.name}（桨手 No.${pad(c.no, 5)}）的分享海报：桨手证的正反两面，${c.role.zh}，${num(c.c)} 次提交，以及链接到这张卡的二维码`, `Share poster for ${c.name} (crew No.${pad(c.no, 5)}): both faces of the crew card, ${c.role.en}, ${commits(c.c)}, and a QR code linking to this card`);
    posterBox.classList.remove("busy");
    setupSend();
  });
  $(".share-close").addEventListener("click", () => dialog.close());
  // however it closes, focus goes back to the button that opened it
  dialog.addEventListener("close", () => shareBtn.focus());
  // a click on the dimmed backdrop closes the panel (Esc does by default)
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  $(".share-save").addEventListener("click", () => {
    if (!posterBlob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(posterBlob); a.download = fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  const flash = (b, t) => { const was = b.textContent; b.textContent = t; setTimeout(() => { b.textContent = was; }, 1600); };
  $(".share-copy").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(`${shareText}\n${pageURL()}`); flash(b, b.dataset.done); } catch { flash(b, L("复制失败", "Couldn't copy")); }
  });
  $(".cc-copy").addEventListener("click", async (e) => {
    const b = e.currentTarget, t = b.textContent;
    try { await navigator.clipboard.writeText(location.href.split("#")[0]); b.textContent = b.dataset.done; } catch { b.textContent = L("复制失败", "Couldn't copy"); }
    setTimeout(() => { b.textContent = t; }, 1600);
  });

  // ← and → walk the crew in boarding order, unless the keys are busy elsewhere
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    const to = e.key === "ArrowLeft" ? $('a[rel="prev"]') : e.key === "ArrowRight" ? $('a[rel="next"]') : null;
    if (to) { e.preventDefault(); location.href = to.href; }
  });

  // ------------------------------------------------------------- ports
  const portsEl = $(".ports");
  const maxP = Math.max(...c.ports.map((p) => p[1]));
  let portsShown = 8;
  function renderPorts() {
    portsEl.innerHTML = "";
    c.ports.slice(0, portsShown).forEach(([ri, n, t0, t1]) => {
      const li = document.createElement("li");
      li.innerHTML = `<button type="button" data-ri="${ri}" aria-pressed="false"><span class="rn">${repoName(ri)}<span class="sea-n">${SEA_NAME[chart.repos[ri].sea] || ""}</span></span><span class="bar"><span style="width:${Math.max(2, (100 * n) / maxP)}%"></span></span><span class="n">${num(n)}</span><span class="d">${ymd(t0).slice(0, 7)} — ${ymd(t1).slice(0, 7)}</span></button>`;
      $("button", li).addEventListener("click", (e) => setFilter({ kind: "repo", value: ri }, e.currentTarget));
      portsEl.appendChild(li);
    });
    if (c.ports.length > portsShown) {
      const li = document.createElement("li");
      li.innerHTML = `<button type="button" class="more-ports">${L(`再看 ${c.ports.length - portsShown} 个港口`, `Show ${c.ports.length - portsShown} more ports`)}</button>`;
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
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // on a narrow screen the month headers shrink to "1" / "J"
  wall.innerHTML = '<span></span>' + Array.from({ length: 12 }, (_, i) => EN ? `<span class="ml">${MON[i][0]}<span class="mo">${MON[i].slice(1)}</span></span>` : `<span class="ml">${i + 1}<span class="mo">月</span></span>`).join("");
  for (let y = y0; y <= y1; y++) {
    const yl = document.createElement("span"); yl.className = "yl"; yl.textContent = y; wall.appendChild(yl);
    for (let mo = 0; mo < 12; mo++) {
      const m = y * 12 + mo - chart.first;
      const n = byMonth.get(m) || 0;
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.m = m;
      b.setAttribute("aria-pressed", "false");
      b.title = L(`${y} 年 ${mo + 1} 月 · ${num(n)} 次提交`, `${MON[mo]} ${y} · ${commits(n)}`);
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
      li.innerHTML = `<${tag} class="mark-item"${s.hit ? ` type="button" data-f="${key}" aria-pressed="false"` : ""}><canvas width="${72 * dpr}" height="${72 * dpr}" aria-hidden="true"></canvas><span><b>${esc(s.note)}</b><span class="s"><span lang="zh-CN">${esc(s.text)}</span> · ${esc(s.sub)}</span></span></${tag}>`;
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
    chips.innerHTML = `<button type="button" data-ri="" aria-pressed="true">${L("全部", "All")} <small>${num(c.c)}</small></button>` + topRepos.map(([ri, n]) => `<button type="button" data-ri="${ri}" aria-pressed="false">${repoName(ri)} <small>${num(n)}</small></button>`).join("");
    chips.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      filter = b.dataset.ri === "" ? null : { kind: "repo", value: +b.dataset.ri };
      renderLog(true); syncPressed();
      say(filter ? L(`${describe(filter)}，共 ${num(c.lines.filter(match).length)} 条`, `${describe(filter)}: ${commits(c.lines.filter(match).length)}`) : L("已显示全部提交", "Showing all commits"));
    });
  }
  function syncPressed() {
    for (const b of portsEl.querySelectorAll("button[data-ri]")) b.setAttribute("aria-pressed", String(!!filter && filter.kind === "repo" && filter.value === +b.dataset.ri));
    for (const b of wall.querySelectorAll("button")) b.setAttribute("aria-pressed", String(!!filter && filter.kind === "month" && filter.value === +b.dataset.m));
    const fk = filter ? (filter.kind === "repo" ? `repo:${filter.value}` : filter.kind === "event" ? `event:${filter.value}` : "") : "";
    for (const b of document.querySelectorAll(".marks button")) b.setAttribute("aria-pressed", String(!!fk && b.dataset.f === fk));
    for (const b of chips.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.ri === "" ? !filter : !!filter && filter.kind === "repo" && filter.value === +b.dataset.ri));
    fbar.hidden = !filter;
    $(".filter-text", fbar).textContent = describe(filter) + (filter ? L(`：${num(c.lines.filter(match).length)} 条`, `: ${commits(c.lines.filter(match).length)}`) : "");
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
        h.innerHTML = `<b>${y}</b><span>${commits(yearCount.get(y))}</span>`;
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
    more.textContent = L(`再看 ${num(Math.min(PAGE, rows.length - shown))} 条（共 ${num(rows.length)}）`, `Show ${num(Math.min(PAGE, rows.length - shown))} more (${num(rows.length)} in all)`);
  }
  more.addEventListener("click", () => renderLog(false));
  renderLog(true);

  // ------------------------------------------------------------ verify
  for (const pre of document.querySelectorAll(".verify .code")) pre.innerHTML = pre.innerHTML.replace("{commits}", new URL(boot.commits, location.href).href);
})();
