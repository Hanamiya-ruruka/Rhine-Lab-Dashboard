using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

public partial class RhineTerminal
{
    const string AssistantPrefix = "/api/assistant/";
    const string AssistantVersion = "3.0";
    const int AssistantBodyLimit = 4194304;

    readonly object assistantLock = new object();
    readonly SemaphoreSlim assistantWake = new SemaphoreSlim(0, 1);
    int assistantWaiters;
    bool assistantStopped;
    readonly Queue<AssistantJob> assistantQueue = new Queue<AssistantJob>();
    readonly Dictionary<string, AssistantJob> assistantJobs = new Dictionary<string, AssistantJob>();
    string assistantSettingsFile, assistantEndpointFile;
    bool assistantEnabled;
    HttpListener assistantListener;

    sealed class AssistantJob
    {
        public string Id, Signature, Lease;
        public object Request, Result;
        public bool Dispatched, ReadOnly, LocalWatcher;
        public DateTime CreatedAt;
        public readonly TaskCompletionSource<bool> Finished =
            new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    void LoadAssistantSettings()
    {
        assistantSettingsFile = Path.Combine(dataDir, "assistant-settings.json");
        assistantEndpointFile = Path.Combine(homeDir, "assistant-endpoint.json");
        object enabled;
        assistantEnabled = ReadAssistantSettings().TryGetValue("enabled", out enabled) && enabled is bool && (bool)enabled;
    }

    Dictionary<string, object> ReadAssistantSettings()
    {
        try
        {
            string raw = ReadOptionalSnapshotText(assistantSettingsFile);
            if (raw != null)
            {
                var settings = Json().DeserializeObject(raw) as Dictionary<string, object>;
                if (settings != null) return settings;
            }
        }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        return new Dictionary<string, object>();
    }

    void StartAssistantListener()
    {
        DeleteAssistantEndpoint();
        string token;
        var randomBytes = new byte[16];
        using (var random = RandomNumberGenerator.Create())
        {
            random.GetBytes(randomBytes);
            token = BitConverter.ToString(randomBytes).Replace("-", "").ToLowerInvariant();
        }

        var ports = new Random();
        for (int attempt = 0; attempt < 20; attempt++)
        {
            int port = ports.Next(20000, 65001);
            var listener = new HttpListener();
            listener.Prefixes.Add("http://127.0.0.1:" + port + "/");
            try { listener.Start(); }
            catch (HttpListenerException) { listener.Close(); continue; }

            try
            {
                using (var process = Process.GetCurrentProcess())
                    WriteAtomic(assistantEndpointFile, Json().Serialize(new
                    {
                        port, token, pid = process.Id, version = AssistantVersion,
                        startedAt = DateTimeOffset.UtcNow.ToString("o")
                    }));
            }
            catch
            {
                listener.Close();
                throw;
            }

            assistantListener = listener;
            watcherPort = port;
            FormClosed += (sender, args) => StopAssistantListener();
            Application.ApplicationExit += OnAssistantApplicationExit;
            AcceptAssistantRequests(listener, token);
            return;
        }
        Trace("AI: 无法绑定回环端口");
    }

    void OnAssistantApplicationExit(object sender, EventArgs args) { StopAssistantListener(); }

    void StopAssistantListener()
    {
        lock (assistantLock)
        {
            if (assistantStopped) return;
            assistantStopped = true;
            DrainAssistantWaiters();
        }
        if (assistantListener == null) return;
        Application.ApplicationExit -= OnAssistantApplicationExit;
        assistantListener.Close();
        assistantListener = null;
        DeleteAssistantEndpoint();
    }

    void DeleteAssistantEndpoint()
    {
        try { File.Delete(assistantEndpointFile); }
        catch (IOException ex) { Trace("IPC " + ex.Message); }
        catch (UnauthorizedAccessException ex) { Trace("IPC " + ex.Message); }
    }

    async void AcceptAssistantRequests(HttpListener listener, string token)
    {
        try
        {
            while (listener.IsListening)
            {
                var context = await listener.GetContextAsync().ConfigureAwait(false);
                // Keep request I/O independent of the accept loop. The handler
                // owns all transport errors, including a client disappearing at close.
                QueueAssistantRequest(context, token);
            }
        }
        catch (ObjectDisposedException) { }
        catch (HttpListenerException) { }
        catch (Exception error) { Trace("IPC accept " + error.GetType().Name); }
    }

    void QueueAssistantRequest(HttpListenerContext context, string token)
    {
        lock (assistantLock)
        {
            if (assistantStopped) { context.Response.Abort(); return; }
        }
        Task.Run(() => ServeAssistantRequest(context, token)).ContinueWith(task =>
        {
            if (task.IsFaulted) Trace("IPC request " + task.Exception.GetBaseException().GetType().Name);
        }, TaskScheduler.Default);
    }

    async Task ServeAssistantRequest(HttpListenerContext context, string token)
    {
        try
        {
            var request = context.Request;
            var response = context.Response;
            string secret = watcherSecret;
            bool localWatcher = secret != null && String.Equals(request.Headers["X-Desktop-Token"], secret, StringComparison.Ordinal);
            if ((!localWatcher && !String.Equals(request.Headers["X-Desktop-Token"], token, StringComparison.Ordinal)) ||
                !IPAddress.IsLoopback(request.RemoteEndPoint.Address) ||
                !IPAddress.Loopback.Equals(request.LocalEndPoint.Address))
            {
                response.StatusCode = 403;
                return;
            }
            string path = request.Url.AbsolutePath;
            if (path != AssistantPrefix + "command" &&
                (localWatcher || request.HttpMethod != "GET" || path != AssistantPrefix + "settings"))
            {
                response.StatusCode = 404;
                return;
            }

            ApiResult result;
            try
            {
                string body = request.HttpMethod == "POST" ? await ReadAssistantBodyAsync(request).ConfigureAwait(false) : "";
                string route = path.Substring("/api/".Length);
                result = await DispatchAssistantAsync(route, request.HttpMethod, body, false, localWatcher).ConfigureAwait(false);
            }
            catch (Exception error) { result = ApiResult.Fail(400, error.Message); }

            var payload = utf8.GetBytes(result.Body);
            response.StatusCode = result.Status;
            response.ContentType = "application/json; charset=utf-8";
            response.Headers["Cache-Control"] = "no-store";
            response.ContentLength64 = payload.Length;
            await response.OutputStream.WriteAsync(payload, 0, payload.Length).ConfigureAwait(false);
        }
        catch (IOException) { }
        catch (HttpListenerException) { }
        catch (ObjectDisposedException) { }
        catch (Exception ex) { Trace("IPC " + ex.GetType().Name); }
        finally {
            try { context.Response.Close(); }
            catch (Exception ex) { Trace("IPC close " + ex.GetType().Name); }
        }
    }

    static async Task<string> ReadAssistantBodyAsync(HttpListenerRequest request)
    {
        if (request.ContentLength64 > AssistantBodyLimit) throw new Exception("请求体大小无效");
        using (var buffer = new MemoryStream())
        {
            var chunk = new byte[8192];
            int read;
            while ((read = await request.InputStream.ReadAsync(chunk, 0, chunk.Length).ConfigureAwait(false)) > 0)
            {
                if (buffer.Length + read > AssistantBodyLimit) throw new Exception("请求体大小无效");
                buffer.Write(chunk, 0, read);
            }
            return utf8.GetString(buffer.ToArray());
        }
    }

    void WakeAssistantPoll()
    {
        lock (assistantLock)
        {
            if (!assistantStopped && assistantWake.CurrentCount == 0) assistantWake.Release();
        }
    }

    static ApiResult AssistantJson(object body) { return ApiResult.Ok(Json().Serialize(body)); }

    static object AssistantError(string id, string code, string message)
    {
        return new { ok = false, requestId = id, code, message };
    }

    async Task<ApiResult> DispatchAssistantAsync(string route, string method, string body, bool fromWebView = false, bool localWatcher = false)
    {
        if (route == "assistant/settings" && method == "GET")
        {
            lock (assistantLock) return AssistantJson(new { enabled = assistantEnabled, version = AssistantVersion });
        }
        if (method != "POST") return ApiResult.Fail(405, "请求方法不支持");

        var request = Json().DeserializeObject(body) as Dictionary<string, object>;
        if (request == null) throw new Exception("指令格式无效");
        switch (route)
        {
            case "assistant/settings": return SetAssistantSettings(request);
            case "assistant/poll":
                var job = await PollAssistantAsync();
                return AssistantJson(new
                {
                    command = job == null ? null : new { requestId = job.Id, lease = job.Lease, signature = job.Signature, request = job.Request, localWatcher = job.LocalWatcher }
                });
            case "assistant/complete": return CompleteAssistantJob(request);
            case "assistant/command": return await SubmitAssistantCommandAsync(request, localWatcher).ConfigureAwait(false);
            default:
                return new ApiResult
                {
                    Status = 404,
                    Body = Json().Serialize(AssistantError(null, "unsupported", "不支持的AI接口"))
                };
        }
    }

    ApiResult SetAssistantSettings(Dictionary<string, object> request)
    {
        object value;
        if (!request.TryGetValue("enabled", out value) || !(value is bool)) throw new Exception("开关值无效");
        bool enabled = (bool)value;
        lock (assistantLock)
        {
            var settings = ReadAssistantSettings();
            settings["enabled"] = enabled;
            WriteAtomic(assistantSettingsFile, Json().Serialize(settings));
            assistantEnabled = enabled;
            if (!enabled)
            {
                foreach (var job in assistantJobs.Values)
                {
                    if (job.Result != null || job.LocalWatcher) continue;
                    // A leased command can still be saving in the WebView. Keep its
                    // lease and accept its eventual receipt under the original ID.
                    if (!job.Dispatched)
                        job.Result = AssistantError(job.Id, "not_executed", "AI操作已关闭，指令未执行");
                    job.Finished.TrySetResult(true);
                }
            }
        }
        WakeAssistantPoll();
        return AssistantJson(new { ok = true, enabled });
    }

    // Called under assistantLock. Each departing waiter wakes the next, including
    // WebView polls that never passed through the HTTP listener.
    void DrainAssistantWaiters()
    {
        if (assistantWaiters == 0) assistantWake.Dispose();
        else if (assistantWake.CurrentCount == 0) assistantWake.Release();
    }

    async Task<AssistantJob> PollAssistantAsync()
    {
        var elapsed = Stopwatch.StartNew();
        while (elapsed.ElapsedMilliseconds < 5000)
        {
            lock (assistantLock)
            {
                if (assistantStopped) return null;
                while (assistantQueue.Count > 0)
                {
                    var job = assistantQueue.Dequeue();
                    if (job.Result != null || (!job.LocalWatcher && !assistantEnabled)) continue;
                    job.Dispatched = true;
                    job.Lease = Guid.NewGuid().ToString("N");
                    if (assistantQueue.Count > 0) WakeAssistantPoll();
                    return job;
                }
                assistantWaiters++;
            }
            try
            {
                int remaining = 5000 - (int)elapsed.ElapsedMilliseconds;
                if (remaining > 0) await assistantWake.WaitAsync(remaining).ConfigureAwait(false);
            }
            finally
            {
                lock (assistantLock)
                {
                    assistantWaiters--;
                    if (assistantStopped) DrainAssistantWaiters();
                }
            }
        }
        return null;
    }

    ApiResult CompleteAssistantJob(Dictionary<string, object> request)
    {
        string id = AssistantString(request, "requestId"), lease = AssistantString(request, "lease");
        object result, ok;
        var answer = request.TryGetValue("result", out result) ? result as Dictionary<string, object> : null;
        if (answer == null || !answer.TryGetValue("ok", out ok) || !(ok is bool)) throw new Exception("操作结果无效");
        lock (assistantLock)
        {
            AssistantJob job;
            if (!assistantJobs.TryGetValue(id, out job) || !job.Dispatched || job.Lease != lease)
                throw new Exception("指令回执无效");
            if (job.Result == null)
            {
                answer["requestId"] = id;
                job.Result = answer;
                job.Finished.TrySetResult(true);
            }
        }
        return AssistantJson(new { ok = true });
    }

    async Task<ApiResult> SubmitAssistantCommandAsync(Dictionary<string, object> request, bool localWatcher)
    {
        string requestId = AssistantString(request, "requestId"), action = AssistantString(request, "action");
        if (!Regex.IsMatch(requestId, @"\A[A-Za-z0-9_-]{8,80}\z")) throw new Exception("指令编号无效");
        if (action != "list" && action != "set_completion" && action != "launch" &&
            action != "topup_monthcard" && action != "set_pool_date" && action != "set_pool_info" && action != "add_pulls" &&
            action != "ledger_list" && action != "add_ledger")
            throw new Exception("不支持此AI操作");

        string gameId = AssistantString(request, "gameId"), field = AssistantString(request, "field");
        if (action != "list" && action != "ledger_list" && action != "add_ledger" &&
            (String.IsNullOrEmpty(gameId) || gameId.Length > 128))
            throw new Exception("缺少有效游戏编号");
        object done, count;
        request.TryGetValue("done", out done);
        request.TryGetValue("count", out count);
        if (action == "set_completion" && ((field != "daily" && field != "weekly") || !(done is bool)))
            throw new Exception("完成状态参数无效");

        object expectedDayValue, expectedDailyRevision;
        bool hasDay = request.TryGetValue("expectedDay", out expectedDayValue);
        bool hasRevision = request.TryGetValue("expectedDailyRevision", out expectedDailyRevision);
        if (localWatcher && action != "list" && !(action == "set_completion" && hasDay && hasRevision))
            throw new Exception("本地计时服务只允许查询及受保护的日常打卡");
        if (hasDay || hasRevision)
        {
            DateTime expectedDate;
            var expectedDay = expectedDayValue as string;
            if (!hasDay || !hasRevision || action != "set_completion" || field != "daily" || !true.Equals(done) ||
                !DateTime.TryParseExact(expectedDay, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out expectedDate) ||
                (!(expectedDailyRevision is int) && !(expectedDailyRevision is long)) ||
                Convert.ToInt64(expectedDailyRevision) < 0 || Convert.ToInt64(expectedDailyRevision) > 9007199254740991L)
                throw new Exception("自动日常的预期业务日或版本无效");
        }

        string date = AssistantString(request, "date"), pool = AssistantString(request, "pool");
        DateTime parsedDate;
        if (action == "set_pool_date" && (!Regex.IsMatch(date, @"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z") ||
            !DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsedDate)))
            throw new Exception("卡池日期必须为有效的YYYY-MM-DD日期");
        var poolInfo = new Dictionary<string, string>();
        if (action == "set_pool_info")
        {
            foreach (string key in new[] { "poolEndDate", "currentUp", "nextStart", "nextEnd", "nextUp" })
            {
                object raw;
                if (!request.TryGetValue(key, out raw)) continue;
                string value = raw as string;
                if (value == null) throw new Exception("卡池信息必须是字符串");
                if (key == "poolEndDate" || key == "nextStart" || key == "nextEnd")
                {
                    if (value.Length != 0 && !DateTime.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsedDate))
                        throw new Exception("卡池日期必须为有效的YYYY-MM-DD日期");
                }
                else if (value.Length > 80 || Regex.IsMatch(value, @"[\r\n]"))
                    throw new Exception("UP角色须为80字符以内的单行文本");
                poolInfo.Add(key, value);
            }
            if (poolInfo.Count == 0) throw new Exception("至少提供一项卡池信息");
        }
        if (action == "add_pulls" && ((pool != "character" && pool != "weapon") ||
            !(count is int) || (int)count < 1 || (int)count > 99999))
            throw new Exception("请明确角色/武器池，并提供1到99999的整数抽数");

        string game = AssistantString(request, "game").Trim();
        string subType = AssistantString(request, "subType").Trim();
        string tag = AssistantString(request, "tag").Trim();
        string period = AssistantString(request, "period").Trim();
        object limitObj;
        request.TryGetValue("limit", out limitObj);
        decimal parsedAmount = 0m;
        if (action == "ledger_list")
        {
            if (!String.IsNullOrEmpty(period) && period != "month" && period != "quarter" && period != "year" && period != "all")
                throw new Exception("账本统计周期必须为 month/quarter/year/all");
            if (game.Length > 64)
                throw new Exception("游戏名称过长");
            if (limitObj != null && (!(limitObj is int) || (int)limitObj < 1 || (int)limitObj > 500))
                throw new Exception("查询条数上限必须为1到500的整数");
        }
        if (action == "add_ledger")
        {
            if (String.IsNullOrEmpty(game) || game.Length > 64)
                throw new Exception("请提供有效的游戏名称（1到64个字符）");
            if (subType != "氪金" && subType != "大小月卡/通行证" && subType != "本体买断" && subType != "DLC/扩展包")
                throw new Exception("消费类别必须为：氪金、大小月卡/通行证、本体买断 或 DLC/扩展包");
            if (String.IsNullOrEmpty(tag) || tag.Length > 120)
                throw new Exception("请提供有效的消费内容（1到120个字符）");
            if (!AssistantDecimal(request, "amount", out parsedAmount) || parsedAmount <= 0m ||
                parsedAmount > 9999999m || Math.Round(parsedAmount, 2) != parsedAmount)
                throw new Exception("金额必须为大于0且最多两位小数的有效数字");
            if (!String.IsNullOrEmpty(date) && (!Regex.IsMatch(date, @"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z") ||
                !DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsedDate)))
                throw new Exception("消费日期必须为有效的YYYY-MM-DD日期");
        }

        string signature = Json().Serialize(new
        {
            action, gameId, field, date, pool, done, count, expectedDay = expectedDayValue, expectedDailyRevision,
            game, subType, tag, period, limit = limitObj,
            amount = action == "add_ledger" ? (object)parsedAmount : null
        });
        // Preserve existing receipt signatures for all previous commands.
        if (action == "set_pool_info") signature = Json().Serialize(new { action, gameId, poolInfo });
        AssistantJob current;
        lock (assistantLock)
        {
            if (!localWatcher && !assistantEnabled)
                return AssistantJson(AssistantError(requestId, "disabled", "AI 操作已关闭"));
            if (assistantJobs.TryGetValue(requestId, out current))
            {
                if (current.LocalWatcher != localWatcher) throw new Exception("指令来源不匹配");
                if (current.Signature != signature) throw new Exception("同一指令编号不能用于不同操作");
            }
            else
            {
                if (action == "add_ledger" || action == "add_pulls" || action == "topup_monthcard")
                {
                    var saved = FindCommittedAssistantResult(requestId, signature, action == "add_ledger" ? ledgerFile : stateFile);
                    if (saved != null) return AssistantJson(saved);
                }
                // Completed read-only requests can expire without replaying side effects.
                var expiration = DateTime.UtcNow.AddMinutes(-10);
                var expired = new List<string>();
                foreach (var job in assistantJobs.Values)
                    if (job.ReadOnly && job.Finished.Task.IsCompleted && job.CreatedAt < expiration) expired.Add(job.Id);
                foreach (var id in expired) assistantJobs.Remove(id);
                if (assistantJobs.Count >= 4096)
                    return AssistantJson(AssistantError(requestId, "session_full", "本次运行的AI指令记录已满，请退出并重新打开小助手"));
                int waiting = 0;
                foreach (var job in assistantJobs.Values) if (!job.Finished.Task.IsCompleted) waiting++;
                if (waiting >= 6)
                    return AssistantJson(AssistantError(requestId, "busy", "AI指令正在处理，请稍后重试"));
                current = new AssistantJob
                {
                    Id = requestId, Signature = signature, Request = request, LocalWatcher = localWatcher,
                    ReadOnly = action == "list" || action == "ledger_list", CreatedAt = DateTime.UtcNow
                };
                assistantJobs.Add(requestId, current);
                assistantQueue.Enqueue(current);
            }
        }
        WakeAssistantPoll();
        if (!current.Finished.Task.IsCompleted)
            await Task.WhenAny(current.Finished.Task, Task.Delay(25000)).ConfigureAwait(false);

        lock (assistantLock)
        {
            // End the wait, not the lease. An unacknowledged command must never
            // be queued a second time, but cannot occupy an active slot forever.
            current.Finished.TrySetResult(true);
            if (current.Result == null && !current.Dispatched)
            {
                current.Result = AssistantError(requestId, "not_executed", "小助手界面未响应，指令未执行。请打开窗口后重试");
            }
            if (current.Result == null && (action == "add_ledger" || action == "add_pulls" || action == "topup_monthcard"))
                current.Result = FindCommittedAssistantResult(requestId, signature, action == "add_ledger" ? ledgerFile : stateFile);
            return AssistantJson(current.Result ?? AssistantError(requestId, "outcome_unknown",
                "指令已交给界面，尚未收到结果。不要重复启动；使用相同RequestId查询结果或检查界面"));
        }
    }

    static object FindCommittedAssistantResult(string requestId, string signature, string path)
    {
        lock (dataLock)
        {
            var document = ReadOptionalJson<Dictionary<string, object>>(path);
            object rawReceipts, rawReceipt, result;
            if (document == null) return null;
            object archived;
            if (document.TryGetValue("retiredAssistantIds", out archived))
            {
                var ids = archived as System.Collections.IList;
                if (ids == null) throw new InvalidDataException("历史指令编号格式无效");
                if (ids.Contains(requestId))
                    return AssistantError(requestId, "receipt_expired", "该指令已执行，详细回执已过期，请核对记录。请勿重复提交");
            }
            if (!document.TryGetValue("assistantReceipts", out rawReceipts)) return null;
            var receipts = rawReceipts as Dictionary<string, object>;
            if (receipts == null) throw new InvalidDataException("指令回执格式无效");
            if (!receipts.TryGetValue(requestId, out rawReceipt)) return null;
            var receipt = rawReceipt as Dictionary<string, object>;
            if (receipt == null || AssistantString(receipt, "signature") != signature)
                return AssistantError(requestId, "request_id_conflict", "同一指令编号不能用于不同操作");
            if (!receipt.TryGetValue("result", out result) || !(result is Dictionary<string, object>))
                throw new InvalidDataException("指令回执结果无效");
            var answer = (Dictionary<string, object>)result;
            answer["requestId"] = requestId;
            return answer;
        }
    }

    static string AssistantString(Dictionary<string, object> value, string key)
    {
        object item;
        return value.TryGetValue(key, out item) && item is string ? (string)item : "";
    }

    static bool AssistantDecimal(Dictionary<string, object> value, string key, out decimal parsed)
    {
        parsed = 0m;
        object item;
        if (!value.TryGetValue(key, out item) || item == null) return false;
        if (item is int) { parsed = (int)item; return true; }
        if (item is long) { parsed = (long)item; return true; }
        if (item is decimal) { parsed = (decimal)item; return true; }
        if (item is double)
        {
            double d = (double)item;
            if (Double.IsNaN(d) || Double.IsInfinity(d)) return false;
            try { parsed = Convert.ToDecimal(d); return true; }
            catch (OverflowException) { return false; }
        }
        return false;
    }
}
