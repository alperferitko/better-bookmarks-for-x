# Registers (or removes) the hourly Windows scheduled task that runs scripts\watch\run.ps1.
#   powershell -ExecutionPolicy Bypass -File scripts\watch\register-task.ps1              register (or update)
#   powershell -ExecutionPolicy Bypass -File scripts\watch\register-task.ps1 -NoCanary    logged-out check only, no browser window
#   powershell -ExecutionPolicy Bypass -File scripts\watch\register-task.ps1 -Unregister  remove it
# The task runs as you, only while you are signed in to Windows (so its notifications reach you),
# and starts a missed run as soon as it can. Run this again after moving the project folder.
# Keep this file ASCII: Windows PowerShell 5.1 reads it as ANSI.
param(
  [switch]$Unregister,
  [switch]$NoCanary,
  [string]$TaskName = 'Better Bookmarks X watch'
)

if ($Unregister) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "Removed the task '$TaskName'."
  return
}

$node = (Get-Command node -ErrorAction Stop).Source
$run = Join-Path $PSScriptRoot 'run.ps1'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$run`" -Node `"$node`""
if ($NoCanary) { $arguments += ' -NoCanary' }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $repo
# Repeats every hour with no end date.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'Hourly early warning for x.com changes that break Better Bookmarks for X (scripts\watch).' -Force | Out-Null
Write-Output "Registered '$TaskName': every hour from $((Get-Date).AddMinutes(2).ToString('HH:mm')), as $user."
Write-Output "Runs: powershell.exe $arguments"
Write-Output "Log: $(Join-Path $PSScriptRoot '.state\watch.log')"
