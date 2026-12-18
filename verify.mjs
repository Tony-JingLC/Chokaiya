import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

const projectDocument = JSON.parse((await readFile('content/projects.json', 'utf8')).replace(/^\uFEFF/, ''));
const projectPages = (projectDocument.projects || []).map(project => `projects/${project.id}/index.html`);
const postDocument = JSON.parse((await readFile('content/posts.json', 'utf8')).replace(/^\uFEFF/, ''));
const postPages = (postDocument.posts || []).map(post => `blog/${post.slug}/index.html`);
const pages = ['index.html', 'projects/index.html', ...projectPages, 'blog/index.html', 'blog/archive/index.html', ...postPages, 'moments/index.html', 'photography/index.html', 'about/index.html'];
const redirects = ['contact/index.html', 'guestbook/index.html', 'studio/index.html'];
const uploadPages = ['upload/index.html'];
const errors = [];
const allIds = new Set([...pages, ...redirects, ...uploadPages]);

for (const page of allIds) {
  const html = await readFile(page, 'utf8');
  if (html.includes('mailto:')) errors.push(`${page}: direct email link`);
  for (const [, attr, value] of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
    if (/^(?:mailto:|https?:|#|data:)/.test(value)) continue;
    if (attr === 'href' && value.endsWith('/')) errors.push(`${page}: directory link ${value}`);
    const [path, fragment] = value.split('#');
    const target = resolve(dirname(page), decodeURIComponent(path));
    if (target !== process.cwd() && !target.startsWith(process.cwd() + sep)) { errors.push(`${page}: unsafe ${attr}=${value}`); continue; }
    try {
      const info = await stat(target);
      const targetFile = info.isDirectory() ? resolve(target, 'index.html') : target;
      if (info.isDirectory()) await stat(targetFile);
      if (fragment && !(await readFile(targetFile, 'utf8')).includes(`id="${fragment}"`)) {
        errors.push(`${page}: missing anchor in ${value}`);
      }
    }
    catch { errors.push(`${page}: missing ${attr}=${value}`); }
  }
}

for (const page of pages) {
  const html = await readFile(page, 'utf8');
  for (const id of ['main', 'menu-open', 'nav-drawer', 'search-open', 'search-dialog', 'search-input', 'search-scope', 'search-results', 'back-to-top']) {
    if (!html.includes(`id="${id}"`)) errors.push(`${page}: missing #${id}`);
  }
  const nav = html.match(/<nav class="drawer-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  if (!html.includes('data-translation-notice')) errors.push(`${page}: missing machine-translation notice slot`);
  const expected = [['Ō1', 'home'], ['Ō2', 'projects'], ['Ō3', 'blog'], ['Ō4', 'moments'], ['Ō5', 'photography'], ['Ō6', 'about']];
  let cursor = -1;
  for (const [number, key] of expected) {
    const index = nav.indexOf(`<span class="num">${number}</span><span data-i18n="${key}">`);
    if (index < 0) errors.push(`${page}: navigation is missing ${number} ${key}`);
    else if (index < cursor) errors.push(`${page}: navigation order is wrong at ${number} ${key}`);
    else cursor = index;
  }
}

for (const page of projectPages) {
  const html = await readFile(page, 'utf8');
  for (const id of ['screenshots', 'changelog']) if (!html.includes(`id="${id}"`)) errors.push(`${page}: missing #${id}`);
}

const uploadHtml = await readFile('upload/index.html', 'utf8');
for (const id of ['publish-online', 'publish-status', 'tab-manage', 'panel-manage', 'manage-refresh', 'manage-status', 'manage-loading', 'manage-content', 'manage-posts-list', 'manage-moments-list', 'manage-outputs-list', 'manage-project-select', 'manage-project-screenshots', 'manage-project-changelog', 'manage-shots-count', 'manage-logs-count', 'project-form', 'project-select', 'project-name', 'project-preview', 'project-screenshots', 'project-changelog', 'project-version', 'project-submit', 'project-status', 'blog-form', 'blog-title', 'blog-summary', 'blog-markdown', 'blog-submit', 'blog-status', 'moment-form', 'moment-text', 'moment-photos', 'moment-submit', 'moment-status', 'guestbook-form', 'guestbook-author', 'guestbook-text', 'guestbook-submit', 'guestbook-status']) {
  if (!uploadHtml.includes(`id="${id}"`)) errors.push(`upload/index.html: missing #${id}`);
}
if (!uploadHtml.includes('accept=".jpg,.jpeg,.png,image/jpeg,image/png" multiple')) errors.push('upload/index.html: screenshot input must accept only JPG/PNG files');
if (!uploadHtml.includes('accept=".md,text/markdown,text/plain"')) errors.push('upload/index.html: changelog input must be a Markdown file input');
if ((uploadHtml.match(/accept="\.md,text\/markdown,text\/plain"/g) || []).length < 2) errors.push('upload/index.html: blog body must also be a Markdown file input');

const photographyHtml = await readFile('photography/index.html', 'utf8');
const momentsDocument = JSON.parse((await readFile('content/moments.json', 'utf8')).replace(/^\uFEFF/, ''));
const photographyMoments = (momentsDocument.moments || []).filter(moment => moment?.kind === 'photography');
if (photographyMoments.length) {
  const outputsDocument = JSON.parse((await readFile('content/outputs.json', 'utf8')).replace(/^\uFEFF/, ''));
  const photographyOutputs = Array.isArray(outputsDocument.photography) ? outputsDocument.photography : [];
  for (const moment of photographyMoments) {
    if (!photographyHtml.includes(`id="photo-${moment.id}"`)) errors.push(`photography/index.html: missing photography work #photo-${moment.id}`);
    for (const photo of moment.photos || []) {
      if (!photographyHtml.includes(photo.src)) errors.push(`photography/index.html: missing uploaded photo ${photo.src}`);
    }
    const linkedOutput = photographyOutputs.find(output => output.momentId === moment.id);
    if (!linkedOutput) errors.push(`content/outputs.json: photography upload ${moment.id} is missing its registered photography output`);
    else if (linkedOutput.url !== `photography/index.html#photo-${moment.id}`) errors.push(`content/outputs.json: photography output ${linkedOutput.id} must link to the photography work page`);
  }
  if (!photographyHtml.includes('id="photo-viewer"')) errors.push('photography/index.html: missing photo lightbox');
  const homeHtml = await readFile('index.html', 'utf8');
  if (!homeHtml.includes('class="home-photo-card"') || !homeHtml.includes('assets/moments/')) errors.push('index.html: photography block does not preview uploaded photography');
} else if (!photographyHtml.includes('data-i18n="noPhotosTitle"')) {
  errors.push('photography/index.html: empty state missing when no photography has been uploaded');
}

const requiredFonts = [
  'assets/fonts/ChokaiSerifCN-VF.ttf.woff2',
  'assets/fonts/ChokaiSerifJP-VF.ttf.woff2',
  'assets/fonts/ChokaiSerifKR-VF.ttf.woff2',
  'assets/fonts/NotoSerif-Variable.woff2',
  'assets/fonts/NotoSerif-Italic-Variable.woff2'
];
for (const font of requiredFonts) {
  try { await stat(font); } catch { errors.push(`missing optimized font ${font}`); }
}
for (const retiredFont of ['NotoSerif-Variable.ttf', 'NotoSerif-Italic-Variable.ttf', 'SourceHanSerifCN-VF.otf.woff2', 'SourceHanSerifJP-VF.otf.woff2', 'SourceHanSerifKR-VF.otf.woff2']) {
  try { await stat(`assets/fonts/${retiredFont}`); errors.push(`retired font should be removed: ${retiredFont}`); } catch {}
}
const fontsCss = await readFile('assets/fonts.css', 'utf8');
for (const requiredFont of requiredFonts) {
  if (!fontsCss.includes(`fonts/${requiredFont.split('/').pop()}`)) errors.push(`assets/fonts.css: missing @font-face for ${requiredFont}`);
}
for (const rule of ['-webkit-text-size-adjust: 100%', 'font-synthesis: none', 'font-weight: 400 700']) {
  if (!fontsCss.includes(rule)) errors.push(`assets/fonts.css: missing typography normalization ${rule}`);
}
for (const [label, html] of [['index.html', await readFile('index.html', 'utf8')], ['upload/index.html', uploadHtml]]) {
  for (const font of ['NotoSerif-Variable.woff2', 'ChokaiSerifCN-VF.ttf.woff2']) {
    if (!html.includes(`rel="preload"`) || !html.includes(font)) errors.push(`${label}: missing font preload for ${font}`);
  }
}
const publicCss = (await readFile('assets/site.css', 'utf8')) + (await readFile('assets/upload.css', 'utf8'));
for (const match of publicCss.matchAll(/font-weight:\s*(\d+)/g)) {
  if (!['400', '600', '700'].includes(match[1])) errors.push(`public CSS uses a non-standard font weight: ${match[0]}`);
}

for (const asset of ['assets/search-data.js', 'assets/activity-data.js', 'assets/timeline-core.js', 'assets/upload.js', 'assets/upload.css']) {
  try { await stat(asset); } catch { errors.push(`missing generated asset ${asset}`); }
}
for (const retired of ['assets/studio.js', 'assets/studio.css']) {
  try { await stat(retired); errors.push(`retired asset should be removed: ${retired}`); } catch {}
}

if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`Verified ${pages.length} pages, ${redirects.length} redirects, ${uploadPages.length} upload page, and their local links.`);
