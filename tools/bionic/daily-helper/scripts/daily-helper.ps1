param(
    [ValidateSet('list','set_completion','launch','topup_monthcard','set_pool_date','set_pool_info','add_pulls','ledger_list','add_ledger')][string]$Action = 'list',
    [string]$GameId = '',
    [ValidateSet('daily','weekly','')][string]$Field = '',
    [ValidateSet('true','false','')][string]$Done = '',
    [string]$RequestId = '',
    [string]$PoolDate = '',
    [ValidateSet('character','weapon','')][string]$Pool = '',
    [string]$Count = '',
    [string]$Game = '',
    [string]$SubType = '',
    [string]$Tag = '',
    [string]$Amount = '',
    [string]$Date = '',
    [ValidateSet('month','quarter','year','all','')][string]$Period = '',
    [string]$Limit = '',
    [string]$CurrentUp, [string]$NextStart, [string]$NextUp, [string]$NextEnd
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
if (-not $RequestId) { $RequestId = [Guid]::NewGuid().ToString('N') }
function Fail([string]$Code, [string]$Message) {
    @{ok=$false;requestId=$RequestId;code=$Code;message=$Message} | ConvertTo-Json -Compress -Depth 10
    exit 1
}
if ($RequestId -notmatch '\A[A-Za-z0-9_-]{8,80}\z') { Fail 'invalid_arguments' 'RequestId格式无效' }
$needsGameId = $Action -notin @('list','ledger_list','add_ledger')
if ($needsGameId -and -not $GameId) { Fail 'invalid_arguments' '请先查看列表并使用返回的游戏id' }
if ($Action -eq 'set_completion' -and (-not $Field -or -not $Done)) { Fail 'invalid_arguments' '设置完成状态需要Field和Done（true或false）' }
$request = @{requestId=$RequestId;action=$Action}
if ($needsGameId) { $request.gameId = $GameId }
if ($Action -eq 'set_completion') { $request.field=$Field; $request.done=($Done -eq 'true') }
if ($Action -eq 'set_pool_date') {
    $parsedPoolDate = [datetime]::MinValue
    if ($PoolDate -notmatch '\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z' -or -not [datetime]::TryParseExact($PoolDate,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$parsedPoolDate)) { Fail 'invalid_arguments' '请提供有效的YYYY-MM-DD卡池日期' }
    $request.date = $PoolDate
}
if ($Action -eq 'set_pool_info') {
    $keys = @{PoolDate='poolEndDate'; CurrentUp='currentUp'; NextStart='nextStart'; NextEnd='nextEnd'; NextUp='nextUp'}
    foreach ($key in $keys.Keys) {
        if (-not $PSBoundParameters.ContainsKey($key)) { continue }
        $value = [string]$PSBoundParameters[$key]
        if ($key -in 'PoolDate','NextStart','NextEnd') {
            $parsed = [datetime]::MinValue
            if ($value -and -not [datetime]::TryParseExact($value,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$parsed)) { Fail 'invalid_arguments' '卡池日期须为有效的YYYY-MM-DD日期' }
        } elseif ($value.Length -gt 80 -or $value -match '[\r\n]') { Fail 'invalid_arguments' 'UP角色须为80字符以内的单行文本' }
        $request[$keys[$key]] = $value
    }
    if ($request.Count -eq 3) { Fail 'invalid_arguments' '至少提供一项卡池信息' }
}
if ($Action -eq 'add_pulls') {
    if (-not $Pool -or $Count -notmatch '\A[1-9][0-9]{0,4}\z') { Fail 'invalid_arguments' '请明确角色/武器池，并提供1到99999的整数抽数' }
    $request.pool=$Pool; $request.count=[int]$Count
}
if ($Action -eq 'ledger_list') {
    if ($Period) { $request.period = $Period }
    if ($Game) {
        $cleanGame = $Game.Trim()
        if ($cleanGame.Length -gt 64) { Fail 'invalid_arguments' '游戏名称过长' }
        $request.game = $cleanGame
    }
    if ($Limit) {
        if ($Limit -notmatch '\A[1-9][0-9]{0,2}\z' -or [int]$Limit -gt 500) { Fail 'invalid_arguments' 'Limit必须为1到500的整数' }
        $request.limit = [int]$Limit
    }
}
if ($Action -eq 'add_ledger') {
    $cleanGame = $Game.Trim()
    $cleanSubType = $SubType.Trim()
    $cleanTag = $Tag.Trim()
    $validSubTypes = @('氪金','大小月卡/通行证','本体买断','DLC/扩展包')
    if (-not $cleanGame -or $cleanGame.Length -gt 64) { Fail 'invalid_arguments' '请提供有效的游戏名称（1到64个字符）' }
    if ($cleanSubType -notin $validSubTypes) { Fail 'invalid_arguments' '消费类别必须为：氪金、大小月卡/通行证、本体买断 或 DLC/扩展包' }
    if (-not $cleanTag -or $cleanTag.Length -gt 120) { Fail 'invalid_arguments' '请提供有效的消费内容（1到120个字符）' }
    $parsedAmount = [decimal]0
    if ($Amount -notmatch '\A[0-9]+(\.[0-9]{1,2})?\z' -or -not [decimal]::TryParse($Amount,[Globalization.NumberStyles]::Number,[Globalization.CultureInfo]::InvariantCulture,[ref]$parsedAmount) -or $parsedAmount -le 0 -or $parsedAmount -gt 9999999) {
        Fail 'invalid_arguments' '金额必须为大于0且最多两位小数的有效数字'
    }
    $request.game = $cleanGame
    $request.subType = $cleanSubType
    $request.tag = $cleanTag
    $request.amount = $parsedAmount
    if ($Date) {
        $parsedDate = [datetime]::MinValue
        if ($Date -notmatch '\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z' -or -not [datetime]::TryParseExact($Date,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$parsedDate)) {
            Fail 'invalid_arguments' '消费日期必须为有效的YYYY-MM-DD日期'
        }
        $request.date = $Date
    }
}
$connectionFile = Join-Path $env:LOCALAPPDATA 'PersonalGRhineTerminal\assistant-endpoint.json'
if (-not (Test-Path -LiteralPath $connectionFile)) { Fail 'not_running' '请先打开日常小助手v0.7.0或更新版' }
try { $endpointJson = [IO.File]::ReadAllText($connectionFile) }
catch { Fail 'connection_error' '无法读取小助手连接信息，请重新打开小助手' }
try { $endpoint = ConvertFrom-Json -InputObject $endpointJson }
catch { Fail 'invalid_connection' '本地连接信息无效，请重新打开小助手' }
$processId = 0
if ($endpointJson.TrimStart().StartsWith('[') -or $endpoint -isnot [pscustomobject] -or
    $endpoint.pid -is [array] -or
    ($null -ne $endpoint.pid -and (-not [int]::TryParse([string]$endpoint.pid, [ref]$processId) -or $processId -le 0)) -or
    $endpoint.port -is [array] -or $endpoint.token -isnot [string] -or $endpoint.port -notmatch '\A[0-9]{1,5}\z' -or $endpoint.token -cnotmatch '\A[a-f0-9]{32}\z') { Fail 'invalid_connection' '本地连接信息无效，请重新打开小助手' }
$portNumber = [int]$endpoint.port
$desktopToken = [string]$endpoint.token
if ($portNumber -lt 20000 -or $portNumber -gt 65000) { Fail 'invalid_connection' '本地连接端口无效' }
# 进程可能崩过：发现文件还在但 pid 已死，直接判 not_running，别去撞连接
if ($endpoint.pid) {
    $alive = $null -ne (Get-Process -Id $processId -ErrorAction SilentlyContinue)
    if (-not $alive) { Fail 'not_running' '小助手已退出（发现文件是上次残留），请重新打开' }
}
$address = "http://127.0.0.1:${portNumber}/"
try {
    $body = [Text.Encoding]::UTF8.GetBytes(($request | ConvertTo-Json -Compress))
    # Keep the connection URL and token inside this helper; output only operation results.
    Add-Type -AssemblyName System.Net.Http
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    try {
        $client.Timeout = [TimeSpan]::FromSeconds(40)
        $client.DefaultRequestHeaders.Add('X-Desktop-Token', $desktopToken)
        $content = [System.Net.Http.ByteArrayContent]::new($body)
        $content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse('application/json; charset=utf-8')
        $reply = $client.PostAsync(($address + 'api/assistant/command'), $content).GetAwaiter().GetResult()
        if ([int]$reply.StatusCode -ge 300 -and [int]$reply.StatusCode -lt 400) { throw 'Unexpected redirect' }
        $response = ConvertFrom-Json -InputObject ($reply.Content.ReadAsStringAsync().GetAwaiter().GetResult())
        if (-not $reply.IsSuccessStatusCode -and $response.error -is [string]) {
            Fail 'request_failed' $response.error
        }
        if ($response.ok -isnot [bool] -or (-not $reply.IsSuccessStatusCode -and $response.ok)) {
            throw 'Invalid error response'
        }
    } finally {
        if ($reply) { $reply.Dispose() }
        if ($content) { $content.Dispose() }
        $client.Dispose()
    }
    $response | ConvertTo-Json -Compress -Depth 15
    if ($response.ok -ne $true) { exit 1 }
} catch {
    Fail 'connection_error' '未收到有效执行结果。请检查小助手是否已升级并打开；不要重复充值、累加抽数或启动游戏，可使用相同RequestId查询或检查界面'
}

