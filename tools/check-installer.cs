using System;
using System.IO;
using System.Reflection;
using System.Threading;
class CheckInstaller
{
    static void Need(bool ok, string name) {
        if (!ok) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }
    static void Reject(Action act) {
        try { act(); } catch { return; }
        throw new Exception("Accepted invalid input");
    }
    static void Main(string[] args) {
        string temp = args[0], tag = "v2.4.0";
        foreach (var scenario in new[]{"success","startup","signature","corrupt","locked","interrupted","source"}) {
            var root = Directory.CreateDirectory(Path.Combine(temp,scenario)).FullName;
            var id = Guid.NewGuid().ToString("N");
            var job = Directory.CreateDirectory(Portable.Job(root,id)).FullName;
            var old = Path.Combine(temp,"old");
            foreach (var name in Portable.Inventory(old)) {
                var dest = Portable.Safe(root,name);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                File.Copy(Portable.Safe(old,name),dest);
            }
            string personal = Path.Combine(root,"watcher-paths.json");
            File.WriteAllText(personal,"unchanged");
            if (scenario == "source") {
                Directory.CreateDirectory(Path.Combine(root,".git"));
                Need(!Portable.Eligible(root),"source checkout excluded");
                continue;
            }
            var zip = Path.Combine(job,Portable.Name(tag));
            foreach (var suffix in new[]{"",".sig",".sha256"})
                File.Copy(Path.Combine(temp,Portable.Name(tag)+suffix),zip+suffix);
            if (scenario=="startup") File.WriteAllText(Path.Combine(root,"fail"),"");
            if (scenario=="signature") File.WriteAllBytes(zip+".sig",new byte[384]);
            if (scenario=="corrupt") File.AppendAllText(zip,"broken");
            var page = Path.Combine(root,"web","index.html");
            if (scenario=="interrupted") {
                Installer.Prepare(root,job,tag);
                Installer.Apply(root,job,id);
                Need(File.ReadAllText(page)=="new","files deployed before recovery");
                Installer.Run(job,id,-1,"recover");
            } else if (scenario=="success") {
                Installer.Run(job,id,-1,tag);
                Need(File.Exists(Path.Combine(job,"ready")), "new process confirmed startup");
            } else {
                using (var held = scenario=="locked" ? File.OpenRead(page) : null)
                    Reject(() => Installer.Run(job,id,-1,tag));
            }
            Need(File.ReadAllText(personal)=="unchanged" &&
                File.ReadAllText(page)==(scenario=="success"?"new":"old") &&
                AssemblyName.GetAssemblyName(Path.Combine(root,Portable.Host)).Version.Minor == (scenario=="success"?4:3) &&
                !File.Exists(Path.Combine(root,Portable.Pending)), scenario + " + preserved user file");
        }
        Reject(() => Portable.Allow("../outside"));
        Reject(() => Portable.Allow("web/data/state.json"));
        Reject(() => Portable.Allow("web/../RhineTerminal.exe"));
        Console.WriteLine("PASS traversal and private paths");
    }
}
