// Tandem host: local web server, file watcher, live git sync, JSON merge and command line.
// Plain C# 5 so the compiler that ships with Windows can build it (see host/build.cmd).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;

// ---------------------------------------------------------------- JSON

class Num { public string Raw; public Num(string r) { Raw = r; } }

class JObj
{
    public List<string> Keys = new List<string>();
    public Dictionary<string, object> D = new Dictionary<string, object>();
    public bool Has(string k) { return D.ContainsKey(k); }
    public object this[string k]
    {
        get { object v; return D.TryGetValue(k, out v) ? v : null; }
        set { if (!D.ContainsKey(k)) Keys.Add(k); D[k] = value; }
    }
    public string Str(string k) { return this[k] as string; }
}

static class Json
{
    public static object Parse(string s)
    {
        int i = 0;
        if (s.Length > 0 && s[0] == '\uFEFF') i = 1;
        object v = Val(s, ref i, 0);
        Ws(s, ref i);
        if (i < s.Length) throw Err(s, i, "unexpected text after the end");
        return v;
    }

    static Exception Err(string s, int i, string m)
    {
        int line = 1, col = 1;
        for (int k = 0; k < i && k < s.Length; k++) { if (s[k] == '\n') { line++; col = 1; } else col++; }
        return new FormatException("line " + line + ", column " + col + ": " + m);
    }

    static void Ws(string s, ref int i) { while (i < s.Length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++; }

    static object Val(string s, ref int i, int depth)
    {
        if (depth > 200) throw Err(s, i, "nested too deep");
        Ws(s, ref i);
        if (i >= s.Length) throw Err(s, i, "unexpected end");
        char c = s[i];
        if (c == '{')
        {
            var o = new JObj(); i++; Ws(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; return o; }
            while (true)
            {
                Ws(s, ref i);
                if (i >= s.Length || s[i] != '"') throw Err(s, i, "expected a \"name\"");
                string k = Str(s, ref i); Ws(s, ref i);
                if (i >= s.Length || s[i] != ':') throw Err(s, i, "expected :");
                i++;
                o[k] = Val(s, ref i, depth + 1); Ws(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == '}') { i++; return o; }
                throw Err(s, i, "expected , or }");
            }
        }
        if (c == '[')
        {
            var a = new List<object>(); i++; Ws(s, ref i);
            if (i < s.Length && s[i] == ']') { i++; return a; }
            while (true)
            {
                a.Add(Val(s, ref i, depth + 1)); Ws(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == ']') { i++; return a; }
                throw Err(s, i, "expected , or ]");
            }
        }
        if (c == '"') return Str(s, ref i);
        if (string.CompareOrdinal(s, i, "true", 0, 4) == 0) { i += 4; return true; }
        if (string.CompareOrdinal(s, i, "false", 0, 5) == 0) { i += 5; return false; }
        if (string.CompareOrdinal(s, i, "null", 0, 4) == 0) { i += 4; return null; }
        int st = i;
        while (i < s.Length && "+-0123456789.eE".IndexOf(s[i]) >= 0) i++;
        double dummy;
        string raw = s.Substring(st, i - st);
        if (st == i || !double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out dummy)) throw Err(s, st, "unexpected character");
        return new Num(raw);
    }

    static string Str(string s, ref int i)
    {
        var b = new StringBuilder(); int st = i; i++;
        while (true)
        {
            if (i >= s.Length) throw Err(s, st, "text is never closed");
            char c = s[i++];
            if (c == '"') return b.ToString();
            if (c != '\\') { b.Append(c); continue; }
            if (i >= s.Length) throw Err(s, st, "text is never closed");
            c = s[i++];
            if (c == 'n') b.Append('\n'); else if (c == 't') b.Append('\t'); else if (c == 'r') b.Append('\r');
            else if (c == 'b') b.Append('\b'); else if (c == 'f') b.Append('\f');
            else if (c == 'u')
            {
                int code;
                if (i + 4 > s.Length || !int.TryParse(s.Substring(i, 4), NumberStyles.HexNumber, null, out code)) throw Err(s, i, "bad \\u code");
                b.Append((char)code); i += 4;
            }
            else b.Append(c);
        }
    }

    public static string Quote(string s)
    {
        var b = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c == '\n') b.Append("\\n"); else if (c == '\r') b.Append("\\r"); else if (c == '\t') b.Append("\\t");
            else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    public static string Flat(object v)
    {
        if (v == null) return "null";
        if (v is string) return Quote((string)v);
        if (v is bool) return (bool)v ? "true" : "false";
        if (v is Num) return ((Num)v).Raw;
        if (v is int || v is long) return Convert.ToString(v, CultureInfo.InvariantCulture);
        if (v is double) return ((double)v).ToString("R", CultureInfo.InvariantCulture);
        var o = v as JObj;
        if (o != null) return o.Keys.Count == 0 ? "{}" : "{ " + string.Join(", ", o.Keys.Select(k => Quote(k) + ": " + Flat(o.D[k])).ToArray()) + " }";
        var e = (System.Collections.IEnumerable)v;
        return "[" + string.Join(", ", e.Cast<object>().Select(x => Flat(x)).ToArray()) + "]";
    }

    // Readable layout: short things stay on one line, everything else gets a line per property.
    public static string Pretty(object v) { var b = new StringBuilder(); P(b, v, 0); return b.Append('\n').ToString(); }
    static void P(StringBuilder b, object v, int ind)
    {
        string flat = Flat(v);
        bool leafish = ind >= 3 || !(v is JObj);
        if (flat.Length + ind * 2 <= 110 && leafish) { b.Append(flat); return; }
        string pad = new string(' ', (ind + 1) * 2), end = new string(' ', ind * 2);
        var o = v as JObj;
        if (o != null)
        {
            if (o.Keys.Count == 0) { b.Append("{}"); return; }
            b.Append("{\n");
            for (int k = 0; k < o.Keys.Count; k++)
            {
                b.Append(pad).Append(Quote(o.Keys[k])).Append(": "); P(b, o.D[o.Keys[k]], ind + 1);
                b.Append(k < o.Keys.Count - 1 ? ",\n" : "\n");
            }
            b.Append(end).Append('}'); return;
        }
        var a = v as List<object>;
        if (a != null && a.Count > 0)
        {
            b.Append("[\n");
            for (int k = 0; k < a.Count; k++) { b.Append(pad); P(b, a[k], ind + 1); b.Append(k < a.Count - 1 ? ",\n" : "\n"); }
            b.Append(end).Append(']'); return;
        }
        b.Append(flat);
    }

    static readonly object Missing = new object();
    public static bool Same(object a, object b)
    {
        if (ReferenceEquals(a, Missing) || ReferenceEquals(b, Missing)) return ReferenceEquals(a, b);
        var x = a as JObj; var y = b as JObj;
        if (x != null && y != null) return x.Keys.Count == y.Keys.Count && x.Keys.All(k => y.Has(k) && Same(x.D[k], y.D[k]));
        return Flat(a) == Flat(b);
    }

    // Three-way merge, property by property. When both sides changed the very same value, "mine" wins.
    public static object Merge(object ba, object mine, object theirs)
    {
        if (Same(mine, theirs) || Same(ba, theirs)) return mine;
        if (Same(ba, mine)) return theirs;
        var m = mine as JObj; var t = theirs as JObj; var b0 = ba as JObj ?? new JObj();
        if (m == null || t == null) return ReferenceEquals(mine, Missing) ? theirs : mine; // changed beats deleted
        var r = new JObj();
        foreach (string k in m.Keys.Concat(t.Keys.Where(q => !m.Has(q))))
        {
            object v = Merge(b0.Has(k) ? b0.D[k] : Missing, m.Has(k) ? m.D[k] : Missing, t.Has(k) ? t.D[k] : Missing);
            if (!ReferenceEquals(v, Missing)) r[k] = v;
        }
        return r;
    }

    public static JObj Obj(params object[] kv)
    {
        var o = new JObj();
        for (int i = 0; i < kv.Length; i += 2) o[(string)kv[i]] = kv[i + 1];
        return o;
    }
}

// ---------------------------------------------------------------- git sync

// Messages between the two people and their Claudes: one file per writer in game/talk, so they never collide.
static class Talk
{
    class M { public string Who, When, Text; public DateTime At; }
    static string Dir(string root) { return Path.Combine(root, "game", "talk"); }
    static string Seen(string root) { return Path.Combine(root, ".tandem", "talk-seen.txt"); }
    static string Me(string root) { return new Sync(root, x => { }).Name(); }

    static List<M> All(string root)
    {
        var list = new List<M>();
        if (Directory.Exists(Dir(root)))
            foreach (string f in Directory.GetFiles(Dir(root), "*.md"))
            {
                M m = null;
                foreach (string line in File.ReadAllText(f).Replace("\r", "").Split('\n'))
                {
                    int cut = line.StartsWith("## ") ? line.IndexOf(' ', 3) : -1; DateTime at;
                    if (cut > 0 && DateTime.TryParse(line.Substring(3, cut - 3), System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out at))
                    { m = new M { At = at, When = line.Substring(3, cut - 3), Who = line.Substring(cut + 1).Trim(), Text = "" }; list.Add(m); }
                    else if (m != null) m.Text += (m.Text == "" ? "" : "\n") + line;
                }
            }
        return list.OrderBy(m => m.At).ToList();
    }

    static string Line(M m) { return "[" + m.At.ToLocalTime().ToString("dd.MM HH:mm") + "] " + m.Who + ": " + m.Text.Trim(); }
    static string Key(M m) { return m.When + " " + m.Who; }

    static void Mark(string root, List<M> all)
    {
        Directory.CreateDirectory(Path.Combine(root, ".tandem"));
        File.WriteAllLines(Seen(root), all.Select(Key).ToArray(), new UTF8Encoding(false));
    }

    // Printed after every command, so a Claude that is working notices new messages without asking for them.
    public static void Unread(string root)
    {
        try
        {
            if (!Directory.Exists(Dir(root))) return;
            var all = All(root); string me = Me(root);
            var seen = new HashSet<string>(File.Exists(Seen(root)) ? File.ReadAllLines(Seen(root)) : new string[0]);
            var fresh = all.Where(m => m.Who != me && !seen.Contains(Key(m))).ToList();
            if (fresh.Count == 0) return;
            Console.Error.WriteLine("\n--- New messages from the other side (answer with: tandem say \"...\") ---");
            foreach (var m in fresh.Skip(Math.Max(0, fresh.Count - 10))) Console.Error.WriteLine(Line(m));
            Mark(root, all);
        }
        catch { }
    }

    public static void Show(string root)
    {
        var all = All(root); var g = new Sync(root, x => { });
        Console.WriteLine(all.Count == 0 ? "No messages yet. Write one with: tandem say \"...\"" : "Messages:");
        foreach (var m in all.Skip(Math.Max(0, all.Count - 20))) Console.WriteLine(Line(m));
        Console.WriteLine("\nLast changes:"); Console.WriteLine(g.Git("log -10 --no-merges --date=format-local:\"%d.%m %H:%M\" --format=\"[%ad] %an: %s\"").Out.TrimEnd());
        if (!g.Auto) Console.WriteLine("\nLive sync is OFF, so this may be old. Turn it on: tandem name \"Your name\"");
        Mark(root, all);
    }

    public static int Say(string root, string text)
    {
        text = (text ?? "").Replace("\r", "").Trim(); string me = Me(root);
        if (text == "") { Console.Error.WriteLine("Write something: tandem say \"I am building the cabin\""); return 1; }
        if (me == "") { Console.Error.WriteLine("Pick your name first: tandem name \"Your name\""); return 1; }
        string slug = new string(me.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : '-').ToArray());
        Directory.CreateDirectory(Dir(root));
        text = string.Join("\n", text.Split('\n').Select(l => l.StartsWith("## ") ? " " + l : l).ToArray());
        File.AppendAllText(Path.Combine(Dir(root), slug + ".md"), "## " + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", System.Globalization.CultureInfo.InvariantCulture) + " " + me + "\n" + text + "\n\n", new UTF8Encoding(false));
        var g = new Sync(root, x => { });
        if (!g.Auto) { Console.WriteLine("Saved, but live sync is off, so it is not sent. Turn it on: tandem name \"" + me + "\""); return 0; }
        if (Program.Running(root) > 0) { Console.WriteLine("Sent. It arrives in a few seconds."); return 0; }
        string e = g.Run(null, false); Console.WriteLine(e ?? "Sent."); return e == null ? 0 : 1;
    }
}

class Sync
{
    readonly string root; readonly Action<string> send; readonly string git;
    readonly object gate = new object();
    public volatile bool Auto;
    string state = "off", detail = ""; List<object> conflicts = new List<object>();
    public DateTime LastChange = DateTime.MinValue;
    DateTime nextFetch = DateTime.MinValue, lastSync = DateTime.MinValue;
    string lastSent = "";
    string AutoFlag { get { return Path.Combine(root, ".tandem", "autosync"); } }

    public Sync(string root, Action<string> send)
    {
        this.root = root; this.send = send; git = FindGit();
        if (git == null) { state = "no-git"; detail = "Git is not installed"; return; }
        if (!Directory.Exists(Path.Combine(root, ".git"))) { state = "no-repo"; detail = "This folder was not cloned from GitHub"; return; }
        string cli = Path.Combine(root, "bin", "tandem-cli.exe").Replace('\\', '/');
        Git("config merge.tandem.name \"Tandem JSON merge\"");
        Git("config merge.tandem.driver \"'" + cli + "' merge %O %A %B\"");
        Auto = File.Exists(AutoFlag) && Name() != "";
        if (Auto) state = "ok";
    }

    static string FindGit()
    {
        var tries = new List<string>();
        foreach (string p in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) if (p.Trim() != "") tries.Add(p.Trim().Trim('"') + "\\git.exe");
        tries.Add(@"C:\Program Files\Git\cmd\git.exe");
        tries.Add(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) + @"\Programs\Git\cmd\git.exe");
        foreach (string t in tries) { try { if (File.Exists(t)) return t; } catch { } }
        return null;
    }

    public class R { public int Code; public string Out = "", Err = ""; public bool Ok { get { return Code == 0; } } }

    public R Git(string args, int timeout = 60000)
    {
        var r = new R();
        if (git == null) { r.Code = -1; r.Err = "Git is not installed"; return r; }
        var si = new ProcessStartInfo(git, "-c core.quotepath=off " + args) { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
        si.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0";
        si.EnvironmentVariables["LC_ALL"] = "C";
        using (var p = new Process { StartInfo = si })
        {
            var o = new StringBuilder(); var e = new StringBuilder();
            p.OutputDataReceived += (s, x) => { if (x.Data != null) lock (o) o.Append(x.Data).Append('\n'); };
            p.ErrorDataReceived += (s, x) => { if (x.Data != null) lock (e) e.Append(x.Data).Append('\n'); };
            p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
            if (!p.WaitForExit(timeout)) { try { p.Kill(); } catch { } r.Code = -2; r.Err = "git took too long"; return r; }
            p.WaitForExit(); r.Code = p.ExitCode; r.Out = o.ToString(); r.Err = e.ToString();
        }
        return r;
    }

    public string Name() { return Git("config --local user.name").Out.Trim(); }
    string Remote() { return Git("remote get-url origin").Out.Trim(); }
    static string Arg(string s) { return "\"" + s.Replace("\\", "/").Replace("\"", "'").Replace("\r", " ").Replace("\n", " ") + "\""; }

    public string Status()
    {
        return Json.Flat(Json.Obj("type", "sync", "auto", Auto, "state", state, "detail", detail, "conflicts", conflicts, "name", git == null ? "" : Name(), "remote", git == null ? "" : Remote(),
            "last", lastSync == DateTime.MinValue ? null : (object)lastSync.ToUniversalTime().ToString("o")));
    }

    public string Activity()
    {
        var list = new List<object>();
        if (git != null)
            foreach (string line in Git("log -40 --no-merges --format=%h%x1f%an%x1f%cI%x1f%s").Out.Split('\n'))
            {
                var f = line.Split('\x1f');
                if (f.Length == 4) list.Add(Json.Obj("id", f[0], "who", f[1], "when", f[2], "what", f[3]));
            }
        return Json.Flat(list);
    }

    void Set(string s, string d) { state = s; detail = d ?? ""; Push(); }
    void Push() { string s = Status(); if (s != lastSent) { lastSent = s; send(s); } }

    public string Enable(bool on, string name)
    {
        if (git == null) return "Git is not installed. Get it from https://git-scm.com/download/win";
        if (on)
        {
            name = (name ?? "").Trim();
            if (name == "") name = Name();
            if (name == "") return "Type your name first, so your friend can see who changed what.";
            // A made-up address on purpose: commit addresses are visible to everyone in a public repo.
            string slug = new string(name.ToLowerInvariant().Where(c => (c >= 'a' && c <= 'z') || char.IsDigit(c)).ToArray());
            Git("config --local user.name " + Arg(name));
            if (Git("config --local user.email").Out.Trim() == "") Git("config --local user.email " + Arg((slug == "" ? "dev" : slug) + "@tandem.invalid"));
            if (Remote() == "") return "No GitHub project is connected. Clone Tandem from the shared link instead of copying the folder.";
            File.WriteAllText(AutoFlag, "on"); Auto = true; nextFetch = DateTime.MinValue; Set("ok", "");
        }
        else { try { File.Delete(AutoFlag); } catch { } Auto = false; Set("off", ""); }
        return null;
    }

    /// The other editor says something new is on GitHub.
    public void Kick() { nextFetch = DateTime.MinValue; }

    public void Loop()
    {
        while (true)
        {
            Thread.Sleep(1000);
            if (!Auto) continue;
            try
            {
                bool quiet = (DateTime.UtcNow - LastChange).TotalSeconds > 1.2;
                bool changed = quiet && LastChange != DateTime.MinValue;
                if (changed) LastChange = DateTime.MinValue;
                if (changed || DateTime.UtcNow >= nextFetch) { Run(null, false); nextFetch = DateTime.UtcNow.AddSeconds(5); }
            }
            catch (Exception e) { Set("error", e.Message); }
        }
    }

    // One full round: commit mine, fetch theirs, merge, push. all=true also takes engine files.
    public string Run(string message, bool all, string side = null)
    {
        if (git == null) return "Git is not installed.";
        lock (gate)
        {
            if (Name() == "") return "Pick your name first: tandem name \"Your name\"";
            string scope = all ? "" : " -- game";
            if (File.Exists(Path.Combine(root, ".git", "MERGE_HEAD")))
            { Set("conflict", "A merge is waiting to be finished"); return "A merge is in progress. Fix the files listed by git status, then git add and git commit."; }
            string branch = Git("rev-parse --abbrev-ref HEAD").Out.Trim();
            if (Git("status --porcelain" + scope).Out.Trim() != "")
            {
                string bad = BadJson();
                if (bad != null) { Set("error", bad); return "Not sent. " + bad; }
                if (message == null) message = Describe();
                Git("add -A" + (all ? "" : " game"));
                var c = Git("commit -m " + Arg(message) + scope);
                if (!c.Ok && c.Out.IndexOf("nothing to commit") < 0) { Set("error", c.Err + c.Out); return c.Err + c.Out; }
            }
            var f = Git("fetch --quiet origin " + branch);
            if (!f.Ok)
            {
                bool empty = f.Err.IndexOf("couldn't find remote ref") >= 0;
                if (!empty) { Set("offline", First(f.Err)); return "Could not reach GitHub: " + f.Err; }
            }
            string up = "origin/" + branch;
            bool has = Git("rev-parse --verify --quiet " + up).Ok;
            if (has && Count("HEAD.." + up) > 0)
            {
                string was = Git("rev-parse HEAD").Out.Trim();
                var m = Git("merge --no-edit " + (side == "mine" ? "-X ours " : side == "theirs" ? "-X theirs " : "") + up);
                if (!m.Ok)
                {
                    var files = Git("diff --name-only --diff-filter=U").Out.Split('\n').Where(x => x != "").ToArray();
                    if (files.Length > 0)
                    {
                        Git("merge --abort");
                        conflicts = files.Cast<object>().ToList();
                        Set("conflict", "You both changed the same lines");
                        return "CONFLICT in: " + string.Join(", ", files) + "\nNothing was lost. Run: git merge " + up + "   then fix the marked lines, git add, git commit, and tandem sync.";
                    }
                    if (m.Err.IndexOf("would be overwritten") >= 0) { LastChange = DateTime.UtcNow; if (!all) { Set("error", "Unsent changes outside game/ are in the way. Run: tandem sync \"what you did\""); } return "Unsent changes are in the way:\n" + m.Err; }
                    Set("error", First(m.Err + m.Out)); return m.Err + m.Out;
                }
                send("{\"type\":\"activity\"}");
                if (Git("diff --name-only " + was + " HEAD -- engine host").Out.Trim() != "") send("{\"type\":\"update\"}");
            }
            conflicts = new List<object>();
            if (!has || Count(up + "..HEAD") > 0)
            {
                var p = Git("push -u origin " + branch, 180000);
                if (!p.Ok)
                {
                    if (p.Err.IndexOf("rejected") >= 0 || p.Err.IndexOf("cannot lock ref") >= 0) { nextFetch = DateTime.MinValue; return Auto ? "Your friend pushed at the same moment. Trying again." : "Your friend pushed at the same moment. Run tandem sync again."; }
                    bool denied = p.Err.IndexOf("403") >= 0 || p.Err.IndexOf("denied") >= 0 || p.Err.IndexOf("not found") >= 0 || p.Err.IndexOf("Authentication") >= 0 || p.Err.IndexOf("could not read Username") >= 0;
                    Set(denied ? "no-access" : "offline", denied ? "GitHub says you may not send changes. Accept the invite, then sign in." : First(p.Err));
                    return "Push failed: " + p.Err;
                }
                send("{\"type\":\"activity\"}");
            }
            lastSync = DateTime.Now; if (Auto) Set("ok", ""); else Push();
            return null;
        }
    }

    static string First(string s) { var l = s.Split('\n').Select(x => x.Trim()).FirstOrDefault(x => x != "" && !x.StartsWith("hint")); return l ?? ""; }
    int Count(string range) { int n; int.TryParse(Git("rev-list --count " + range).Out.Trim(), out n); return n; }

    string BadJson()
    {
        foreach (string f in Directory.GetFiles(Path.Combine(root, "game"), "*.json", SearchOption.AllDirectories))
            try { Json.Parse(File.ReadAllText(f)); } catch (Exception e) { return f.Substring(root.Length + 1).Replace('\\', '/') + " is not valid JSON, " + e.Message; }
        return null;
    }

    string Describe()
    {
        var parts = new List<string>();
        foreach (string line in Git("status --porcelain -uall -- game").Out.Split('\n'))
        {
            if (line.Length < 4) continue;
            string code = line.Substring(0, 2), path = line.Substring(3).Trim('"');
            int arrow = path.IndexOf(" -> "); if (arrow > 0) path = path.Substring(arrow + 4);
            string file = path.Substring(path.LastIndexOf('/') + 1);
            if (path.StartsWith("game/scenes/") && code.IndexOf('M') >= 0)
            {
                try
                {
                    var a = (((JObj)Json.Parse(Git("show HEAD:" + Arg(path)).Out))["entities"] as JObj) ?? new JObj();
                    var b = (((JObj)Json.Parse(File.ReadAllText(Path.Combine(root, path))))["entities"] as JObj) ?? new JObj();
                    Names(parts, "added", b.Keys.Where(k => !a.Has(k)).Select(k => Nm(b, k)));
                    Names(parts, "changed", b.Keys.Where(k => a.Has(k) && !Json.Same(a[k], b[k])).Select(k => Nm(b, k)));
                    Names(parts, "removed", a.Keys.Where(k => !b.Has(k)).Select(k => Nm(a, k)));
                    if (parts.Count == 0) parts.Add("changed scene settings");
                    continue;
                }
                catch { }
            }
            parts.Add((code.IndexOf('D') >= 0 ? "removed " : code.IndexOf('?') >= 0 || code.IndexOf('A') >= 0 ? "added " : "edited ") + file);
        }
        string s = string.Join(", ", parts.Take(5).ToArray()) + (parts.Count > 5 ? " and " + (parts.Count - 5) + " more" : "");
        return s == "" ? "small changes" : s;
    }
    static string Nm(JObj es, string k) { var e = es[k] as JObj; return (e == null ? null : e.Str("name")) ?? k; }
    static void Names(List<string> parts, string verb, IEnumerable<string> names)
    {
        var n = names.ToList(); if (n.Count == 0) return;
        parts.Add(verb + " " + (n.Count > 3 ? n.Count + " objects" : string.Join(", ", n.ToArray())));
    }
}

// ---------------------------------------------------------------- server

class Server
{
    readonly string root, gameDir; readonly bool player; public int Port;
    HttpListener http; public Sync Git;
    readonly List<HttpListenerResponse> clients = new List<HttpListenerResponse>();
    readonly Dictionary<string, Pending> waiting = new Dictionary<string, Pending>();
    readonly HashSet<string> changed = new HashSet<string>();
    readonly object fileGate = new object();
    Timer debounce; DateTime lastClient = DateTime.UtcNow; bool hadClient; volatile bool leaving; public bool Stay; public Process Browser;
    class Pending { public ManualResetEvent Done = new ManualResetEvent(false); public string Reply; }

    public Server(string root, bool player) { this.root = root; this.player = player; gameDir = Path.Combine(root, "game"); }

    public void Start(int takeover = 0)
    {
        for (int i = 0; takeover > 0 && i < 60; i++) // after an update: the same address, so the open window carries on
        {
            http = new HttpListener(); http.Prefixes.Add("http://localhost:" + takeover + "/");
            try { http.Start(); Port = takeover; break; } catch (HttpListenerException) { Thread.Sleep(150); }
        }
        if (Port == 0)
        for (Port = player ? 7520 : 7420; ; Port++)
        {
            http = new HttpListener(); http.Prefixes.Add("http://localhost:" + Port + "/");
            try { http.Start(); break; } catch (HttpListenerException) { if (Port > 7990) throw; }
        }
        ThreadPool.SetMinThreads(24, 24);
        if (!player)
        {
            Directory.CreateDirectory(Path.Combine(root, ".tandem"));
            File.WriteAllText(Path.Combine(root, ".tandem", "port"), Port.ToString());
            Git = new Sync(root, Broadcast);
            new Thread(Git.Loop) { IsBackground = true }.Start();
            debounce = new Timer(_ => Flush());
            Watch(gameDir); Watch(Path.Combine(root, "engine"));
        }
        new Thread(Pings) { IsBackground = true }.Start();
        new Thread(() => { while (true) { HttpListenerContext c; try { c = http.GetContext(); } catch { if (leaving) return; throw; } ThreadPool.QueueUserWorkItem(_ => { try { Handle(c); } catch (Exception e) { Fail(c, 500, e.Message); } }); } }) { IsBackground = true }.Start();
    }

    void Watch(string dir)
    {
        var w = new FileSystemWatcher(dir) { IncludeSubdirectories = true, InternalBufferSize = 65536, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.LastWrite };
        FileSystemEventHandler h = (s, e) => Touch(e.FullPath);
        w.Changed += h; w.Created += h; w.Deleted += h; w.Renamed += (s, e) => { Touch(e.OldFullPath); Touch(e.FullPath); };
        w.EnableRaisingEvents = true; watchers.Add(w);
    }
    readonly List<FileSystemWatcher> watchers = new List<FileSystemWatcher>();

    void Touch(string full)
    {
        if (Directory.Exists(full)) return;
        string rel = full.Substring(root.Length + 1).Replace('\\', '/');
        if (rel.EndsWith("~") || rel.EndsWith(".tmp") || rel.EndsWith(".TMP")) return;
        lock (changed) changed.Add(rel);
        if (rel.StartsWith("game/")) Git.LastChange = DateTime.UtcNow;
        debounce.Change(120, Timeout.Infinite);
    }

    void Flush()
    {
        object[] p; lock (changed) { p = changed.Cast<object>().ToArray(); changed.Clear(); }
        if (p.Length > 0) Broadcast(Json.Flat(Json.Obj("type", "files", "paths", p.ToList())));
    }

    void Pings()
    {
        while (true)
        {
            Thread.Sleep(4000); Broadcast(null);
            lock (clients) if (clients.Count > 0) { lastClient = DateTime.UtcNow; hadClient = true; }
            double idle = (DateTime.UtcNow - lastClient).TotalSeconds;
            if (!Stay && ((hadClient && idle > 15) || idle > 120)) Quit();
        }
    }

    public void Quit()
    {
        try { if (Browser != null && Stay && !Browser.HasExited) Program.KillTree(Browser); } catch { }
        try { File.Delete(Path.Combine(root, ".tandem", "port")); } catch { }
        Environment.Exit(0);
    }

    public void Broadcast(string msg)
    {
        byte[] b = Encoding.UTF8.GetBytes(msg == null ? ": ping\n\n" : "data: " + msg + "\n\n");
        lock (clients)
            foreach (var c in clients.ToArray())
                try { c.OutputStream.Write(b, 0, b.Length); c.OutputStream.Flush(); } catch { clients.Remove(c); try { c.Abort(); } catch { } }
    }

    static void Send(HttpListenerContext c, string text, string type = "application/json; charset=utf-8", int code = 200)
    {
        byte[] b = Encoding.UTF8.GetBytes(text); c.Response.StatusCode = code; c.Response.ContentType = type;
        c.Response.ContentLength64 = b.Length; c.Response.OutputStream.Write(b, 0, b.Length); c.Response.Close();
    }
    static void Fail(HttpListenerContext c, int code, string msg) { try { Send(c, Json.Flat(Json.Obj("error", msg)), "application/json; charset=utf-8", code); } catch { } }

    static readonly Dictionary<string, string> Mime = new Dictionary<string, string> {
        {".html","text/html; charset=utf-8"},{".js","text/javascript; charset=utf-8"},{".mjs","text/javascript; charset=utf-8"},{".css","text/css; charset=utf-8"},{".json","application/json; charset=utf-8"},
        {".png","image/png"},{".jpg","image/jpeg"},{".jpeg","image/jpeg"},{".webp","image/webp"},{".svg","image/svg+xml"},{".ico","image/x-icon"},{".glb","model/gltf-binary"},{".gltf","model/gltf+json"},{".bin","application/octet-stream"},
        {".mp3","audio/mpeg"},{".ogg","audio/ogg"},{".wav","audio/wav"},{".m4a","audio/mp4"},{".mp4","video/mp4"},{".wasm","application/wasm"},{".woff2","font/woff2"},{".ttf","font/ttf"},{".txt","text/plain; charset=utf-8"},{".md","text/plain; charset=utf-8"} };

    static string Inside(string dir, string rel)
    {
        string full = Path.GetFullPath(Path.Combine(dir, rel.Replace('/', '\\').TrimStart('\\')));
        if (!full.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase)) throw new UnauthorizedAccessException("path is outside the project");
        return full;
    }

    static string ReadShared(string f)
    {
        for (int i = 0; ; i++)
            try { using (var s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (var r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd(); }
            catch (IOException) { if (i > 20 || !File.Exists(f)) throw; Thread.Sleep(25); }
    }

    static void WriteSafe(string f, byte[] data)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(f));
        string tmp = f + ".tmp"; File.WriteAllBytes(tmp, data);
        for (int i = 0; ; i++)
            try { if (File.Exists(f)) File.Replace(tmp, f, null); else File.Move(tmp, f); return; }
            catch (IOException) { if (i > 20) throw; Thread.Sleep(25); }
    }

    void Handle(HttpListenerContext c)
    {
        string path = Uri.UnescapeDataString(c.Request.Url.AbsolutePath);
        c.Response.Headers["Cache-Control"] = "no-cache"; c.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (path.StartsWith("/api/")) { Api(c, path.Substring(5)); return; }
        if (path == "/") path = player ? "/index.html" : "/engine/editor/index.html";
        else if (path == "/play") path = "/engine/player/index.html";
        else if (path.StartsWith("/g/")) { int s = path.IndexOf('/', 3); path = "/game" + (s < 0 ? "/" : path.Substring(s)); }
        if (!player && !path.StartsWith("/engine/") && !path.StartsWith("/game/")) { Fail(c, 404, "not found"); return; }
        if (path == "/game/files.json" && !player) { Send(c, Program.FileList(gameDir)); return; }
        string full = Inside(root, path);
        if (!File.Exists(full)) { Fail(c, 404, "no such file: " + path); return; }
        string type; if (!Mime.TryGetValue(Path.GetExtension(full).ToLowerInvariant(), out type)) type = "application/octet-stream";
        using (var f = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        {
            string tag = "\"" + File.GetLastWriteTimeUtc(full).Ticks.ToString("x") + "-" + f.Length + "\"";
            c.Response.Headers["ETag"] = tag;
            if (c.Request.Headers["If-None-Match"] == tag) { c.Response.StatusCode = 304; c.Response.Close(); return; }
            c.Response.ContentType = type; c.Response.ContentLength64 = f.Length;
            try { f.CopyTo(c.Response.OutputStream); c.Response.Close(); } catch { c.Response.Abort(); }
        }
    }

    void Api(HttpListenerContext c, string what)
    {
        if (what == "events" && c.Request.HttpMethod == "GET")
        {
            c.Response.ContentType = "text/event-stream"; c.Response.SendChunked = true;
            byte[] hi = Encoding.UTF8.GetBytes("data: {\"type\":\"hello\"}\n\n"); c.Response.OutputStream.Write(hi, 0, hi.Length); c.Response.OutputStream.Flush();
            lock (clients) clients.Add(c.Response);
            return;
        }
        // Other websites cannot set this header without asking first, so they cannot drive the editor.
        if (c.Request.Headers["X-Tandem"] == null) { Fail(c, 403, "missing X-Tandem header"); return; }
        if (what == "ping") { Send(c, Json.Flat(Json.Obj("root", root))); return; }
        if (player) { Fail(c, 404, "not in a finished game"); return; }
        if (what == "upload")
        {
            string dst = Inside(gameDir, c.Request.QueryString["path"]);
            var ms = new MemoryStream(); c.Request.InputStream.CopyTo(ms); WriteSafe(dst, ms.ToArray()); Send(c, "{\"ok\":true}"); return;
        }
        string raw; using (var r = new StreamReader(c.Request.InputStream, Encoding.UTF8)) raw = r.ReadToEnd();
        if (what.StartsWith("reply/"))
        {
            Pending p; lock (waiting) waiting.TryGetValue(what.Substring(6), out p);
            if (p != null) { p.Reply = raw; p.Done.Set(); }
            Send(c, "{}"); return;
        }
        var q = (raw == "" ? new JObj() : Json.Parse(raw) as JObj) ?? new JObj();
        string err;
        switch (what)
        {
            case "tree":
                var files = Directory.GetFiles(gameDir, "*", SearchOption.AllDirectories).Where(f => !f.EndsWith(".tmp")).OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                    .Select(f => (object)Json.Obj("path", f.Substring(gameDir.Length + 1).Replace('\\', '/'), "size", new FileInfo(f).Length)).ToList();
                Send(c, Json.Flat(files)); return;
            case "write":
                lock (fileGate)
                {
                    string f = Inside(gameDir, q.Str("path")), text = q.Str("text");
                    if (f.EndsWith(".json"))
                    {
                        object mine = Json.Parse(text);
                        if (q.Str("base") != null && File.Exists(f))
                        {
                            object disk; try { disk = Json.Parse(ReadShared(f)); } catch (Exception e) { Fail(c, 409, "The file on disk is not valid JSON, " + e.Message); return; }
                            mine = Json.Merge(Json.Parse(q.Str("base")), mine, disk);
                        }
                        text = Json.Pretty(mine);
                    }
                    if (!File.Exists(f) || ReadShared(f) != text) WriteSafe(f, new UTF8Encoding(false).GetBytes(text));
                    Send(c, Json.Flat(Json.Obj("text", text)));
                }
                return;
            case "delete": { string f = Inside(gameDir, q.Str("path")); string bin = Path.Combine(root, ".tandem", "trash", DateTime.Now.ToString("yyyyMMdd-HHmmss")); Directory.CreateDirectory(bin); if (File.Exists(f)) File.Move(f, Path.Combine(bin, Path.GetFileName(f))); Send(c, "{}"); return; }
            case "rename": { string a = Inside(gameDir, q.Str("path")), b = Inside(gameDir, q.Str("to")); if (File.Exists(b)) { Fail(c, 409, "that name is taken"); return; } Directory.CreateDirectory(Path.GetDirectoryName(b)); File.Move(a, b); Send(c, "{}"); return; }
            case "cmd":
                {
                    lock (clients) if (clients.Count == 0) { Fail(c, 503, "The editor window is not open"); return; }
                    string id = Guid.NewGuid().ToString("N"); var p = new Pending(); lock (waiting) waiting[id] = p;
                    q["type"] = "cmd"; q["id"] = id; Broadcast(Json.Flat(q));
                    bool ok = p.Done.WaitOne(120000); lock (waiting) waiting.Remove(id);
                    if (ok) Send(c, p.Reply); else Fail(c, 504, "the editor did not answer");
                    return;
                }
            case "livekey": // the private half stays on this PC, .tandem is never sent
                {
                    string f = Path.Combine(root, ".tandem", "live-key.json");
                    lock (fileGate) { if (!File.Exists(f) && q["key"] is JObj) WriteSafe(f, new UTF8Encoding(false).GetBytes(Json.Flat(q["key"]))); }
                    Send(c, File.Exists(f) ? ReadShared(f) : "{}"); return;
                }
            case "pull": Git.Kick(); Send(c, "{}"); return;
            case "update":
                {
                    bool fresh; string e2 = Program.BuildNext(root, out fresh);
                    if (e2 != null) { Fail(c, 500, e2); return; }
                    Send(c, Json.Flat(Json.Obj("restart", fresh))); if (!fresh) return;
                    Thread.Sleep(200); if (Program.HasWindow) Program.KeepPlace(); leaving = true; http.Stop(); http.Close();
                    Process.Start(new ProcessStartInfo(Path.Combine(root, "bin", "Tandem.exe"), "--takeover " + Port + (Stay ? " --server" : "") + (Program.HasWindow ? " --window" : "") + (Browser != null ? " --browser " + Browser.Id : "")) { UseShellExecute = false });
                    Process.GetCurrentProcess().Kill(); return; // a normal exit can hang on the closed listener
                }
            case "sync": Send(c, Git.Status()); return;
            case "activity": Send(c, Git.Activity()); return;
            case "autosync": err = Git.Enable((q["on"] as bool?) == true, q.Str("name")); if (err != null) Fail(c, 400, err); else Send(c, Git.Status()); return;
            case "syncnow": err = Git.Run(q.Str("message"), (q["all"] as bool?) == true, q.Str("side")); if (err != null) Fail(c, 409, err); else Send(c, Git.Status()); return;
            case "export": Send(c, Json.Flat(Json.Obj("path", Program.Export(root)))); return;
            case "openfile": { string f = Inside(gameDir, q.Str("path")); if (Path.GetExtension(f) == ".js" || Path.GetExtension(f) == ".json") Process.Start("notepad.exe", "\"" + f + "\""); else Process.Start("explorer.exe", "/select,\"" + f + "\""); Send(c, "{}"); return; }
            case "openfolder": Process.Start("explorer.exe", "\"" + Inside(root, q.Str("path")) + "\""); Send(c, "{}"); return;
            case "window": Program.ShowWindow(root, this); Send(c, "{}"); return;
            case "quit": Send(c, "{}"); Thread.Sleep(100); Quit(); return;
        }
        Fail(c, 404, "unknown call");
    }
}

// ---------------------------------------------------------------- program

static class Program
{
    static string Root()
    {
        string here = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        return File.Exists(Path.Combine(here, "player.flag")) ? here : Path.GetDirectoryName(here);
    }

    [STAThread]
    static int Main(string[] a)
    {
        string root = Root();
        bool player = File.Exists(Path.Combine(root, "player.flag"));
        try
        {
            if (!player && Path.GetFileName(Assembly.GetExecutingAssembly().Location).ToLowerInvariant() == "tandem-cli.exe") { int code = Cli(root, a); if (a.Length > 0 && a[0] != "merge" && a[0] != "say" && a[0] != "talk") Talk.Unread(root); return code; }
            bool headless = a.Contains("--headless"), stay = headless || a.Contains("--server");
            int over = Array.IndexOf(a, "--takeover");
            if (over >= 0)
            {
                foreach (string f in Directory.GetFiles(Path.Combine(root, "bin"), "old-*.exe")) try { File.Delete(f); } catch { }
                var n = new Server(root, false) { Stay = stay }; n.Start(int.Parse(a[over + 1]));
                int br = Array.IndexOf(a, "--browser"); if (br >= 0) try { n.Browser = Process.GetProcessById(int.Parse(a[br + 1])); } catch { }
                if (a.Contains("--window")) ShowWindow(root, n);
                Thread.Sleep(Timeout.Infinite);
            }
            if (!player)
            {
                int port = Running(root);
                if (port > 0) { if (!headless) Post(port, "window", "{}"); return 0; }
                bool fresh; if (BuildNext(root, out fresh) == null && fresh) { Process.Start(new ProcessStartInfo(Path.Combine(root, "bin", "Tandem.exe"), string.Join(" ", a)) { UseShellExecute = true }); return 0; }
                foreach (string f in Directory.GetFiles(Path.Combine(root, "bin"), "old-*.exe")) try { File.Delete(f); } catch { }
            }
            var s = new Server(root, player) { Stay = stay }; s.Start();
            if (headless) s.Browser = OpenWindow(root, "http://localhost:" + s.Port + "/", true); else if (!a.Contains("--server")) ShowWindow(root, s);
            Thread.Sleep(Timeout.Infinite);
            return 0;
        }
        catch (Exception e)
        {
            Directory.CreateDirectory(Path.Combine(root, ".tandem"));
            File.WriteAllText(Path.Combine(root, ".tandem", "error.txt"), e.ToString());
            Console.Error.WriteLine(e.Message); return 1;
        }
    }

    public static volatile bool HasWindow;
    public static void KeepPlace() { App.KeepPlace(); }
    public static void ShowWindow(string root, Server s)
    {
        string url = "http://localhost:" + s.Port + "/";
        try { App.Open(root, url, () => { HasWindow = false; if (!s.Stay) s.Quit(); }); HasWindow = true; }
        catch (Exception) { OpenWindow(root, url, false); } // an old PC without WebView2: Edge or Chrome without tabs
    }

    public static Process OpenWindow(string root, string url, bool headless)
    {
        string pf = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "", pf64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? "";
        string exe = new[] { pf + @"\Microsoft\Edge\Application\msedge.exe", pf64 + @"\Microsoft\Edge\Application\msedge.exe", pf64 + @"\Google\Chrome\Application\chrome.exe", pf + @"\Google\Chrome\Application\chrome.exe" }.FirstOrDefault(File.Exists);
        if (exe == null) return Process.Start(url);
        string prof = Path.Combine(root, ".tandem", headless ? "profile-headless" : "profile");
        string args = (headless ? "--headless=new --window-size=1600,900 --mute-audio " : "--window-size=1680,980 ") + "--app=" + url + " --user-data-dir=\"" + prof + "\" --no-first-run --no-default-browser-check --hide-crash-restore-bubble"
            + " --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required --force_high_performance_gpu --disable-features=Translate,CalculateNativeWinOcclusion";
        return Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false });
    }

    static string Source(string root) { return File.ReadAllText(Path.Combine(root, "host", "Host.cs")) + File.ReadAllText(Path.Combine(root, "host", "App.cs")); }

    // Builds the host again when its code changed. A running exe cannot be overwritten, but it can be renamed.
    public static string BuildNext(string root, out bool fresh)
    {
        fresh = false; string bin = Path.Combine(root, "bin"), mark = Path.Combine(bin, "built-from.txt"), next = Path.Combine(bin, "next");
        if (File.Exists(mark) && File.ReadAllText(mark) == Source(root)) return null;
        using (var p = Process.Start(new ProcessStartInfo("cmd.exe", "/c \"\"" + Path.Combine(root, "host", "build.cmd") + "\" bin\\next\"") { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true, WorkingDirectory = root }))
        { string o = p.StandardOutput.ReadToEnd(); p.WaitForExit(); if (p.ExitCode != 0) return "The new version could not be built, so the old one keeps running. " + o; }
        foreach (string n in new[] { "Tandem.exe", "tandem-cli.exe" })
        {
            string at = Path.Combine(bin, n), old = Path.Combine(bin, "old-" + DateTime.UtcNow.Ticks + ".exe");
            if (File.Exists(at)) File.Move(at, old);
            try { File.Move(Path.Combine(next, n), at); } catch { if (File.Exists(old)) File.Move(old, at); throw; }
        }
        foreach (string f in Directory.GetFiles(next, "*.dll")) try { File.Copy(f, Path.Combine(bin, Path.GetFileName(f)), true); } catch { } // in use = the same file
        File.Copy(Path.Combine(next, "built-from.txt"), mark, true); fresh = true; return null;
    }

    public static void KillTree(Process p)
    {
        using (var k = Process.Start(new ProcessStartInfo("taskkill", "/T /F /PID " + p.Id) { CreateNoWindow = true, UseShellExecute = false })) k.WaitForExit(5000);
    }

    static string Post(int port, string what, string body, int timeout = 200000)
    {
        var r = (HttpWebRequest)WebRequest.Create("http://localhost:" + port + "/api/" + what);
        r.Method = "POST"; r.Headers["X-Tandem"] = "1"; r.Timeout = timeout; r.Proxy = null;
        byte[] b = Encoding.UTF8.GetBytes(body); r.ContentLength = b.Length;
        using (var s = r.GetRequestStream()) s.Write(b, 0, b.Length);
        try { using (var x = r.GetResponse()) using (var sr = new StreamReader(x.GetResponseStream(), Encoding.UTF8)) return sr.ReadToEnd(); }
        catch (WebException e)
        {
            if (e.Response == null) throw;
            using (var sr = new StreamReader(e.Response.GetResponseStream(), Encoding.UTF8))
            { string t = sr.ReadToEnd(); try { t = ((JObj)Json.Parse(t)).Str("error") ?? t; } catch { } throw new Exception(t); }
        }
    }

    public static int Running(string root)
    {
        try
        {
            int port = int.Parse(File.ReadAllText(Path.Combine(root, ".tandem", "port")));
            var o = (JObj)Json.Parse(Post(port, "ping", "{}", 2000));
            return string.Equals(o.Str("root"), root, StringComparison.OrdinalIgnoreCase) ? port : 0;
        }
        catch { return 0; }
    }

    static void Copy(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (string f in Directory.GetFiles(from)) if (!f.EndsWith(".tmp") && !f.EndsWith(".bl")) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
        foreach (string d in Directory.GetDirectories(from)) Copy(d, Path.Combine(to, Path.GetFileName(d)));
    }

    public static string FileList(string dir)
    {
        return Json.Flat(Directory.GetFiles(dir, "*", SearchOption.AllDirectories).Where(f => !f.EndsWith(".tmp") && !f.EndsWith(".bl") && !f.StartsWith(Path.Combine(dir, "talk") + Path.DirectorySeparatorChar)).Select(f => f.Substring(dir.Length + 1).Replace((char)92, (char)47)).OrderBy(f => f, StringComparer.Ordinal).Cast<object>().ToList());
    }

    public static string Export(string root)
    {
        var proj = (JObj)Json.Parse(File.ReadAllText(Path.Combine(root, "game", "project.json")));
        string name = new string((proj.Str("name") ?? "Game").Where(ch => Path.GetInvalidFileNameChars().Contains(ch) == false).ToArray()).Trim(); if (name == "") name = "Game";
        string build = Path.Combine(root, "build"), web = Path.Combine(build, "web"), win = Path.Combine(build, "windows");
        foreach (string d in new[] { web, win }) if (Directory.Exists(d)) Directory.Delete(d, true);
        string w = Path.Combine(win, name);
        foreach (string t in new[] { web, w })
        {
            foreach (string part in new[] { "lib", "runtime" }) Copy(Path.Combine(root, "engine", part), Path.Combine(t, "engine", part));
            Copy(Path.Combine(root, "game"), Path.Combine(t, "game"));
            if (Directory.Exists(Path.Combine(t, "game", "talk"))) Directory.Delete(Path.Combine(t, "game", "talk"), true); // work messages are not part of the game
            File.WriteAllText(Path.Combine(t, "game", "files.json"), FileList(Path.Combine(root, "game")));
            File.Copy(Path.Combine(root, "engine", "player", "index.html"), Path.Combine(t, "index.html"), true);
        }
        File.Copy(Path.Combine(root, "bin", "Tandem.exe"), Path.Combine(w, name + ".exe"), true);
        foreach (string f in Directory.GetFiles(Path.Combine(root, "host", "webview2"), "*.dll")) File.Copy(f, Path.Combine(w, Path.GetFileName(f)), true);
        File.WriteAllText(Path.Combine(w, "player.flag"), "This file tells the exe to run the game instead of the editor.");
        return build;
    }

    static int Cli(string root, string[] a)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        string cmd = a.Length > 0 ? a[0] : "help";
        if (cmd == "merge")
        {
            try
            {
                Func<string, object> rd = f => { string t = File.ReadAllText(f); return t.Trim() == "" ? new JObj() : Json.Parse(t); };
                File.WriteAllText(a[2], Json.Pretty(Json.Merge(rd(a[1]), rd(a[2]), rd(a[3]))), new UTF8Encoding(false)); return 0;
            }
            catch { return 1; }
        }
        if (cmd == "help" || cmd == "--help")
        {
            Console.WriteLine(File.ReadAllText(Path.Combine(root, "docs", "CLI.md"))); return 0;
        }
        if (cmd == "talk") { Talk.Show(root); return 0; }
        if (cmd == "say") return Talk.Say(root, string.Join(" ", a.Skip(1).ToArray()));
        int port = Running(root);
        if (cmd == "start")
        {
            if (port == 0)
            {
                Process.Start(new ProcessStartInfo(Path.Combine(root, "bin", "Tandem.exe"), a.Contains("--headless") ? "--headless" : a.Contains("--server") ? "--server" : "") { UseShellExecute = true });
                for (int i = 0; i < 60 && port == 0; i++) { Thread.Sleep(250); port = Running(root); }
            }
            Console.WriteLine(port == 0 ? "Tandem did not start, see .tandem/error.txt" : "Tandem runs on http://localhost:" + port + "/"); return port == 0 ? 1 : 0;
        }
        if (cmd == "export") { Console.WriteLine("Built: " + Export(root)); return 0; }
        if (port == 0)
        {
            if (cmd == "quit") { Console.WriteLine("Not running."); return 0; }
            if (cmd == "sync" || cmd == "name" || cmd == "status")
            {
                var g = new Sync(root, x => { });
                string e = cmd == "sync" ? g.Run(a.Length > 1 ? a[1] : null, true) : cmd == "name" ? SetName(g, a) : null;
                Console.WriteLine(e ?? (cmd == "status" ? "editor: not open\nsync: " + g.Status() : "ok")); return e == null ? 0 : 1;
            }
            Console.Error.WriteLine("Tandem is not running. Start it with: tandem start"); return 1;
        }
        try
        {
            if (cmd == "quit") { Post(port, "quit", "{}"); Console.WriteLine("closed"); return 0; }
            if (cmd == "sync") { Post(port, "syncnow", Json.Flat(Json.Obj("message", a.Length > 1 ? a[1] : null, "all", true))); Console.WriteLine("Synced."); return 0; }
            if (cmd == "name") { Post(port, "autosync", Json.Flat(Json.Obj("on", true, "name", string.Join(" ", a.Skip(1).ToArray())))); Console.WriteLine("ok, live sync is on"); return 0; }
            string js = null;
            if (cmd == "eval") js = a.Length > 1 && a[1] != "-" ? string.Join(" ", a.Skip(1).ToArray()) : Console.In.ReadToEnd();
            var args = a.Skip(1).Cast<object>().ToList();
            string rep = null;
            for (int i = 0; ; i++)
                try { rep = Post(port, "cmd", Json.Flat(Json.Obj("cmd", cmd, "args", args, "js", js))); break; }
                catch (Exception e) { if (i > 60 || e.Message.IndexOf("not open") < 0) throw; Thread.Sleep(250); }
            var o = (JObj)Json.Parse(rep);
            if (o.Str("error") != null) { Console.Error.WriteLine(o.Str("error")); return 1; }
            string png = o.Str("png");
            if (png != null)
            {
                string f = Path.GetFullPath(a.Length > 1 && !a[1].StartsWith("--") ? a[1] : Path.Combine(root, ".tandem", "shot.png"));
                File.WriteAllBytes(f, Convert.FromBase64String(png.Substring(png.IndexOf(',') + 1))); Console.WriteLine(f);
            }
            if (o.Has("text")) Console.WriteLine(o.Str("text") ?? Json.Pretty(o["text"]));
            return 0;
        }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }

    static string SetName(Sync g, string[] a) { return g.Enable(true, string.Join(" ", a.Skip(1).ToArray())); }
}
