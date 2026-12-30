using System;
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
    static void Main(string[] args)
    {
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
        foreach (var invalid in new [] { "\"v2.4-beta\"", "\"v2.4\",\"draft\":true", "\"v2.4\",\"prerelease\":true", "\"v2.4/other\"" }) {
            reply = "{\"tag_name\":" + invalid + "}";
            s.Check(false).Wait();
            Need(s.Tag == "v2.10.0" && field("error") != null, "reject " + invalid);
        }
        reply = "{\"tag_name\":\"v2.3\"}";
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
