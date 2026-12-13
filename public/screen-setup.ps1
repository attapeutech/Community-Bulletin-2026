<#
  Community Bulletin - store screen setup (Windows)

  Run once on the store's TV computer, signed in as the account the TV uses.
  It makes Chrome open the store's screen in full screen (kiosk mode) every
  time Windows starts, keeps the screen from sleeping, switches off Windows
  set-up reminders, tips and OneDrive, and makes Windows sign in by itself
  (it asks for the account's Windows password once if that's off).

  Easiest: copy the ready-made command from the store's page in the dashboard
  (Locations > the store > "Full screen on the store's Windows computer") and
  paste it into PowerShell opened as administrator. It downloads this file
  from https://communitybulletin.com/screen-setup.ps1 and runs it.

  By hand (from the folder this file is in):
    powershell -ExecutionPolicy Bypass -File screen-setup.ps1 -Slug shell-gas-station-at-casino-road-1FlIC7

  Options:
    -Slug <slug>          The end of the store's display address (or the full address).
    -StartNow             Close Chrome and open the screen right away (no restart needed).
    -NightlyRestart 04:00 Restart the computer every night at this time (24h clock).
    -Uninstall            Undo everything this script set up.
    -NewPassword          The TV account's Windows password changed: type the new one
                          so automatic sign-in keeps working. Works on its own, too.

  Leaving kiosk mode while remoted in: press Alt+F4.
  Running it as administrator is best (needed to switch off Chrome's popups);
  without it, the shortcut and sleep settings still work.
#>
param(
  [string]$Slug,
  [switch]$StartNow,
  [string]$NightlyRestart,
  [switch]$Uninstall,
  [switch]$NewPassword
)

$ErrorActionPreference = 'Stop'
$ShortcutName = 'Community Bulletin Screen.lnk'
$TaskName     = 'Community Bulletin nightly restart'
$Startup      = [Environment]::GetFolderPath('Startup')
$ShortcutPath = Join-Path $Startup $ShortcutName
$LauncherDir  = Join-Path $env:LOCALAPPDATA 'CommunityBulletin'
$LauncherPath = Join-Path $LauncherDir 'start-screen.ps1'
$OneDriveSaved     = Join-Path $LauncherDir 'onedrive-startup.txt'   # OneDrive's start-up entry, for -Uninstall
$OneDrivePolicyKey = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\OneDrive'

function Say($msg)  { Write-Host "  $msg" }
function Ok($msg)   { Write-Host "  [ok] $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "  [!]  $msg" -ForegroundColor Yellow }

$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
           ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

# Everything here is set up for the account PowerShell runs as. If PowerShell
# was opened as administrator with a different account's name and password, the
# screen would be set up for that account and wouldn't open on the TV. Stop.
$screenUser = $null
try { $screenUser = (Get-CimInstance Win32_ComputerSystem -ErrorAction Stop).UserName } catch {}
if ($screenUser) {
  $screenName = ($screenUser -split '\\')[-1]
  if ($screenName -ne $env:USERNAME) {
    Write-Host ''
    Write-Host "  Stopped: this PowerShell is running as '$env:USERNAME', but '$screenName' is signed in on the screen." -ForegroundColor Red
    Write-Host '  The screen must be set up for the account the TV uses. Sign in to Windows as that account,' -ForegroundColor Red
    Write-Host '  open PowerShell as administrator from its Start menu (Run as administrator, no other' -ForegroundColor Red
    Write-Host '  account name or password), and run the command again. Nothing was changed.' -ForegroundColor Red
    Write-Host ''
    exit 1
  }
}

# After a restart the screen only opens once Windows is signed in. If automatic
# sign-in is off, the script asks for this account's Windows password (typed
# hidden, checked, never shown or written to a file) and turns it on the way
# netplwiz and Sysinternals Autologon do: the password goes in Windows' protected
# LSA store, not in the registry as text. Enter with no password skips it.
# -Force (from -NewPassword) asks even when automatic sign-in is already on,
# to replace a saved password that no longer matches.
function Set-AutoSignIn([switch]$Force) {
  $script:WinlogonKey = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
  $winlogon = Get-ItemProperty $WinlogonKey -ErrorAction SilentlyContinue
  $autoOn   = $winlogon -and "$($winlogon.AutoAdminLogon)" -eq '1'
  $autoUser = if ($winlogon) { "$($winlogon.DefaultUserName)" } else { '' }

  if (-not $Force -and $autoOn -and $autoUser -and $autoUser -ne $env:USERNAME) {
    Warn "Windows signs in by itself as '$autoUser', not '$env:USERNAME' (the account this was set up for)."
    Warn 'The screen won''t open after a restart. Run this again signed in as that account, or change automatic sign-in.'
  } elseif (-not $Force -and $autoOn) {
    Ok 'Windows signs in by itself after a restart'
  } elseif (-not $IsAdmin) {
    Warn 'Automatic sign-in can only be set in PowerShell opened as administrator. Run this again that way.'
  } else {
    Write-Host ''
    if ($Force) {
      Say "Type the current Windows password for '$env:USERNAME' to update automatic sign-in"
    } else {
      Say "Windows doesn't sign in by itself yet, so after a restart it would wait at the sign-in screen."
      Say "Type the Windows password for '$env:USERNAME' to turn on automatic sign-in"
    }
    Say '(hidden as you type; press Enter with nothing typed if the account has no password).'
    $plain = $null
    for ($try = 1; $try -le 3; $try++) {
      $secure = Read-Host '  Password' -AsSecureString
      $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
      try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
      if (-not $plain) { break }
      $valid = $null
      try {
        Add-Type -AssemblyName System.DirectoryServices.AccountManagement
        $ctx = New-Object System.DirectoryServices.AccountManagement.PrincipalContext('Machine')
        $valid = $ctx.ValidateCredentials($env:USERNAME, $plain)
        $ctx.Dispose()
      } catch {}
      if ($valid -eq $null) {
        # Couldn't check it with Windows: ask twice instead
        $secure2 = Read-Host '  Type it again' -AsSecureString
        $bstr2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure2)
        try { $again = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr2) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr2) }
        $valid = ($again -ceq $plain); $again = $null
      }
      if ($valid) { break }
      Warn "That password isn't right for '$env:USERNAME'. Try again."
      $plain = $null
    }

    if (-not $plain) {
      Warn 'Automatic sign-in not turned on. If Windows stops at the sign-in screen after a restart,'
      Warn 'run this again and type the password.'
    } else {
      try {
        if (-not ('CbAutoSignIn' -as [type])) {
          Add-Type -TypeDefinition @'
  using System;
  using System.Runtime.InteropServices;
  public static class CbAutoSignIn {
    [StructLayout(LayoutKind.Sequential)] struct LsaString { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
    [StructLayout(LayoutKind.Sequential)] struct LsaObjectAttributes { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
    [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr system, ref LsaObjectAttributes attrs, uint access, out IntPtr policy);
    [DllImport("advapi32.dll")] static extern uint LsaStorePrivateData(IntPtr policy, ref LsaString key, ref LsaString data);
    [DllImport("advapi32.dll")] static extern uint LsaStorePrivateData(IntPtr policy, ref LsaString key, IntPtr data);
    [DllImport("advapi32.dll")] static extern uint LsaNtStatusToWinError(uint status);
    [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr policy);
    static LsaString Make(string s) {
      LsaString u = new LsaString();
      u.Buffer = Marshal.StringToHGlobalUni(s);
      u.Length = (ushort)(s.Length * 2);
      u.MaximumLength = (ushort)(s.Length * 2 + 2);
      return u;
    }
    // value null = delete the stored password
    public static void StoreDefaultPassword(string value) {
      LsaObjectAttributes attrs = new LsaObjectAttributes();
      IntPtr policy;
      uint status = LsaOpenPolicy(IntPtr.Zero, ref attrs, 0x000F0FFF, out policy);
      if (status != 0) throw new System.ComponentModel.Win32Exception((int)LsaNtStatusToWinError(status));
      LsaString key = Make("DefaultPassword");
      try {
        if (value == null) {
          LsaStorePrivateData(policy, ref key, IntPtr.Zero);
        } else {
          LsaString data = Make(value);
          try { status = LsaStorePrivateData(policy, ref key, ref data); }
          finally { Marshal.ZeroFreeGlobalAllocUnicode(data.Buffer); }
          if (status != 0) throw new System.ComponentModel.Win32Exception((int)LsaNtStatusToWinError(status));
        }
      } finally {
        Marshal.FreeHGlobal(key.Buffer);
        LsaClose(policy);
      }
    }
  }
'@
        }
        [CbAutoSignIn]::StoreDefaultPassword($plain)
        Set-ItemProperty $WinlogonKey -Name AutoAdminLogon    -Value '1' -Type String
        Set-ItemProperty $WinlogonKey -Name DefaultUserName   -Value $env:USERNAME -Type String
        Set-ItemProperty $WinlogonKey -Name DefaultDomainName -Value $env:COMPUTERNAME -Type String
        # A password left as plain text by an older tool would be used instead; remove it
        try { Remove-ItemProperty $WinlogonKey -Name DefaultPassword -ErrorAction Stop } catch {}
        # Newer Windows 11 can block automatic sign-in (and hides netplwiz's checkbox) without this
        $pwless = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\PasswordLess\Device'
        if (-not (Test-Path $pwless)) { New-Item -Path $pwless -Force | Out-Null }
        Set-ItemProperty $pwless -Name DevicePasswordLessBuildVersion -Value 0 -Type DWord
        Ok "Automatic sign-in turned on for '$env:USERNAME' (password kept in Windows' protected store)"
        $script:SignInSaved = $true
      } catch {
        Warn "Could not turn on automatic sign-in: $($_.Exception.Message)"
        Warn 'Do it by hand: run netplwiz, untick "Users must enter a user name and password", enter the password.'
      } finally {
        $plain = $null
      }
    }
  }
}

$PolicyKey = if ($IsAdmin) { 'HKLM:\SOFTWARE\Policies\Google\Chrome' } else { 'HKCU:\SOFTWARE\Policies\Google\Chrome' }

# Chrome settings that keep popups and background Chrome out of the way.
# BackgroundModeEnabled=0 matters most: if Chrome is already running in the
# background, Windows ignores --kiosk and opens a normal window.
$Policies = @{
  BackgroundModeEnabled      = 0   # don't keep Chrome running after it's closed
  TranslateEnabled           = 0   # no "Translate this page?" bar
  DefaultNotificationsSetting = 2  # no site notification prompts
  PromotionalTabsEnabled     = 0   # no "what's new" tabs after updates
  PasswordManagerEnabled     = 0   # no "save password?" bubbles
  AutofillAddressEnabled     = 0
  AutofillCreditCardEnabled  = 0
}

# Windows screens that would cover the TV after sign-in or an update, for this
# Windows account. The same switches as Settings > System > Notifications >
# Additional settings, plus Windows pop-up notifications.
$CDM = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager'
$WindowsNags = @(
  @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\UserProfileEngagement'; Name = 'ScoobeSystemSettingEnabled' }  # "You're almost done setting up your PC"
  @{ Path = $CDM; Name = 'SubscribedContent-310093Enabled' }  # welcome experience after updates and sign-in
  @{ Path = $CDM; Name = 'SubscribedContent-338389Enabled' }  # tips and suggestions
  @{ Path = $CDM; Name = 'SoftLandingEnabled' }               # tips about Windows features
  @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\PushNotifications'; Name = 'ToastEnabled' }  # pop-up notifications
)

# ---------------------------------------------------------------- uninstall
if ($Uninstall) {
  Write-Host "`nRemoving Community Bulletin screen setup..."
  if (Test-Path $ShortcutPath) { Remove-Item $ShortcutPath -Force; Ok 'Startup shortcut removed' }
  # OneDrive back on (before the folder holding its saved start-up entry is removed)
  try { Remove-ItemProperty -Path $OneDrivePolicyKey -Name DisableFileSyncNGSC -ErrorAction Stop } catch {}
  if (Test-Path $OneDriveSaved) {
    $odRun = (Get-Content $OneDriveSaved -Raw).Trim()
    if ($odRun) { New-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name OneDrive -Value $odRun -PropertyType String -Force | Out-Null }
  }
  Ok 'OneDrive back on (starts at the next sign-in)'
  if (Test-Path $LauncherDir)  { Remove-Item $LauncherDir -Recurse -Force; Ok 'Start-up script removed' }
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false; Ok 'Nightly restart removed'
  }
  foreach ($key in 'HKLM:\SOFTWARE\Policies\Google\Chrome', 'HKCU:\SOFTWARE\Policies\Google\Chrome') {
    if (Test-Path $key) {
      foreach ($name in $Policies.Keys) {
        try { Remove-ItemProperty -Path $key -Name $name -ErrorAction Stop } catch {}
      }
    }
  }
  Ok 'Chrome settings returned to normal (where allowed)'
  foreach ($n in $WindowsNags) {
    try { Remove-ItemProperty -Path $n.Path -Name $n.Name -ErrorAction Stop } catch {}
  }
  Ok 'Windows tips, set-up reminders and notifications back to normal'
  Say 'Sleep and sign-in settings were left as they are. Change them in Settings > System > Power if needed.'
  exit 0
}

# ---------------------------------------------------------------- new password only
# After the TV account's Windows password changes, automatic sign-in still has
# the old one and fails at every restart. -NewPassword on its own replaces it.
if ($NewPassword -and -not $Slug) {
  Write-Host "`nUpdating automatic sign-in for '$env:USERNAME'"
  Set-AutoSignIn -Force
  Write-Host ''
  if (-not $script:SignInSaved) { exit 1 }
  Write-Host 'Done. Restart the computer to check it goes straight to the screen.' -ForegroundColor Green
  Write-Host ''
  exit 0
}

# ---------------------------------------------------------------- checks
if (-not $Slug) {
  Write-Host "`nPlease give the store's slug, for example:" -ForegroundColor Yellow
  Write-Host "  powershell -ExecutionPolicy Bypass -File screen-setup.ps1 -Slug shell-gas-station-at-casino-road-1FlIC7`n"
  exit 1
}
$Slug = $Slug.Trim() -replace '^https?://[^/]+/display/', '' -replace '[/?#].*$', ''
# Slugs end in a random id that can contain _ and - (nanoid)
if ($Slug -notmatch '^[A-Za-z0-9_-]+$') {
  Write-Host "`nThat doesn't look like a store slug: '$Slug'" -ForegroundColor Red
  exit 1
}
$Url = "https://communitybulletin.com/display/$Slug"

if ($NightlyRestart -and $NightlyRestart -notmatch '^([01]?\d|2[0-3]):[0-5]\d$') {
  Write-Host "`n-NightlyRestart needs a time like 04:00" -ForegroundColor Red
  exit 1
}

$Chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $Chrome) {
  Write-Host "`nGoogle Chrome isn't installed on this computer. Install it, then run this again." -ForegroundColor Red
  exit 1
}

Write-Host "`nSetting up the Community Bulletin screen"
Say "Screen: $Url"
Say "Chrome: $Chrome"
if (-not $IsAdmin) { Warn 'Not running as administrator: Chrome popup settings may be skipped.' }
Write-Host ''

# ---------------------------------------------------------------- 1. startup shortcut
$ChromeArgs = @(
  '--kiosk', $Url,
  '--no-first-run',
  '--noerrdialogs',
  '--disable-session-crashed-bubble',
  '--autoplay-policy=no-user-gesture-required'
) -join ' '

# The shortcut runs a small start-up script rather than Chrome itself: right
# after a restart Wi-Fi can take a while to connect, and a screen opened before
# that can stay black. The start-up script waits for communitybulletin.com to
# answer (up to 5 minutes), then opens Chrome in kiosk mode.
$Launcher = @"
# Community Bulletin screen start-up (made by screen-setup.ps1)
`$deadline = (Get-Date).AddMinutes(5)
while ((Get-Date) -lt `$deadline) {
  try {
    `$r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 'https://communitybulletin.com/api/health'
    if (`$r.StatusCode -eq 200) { break }
  } catch {}
  Start-Sleep -Seconds 5
}
Start-Sleep -Seconds 3
# A Chrome already running would make Windows ignore --kiosk
Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Start-Process -FilePath '$Chrome' -ArgumentList '$ChromeArgs'
"@
New-Item -ItemType Directory -Path $LauncherDir -Force | Out-Null
Set-Content -Path $LauncherPath -Value $Launcher -Encoding ASCII
Ok "Start-up script saved: $LauncherPath (waits for the internet, then opens the screen)"

$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($ShortcutPath)
$lnk.TargetPath       = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$lnk.Arguments        = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$LauncherPath`""
$lnk.WorkingDirectory = $LauncherDir
$lnk.WindowStyle      = 7   # minimized, so no window flashes up
$lnk.IconLocation     = "$Chrome,0"
$lnk.Description      = 'Opens the Community Bulletin screen in full screen once the internet is connected'
$lnk.Save()
Ok "Startup shortcut created: $ShortcutPath"

# ---------------------------------------------------------------- 2. stop Chrome starting by itself
# Chrome's "Launch Chrome when Windows starts" adds an entry here. It would
# start a normal Chrome before our shortcut and stop kiosk mode working.
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$removed = 0
$run = Get-ItemProperty -Path $RunKey -ErrorAction SilentlyContinue
if ($run) {
  foreach ($p in $run.PSObject.Properties) {
    if ($p.Name -like 'PS*') { continue }
    if ("$($p.Value)" -match 'chrome\.exe') {
      Remove-ItemProperty -Path $RunKey -Name $p.Name
      $removed++
    }
  }
}
# Other Chrome shortcuts in the Startup folder (e.g. one made by hand earlier).
Get-ChildItem $Startup -Filter *.lnk -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne $ShortcutName } | ForEach-Object {
  $other = $shell.CreateShortcut($_.FullName)
  if ($other.TargetPath -match 'chrome\.exe$') { Remove-Item $_.FullName -Force; $removed++ }
}
if ($removed) { Ok "Removed $removed other Chrome start-up entr$(if ($removed -eq 1) {'y'} else {'ies'})" }
else          { Ok 'No other Chrome start-up entries found' }

# ---------------------------------------------------------------- 3. Chrome popups
try {
  if (-not (Test-Path $PolicyKey)) { New-Item -Path $PolicyKey -Force | Out-Null }
  foreach ($name in $Policies.Keys) {
    New-ItemProperty -Path $PolicyKey -Name $name -Value $Policies[$name] -PropertyType DWord -Force | Out-Null
  }
  Ok 'Chrome background mode and popups switched off'
} catch {
  Warn 'Could not change Chrome settings (run as administrator to fix). In Chrome, turn off'
  Warn 'Settings > System > "Continue running background apps when Google Chrome is closed".'
}

# ---------------------------------------------------------------- 4. never sleep
try {
  & powercfg /change monitor-timeout-ac 0  | Out-Null
  & powercfg /change standby-timeout-ac 0  | Out-Null
  & powercfg /change hibernate-timeout-ac 0 | Out-Null
  # Don't ask for the password when the screen wakes up
  & powercfg /setacvalueindex SCHEME_CURRENT SUB_NONE CONSOLELOCK 0 | Out-Null
  & powercfg /setactive SCHEME_CURRENT | Out-Null
  Ok 'Screen and computer set to never sleep (when plugged in)'
} catch {
  Warn 'Could not change sleep settings. Set them to "Never" in Settings > System > Power.'
}

# ---------------------------------------------------------------- 5. Windows reminders and tips
try {
  foreach ($n in $WindowsNags) {
    if (-not (Test-Path $n.Path)) { New-Item -Path $n.Path -Force | Out-Null }
    New-ItemProperty -Path $n.Path -Name $n.Name -Value 0 -PropertyType DWord -Force | Out-Null
  }
  Ok 'Windows "finish setting up your PC" reminders, tips and notifications switched off'
} catch {
  Warn 'Could not switch off Windows reminders. In Settings > System > Notifications, turn off'
  Warn 'notifications, and under Additional settings untick all three boxes.'
}

# ---------------------------------------------------------------- 5b. OneDrive
# OneDrive's own pop-ups ("Turn On Windows Backup") aren't Windows notifications,
# so it's stopped from starting at sign-in and closed. Files already in OneDrive
# stay in the account online. The start-up entry is saved so -Uninstall can put
# it back; the policy stops OneDrive running again after Windows updates.
$odSaved = $false
$odRun = (Get-ItemProperty -Path $RunKey -ErrorAction SilentlyContinue).OneDrive
if ($odRun) {
  Set-Content -Path $OneDriveSaved -Value $odRun -Encoding ASCII
  Remove-ItemProperty -Path $RunKey -Name OneDrive
  $odSaved = $true
}
Get-Process OneDrive -ErrorAction SilentlyContinue | Stop-Process -Force
$odPolicy = $false
if ($IsAdmin) {
  try {
    if (-not (Test-Path $OneDrivePolicyKey)) { New-Item -Path $OneDrivePolicyKey -Force | Out-Null }
    New-ItemProperty -Path $OneDrivePolicyKey -Name DisableFileSyncNGSC -Value 1 -PropertyType DWord -Force | Out-Null
    $odPolicy = $true
  } catch {}
}
if ($odPolicy) {
  Ok 'OneDrive switched off (no backup pop-ups; files already in OneDrive stay online)'
} else {
  if ($odSaved) { Ok 'OneDrive no longer starts at sign-in' }
  Warn 'OneDrive could come back after Windows updates (run as administrator to switch it off for good).'
}

# ---------------------------------------------------------------- 6. signs in by itself
Set-AutoSignIn -Force:$NewPassword

# ---------------------------------------------------------------- 7. nightly restart (optional)
if ($NightlyRestart) {
  $action  = New-ScheduledTaskAction -Execute 'shutdown.exe' -Argument '/r /f /t 60 /c "Community Bulletin nightly restart"'
  $trigger = New-ScheduledTaskTrigger -Daily -At $NightlyRestart
  try {
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Force `
      -Description 'Restarts the screen computer nightly so a frozen screen recovers by itself' | Out-Null
    Ok "Computer will restart every night at $NightlyRestart"
  } catch {
    Warn 'Could not set up the nightly restart (try running as administrator).'
  }
}

# ---------------------------------------------------------------- 8. start now (optional)
if ($StartNow) {
  Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 2
  Start-Process -FilePath $Chrome -ArgumentList $ChromeArgs
  Ok 'Screen opened in full screen'
}

Write-Host ''
Write-Host 'Done.' -ForegroundColor Green
if (-not $StartNow) { Say 'Restart the computer to check that the screen opens in full screen.' }
Say 'To leave full screen while remoted in, press Alt+F4.'
Write-Host ''
