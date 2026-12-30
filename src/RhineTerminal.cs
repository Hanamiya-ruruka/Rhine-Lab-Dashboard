// Personal G Rhine Terminal —— WebView2 版宿主
// 与旧版（外部 Edge + 本地 HTTP）的区别：
//   * 界面渲染在自身进程的 WebView2 里，窗口/进程归属自己的 exe
//   * WebView2 资源与接口由 WebResourceRequested 应答，外部 AI 接口另走回环监听
//   * 数据仍在宿主侧落盘（state.json / daily-log.json / prefs.json）

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// 版本基线：v1.0（2026-11-23 确立）。以后改动以 git tag v1.0 为基线递增。
// 注意：RhineTerminal.Assistant.cs 里的 AssistantVersion（协议版本，当前 "3.0"）是接口契约，不要跟这里一起改。
[assembly: System.Reflection.AssemblyTitle("Personal G Rhine Terminal")]
[assembly: System.Reflection.AssemblyVersion("2.3.3.0")]
[assembly: System.Reflection.AssemblyFileVersion("2.3.3.0")]

public partial class RhineTerminal : Form
{
    const string VirtualHost = "app.local";
    const string WindowTitle = "Personal G Rhine Terminal";
    static readonly uint RestoreMessage = RegisterWindowMessage("PersonalGRhineTerminal.Restore");
    const int LogLimit = 500;

    static readonly Encoding utf8 = new UTF8Encoding(false);
    static string root, webDir, dataDir, stateFile, logFile, prefsFile, windowStateFile, oldDataDir, ledgerFile;
    static readonly object dataLock = new object();
    static readonly object logLock = new object();
    static readonly object prefsLock = new object();
    static long savedRevision;

    WebView2 view;
    bool ledgerLoaded, closeConfirmed, exitRequested;
    FormWindowState lastWindowState;
    bool fullscreen, startFullscreen;
    readonly string webToken = Guid.NewGuid().ToString("N");
    NotifyIcon trayIcon;
    ContextMenuStrip trayMenu;
    string closeTicket;
    TaskCompletionSource<bool> closeReceipt;
    TaskCompletionSource<bool> sessionDecision;
    bool sessionEnding;
    Rectangle lastNormalBounds;
    bool hasNormalBounds;

    static JavaScriptSerializer Json()
    {
        return new JavaScriptSerializer { MaxJsonLength = 4194304 };
    }

    [STAThread]
    public static void Main()
    {
        EnableDpiAwareness();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool owner;
        using (Mutex mutex = new Mutex(true, "Local\\PersonalGRhineTerminal-v3", out owner))
        {
            if (!owner)
            {
                LoadLanguage(DefaultHome);
                if (!LoginLaunch) ActivateExisting();
                return;
            }
            try
            {
                if (RecoverPortable()) return;
                using (var window = new RhineTerminal())
                {
                    try
                    {
                        if (trial == null) window.StartAssistantListener();
                        Application.Run(window);
                    }
                    finally { window.StopAssistantListener(); }
                }
            }
            catch (Exception error) {
                if (trial != null) Trace("TRIAL-START-ERR " + error.Message);
                else MessageBox.Show(Ui("终端启动失败，原存档已保留。\r\n") + error.Message, WindowTitle);
            }
            finally { mutex.ReleaseMutex(); }
        }
    }

    // 不声明 DPI 感知时，WebView2 按 96 DPI 渲然后被系统整体拉伸，字会发虚。
    // 优先 per-monitor v2（Win10 1703+），退回系统级 DPI 感知。
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static void EnableDpiAwareness()
    {
        IntPtr perMonitorV2 = new IntPtr(-4);
        try { if (SetProcessDpiAwarenessContext(perMonitorV2)) return; } catch { }
        try { SetProcessDPIAware(); } catch { }
    }

    static void ActivateExisting()
    {
        IntPtr handle = FindWindow(null, WindowTitle);
        if (handle != IntPtr.Zero && RestoreMessage != 0 &&
            PostMessage(handle, RestoreMessage, IntPtr.Zero, IntPtr.Zero)) return;
        MessageBox.Show(Ui("Personal G Rhine Terminal 已经在运行，请查看系统托盘。"), WindowTitle);
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);

    public RhineTerminal() : this(
        DefaultHome,
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DailyHelperDesktop")) { }

    internal RhineTerminal(string dataDirectory, string legacyDataDirectory)
    {
        root = AppDomain.CurrentDomain.BaseDirectory;
        webDir = Path.Combine(root, "web");
        homeDir = dataDirectory;
        LoadLanguage(homeDir);
        dataDir = ResolveDirectory();
        oldDataDir = legacyDataDirectory;
        Directory.CreateDirectory(dataDir);
        stateFile = Path.Combine(dataDir, "state.json");
        logFile = Path.Combine(dataDir, "daily-log.json");
        prefsFile = Path.Combine(dataDir, "prefs.json");
        windowStateFile = Path.Combine(dataDir, "window-state.json");
        ledgerFile = Path.Combine(dataDir, "ledger.json");
        if (dataDir == homeDir) MigrateFromOldApp();
        LoadTerminalOptions();
        LoadAssistantSettings();

        Text = WindowTitle;
        StartPosition = FormStartPosition.Manual;
        ApplySavedBounds();
        lastNormalBounds = Bounds;
        hasNormalBounds = Bounds.Width > 640 && Bounds.Height > 400;
        lastWindowState = WindowState;
        // 窗口/任务栏图标：优先 app-win.ico（BMP 格式档位，GDI+ 能解码）。
        // web\app.ico 是 PNG 压缩型 ICO，System.Drawing.Icon 读它解不出来，会退回系统默认图标。
        foreach (string candidate in new[] {
            Path.Combine(webDir, "app-win.ico"),
            Path.Combine(root, "app-win.ico"),
            Path.Combine(webDir, "app.ico"),
            Path.Combine(root, "app.ico")
        }) {
            if (!File.Exists(candidate)) continue;
            try { Icon = new Icon(candidate); break; } catch { }
        }
        BackColor = Color.FromArgb(244, 244, 240);

        view = new WebView2 { Enabled = trial == null };
        view.Dock = DockStyle.Fill;
        Controls.Add(view);

        Load += OnFormLoad;
        VisibleChanged += (s, e) => SyncWindowVisibility();
        if (LoginLaunch && options.trayLogin)
        {
            Opacity = 0;
            Shown += (s, e) => { Hide(); Opacity = 1; };
        }
        FormClosing += OnFormClosing;
        FormClosed += (sender, args) =>
        {
            if (!installing && packageId != null && download != null && download.IsCompleted)
                Portable.CleanJob(root, packageId);
            if (trayIcon != null) trayIcon.Dispose();
            if (trayMenu != null) trayMenu.Dispose();
        };
        // 只在正常态记录尺寸：最大化时 RestoreBounds 会等于最大化尺寸，存下去会得到越界窗口
        SizeChanged += OnSizeChanged;
        Trace("BOOT web=" + webDir + " data=" + dataDir);
    }

    void OnFormLoad(object sender, EventArgs e)
    {
        if (startFullscreen) SetFullscreen(true);
        trayMenu = new ContextMenuStrip();
        trayMenu.Items.Add(Ui("完全退出"), null, (item, args) => RequestExit());
        trayIcon = new NotifyIcon
        {
            Icon = Icon ?? SystemIcons.Application,
            Text = WindowTitle,
            ContextMenuStrip = trayMenu,
            Visible = true
        };
        trayIcon.MouseDoubleClick += (icon, args) =>
        {
            if (args.Button == MouseButtons.Left) RestoreFromTray();
        };
        StartBrowser();
        StartSupervisor();
    }

    // A hidden WinForms parent can leave WebView2's document visible. Pause
    // graphics only, keeping the command queue and save handshake available.
    bool? sentVisible;
    void SyncWindowVisibility()
    {
        if (IsDisposed || view.IsDisposed || view.CoreWebView2 == null) return;
        bool visible = Visible && WindowState != FormWindowState.Minimized;
        if (sentVisible == visible) return;
        try
        {
            view.CoreWebView2.PostWebMessageAsString(visible ? "rhine:shown" : "rhine:hidden");
            sentVisible = visible;
        }
        catch (InvalidOperationException) { sentVisible = null; }
    }

    void RestoreFromTray()
    {
        if (WindowState == FormWindowState.Minimized)
            WindowState = fullscreen ? FormWindowState.Normal : lastWindowState;
        Show();
        Activate();
    }

    protected override void WndProc(ref Message message)
    {
        const int WM_ENDSESSION = 0x0016;
        if (message.Msg == WM_ENDSESSION)
        {
            sessionEnding = message.WParam != IntPtr.Zero;
            if (sessionDecision != null) sessionDecision.TrySetResult(sessionEnding);
            sessionDecision = null;
            if (sessionEnding)
            {
                // Edits are saved as they are made. Windows may already have stopped
                // WebView2. Never wait for a renderer receipt or start a migration here.
                exitRequested = true;
                if (watcherProcess != null && control != null)
                {
                    try { File.WriteAllText(control + ".stop", ""); }
                    catch (Exception error) { Trace("SESSION-STOP-ERR " + error.Message); }
                }
                if (trial == null && pendingTarget == null) SaveWindowState();
            }
        }
        if (RestoreMessage != 0 && message.Msg == (int)RestoreMessage)
        {
            BeginInvoke(new Action(RestoreFromTray));
            return;
        }
        base.WndProc(ref message);
    }

    void RequestExit()
    {
        if (exitRequested || closeConfirmed) return;
        exitRequested = true;
        Close();
    }

    async void StartBrowser()
    {
        if (!Directory.Exists(webDir))
        {
            if (trial != null) Trace("TRIAL-WEB-ERR " + webDir);
            else MessageBox.Show(Ui("缺少界面目录：\r\n") + webDir, WindowTitle);
            RequestExit();
            return;
        }
        try
        {
            CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions();
            options.AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling";
            string userDataFolder = Path.Combine(homeDir, "WebView2");
            CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userDataFolder, options);
            await view.EnsureCoreWebView2Async(environment);
            CoreWebView2 core = view.CoreWebView2;
            view.AllowExternalDrop = false;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "if (window === window.top && location.href === 'https://" + VirtualHost +
                "/index.html') Object.defineProperty(window, 'rhineWebToken', {value:'" + webToken + "'});");
            core.NavigationStarting += (sender, nav) => {
                if (nav.Uri != "https://" + VirtualHost + "/index.html") nav.Cancel = true;
            };
            core.NewWindowRequested += (sender, popup) => { popup.Handled = true; };
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = !Portable.Eligible(root);
            // 不用 SetVirtualHostNameToFolderMapping：映射会先一步吃掉请求，WebResourceRequested 不触发。
            // 静态文件与接口统一由事件处理器应答。
            core.AddWebResourceRequestedFilter("https://" + VirtualHost + "/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += OnResourceRequested;
            core.NavigationCompleted += (s,e) => { sentVisible = null; SyncWindowVisibility(); SyncFullscreen(); };
            core.WebMessageReceived += async (sender, args) =>
            {
                if (args.Source != "https://" + VirtualHost + "/index.html") return;
                string message;
                try { message = args.TryGetWebMessageAsString(); }
                catch (ArgumentException) { return; }
                const string languagePrefix = "rhine:language:";
                if (message != null && message.StartsWith(languagePrefix, StringComparison.Ordinal))
                {
                    if ((trial == null || await trialCommit.Task) && !IsDisposed)
                        SyncLanguage(message.Substring(languagePrefix.Length));
                    return;
                }
                if (message == "rhine:toggle-fullscreen") { SetFullscreen(!fullscreen); return; }
                if (message == "rhine:exit-fullscreen") { SetFullscreen(false); return; }
                if (closeReceipt == null) return;
                if (message == closeTicket + ":ok") closeReceipt.TrySetResult(true);
                if (message == closeTicket + ":failed") closeReceipt.TrySetResult(false);
            };
            if (!this.options.animation || (LoginLaunch && this.options.trayLogin))
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.rhineSkipBoot=true");
            core.Navigate("https://" + VirtualHost + "/index.html");
        }
        catch (Exception error)
        {
            if (IsDisposed || exitRequested) return;
            if (trial != null) Trace("TRIAL-WEB-ERR " + error.Message);
            else MessageBox.Show(Ui("界面初始化失败：\r\n") + error.Message, WindowTitle);
            RequestExit();
        }
    }

    // ── 接口层：把 /api/* 的请求就地处理，不经过网络 ───────────────────────

    void OnResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        string path = "";
        try { path = new Uri(args.Request.Uri).AbsolutePath; } catch { }
        if (path.StartsWith("/api/", StringComparison.Ordinal))
        {
            CoreWebView2Deferral deferral = args.GetDeferral();
            HandleApiAsync(args, deferral);
        }
        else if (path.TrimStart('/').Equals("data/playtime.json", StringComparison.OrdinalIgnoreCase))
            ServePlaytimeAsync(args, args.GetDeferral());
        else ServeStatic(args, path);
    }

    static readonly Dictionary<string, string> MimeTypes = BuildMimeTypes();

    static Dictionary<string, string> BuildMimeTypes()
    {
        Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        map[".html"] = "text/html; charset=utf-8";
        map[".js"] = "text/javascript; charset=utf-8";
        map[".css"] = "text/css; charset=utf-8";
        map[".json"] = "application/json; charset=utf-8";
        map[".ogg"] = "audio/ogg";
        map[".wav"] = "audio/wav";
        map[".ico"] = "image/x-icon";
        map[".png"] = "image/png";
        map[".svg"] = "image/svg+xml";
        map[".woff2"] = "font/woff2";
        map[".txt"] = "text/plain; charset=utf-8";
        return map;
    }

    void ServeStatic(CoreWebView2WebResourceRequestedEventArgs args, string path)
    {
        try
        {
            string relative = path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            if (relative.Length == 0) relative = "index.html";
            string full = Path.GetFullPath(Path.Combine(webDir, relative));
            if (!full.StartsWith(Path.GetFullPath(webDir) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || !File.Exists(full))
            {
                args.Response = BuildRawResponse(404, "text/plain; charset=utf-8", utf8.GetBytes("Not Found"));
                return;
            }
            string mime;
            if (!MimeTypes.TryGetValue(Path.GetExtension(full), out mime)) mime = "application/octet-stream";
            args.Response = BuildRawResponse(200, mime, File.ReadAllBytes(full));
        }
        catch (Exception error)
        {
            Trace("STATIC-ERR " + path + " " + error.Message);
            try { args.Response = BuildRawResponse(500, "text/plain; charset=utf-8", utf8.GetBytes(error.Message)); } catch { }
        }
    }

    async void ServePlaytimeAsync(CoreWebView2WebResourceRequestedEventArgs args, CoreWebView2Deferral deferral)
    {
        try {
            var path = Path.Combine(dataDir, "playtime.json");
            var fallback = !options.watcher && dataDir == homeDir ? Path.Combine(webDir, "data", "playtime.json") : null;
            var snapshot = await Task.Run(() => ReadReplaceableFile(path) ??
                (fallback == null ? null : ReadReplaceableFile(fallback)));
            args.Response = snapshot == null
                ? BuildRawResponse(404, "text/plain; charset=utf-8", utf8.GetBytes("Not Found"))
                : BuildRawResponse(200, MimeTypes[".json"], snapshot);
        } catch (Exception error) {
            Trace("STATIC-ERR /data/playtime.json " + error.Message);
            try { args.Response = BuildRawResponse(500, "text/plain; charset=utf-8", utf8.GetBytes(error.Message)); } catch { }
        } finally { deferral.Complete(); }
    }

    // Windows can briefly block an atomic rename or report access denied while a file is delete-pending.
    // Keep the budget short for callers that must finish synchronously on the UI thread.
    static T RetryFileAccess<T>(Func<T> operation, bool retryMissing = false)
    {
        var elapsed = Stopwatch.StartNew();
        for (int delay = 5; ; delay = Math.Min(delay * 2, 25)) {
            try { return operation(); }
            catch (Exception ex) {
                int code = ex.HResult & 0xffff;
                bool missing = retryMissing && ex is FileNotFoundException;
                if (!missing && (!(ex is IOException || ex is UnauthorizedAccessException) ||
                    (code != 5 && code != 32 && code != 33))) throw;
                int budget = missing ? 20 : 200;
                int remaining = budget - (int)elapsed.ElapsedMilliseconds;
                if (remaining <= 0) throw;
                Thread.Sleep(Math.Min(delay, remaining));
            }
        }
    }

    static T ReadSnapshot<T>(string path, Func<FileStream,T> read, bool retryMissing = true)
    {
        try {
            return RetryFileAccess(() => {
                using (var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                    return read(input);
            }, retryMissing);
        } catch (FileNotFoundException) { return default(T); }
    }

    internal static byte[] ReadReplaceableFile(string path)
    {
        try {
            return ReadSnapshot(path, input => {
                using (var data = new MemoryStream()) {
                    input.CopyTo(data);
                    return data.ToArray();
                }
            });
        } catch (DirectoryNotFoundException) { return null; }
    }

    static string ReadSnapshotText(string path)
    {
        return ReadSnapshot(path, ReadSnapshotContents);
    }

    static string ReadOptionalSnapshotText(string path, bool retryMissing = false)
    {
        try { return ReadSnapshot(path, ReadSnapshotContents, retryMissing); }
        catch (DirectoryNotFoundException) { return null; }
    }

    static string ReadSnapshotContents(FileStream input)
    {
        using (var reader = new StreamReader(input, utf8, true, 1024, true)) return reader.ReadToEnd();
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool GetFileTime(Microsoft.Win32.SafeHandles.SafeFileHandle handle,
        IntPtr creationTime, IntPtr accessTime, out System.Runtime.InteropServices.ComTypes.FILETIME writeTime);

    static DateTime SnapshotWriteTimeUtc(FileStream input)
    {
        System.Runtime.InteropServices.ComTypes.FILETIME written;
        if (!GetFileTime(input.SafeFileHandle, IntPtr.Zero, IntPtr.Zero, out written))
            throw new IOException("GetFileTime", Marshal.GetHRForLastWin32Error());
        return DateTime.FromFileTimeUtc(((long)written.dwHighDateTime << 32) | (uint)written.dwLowDateTime);
    }

    static bool MonitorEditExists(string path)
    {
        try { RetryFileAccess(() => File.GetAttributes(path)); return true; }
        catch (FileNotFoundException) { return false; }
        catch (DirectoryNotFoundException) { return false; }
    }

    bool CurrentMonitor(Process worker, string workerControl)
    {
        return worker != null && worker == watcherProcess && workerControl != null &&
            workerControl == control && !worker.HasExited;
    }

    static bool FreshMonitorSnapshot(string path)
    {
        try { return ReadSnapshot(path, input => DateTime.UtcNow - SnapshotWriteTimeUtc(input) <= TimeSpan.FromSeconds(35)); }
        catch (DirectoryNotFoundException) { return false; }
    }

    async Task<ApiResult> MonitorRequest(string method, string body)
    {
        var worker = watcherProcess;
        string workerControl = control;
        string snapshot = workerControl + ".monitor", edit = workerControl + ".edit";
        if (method == "POST")
        {
            if (!CurrentMonitor(worker, workerControl) || MonitorEditExists(edit) ||
                !FreshMonitorSnapshot(snapshot) ||
                !CurrentMonitor(worker, workerControl))
                return ApiResult.Fail(409, "Watcher unavailable or busy");
            if (body.Length > 4096 || !(Json().DeserializeObject(body) is Dictionary<string, object>))
                return ApiResult.Fail(400, "Invalid correction");
            try { WriteAtomic(edit, body, false); }
            catch (IOException error) {
                int code = error.HResult & 0xffff;
                if (code != 80 && code != 183) throw;
                return ApiResult.Fail(409, "Watcher unavailable or busy");
            }
            return ApiResult.Ok("{}");
        }
        bool pending = false;
        string data = null;
        if (CurrentMonitor(worker, workerControl))
        {
            try {
                var read = await Task.Run(() => {
                    // The watcher publishes the result before removing the request.
                    bool waiting = MonitorEditExists(edit);
                    return new { waiting, data = ReadOptionalSnapshotText(snapshot, true) };
                });
                pending = read.waiting;
                data = read.data;
            } catch (Exception error) {
                if (!(error is IOException || error is UnauthorizedAccessException) ||
                    CurrentMonitor(worker, workerControl)) throw;
            }
        }
        bool running = CurrentMonitor(worker, workerControl);
        return ApiResult.Ok(Json().Serialize(new { running, pending = running && pending,
            data = !running || data == null ? null : Json().DeserializeObject(data) }));
    }

    CoreWebView2WebResourceResponse BuildRawResponse(int status, string contentType, byte[] payload)
    {
        MemoryStream stream = new MemoryStream(payload);

        string headers = "Content-Type: " + contentType + Environment.NewLine + "Cache-Control: no-store";
        return view.CoreWebView2.Environment.CreateWebResourceResponse(stream, status, status == 200 ? "OK" : "Error", headers);
    }

    sealed class ApiResult
    {
        public int Status;
        public string Body;
        public static ApiResult Ok(string body) { ApiResult r = new ApiResult(); r.Status = 200; r.Body = body; return r; }
        public static ApiResult Fail(int status, string message)
        {
            ApiResult r = new ApiResult(); r.Status = status;
            r.Body = "{\"error\":" + Json().Serialize(message) + "}"; return r;
        }
    }

    static void Trace(string line)
    {
        try
        {
            string path = Path.Combine(dataDir, "requests.log");
            FileInfo info = new FileInfo(path);
            if (info.Exists && info.Length > 524288) File.Delete(path);   // 诊断日志限长 512 KB
            File.AppendAllText(path, DateTime.Now.ToString("HH:mm:ss.fff") + " " + line + Environment.NewLine, utf8);
        }
        catch { }
    }



    async void HandleApiAsync(CoreWebView2WebResourceRequestedEventArgs args, CoreWebView2Deferral deferral)
    {
        ApiResult result;
        try
        {
            Trace("REQ " + args.Request.Method + " " + args.Request.Uri);
            string absolutePath = new Uri(args.Request.Uri).AbsolutePath;   // /api/xxx
            string route = absolutePath.Substring(5);
            if (view.CoreWebView2.Source != "https://" + VirtualHost + "/index.html" ||
                 !args.Request.Headers.Contains("X-Desktop-Token") ||
                 args.Request.Headers.GetHeader("X-Desktop-Token") != webToken ||
                 (args.Request.Headers.Contains("Origin") && args.Request.Headers.GetHeader("Origin") != "https://" + VirtualHost))
                throw new InvalidOperationException(Ui("只能从终端设置执行此操作"));
            string method = args.Request.Method;
            string body = ReadBody(args.Request);
            string revisionHeader = "";
            if (args.Request.Headers.Contains("X-Save-Revision")) revisionHeader = args.Request.Headers.GetHeader("X-Save-Revision");
            result = await DispatchAsync(route, method, body, revisionHeader);
        }
        catch (InvalidDataException error)
        {
            Trace("STORAGE-ERR " + error.GetType().Name + ": " + error.Message);
            result = ApiResult.Fail(500, Ui("本地数据格式无效，请修复文件后重试"));
        }
        catch (IOException error)
        {
            Trace("STORAGE-ERR " + error.GetType().Name + ": " + error.Message);
            result = ApiResult.Fail(500, Ui("本地数据读写失败，请检查文件后重试"));
        }
        catch (UnauthorizedAccessException error)
        {
            Trace("STORAGE-ERR " + error.GetType().Name + ": " + error.Message);
            result = ApiResult.Fail(500, Ui("本地数据无法访问，请检查权限后重试"));
        }
        catch (Exception error)
        {
            Trace("ERR " + error.GetType().Name + ": " + error.Message + " | " + error.StackTrace);
            result = ApiResult.Fail(400, Ui(error.Message));
        }
        try
        {
            try
            {
                Trace("RES " + result.Status);
                args.Response = BuildResponse(result.Status, result.Body);
            }
            catch (Exception error)
            {
                Trace("RES-ERR " + error.GetType().Name + ": " + error.Message);
                try { args.Response = BuildResponse(500, ApiResult.Fail(500, error.Message).Body); } catch { }
            }
        }
        finally
        {
            deferral.Complete();
        }
    }

    static string ReadBody(CoreWebView2WebResourceRequest request)
    {
        Stream content = request.Content;
        if (content == null) return "";
        using (content)
        using (MemoryStream buffer = new MemoryStream())
        {
            content.CopyTo(buffer);
            return utf8.GetString(buffer.ToArray());
        }
    }

    CoreWebView2WebResourceResponse BuildResponse(int status, string body)
    {
        return BuildRawResponse(status, "application/json; charset=utf-8", utf8.GetBytes(body));
    }

    async Task<ApiResult> DispatchAsync(string route, string method, string body, string revisionHeader)
    {
        // Boot already queues an automatic save. Apply it only after the updater
        // commits, while still allowing the reads needed to render and report ready.
        if (trial != null && method != "GET" && !await trialCommit.Task)
            return ApiResult.Fail(503, "Update trial aborted");
        if (route == "updates") return await UpdateRequest(method, body);
        if (route == "monitor") return await MonitorRequest(method, body);
        if (route == "terminal" && method == "GET") return TerminalStatus();
        if (route == "terminal" && method == "POST") return await ChangeOptions(body);
        if (route == "storage" && method == "POST") return await StorageAction(body);
        if (route == "state" && method == "GET")
        {
            string state = LoadState();
            if (state == null) return ApiResult.Ok("{\"state\":null,\"revision\":" + Interlocked.Read(ref savedRevision) + "}");
            return ApiResult.Ok("{\"state\":" + state + ",\"revision\":" + Interlocked.Read(ref savedRevision) + "}");
        }
        if (route == "log" && method == "GET") return ApiResult.Ok("{\"entries\":" + Json().Serialize(LoadLog()) + "}");
        if (route == "prefs" && method == "GET") return ApiResult.Ok("{\"prefs\":" + Json().Serialize(LoadPrefs()) + "}");
        if (route == "ledger" && method == "GET")
        {
            return LoadLedger();
        }
        if (route.StartsWith("assistant/", StringComparison.Ordinal))
            return await DispatchAssistantAsync(route, method, body, true);
        if (route == "heartbeat") return ApiResult.Ok("{\"ok\":true}");
        if (method != "POST") return ApiResult.Fail(405, Ui("请求方法不支持"));

        if (route == "save") return SaveState(body, revisionHeader);
        if (route == "log") return SaveLogEntry(body);
        if (route == "prefs") return SavePref(body);
        if (route == "ledger") return SaveLedger(body);
        if (route == "launch") return Launch(body);
        if (route == "browse") return Browse();
        if (route == "exit") { BeginInvoke(new Action(RequestExit)); return ApiResult.Ok("{\"ok\":true}"); }
        return ApiResult.Fail(404, Ui("未知操作"));
    }

    // ── 数据层 ───────────────────────────────────────────────────────────

    static string LoadState()
    {
        lock (dataLock)
        {
            string raw = ReadSnapshotText(stateFile);
            if (raw == null) return null;
            ValidateState(raw);
            return raw;
        }
    }

    static readonly string[] GameFields = new string[] { "id", "name", "launchPath", "daily" };

    static void ValidateState(string raw)
    {
        object parsed = Json().DeserializeObject(raw);
        Dictionary<string, object> state = parsed as Dictionary<string, object>;
        if (state == null) throw new Exception(Ui("存档格式无效"));
        object gamesValue;
        if (!state.TryGetValue("games", out gamesValue)) throw new Exception(Ui("存档格式无效"));
        object[] games = gamesValue as object[];
        if (games == null) throw new Exception(Ui("存档格式无效"));
        HashSet<string> ids = new HashSet<string>();
        for (int i = 0; i < games.Length; i++)
        {
            Dictionary<string, object> game = games[i] as Dictionary<string, object>;
            if (game == null) throw new Exception(Ui("存档格式无效"));
            object idValue;
            if (!game.TryGetValue("id", out idValue)) throw new Exception(Ui("游戏编号无效或重复"));
            string id = Convert.ToString(idValue);
            if (String.IsNullOrEmpty(id) || !ids.Add(id)) throw new Exception(Ui("游戏编号无效或重复"));
        }
    }

    ApiResult SaveState(string body, string revisionHeader)
    {
        long revision;
        if (!Int64.TryParse(revisionHeader, out revision)) return ApiResult.Fail(400, Ui("保存序号无效"));
        ValidateState(body);
        lock (dataLock)
        {
            if (revision <= savedRevision) return ApiResult.Fail(409, Ui("较旧的保存请求已忽略，请重试最新修改"));
            WriteAtomic(stateFile, body);
            savedRevision = revision;
        }
        return ApiResult.Ok("{\"ok\":true}");
    }

    static List<object> LoadLog()
    {
        lock (logLock)
        {
            List<object> list = new List<object>();
            var raw = ReadOptionalJson<object[]>(logFile);
            if (raw == null) return list;
            foreach (object item in raw)
            {
                if (!(item is Dictionary<string, object>)) throw new InvalidDataException(Ui("日常日志条目无效"));
                list.Add(item);
            }
            return list;
        }
    }

    ApiResult SaveLogEntry(string body)
    {
        Dictionary<string, object> request = Json().DeserializeObject(body) as Dictionary<string, object>;
        if (request == null) return ApiResult.Fail(400, Ui("日志请求格式无效"));
        object actionValue;
        string action = request.TryGetValue("action", out actionValue) ? Convert.ToString(actionValue) : "append";
        int count;
        lock (logLock)
        {
            List<object> list = LoadLog();
            if (action == "clear") { list.Clear(); WriteAtomic(logFile, Json().Serialize(list)); count = 0; }
            else if (action == "append")
            {
                object entryValue;
                if (!request.TryGetValue("entry", out entryValue)) return ApiResult.Fail(400, Ui("缺少日志条目"));
                Dictionary<string, object> entry = entryValue as Dictionary<string, object>;
                if (entry == null) return ApiResult.Fail(400, Ui("缺少日志条目"));
                string[] fields = new string[] { "time", "date", "code", "name", "act" };
                for (int i = 0; i < fields.Length; i++)
                {
                    object value;
                    if (!entry.TryGetValue(fields[i], out value)) return ApiResult.Fail(400, Ui("日志条目缺少字段：") + fields[i]);
                    string text = Convert.ToString(value).Trim();
                    if (text.Length == 0 && fields[i] != "code") return ApiResult.Fail(400, Ui("日志字段不能为空：") + fields[i]);
                    if (text.Length > 64) return ApiResult.Fail(400, Ui("日志字段过长：") + fields[i]);
                    entry[fields[i]] = text;
                }
                object atValue;
                if (!entry.TryGetValue("at", out atValue) || String.IsNullOrWhiteSpace(Convert.ToString(atValue)))
                    entry["at"] = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
                list.Add(entry);
                if (list.Count > LogLimit) list.RemoveRange(0, list.Count - LogLimit);
                WriteAtomic(logFile, Json().Serialize(list));
                count = list.Count;
            }
            else return ApiResult.Fail(400, Ui("未知日志操作"));
        }
        return ApiResult.Ok("{\"ok\":true,\"count\":" + count + "}");
    }

    static Dictionary<string, object> LoadPrefs()
    {
        lock (prefsLock)
        {
            return ReadOptionalJson<Dictionary<string, object>>(prefsFile) ?? new Dictionary<string, object>();
        }
    }

    static T ReadOptionalJson<T>(string path) where T : class
    {
        string raw = ReadSnapshotText(path);
        if (raw == null) return null;

        try
        {
            var value = Json().DeserializeObject(raw) as T;
            if (value != null) return value;
        }
        catch (ArgumentException error) { throw new InvalidDataException(Ui("本地数据格式无效"), error); }
        catch (InvalidOperationException error) { throw new InvalidDataException(Ui("本地数据格式无效"), error); }
        throw new InvalidDataException(Ui("本地数据格式无效"));
    }

    ApiResult SavePref(string body)
    {
        Dictionary<string, object> request = Json().DeserializeObject(body) as Dictionary<string, object>;
        if (request == null) return ApiResult.Fail(400, Ui("设置请求格式无效"));
        object keyValue, valueValue;
        if (!request.TryGetValue("key", out keyValue) || !request.TryGetValue("value", out valueValue))
            return ApiResult.Fail(400, Ui("缺少设置键或值"));
        string key = Convert.ToString(keyValue).Trim();
        string value = Convert.ToString(valueValue);
        if (!System.Text.RegularExpressions.Regex.IsMatch(key, "^[a-z0-9._-]{1,64}$")) return ApiResult.Fail(400, Ui("设置键无效"));
        if (value.Length > 256) return ApiResult.Fail(400, Ui("设置值过长"));
        lock (prefsLock)
        {
            Dictionary<string, object> prefs = LoadPrefs();
            prefs[key] = value;
            WriteAtomic(prefsFile, Json().Serialize(prefs));
        }
        return ApiResult.Ok("{\"ok\":true}");
    }

    ApiResult LoadLedger()
    {
        lock (dataLock)
        {
            ledgerLoaded = false;
            try
            {
                string raw = ReadSnapshotText(ledgerFile);
                if (raw == null) {
                    ledgerLoaded = true;
                    return ApiResult.Ok("{\"status\":\"missing\",\"ledger\":null}");
                }
                var ledger = Json().DeserializeObject(raw) as Dictionary<string, object>;
                if (ledger == null || !ledger.ContainsKey("transactions") || !(ledger["transactions"] is object[]))
                    throw new InvalidDataException(Ui("账本格式无效"));
                ledgerLoaded = true;
                return ApiResult.Ok("{\"status\":\"loaded\",\"ledger\":" + raw + "}");
            }
            catch (Exception error)
            {
                Trace("LEDGER-READ-ERR " + error.Message);
                return ApiResult.Fail(500, Ui("账本读取失败，请检查文件后重试"));
            }
        }
    }

    ApiResult SaveLedger(string body)
    {
        if (string.IsNullOrWhiteSpace(body)) return ApiResult.Fail(400, Ui("账本内容为空"));
        object parsed;
        try { parsed = Json().DeserializeObject(body); }
        catch (Exception error) { return ApiResult.Fail(400, Ui("账本 JSON 无效: ") + error.Message); }
        Dictionary<string, object> payload = parsed as Dictionary<string, object>;
        if (payload == null || !(payload.ContainsKey("transactions") && payload["transactions"] is object[]))
            return ApiResult.Fail(400, Ui("账本缺少 transactions 数组"));
        lock (dataLock)
        {
            if (!ledgerLoaded) return ApiResult.Fail(409, Ui("请先成功读取账本"));
            try
            {
                // 每次落盘前把上一版留成 ledger.json.bak —— 误删/误改可回退一版
                if (File.Exists(ledgerFile)) RetryFileAccess(() => {
                    File.Copy(ledgerFile, ledgerFile + ".bak", true);
                    return true;
                });
                WriteAtomic(ledgerFile, body);
            }
            catch (Exception error) { Trace("LEDGER-WRITE-ERR " + error.Message); return ApiResult.Fail(500, error.Message); }
        }
        return ApiResult.Ok("{\"ok\":true}");
    }

    static void WriteAtomic(string path, string content, bool replaceExisting = true)
    {
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllText(temp, content, utf8);
            RetryFileAccess(() => {
                if (replaceExisting && File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
                return true;
            });
        } finally {
            try { File.Delete(temp); }
            catch (IOException error) { Trace("SAVE-CLEANUP " + error.Message); }
            catch (UnauthorizedAccessException error) { Trace("SAVE-CLEANUP " + error.Message); }
        }
    }

    // ── 系统动作 ─────────────────────────────────────────────────────────

    static DriveType LaunchDrive(string path)
    {
        if (String.IsNullOrWhiteSpace(path) ||
            !System.Text.RegularExpressions.Regex.IsMatch(path, @"\A[A-Za-z]:[\\/]")) return DriveType.Unknown;
        return new DriveInfo(path.Substring(0,1)).DriveType;
    }

    static bool LocalLaunchPath(string path)
    {
        var drive = LaunchDrive(path);
        return drive == DriveType.Fixed || drive == DriveType.Removable;
    }

    static bool ValidShortcutPath(string path)
    {
        return LocalLaunchPath(path) && path.IndexOfAny(Path.GetInvalidPathChars()) < 0 &&
            path.IndexOfAny(new[] { ':', '*', '?' }, 2) < 0;
    }

    static void RequireLaunchFile(string path)
    {
        var drive = LaunchDrive(path);
        if (drive != DriveType.Fixed && drive != DriveType.Removable && drive != DriveType.NoRootDirectory)
            throw new InvalidDataException(Ui("请填写完整的程序路径"));
        if (drive == DriveType.NoRootDirectory || !File.Exists(path))
            throw new FileNotFoundException(Ui("启动文件不存在，请在设置中重新选择"));
    }

    // Read the local shortcut while holding it stable, then launch its checked executable.
    static ProcessStartInfo LocalLaunch(string path)
    {
        RequireLaunchFile(path);
        string args = "", work = "";
        bool runAs = false;
        bool shortcut = String.Equals(Path.GetExtension(path), ".lnk", StringComparison.OrdinalIgnoreCase);
        string invalidPath = Ui(shortcut ? "快捷方式无效，请在设置中重新选择" : "请填写完整的程序路径");
        if (shortcut) {
            using (var reader = new BinaryReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))) {
                // Shell Link Header and SLDF_RUNAS_USER from MS-SHLLINK.
                if (reader.BaseStream.Length < 76 || reader.ReadUInt32() != 76 ||
                    new Guid(reader.ReadBytes(16)) != new Guid("00021401-0000-0000-c000-000000000046"))
                    throw new InvalidDataException(invalidPath);
                runAs = (reader.ReadUInt32() & 0x2000) != 0;
                object shell = null, link = null;
                try {
                    shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
                    link = shell.GetType().InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod,
                        null, shell, new object[] { path });
                    Func<string,string> read = key => Convert.ToString(link.GetType().InvokeMember(key,
                        System.Reflection.BindingFlags.GetProperty, null, link, null));
                    path = Environment.ExpandEnvironmentVariables(read("TargetPath"));
                    work = Environment.ExpandEnvironmentVariables(read("WorkingDirectory"));
                    args = read("Arguments");
                } catch (Exception error) {
                    if (!(error is COMException || error is System.Reflection.TargetInvocationException ||
                        error is ArgumentException || error is UnauthorizedAccessException || error is BadImageFormatException))
                        throw;
                    throw new InvalidDataException(invalidPath, error);
                } finally {
                    if (link != null) Marshal.FinalReleaseComObject(link);
                    if (shell != null) Marshal.FinalReleaseComObject(shell);
                }
            }
            if (!ValidShortcutPath(path) || (work.Length > 0 && !ValidShortcutPath(work)))
                throw new InvalidDataException(invalidPath);
        }
        if (!String.Equals(Path.GetExtension(path), ".exe", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException(invalidPath);
        RequireLaunchFile(path);
        return new ProcessStartInfo(path, args) { UseShellExecute = true, Verb = runAs ? "runas" : "",
            WorkingDirectory = work.Length > 0 ? work : Path.GetDirectoryName(path) };
    }

    ApiResult Launch(string body)
    {
        Dictionary<string, object> request = Json().DeserializeObject(body) as Dictionary<string, object>;
        if (request == null) return ApiResult.Fail(400, Ui("缺少游戏编号"));
        object idValue;
        if (!request.TryGetValue("id", out idValue)) return ApiResult.Fail(400, Ui("缺少游戏编号"));
        string id = Convert.ToString(idValue);
        string target = null;
        string raw = LoadState();
        if (raw != null)
        {
            Dictionary<string, object> state = Json().DeserializeObject(raw) as Dictionary<string, object>;
            if (state != null)
            {
                object[] games = state["games"] as object[];
                if (games != null)
                {
                    for (int i = 0; i < games.Length; i++)
                    {
                        Dictionary<string, object> game = games[i] as Dictionary<string, object>;
                        if (game == null) continue;
                        object gameId;
                        if (!game.TryGetValue("id", out gameId) || Convert.ToString(gameId) != id) continue;
                        object pathValue;
                        target = game.TryGetValue("launchPath", out pathValue) ? Convert.ToString(pathValue) : null;
                        break;
                    }
                }
            }
        }
        if (String.IsNullOrWhiteSpace(target)) return ApiResult.Fail(400, Ui("请先在设置中保存启动位置"));
        try
        {
            ProcessStartInfo start = new ProcessStartInfo();
            start.UseShellExecute = true;
            if (System.Text.RegularExpressions.Regex.IsMatch(target, "^steam://(?:rungameid|run)/[0-9]+/?\\z", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                start.FileName = target;
            }
            else
            {
                target = Environment.ExpandEnvironmentVariables(target.Trim().Trim('"'));
                start = LocalLaunch(target);
            }
            using (Process.Start(start)) { }
        }
        catch (Exception error)
        {
            return ApiResult.Fail(400, error.Message);
        }
        return ApiResult.Ok("{\"ok\":true}");
    }

    ApiResult Browse()
    {
        ApiResult result = ApiResult.Ok("{\"path\":null}");
        using (OpenFileDialog dialog = new OpenFileDialog())
        {
            dialog.Title = Ui("选择游戏程序或快捷方式");
            dialog.Filter = Ui("程序与快捷方式 (*.exe;*.lnk)|*.exe;*.lnk|所有文件 (*.*)|*.*");
            dialog.CheckFileExists = true;
            dialog.Multiselect = false;
            dialog.RestoreDirectory = true;
            if (dialog.ShowDialog(this) == DialogResult.OK)
                result = ApiResult.Ok("{\"path\":" + Json().Serialize(dialog.FileName) + "}");
        }
        return result;
    }

    // ── 窗口状态与迁移 ───────────────────────────────────────────────────

    void ApplySavedBounds()
    {
        bool applied = false;
        try
        {
            string raw = ReadOptionalSnapshotText(windowStateFile);
            if (raw != null)
            {
                Dictionary<string, object> saved = Json().DeserializeObject(raw) as Dictionary<string, object>;
                if (saved != null)
                {
                    Rectangle bounds = new Rectangle(
                        Convert.ToInt32(saved["x"]), Convert.ToInt32(saved["y"]),
                        Convert.ToInt32(saved["w"]), Convert.ToInt32(saved["h"]));
                    if (bounds.Width > 640 && bounds.Height > 400)
                    {
                        // 存档可能是跨屏/高 DPI 下算出来的越界矩形，先夹回工作区再套用
                        Rectangle area = Screen.FromRectangle(bounds).WorkingArea;
                        bounds.Width = Math.Min(bounds.Width, area.Width);
                        bounds.Height = Math.Min(bounds.Height, area.Height);
                        if (bounds.Right > area.Right) bounds.X = area.Right - bounds.Width;
                        if (bounds.Bottom > area.Bottom) bounds.Y = area.Bottom - bounds.Height;
                        if (bounds.X < area.Left) bounds.X = area.Left;
                        if (bounds.Y < area.Top) bounds.Y = area.Top;
                        Bounds = bounds;
                        applied = true;
                    }
                    // m=1 上次是最大化；没有 m 字段（旧存档）也按最大化处理——默认就该最大化
                    object flag;
                    startFullscreen = saved.TryGetValue("fullscreen", out flag) && Convert.ToBoolean(flag);
                    bool maximized = !saved.TryGetValue("m", out flag) || Convert.ToInt32(flag) == 1;
                    if (maximized) { WindowState = FormWindowState.Maximized; applied = true; }
                }
            }
        }
        catch { }
        if (!applied) WindowState = FormWindowState.Maximized;
    }

    void SyncFullscreen()
    {
        if (view.CoreWebView2 != null)
            view.CoreWebView2.PostWebMessageAsString(fullscreen ? "rhine:fullscreen" : "rhine:windowed");
    }

    void SetFullscreen(bool enabled)
    {
        if (fullscreen == enabled) return;
        // Freeze the windowed geometry throughout both border changes.
        if (enabled)
        {
            Screen screen = Screen.FromControl(this);
            fullscreen = true;
            WindowState = FormWindowState.Normal;
            lastNormalBounds = Bounds;
            hasNormalBounds = true;
            if (!screen.WorkingArea.IntersectsWith(lastNormalBounds) ||
                (lastWindowState == FormWindowState.Maximized && (Bounds.Width <= 640 || Bounds.Height <= 400)))
            {
                Rectangle area = screen.WorkingArea;
                lastNormalBounds = Rectangle.Inflate(area, -area.Width / 20, -area.Height / 20);
            }
            FormBorderStyle = FormBorderStyle.None;
            Bounds = screen.Bounds;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = lastNormalBounds;
            WindowState = lastWindowState;
            fullscreen = false;
        }
        SyncFullscreen();
    }

    void OnSizeChanged(object sender, EventArgs e)
    {
        SyncWindowVisibility();
        if (fullscreen) return;
        if (WindowState != FormWindowState.Minimized) lastWindowState = WindowState;
        if (WindowState == FormWindowState.Normal)
        {
            lastNormalBounds = Bounds;
            hasNormalBounds = true;
        }
    }

    // A manual exit may already be awaiting a save when Windows asks to end
    // the session. Resume it only if the shutdown was cancelled.
    Task<bool> SessionTakesOver()
    {
        return sessionDecision != null ? sessionDecision.Task : Task.FromResult(sessionEnding || IsDisposed);
    }

    static void TraceCloseScriptFailure(Task task)
    {
        task.ContinueWith(t => Trace("CLOSE-SCRIPT-ERR " + t.Exception.GetBaseException().Message),
            TaskContinuationOptions.OnlyOnFaulted);
    }

    async void OnFormClosing(object sender, FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.WindowsShutDown || sessionEnding)
        {
            // WM_QUERYENDSESSION is a vote, not confirmation. Another app may
            // cancel shutdown, so keep the window and watcher operational for now.
            if (!sessionEnding && sessionDecision == null)
                sessionDecision = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            e.Cancel = false;
            return;
        }
        if (trial != null) {
            // No editor writes or Watcher are active before the updater commits.
            exitRequested = true;
            trialCommit.TrySetResult(false);
            return;
        }
        if (storageBusy || optionsBusy) { e.Cancel = true; return; }
        if (!exitRequested && !options.exitOnClose && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            return;
        }
        exitRequested = true;
        if (!closeConfirmed && view.CoreWebView2 != null)
        {
            e.Cancel = true;
            if (closeReceipt != null) return;
            closeTicket = Guid.NewGuid().ToString("N");
            closeReceipt = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            Enabled = false;
            try
            {
                var core = view.CoreWebView2;
                var started = core.ExecuteScriptAsync("typeof prepareTerminalClose === 'function' && (prepareTerminalClose('" + closeTicket + "'), true)");
                var deadline = Task.Delay(20000);
                if (await Task.WhenAny(started, deadline) == deadline) {
                    TraceCloseScriptFailure(started);
                    throw new TimeoutException();
                }
                var result = await started;
                // Before the page scripts initialize, there are no pending edits.
                if (result != "false" && (result != "true" ||
                    await Task.WhenAny(closeReceipt.Task, deadline) == deadline || !await closeReceipt.Task))
                    throw new IOException(Ui("保存未确认"));
                if (await SessionTakesOver()) return;
                if (installing && !CanInstall()) throw new IOException(Ui("请等待当前操作完成"));
                await StopWatcher();
                if (await SessionTakesOver()) return;
                if (pendingTarget != null) SaveWindowState();
                CommitDirectoryChange();
                if (installing) StartInstall();
                closeConfirmed = true;
                BeginInvoke(new Action(Close));
            }
            catch (Exception error)
            {
                Trace("CLOSE-SAVE-ERR " + error.Message);
                closeFailure = error.Message;
            }
            if (!closeConfirmed)
            {
                installing = false;
                if (await SessionTakesOver()) return;
                pendingSource = pendingTarget = null;
                Enabled = true;
                try {
                    var reset = view.CoreWebView2.ExecuteScriptAsync("window.terminalClosing = false; window.resetExitButton?.()");
                    if (await Task.WhenAny(reset, Task.Delay(2000)) == reset) await reset;
                    else TraceCloseScriptFailure(reset);
                } catch { }
                if (await SessionTakesOver()) return;
                RestoreFromTray();
                MessageBox.Show(this, Ui("保存或切换未完成，窗口已保留。\r\n") + closeFailure, WindowTitle);
                exitRequested = false;
            }
            closeReceipt = null;
            return;
        }
        if (!closeConfirmed && watcherProcess != null)
        {
            e.Cancel = true;
            string failure = null;
            try { await StopWatcher(); }
            catch (Exception ex) { failure = ex.Message; }
            if (await SessionTakesOver()) return;
            if (failure != null)
            {
                exitRequested = false;
                MessageBox.Show(failure, WindowTitle);
                return;
            }
            closeConfirmed = true;
            BeginInvoke(new Action(Close));
            return;
        }
        if (pendingTarget == null) SaveWindowState();
    }

    void SaveWindowState()
    {
        try
        {
            Dictionary<string, object> saved = new Dictionary<string, object>();
            Rectangle bounds;
            if (!fullscreen && WindowState == FormWindowState.Normal) bounds = Bounds;
            else if (hasNormalBounds) bounds = lastNormalBounds;
            else
            {
                // 从没以正常态显示过：给一个安全的后备尺寸（工作区的九成，居中），
                // 这样点「还原」不会弹出比屏幕还大的窗口
                Rectangle area = Screen.PrimaryScreen.WorkingArea;
                bounds = new Rectangle(
                    area.X + area.Width / 20, area.Y + area.Height / 20,
                    area.Width * 9 / 10, area.Height * 9 / 10);
            }
            // 存档前再夹一次工作区：屏分辨率/缩放变了也不会写出越界矩形
            Rectangle workArea = Screen.FromRectangle(bounds).WorkingArea;
            bounds.Width = Math.Min(bounds.Width, workArea.Width);
            bounds.Height = Math.Min(bounds.Height, workArea.Height);
            if (bounds.Right > workArea.Right) bounds.X = workArea.Right - bounds.Width;
            if (bounds.Bottom > workArea.Bottom) bounds.Y = workArea.Bottom - bounds.Height;
            if (bounds.X < workArea.Left) bounds.X = workArea.Left;
            if (bounds.Y < workArea.Top) bounds.Y = workArea.Top;
            saved["x"] = bounds.X; saved["y"] = bounds.Y;
            saved["w"] = bounds.Width; saved["h"] = bounds.Height;
            saved["m"] = lastWindowState == FormWindowState.Maximized ? 1 : 0;
            saved["fullscreen"] = fullscreen;
            WriteAtomic(windowStateFile, Json().Serialize(saved));
        }
        catch { }
    }

    void MigrateFromOldApp()
    {
        // 首次运行：把旧版（外部 Edge 版）的存档复制过来，不动原件
        if (File.Exists(stateFile)) return;
        if (!Directory.Exists(oldDataDir)) return;
        foreach (string name in new[] { "daily-log.json", "prefs.json", "state.json" })
        {
            if (File.Exists(Path.Combine(dataDir, name))) continue;
            try { CopyChecked(oldDataDir, dataDir, name); } catch { }
        }
    }
}
