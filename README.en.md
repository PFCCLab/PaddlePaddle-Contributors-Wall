[简体中文](README.md) | **English**

# Many hands, one boat · PaddlePaddle Contributors Wall

Live site: <https://contributors.pfcc.blog/en/> ([中文](https://contributors.pfcc.blog))

Everyone who has landed a commit in the [PaddlePaddle](https://github.com/PaddlePaddle) and [PFCCLab](https://github.com/PFCCLab) organisations gets a crew card that flips over, numbered in the order they came aboard. The home page shows the whole crew arranged as the PaddlePaddle mark, a chart of the ecosystem, and a searchable roster.

Chinese pages are at the root and English pages under `/en/`; every page links to its counterpart in the other language.

The site is fully static: three Node 22 scripts write `dist/`, with no npm dependencies. GitHub Actions rebuilds it every Monday and pushes it to the `site` branch, which Netlify publishes (GitHub Pages also works).

## The card

**Front: cobalt glaze.** The ground is the wave pattern of blue-and-white porcelain. On the right is the one chart every card shares: each repository is an island, the islands gather into twelve seas by field, and an island's size is the repository's total commits. The ports the card's owner has docked at are lit, with more ripples for more commits, and a route joins them in the order they were first reached. On the left are the avatar, a name seal cut in white, the number, the title and four figures.

**Back: porcelain-white paper, a double cobalt frame, key-fret corners.**

- **First stroke**: the owner's first commit, quoted like an inscription.
- **Seals**: a row of red seals with a caption under each.
    - A name seal, such as 舵手之印 ("seal of the helmsman"); a Chinese name is cut as 某某之印.
    - The year they came aboard in the sexagenary cycle, such as 辛丑登船.
    - Hackathon seasons (黑客五期), community programmes (启航计划, 护航计划, 快乐开源, the docs hackathon) and technical campaigns (中间表示 for the new IR, 除旧布新 for retiring old code, and so on).
    - Milestones: 千桨 (a thousand strokes), 六载同舟 (six years aboard), 十六港 (sixteen ports).
- **QR seal**: links back to the page, carrying the first 12 characters of the seal.
- **The seal**: the SHA-256 of `commits.txt`. The file lists one commit per line (`repository commit-hash`); anyone can download it, recompute the hash and check it line by line. The guilloche on the right is drawn from the same hash.
- **海水江崖 (waves and cliffs)**: one stripe of standing water per month, as tall as that month's commits, capped with fish-scale foam; the busiest months curl into breakers.

The title comes from the sea where the owner has committed most: Framework Helmsman, Vision Lookout, Harbor Pilot, Boatswain and so on. Someone active across four or more seas is an Ocean Captain. From 200 commits the title gains "Senior", and from 1,000, "Chief".

## Where the data comes from

1. **`scripts/fetch.mjs`**
    - Lists every non-fork repository in the two organisations and clones each bare with `--filter=tree:0` (commits only, no file contents; about 150 MB for all of it).
    - Reads every non-merge commit, including `Co-authored-by` co-authors.
    - Asks GitHub's GraphQL API which account each email belongs to, 80 at a time.
2. **`scripts/resolve.mjs`**: many people commit with a company address they never added to their GitHub account. Pull requests tie these back.
    - Early `Merge pull request #N from account/branch` commits: GitHub must confirm that this commit is that pull request's merge commit.
    - `(#N)` in a squash commit's title: likewise it must be that pull request's merge commit, or a cherry-pick with the same title.
    - Each pull request is one vote. A link is made only when at least 75% of the votes agree and at least one pull request holds nobody else's commits; with fewer than 3 votes, the name must match as well.
    - Renamed accounts are followed to their current name through the account number in their noreply address.
    - When in doubt, no link is made.
3. **`scripts/build.mjs`**: merges identities, works out ports, titles, seals and everything else on the card, and writes the pages in both languages.
    - Each person's data is one `c/<id>/card.json` and the chart is one `data/chart.json`. Both languages share them, so a browser loads them once.
    - Pages live at `c/<id>/` (Chinese) and `en/c/<id>/` (English); `commits.txt` sits beside `card.json`.

The rules:

- Merge commits do not count (they are recorded under whoever pressed the merge button).
- A commit found in more than one repository counts once.
- PaddlePaddle's public history begins on 2016-08-29. Anything older came in with imported third-party code and does not count.
- Some PFCCLab repositories carry an upstream history that moved in with them, such as the ports of Open3D and the PyTorch extension libraries. If more than half the commits predate the repository, and the earliest is more than half a year older than it, only commits made after the repository was created count. PaddlePaddle's own repositories are exempt (PaddleHub was recreated in 2025, but its whole history is PaddlePaddle people's work).
- Bots and placeholder identities (`root`, `you@example.com` and the like) do not count.
- Once a repository is deleted, made private or turned into a fork, the next build stops counting it: its commits leave every card, and its cached clone and pull-request answers are deleted with it.
- A number, once published, never changes. Each build first reads the numbers the live site has already given out (`data/numbers.json`), keeps them as they are, and gives newcomers the numbers that follow, in boarding order; when someone is gone, their number is not given to anyone else. If the published numbers cannot be read, CI stops instead of publishing a renumbered site. To ignore them in a local build and number afresh, set `NUMBERS=fresh`.
- No email address appears anywhere on the site: a name that is an email keeps only the part before the @, and addresses in commit titles are masked.

### The roster's order, and people who would rather not be here

- The roster runs by name, A to Z. It does not rank by commits and does not show commit counts. Chinese names file under the first letter of their pinyin, accented letters under their plain letter, and anything else under "Other". It can also be viewed in boarding order (by number).
- Of the three cards in the hero, the one turned over is drawn at random by each build; it is no longer the person with the most commits. The "Meet a rower at random" button draws again on every click.
- Anyone who does not want a card can have their GitHub login or card id added to `exclude.txt` at the repository root (one per line); the next build no longer makes it. Exclusion happens after numbering, so everyone else keeps their number and address. A pre-filled issue link under the roster asks for removal or a correction.

## Running it locally

You need Node 22 and a signed-in `gh` (the scripts call `gh auth token`; setting `GITHUB_TOKEN` works too).

```bash
node scripts/fetch.mjs        # clone or update into .cache/src, write .cache/data.json
node scripts/resolve.mjs      # write .cache/aliases.json
node scripts/build.mjs        # write dist/
```

Any static server can open `dist/`, for example `python3 -m http.server -d dist`. `scripts/dev-sync.sh` builds `dist/`, syncs it to a local preview folder and adds `dev/lab.html` for reviewing cards (`?ids=a,b&side=0|1|2` renders them large, side by side); that page never ships.

The link-preview images are `assets/og-zh.jpg` and `assets/og-en.jpg` (1200×630), rendered from `dev/og.html`: build with `scripts/dev-sync.sh`, start a static server on the preview folder, then run `sh scripts/og-image.sh http://localhost:<port>` (needs Chrome on the machine). Every page shares these two images; a person's own share image is the poster made by "Share card" on their card page.

The first fetch takes about 5 minutes; later runs only pick up what is new.

## Deploying

1. Push to GitHub, open **Settings › Pages › Build and deployment** and set Source to **GitHub Actions**.
2. Run *Build and deploy* once by hand under Actions. After that it rebuilds every Monday at 02:17 (UTC), and on every push to `main`.
3. For a custom domain, enter it in the Pages settings. The site uses relative paths throughout, so it works at a domain root or under a sub-path (`<org>.github.io/<repo>/`).

The workflow reads public data with its own `GITHUB_TOKEN`. If it hits rate limits, add a fine-grained token with read access to public data as the repository secret `CARDS_TOKEN`. The clones and the email-to-account cache are kept in the Actions cache and never committed.

Link previews (`og:image`, `twitter:card`, the canonical link) need a full address: a GitHub Pages deployment uses its Pages address automatically; otherwise the repository variable `SITE_URL` is read, defaulting to `https://contributors.pfcc.blog`.

## Accessibility

- The cards are drawn on canvas, and each has a full text description (everything on both faces). Flips and filter results are announced.
- Chinese and English pages each declare their language. Chinese seal text and mottos on English pages are marked `lang="zh-CN"`, so screen readers speak them in the right language.
- The crew wall and the chart are images only; keyboard users have the "filter by repository" select above the roster, and the roster itself, in their place.
- The roster is grouped by letter and each letter is a heading, so a screen reader can jump between them. The letter index is a row of buttons whose pressed state is announced.
- The search box's shortcut is Ctrl/⌘ + K. No single character is used as a shortcut, so speech input is not disturbed.
- There is a skip link and a consistent focus ring; text contrast meets WCAG AA; touch targets are at least 24px; "reduce motion" is respected.
- The home page and a card page were checked with axe-core in light and dark modes, with no violations.

## Sources and licences

- The code is released under the [MIT](LICENSE) licence.
- The PaddlePaddle name and mark belong to their owner. `assets/mark.svg` is currently a vector traced from an image on the official site; replace it with the artwork from the brand guidelines before a formal launch.
- 海水江崖, the wave pattern, the key-fret, blue-and-white porcelain and carved seals are traditional patterns in the public domain; the graphics are drawn by code.
- Text is set in the reader's own system fonts (Songti, PingFang and so on); no font files are distributed. For identical rendering everywhere, Source Han Serif (SIL OFL) could be used as a web font.
- QR codes are made with [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT, Kazuhiko Arase); the licence text is in `assets/vendor/LICENSE-qrcode-generator.txt`. "QR Code" is a registered trademark of DENSO WAVE.
- Avatars come from GitHub and belong to their owners. Commit messages come from public git history.
- The GitHub mark at the top right of the navigation belongs to GitHub and is used, under its logo guidelines, only to link to this repository.
