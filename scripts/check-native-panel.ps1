param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing,UIAutomationClient,UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CavalryWindowCheck {
 delegate bool EnumProc(IntPtr h,IntPtr p);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback,IntPtr p);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,System.Text.StringBuilder text,int size);
 public static IntPtr Find(int pid){IntPtr found=IntPtr.Zero;EnumWindows((h,p)=>{uint id;GetWindowThreadProcessId(h,out id);var title=new System.Text.StringBuilder(256);GetWindowText(h,title,256);if(id==pid&&title.ToString()=="Cavalry Desktop"){found=h;return false;}return true;},IntPtr.Zero);return found;}
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
}
"@
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('cavalry-panel-check-'+[guid]::NewGuid().ToString('N'))
$oldData=$env:CAVALRY_DESKTOP_DATA_DIR
$panel=$null
try {
 $env:CAVALRY_DESKTOP_DATA_DIR=Join-Path $fixture 'workspace'
 $panel=Start-Process -FilePath (Resolve-Path -LiteralPath $Executable).Path -WindowStyle Hidden -PassThru
 $deadline=(Get-Date).AddSeconds(25)
 $found=$false
 while((Get-Date)-lt $deadline) {
  $panel.Refresh()
  if($panel.HasExited){throw 'Native panel exited prematurely.'}
  $windowHandle=[CavalryWindowCheck]::Find($panel.Id)
  if($windowHandle-ne [IntPtr]::Zero){
   $window=[System.Windows.Automation.AutomationElement]::FromHandle($windowHandle)
   $items=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   $labels=@($items | ForEach-Object { $_.Current.Name })
   if($labels -contains 'Sign in on your Cavalry website'){$found=$true;break}
  }
  Start-Sleep -Milliseconds 200
 }
 if(!$found){throw ('Native panel did not reach login: '+($labels -join ', '))}
 $rect=New-Object CavalryWindowCheck+RECT
 [CavalryWindowCheck]::GetWindowRect($windowHandle,[ref]$rect) | Out-Null
 $bitmap=New-Object Drawing.Bitmap(($rect.Right-$rect.Left),($rect.Bottom-$rect.Top))
 $graphics=[Drawing.Graphics]::FromImage($bitmap)
 $dc=$graphics.GetHdc()
 try { [CavalryWindowCheck]::PrintWindow($windowHandle,$dc,2) | Out-Null } finally { $graphics.ReleaseHdc($dc) }
 New-Item -ItemType Directory -Force -Path 'test-results' | Out-Null
 $bitmap.Save((Join-Path (Get-Location) 'test-results\native-panel.png'))
 $graphics.Dispose();$bitmap.Dispose()
 $helper=Start-Process -FilePath (Resolve-Path -LiteralPath $Executable).Path -ArgumentList '--shutdown-for-setup' -WindowStyle Hidden -PassThru
 if(!$helper.WaitForExit(20000)){throw 'Shutdown helper timed out.'}
 if($helper.ExitCode-ne 0){throw 'Shutdown helper failed.'}
 if(!$panel.WaitForExit(10000)){throw 'Native panel did not stop.'}
 if($panel.ExitCode-ne 0){throw 'Native panel exited with error.'}
 Write-Output 'PASS: native window, external-login state, isolated single-instance shutdown.'
} finally {
 if($panel -and !$panel.HasExited){$panel.Kill();$panel.WaitForExit()}
 $env:CAVALRY_DESKTOP_DATA_DIR=$oldData
 $resolved=[IO.Path]::GetFullPath($fixture)
 $safePrefix=Join-Path ([IO.Path]::GetTempPath()) 'cavalry-panel-check-'
 if(!$resolved.StartsWith($safePrefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup.'}
 if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
