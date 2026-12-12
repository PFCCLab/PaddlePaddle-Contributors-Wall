// Build the site from .cache/data.json (scripts/fetch.mjs) and
// .cache/aliases.json (scripts/resolve.mjs) into dist/: one crew card per
// person who has landed a commit in the PaddlePaddle or PFCCLab organisations
// (dist/c/<id>/), the wall and roster (dist/index.html), the shared sea chart
// every card is drawn on (dist/data/chart.json), and assets/ copied as is.
//
//   node scripts/build.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist");
const ASSETS = join(ROOT, "assets");
const D = JSON.parse(readFileSync(join(ROOT, ".cache", "data.json"), "utf8"));
// a repository is known by its key: the bare name in PaddlePaddle ("Paddle"),
// "Org/Name" elsewhere ("PFCCLab/Starter"); commits already carry that key
for (const r of D.repos) { r.short = r.name; r.name = r.key || r.name; r.org = r.org || "PaddlePaddle"; }
const GH = "https://github.com/PaddlePaddle";
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// --------------------------------------------------------------------- seas
// Every repository is an island; related ones share a sea. The chart is the
// same on every card, so a card shows where its owner went on a map that
// everyone else's card shares.
const SEAS = {
  core:    { zh: "框架主岛", en: "Core",              role: ["框架舵手", "Framework Helmsman"] },
  vision:  { zh: "视觉海",   en: "Vision",            role: ["视觉瞭望手", "Vision Lookout"] },
  nlp:     { zh: "语言海",   en: "Language & LLM",    role: ["语言信号手", "Language Signalman"] },
  speech:  { zh: "声学湾",   en: "Speech",            role: ["声呐手", "Sonar Operator"] },
  deploy:  { zh: "部署港",   en: "Deployment",        role: ["引航员", "Harbor Pilot"] },
  science: { zh: "科学深海", en: "Science",           role: ["深海测绘员", "Deep-sea Surveyor"] },
  rec:     { zh: "推荐与图", en: "Recsys & Graph",    role: ["制图师", "Cartographer"] },
  tools:   { zh: "工具岛链", en: "Tools",             role: ["造船匠", "Shipwright"] },
  rl:      { zh: "强化学习", en: "RL & Robotics",     role: ["调帆手", "Sail Trimmer"] },
  docs:    { zh: "文档与社区", en: "Docs & Community", role: ["航志官", "Logkeeper"] },
  infra:   { zh: "测试与 CI", en: "Test & CI",        role: ["轮机手", "Engineer"] },
  pfcc:    { zh: "PFCC 群岛", en: "PFCC Lab",         role: ["水手长", "Boatswain"] },
};
const CAPTAIN = ["远洋船长", "Ocean Captain"];
const SEA_OF = {
  core: "Paddle CINN PaddleSOT hapi PaddleCustomDevice Paddle-iluvatar Paddle-Metax paddle_musa HALOps PaddleAPEX PaDiff GraphNet PassNet TST any paddle_upgrade_tool",
  vision: "PaddleOCR PaddleDetection PaddleClas PaddleSeg PaddleVideo PaddleGAN PaddleYOLO Paddle3D PaddleRS PaddleDepth VIMER PASSL PLSC FlyCV VisionTools PaddleSports EasyData",
  nlp: "PaddleNLP PaddleFormers ERNIE ERNIE-SDK PaddleMIX PaddleFleetX RocketQA Knover PALM",
  speech: "PaddleSpeech Parakeet",
  deploy: "Paddle-Lite FastDeploy Serving Paddle2ONNX X2Paddle Paddle.js Paddle-Lite-Demo Paddle-Inference-Demo Anakin Mobile LiteKit PaddleCloud PaddleFlow",
  science: "PaddleScience PaddleHelix Quantum PaddleSpatial PaddleCFD PaddleMaterials PaddleTS",
  rec: "PaddleRec PGL ElasticCTR PaddleFL PaddleDTX",
  tools: "VisualDL PaddleSlim InterpretDL TrustAI PaddleSleeve PaddleHub PaddleX PaConvert epep PaddleTransfer",
  rl: "PARL MetaGym XWorld PaddleRobotics PaddleCraft AutoDL",
  docs: "docs book community awesome-DeepLearning models Research Contrib Tech-Articles talks examples tape",
  infra: "PaddleTest benchmark paddle-ce-latest-kpis continuous_integration continuous_evaluation Paddle-bot Perf Athena PaddleSecurityTest",
};
const seaOf = new Map();
// every PFCCLab repository lies in its own archipelago
const seaFor = (name) => seaOf.get(name) || (name.startsWith("PFCCLab/") ? "pfcc" : "tools");
for (const [k, v] of Object.entries(SEA_OF)) for (const r of v.split(" ")) seaOf.set(r, k);

// ------------------------------------------------------------------- events
// Community events and framework-wide campaigns leave a tag in the commit
// subject ("【Hackathon 5th No.39】", "[PIR]", "[Docathon]"). Each becomes a
// stamp on the back of the card.
const ORD = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
// The first Paddle Hackathon (autumn 2021) had no number in its tags; any
// unnumbered entry from before February 2022 belongs to it. A file name like
// hackathon_cn.md is docs upkeep, not an entry.
const SEASON1_END = Date.UTC(2022, 1, 1) / 1000;
function hackathon(s, at) {
  if (!/[【\[]\s*(?:paddle(?:paddle)?\s*)?hackathon|hackathon\s*(?:\d|no\.|season|第)|黑客松/i.test(s)) return null;
  let m = s.match(/hackathon[\s_]*(?:season[\s_]*)?(\d{1,2})(?:st|nd|rd|th)?\b/i) || s.match(/第\s*([一二三四五六七八九十\d]+)\s*期/);
  let season = m ? (ORD[m[1]] || Number(m[1])) : 0;
  if (season > 20) season = 0;
  if (!season && at < SEASON1_END) season = 1;
  const no = s.match(/no\.?\s*([\d.\-]+)/i);
  return { season, no: no ? no[1].replace(/[.\-]+$/, "") : null };
}
const CAMPAIGNS = [
  ["docathon", /docathon/i, "Docathon", "文档黑客松"],
  ["qihang", /(?!)/, "Qihang Camp", "启航计划"],
  ["huhang", /(?!)/, "Huhang Camp", "护航计划"],
  ["happy", /快乐开源|happy\s*open\s*source/i, "Happy OSS", "快乐开源"],
  ["swe", /swe-paddle/i, "SWE-Paddle", "SWE-Paddle"],
  ["pir", /[\[【]\s*(pir|new\s*ir|newir|ir)\s*[\]】]/i, "PIR", "新 IR 专项"],
  ["cinn", /[\[【]\s*cinn\s*[\]】]/i, "CINN", "编译器专项"],
  ["phi", /[\[【]\s*(phi|pten)\s*[\]】]/i, "PHI", "算子库专项"],
  ["prim", /[\[【]\s*prim\s*[\]】]/i, "Prim", "组合算子专项"],
  ["sot", /[\[【]\s*sot\s*[\]】]/i, "SOT", "动转静 SOT"],
  ["dy2st", /[\[【]\s*dy2st(at)?\s*[\]】]/i, "Dy2St", "动转静专项"],
  ["zerodim", /[\[【]\s*zero-?dim\s*[\]】]/i, "Zero-Dim", "0 维 Tensor"],
  ["typing", /[\[【]\s*typing\s*[\]】]/i, "Typing", "类型标注"],
  ["codestyle", /[\[【]\s*(codestyle|typos|xdoctest|clang-tidy|ruff|docformat)\b/i, "CodeStyle", "代码风格"],
  ["kernel", /cuda\s*kernel\s*no/i, "CUDA Kernel", "CUDA 算子"],
  ["symbolic", /infer\s*symbolic\s*shape/i, "Symbolic Shape", "符号推导"],
  ["fluid", /fluid_ops|remove\s*fluid|去\s*fluid/i, "Fluid Exit", "退场 Fluid"],
  ["autoparallel", /[\[【]\s*auto\s*-?parallel\s*[\]】]/i, "Auto Parallel", "自动并行"],
  ["hardware", /[\[【]\s*(xpu|npu|mlu|customdevice|metax|iluvatar|intel_hpu|rocm|dcu|gcu|ipu)\s*[\]】]/i, "Hardware", "硬件适配"],
];
const CAMP_REPO = { "PFCCLab/Starter": "qihang", "PFCCLab/Camp": "huhang" };
function events(s, at, repo) {
  const out = [];
  if (CAMP_REPO[repo]) out.push([CAMP_REPO[repo], null]);
  const h = hackathon(s, at);
  if (h) out.push(["hackathon", h]);
  for (const [k, re] of CAMPAIGNS) if (re.test(s)) out.push([k, null]);
  return out;
}

// ------------------------------------------------------------------- people
const BOT = /(\[bot\]$|^dependabot|^github-actions|^renovate|^paddle-?bot|^paddlepaddle-?bot|^paddle-?ci|^paddleci|^copilot|^claude$|^devin-ai|^cursoragent|^codex|^pre-commit-ci|^mergify|^imgbot|^allcontributors|^web-flow|^actions-user|^gitter-badger|^greenkeeper|^snyk-bot|^deepsource)/i;
const JUNK_NAME = /^(root|admin|administrator|ubuntu|user|unknown|test|tester|your name|yourname|name|localhost|paddle|paddlepaddle|github|git|work|default|dev|developer|nobody|none|null)$/i;
const JUNK_MAIL = /(example\.com|localhost|\.local$|\.localdomain$|noreply@anthropic|\[bot\]|^bot@|@none$|@.*\.lan$)/i;
const norm = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "x";

// An email GitHub could not tie to an account (a work address never added to
// a profile) is tied by scripts/resolve.mjs to whoever opened the pull
// requests its commits came in with, and a noreply address of a renamed
// account to its login now; from here on either counts as linked. Split
// votes are kept in the file for inspection, never used.
const ALIAS_FILE = join(ROOT, ".cache", "aliases.json");
const ALIASES = existsSync(ALIAS_FILE) ? JSON.parse(readFileSync(ALIAS_FILE, "utf8")) : {};
for (const a of Object.values(ALIASES)) if (!a.conflict && !D.users[a.login]) D.users[a.login] = { name: a.name, avatar: a.avatar };
const loginOf = (login, email) => (ALIASES[email] && !ALIASES[email].conflict ? ALIASES[email].login : login);

// An author git could not tie to an account joins one when their name is
// that account's login, or a name the account itself commits under or shows
// on its profile, provided the name is distinctive (six letters or more) and
// points at that one account alone. Short, common names ("Zhang", "jc") never
// link by name: two people can share them. resolve.mjs links the rest on
// evidence.
// six letters, or three Chinese characters (a full name, not a surname)
const distinct = (k) => k.length >= 6 || (k.length >= 3 && /^[\u3400-\u9fff]+$/.test(k));
const loginKey = new Map(); // a login is unique on GitHub: an exact match wins outright
const aliasOf = new Map();
const alias = (k, login) => { if (!k) return; if (!aliasOf.has(k)) aliasOf.set(k, new Set()); aliasOf.get(k).add(login); };
for (const [, , , , authors] of D.commits) for (const [was, name, email] of authors) {
  const login = loginOf(was, email);
  if (!login || BOT.test(login)) continue;
  loginKey.set(norm(login), login);
  if (was && !loginKey.has(norm(was))) loginKey.set(norm(was), login); // a renamed account still answers to its old login
  const nm = (name || "").includes("@") ? name.split("@")[0] : name;
  if (distinct(norm(nm))) alias(norm(nm), login);
  const u = D.users[login];
  if (u && u.name && distinct(norm(u.name))) alias(norm(u.name), login);
}
function resolve([login, name, email]) {
  login = loginOf(login, email);
  if (login) return BOT.test(login) ? null : { key: login.toLowerCase(), login, linked: true };
  if (!name || BOT.test(name) || JUNK_NAME.test(name.trim()) || JUNK_MAIL.test(email || "")) return null;
  const n = name.includes("@") ? name.split("@")[0] : name.trim();
  const exact = norm(n).length >= 3 ? loginKey.get(norm(n)) : null;
  if (exact) return { key: exact.toLowerCase(), login: exact, linked: true };
  const al = aliasOf.get(norm(n));
  if (al && al.size === 1) { const l = [...al][0]; return { key: l.toLowerCase(), login: l, linked: true }; }
  // the rest stay unlinked: a distinctive name is one person across their
  // addresses; a short or common one stays apart per address
  return { key: distinct(norm(n)) ? "~" + norm(n) : `~${norm(n)}:${(email || "").toLowerCase()}`, login: n, linked: false };
}

// Paddle's public history opens on 2016-08-29; anything older is a third-party
// history imported along with vendored code (the "any" repository is one), not
// work done in PaddlePaddle
const EPOCH = Date.UTC(2016, 7, 29) / 1000;
const IMPORTED = new Set(["any"]);
const repoIndex = new Map(D.repos.map((r, i) => [r.name, i]));
const cutoff = new Map();
{
  const tot = new Map(), before = new Map(), first = new Map();
  for (const r of D.repos) r.createdAt = Date.parse(r.created) / 1000;
  const byName = new Map(D.repos.map((r) => [r.name, r]));
  for (const [repo, , at] of D.commits) {
    const r = byName.get(repo); if (!r || r.org === "PaddlePaddle") continue;
    tot.set(repo, (tot.get(repo) || 0) + 1);
    first.set(repo, Math.min(first.get(repo) ?? at, at));
    if (at < r.createdAt - 30 * 86400) before.set(repo, (before.get(repo) || 0) + 1);
  }
  for (const [repo, n] of tot) {
    const r = byName.get(repo), b = before.get(repo) || 0;
    if (b / n >= 0.5 && first.get(repo) < r.createdAt - 180 * 86400) {
      cutoff.set(repo, r.createdAt - 7 * 86400);
      console.log(`  ${repo}: ${b} of ${n} commits came with an imported history; counting from ${r.created.slice(0, 10)}`);
    }
  }
}
const people = new Map();
const MONTH = (t) => { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
let skipped = 0;
for (const [repo, oid, at, subject, authors] of D.commits) {
  const ri = repoIndex.get(repo);
  if (ri === undefined || IMPORTED.has(repo) || at < EPOCH || at < (cutoff.get(repo) || 0)) continue;
  const seen = new Set();
  authors.forEach((a, pos) => {
    const r = resolve(a);
    if (!r) { if (pos === 0) skipped++; return; }
    if (seen.has(r.key)) return;
    seen.add(r.key);
    let p = people.get(r.key);
    if (!p) { p = { key: r.key, login: r.login, linked: r.linked, names: new Map(), commits: [] }; people.set(r.key, p); }
    // no addresses on the site: a git name that is an email keeps its local part
    const nm = (a[1] || "").includes("@") ? a[1].split("@")[0] : a[1];
    p.names.set(nm, (p.names.get(nm) || 0) + 1);
    p.commits.push({ ri, oid, at, subject });
  });
}
console.log(`${people.size} people (${skipped} commits by bots or placeholder identities left out)`);

// the ecosystem's first month: Paddle went public in August 2016; a handful
// of imported histories are older, and they fold into that first month
const FIRST = 2016 * 12 + 7;
const counted = (c) => !IMPORTED.has(c[0]) && c[2] >= EPOCH && c[2] >= (cutoff.get(c[0]) || 0) && repoIndex.has(c[0]);
const LAST = D.commits.reduce((m, c) => (counted(c) ? Math.max(m, MONTH(c[2])) : m), 0);
const MONTHS = LAST - FIRST + 1;

// ------------------------------------------------------------------- titles
function roleOf(seaCount, total) {
  const sorted = Object.entries(seaCount).sort((a, b) => b[1] - a[1]);
  const broad = sorted.filter(([, v]) => v / total >= 0.08).length;
  const captain = total >= 50 && sorted[0][1] / total < 0.5 && broad >= 4;
  const tier = total >= 1000 ? ["首席", "Chief "] : total >= 200 ? ["资深", "Senior "] : ["", ""];
  const [zh, en] = captain ? CAPTAIN : SEAS[sorted[0][0]].role;
  return { key: captain ? "captain" : sorted[0][0], zh: tier[0] + zh, en: tier[1] + en };
}

// -------------------------------------------------------------------- cards
const list = [...people.values()].map((p) => {
  p.commits.sort((a, b) => a.at - b.at);
  p.first = p.commits[0].at;
  return p;
}).sort((a, b) => a.first - b.first || a.key.localeCompare(b.key));

// emails quoted in commit subjects are masked the same way
const EMAIL = /([A-Za-z0-9._%+-]+)@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const parsePR0 = (s) => { const m = s.match(/\s*\(#(\d+)\)\s*$/) || s.match(/\s*#(\d+)\s*$/); return m ? [s.slice(0, m.index).trim(), Number(m[1])] : [s.trim(), null]; };
const parsePR = (s) => { const [t, pr] = parsePR0(s); return [t.replace(EMAIL, "$1@…"), pr]; };
// each card's commits.txt, kept by card (ids can still change below)
const manifests = new Map();
// an island's size counts each commit once, co-authored or not
const repoTotals = new Map();
for (const c of D.commits) if (counted(c)) { const ri = repoIndex.get(c[0]); repoTotals.set(ri, (repoTotals.get(ri) || 0) + 1); }
const cards = list.map((p, i) => {
  const ports = new Map();
  const seaCount = {};
  const months = new Map();
  const ev = new Map();
  for (const c of p.commits) {
    let pt = ports.get(c.ri);
    if (!pt) { pt = [c.ri, 0, c.at, c.at]; ports.set(c.ri, pt); }
    pt[1]++; pt[3] = c.at;
    const sea = seaFor(D.repos[c.ri].name);
    seaCount[sea] = (seaCount[sea] || 0) + 1;
    const m = Math.max(0, MONTH(c.at) - FIRST);
    months.set(m, (months.get(m) || 0) + 1);
    for (const [k, h] of events(c.subject, c.at, D.repos[c.ri].name)) {
      const key = k === "hackathon" ? `hackathon:${h.season}` : k;
      let e = ev.get(key);
      if (!e) { e = { k, s: h ? h.season : 0, n: 0, t: c.at, no: [] }; ev.set(key, e); }
      e.n++;
      if (h && h.no && e.no.length < 12 && !e.no.includes(h.no)) e.no.push(h.no);
      c.ev = c.ev || [];
      c.ev.push(key);
    }
  }
  const manifest = p.commits.map((c) => `${D.repos[c.ri].name} ${c.oid}`).join("\n") + "\n";
  const id = p.linked ? p.login.toLowerCase() : slug(p.login);
  const u = p.linked ? D.users[p.login] || {} : {};
  const gitName = [...p.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const role = roleOf(seaCount, p.commits.length);
  const portList = [...ports.values()].sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  // hackathons first, by season (unnumbered last), then campaigns by size
  const evList = [...ev.values()].sort((a, b) => (a.k === "hackathon" ? 0 : 1) - (b.k === "hackathon" ? 0 : 1) || (a.k === "hackathon" ? (a.s || 99) - (b.s || 99) : b.n - a.n));
  const pic = u.avatar ? u.avatar.replace(/([?&])s=\d+/, "$1").replace(/[?&]$/, "") + (u.avatar.includes("?") ? "&" : "?") + "s=240"
    : p.linked ? `https://avatars.githubusercontent.com/${encodeURIComponent(p.login)}?s=240` : "";
  const card = {
    id,
    login: p.login,
    gh: p.linked ? 1 : 0,
    name: ((u.name || "").replace(EMAIL, "$1").trim() || gitName || p.login).trim(),
    no: i + 1,
    pic,
    role,
    c: p.commits.length,
    since: p.first,
    last: p.commits[p.commits.length - 1].at,
    ports: portList,
    route: [...ports.values()].sort((a, b) => a[2] - b[2]).map((pt) => pt[0]),
    seas: seaCount,
    months: [...months.entries()].sort((a, b) => a[0] - b[0]),
    ev: evList,
    sum: sha256(manifest),
  };
  const f = p.commits[0];
  card.first = [f.ri, f.at, parsePR(f.subject)[0]];
  card.lines = p.commits.slice().reverse().map((c) => {
    const [t, pr] = parsePR(c.subject);
    return c.ev ? [c.ri, c.at, t, pr, c.oid.slice(0, 10), c.ev] : [c.ri, c.at, t, pr, c.oid.slice(0, 10)];
  });
  manifests.set(card, manifest);
  return card;
});
// ids are addresses (/c/<id>/): a GitHub account always keeps its login, and
// an unlinked name that slugs the same takes a suffix, in boarding order
const ids = new Map();
for (const c of [...cards].sort((a, b) => b.gh - a.gh || a.no - b.no)) {
  let id = c.id, k = 2;
  while (ids.has(id)) id = `${c.id}-${k++}`;
  c.id = id;
  ids.set(id, c);
}
// A number, once published, stays with its person. Each build reads the
// numbers the live site has given out (data/numbers.json; a site published
// before that file existed has them in data/roster.json), keeps every one, and
// gives new arrivals the numbers that follow, in boarding order. Without this,
// a late-merged old commit, or a repository deleted upstream, would shift
// everyone after it by one. A number whose person is gone is never used again.
const LIVE = (process.env.SITE_URL || "https://contributors.pfcc.blog").replace(/\/+$/, "");
async function publishedNumbers() {
  const get = async (path) => {
    const r = await fetch(`${LIVE}/${path}`, { signal: AbortSignal.timeout(30000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${path} answered ${r.status}`);
    return r.json();
  };
  const table = await get("data/numbers.json");
  if (table) return table;
  const before = await get("data/roster.json");
  return before ? { next: Math.max(...before.map((r) => r[4])) + 1, ids: Object.fromEntries(before.map((r) => [r[0], r[4]])) } : null;
}
let nextNumber = cards.length + 1;
if (process.env.NUMBERS !== "fresh") {
  let table = null;
  try { table = await publishedNumbers(); } catch (e) {
    // in CI a build that cannot see the published numbers must not go out
    if (process.env.CI) throw new Error(`could not read the numbers published at ${LIVE} (${e.message}); stopping, so that no one is renumbered`);
    console.warn(`  could not read the numbers published at ${LIVE} (${e.message}); numbering afresh for this local build`);
  }
  if (table) {
    let kept = 0; nextNumber = table.next;
    for (const c of cards) { if (Object.hasOwn(table.ids, c.id)) { c.no = table.ids[c.id]; kept++; } else c.no = nextNumber++; }
    cards.sort((a, b) => a.no - b.no);
    console.log(`  numbers: ${kept} kept as published at ${LIVE}; ${cards.length - kept} new, from No.${table.next}`);
  }
}
// people who asked not to have a card (exclude.txt: a GitHub login or a card
// id on each line). They leave after the numbering, so everyone else keeps
// their number and their address
const EXCLUDE_FILE = join(ROOT, "exclude.txt");
const EXCLUDE = new Set(existsSync(EXCLUDE_FILE) ? readFileSync(EXCLUDE_FILE, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim().toLowerCase()).filter(Boolean) : []);
{
  const out = cards.filter((c) => EXCLUDE.has(c.id.toLowerCase()) || (c.gh && EXCLUDE.has(c.login.toLowerCase())));
  for (const c of out) { cards.splice(cards.indexOf(c), 1); manifests.delete(c); }
  if (out.length) console.log(`  ${out.length} left out on request (exclude.txt)`);
}
// the roster's own order is by name, A to Z, so that no one is ranked. A name
// in Chinese files under the first letter of its pinyin; an accented letter
// under its plain one; whatever starts with neither goes under #
const AZ = new Intl.Collator(["zh-Hans-u-co-pinyin"], { sensitivity: "base", numeric: true });
const LATIN = new Intl.Collator("en", { sensitivity: "base" });
const PINYIN = [..."阿八嚓哒妸发旮哈讥咔垃痳拏噢妑七呥扨它穵夕丫帀"], PINYIN_AT = [..."ABCDEFGHJKLMNOPQRSTWXYZ"], ABC = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
function letterOf(name) {
  const ch = [...name.trim()][0] || "", a = ch.normalize("NFD")[0]?.toUpperCase() || "";
  if (a >= "A" && a <= "Z") return a;
  if (/\p{Script=Latin}/u.test(ch)) return ABC.find((l) => LATIN.compare(ch, l) === 0) || "#";
  if (/\p{Script=Han}/u.test(ch)) { let l = "#"; PINYIN.forEach((p, i) => { if (AZ.compare(ch, p) >= 0) l = PINYIN_AT[i]; }); return l; }
  return "#";
}
for (const c of cards) c.letter = letterOf(c.name);
[...cards].sort((a, b) => (a.letter === "#") - (b.letter === "#") || (a.letter < b.letter ? -1 : a.letter > b.letter ? 1 : 0) || AZ.compare(a.name, b.name) || a.no - b.no).forEach((c, i) => { c.az = i; });
console.log(`${cards.length} cards, ${cards.filter((c) => !c.gh).length} without a GitHub account`);

// -------------------------------------------------------------------- chart
// Islands are laid out once, for everyone: each sea has a bearing around the
// core, and its islands spiral out from the sea's centre, largest first.
// Sizes follow each repository's total commits (square-root, so Paddle does
// not drown the rest), then a few rounds of pushing apart.
const SEA_POS = {
  core: [0.47, 0.50], vision: [0.20, 0.30], tools: [0.50, 0.13], nlp: [0.80, 0.27],
  speech: [0.92, 0.55], deploy: [0.76, 0.80], infra: [0.56, 0.86], science: [0.32, 0.85],
  rl: [0.10, 0.80], rec: [0.08, 0.56], docs: [0.30, 0.56], pfcc: [0.09, 0.13],
};
const ASPECT = 1.36; // chart width / height on the card
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const isles = D.repos.map((r, i) => ({ i, name: r.name, sea: seaFor(r.name), total: repoTotals.get(i) || 0 }))
  .filter((r) => r.total > 0);
const maxT = Math.max(...isles.map((r) => r.total));
for (const r of isles) r.r = 0.012 + 0.085 * Math.sqrt(r.total / maxT);
const bySea = {};
for (const r of isles) (bySea[r.sea] = bySea[r.sea] || []).push(r);
for (const [sea, rs] of Object.entries(bySea)) {
  rs.sort((a, b) => b.total - a.total);
  const [cx, cy] = SEA_POS[sea];
  rs.forEach((r, k) => {
    const a = k * 2.39996 + (hash(sea) % 628) / 100;
    const d = k === 0 ? 0 : 0.03 + 0.034 * Math.sqrt(k);
    r.x = cx + Math.cos(a) * d / ASPECT * 1.15;
    r.y = cy + Math.sin(a) * d;
  });
}
for (let it = 0; it < 220; it++) {
  for (let a = 0; a < isles.length; a++) for (let b = a + 1; b < isles.length; b++) {
    const A = isles[a], B = isles[b];
    const dx = (B.x - A.x) * ASPECT, dy = B.y - A.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    const want = A.r + B.r + 0.022;
    if (d < want) {
      const push = (want - d) / 2, ux = dx / d, uy = dy / d;
      const wa = B.r / (A.r + B.r), wb = A.r / (A.r + B.r);
      A.x -= ux * push * wa * 2 / ASPECT; A.y -= uy * push * wa * 2;
      B.x += ux * push * wb * 2 / ASPECT; B.y += uy * push * wb * 2;
    }
  }
  for (const r of isles) {
    // a gentle pull home keeps each sea together
    const [cx, cy] = SEA_POS[r.sea];
    r.x += (cx - r.x) * 0.004; r.y += (cy - r.y) * 0.004;
    r.x = Math.min(1 - r.r / ASPECT - 0.01, Math.max(r.r / ASPECT + 0.01, r.x));
    r.y = Math.min(1 - r.r - 0.01, Math.max(r.r + 0.01, r.y));
  }
}
const chart = {
  aspect: ASPECT,
  first: FIRST, months: MONTHS,
  seas: Object.fromEntries(Object.entries(SEAS).map(([k, v]) => [k, { zh: v.zh, en: v.en, x: SEA_POS[k][0], y: SEA_POS[k][1] }])),
  repos: D.repos.map((r, i) => {
    const s = isles.find((x) => x.i === i);
    return { name: r.name, sea: seaFor(r.name), stars: r.stars, total: repoTotals.get(i) || 0, x: s ? +s.x.toFixed(4) : null, y: s ? +s.y.toFixed(4) : null, r: s ? +s.r.toFixed(4) : 0 };
  }),
  campaigns: Object.fromEntries(CAMPAIGNS.map(([k, , en, zh]) => [k, { en, zh }]).concat([["hackathon", { en: "Hackathon", zh: "黑客松" }]])),
};

const totals = {
  people: cards.length,
  commits: D.commits.filter(counted).length,
  repos: isles.length,
  since: 2016,
  fetched: D.fetchedAt.slice(0, 10),
  hackers: cards.filter((c) => c.ev.some((e) => e.k === "hackathon")).length,
};

// -------------------------------------------------------------------- pages
// Two languages, two sets of static pages: Chinese at the root, English under
// /en/. Templates ask L(zh, en) for their words while LANG says which set is
// being written. A card's data (c/<id>/card.json) and the chart
// (data/chart.json) are files both sets fetch, so English costs one thin page
// per card rather than a second copy of the data.
let LANG = "zh";
const L = (zh, en) => (LANG === "en" ? en : zh);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const pad = (n) => String(n).padStart(5, "0");
const ym = (t) => new Date(t * 1000).toISOString().slice(0, 7).replace("-", ".");
const enYM = (t) => new Date(t * 1000).toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });
const when = (t) => L(ym(t), enYM(t));
const num = (n) => n.toLocaleString("en");
const plural = (n, one, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
const andList = (xs) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];
const CN_NUMBERS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三"];
const V = createHash("sha1").update(readdirSync(ASSETS, { recursive: true }).sort().filter((f) => statSync(join(ASSETS, f)).isFile()).map((f) => readFileSync(join(ASSETS, f))).join("")).digest("hex").slice(0, 10);
const THEME = `<script>(()=>{let m=null;try{m=localStorage.getItem("pp-theme")}catch{}const q=matchMedia("(prefers-color-scheme: dark)");const a=()=>{document.documentElement.dataset.theme=m||(q.matches?"dark":"light")};q.addEventListener("change",()=>{if(!m)a()});a()})();</script>`;
const MARK = `<span class="mark" aria-hidden="true"></span>`;
const ICON_THEME = `<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
// the repository that built this copy (set in GitHub Actions), so a fork's
// site links to the fork's code
const REPO = `https://github.com/${process.env.GITHUB_REPOSITORY || "PFCCLab/PaddlePaddle-Contributors-Wall"}`;
// where the site is served, for the links that leave it: link previews need
// whole addresses (the workflow passes a Pages fork's own)
const SITE_URL = (process.env.SITE_URL || "https://contributors.pfcc.blog").replace(/\/+$/, "");
const ICON_GH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2 0-.3-.5-1.5.2-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3"/></svg>`;
// indentation is for reading the templates, not for shipping: leading
// whitespace goes, except inside <pre>
const tidy = (html) => html.split(/(<pre[\s\S]*?<\/pre>)/).map((part, i) => (i % 2 ? part : part.replace(/\n[ \t]+/g, "\n"))).join("");

// `path` is the page's place in either language: "" for the front page,
// "c/<id>/" for a card. Every page shares the one preview image per language;
// a person's own picture is the poster they share from their card.
function head({ title, desc, root, path }) {
  const zh = `${SITE_URL}/${path}`, enUrl = `${SITE_URL}/en/${path}`;
  const url = L(zh, enUrl);
  const image = `${SITE_URL}/assets/og-${L("zh", "en")}.jpg?v=${V}`;
  const imageAlt = L("三张飞桨桨手证叠放：正面是共享海图，背面是海水江崖与朱印。众人划桨，开大船。",
    "Three PaddlePaddle crew cards: fronts with the shared sea chart, a back with waves and red seals. Many hands, one boat.");
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="zh-CN" href="${zh}">
<link rel="alternate" hreflang="en" href="${enUrl}">
<link rel="alternate" hreflang="x-default" href="${zh}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${L("飞桨贡献者", "PaddlePaddle Contributors")}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:locale" content="${L("zh_CN", "en_US")}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
<link rel="icon" href="${root}assets/favicon.png">
${THEME}
<link rel="stylesheet" href="${root}assets/site.css?v=${V}">`;
}
// A site of its own: the brand leads home, the links are the front page's
// three parts; out of the site go only the other language and the source.
function nav(root, here, alt) {
  return `<nav class="nav" aria-label="${L("主导航", "Main")}">
  <div class="wrap nav-inner">
    <a class="brand" href="${root}"${here === "dir" ? ' aria-current="page"' : ""}>${MARK}<span class="brand-zh">${L("飞桨", "PaddlePaddle")}</span> <span class="brand-en">${L("贡献者墙", "Contributors")}</span></a>
    <div class="nav-links">
      <a href="${root}#crew">${L("全员墙", "The crew")}</a>
      <a href="${root}#chart">${L("海图", "The chart")}</a>
      <a href="${root}#roster">${L("名册", "Roster")}</a>
    </div>
    <div class="nav-tools">
      <a class="text-btn lang-switch" href="${alt}" hreflang="${L("en", "zh-CN")}" lang="${L("en", "zh-CN")}">${L("English", "中文")}</a>
      <a class="icon-btn" href="${REPO}" aria-label="${L("本站源码：GitHub 仓库", "Source code on GitHub")}" title="${L("GitHub 仓库", "GitHub repository")}">${ICON_GH}</a>
      <button class="icon-btn theme" type="button" aria-label="${L("切换深浅色", "Switch light or dark")}">${ICON_THEME}</button>
    </div>
  </div>
</nav>`;
}
// where to ask for a card to be taken down or put right: an issue, with the words filled in
const REMOVAL = () => `${REPO}/issues/new?title=${encodeURIComponent(L("桨手证：移除或更正我的卡片", "Crew card: remove or correct my card"))}&body=${encodeURIComponent(L("卡片地址或 GitHub 账号：\n\n我希望：移除 / 更正（请说明哪里不对；附一条你的提交链接即可，请不要贴邮箱）", "Card address or GitHub login:\n\nI would like it: removed / corrected (say what is wrong; a link to one of your commits is enough, and please do not post an email address)"))}`;
function foot() {
  return `<footer class="foot">
  <div class="wrap foot-inner">
    ${L(`<p>数据来自 <a href="${GH}">PaddlePaddle</a> 与 <a href="https://github.com/PFCCLab">PFCCLab</a> 两个组织下 ${totals.repos} 个公开仓库的提交历史：${num(totals.commits)} 次提交（不含合并提交），截至 ${totals.fetched}。同一提交出现在多个仓库时只计一次；随仓库一同导入的上游历史（如 PFCCLab/Open3D）只计入建仓之后的提交。提交作者按 GitHub 账号归并，公司邮箱等未关联的身份用 PR 记录找回。</p>
    <p>素材来源：纹样取自传统海水江崖、回纹与青花，属公有领域；文字使用读者本机的系统字体，本站不分发任何字体文件；二维码由 <a href="https://github.com/kazuhikoarase/qrcode-generator">qrcode-generator</a>（MIT 许可）生成；头像由 GitHub 提供，版权归各自所有者。</p>`,
    `<p>Drawn from the commit history of ${totals.repos} public repositories in the <a href="${GH}">PaddlePaddle</a> and <a href="https://github.com/PFCCLab">PFCCLab</a> organisations: ${num(totals.commits)} commits (merges left out), as of ${totals.fetched}. A commit found in more than one repository counts once; an upstream history imported with a repository (PFCCLab/Open3D, for one) counts only from the day the repository was created. Authors are grouped by GitHub account, and identities GitHub could not link, such as company addresses, are tied back through pull requests.</p>
    <p>Sources: the patterns are traditional (海水江崖 waves, key-fret, blue-and-white porcelain) and in the public domain; text is set in the reader's own system fonts, and the site ships no font files; QR codes are made with <a href="https://github.com/kazuhikoarase/qrcode-generator">qrcode-generator</a> (MIT); avatars come from GitHub and belong to their owners.</p>`)}
  </div>
</footer>`;
}
const STAGE = () => {
  const edges = [-0.75, -0.25, 0.25, 0.75].map((z) => `<span class="cc-edge" style="--z:${z}"></span>`).join("");
  const face = (side) => `<span class="cc-face cc-${side}"><canvas class="l-base" aria-hidden="true"></canvas><canvas class="l-chart" aria-hidden="true"></canvas><canvas class="l-ink" aria-hidden="true"></canvas><span class="cc-glare"></span></span>`;
  return `<div class="cc-stage" hidden>
        <button class="cc-card" type="button" aria-label="${L("翻到卡片另一面", "Turn the card over")}" title="${L("翻面", "Turn over")}">
          <span class="cc-ground" aria-hidden="true"></span>
          <span class="cc-flip">${edges}${face("front")}${face("back")}</span>
          <span class="cc-sheen" aria-hidden="true"></span>
        </button>
        <p class="cc-hint" aria-hidden="true">${L("点击卡片翻面", "Click the card to turn it over")}</p>
      </div>`;
};

// the crew in boarding order: the one before, the roster, the one after
function pager(c) {
  const at = cards.indexOf(c), prev = cards[at - 1], next = cards[at + 1];
  // the visible words are the link's whole name, so voice control can say them
  const link = (o, rel, words) => `<a class="pg pg-${rel}" rel="${rel}" href="../${esc(o.id)}/"><span class="pg-arrow" aria-hidden="true">${rel === "prev" ? "←" : "→"}</span><span class="pg-who"><i>${words} · No.${pad(o.no)}</i> <b>${esc(o.name)}</b></span></a>`;
  return `<nav class="pager" aria-label="${L("按登船顺序翻看", "Walk the crew in boarding order")}">
        ${prev ? link(prev, "prev", L("上一位", "Previous")) : '<span class="pg"></span>'}
        <a class="pg-home" href="../../#roster">${L("返回名册", "Back to the roster")}</a>
        ${next ? link(next, "next", L("下一位", "Next")) : '<span class="pg"></span>'}
      </nav>`;
}

function cardPage(c) {
  const en = LANG === "en";
  const root = en ? "../../../" : "../../";
  const alt = en ? `../../../c/${c.id}/` : `../../en/c/${c.id}/`;
  const home = en ? "../../../c/" + c.id + "/" : ""; // where card.json and commits.txt live
  const portsN = c.ports.length;
  const top = c.ports.slice(0, 3).map((p) => D.repos[p[0]].name);
  const years = new Date(c.last * 1000).getUTCFullYear() - new Date(c.since * 1000).getUTCFullYear() + 1;
  const desc = L(`${c.role.zh}。${ym(c.since)} 登船，在 ${portsN} 个飞桨仓库留下 ${num(c.c)} 次提交。`,
    `${c.role.en}. Aboard since ${enYM(c.since)}, with ${plural(c.c, "commit")} across ${plural(portsN, "PaddlePaddle repository", "PaddlePaddle repositories")}.`);
  const share = L(`飞桨 PaddlePaddle 第 ${pad(c.no)} 号桨手 ${c.name}：${c.role.zh}。众人划桨开大船。`,
    `PaddlePaddle crew card No.${pad(c.no)}: ${c.name}, ${c.role.en}. Many hands, one boat.`);
  const sub = (zh, enw) => (en ? enw : `${zh} <i lang="en">${enw}</i>`);
  const boot = { card: home + "card.json", commits: home + "commits.txt", chart: root + "data/chart.json" };
  return tidy(`<!doctype html>
<html lang="${L("zh-CN", "en")}">
<head>
${head({ title: L(`${c.name} · 飞桨桨手 No.${pad(c.no)}`, `${c.name} · PaddlePaddle crew No.${pad(c.no)}`), desc, root, path: `c/${c.id}/` })}
</head>
<body class="page-card">
<a class="skip" href="#main">${L("跳到正文", "Skip to content")}</a>
${nav(root, "card", alt)}
<main id="main">
  <section class="stage-wrap">
    <div class="water" aria-hidden="true"></div>
    <div class="wrap cc">
      ${STAGE()}
      <div class="cc-acts">
        <button class="btn btn-primary cc-share" type="button" hidden aria-haspopup="dialog" data-text="${esc(share)}">${L("分享卡片", "Share card")}</button>
        <button class="btn btn-ghost cc-copy" type="button" hidden data-done="${L("已复制", "Copied")}">${L("复制链接", "Copy link")}</button>
      </div>
      ${pager(c)}
    </div>
  </section>

  <dialog class="share" aria-labelledby="share-title">
    <div class="share-inner">
      <div class="share-head">
        <h2 id="share-title">${L("分享这张桨手证", "Share this crew card")}</h2>
        <button class="icon-btn share-close" type="button" aria-label="${L("关闭", "Close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
      </div>
      <div class="share-poster"><img alt="" width="1080" height="1782"><span class="share-busy" aria-live="polite">${L("正在生成分享海报…", "Making the poster…")}</span></div>
      <p class="share-hint">${L("在微信里长按图片，即可保存或发送给朋友。", "Long-press the image to save or send it. This works in WeChat too.")}</p>
      <div class="share-acts">
        <button class="btn btn-primary share-send" type="button" hidden>${L("发送给…", "Send to…")}</button>
        <button class="btn btn-ghost share-save" type="button">${L("保存图片", "Save image")}</button>
        <button class="btn btn-ghost share-copy" type="button" data-done="${L("已复制", "Copied")}">${L("复制链接和文案", "Copy link and text")}</button>
      </div>
    </div>
  </dialog>

  <section class="section">
    <div class="wrap narrow who">
      <div class="who-head">
        <span class="eyebrow">${L("桨手", "Rower")} No.${pad(c.no)}</span>
        <h1>${c.gh ? `<a href="https://github.com/${esc(c.login)}">${esc(c.name)}</a>` : esc(c.name)}</h1>
        <p class="lede">${en
    ? `<b>${esc(c.role.en)}</b><br>Aboard since ${enYM(c.since)}: ${plural(c.c, "stroke")} at ${plural(portsN, "port")} over ${plural(years, "year")}${top.length ? `, most often at ${andList(top.map((t) => `<code>${esc(t)}</code>`))}` : ""}.`
    : `<b>${esc(c.role.zh)}</b> <span class="en" lang="en">${esc(c.role.en)}</span><br>${ym(c.since)} 登船，${years} 年里在 ${portsN} 个港口留下 ${num(c.c)} 次划桨${top.length ? `，最常停靠 ${top.map((t) => `<code>${esc(t)}</code>`).join("、")}` : ""}。`}</p>
      </div>
      <dl class="stats">
        <div><dt>${sub("提交", "Commits")}</dt><dd>${num(c.c)}</dd></div>
        <div><dt>${sub("港口", "Ports")}</dt><dd>${portsN}</dd></div>
        <div><dt>${sub("登船", "Since")}</dt><dd>${when(c.since)}</dd></div>
        <div><dt>${sub("最近", "Latest")}</dt><dd>${when(c.last)}</dd></div>
      </dl>
      <div class="block">
        <div class="block-head"><h2>${sub("停靠港", "Ports of call")}</h2><span class="note">${L("每个仓库一座岛。点选一行，只看在那里的提交。", "One island per repository. Pick a row to see only the commits there.")}</span></div>
        <ol class="ports"></ol>
      </div>
      <div class="block">
        <div class="block-head"><h2>${sub("航迹墙", "Wake wall")}</h2><span class="note">${L("一格一个月，颜色越深划得越多。点选一格，看那个月。", "One cell a month; the deeper the blue, the more strokes. Pick a cell to see that month.")}</span></div>
        <div class="wall" aria-label="${L("按月份的提交", "Commits by month")}"></div>
      </div>
      <div class="block">
        <div class="block-head"><h2>${sub("印记", "Marks")}</h2><span class="note">${L("名章、登船年的干支、黑客松与技术专项（从提交标题里认出），以及提交、航龄和港口的里程碑。卡背印得下前六枚。", "Seals for the name, the year aboard (in the Chinese sexagenary cycle), hackathons and campaigns (read from commit titles), and milestones in commits, years and ports. The back of the card has room for six.")}</span></div>
        <ul class="marks"></ul>
      </div>
    </div>
  </section>

  <section class="section section-tint" id="log">
    <div class="wrap narrow">
      <div class="section-head">
        <span class="eyebrow">${L("航海日志 Log", "Logbook")}</span>
        <h2 class="section-title">${L(`${esc(c.name)} 的每一次划桨`, `Every stroke by ${esc(c.name)}`)}</h2>
      </div>
      <div class="filter" hidden><span class="filter-text"></span><button type="button" class="filter-clear">${L("显示全部", "Show all")}</button></div>
      <div class="chips" role="group" aria-label="${L("按仓库筛选", "Filter by repository")}" hidden></div>
      <ol class="log"></ol>
      <button class="btn btn-ghost more" type="button" hidden></button>
      <noscript><ul>${c.lines.slice(0, 80).map((l) => `<li><code>${esc(D.repos[l[0]].name)}</code> ${esc(l[2])}</li>`).join("")}</ul></noscript>
    </div>
  </section>

  <section class="section" id="verify">
    <div class="wrap narrow verify">
      <div class="section-head">
        <span class="eyebrow">${L("验真 Verify", "Verify")}</span>
        <h2 class="section-title">${L("这张卡上的每一笔，都能对回提交记录。", "Every mark on this card can be traced back to a commit.")}</h2>
      </div>
      <div class="verify-grid">
        <div>
          <h3>${sub("封印", "Seal")}</h3>
          <p>${L(`卡背“封印”二字后面那串十六进制，是 <a href="${home}commits.txt"><code>commits.txt</code></a> 的 SHA-256。这份文件每行一条提交：<code>仓库 提交哈希</code>，按时间排序。下载后自己算一遍，再逐行到 GitHub 上核对。`,
    `The hex string after “Seal” on the back is the SHA-256 of <a href="${home}commits.txt"><code>commits.txt</code></a>: one commit per line (<code>repository commit-hash</code>), oldest first. Download it, hash it yourself, then check each line on GitHub.`)}</p>
          <pre class="code" tabindex="0" aria-label="${L("校验封印的命令", "Commands to check the seal")}"><span class="c"># macOS / Linux</span>
curl -sO {commits}
shasum -a 256 commits.txt
<span class="c"># ${c.sum}</span></pre>
        </div>
        <div>
          <h3>${sub("二维码与底纹", "QR · Guilloche")}</h3>
          <p>${L("卡背的二维码指向这一页，链接里带着封印的前 12 位；扫开后和页面上的封印对一对，就知道拿到的卡是不是这一版。", "The QR code on the back leads to this page with the first 12 characters of the seal in the link: compare them with the seal here to know the card in hand is this version.")}</p>
          <p>${L("卡背的防伪底纹（右侧的花环和顶部的细波纹）由封印的前 32 位生成：每个人的花纹都不一样，多一条或少一条提交，花纹就会变。", "The guilloche on the back (the rosette on the right and the fine waves along the top) is grown from the first 32 characters of the seal: no two cards share it, and one commit more or fewer changes it.")}</p>
          <p class="seal-full"><span>${L("封印", "Seal")}</span><code>${c.sum}</code></p>
        </div>
      </div>
    </div>
  </section>
</main>
${foot()}
<script type="application/json" id="cc-boot">${json(boot)}</script>
<script src="${root}assets/vendor/qrcode.js?v=${V}"></script>
<script src="${root}assets/card.js?v=${V}"></script>
<script src="${root}assets/page.js?v=${V}"></script>
</body>
</html>
`);
}

// the card held up front on the home page
const FEATURED = "SigureMo";
function directoryPage() {
  const en = LANG === "en";
  const root = en ? "../" : "";
  // the hand in the hero: the first to board; turned over, a crew member drawn
  // afresh by each build (no one is there for the size of their count); and in
  // front a featured one (FEATURED; the newest arrival if that login is gone)
  const featured = cards.find((c) => c.gh && c.login.toLowerCase() === FEATURED.toLowerCase())
    || [...cards].reverse().find((c) => c.gh && c.c >= 3) || cards[cards.length - 1];
  const pool = cards.filter((c) => c.gh && c.no !== 1 && c !== featured && c.c >= 30 && !/bot|coder$|-ai$/i.test(c.login));
  const drawn = pool[hash(totals.fetched + "#hand") % pool.length] || cards[cards.length - 1];
  const pick = [cards[0], drawn, featured].filter(Boolean);
  const hand = pick.map((c) => ({ ...c, lines: [] }));
  const seas = Object.keys(SEAS).length;
  const sub = (zh, enw) => (en ? enw : `${zh} <i lang="en">${enw}</i>`);
  return tidy(`<!doctype html>
<html lang="${L("zh-CN", "en")}">
<head>
${head({ title: L("贡献者 · 飞桨 PaddlePaddle", "Contributors · PaddlePaddle"), desc: L(`众人划桨开大船。在飞桨 ${totals.repos} 个开源仓库里留下过提交的 ${num(totals.people)} 位桨手，每人一张船员证。`, `Many hands, one boat. All ${num(totals.people)} people who have landed a commit in PaddlePaddle's ${totals.repos} open-source repositories, each with a crew card.`), root, path: "" })}
</head>
<body class="page-dir">
<a class="skip" href="#main">${L("跳到正文", "Skip to content")}</a>
${nav(en ? "./" : "", "dir", en ? "../" : "en/")}
<main id="main">
  <header class="hero">
    <div class="water" aria-hidden="true"></div>
    <div class="wrap hero-inner">
      <div class="hero-copy">
        <span class="eyebrow">${L("飞桨 PaddlePaddle · 全生态贡献者", "PaddlePaddle · Every contributor")}</span>
        <h1 class="hero-title">${L("众人划桨，<br><span>开大船。</span>", "Many hands,<br><span>one boat.</span>")}</h1>
        <p class="hero-en"${en ? ' lang="zh-CN"' : ' lang="en"'}>${L("Many hands, one boat.", "众人划桨开大船")}</p>
        <p class="hero-lede">${L(`从 2016 年开源至今，在飞桨 ${totals.repos} 个仓库里留下过提交的每一个人，按登船先后编号，每人一张船员证：正面是全生态共享的一张海图，点亮你停靠过的岛屿和你的航线；背面是一幅海水江崖，每月一道立水，高低就是那个月的提交；再钤一排朱印：名章、登船那年的干支、黑客松与技术专项。还有你的第一条提交，和由全部提交算出的封印。`,
    `Everyone who has landed a commit in PaddlePaddle's ${totals.repos} repositories since it went open source in 2016, numbered in the order they came aboard, each with a crew card. On the front, the one chart of the whole ecosystem that every card shares, lit where you have docked and traced with your route. On the back, a sea of 海水江崖 waves, one slanted stripe a month as tall as that month's commits, and a row of carved seals: your name, the year you came aboard, hackathons and campaigns. And your first commit, and a seal computed from all of them.`)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" id="draw" href="c/${esc(drawn.id)}/">${L("随机看一位桨手", "Meet a rower at random")} <span aria-hidden="true">→</span></a>
          <a class="btn btn-ghost" href="#roster">${L("找我的卡", "Find my card")}</a>
          <a class="btn btn-ghost" href="https://github.com/PaddlePaddle/community">${L("成为贡献者", "Become a contributor")}</a>
        </div>
      </div>
      <div class="hand" aria-label="${L("三张卡片", "Three crew cards")}"></div>
    </div>
    <div class="wrap">
      <dl class="stats hero-stats">
        <div><dt>${sub("桨手", "Crew")}</dt><dd>${num(totals.people)}</dd></div>
        <div><dt>${sub("提交", "Commits")}</dt><dd>${num(totals.commits)}</dd></div>
        <div><dt>${sub("仓库", "Islands")}</dt><dd>${totals.repos}</dd></div>
        <div><dt>${sub("黑客松选手", "Hackers")}</dt><dd>${num(totals.hackers)}</dd></div>
      </dl>
    </div>
  </header>

  <section class="section wall-section" id="crew">
    <div class="wrap">
      <div class="section-head">
        <span class="eyebrow">${L("全员墙 The crew", "The crew")}</span>
        <h2 class="section-title">${L(`${num(totals.people)} 个点，拼成两个划桨的人。`, `${num(totals.people)} dots make two rowers.`)}</h2>
        <p class="section-lede">${L("每个点是一位桨手，按登船先后从左到右排开；点越大、蓝得越深，提交越多。悬停看是谁，点一下打开 TA 的卡；在图下选一片海域，只点亮那里的人。", "Each dot is one rower, in boarding order from left to right; the bigger and bluer, the more commits. Hover to see who, click to open their card, and pick a sea below to light up only its crew.")}</p>
      </div>
      <div class="crew">
        <canvas class="crew-canvas" aria-label="${L("全体贡献者组成的飞桨标识", "The PaddlePaddle mark, made of every contributor")}"></canvas>
        <div class="crew-tip" hidden></div>
      </div>
      <ul class="legend"></ul>
    </div>
  </section>

  <section class="section section-tint" id="chart">
    <div class="wrap">
      <div class="section-head">
        <span class="eyebrow">${L("生态海图 The chart", "The chart")}</span>
        <h2 class="section-title">${L(`${totals.repos} 座岛，${CN_NUMBERS[seas]}片海。`, `${totals.repos} islands, ${NUMBER_WORDS[seas]} seas.`)}</h2>
        <p class="section-lede">${L("每张卡正面画的都是这一张图。岛的大小是仓库的提交总量；点一座岛，下面的名册只留下在那里停靠过的人。", "This is the chart on the front of every card. An island's size is its repository's commits; click one and the roster below keeps only the rowers who docked there.")}</p>
      </div>
      <div class="sea">
        <canvas class="sea-canvas" aria-label="${L("飞桨生态海图", "Chart of the PaddlePaddle ecosystem")}"></canvas>
        <div class="crew-tip sea-tip" hidden></div>
      </div>
    </div>
  </section>

  <section class="section" id="roster">
    <div class="wrap">
      <div class="section-head">
        <span class="eyebrow">${L("名册 Roster", "Roster")}</span>
        <h2 class="section-title">${L("每一位桨手，按名字的字母顺序。", "Every rower, in alphabetical order.")}</h2>
      </div>
      <div class="roster-bar">
        <label class="search"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><input type="search" placeholder="${L("名字、账号、编号、仓库或称号…", "Name, handle, number, repository or title…")}" aria-label="${L("查找桨手：名字、GitHub 账号、编号、仓库或称号", "Find a rower: name, GitHub handle, number, repository or title")}" autocomplete="off" spellcheck="false" aria-keyshortcuts="Control+K Meta+K"><kbd aria-hidden="true">Ctrl K</kbd></label>
        <div class="tabs" role="group" aria-label="${L("排序方式", "Sort by")}">
          <button type="button" data-sort="az" aria-pressed="true">${L("字母 A–Z", "A–Z")}</button>
          <button type="button" data-sort="no" aria-pressed="false">${L("登船先后", "Boarding order")}</button>
        </div>
      </div>
      <div class="filter" hidden><span class="filter-text"></span><button type="button" class="filter-clear">${L("清除", "Clear")}</button></div>
      <nav class="letters" aria-label="${L("按名字的首字母查看", "Browse by first letter")}" hidden></nav>
      <div class="roster">
        <div class="roster-head" aria-hidden="true"><span>No.</span><span>${L("桨手", "Rower")}</span><span>${L("称号", "Title")}</span><span>${L("常停靠", "Main ports")}</span></div>
        <div class="roster-groups"></div>
        <p class="roster-empty" hidden>${L("没有找到，也许 TA 还在来的路上。", "No one found. Perhaps they are still on their way.")}</p>
        <button class="btn btn-ghost more" type="button" hidden></button>
      </div>
      <p class="roster-note">${L(`名册按名字的字母顺序排列，中文名按拼音首字母归类，不分先后高低。不想出现在这里，或者卡片有误？<a href="${REMOVAL()}">提一个 issue</a>，下次构建时处理。`,
        `The roster runs by name, A to Z (Chinese names under the first letter of their pinyin), and ranks no one. Don't want a card here, or is yours wrong? <a href="${REMOVAL()}">Open an issue</a> and the next build will take care of it.`)}</p>
    </div>
  </section>
</main>
${foot()}
<script type="application/json" id="dir-data">${json({ hand, chart, totals, data: root + "data/" })}</script>
<script src="${root}assets/vendor/qrcode.js?v=${V}"></script>
<script src="${root}assets/card.js?v=${V}"></script>
<script src="${root}assets/directory.js?v=${V}"></script>
</body>
</html>
`);
}

// the site's root path when it is known at build time (a GitHub Pages project
// site lives under /<repo>/; the workflow passes it in), else worked out in
// the browser
const SITE_BASE = process.env.SITE_BASE ? process.env.SITE_BASE.replace(/\/?$/, "/") : "";
function notFoundPage() {
  // Pages serves this for a missing path at any depth, in either language
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>没有这张卡 · Page not found</title>
<meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.7 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:rgba(0,0,0,.85);background:#f7f8fc}main{max-width:32em;padding:32px;text-align:center}h1,h2{font-size:26px;margin:0 0 8px}hr{border:0;border-top:1px solid #dfe2ee;margin:28px auto;width:60%}a{color:#2932e1;text-underline-offset:3px}a:focus-visible{outline:2px solid #2932e1;outline-offset:2px}</style>
</head>
<body>
<main>
<h1>这里没有这张卡</h1>
<p>也许地址拼错了，也许 TA 还在来的路上。</p>
<p><a id="home" href="/">回到贡献者首页</a></p>
<hr>
<div lang="en">
<h2>There is no card here</h2>
<p>The address may be mistyped, or they may still be on their way.</p>
<p><a id="home-en" href="/en/">Back to the contributors</a></p>
</div>
</main>
<script>(()=>{const base=${JSON.stringify(SITE_BASE)};const p=location.pathname;const i=p.search(/\\/(en\\/)?c\\//);const root=base||(i>=0?p.slice(0,i+1):"/");document.getElementById("home").href=root;document.getElementById("home-en").href=root+"en/";})();</script>
</body>
</html>
`;
}

// -------------------------------------------------------------------- write
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "data"), { recursive: true });
cpSync(ASSETS, join(OUT, "assets"), { recursive: true });
// served as is: no Jekyll on GitHub Pages
writeFileSync(join(OUT, ".nojekyll"), "");
// the data, once: both languages read it
for (const c of cards) {
  const dir = join(OUT, "c", c.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "card.json"), JSON.stringify(c));
  writeFileSync(join(dir, "commits.txt"), manifests.get(c));
}
const roster = cards.map((c) => [c.id, c.login, c.gh, c.name, c.no, c.pic, c.role.zh, c.role.en, c.role.key, c.c, c.since, c.last, c.ports.slice(0, 3).map((p) => p[0]), c.ports.map((p) => p[0]), c.letter, c.az]);
writeFileSync(join(OUT, "data", "roster.json"), JSON.stringify(roster));
// the numbers given out so far, for the next build to keep (see publishedNumbers)
writeFileSync(join(OUT, "data", "numbers.json"), JSON.stringify({ next: nextNumber, ids: Object.fromEntries(cards.map((c) => [c.id, c.no])) }));
writeFileSync(join(OUT, "data", "chart.json"), JSON.stringify(chart));
// the pages, once per language
for (LANG of ["zh", "en"]) {
  const base = LANG === "en" ? join(OUT, "en") : OUT;
  for (const c of cards) {
    const dir = join(base, "c", c.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), cardPage(c));
  }
  writeFileSync(join(base, "index.html"), directoryPage());
}
LANG = "zh";
writeFileSync(join(OUT, "404.html"), notFoundPage());
console.log(`wrote ${cards.length} cards in Chinese and English, with roster and chart, to ${OUT}`);

for (const c of cards.slice(0, 6)) console.log(`  No.${pad(c.no)} ${c.login.padEnd(18)} ${String(c.c).padStart(5)}  ${c.role.zh} / ${c.role.en}  [${c.ports.slice(0, 3).map((p) => D.repos[p[0]].name).join(", ")}]`);
for (const c of byCommits().slice(0, 8)) console.log(`  top  ${c.login.padEnd(18)} ${String(c.c).padStart(5)}  ${c.role.zh}  ev:${c.ev.slice(0, 4).map((e) => e.k + (e.s ? e.s : "")).join(",")}`);
function byCommits() { return [...cards].sort((a, b) => b.c - a.c); }
const rk = {};
for (const c of cards) rk[c.role.key] = (rk[c.role.key] || 0) + 1;
console.log("  roles:", JSON.stringify(rk));
