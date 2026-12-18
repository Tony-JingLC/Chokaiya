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
- 中文、日文、韩文分别使用思源宋体对应语言版本，西文使用 Noto Serif，字体和许可都在 `assets/fonts/`。
- 英文、日文、韩文界面在页脚 © Chōkaiや 同一栏显示对应语言的敬语机翻提示；简体中文界面不显示。
- 博客内容由 `content/posts.json` 管理：示例文章仍读取原始 `content/posts/文化冲突解决方案.md`，构建时渲染为 HTML，原文未注明日期，归入“未注明日期”，不计入近期产出。上传的新文章会自动加入列表、归档、首页最新随笔和搜索。
- 关于页包含联系邮箱与留言板。留言由站主在上传页输入纯文本后公开。
- 摄影正式作品、ToolsBox 正式 APK/源码和友情链接尚待提供，相关位置保持真实空状态。

## 上传页：`upload/index.html`

只能在本机预览服务中使用。页内分四个标签页：**项目产出、博客、动态、留言板**。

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
- 目前上传页是新增文章，尚未提供编辑、删除或重排已有文章的界面；可直接编辑 `content/posts.json` 和对应 Markdown 文件。

### 动态

- **个人动态**：填写文字，可附带图片（JPG/PNG/GIF/WebP），不要求摄影格式。
- **摄影**：至少一张照片，显示为“上传了新摄影”并附“查看”大图链接。照片直接属于动态卡片，只保存在 `assets/moments/`，不进入摄影栏目。
- 每条动态最多 9 张图，单张不超过 10MB。发布后写入 `content/moments.json` 和 `assets/moments/`，然后打开动态页。
- **动态的任何内容都不计入折线图**：文字、附带图片、个人动态和“摄影”动态都不计入，包括当前上传页发布的全部内容。

### 留言板

- 输入可选昵称和留言正文即可发布，纯文本保存到 `content/guestbook.json` 并显示在关于页留言板；保留换行，但 **不解析 Markdown，也不渲染 HTML**，尖括号等会按文字转义显示。
- 留言没有七天限制，也没有分页或删除界面；目前可直接编辑 `content/guestbook.json` 管理。未填昵称时显示“访客”。

## 一键上传新的 HTML 网页

桌面上的 **「上传新网页」** 快捷方式（项目根目录的 `上传新网页.cmd` 是指向同一功能的启动文件）用于发布自己已有的完整 HTML 页面：

1. 双击「上传新网页」。
2. 在弹出的文件选择窗口中选择一个 `.html` 或 `.htm` 文件。
3. 脚本会自动复制文件、提交 Git、推送到 GitHub，并等待 GitHub Pages 上线；成功后会把网址复制到剪贴板并自动用浏览器打开。

- 页面保存在 `pages/<slug>/index.html`，访问地址是 `https://tony-jinglc.github.io/Chokaiya/pages/<slug>/`。
- `<slug>` 默认由文件名自动生成：英文字母、数字保留，其他字符变成连字符并转小写。文件名为 `index.html` 时使用所在文件夹名；中文等无法生成英文名的文件会使用 `page-年月日-时分秒`。
- 再次选择同名、同 slug 的文件会更新该页面；选择其他文件名会生成另一个页面。终端窗口会明确显示最终网址。
- **只会上传你选中的那一个 HTML 文件本身。** 如果 HTML 依赖同目录的 CSS、JS、图片等相对路径资源，目前不会被一起复制；请使用内嵌样式/脚本和在线资源，或把整套素材交给助手接入。CSS/JS 文件不会被当成 HTML 执行上传。
- 脚本实现：`上传新网页.cmd` 调用 `tools/publish-html.ps1`。脚本会检测本机 Clash 代理（7897 等端口）用于推送，失败时会保留窗口并提示；需要重新上传同名页面即可重试。
- 工作流的发布范围已加入 `pages/` 目录。上传任意 HTML 不会进入首页、博客、动态等既有栏目，也不会被首页搜索索引；除非以后在页面里添加指向它的链接。

## 近期产出折线图的数据来源

折线图只统计 `content/outputs.json` 中登记的产出记录，以及构建时仍在七天窗口内的那些记录：

- `blog`：文章产出，动态链接文字为文章标题。上传页发布博客时会自动追加；旧数据也可手动登记。
- `projectUpdates` / `projectReleases`：普通项目更新和版本发布。上传页发布项目时会自动追加，不需要手动复制。
- `photography`：单独的“摄影产出”登记，不会读取 `content/moments.json` 里的摄影动态。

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

`id` 必须唯一，`publishedAt` 用带时区的 ISO 时间，`url` 用站内相对路径。项目上传页和博客上传页会全自动写对应项目/博客产出记录；独立摄影产出仍需手动登记。目前所有真实数组均为空，所以正式页面的动态为空状态、折线图全为 0。动态条目会生成提示，但动态本身绝不作为图表数据；不要把动态内容手动写进 `outputs.json`。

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

数据文件：`content/posts.json`（博客标题、摘要、日期、Markdown 文件路径，正文在 `content/posts/`）、`content/moments.json`（动态）、`content/projects.json`（项目、截图列表、Markdown 日志）、`content/outputs.json`（博客/项目/独立摄影产出登记）、`content/guestbook.json`（纯文本留言）。`timeline-core.test.mjs` 验证七天边界、动态内容不计入折线图、产出链接文案与页脚机翻提示；`upload-content.test.mjs` 用临时目录验证项目数据、截图 20 张上限、Markdown 更新日志渲染、纯文本预览与转义留言；`blog-content.test.mjs` 验证博客规范化、自动摘要、列表/首页/归档排序、Markdown 文章渲染、HTML 转义与搜索索引。

## 公开发布前的上传页保护（尚未实现）

现在上传接口只绑定 `127.0.0.1`，并校验 Host/Origin；这只是本机预览保护，不是线上认证。GitHub Pages 线上只包含静态页面，**线上不能上传**；本地运行 `preview.mjs` 上传并重建后，提交并推送改动即可重新发布。可选方案与取舍见项目交接文档，需先决定登录方式、内容存放位置（Git 提交还是服务端存储）再实现。

## GitHub Pages 自动发布

- 工作流：`.github/workflows/pages.yml`，推送到 `main` 或手动运行 `workflow_dispatch` 时触发。
- 流程先运行 `build.mjs`、`verify.mjs` 和全部测试，再把 `index.html`、`projects/`、`blog/`、`moments/`、`photography/`、`about/`、`contact/`、`guestbook/`、`assets/`、`pages/` 复制到 `_site`，移除仅供本地上传的 `upload.js/css`，写入 `.nojekyll` 后作为 Pages artifact 部署。
- 不进入 `_site` 的文件包括：`upload/`、`studio/`、`preview.mjs`、`build.mjs`、`tools/`、`content/`、测试、文档和 `.github/`。因此线上 `/upload/index.html`、`/preview.mjs`、`/content/posts.json` 等路径返回 404。
- 仓库已启用 Pages 的 GitHub Actions 部署源并要求 HTTPS。首次推送后工作流已成功完成。
