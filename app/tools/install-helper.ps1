# The one program of the install test that runs with admin rights. It waits for lists of simple actions and can do nothing else:
# start one of the setup files it was given or the uninstaller of what they installed, press buttons, read texts, take pictures.
# Usage (as admin): install-helper.ps1 <folder for the lists> <folder with the setup files> <folder for pictures>
param([string]$Lists, [string]$Setups, [string]$PictureFolder)
$ErrorActionPreference = 'Stop'; . "$PSScriptRoot\setup-robot.ps1"; $script:Pictures = $PictureFolder
# Only these files, and only as they are now. The real CubeForge that is installed on this PC is never one of them.
$known = @{}; Get-ChildItem $Setups -Filter 'CubeForge Test_*-setup.exe' | ForEach-Object { $known[$_.Name] = (Get-FileHash $_.FullName).Hash }
$env:CUBEFORGE_DATA = $null; $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')
function Find-Uninstaller([string]$product) { if ($product -ne 'CubeForge Test') { throw 'Only the test product' }; $key = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$product"; $file = (Get-ItemProperty $key).UninstallString.Trim('"'); if ((Split-Path $file -Leaf) -ne 'uninstall.exe') { throw 'Not ours' }; $file }
function Invoke-Action([string[]]$a) {
  switch ($a[0]) {
    'setup' { $file = Join-Path $Setups $a[1]; if (-not $known.ContainsKey($a[1])) { throw 'Not one of ours' }; if ($known[$a[1]] -ne (Get-FileHash $file).Hash) { throw "$($a[1]) is not the file from the start" }; $rest = @($a | Select-Object -Skip 2); if ($rest | Where-Object { $_ -notmatch '^/(S|NS|P)$|^/D=' }) { throw 'Unknown argument' }; Start-Setup $file $rest; "started $($a[1]) $rest" }
    'uninstall' { $file = Find-Uninstaller $a[1]; if ($a.Count -gt 2 -and $a[2] -ne '/S') { throw 'Unknown argument' }; Start-Setup $file @($a | Select-Object -Skip 2); "started $file" }
    'wait' { Wait-Text $a[1] ([int]$(if ($a.Count -gt 2) { $a[2] } else { 60 })) }
    'push' { if ($a[1] -match 'Yes' -and (Get-Texts) -match 'Really delete' -and (Get-Texts) -notmatch 'CubeForge Test') { throw 'Never the real data' }
      # The installer would start the app without the test folder, so with the real data. This box is always unticked before Finish.
      $run = Get-Part '^Run CubeForge'
      if ($a[1] -match 'Finish') { if (-not $run) { throw 'Finish is only pressed when the Run box can be seen' }; if ([Robot]::Ticked($run.H)) { [Robot]::Click($run.H); Start-Sleep -Milliseconds 400 }; if ([Robot]::Ticked($run.H)) { throw 'The Run box is still ticked' }; Save-Picture 'last page, Run is unticked' }
      Push-Button $a[1]; "pushed $($a[1])$(if ($run) { ', Run was unticked' })" }
    'click' { $p = Get-Part $a[1]; if (-not $p) { throw "No '$($a[1])'" }; if ($p.Text -match 'Delete my solves' -and (Get-Texts) -notmatch 'Roaming\\CubeForge Test') { throw 'Never the real data' }; [Robot]::Click($p.H); Start-Sleep -Milliseconds 300; "clicked, ticked now: $([Robot]::Ticked($p.H))" }
    'ticked' { $p = Get-Part $a[1]; if ($p) { "ticked: $([Robot]::Ticked($p.H)), can be pressed: $($p.Enabled)" } else { 'not there' } }
    'folder' { Set-Folder $a[1]; "folder $($a[1])" }
    'picture' { Save-Picture $a[1]; "picture $($a[1])" }
    'texts' { Get-Texts }
    'ended' { $seconds = [int]$(if ($a.Count -gt 1) { $a[1] } else { 30 }); $end = (Get-Date).AddSeconds($seconds); while (@(Get-SetupIds | Where-Object { Get-Process -Id $_ -ea 0 }).Count -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }; "ended: $($script:Setup.HasExited), code $($script:Setup.ExitCode)" }
    'leftovers' { $found = Get-Process | Where-Object { $_.Path -and (Split-Path (Split-Path $_.Path)) -eq (Split-Path $Setups.TrimEnd('\')) -and $known.ContainsKey((Split-Path $_.Path -Leaf)) }; $found | ForEach-Object { Stop-Process -Id $_.Id -Force }; "ended $(@($found).Count) setups that were still open" }
    'stop' { Get-SetupIds | ForEach-Object { Stop-Process -Id $_ -Force -ea 0 }; 'stopped the setup' }
    default { throw "Unknown action $($a[0])" }
  }
}
Set-Content "$Lists\ready.txt" "admin: $isAdmin, files: $($known.Keys -join ', ')"
$quiet = Get-Date
while (((Get-Date) - $quiet).TotalMinutes -lt 45) {
  $next = Get-ChildItem $Lists -Filter '*.json' | Sort-Object Name | Select-Object -First 1
  if (-not $next) { Start-Sleep -Milliseconds 200; continue }
  $quiet = Get-Date; $text = Get-Content $next.FullName -Raw -Encoding UTF8; Remove-Item $next.FullName; $out = New-Object Collections.Generic.List[string]
  if ($text -match '^"end"') { break }
  try { foreach ($line in (ConvertFrom-Json $text)) { $t = [Diagnostics.Stopwatch]::StartNew(); $said = Invoke-Action ([string[]]$line); $out.Add("[$($t.ElapsedMilliseconds) ms] $said") } } catch { $out.Add("FAIL $_"); try { Save-Picture "_failed $($next.BaseName)" } catch {} }
  [IO.File]::WriteAllLines("$Lists\$($next.BaseName).part", $out); Move-Item "$Lists\$($next.BaseName).part" "$Lists\$($next.BaseName).done" -Force
}
Set-Content "$Lists\ready.txt" 'gone'
