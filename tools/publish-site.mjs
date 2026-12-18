import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function canConnect(port) {
  return new Promise(resolveResult => {
    const socket = net.createConnection({ host:'127.0.0.1', port });
    const finish = value => { socket.removeAllListeners(); socket.destroy(); resolveResult(value); };
    socket.setTimeout(350, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

async function buildEnvironment() {
  const environment = { ...process.env };
  for (const port of [7897, 7890, 7891, 10809, 1080]) {
    if (!(await canConnect(port))) continue;
    const proxy = `http://127.0.0.1:${port}`;
    environment.HTTPS_PROXY = proxy;
    environment.HTTP_PROXY = proxy;
    environment.https_proxy = proxy;
    environment.http_proxy = proxy;
    break;
  }
  return environment;
}

function runGit(gitPath, args, environment, timeoutMs = 150000) {
  return new Promise(resolveResult => {
    const child = spawn(gitPath, args, { cwd:projectRoot, env:environment, windowsHide:true });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveResult(result);
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish({ code:-1, stdout, stderr:'Git 操作超时。' });
    }, timeoutMs);
    child.stdout.on('data', chunk => { stdout += chunk.toString('utf8'); if (stdout.length > 1000000) stdout = stdout.slice(-500000); });
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); if (stderr.length > 1000000) stderr = stderr.slice(-500000); });
    child.once('error', error => finish({ code:-1, stdout, stderr:error.message }));
    child.once('close', code => finish({ code:code ?? -1, stdout, stderr }));
  });
}

/*
 * Stage all current site changes, commit them, and push the current branch.
 * The browser's "发布到线上" action and automatic post-upload publishing both use this.
 */
export async function publishSite({ message = 'Update Chokaiya site content' } = {}) {
  if (!existsSync(join(projectRoot, '.git'))) return { ok:false, error:'当前项目没有 Git 仓库，无法发布到线上。' };
  const candidateGit = 'C:\\Program Files\\Git\\cmd\\git.exe';
  const gitPath = existsSync(candidateGit) ? candidateGit : 'git';
  const environment = await buildEnvironment();
  const safeMessage = String(message || 'Update Chokaiya site content').replace(/[\r\n]+/g, ' ').trim().slice(0, 120) || 'Update Chokaiya site content';

  let result = await runGit(gitPath, ['add', '-A'], environment);
  if (result.code !== 0) return { ok:false, changed:false, committed:false, pushed:false, error:`git add 失败：${result.stderr.trim() || '未知错误'}` };

  result = await runGit(gitPath, ['diff', '--cached', '--quiet'], environment);
  if (result.code !== 0 && result.code !== 1) return { ok:false, changed:false, committed:false, pushed:false, error:`无法检查本地改动：${result.stderr.trim() || '未知错误'}` };
  const hasChanges = result.code === 1;
  let committed = false;

  if (hasChanges) {
    result = await runGit(gitPath, ['commit', '-m', safeMessage], environment);
    if (result.code !== 0) return { ok:false, changed:false, committed:false, pushed:false, error:`git commit 失败：${result.stderr.trim() || result.stdout.trim() || '未知错误'}` };
    committed = true;
  }

  const aheadResult = await runGit(gitPath, ['rev-list', '--count', '@{u}..HEAD'], environment);
  const ahead = aheadResult.code === 0 ? Number.parseInt(aheadResult.stdout.trim(), 10) || 0 : null;
  if (!committed && ahead === 0) {
    return { ok:true, changed:false, committed:false, pushed:false, message:'没有新的本地改动需要发布。' };
  }

  let lastError = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    result = await runGit(gitPath, ['push'], environment, 180000);
    if (result.code === 0) {
      return { ok:true, changed:committed, committed, pushed:true, message:'已推送到 GitHub，线上网站会在约半分钟内更新。' };
    }
    lastError = (result.stderr || result.stdout).trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ');
    if (attempt < 4) await new Promise(r => setTimeout(r, 2500));
  }
  return { ok:false, changed:committed, committed, pushed:false, error:`推送到 GitHub 失败：${lastError || '网络不可用，请确认 Clash 已开启后重试。'}` };
}
