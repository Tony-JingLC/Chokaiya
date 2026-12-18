import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, hydratePosts, normalizePosts, sortPosts } from './build.mjs';

// Tests use their own fixture posts so they stay stable when the real site
// publishes, renames, or deletes articles.
const realDocument = JSON.parse((await readFile('content/posts.json', 'utf8')).replace(/^\uFEFF/, ''));
assert.ok(Array.isArray(realDocument.posts), 'content/posts.json exposes a posts array for the live site');

assert.throws(() => normalizePosts({ posts: [{ slug: 'Bad Slug', title: 'x', markdown: '# x' }] }), /slug/);
assert.throws(() => normalizePosts({ posts: [{ slug: 'ok', title: 'x' }] }), /markdown/);
assert.throws(() => normalizePosts({ posts: [{ slug: 'same', title: 'a', markdown: 'a' }, { slug: 'same', title: 'b', markdown: 'b' }] }), /不能重复/);

const rawPosts = {
  posts: [
    {
      slug: 'hello-chokaiya',
      title: '你好，这里是 Chōkaiya',
      summary: '',
      publishedAt: null,
      original: true,
      markdown: '# 这里会放些什么\n\n- 项目\n- 博客\n- 摄影\n'
    },
    {
      slug: 'winter-reading-notes',
      title: '冬日读书笔记',
      summary: '',
      publishedAt: '2026-12-18T10:30:00+08:00',
      markdown: '## 小标题\n\n**粗体** 内容与 `行内代码`。\n\n版本 1.0.0 保留数字 0。\n\n- 第一项\n- 第二项\n\n> 一段引用\n\n<script>window.__x=1</script>\n'
    },
    {
      slug: 'older-spring-note',
      title: '更早的春天随笔',
      summary: '手写的旧文章摘要。',
      publishedAt: '2025-01-05T09:00:00+08:00',
      markdown: '# 旧文章\n\n这是更早的一篇文章。\n'
    }
  ]
};
const posts = sortPosts(await hydratePosts(normalizePosts(rawPosts)));
assert.deepEqual(posts.map(post => post.slug), ['winter-reading-notes', 'older-spring-note', 'hello-chokaiya'], 'dated posts are newest first, then undated originals');
assert.ok(posts[0].summary.length > 0 && posts[0].summary.length <= 141 && posts[0].summary.includes('粗体'), 'blank summary is generated from Markdown plain text');
assert.equal(posts[1].summary, '手写的旧文章摘要。', 'typed summary is kept as plain text');
assert.equal(posts[2].publishedAt, null);

const tempDir = await mkdtemp(join(tmpdir(), 'chokaiya-blog-test-'));
try {
  await build({ now:'2026-12-18T20:00:00+08:00', outDir:tempDir, data:{ posts:rawPosts }, quiet:true });
  const homeHtml = await readFile(join(tempDir, 'index.html'), 'utf8');
  const listHtml = await readFile(join(tempDir, 'blog/index.html'), 'utf8');
  const archiveHtml = await readFile(join(tempDir, 'blog/archive/index.html'), 'utf8');
  const newArticleHtml = await readFile(join(tempDir, 'blog/winter-reading-notes/index.html'), 'utf8');
  const olderArticleHtml = await readFile(join(tempDir, 'blog/older-spring-note/index.html'), 'utf8');
  const sampleArticleHtml = await readFile(join(tempDir, 'blog/hello-chokaiya/index.html'), 'utf8');
  const searchData = await readFile(join(tempDir, 'assets/search-data.js'), 'utf8');

  const homeBlog = homeHtml.match(/<section class="home-block home-blog">[\s\S]*?<\/section>/)[0];
  assert.match(homeBlog, /href="blog\/winter-reading-notes\/index\.html"/, 'latest dated upload is featured on the homepage');
  assert.match(homeBlog, /<h3>冬日读书笔记<\/h3>/);
  assert.doesNotMatch(homeBlog, /更早的春天随笔|你好，这里是 Chōkaiya/, 'homepage shows only the latest post');

  const newestIndex = listHtml.indexOf('winter-reading-notes/index.html');
  const olderIndex = listHtml.indexOf('older-spring-note/index.html');
  const sampleIndex = listHtml.indexOf('hello-chokaiya/index.html');
  assert.ok(newestIndex > 0 && olderIndex > newestIndex && sampleIndex > olderIndex, 'blog list is ordered newest dated first, sample undated last');
  assert.match(listHtml, /<time class="post-card-type" datetime="2026-12-18T02:30:00\.000Z" data-format-time>2Ō26年12月18日 1Ō:3Ō<\/time>/, 'new post card shows its zero-stylized publication date while datetime stays numeric');
  assert.match(listHtml, /<h3>冬日读书笔记<\/h3><p>[^<]*粗体[^<]*<\/p>/, 'list card uses the auto-generated plain-text summary');
  assert.match(listHtml, /更早的春天随笔[\s\S]*手写的旧文章摘要。/);
  assert.match(listHtml, /<span class="post-card-type" data-i18n="originalChinese">中文原文<\/span><h3>你好，这里是 Chōkaiya<\/h3>/, 'original sample keeps its Chinese-original label');

  assert.ok(archiveHtml.indexOf('class="archive-year">2Ō26</h2>') < archiveHtml.indexOf('class="archive-year">2Ō25</h2>'), 'archive groups dated posts by year newest first and stylizes zero in year labels');
  assert.ok(archiveHtml.indexOf('class="archive-year">2Ō25</h2>') < archiveHtml.indexOf('data-i18n="undated">未注明日期</h2>'), 'undated sample is archived after dated posts');
  for (const slug of ['winter-reading-notes', 'older-spring-note', 'hello-chokaiya']) {
    assert.match(archiveHtml, new RegExp(`href="\\.\\./${slug}/index\\.html"`), `archive links ${slug}`);
  }

  const newHead = newArticleHtml.match(/<section class="page-head article-head">[\s\S]*?<\/section>/)[0];
  assert.match(newHead, /<h1 data-user-content>冬日读书笔记<\/h1>/);
  assert.match(newHead, /<p class="lede" data-user-content>[^<]*粗体[^<]*<\/p>/);
  assert.match(newHead, /<span data-i18n="blog">博客<\/span><time datetime="2026-12-18T02:30:00\.000Z" data-format-time>/);
  assert.doesNotMatch(newHead, /未注明日期|originalChinese/);
  assert.match(newArticleHtml, /<article class="article-body" data-user-content><h3 id="section-1">小标题<\/h3>/, 'uploaded Markdown heading is rendered by the Markdown engine');
  assert.match(newArticleHtml, /<strong>粗体<\/strong> 内容与 <code>行内代码<\/code>/);
  assert.match(newArticleHtml, /<ul><li>第一项<\/li><li>第二项<\/li><\/ul>/);
  assert.match(newArticleHtml, /<blockquote><p>一段引用<\/p><\/blockquote>/);
  assert.match(newArticleHtml, /&lt;script&gt;window\.__x=1&lt;\/script&gt;/);
  assert.doesNotMatch(newArticleHtml, /<script>window\.__x=1<\/script>/, 'raw HTML in uploaded Markdown is escaped');
  assert.match(newArticleHtml, /版本 1\.0\.0 保留数字 0。/, 'uploaded article text keeps its literal zeros unchanged');
  assert.match(olderArticleHtml, /<h1 data-user-content>更早的春天随笔<\/h1>/);
  assert.match(sampleArticleHtml, /<span data-i18n="originalChinese">中文原文<\/span><span data-i18n="undated">未注明日期<\/span>/);
  assert.match(sampleArticleHtml, /<h2 id="section-1">这里会放些什么<\/h2>/, 'opening post renders from its Markdown file');

  const records = JSON.parse(searchData.replace(/^window\.CHOKAI_SEARCH=/, '').replace(/;\s*$/, ''));
  const newRecord = records.find(record => record.type === 'blog' && record.url === 'blog/winter-reading-notes/index.html');
  assert.ok(newRecord, 'uploaded post is added to search records');
  assert.equal(newRecord.title, '冬日读书笔记');
  assert.ok(newRecord.excerpt.includes('粗体'));
  assert.match(newRecord.text, /内容与 行内代码/);
  assert.ok(records.some(record => record.type === 'blog' && record.url === 'blog/hello-chokaiya/index.html'), 'opening post is searchable');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

console.log('Blog data, ordering, archive, Markdown article rendering, and search checks passed.');
