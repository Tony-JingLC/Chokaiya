import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, normalizeGuestbook, normalizeProjects, renderProjectDetail } from './build.mjs';

const now = '2026-12-18T19:00:00+08:00';
const rawProjects = {
  projects: [
    {
      id: 'toolsbox', name: 'ToolsBox', preview: '轻量级安卓本地小工具集合，欢迎提出优秀灵感。', previewKey: 'toolsSummary',
      overview: 'ToolsBox 是一组面向 Android 的本地小工具。', overviewKey: 'toolsOverview',
      statusKey: 'inDevelopment', platform: 'Android', categoryKey: 'mobileApp', tag: 'Android', screenshots: [], changelog: []
    },
    {
      id: 'demo-project', name: '演示项目 <测试>',
      preview: '**纯文本** 预览\n第二行 <script>alert(1)</script>',
      screenshots: [{ src: 'assets/projects/demo-project/shot-01.png', alt: '主界面截图' }],
      changelog: [
        { id: 'u-old', publishedAt: '2026-12-17T12:00:00+08:00', markdown: '### 小更新\n\n普通段落。' },
        { id: 'u-new', publishedAt: '2026-12-18T12:00:00+08:00', version: '2.0.0', markdown: '## 更新亮点\n\n- **重要** 修复\n- 支持 `Markdown`\n\n> 引用文字\n\n| 项目 | 状态 |\n| --- | --- |\n| 渲染 | 正常 |\n' }
      ]
    }
  ]
};
const rawGuestbook = {
  messages: [
    { id: 'g-old', author: '', publishedAt: '2026-12-17T13:00:00+08:00', text: '第二条留言' },
    { id: 'g-new', author: '访客甲', publishedAt: '2026-12-18T13:00:00+08:00', text: '你好 **这里不加粗**\n<script>alert(1)</script>' }
  ]
};

// Screenshot count is capped at 20 per project.
const screenshotFixture = count => Array.from({ length: count }, (_, index) => ({ src: `assets/projects/cap/shot-${index}.png`, alt: '' }));
assert.equal(normalizeProjects({ projects: [{ id: 'cap', name: 'Cap', preview: '预览', screenshots: screenshotFixture(20) }] })[0].screenshots.length, 20);
assert.throws(() => normalizeProjects({ projects: [{ id: 'cap', name: 'Cap', preview: '预览', screenshots: screenshotFixture(21) }] }), /最多保存 20 张截图/);
assert.equal(normalizeGuestbook({ messages: [{ id: 'g-anon', author: '', text: '纯文本', publishedAt: now }] })[0].author, '访客');

const projects = normalizeProjects(rawProjects);
const demo = projects.find(project => project.id === 'demo-project');
assert.deepEqual(demo.changelog.map(entry => entry.id), ['u-new', 'u-old'], 'changelog is newest first');

const detailHtml = renderProjectDetail(demo);
const headHtml = detailHtml.match(/<section class="page-head">[\s\S]*?<\/section>/)[0];
assert.match(headHtml, /\*\*纯文本\*\* 预览<br>第二行 &lt;script&gt;alert\(1\)&lt;\/script&gt;/, 'project preview is plain text with line breaks');
assert.doesNotMatch(headHtml, /<strong>纯文本<\/strong>|<script>alert/, 'project preview is neither Markdown nor raw HTML');
assert.match(detailHtml, /<img src="\.\.\/\.\.\/assets\/projects\/demo-project\/shot-01\.png" alt="主界面截图"/);
assert.match(detailHtml, /id="photo-viewer"/, 'project screenshots open in the lightbox');

const changelogHtml = detailHtml.slice(detailHtml.indexOf('id="changelog"'));
assert.match(changelogHtml, /<span class="version-tag" translate="no">v2\.0\.0<\/span>/);
assert.match(changelogHtml, /<div class="article-body changelog-body"[^>]*><h3 id="changelog-u-new-section-1">更新亮点<\/h3>/, 'changelog Markdown headings are rendered by the Markdown engine');
assert.match(changelogHtml, /<strong>重要<\/strong>/);
assert.match(changelogHtml, /<code>Markdown<\/code>/);
assert.match(changelogHtml, /<blockquote><p>引用文字<\/p><\/blockquote>/);
assert.match(changelogHtml, /<table><thead><tr><th>项目<\/th><th>状态<\/th><\/tr><\/thead>/);
assert.match(changelogHtml, /<h4 id="changelog-u-old-section-1">小更新<\/h4>/);
assert.ok(changelogHtml.indexOf('v2.0.0') < changelogHtml.indexOf('小更新'), 'newest changelog entry appears first');

const tempDir = await mkdtemp(join(tmpdir(), 'chokaiya-upload-test-'));
try {
  await mkdir(join(tempDir, 'assets/projects/demo-project'), { recursive: true });
  await writeFile(join(tempDir, 'assets/projects/demo-project/shot-01.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await build({ now, outDir: tempDir, data: { projects: rawProjects, guestbook: rawGuestbook }, quiet: true });

  const homeHtml = await readFile(join(tempDir, 'index.html'), 'utf8');
  const listHtml = await readFile(join(tempDir, 'projects/index.html'), 'utf8');
  const builtDetail = await readFile(join(tempDir, 'projects/demo-project/index.html'), 'utf8');
  const aboutHtml = await readFile(join(tempDir, 'about/index.html'), 'utf8');
  const searchData = await readFile(join(tempDir, 'assets/search-data.js'), 'utf8');

  assert.match(homeHtml, /data-i18n="projects">项目<\/span><strong>2<\/strong>/, 'home project count follows projects.json');
  assert.match(homeHtml, /href="projects\/demo-project\/index\.html"/);
  assert.match(listHtml, /href="demo-project\/index\.html"/);
  assert.match(listHtml, /\*\*纯文本\*\* 预览/);
  assert.match(builtDetail, /<h3 id="changelog-u-new-section-1">更新亮点<\/h3>/);
  assert.match(builtDetail, /<img src="\.\.\/\.\.\/assets\/projects\/demo-project\/shot-01\.png"/);
  assert.match(searchData, /"title":"演示项目 <测试>"/);
  assert.match(searchData, /"url":"projects\/demo-project\/index\.html"/);
  assert.match(searchData, /演示项目 <测试>.*\*\*纯文本\*\* 预览/);

  // Guestbook entries are plain text: Markdown markers stay literal, HTML is escaped, news is first.
  const guestbookHtml = aboutHtml.match(/<div class="guestbook-list">[\s\S]*?<\/div>\s*<\/section>/) [0];
  assert.match(guestbookHtml, /你好 \*\*这里不加粗\*\*<br>&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(guestbookHtml, /<strong>这里不加粗<\/strong>|<em>|<script>alert/);
  assert.match(guestbookHtml, /<strong data-user-content>访客甲<\/strong>/);
  assert.match(guestbookHtml, /<strong data-user-content>访客<\/strong>/, 'empty guestbook author falls back to 访客');
  assert.ok(guestbookHtml.indexOf('访客甲') < guestbookHtml.indexOf('第二条留言'), 'newest guestbook message appears first');
  assert.doesNotMatch(aboutHtml, /data-i18n="noMessagesTitle"/, 'empty state is not rendered when messages exist');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

console.log('Project upload data, screenshot limit, Markdown changelog, plain-text preview and guestbook checks passed.');
