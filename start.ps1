# One-command start (Windows): builds frontend, installs backend deps, runs server.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "==> Building frontend..."
Push-Location frontend
if (-not (Test-Path node_modules)) { npm.cmd install }
npm.cmd run build
Pop-Location

Write-Host "==> Installing backend deps..."
Push-Location backend
python -m pip install -r requirements.txt

Write-Host "==> Starting server on http://0.0.0.0:8080 ..."
python -m uvicorn app.main:app --host 0.0.0.0 --port 8080
