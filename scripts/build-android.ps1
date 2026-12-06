param(
  [switch]$CopyToDrive
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$AndroidDir = Join-Path $ProjectRoot "android"
$AssetsWebDir = Join-Path $AndroidDir "app\src\main\assets\web"
$DistDir = Join-Path $ProjectRoot "dist"
$Version = (Get-Content (Join-Path $ProjectRoot 'package.json') -Raw | ConvertFrom-Json).version

$JdkPath = "D:\Projets-Communs\BlueOra\.tooling\jdk\jdk-17.0.20.1+1"
$SdkPath = "D:\Projets-Communs\BlueOra\.tooling\android-sdk"
$GradleHome = "D:\Projets-Communs\BlueOra\.tooling\gradle"

if (-not (Test-Path $JdkPath)) { throw "JDK 17 introuvable : $JdkPath" }
if (-not (Test-Path $SdkPath)) { throw "Android SDK introuvable : $SdkPath" }

$env:JAVA_HOME = $JdkPath
$env:ANDROID_HOME = $SdkPath
$env:ANDROID_SDK_ROOT = $SdkPath
if (Test-Path $GradleHome) {
  $env:GRADLE_USER_HOME = $GradleHome
}
$env:PATH = "$JdkPath\bin;$env:PATH"

Write-Host "[1/4] Build production Vite (dist/)..." -ForegroundColor Cyan
Push-Location $ProjectRoot
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build a echoue" }
Pop-Location

Write-Host "[2/4] Synchronisation dist/ -> android/app/src/main/assets/web/..." -ForegroundColor Cyan
if (Test-Path $AssetsWebDir) {
  $ResolvedAssets = (Resolve-Path -LiteralPath $AssetsWebDir).Path
  $ExpectedAssets = [IO.Path]::GetFullPath((Join-Path $AndroidDir 'app\src\main\assets\web'))
  if ($ResolvedAssets -ne $ExpectedAssets) { throw "Chemin assets inattendu : $ResolvedAssets" }
  Remove-Item -Recurse -Force $AssetsWebDir
}
New-Item -ItemType Directory -Force -Path $AssetsWebDir | Out-Null
Copy-Item -Path "$DistDir\*" -Destination $AssetsWebDir -Recurse -Force

Write-Host "[3/4] Compilation APK Android (Gradle assembleDebug)..." -ForegroundColor Cyan
Push-Location $AndroidDir
& .\gradlew.bat assembleDebug --no-daemon
if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug a echoue" }
Pop-Location

$BuiltApk = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
if (-not (Test-Path $BuiltApk)) { throw "APK introuvable : $BuiltApk" }

$ReleaseDir = Join-Path $ProjectRoot "release"
New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
$LocalApk = Join-Path $ReleaseDir "BreachZero-v$Version.apk"
Copy-Item $BuiltApk $LocalApk -Force
$SizeMb = [math]::Round((Get-Item $LocalApk).Length / 1MB, 2)
Write-Host "[4/4] APK genere : $LocalApk ($SizeMb Mo)" -ForegroundColor Green

if ($CopyToDrive) {
  $DriveDir = "G:\Mon Drive\40-Projets-associes\Breach-Zero"
  New-Item -ItemType Directory -Force -Path $DriveDir | Out-Null
  Copy-Item $LocalApk (Join-Path $DriveDir "BreachZero-v$Version.apk") -Force
  Copy-Item $LocalApk (Join-Path $DriveDir "BreachZero-latest.apk") -Force
  Write-Host "Copie sur Google Drive OK : $DriveDir" -ForegroundColor Green
}
