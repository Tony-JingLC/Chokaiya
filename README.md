# Chōkaiya HTML 预览

这是供本地验收的静态个人网站，现已托管在 GitHub Pages：

- 仓库：<https://github.com/Tony-JingLC/Chokaiya>
- 在线站点：<https://tony-jinglc.github.io/Chokaiya/>
- 上线提交的只是生成的公开静态文件；`upload/`、`studio/`、`preview.mjs` 和内容源文件不会上传到 Pages 站点。

## 打开方式

直接打开 `index.html`，或在本目录运行：

```powershell
node preview.mjs
```

然后访问 `http://127.0.0.1:4173/`。上传内容必须使用 `preview.mjs` 并打开 `http://127.0.0.1:4173/upload/index.html`。如需只重新生成页面，运行 `node build.mjs`。

## 当前内容

- 首页、项目列表和项目详情、博客列表与文章正文及归档、动态、摄影、关于页。
- 桌面和手机抽屉导航、四语界面、系统/浅色/深色主题、公开内容搜索。
- 导航编号为 Ō1 首页、Ō2 项目、Ō3 博客、Ō4 动态、Ō5 摄影、Ō6 关于。
- 首页右侧的“近期产出”折线图统计最近 7 个自然日（Asia/Shanghai）的每日产出，包含博客、项目和摄影三条线；图表由本地 SVG 绘制，随网页打开时间滚动刷新。
- **跨设备字体已统一**：中文、日文、韩文分别使用基于思源宋体官方 TrueType 可变字体裁剪并改名的子集（`Chokai Serif CN / JP / KR`），西文使用 Noto Serif WOFF2；字体和许可都在 `assets/fonts/`。全站只使用 400 / 600 / 700 三档字重，`assets/fonts.css` 使用 `-webkit-text-size-adjust:100%`、`font-synthesis:none`、统一的字体平滑和 `400 700` 字重范围，避免 iOS/Safari 的字重合成和字号放大差异；各页面预加载当前中文界面所需的常规西文字体与中文字体。手机端首页主标题固定为 64px，不再随 iPhone 宽度细微变化。字体总大小约 9.8 MB（原约 25 MB）。
- **数字 0 的 Ō 字形**：公共页面中由站点生成的数字显示，所有 `0` 都按品牌习惯写成 `Ō`（例如 `2Ō26`、`Ō1`、`ŌŌ4 / PHOTOS`、图表刻度 `Ō`）。覆盖首页/文章/摄影/动态的日期时间、折线图坐标轴/点提示/图例/数据表、站点概况计数、归档年份、摄影组号与照片总数、空摄影计数 `ŌŌŌ`；客户端刷新日期、切换四语后的日期时间与图表计数也保持同样规则。**文章标题/正文/摘要，以及用户上传的产出、动态、项目预览、更新日志、留言等原始内容里的 `0` 保持原样**；机器可读的 `datetime`/`aria-label` 仍保留阿拉伯数字。`upload/` 本机管理页的输入数值与 `design-lab` 展示稿未应用这条展示规则。
- 英文、日文、韩文界面在页脚 © Chōkaiや 同一栏显示对应语言的敬语机翻提示；简体中文界面不显示。
- 博客内容由 `content/posts.json` 管理。开站示例《你好，这里是 Chōkaiya》的正文在 `content/posts/hello-chokaiya.md`，归入“未注明日期”。上传的新文章会自动加入列表、归档、首页最新随笔和搜索。
- 关于页包含联系邮箱与留言板。留言由站主在上传页输入纯文本后公开。
- 摄影作品通过上传页「动态 → 摄影」发布后，会同时展示在 **摄影页**（永久作品档案，不受动态七天窗口限制）和首页摄影区块；ToolsBox 正式 APK/源码和友情链接尚待提供。

## 上传页：`upload/index.html`

只能在本机预览服务中使用。页内分五个标签页：**项目产出、博客、动态、留言板、删除内容**。

### 项目产出

- 选择“更新当前项目”可从下拉框选择已有项目；选择“创建新项目”只需填写项目名称和预览文字。新项目会自动生成地址 `projects/<id>/index.html`，默认状态为“开发中”，随后也可作为当前项目继续更新。
- **项目预览文字**是普通文本框，纯文本存储和显示，解析换行但不解析 Markdown。更新已有项目时默认带出原预览，可直接修改。
- **截图**只接受 JPG、PNG，单个项目累计最多 **20 张**，单张不超过 10MB。前端和服务端都会检查类型、单张大小和累计数量。截图保存在 `assets/projects/<项目 id>/`，在项目页以画廊显示，点击可打开大图。
- **更新日志**只接受 Markdown 文件 `.md`，单文件不超过 512KB。每次上传追加一条带时间的日志；项目页使用站内的 Markdown 引擎渲染标题、列表、粗体、行内代码、引用、表格和代码块等，并给每篇日志的标题分配独立锚点。
- **版本号**可选。填写并发布时视为新版本，写入 `outputs.json` 的 `projectReleases`，动态显示“项目名发布了新的版本”；不填则写入 `projectUpdates`，动态显示“项目名有新的更新”。
- 发布后自动写入 `content/projects.json`、项目截图、`content/outputs.json` 的项目产出记录，并重新构建，随后打开项目页。当前项目没有任何变更时不会生成空产出。
- 项目数据现在由 `content/projects.json` 管理，ToolsBox 原有的中文/英文等界面翻译键在未改预览前保留；一旦手动修改预览文字，就按用户输入的原文显示。
- GIF 不支持作为项目截图（截图明确限制为 JPG/PNG）；GIF 可用于“动态”的照片。整站上传页涉及的文件类型为 JPG、PNG、GIF、Markdown（.md），动态额外支持 WebP。

### 博客

- 填写 **文章标题**（必填，≤120 字）、**文章摘要**（可选纯文本，≤300 字），并上传正文 Markdown `.md` 文件（≤512KB）。摘要留空时自动取正文开头第一段可读文字，截断到约 140 字，不保留 Markdown 标记或表格分隔符。
- 发布后正文保存到 `content/posts/<slug>.md`，在 `content/posts.json` 追加带发布时间、标题、摘要和文件路径的记录。中文标题会自动生成 `post-<时间>` 形式的 ASCII 地址 `blog/<slug>/index.html`，重复 slug 自动加后缀。
- 新文章自动使用现有 Markdown 引擎渲染，生成文章目录、引用、表格、代码块等；在博客列表按发布时间倒序排在未注明日期的示例文章之前，归档按 Asia/Shanghai 年份归类，首页“最新随笔”自动换成最新上传的文章，站内搜索也同步收录。
- 上传成功会自动在 `content/outputs.json` 的 `blog` 数组登记产出，因此会在动态中同步一条“发布了新博客”提示（链接文字为文章标题），并计入首页近期产出的博客曲线。动态本身仍不计入图表。
- 目前上传页只新增文章，尚未提供编辑或重排界面；删除文章请用「删除内容」标签。

### 动态

- **个人动态**：填写文字，可附带图片（JPG/PNG/GIF/WebP），不要求摄影格式。
- **摄影**：至少一张照片，显示为“上传了新摄影”并附“查看”大图链接。照片保存在 `assets/moments/`，同时自动进入 **摄影页** 的摄影作品档案和 **首页摄影区块**（首页预览最新一组的前三张照片），并自动登记一条 **摄影产出**（`outputs.photography`）计入首页近期产出折线图。动态页仍只显示最近七天，摄影页则保留全部已上传摄影作品，直到在「删除内容」中删除。
- 每条动态最多 9 张图，单张不超过 10MB。发布后写入 `content/moments.json` 和 `assets/moments/`，然后打开动态页。
- **只有产出登记计入折线图**：文字/图片个人动态，以及摄影动态在 `moments.json` 里的记录本身，都不直接作为图表数据。通过上传页“摄影”发布时会自动追加一条 `outputs.photography` 记录（带 `momentId` 关联动态，链接为 `photography/index.html#photo-<动态 id>`），因此这次摄影上传会通过该产出记录计入摄影曲线。构建动态时会识别 `momentId`，保留带照片的动态卡片，不再重复渲染“上传了新摄影”产出提示。手工登记的独立摄影产出也照旧有效。

### 留言板

- 输入可选昵称和留言正文即可发布，纯文本保存到 `content/guestbook.json` 并显示在关于页留言板；保留换行，但 **不解析 Markdown，也不渲染 HTML**，尖括号等会按文字转义显示。
- 留言没有七天限制，也没有分页或删除界面；目前可直接编辑 `content/guestbook.json` 管理。未填昵称时显示“访客”。

### 删除内容

上传页的 **「删除内容」** 标签会从本地数据读取所有可删除项目。每个删除按钮都会二次确认，成功后自动重新构建、提交并推送到线上，列表立即刷新：

- **博客文章**：可删除任意文章（包括原有示例）。会同时移除 `content/posts.json` 记录、`content/posts/` 下对应 Markdown 文件、`blog/<slug>/` 生成目录、站内搜索记录，以及 URL 指向该文章的 `outputs.blog` 产出记录。删到没有文章时首页/博客列表显示空状态，前一篇自动成为最新。
- **动态**：列出所有动态（包括已超过七天窗口的），可删除个人动态或摄影动态。会同时删除 `content/moments.json` 记录和该动态的照片文件 `assets/moments/...`，从动态页和搜索中移除；摄影动态还会同时从摄影页和首页摄影区块移除，并自动删除与它关联的摄影产出记录（`momentId` 匹配或 id 为 `photo-<动态 id>`），折线图随之不再计入。
- **产出记录**：列出 `content/outputs.json` 中 `blog`、`photography`、`projectUpdates`、`projectReleases` 全部记录。**只删除选中的产出记录**及其动态提示/折线图统计，不删除原始文章、项目页或更新日志。单独删除摄影自动登记的产出，只会让折线图少计一次，照片仍保留在动态和摄影页；之后再删除该摄影动态也不会出错。
- **项目部分内容**：选择项目后，可删除单张截图（同步删除 `assets/projects/<项目 id>/` 的图片文件）或单条更新日志（从项目页移除）。删除更新日志时，如果存在 id 为 `project-<项目 id>-<日志 id>` 的自动生成产出记录，会同步删除该条项目更新/版本发布提示。项目本身、预览文字和其他内容保留。不会删除整个项目。
- 删除接口为 `POST /api/delete`（`kind`: `post` / `moment` / `output` / `project-screenshot` / `project-changelog`），列表接口为 `GET /api/manage-info`；服务端会检查文件路径只能位于对应内容目录内。Git 历史中仍可找回已删除内容。

## 快捷更新网站内容

桌面上的 **「更新网站内容」** 快捷方式用于日常更新网站，不需要自己操作 GitHub：

1. 双击桌面上的「更新网站内容」。
2. 脚本会启动本地预览服务（如果尚未运行）并自动在浏览器打开 `http://127.0.0.1:4173/upload/index.html`。
3. 在「项目产出 / 博客 / 动态 / 留言板」中填写并提交，或在「删除内容」中删除条目。提交成功写入本地、自动运行 `build.mjs` 后，页面会调用 `/api/publish`：自动执行 `git add`、`git commit`、`git push`，把更新发布到 GitHub Pages。成功后浏览器会打开刚更新的本地页面（删除则留在列表并刷新），线上通常约半分钟后生效。
4. 上传页顶部还有「发布到线上」按钮：如果自动推送因网络失败，或想先保存几项修改再统一发布，可点击它重试。页面会显示成功或失败原因，失败时本地内容不会丢失。

- 启动器文件为项目根目录的 `更新网站内容.cmd` 和 `tools/update-content.ps1`；本地服务通过 Node 在后台运行，日志在 `tools/preview.log`、`tools/preview-error.log`（已被 `.gitignore` 忽略）。
- 线上发布逻辑在 `tools/publish-site.mjs`：检测本机 Clash 代理端口（7897 等）用于 `git push`，失败会自动重试 4 次；本地提交成功但推送失败时，再点「发布到线上」即可只补推送。
- 线上依然只能查看；`upload/` 与后端 API 仍不会出现在 GitHub Pages 上。快捷工具是在本机操作，通过推送更新线上静态站。
- 之前误做的「上传任意 HTML 页面」功能已撤掉，`pages/` 目录也不再部署；站点内容仍通过上述四个栏目结构化上传，并在「删除内容」中管理删除。

## 近期产出折线图的数据来源

折线图只统计 `content/outputs.json` 中登记的产出记录，以及构建时仍在七天窗口内的那些记录：

- `blog`：文章产出，动态链接文字为文章标题。上传页发布博客时会自动追加；旧数据也可手动登记。
- `projectUpdates` / `projectReleases`：普通项目更新和版本发布。上传页发布项目时会自动追加，不需要手动复制。
- `photography`：摄影产出登记，用于折线图摄影线。上传页选择“摄影”时会自动追加一条（`id: "photo-<动态 id>"`、`momentId: "<动态 id>"`、`url: "photography/index.html#photo-<动态 id>"`、标题取照片说明）；手动登记仍可用。带 `momentId` 的自动产出与摄影动态的照片卡片在动态页去重，只渲染一张带照片的卡片。摄影页/首页展示读取 `moments.json` 中 `kind: "photography"` 的全部作品。

示例格式：

```json
{
  "blog": [
    { "id": "blog-2026-example", "publishedAt": "2026-12-18T09:00:00+08:00", "title": "文章标题", "url": "blog/文章路径/index.html" }
  ],
  "photography": [
    { "id": "photo-output-2026-example", "publishedAt": "2026-12-18T16:00:00+08:00", "title": "作品标题", "url": "photography/index.html" }
  ],
  "projectUpdates": [],
  "projectReleases": []
}
```

`id` 必须唯一，`publishedAt` 用带时区的 ISO 时间，`url` 用站内相对路径。项目、博客、摄影上传页会全自动写对应产出记录。当前实际状态：ToolsBox 已有 **6 张上传截图**和 **1 条普通项目更新产出**（无更新日志、无版本发布）；另有 **1 组摄影动态**（标题“北京 • 地坛&角楼”，4 张照片，2026-12-18 发布）以及已迁移补登记的 **1 条摄影产出**（`photo-m-mxt1nso9-6f343e`，`momentId: "m-mxt1nso9-6f343e"`），所以摄影页显示这 4 张照片、首页摄影区块预览其中 3 张、侧栏摄影统计为 4；动态只有“ToolsBox有新的更新”和带照片的“上传了新摄影”两张卡片，没有重复的摄影产出提示。折线图当天项目计数为 1、摄影计数为 1；博客产出、个人动态和留言目前为空。

## 七天规则

动态的可见窗口：发布当天为第 1 天，展示到第 7 天结束，按 Asia/Shanghai 时区在第 8 天 00:00 自动隐藏。构建时只输出仍在窗口内的条目，浏览器打开及停留期间也会按当前时间重新判断，搜索中的动态同样过期过滤。折线图按相同的最近 7 个自然日统计，但只读产出登记。过期动态及原始文件不会自动删除。

## 修改与检查

页面由 `build.mjs` 生成。样式在 `assets/site.css`、`assets/fonts.css`，公共交互与四语翻译在 `assets/site.js`，时间规则与折线图 SVG 在 `assets/timeline-core.js`，Markdown 引擎在 `render-markdown.mjs`。上传页是 `upload/index.html`、`assets/upload.css`、`assets/upload.js`。`preview.mjs` 提供仅本机可用的上传接口与静态预览；旧的 `studio/index.html` 只是跳转到上传页。

```powershell
node build.mjs
node verify.mjs
node timeline-core.test.mjs
node upload-content.test.mjs
node blog-content.test.mjs
node render-markdown.test.mjs
```

数据文件：`content/posts.json`（博客标题、摘要、日期、Markdown 文件路径，正文在 `content/posts/`）、`content/moments.json`（动态；其中 `kind: "photography"` 同时作为摄影页作品来源）、`content/projects.json`（项目、截图列表、Markdown 日志）、`content/outputs.json`（博客/项目/摄影产出登记）、`content/guestbook.json`（纯文本留言）。`timeline-core.test.mjs` 验证七天边界、摄影动态进入摄影页/首页与摄影搜索、自动摄影产出计入折线图且不重复渲染通知、产出链接文案、数字 0 的 Ō 字形与用户原始内容保留、页脚机翻提示；`upload-content.test.mjs` 用临时目录验证项目数据、截图 20 张上限、Markdown 更新日志渲染、纯文本预览与转义留言；`blog-content.test.mjs` 验证博客规范化、自动摘要、列表/首页/归档排序、Markdown 文章渲染、HTML 转义、日期/归档 Ō 字形与搜索索引。

## 公开发布前的上传页保护（尚未实现）

现在上传接口只绑定 `127.0.0.1`，并校验 Host/Origin；这只是本机预览保护，不是线上认证。GitHub Pages 线上只包含静态页面，**线上不能直接上传**；通过桌面快捷工具在本机上传，工具会自动提交并推送到线上。可选登录保护方案与取舍见项目交接文档，需先决定登录方式、内容存放位置（Git 提交还是服务端存储）再实现。

## GitHub Pages 自动发布

- 工作流：`.github/workflows/pages.yml`，推送到 `main` 或手动运行 `workflow_dispatch` 时触发。
- 流程先运行 `build.mjs`、`verify.mjs` 和全部测试，再把 `index.html`、`projects/`、`blog/`、`moments/`、`photography/`、`about/`、`contact/`、`guestbook/`、`assets/` 复制到 `_site`，移除仅供本地上传的 `upload.js/css`，写入 `.nojekyll` 后作为 Pages artifact 部署。
- 不进入 `_site` 的文件包括：`upload/`、`studio/`、`preview.mjs`、`build.mjs`、`tools/`、`content/`、测试、文档和 `.github/`。因此线上 `/upload/index.html`、`/preview.mjs`、`/content/posts.json` 等路径返回 404。
- 仓库已启用 Pages 的 GitHub Actions 部署源并要求 HTTPS。首次推送后工作流已成功完成。
