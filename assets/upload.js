(() => {
  const $ = id => document.getElementById(id);
  const MAX_PROJECT_SCREENSHOTS = 20;
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
  const MAX_MOMENT_PHOTOS = 9;
  const MAX_CHANGELOG_BYTES = 512 * 1024;
  const OFFLINE_MESSAGE = '无法连接本地上传服务。请先在项目目录运行 node preview.mjs，再从 http://127.0.0.1:4173/upload/index.html 打开本页。';

  const setStatus = (element, message, error = false) => {
    element.textContent = message;
    element.classList.toggle('is-error', error);
  };
  const formatSize = bytes => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const readAsDataUrl = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`无法读取文件：${file.name}`));
    reader.readAsDataURL(file);
  });
  const readAsText = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`无法读取文件：${file.name}`));
    reader.readAsText(file, 'utf-8');
  });
  async function postJson(url, payload) {
    let response;
    try {
      response = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(payload) });
    } catch { throw new Error(OFFLINE_MESSAGE); }
    let result = null;
    try { result = await response.json(); } catch {}
    if (!response.ok || !result || !result.ok) throw new Error((result && result.error) || `发布失败（HTTP ${response.status}）`);
    return result;
  }

  // ---------- Online publishing ----------
  const publishButton = $('publish-online');
  const publishStatus = $('publish-status');
  let manualPublishing = false;

  async function publishAfterSave(statusElement, url, message) {
    setStatus(statusElement, '内容已保存到本地，正在发布到线上，请稍候…');
    try {
      await postJson('../api/publish', { message });
      setStatus(statusElement, url ? '发布成功！线上网站约半分钟后更新，正在打开页面…' : '发布成功！线上网站约半分钟后更新。');
      setStatus(publishStatus, '已发布到线上。');
      if (url) {
        await new Promise(resolve => setTimeout(resolve, 600));
        location.href = url;
      }
      return true;
    } catch (error) {
      setStatus(statusElement, `内容已保存到本地，但线上发布失败：${error.message} 请点击页面顶部“发布到线上”重试。`, true);
      setStatus(publishStatus, '线上发布失败；内容已保存到本地，请点击“发布到线上”重试。', true);
      return false;
    }
  }

  publishButton.addEventListener('click', async () => {
    if (manualPublishing) return;
    manualPublishing = true;
    publishButton.disabled = true;
    publishButton.textContent = '发布中…';
    setStatus(publishStatus, '正在提交并推送到 GitHub，请稍候…');
    try {
      const result = await postJson('../api/publish', { message:'Publish site content updates' });
      if (result.changed === false && result.pushed === false) {
        setStatus(publishStatus, result.message || '没有新的本地改动需要发布。');
        publishButton.textContent = '已是最新';
      } else {
        setStatus(publishStatus, '线上发布成功！约半分钟后网站会更新。');
        publishButton.textContent = '已发布';
      }
    } catch (error) {
      setStatus(publishStatus, `发布失败：${error.message}`, true);
      publishButton.textContent = '重试发布到线上';
    } finally {
      manualPublishing = false;
      publishButton.disabled = false;
    }
  });

  // Tabs: one simple panel at a time keeps the page short.
  const tabs = [...document.querySelectorAll('[data-tab]')];
  const panels = [...document.querySelectorAll('[data-panel]')];
  function activateTab(name) {
    tabs.forEach(tab => {
      const active = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    panels.forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      activateTab(next.dataset.tab);
      next.focus();
    });
  });
  activateTab('project');

  // ---------- Project output upload ----------
  const projectForm = $('project-form');
  const projectModeInputs = [...projectForm.querySelectorAll('input[name="project-mode"]')];
  const projectExistingFields = $('project-existing-fields');
  const projectNewFields = $('project-new-fields');
  const projectSelect = $('project-select');
  const projectExistingMeta = $('project-existing-meta');
  const projectName = $('project-name');
  const projectNameCount = $('project-name-count');
  const projectPreview = $('project-preview');
  const projectPreviewCount = $('project-preview-count');
  const projectScreenshotInput = $('project-screenshots');
  const projectScreenshotCount = $('project-screenshot-count');
  const projectShotPreviews = $('project-screenshot-previews');
  const projectChangelogInput = $('project-changelog');
  const projectChangelogName = $('project-changelog-name');
  const projectVersion = $('project-version');
  const projectSubmit = $('project-submit');
  const projectStatus = $('project-status');
  let projects = [];
  let projectShots = [];
  let projectShotUrls = [];
  let projectChangelogFile = null;
  let projectBusy = false;

  const projectMode = () => projectForm.querySelector('input[name="project-mode"]:checked').value;
  const selectedProject = () => projects.find(project => project.id === projectSelect.value) || null;
  const isAllowedProjectShot = file => /\.(jpe?g|png)$/i.test(file.name) && (!file.type || ['image/jpeg', 'image/png'].includes(file.type));

  function updateProjectPreviewCount() {
    projectPreviewCount.textContent = `${projectPreview.value.length} / 2000`;
    projectNameCount.textContent = `${projectName.value.length} / 100`;
  }
  function updateProjectShotMeta() {
    const existing = projectMode() === 'existing' && selectedProject() ? selectedProject().screenshotCount : 0;
    const remaining = Math.max(0, MAX_PROJECT_SCREENSHOTS - existing - projectShots.length);
    const prefix = projectMode() === 'existing'
      ? `当前项目已有 ${existing} 张截图；本次已选 ${projectShots.length} 张，还可上传 ${remaining} 张。`
      : `新项目本次已选 ${projectShots.length} 张，还可上传 ${remaining} 张。`;
    projectScreenshotCount.textContent = `${prefix}每个项目最多 ${MAX_PROJECT_SCREENSHOTS} 张，仅支持 JPG、PNG，单张不超过 10MB。`;
    projectScreenshotInput.disabled = remaining <= 0;
  }
  function renderProjectShots() {
    projectShotUrls.forEach(url => URL.revokeObjectURL(url));
    projectShotUrls = projectShots.map(file => URL.createObjectURL(file));
    projectShotPreviews.replaceChildren(...projectShots.map((file, index) => {
      const item = document.createElement('div');
      item.className = 'upload-thumb';
      const image = document.createElement('img');
      image.src = projectShotUrls[index];
      image.alt = file.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.setAttribute('aria-label', `移除 ${file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        if (projectBusy) return;
        projectShots.splice(index, 1);
        renderProjectShots();
        updateProjectShotMeta();
      });
      item.append(image, remove);
      return item;
    }));
  }
  function resetProjectFiles() {
    projectShots = [];
    projectShotUrls.forEach(url => URL.revokeObjectURL(url));
    projectShotUrls = [];
    projectShotPreviews.replaceChildren();
    projectChangelogFile = null;
    projectChangelogInput.value = '';
    projectChangelogName.textContent = '未选择文件。上传后会追加到项目页的“更新日志”，由 Markdown 引擎渲染显示。';
    updateProjectShotMeta();
  }
  function applySelectedProject(resetPreview) {
    const project = projectMode() === 'existing' ? selectedProject() : null;
    if (!project) {
      projectExistingMeta.textContent = projectMode() === 'new'
        ? '正在创建新项目。'
        : projects.length ? '请选择一个项目。' : '当前没有可更新的项目，请选择“创建新项目”。';
      if (resetPreview) projectPreview.value = '';
      updateProjectPreviewCount();
      updateProjectShotMeta();
      return;
    }
    if (resetPreview) projectPreview.value = project.preview || '';
    const versionText = project.latestVersion ? `，最新版本 ${project.latestVersion}` : '';
    projectExistingMeta.textContent = `已有 ${project.screenshotCount} 张截图、${project.changelogCount} 条更新日志${versionText}。项目预览文字可以在这里直接修改。`;
    updateProjectPreviewCount();
    updateProjectShotMeta();
  }
  function switchProjectMode() {
    const mode = projectMode();
    projectExistingFields.hidden = mode !== 'existing';
    projectNewFields.hidden = mode !== 'new';
    projectPreview.placeholder = mode === 'new' ? '用几句话介绍这个新项目…' : '修改项目的预览文字…';
    if (!projectBusy) { resetProjectFiles(); applySelectedProject(true); }
  }
  async function loadProjects() {
    try {
      const response = await fetch('../api/upload-info', { cache:'no-store' });
      const result = await response.json();
      if (!response.ok || !result || !result.ok) throw new Error((result && result.error) || '读取项目列表失败');
      projects = Array.isArray(result.projects) ? result.projects : [];
      projectSelect.replaceChildren();
      for (const project of projects) {
        const option = document.createElement('option');
        option.value = project.id;
        option.textContent = `${project.name}（已有 ${project.screenshotCount} 张截图，${project.changelogCount} 条更新日志）`;
        projectSelect.append(option);
      }
      if (!projects.length) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = '还没有项目';
        projectSelect.append(option);
        projectSelect.disabled = true;
        $('project-mode-new').checked = true;
      }
      switchProjectMode();
      if (!projects.length) setStatus(projectStatus, '还没有已有项目，请直接创建新项目。');
    } catch (error) {
      projectSelect.replaceChildren(new Option('项目列表读取失败', ''));
      projectSelect.disabled = true;
      projectExistingMeta.textContent = error.message === 'Failed to fetch' || error instanceof TypeError ? OFFLINE_MESSAGE : error.message;
    }
  }
  projectModeInputs.forEach(input => input.addEventListener('change', () => { if (!projectBusy) switchProjectMode(); }));
  projectSelect.addEventListener('change', () => { if (!projectBusy) { resetProjectFiles(); applySelectedProject(true); } });
  projectName.addEventListener('input', updateProjectPreviewCount);
  projectPreview.addEventListener('input', updateProjectPreviewCount);
  projectScreenshotInput.addEventListener('change', () => {
    if (projectBusy) return;
    const files = [...(projectScreenshotInput.files || [])];
    projectScreenshotInput.value = '';
    const existing = projectMode() === 'existing' && selectedProject() ? selectedProject().screenshotCount : 0;
    let hadError = false;
    for (const file of files) {
      if (!isAllowedProjectShot(file)) { setStatus(projectStatus, `${file.name} 格式不受支持，截图仅支持 JPG、PNG。`, true); hadError = true; continue; }
      if (file.size > MAX_IMAGE_BYTES) { setStatus(projectStatus, `${file.name} 超过 10MB，请压缩后再选择。`, true); hadError = true; continue; }
      if (existing + projectShots.length >= MAX_PROJECT_SCREENSHOTS) { setStatus(projectStatus, `每个项目最多保存 ${MAX_PROJECT_SCREENSHOTS} 张截图。`, true); hadError = true; break; }
      if (projectShots.some(old => old.name === file.name && old.size === file.size && old.lastModified === file.lastModified)) continue;
      projectShots.push(file);
    }
    if (!hadError) setStatus(projectStatus, '');
    renderProjectShots();
    updateProjectShotMeta();
  });
  projectChangelogInput.addEventListener('change', () => {
    if (projectBusy) return;
    const file = projectChangelogInput.files && projectChangelogInput.files[0];
    projectChangelogFile = file || null;
    if (!projectChangelogFile) {
      projectChangelogName.textContent = '未选择文件。上传后会追加到项目页的“更新日志”，由 Markdown 引擎渲染显示。';
      return;
    }
    if (!/\.md$/i.test(projectChangelogFile.name)) {
      projectChangelogFile = null;
      projectChangelogInput.value = '';
      projectChangelogName.textContent = '更新日志只支持 .md 文件。';
      setStatus(projectStatus, `${projectChangelogInput.files?.[0]?.name || '所选文件'} 不是 .md 文件。`, true);
      return;
    }
    if (projectChangelogFile.size > MAX_CHANGELOG_BYTES) {
      projectChangelogFile = null;
      projectChangelogInput.value = '';
      projectChangelogName.textContent = '更新日志文件不能超过 512KB。';
      setStatus(projectStatus, `${projectChangelogFile?.name || '所选文件'} 超过 512KB。`.replace('undefined', '所选文件'), true);
      return;
    }
    projectChangelogName.textContent = `已选择：${projectChangelogFile.name}（${formatSize(projectChangelogFile.size)}），发布后会由 Markdown 引擎渲染。`;
    setStatus(projectStatus, '');
  });

  projectForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (projectBusy) return;
    const mode = projectMode();
    const preview = projectPreview.value.trim();
    const version = projectVersion.value.trim();
    if (mode === 'existing' && !selectedProject()) { setStatus(projectStatus, '请选择一个当前项目，或改为创建新项目。', true); projectSelect.focus(); return; }
    if (mode === 'new' && !projectName.value.trim()) { setStatus(projectStatus, '创建新项目时请填写项目名称。', true); projectName.focus(); return; }
    if (!preview) { setStatus(projectStatus, '请填写项目预览文字。', true); projectPreview.focus(); return; }
    if (mode === 'existing') {
      const project = selectedProject();
      const previewChanged = preview !== (project.preview || '').trim();
      if (!previewChanged && projectShots.length === 0 && !projectChangelogFile && !version) {
        setStatus(projectStatus, '没有可发布的内容变更：请修改项目预览，或上传截图、更新日志 .md，或填写新版本号。', true);
        projectPreview.focus(); return;
      }
    }
    projectBusy = true;
    projectSubmit.disabled = true;
    projectSubmit.textContent = '发布中…';
    setStatus(projectStatus, '正在上传并重新生成网站…');
    try {
      const screenshots = [];
      for (const file of projectShots) screenshots.push({ name: file.name, dataUrl: await readAsDataUrl(file) });
      let changelog = null;
      if (projectChangelogFile) changelog = { name: projectChangelogFile.name, content: await readAsText(projectChangelogFile) };
      const payload = {
        mode, preview, version, screenshots, changelog,
        ...(mode === 'existing' ? { projectId: projectSelect.value } : { name: projectName.value.trim() })
      };
      const result = await postJson('../api/projects', payload);
      const published = await publishAfterSave(projectStatus, result.url, 'Publish project update');
      if (!published) {
        projectBusy = false;
        projectSubmit.disabled = false;
        projectSubmit.textContent = '发布项目产出';
      }
    } catch (error) {
      setStatus(projectStatus, error.message, true);
      projectBusy = false;
      projectSubmit.disabled = false;
      projectSubmit.textContent = '发布项目产出';
    }
  });

  // ---------- Blog upload ----------
  const blogForm = $('blog-form');
  const blogTitle = $('blog-title');
  const blogTitleCount = $('blog-title-count');
  const blogSummary = $('blog-summary');
  const blogSummaryCount = $('blog-summary-count');
  const blogMarkdownInput = $('blog-markdown');
  const blogMarkdownName = $('blog-markdown-name');
  const blogSubmit = $('blog-submit');
  const blogStatus = $('blog-status');
  let blogMarkdownFile = null;
  let blogBusy = false;
  const BLOG_MARKDOWN_PLACEHOLDER = '未选择文件。支持 Markdown 的标题、粗体、列表、引用、表格、行内代码和代码块等，单文件不超过 512KB。';
  function updateBlogCounts() {
    blogTitleCount.textContent = `${blogTitle.value.length} / 120`;
    blogSummaryCount.textContent = `${blogSummary.value.length} / 300`;
  }
  blogTitle.addEventListener('input', updateBlogCounts);
  blogSummary.addEventListener('input', updateBlogCounts);
  blogMarkdownInput.addEventListener('change', () => {
    if (blogBusy) return;
    const file = blogMarkdownInput.files && blogMarkdownInput.files[0];
    blogMarkdownFile = file || null;
    if (!blogMarkdownFile) {
      blogMarkdownName.textContent = BLOG_MARKDOWN_PLACEHOLDER;
      return;
    }
    if (!/\.md$/i.test(blogMarkdownFile.name)) {
      const badName = blogMarkdownFile.name;
      blogMarkdownFile = null;
      blogMarkdownInput.value = '';
      blogMarkdownName.textContent = BLOG_MARKDOWN_PLACEHOLDER;
      setStatus(blogStatus, `${badName} 不是 .md 文件，文章正文只支持 Markdown（.md）。`, true);
      return;
    }
    if (blogMarkdownFile.size > MAX_CHANGELOG_BYTES) {
      const badName = blogMarkdownFile.name;
      blogMarkdownFile = null;
      blogMarkdownInput.value = '';
      blogMarkdownName.textContent = BLOG_MARKDOWN_PLACEHOLDER;
      setStatus(blogStatus, `${badName} 超过 512KB，请精简后再上传。`, true);
      return;
    }
    blogMarkdownName.textContent = `已选择：${blogMarkdownFile.name}（${formatSize(blogMarkdownFile.size)}），发布后会由 Markdown 引擎渲染为文章正文。`;
    setStatus(blogStatus, '');
  });
  blogForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (blogBusy) return;
    const title = blogTitle.value.trim();
    const summary = blogSummary.value.trim();
    if (!title) { setStatus(blogStatus, '请填写文章标题。', true); blogTitle.focus(); return; }
    if (!blogMarkdownFile) { setStatus(blogStatus, '请选择文章正文的 Markdown（.md）文件。', true); blogMarkdownInput.focus(); return; }
    blogBusy = true;
    blogSubmit.disabled = true;
    blogSubmit.textContent = '发布中…';
    setStatus(blogStatus, '正在上传并重新生成网站…');
    try {
      const content = await readAsText(blogMarkdownFile);
      const result = await postJson('../api/blog', { title, summary, markdown: { name: blogMarkdownFile.name, content } });
      const published = await publishAfterSave(blogStatus, result.url, 'Publish blog post');
      if (!published) {
        blogBusy = false;
        blogSubmit.disabled = false;
        blogSubmit.textContent = '发布博客';
      }
    } catch (error) {
      setStatus(blogStatus, error.message, true);
      blogBusy = false;
      blogSubmit.disabled = false;
      blogSubmit.textContent = '发布博客';
    }
  });

  // ---------- Moments upload ----------
  const momentForm = $('moment-form');
  const momentKindInputs = [...momentForm.querySelectorAll('input[name="moment-kind"]')];
  const momentText = $('moment-text');
  const momentTextLabel = $('moment-text-label');
  const momentTextHint = $('moment-text-hint');
  const momentTextCount = $('moment-text-count');
  const momentPhotosInput = $('moment-photos');
  const momentPhotosLabel = $('moment-photos-label');
  const momentPreviews = $('moment-previews');
  const momentSubmit = $('moment-submit');
  const momentStatus = $('moment-status');
  let momentFiles = [];
  let momentUrls = [];
  let momentBusy = false;
  const momentKind = () => momentForm.querySelector('input[name="moment-kind"]:checked').value;
  const syncMomentCount = () => { momentTextCount.textContent = `${momentText.value.length} / ${momentText.maxLength}`; };
  const isAllowedMomentImage = file => /\.(jpe?g|png|gif|webp)$/i.test(file.name);
  function syncMomentKind() {
    const photography = momentKind() === 'photography';
    momentTextLabel.textContent = photography ? '照片说明（可选）' : '动态内容';
    momentText.maxLength = photography ? 1000 : 5000;
    momentText.placeholder = photography ? '为这组照片写一句说明…' : '分享此刻的想法…';
    momentTextHint.textContent = photography ? '显示在“上传了新摄影”下方，最多 1000 字。' : '最多 5000 字；也可以只发图片。';
    momentPhotosLabel.textContent = photography ? '摄影照片（必需，最多 9 张，单张不超过 10MB）' : '照片（可选，最多 9 张，单张不超过 10MB）';
    syncMomentCount();
    if (!momentBusy) setStatus(momentStatus, '');
  }
  function renderMomentPreviews() {
    momentUrls.forEach(url => URL.revokeObjectURL(url));
    momentUrls = momentFiles.map(file => URL.createObjectURL(file));
    momentPreviews.replaceChildren(...momentFiles.map((file, index) => {
      const item = document.createElement('div');
      item.className = 'upload-thumb';
      const image = document.createElement('img');
      image.src = momentUrls[index];
      image.alt = file.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.setAttribute('aria-label', `移除 ${file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        if (momentBusy) return;
        momentFiles.splice(index, 1);
        renderMomentPreviews();
      });
      item.append(image, remove);
      return item;
    }));
  }
  momentKindInputs.forEach(input => input.addEventListener('change', syncMomentKind));
  momentText.addEventListener('input', syncMomentCount);
  momentPhotosInput.addEventListener('change', () => {
    if (momentBusy) return;
    const files = [...(momentPhotosInput.files || [])];
    momentPhotosInput.value = '';
    let hadError = false;
    for (const file of files) {
      if (!isAllowedMomentImage(file)) { setStatus(momentStatus, `${file.name} 格式不受支持，请使用 JPG、PNG、GIF 或 WebP。`, true); hadError = true; continue; }
      if (file.size > MAX_IMAGE_BYTES) { setStatus(momentStatus, `${file.name} 超过 10MB，请压缩后再选择。`, true); hadError = true; continue; }
      if (momentFiles.length >= MAX_MOMENT_PHOTOS) { setStatus(momentStatus, `一条动态最多上传 ${MAX_MOMENT_PHOTOS} 张照片。`, true); hadError = true; break; }
      if (momentFiles.some(old => old.name === file.name && old.size === file.size && old.lastModified === file.lastModified)) continue;
      momentFiles.push(file);
    }
    if (!hadError) setStatus(momentStatus, '');
    renderMomentPreviews();
  });
  momentForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (momentBusy) return;
    const kind = momentKind();
    const writing = momentText.value.trim();
    if (kind === 'photography' && momentFiles.length === 0) { setStatus(momentStatus, '摄影动态至少需要选择一张照片。', true); momentPhotosInput.focus(); return; }
    if (kind === 'status' && !writing && momentFiles.length === 0) { setStatus(momentStatus, '请填写动态内容，或至少添加一张照片。', true); momentText.focus(); return; }
    momentBusy = true;
    momentSubmit.disabled = true;
    momentSubmit.textContent = '发布中…';
    setStatus(momentStatus, '正在上传并重新生成网站…');
    try {
      const photos = [];
      for (const file of momentFiles) photos.push({ dataUrl: await readAsDataUrl(file) });
      const payload = kind === 'photography' ? { kind, caption: writing, photos } : { kind, text: writing, photos };
      const result = await postJson('../api/moments', payload);
      const published = await publishAfterSave(momentStatus, result.url, 'Publish moment');
      if (!published) {
        momentBusy = false;
        momentSubmit.disabled = false;
        momentSubmit.textContent = '发布动态';
      }
    } catch (error) {
      setStatus(momentStatus, error.message, true);
      momentBusy = false;
      momentSubmit.disabled = false;
      momentSubmit.textContent = '发布动态';
    }
  });

  // ---------- Plain-text guestbook upload ----------
  const guestbookForm = $('guestbook-form');
  const guestbookAuthor = $('guestbook-author');
  const guestbookText = $('guestbook-text');
  const guestbookTextCount = $('guestbook-text-count');
  const guestbookSubmit = $('guestbook-submit');
  const guestbookStatus = $('guestbook-status');
  const guestbookSuccess = $('guestbook-success');
  let guestbookBusy = false;
  guestbookText.addEventListener('input', () => { guestbookTextCount.textContent = `${guestbookText.value.length} / 5000`; });
  guestbookForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (guestbookBusy) return;
    const text = guestbookText.value.trim();
    if (!text) { setStatus(guestbookStatus, '请填写留言内容。', true); guestbookText.focus(); return; }
    guestbookBusy = true;
    guestbookSubmit.disabled = true;
    guestbookSubmit.textContent = '发布中…';
    guestbookSuccess.hidden = true;
    setStatus(guestbookStatus, '正在发布并重新生成网站…');
    try {
      await postJson('../api/guestbook', { author: guestbookAuthor.value.trim(), text });
      const published = await publishAfterSave(guestbookStatus, null, 'Publish guestbook message');
      guestbookSuccess.hidden = false;
      guestbookText.value = '';
      guestbookTextCount.textContent = '0 / 5000';
      guestbookBusy = false;
      guestbookSubmit.disabled = false;
      guestbookSubmit.textContent = '发布到留言板';
      if (!published) return;
    } catch (error) {
      setStatus(guestbookStatus, error.message, true);
      guestbookBusy = false;
      guestbookSubmit.disabled = false;
      guestbookSubmit.textContent = '发布到留言板';
    }
  });

  // ---------- Delete / manage content ----------
  const manageRefresh = $('manage-refresh');
  const manageStatus = $('manage-status');
  const manageLoading = $('manage-loading');
  const manageContent = $('manage-content');
  const manageProjectSelect = $('manage-project-select');
  const managePostsList = $('manage-posts-list');
  const manageMomentsList = $('manage-moments-list');
  const manageOutputsList = $('manage-outputs-list');
  const manageShots = $('manage-project-screenshots');
  const manageChangelog = $('manage-project-changelog');
  const manageCategoryLabels = { blog:'博客产出', photography:'摄影产出', projectUpdates:'项目更新', projectReleases:'项目版本发布' };
  let manageData = null;
  let manageBusy = false;

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function formatManageDate(value) {
    if (!value) return '未注明日期';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    try {
      return date.toLocaleString('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false });
    } catch { return date.toLocaleString(); }
  }

  function manageButton(label, payload, description) {
    const button = makeElement('button', 'manage-delete', label);
    button.type = 'button';
    button.addEventListener('click', () => { deleteContent(payload, description); });
    return button;
  }

  function emptyManage(container, text) {
    container.replaceChildren(makeElement('div', 'manage-empty', text));
  }

  function renderManagePosts() {
    const posts = manageData.posts || [];
    $('manage-posts-count').textContent = `${posts.length} 篇`;
    managePostsList.replaceChildren();
    if (!posts.length) { emptyManage(managePostsList, '还没有博客文章。'); return; }
    for (const post of posts) {
      const row = makeElement('div', 'manage-item');
      const main = makeElement('div', 'manage-item-main');
      main.append(makeElement('strong', 'manage-item-title', post.title || post.slug));
      main.append(makeElement('span', 'manage-item-meta', `${post.original ? '原示例文章' : '上传文章'} · ${formatManageDate(post.publishedAt)} · /blog/${post.slug}/`));
      row.append(main, manageButton('删除文章', { kind:'post', slug:post.slug }, `删除文章《${post.title || post.slug}》`));
      managePostsList.append(row);
    }
  }

  function renderManageMoments() {
    const moments = manageData.moments || [];
    $('manage-moments-count').textContent = `${moments.length} 条`;
    manageMomentsList.replaceChildren();
    if (!moments.length) { emptyManage(manageMomentsList, '还没有动态。'); return; }
    for (const moment of moments) {
      const rawPreview = moment.kind === 'photography' ? (moment.caption || '摄影动态') : (moment.text || '动态');
      const preview = rawPreview.replace(/\s+/g, ' ').trim();
      const shortPreview = preview.length > 48 ? preview.slice(0, 48) + '…' : preview;
      const row = makeElement('div', 'manage-item');
      const main = makeElement('div', 'manage-item-main');
      main.append(makeElement('strong', 'manage-item-title', shortPreview || '（无文字）'));
      const photoCount = moment.kind === 'photography' ? ` · ${moment.photos.length} 张照片` : (moment.photos.length ? ` · 附图 ${moment.photos.length} 张` : '');
      main.append(makeElement('span', 'manage-item-meta', `${moment.kind === 'photography' ? '摄影动态' : '个人动态'} · ${formatManageDate(moment.publishedAt)}${photoCount}`));
      row.append(main, manageButton('删除动态', { kind:'moment', id:moment.id }, `删除动态“${shortPreview || moment.id}”${moment.photos.length ? '及其照片文件' : ''}${moment.kind === 'photography' ? '，同时从摄影页和首页摄影区块移除，并删除对应摄影产出' : ''}`));
      manageMomentsList.append(row);
    }
  }

  function renderManageOutputs() {
    const outputs = manageData.outputs || [];
    $('manage-outputs-count').textContent = `${outputs.length} 条`;
    manageOutputsList.replaceChildren();
    if (!outputs.length) { emptyManage(manageOutputsList, '还没有产出记录。'); return; }
    for (const output of outputs) {
      const label = manageCategoryLabels[output.category] || output.category;
      const row = makeElement('div', 'manage-item');
      const main = makeElement('div', 'manage-item-main');
      const title = `${output.title || '（无标题）'}${output.version ? ` · v${output.version.replace(/^v/i, '')}` : ''}`;
      main.append(makeElement('strong', 'manage-item-title', title));
      main.append(makeElement('span', 'manage-item-meta', `${label} · ${formatManageDate(output.publishedAt)} · ${output.url || output.id}`));
      row.append(main, manageButton('删除产出', { kind:'output', category:output.category, id:output.id }, `删除产出记录“${title}”（不删除原始文章或项目内容）`));
      manageOutputsList.append(row);
    }
  }

  function renderManageProjectDetails() {
    const project = manageProjectSelect.value ? (manageData.projects || []).find(item => item.id === manageProjectSelect.value) : null;
    manageShots.replaceChildren();
    manageChangelog.replaceChildren();
    if (!project) {
      $('manage-shots-count').textContent = '0 张';
      $('manage-logs-count').textContent = '0 条';
      emptyManage(manageShots, '还没有项目。');
      emptyManage(manageChangelog, '还没有项目。');
      return;
    }
    $('manage-shots-count').textContent = `${project.screenshots.length} 张`;
    $('manage-logs-count').textContent = `${project.changelog.length} 条`;
    if (!project.screenshots.length) emptyManage(manageShots, '这个项目暂无截图。');
    for (const shot of project.screenshots) {
      const card = makeElement('div', 'manage-shot');
      const image = document.createElement('img');
      image.src = '../' + shot.src;
      image.alt = shot.alt || '';
      image.loading = 'lazy';
      const foot = makeElement('div', 'manage-shot-foot');
      const fileName = shot.src.split('/').pop() || '截图';
      const name = makeElement('span', '', fileName.length > 20 ? fileName.slice(0, 18) + '…' : fileName);
      name.title = shot.alt || fileName;
      foot.append(name, manageButton('删除', { kind:'project-screenshot', projectId:project.id, src:shot.src }, `删除项目“${project.name}”的这张截图`));
      card.append(image, foot);
      manageShots.append(card);
    }
    if (!project.changelog.length) emptyManage(manageChangelog, '这个项目暂无更新日志。');
    for (const entry of project.changelog) {
      const row = makeElement('div', 'manage-log');
      const main = makeElement('div', 'manage-item-main');
      const title = entry.preview || '更新日志';
      main.append(makeElement('strong', 'manage-item-title', title));
      const meta = makeElement('span', 'manage-item-meta');
      if (entry.version) meta.append(makeElement('span', 'manage-tag', `v${entry.version.replace(/^v/i, '')}`));
      meta.append(document.createTextNode(formatManageDate(entry.publishedAt)));
      main.append(meta);
      row.append(main, manageButton('删除日志', { kind:'project-changelog', projectId:project.id, entryId:entry.id }, `删除项目“${project.name}”的这条更新日志${entry.version ? `（v${entry.version}）` : ''}；对应的自动产出提示也会一并移除`));
      manageChangelog.append(row);
    }
  }

  function renderManageProjectPicker() {
    const previous = manageProjectSelect.value;
    manageProjectSelect.replaceChildren();
    const projects = manageData.projects || [];
    if (!projects.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = '还没有项目';
      manageProjectSelect.append(option);
      manageProjectSelect.disabled = true;
      renderManageProjectDetails();
      return;
    }
    manageProjectSelect.disabled = false;
    for (const project of projects) {
      const option = document.createElement('option');
      option.value = project.id;
      option.textContent = `${project.name}（截图 ${project.screenshots.length} 张，日志 ${project.changelog.length} 条）`;
      manageProjectSelect.append(option);
    }
    if (projects.some(project => project.id === previous)) manageProjectSelect.value = previous;
    renderManageProjectDetails();
  }

  function renderManageData() {
    renderManagePosts();
    renderManageMoments();
    renderManageOutputs();
    renderManageProjectPicker();
  }

  async function loadManageData() {
    manageRefresh.disabled = true;
    manageLoading.hidden = false;
    manageLoading.textContent = '正在读取可以删除的内容…';
    manageContent.hidden = true;
    try {
      let response;
      try { response = await fetch('../api/manage-info', { cache:'no-store' }); }
      catch { throw new Error('无法连接本地更新服务，请重新双击桌面的“更新网站内容”。'); }
      let result = null;
      try { result = await response.json(); } catch {}
      if (!response.ok || !result || !result.ok) throw new Error((result && result.error) || `读取失败（HTTP ${response.status}）`);
      manageData = result;
      renderManageData();
      manageLoading.hidden = true;
      manageContent.hidden = false;
    } catch (error) {
      manageLoading.hidden = false;
      manageLoading.textContent = `读取失败：${error.message}`;
    } finally {
      manageRefresh.disabled = false;
    }
  }

  async function deleteContent(payload, description) {
    if (manageBusy) return;
    const message = `确定要${description}吗？\n\n删除后会立即更新本地内容并自动发布到线上网站。`;
    if (!window.confirm(message)) return;
    manageBusy = true;
    manageRefresh.disabled = true;
    document.querySelectorAll('.manage-delete').forEach(button => { button.disabled = true; });
    setStatus(manageStatus, `正在${description}…`);
    try {
      await postJson('../api/delete', payload);
      await loadManageData();
      const published = await publishAfterSave(manageStatus, null, `Delete content: ${payload.kind}`);
      if (published) setStatus(manageStatus, `已完成：${description}，并发布到线上（约半分钟后生效）。`);
    } catch (error) {
      setStatus(manageStatus, `${description}失败：${error.message}`, true);
    } finally {
      manageBusy = false;
      manageRefresh.disabled = false;
      document.querySelectorAll('.manage-delete').forEach(button => { button.disabled = false; });
    }
  }

  manageRefresh.addEventListener('click', () => { if (!manageBusy) loadManageData(); });
  manageProjectSelect.addEventListener('change', renderManageProjectDetails);
  $('tab-manage').addEventListener('click', () => { loadManageData(); });

  window.addEventListener('pagehide', () => {
    [...projectShotUrls, ...momentUrls].forEach(url => URL.revokeObjectURL(url));
  });
  syncMomentKind();
  updateProjectPreviewCount();
  updateBlogCounts();
  loadProjects();
})();
