using System;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Diagnostics;
class CheckInstaller
{
    static void Need(bool ok, string name) {
        if (!ok) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }
    static void Reject(Action act) {
        try { act(); } catch { return; }
        throw new Exception("Accepted invalid input");
    }
    static void Main(string[] args) {
        using (var self = System.Diagnostics.Process.GetCurrentProcess()) {
            Installer.WaitForParent(self.Id, (self.StartTime.ToUniversalTime().Ticks-1).ToString());
            Reject(() => Installer.WaitForParent(self.Id, "invalid"));
            Console.WriteLine("PASS reused PID and invalid identity");
        }
        string temp = args[0], tag = "v2.4.0";
        using (var child = Process.Start(Path.Combine(temp,"old",Portable.Host), "wait")) {
            Installer.WaitForParent(child.Id, child.StartTime.ToUniversalTime().Ticks.ToString());
            Need(child.HasExited, "confirmed parent has actually exited");
        }
        foreach (var scenario in new[]{"success","startup","hung","signature","corrupt","locked","interrupted","source"}) {
            var root = Directory.CreateDirectory(Path.Combine(temp,scenario)).FullName;
            var id = Guid.NewGuid().ToString("N");
            var job = Directory.CreateDirectory(Portable.Job(root,id)).FullName;
            var old = Path.Combine(temp,"old");
            foreach (var name in Portable.Inventory(old)) {
                var dest = Portable.Safe(root,name);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                File.Copy(Portable.Safe(old,name),dest);
            }
            string personal = Path.Combine(root,"watcher-paths.json");
            File.WriteAllText(personal,"unchanged");
            if (scenario == "source") {
                Directory.CreateDirectory(Path.Combine(root,".git"));
                Need(!Portable.Eligible(root),"source checkout excluded");
                continue;
            }
            var zip = Path.Combine(job,Portable.Name(tag));
            foreach (var suffix in new[]{"",".sig",".sha256"})
                File.Copy(Path.Combine(temp,Portable.Name(tag)+suffix),zip+suffix);
            if (scenario=="startup") File.WriteAllText(Path.Combine(root,"fail"),"");
            if (scenario=="hung") File.WriteAllText(Path.Combine(root,"hang"),"");
            if (scenario=="signature") File.WriteAllBytes(zip+".sig",new byte[384]);
            if (scenario=="corrupt") File.AppendAllText(zip,"broken");
            var page = Path.Combine(root,"web","index.html");
            if (scenario=="interrupted") {
                Installer.Prepare(root,job,tag);
                Installer.Apply(root,job,id);
                Need(File.ReadAllText(page)=="new","files deployed before recovery");
                // A new subtree was listed but never created before interruption.
                File.AppendAllText(Path.Combine(job,"added"), "web/audio/absent.ogg" + Environment.NewLine);
                var lockHeld = new ManualResetEventSlim();
                var linger = new Thread(() => {
                    using (File.OpenRead(Path.Combine(root, Portable.Host))) {
                        lockHeld.Set();
                        Thread.Sleep(650);
                    }
                });
                linger.Start();
                try {
                    lockHeld.Wait();
                    Installer.Run(job,id,-1,"recover");
                } finally { linger.Join(); lockHeld.Dispose(); }
            } else if (scenario=="success") {
                Installer.Run(job,id,-1,tag);
                Need(!Directory.Exists(job), "confirmed startup and cleaned job");
            } else if (scenario=="hung") {
                var elapsed = Stopwatch.StartNew();
                Reject(() => Installer.Run(job,id,-1,tag,1500,500));
                Need(File.Exists(Path.Combine(root,"close-requested")) && elapsed.ElapsedMilliseconds < 10000,
                    "hung trial gets a bounded graceful shutdown attempt");
                int pid = Int32.Parse(File.ReadAllText(Path.Combine(root,"trial.pid")));
                bool exited;
                try { using (var child = Process.GetProcessById(pid)) exited = child.HasExited; }
                catch (ArgumentException) { exited = true; }
                Need(exited, "unresponsive trial child exited before rollback");
            } else {
                using (var held = scenario=="locked" ? File.OpenRead(page) : null)
                    Reject(() => Installer.Run(job,id,-1,tag));
            }
            Need(!Directory.Exists(job), scenario + " cleaned job");
            Need(File.ReadAllText(personal)=="unchanged" &&
                File.ReadAllText(page)==(scenario=="success"?"new":"old") &&
                AssemblyName.GetAssemblyName(Path.Combine(root,Portable.Host)).Version.Minor == (scenario=="success"?4:3) &&
                !File.Exists(Path.Combine(root,Portable.Pending)), scenario + " + preserved user file");
        }
        var cleanupId = Guid.NewGuid().ToString("N");
        var cleanupJob = Directory.CreateDirectory(Portable.Job(temp, cleanupId)).FullName;
        var helper = Path.Combine(cleanupJob, Guid.NewGuid().ToString("N") + ".exe");
        File.WriteAllText(helper, "test");
        Need(!Portable.IsDiscardableJob(temp, cleanupId), "unmarked update job is retained");
        var downloadId = Guid.NewGuid().ToString("N");
        var downloadJob = Directory.CreateDirectory(Portable.Job(temp, downloadId)).FullName;
        File.WriteAllText(Path.Combine(downloadJob, Portable.DownloadJob), "");
        Need(Portable.IsDiscardableJob(temp, downloadId) && Portable.CleanJob(temp, downloadId),
            "marked download can be reclaimed after exit");
        var legacyId = Guid.NewGuid().ToString("N");
        var legacyJob = Directory.CreateDirectory(Portable.Job(temp, legacyId)).FullName;
        File.WriteAllText(Path.Combine(legacyJob, Portable.Name(tag) + ".sha256"), "");
        string unknown = Path.Combine(legacyJob,"user-data.json");
        File.WriteAllText(unknown, "keep");
        Need(!Portable.IsDiscardableJob(temp, legacyId), "legacy directory with unknown file is retained");
        File.Delete(unknown);
        Need(Portable.IsDiscardableJob(temp, legacyId) && Portable.CleanJob(temp, legacyId),
            "legacy directory with only release assets can be reclaimed");
        var marker = Path.Combine(temp, Portable.Pending);
        File.WriteAllText(marker, cleanupId);
        Need(!Portable.CleanJob(temp, cleanupId) && File.Exists(helper), "keep pending recovery files");
        File.Delete(marker);
        using (File.OpenRead(helper))
            Need(!Portable.CleanJob(temp, cleanupId) && File.Exists(Path.Combine(cleanupJob, "cleanup")),
                "locked updater leaves retry marker");
        Need(Portable.CleanJob(temp, cleanupId) && !Directory.Exists(cleanupJob), "retry after helper exits");
        Reject(() => Portable.Allow("../outside"));
        Reject(() => Portable.Allow("web/data/state.json"));
        Reject(() => Portable.Allow("web/../RhineTerminal.exe"));
        Console.WriteLine("PASS traversal and private paths");
    }
}
