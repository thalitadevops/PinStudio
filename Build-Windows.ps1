$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Push-Location frontend
try {
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Falha ao instalar dependencias' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Falha ao compilar interface' }
} finally { Pop-Location }
python -m PyInstaller --noconfirm --onefile --name PinStudio --distpath . --workpath cache/build --specpath . --add-data "frontend/dist:frontend/dist" backend/launcher.py
if ($LASTEXITCODE) { throw 'Falha ao gerar PinStudio.exe' }
