using System;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Collections.Generic;

internal static class Portable
{
    internal const string List = "portable.files";
    internal const string Pending = ".rhine-pending";
    internal const string DownloadJob = "download";
    internal const string Helper = "RhineUpdater.exe";
    internal const string Host = "RhineTerminal.exe";
    internal static string Job(string root, string id)
    {
        if (!Regex.IsMatch(id, @"\A[a-f0-9]{32}\z")) throw new InvalidDataException();
        return Safe(root, ".rhine-" + id);
    }
    internal static string Safe(string root, string relative)
    {
        string path = root;
        foreach (var part in relative.Split('/')) {
            if (part == "." || part == ".." || !Regex.IsMatch(part, @"\A[a-zA-Z0-9_.-]+\z"))
                throw new InvalidDataException("Unsafe update path");
            path = Path.Combine(path, part);
            try {
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("Linked path: " + part);
            } catch (FileNotFoundException) {} catch (DirectoryNotFoundException) {}
        }
        return path;
    }
    internal static bool Eligible(string root)
    {
        return File.Exists(Path.Combine(root, List)) && File.Exists(Path.Combine(root, Helper))
            && !Directory.Exists(Path.Combine(root, ".git")) && !File.Exists(Path.Combine(root, ".git"))
            && !File.Exists(Path.Combine(root, "build", "Start.ps1")) && !Directory.Exists(Path.Combine(root,"src"));
    }
    internal static void Allow(string name)
    {
        const string pattern = @"\A(Rhine(Terminal|Updater)\.exe|services/RhineWatcher\.exe|Microsoft\.Web\.WebView2\.(Core|WinForms)\.dll|WebView2Loader\.dll|portable\.files|LICENSE|README\.md|readme_(CN|EN|JP)\.md|CHANGELOG\.md|web/([a-z0-9-]+\.(js|css|ico)|index\.html|audio/([a-zA-Z0-9_-]+\.ogg|voices\.json))|docs/media/[a-z-]+\.(jpg|gif)|tools/bionic/daily-helper/(SKILL\.md|references/pool-(CN|EN|JP)\.md|scripts/daily-helper\.ps1))\z";
        if (!Regex.IsMatch(name, pattern)) throw new InvalidDataException("Not a distribution file: " + name);
    }
    internal static HashSet<string> Inventory(string root)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var name in File.ReadAllLines(Safe(root, List))) {
            Allow(name);
            if (!names.Add(name)) throw new InvalidDataException("Duplicate file");
        }
        foreach (var file in new[]{Host, Helper, List, "services/RhineWatcher.exe", "web/index.html", "web/app.js", "web/rhine-settings.js"})
            if (!names.Contains(file)) throw new InvalidDataException("Incomplete package");
        return names;
    }
    internal static Version ParseTag(string tag)
    {
        if (!Regex.IsMatch(tag ?? "", @"\Av[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z")) return null;
        var version = new Version(tag.Substring(1));
        return "v" + version.ToString(3) == tag ? version : null;
    }
    internal static string Name(string tag)
    {
        if (ParseTag(tag) == null) throw new InvalidDataException();
        return "Rhine-Lab-Dashboard-" + tag + "-win-x64.zip";
    }
    internal static void Verify(string job, string tag)
    {
        var zip = Safe(job, Name(tag));
        byte[] hash;
        using (var sha = SHA256.Create())
        using (var stream = File.OpenRead(zip)) hash = sha.ComputeHash(stream);
        string line = BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant() + "  " + Name(tag);
        if (File.ReadAllText(zip + ".sha256").Trim() != line) throw new InvalidDataException("SHA-256");
        using (var key = new RSACryptoServiceProvider(new CspParameters(24)))
        using (var reader = new StreamReader(typeof(Portable).Assembly.GetManifestResourceStream("release.pub"))) {
            key.PersistKeyInCsp = false;
            key.FromXmlString(reader.ReadToEnd());
            if (!key.VerifyHash(hash, CryptoConfig.MapNameToOID("SHA256"), File.ReadAllBytes(zip + ".sig")))
                throw new InvalidDataException("Signature");
        }
    }
    internal static void Download(string job, string tag, Action<int> progress)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        string name = Name(tag);
        foreach (var suffix in new[]{".sha256", ".sig", ""}) {
            var uri = new Uri("https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases/download/" + tag + "/" + name + suffix);
            var limit = suffix == "" ? 134217728 : 4096;
            for (int i=0; ; i++) {
                if (i > 4 || uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo != "" ||
                    (uri.Host != "github.com" && uri.Host != "release-assets.githubusercontent.com" && uri.Host != "objects.githubusercontent.com"))
                    throw new InvalidDataException("Unexpected asset location");
                var req = (HttpWebRequest)WebRequest.Create(uri);
                req.AllowAutoRedirect = false;
                req.Timeout = req.ReadWriteTimeout = 20000;
                req.UserAgent = "Rhine-Lab-Dashboard";
                using (var res = (HttpWebResponse)req.GetResponse()) {
                    if ((int)res.StatusCode >= 300 && (int)res.StatusCode < 400) {
                        uri = new Uri(uri, res.Headers["Location"]);
                        continue;
                    }
                    if (res.StatusCode != HttpStatusCode.OK || res.ContentLength > limit) throw new InvalidDataException();
                    using (var input = res.GetResponseStream())
                    using (var output = new FileStream(Safe(job,name + suffix), FileMode.CreateNew, FileAccess.Write)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = input.Read(buf, 0, buf.Length)) != 0) {
                            if (output.Length + n > limit) throw new InvalidDataException();
                            output.Write(buf, 0, n);
                            if (suffix == "" && res.ContentLength > 0) progress((int)(output.Length * 100 / res.ContentLength));
                        }
                    }
                    break;
                }
            }
        }
        Verify(job, tag);
    }
    internal static bool CleanJob(string root, string id)
    {
        try {
            string job = Job(root, id);
            if (!Directory.Exists(job)) return true;
            if (File.Exists(Safe(root, Pending))) return false;
            string marker = Safe(job, "cleanup");
            File.WriteAllText(marker, "");
            foreach (var subdir in new[]{"stage","backup"}) {
                string path = Safe(job, subdir);
                if (Directory.Exists(path)) CleanTree(path, "");
            }
            CleanTree(job, null);
            File.Delete(marker);
            Directory.Delete(job);
            return true;
        } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (InvalidDataException) {}
        return false;
    }
    internal static bool IsDiscardableJob(string root, string id)
    {
        string job = Job(root, id);
        if (File.Exists(Safe(job, "cleanup")) || File.Exists(Safe(job, DownloadJob))) return true;

        // Previous hosts did not mark downloads. Reclaim only a directory that
        // contains release assets for one canonical tag and no other entries.
        string tag = null;
        foreach (string entry in Directory.GetFileSystemEntries(job)) {
            string name = Path.GetFileName(entry);
            var match = Regex.Match(name, @"\ARhine-Lab-Dashboard-(v[0-9.]+)-win-x64\.zip(\.sig|\.sha256)?\z");
            if (!match.Success || !File.Exists(Safe(job, name))) return false;
            string assetTag = match.Groups[1].Value;
            if (ParseTag(assetTag) == null || (tag != null && tag != assetTag)) return false;
            tag = assetTag;
        }
        return tag != null;
    }
    static void CleanTree(string path, string prefix)
    {
        foreach (string entry in Directory.GetFileSystemEntries(path)) {
            string name = Path.GetFileName(entry);
            string target = Safe(path, name);
            if (prefix != null) {
                if (Directory.Exists(target)) CleanTree(target, prefix + name + "/");
                else {
                    Allow(prefix + name);
                    File.Delete(target);
                }
            } else if (name == DownloadJob || Regex.IsMatch(name, @"\A(ready|abort|added|originals|pending|[a-f0-9]{32}(\.exe)?|Rhine-Lab-Dashboard-v[0-9.]+-win-x64\.zip(\.sig|\.sha256)?)\z"))
                File.Delete(target);
        }
        if (prefix != null) Directory.Delete(path);
    }
}
