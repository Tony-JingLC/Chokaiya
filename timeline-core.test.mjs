import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import timeline from './assets/timeline-core.js';
import { build, buildFeed, normalizeMoments, normalizeOutputs, renderMoment } from './build.mjs';

const now = '2026-12-18T19:00:00+08:00';

// Seven-day visibility: an item stays visible through its seventh calendar day in Asia/Shanghai.
assert.equal(timeline.isVisibleAt('2026-12-12T00:00:00+08:00', now), true, 'start of the seventh day is visible');
assert.equal(timeline.isVisibleAt('2026-12-11T23:59:59+08:00', now), false, 'the day before the window is hidden');
assert.equal(timeline.isVisibleAt('2026-12-18T19:00:01+08:00', now), false, 'future items are hidden');
assert.equal(timeline.isVisibleAt('2026-12-18T23:59:59+08:00', now), false, 'future items stay hidden within the same day');
assert.equal(timeline.isVisibleAt('2026-12-12T09:00:00+08:00', '2026-12-18T23:59:59+08:00'), true, 'visible until the end of day seven');
assert.equal(timeline.isVisibleAt('2026-12-12T09:00:00+08:00', '2026-12-19T00:00:00+08:00'), false, 'hidden at midnight after day seven');
assert.equal(timeline.shanghaiDayKey('2026-12-11T16:00:00Z'), '2026-12-12', 'UTC input is bucketed in Asia/Shanghai');
assert.equal(new Date(timeline.expiresAt('2026-12-12T09:00:00+08:00')).toISOString(), '2026-12-18T16:00:00.000Z');

const rawMoments = {
  moments: [
    { id: 'status-1', kind: 'status', publishedAt: '2026-12-18T08:00:00+08:00', text: '今天整理了书桌。\n准备继续写代码。\n版本 2.0.0，保留数字 0。' },
    { id: 'photo-1', kind: 'photography', publishedAt: '2026-12-18T10:00:00+08:00', caption: '冬日的窗边', photos: [{ src: 'assets/moments/photo-1-01.png', alt: '窗边的光' }] },
    { id: 'old-photo', kind: 'photography', publishedAt: '2026-12-10T10:00:00+08:00', caption: '已过期', photos: [{ src: 'assets/moments/old.png', alt: '旧照片' }] }
  ]
};
const rawOutputs = {
  blog: [{ id: 'blog-1', publishedAt: '2026-12-17T09:00:00+08:00', title: '文化冲突解决方案', url: 'blog/cultural-conflict-solutions/index.html' }],
  photography: [
    { id: 'photo-output-1', publishedAt: '2026-12-15T11:00:00+08:00', title: '记录了一次日落', url: 'photography/index.html' },
    { id: 'photo-auto-1', publishedAt: '2026-12-18T10:00:00+08:00', title: '冬日的窗边', url: 'photography/index.html#photo-photo-1', momentId: 'photo-1' }
  ],
  projectUpdates: [{ id: 'update-1', publishedAt: '2026-12-16T12:00:00+08:00', project: 'ToolsBox', url: 'projects/toolsbox/index.html#changelog' }],
  projectReleases: [{ id: 'release-1', publishedAt: '2026-12-18T15:00:00+08:00', project: 'ToolsBox', version: '1.2.0', url: 'projects/toolsbox/index.html#changelog' }]
};
const moments = normalizeMoments(rawMoments);
const outputs = normalizeOutputs(rawOutputs);
const feed = buildFeed({ moments, outputs, now });

assert.deepEqual(feed.map(item => item.type), ['project-release', 'photography', 'status', 'blog', 'project-update', 'photography-output']);
assert.equal(feed.some(item => item.id === 'old-photo'), false, 'expired moments do not enter the feed');
assert.equal(outputs.find(output => output.id === 'photo-auto-1').momentId, 'photo-1', 'auto-registered photography outputs keep their source Moment link');
assert.equal(feed.some(item => item.id === 'photo-auto-1'), false, 'linked photography output does not duplicate the photo card in Moments');

const htmlFor = type => renderMoment(feed.find(item => item.type === type), '../');
const linkText = html => html.match(/<a class="moment-link[^"]*"[^>]*>([\s\S]*?)<\/a>/)?.[1].replace(/<[^>]+>/g, '').trim();

assert.equal(linkText(htmlFor('blog')), '文化冲突解决方案', 'blog links use the article title as their text');
assert.equal(linkText(htmlFor('project-update')), 'ToolsBox有新的更新', 'regular project updates use the update wording');
assert.equal(linkText(htmlFor('project-release')), 'ToolsBox发布了新的版本', 'version releases use the release wording');
assert.equal(linkText(htmlFor('photography')), '查看', 'photography links use the view wording');
assert.equal(linkText(htmlFor('photography-output')), '查看', 'registered photography output notices also use the view wording');
assert.match(htmlFor('photography-output'), /记录了一次日落/);

const photoHtml = htmlFor('photography');
assert.match(photoHtml, /上传了新摄影/);
assert.match(photoHtml, /<img src="\.\.\/assets\/moments\/photo-1-01\.png" alt="窗边的光"/);
assert.match(photoHtml, /data-lightbox/);
assert.match(htmlFor('project-release'), /class="version-tag"[^>]*>v1\.2\.0<\/span>/);
assert.match(htmlFor('status'), /今天整理了书桌。<br>准备继续写代码。/);

// The chart only uses registered output records. The photo upload itself registers an output
// (with momentId) so it counts once; it still does not turn the Moment record into chart data.
const chartOutputs = outputs.filter(output => timeline.isVisibleAt(output.publishedAt, now)).map(output => ({ type: output.type, publishedAt: output.publishedAt }));
const chart = timeline.buildChartData(chartOutputs, now);
assert.deepEqual(chart.days.map(day => day.key), ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
assert.deepEqual(chart.series.blog, [0, 0, 0, 0, 0, 1, 0]);
assert.deepEqual(chart.series.projects, [0, 0, 0, 0, 1, 0, 1]);
assert.deepEqual(chart.series.photography, [0, 0, 0, 1, 0, 0, 1], 'photography points come from the manual output and the auto-registered output for the Dec 18 upload');
assert.deepEqual(chart.totals, { blog: 1, projects: 2, photography: 2 });
assert.equal(chart.totalOutputs, 5);
assert.equal(chart.maxValue, 1);
assert.deepEqual(chart.scale.ticks, [0, 1]);

const labels = { recentOutputs: '近期产出', blog: '博客', projects: '项目', photography: '摄影', noRecentOutputs: '近 7 天暂无产出记录', chartAria: '近 7 天每日产出折线图，包含博客、项目和摄影。', day: '日期' };
const populatedSvg = timeline.renderOutputChartSvg(chart, labels);
assert.match(populatedSvg, /chart-series--blog/);
assert.match(populatedSvg, /chart-series--projects/);
assert.match(populatedSvg, /chart-series--photography/);
assert.doesNotMatch(populatedSvg, /chart-empty-label/);
assert.equal(timeline.stylizeZeros('2026-01-05 10:00'), '2Ō26-Ō1-Ō5 1Ō:ŌŌ', 'all digit zeros are replaced with the brand Ō glyph');
assert.doesNotMatch(populatedSvg, />0<\/text>/, 'visible chart tick labels never show a plain zero');
assert.match(populatedSvg, />Ō<\/text>/, 'the zero tick uses Ō');
assert.match(populatedSvg, /<title>博客 · 12\/12: Ō<\/title>/, 'chart point tooltips use Ō for zero values');
assert.match(populatedSvg, /<th scope="row" aria-label="2026-12-12">2Ō26-12-12<\/th>/, 'the accessible table displays stylized zeroes while keeping numeric aria labels');
assert.match(populatedSvg, /<td aria-label="0">Ō<\/td>/, 'zero table cells keep their numeric value for assistive technology');
const emptyChart = timeline.buildChartData([], now);
assert.match(timeline.renderOutputChartSvg(emptyChart, labels), /近 7 天暂无产出记录/);
assert.deepEqual(emptyChart.totals, { blog: 0, projects: 0, photography: 0 });

// A later view shifts the window: December 12 drops on December 19.
const nextDay = timeline.buildChartData(chartOutputs, '2026-12-19T00:00:00+08:00');
assert.deepEqual(nextDay.days.map(day => day.key), ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
assert.equal(nextDay.series.blog[0], 0);
assert.equal(timeline.isVisibleAt('2026-12-12T09:00:00+08:00', '2026-12-19T00:00:00+08:00'), false);

// Integration build with fixture content in a temporary directory:
// photography-typed Moments also build the permanent photography archive and homepage preview,
// while their feed cards still obey the seven-day Moments window and never count toward the chart.
const tempDir = await mkdtemp(join(tmpdir(), 'chokaiya-moments-test-'));
try {
  await build({ now, outDir: tempDir, data: { moments: rawMoments, outputs: rawOutputs }, quiet: true });
  const momentsHtml = await readFile(join(tempDir, 'moments/index.html'), 'utf8');
  const photographyHtml = await readFile(join(tempDir, 'photography/index.html'), 'utf8');
  const homeHtml = await readFile(join(tempDir, 'index.html'), 'utf8');
  const searchData = await readFile(join(tempDir, 'assets/search-data.js'), 'utf8');
  const activityData = await readFile(join(tempDir, 'assets/activity-data.js'), 'utf8');
  assert.match(momentsHtml, /冬日的窗边/);
  assert.match(momentsHtml, /assets\/moments\/photo-1-01\.png/);
  assert.match(momentsHtml, /文化冲突解决方案/);
  assert.match(momentsHtml, /ToolsBox有新的更新/);
  assert.match(momentsHtml, /ToolsBox发布了新的版本/);
  assert.match(momentsHtml, /版本 2\.0\.0，保留数字 0。/, 'uploaded Moments text keeps its literal zeros');
  assert.match(momentsHtml, /v1\.2\.0/, 'uploaded release version numbers keep their literal zeros');
  assert.match(momentsHtml, /2Ō26年12月18日 1Ō:ŌŌ/, 'UI timestamps on Moments use stylized zeros');
  assert.doesNotMatch(momentsHtml, /old-photo|assets\/moments\/old\.png/, 'expired content is absent from the built Moments page');
  assert.equal((momentsHtml.match(/上传了新摄影/g) || []).length, 2, 'auto-registered photography output is deduplicated: one rich photo card plus the separate manual output notice');
  assert.doesNotMatch(momentsHtml, /id="moment-photo-auto-1"/, 'linked output does not render a duplicate Moments card');
  assert.match(photographyHtml, /id="photo-photo-1"/, 'current photography Moment appears as an anchored work in the photography archive');
  assert.match(photographyHtml, /冬日的窗边/);
  assert.match(photographyHtml, /assets\/moments\/photo-1-01\.png/);
  assert.match(photographyHtml, /data-lightbox/);
  assert.match(photographyHtml, /id="photo-viewer"/, 'photography archive includes the shared lightbox viewer');
  assert.match(photographyHtml, /id="photo-old-photo"/, 'older photography works stay in the permanent archive');
  assert.match(photographyHtml, /assets\/moments\/old\.png/);
  assert.doesNotMatch(photographyHtml, /摄影作品尚未公开/);
  assert.match(photographyHtml, /ŌŌ2 \/ PHOTOS/, 'photo archive count keeps its leading-zero padding but uses stylized zeros');
  assert.match(photographyHtml, /SERIES Ō1/);
  assert.match(photographyHtml, /SERIES Ō2/);
  assert.match(photographyHtml, /2Ō26年12月18日 1Ō:ŌŌ/, 'photo work timestamp uses stylized zeros');
  assert.match(homeHtml, /class="home-photo-card"/, 'homepage photography block shows the latest uploaded work instead of its empty state');
  assert.match(homeHtml, /冬日的窗边/);
  assert.match(homeHtml, /assets\/moments\/photo-1-01\.png/);
  assert.doesNotMatch(homeHtml, /assets\/moments\/old\.png/, 'homepage only previews the newest photography work');
  assert.match(homeHtml, /id="photo-viewer"/, 'homepage photography preview can open the lightbox');
  assert.match(homeHtml, /<span data-i18n="photography">摄影<\/span><strong>2<\/strong>/, 'site overview counts uploaded photography photos');
  assert.match(homeHtml, /class="hero-kicker" data-i18n="heroLabel">个人网站 \/ 2Ō26</, 'hero year uses the stylized zero fallback');
  for (const key of ['blog', 'projects', 'photography']) {
    assert.match(homeHtml, new RegExp(`data-chart-total="${key}">${chart.totals[key]}<`));
  }
  assert.match(homeHtml, /class="chart-series chart-series--photography"/);
  assert.match(homeHtml, /class="chart-series chart-series--blog"/);
  assert.match(momentsHtml, /<span class="num">Ō4<\/span><span data-i18n="moments">动态<\/span>/, 'Moments is the fourth navigation item');
  assert.match(momentsHtml, /<span class="num">Ō5<\/span><span data-i18n="photography">摄影<\/span>/);
  assert.match(momentsHtml, /<span class="num">Ō6<\/span><span data-i18n="about">关于<\/span>/);
  const searchRecords = JSON.parse(searchData.replace(/^window\.CHOKAI_SEARCH=/, '').replace(/;\s*$/, ''));
  assert.equal(searchRecords.filter(record => record.type === 'moments').length, 1, 'text Moments keep their seven-day search entries');
  const photographyRecords = searchRecords.filter(record => record.type === 'photography');
  assert.equal(photographyRecords.length, 2, 'all photography works are indexed for photography search, including older ones');
  assert.ok(photographyRecords.every(record => !('expiresAt' in record)), 'photography archive search entries do not expire with Moments');
  assert.ok(photographyRecords.some(record => record.url === 'photography/index.html#photo-photo-1'));
  assert.ok(photographyRecords.some(record => record.url === 'photography/index.html#photo-old-photo'));
  assert.match(activityData, /"type":"photography-output"/);
  assert.doesNotMatch(activityData, /"type":"photography"/, 'photography Moments must not be embedded in chart data');
  assert.match(activityData, /"type":"project-release"/);
  const activityJson = JSON.parse(activityData.replace(/^window\.CHOKAI_ACTIVITY=/, '').replace(/;\s*$/, ''));
  assert.deepEqual(activityJson.outputs, chartOutputs, 'browser chart data contains only registered outputs, never Moments content');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

// Zero-only build: generated counters, empty chart ticks and archive numbers must
// use the stylized zero while user data remains unmodified.
const zeroTempDir = await mkdtemp(join(tmpdir(), 'chokaiya-zero-style-test-'));
try {
  const zeroData = {
    moments: { moments: [] },
    outputs: { blog: [], photography: [], projectUpdates: [], projectReleases: [] },
    projects: { projects: [] },
    posts: { posts: [] },
    guestbook: { messages: [] }
  };
  await build({ now, outDir: zeroTempDir, data: zeroData, quiet: true });
  const zeroHome = await readFile(join(zeroTempDir, 'index.html'), 'utf8');
  const zeroPhoto = await readFile(join(zeroTempDir, 'photography/index.html'), 'utf8');
  assert.match(zeroHome, /<span data-i18n="projects">项目<\/span><strong>Ō<\/strong>/, 'zero project counter is displayed as Ō');
  assert.match(zeroHome, /<span data-i18n="blog">博客<\/span><strong>Ō<\/strong>/);
  assert.match(zeroHome, /<span data-i18n="photography">摄影<\/span><strong>Ō<\/strong>/);
  assert.match(zeroHome, /<strong data-chart-total="blog">Ō<\/strong>/, 'zero chart legend totals use Ō');
  assert.match(zeroHome, /<strong data-chart-total="projects">Ō<\/strong>/);
  assert.match(zeroHome, /<strong data-chart-total="photography">Ō<\/strong>/);
  assert.match(zeroHome, /class="hero-kicker" data-i18n="heroLabel">个人网站 \/ 2Ō26</);
  assert.match(zeroHome, />Ō<\/text>/, 'empty chart zero tick uses Ō');
  assert.doesNotMatch(zeroHome, />0<\/text>/, 'zero-only home has no plain textual zero');
  assert.match(zeroPhoto, /ŌŌŌ \/ PHOTOS/, 'empty photo archive count uses three Ō glyphs');
  assert.doesNotMatch(zeroPhoto, />0+ \/ PHOTOS</, 'empty photo archive count no longer starts with plain zeros');
  const zeroScript = await readFile('assets/site.js', 'utf8');
  assert.match(zeroScript, /timelineCore\?\.stylizeZeros/, 'browser date formatting applies zero stylization');
  assert.match(zeroScript, /timelineCore\.stylizeZeros\(data\.totals\[key\]\)/, 'browser chart total refresh applies zero stylization');
} finally {
  await rm(zeroTempDir, { recursive: true, force: true });
}

// The machine-translation notice lives in the same footer row as © Chōkaiや.
// Only English, Japanese, and Korean define it; the Chinese interface stays silent.
const builtHome = await readFile('index.html', 'utf8');
assert.match(builtHome, /<div class="container footer-inner"><div class="footer-left">© <span lang="ja">Chōkaiや<\/span><\/div><p class="translation-note" data-translation-notice hidden><\/p><div class="footer-right">/);
const siteScript = await readFile('assets/site.js', 'utf8');
const notices = [...siteScript.matchAll(/machineTranslationNote:'([^']+)'/g)].map(match => match[1]);
assert.equal(notices.length, 3, 'only the three non-Chinese interfaces define a machine-translation notice');
assert.match(notices[0], /machine-translated version.*apologies/i);
assert.match(notices[1], /機械翻訳.*お願い申し上げます/);
assert.match(notices[2], /기계 번역.*부탁드립니다/);

console.log('Timeline, Moments, output-link, seven-day chart, and translation-notice checks passed.');
