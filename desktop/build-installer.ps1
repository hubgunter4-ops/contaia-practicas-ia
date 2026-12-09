# ============================================================
# ContaIA Desktop - Generador de instalador .exe (jpackage + WiX)
# Uso:  powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
# Requisitos: JDK 21 (con jpackage), Maven y WiX Toolset 3.x en PATH
# ============================================================

$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot

try {
    Write-Host "== Verificación de entorno ==" -ForegroundColor Cyan
    java -version
    mvn -version
    jpackage --version

    Write-Host "== Empaquetado del fat-jar (perfil windows: JavaFX nativo) ==" -ForegroundColor Cyan
    mvn -Pwindows clean package -DskipTests
    if ($LASTEXITCODE -ne 0) { throw "Maven falló al empaquetar el fat-jar." }

    $jar = Get-ChildItem "target" -Filter "contaia-desktop-2.1.0.jar" | Select-Object -First 1
    if (-not $jar) { throw "No se encontró contaia-desktop-2.1.0.jar en target/." }

    New-Item -ItemType Directory -Force -Path "dist" | Out-Null

    Write-Host "== Generación del instalador .exe ==" -ForegroundColor Cyan
    $jpackageArgs = @(
        "--input", "target",
        "--name", "ContaIA Desktop",
        "--app-version", "2.1.0",
        "--vendor", "ContaIA Local",
        "--main-jar", $jar.Name,
        "--main-class", "com.contaia.Launcher",
        "--type", "exe",
        "--win-dir-chooser",
        "--win-menu",
        "--win-shortcut",
        "--dest", "dist"
    )

    $icono = Join-Path $PSScriptRoot "assets\icon.ico"
    if (Test-Path $icono) {
        $jpackageArgs += @("--icon", $icono)
    }

    & jpackage @jpackageArgs
    if ($LASTEXITCODE -ne 0) { throw "jpackage falló. Verifica que WiX Toolset 3.x esté instalado y en PATH." }

    Write-Host "== Instalador generado en dist/ ==" -ForegroundColor Green
    Get-ChildItem "dist"
}
finally {
    Pop-Location
}
