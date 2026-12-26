# Monitor Win32 de ventana activa + lector de URL de navegadores (UI Automation) + minimizado instantaneo
# Compila C# una sola vez: 500ms de precision, JSON ASCII seguro, cero extensiones de navegador

$ErrorActionPreference = 'SilentlyContinue'

Add-Type -ReferencedAssemblies @('UIAutomationClient', 'UIAutomationTypes') -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class PokoMonitor {
    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const uint GA_ROOT = 2;
    const int SW_MINIMIZE = 6;

    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    static extern bool IsWindow(IntPtr hWnd);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr hObject);

    static volatile bool running = true;

    static readonly HashSet<string> BrowserProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "chrome", "msedge", "brave", "opera", "opera_gx", "vivaldi", "firefox", "arc", "chromium", "waterfox", "zen"
    };

    static string GetProcessNameFast(uint pid) {
        if (pid == 0) return "";
        IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (hProc == IntPtr.Zero) return "";
        try {
            StringBuilder sb = new StringBuilder(1024);
            int size = sb.Capacity;
            if (QueryFullProcessImageName(hProc, 0, sb, ref size) && size > 0) {
                return Path.GetFileNameWithoutExtension(sb.ToString());
            }
        } catch {
        } finally {
            CloseHandle(hProc);
        }
        return "";
    }

    static bool LooksLikeUrl(string val) {
        if (string.IsNullOrWhiteSpace(val)) return false;
        string v = val.Trim();
        if (v.IndexOf(' ') >= 0) return false;
        if (v.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            v.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
            return true;
        }
        // Chrome y Edge omiten "https://" en la barra de direcciones (ej: "x.com/home" o "reddit.com/r/all")
        int dot = v.IndexOf('.');
        if (dot > 0 && dot < v.Length - 1) {
            return true;
        }
        return false;
    }

    static string ExtractValuePattern(AutomationElement el) {
        try {
            object patObj;
            if (el.TryGetCurrentPattern(ValuePattern.Pattern, out patObj)) {
                ValuePattern vp = patObj as ValuePattern;
                if (vp != null) {
                    return vp.Current.Value ?? "";
                }
            }
        } catch {
        }
        return "";
    }

    // Recorrido rapido BFS sobre la barra superior del navegador (saltando el DOM de la pagina)
    static string GetBrowserUrlFast(IntPtr hwnd, string procName) {
        try {
            AutomationElement root = AutomationElement.FromHandle(hwnd);
            if (root == null) return "";

            TreeWalker walker = TreeWalker.ControlViewWalker;
            Queue<KeyValuePair<AutomationElement, int>> queue = new Queue<KeyValuePair<AutomationElement, int>>();
            queue.Enqueue(new KeyValuePair<AutomationElement, int>(root, 0));

            int visited = 0;
            const int MaxNodes = 260;
            const int MaxDepth = 12;
            string fallbackCandidate = "";

            while (queue.Count > 0 && visited < MaxNodes) {
                KeyValuePair<AutomationElement, int> item = queue.Dequeue();
                AutomationElement node = item.Key;
                int depth = item.Value;
                visited++;

                ControlType ct = null;
                try {
                    ct = node.Current.ControlType;
                } catch {
                    continue;
                }

                // Saltar DOM web, pestanas, botones, menus y listas para encontrar la barra de direcciones en <5ms
                if (ct == ControlType.Document ||
                    ct == ControlType.Tab ||
                    ct == ControlType.TabItem ||
                    ct == ControlType.Button ||
                    ct == ControlType.Menu ||
                    ct == ControlType.MenuItem ||
                    ct == ControlType.List ||
                    ct == ControlType.ListItem ||
                    ct == ControlType.Tree ||
                    ct == ControlType.TreeItem ||
                    ct == ControlType.ScrollBar ||
                    ct == ControlType.Image ||
                    ct == ControlType.Text) {
                    continue;
                }

                if (ct == ControlType.Edit) {
                    string val = ExtractValuePattern(node);
                    if (LooksLikeUrl(val)) {
                        return val.Trim();
                    }
                    if (string.IsNullOrEmpty(fallbackCandidate) && !string.IsNullOrWhiteSpace(val)) {
                        string name = "";
                        try { name = (node.Current.Name ?? "").ToLowerInvariant(); } catch {}
                        if (name.Contains("address") || name.Contains("direcci") || name.Contains("url") || name.Contains("search") || name.Contains("b\u00fasqueda")) {
                            fallbackCandidate = val.Trim();
                        }
                    }
                }

                if (depth >= MaxDepth) continue;

                try {
                    AutomationElement child = walker.GetFirstChild(node);
                    while (child != null && visited + queue.Count < MaxNodes) {
                        queue.Enqueue(new KeyValuePair<AutomationElement, int>(child, depth + 1));
                        child = walker.GetNextSibling(child);
                    }
                } catch {
                }
            }

            return fallbackCandidate;
        } catch {
            return "";
        }
    }

    static string EscapeJsonAscii(string s) {
        if (string.IsNullOrEmpty(s)) return "";
        StringBuilder sb = new StringBuilder(s.Length + 16);
        for (int i = 0; i < s.Length; i++) {
            char c = s[i];
            if (c == '\\') sb.Append("\\\\");
            else if (c == '"') sb.Append("\\\"");
            else if (c == '\b') sb.Append("\\b");
            else if (c == '\f') sb.Append("\\f");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 32 || c > 126) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        return sb.ToString();
    }

    static void StdinLoop() {
        try {
            string line;
            while ((line = Console.In.ReadLine()) != null) {
                line = line.Trim();
                if (line.StartsWith("MINIMIZE ")) {
                    long handleVal;
                    if (long.TryParse(line.Substring(9).Trim(), out handleVal) && handleVal != 0) {
                        IntPtr target = new IntPtr(handleVal);
                        if (IsWindow(target)) {
                            ShowWindow(target, SW_MINIMIZE);
                        }
                    }
                } else if (line == "QUIT") {
                    running = false;
                    break;
                }
            }
        } catch {
        }
        running = false;
    }

    public static void Run() {
        Thread reader = new Thread(StdinLoop);
        reader.IsBackground = true;
        reader.Start();

        StringBuilder titleBuf = new StringBuilder(512);
        long cachedHwnd = 0;
        string cachedTitle = "";
        string cachedUrl = "";
        long lastUrlQueryTick = 0;

        while (running) {
            try {
                IntPtr hwnd = GetForegroundWindow();
                if (hwnd != IntPtr.Zero) {
                    IntPtr root = GetAncestor(hwnd, GA_ROOT);
                    if (root != IntPtr.Zero) hwnd = root;

                    titleBuf.Clear();
                    GetWindowText(hwnd, titleBuf, titleBuf.Capacity);
                    string title = titleBuf.ToString();

                    uint pid = 0;
                    GetWindowThreadProcessId(hwnd, out pid);
                    string proc = GetProcessNameFast(pid);

                    string url = "";
                    long hwndVal = hwnd.ToInt64();
                    long nowTick = Environment.TickCount;

                    if (BrowserProcesses.Contains(proc)) {
                        bool sameWindowAndTitle = (hwndVal == cachedHwnd && title == cachedTitle);
                        bool cacheExpired = unchecked(nowTick - lastUrlQueryTick) >= 2500;
                        if (sameWindowAndTitle && !cacheExpired) {
                            url = cachedUrl;
                        } else {
                            url = GetBrowserUrlFast(hwnd, proc);
                            cachedHwnd = hwndVal;
                            cachedTitle = title;
                            cachedUrl = url;
                            lastUrlQueryTick = nowTick;
                        }
                    } else {
                        cachedHwnd = hwndVal;
                        cachedTitle = title;
                        cachedUrl = "";
                    }

                    string json = string.Format(
                        "{{\"hwnd\":{0},\"pid\":{1},\"process\":\"{2}\",\"title\":\"{3}\",\"url\":\"{4}\"}}",
                        hwndVal,
                        pid,
                        EscapeJsonAscii(proc),
                        EscapeJsonAscii(title),
                        EscapeJsonAscii(url)
                    );
                    Console.Out.WriteLine(json);
                    Console.Out.Flush();
                } else {
                    Console.Out.WriteLine("{\"hwnd\":0,\"pid\":0,\"process\":\"\",\"title\":\"\",\"url\":\"\"}");
                    Console.Out.Flush();
                }
            } catch {
            }
            Thread.Sleep(500);
        }
    }
}
"@

[PokoMonitor]::Run()
