using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class CheckUpdates
{
    static void Need(bool ok, string name)
    {
        if (!ok) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }
    static Process HoldFile(string home, string file, FileShare share)
    {
        var marker = Path.Combine(home, "locked");
        File.Delete(marker);
        var start = new ProcessStartInfo(typeof(CheckUpdates).Assembly.Location,
            "--hold \"" + file + "\" \"" + marker + "\" " + (int)share) { UseShellExecute = false, CreateNoWindow = true };
        var child = Process.Start(start);
        var wait = Stopwatch.StartNew();
        while (!File.Exists(marker) && !child.HasExited && wait.ElapsedMilliseconds < 3000) Thread.Sleep(1);
        if (File.Exists(marker) && !child.HasExited) return child;
        child.Dispose();
        throw new Exception("lock fixture did not start");
    }
    static void CheckFileLocks(string home, Version version)
    {
        const string release = "{\"tag_name\":\"v2.4.0\",\"body\":\"cached\"}";
        Func<CancellationToken,Task<string>> get = token => Task.FromResult(release);
        var service = new RhineTerminal.UpdateService(home, version, get);
        service.Check(false).Wait();
        string file = Path.Combine(home, "updates.json");
        using (var child = HoldFile(home, file, FileShare.None)) {
            service = new RhineTerminal.UpdateService(home, version, get);
            Need((child.HasExited || child.WaitForExit(1000)) && child.ExitCode == 0 &&
                service.Tag == "v2.4.0", "cache read recovers from a short cross-process lock");
        }
        using (var child = HoldFile(home, file, FileShare.Read)) {
            service.Enable(false);
            Need((child.HasExited || child.WaitForExit(1000)) && child.ExitCode == 0 &&
                new RhineTerminal.UpdateService(home, version, get).Status().Contains("\"enabled\":false"),
                "atomic cache write recovers from a cross-process reader without delete sharing");
        }
        string before = File.ReadAllText(file);
        using (var held = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.Read)) {
            var wait = Stopwatch.StartNew();
            try { service.Seen(); throw new Exception("write falsely succeeded while locked"); }
            catch (IOException) {
                Need(wait.ElapsedMilliseconds < 900 && service.Status().Contains("\"unseen\":true") && File.ReadAllText(file) == before &&
                    Directory.GetFiles(home, "updates.json.*.tmp").Length == 0,
                    "persistent write lock fails promptly and preserves memory, disk and staging");
            }
        }
        using (var held = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.None)) {
            var wait = Stopwatch.StartNew();
            try { new RhineTerminal.UpdateService(home, version, get); throw new Exception("read falsely succeeded while locked"); }
            catch (IOException) { Need(wait.ElapsedMilliseconds < 900, "persistent read lock fails promptly"); }
        }
        service.Seen();
        Need(service.Status().Contains("\"unseen\":false"), "failed acknowledgement can be retried");
    }
    static void Main(string[] args)
    {
        if (args.Length == 4 && args[0] == "--hold") {
            using (var held = File.Open(args[1], FileMode.Open, FileAccess.Read, (FileShare)int.Parse(args[3]))) {
                File.WriteAllText(args[2], "");
                Thread.Sleep(125);
            }
            return;
        }
        var home = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"))).FullName;
        var current = new Version("2.3.0.0");
        if (args.Length == 1 && args[0] == "--live") {
            var live = new RhineTerminal.UpdateService(home, current, async token => {
                try { return await RhineTerminal.FetchRelease(token); }
                catch (Exception ex) {
                    for (; ex != null; ex = ex.InnerException) Console.WriteLine(ex.GetType().Name + " " + ex.Message);
                    throw;
                }
            });
            live.Check(false).Wait();
            Console.WriteLine(live.Status());
            if (live.Tag == null) Environment.ExitCode = 1;
            return;
        }
        CheckFileLocks(Directory.CreateDirectory(Path.Combine(home, "locks")).FullName, current);
        int calls = 0;
        string reply = "{\"tag_name\":\"v2.10.0\",\"body\":\"Timer notes\"}";
        Func<CancellationToken,Task<string>> get = token => {
            calls++;
            if (reply == "offline") throw new IOException();
            if (reply == "limited") throw new RhineTerminal.UpdateLimitException();
            return Task.FromResult(reply);
        };
        var s = new RhineTerminal.UpdateService(home, current, get);
        Func<string,object> field = key => new JavaScriptSerializer()
            .Deserialize<System.Collections.Generic.Dictionary<string,object>>(s.Status())[key];
        s.Check(true).Wait();
        Need((bool)field("available") && (bool)field("unseen"), "numeric comparison and new notification");
        s.Seen();
        s = new RhineTerminal.UpdateService(home, current, get);
        s.Check(true).Wait();
        Need((string)field("notes") == "Timer notes", "release notes survive restart");
        Need(calls == 1 && !(bool)field("unseen"), "cooldown and acknowledgement survive restart");
        s.Enable(false);
        s = new RhineTerminal.UpdateService(home, current, get);
        Need(!(bool)field("enabled"), "opt-out persists");
        foreach (var error in new [] { "offline", "limited" }) {
            reply = error;
            s.Check(false).Wait();
            Need((string)field("error") == (error == "limited" ? error : "failed") && s.Tag == "v2.10.0", error);
        }
        foreach (var invalid in new [] { "\"v2.4-beta\"", "\"v2.4\"", "\"2.4.0\"", "\"v2.04.0\"", "\"v2.4.0\",\"draft\":true", "\"v2.4.0\",\"prerelease\":true", "\"v2.4/other\"" }) {
            reply = "{\"tag_name\":" + invalid + "}";
            s.Check(false).Wait();
            Need(s.Tag == "v2.10.0" && field("error") != null, "reject " + invalid);
        }
        reply = "{\"tag_name\":\"v2.3.0\"}";
        s.Check(false).Wait();
        Need(!(bool)field("available") && (string)field("latest") == "2.3.0" && field("error") == null, "manual retry, equal version");
        reply = "{\"tag_name\":\"v2.2.9\"}";
        s.Check(false).Wait();
        Need(!(bool)field("available"), "no downgrade");
        var gate = new TaskCompletionSource<string>();
        s = new RhineTerminal.UpdateService(home, current, token => gate.Task);
        var check = s.Check(false);
        Need(s.Check(true) == check, "coalesced request");
        gate.SetResult("{\"tag_name\":\"v2.4.0\"}");
        check.Wait();
        Need((bool)field("unseen"), "new release after acknowledgement");
        s = new RhineTerminal.UpdateService(home, current, token => new TaskCompletionSource<string>().Task);
        Need(s.Check(false).Wait(7000) && (string)field("error") == "failed", "timeout");
    }
}
