# Presses the buttons of a setup window and takes pictures of its pages. Load it with ". tools\setup-robot.ps1".
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text;
public static class Robot {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, StringBuilder l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, int f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  struct RECT { public int L, T, R, B; }
  public class Item { public IntPtr H; public string Class, Text; public bool Enabled; }
  static string TextOf(IntPtr h) { var s = new StringBuilder(4000); SendMessage(h, 0x0D, (IntPtr)4000, s); return s.ToString(); }
  static string ClassOf(IntPtr h) { var s = new StringBuilder(200); GetClassName(h, s, 200); return s.ToString(); }
  /** The dialogs of these programs, the newest first: a message box comes before the window under it. */
  public static List<Item> Windows(int[] pids) { var r = new List<Item>(); var set = new HashSet<int>(pids); EnumWindows((h, l) => { int p; GetWindowThreadProcessId(h, out p); if (set.Contains(p) && IsWindowVisible(h) && ClassOf(h) == "#32770") r.Add(new Item { H = h, Class = "#32770", Text = TextOf(h) }); return true; }, IntPtr.Zero); return r; }
  public static List<Item> Parts(IntPtr w) { var r = new List<Item>(); EnumChildWindows(w, (h, l) => { if (IsWindowVisible(h)) r.Add(new Item { H = h, Class = ClassOf(h), Text = TextOf(h), Enabled = IsWindowEnabled(h) }); return true; }, IntPtr.Zero); return r; }
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int n);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  /** Tells the dialog itself that the button was pressed. A pretended mouse click gets lost when the window isn't in front. */
  public static void Click(IntPtr h) { if ((GetWindowLong(h, -16) & 0xF) == 3) SendMessage(h, 0xF1, (IntPtr)(Ticked(h) ? 0 : 1), IntPtr.Zero); PostMessage(GetParent(h), 0x111, (IntPtr)(GetWindowLong(h, -12) & 0xFFFF), h); }
  public static bool Ticked(IntPtr h) { return (int)SendMessage(h, 0xF0, IntPtr.Zero, IntPtr.Zero) == 1; }
  public static void Type(IntPtr h, string s) { SendMessage(h, 0x0C, IntPtr.Zero, s); }
  public static void Picture(IntPtr h, string file) { RECT r; GetWindowRect(h, out r); using (var b = new Bitmap(r.R - r.L, r.B - r.T)) { using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); } b.Save(file, ImageFormat.Png); } }
}
'@
[void][Robot]::SetProcessDPIAware()
$script:Setup = $null; $script:Pictures = '.'
function Get-SetupIds { # the setup itself, and an uninstaller that goes on as a copy of itself
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId; $ids = @($script:Setup.Id); do { $n = $ids.Count; $ids += $all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { [int]$_.ProcessId } } while ($ids.Count -gt $n); [int[]]$ids }
function Start-Setup([string]$file, [string[]]$arguments = @()) { $script:Setup = if ($arguments) { Start-Process $file -ArgumentList $arguments -PassThru } else { Start-Process $file -PassThru } }
function Get-Top { [Robot]::Windows((Get-SetupIds)) | Select-Object -First 1 }
function Get-Texts { $top = Get-Top; if ($top) { @($top.Text) + ([Robot]::Parts($top.H) | Where-Object { $_.Text.Trim() } | ForEach-Object { $_.Text }) -join ' | ' } }
# Waits until the window in front shows this text.
function Wait-Text([string]$pattern, [int]$seconds = 60) { $end = (Get-Date).AddSeconds($seconds); while ((Get-Date) -lt $end) { $t = Get-Texts; if ($t -match $pattern) { return $t }; Start-Sleep -Milliseconds 150 }; throw "Waited too long for '$pattern'. It shows: $(Get-Texts)" }
function Get-Part([string]$pattern) { $top = Get-Top; if ($top) { [Robot]::Parts($top.H) | Where-Object { ($_.Text -replace '&', '') -match $pattern } | Sort-Object { $_.Class -eq 'Button' } | Select-Object -Last 1 } }
function Push-Button([string]$pattern) { $end = (Get-Date).AddSeconds(20); do { $b = [Robot]::Parts((Get-Top).H) | Where-Object { $_.Class -eq 'Button' -and $_.Enabled -and ($_.Text -replace '&', '') -match $pattern } | Select-Object -Last 1; if ($b) { [Robot]::Click($b.H); Start-Sleep -Milliseconds 350; return }; Start-Sleep -Milliseconds 150 } while ((Get-Date) -lt $end); throw "No button '$pattern' in: $(Get-Texts)" }
function Save-Picture([string]$name) { Start-Sleep -Milliseconds 250; [Robot]::Picture((Get-Top).H, (Join-Path $script:Pictures "$name.png")) }
function Set-Folder([string]$folder) { $edit = [Robot]::Parts((Get-Top).H) | Where-Object Class -eq 'Edit' | Select-Object -First 1; [Robot]::Type($edit.H, $folder); Start-Sleep -Milliseconds 200 }
