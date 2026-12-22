using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Linq;

static class Installer
{
    static string root, job, id, lang;
    static Label status;
    static string Text(string cn, string en, string ja) { return lang=="en" ? en : lang=="ja" ? ja : cn; }
    static void Show(string s) { if (status != null) status.BeginInvoke(new Action(() => status.Text = s)); }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length != 4) return;
        string folder = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        if (Portable.Job(Directory.GetParent(folder).FullName,args[0]) != folder) return;
        lang = args[3];
        Application.EnableVisualStyles();
        using (var form = new Form { Text = "Rhine Lab Dashboard", Width = 420, Height = 125,
            ControlBox = false, StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog }) {
            status = new Label { Left=18, Top=16, Width=370, Height=32, Text=Text("等待终端退出…","Waiting for shutdown…","終了を待っています…") };
            form.Controls.Add(status);
            form.Controls.Add(new ProgressBar { Left=18, Top=52, Width=370, Height=12, Style=ProgressBarStyle.Marquee });
            form.Shown += async (s,e) => {
                try { await Task.Run(() => Run(folder,args[0],int.Parse(args[1]),args[2])); }
                catch (Exception error) { MessageBox.Show(form, error.Message, form.Text); }
                form.Close();
            };
            Application.Run(form);
        }
    }

    internal static void Run(string folder, string token, int parent, string tag)
    {
        job = folder;
        root = Directory.GetParent(job).FullName;
        id = token;
        if (Portable.Job(root,id) != job || !Portable.Eligible(root)) throw new InvalidDataException();
        try {
            using (var p = Process.GetProcessById(parent))
                if (!p.WaitForExit(45000)) throw new TimeoutException("Terminal still running");
        } catch (ArgumentException) {}
        using (var gate = new Mutex(false, @"Local\RhinePortableUpdate-" + id)) {
            try { if (!gate.WaitOne(0)) return; } catch (AbandonedMutexException) {}
            try {
                var marker = Portable.Safe(root, Portable.Pending);
                if (tag == "recover") {
                    if (!File.Exists(marker) || File.ReadAllText(marker) != id) return;
                    Rollback(root, job);
                    Launch(false);
                    return;
                }
                if (File.Exists(marker)) return;
                bool trialRunning = false;
                try {
                    Show(Text("正在校验并备份…","Verifying and backing up…","検証とバックアップ中…"));
                    Prepare(root, job, tag);
                    Show(Text("正在安装…","Installing…","インストール中…"));
                    Apply(root,job,id);
                    Show(Text("正在确认新版启动…","Checking startup…","起動を確認中…"));
                    using (var child = Launch(true)) {
                        trialRunning = true;
                        var clock = Stopwatch.StartNew();
                        while (!child.HasExited && clock.ElapsedMilliseconds < 45000) {
                            if (File.Exists(Path.Combine(job,"ready"))) {
                                File.Delete(marker);
                                return;
                            }
                            Thread.Sleep(200);
                        }
                        if (!child.HasExited) {
                            child.CloseMainWindow();
                            if (!child.WaitForExit(10000)) throw new IOException(Text("请关闭未响应的新版后重新打开终端以恢复。","Close the unresponsive app and reopen to recover.","応答しないアプリを終了して再起動してください。"));
                        }
                        trialRunning = false;
                        throw new IOException(Text("新版启动失败","Startup failed","新バージョンの起動に失敗しました"));
                    }
                } catch (Exception ex) {
                    if (File.Exists(marker)) {
                        if (File.ReadAllText(marker) != id) throw;
                        if (trialRunning) throw;
                        Show(Text("正在恢复旧版…","Restoring…","復元中…"));
                        Rollback(root,job);
                    }
                    Launch(false);
                    throw new IOException(Text("更新未完成，已保留旧版。","Update failed. Previous version retained.","更新できませんでした。旧版を維持しました。") + "\r\n" + ex.Message);
                }
            } finally {
                gate.ReleaseMutex();
                if (tag != "recover" && !File.Exists(Path.Combine(root,Portable.Pending))) {
                    Portable.DiscardDownload(job,tag);
                    foreach (var subdir in new[]{"stage","backup"}) {
                        try {
                            var dir = Portable.Safe(job,subdir);
                            foreach (var file in Portable.Inventory(dir)) File.Delete(Portable.Safe(dir,file));
                        } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (InvalidDataException) {}
                    }
                }
            }
        }
    }
    static Process Launch(bool trial)
    {
        var start = new ProcessStartInfo(Path.Combine(root,Portable.Host)) { WorkingDirectory=root, UseShellExecute=false };
        if (trial) start.EnvironmentVariables["RHINE_TRIAL"] = id;
        return Process.Start(start);
    }

    internal static void Prepare(string dir, string work, string tag)
    {
        var before = Portable.Inventory(dir);
        var stage = Portable.Safe(work,"stage");
        var backup = Portable.Safe(work,"backup");
        Directory.CreateDirectory(stage);
        Directory.CreateDirectory(backup);
        var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var stream = File.OpenRead(Portable.Safe(work,Portable.Name(tag)))) {
            Portable.Verify(work,tag);
            using (var zip = new ZipArchive(stream,ZipArchiveMode.Read)) {
                long bytes = 0;
                foreach (var entry in zip.Entries) {
                    string name = entry.FullName.Replace('\\','/');
                    Portable.Allow(name);
                    if (!found.Add(name) || found.Count > 2048 || entry.Length > 536870912 - bytes)
                        throw new InvalidDataException("Invalid ZIP");
                    bytes += entry.Length;
                    var dest = Portable.Safe(stage,name);
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    entry.ExtractToFile(dest);
                }
            }
        }
        if (!found.SetEquals(Portable.Inventory(stage))) throw new InvalidDataException("Inventory mismatch");
        var version = AssemblyName.GetAssemblyName(Path.Combine(stage,Portable.Host)).Version;
        if ("v" + version.ToString(3) != tag || version <= AssemblyName.GetAssemblyName(Path.Combine(dir,Portable.Host)).Version)
            throw new InvalidDataException("Version mismatch");
        var originals = new List<string>();
        var added = new List<string>();
        foreach (var name in before.Union(found,StringComparer.OrdinalIgnoreCase)) {
            var path = Portable.Safe(dir,name);
            if (File.Exists(path)) {
                if (!before.Contains(name)) throw new IOException("File conflict: " + name);
                var dest = Portable.Safe(backup,name);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                File.Copy(path,dest);
                originals.Add(name);
            } else if (found.Contains(name)) added.Add(name);
        }
        File.WriteAllLines(Path.Combine(work,"originals"), originals);
        File.WriteAllLines(Path.Combine(work,"added"), added);
    }
    static void Replace(string source, string dest, string work)
    {
        if (File.Exists(dest) && new FileInfo(source).Length == new FileInfo(dest).Length) {
            using (var sha = System.Security.Cryptography.SHA256.Create())
            using (var a = File.OpenRead(source))
            using (var b = File.OpenRead(dest))
                if (sha.ComputeHash(a).SequenceEqual(sha.ComputeHash(b))) return;
        }
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        var temp = Path.Combine(work,Guid.NewGuid().ToString("N"));
        File.Copy(source,temp);
        if (File.Exists(dest)) File.Replace(temp,dest,null);
        else File.Move(temp,dest);
    }
    internal static void Apply(string dir, string work, string token)
    {
        var stage = Portable.Safe(work,"stage");
        var files = Portable.Inventory(stage);
        var tmp = Path.Combine(work,"pending");
        File.WriteAllText(tmp,token);
        File.Move(tmp,Portable.Safe(dir,Portable.Pending));
        foreach (var name in files.OrderBy(n => n == Portable.Host ? 1 : 0))
            Replace(Portable.Safe(stage,name),Portable.Safe(dir,name),work);
        foreach (var name in File.ReadAllLines(Path.Combine(work,"originals"))) {
            Portable.Allow(name);
            if (!files.Contains(name)) File.Delete(Portable.Safe(dir,name));
        }
    }
    internal static void Rollback(string dir, string work)
    {
        foreach (var name in File.ReadAllLines(Portable.Safe(work,"originals"))) {
            Portable.Allow(name);
            Replace(Portable.Safe(work,"backup/" + name),Portable.Safe(dir,name),work);
        }
        foreach (var name in File.ReadAllLines(Portable.Safe(work,"added"))) {
            Portable.Allow(name);
            File.Delete(Portable.Safe(dir,name));
        }
        File.Delete(Portable.Safe(dir,Portable.Pending));
    }
}
