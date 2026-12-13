using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

public partial class RhineTerminal
{
    Process watcherProcess;
    volatile string watcherSecret;
    int watcherPort, failures;
    DateTime nextAttempt, started;
    string control, serviceError;
    bool stopping;
    readonly Timer supervisor = new Timer { Interval = 3000 };

    bool LegacyBusy()
    {
        if (watcherProcess == null && Held(Path.Combine(homeDir, "watcher-host.lock"))) return true;
        var path = Path.Combine(LegacyWatcher, "data", "watch.lock");
        return Held(path);
    }
    static bool Held(string path)
    {
        if (!File.Exists(path)) return false;
        try
        {
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite))
            {
                stream.Lock(0, 1);
                stream.Unlock(0, 1);
            }
            return false;
        }
        catch (IOException) { return true; }
        catch (UnauthorizedAccessException) { return true; }
    }
    string ServiceStatus()
    {
        if (stopping) return "正在保存计时记录";
        if (watcherProcess != null && !watcherProcess.HasExited)
            return File.Exists(control + ".ready") ? "运行中 · 由终端托管" : "正在启动";
        if (LegacyBusy()) return options.watcher ? "独立计时器仍在运行，退出后自动接管" : "独立计时器运行中";
        if (!options.watcher) return "托管已关闭";
        return serviceError ?? "等待启动";
    }
    void StartSupervisor()
    {
        supervisor.Tick += (sender, args) => Supervise();
        FormClosed += (sender, args) => supervisor.Dispose();
        supervisor.Start();
        Supervise();
    }
    void ReleaseWatcher()
    {
        if (watcherProcess != null) watcherProcess.Dispose();
        watcherProcess = null;
        watcherSecret = null;
        if (control != null)
            foreach (var ext in new[] { ".stop", ".ready", ".saved" })
                try { File.Delete(control + ext); } catch (Exception ex) { Trace(ex.Message); }
    }
    void Supervise()
    {
        if (exitRequested || storageBusy || stopping || !options.watcher) return;
        try
        {
            if (watcherProcess != null)
            {
                if (!watcherProcess.HasExited)
                {
                    if (DateTime.UtcNow - started > TimeSpan.FromMinutes(5)) failures = 0;
                    return;
                }
                throw new Exception("计时进程已退出 (" + watcherProcess.ExitCode + ")");
            }
            if (failures >= 4 || DateTime.UtcNow < nextAttempt || LegacyBusy()) return;
            if (LegacyStartup()) { serviceError = "请先接管独立启动项"; return; }
            if (!File.Exists(stateFile)) { serviceError = "等待日常存档初始化"; return; }
            if (watcherPort == 0) throw new Exception("本机打卡接口未启动");
            EnsureWatcherArchive();
            string packed = Path.Combine(root, "services", "RhineWatcher.exe");
            string python = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                         "Programs", "Python", "Launcher", "py.exe");
            string script = Path.Combine(LegacyWatcher, "auto_daily.py");
            var info = new ProcessStartInfo { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root };
            if (File.Exists(packed)) { info.FileName = packed; info.Arguments = "--watch"; }
            else
            {
                if (!File.Exists(script)) throw new Exception("缺少计时服务文件");
                info.FileName = File.Exists(python) ? python : "py.exe";
                info.Arguments = "-3 -B \"" + script + "\" --watch";
            }
            control = Path.Combine(homeDir, "worker-" + Guid.NewGuid().ToString("N"));
            watcherSecret = Guid.NewGuid().ToString("N");
            var env = info.EnvironmentVariables;
            env["RHINE_CONTROL"] = control;
            env["RHINE_ROOT"] = dataDir;
            env["RHINE_TOKEN"] = watcherSecret;
            env["RHINE_PORT"] = watcherPort.ToString();
            using (var current = Process.GetCurrentProcess()) env["RHINE_PARENT"] = current.Id.ToString();
            env["PYTHONIOENCODING"] = "utf-8";
            started = DateTime.UtcNow;
            watcherProcess = Process.Start(info);
            serviceError = null;
        }
        catch (Exception ex)
        {
            ReleaseWatcher();
            failures++;
            nextAttempt = DateTime.UtcNow.AddSeconds(3 * failures);
            serviceError = ex.Message + (failures >= 4 ? "，请检查后重新开启" : "，稍后重试");
            Trace("WATCH " + serviceError);
        }
    }
    async Task StopWatcher()
    {
        if (watcherProcess == null) return;
        stopping = true;
        try
        {
            if (!watcherProcess.HasExited) File.WriteAllText(control + ".stop", "");
            var wait = Stopwatch.StartNew();
            while (!watcherProcess.HasExited && !File.Exists(control + ".saved") &&
                   wait.ElapsedMilliseconds < 20000) await Task.Delay(100);
            bool saved = File.Exists(control + ".saved");
            if (!saved && !watcherProcess.HasExited) throw new IOException("计时器仍在保存，请稍后重试");
            bool failed = !saved && File.Exists(control + ".ready");
            ReleaseWatcher();
            if (failed) throw new IOException("计时器没有确认保存，请检查数据目录");
        }
        finally { stopping = false; }
    }
}
