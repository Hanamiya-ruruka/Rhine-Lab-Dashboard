using System;
using System.IO;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Win32;

public partial class RhineTerminal
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string StartupName = "PersonalGRhineTerminal";
    static bool LoginLaunch { get { return Array.IndexOf(Environment.GetCommandLineArgs(), "--login") >= 0; } }
    string StartupCommand { get { return "\"" + Application.ExecutablePath + "\" --login"; } }
    string homeDir, closeFailure;
    bool optionsBusy;
    TerminalOptions options;
    string OptionsFile { get { return Path.Combine(dataDir, "terminal.json"); } }
    string LegacyWatcher { get { return Path.Combine(root, "tools", "auto-daily"); } }

    public class TerminalOptions
    {
        public bool exitOnClose, trayLogin, watcher;
        public bool animation = true;
    }
    void LoadTerminalOptions()
    {
        string raw = ReadOptionalSnapshotText(OptionsFile);
        options = raw == null ? new TerminalOptions() : Json().Deserialize<TerminalOptions>(raw);
        if (options == null) throw new InvalidDataException(Ui("终端设置无法读取"));
    }
    static string ReadRun(string key)
    {
        using (var run = Registry.CurrentUser.OpenSubKey(RunKey))
            return run == null ? null : run.GetValue(key) as string;
    }
    static bool SameCommand(string left, string right)
    {
        return String.Equals(left, right, StringComparison.OrdinalIgnoreCase);
    }
    bool LegacyStartup()
    {
        string value = ReadRun("AutoDailyWatch");
        return value != null && SameCommand(value.Trim().Trim('"'), Path.Combine(LegacyWatcher, "start-watch.cmd"));
    }
    ApiResult TerminalStatus()
    {
        bool startup = false, legacy = false, canRegister = true;
        try
        {
            var entry = ReadRun(StartupName);
            startup = SameCommand(entry, StartupCommand);
            canRegister = startup || entry == null;
            legacy = LegacyStartup();
        }
        catch (Exception) { canRegister = false; }
        string export = Path.Combine(dataDir, "playtime.json");
        return AssistantJson(new {
            options, startup, canRegister, legacy, directory = dataDir,
            external = LegacyBusy(), service = ServiceStatus(),
            steam = File.Exists(export) ? File.GetLastWriteTime(export).ToString("yyyy-MM-dd HH:mm:ss") : null
        });
    }

    async Task<ApiResult> ChangeOptions(string body)
    {
        if (optionsBusy || storageBusy || exitRequested) throw new Exception(Ui("终端正忙，请稍后重试"));
        var request = Json().DeserializeObject(body) as System.Collections.Generic.Dictionary<string, object>;
        object value;
        if (request == null || !request.TryGetValue("value", out value) || !(value is bool))
            throw new Exception(Ui("设置值无效"));
        bool on = (bool)value;
        string key = AssistantString(request, "key");
        optionsBusy = true;
        try
        {
            if (key == "startup")
            {
                using (var run = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    var entry = run.GetValue(StartupName);
                    if (entry != null && !SameCommand(entry as string, StartupCommand))
                        throw new Exception(Ui("同名启动项指向其他程序，请先检查 Windows 启动设置"));
                    if (on) run.SetValue(StartupName, StartupCommand);
                    else run.DeleteValue(StartupName, false);
                }
                return TerminalStatus();
            }
            var next = Json().Deserialize<TerminalOptions>(Json().Serialize(options));
            switch (key)
            {
                case "exitOnClose": next.exitOnClose = on; break;
                case "trayLogin": next.trayLogin = on; break;
                case "animation": next.animation = on; break;
                case "watcher":
                    if (on && LegacyStartup()) throw new Exception(Ui("请先确认接管独立启动项"));
                    next.watcher = on;
                    if (!on) await StopWatcher();
                    break;
                case "takeover":
                    if (!File.Exists(Path.Combine(root, "services", "RhineWatcher.exe")) &&
                        !File.Exists(Path.Combine(LegacyWatcher, "auto_daily.py")))
                        throw new Exception(Ui("计时服务文件缺失，已保留独立启动项"));
                    if (!on || !LegacyStartup()) throw new Exception(Ui("旧启动项已发生变化，请重新检查"));
                    if (!SameCommand(ReadRun(StartupName), StartupCommand))
                        throw new Exception(Ui("请先开启终端登录自启，以免下次登录漏记时长"));
                    next.watcher = true;
                    break;
                default: throw new Exception(Ui("未知设置"));
            }
            WriteAtomic(OptionsFile, Json().Serialize(next));
            if (key == "takeover")
            {
                try
                {
                    using (var run = Registry.CurrentUser.OpenSubKey(RunKey, true))
                    {
                        if (!LegacyStartup()) throw new Exception(Ui("启动项已变更"));
                        run.DeleteValue("AutoDailyWatch");
                    }
                }
                catch { WriteAtomic(OptionsFile, Json().Serialize(options)); throw; }
            }
            options = next;
            if (key == "watcher" || key == "takeover")
            {
                failures = 0;
                nextAttempt = DateTime.MinValue;
                Supervise();
            }
            return TerminalStatus();
        }
        finally { optionsBusy = false; }
    }
}
