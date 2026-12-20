using System;
using System.Windows.Forms;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.WinForms;
class HostCheck {
  static string mode;
  static string records;
  static Form app;
  static WebView2 view;
  static bool passed;
  static BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
  static void Need(bool ok,string s){if(!ok) throw new Exception(s);Console.WriteLine("PASS "+s);}
  static object Field(string name){return app.GetType().GetField(name,flags).GetValue(app);}
  static void SetField(string name,object value){app.GetType().GetField(name,flags).SetValue(app,value);}
  // Only call the isolated test form's handler. Never broadcast a session message.
  static IntPtr SessionMessage(int id, bool ending=false) {
    object[] args={Message.Create(app.Handle,id,ending?new IntPtr(1):IntPtr.Zero,IntPtr.Zero)};
    app.GetType().GetMethod("WndProc",flags).Invoke(app,args);
    return ((Message)args[0]).Result;
  }
  static async Task CheckSession() {
    const int query=0x11, end=0x16;
    await Wait("!!state && !document.documentElement.dataset.startup");
    await JS("window.closeCalls=0;window.realClose=prepareTerminalClose;window.prepareTerminalClose=t=>{window.closeCalls++}");
    app.Close();
    Need(!app.Visible,"session test starts in tray");
    SetField("storageBusy",true);
    SetField("optionsBusy",true);
    Need(SessionMessage(query)!=IntPtr.Zero,"busy window allows shutdown");
    SessionMessage(end,false);
    SetField("storageBusy",false);
    SetField("optionsBusy",false);
    Need(!app.IsDisposed && !app.Visible && app.Enabled && !(bool)Field("exitRequested"),"cancel keeps tray usable");
    app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
    await JS("state.games[0].name='Session Test';save()");
    await Wait("document.getElementById('saveStatus').textContent==='已保存' && closeCalls===0");
    Need(File.ReadAllText(Path.Combine(records,"state.json")).Contains("Session Test"),"edits saved after cancellation");
    app.Close();
    Need(!app.Visible && !app.IsDisposed,"normal close still hides after cancellation");
    if(mode=="sessioncancel"){
      await JS("window.prepareTerminalClose=window.realClose");
      ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
      return;
    }
    string marker=Path.Combine(records,"worker-test");
    SetField("control",marker);
    SetField("watcherProcess",System.Diagnostics.Process.GetCurrentProcess());
    if(mode=="sessionrace"){
      ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
      await Wait("closeCalls===1");
      Need(Field("closeReceipt")!=null,"manual exit waiting for receipt");
    }
    SetField("pendingTarget",records+"-unused");
    Need(SessionMessage(query)!=IntPtr.Zero,"Windows query approved");
    if(mode=="sessionrace"){
      ((TaskCompletionSource<bool>)Field("closeReceipt")).TrySetResult(false);
      await Task.Delay(150);
      Need(!app.Visible && !app.Enabled,"failed receipt does not reopen window during shutdown");
    }else{
      Need(await JS("closeCalls===0")=="true","shutdown skips WebView2 handshake");
    }
    Need(!File.Exists(marker+".stop"),"query does not stop watcher");
    SessionMessage(end,true);
  }
  static async Task<string> JS(string js){return await view.CoreWebView2.ExecuteScriptAsync(js);}
  static async Task PressKey(string key,int code) {
    foreach(string action in new[]{"rawKeyDown","keyUp"})
      await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",
        "{\"type\":\""+action+"\",\"key\":\""+key+"\",\"code\":\""+key+"\",\"windowsVirtualKeyCode\":"+code+"}");
  }
  static async Task Wait(string js) {
    for(int i=0;i<140;i++){if(view.CoreWebView2!=null && await JS(js)=="true")return; await Task.Delay(110);}
    throw new Exception("timeout "+js);
  }
  static long[] Usage() {
    long bytes=0, cpu=0;
    var ids=new System.Collections.Generic.HashSet<int>();
    ids.Add(System.Diagnostics.Process.GetCurrentProcess().Id);
    foreach(var info in view.CoreWebView2.Environment.GetProcessInfos()) ids.Add((int)info.ProcessId);
    foreach(int id in ids) {
      try {
        using(var p=System.Diagnostics.Process.GetProcessById(id)){
          bytes+=p.PrivateMemorySize64;
          cpu+=p.TotalProcessorTime.Ticks;
        }
      }catch(ArgumentException){}catch(InvalidOperationException){}
    }
    return new long[]{bytes/1048576,cpu/10000};
  }
  static async Task Sample(string label,int ms) {
    var start=Usage();
    await JS("window.paintCalls=0;window.framesSeen=[];window.measuring="+(label=="tray"?"false":"true")+"; if(measuring)requestAnimationFrame(function tick(t){if(measuring){framesSeen.push(t);requestAnimationFrame(tick)}});true");
    await Task.Delay(ms);
    var end=Usage();
    string result=await JS(@"(()=>{window.measuring=false;
      const dt=framesSeen.slice(1).map((v,i)=>v-framesSeen[i]).sort((a,b)=>a-b);
      return {draws:paintCalls,callbacks:framesSeen.length,p95ms:dt.length?Math.round(dt[Math.floor(dt.length*.95)]):null,
        hidden:document.hidden,mode:RhineMotif.form(),errors:window.testErrors};})()");
    Need(await JS(label=="tray"?"paintCalls===0":"paintCalls>0")=="true",label+" WebGL draw check "+result);
    Console.WriteLine("{0} duration={1}ms privateMiB={2}->{3} CPUms={4} {5}",label,ms,start[0],end[0],end[1]-start[1],result);
  }
  static async Task Soak() {
    await Wait("!document.documentElement.dataset.startup && !!RhineMotif.canvas && document.querySelector('#rhine-motif-slot').dataset.rhine3d==='ready'");
    Console.WriteLine("WebView2 "+view.CoreWebView2.Environment.BrowserVersionString);
    Console.WriteLine(await JS(@"(()=>{window.testErrors=[]; for(const k of ['error','unhandledrejection']) addEventListener(k,e=>testErrors.push(String(e.message||e.reason)));
      const gl=RhineMotif.canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const draw=gl.drawArraysInstanced.bind(gl);
      gl.drawArraysInstanced=(...args)=>{window.paintCalls++;return draw(...args)};
      return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),size:[innerWidth,innerHeight]}})()"));
    await JS("document.querySelector('#settingsButton').click();document.querySelector('[data-panel=games]').click();document.querySelector('#addGame').click();document.querySelector('#saveGames').click()");
    await Wait("document.querySelector('#saveGames').hidden && state.games.length===4");
    Need(File.ReadAllText(Path.Combine(records,"state.json")).Contains("新游戏"),"new profile saved by desktop");
    await JS("document.querySelector('#closeSettings').click()");
    await Sample("daily",4500);
    for(int i=0;i<4;i++){
      foreach(string target in new[]{"dna","turbine","mobius"}){
        string value=await JS("RhineMotif.rotate('"+target+"')");
        if(value!="\""+target+"\"") throw new Exception("cannot enter "+target+": "+value);
        await Wait("!document.querySelector('[data-rhine-rotating]') && document.querySelector('main').dataset.form==='"+target+"'");
        if(i==1 && target!="mobius") {
          app.Close();
          await Task.Delay(800);
          await Sample("tray",1500);
          app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
          await Task.Delay(650);
          await Sample("resume "+target,1200);
        }
        if(target=="turbine"){
          await Wait("!!document.querySelector('.time-entry')");
          await JS("document.querySelector('.time-entry').click()");
          await Task.Delay(1550);
          if(i==0)await Sample("locked",3500);
          await JS("document.querySelector('#tel-release').click()");
          await Task.Delay(550);
        } else if(i==0 && target=="dna") await Sample("ledger",3500);
        await Task.Delay(450);
      }
      await Sample("cycle "+(i+1),1400);
    }
    app.Close();
    Need(!app.Visible && !app.IsDisposed,"tray during soak");
    await Task.Delay(1500);
    await Sample("tray",65000);
    app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
    await Wait("!document.hidden && !document.getElementById('exitButton').disabled");
    await Sample("restored",3500);
    Need(await JS("!testErrors.length && !RhineMotif.canvas.getContext('webgl2').isContextLost() && document.querySelectorAll('.orbit-node').length===4")=="true","desktop cycles, restore and WebGL");
    await JS("document.getElementById('exitButton').click()");
  }
  static async Task CheckLanguage() {
    var menu = (ContextMenuStrip)Field("trayMenu");
    string cache = Path.Combine(records,"ui-language.txt");
    string[] languages = { "ja", "en", "zh-CN" };
    string[] labels = { "完全に終了", "Quit", "完全退出" };
    string[] errors = { "ゲームIDがありません", "Missing game ID", "缺少游戏编号" };
    for (int i=0; i<languages.Length; ++i) {
      string lang = languages[i];
      await JS("document.getElementById('settingsButton').click()");
      await Wait("!document.getElementById('uiLanguage').disabled");
      await JS("var selectLang=document.getElementById('uiLanguage');selectLang.value='"+lang+"';selectLang.dispatchEvent(new Event('change'))");
      await Wait("document.documentElement.lang==='"+lang+"' && !!document.querySelector('#orbitNodes .orbit-node')");
      Need(menu.Items[0].Text==labels[i] && File.ReadAllText(cache)==lang,"tray and startup cache "+lang);
      await JS("window.langError='';api('launch',{}).catch(e=>window.langError=e.message)");
      await Wait("window.langError==='"+errors[i]+"'");
      string storageError = new[]{"不明なデータ操作です","Unknown data operation","未知数据操作"}[i];
      string settingsError = new[]{"設定値が無効です","Invalid setting value","设置值无效"}[i];
      await JS("window.hostErrors=[];Promise.all(['storage','terminal'].map(route=>api(route,{}).catch(e=>e.message))).then(errors=>window.hostErrors=errors)");
      await Wait("window.hostErrors[0]==='"+storageError+"' && window.hostErrors[1]==='"+settingsError+"'");
      await JS("window.checkResult=null;executeAssistantCommand({action:'set_completion',gameId:'test',field:'daily',done:true,expectedDay:state.lastDailyKey,expectedDailyRevision:state.games[0].dailyRevision},null,true).then(r=>window.checkResult=r)");
      await Wait("window.checkResult?.ok===true");
      string prefix = new[]{"自動記録","Auto check-in","自动打卡"}[i];
      Need(await JS("document.getElementById('notice').textContent.startsWith('"+prefix+" · ') && window.checkResult.message.includes('已将')")=="true","localized check-in, original receipt "+lang);
      Need(await JS("state.games[0].name==='Test'")=="true","localized host response and unchanged title "+lang);
    }
    await JS("window.chrome.webview.postMessage('rhine:language:bad')");
    await Task.Delay(200);
    Need(menu.Items[0].Text=="完全退出" && File.ReadAllText(cache)=="zh-CN","invalid preference ignored");
    menu.Items[0].PerformClick();
  }
  static async void Test(object sender,EventArgs e){
    try {
      await Wait("!!(document.querySelector('#orbitNodes .orbit-node') && window.RhineMotif)");
      if(mode=="language"){await CheckLanguage();return;}
      if(mode.StartsWith("session")){await CheckSession();return;}
      if(mode.StartsWith("fullscreen")){
        const string active="document.querySelector('.fullscreen-toggle').getAttribute('aria-pressed')";
        await Wait(active+"==='true'");
        Need(app.FormBorderStyle==FormBorderStyle.None && app.Bounds==Screen.FromControl(app).Bounds,"startup covers display");
        await PressKey("Escape",27);
        await Wait(active+"==='false'");
        if(mode=="fullscreen-max"){
          Need(app.WindowState==FormWindowState.Maximized,"startup restores maximized state");
          app.WindowState=FormWindowState.Normal;
        }
        Need(app.FormBorderStyle==FormBorderStyle.Sizable && app.Width==900 && app.Height==600,"Esc restores saved size");
        await Wait("(()=>{const b=document.querySelector('.fullscreen-toggle'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()");
        var normal=app.Bounds;
        await JS("document.querySelector('.fullscreen-toggle').click()");
        await Wait(active+"==='true'");
        app.Close();
        Need(!app.Visible,"fullscreen hides to tray");
        app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
        Need(app.Visible && app.Bounds==Screen.FromControl(app).Bounds,"tray restores fullscreen");
        await PressKey("F11",122);
        await Wait(active+"==='false'");
        Need(app.Bounds==normal,"F11 restores normal bounds");
        app.WindowState=FormWindowState.Maximized;
        await JS("RhineMotif.rotate('turbine')");
        await Wait("document.querySelector('#ui-timed[data-visible] #tel-clockHM')?.textContent.length>0");
        await Wait(@"(()=>{
          const b=document.querySelector('.time-clock .fullscreen-toggle'),r=b.getBoundingClientRect();
          const t=document.querySelector('#tel-clockHM').getBoundingClientRect();
          return Math.abs(t.left-r.right-10)<1 && Math.abs(t.y+t.height/2-r.y-r.height/2)<2 &&
            b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })()");
        Console.WriteLine("PASS timed fullscreen button aligned with hours and clickable");
        await PressKey("F11",122);
        await Wait(active+"==='true'");
        await JS("document.querySelector('.time-clock .fullscreen-toggle').click()");
        await Wait(active+"==='false'");
        Need(app.WindowState==FormWindowState.Maximized,"timed button restores maximized");
        await PressKey("F11",122);
        await Wait(active+"==='true'");
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        return;
      }
      if(mode=="soak"){await Soak();return;}
      if(mode=="timing"){
        for(int i=0;i<120&&!File.Exists((string)Field("control")+".ready");i++) await Task.Delay(100);
        Need(File.Exists((string)Field("control")+".ready"),"temporary watcher ready");
        app.Close();
        Need(!app.Visible,"sampling while in tray");
        var info=new System.Diagnostics.ProcessStartInfo("RhineProbe.exe","sample"){UseShellExecute=false,CreateNoWindow=true};
        using(var probe=System.Diagnostics.Process.Start(info)) {
          while(!probe.HasExited)await Task.Delay(300);
        }
        await Wait("state.games[0].daily===true");
        Need(File.ReadAllText(Path.Combine(records,"state.json")).Contains("\"daily\":true"),"automatic mark while in tray");
        var json=new System.Web.Script.Serialization.JavaScriptSerializer();
        dynamic data=json.DeserializeObject(File.ReadAllText(Path.Combine(records,"playtime.json")));
        int duration=(int)data["activity"]["byGame"]["Rhine Probe"]["lastMs"];
        Need(duration>=4000 && duration<32000,"recorded "+duration+" ms while in tray");
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        return;
      }
      if(mode=="login"){
        Need(!app.Visible && await JS("!document.documentElement.dataset.startup")=="true","login hides and skips animation");
        app.Opacity=0;
        app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
        Need(app.Visible,"login restored");
      }
      if(mode=="managed") {
        await Wait("!document.documentElement.dataset.startup && !!state && !assistantAllowed");
        await JS("document.getElementById('settingsButton').click()");
        await Wait("!document.getElementById('exitOnClose').disabled");
        await JS("var c=document.getElementById('exitOnClose');c.value='exit';c.dispatchEvent(new Event('change'))");
        await Wait("!document.getElementById('exitOnClose').disabled && document.getElementById('exitOnClose').value==='exit'");
        Need(File.ReadAllText(Path.Combine(records,"terminal.json")).Contains("\"exitOnClose\":true"),"X preference persisted");
        await JS("document.getElementById('watcher').click()");
        await Wait("document.getElementById('watcher').checked");
        for(int i=0;i<100&&!File.Exists((string)Field("control")+".ready");i++) await Task.Delay(100);
        Need(File.Exists((string)Field("control")+".ready"),"managed service ready");
        app.GetType().GetMethod("Supervise",flags).Invoke(app,null);
        string secret = (string)Field("watcherSecret");
        string url="http://127.0.0.1:"+Field("watcherPort")+"/api/assistant/command";
        var json = new System.Web.Script.Serialization.JavaScriptSerializer();
        var info = json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(File.ReadAllText(Path.Combine(records,"assistant-endpoint.json")));
        using(var client=new System.Net.WebClient()) {
          client.Proxy=null;
          client.Headers["X-Desktop-Token"]=(string)info["token"];
          var disabled = await client.UploadStringTaskAsync(url,"{\"action\":\"list\",\"requestId\":\"external123\"}");
          Need(disabled.Contains("disabled"),"external AI disabled");
          client.Headers["X-Desktop-Token"]=secret;
          var result = await client.UploadStringTaskAsync(url,"{\"action\":\"list\",\"requestId\":\"managed123\"}");
          Need(result.Contains("\"games\""),"local list independent of AI");
          try {
            await client.UploadStringTaskAsync(url,"{\"action\":\"launch\",\"gameId\":\"demo\",\"requestId\":\"blocked123\"}");
            throw new Exception("local launch was allowed");
          } catch(System.Net.WebException ex) { Need(((System.Net.HttpWebResponse)ex.Response).StatusCode==System.Net.HttpStatusCode.BadRequest,"local launch blocked"); }
          var command=await JS("({action:'set_completion',gameId:state.games[0].id,field:'daily',done:true,expectedDay:state.lastDailyKey,expectedDailyRevision:state.games[0].dailyRevision,requestId:'managed456'})");
          await client.UploadStringTaskAsync(url,command);
          await Wait("state.games[0].daily===true");
          Need(File.ReadAllText(Path.Combine(records,"state.json")).Contains("\"daily\":true"),"guarded daily completion saved");
        }
        await JS("document.getElementById('closeSettings').click()");
        await Wait("!document.getElementById('settingsDialog').open");
        app.GetType().GetField("pendingTarget",flags).SetValue(app,records+"-new");
        app.Close();
        return;
      }
      if(mode=="daily") {
        await Wait("document.documentElement.dataset.startup==='assemble'");
        app.Close();
        Need(!app.Visible && !app.IsDisposed,"close during assembly hides to tray");
        await Task.Delay(500);
        app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
        await Wait("!document.documentElement.dataset.startup && !document.querySelector('main').inert");
        Need(app.Visible && await JS("document.getElementById('rhine-motif-slot').dataset.rhine3d==='ready' && !document.querySelector('.daily-caption').hidden")== "true","WebView2 restored after boot");
      } else {
        await JS("document.getElementById('boot-skip').click()");
        await Wait("!document.documentElement.dataset.startup");
      }
      app.Close();
      Need(!app.Visible && !app.IsDisposed,"window X hides");
      if(mode=="tray") {
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
      } else {
        app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
        await Wait("!document.hidden && !document.getElementById('exitButton').disabled");
        Need(app.Visible,"tray restore accepts input");
        await JS("document.getElementById('exitButton').click()");
        if(mode=="legacy") {
          await Task.Delay(500);
          Need(!app.Visible && !(bool)Field("exitRequested"),"legacy binary reproduces hide on exit");
          app.GetType().GetMethod("RestoreFromTray",flags).Invoke(app,null);
          await Wait("!document.getElementById('exitButton').disabled && document.getElementById('exitButton').textContent==='退出'");
          Console.WriteLine("PASS legacy button recovers");
          ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        }
      }
    }catch(Exception err){
      Console.Error.WriteLine(err);
      Environment.Exit(2);
    }
  }
  [STAThread]static int Main(string[] args) {
    mode=args[0];
    if(mode=="sample"){System.Threading.Thread.Sleep(27000);return 0;}
    records=Path.Combine(Environment.CurrentDirectory,mode+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(records);
    if(mode.StartsWith("fullscreen"))
      File.WriteAllText(Path.Combine(records,"window-state.json"),"{\"x\":20,\"y\":20,\"w\":900,\"h\":600,\"m\":"+(mode=="fullscreen-max"?1:0)+",\"fullscreen\":true}");
    if(mode=="language" || mode.StartsWith("session") || mode.StartsWith("fullscreen")){
      File.WriteAllText(Path.Combine(records,"terminal.json"),"{\"animation\":false,\"watcher\":false}");
      File.WriteAllText(Path.Combine(records,"state.json"),"{\"games\":[{\"id\":\"test\",\"name\":\"Test\"}]}");
    }
    if(mode=="soak") {
      File.WriteAllText(Path.Combine(records,"state.json"),"{\"games\":[{\"id\":\"a\",\"name\":\"Sample A\"},{\"id\":\"b\",\"name\":\"Sample B\"},{\"id\":\"c\",\"name\":\"Sample C\"}]}");
      File.WriteAllText(Path.Combine(records,"playtime.json"),"{\"ok\":true,\"tracked\":[{\"game\":\"Sample A\",\"hours\":1.5}],\"steam\":{\"solo\":[{\"name\":\"Sample B\",\"hours\":5}]}}");
      File.WriteAllText(Path.Combine(records,"terminal.json"),"{\"animation\":true,\"watcher\":false}");
    }
    if(mode=="timing"){
      File.WriteAllText(Path.Combine(records,"terminal.json"),"{\"animation\":false,\"watcher\":true}");
      File.WriteAllText(Path.Combine(records,"state.json"),"{\"games\":[{\"id\":\"probe\",\"name\":\"Rhine Probe\",\"processName\":\"RhineProbe.exe\",\"dailySeconds\":4}]}");
    }
    if(mode=="login") File.WriteAllText(Path.Combine(records,"terminal.json"),"{\"trayLogin\":true}");
    File.WriteAllText(Path.Combine(records,"prefs.json"),"{\"rhine.audio\":\"0\"}");
    if(mode=="managed"){
      File.WriteAllText(Path.Combine(records,"terminal.json"),"{\"animation\":false}");
      File.WriteAllText(Path.Combine(records,"state.json"),"{\"games\":[{\"id\":\"demo\",\"name\":\"Demo\",\"processName\":\"RhineTestGame.exe\"}]}");
    }
    if(mode=="language") File.WriteAllText(Path.Combine(records,"ui-language.txt"),"en");
    Application.EnableVisualStyles();
    var t=Assembly.LoadFrom(mode=="legacy"?"Legacy.exe":"RhineTerminal.exe").GetType("RhineTerminal");
    app=(Form)Activator.CreateInstance(t,flags,null,new object[]{records,Path.Combine(records,"unused")},null);
    if(mode=="managed" || mode=="timing") app.GetType().GetMethod("StartAssistantListener",flags).Invoke(app,null);
    app.Opacity=0; app.ShowInTaskbar=false;
    if(!mode.StartsWith("fullscreen")){app.WindowState=FormWindowState.Normal;app.Width=1280;app.Height=760;}
    view=(WebView2)Field("view");
    if(mode=="language") app.Load+=(s,e)=>Need(((ContextMenuStrip)Field("trayMenu")).Items[0].Text=="Quit","native language before navigation");
    app.Shown+=Test;
    bool shutdown=mode=="sessionexit" || mode=="sessionrace";
    app.FormClosed+=(s,e)=>{passed=(bool)Field("exitRequested") &&
      (shutdown ? e.CloseReason==CloseReason.WindowsShutDown : (bool)Field("closeConfirmed"));};
    Task.Delay(mode=="soak"?220000:60000).ContinueWith(task=>Environment.Exit(3));
    Application.Run(app);
    if(shutdown){
      Need(passed,"session ended without manual confirmation");
      Need(File.Exists(Path.Combine(records,"worker-test.stop")),"watcher notified without waiting");
      Need(!File.Exists(Path.Combine(records,"data-location.txt")) && !Directory.Exists(records+"-unused"),"no migration at shutdown");
      return 0;
    }
    Need(passed,"saved and fully exited "+mode);
    if(mode.StartsWith("fullscreen")){
      string saved=File.ReadAllText(Path.Combine(records,"window-state.json"));
      Need(saved.Contains("\"fullscreen\":true") && saved.Contains("\"m\":1") && saved.Contains("\"w\":900"),"saved fullscreen with maximized restore bounds "+saved);
    }
    if(mode=="managed") {
      string dest=records+"-new";
      Need(File.ReadAllText(Path.Combine(records,"data-location.txt"))==dest,"directory pointer committed");
      foreach(var name in new[]{"state.json","terminal.json","playtime.json",@"data\runtime.json"})
        Need(File.ReadAllText(Path.Combine(records,name))==File.ReadAllText(Path.Combine(dest,name)),"verified copy "+name);
      Need(!File.Exists(Path.Combine(dest,"assistant-endpoint.json")) && !Directory.Exists(Path.Combine(dest,"WebView2")),"secrets and cache excluded");
      var snapshot=t.GetMethod("Snapshot",BindingFlags.Static|BindingFlags.NonPublic);
      var check=t.GetMethod("CheckBackup",BindingFlags.Static|BindingFlags.NonPublic);
      string backup=records+"-backup";
      snapshot.Invoke(null,new object[]{dest,backup,true});
      check.Invoke(null,new object[]{backup});
      try { snapshot.Invoke(null,new object[]{dest,backup,true});throw new Exception("overwrite"); }
      catch(TargetInvocationException err) {Need(err.InnerException is IOException,"occupied folder rejected");}
      File.AppendAllText(Path.Combine(backup,"state.json")," ");
      try {check.Invoke(null,new object[]{backup});throw new Exception("tampering");}
      catch(TargetInvocationException err){Need(err.InnerException is IOException,"altered backup rejected");}
      using(var reopened=(Form)Activator.CreateInstance(t,flags,null,new object[]{records,Path.Combine(records,"unused")},null)){
        Need((string)t.GetField("dataDir",BindingFlags.NonPublic|BindingFlags.Static).GetValue(null)==dest,"reopened migrated directory");
      }
    }
    return 0;
  }
}
