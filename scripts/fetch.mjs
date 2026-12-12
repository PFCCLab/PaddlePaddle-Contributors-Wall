// Pull the commit history of every repository in the PaddlePaddle and PFCCLab
// (Paddle Framework Contributor Club) organisations and tie each author to a
// GitHub account.
//
//   node scripts/fetch.mjs [srcDir]      -> .cache/data.json
//   (srcDir holds the clones; .cache/src unless given)
//
// Repositories are cloned bare with --filter=tree:0 (commits only, no trees
// or blobs: all of Paddle's history fits in ~40 MB), so reading 180k commits
// takes seconds. GitHub's GraphQL API is only asked who an email belongs to,
// once per distinct email, a hundred at a time; answers are cached in
// .cache/identities.json so re-runs only ask about new people.
//
// Needs `gh` signed in (its token is read with `gh auth token`).
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, ".cache");
const SRC = process.argv[2] || join(CACHE, "src");
// PaddlePaddle repositories keep their bare name as their key ("Paddle");
// others are keyed with their organisation ("PFCCLab/Starter").
const ORGS = ["PaddlePaddle", "PFCCLab"];
const keyOf = (org, name) => (org === "PaddlePaddle" ? name : `${org}/${name}`);
const dirOf = (r) => join(SRC, r.org === "PaddlePaddle" ? `${r.name}.git` : `${r.org}__${r.name}.git`);
mkdirSync(CACHE, { recursive: true });
mkdirSync(SRC, { recursive: true });

const token = process.env.GITHUB_TOKEN || execSync("gh auth token", { encoding: "utf8" }).trim();

async function gql(query, variables = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "paddle-cards" },
      body: JSON.stringify({ query, variables }),
    });
    if (res.ok) {
      const j = await res.json();
      // partial errors (a renamed user, a missing object) still carry data
      if (j.data) return j.data;
      console.error("graphql errors:", JSON.stringify(j.errors).slice(0, 300));
    } else {
      console.error("http", res.status, (await res.text()).slice(0, 200));
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw new Error("GitHub API kept failing");
}

// ------------------------------------------------------------ repositories
const REPOS_Q = `query($org: String!, $cursor: String) {
  organization(login: $org) {
    repositories(first: 100, after: $cursor, orderBy: {field: STARGAZERS, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes { name description stargazerCount isArchived isFork visibility createdAt pushedAt
        defaultBranchRef { name } }
    }
  }
}`;
const repos = [];
for (const org of ORGS) {
  for (let cursor = null; ;) {
    const r = (await gql(REPOS_Q, { org, cursor })).organization.repositories;
    for (const n of r.nodes) {
      // public repositories only, whatever the token can see: a member's token
      // also lists private ones (an internal articles repo, for one), and
      // nothing from those may reach a public site
      if (n.isFork || !n.defaultBranchRef || n.visibility !== "PUBLIC") continue;
      repos.push({ key: keyOf(org, n.name), org, name: n.name, desc: n.description || "", stars: n.stargazerCount, archived: n.isArchived, created: n.createdAt, pushed: n.pushedAt, branch: n.defaultBranchRef.name });
    }
    if (!r.pageInfo.hasNextPage) break;
    cursor = r.pageInfo.endCursor;
  }
}
console.log(`${repos.length} repositories in ${ORGS.join(", ")}`);
if (!repos.length) throw new Error("GitHub listed no repositories");

// A repository that has been deleted, made private or turned into a fork is
// no longer in the list above, and nothing of it may stay on the site. The
// clones are kept from run to run, so remove every clone the list does not
// account for; its commits then cannot come back by any path. (What was
// learned about its pull requests goes too: see resolve.mjs.)
{
  const keep = new Set(repos.map((r) => dirOf(r)));
  for (const d of readdirSync(SRC)) {
    const dir = join(SRC, d);
    if (!d.endsWith(".git") || keep.has(dir)) continue;
    rmSync(dir, { recursive: true, force: true });
    console.log(`  removed the clone of ${d.slice(0, -4).replace("__", "/")}: it is no longer a public repository here`);
  }
}

// ------------------------------------------------------------------- clone
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 30 });
const pool = async (items, n, fn) => {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
};
const { execFile } = await import("node:child_process");
const run = (args) => new Promise((ok, no) => execFile("git", args, { maxBuffer: 1 << 26 }, (e, out, err) => (e ? no(new Error(err || e.message)) : ok(out))));
let done = 0;
await pool(repos, 8, async (r) => {
  const dir = dirOf(r);
  const url = `https://github.com/${r.org}/${r.name}.git`;
  // a repository that drops out would take its people off the site for a
  // week, so: three tries; then the copy already on disk, if there is one;
  // and if there is none, the whole run fails and the last site stays up
  for (let attempt = 1; ; attempt++) {
    try {
      if (!existsSync(dir)) await run(["clone", "--quiet", "--bare", "--filter=tree:0", url, dir]);
      else await run(["-C", dir, "fetch", "--quiet", "--filter=tree:0", "origin", `+refs/heads/${r.branch}:refs/heads/${r.branch}`]);
      break;
    } catch (e) {
      if (attempt < 3) { await new Promise((ok) => setTimeout(ok, 3000 * attempt)); continue; }
      const why = String(e.message).split("\n")[0];
      if (existsSync(join(dir, "HEAD"))) console.error(`\n${r.key}: could not update (${why}); using the copy on disk`);
      else { console.error(`\n${r.key}: could not clone (${why})`); r.failed = true; }
      break;
    }
  }
  process.stdout.write(`\rsynced ${++done}/${repos.length}`);
});
console.log();

const failed = repos.filter((r) => r.failed);
if (failed.length) {
  console.error(`giving up: ${failed.length} repositories could not be cloned (${failed.map((r) => r.key).join(", ")})`);
  process.exit(1);
}

// ----------------------------------------------------------------- commits
// One line per commit, merges left out (they credit whoever pressed the
// button). Co-authors come from Co-authored-by trailers.
const FMT = "%H%x00%at%x00%an%x00%ae%x00%s%x00%(trailers:key=Co-authored-by,valueonly,separator=%x1f)%x1e";
const seen = new Map(); // oid -> commit (a history imported into two repos counts once, in the more starred one)
const ordered = [...repos].filter((r) => !r.failed).sort((a, b) => b.stars - a.stars);
let dupes = 0;
for (const r of ordered) {
  const out = git(dirOf(r), "log", "--no-merges", `--format=${FMT}`, `refs/heads/${r.branch}`);
  let n = 0;
  for (const rec of out.split("\x1e")) {
    const line = rec.replace(/^\n/, "");
    if (!line) continue;
    const [oid, at, an, ae, subject, trailers] = line.split("\0");
    if (seen.has(oid)) { dupes++; continue; }
    const authors = [{ name: an, email: ae.toLowerCase() }];
    for (const t of (trailers || "").split("\x1f")) {
      const m = t.trim().match(/^(.*?)\s*<([^>]+)>$/);
      if (m && m[2].toLowerCase() !== authors[0].email) authors.push({ name: m[1], email: m[2].toLowerCase() });
    }
    seen.set(oid, { repo: r.key, oid, at: Number(at), subject, authors });
    n++;
  }
  r.commits = n;
}
const commits = [...seen.values()];
console.log(`${commits.length} commits (${dupes} shared between repositories, counted once)`);

// -------------------------------------------------------------- identities
const IDS = join(CACHE, "identities.json");
const ids = existsSync(IDS) ? JSON.parse(readFileSync(IDS, "utf8")) : { email: {}, user: {} };
const noreply = (e) => { const m = e.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/); return m ? m[1] : null; };

// Every login already cached is asked about again: an account renamed since
// the last run no longer answers to its old login. A noreply login that is
// gone is marked so (resolve.mjs follows the account number inside the
// address to its new name); an email whose login is gone is looked up afresh
// below, and GitHub answers with the current login.
{
  const known = new Set(Object.values(ids.email).filter(Boolean));
  for (const c of commits) for (const a of c.authors) { const l = noreply(a.email); if (l) known.add(l); }
  const all = [...known];
  const gone = new Set();
  for (let i = 0; i < all.length; i += 80) {
    const chunk = all.slice(i, i + 80);
    const data = await gql("query {" + chunk.map((l, j) => ` u${j}: user(login: ${JSON.stringify(l)}) { login name avatarUrl }`).join("") + " }");
    if (!data) continue;
    chunk.forEach((l, j) => {
      const u = data[`u${j}`];
      if (u) ids.user[l] = { name: u.name || null, avatar: u.avatarUrl || null, login: u.login };
      else { ids.user[l] = { name: null, avatar: null, gone: true }; gone.add(l); }
    });
    process.stdout.write(`\rrechecked ${Math.min(i + 80, all.length)}/${all.length}`);
  }
  if (all.length) console.log(`\n${gone.size} cached logins no longer exist`);
  for (const [e, l] of Object.entries(ids.email)) if (l && gone.has(l)) delete ids.email[e];
}

// one sample commit per unknown email: GitHub says which account it belongs to
const sample = new Map();
for (const c of commits) for (const a of c.authors) {
  if (noreply(a.email) || a.email in ids.email || sample.has(a.email)) continue;
  sample.set(a.email, c);
}
console.log(`${sample.size} emails to look up (${Object.keys(ids.email).length} cached)`);
const AUTH = `authors(first: 10) { nodes { email name user { login name avatarUrl } } }`;
const pending = [...sample.entries()];
for (let i = 0; i < pending.length; i += 80) {
  const chunk = pending.slice(i, i + 80);
  const byRepo = new Map();
  chunk.forEach(([email, c], j) => { if (!byRepo.has(c.repo)) byRepo.set(c.repo, []); byRepo.get(c.repo).push([j, c.oid, email]); });
  const repoOf = new Map(repos.map((r) => [r.key, r]));
  let q = "query {";
  let ri = 0;
  const repoAlias = new Map();
  for (const [repo, list] of byRepo) {
    const ra = `r${ri++}`;
    repoAlias.set(ra, list);
    const rr = repoOf.get(repo);
    q += ` ${ra}: repository(owner: "${rr.org}", name: ${JSON.stringify(rr.name)}) {`;
    for (const [j, oid] of list) q += ` c${j}: object(oid: "${oid}") { ... on Commit { ${AUTH} } }`;
    q += " }";
  }
  q += " }";
  const data = await gql(q);
  for (const [ra, list] of repoAlias) {
    for (const [j, , email] of list) {
      const nodes = data?.[ra]?.[`c${j}`]?.authors?.nodes || [];
      // the author whose email matches; GraphQL lowercases nothing, so compare loosely
      const hit = nodes.find((n) => (n.email || "").toLowerCase() === email) || (nodes.length === 1 ? nodes[0] : null);
      const u = hit?.user;
      ids.email[email] = u ? u.login : null;
      if (u) ids.user[u.login] = { name: u.name || null, avatar: u.avatarUrl || null };
      // co-authors resolved in the same answer come for free
      for (const n of nodes) {
        const e = (n.email || "").toLowerCase();
        if (e && n.user && !(e in ids.email)) { ids.email[e] = n.user.login; ids.user[n.user.login] = { name: n.user.name || null, avatar: n.user.avatarUrl || null }; }
      }
    }
  }
  process.stdout.write(`\rlooked up ${Math.min(i + 80, pending.length)}/${pending.length}`);
  if ((i / 80) % 10 === 9) writeFileSync(IDS, JSON.stringify(ids));
}
if (pending.length) console.log();

// accounts known only from a noreply address still want a name and picture
const logins = new Set();
for (const c of commits) for (const a of c.authors) { const l = noreply(a.email); if (l && !(l in ids.user)) logins.add(l); }
const lq = [...logins];
for (let i = 0; i < lq.length; i += 80) {
  const chunk = lq.slice(i, i + 80);
  const q = "query {" + chunk.map((l, j) => ` u${j}: user(login: ${JSON.stringify(l)}) { login name avatarUrl }`).join("") + " }";
  const data = await gql(q);
  chunk.forEach((l, j) => { const u = data?.[`u${j}`]; ids.user[l] = u ? { name: u.name || null, avatar: u.avatarUrl || null, login: u.login } : { name: null, avatar: null, gone: true }; });
  process.stdout.write(`\rusers ${Math.min(i + 80, lq.length)}/${lq.length}`);
}
if (lq.length) console.log();
writeFileSync(IDS, JSON.stringify(ids));

// ------------------------------------------------------------------- write
for (const c of commits) for (const a of c.authors) {
  const nr = noreply(a.email);
  const login = nr ? (ids.user[nr]?.login || nr) : ids.email[a.email] || null;
  if (login) a.login = login;
}
const out = {
  fetchedAt: new Date().toISOString(),
  orgs: ORGS,
  repos: repos.filter((r) => !r.failed),
  users: ids.user,
  commits: commits.map((c) => [c.repo, c.oid, c.at, c.subject, c.authors.map((a) => [a.login || null, a.name, a.email])]),
};
writeFileSync(join(CACHE, "data.json"), JSON.stringify(out));
const linked = commits.filter((c) => c.authors[0].login).length;
console.log(`wrote .cache/data.json: ${commits.length} commits, ${linked} with a linked author (${(100 * linked / commits.length).toFixed(1)}%)`);
