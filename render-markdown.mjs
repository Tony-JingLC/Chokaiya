const escapeHtml = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

function inline(source) {
  let text = escapeHtml(source);
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer" target="_blank">$1</a>');
  return text;
}

export function renderMarkdown(markdown) {
  const lines = markdown.replaceAll('\r\n','\n').split('\n');
  const out = [], headings = [];
  let i = 0;
  const isTableRule = line => /^\s*\|?\s*:?-{3,}:?\s*\|/.test(line);
  const isBlock = line => /^\s*(?:#{1,6}\s|>|[-*+]\s|\d+\.\s|---\s*$|```)/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 6);
      const title = heading[2].trim();
      const id = `section-${headings.length + 1}`;
      headings.push({ level, title, id });
      out.push(`<h${level} id="${id}">${inline(title)}</h${level}>`);
      i++; continue;
    }
    if (/^\s*---\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (line.startsWith('```')) {
      const language = line.slice(3).trim().replace(/[^a-zA-Z0-9_-]/g,'');
      const code = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      if (i < lines.length) i++;
      out.push(`<pre><code${language ? ` class="language-${language}"` : ''}>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && isTableRule(lines[i+1])) {
      const cells = row => row.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(part => part.trim());
      const header = cells(line); i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${header.map(cell=>`<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${inline(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/,''));
      out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`);
      continue;
    }
    const list = line.match(/^([ \t]*)(\d+\.|[-*+])\s+(.+)$/);
    if (list) {
      const ordered = /^\d/.test(list[2]);
      const start = ordered ? Number.parseInt(list[2], 10) : 1;
      const sameListItem = candidate => {
        const match = candidate.match(/^([ \t]*)(\d+\.|[-*+])\s+(.+)$/);
        if (!match || match[1] !== list[1]) return null;
        return (ordered ? /^\d/.test(match[2]) : match[2] === list[2]) ? match : null;
      };
      const items = [];
      while (i < lines.length) {
        // Blank lines between items do not start a new list.
        if (!lines[i].trim()) {
          let next = i;
          while (next < lines.length && !lines[next].trim()) next++;
          if (next >= lines.length || !sameListItem(lines[next])) break;
          i = next;
        }
        const item = sameListItem(lines[i]);
        if (!item) break;
        items.push(`<li>${inline(item[3])}</li>`); i++;
      }
      const startAttribute = ordered && start !== 1 ? ` start="${start}"` : '';
      out.push(`<${ordered?'ol':'ul'}${startAttribute}>${items.join('')}</${ordered?'ol':'ul'}>`);
      continue;
    }
    const paragraph = [line.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !isBlock(lines[i]) && !(i+1<lines.length && lines[i].includes('|') && isTableRule(lines[i+1]))) paragraph.push(lines[i++].trim());
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  const toc = `<nav class="article-toc" aria-label="文章目录" data-i18n-aria="toc"><strong data-i18n="toc">目录</strong><ol lang="zh-CN">${headings.map(item=>`<li class="toc-level-${item.level}"><a href="#${item.id}">${escapeHtml(item.title)}</a></li>`).join('')}</ol></nav>`;
  return { html:out.join('\n'), toc, headings, plainText:markdown.replace(/[#*|>`]/g,' ').replace(/\s+/g,' ').trim() };
}
