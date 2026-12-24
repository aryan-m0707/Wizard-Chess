# Run from the extracted preview folder. Use the same ADB installation you used for USB.
param([string]$Adb = 'adb.exe', [switch]$Rooms)
$ErrorActionPreference = 'Stop'
function Read-PhoneEndpoint([string]$Message) {
    $endpoint = (Read-Host $Message).Trim()
    if ($endpoint -notmatch '^(\d{1,3}\.){3}\d{1,3}:\d{1,5}$') { throw 'Expected an IPv4 address and port' }
    return $endpoint
}
function Invoke-PhoneAdb {
    & $Adb @args
    if ($LASTEXITCODE -ne 0) { throw 'ADB failed. Check Wireless debugging and the displayed port.' }
}
if ((Read-Host 'Pair a new phone? [y/N]') -eq 'y') {
    $pair = Read-PhoneEndpoint 'Open Pair device with pairing code. Enter the pairing IP:port'
    Invoke-PhoneAdb pair $pair
}
$device = Read-PhoneEndpoint 'Return to Wireless debugging. Enter its main IP:port'
Invoke-PhoneAdb connect $device
Invoke-PhoneAdb -s $device get-state
Invoke-PhoneAdb -s $device reverse tcp:4185 tcp:4185
if ($Rooms) { Invoke-PhoneAdb -s $device reverse tcp:8787 tcp:8787 }
Write-Host 'With Start-AR.cmd running, open http://127.0.0.1:4185 on the phone.'
Write-Host "When done, turn off Wireless debugging. To disconnect now use adb disconnect $device"
