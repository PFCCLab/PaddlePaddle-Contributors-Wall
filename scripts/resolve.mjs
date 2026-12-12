// Tie commit authors GitHub could not link to an account back to their login.
//
//   node scripts/resolve.mjs [srcDir]     -> .cache/aliases.json
//
// fetch.mjs asks GitHub whose each email is, which only works for addresses
// verified on a profile. Thousands of commits carry a work address nobody ever
// added (mostly @baidu.com), so their authors would get a card without an
// account. The pull requests those commits came in with still say who they are:
//
//   pr-merge   "Merge pull request #N from LOGIN/branch": the commits in
//              parent1..parent2 arrived with PR #N
//   pr-squash  a subject ending in "(#N)" is PR #N squashed into one commit
//   name       the git author name is itself a login with a public tie to
//              Paddle (only for emails no pull request speaks for)
//   renamed    a noreply address whose login no longer exists: the account
//              number in it (or a PR once opened from that login) gives the
//              login it goes by now
//
// Every PR is one vote for whoever GitHub says opened it, under the login the
// account has now, so renamed accounts come back current. An email goes to a
// login only on a clear majority that its names do not contradict; anything
// less is written with conflict: true (and why) and left unused. GitHub's
// answers are cached in .cache/prs.json.
import { execFile, execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, ".cache");
const SRC = process.argv[2] || join(CACHE, "src");
const ORG = "PaddlePaddle";
const D = JSON.parse(readFileSync(join(CACHE, "data.json"), "utf8"));
// repositories are keyed "Name" in PaddlePaddle and "Org/Name" elsewhere
// (fetch.mjs); PR keys follow suit ("Paddle#17048", "PFCCLab/Starter#12")
for (const r of D.repos) { r.org = r.org || ORG; r.key = r.key || r.name; }
const ownerOf = (key) => (key.includes("/") ? key.split("/") : [ORG, key]);
const token = process.env.GITHUB_TOKEN || execSync("gh auth token", { encoding: "utf8" }).trim();

async function gql(query) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "paddle-cards" },
      body: JSON.stringify({ query }),
    }).catch((e) => ({ ok: false, status: e.cause?.code || e.message, text: async () => "" }));
    if (res.ok) {
      const j = await res.json();
      // a number that is an issue, or a login nobody has, is a partial error
      if (j.data) return j.data;
      console.error("graphql errors:", JSON.stringify(j.errors).slice(0, 300));
    } else {
      console.error("http", res.status, (await res.text()).slice(0, 200));
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw new Error("GitHub API kept failing");
}
const run = (args) => new Promise((ok, no) => execFile("git", args, { maxBuffer: 1 << 28 }, (e, out, err) => (e ? no(new Error(err || e.message)) : ok(out))));
const pool = async (items, n, fn) => {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
};
const BOT = /(\[bot\]$|^dependabot|^github-actions|^renovate|^paddle-?bot|^paddlepaddle-?bot|^paddle-?ci|^copilot|^mergify)/i;
// a machine's, a tool's or a tutorial's default identity rather than a
// person's: root on a shared GPU box, a company laptop's stock "baidu" user,
// you@example.com. Whoever sat there committed under it, so it is never tied
// to one account (its commits still count as somebody else's in a PR range).
const SHARED = /^(root|work|admin|administrator|ubuntu|user|baidu|paddle|paddlepaddle|test|you|your|your?[_.-]?(name|email)|name|dev|developer|git|github|ci|nobody|none|null|unknown)@|^x+(@|$)|@(example\.(com|org)|localhost)$|bot@|[_.-]ci@|\(none\)$/i;

// The spellings a name goes by: as written (with and without its digits),
// and its words in either order ("Tao Luo" is also "luotao"). Han characters
// drop out, so such names never agree and fall back on votes alone.
function spellings(s) {
  const t = (s || "").toLowerCase().normalize("NFKD");
  const words = t.split(/[^a-z]+/).filter(Boolean);
  const out = new Set([words.join(""), t.replace(/[^a-z0-9]/g, "")]);
  if (words.length === 2) out.add(words[1] + words[0]);
  if (words.length === 3) for (const [a, b, c] of [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) out.add(words[a] + words[b] + words[c]);
  return [...out].filter((x) => x.length >= 3);
}
// one side's spelling equals the other's, or a longer one holds it whole
// ("liuhui" in "liuhuicnn"); a lone surname is too short to hold anything
const agree = (as, bs) => as.some((a) => bs.some((b) => a === b || (a.length >= 6 && b.includes(a)) || (b.length >= 6 && a.includes(b))));

// GitHub's answers, kept between runs: pull requests, accounts by number,
// logins by name
const PRS = join(CACHE, "prs.json");
const prs = existsSync(PRS) ? JSON.parse(readFileSync(PRS, "utf8")) : {};
// what was learned about a repository goes when the repository does (deleted,
// made private or turned into a fork: fetch.mjs no longer lists it): its pull
// requests' authors and titles, and its name wherever a login was found in it
{
  const known = new Set(D.repos.map((r) => r.key)), gone = new Set();
  for (const k of Object.keys(prs)) { const m = k.match(/^(.+)#\d+$/); if (m && !known.has(m[1])) { gone.add(m[1]); delete prs[k]; } }
  if (gone.size) {
    for (const k of Object.keys(prs)) if (k.startsWith("@@") && Array.isArray(prs[k]?.[1])) prs[k][1] = prs[k][1].filter((r) => !gone.has(r));
    writeFileSync(PRS, JSON.stringify(prs));
    console.log(`forgot what was cached about ${[...gone].join(", ")}: no longer public repositories here`);
  }
}

// ------------------------------------------------------------------ renamed
// A noreply address ("123+login@users.noreply.github.com") names its account
// by number as well as by login. fetch.mjs goes by the login; when that login
// no longer exists the account was renamed (or deleted), and its commits
// would sit on a card under the old name, apart from everything the account
// did since. The number still finds it.
const movedTo = new Map(); // noreply address -> the account's login now
const stale = new Map();
for (const [, , , , authors] of D.commits) for (const [login, , email] of authors) {
  const m = login && D.users[login]?.gone && !BOT.test(login) && email.match(/^(\d+)\+[^@]+@users\.noreply\.github\.com$/);
  if (m) stale.set(email, [login, m[1]]);
}
const ids = [...new Set([...stale.values()].map(([, id]) => id))].filter((id) => !(`id:${id}` in prs));
for (let i = 0; i < ids.length; i += 80) {
  const chunk = ids.slice(i, i + 80);
  const data = await gql("query {" + chunk.map((id, j) => ` u${j}: node(id: "${Buffer.from(`04:User${id}`).toString("base64")}") { ... on User { login } }`).join("") + " }");
  chunk.forEach((id, j) => { prs[`id:${id}`] = data?.[`u${j}`]?.login || null; });
}
if (ids.length) writeFileSync(PRS, JSON.stringify(prs));
for (const [email, [, id]] of stale) if (prs[`id:${id}`]) movedTo.set(email, prs[`id:${id}`]);
console.log(`${stale.size} noreply addresses of logins that no longer exist, ${movedTo.size} found renamed`);

// ----------------------------------------------------------------- who is who
// emails GitHub already tied to an account, and the ones it could not
const linkedTo = new Map();
const unlinked = new Map(); // email -> { n: commits as first author, names, repos, pr: [[repo, n, oid, at, subject]] }
const linkedLogins = new Set();
// login -> every spelling its owner has committed under (names and addresses
// on commits GitHub did link), so a work address can be recognised later
const known = new Map();
const know = (login, names) => { const k = login.toLowerCase(); if (!known.has(k)) known.set(k, new Set()); for (const n of names) known.get(k).add(n); };
const movedCommits = new Map();
for (const [repo, oid, at, subject, authors] of D.commits) authors.forEach(([login, name, email], pos) => {
  if (login) {
    if (movedTo.has(email)) { login = movedTo.get(email); if (!pos) movedCommits.set(email, (movedCommits.get(email) || 0) + 1); }
    linkedTo.set(email, login.toLowerCase());
    linkedLogins.add(login.toLowerCase());
    know(login, [...spellings(name), ...spellings(email.split("@")[0])]);
    return;
  }
  let u = unlinked.get(email);
  if (!u) { u = { n: 0, names: new Map(), repos: new Set(), pr: [], shared: SHARED.test(email) }; unlinked.set(email, u); }
  u.names.set(name, (u.names.get(name) || 0) + 1);
  if (pos) return;
  u.n++;
  u.repos.add(repo);
  const m = subject.match(/\(#(\d+)\)\s*$/);
  if (m) u.pr.push([repo, Number(m[1]), oid, at, subject.slice(0, m.index)]);
});
const firstAuthor = [...unlinked.values()].filter((u) => u.n);
const sharedN = [...unlinked.values()].filter((u) => u.shared);
console.log(`${unlinked.size} unlinked emails (${firstAuthor.length} as first author, ${firstAuthor.reduce((s, u) => s + u.n, 0)} commits); ${sharedN.length} are shared default identities, left alone (${sharedN.reduce((s, u) => s + u.n, 0)} commits)`);
// what an email's owner calls themselves: git names and the address itself
const selfNames = (e) => [...unlinked.get(e).names.keys(), e.split("@")[0]].flatMap(spellings);

// ---------------------------------------------------------- pull requests
// "Repo#N" -> [author login, author type, merge commit oid, title], or 0 when
// GitHub has no such pull request
async function askPRs(keys, fresh = false) {
  const todo = [...new Set(keys)].filter((k) => fresh || !(k in prs));
  for (let i = 0; i < todo.length; i += 80) {
    const chunk = todo.slice(i, i + 80);
    const byRepo = new Map();
    chunk.forEach((k) => { const [r, n] = k.split("#"); if (!byRepo.has(r)) byRepo.set(r, []); byRepo.get(r).push(n); });
    let q = "query {", ri = 0;
    const back = [];
    for (const [r, ns] of byRepo) {
      const [owner, name] = ownerOf(r);
      q += ` r${ri}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {`;
      for (const n of ns) { q += ` p${n}: pullRequest(number: ${n}) { author { login __typename } mergeCommit { oid } title }`; back.push([`r${ri}`, n, `${r}#${n}`]); }
      q += " }";
      ri++;
    }
    const data = await gql(q + " }");
    for (const [ra, n, k] of back) {
      const p = data?.[ra]?.[`p${n}`];
      prs[k] = p ? [p.author?.login || null, p.author?.__typename || null, p.mergeCommit?.oid || null, p.title || ""] : 0;
    }
    process.stdout.write(`\rpull requests ${Math.min(i + 80, todo.length)}/${todo.length}`);
  }
  if (todo.length) { console.log(); writeFileSync(PRS, JSON.stringify(prs)); }
}
const opener = (k) => { const p = prs[k]; return p && p[0] && p[1] !== "Bot" && !BOT.test(p[0]) ? p[0] : null; };

// votes[email]: login (lowercase) -> { login, prs: Set, clean: Set, merge, squash, ex }
const votes = new Map();
function vote(email, login, key, via, clean, ex) {
  if (unlinked.get(email).shared) return;
  if (!votes.has(email)) votes.set(email, new Map());
  const v = votes.get(email);
  const k = login.toLowerCase();
  let e = v.get(k);
  if (!e) { e = { login, prs: new Set(), clean: new Set(), "pr-merge": 0, "pr-squash": 0, ex: null }; v.set(k, e); }
  if (e.prs.has(key)) return;
  e.prs.add(key);
  if (clean) e.clean.add(key);
  e[via]++;
  // keep the cleanest evidence to show
  if (!e.ex || (clean && !e.ex.clean)) e.ex = { ...ex, clean };
}

// --------------------------------------------------------------- 1. merges
// A merged PR's commits are what parent2 had that parent1 did not. Only
// commits are read (the clones have no trees), so this stays local and fast.
// GitHub then confirms each PR: its merge commit must be this very commit,
// since "#N" in a merge made inside someone's fork names that fork's PR (the
// thousand-commit "Merge pull request #1 from PaddlePaddle/develop" kind).
// A range with more than three people in it is a sync or a shared branch, not
// one person's work, and says nothing.
const all = [];
for (const r of D.repos) {
  const dir = join(SRC, r.org === ORG ? `${r.name}.git` : `${r.org}__${r.name}.git`);
  let log;
  try { log = await run(["-C", dir, "log", "--merges", "--format=%H %P%x00%s", `refs/heads/${r.branch}`]); } catch { continue; }
  for (const line of log.split("\n")) {
    const [hp, s] = line.split("\0");
    const m = s && s.match(/^Merge pull request #(\d+) from ([A-Za-z0-9-]+)\//);
    const [h, p1, p2] = (hp || "").split(" ");
    if (m && p2) all.push({ repo: r.key, dir, h, p1, p2, n: Number(m[1]), from: m[2] });
  }
}
let scanned = 0;
await pool(all, 12, async (m) => {
  m.emails = (await run(["-C", m.dir, "log", "--format=%ae", `${m.p1}..${m.p2}`])).toLowerCase().split("\n").filter(Boolean);
  if (++scanned % 500 === 0 || scanned === all.length) process.stdout.write(`\rmerges ${scanned}/${all.length}`);
});
const merges = [];
let crowded = 0;
for (const m of all) {
  if (!m.emails.some((e) => unlinked.has(e))) continue;
  // one person, however many of their emails are linked
  m.people = new Set(m.emails.map((e) => linkedTo.get(e) || e));
  if (m.people.size > 3) { crowded++; continue; }
  merges.push(m);
}
console.log(`, ${merges.length} bring in unlinked commits (${crowded} more with over three people left out)`);
await askPRs(merges.map((m) => `${m.repo}#${m.n}`));
let unverified = 0;
for (const m of merges) {
  const k = `${m.repo}#${m.n}`;
  const p = prs[k];
  if (!p || p[2] !== m.h) { unverified++; continue; }
  const login = opener(k);
  if (!login) continue;
  for (const e of new Set(m.emails)) {
    if (!unlinked.has(e)) continue;
    // clean: nobody but this email and the opener's own linked emails
    const clean = [...m.people].every((x) => x === e || x === login.toLowerCase());
    vote(e, login, k, "pr-merge", clean, { pr: k, merge: m.h.slice(0, 10), from: m.from, commits: m.emails.length });
  }
}
console.log(`${merges.length - unverified} merges confirmed by GitHub (${unverified} made elsewhere or unknown)`);

// An old-style noreply address ("login@users.noreply.github.com") carries no
// number. If that login is gone, a PR once opened from its fork, which GitHub
// now credits to another login, says what it was renamed to.
const oldStyle = new Map();
for (const [, , , , authors] of D.commits) for (const [login, , email] of authors) {
  if (login && D.users[login]?.gone && email === `${login.toLowerCase()}@users.noreply.github.com`) oldStyle.set(login.toLowerCase(), [login, email]);
}
const fromOld = [...oldStyle.keys()].flatMap((l) => all.filter((m) => m.from.toLowerCase() === l).slice(0, 5));
await askPRs(fromOld.map((m) => `${m.repo}#${m.n}`));
const nowAs = new Map();
for (const m of fromOld) {
  const k = `${m.repo}#${m.n}`, login = prs[k] && prs[k][2] === m.h && opener(k);
  if (!login) continue;
  const l = m.from.toLowerCase();
  nowAs.set(l, nowAs.has(l) && nowAs.get(l)[0] !== login ? [null] : [login, k]);
}
for (const [l, [login, k]] of nowAs) if (login && login.toLowerCase() !== l) {
  const [was, email] = oldStyle.get(l);
  movedTo.set(email, login);
  stale.set(email, [was, null, k]);
  movedCommits.set(email, D.commits.filter((c) => c[4][0][2] === email).length);
}

// --------------------------------------------------------------- 2. squash
// One commit, one PR: GitHub must confirm it is that PR's squash (merge
// commit oid) or a cherry-pick of it (same title), since a "(#N)" carried
// over from another repository names somebody else's PR.
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const sampled = new Set();
function sample(u, k) {
  // spread evenly over all their PRs, so a renamed or a second account
  // still shows up
  const rest = u.pr.filter((c) => !sampled.has(c[2]));
  const pick = rest.length <= k ? rest : Array.from({ length: k }, (_, i) => rest[Math.floor((i * rest.length) / k)]);
  for (const c of pick) sampled.add(c[2]);
  return pick;
}
let squashSeen = 0, squashOk = 0;
async function squash(list) {
  await askPRs(list.map(([, [repo, n]]) => `${repo}#${n}`));
  for (const [email, [repo, n, oid, , title]] of list) {
    const k = `${repo}#${n}`;
    const p = prs[k];
    squashSeen++;
    if (!p || !(p[2] === oid || norm(p[3]) === norm(title))) continue;
    squashOk++;
    const login = opener(k);
    if (login) vote(email, login, k, "pr-squash", true, { pr: k, commit: oid.slice(0, 10) });
  }
}

// --------------------------------------------------------------- decisions
// The leader needs three in four votes and at least one clean one (a PR
// that held nobody else's commits); a single vote stands only alone. Names
// get their say once the accounts are looked up.
const rivals = new Map();
function decide(email) {
  const v = votes.get(email);
  if (!v) return null;
  const c = [...v.values()].sort((a, b) => b.prs.size - a.prs.size || b.clean.size - a.clean.size);
  const total = c.reduce((s, e) => s + e.prs.size, 0);
  const top = c[0], n = top.prs.size;
  const why = n / total < 0.75 ? "split" : top.clean.size === 0 ? "mixed" : null;
  rivals.set(email, c.slice(1).map((e) => e.login));
  return {
    login: top.login,
    via: top["pr-merge"] >= top["pr-squash"] ? "pr-merge" : "pr-squash",
    votes: n,
    conflict: !!why,
    ...(why ? { why } : {}),
    ...(c.length > 1 ? { against: c.slice(1).map((e) => `${e.login}:${e.prs.size}`).join(" ") } : {}),
    evidence: top.ex,
  };
}

const emails = [...unlinked.keys()].filter((e) => !unlinked.get(e).shared);
await squash(emails.flatMap((e) => sample(unlinked.get(e), 8).map((c) => [e, c])));
// undecided after eight: look at up to two dozen more of their PRs
const again = emails.filter((e) => { const d = decide(e); return (!d || d.conflict || d.votes < 2) && unlinked.get(e).pr.some((c) => !sampled.has(c[2])); });
await squash(again.flatMap((e) => sample(unlinked.get(e), 24).map((c) => [e, c])));
console.log(`${squashOk} of ${squashSeen} squashed commits confirmed as their PR`);

const out = {};
for (const e of emails) { const d = decide(e); if (d) out[e] = d; }
for (const [e, login] of movedTo) {
  const [was, id, pr] = stale.get(e);
  out[e] = { login, via: "renamed", votes: 0, conflict: false, was, evidence: id ? { id: Number(id) } : { pr } };
}

// ----------------------------------------------------------------- 3. names
// Weakest: a git name that is itself a GitHub login. Taken only when the
// account already has commits linked in Paddle, or has opened issues or PRs
// in a repository this email committed to; a common name taken by a stranger
// would otherwise steal the commits.
const LOGIN = /^(?!-)(?!.*--)[A-Za-z0-9-]{3,39}(?<!-)$/;
const nameCands = emails.filter((e) => !out[e]).map((e) => {
  const ls = new Set([...unlinked.get(e).names.keys()].map((n) => n.trim()).filter((n) => LOGIN.test(n) && !BOT.test(n)).map((n) => n.toLowerCase()));
  return [e, [...ls]];
}).filter(([, ls]) => ls.length === 1).map(([e, ls]) => [e, ls[0]]);
// answers kept in prs.json under "@login": [login as GitHub spells it, or
// null when nobody has it; repositories they opened issues or PRs in]
// (the "@@" keys hold repository keys from both organisations; the older "@"
// ones held PaddlePaddle names only and are asked again)
const nameLogins = [...new Set(nameCands.map(([, l]) => l))].filter((l) => !(`@@${l}` in prs));
const keyOfRepo = (nwo) => (nwo.startsWith(`${ORG}/`) ? nwo.slice(ORG.length + 1) : nwo);
// search is slow on GitHub's side: a few logins per query keep it from timing out
for (let i = 0; i < nameLogins.length; i += 4) {
  const chunk = nameLogins.slice(i, i + 4);
  const q = "query {" + chunk.map((l, j) => ` u${j}: user(login: ${JSON.stringify(l)}) { login }` +
    ` s${j}: search(query: ${JSON.stringify(`org:${ORG} org:PFCCLab author:${l}`)}, type: ISSUE, first: 30) { issueCount nodes { ... on Issue { repository { nameWithOwner } } ... on PullRequest { repository { nameWithOwner } } } }`).join("") + " }";
  const data = await gql(q);
  chunk.forEach((l, j) => {
    const u = data?.[`u${j}`];
    prs[`@@${l}`] = [u?.login || null, [...new Set((data?.[`s${j}`]?.nodes || []).map((x) => x.repository?.nameWithOwner).filter(Boolean).map(keyOfRepo))]];
  });
}
if (nameLogins.length) writeFileSync(PRS, JSON.stringify(prs));
for (const [e, l] of nameCands) {
  const [login, repos] = prs[`@@${l}`];
  if (!login) continue;
  const u = { login, repos: new Set(repos) };
  const linked = linkedLogins.has(l);
  const common = [...unlinked.get(e).repos].filter((r) => u.repos.has(r));
  if (!linked && !common.length) continue;
  out[e] = { login: u.login, via: "name", votes: 0, conflict: false, evidence: linked ? { linked: true } : { issuesIn: common.slice(0, 3).join(" ") } };
}

// ---------------------------------------------------------- 4. the accounts
// Every login still has to exist; one that does not was renamed after its PR
// was cached, and asking GitHub about that PR again gives the new name.
async function users(logins) {
  const res = new Map();
  for (let i = 0; i < logins.length; i += 80) {
    const chunk = logins.slice(i, i + 80);
    const data = await gql("query {" + chunk.map((l, j) => ` u${j}: user(login: ${JSON.stringify(l)}) { login name avatarUrl }`).join("") + " }");
    chunk.forEach((l, j) => res.set(l.toLowerCase(), data?.[`u${j}`] || null));
  }
  return res;
}
const accepted = Object.values(out).filter((d) => !d.conflict);
let who = await users([...new Set(accepted.map((d) => d.login))]);
const gone = accepted.filter((d) => !who.get(d.login.toLowerCase()) && d.evidence?.pr);
if (gone.length) {
  await askPRs(gone.map((d) => d.evidence.pr), true);
  for (const d of gone) d.login = opener(d.evidence.pr) || d.login;
  const more = await users([...new Set(gone.map((d) => d.login))]);
  for (const [k, u] of more) who.set(k, u);
}
// Few votes for an account whose login, profile name and every name it has
// committed under share nothing with what the email's owner calls themselves
// is how a colleague's commits, sent in by somebody else, would look; and
// when a losing candidate does carry their name, the votes prove nothing.
// An email that agrees teaches the account its names, which can settle
// another (a laptop address next to the work one), so this runs to a rest;
// so does a majority of three or more PRs, which stands without names.
let dropped = 0;
const unsure = [];
for (const [e, d] of Object.entries(out)) {
  if (d.conflict) continue;
  const u = who.get(d.login.toLowerCase());
  if (!u) { delete out[e]; dropped++; continue; }
  Object.assign(d, { login: u.login, name: u.name || null, avatar: u.avatarUrl || null });
  if (d.via.startsWith("pr-")) { know(u.login, [u.login, u.name].flatMap(spellings)); unsure.push([e, d]); }
}
// Rivals: a losing candidate that carries their name, or another account in
// the data whose login or profile name is exactly what they commit under
// ("liuwei1031" voted to someone else is most likely liuwei1031's).
const profile = new Map(Object.entries(D.users).map(([k, v]) => [k.toLowerCase(), v]));
const accountBy = new Map();
for (const l of linkedLogins) for (const s of [...spellings(l), ...spellings(profile.get(l)?.name)]) {
  if (s.length < 6) continue;
  if (!accountBy.has(s)) accountBy.set(s, new Set());
  accountBy.get(s).add(l);
}
const agrees = (e, d) => agree(selfNames(e), [...known.get(d.login.toLowerCase())]);
const rivalOf = (e) => (rivals.get(e) || []).find((l) => agree(selfNames(e), spellings(l))) ||
  selfNames(e).flatMap((s) => [...(accountBy.get(s) || [])]).find((l) => l !== out[e].login.toLowerCase());
const settle = (ok) => {
  for (let more = true; more;) {
    more = false;
    for (let i = unsure.length - 1; i >= 0; i--) {
      const [e, d] = unsure[i];
      if (!ok(e, d)) continue;
      know(d.login, selfNames(e));
      unsure.splice(i, 1);
      more = true;
    }
  }
};
settle(agrees);
settle((e, d) => agrees(e, d) || (d.votes >= 3 && !rivalOf(e)));
for (const [e, d] of unsure) { const rival = rivalOf(e); Object.assign(d, { conflict: true, why: rival ? `name:${rival}` : "name" }); }

// ------------------------------------------------------------------- write
const sorted = Object.fromEntries(Object.entries(out).sort((a, b) => a[0].localeCompare(b[0])));
writeFileSync(join(CACHE, "aliases.json"), JSON.stringify(sorted, null, 1));

const commitsOf = (e) => unlinked.get(e)?.n ?? movedCommits.get(e) ?? 0;
const tally = (pick) => {
  const t = {};
  for (const [e, d] of Object.entries(out)) {
    const k = pick(d);
    if (!k) continue;
    t[k] = t[k] || { emails: 0, commits: 0 };
    t[k].emails++;
    t[k].commits += commitsOf(e);
  }
  return t;
};
const ok = tally((d) => (d.conflict ? null : d.via));
const bad = tally((d) => (d.conflict ? d.why.split(":")[0] : null));
const first = (t) => Object.entries(t).map(([k, v]) => `${k} ${v.emails} emails / ${v.commits} commits`).join(", ");
const linkedN = Object.entries(out).filter(([e, d]) => !d.conflict && unlinked.get(e)?.n);
console.log(`linked: ${first(ok)}`);
console.log(`  = ${linkedN.length} of ${firstAuthor.length} unlinked first-author emails, ${linkedN.reduce((s, [e]) => s + commitsOf(e), 0)} commits`);
console.log(`held back: ${first(bad) || "none"}${dropped ? `; ${dropped} accounts gone` : ""}`);
const untouched = firstAuthor.filter((u) => !u.shared).length - Object.keys(out).filter((e) => unlinked.get(e)?.n).length;
console.log(`no evidence at all: ${untouched} first-author emails`);
console.log(`wrote .cache/aliases.json (${Object.keys(out).length} entries)`);
