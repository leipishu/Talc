param(
    [string]$Theme = 'dark',
    [string]$Out = 'docs/assets/p3a-foundation.png',
    [string]$Vault = '',
    [string]$Open = '',
    [string]$Route = ''
)

$ErrorActionPreference = 'Stop'
$exe = 'D:\talc-target\debug\talc-desktop.exe'
if (-not (Test-Path $exe)) { throw "missing $exe" }

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public struct TalcRect { public int Left; public int Top; public int Right; public int Bottom; }
public class TalcWin32 {
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out TalcRect rect);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out TalcRect rect, int size);
}
"@

$env:TALC_THEME = $Theme
if ($Vault) { $env:TALC_VAULT = $Vault }
if ($Open) { $env:TALC_OPEN = $Open }
if ($Route) { $env:TALC_ROUTE = $Route }
$process = Start-Process -FilePath $exe -PassThru
try {
    Start-Sleep -Seconds 4
    $process.Refresh()
    if ($process.HasExited) { throw "app exited early with $($process.ExitCode)" }

    $handle = $process.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero) { throw 'no main window handle' }

    [TalcWin32]::ShowWindow($handle, 9) | Out-Null
    [TalcWin32]::SetForegroundWindow($handle) | Out-Null
    Start-Sleep -Milliseconds 1200

    $rect = New-Object TalcRect
    if ([TalcWin32]::DwmGetWindowAttribute($handle, 9, [ref]$rect, 16) -ne 0) {
        if (-not [TalcWin32]::GetWindowRect($handle, [ref]$rect)) { throw 'GetWindowRect failed' }
    }

    $width = $rect.Right - $rect.Left
    $height = $rect.Bottom - $rect.Top
    $bitmap = New-Object System.Drawing.Bitmap $width, $height
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size $width, $height))
    $directory = Split-Path -Parent $Out
    if ($directory -and -not (Test-Path $directory)) { New-Item -ItemType Directory -Force $directory | Out-Null }
    $bitmap.Save((Resolve-Path -LiteralPath '.').Path + '\' + $Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
    Write-Output ("captured " + $Theme + " " + $width + "x" + $height + " -> " + $Out)
}
finally {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
    Remove-Item Env:\TALC_THEME -ErrorAction SilentlyContinue
    Remove-Item Env:\TALC_VAULT -ErrorAction SilentlyContinue
    Remove-Item Env:\TALC_OPEN -ErrorAction SilentlyContinue
    Remove-Item Env:\TALC_ROUTE -ErrorAction SilentlyContinue
}
