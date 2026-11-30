# 众人划桨开大船 · 飞桨贡献者墙

给在 [PaddlePaddle](https://github.com/PaddlePaddle) 与 [PFCCLab](https://github.com/PFCCLab) 两个组织里留下过提交的每一个人，按登船先后编号，各发一张可以翻面的船员证；首页是全体桨手拼成的飞桨标识、全生态海图和可检索的名册。

中文在根目录，英文版在 `/en/` 下，每个页面都能一键切换到另一种语言。

纯静态站点：Node 22 跑三个脚本生成 `dist/`，没有任何 npm 依赖。GitHub Actions 每周一自动重建，推到 `site` 分支由 Netlify 发布（或部署到 GitHub Pages）。

## 卡片

**正面：钴蓝釉面。** 底纹是青花瓷上的海水纹。右侧是所有卡片共享的同一张生态海图：每个仓库是一座岛，按领域聚成十二片海，岛的大小是仓库的提交总量。卡主停靠过的港口被点亮，提交越多涟漪越多，航线按首次登岛的先后连起来。左侧是头像、白文名章、编号、称号和四项数据。

**背面：瓷白纸面，青花双线框，四角回纹。**

- **第一桨**：卡主的第一条提交，像题款一样引出来。
- **印谱**：一排朱印，下方配释文。
    - 名章，比如"舵手之印"，中文名则刻"某某之印"。
    - 登船年的干支，比如"辛丑登船"。
    - 黑客松期数（"黑客五期"）、社区活动（启航计划、护航计划、快乐开源、文档黑客松）、技术专项（"中间表示""除旧布新"等）。
    - 里程碑："千桨""六载同舟""十六港"。
- **二维码朱印**：链接回本页，链接里带着封印的前 12 位。
- **封印**：`commits.txt` 的 SHA-256。这份文件每行一条提交（`仓库 提交哈希`），任何人都能下载重算，再逐行核对。右侧的防伪花环也由封印生成。
- **海水江崖**：每月一道立水，高低就是当月提交数，顶上是鱼鳞浪，最忙的几个月卷起浪花。

称号由卡主提交最多的海域决定，比如框架舵手、视觉瞭望手、引航员、水手长；横跨四片以上海域的称远洋船长。提交满 200 次加"资深"，满 1000 次加"首席"。

## 数据从哪里来

1. **`scripts/fetch.mjs`**
    - 列出两个组织下所有非 fork 仓库，以 `--filter=tree:0` 裸克隆（只有提交，没有文件内容；全部历史约 150 MB）。
    - 读出所有非合并提交，包括 `Co-authored-by` 共同作者。
    - 用 GitHub GraphQL 查每个邮箱属于哪个账号，每次批量查 80 个。
2. **`scripts/resolve.mjs`**：很多人用公司邮箱提交，却没把邮箱加进 GitHub 账号，这部分用 PR 记录找回。
    - 早期的 `Merge pull request #N from 账号/分支`：需经 GitHub 确认该 PR 的合并提交正是这一条。
    - squash 提交标题里的 `(#N)`：同样需要确认是该 PR 的合并提交，或同标题的 cherry-pick。
    - 每个 PR 算一票。至少 75% 的票一致，且至少有一个 PR 只含这个人的提交，才建立关联；票数少于 3 时，还要求名字能对上。
    - 改过名的账号按 noreply 地址里的账号编号追到现名。
    - 拿不准的宁可不关联。
3. **`scripts/build.mjs`**：合并身份，计算港口、称号、印章等全部卡面数据，生成中英两套页面。
    - 每人的数据写成一份 `c/<id>/card.json`，海图写成一份 `data/chart.json`，中英文页面共用，浏览器加载一次就能缓存。
    - 页面在 `c/<id>/`（中文）和 `en/c/<id>/`（英文），`commits.txt` 与 `card.json` 放在一起。

几条规则：

- 合并提交不计（它记在按合并按钮的人名下）。
- 同一提交出现在多个仓库时只计一次。
- 飞桨公开历史从 2016-08-29 开始，更早的是随第三方代码导入的历史，不计。
- PFCCLab 里有些仓库带着搬进来的上游历史，比如 Open3D 和 PyTorch 扩展库的移植：如果建仓前的提交占一半以上，且最早一条早于建仓半年以上，就只计建仓之后的提交。PaddlePaddle 自家仓库不套用这条规则（PaddleHub 在 2025 年重建过，但整段历史都是飞桨同学的）。
- 机器人和占位身份（`root`、`you@example.com` 等）不计。
- 站点上不出现任何邮箱：用邮箱当名字的只保留 @ 前的部分，提交标题里的邮箱打码。

## 本地运行

需要 Node 22，以及已登录的 `gh`（脚本用 `gh auth token`，也可以设 `GITHUB_TOKEN` 环境变量）。

```bash
node scripts/fetch.mjs        # 克隆或更新到 /private/tmp/paddle-src，写 .cache/data.json
node scripts/resolve.mjs      # 写 .cache/aliases.json
node scripts/build.mjs        # 生成 dist/
```

`dist/` 可以用任意静态服务器打开，比如 `python3 -m http.server -d dist`。`scripts/dev-sync.sh` 会构建 `dist/` 并同步到本地预览目录，同时附上审稿用的 `dev/lab.html`（`?ids=a,b&side=0|1|2` 并排渲染大图），这个页面不会进入部署产物。

链接预览图是 `assets/og-zh.jpg` 和 `assets/og-en.jpg`（1200×630），由 `dev/og.html` 渲染：先用 `scripts/dev-sync.sh` 构建并在预览目录起一个静态服务器，再运行 `sh scripts/og-image.sh http://localhost:<端口>`（需要本机装有 Chrome）。所有页面共用这两张图，每个人自己的分享图是卡片页「分享卡片」生成的海报。

首次抓取约 5 分钟，之后只增量更新。

## 部署

1. 推送到 GitHub，打开仓库 **Settings › Pages › Build and deployment**，Source 选 **GitHub Actions**。
2. 在 Actions 里手动运行一次 *Build and deploy*，之后每周一 02:17 (UTC) 自动重建，推送到 `main` 也会触发。
3. 如需自定义域名，在 Pages 设置里填写即可。站内全部使用相对路径，挂在根域名或子路径下（`<org>.github.io/<repo>/`）都能用。

工作流默认用自带的 `GITHUB_TOKEN` 读取公开数据。如果遇到频率限制，可以添加只读公开数据的 fine-grained token，作为仓库 secret `CARDS_TOKEN`。克隆和"邮箱→账号"缓存保存在 Actions 缓存里，不提交进仓库。

链接预览（`og:image`、`twitter:card`、规范链接）需要完整网址：部署到 GitHub Pages 时自动使用 Pages 地址，否则读取仓库变量 `SITE_URL`，默认是 `https://contributors.pfcc.blog`。

## 无障碍

- 卡片是 canvas 画的，每张都配有完整的文字说明（正反面全部内容），翻面和筛选结果会朗读。
- 中英文页面各自声明语言；英文页面里的中文印文、中文标语都标注了 `lang="zh-CN"`，读屏会用正确的语言朗读。
- 全员墙和海图只是图像，键盘用户可以用名册上方的"按仓库筛选"下拉框和名册本身代替。
- 提供跳转到正文的链接、统一的焦点框；文字对比度满足 WCAG AA；触屏点击区域至少 24px；遵守"减少动态效果"设置。
- 用 axe-core 对首页和卡片页的深浅两种模式做过检查，没有违规项。

## 素材与许可

- 代码以 [MIT](LICENSE) 许可发布。
- 飞桨、PaddlePaddle 名称与标识归其权利人所有。`assets/mark.svg` 目前是从官网图片描出的矢量，正式上线请替换为品牌规范中的原稿。
- 海水江崖、海水纹、回纹、青花、篆刻印章均为传统纹样，属于公有领域，图形由代码绘制。
- 文字使用读者本机的系统字体（宋体、苹方等），不分发任何字体文件。如果想让各平台渲染完全一致，可以改用 SIL OFL 许可的思源宋体作为网页字体。
- 二维码由 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（MIT，Kazuhiko Arase）生成，许可文本见 `assets/vendor/LICENSE-qrcode-generator.txt`。"QR Code" 是 DENSO WAVE 的注册商标。
- 头像由 GitHub 提供，版权归各自所有者。提交信息来自公开的 git 历史。
- 导航右上角的 GitHub 标识归 GitHub 所有，依其标识使用规范仅用于链接到本仓库。
