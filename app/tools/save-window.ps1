# Presses the buttons of the real Save window of a test copy of CubeForge, found by its process id only, without mouse or keyboard.
# Usage: save-window.ps1 <process id> <cancel|save> [path]
param([int]$Id, [string]$What, [string]$Path)
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each e, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder t, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, StringBuilder t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, string t);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, int m, IntPtr a, IntPtr b);
  public static string Class(IntPtr w) { var t = new StringBuilder(200); GetClassName(w, t, 200); return t.ToString(); }
  public static string Text(IntPtr w) { var t = new StringBuilder(2000); SendMessage(w, 13, (IntPtr)2000, t); return t.ToString(); }
  public static void Write(IntPtr w, string t) { SendMessage(w, 12, IntPtr.Zero, t); }
  public static void Press(IntPtr dialog, int button) { PostMessage(dialog, 0x111, (IntPtr)button, IntPtr.Zero); }
  public static IntPtr Dialog(int id) { IntPtr found = IntPtr.Zero; EnumWindows((w, l) => { int p; GetWindowThreadProcessId(w, out p); if (p == id && IsWindowVisible(w) && Class(w) == "#32770") { found = w; return false; } return true; }, IntPtr.Zero); return found; }
  public static List<IntPtr> Inside(IntPtr d) { var all = new List<IntPtr>(); EnumChildWindows(d, (w, l) => { if (IsWindowVisible(w)) all.Add(w); return true; }, IntPtr.Zero); return all; }
}
'@
$dialog = [IntPtr]::Zero
for ($i = 0; $i -lt 60 -and $dialog -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 150; $dialog = [W]::Dialog($Id) }
if ($dialog -eq [IntPtr]::Zero) { 'no window'; exit 1 }
Start-Sleep -Milliseconds 700
$all = [W]::Inside($dialog)
$name = $all | Where-Object { [W]::Class($_) -eq 'Edit' } | Select-Object -First 1
$kind = $all | Where-Object { [W]::Class($_) -eq 'ComboBox' } | ForEach-Object { [W]::Text($_) }
$place = $all | ForEach-Object { [W]::Text($_) } | Where-Object { $_ -match '^Address: ' }
"$([W]::Text($dialog)) | $([W]::Text($name)) | $($kind -join ' / ') | $place"
if ($Path) { [W]::Write($name, $Path) }
[W]::Press($dialog, $(if ($What -eq 'cancel') { 2 } else { 1 }))
