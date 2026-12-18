param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try { $Host.UI.RawUI.WindowTitle = '更新网站内容 - Chōkaiya' } catch {}

function Stop-WithPause([int]$Code = 0) {
  Write-Host ''
  Read-Host '按回车键关闭窗口' | Out-Null
  exit $Code
}

try {
  $projectRoot = 'D:\UserFolders\Documents\ChatGPT\个人页'
  $uploadUrl = 'http://127.0.0.1:4173/upload/index.html'
  $nodePath = 'C:\Users\井砻超\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'preview.mjs'))) { throw "找不到项目目录：$projectRoot" }

  function Test-UploadServer {
    try {
      $response = Invoke-WebRequest -Uri $uploadUrl -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
      return ($response.StatusCode -eq 200)
    } catch { return $false }
  }

  if (-not (Test-UploadServer)) {
    if (-not (Test-Path -LiteralPath $nodePath)) {
      $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
      if ($nodeCommand) { $nodePath = $nodeCommand.Source } else { throw '找不到 Node.js 运行环境，无法启动本地更新服务。' }
    }
    Write-Host '正在启动本地更新服务...'
    $outLog = Join-Path $projectRoot 'tools\preview.log'
    $errLog = Join-Path $projectRoot 'tools\preview-error.log'
    Start-Process -FilePath $nodePath -ArgumentList @('preview.mjs') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
      Start-Sleep -Milliseconds 300
      if (Test-UploadServer) { $ready = $true; break }
    }
    if (-not $ready) { throw '本地更新服务启动失败，请查看 tools\preview-error.log。' }
  }

  if (-not $NoOpen) {
    Start-Process $uploadUrl
  }
  Write-Host '更新网站内容的页面已经在浏览器中打开。' -ForegroundColor Green
  Write-Host '在上传页提交内容后会自动发布到线上；也可以点页面上的“发布到线上”统一发布。'
  Write-Host '这个窗口可以关闭，本地更新服务会继续在后台运行。'
  Start-Sleep -Milliseconds 1400
  exit 0
} catch {
  Write-Host ''
  Write-Host "启动失败：$($_.Exception.Message)" -ForegroundColor Red
  Stop-WithPause 1
}
