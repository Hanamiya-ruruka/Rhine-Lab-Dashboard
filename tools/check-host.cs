using System;
using System.Windows.Forms;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Collections.Generic;
using Microsoft.Web.WebView2.WinForms;
class HostCheck {
  static string mode;
  static string records;
  static Form app;
  static WebView2 view;
  static bool passed;
  static FileStream trialCacheLock;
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
  static string TestShortcut() {
    string path=Path.Combine(records,"local-test.lnk");
    object shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true)),link=null;
    try {
      link=shell.GetType().InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{path});
      link.GetType().InvokeMember("TargetPath",BindingFlags.SetProperty,null,link,new object[]{Application.ExecutablePath});
      link.GetType().InvokeMember("Arguments",BindingFlags.SetProperty,null,link,new object[]{"test"});
      link.GetType().InvokeMember("Save",BindingFlags.InvokeMethod,null,link,null);
      return path;
    } finally {
      if(link!=null) System.Runtime.InteropServices.Marshal.FinalReleaseComObject(link);
      System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell);
    }
  }
  static async Task CheckShortcutErrors(Type type,byte[] valid) {
    var checkPath=type.GetMethod("ValidShortcutPath",BindingFlags.NonPublic|BindingFlags.Static);
    string root=Path.GetPathRoot(records);
    foreach(string bad in new[]{root+"bad<name>.exe",root+"bad|name.exe",root+"bad?.exe",
        @"\invalid\game.exe","relative.exe"})
      Need(!(bool)checkPath.Invoke(null,new object[]{bad}),"invalid shortcut target rejected "+bad);
    string path=Path.Combine(records,"bad-link-info.lnk");
    var broken=new byte[80];
    Array.Copy(valid,broken,76);
    Array.Clear(broken,20,4);
    broken[20]=2; // HasLinkInfo with an incomplete LinkInfo.
    File.WriteAllBytes(path,broken);
    var json=new System.Web.Script.Serialization.JavaScriptSerializer();
    await JS("window.shortcutSaved=false;api('save',{...state,games:state.games.map(g=>({...g,launchPath:"+
      json.Serialize(path)+"}))},saveRevision+1).then(()=>{saveRevision++;window.shortcutSaved=true})");
    await Wait("window.shortcutSaved");
    var lang=type.GetField("uiLanguage",BindingFlags.NonPublic|BindingFlags.Static);
    object original=lang.GetValue(null);
    try {
      foreach(var sentence in new[]{
        new[]{"zh-CN","快捷方式无效，请在设置中重新选择"},
        new[]{"en","The shortcut is invalid. Select it again in Settings."},
        new[]{"ja","ショートカットが無効です。設定で選び直してください。"}
      }){
        lang.SetValue(null,sentence[0]);
        await JS("window.shortcutError=null;api('launch',{id:'test'}).then(()=>window.shortcutError=[],e=>window.shortcutError=[e.status,e.message])");
        await Wait("window.shortcutError!==null");
        Need(await JS("shortcutError[0]===400 && shortcutError[1]==="+json.Serialize(sentence[1]))=="true",
          "malformed shortcut returns localized launch error "+sentence[0]);
      }
    } finally { lang.SetValue(null,original); }
  }
  static void CheckMigration(Type type) {
    string source=Path.Combine(records,"old"),target=Path.Combine(records,"partial");
    Directory.CreateDirectory(Path.Combine(source,"data"));
    Directory.CreateDirectory(Path.Combine(target,"data"));
    string cache=@"data\steam-names.json",runtime=@"data\runtime.json";
    File.WriteAllText(Path.Combine(source,cache),"old");
    File.WriteAllText(Path.Combine(target,cache),"new");
    File.WriteAllText(Path.Combine(source,runtime),"{}");
    var migrate=type.GetMethod("MigrateWatcherFiles",BindingFlags.Static|BindingFlags.NonPublic);
    for(int count=0;count<2;count++) migrate.Invoke(null,new object[]{source,target});
    Need(File.ReadAllText(Path.Combine(target,cache))=="new" &&
         File.ReadAllText(Path.Combine(source,cache))=="old" &&
         File.ReadAllText(Path.Combine(target,runtime))=="{}" &&
         Directory.GetFiles(target,"*.tmp",SearchOption.AllDirectories).Length==0,
         "repeated migration preserves newer local data and completes missing files");
    var read=type.GetMethod("ReadRestoredOptions",BindingFlags.Static|BindingFlags.NonPublic);
    File.WriteAllText(Path.Combine(source,"terminal.json"),"null");
    try { read.Invoke(null,new object[]{source}); throw new Exception("null settings accepted"); }
    catch(TargetInvocationException ex) {
      Need(ex.InnerException is InvalidDataException,"null settings rejected before restore");
    }
    File.WriteAllText(Path.Combine(source,"terminal.json"),"{\"watcher\":true}");
    var restored=read.Invoke(null,new object[]{source});
    Need(!(bool)restored.GetType().GetField("watcher").GetValue(restored),"restore leaves watcher disabled");
  }
  static async Task CheckPlaytimeReads() {
    string path=Path.Combine(records,"playtime.json");
    string payload=new string('a',256*1024);
    File.WriteAllText(path,"{\"text\":\""+payload+"\"}");
    await JS(@"window.readsDone=false;window.badReads=0;
      (async()=>{for(let i=0;i<32;i++){
        try {
          const r=await fetch('data/playtime.json?probe='+i,{cache:'no-store'});
          if(!r.ok || (await r.json()).text.length!==262144) {badReads++;window.readError=r.status;}
        } catch(e) {badReads++;window.readError=String(e);}
      } readsDone=true;})();");
    var writer=Task.Run(()=>{
      for(int i=0;i<100;i++){
        File.WriteAllText(path+".new","{\"revision\":"+i+",\"text\":\""+payload+"\"}");
        File.Replace(path+".new",path,null);
        System.Threading.Thread.Sleep(4);
      }
    });
    await Wait("window.readsDone===true");
    await writer;
    Need(await JS("badReads===0")=="true","playtime reads and atomic replacements coexist "+await JS("[badReads,window.readError]"));
  }
  static async Task CheckStateLocks() {
    await Wait("!!state && !document.documentElement.dataset.startup");
    await JS("window.stateLockReady=false;saveQueue.then(()=>window.stateLockReady=true)");
    await Wait("window.stateLockReady===true");
    string file=Path.Combine(records,"state.json");
    string original=File.ReadAllText(file);
    var savedRevision=app.GetType().GetField("savedRevision",BindingFlags.Static|BindingFlags.NonPublic);
    long revision=(long)savedRevision.GetValue(null);
    const string saveProbe=@"window.stateLockStatus=null;
      api('save',{...state,fileLockProbe:true},saveRevision+1)
      .then(()=>{saveRevision++;window.stateLockStatus=200},error=>window.stateLockStatus=error.status);";
    using(var held=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.Read)){
      await JS(saveProbe);
      await Wait("window.stateLockStatus!==null");
      Need(await JS("window.stateLockStatus")=="500" &&
        (long)savedRevision.GetValue(null)==revision && File.ReadAllText(file)==original &&
        Directory.GetFiles(records,"state.json.*.tmp").Length==0,"locked state returns a save error without advancing revision");
    }
    await JS(saveProbe);
    await Wait("window.stateLockStatus===200");
    Need((long)savedRevision.GetValue(null)==revision+1 && File.ReadAllText(file).Contains("\"fileLockProbe\":true"),
      "same state revision can be retried after lock releases");
    using(var held=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.None)){
      var release=ReleaseFile(held);
      await JS("window.stateRead=null;api('state').then(v=>window.stateRead=v).catch(()=>window.stateRead=false)");
      await Wait("window.stateRead!==null");
      await release;
      Need(await JS("stateRead.state?.fileLockProbe===true")=="true","short state read lock recovers");
    }
    using(var held=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.Read)){
      var release=ReleaseFile(held);
      await JS(saveProbe);
      await Wait("window.stateLockStatus!==null");
      await release;
      Need(await JS("stateLockStatus===200")=="true" &&
        (long)savedRevision.GetValue(null)==revision+2,"short state write lock recovers");
    }
  }
  static Task ReleaseFile(FileStream file) {
    return Task.Run(async()=>{await Task.Delay(100);file.Dispose();});
  }
  sealed class HoldContinuation : System.Threading.SynchronizationContext {
    public readonly TaskCompletionSource<Action> Ready = new TaskCompletionSource<Action>(TaskCreationOptions.RunContinuationsAsynchronously);
    public override void Post(System.Threading.SendOrPostCallback callback,object state) {
      Ready.SetResult(()=>callback(state));
    }
  }
  static async Task CheckMonitor(Type type,string control) {
    string snapshot=control+".monitor",edit=control+".edit";
    string pendingBody="{\"nonce\":\"file-lock-probe\"}";
    File.WriteAllText(snapshot,"{\"result\":null}");
    File.WriteAllText(edit,"former request");
    using(var deleted=File.Open(edit,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete)){
      File.Delete(edit);
      var release=ReleaseFile(deleted);
      await JS("window.editStatus=null;api('monitor',"+pendingBody+").then(()=>window.editStatus=200,e=>window.editStatus=e.status)");
      await Wait("window.editStatus!==null");
      await release;
      Need(await JS("editStatus===200")=="true" && File.ReadAllText(edit)==pendingBody &&
        Directory.GetFiles(records,"*.edit.*.tmp").Length==0,"monitor edit publishes after delete-pending lock clears");
    }
    await JS("window.editStatus=null;api('monitor',{nonce:'second'}).then(()=>window.editStatus=200,e=>window.editStatus=e.status)");
    await Wait("window.editStatus!==null");
    Need(await JS("editStatus===409")=="true" && File.ReadAllText(edit)==pendingBody,"a pending edit cannot be replaced");

    // Pause only the UI continuation, after the background read has captured its snapshot.
    var context=new HoldContinuation();
    var ui=System.Threading.SynchronizationContext.Current;
    Task reply;
    using(var held=File.Open(snapshot,FileMode.Open,FileAccess.Read,FileShare.None)){
      System.Threading.SynchronizationContext.SetSynchronizationContext(context);
      try { reply=(Task)type.GetMethod("MonitorRequest",flags).Invoke(app,new object[]{"GET",null}); }
      finally { System.Threading.SynchronizationContext.SetSynchronizationContext(ui); }
    }
    var finish=await context.Ready.Task;
    File.WriteAllText(snapshot,"{\"result\":"+pendingBody+"}");
    File.Delete(edit);
    finish();
    await reply;
    object result=reply.GetType().GetProperty("Result").GetValue(reply,null);
    string body=(string)result.GetType().GetField("Body").GetValue(result);
    Need(body.Contains("\"pending\":true") && body.Contains("\"result\":null"),
      "monitor still marks an older snapshot pending when the watcher publishes before the UI resumes");
    await JS("window.monitorReply=null;api('monitor').then(v=>window.monitorReply=v,e=>window.monitorReply=false)");
    await Wait("window.monitorReply!==null");
    Need(await JS("monitorReply.running && !monitorReply.pending && monitorReply.data.result.nonce==='file-lock-probe'")=="true",
      "the next monitor read confirms the published edit");

    var worker=Field("watcherProcess");
    using(var held=File.Open(snapshot,FileMode.Open,FileAccess.Read,FileShare.None)){
      var stopped=(Task)type.GetMethod("MonitorRequest",flags).Invoke(app,new object[]{"GET",null});
      SetField("watcherProcess",null);
      try { await stopped; }
      finally { SetField("watcherProcess",worker); }
      result=stopped.GetType().GetProperty("Result").GetValue(stopped,null);
      body=(string)result.GetType().GetField("Body").GetValue(result);
      Need(body=="{\"running\":false,\"pending\":false,\"data\":null}","monitor handles watcher exit while its snapshot is locked");
    }
  }
  static async Task CheckDisconnect(Type type) {
    type.GetMethod("StartAssistantListener",flags).Invoke(app,null);
    int port=(int)Field("watcherPort");
    Need(port!=0,"isolated assistant listener");
    using(var client=new System.Net.Sockets.TcpClient()) {
      client.Connect(System.Net.IPAddress.Loopback,port);
      byte[] request=System.Text.Encoding.ASCII.GetBytes("GET /api/assistant/settings HTTP/1.1\r\nHost: 127.0.0.1:"+port+"\r\nConnection: close\r\n\r\n");
      client.GetStream().Write(request,0,request.Length);
    }
    await Task.Delay(150);
    var check=(System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:"+port+"/api/assistant/settings");
    check.Proxy=null;
    try { using(await check.GetResponseAsync()) throw new Exception("missing token accepted"); }
    catch(System.Net.WebException error) {
      using(var response=error.Response as System.Net.HttpWebResponse)
        Need(response!=null && response.StatusCode==System.Net.HttpStatusCode.Forbidden,"listener still accepts requests after disconnect");
    }
    var poll=type.GetMethod("PollAssistantAsync",flags);
    Task polls=Task.WhenAll((Task)poll.Invoke(app,null),(Task)poll.Invoke(app,null));
    Need(!polls.IsCompleted,"concurrent polls pending");
    using (File.Open((string)Field("assistantEndpointFile"),FileMode.Open,FileAccess.Read,FileShare.Read)) {
      type.GetMethod("StopAssistantListener",flags).Invoke(app,null);
    }
    Need(await Task.WhenAny(polls,Task.Delay(2000))==polls,"shutdown drains concurrent polls with endpoint locked");
    await polls;
    await (Task)poll.Invoke(app,null);
    type.GetMethod("StopAssistantListener",flags).Invoke(app,null);
    Need((int)Field("assistantWaiters")==0,"late poll and repeated shutdown safe");
  }
  static async void Test(object sender,EventArgs e){
    try {
      await Wait("!!(document.querySelector('#orbitNodes .orbit-node') && window.RhineMotif)");
      if(mode=="medium" || mode=="fileio"){
        var type=app.GetType();
        var test=type.GetMethod("LocalLaunchPath",BindingFlags.NonPublic|BindingFlags.Static);
        foreach(var path in new[]{@"\\invalid\game.exe",@"C:game.exe",@"\game.exe","relative.exe"})
          Need(!(bool)test.Invoke(null,new object[]{path}), "nonlocal or incomplete path rejected");
        var launch=type.GetMethod("LocalLaunch",BindingFlags.NonPublic|BindingFlags.Static);
        string shortcut=TestShortcut();
        var info=(System.Diagnostics.ProcessStartInfo)launch.Invoke(null,new object[]{shortcut});
        Need(string.Equals(info.FileName,Application.ExecutablePath,StringComparison.OrdinalIgnoreCase) && info.Arguments=="test", "local shortcut preserves arguments without launching");
        Need(info.Verb!="runas","ordinary shortcut does not elevate");
        var bytes=File.ReadAllBytes(shortcut);
        bytes[0x15]|=0x20; // Shell Link LinkFlags.RunAsUser, bit 13.
        File.WriteAllBytes(shortcut,bytes);
        info=(System.Diagnostics.ProcessStartInfo)launch.Invoke(null,new object[]{shortcut});
        Need(info.Verb=="runas" && info.Arguments=="test","shortcut flag preserved without executing target");
        try { launch.Invoke(null,new object[]{shortcut+".missing.lnk"}); throw new Exception("missing link accepted"); }
        catch(TargetInvocationException ex) { Need(ex.InnerException is FileNotFoundException,"missing shortcut distinguished from invalid path"); }
        foreach(int length in new[]{0,4,20,24,76}){
          string broken=Path.Combine(records,"broken-"+length+".lnk");
          byte[] truncated=new byte[length];
          Array.Copy(bytes,truncated,length);
          File.WriteAllBytes(broken,truncated);
          try { launch.Invoke(null,new object[]{broken}); throw new Exception("truncated shortcut accepted"); }
          catch(TargetInvocationException ex) {
            Need(ex.InnerException is InvalidDataException &&
              ex.InnerException.Message=="快捷方式无效，请在设置中重新选择","invalid shortcut gets localized error at "+length+" bytes");
          }
        }
        CheckMigration(type);
        await CheckPlaytimeReads();
        if(mode=="fileio") {
          await CheckStateLocks();
          await CheckShortcutErrors(type,bytes);
        }
        else await CheckDisconnect(type);
        var options=Field("options");
        var watch=options.GetType().GetField("watcher");
        watch.SetValue(options,true);
        var busy=type.GetMethod("TimingBusy",flags);
        SetField("failures",4);
        Need(!(bool)busy.Invoke(app,null),"failed supervisor no longer blocks update");
        using(var held=File.Open(Path.Combine(records,"watcher-host.lock"),FileMode.Create,FileAccess.ReadWrite,FileShare.None))
          Need((bool)busy.Invoke(app,null),"managed lock still blocks update after restart failures");
        SetField("failures",0);
        Need((bool)busy.Invoke(app,null),"pending watcher restart blocks update");
        string ctl=Path.Combine(records,"test-worker");
        SetField("control",ctl);
        using(var self=System.Diagnostics.Process.GetCurrentProcess()){
          SetField("watcherProcess",self);
          File.WriteAllText(ctl+".activity","busy");
          Need((bool)busy.Invoke(app,null),"busy heartbeat blocks update");
          File.WriteAllText(ctl+".activity","idle");
          using(var held=File.Open(ctl+".activity",FileMode.Open,FileAccess.Read,FileShare.None)){
            var release=ReleaseFile(held);
            Need(!(bool)busy.Invoke(app,null),"short activity lock recovers");
            await release;
          }
          File.SetLastWriteTimeUtc(ctl+".activity",DateTime.UtcNow.AddSeconds(-24.95));
          using(var held=File.Open(ctl+".activity",FileMode.Open,FileAccess.Read,FileShare.None)){
            var release=ReleaseFile(held);
            Need((bool)busy.Invoke(app,null),"activity that expires while waiting for its lock fails closed");
            await release;
          }
          File.SetLastWriteTimeUtc(ctl+".activity",DateTime.UtcNow);
          using(var held=File.Open(ctl+".activity",FileMode.Open,FileAccess.Read,FileShare.None))
            Need((bool)busy.Invoke(app,null),"persistent activity lock fails closed");
          File.SetLastWriteTimeUtc(ctl+".activity",DateTime.UtcNow.AddSeconds(2));
          Need(!(bool)busy.Invoke(app,null),"small clock rollback tolerated");
          File.SetLastWriteTimeUtc(ctl+".activity",DateTime.UtcNow.AddMinutes(-2));
          Need((bool)busy.Invoke(app,null),"stale heartbeat fails closed");
          if(mode=="fileio") await CheckMonitor(type,ctl);
          SetField("watcherProcess",null);
        }
        watch.SetValue(options,false);
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        return;
      }
      if(mode=="watcherexit"){
        string control=Path.Combine(records,"worker-test");
        SetField("control",control);
        var info=new System.Diagnostics.ProcessStartInfo(Application.ExecutablePath,"slowworker");
        info.UseShellExecute=false;
        info.CreateNoWindow=true;
        info.WorkingDirectory=records;
        var worker=System.Diagnostics.Process.Start(info);
        SetField("watcherProcess",worker);
        File.WriteAllText(control+".saved","ok");
        var stopping=(Task)app.GetType().GetMethod("StopWatcher",flags).Invoke(app,null);
        Need(!stopping.IsCompleted,"saved marker alone does not release watcher");
        await stopping;
        Need(Field("watcherProcess")==null && File.Exists(Path.Combine(records,"worker-exited")),"released after process exit");
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        return;
      }
      if(mode=="trialclose" || mode=="trialcommit"){
        var job=Path.Combine(records,"trial");
        for(int n=0;n<50 && !File.Exists(Path.Combine(job,"ready"));n++) await Task.Delay(100);
        Need(File.Exists(Path.Combine(job,"ready")),"trial reaches ready without enabling edits");
        Need(!view.Enabled && !File.Exists(Path.Combine(records,"state.json")) &&
          Field("watcherProcess")==null && Field("assistantListener")==null,"trial holds writes, watcher and assistant");
        if(mode=="trialclose") {
          File.WriteAllText(Path.Combine(job,"abort"),"");
          app.Close();
          return;
        }
        File.Delete(Path.Combine(records,".rhine-pending"));
        for(int n=0;n<50 && !File.Exists(Path.Combine(records,"state.json"));n++) await Task.Delay(100);
        Need(view.Enabled && File.Exists(Path.Combine(records,"state.json")),"commit releases boot save and interaction");
        await Task.Delay(350);
        Need(Field("updates")==null,"locked cache does not create default update preferences");
        trialCacheLock.Dispose();
        await Wait("!document.getElementById('updateSection').hidden");
        Need(await JS("!document.getElementById('updateAuto').checked")=="true" &&
          File.ReadAllText(Path.Combine(records,"updates.json"))=="{\"enabled\":false}",
          "status retry recovers original opt-out without overwriting cache");
        await Wait("!!state && !document.documentElement.dataset.startup");
        await JS("window.probe=[];Promise.all([fetch('api/state'),fetch('api/ledger'),api('state')]).then(([s,l,a])=>window.probe=[s.ok,l.ok,!!a])");
        await Wait("probe.length===3");
        Need(await JS("!probe[0] && !probe[1] && probe[2]")== "true","token required for state and ledger");
        ((ContextMenuStrip)Field("trayMenu")).Items[0].PerformClick();
        return;
      }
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
  static object CompletedValue(Task task) {
    if(!task.Wait(3000)) throw new Exception("assistant response timed out");
    return task.GetType().GetProperty("Result").GetValue(task,null);
  }
  static string AssistantBody(Task task) {
    var response=CompletedValue(task);
    return (string)response.GetType().GetField("Body").GetValue(response);
  }
  static void CheckReceipts(Type type) {
    SetField("assistantEnabled",true);
    var submit=type.GetMethod("SubmitAssistantCommandAsync",flags);
    var poll=type.GetMethod("PollAssistantAsync",flags);
    var complete=type.GetMethod("CompleteAssistantJob",flags);
    Func<string,Task> send=id=>(Task)submit.Invoke(app,new object[]{
      new Dictionary<string,object>{{"action","add_pulls"},{"requestId",id},{"gameId","demo"},{"pool","character"},{"count",1}},false});
    File.WriteAllText(Path.Combine(records,"state.json"),"{\"games\":[],\"retiredAssistantIds\":[\"retired_1\"]}");
    Need(AssistantBody(send("retired_1")).Contains("receipt_expired"),"evicted receipt blocks replay after restart");
    var tasks=new Task[6];
    var leases=new string[6];
    string signature=null;
    for(int i=0;i<6;i++) {
      tasks[i]=send("request_"+i);
      var job=CompletedValue((Task)poll.Invoke(app,null));
      leases[i]=(string)job.GetType().GetField("Lease").GetValue(job);
      if(i==1) signature=(string)job.GetType().GetField("Signature").GetValue(job);
    }
    Need(AssistantBody(send("request_6")).Contains("\"busy\""),"six active jobs enforce limit");
    Need(Task.WaitAll(tasks,30000) && AssistantBody(tasks[0]).Contains("outcome_unknown"),"missing receipts time out");
    Need(AssistantBody(send("request_0")).Contains("outcome_unknown"),"retry does not dispatch twice");
    var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
    File.WriteAllText(Path.Combine(records,"state.json"),serializer.Serialize(new {
      games=new object[0],assistantReceipts=new { request_1=new { signature,result=new {ok=true,saved=true} } }
    }));
    Need(AssistantBody(send("request_1")).Contains("\"saved\":true"),"recover committed write after dropped acknowledgement");
    var next=send("request_6");
    var dispatched=CompletedValue((Task)poll.Invoke(app,null));
    Need((string)dispatched.GetType().GetField("Id").GetValue(dispatched)=="request_6","lost receipts free active slots");
    foreach(int i in new[]{0,6}) {
      var lease=i==0 ? leases[0] : (string)dispatched.GetType().GetField("Lease").GetValue(dispatched);
      complete.Invoke(app,new object[]{new Dictionary<string,object>{{"requestId","request_"+i},{"lease",lease},
        {"result",new Dictionary<string,object>{{"ok",true}}}}});
    }
    Need(AssistantBody(next).Contains("\"ok\":true") && AssistantBody(send("request_0")).Contains("\"ok\":true"),"late and current receipts accepted");
  }
  [STAThread]static int Main(string[] args) {
    mode=args[0];
    if(mode=="slowworker"){System.Threading.Thread.Sleep(900);File.WriteAllText("worker-exited","ok");return 0;}
    if(mode=="sample"){System.Threading.Thread.Sleep(27000);return 0;}
    records=Path.Combine(Environment.CurrentDirectory,mode+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(records);
    if(mode.StartsWith("fullscreen"))
      File.WriteAllText(Path.Combine(records,"window-state.json"),"{\"x\":20,\"y\":20,\"w\":900,\"h\":600,\"m\":"+(mode=="fullscreen-max"?1:0)+",\"fullscreen\":true}");
    if(mode=="language" || mode=="fileio" || mode.StartsWith("session") || mode.StartsWith("fullscreen")){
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
    bool trialMode=mode=="trialclose" || mode=="trialcommit";
    if(trialMode){
      if(mode=="trialcommit"){
        var cacheFile=Path.Combine(records,"updates.json");
        File.WriteAllText(cacheFile,"{\"enabled\":false}");
        trialCacheLock=File.Open(cacheFile,FileMode.Open,FileAccess.Read,FileShare.None);
      }
      var job=Directory.CreateDirectory(Path.Combine(records,"trial"));
      File.WriteAllText(Path.Combine(records,".rhine-pending"),"fixture");
      t.GetField("trial",BindingFlags.Static|BindingFlags.NonPublic).SetValue(null,job.FullName);
    }
    app=(Form)Activator.CreateInstance(t,flags,null,new object[]{records,Path.Combine(records,"unused")},null);
    if(trialMode) t.GetField("root",BindingFlags.Static|BindingFlags.NonPublic).SetValue(null,records);
    if(mode=="receipts"){
      try { CheckReceipts(t); return 0; }
      finally { t.GetMethod("StopAssistantListener",flags).Invoke(app,null); app.Dispose(); }
    }
    if(mode=="managed" || mode=="timing") app.GetType().GetMethod("StartAssistantListener",flags).Invoke(app,null);
    app.Opacity=0; app.ShowInTaskbar=false;
    if(!mode.StartsWith("fullscreen")){app.WindowState=FormWindowState.Normal;app.Width=1280;app.Height=760;}
    view=(WebView2)Field("view");
    if(mode=="language") app.Load+=(s,e)=>Need(((ContextMenuStrip)Field("trayMenu")).Items[0].Text=="Quit","native language before navigation");
    app.Shown+=Test;
    bool shutdown=mode=="sessionexit" || mode=="sessionrace";
    app.FormClosed+=(s,e)=>{passed=(bool)Field("exitRequested") &&
      (shutdown ? e.CloseReason==CloseReason.WindowsShutDown : mode=="trialclose" || (bool)Field("closeConfirmed"));};
    Task.Delay(mode=="soak"?220000:60000).ContinueWith(task=>Environment.Exit(3));
    Application.Run(app);
    if(shutdown){
      Need(passed,"session ended without manual confirmation");
      Need(File.Exists(Path.Combine(records,"worker-test.stop")),"watcher notified without waiting");
      Need(!File.Exists(Path.Combine(records,"data-location.txt")) && !Directory.Exists(records+"-unused"),"no migration at shutdown");
      return 0;
    }
    if(mode=="trialclose"){
      Need(passed && !File.Exists(Path.Combine(records,"state.json")),"aborted trial exits without saving");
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
