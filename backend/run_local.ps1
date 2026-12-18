# Install the local worker and run it in the foreground. Use -SetupOnly for scheduled use.
param([switch]$SetupOnly)

$ErrorActionPreference = "Stop"
$venv = Join-Path $PSScriptRoot ".venv"
$python = Join-Path $venv "Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    python -m venv $venv
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
& $python -m pip install -r (Join-Path $PSScriptRoot "requirements.txt")
if ($LASTEXITCODE) { exit $LASTEXITCODE }
if (-not $SetupOnly) {
    & $python (Join-Path $PSScriptRoot "run_worker.py")
    exit $LASTEXITCODE
}
