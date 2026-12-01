# Shows a Windows notification (toast). Local only: nothing leaves this computer.
#   powershell -File scripts\watch\notify.ps1 -Title "..." -Message "..." [-OpenPath C:\path\report.txt]
# Clicking the toast opens -OpenPath, when given. Keep this file ASCII: Windows PowerShell 5.1 reads it as ANSI.
param(
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Message,
  [string]$OpenPath
)

function ConvertTo-XmlText([string]$Text) { [System.Security.SecurityElement]::Escape($Text) }

try {
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $launch = ''
  if ($OpenPath) {
    $uri = ([System.Uri](Resolve-Path -LiteralPath $OpenPath).Path).AbsoluteUri
    $launch = " activationType=`"protocol`" launch=`"$(ConvertTo-XmlText $uri)`""
  }
  $xml = "<toast$launch><visual><binding template=`"ToastGeneric`"><text>$(ConvertTo-XmlText $Title)</text><text>$(ConvertTo-XmlText $Message)</text></binding></visual></toast>"
  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
  $doc.LoadXml($xml)
  # Shown under Windows PowerShell's own name, which Windows already knows; no app registration needed.
  $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show((New-Object Windows.UI.Notifications.ToastNotification $doc))
}
catch {
  # No toast (an older Windows, or notifications turned off): a balloon from the tray instead.
  Add-Type -AssemblyName System.Windows.Forms
  $icon = New-Object System.Windows.Forms.NotifyIcon
  $icon.Icon = [System.Drawing.SystemIcons]::Warning
  $icon.Visible = $true
  $icon.ShowBalloonTip(15000, $Title, $Message, [System.Windows.Forms.ToolTipIcon]::Warning)
  Start-Sleep -Seconds 15
  $icon.Dispose()
}
