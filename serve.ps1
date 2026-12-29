<#
.SYNOPSIS
    山河食帖 · 零依赖本地静态服务器（Windows PowerShell 5.1+ / PowerShell 7+）

.DESCRIPTION
    只做一件事：把脚本所在目录当作静态站点，通过 http://127.0.0.1:<端口>/ 提供给浏览器。
    页面用 fetch 读取本地 JSON，直接双击 index.html（file://）会被浏览器拦截，所以需要它。

    - 默认端口 8328，可用环境变量 PORT 或 -Port 参数覆盖
    - 优先使用 System.Net.HttpListener；系统不支持或无法启动时，自动退回 TcpListener 兼容模式
    - 启动成功后自动打开默认浏览器（-NoBrowser 可关闭；环境变量 NO_BROWSER=1 亦可关闭）
    - 加 -Lan 后监听局域网，手机在同一 Wi‑Fi 下可访问；桌面浏览器会打开扫码页
    - 不依赖任何第三方模块、Python 或 Node

.PARAMETER Port
    监听端口（1-65535）。不传时先读环境变量 PORT，再退回 8328。

.PARAMETER NoBrowser
    只启动服务，不自动打开浏览器。

.PARAMETER Lan
    允许同一局域网内的手机访问。绑定 0.0.0.0，并在控制台打印手机地址、打开扫码页。
    首次启动若弹出 Windows 防火墙，请允许“专用网络”。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\serve.ps1

.EXAMPLE
    $env:PORT = 9000; .\serve.ps1

.EXAMPLE
    .\serve.ps1 -Port 9000 -NoBrowser
#>
[CmdletBinding()]
param(
    [ValidateRange(0, 65535)]
    [int]$Port = 0,
    [switch]$NoBrowser,
    [switch]$Lan
)

$ErrorActionPreference = 'Stop'

# 输出被重定向到文件 / 管道时统一用 UTF-8，避免中文日志乱码（真实控制台不受影响）
if ([Console]::IsOutputRedirected) {
    try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }
}

# 站点根目录 = 本脚本所在目录（与启动时的当前目录无关）
$script:Root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')

# 静态资源 MIME 类型表（键统一小写）
$script:MimeTypes = @{
    '.html'        = 'text/html; charset=utf-8'
    '.htm'         = 'text/html; charset=utf-8'
    '.css'         = 'text/css; charset=utf-8'
    '.js'          = 'application/javascript; charset=utf-8'
    '.mjs'         = 'application/javascript; charset=utf-8'
    '.json'        = 'application/json; charset=utf-8'
    '.map'         = 'application/json; charset=utf-8'
    '.webmanifest' = 'application/manifest+json; charset=utf-8'
    '.svg'         = 'image/svg+xml; charset=utf-8'
    '.png'         = 'image/png'
    '.jpg'         = 'image/jpeg'
    '.jpeg'        = 'image/jpeg'
    '.webp'        = 'image/webp'
    '.gif'         = 'image/gif'
    '.ico'         = 'image/x-icon'
    '.avif'        = 'image/avif'
    '.woff2'       = 'font/woff2'
    '.woff'        = 'font/woff'
    '.ttf'         = 'font/ttf'
    '.otf'         = 'font/otf'
    '.eot'         = 'application/vnd.ms-fontobject'
    '.txt'         = 'text/plain; charset=utf-8'
    '.md'          = 'text/markdown; charset=utf-8'
    '.xml'         = 'application/xml; charset=utf-8'
    '.wasm'        = 'application/wasm'
    '.mp3'         = 'audio/mpeg'
    '.mp4'         = 'video/mp4'
    '.webm'        = 'video/webm'
    '.pdf'         = 'application/pdf'
}

# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

function Resolve-ServerPort {
    param([int]$Requested)

    if ($Requested -gt 0) { return $Requested }

    $raw = $env:PORT
    if (-not [string]::IsNullOrWhiteSpace($raw)) {
        $parsed = 0
        if ([int]::TryParse($raw.Trim(), [ref]$parsed) -and $parsed -ge 1 -and $parsed -le 65535) {
            return $parsed
        }
        Write-Host ("[警告] 环境变量 PORT=`"{0}`" 不是有效端口（1-65535），改用默认端口 8328。" -f $raw) -ForegroundColor Yellow
    }
    return 8328
}

function Get-LanIPv4 {
    $preferred = @()
    $others = @()
    try {
        foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            if ($nic.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
            if ($nic.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }
            try {
                foreach ($ua in $nic.GetIPProperties().UnicastAddresses) {
                    if ($ua.Address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { continue }
                    $ip = $ua.Address.IPAddressToString
                    if ($ip -like '127.*' -or $ip -like '169.254.*') { continue }
                    if ($ip -like '192.168.*' -or $ip -like '10.*' -or $ip -match '^172\.(1[6-9]|2[0-9]|3[0-1])\.') {
                        $preferred += $ip
                    } else {
                        $others += $ip
                    }
                }
            } catch { }
        }
    } catch { }
    if ($preferred.Count -gt 0) { return $preferred[0] }
    if ($others.Count -gt 0) { return $others[0] }
    return $null
}

function New-ErrorResult {
    param(
        [int]$Status,
        [string]$Detail
    )

    $reason = 'Internal Server Error'
    $title = '服务器内部错误'
    switch ($Status) {
        400 { $reason = 'Bad Request';        $title = '请求无效' }
        403 { $reason = 'Forbidden';          $title = '禁止访问' }
        404 { $reason = 'Not Found';          $title = '没有找到这个页面' }
        405 { $reason = 'Method Not Allowed'; $title = '不支持的请求方式' }
        500 { $reason = 'Internal Server Error'; $title = '服务器内部错误' }
    }

    $html = @"
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>$Status · $title</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f6f1e7; color: #2b2b2b; font-family: "Microsoft YaHei", "PingFang SC", sans-serif; }
  main { max-width: 30rem; margin: 1rem; padding: 2rem 2.5rem; background: #fffdf8; border: 1px solid #e4d9c3; border-radius: 14px; box-shadow: 0 10px 30px rgba(60, 40, 10, .08); }
  h1 { margin: 0 0 .5rem; font-size: 2.4rem; color: #9c2f24; letter-spacing: .02em; }
  p { line-height: 1.8; margin: .4rem 0; }
  a { color: #1f5c46; }
</style>
</head>
<body>
<main>
  <h1>$Status</h1>
  <p><strong>$title</strong></p>
  <p>$Detail</p>
  <p><a href="/">返回「山河食帖」首页</a></p>
</main>
</body>
</html>
"@

    return @{
        Status      = $Status
        Reason      = $reason
        ContentType = 'text/html; charset=utf-8'
        Body        = [System.Text.Encoding]::UTF8.GetBytes($html)
        File        = $null
    }
}

# 把请求目标（/、/data/cities.json、/a%20b.png?x=1 …）解析成安全的本地文件路径
function Resolve-RequestPath {
    param([string]$Target)

    $raw = ''
    if (-not [string]::IsNullOrEmpty($Target)) {
        $raw = $Target.Split('#')[0].Split('?')[0]
    }

    # 兼容代理形式的绝对地址：http://host/path -> /path
    if ($raw -match '^[a-zA-Z][a-zA-Z0-9+.\-]*://') {
        try { $raw = ([System.Uri]$raw).AbsolutePath } catch { return (New-ErrorResult 400 '请求地址格式不正确。') }
    }
    if (-not $raw.StartsWith('/')) {
        return (New-ErrorResult 400 '请求地址必须以 / 开头。')
    }

    try {
        $decoded = [System.Uri]::UnescapeDataString($raw)
    } catch {
        return (New-ErrorResult 400 '请求地址包含无法解码的字符。')
    }
    if ($decoded.IndexOf([char]0) -ge 0) {
        return (New-ErrorResult 400 '请求地址包含非法字符。')
    }

    # Windows 下反斜杠同样会被当成路径分隔符，统一成 /
    $decoded = $decoded.Replace('\', '/')

    $segments = $decoded.Split('/')
    foreach ($seg in $segments) {
        if ($seg -eq '..') {
            return (New-ErrorResult 403 '不允许访问站点目录之外的路径。')
        }
        if ($seg.StartsWith('.')) {
            # 隐藏文件 / 目录（.git、.gitignore 等）不对外提供
            return (New-ErrorResult 404 '没有找到这个页面。')
        }
        if ($seg.IndexOf(':') -ge 0) {
            return (New-ErrorResult 400 '请求地址包含非法字符。')
        }
    }

    $rel = $decoded.TrimStart('/')
    if ($rel -eq '' -or $rel.EndsWith('/')) {
        $rel += 'index.html'
    }

    try {
        $candidate = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($script:Root, $rel.Replace('/', '\')))
    } catch {
        return (New-ErrorResult 400 '请求地址包含非法字符。')
    }

    # 目录穿越防护：解析后的绝对路径必须仍在站点根目录之内
    $rootPrefix = $script:Root + '\'
    if (-not $candidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        return (New-ErrorResult 403 '不允许访问站点目录之外的路径。')
    }

    if ([System.IO.Directory]::Exists($candidate)) {
        try {
            $candidate = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($candidate, 'index.html'))
        } catch {
            return (New-ErrorResult 404 '没有找到这个页面。')
        }
        if (-not $candidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            return (New-ErrorResult 403 '不允许访问站点目录之外的路径。')
        }
    }

    if (-not [System.IO.File]::Exists($candidate)) {
        return (New-ErrorResult 404 '这个文件不存在，可能已被移动或删除。')
    }

    $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
    $mime = $script:MimeTypes[$ext]
    if (-not $mime) { $mime = 'application/octet-stream' }

    try {
        $bytes = [System.IO.File]::ReadAllBytes($candidate)
    } catch {
        return (New-ErrorResult 500 '读取文件失败，请稍后重试。')
    }

    return @{
        Status      = 200
        Reason      = 'OK'
        ContentType = $mime
        Body        = $bytes
        File        = $candidate
    }
}

# 根据请求方法与目标生成响应对象（HTTP 头 + 正文字节）
function Get-StaticResponse {
    param(
        [string]$Method,
        [string]$Target
    )

    if ($Method -eq 'OPTIONS') {
        return @{
            Status      = 204
            Reason      = 'No Content'
            ContentType = 'text/plain; charset=utf-8'
            Body        = [byte[]]@()
            File        = $null
        }
    }
    if ($Method -ne 'GET' -and $Method -ne 'HEAD') {
        return (New-ErrorResult 405 '本服务只支持 GET / HEAD 请求。')
    }
    return (Resolve-RequestPath -Target $Target)
}

function Write-AccessLog {
    param(
        [string]$Method,
        [string]$Target,
        [hashtable]$Response
    )

    $path = ''
    if ($Target) { $path = $Target }
    if ($path.Length -gt 64) { $path = $path.Substring(0, 61) + '...' }

    $color = 'Gray'
    if ($Response.Status -ge 500) { $color = 'Red' }
    elseif ($Response.Status -ge 400) { $color = 'Yellow' }

    $sizeKb = [math]::Round($Response.Body.Length / 1024.0, 1)
    Write-Host ("  [{0}] {1,-4} {2} -> {3} ({4} KB)" -f (Get-Date -Format 'HH:mm:ss'), $Method, $path, $Response.Status, $sizeKb) -ForegroundColor $color
}

# ---------------------------------------------------------------------------
# HttpListener 模式（首选）
# ---------------------------------------------------------------------------

function Write-HttpListenerResponse {
    param(
        $Context,
        [hashtable]$Response
    )

    $res = $Context.Response
    $method = $Context.Request.HttpMethod.ToUpperInvariant()

    $res.StatusCode = [int]$Response.Status
    $res.ContentType = $Response.ContentType
    $res.ContentLength64 = [long]$Response.Body.Length
    $res.Headers.Add('Cache-Control', 'no-cache')
    $res.Headers.Add('X-Content-Type-Options', 'nosniff')
    $res.KeepAlive = $false

    if ($method -ne 'HEAD' -and $Response.Body.Length -gt 0) {
        $res.OutputStream.Write($Response.Body, 0, $Response.Body.Length)
    }
    $res.OutputStream.Close()
}

function Start-HttpListenerLoop {
    param($Listener)

    try {
        while ($Listener.IsListening) {
            $context = $null
            try {
                $context = $Listener.GetContext()
            } catch {
                # 监听器被停止（Ctrl+C / 窗口关闭）时退出
                break
            }

            try {
                $method = $context.Request.HttpMethod.ToUpperInvariant()
                $target = $context.Request.RawUrl
                $response = Get-StaticResponse -Method $method -Target $target
                Write-AccessLog -Method $method -Target $target -Response $response
                Write-HttpListenerResponse -Context $context -Response $response
            } catch {
                # 单个请求失败（例如浏览器提前断开）不应影响后续请求
                try { $context.Response.Abort() } catch { }
            }
        }
    } finally {
        try { $Listener.Stop() } catch { }
        try { $Listener.Close() } catch { }
    }
}

# ---------------------------------------------------------------------------
# TcpListener 兼容模式（HttpListener 不可用时的后备，同样零依赖）
# ---------------------------------------------------------------------------

function Read-HttpRequestHead {
    param([System.Net.Sockets.NetworkStream]$Stream)

    $buffer = New-Object byte[] 8192
    $sb = New-Object System.Text.StringBuilder
    # 只给请求头 2 秒：浏览器偶尔会预连接却不发数据，不能让一个空闲连接拖住整个队列
    $deadline = [DateTime]::UtcNow.AddSeconds(2)
    $marker = "`r`n`r`n"

    while ($sb.Length -lt 65536) {
        $remaining = [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds
        if ($remaining -le 0) { return $null }
        try {
            $Stream.ReadTimeout = [Math]::Max(200, $remaining)
            $n = $Stream.Read($buffer, 0, $buffer.Length)
        } catch {
            return $null
        }
        if ($n -le 0) { break }
        [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buffer, 0, $n))
        if ($sb.ToString().Contains($marker)) { break }
    }

    $text = $sb.ToString()
    if ($text.Length -eq 0) { return $null }
    $lineEnd = $text.IndexOf("`r`n")
    if ($lineEnd -lt 0) { $lineEnd = $text.IndexOf("`n") }
    if ($lineEnd -lt 0) { $lineEnd = $text.Length }
    $requestLine = $text.Substring(0, $lineEnd).Trim()
    if ($requestLine.Length -eq 0) { return $null }

    $parts = $requestLine -split '\s+'
    if ($parts.Count -lt 2) { return $null }

    return @{
        Method  = $parts[0].ToUpperInvariant()
        Target  = $parts[1]
        Version = if ($parts.Count -ge 3) { $parts[2] } else { 'HTTP/1.0' }
    }
}

function ConvertTo-HttpResponseBytes {
    param(
        [hashtable]$Response,
        [string]$Method
    )

    $head = "HTTP/1.1 $($Response.Status) $($Response.Reason)`r`n" +
            "Content-Type: $($Response.ContentType)`r`n" +
            "Content-Length: $($Response.Body.Length)`r`n" +
            "Cache-Control: no-cache`r`n" +
            "X-Content-Type-Options: nosniff`r`n" +
            "Connection: close`r`n`r`n"
    $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)

    if ($Method -eq 'HEAD' -or $Response.Body.Length -eq 0) {
        return ,$headBytes
    }

    $out = New-Object byte[] ($headBytes.Length + $Response.Body.Length)
    [System.Buffer]::BlockCopy($headBytes, 0, $out, 0, $headBytes.Length)
    [System.Buffer]::BlockCopy($Response.Body, 0, $out, $headBytes.Length, $Response.Body.Length)
    return ,$out
}

function Start-TcpListenerLoop {
    param([System.Net.Sockets.TcpListener]$Listener)

    try {
        while ($true) {
            $client = $null
            try {
                $client = $Listener.AcceptTcpClient()
                $client.NoDelay = $true
                $stream = $client.GetStream()

                $req = Read-HttpRequestHead -Stream $stream
                if ($null -eq $req) { continue }

                $response = Get-StaticResponse -Method $req.Method -Target $req.Target
                Write-AccessLog -Method $req.Method -Target $req.Target -Response $response

                $bytes = ConvertTo-HttpResponseBytes -Response $response -Method $req.Method
                $stream.Write($bytes, 0, $bytes.Length)
                $stream.Flush()
            } catch {
                # 单个客户端断开或超时：忽略并继续服务
                if ($null -eq $client) {
                    if (-not $Listener.Server.IsBound) { break }
                }
            } finally {
                if ($null -ne $client) {
                    try { $client.Close() } catch { }
                }
            }
        }
    } finally {
        try { $Listener.Stop() } catch { }
    }
}

# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------

$Port = Resolve-ServerPort -Requested $Port
$localUrl = "http://127.0.0.1:$Port/"
$url = $localUrl
$lanUrl = $null
$server = $null
$mode = ''

if (-not $Lan -and [System.Net.HttpListener]::IsSupported) {
    $http = $null
    try {
        $http = New-Object System.Net.HttpListener
        $http.Prefixes.Add($url)
        $http.Start()
        $server = $http
        $mode = 'HttpListener'
    } catch {
        $reasonText = $_.Exception.Message
        if ($_.Exception.InnerException) { $reasonText = $_.Exception.InnerException.Message }
        if ($http) { try { $http.Close() } catch { } }
        Write-Host ("[提示] HttpListener 未能启动（{0}），改用 TcpListener 兼容模式。" -f $reasonText) -ForegroundColor Yellow
    }
}

if ($null -eq $server) {
    try {
        $bindAddress = if ($Lan) { [System.Net.IPAddress]::Any } else { [System.Net.IPAddress]::Loopback }
        $tcp = [System.Net.Sockets.TcpListener]::new($bindAddress, $Port)
        $tcp.Start()
        $server = $tcp
        if ($Lan) { $mode = 'TcpListener（局域网）' } else { $mode = 'TcpListener' }
    } catch {
        $bindError = $_.Exception.Message
        if ($_.Exception.InnerException) { $bindError = $_.Exception.InnerException.Message }
        Write-Host ''
        Write-Host ("[错误] 无法在 {0} 启动本地服务：{1}" -f $url, $bindError) -ForegroundColor Red
        Write-Host ("        端口 {0} 可能已被其他程序占用。请关闭占用该端口的程序，或换一个端口再试：" -f $Port) -ForegroundColor Yellow
        Write-Host ("        `$env:PORT = {0}; .\serve.ps1     （或  .\serve.ps1 -Port {0}）" -f ($Port + 1)) -ForegroundColor Yellow
        Write-Host ''
        exit 1
    }
}

if ($Lan) {
    $lanIp = Get-LanIPv4
    if ($lanIp) {
        $lanUrl = "http://{0}:{1}/" -f $lanIp, $Port
    } else {
        Write-Host '[警告] 没有检测到可用的局域网 IPv4 地址；请检查电脑是否已连接 Wi‑Fi / 以太网。' -ForegroundColor Yellow
    }
}

Write-Host ''
Write-Host '  ┌──────────────────────────────────────────────────┐' -ForegroundColor DarkGray
Write-Host '  │            山河食帖 · 本地静态服务器              │' -ForegroundColor Green
Write-Host '  └──────────────────────────────────────────────────┘' -ForegroundColor DarkGray
Write-Host ("   本机访问 : {0}" -f $localUrl) -ForegroundColor Cyan
if ($Lan) {
    if ($lanUrl) {
        Write-Host ("   手机访问 : {0}" -f $lanUrl) -ForegroundColor Yellow
    }
    Write-Host '   手机要求 : 与电脑连接同一个 Wi‑Fi；首次启动若弹出 Windows 防火墙，请勾选“专用网络”并允许。'
} else {
    Write-Host '   手机访问 : 当前只允许本机。需要手机扫码时，请改用“手机扫码打开.bat”或加 -Lan。'
}
Write-Host ("   站点目录 : {0}" -f $script:Root)
Write-Host ("   服务模式 : {0}" -f $mode)
Write-Host '   停止服务 : 在本窗口按 Ctrl+C，或直接关闭窗口'
Write-Host ''

if (-not $NoBrowser -and $env:NO_BROWSER -ne '1') {
    try {
        $openUrl = $localUrl
        if ($Lan -and $lanUrl -and (Test-Path (Join-Path $script:Root 'share.html'))) {
            $openUrl = '{0}share.html?url={1}' -f $localUrl, [uri]::EscapeDataString($lanUrl)
        }
        Start-Process -FilePath $openUrl | Out-Null
        if ($Lan -and $lanUrl) {
            Write-Host '   已打开手机扫码页；也可以直接复制上面的“手机访问”地址。' -ForegroundColor DarkGray
        } else {
            Write-Host '   已用默认浏览器打开页面；没有弹出的话，请手动复制上面的访问地址。' -ForegroundColor DarkGray
        }
    } catch {
        Write-Host ("   [提示] 未能自动打开浏览器（{0}），请手动访问上面的地址。" -f $_.Exception.Message) -ForegroundColor Yellow
    }
}
Write-Host ''

if ($mode -eq 'HttpListener') {
    Start-HttpListenerLoop -Listener ([System.Net.HttpListener]$server)
} else {
    Start-TcpListenerLoop -Listener ([System.Net.Sockets.TcpListener]$server)
}
