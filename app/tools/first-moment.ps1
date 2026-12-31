# Starts the app and reads the color of three empty spots of its window from the first moment it shows. Then it looks at strips along
# its right and bottom edge while it quickly gets bigger and smaller, once for every refresh of the screen. A magenta sheet lies behind
# it, because Windows fades new windows in. So a mix with magenta is Windows, and anything else is the app.
# Usage: first-moment.ps1 -Exe <CubeForge.exe> -Out <file>, with CUBEFORGE_DATA set to a test folder
param([string]$Exe, [string]$Out)
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Runtime.InteropServices; using System.Threading;
public static class FirstMoment {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr dc, int x, int y);
  [DllImport("dwmapi.dll")] static extern int DwmFlush();
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  static IntPtr Find(int pid) { IntPtr found = IntPtr.Zero; EnumWindows((h, p) => { uint o; GetWindowThreadProcessId(h, out o); R r; if (o == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && r.Rt - r.L > 500) { found = h; return false; } return true; }, IntPtr.Zero); return found; }
  static string Spot(IntPtr dc, int x, int y) { uint c = GetPixel(dc, x, y); return "[" + (c & 255) + "," + ((c >> 8) & 255) + "," + ((c >> 16) & 255) + "]"; }
  /* How much of a strip is dark, light, white or the sheet, in percent. Text and stickers are in there too, but never much. */
  static string Strip(int x, int y, int w, int h) {
    using (var b = new Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format32bppRgb)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(x, y, 0, 0, new Size(w, h));
      var d = b.LockBits(new Rectangle(0, 0, w, h), System.Drawing.Imaging.ImageLockMode.ReadOnly, b.PixelFormat); var all = new byte[d.Stride * h]; Marshal.Copy(d.Scan0, all, 0, all.Length); b.UnlockBits(d); int dark = 0, light = 0, white = 0, sheet = 0;
      for (int i = 0; i < all.Length; i += 4) { int bl = all[i], gr = all[i + 1], re = all[i + 2]; if (re > 240 && bl > 240 && gr < 20) sheet++; else if (re > 250 && gr > 250 && bl > 250) white++; else if (Math.Max(re, Math.Max(gr, bl)) <= 60) dark++; else if (Math.Min(re, Math.Min(gr, bl)) >= 170) light++; }
      int n = w * h; return "[" + dark * 100 / n + "," + light * 100 / n + "," + white * 100 / n + "," + sheet * 100 / n + "]"; } }
  public static string Run(string exe) {
    SetProcessDPIAware(); var sheet = new System.Windows.Forms.Form { FormBorderStyle = System.Windows.Forms.FormBorderStyle.None, BackColor = Color.Magenta, ShowInTaskbar = false, StartPosition = System.Windows.Forms.FormStartPosition.Manual, Bounds = new Rectangle(0, 0, 1910, 1060) };
    sheet.Show(); System.Windows.Forms.Application.DoEvents(); Thread.Sleep(400); System.Windows.Forms.Application.DoEvents(); var dc = GetDC(IntPtr.Zero); var start = new ProcessStartInfo(exe) { UseShellExecute = false }; var app = Process.Start(start); var clock = Stopwatch.StartNew(); IntPtr h = IntPtr.Zero;
    while (h == IntPtr.Zero && clock.ElapsedMilliseconds < 15000) h = Find(app.Id);
    long shown = clock.ElapsedMilliseconds; var opening = new List<string>(); R r; GetWindowRect(h, out r); string last = "";
    while (clock.ElapsedMilliseconds < shown + 3000) { string key = Spot(dc, r.L + 700, r.T + 22) + "," + Spot(dc, r.L + 48, r.T + 480) + "," + Spot(dc, r.L + 48, r.T + 560); if (key != last) opening.Add("[" + (clock.ElapsedMilliseconds - shown) + "," + key + "]"); last = key; }
    var sizing = new List<string>();
    for (int round = 0; round < 3; round++) for (int i = 0; i <= 40; i++) { int w = 1120 + (i <= 20 ? i : 40 - i) * 38, t = 720 + (i <= 20 ? i : 40 - i) * 16; SetWindowPos(h, IntPtr.Zero, 0, 0, w, t, 0x16);
      for (int k = 0; k < 2; k++) { DwmFlush(); string s = "[" + Strip(w - 70, 10, 60, t - 30) + "," + Strip(20, t - 50, w - 40, 40) + "]"; sizing.Add(s); } }
    sheet.Close(); return "{\"pid\":" + app.Id + ",\"shown\":" + shown + ",\"opening\":[" + string.Join(",", opening) + "],\"sizing\":[" + string.Join(",", sizing) + "]}";
  }
}
'@
# Into a file: the app would keep the output of this script open.
[IO.File]::WriteAllText($Out, [FirstMoment]::Run($Exe))
