using System;
using System.Collections.Generic;
using System.IO;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;

public partial class RhineTerminal
{
    string pendingSource, pendingTarget;
    bool storageBusy;
    string Pointer { get { return Path.Combine(homeDir, "data-location.txt"); } }
    static readonly string[] TerminalFiles = {
        "state.json", "daily-log.json", "ledger.json", "prefs.json", "window-state.json",
        "assistant-settings.json", "terminal.json", "playtime.json"
    };
    static readonly string[] WatchFiles = {
        @"data\open-sessions.json", @"data\steam-names.json", @"logs\events.jsonl",
        @"logs\auto_daily.jsonl", @"data\runtime.json"
    };
    string ResolveDirectory()
    {
        if (!File.Exists(Pointer)) return homeDir;
        string path = File.ReadAllText(Pointer, utf8).Trim();
        if (!Path.IsPathRooted(path) || !File.Exists(Path.Combine(path, "state.json")))
            throw new IOException(Ui("无法访问存档目录，请连接原磁盘后重试。\r\n") + path);
        return path;
    }
    static string Digest(string path)
    {
        using (var sha = SHA256.Create())
        using (var stream = File.OpenRead(path))
            return Convert.ToBase64String(sha.ComputeHash(stream));
    }
    static void CopyChecked(string source, string target, string name)
    {
        string from = Path.Combine(source, name), to = Path.Combine(target, name);
        if (!File.Exists(from)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(to));
        File.Copy(from, to, false);
        if (Digest(from) != Digest(to)) throw new IOException(Ui("复制校验失败 ") + name);
    }
    void EnsureWatcherArchive()
    {
        if (dataDir != homeDir || File.Exists(Path.Combine(dataDir, @"data\runtime.json"))) return;
        if (LegacyBusy()) throw new IOException(Ui("独立计时器仍在运行"));
        foreach (string file in WatchFiles)
        {
            var existing = Path.Combine(dataDir, file);
            var original = Path.Combine(LegacyWatcher, file);
            if (File.Exists(existing) && File.Exists(original) && Digest(existing) == Digest(original)) continue;
            CopyChecked(LegacyWatcher, dataDir, file);
        }
    }
    static void ValidateArchive(string source)
    {
        ValidateState(File.ReadAllText(Path.Combine(source, "state.json"), utf8));
        var ledger = Path.Combine(source, "ledger.json");
        if (File.Exists(ledger))
        {
            var obj = Json().DeserializeObject(File.ReadAllText(ledger, utf8)) as Dictionary<string, object>;
            if (obj == null || !obj.ContainsKey("transactions") || !(obj["transactions"] is object[]))
                throw new InvalidDataException(Ui("账本格式无效"));
        }
    }
    static void CheckBackup(string path)
    {
        var manifest = Json().Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(path, "backup.json"), utf8));
        if (manifest == null || !manifest.ContainsKey("state.json")) throw new IOException(Ui("备份清单无效"));
        foreach (var names in new[] { TerminalFiles, WatchFiles })
            foreach (string name in names)
            {
                string file = Path.Combine(path, name);
                if (File.Exists(file) != manifest.ContainsKey(name) ||
                    (manifest.ContainsKey(name) && Digest(file) != manifest[name]))
                    throw new IOException(Ui("备份校验失败 ") + name);
            }
        ValidateArchive(path);
    }
    static void Snapshot(string source, string target, bool backup)
    {
        if (Directory.Exists(target) && Directory.GetFileSystemEntries(target).Length != 0)
            throw new IOException(Ui("请选用空目录，原文件未覆盖"));
        ValidateArchive(source);
        Directory.CreateDirectory(target);
        var manifest = new Dictionary<string, string>();
        foreach (var names in new[] { TerminalFiles, WatchFiles })
            foreach (string name in names)
            {
                CopyChecked(source, target, name);
                string path = Path.Combine(target, name);
                if (File.Exists(path)) manifest.Add(name, Digest(path));
            }
        ValidateArchive(target);
        if (backup) WriteAtomic(Path.Combine(target, "backup.json"), Json().Serialize(manifest));
    }
    void CommitDirectoryChange()
    {
        if (pendingTarget == null) return;
        if (LegacyBusy() || LegacyStartup()) throw new IOException(Ui("请先接管独立计时器"));
        EnsureWatcherArchive();
        if (pendingSource != null) CheckBackup(pendingSource);
        Snapshot(pendingSource ?? dataDir, pendingTarget, false);
        if (pendingSource != null)
        {
            // A backup cannot opt this machine into AI access or starting a service.
            WriteAtomic(Path.Combine(pendingTarget, "assistant-settings.json"), "{\"enabled\":false}");
            var path = Path.Combine(pendingTarget, "terminal.json");
            var restored = File.Exists(path) ? Json().Deserialize<TerminalOptions>(File.ReadAllText(path)) : new TerminalOptions();
            restored.watcher = false;
            WriteAtomic(path, Json().Serialize(restored));
        }
        WriteAtomic(Pointer, pendingTarget);
    }
    string ChooseFolder(string prompt)
    {
        using (var picker = new FolderBrowserDialog { Description = prompt })
            return picker.ShowDialog(this) == DialogResult.OK ? picker.SelectedPath : null;
    }
    async Task<ApiResult> StorageAction(string body)
    {
        if (optionsBusy || storageBusy || exitRequested || pendingTarget != null) throw new Exception(Ui("请等待当前操作完成"));
        string op = AssistantString(Json().Deserialize<Dictionary<string, object>>(body), "action");
        if (op == "open")
        {
            Process.Start(new ProcessStartInfo { FileName = dataDir, UseShellExecute = true });
            return AssistantJson(new { message = Ui("已打开数据目录") });
        }
        if (op != "move" && op != "import" && op != "backup" && op != "export") throw new Exception(Ui("未知数据操作"));
        if (LegacyBusy() || LegacyStartup()) throw new Exception(Ui("请先接管独立计时器，待旧进程退出后再操作"));
        storageBusy = true;
        try
        {
            string stamp = "Rhine-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff");
            string folder = op == "backup" ? Path.Combine(dataDir, "backups") :
                ChooseFolder(op == "import" ? Ui("选择含 backup.json 的可信备份目录") :
                             op == "move" ? Ui("选择新的空数据目录") : Ui("选择备份存放位置"));
            if (folder == null) return AssistantJson(new { message = Ui("已取消") });
            if (op == "backup" || op == "export")
            {
                await StopWatcher();
                EnsureWatcherArchive();
                var target = Path.Combine(folder, stamp);
                Snapshot(dataDir, target, true);
                return AssistantJson(new { message = Ui("备份已校验并保存到 ") + target });
            }
            if (op == "import") CheckBackup(folder);
            string destination = op == "move" ? folder : ChooseFolder(Ui("为恢复的存档选择一个新空目录"));
            if (destination == null) return AssistantJson(new { message = Ui("已取消") });
            if (Directory.GetFileSystemEntries(destination).Length != 0)
                throw new Exception(Ui("请选择空目录，现有文件将保留"));
            string prompt = (op == "import" ? Ui("仅恢复可信备份，恢复后 AI 操作和托管默认关闭。\r\n") : "") +
                Ui("保存并完全退出？下次启动将使用以下目录，原存档保留。\r\n") + destination;
            if (MessageBox.Show(this, prompt, WindowTitle, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK)
                return AssistantJson(new { message = Ui("已取消") });
            pendingSource = op == "import" ? folder : null;
            pendingTarget = destination;
            BeginInvoke(new Action(RequestExit));
            return AssistantJson(new { message = Ui("正在保存并退出…") });
        }
        finally { storageBusy = false; }
    }
}
