# Starts the plan generator, the API server and the web client in separate
# windows. Run from the repository root:
#
#   powershell -ExecutionPolicy Bypass -File .\start-dev.ps1 -WithLocalDb
#
# -WithLocalDb also starts a local MongoDB (npm run db in server/) for
# machines without MongoDB installed.

param([switch]$WithLocalDb)

$root = $PSScriptRoot
$python = Join-Path $root 'python\venv\Scripts\python.exe'

if (-not (Test-Path $python)) {
    Write-Error "Python environment not found at $python - see 'Getting started' in README.md."
    exit 1
}

# first run: create server/.env with a random token secret
$envFile = Join-Path $root 'server\.env'
if (-not (Test-Path $envFile)) {
    $secret = -join ((1..48) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
    (Get-Content (Join-Path $root 'server\.env.example')) -replace '^JWT_SECRET=.*', "JWT_SECRET=$secret" |
        Set-Content -Encoding utf8 $envFile
    Write-Host 'Created server/.env'
}

function Start-Window($title, $directory, $command) {
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$directory'; $command"
}

if ($WithLocalDb) {
    Start-Window 'MongoDB' (Join-Path $root 'server') 'npm run db'
}
Start-Window 'Plan generator (FastAPI :8000)' $root "& '$python' -m uvicorn app.api.main:app --app-dir python --port 8000"
Start-Window 'API server (Express :5000)' (Join-Path $root 'server') 'npm run dev'
Start-Window 'Web client (Vite :5173)' (Join-Path $root 'client') 'npm run dev'

Write-Host 'Starting... open http://localhost:5173 when the client window shows it is ready.'
