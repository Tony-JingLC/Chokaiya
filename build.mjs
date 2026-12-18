import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderMarkdown } from './render-markdown.mjs';
import timeline from './assets/timeline-core.js';

const menuIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const searchIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>';
const globeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 2.7 4.5 5.7 4.5 9S15 18.3 12 21M12 3c-3 2.7-4.5 5.7-4.5 9S9 18.3 12 21"/></svg>';
const themeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const closeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
const toolIcon = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="4" width="10" height="10" rx="2"/><rect x="18" y="4" width="10" height="10" rx="2"/><rect x="4" y="18" width="10" height="10" rx="2"/><path d="M19 23h8m-4-4v8"/></svg>';
const publicEmail = 'JingLongChao319@outlook.com';

// Chinese fallback copy used in generated HTML. Browser-side translations live in assets/site.js.
const zhPatterns = {
  projectUpdate: '{name}有新的更新',
  projectRelease: '{name}发布了新的版本'
};
const zhChartLabels = {
  recentOutputs: '近期产出',
  blog: '博客',
  projects: '项目',
  photography: '摄影',
  noRecentOutputs: '近 7 天暂无产出记录',
  chartAria: '近 7 天每日产出折线图，包含博客、项目和摄影。',
  day: '日期'
};

const escapeHtml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const fillTemplate = (template, variables) => template.replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(variables, key) ? String(variables[key]) : match);

async function readJson(path, fallback) {
  try {
    return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new Error(`${path}: ${error.message}`);
  }
}

function isSafeLocalAsset(value) {
  return typeof value === 'string' && /^assets\/moments\/[A-Za-z0-9._/-]+$/.test(value) && !value.split('/').includes('..');
}

function normalizePhoto(photo, id) {
  if (!photo || typeof photo !== 'object') throw new Error(`动态 ${id} 的照片格式无效`);
  if (!isSafeLocalAsset(photo.src)) throw new Error(`动态 ${id} 的照片路径必须位于 assets/moments/ 下`);
  return {
    src: photo.src,
    alt: typeof photo.alt === 'string' ? photo.alt.trim() : ''
  };
}

export function normalizeMoments(document) {
  if (!document || !Array.isArray(document.moments)) throw new Error('content/moments.json 需要 moments 数组');
  return document.moments.map(raw => {
    const id = String(raw?.id || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) throw new Error('动态 id 只能包含字母、数字、点、下划线和连字符');
    if (typeof raw.publishedAt !== 'string' || !Number.isFinite(Date.parse(raw.publishedAt))) throw new Error(`动态 ${id} 的 publishedAt 无效`);
    if (raw.kind !== 'status' && raw.kind !== 'photography') throw new Error(`动态 ${id} 的 kind 只能是 status 或 photography`);
    const photos = Array.isArray(raw.photos) ? raw.photos.map(photo => normalizePhoto(photo, id)) : [];
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if (raw.kind === 'photography' && photos.length === 0) throw new Error(`摄影动态 ${id} 至少需要一张照片`);
    if (raw.kind === 'status' && !text && photos.length === 0) throw new Error(`动态 ${id} 需要文字或图片`);
    return {
      id,
      kind: raw.kind,
      publishedAt: new Date(raw.publishedAt).toISOString(),
      text: raw.kind === 'status' ? text : '',
      caption: raw.kind === 'photography' ? String(raw.caption || raw.text || '').trim() : '',
      photos
    };
  });
}

export function normalizeOutputs(document) {
  if (!document) throw new Error('无法读取 content/outputs.json');
  const outputs = [];
  const requireLocalUrl = (url, id) => {
    if (typeof url !== 'string' || !url || /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(url)) throw new Error(`产出 ${id} 的 url 必须是站内相对路径`);
    return url;
  };
  const add = (list, idPrefix, type, build) => {
    if (list === undefined) return;
    if (!Array.isArray(list)) throw new Error(`content/outputs.json 中的 ${idPrefix} 需要数组`);
    list.forEach((raw, index) => {
      const id = String(raw?.id || `${idPrefix}-${index + 1}`).trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) throw new Error(`产出 id 无效：${id}`);
      if (typeof raw.publishedAt !== 'string' || !Number.isFinite(Date.parse(raw.publishedAt))) throw new Error(`产出 ${id} 的 publishedAt 无效`);
      outputs.push(build(raw, id));
    });
  };
  add(document.blog, 'blog-output', 'blog', (raw, id) => {
    if (typeof raw.title !== 'string' || !raw.title.trim()) throw new Error(`博客产出 ${id} 需要 title`);
    return { id, type: 'blog', publishedAt: new Date(raw.publishedAt).toISOString(), title: raw.title.trim(), url: requireLocalUrl(raw.url, id) };
  });
  add(document.photography, 'photography-output', 'photography-output', (raw, id) => {
    const momentId = typeof raw.momentId === 'string' ? raw.momentId.trim() : '';
    if (momentId && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(momentId)) throw new Error(`摄影产出 ${id} 的 momentId 无效`);
    return {
      id, type: 'photography-output', publishedAt: new Date(raw.publishedAt).toISOString(),
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '摄影产出',
      url: requireLocalUrl(raw.url, id),
      ...(momentId ? { momentId } : {})
    };
  });
  add(document.projectUpdates, 'project-update', 'project-update', (raw, id) => {
    if (typeof raw.project !== 'string' || !raw.project.trim()) throw new Error(`项目产出 ${id} 需要 project`);
    return { id, type: 'project-update', publishedAt: new Date(raw.publishedAt).toISOString(), project: raw.project.trim(), url: requireLocalUrl(raw.url, id) };
  });
  add(document.projectReleases, 'project-release', 'project-release', (raw, id) => {
    if (typeof raw.project !== 'string' || !raw.project.trim()) throw new Error(`版本产出 ${id} 需要 project`);
    if (typeof raw.version !== 'string' || !raw.version.trim()) throw new Error(`版本产出 ${id} 需要 version`);
    return { id, type: 'project-release', publishedAt: new Date(raw.publishedAt).toISOString(), project: raw.project.trim(), version: raw.version.trim(), url: requireLocalUrl(raw.url, id) };
  });
  return outputs;
}

const projectStatusFallback = { inDevelopment: '开发中' };
const projectCategoryFallback = { mobileApp: '移动程序' };

function isSafeProjectAsset(value, projectId) {
  return typeof value === 'string'
    && value.startsWith(`assets/projects/${projectId}/`)
    && /^assets\/projects\/[A-Za-z0-9._/-]+$/.test(value)
    && !value.split('/').includes('..');
}

export function normalizeProjects(document) {
  if (!document || !Array.isArray(document.projects)) throw new Error('content/projects.json 需要 projects 数组');
  const seenIds = new Set();
  return document.projects.map(raw => {
    const id = String(raw?.id || '').trim();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`项目 id 只能使用小写字母、数字和连字符：${id}`);
    if (seenIds.has(id)) throw new Error(`项目 id 不能重复：${id}`);
    seenIds.add(id);
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) throw new Error(`项目 ${id} 需要 name`);
    const preview = typeof raw.preview === 'string' ? raw.preview.trim() : '';
    if (!preview) throw new Error(`项目 ${id} 需要 preview 预览文字`);
    const screenshots = Array.isArray(raw.screenshots) ? raw.screenshots.map((shot, index) => {
      if (!shot || !isSafeProjectAsset(shot.src, id)) throw new Error(`项目 ${id} 的截图路径必须位于 assets/projects/${id}/ 下`);
      return {
        src: shot.src,
        alt: typeof shot.alt === 'string' && shot.alt.trim() ? shot.alt.trim() : `${name} 截图 ${index + 1}`
      };
    }) : [];
    if (screenshots.length > 20) throw new Error(`项目 ${id} 最多保存 20 张截图`);
    const entryIds = new Set();
    const changelog = Array.isArray(raw.changelog) ? raw.changelog.map(entry => {
      const entryId = String(entry?.id || '').trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entryId)) throw new Error(`项目 ${id} 的更新日志 id 无效`);
      if (entryIds.has(entryId)) throw new Error(`项目 ${id} 的更新日志 id 不能重复：${entryId}`);
      entryIds.add(entryId);
      if (typeof entry.publishedAt !== 'string' || !Number.isFinite(Date.parse(entry.publishedAt))) throw new Error(`项目 ${id} 的更新日志 ${entryId} 的 publishedAt 无效`);
      if (typeof entry.markdown !== 'string' || !entry.markdown.trim()) throw new Error(`项目 ${id} 的更新日志 ${entryId} 需要 markdown 内容`);
      const version = typeof entry.version === 'string' ? entry.version.trim() : '';
      return {
        id: entryId,
        publishedAt: new Date(entry.publishedAt).toISOString(),
        ...(version ? { version } : {}),
        markdown: entry.markdown.replace(/\r\n?/g, '\n')
      };
    }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)) : [];
    const optionalText = value => typeof value === 'string' ? value.trim() : '';
    return {
      id,
      name,
      preview,
      previewKey: optionalText(raw.previewKey) || null,
      overview: optionalText(raw.overview) || preview,
      overviewKey: optionalText(raw.overviewKey) || null,
      statusKey: optionalText(raw.statusKey) || null,
      status: optionalText(raw.status) || (raw.statusKey ? projectStatusFallback[raw.statusKey] || '' : ''),
      platform: optionalText(raw.platform),
      categoryKey: optionalText(raw.categoryKey) || null,
      category: optionalText(raw.category),
      tag: optionalText(raw.tag),
      screenshots,
      changelog,
      createdAt: typeof raw.createdAt === 'string' && Number.isFinite(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : null,
      updatedAt: typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt)) ? new Date(raw.updatedAt).toISOString() : null
    };
  });
}

export function normalizePosts(document) {
  if (!document || !Array.isArray(document.posts)) throw new Error('content/posts.json 需要 posts 数组');
  const seenSlugs = new Set();
  return document.posts.map(raw => {
    const slug = String(raw?.slug || '').trim();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`博客 slug 只能使用小写字母、数字和连字符：${slug}`);
    if (seenSlugs.has(slug)) throw new Error(`博客 slug 不能重复：${slug}`);
    seenSlugs.add(slug);
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title) throw new Error(`博客 ${slug} 需要 title`);
    let publishedAt = null;
    if (raw.publishedAt !== null && raw.publishedAt !== undefined) {
      if (typeof raw.publishedAt !== 'string' || !Number.isFinite(Date.parse(raw.publishedAt))) throw new Error(`博客 ${slug} 的 publishedAt 无效`);
      publishedAt = new Date(raw.publishedAt).toISOString();
    }
    let markdown = null;
    let file = null;
    if (typeof raw.markdown === 'string') markdown = raw.markdown;
    else if (typeof raw.file === 'string' && raw.file.startsWith('content/posts/') && !raw.file.replaceAll('\\', '/').split('/').includes('..')) file = raw.file;
    else throw new Error(`博客 ${slug} 需要 markdown 内容或位于 content/posts/ 下的 Markdown 文件路径`);
    return {
      slug, title,
      summary: typeof raw.summary === 'string' ? raw.summary.trim() : '',
      publishedAt,
      file, markdown,
      original: Boolean(raw.original)
    };
  });
}

export function derivePostSummary(markdown) {
  const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let inFence = false;
  let firstParagraph = [];
  let fallback = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (!line) { if (firstParagraph.length) break; continue; }
    if (/^#{1,6}\s/.test(line) || /^\|/.test(line) || /^---+$/.test(line) || /^\s*([-*_]\s*){3,}$/.test(line)) {
      if (firstParagraph.length) break;
      continue;
    }
    const listItem = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (listItem) {
      if (firstParagraph.length) break;
      if (!fallback) fallback = listItem[1];
      continue;
    }
    firstParagraph.push(line.replace(/^>\s?/, ''));
  }
  let text = (firstParagraph.length ? firstParagraph.join(' ') : fallback || renderMarkdown(markdown).plainText);
  text = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > 140) text = text.slice(0, 140) + '…';
  return text;
}

export async function hydratePosts(posts) {
  return Promise.all(posts.map(async post => {
    let markdown = post.markdown !== null ? post.markdown : await readFile(post.file, 'utf8');
    markdown = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!markdown.trim()) throw new Error(`博客 ${post.slug} 的 Markdown 内容为空`);
    let summary = post.summary;
    if (!summary) summary = derivePostSummary(markdown) || post.title;
    return { ...post, markdown, summary };
  }));
}

export function normalizeGuestbook(document) {
  if (!document || !Array.isArray(document.messages)) throw new Error('content/guestbook.json 需要 messages 数组');
  const seenIds = new Set();
  return document.messages.map(raw => {
    const id = String(raw?.id || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) throw new Error(`留言 id 无效：${id}`);
    if (seenIds.has(id)) throw new Error(`留言 id 不能重复：${id}`);
    seenIds.add(id);
    if (typeof raw.publishedAt !== 'string' || !Number.isFinite(Date.parse(raw.publishedAt))) throw new Error(`留言 ${id} 的 publishedAt 无效`);
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if (!text) throw new Error(`留言 ${id} 需要正文`);
    const author = typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim() : '访客';
    return { id, author, text, publishedAt: new Date(raw.publishedAt).toISOString() };
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export function buildFeed({ moments, outputs, now }) {
  const feed = [];
  const visibleMomentIds = new Set();
  for (const moment of moments) {
    if (!timeline.isVisibleAt(moment.publishedAt, now)) continue;
    visibleMomentIds.add(moment.id);
    feed.push({
      ...moment,
      type: moment.kind === 'photography' ? 'photography' : 'status',
      timestamp: timeline.toMs(moment.publishedAt)
    });
  }
  for (const output of outputs) {
    if (!timeline.isVisibleAt(output.publishedAt, now)) continue;
    // A photography upload already has a rich photo card in Moments. Its
    // automatically registered output still counts toward the chart, but
    // must not add a second duplicate "上传了新摄影" notice beside it.
    if (output.type === 'photography-output' && output.momentId && visibleMomentIds.has(output.momentId)) continue;
    feed.push({ ...output, timestamp: timeline.toMs(output.publishedAt) });
  }
  feed.sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id));
  return feed;
}

function formatZhDateTime(value) {
  const date = new Date(timeline.toMs(value) + 8 * 60 * 60 * 1000);
  const pad = number => String(number).padStart(2, '0');
  return timeline.stylizeZeros(`${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日 ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`);
}

function renderPhotos(photos, root, caption) {
  if (!photos.length) return '';
  const links = photos.map((photo, index) => {
    const source = root + photo.src;
    const alt = escapeHtml(photo.alt || (caption ? `${caption}（${index + 1}）` : ''));
    return `<a class="moment-photo" href="${escapeHtml(source)}" data-lightbox data-caption="${escapeHtml(caption)}" data-photo-alt="${alt}"><img src="${escapeHtml(source)}" alt="${alt}" decoding="async"></a>`;
  }).join('');
  return `<div class="moment-photos" data-photo-count="${photos.length}">${links}</div>`;
}

export function renderMoment(item, root) {
  const publishedAttr = escapeHtml(item.publishedAt);
  const expiresAttr = escapeHtml(new Date(timeline.expiresAt(item.publishedAt)).toISOString());
  const kindLabels = { status: ['momentStatus', '个人动态'], photography: ['photography', '摄影'], 'photography-output': ['photography', '摄影'], blog: ['blog', '博客'], 'project-update': ['projects', '项目'], 'project-release': ['projects', '项目'] };
  const [kindKey, kindLabel] = kindLabels[item.type];
  let body = '';
  let footer = '';
  if (item.type === 'status') {
    body = `${item.text ? `<p class="moment-text">${escapeHtml(item.text).replaceAll('\n', '<br>')}</p>` : ''}${renderPhotos(item.photos, root, item.text)}`;
  } else if (item.type === 'photography') {
    const first = item.photos[0];
    const caption = item.caption || '';
    body = `<p class="moment-action" data-i18n="photoUploaded">上传了新摄影</p>${caption ? `<p class="moment-caption">${escapeHtml(caption)}</p>` : ''}${renderPhotos(item.photos, root, caption)}`;
    footer = `<footer class="moment-foot"><a class="moment-link" href="${escapeHtml(root + first.src)}" data-lightbox data-caption="${escapeHtml(caption)}" data-photo-alt="${escapeHtml(first.alt || caption)}" data-i18n="view">查看</a></footer>`;
  } else if (item.type === 'photography-output') {
    body = `<p class="moment-action" data-i18n="photoUploaded">上传了新摄影</p>${item.title ? `<p class="moment-caption">${escapeHtml(item.title)}</p>` : ''}`;
    footer = `<footer class="moment-foot"><a class="moment-link" href="${escapeHtml(root + item.url)}" data-i18n="view">查看</a></footer>`;
  } else if (item.type === 'blog') {
    body = `<p class="moment-action" data-i18n="blogPublished">发布了新博客</p>`;
    footer = `<footer class="moment-foot"><a class="moment-link moment-link--title" href="${escapeHtml(root + item.url)}"><span lang="zh-CN">${escapeHtml(item.title)}</span></a><span class="moment-link-arrow" aria-hidden="true">↗</span></footer>`;
  } else if (item.type === 'project-update' || item.type === 'project-release') {
    const patternKey = item.type === 'project-update' ? 'projectUpdatePattern' : 'projectReleasePattern';
    const pattern = item.type === 'project-update' ? zhPatterns.projectUpdate : zhPatterns.projectRelease;
    const vars = escapeHtml(JSON.stringify({ name: item.project }));
    const version = item.type === 'project-release' ? `<span class="version-tag" translate="no">${escapeHtml(/^v/i.test(item.version) ? item.version : 'v' + item.version)}</span>` : '';
    footer = `<footer class="moment-foot">${version}<a class="moment-link" href="${escapeHtml(root + item.url)}" data-i18n="${patternKey}" data-i18n-vars="${vars}">${escapeHtml(fillTemplate(pattern, { name: item.project }))}</a></footer>`;
  }
  return `<article class="moment-card moment-card--${item.type}" id="moment-${escapeHtml(item.id)}" data-moment data-moment-type="${item.type}" data-published-at="${publishedAttr}" data-expires-at="${expiresAttr}">
  <header class="moment-head"><span class="moment-avatar" aria-hidden="true">C</span><div class="moment-by"><strong class="moment-author">Chōkai</strong><time datetime="${publishedAttr}" data-format-time>${formatZhDateTime(item.publishedAt)}</time></div><span class="moment-kind" data-i18n="${kindKey}">${kindLabel}</span></header>
  <div class="moment-body">${body}</div>${footer ? `\n  ${footer}` : ''}
</article>`;
}

const zhLede = '记录最近七天的个人动态，以及博客、项目和摄影的新产出。';

const photoViewerDialog = () => `<dialog class="photo-viewer" id="photo-viewer" aria-labelledby="photo-viewer-title"><div class="photo-viewer-bar"><h2 id="photo-viewer-title" data-i18n="photoPreview">照片预览</h2><button class="icon-btn" type="button" data-close-photo aria-label="关闭照片预览" data-i18n-aria="closePhoto">${closeIcon}</button></div><figure class="photo-viewer-figure"><img id="photo-viewer-image" alt=""><figcaption id="photo-viewer-caption"></figcaption></figure></dialog>`;

function momentsPage(feed, now) {
  const cards = feed.map(item => renderMoment(item, '../')).join('\n');
  const emptyHidden = feed.length ? ' hidden' : '';
  return `<section class="page-head moments-head"><div class="container"><span class="eyebrow">Ō4 / MOMENTS</span><div class="moments-heading"><div><h1 data-i18n="moments">动态</h1><p class="lede" data-i18n="momentsIntro">${zhLede}</p></div><a class="button upload-entry" href="../upload/" data-local-only hidden data-i18n="openUpload">上传内容</a></div></div></section>
<section class="page-content moments-content"><div class="container">
  <div class="moments-toolbar"><span class="moments-window"><span class="window-dot" aria-hidden="true"></span><span data-i18n="lastSevenDays">近 7 天</span></span><span class="moments-rule" data-i18n="momentsRule">仅展示最近 7 天的内容</span></div>
  <div class="moments-feed" id="moments-feed" aria-live="polite">${cards}</div>
  <div class="moments-empty" data-moments-empty${emptyHidden}><div><h2 data-i18n="momentsEmptyTitle">最近七天还没有动态</h2><p data-i18n="momentsEmptyDesc">新的个人动态和产出会显示在这里。</p></div><span class="empty-mark" aria-hidden="true">∅</span></div>
  ${photoViewerDialog()}
</div></section>`;
}

const plainTextHtml = text => escapeHtml(text).replaceAll('\n', '<br>');
const versionLabel = value => escapeHtml(/^v/i.test(value) ? value : 'v' + value);

export function renderProjectCard(project, href) {
  const status = project.statusKey
    ? `<span class="status" data-i18n="${escapeHtml(project.statusKey)}">${escapeHtml(project.status || projectStatusFallback[project.statusKey] || '')}</span>`
    : project.status ? `<span class="status">${escapeHtml(project.status)}</span>` : '';
  const preview = project.previewKey
    ? `<p data-i18n="${escapeHtml(project.previewKey)}">${escapeHtml(project.preview)}</p>`
    : `<p data-user-content>${escapeHtml(project.preview)}</p>`;
  const meta = [];
  if (project.platform) meta.push(escapeHtml(project.platform));
  if (project.categoryKey) meta.push(`<span data-i18n="${escapeHtml(project.categoryKey)}">${escapeHtml(project.category || projectCategoryFallback[project.categoryKey] || '')}</span>`);
  else if (project.category) meta.push(escapeHtml(project.category));
  const metaHtml = meta.length ? meta.join(' · ') : '<span data-i18n="projects">项目</span>';
  return `<a class="project-card" href="${escapeHtml(href)}"><div class="card-top"><span class="project-icon">${toolIcon}</span>${status}</div><h3>${escapeHtml(project.name)}</h3>${preview}<div class="card-bottom"><span>${metaHtml}</span><span class="card-arrow" aria-hidden="true">↗</span></div></a>`;
}

export function sortPosts(posts) {
  return [...posts].sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : -Infinity;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : -Infinity;
    if (aTime !== bTime) return bTime - aTime;
    return a.title.localeCompare(b.title, 'zh-CN');
  });
}

export function renderPostCard(post, href) {
  const meta = post.publishedAt
    ? `<time class="post-card-type" datetime="${escapeHtml(post.publishedAt)}" data-format-time>${formatZhDateTime(post.publishedAt)}</time>`
    : '<span class="post-card-type" data-i18n="originalChinese">中文原文</span>';
  return `<a class="post-card" href="${escapeHtml(href)}">${meta}<h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.summary)}</p><span class="post-card-link" data-i18n="readArticle">阅读全文 ↗</span></a>`;
}

export function renderBlogArchive(posts) {
  const dated = posts.filter(post => post.publishedAt);
  const undated = posts.filter(post => !post.publishedAt);
  const groups = new Map();
  for (const post of dated) {
    const year = timeline.shanghaiDayKey(post.publishedAt).slice(0, 4);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(post);
  }
  const entry = post => `<a class="archive-entry" href="../${escapeHtml(post.slug)}/"><span>${escapeHtml(post.title)}</span><span aria-hidden="true">↗</span></a>`;
  const parts = [];
  for (const [year, list] of groups) parts.push(`<h2 class="archive-year">${escapeHtml(timeline.stylizeZeros(year))}</h2>\n${list.map(entry).join('\n')}`);
  if (undated.length) parts.push(`<h2 class="archive-year" data-i18n="undated">未注明日期</h2>\n${undated.map(entry).join('\n')}`);
  return parts.join('\n');
}

export function renderBlogArticle(post) {
  const rendered = renderMarkdown(post.markdown);
  const meta = [
    post.original ? '<span data-i18n="originalChinese">中文原文</span>' : '<span data-i18n="blog">博客</span>',
    post.publishedAt ? `<time datetime="${escapeHtml(post.publishedAt)}" data-format-time>${formatZhDateTime(post.publishedAt)}</time>` : '<span data-i18n="undated">未注明日期</span>'
  ].join('');
  const eyebrow = post.original ? 'ARTICLE / ZH-CN' : 'ARTICLE';
  return `<section class="page-head article-head"><div class="container"><div class="breadcrumb"><a href="../../" data-i18n="home">首页</a><span>/</span><a href="../" data-i18n="blog">博客</a><span>/</span><span>${escapeHtml(post.title)}</span></div><span class="eyebrow">${eyebrow}</span><h1 data-user-content>${escapeHtml(post.title)}</h1><p class="lede" data-user-content>${escapeHtml(post.summary)}</p><div class="article-meta">${meta}</div></div></section><div class="container article-layout"><article class="article-body" data-user-content>${rendered.html}<div class="article-end"><a class="text-link" href="../" data-i18n="backBlog">← 返回博客</a></div></article>${rendered.toc}</div>`;
}

function renderChangelogMarkdown(markdown, entryId) {
  return renderMarkdown(markdown).html.replace(/id="section-(\d+)"/g, (match, number) => `id="changelog-${entryId}-section-${number}"`);
}

export function renderProjectDetail(project) {
  const root = '../../';
  const status = project.statusKey
    ? `<dd data-i18n="${escapeHtml(project.statusKey)}">${escapeHtml(project.status || projectStatusFallback[project.statusKey] || '')}</dd>`
    : `<dd>${escapeHtml(project.status || '—')}</dd>`;
  const lede = project.previewKey
    ? `<p class="lede" data-i18n="${escapeHtml(project.previewKey)}">${escapeHtml(project.preview)}</p>`
    : `<p class="lede" data-user-content>${plainTextHtml(project.preview)}</p>`;
  const overview = project.overviewKey
    ? `<p data-i18n="${escapeHtml(project.overviewKey)}">${escapeHtml(project.overview)}</p>`
    : `<p data-user-content>${plainTextHtml(project.overview)}</p>`;
  const shots = project.screenshots.length
    ? `<div class="project-gallery" data-photo-count="${project.screenshots.length}">${project.screenshots.map(shot => `<a class="project-shot" href="${escapeHtml(root + shot.src)}" data-lightbox data-caption="${escapeHtml(project.name)}" data-photo-alt="${escapeHtml(shot.alt)}"><img src="${escapeHtml(root + shot.src)}" alt="${escapeHtml(shot.alt)}" decoding="async"></a>`).join('')}</div>`
    : '<p data-i18n="screenshotsPending">暂无公开截图。</p>';
  const changelog = project.changelog.length
    ? `<div class="changelog-list">${project.changelog.map(entry => `<article class="changelog-entry" id="changelog-${escapeHtml(entry.id)}"><header class="changelog-entry-head"><time datetime="${escapeHtml(entry.publishedAt)}" data-format-time>${formatZhDateTime(entry.publishedAt)}</time>${entry.version ? `<span class="version-tag" translate="no">${versionLabel(entry.version)}</span>` : ''}</header><div class="article-body changelog-body" data-user-content>${renderChangelogMarkdown(entry.markdown, entry.id)}</div></article>`).join('')}</div>`
    : '<p data-i18n="changelogPending">尚未发布版本记录。</p>';
  const asideFields = [];
  if (project.platform) asideFields.push(`<div><dt data-i18n="platform">平台</dt><dd>${escapeHtml(project.platform)}</dd></div>`);
  if (project.statusKey || project.status) asideFields.push(`<div><dt data-i18n="status">状态</dt>${status}</div>`);
  if (project.categoryKey) asideFields.push(`<div><dt data-i18n="category">分类</dt><dd data-i18n="${escapeHtml(project.categoryKey)}">${escapeHtml(project.category || projectCategoryFallback[project.categoryKey] || '')}</dd></div>`);
  else if (project.category) asideFields.push(`<div><dt data-i18n="category">分类</dt><dd>${escapeHtml(project.category)}</dd></div>`);
  if (project.tag) asideFields.push(`<div><dt data-i18n="tag">标签</dt><dd>${escapeHtml(project.tag)}</dd></div>`);
  const isToolsBox = project.id === 'toolsbox';
  const actions = isToolsBox ? `<div class="detail-actions"><span class="disabled-action" data-i18n="downloadPending">下载暂未提供</span><span class="disabled-action" data-i18n="sourcePending">源码暂未提供</span></div><p class="note-line" data-i18n="resourceNote">图标是通用占位图形，不代表正式应用图标。</p>` : '';
  const eyebrow = `PROJECT${project.platform ? ' / ' + escapeHtml(project.platform.toUpperCase()) : ''}`;
  return `<section class="page-head"><div class="container"><div class="breadcrumb"><a href="../../" data-i18n="home">首页</a><span>/</span><a href="../" data-i18n="projects">项目</a><span>/</span><span>${escapeHtml(project.name)}</span></div><span class="eyebrow">${eyebrow}</span><h1 data-user-content>${escapeHtml(project.name)}</h1>${lede}</div></section><section class="page-content"><div class="container project-detail"><div class="detail-main"><h2 data-i18n="overview">项目概览</h2>${overview}<div class="detail-section" id="screenshots"><h3 data-i18n="screenshots">截图</h3>${shots}</div><div class="detail-section" id="changelog"><h3 data-i18n="changelog">更新日志</h3>${changelog}</div></div><aside class="detail-aside" aria-label="项目资料"><dl>${asideFields.join('')}</dl>${actions}</aside></div></section>${project.screenshots.length ? photoViewerDialog() : ''}`;
}

export function renderGuestbook(messages) {
  if (!messages.length) return '<p class="guestbook-empty" data-i18n="noMessagesTitle">这里还没有留言</p>';
  return `<div class="guestbook-list">${messages.map(message => `<article class="guestbook-message" id="guestbook-${escapeHtml(message.id)}"><header class="guestbook-message-head"><strong data-user-content>${escapeHtml(message.author)}</strong><time datetime="${escapeHtml(message.publishedAt)}" data-format-time>${formatZhDateTime(message.publishedAt)}</time></header><p data-user-content>${plainTextHtml(message.text)}</p></article>`).join('')}</div>`;
}

function renderOutputWidget(chartData) {
  const legend = timeline.SERIES.map(key => `<span class="chart-legend-item"><i class="chart-dot chart-dot--${key}" aria-hidden="true"></i><span data-i18n="${key}">${zhChartLabels[key]}</span><strong data-chart-total="${key}">${timeline.stylizeZeros(chartData.totals[key])}</strong></span>`).join('');
  return `<section class="side-widget output-widget" aria-labelledby="output-widget-title"><div class="output-widget-head"><h2 id="output-widget-title" data-i18n="recentOutputs">近期产出</h2><span class="chart-period" data-i18n="lastSevenDays">近 7 天</span></div><div class="chart-legend" aria-label="图例" data-i18n-aria="chartLegend">${legend}</div><div class="chart-visual" id="output-chart" data-chart>${timeline.renderOutputChartSvg(chartData, zhChartLabels)}</div></section>`;
}

function shell({ depth, page, title, content, description }) {
  const root = '../'.repeat(depth) || './';
  const link = path => root + path;
  const nav = [
    ['Ō1', 'home', '', '首页'], ['Ō2', 'projects', 'projects/', '项目'], ['Ō3', 'blog', 'blog/', '博客'],
    ['Ō4', 'moments', 'moments/', '动态'], ['Ō5', 'photography', 'photography/', '摄影'], ['Ō6', 'about', 'about/', '关于']
  ];
  const navLinks = nav.map(([num, key, path, label]) => `<a href="${link(path)}" ${page === key ? 'aria-current="page"' : ''}><span class="num">${num}</span><span data-i18n="${key}">${label}</span></a>`).join('');
  return `<!doctype html>
<html lang="zh-CN" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="description" content="${escapeHtml(description)}"><title>${escapeHtml(title)} - Chōkaiya</title><link rel="icon" href="${link('assets/favicon.svg')}" type="image/svg+xml"><link rel="preload" href="${link('assets/fonts/NotoSerif-Variable.woff2')}" as="font" type="font/woff2" crossorigin><link rel="preload" href="${link('assets/fonts/ChokaiSerifCN-VF.ttf.woff2')}" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${link('assets/site.css')}"><link rel="stylesheet" href="${link('assets/fonts.css')}"><script>try{let t=localStorage.getItem('chokai-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;else document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{}</script><script src="${link('assets/search-data.js')}" defer></script><script src="${link('assets/timeline-core.js')}" defer></script><script src="${link('assets/activity-data.js')}" defer></script><script src="${link('assets/site.js')}" defer></script></head>
<body data-page="${page}" data-root="${root}"><a class="skip-link" href="#main" data-i18n="skip">跳到正文</a>
<header class="site-header"><div class="header-inner"><div class="header-left"><button class="icon-btn" id="menu-open" type="button" aria-label="打开导航" aria-haspopup="dialog" aria-controls="nav-drawer" data-i18n-aria="openNav">${menuIcon}</button><a class="brand" href="${link('')}" aria-label="Chōkaiya 首页">Ch<span class="long-o">ō</span>kaiya</a></div><div class="header-actions"><button class="icon-btn" id="search-open" type="button" aria-label="搜索" aria-haspopup="dialog" aria-controls="search-dialog" data-i18n-aria="search">${searchIcon}</button><details class="header-menu" id="language-menu"><summary class="icon-btn" aria-label="选择语言" data-i18n-aria="language">${globeIcon}</summary><div class="menu-panel"><span class="menu-title" data-i18n="language">语言</span><button type="button" lang="zh-CN" data-lang="zh-CN">简体中文</button><button type="button" lang="en" data-lang="en">English</button><button type="button" lang="ja" data-lang="ja">日本語</button><button type="button" lang="ko" data-lang="ko">한국어</button></div></details><details class="header-menu" id="theme-menu"><summary class="icon-btn" aria-label="选择主题" data-i18n-aria="theme">${themeIcon}</summary><div class="menu-panel"><span class="menu-title" data-i18n="theme">主题</span><button type="button" data-theme-choice="system" data-i18n="system">跟随系统</button><button type="button" data-theme-choice="light" data-i18n="light">浅色</button><button type="button" data-theme-choice="dark" data-i18n="dark">深色</button></div></details></div></div></header>
<noscript><nav class="container" aria-label="导航" style="padding:12px 0;display:flex;gap:16px;flex-wrap:wrap">${nav.map(([, , path, label]) => `<a href="${link(path)}">${label}</a>`).join('')}</nav></noscript>
<dialog class="drawer" id="nav-drawer" aria-label="导航"><div class="drawer-head"><a class="brand" href="${link('')}">Ch<span class="long-o">ō</span>kaiya</a><button class="icon-btn" type="button" data-close="nav-drawer" aria-label="关闭导航" data-i18n-aria="closeNav">${closeIcon}</button></div><nav class="drawer-nav" aria-label="主导航">${navLinks}</nav><div class="drawer-foot">© <span lang="ja">Chōkaiや</span></div></dialog>
<dialog class="search-dialog" id="search-dialog" aria-labelledby="search-title"><div class="search-head"><h2 id="search-title" data-i18n="search">搜索</h2><button class="icon-btn" type="button" data-close="search-dialog" aria-label="关闭搜索" data-i18n-aria="closeSearch">${closeIcon}</button></div><div class="search-body"><div class="search-controls"><input id="search-input" type="search" autocomplete="off" placeholder="搜索公开内容" aria-label="搜索公开内容" data-i18n-placeholder="searchPlaceholder" data-i18n-aria="searchPlaceholder"><select id="search-scope" aria-label="搜索范围" data-i18n-aria="searchScope"><option value="all" data-i18n="all">全部</option><option value="projects" data-i18n="projects">项目</option><option value="blog" data-i18n="blog">博客</option><option value="moments" data-i18n="moments">动态</option><option value="photography" data-i18n="photography">摄影</option></select></div><div class="search-results" id="search-results" aria-live="polite"></div></div></dialog>
<main id="main">${content}</main>
<footer class="site-footer"><div class="container footer-inner"><div class="footer-left">© <span lang="ja">Chōkaiや</span></div><p class="translation-note" data-translation-notice hidden></p><div class="footer-right"><a href="${link('about/')}" data-i18n="about">关于</a></div></div></footer><button class="back-to-top" id="back-to-top" type="button" aria-label="返回顶部" data-i18n-aria="backTop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 14 7-7 7 7M12 7v12"/></svg></button></body></html>`;
}

const emptyPhotos = `<div class="empty-panel"><div><h3 data-i18n="noPhotosTitle">还没有摄影作品</h3><p data-i18n="noPhotos">在“动态”里选择“摄影”并发布后，照片会显示在这里。</p></div><span class="empty-mark" aria-hidden="true">∅</span></div>`;

function photographySource(photo, work, index) {
  return photo.alt || (work.caption ? `${work.caption}（${index + 1}）` : `摄影作品 ${index + 1}`);
}

function renderPhotographyPage(works) {
  if (!works.length) {
    return `<section class="page-head"><div class="container"><span class="eyebrow">Ō3 / PHOTOGRAPHY</span><h1 data-i18n="photography">摄影</h1><p class="lede" data-i18n="photoIntro">按发布时间整理的摄影作品。</p></div></section><section class="page-content"><div class="container photo-page"><div class="photo-stage"><span class="eyebrow">ŌŌŌ / PHOTOS</span><div><h2 data-i18n="noPhotosTitle">还没有摄影作品</h2><p data-i18n="noPhotos">在“动态”里选择“摄影”并发布后，照片会显示在这里。</p></div></div><div class="photo-contact"><p data-i18n="originalContact">如需原图，请联系我。</p><a class="text-link" href="../about/index.html#contact" data-i18n="contact">联系</a></div></div></section>`;
  }
  const totalPhotos = works.reduce((count, work) => count + work.photos.length, 0);
  const workCards = works.map((work, workIndex) => {
    const caption = work.caption || '';
    const photos = work.photos.map((photo, index) => {
      const source = `../${photo.src}`;
      const alt = photographySource(photo, work, index);
      return `<a class="photo-work-shot" href="${escapeHtml(source)}" data-lightbox data-caption="${escapeHtml(caption)}" data-photo-alt="${escapeHtml(alt)}"><img src="${escapeHtml(source)}" alt="${escapeHtml(alt)}" loading="${index < 2 ? 'eager' : 'lazy'}" decoding="async"></a>`;
    }).join('');
    return `<article class="photo-work" id="photo-${escapeHtml(work.id)}">
  <header class="photo-work-head"><div><span class="eyebrow">SERIES ${timeline.stylizeZeros(String(workIndex + 1).padStart(2, '0'))}</span>${caption ? `<h2 data-user-content>${escapeHtml(caption)}</h2>` : `<h2 data-i18n="photography">摄影</h2>`}</div><time datetime="${escapeHtml(work.publishedAt)}" data-format-time>${formatZhDateTime(work.publishedAt)}</time></header>
  <div class="photo-gallery" data-photo-count="${work.photos.length}">${photos}</div>
</article>`;
  }).join('\n');
  return `<section class="page-head"><div class="container"><span class="eyebrow">Ō3 / PHOTOGRAPHY</span><h1 data-i18n="photography">摄影</h1><p class="lede" data-i18n="photoIntro">按发布时间整理的摄影作品。</p></div></section><section class="page-content"><div class="container photo-page"><div class="photo-archive-head"><span class="eyebrow">${timeline.stylizeZeros(String(totalPhotos).padStart(3, '0'))} / PHOTOS</span></div><div class="photo-work-list">${workCards}</div><div class="photo-contact"><p data-i18n="originalContact">如需原图，请联系我。</p><a class="text-link" href="../about/index.html#contact" data-i18n="contact">联系</a></div></div></section>${photoViewerDialog()}`;
}

function renderHomePhotography(works) {
  if (!works.length) return { html:emptyPhotos, viewer:'' };
  const latest = works[0];
  const caption = latest.caption || '';
  const previewPhotos = latest.photos.slice(0, 3);
  const photos = previewPhotos.map((photo, index) => {
    const source = `./${photo.src}`;
    const alt = photographySource(photo, latest, index);
    return `<a class="home-photo-shot" href="${escapeHtml(source)}" data-lightbox data-caption="${escapeHtml(caption)}" data-photo-alt="${escapeHtml(alt)}"><img src="${escapeHtml(source)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async"></a>`;
  }).join('');
  const title = caption ? `<strong data-user-content>${escapeHtml(caption)}</strong>` : `<strong data-i18n="photography">摄影</strong>`;
  return {
    html:`<article class="home-photo-card"><div class="home-photo-grid" data-photo-count="${previewPhotos.length}">${photos}</div><div class="home-photo-foot"><div>${title}<time datetime="${escapeHtml(latest.publishedAt)}" data-format-time>${formatZhDateTime(latest.publishedAt)}</time></div><a class="text-link" href="photography/index.html#photo-${escapeHtml(latest.id)}" data-i18n="viewAll">查看全部 ↗</a></div></article>`,
    viewer:photoViewerDialog()
  };
}

export async function build(options = {}) {
  const now = options.now ? new Date(options.now) : new Date();
  if (!Number.isFinite(now.getTime())) throw new Error('构建时间无效');
  const outDir = options.outDir || process.cwd();
  const momentsSource = options.data?.moments ?? await readJson('content/moments.json', { moments: [] });
  const outputsSource = options.data?.outputs ?? await readJson('content/outputs.json', { blog: [], photography: [], projectUpdates: [], projectReleases: [] });
  const projectsSource = options.data?.projects ?? await readJson('content/projects.json', { projects: [] });
  const guestbookSource = options.data?.guestbook ?? await readJson('content/guestbook.json', { messages: [] });
  const postsSource = options.data?.posts ?? await readJson('content/posts.json', { posts: [] });
  const moments = normalizeMoments(momentsSource);
  const outputs = normalizeOutputs(outputsSource);
  const projects = normalizeProjects(projectsSource);
  const messages = normalizeGuestbook(guestbookSource);
  const posts = sortPosts(await hydratePosts(normalizePosts(postsSource)));
  const allIds = new Set();
  for (const entry of [...moments, ...outputs]) {
    if (allIds.has(entry.id)) throw new Error(`动态与产出 id 不能重复：${entry.id}`);
    allIds.add(entry.id);
  }
  const feed = buildFeed({ moments, outputs, now });
  // Photography pages are an archive, not a seven-day feed: every photo work
  // uploaded through Moments → Photography stays visible there until deleted.
  const photographyWorks = moments
    .filter(moment => moment.kind === 'photography')
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.id.localeCompare(a.id));
  const photographyPhotoCount = photographyWorks.reduce((count, work) => count + work.photos.length, 0);
  const homePhotography = renderHomePhotography(photographyWorks);
  // Only registered output records count toward the chart. Nothing posted to Moments does.
  const activityOutputs = outputs.filter(output => timeline.isVisibleAt(output.publishedAt, now)).map(output => ({ type: output.type, publishedAt: output.publishedAt }));
  const chartData = timeline.buildChartData(activityOutputs, now);
  const projectCardsHome = projects.map(project => renderProjectCard(project, `projects/${project.id}/`)).join('');
  const projectCardsList = projects.map(project => renderProjectCard(project, `${project.id}/`)).join('');
  const postCardsHome = posts.length ? renderPostCard(posts[0], `blog/${posts[0].slug}/`) : '<div class="empty-panel"><div><h3 data-i18n="noPostsTitle">随笔还在准备中</h3><p data-i18n="noPosts">目前没有公开文章。发布后会在这里显示。</p></div><span class="empty-mark" aria-hidden="true">∅</span></div>';
  const postCardsList = posts.length ? posts.map(post => renderPostCard(post, `${post.slug}/`)).join('\n') : '<div class="empty-panel"><div><h3 data-i18n="noPostsTitle">随笔还在准备中</h3><p data-i18n="noPosts">目前没有公开文章。发布后会在这里显示。</p></div><span class="empty-mark" aria-hidden="true">∅</span></div>';

  const homeSidebar = `<aside class="home-sidebar" aria-label="站点侧栏" data-i18n-aria="siteSidebar">
  <section class="side-widget"><span class="eyebrow">CHŌKAIYA / INDEX</span><h2 data-i18n="siteOverview">站点概况</h2>
    <div class="stat-row"><span data-i18n="projects">项目</span><strong>${timeline.stylizeZeros(projects.length)}</strong></div><div class="stat-track stat-projects"><span style="width:${projects.length ? 100 : 0}%"></span></div>
    <div class="stat-row"><span data-i18n="blog">博客</span><strong>${timeline.stylizeZeros(posts.length)}</strong></div><div class="stat-track stat-blog"><span style="width:${posts.length ? 100 : 0}%"></span></div>
    <div class="stat-row"><span data-i18n="photography">摄影</span><strong>${timeline.stylizeZeros(photographyPhotoCount)}</strong></div><div class="stat-track stat-photography"><span style="width:${photographyPhotoCount ? 100 : 0}%"></span></div>
  </section>
  ${renderOutputWidget(chartData)}
  <section class="side-widget"><h2 data-i18n="quickLinks">快捷入口</h2><nav class="side-links" aria-label="快捷入口" data-i18n-aria="quickLinks"><a href="blog/archive/"><span data-i18n="archive">归档</span><span aria-hidden="true">↗</span></a><a href="about/"><span data-i18n="about">关于</span><span aria-hidden="true">↗</span></a></nav></section>
  <section class="side-widget side-friends"><h2 data-i18n="friendLinks">友情链接</h2><p data-i18n="friendsPending">还没有添加友情链接。</p></section>
</aside>`;

  const pages = [
    { path:'index.html', depth:0, page:'home', title:'首页', description:'Chōkaiya 的个人网站，收录项目、随笔与摄影。', content:`
    <section class="hero"><div class="container hero-inner"><span class="hero-kicker" data-i18n="heroLabel">个人网站 / 2Ō26</span><h1>Chōkaiya</h1><div class="hero-rule"></div></div></section>
    <div class="container home-overview"><div class="home-main">
      <section class="home-block home-projects"><div class="section-head"><div><span class="eyebrow">Ō1 / <span data-i18n="projects">项目</span></span><h2 data-i18n="projects">项目</h2></div><a class="text-link" href="projects/" data-i18n="viewAll">查看全部 ↗</a></div><div class="project-grid">${projectCardsHome}</div></section>
      <section class="home-block home-blog"><div class="section-head"><div><span class="eyebrow">Ō2 / <span data-i18n="blog">博客</span></span><h2 data-i18n="latestPosts">最新随笔</h2></div><a class="text-link" href="blog/" data-i18n="viewAll">查看全部 ↗</a></div>${postCardsHome}</section>
      <section class="home-block home-photography"><div class="section-head"><div><span class="eyebrow">Ō3 / <span data-i18n="photography">摄影</span></span><h2 data-i18n="photography">摄影</h2></div><a class="text-link" href="photography/" data-i18n="viewAll">查看全部 ↗</a></div>${homePhotography.html}</section>
    </div>${homeSidebar}
    </div>${homePhotography.viewer}` },
    { path:'projects/index.html', depth:1, page:'projects', title:'项目', description:'Chōkaiya 的项目。', content:`<section class="page-head"><div class="container"><span class="eyebrow">Ō1 / PROJECTS</span><h1 data-i18n="projects">项目</h1><p class="lede" data-i18n="projectsIntro">正在制作和维护的作品。</p></div></section><section class="page-content projects-page"><div class="container"><div class="filter-bar" aria-label="项目分类"><span class="filter-label" data-i18n="category">分类</span><button class="filter-chip is-active" type="button" data-filter="all" aria-pressed="true" data-i18n="all">全部</button><button class="filter-chip" type="button" data-filter="mobile" aria-pressed="false" data-i18n="mobileApp">移动程序</button></div><div class="project-grid" id="project-grid">${projectCardsList}</div></div></section>` },
    ...projects.map(project => ({ path:`projects/${project.id}/index.html`, depth:2, page:'projects', title:project.name, description:project.preview, content:renderProjectDetail(project) })),
    { path:'blog/index.html', depth:1, page:'blog', title:'博客', description:'Chōkaiya 的随笔。', content:`<section class="page-head"><div class="container"><span class="eyebrow">Ō2 / BLOG</span><h1 data-i18n="blog">博客</h1><p class="lede" data-i18n="blogIntro">文章与随笔，按发布顺序排列。</p></div></section><section class="page-content"><div class="container"><div class="listing-head"><span data-i18n="allPosts">全部文章</span><a class="text-link" href="archive/" data-i18n="archive">归档 ↗</a></div>${postCardsList}</div></section>` },
    { path:'blog/archive/index.html', depth:2, page:'blog', title:'归档', description:'Chōkaiya 的文章归档。', content:`<section class="page-head"><div class="container"><div class="breadcrumb"><a href="../../" data-i18n="home">首页</a><span>/</span><a href="../" data-i18n="blog">博客</a><span>/</span><span data-i18n="archive">归档</span></div><span class="eyebrow">ARCHIVE</span><h1 data-i18n="archive">归档</h1></div></section><section class="page-content"><div class="container">${renderBlogArchive(posts)}</div></section>` },
    ...posts.map(post => ({ path:`blog/${post.slug}/index.html`, depth:2, page:'blog', title:post.title, description:post.summary, content:renderBlogArticle(post) })),
    { path:'moments/index.html', depth:1, page:'moments', title:'动态', description:'Chōkai 最近七天的个人动态与博客、项目、摄影产出。', content:momentsPage(feed, now) },
    { path:'photography/index.html', depth:1, page:'photography', title:'摄影', description:'Chōkaiya 的摄影作品。', content:renderPhotographyPage(photographyWorks) },
    {
      path: 'about/index.html',
      depth: 1,
      page: 'about',
      title: '关于',
      description: 'Chōkai 的个人页',
      content: `
      <section class="page-head">
        <div class="container">
          <h1 data-i18n="about">关于</h1>
          <p class="lede" data-i18n="aboutIntro">Chōkai 的个人页</p>
        </div>
      </section>
      <div class="page-content">
        <div class="container contact-page about-sections">
          <section class="contact-card" id="contact" aria-labelledby="contact-title">
            <h2 id="contact-title" data-i18n="contact">联系</h2>
            <strong class="contact-address">${publicEmail}</strong>
            <button class="button" id="copy-email" type="button" data-email="${publicEmail}" data-i18n="copyEmail">复制邮箱</button>
          </section>
          <section class="contact-card" id="guestbook" aria-labelledby="guestbook-title">
            <h2 id="guestbook-title" data-i18n="guestbook">留言板</h2>
            <p data-i18n="guestbookInstructions">欢迎通过邮件留言。如希望公开展示，请注明可展示的昵称和内容。</p>
            <a class="text-link" href="#contact" data-i18n="openEmail">查看联系邮箱</a>
            ${renderGuestbook(messages)}
          </section>
        </div>
      </div>`
    }
  ];

  const searchRecords = [];
  for (const project of projects) {
    const changelogText = project.changelog.map(entry => renderMarkdown(entry.markdown).plainText).join(' ');
    searchRecords.push({
      type: 'projects', title: project.name, url: `projects/${project.id}/index.html`,
      excerpt: project.preview, ...(project.previewKey ? { i18nExcerpt: project.previewKey } : {}),
      text: [project.name, project.preview, project.overview, project.platform, project.category, project.tag, changelogText, project.id === 'toolsbox' ? 'Android 工具 小工具 アプリ ツール 도구' : ''].join(' ')
    });
  }
  for (const post of posts) {
    searchRecords.push({ type:'blog', title:post.title, url:`blog/${post.slug}/index.html`, excerpt:post.summary, text:renderMarkdown(post.markdown).plainText });
  }
  for (const item of feed) {
    if (item.type !== 'status') continue;
    const excerpt = item.text.replace(/\s+/g, ' ').trim();
    const titleText = excerpt || '动态';
    searchRecords.push({
      type: 'moments',
      title: titleText.length > 34 ? titleText.slice(0, 34) + '…' : titleText,
      url: `moments/index.html#moment-${item.id}`,
      excerpt: excerpt.length > 140 ? excerpt.slice(0, 140) + '…' : excerpt,
      text: [excerpt, ...item.photos.map(photo => photo.alt)].join(' '),
      expiresAt: timeline.expiresAt(item.publishedAt)
    });
  }
  for (const work of photographyWorks) {
    const excerpt = [work.caption, ...work.photos.map(photo => photo.alt)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const titleText = excerpt || '上传了新摄影';
    searchRecords.push({
      type: 'photography',
      title: titleText.length > 34 ? titleText.slice(0, 34) + '…' : titleText,
      url: `photography/index.html#photo-${work.id}`,
      excerpt: excerpt.length > 140 ? excerpt.slice(0, 140) + '…' : excerpt,
      text: ['上传了新摄影 摄影 照片', excerpt, ...work.photos.map(photo => photo.alt)].join(' ')
    });
  }
  await mkdir(join(outDir, 'assets'), { recursive: true });
  await writeFile(join(outDir, 'assets', 'search-data.js'), `window.CHOKAI_SEARCH=${JSON.stringify(searchRecords)};\n`, 'utf8');
  await writeFile(join(outDir, 'assets', 'activity-data.js'), `window.CHOKAI_ACTIVITY=${JSON.stringify({ generatedAt: now.toISOString(), outputs: activityOutputs })};\n`, 'utf8');

  const explicitFileLinks = html => html.replace(/href="([^"]+)"/g, (match, url) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(url) || !url.endsWith('/')) return match;
    return `href="${url}index.html"`;
  });

  for (const page of pages) {
    const fullPath = join(outDir, page.path);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, explicitFileLinks(shell(page)), 'utf8');
  }

  for (const section of ['contact', 'guestbook']) {
    const target = `../about/index.html#${section}`;
    const label = section === 'contact' ? '联系' : '留言板';
    await mkdir(join(outDir, section), { recursive: true });
    await writeFile(join(outDir, section, 'index.html'), `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0; url=${target}">
  <title>${label} - Chōkaiya</title>
</head>
<body><a href="${target}">在关于页查看${label}</a></body>
</html>
`, 'utf8');
  }
  if (!options.quiet) console.log(`Generated ${pages.length} HTML pages and 2 redirects. Recent feed: ${feed.length} item(s), chart outputs: ${chartData.totalOutputs}.`);
  return { feed, chartData, projects, messages, posts, activityOutputs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await build();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
