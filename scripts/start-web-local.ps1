$ErrorActionPreference = "Stop"
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
Set-Location (Resolve-Path "$PSScriptRoot\..")
& "C:\Program Files\nodejs\npm.cmd" run dev --workspace "@jms/web"
