<#
  Actualiza el repositorio Rumbo con una versión nueva descargada en .zip
  Uso (desde la carpeta del repositorio):
      powershell -ExecutionPolicy Bypass -File .\tools\actualizar.ps1 "$HOME\Downloads\rumbo.zip" "v1.5.4: descripción del cambio"

  Qué hace:
    1. Descomprime el zip en una carpeta temporal.
    2. Copia la versión EXACTA al repositorio (también borra archivos que ya no existen),
       sin tocar la carpeta .git ni el archivo LICENSE.
    3. Comprueba que están los archivos imprescindibles.
    4. Hace git add, commit y push.
#>
param(
  [Parameter(Mandatory = $true)][string]$Zip,
  [Parameter(Mandatory = $true)][string]$Mensaje,
  [string]$Repo = ''
)
$ErrorActionPreference = 'Stop'
# En PowerShell 5.1 $PSScriptRoot no está disponible en los valores por defecto de param(),
# así que la carpeta del repositorio se calcula aquí (la carpeta padre de tools\).
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$repo = $Repo
$tmp = Join-Path $env:TEMP 'rumbo-nueva'

if (-not (Test-Path $Zip)) { Write-Host "No encuentro el zip: $Zip" -ForegroundColor Red; exit 1 }

Write-Host '1/4 Descomprimiendo...' -ForegroundColor Cyan
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive -Path $Zip -DestinationPath $tmp -Force
$origen = Join-Path $tmp 'rumbo'
if (-not (Test-Path (Join-Path $origen 'index.html'))) { Write-Host 'El zip no tiene la carpeta rumbo con index.html' -ForegroundColor Red; exit 1 }

Write-Host '2/4 Copiando la versión exacta...' -ForegroundColor Cyan
robocopy $origen $repo /MIR /XD .git /XF LICENSE /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Write-Host "robocopy ha fallado (código $LASTEXITCODE)" -ForegroundColor Red; exit 1 }

Write-Host '3/4 Comprobando archivos imprescindibles...' -ForegroundColor Cyan
$imprescindibles = @('index.html', 'sw.js', 'manifest.webmanifest', 'js\app.js', 'js\config.js',
  'js\ui\components\components.js', 'css\base.css', 'css\themes.css', 'fonts\inter-latin-wght-normal.woff2')
foreach ($f in $imprescindibles) {
  if (-not (Test-Path (Join-Path $repo $f))) { Write-Host "Falta $f" -ForegroundColor Red; exit 1 }
}

Write-Host '4/4 Subiendo a GitHub...' -ForegroundColor Cyan
Set-Location $repo
git add -A
git commit -m $Mensaje
git push
Write-Host 'Listo. En 2-3 minutos estará publicada.' -ForegroundColor Green
