import { createServer } from 'node:http';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { extname, join, resolve, sep } from 'node:path';
import { build, derivePostSummary } from './build.mjs';
import { publishSite } from './tools/publish-site.mjs';

const base = process.cwd();
const port = Number(process.env.PORT || 4173);
const mime = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.ico':'image/x-icon'
};
const MAX_REQUEST_BYTES = 300 * 1024 * 1024;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 9;
const MAX_SCREENSHOTS = 20;
const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
const MAX_CHANGELOG_BYTES = 512 * 1024;
const MAX_PREVIEW_CHARS = 2000;
const MAX_PROJECT_NAME_CHARS = 100;
const MAX_VERSION_CHARS = 50;
const MAX_GUESTBOOK_TEXT = 5000;
const MAX_GUESTBOOK_AUTHOR = 40;
let buildQueue = Promise.resolve();

class UploadError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  response.end(JSON.stringify(body));
}

function enqueue(task) {
  const work = buildQueue.then(task);
  buildQueue = work.catch(() => {});
  return work;
}

function readJsonBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) { tooLarge = true; return; }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (tooLarge) return rejectBody(new UploadError('上传内容过大，请减少文件数量或压缩图片后再试', 413));
      try { resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { rejectBody(new UploadError('请求内容不是有效的 JSON', 400)); }
    });
    request.on('error', rejectBody);
  });
}

function isLoopbackHost(hostHeader) {
  if (!hostHeader) return false;
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(hostHeader);
}

function verifyLocalJsonRequest(request, response, what) {
  if (!isLoopbackHost(request.headers.host)) { json(response, 403, { ok:false, error:'本地发布接口只接受来自本机的请求' }); return false; }
  const origin = request.headers.origin;
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(originUrl.hostname)) { json(response, 403, { ok:false, error:'本地发布接口不接受跨源请求' }); return false; }
    } catch { json(response, 403, { ok:false, error:'请求来源无效' }); return false; }
  }
  if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) { json(response, 415, { ok:false, error:`请以 JSON 提交${what}` }); return false; }
  return true;
}

function decodeImage(entry, index, { allowed, label, maxBytes }) {
  if (!entry || typeof entry.dataUrl !== 'string') throw new UploadError(`第 ${index + 1} 张${label}缺少图片数据`);
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(entry.dataUrl);
  if (!match) throw new UploadError(`第 ${index + 1} 张${label}格式不受支持`);
  const mimeSubtype = match[1] === 'jpeg' ? 'jpg' : match[1];
  if (!allowed.includes(mimeSubtype)) {
    const readable = allowed.map(type => type === 'jpg' ? 'JPG' : type.toUpperCase()).join('、');
    throw new UploadError(`第 ${index + 1} 张${label}格式不受支持，仅支持 ${readable}`);
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw new UploadError(`第 ${index + 1} 张${label}为空`);
  if (buffer.length > maxBytes) throw new UploadError(`第 ${index + 1} 张${label}超过 ${Math.round(maxBytes / 1024 / 1024)}MB`);
  const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isGif = buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'));
  const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!((mimeSubtype === 'png' && isPng) || (mimeSubtype === 'jpg' && isJpeg) || (mimeSubtype === 'gif' && isGif) || (mimeSubtype === 'webp' && isWebp))) {
    throw new UploadError(`第 ${index + 1} 张${label}的内容与声明的格式不符`);
  }
  return { buffer, extension: mimeSubtype };
}

async function readContentJson(relativePath, arrayKey, label) {
  try {
    const document = JSON.parse((await readFile(join(base, relativePath), 'utf8')).replace(/^\uFEFF/, ''));
    if (!document || !Array.isArray(document[arrayKey])) throw new Error(`${arrayKey} 数组缺失`);
    return document;
  } catch (error) {
    throw new Error(`无法读取 ${relativePath}：${error.message}`);
  }
}

async function writeContentJson(relativePath, document) {
  await writeFile(join(base, relativePath), JSON.stringify(document, null, 2) + '\n', 'utf8');
}

function requireArray(document, key, path) {
  if (!Array.isArray(document[key])) throw new Error(`${path} 中的 ${key} 需要数组`);
}

function uniqueId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

function slugifyName(name) {
  return name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36).replace(/-+$/g, '');
}

function createProjectId(name, existingIds) {
  const baseSlug = slugifyName(name);
  const root = baseSlug || `project-${Date.now().toString(36)}`;
  let id = root;
  let suffix = 2;
  while (existingIds.has(id)) id = `${root}-${suffix++}`;
  return id;
}

function createPostSlug(title, existingSlugs) {
  const baseSlug = slugifyName(title);
  let root = baseSlug || `post-${Date.now().toString(36)}`;
  if (root === 'archive') root = 'archive-post';
  let slug = root;
  let suffix = 2;
  while (existingSlugs.has(slug)) slug = `${root}-${suffix++}`;
  return slug;
}

async function handlePublishMoment(request, response) {
  if (!verifyLocalJsonRequest(request, response, '动态内容')) return;
  const body = await readJsonBody(request);
  if (!body || (body.kind !== 'status' && body.kind !== 'photography')) throw new UploadError('动态类型无效');
  const incomingPhotos = Array.isArray(body.photos) ? body.photos : [];
  if (incomingPhotos.length > MAX_PHOTOS) throw new UploadError(`一条动态最多上传 ${MAX_PHOTOS} 张照片`);
  if (body.kind === 'photography' && incomingPhotos.length === 0) throw new UploadError('摄影动态至少需要上传一张照片');
  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  const rawCaption = typeof body.caption === 'string' ? body.caption.trim() : '';
  if (rawText.length > 5000) throw new UploadError('动态文字不能超过 5000 字');
  if (rawCaption.length > 1000) throw new UploadError('照片说明不能超过 1000 字');
  if (body.kind === 'status' && !rawText && incomingPhotos.length === 0) throw new UploadError('请填写动态内容或添加至少一张照片');
  const decodedPhotos = incomingPhotos.map((photo, index) => decodeImage(photo, index, { allowed:['jpg', 'png', 'webp', 'gif'], label:'照片', maxBytes:MAX_PHOTO_BYTES }));
  const id = uniqueId('m');
  const files = decodedPhotos.map((photo, index) => ({ name: `${id}-${String(index + 1).padStart(2, '0')}.${photo.extension}`, buffer: photo.buffer }));
  const moment = await enqueue(async () => {
    const document = await readContentJson('content/moments.json', 'moments', '动态');
    if (files.length) await mkdir(join(base, 'assets', 'moments'), { recursive: true });
    for (const file of files) await writeFile(join(base, 'assets', 'moments', file.name), file.buffer);
    const caption = body.kind === 'photography' ? rawCaption : '';
    const entry = {
      id,
      kind: body.kind,
      publishedAt: new Date().toISOString(),
      ...(body.kind === 'status' ? { text: rawText } : { caption }),
      photos: files.map((file, index) => ({
        src: `assets/moments/${file.name}`,
        alt: caption || `${body.kind === 'photography' ? '摄影动态' : '动态配图'} ${index + 1}`
      }))
    };
    if (body.kind === 'photography' && !entry.caption) delete entry.caption;
    if (body.kind === 'status' && !entry.text) delete entry.text;
    document.moments.push(entry);
    await writeContentJson('content/moments.json', document);
    if (body.kind === 'photography') {
      const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
      for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
      outputsDoc.photography.push({
        id: `photo-${id}`,
        publishedAt: entry.publishedAt,
        title: entry.caption || '摄影作品',
        url: `photography/index.html#photo-${id}`,
        momentId: id
      });
      await writeContentJson('content/outputs.json', outputsDoc);
    }
    await build();
    return entry;
  });
  json(response, 201, { ok:true, moment, url:`../moments/index.html#moment-${id}` });
}

async function handlePublishProject(request, response) {
  if (!verifyLocalJsonRequest(request, response, '项目产出')) return;
  const body = await readJsonBody(request);
  if (!body || (body.mode !== 'existing' && body.mode !== 'new')) throw new UploadError('请选择要更新的当前项目，或选择创建新项目');
  const rawPreview = typeof body.preview === 'string' ? body.preview.trim() : '';
  if (rawPreview.length > MAX_PREVIEW_CHARS) throw new UploadError(`项目预览文字不能超过 ${MAX_PREVIEW_CHARS} 字`);
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  if (rawName.length > MAX_PROJECT_NAME_CHARS) throw new UploadError(`项目名称不能超过 ${MAX_PROJECT_NAME_CHARS} 字`);
  if (body.mode === 'new' && !rawName) throw new UploadError('创建新项目时请填写项目名称');
  if (body.mode === 'new' && !rawPreview) throw new UploadError('创建新项目时请填写项目预览文字');
  const version = typeof body.version === 'string' ? body.version.trim() : '';
  if (version.length > MAX_VERSION_CHARS) throw new UploadError(`版本号不能超过 ${MAX_VERSION_CHARS} 个字符`);
  if (version && !/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(version)) throw new UploadError('版本号只能包含字母、数字、点、下划线、加号和连字符');
  const incomingShots = Array.isArray(body.screenshots) ? body.screenshots : [];
  if (incomingShots.length > MAX_SCREENSHOTS) throw new UploadError(`每个项目最多保存 ${MAX_SCREENSHOTS} 张截图`);
  const decodedShots = incomingShots.map((shot, index) => decodeImage(shot, index, { allowed:['jpg', 'png'], label:'截图', maxBytes:MAX_SCREENSHOT_BYTES }));
  let markdown = null;
  if (body.changelog !== null && body.changelog !== undefined) {
    const changelog = body.changelog;
    if (typeof changelog !== 'object' || typeof changelog.content !== 'string') throw new UploadError('更新日志文件内容无效');
    if (typeof changelog.name !== 'string' || !/\.md$/i.test(changelog.name.trim())) throw new UploadError('更新日志只支持 .md 文件');
    if (Buffer.byteLength(changelog.content, 'utf8') > MAX_CHANGELOG_BYTES) throw new UploadError('更新日志文件不能超过 512KB');
    markdown = changelog.content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!markdown.trim()) throw new UploadError('更新日志文件不能为空');
  }
  const result = await enqueue(async () => {
    const projectsDoc = await readContentJson('content/projects.json', 'projects', '项目');
    const nowIso = new Date().toISOString();
    const stamp = uniqueId('u');
    let project;
    let previewChanged = false;
    if (body.mode === 'existing') {
      project = projectsDoc.projects.find(item => item && item.id === body.projectId);
      if (!project) throw new UploadError('找不到选择的当前项目，请刷新上传页后重试', 404);
      project.screenshots = Array.isArray(project.screenshots) ? project.screenshots : [];
      project.changelog = Array.isArray(project.changelog) ? project.changelog : [];
      previewChanged = Boolean(rawPreview) && rawPreview !== (typeof project.preview === 'string' ? project.preview.trim() : '');
      if (!previewChanged && decodedShots.length === 0 && !markdown && !version) throw new UploadError('没有可发布的内容变更：请修改项目预览，或至少上传一张截图、一个更新日志 .md，或填写新版本号');
      if (previewChanged) {
        project.preview = rawPreview;
        project.overview = rawPreview;
        delete project.previewKey;
        delete project.overviewKey;
      }
    } else {
      if (projectsDoc.projects.some(item => item && typeof item.name === 'string' && item.name.trim().toLocaleLowerCase() === rawName.toLocaleLowerCase())) throw new UploadError('已有同名项目，请选择“更新当前项目”');
      const id = createProjectId(rawName, new Set(projectsDoc.projects.map(item => item?.id).filter(Boolean)));
      project = {
        id, name: rawName, preview: rawPreview, overview: rawPreview,
        statusKey: 'inDevelopment', status: '开发中', platform: '', categoryKey: '', category: '', tag: '',
        screenshots: [], changelog: [], createdAt: nowIso, updatedAt: nowIso
      };
      projectsDoc.projects.push(project);
      previewChanged = true;
    }
    const existingShotCount = project.screenshots.length;
    if (existingShotCount + decodedShots.length > MAX_SCREENSHOTS) throw new UploadError(`项目“${project.name}”最多保存 ${MAX_SCREENSHOTS} 张截图，目前已有 ${existingShotCount} 张，还能上传 ${Math.max(0, MAX_SCREENSHOTS - existingShotCount)} 张`);
    if (decodedShots.length) {
      const imageDir = join(base, 'assets', 'projects', project.id);
      await mkdir(imageDir, { recursive: true });
      for (const [index, shot] of decodedShots.entries()) {
        const fileName = `${stamp}-${String(index + 1).padStart(2, '0')}.${shot.extension}`;
        await writeFile(join(imageDir, fileName), shot.buffer);
        project.screenshots.push({ src: `assets/projects/${project.id}/${fileName}`, alt: `${project.name} 截图 ${existingShotCount + index + 1}` });
      }
    }
    if (markdown) {
      project.changelog.push({ id: stamp, publishedAt: nowIso, ...(version ? { version } : {}), markdown });
    }
    project.updatedAt = nowIso;
    await writeContentJson('content/projects.json', projectsDoc);

    const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
    for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
    const output = { id: `project-${project.id}-${stamp}`, publishedAt: nowIso, project: project.name, url: `projects/${project.id}/index.html#changelog` };
    if (version) outputsDoc.projectReleases.push({ id: output.id, publishedAt: nowIso, project: project.name, version, url: output.url });
    else outputsDoc.projectUpdates.push(output);
    await writeContentJson('content/outputs.json', outputsDoc);
    await build();
    return {
      projectId: project.id, projectName: project.name,
      url: `../projects/${project.id}/index.html${markdown ? '#changelog' : decodedShots.length ? '#screenshots' : ''}`
    };
  });
  json(response, 201, { ok:true, ...result });
}

async function handlePublishBlog(request, response) {
  if (!verifyLocalJsonRequest(request, response, '博客文章')) return;
  const body = await readJsonBody(request);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) throw new UploadError('请填写文章标题');
  if (title.length > 120) throw new UploadError('文章标题不能超过 120 字');
  const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
  if (summary.length > 300) throw new UploadError('文章摘要不能超过 300 字');
  const markdownFile = body.markdown;
  if (!markdownFile || typeof markdownFile !== 'object' || typeof markdownFile.content !== 'string') throw new UploadError('请选择文章正文的 Markdown（.md）文件');
  if (typeof markdownFile.name !== 'string' || !/\.md$/i.test(markdownFile.name.trim())) throw new UploadError('文章正文只支持 .md 文件');
  if (Buffer.byteLength(markdownFile.content, 'utf8') > MAX_CHANGELOG_BYTES) throw new UploadError('文章正文文件不能超过 512KB');
  const markdown = markdownFile.content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!markdown.trim()) throw new UploadError('文章正文文件不能为空');
  const result = await enqueue(async () => {
    const postsDoc = await readContentJson('content/posts.json', 'posts', '博客文章');
    const existingSlugs = new Set(postsDoc.posts.map(post => post?.slug).filter(Boolean));
    const slug = createPostSlug(title, existingSlugs);
    const nowIso = new Date().toISOString();
    const stamp = uniqueId('b');
    let finalSummary = summary;
    if (!finalSummary) {
      finalSummary = derivePostSummary(markdown) || title;
    }
    const relativeFile = `content/posts/${slug}.md`;
    await writeFile(join(base, relativeFile), markdown, 'utf8');
    postsDoc.posts.push({ slug, title, summary: finalSummary, publishedAt: nowIso, file: relativeFile });
    await writeContentJson('content/posts.json', postsDoc);
    const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
    for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
    outputsDoc.blog.push({ id: `blog-${slug}-${stamp}`, publishedAt: nowIso, title, url: `blog/${slug}/index.html` });
    await writeContentJson('content/outputs.json', outputsDoc);
    await build();
    return { slug, title, url: `../blog/${slug}/index.html` };
  });
  json(response, 201, { ok:true, ...result });
}

async function handlePublishGuestbook(request, response) {
  if (!verifyLocalJsonRequest(request, response, '留言')) return;
  const body = await readJsonBody(request);
  const author = typeof body.author === 'string' ? body.author.trim() : '';
  const text = typeof body.text === 'string' ? body.text.replace(/\r\n?/g, '\n').trim() : '';
  if (author.length > MAX_GUESTBOOK_AUTHOR) throw new UploadError(`留言昵称不能超过 ${MAX_GUESTBOOK_AUTHOR} 字`);
  if (!text) throw new UploadError('请填写留言内容');
  if (text.length > MAX_GUESTBOOK_TEXT) throw new UploadError(`留言内容不能超过 ${MAX_GUESTBOOK_TEXT} 字`);
  const id = uniqueId('g');
  const message = await enqueue(async () => {
    const document = await readContentJson('content/guestbook.json', 'messages', '留言');
    const entry = { id, author: author || '访客', text, publishedAt: new Date().toISOString() };
    document.messages.push(entry);
    await writeContentJson('content/guestbook.json', document);
    await build();
    return entry;
  });
  json(response, 201, { ok:true, message, url:'../about/index.html#guestbook' });
}

async function handleUploadInfo(request, response) {
  if (!isLoopbackHost(request.headers.host)) return json(response, 403, { ok:false, error:'仅本机预览可用' });
  const document = await readContentJson('content/projects.json', 'projects', '项目');
  const projects = document.projects.map(project => ({
    id: project.id,
    name: project.name,
    preview: typeof project.preview === 'string' ? project.preview : '',
    screenshotCount: Array.isArray(project.screenshots) ? project.screenshots.length : 0,
    changelogCount: Array.isArray(project.changelog) ? project.changelog.length : 0,
    latestVersion: Array.isArray(project.changelog) ? ([...project.changelog].reverse().find(entry => typeof entry?.version === 'string' && entry.version.trim())?.version || '') : ''
  }));
  json(response, 200, { ok:true, projects, limits:{ screenshots:MAX_SCREENSHOTS, screenshotBytes:MAX_SCREENSHOT_BYTES, changelogBytes:MAX_CHANGELOG_BYTES } });
}

async function handlePublishSite(request, response) {
  if (!verifyLocalJsonRequest(request, response, '发布请求')) return;
  const body = await readJsonBody(request);
  const message = body && typeof body.message === 'string' && body.message.trim() ? body.message.trim() : 'Update Chokaiya site content';
  const result = await enqueue(() => publishSite({ message }));
  json(response, result.ok ? 200 : 502, result);
}

function resolveInside(relativePath, parentDirectory) {
  if (typeof relativePath !== 'string' || !relativePath) throw new UploadError('要删除的文件路径无效');
  const parent = resolve(base, parentDirectory);
  const target = resolve(base, relativePath);
  if (target === parent || !target.startsWith(parent + sep)) throw new UploadError('要删除的文件路径不在允许的目录中');
  return target;
}

function markdownExcerpt(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~|\-\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
}

async function handleManageInfo(request, response) {
  if (!isLoopbackHost(request.headers.host)) return json(response, 403, { ok:false, error:'仅本机预览可用' });
  const [postsDoc, momentsDoc, projectsDoc, outputsDoc] = await Promise.all([
    readContentJson('content/posts.json', 'posts', '博客文章'),
    readContentJson('content/moments.json', 'moments', '动态'),
    readContentJson('content/projects.json', 'projects', '项目'),
    readContentJson('content/outputs.json', 'blog', '产出')
  ]);
  for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
  const outputs = [];
  for (const category of ['blog', 'photography', 'projectUpdates', 'projectReleases']) {
    for (const raw of outputsDoc[category]) {
      if (!raw || typeof raw !== 'object') continue;
      outputs.push({
        category,
        id: String(raw.id || ''),
        title: String(raw.title || raw.project || ''),
        version: String(raw.version || ''),
        publishedAt: raw.publishedAt || null,
        url: String(raw.url || '')
      });
    }
  }
  json(response, 200, {
    ok:true,
    posts: postsDoc.posts.map(post => ({
      slug: String(post?.slug || ''),
      title: String(post?.title || ''),
      publishedAt: post?.publishedAt || null,
      original: Boolean(post?.original)
    })),
    moments: momentsDoc.moments.map(moment => ({
      id: String(moment?.id || ''),
      kind: moment?.kind === 'photography' ? 'photography' : 'status',
      publishedAt: moment?.publishedAt || null,
      text: typeof moment?.text === 'string' ? moment.text : '',
      caption: typeof moment?.caption === 'string' ? moment.caption : '',
      photos: Array.isArray(moment?.photos) ? moment.photos.map(photo => ({ src:String(photo?.src || ''), alt:String(photo?.alt || '') })) : []
    })),
    outputs,
    projects: projectsDoc.projects.map(project => ({
      id: String(project?.id || ''),
      name: String(project?.name || ''),
      screenshots: Array.isArray(project?.screenshots) ? project.screenshots.map(shot => ({ src:String(shot?.src || ''), alt:String(shot?.alt || '') })) : [],
      changelog: Array.isArray(project?.changelog) ? project.changelog.map(entry => ({
        id: String(entry?.id || ''),
        publishedAt: entry?.publishedAt || null,
        version: typeof entry?.version === 'string' ? entry.version : '',
        preview: markdownExcerpt(entry?.markdown)
      })) : []
    }))
  });
}

async function handleDeleteContent(request, response) {
  if (!verifyLocalJsonRequest(request, response, '删除请求')) return;
  const body = await readJsonBody(request);
  const kind = body && typeof body.kind === 'string' ? body.kind : '';
  if (!['post', 'moment', 'output', 'project-screenshot', 'project-changelog'].includes(kind)) throw new UploadError('删除类型无效');
  const result = await enqueue(async () => {
    if (kind === 'post') {
      const slug = String(body.slug || '');
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === 'archive') throw new UploadError('文章标识无效');
      const postsDoc = await readContentJson('content/posts.json', 'posts', '博客文章');
      const index = postsDoc.posts.findIndex(post => post && post.slug === slug);
      if (index < 0) throw new UploadError('找不到要删除的文章，可能已经被删除', 404);
      const [removed] = postsDoc.posts.splice(index, 1);
      if (typeof removed.file === 'string') {
        const markdownFile = resolveInside(removed.file, 'content/posts');
        await rm(markdownFile, { force:true });
      }
      const generatedDirectory = resolveInside(`blog/${slug}`, 'blog');
      await rm(generatedDirectory, { recursive:true, force:true });
      await writeContentJson('content/posts.json', postsDoc);
      const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
      for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
      outputsDoc.blog = outputsDoc.blog.filter(entry => !String(entry?.url || '').startsWith(`blog/${slug}/`));
      await writeContentJson('content/outputs.json', outputsDoc);
      await build();
      return { deleted:{ kind, slug, title:String(removed.title || slug) } };
    }

    if (kind === 'moment') {
      const id = String(body.id || '');
      if (!id) throw new UploadError('动态 id 无效');
      const momentsDoc = await readContentJson('content/moments.json', 'moments', '动态');
      const index = momentsDoc.moments.findIndex(moment => moment && moment.id === id);
      if (index < 0) throw new UploadError('找不到要删除的动态，可能已经被删除', 404);
      const [removed] = momentsDoc.moments.splice(index, 1);
      for (const photo of Array.isArray(removed.photos) ? removed.photos : []) {
        if (!photo || typeof photo.src !== 'string') continue;
        const photoFile = resolveInside(photo.src, 'assets/moments');
        await rm(photoFile, { force:true });
      }
      await writeContentJson('content/moments.json', momentsDoc);
      if (removed.kind === 'photography') {
        const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
        for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
        outputsDoc.photography = outputsDoc.photography.filter(entry => entry?.momentId !== id && entry?.id !== `photo-${id}`);
        await writeContentJson('content/outputs.json', outputsDoc);
      }
      await build();
      return { deleted:{ kind, id, preview:String(removed.kind === 'photography' ? removed.caption || '摄影动态' : removed.text || '动态') } };
    }

    if (kind === 'output') {
      const category = String(body.category || '');
      if (!['blog', 'photography', 'projectUpdates', 'projectReleases'].includes(category)) throw new UploadError('产出类别无效');
      const id = String(body.id || '');
      if (!id) throw new UploadError('产出记录 id 无效');
      const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
      for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
      const index = outputsDoc[category].findIndex(entry => entry && entry.id === id);
      if (index < 0) throw new UploadError('找不到要删除的产出记录，可能已经被删除', 404);
      const [removed] = outputsDoc[category].splice(index, 1);
      await writeContentJson('content/outputs.json', outputsDoc);
      await build();
      return { deleted:{ kind, category, id, title:String(removed.title || removed.project || '') } };
    }

    const projectId = String(body.projectId || '');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(projectId)) throw new UploadError('项目标识无效');
    const projectsDoc = await readContentJson('content/projects.json', 'projects', '项目');
    const project = projectsDoc.projects.find(item => item && item.id === projectId);
    if (!project) throw new UploadError('找不到要修改的项目，可能已经被删除', 404);

    if (kind === 'project-screenshot') {
      const src = String(body.src || '');
      project.screenshots = Array.isArray(project.screenshots) ? project.screenshots : [];
      const index = project.screenshots.findIndex(shot => shot && shot.src === src);
      if (index < 0) throw new UploadError('找不到要删除的项目截图，可能已经被删除', 404);
      const [removed] = project.screenshots.splice(index, 1);
      const screenshotFile = resolveInside(removed.src, `assets/projects/${projectId}`);
      await rm(screenshotFile, { force:true });
      project.updatedAt = new Date().toISOString();
      await writeContentJson('content/projects.json', projectsDoc);
      await build();
      return { deleted:{ kind, projectId, projectName:String(project.name || projectId), src:removed.src } };
    }

    const entryId = String(body.entryId || '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entryId)) throw new UploadError('更新日志 id 无效');
    project.changelog = Array.isArray(project.changelog) ? project.changelog : [];
    const index = project.changelog.findIndex(entry => entry && entry.id === entryId);
    if (index < 0) throw new UploadError('找不到要删除的更新日志，可能已经被删除', 404);
    const [removed] = project.changelog.splice(index, 1);
    project.updatedAt = new Date().toISOString();
    await writeContentJson('content/projects.json', projectsDoc);
    const outputsDoc = await readContentJson('content/outputs.json', 'blog', '产出');
    for (const key of ['blog', 'photography', 'projectUpdates', 'projectReleases']) requireArray(outputsDoc, key, 'content/outputs.json');
    const outputId = `project-${projectId}-${entryId}`;
    outputsDoc.projectUpdates = outputsDoc.projectUpdates.filter(entry => entry?.id !== outputId);
    outputsDoc.projectReleases = outputsDoc.projectReleases.filter(entry => entry?.id !== outputId);
    await writeContentJson('content/outputs.json', outputsDoc);
    await build();
    return { deleted:{ kind, projectId, projectName:String(project.name || projectId), entryId, version:String(removed.version || '') } };
  });
  json(response, 200, { ok:true, ...result });
}

async function handleRequest(request, response) {
  try {
    const url = new URL(request.url, `http://localhost:${port}`);
    if (request.method === 'POST') {
      if (url.pathname === '/api/moments') return await handlePublishMoment(request, response);
      if (url.pathname === '/api/projects') return await handlePublishProject(request, response);
      if (url.pathname === '/api/blog') return await handlePublishBlog(request, response);
      if (url.pathname === '/api/guestbook') return await handlePublishGuestbook(request, response);
      if (url.pathname === '/api/publish') return await handlePublishSite(request, response);
      if (url.pathname === '/api/delete') return await handleDeleteContent(request, response);
      return json(response, 404, { ok:false, error:'Not found' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { ok:false, error:'Method not allowed' });
    if (url.pathname === '/api/upload-info') return await handleUploadInfo(request, response);
    if (url.pathname === '/api/manage-info') return await handleManageInfo(request, response);
    let file = resolve(base, '.' + decodeURIComponent(url.pathname));
    if (file !== base && !file.startsWith(base + sep)) throw new Error('Invalid path');
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type':mime[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control':'no-store' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    if (error instanceof UploadError || error?.status) {
      if (!response.headersSent) json(response, error.status || 400, { ok:false, error:error.message });
      else response.end();
      return;
    }
    if (String(request.url || '').startsWith('/api/')) {
      if (!response.headersSent) json(response, 500, { ok:false, error:`操作失败：${error.message}` });
      else response.end();
      return;
    }
    if (!response.headersSent) {
      response.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8' });
      response.end('Not found');
    } else response.end();
  }
}

createServer(handleRequest).listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${port}/`));
