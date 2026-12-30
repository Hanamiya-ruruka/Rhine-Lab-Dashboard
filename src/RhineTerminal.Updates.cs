using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

public partial class RhineTerminal
{
    const string UpdateRepo = "Hanamiya-ruruka/Rhine-Lab-Dashboard";
    UpdateService updates;

    sealed class UpdateCommand { public string action { get; set; } }

    async Task<ApiResult> UpdateRequest(string method, string body)
    {
        if (updates == null)
            updates = new UpdateService(homeDir, typeof(RhineTerminal).Assembly.GetName().Version, FetchRelease);
        if (method == "GET") {
            // The settings module is initialized only after the archive has rendered.
            if (trial != null) {
                File.WriteAllText(Portable.Safe(trial,"ready"),"ok");
                trial = null;
            }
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
                Process.Start(new ProcessStartInfo("https://github.com/" + UpdateRepo + "/releases/tag/" + tag)
                    { UseShellExecute = true });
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
        readonly Cache cache;
        Task pending;
        string error;
        const long Day = 86400000;
        static long Now { get { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); } }

        internal UpdateService(string home, Version version, Func<CancellationToken, Task<string>> get)
        {
            path = Path.Combine(home, "updates.json");
            current = new Version(version.ToString(3));
            fetch = get;
            try {
                if (File.Exists(path)) cache = Json().Deserialize<Cache>(File.ReadAllText(path));
            } catch { cache = new Cache { enabled = false }; }
            if (cache == null) cache = new Cache();
            if (Parse(cache.tag) == null) cache.tag = null;
            if (cache.attempted > Now) cache.attempted = 0;
        }
        static Version Parse(string tag)
        {
            if (!Regex.IsMatch(tag ?? "", @"\Av?[0-9]{1,5}\.[0-9]{1,5}(\.[0-9]{1,5})?\z")) return null;
            var v = new Version(tag.TrimStart('v'));
            return new Version(v.Major, v.Minor, Math.Max(0, v.Build));
        }
        internal string Tag { get { return cache.tag; } }
        internal bool Available { get { var v = Parse(Tag); return v != null && v > current; } }
        void Save() { WriteAtomic(path, Json().Serialize(cache)); }
        internal void Enable(bool value)
        {
            bool old = cache.enabled;
            cache.enabled = value;
            try { Save(); } catch { cache.enabled = old; throw; }
        }
        internal void Seen() { cache.seen = Tag; Save(); }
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
            cache.attempted = Now;
            error = null;
            using (var timeout = new CancellationTokenSource()) {
                try {
                    var request = fetch(timeout.Token);
                    if (await Task.WhenAny(request, Task.Delay(5000)) != request) {
                        timeout.Cancel();
                        Observe(request);
                        throw new TimeoutException();
                    }
                    var release = Json().Deserialize<Release>(await request);
                    if (release == null || release.draft || release.prerelease || Parse(release.tag_name) == null)
                        throw new InvalidDataException();
                    cache.tag = release.tag_name;
                    cache.notes = (release.body ?? "").Trim();
                    if (cache.notes.Length > 4000)
                        cache.notes = cache.notes.Substring(0, 3999).TrimEnd() + "...";
                    cache.checkedAt = Now;
                } catch (UpdateLimitException) { error = "limited"; }
                catch (Exception) { error = "failed"; }
            }
            Save();
        }
        static void Observe(Task task)
        {
            task.ContinueWith(t => { var ignored = t.Exception; }, TaskContinuationOptions.OnlyOnFaulted);
        }
    }
}
