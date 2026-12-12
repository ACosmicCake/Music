# World Woodshed helper: lets Transcribe load a song from YouTube on this Windows laptop.
#
# It runs yt-dlp (and ffmpeg, to make the MP3) for the app, and listens only on this computer
# (http://localhost:47615). Only the app's own pages may call it: other websites get "403".
# Nothing is kept: each MP3 is deleted once the app has it.
#
# Start it with start-helper.cmd (double-click), or:
#   powershell -NoProfile -ExecutionPolicy Bypass -File ww-helper.ps1
# Needs yt-dlp and ffmpeg, on the PATH or in this folder:
#   winget install yt-dlp.yt-dlp
#   winget install Gyan.FFmpeg
#
# Downloading from YouTube is against YouTube's terms of service. It is your choice to use this.

param([int]$Port = 47615)

$Version = 1
$Allowed = @(
  'https://acosmiccake.github.io',
  'http://localhost:5173', 'http://localhost:4173',
  'http://127.0.0.1:5173', 'http://127.0.0.1:4173'
)
$Here = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$Work = Join-Path ([System.IO.Path]::GetTempPath()) 'ww-helper'
New-Item -ItemType Directory -Force -Path $Work | Out-Null

function Find-Tool($name) {
  foreach ($f in @("$name.exe", $name)) {
    $p = Join-Path $Here $f
    if (Test-Path $p -PathType Leaf) { return $p }
  }
  $c = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { return $c.Source }
  return $null
}
$YtDlp = if ($env:WW_YTDLP) { $env:WW_YTDLP } else { Find-Tool 'yt-dlp' }
$Ffmpeg = Find-Tool 'ffmpeg'

# one argument for the command line, quoted the way Windows programs read it
function Quote([string]$s) {
  $s = $s -replace '(\\*)"', '$1$1\"'
  $s = $s -replace '(\\+)$', '$1$1'
  return '"' + $s + '"'
}

function Invoke-Tool([string[]]$argv) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $YtDlp
  $psi.Arguments = ($argv | ForEach-Object { Quote $_ }) -join ' '
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  $p = [System.Diagnostics.Process]::Start($psi)
  $err = $p.StandardError.ReadToEndAsync()
  $out = $p.StandardOutput.ReadToEnd()
  $p.WaitForExit()
  return @{ code = $p.ExitCode; out = $out; err = $err.Result }
}

function Send($ctx, [int]$status, [string]$type, [byte[]]$body) {
  $res = $ctx.Response
  $res.StatusCode = $status
  $res.ContentType = $type
  $res.ContentLength64 = $body.Length
  try { $res.OutputStream.Write($body, 0, $body.Length) } catch { }
  try { $res.Close() } catch { }
}
function SendText($ctx, [int]$status, [string]$type, [string]$text) {
  Send $ctx $status $type ([System.Text.Encoding]::UTF8.GetBytes($text))
}
function SendError($ctx, [int]$status, [string]$msg) {
  SendText $ctx $status 'application/json; charset=utf-8' (@{ error = $msg } | ConvertTo-Json -Compress)
}
# the last line yt-dlp wrote that says what went wrong
function Why($r) {
  $lines = @(($r.err -split "`r?`n") | Where-Object { $_ -match 'ERROR' })
  if ($lines.Count) { return ($lines[-1] -replace '^ERROR:\s*', '') }
  return 'yt-dlp stopped (exit code ' + $r.code + ')'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch {
  Write-Host "Could not listen on port $Port. Is the helper already running in another window?" -ForegroundColor Red
  Write-Host $_.Exception.Message
  Read-Host 'Press Enter to close'
  exit 1
}

Write-Host "World Woodshed helper is running on http://localhost:$Port" -ForegroundColor Green
if ($YtDlp) { Write-Host "  yt-dlp: $YtDlp" } else { Write-Host '  yt-dlp not found: winget install yt-dlp.yt-dlp' -ForegroundColor Yellow }
if ($Ffmpeg) { Write-Host "  ffmpeg: $Ffmpeg" } else { Write-Host '  ffmpeg not found: winget install Gyan.FFmpeg' -ForegroundColor Yellow }
Write-Host 'Leave this window open while you use Transcribe. Close it to stop.'

while ($listener.IsListening) {
  try { $ctx = $listener.GetContext() } catch { break }
  try {
    $req = $ctx.Request
    $origin = $req.Headers['Origin']
    $ok = $origin -and ($Allowed -contains $origin)
    if ($ok) {
      $ctx.Response.AddHeader('Access-Control-Allow-Origin', $origin)
      $ctx.Response.AddHeader('Vary', 'Origin')
    }
    if ($req.HttpMethod -eq 'OPTIONS') {
      if ($ok) {
        $ctx.Response.AddHeader('Access-Control-Allow-Methods', 'GET')
        $ctx.Response.AddHeader('Access-Control-Allow-Headers', '*')
        $ctx.Response.AddHeader('Access-Control-Allow-Private-Network', 'true')
        $ctx.Response.AddHeader('Access-Control-Max-Age', '600')
      }
      Send $ctx ($(if ($ok) { 204 } else { 403 })) 'text/plain' ([byte[]]@())
      continue
    }
    if (-not $ok) { SendError $ctx 403 'Only the World Woodshed app may use this helper.'; continue }
    $path = $req.Url.AbsolutePath
    $q = $req.QueryString

    if ($path -eq '/ping') {
      SendText $ctx 200 'application/json; charset=utf-8' (@{ app = 'ww-helper'; v = $Version; ytdlp = [bool]$YtDlp; ffmpeg = [bool]$Ffmpeg } | ConvertTo-Json -Compress)
      continue
    }
    if (-not $YtDlp) { SendError $ctx 503 'yt-dlp is not installed. In a terminal: winget install yt-dlp.yt-dlp, then start the helper again.'; continue }

    if ($path -eq '/search') {
      # letters, digits, spaces and plain punctuation only
      $text = ([string]$q['q']) -replace '[^\p{L}\p{N}\s\-&''.,!?()]', ' '
      $text = ($text -replace '\s+', ' ').Trim()
      if ($text.Length -lt 2 -or $text.Length -gt 200) { SendError $ctx 400 'Search for a song title and artist.'; continue }
      $r = Invoke-Tool @('--flat-playlist', '--dump-json', '--no-warnings', '--encoding', 'utf-8', "ytsearch8:$text")
      if ($r.code -ne 0 -and -not $r.out) { SendError $ctx 502 (Why $r); continue }
      SendText $ctx 200 'application/x-ndjson; charset=utf-8' $r.out
      continue
    }

    if ($path -eq '/fetch') {
      $id = [string]$q['id']
      if ($id -notmatch '^[A-Za-z0-9_-]{11}$') { SendError $ctx 400 'That is not a YouTube video id.'; continue }
      if (-not $Ffmpeg) { SendError $ctx 503 'ffmpeg is not installed, so the MP3 cannot be made. In a terminal: winget install Gyan.FFmpeg, then start the helper again.'; continue }
      Write-Host "Downloading $id..."
      $argv = @('-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '2',
        '--no-playlist', '--no-progress', '--no-warnings', '--encoding', 'utf-8',
        '--match-filter', 'duration < 1800', '--ffmpeg-location', $Ffmpeg,
        '-o', (Join-Path $Work '%(id)s.%(ext)s'), '--print', 'after_move:filepath',
        "https://www.youtube.com/watch?v=$id")
      $r = Invoke-Tool $argv
      $file = (($r.out -split "`r?`n") | Where-Object { $_.Trim() } | Select-Object -Last 1)
      if ($file) { $file = $file.Trim() }
      if (-not $file -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
        $msg = if ($r.code -eq 0) { 'The video is longer than 30 minutes, so it was not downloaded.' } else { Why $r }
        SendError $ctx 502 $msg
        continue
      }
      $bytes = [System.IO.File]::ReadAllBytes($file)
      Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
      Send $ctx 200 'audio/mpeg' $bytes
      Write-Host "  sent $([math]::Round($bytes.Length / 1MB, 1)) MB"
      continue
    }
    SendError $ctx 404 'Not found'
  } catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    try { SendError $ctx 500 $_.Exception.Message } catch { }
  }
}
