param(
  [string]$ProjectRoot = 'D:\UserFolders\Documents\ChatGPT\个人页',
  [string]$FilePath = '',
  [switch]$NoPush,
  [switch]$SkipWait
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try { $Host.UI.RawUI.WindowTitle = '上传新网页 - Chōkaiya' } catch {}

function Stop-WithPause([int]$Code = 0) {
  Write-Host ''
  Read-Host '按回车键关闭窗口' | Out-Null
  exit $Code
}

function Invoke-Native {
  param([string]$Exe, [string[]]$Arguments)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host $_ }
    return $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
}

try {
  Write-Host '============================================' -ForegroundColor DarkCyan
  Write-Host '  Chōkaiya 上传新网页' -ForegroundColor Cyan
  Write-Host '============================================' -ForegroundColor DarkCyan
  Write-Host ''

  if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot '.git') -PathType Container)) {
    throw "找不到项目仓库：$ProjectRoot"
  }
  $gitPath = 'C:\Program Files\Git\cmd\git.exe'
  if (-not (Test-Path -LiteralPath $gitPath)) {
    $gitCommand = Get-Command git -ErrorAction SilentlyContinue
    if ($gitCommand) { $gitPath = $gitCommand.Source } else { throw '找不到 Git，请确认已安装 Git for Windows。' }
  }

  if (-not $FilePath) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = '选择要上传的 HTML 网页'
    $dialog.Filter = 'HTML 网页 (*.html;*.htm)|*.html;*.htm'
    $dialog.CheckFileExists = $true
    $dialog.Multiselect = $false
    $desktopPath = [Environment]::GetFolderPath('Desktop')
    if (Test-Path -LiteralPath $desktopPath) { $dialog.InitialDirectory = $desktopPath }
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
      Write-Host '已取消，没有上传任何文件。'
      Stop-WithPause 0
    }
    $FilePath = $dialog.FileName
    $dialog.Dispose()
  }

  if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) { throw "找不到选择的文件：$FilePath" }
  if ([IO.Path]::GetExtension($FilePath) -notmatch '^\.html?$') { throw '请选择 .html 或 .htm 文件。' }

  $baseName = [IO.Path]::GetFileNameWithoutExtension($FilePath)
  if ($baseName -ieq 'index') {
    $parentName = Split-Path -Leaf (Split-Path -Parent $FilePath)
    if ($parentName -and $parentName -notmatch '^(Desktop|桌面)$') { $baseName = $parentName } else { $baseName = '' }
  }
  $slug = [regex]::Replace($baseName.Normalize([Text.NormalizationForm]::FormD), '[^A-Za-z0-9]+', '-').Trim('-').ToLowerInvariant()
  if ($slug.Length -gt 48) { $slug = $slug.Substring(0, 48).TrimEnd('-') }
  if (-not $slug) { $slug = 'page-' + (Get-Date -Format 'yyyyMMdd-HHmmss') }

  $relativeTarget = "pages/$slug/index.html"
  $targetDir = Join-Path $ProjectRoot "pages\$slug"
  $targetFile = Join-Path $targetDir 'index.html'
  if (Test-Path -LiteralPath $targetFile -PathType Leaf) {
    $oldHash = (Get-FileHash -LiteralPath $targetFile -Algorithm SHA256).Hash
    $newHash = (Get-FileHash -LiteralPath $FilePath -Algorithm SHA256).Hash
    if ($oldHash -eq $newHash) {
      Write-Host "这个网页的内容没有变化（$relativeTarget）。"
    } else {
      Write-Host "已存在同名页面，将用新文件更新它：$relativeTarget" -ForegroundColor Yellow
    }
  }

  New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
  Copy-Item -LiteralPath $FilePath -Destination $targetFile -Force
  $url = "https://tony-jinglc.github.io/Chokaiya/pages/$slug/"
  Write-Host ''
  Write-Host "已复制到项目：$relativeTarget"
  Write-Host "发布后的网址：$url" -ForegroundColor Green
  Write-Host ''

  Push-Location -LiteralPath $ProjectRoot
  try {
    $code = Invoke-Native -Exe $gitPath -Arguments @('add', '--', $relativeTarget)
    if ($code -ne 0) { throw 'git add 失败。' }

    $ErrorActionPreference = 'Continue'
    & $gitPath diff --cached --quiet -- $relativeTarget
    $hasChanges = ($LASTEXITCODE -ne 0)
    $ErrorActionPreference = 'Stop'

    if ($hasChanges) {
      $code = Invoke-Native -Exe $gitPath -Arguments @('commit', '-m', "Publish custom page: $slug", '--', $relativeTarget)
      if ($code -ne 0) { throw 'git commit 失败。' }
      Write-Host '已保存本地提交。'
    } else {
      Write-Host '页面文件没有新的改动。'
    }

    if ($NoPush) {
      Write-Host '测试模式：跳过 git push。'
      return
    }

    $proxy = $null
    foreach ($proxyPort in 7897, 7890, 7891, 10809, 1080) {
      try {
        if (Get-NetTCPConnection -LocalPort $proxyPort -State Listen -ErrorAction Stop) {
          $proxy = "http://127.0.0.1:$proxyPort"
          break
        }
      } catch {}
    }
    if ($proxy) {
      $env:HTTPS_PROXY = $proxy
      $env:HTTP_PROXY = $proxy
      Write-Host "检测到本机代理 $proxy。"
    } else {
      Write-Host '未检测到本机代理，将直接连接 GitHub。'
    }

    $pushed = $false
    for ($attempt = 1; $attempt -le 4; $attempt++) {
      Write-Host "正在推送到 GitHub（第 $attempt 次）..."
      $code = Invoke-Native -Exe $gitPath -Arguments @('push')
      if ($code -eq 0) { $pushed = $true; break }
      if ($attempt -lt 4) {
        Write-Host '推送失败，可能是网络波动，3 秒后自动重试...' -ForegroundColor Yellow
        Start-Sleep -Seconds 3
      }
    }
    if (-not $pushed) {
      throw '推送到 GitHub 失败。请确认 Clash 正在运行且网络可用，然后再双击本文件重试。'
    }

    Write-Host ''
    Write-Host '上传成功！GitHub 正在自动构建和发布新网页。' -ForegroundColor Green
    Write-Host "网址已复制到剪贴板：$url"
    try { Set-Clipboard -Value $url -ErrorAction Stop } catch {}

    if (-not $SkipWait) {
      Write-Host '正在等待新网页上线（通常约半分钟）...'
      $live = $false
      for ($check = 1; $check -le 40; $check++) {
        Start-Sleep -Seconds 3
        try {
          $request = @{ Uri = $url; UseBasicParsing = $true; TimeoutSec = 10; ErrorAction = 'Stop' }
          if ($proxy) { $request.Proxy = $proxy }
          $response = Invoke-WebRequest @request
          if ($response.StatusCode -eq 200) { $live = $true; break }
        } catch {}
      }
      if ($live) {
        Write-Host '新网页已经上线，正在用浏览器打开。' -ForegroundColor Green
        Start-Process $url
      } else {
        Write-Host "推送已完成，但暂时没有检测到新网页上线。请稍等半分钟后再打开：$url" -ForegroundColor Yellow
      }
    }
  } finally {
    Pop-Location
  }

  Stop-WithPause 0
} catch {
  Write-Host ''
  Write-Host "上传失败：$($_.Exception.Message)" -ForegroundColor Red
  Stop-WithPause 1
}
