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

    static bool RecoverPortable()
    {
        var dir = AppDomain.CurrentDomain.BaseDirectory;
        if (!Portable.Eligible(dir)) return false;
        var marker = Portable.Safe(dir, Portable.Pending);
        if (!File.Exists(marker)) return false;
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
    static void StartHelper(string dir, string id, string command)
    {
        string job = Portable.Job(dir,id);
        string exe = Portable.Safe(job, Guid.NewGuid().ToString("N") + ".exe");
        File.Copy(Portable.Safe(dir,Portable.Helper),exe);
        using (var parent = Process.GetCurrentProcess())
        using (var helper = Process.Start(new ProcessStartInfo(exe, id + " " + parent.Id + " " + command + " " + uiLanguage)
            { UseShellExecute = false, WorkingDirectory = job })) {
            if (helper == null) throw new IOException("RhineUpdater");
        }
    }
    bool TimingBusy()
    {
        try {
            if (LegacyBusy() || stopping) return true;
            if (!options.watcher) return watcherProcess != null;
            if (watcherProcess == null || watcherProcess.HasExited) return true;
            var file = control + ".activity";
            var age = DateTime.UtcNow - File.GetLastWriteTimeUtc(file);
            return age.TotalSeconds < 0 || age.TotalSeconds > 25 || File.ReadAllText(file) != "idle";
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
        Directory.CreateDirectory(job);
        packageId = id;
        packageTag = tag;
        received = 0;
        download = Task.Run(() => {
            try { Portable.Download(job,tag,n => received = n); }
            catch { Portable.DiscardDownload(job,tag); throw; }
        });
        download.ContinueWith(t => Trace("UPDATE " + t.Exception.GetBaseException().GetType().Name),
                              TaskContinuationOptions.OnlyOnFaulted);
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
