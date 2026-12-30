using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

public partial class RhineTerminal
{
    string packageId, packageTag;
    bool installing;
    Task download;
    volatile int received;
    static string trial;
    readonly TaskCompletionSource<bool> trialCommit = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    bool acknowledgingTrial;

    static bool RecoverPortable()
    {
        var dir = AppDomain.CurrentDomain.BaseDirectory;
        if (!Portable.Eligible(dir)) return false;
        var marker = Portable.Safe(dir, Portable.Pending);
        if (!File.Exists(marker)) {
            RetryJobCleanup(dir);
            return false;
        }
        string id = File.ReadAllText(marker);
        string job = Portable.Job(dir,id);
        if (Environment.GetEnvironmentVariable("RHINE_TRIAL") == id) {
            Environment.SetEnvironmentVariable("RHINE_TRIAL",null);
            trial = job;
            return false;
        }
        LoadLanguage(DefaultHome);
        StartHelper(dir,id,"recover");
        return true;
    }
    // A running updater cannot delete its own executable on Windows.
    static void RetryJobCleanup(string dir)
    {
        string[] folders;
        try { folders = Directory.GetDirectories(dir, ".rhine-*"); }
        catch (IOException) { return; }
        catch (UnauthorizedAccessException) { return; }
        Task.Run(() => {
            try {
                foreach (var folder in folders) {
                    string name = Path.GetFileName(folder);
                    if (name.Length != 39) continue;
                    string id = name.Substring(7);
                    if (!System.Text.RegularExpressions.Regex.IsMatch(id, @"\A[a-f0-9]{32}\z")) continue;
                    using (var gate = new System.Threading.Mutex(false, @"Local\RhinePortableUpdate-" + id)) {
                        try { if (!gate.WaitOne(6000)) continue; }
                        catch (System.Threading.AbandonedMutexException) {}
                        try {
                            if (!Directory.Exists(folder) || !Portable.IsDiscardableJob(dir, id)) continue;
                            for (int attempt = 0; attempt < 30; attempt++) {
                                if (Portable.CleanJob(dir, id)) break;
                                System.Threading.Thread.Sleep(200);
                            }
                        } finally { gate.ReleaseMutex(); }
                    }
                }
            } catch (IOException) {} catch (UnauthorizedAccessException) {}
        });
    }
    async Task AcknowledgeTrial()
    {
        if (!acknowledgingTrial) {
            acknowledgingTrial = true;
            try {
                var marker = Portable.Safe(root, Portable.Pending);
                var abort = Portable.Safe(trial, "abort");
                if (!File.Exists(abort)) File.WriteAllText(Portable.Safe(trial, "ready"), "ok");
                var wait = Stopwatch.StartNew();
                while (!IsDisposed && !exitRequested && !File.Exists(abort) && wait.ElapsedMilliseconds < 8000) {
                    if (!File.Exists(marker)) {
                        trial = null;
                        try { StartAssistantListener(); }
                        catch (Exception error) { Trace("TRIAL-IPC-ERR " + error.Message); }
                        view.Enabled = true;
                        trialCommit.TrySetResult(true);
                        RetryJobCleanup(root);
                        return;
                    }
                    await Task.Delay(100);
                }
                RequestExit();
            } catch {
                RequestExit();
                throw;
            }
        }
        await trialCommit.Task;
    }
    static void StartHelper(string dir, string id, string command)
    {
        string job = Portable.Job(dir,id);
        string exe = Portable.Safe(job, Guid.NewGuid().ToString("N") + ".exe");
        File.Copy(Portable.Safe(dir,Portable.Helper),exe);
        using (var parent = Process.GetCurrentProcess())
        {
            var launch = new ProcessStartInfo(exe, id + " " + parent.Id + " " + command + " " + uiLanguage)
                { UseShellExecute = false, WorkingDirectory = job };
            launch.EnvironmentVariables["RHINE_PARENT_TICKS"] = parent.StartTime.ToUniversalTime().Ticks.ToString();
            using (var helper = Process.Start(launch))
                if (helper == null) throw new IOException("RhineUpdater");
        }
    }
    bool TimingBusy()
    {
        try {
            if (LegacyBusy() || stopping) return true;
            if (!options.watcher) return watcherProcess != null;
            // Supervise releases a failed worker before exhausting its restart budget.
            // LegacyBusy above still protects the independent and managed locks.
            if (watcherProcess == null) return failures < 4;
            if (watcherProcess.HasExited) return true;
            return !ReadSnapshot(control + ".activity", input => {
                if (ReadSnapshotContents(input) != "idle") return false;
                var age = DateTime.UtcNow - SnapshotWriteTimeUtc(input);
                return age.TotalSeconds >= -5 && age.TotalSeconds <= 25;
            });
        } catch { return true; }
    }
    bool CanInstall()
    {
        return Portable.Eligible(root) && !optionsBusy && !storageBusy && pendingTarget == null &&
            !sessionEnding && !File.Exists(Path.Combine(root,Portable.Pending)) && !TimingBusy();
    }
    string Delivery()
    {
        if (installing) return "installing";
        if (download != null && !download.IsCompleted) return "downloading";
        if (!Portable.Eligible(root)) return "source";
        if (download == null || packageTag != updates.Tag) return "idle";
        if (download.IsFaulted || download.IsCanceled) return "failed";
        return CanInstall() ? "ready" : "waiting";
    }
    void BeginDownload()
    {
        if (exitRequested || (Delivery() != "idle" && Delivery() != "failed") || !updates.Available) return;
        string tag = updates.Tag;
        Portable.Name(tag);
        string id = Guid.NewGuid().ToString("N");
        string job = Portable.Job(root,id);
        if (packageId != null) Portable.CleanJob(root, packageId);
        Directory.CreateDirectory(job);
        File.WriteAllText(Portable.Safe(job, Portable.DownloadJob), "");
        packageId = id;
        packageTag = tag;
        received = 0;
        download = Task.Run(() => {
            try { Portable.Download(job,tag,n => received = n); }
            catch { Portable.CleanJob(root, id); throw; }
        });
        download.ContinueWith(t => Trace("UPDATE " + t.Exception.GetBaseException().GetType().Name),
                              TaskContinuationOptions.OnlyOnFaulted);
    }
    void StartInstall()
    {
        string marker = Portable.Safe(Portable.Job(root, packageId), Portable.DownloadJob);
        File.Delete(marker);
        try { StartHelper(root, packageId, packageTag); }
        catch {
            File.WriteAllText(marker, "");
            throw;
        }
    }
    void ConfirmInstall()
    {
        if (exitRequested || Delivery() != "ready") return;
        string prompt = uiLanguage == "ja" ? "保存して再起動し、更新をインストールしますか？" :
            uiLanguage == "en" ? "Save and restart to install the update?" : "保存并重启终端以安装更新？";
        if (MessageBox.Show(this, prompt + "  " + packageTag, WindowTitle, MessageBoxButtons.OKCancel,
            MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
        if (exitRequested || Delivery() != "ready") return;
        installing = true;
        BeginInvoke(new Action(RequestExit));
    }
}
