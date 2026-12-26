// The Tandem window: a normal Windows program window. Microsoft's WebView2 component draws the editor inside it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class App : Form
{
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int what, ref int v, int size);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static App main; static readonly object gate = new object(); static CoreWebView2Environment env;
    readonly WebView2 web = new WebView2(); readonly string root, url; readonly Action closed; bool leaving; Rectangle normal; FormWindowState was;
    string Spot { get { return Path.Combine(root, ".tandem", "window.txt"); } }

    /// Opens the window, or brings the open one to the front. Throws when this PC has no WebView2.
    public static void Open(string root, string url, Action closed)
    {
        lock (gate)
        {
            if (main != null) { main.BeginInvoke(new Action(() => { if (main.WindowState == FormWindowState.Minimized) main.WindowState = FormWindowState.Normal; main.Activate(); })); return; }
            CoreWebView2Environment.GetAvailableBrowserVersionString();
            var ready = new ManualResetEvent(false);
            var t = new Thread(() =>
            {
                try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch { } }
                Application.EnableVisualStyles(); main = new App(root, url, closed); main.Shown += (s, e) => ready.Set(); Application.Run(main); main = null;
            }) { IsBackground = true };
            t.SetApartmentState(ApartmentState.STA); t.Start(); ready.WaitOne(8000);
        }
    }

    App(string root, string url, Action closed)
    {
        this.root = root; this.url = url; this.closed = closed; Text = "Tandem"; BackColor = Color.FromArgb(14, 14, 15); MinimumSize = new Size(640, 420); StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        var a = Screen.PrimaryScreen.WorkingArea; Size = new Size(Math.Min(a.Width, a.Width * 88 / 100), Math.Min(a.Height, a.Height * 90 / 100));
        if (closed != null)
            try
            {
                var v = File.ReadAllText(Spot).Split(' ').Select(int.Parse).ToArray(); var r = new Rectangle(v[0], v[1], v[2], v[3]);
                if (Screen.AllScreens.Any(s => { var c = Rectangle.Intersect(s.WorkingArea, r); return c.Width > 200 && c.Height > 100; })) { StartPosition = FormStartPosition.Manual; Bounds = r; }
                if (v[4] == 1) WindowState = FormWindowState.Maximized;
            }
            catch { }
        web.Dock = DockStyle.Fill; web.DefaultBackgroundColor = BackColor; Controls.Add(web); Load += Begin;
        FormClosing += (s, e) =>
        {
            if (leaving) return; if (closed != null) Remember(); if (e.CloseReason == CloseReason.WindowsShutDown) return;
            e.Cancel = true; leaving = true; Hide(); var t = new System.Windows.Forms.Timer { Interval = 700 }; t.Tick += (x, y) => { t.Stop(); Close(); }; t.Start(); // the last change is still being saved
        };
        FormClosed += (s, e) => { web.Dispose(); if (closed != null) closed(); };
    }

    void Remember()
    {
        try { var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; Directory.CreateDirectory(Path.GetDirectoryName(Spot)); File.WriteAllText(Spot, b.X + " " + b.Y + " " + b.Width + " " + b.Height + " " + (WindowState == FormWindowState.Maximized ? 1 : 0)); } catch { }
    }
    /// Before an update restarts the program.
    public static void KeepPlace() { var m = main; if (m != null) try { m.Invoke(new Action(m.Remember)); } catch { } }

    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); int on = 1; try { DwmSetWindowAttribute(Handle, 20, ref on, 4); } catch { } }

    async void Begin(object o, EventArgs args)
    {
        try
        {
            if (env == null) env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(root, ".tandem", "app"), new CoreWebView2EnvironmentOptions(
                "--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required --force_high_performance_gpu --disable-features=Translate,CalculateNativeWinOcclusion"));
            for (int i = 0; ; i++) // right after an update the old window may still hold the files
            {
                bool ok = false; try { await web.EnsureCoreWebView2Async(env); ok = true; } catch { if (i > 12) throw; }
                if (ok) break; await System.Threading.Tasks.Task.Delay(400);
            }
            var c = web.CoreWebView2; var s = c.Settings;
            s.AreBrowserAcceleratorKeysEnabled = false; s.AreDefaultContextMenusEnabled = false; s.IsStatusBarEnabled = false; s.IsZoomControlEnabled = false; s.IsSwipeNavigationEnabled = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.AreDefaultScriptDialogsEnabled = false;
            c.DocumentTitleChanged += (x, y) => { Text = c.DocumentTitle; };
            c.ScriptDialogOpening += (x, y) =>
            {
                var d = y.GetDeferral(); BeginInvoke(new Action(() => { using (d) { bool ask = y.Kind == CoreWebView2ScriptDialogKind.Confirm; if (y.Kind == CoreWebView2ScriptDialogKind.Beforeunload || MessageBox.Show(this, y.Message, "Tandem", ask ? MessageBoxButtons.OKCancel : MessageBoxButtons.OK) == DialogResult.OK) y.Accept(); } }));
            };
            c.NewWindowRequested += (x, y) =>
            {
                y.Handled = true; var u = new Uri(y.Uri);
                if (u.Host == "localhost") new App(root, y.Uri, null).Show(); else if (u.Scheme == "https" || u.Scheme == "http") Process.Start(y.Uri);
            };
            c.NavigationStarting += (x, y) => { var u = new Uri(y.Uri); if (u.Host != "localhost") { y.Cancel = true; if (u.Scheme == "https") Process.Start(y.Uri); } };
            c.ContainsFullScreenElementChanged += (x, y) =>
            {
                if (c.ContainsFullScreenElement) { was = WindowState; normal = Bounds; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; Bounds = Screen.FromControl(this).Bounds; }
                else { FormBorderStyle = FormBorderStyle.Sizable; Bounds = normal; WindowState = was; }
            };
            c.ProcessFailed += (x, y) => { if (y.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) try { c.Reload(); } catch { } };
            web.Source = new Uri(url); web.Focus();
        }
        catch (Exception e) { MessageBox.Show(this, "The Tandem window could not start.\n" + e.Message, "Tandem"); leaving = true; Close(); }
    }
}
