using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;

public partial class RhineTerminal
{
    const string UpdateRepo = "Hanamiya-ruruka/Rhine-Lab-Dashboard";
    UpdateService updates;

    sealed class UpdateCommand { public string action { get; set; } }

    async Task<ApiResult> UpdateRequest(string method, string body)
    {
        // The settings GET signals that the archive rendered. An optional
        // cache lock must not prevent the updater from seeing that signal.
        if (method == "GET" && trial != null) await AcknowledgeTrial();
        if (updates == null)
            updates = new UpdateService(homeDir, typeof(RhineTerminal).Assembly.GetName().Version, FetchRelease);
        if (method == "GET") {
            return ApiResult.Ok(updates.Status(Delivery(),received));
        }
        if (method != "POST") return ApiResult.Fail(405, "POST");
        string action = Json().Deserialize<UpdateCommand>(body).action;
        switch (action)
        {
            case "download": BeginDownload(); break;
            case "install": ConfirmInstall(); break;
            case "check": case "auto": await updates.Check(action == "auto"); break;
            case "enable": case "disable": updates.Enable(action == "enable"); break;
            case "seen": updates.Seen(); break;
            case "open":
                string tag = updates.Tag;
                if (tag == null) return ApiResult.Fail(400, "No release");
                using (Process.Start(new ProcessStartInfo("https://github.com/" + UpdateRepo + "/releases/tag/" + tag)
                    { UseShellExecute = true })) { }
                break;
            default: return ApiResult.Fail(400, "Invalid update action");
        }
        return ApiResult.Ok(updates.Status(Delivery(),received));
    }

    internal static Task<string> FetchRelease(CancellationToken token)
    {
        return Task.Run(() => {
            // Legacy .NET 4 builds cannot negotiate with GitHub using their default protocols.
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            var req = (HttpWebRequest)WebRequest.Create("https://api.github.com/repos/" + UpdateRepo + "/releases/latest");
            req.UserAgent = "Rhine-Lab-Dashboard";
            req.Accept = "application/vnd.github+json";
            req.AllowAutoRedirect = false;
            req.Timeout = req.ReadWriteTimeout = 5000;
            using (token.Register(req.Abort))
            try {
                using (var response = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(response.GetResponseStream())) {
                    if (response.StatusCode != HttpStatusCode.OK) throw new InvalidDataException();
                    var chars = new char[512 * 1024];
                    int count = reader.ReadBlock(chars, 0, chars.Length);
                    if (count == chars.Length) throw new InvalidDataException();
                    return new string(chars, 0, count);
                }
            } catch (WebException ex) {
                using (var response = ex.Response as HttpWebResponse) {
                    if (response != null && ((int)response.StatusCode == 429 || (int)response.StatusCode == 403))
                        throw new UpdateLimitException();
                }
                throw;
            }
        }, token);
    }

    internal sealed class UpdateLimitException : Exception {}
    internal sealed class UpdateService
    {
        sealed class Cache {
            public bool enabled = true;
            public long attempted, checkedAt;
            public string tag, seen, notes;
            public Cache Copy() { return (Cache)MemberwiseClone(); }
        }
        sealed class Release {
            public string body { get; set; }
            public string tag_name { get; set; }
            public bool draft { get; set; }
            public bool prerelease { get; set; }
        }
        readonly string path;
        readonly Version current;
        readonly Func<CancellationToken, Task<string>> fetch;
        Cache cache;
        Task pending;
        string error;
        const long Day = 86400000;
        static long Now { get { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); } }

        internal UpdateService(string home, Version version, Func<CancellationToken, Task<string>> get)
        {
            path = Path.Combine(home, "updates.json");
            current = new Version(version.ToString(3));
            fetch = get;
            string stored = ReadSnapshotText(path);
            try {
                if (stored != null) cache = Json().Deserialize<Cache>(stored);
            } catch (ArgumentException) { cache = new Cache { enabled = false }; }
            catch (InvalidOperationException) { cache = new Cache { enabled = false }; }
            if (cache == null) cache = new Cache();
            if (Parse(cache.tag) == null) cache.tag = null;
            if (cache.attempted > Now) cache.attempted = 0;
        }
        static Version Parse(string tag)
        {
            return Portable.ParseTag(tag);
        }
        internal string Tag { get { return cache.tag; } }
        internal bool Available { get { var v = Parse(Tag); return v != null && v > current; } }
        void Save(Cache next)
        {
            WriteAtomic(path, Json().Serialize(next));
            cache = next;
        }
        internal void Enable(bool value)
        {
            var next = cache.Copy();
            next.enabled = value;
            Save(next);
        }
        internal void Seen()
        {
            var next = cache.Copy();
            next.seen = Tag;
            Save(next);
        }
        internal string Status(string delivery = "source", int progress = 0)
        {
            Version latest = Parse(Tag);
            return Json().Serialize(new {
                notes = latest == null ? null : cache.notes, delivery = delivery, progress = progress,
                current = current.ToString(), latest = latest == null ? null : latest.ToString(),
                available = latest != null && latest > current, unseen = latest != null && latest > current && Tag != cache.seen,
                enabled = cache.enabled, checkedAt = cache.checkedAt, error = error,
                next = Math.Max(0, cache.attempted + Day - Now)
            });
        }
        // Dispatch and all state changes run on the host UI thread. Only HTTP runs off-thread.
        internal Task Check(bool automatic)
        {
            if (pending != null && !pending.IsCompleted) return pending;
            if (automatic && (!cache.enabled || Now - cache.attempted < Day)) return Task.FromResult(false);
            return pending = Run();
        }
        async Task Run()
        {
            long attempted = Now;
            Release release = null;
            string checkError = null;
            using (var timeout = new CancellationTokenSource()) {
                try {
                    var request = fetch(timeout.Token);
                    if (await Task.WhenAny(request, Task.Delay(5000)) != request) {
                        timeout.Cancel();
                        Observe(request);
                        throw new TimeoutException();
                    }
                    var candidate = Json().Deserialize<Release>(await request);
                    if (candidate == null || candidate.draft || candidate.prerelease || Parse(candidate.tag_name) == null)
                        throw new InvalidDataException();
                    release = candidate;
                } catch (UpdateLimitException) { checkError = "limited"; }
                catch (Exception) { checkError = "failed"; }
            }
            var next = cache.Copy();
            next.attempted = attempted;
            if (release != null) {
                next.tag = release.tag_name;
                next.notes = (release.body ?? "").Trim();
                if (next.notes.Length > 4000)
                    next.notes = next.notes.Substring(0, 3999).TrimEnd() + "...";
                next.checkedAt = Now;
            }
            Save(next);
            error = checkError;
        }
        static void Observe(Task task)
        {
            task.ContinueWith(t => { var ignored = t.Exception; }, TaskContinuationOptions.OnlyOnFaulted);
        }
    }
}
