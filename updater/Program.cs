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
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

static class Installer
{
    static string root, job, id, lang;
    static Label status;
    const int TrialStartupMilliseconds = 45000;
    const int TrialCloseMilliseconds = 3000;
    static string Text(string cn, string en, string ja) { return lang=="en" ? en : lang=="ja" ? ja : cn; }
    static void Show(string s) { if (status != null) status.BeginInvoke(new Action(() => status.Text = s)); }

    [STAThread]
    static void Main(string[] args)
    {
        int parentId;
        if (args.Length != 4 || !int.TryParse(args[1], out parentId) || parentId <= 0) return;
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
                try { await Task.Run(() => Run(folder,args[0],parentId,args[2])); }
                catch (Exception error) { MessageBox.Show(form, error.Message, form.Text); }
                form.Close();
            };
            Application.Run(form);
        }
    }

    internal static void WaitForParent(int pid, string ticks)
    {
        if (pid == -1) return; // isolated installer fixtures
        if (pid <= 0) throw new InvalidDataException();
        long started;
        if (String.IsNullOrEmpty(ticks)) { WaitForLegacyHost(); return; }
        if (!long.TryParse(ticks, out started) || started <= 0)
            throw new InvalidDataException("Missing terminal process identity");
        // SYNCHRONIZE and PROCESS_QUERY_LIMITED_INFORMATION suffice. Retain
        // this handle for both queries so a reused PID cannot change identity.
        using (var handle = OpenProcess(0x00101000, false, pid)) {
            if (!handle.IsInvalid) {
                long creation, exit, kernel, user;
                if (GetProcessTimes(handle, out creation, out exit, out kernel, out user)) {
                    if (DateTime.FromFileTimeUtc(creation).Ticks != started) return;
                    uint result = WaitForSingleObject(handle, 45000);
                    if (result == 0) return;
                    if (result == 258) throw new TimeoutException("Terminal still running");
                }
            } else if (Marshal.GetLastWin32Error() == 87) return; // PID already exited.
        }
        WaitForLegacyHost();
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern SafeWaitHandle OpenProcess(uint access, bool inherit, int processId);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetProcessTimes(SafeWaitHandle process, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern uint WaitForSingleObject(SafeWaitHandle handle, uint milliseconds);
    // Existing installations may still pass only the PID during recovery.
    static void WaitForLegacyHost()
    {
        using (var gate = new Mutex(false, @"Local\PersonalGRhineTerminal-v3")) {
            try { if (!gate.WaitOne(45000)) throw new TimeoutException("Terminal still running"); }
            catch (AbandonedMutexException) { }
            gate.ReleaseMutex();
        }
    }
    internal static void Run(string folder, string token, int parent, string tag,
        int startupMilliseconds = TrialStartupMilliseconds, int closeMilliseconds = TrialCloseMilliseconds)
    {
        job = folder;
        root = Directory.GetParent(job).FullName;
        id = token;
        if (Portable.Job(root,id) != job || !Portable.Eligible(root)) throw new InvalidDataException();
        WaitForParent(parent, Environment.GetEnvironmentVariable("RHINE_PARENT_TICKS"));
        Environment.SetEnvironmentVariable("RHINE_PARENT_TICKS", null);
        using (var gate = new Mutex(false, @"Local\RhinePortableUpdate-" + id)) {
            try { if (!gate.WaitOne(0)) return; } catch (AbandonedMutexException) {}
            try {
                var marker = Portable.Safe(root, Portable.Pending);
                if (tag == "recover") {
                    if (!File.Exists(marker) || File.ReadAllText(marker) != id) return;
                    Rollback(root, job);
                    using (Launch(false)) { }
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
                        if (child == null) throw new IOException("RhineTerminal");
                        trialRunning = true;
                        bool committed = false;
                        try {
                            var clock = Stopwatch.StartNew();
                            string ready = Portable.Safe(job, "ready");
                            while (!child.HasExited) {
                                if (File.Exists(ready)) {
                                    File.Delete(marker);
                                    committed = true;
                                    return;
                                }
                                if (clock.ElapsedMilliseconds >= startupMilliseconds) break;
                                Thread.Sleep(100);
                            }
                        } finally {
                            if (!committed) {
                                StopTrial(child, closeMilliseconds);
                                trialRunning = false;
                            }
                        }
                        throw new IOException(Text("新版启动失败","Startup failed","新バージョンの起動に失敗しました"));
                    }
                } catch (Exception ex) {
                    if (File.Exists(marker)) {
                        if (File.ReadAllText(marker) != id) throw;
                        if (trialRunning) throw;
                        Show(Text("正在恢复旧版…","Restoring…","復元中…"));
                        Rollback(root,job);
                    }
                    using (Launch(false)) { }
                    throw new IOException(Text("更新未完成，已保留旧版。","Update failed. Previous version retained.","更新できませんでした。旧版を維持しました。") + "\r\n" + ex.Message);
                }
            } finally {
                try { Portable.CleanJob(root, id); }
                finally { gate.ReleaseMutex(); }
            }
        }
    }
    static void StopTrial(Process child, int closeMilliseconds)
    {
        if (child.HasExited) return;
        try { File.WriteAllText(Portable.Safe(job, "abort"), ""); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        try {
            if (child.CloseMainWindow() && child.WaitForExit(closeMilliseconds)) return;
            if (!child.HasExited) child.Kill();
            if (child.WaitForExit(3000)) return;
        } catch (Win32Exception) { if (child.HasExited) return; }
        catch (InvalidOperationException) { if (child.HasExited) return; }
        throw new IOException(Text("请关闭未响应的新版后重新打开终端以恢复。","Close the unresponsive app and reopen to recover.","応答しないアプリを終了して再起動してください。"));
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
        try {
            File.Copy(source,temp);
            if (File.Exists(dest)) File.Replace(temp,dest,null);
            else File.Move(temp,dest);
        } finally {
            try { File.Delete(temp); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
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
            string source = Portable.Safe(work,"backup/" + name);
            string dest = Portable.Safe(dir,name);
            // Legacy hosts release their mutex before Windows unloads the EXE.
            // Only retry transient lock/access failures, leaving pending intact on failure.
            for (int attempt = 0; ; attempt++) {
                try { Replace(source,dest,work); break; }
                catch (Exception error) {
                    if (attempt >= 10 || !IsFileLock(error)) throw;
                    Thread.Sleep(150);
                }
            }
        }
        foreach (var name in File.ReadAllLines(Portable.Safe(work,"added"))) {
            Portable.Allow(name);
            try { File.Delete(Portable.Safe(dir,name)); }
            catch (DirectoryNotFoundException) { /* Apply never created this subtree. */ }
        }
        File.Delete(Portable.Safe(dir,Portable.Pending));
    }
    static bool IsFileLock(Exception error)
    {
        if (!(error is IOException) && !(error is UnauthorizedAccessException)) return false;
        int code = error.HResult & 0xffff;
        return code == 5 || code == 32 || code == 33;
    }
}
