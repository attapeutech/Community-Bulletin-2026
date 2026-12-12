<#
  Community Bulletin - store screen setup (Windows)

  Run once on the store's TV computer, signed in as the account the TV uses.
  It makes Chrome open the store's screen in full screen (kiosk mode) every
  time Windows starts, and keeps the screen from sleeping.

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

  Leaving kiosk mode while remoted in: press Alt+F4.
  Running it as administrator is best (needed to switch off Chrome's popups);
  without it, the shortcut and sleep settings still work.
#>
param(
  [string]$Slug,
  [switch]$StartNow,
  [string]$NightlyRestart,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$ShortcutName = 'Community Bulletin Screen.lnk'
$TaskName     = 'Community Bulletin nightly restart'
$Startup      = [Environment]::GetFolderPath('Startup')
$ShortcutPath = Join-Path $Startup $ShortcutName
$LauncherDir  = Join-Path $env:LOCALAPPDATA 'CommunityBulletin'
$LauncherPath = Join-Path $LauncherDir 'start-screen.ps1'

function Say($msg)  { Write-Host "  $msg" }
function Ok($msg)   { Write-Host "  [ok] $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "  [!]  $msg" -ForegroundColor Yellow }

$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
           ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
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

# ---------------------------------------------------------------- uninstall
if ($Uninstall) {
  Write-Host "`nRemoving Community Bulletin screen setup..."
  if (Test-Path $ShortcutPath) { Remove-Item $ShortcutPath -Force; Ok 'Startup shortcut removed' }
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
  Say 'Sleep settings were left as they are. Change them in Settings > System > Power if needed.'
  exit 0
}

# ---------------------------------------------------------------- checks
if (-not $Slug) {
  Write-Host "`nPlease give the store's slug, for example:" -ForegroundColor Yellow
  Write-Host "  powershell -ExecutionPolicy Bypass -File screen-setup.ps1 -Slug shell-gas-station-at-casino-road-1FlIC7`n"
  exit 1
}
$Slug = $Slug.Trim() -replace '^https?://[^/]+/display/', '' -replace '[/?#].*$', ''
if ($Slug -notmatch '^[A-Za-z0-9-]+$') {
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
  Ok 'Screen and computer set to never sleep (when plugged in)'
} catch {
  Warn 'Could not change sleep settings. Set them to "Never" in Settings > System > Power.'
}

# ---------------------------------------------------------------- 5. nightly restart (optional)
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

# ---------------------------------------------------------------- 6. start now (optional)
if ($StartNow) {
  Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 2
  Start-Process -FilePath $Chrome -ArgumentList $ChromeArgs
  Ok 'Screen opened in full screen'
}

Write-Host ''
Write-Host 'Done.' -ForegroundColor Green
Say 'Make sure this computer signs in to Windows by itself after a restart,'
Say 'otherwise the screen will wait at the sign-in page.'
if (-not $StartNow) { Say 'Restart the computer to check that the screen opens in full screen.' }
Say 'To leave full screen while remoted in, press Alt+F4.'
Write-Host ''
