# Omni-Factory-UI NSIS Build
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Output "=== 构建Omni-Factory-UI (NSIS) ==="
cd "E:\Omni-Factory-UI"
npm run tauri build -- --bundles nsis 2>&1 | Select-Object -Last 40
Write-Output "Done: $LASTEXITCODE"
