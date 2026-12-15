# Rebuild this PC's arm64 package and keep the signing files outside the Expo project.
param([switch]$ReuseNativeCore)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$tools = (Resolve-Path '..\.toolchain\mobile-android').Path
$env:JAVA_HOME = Join-Path $tools 'jdk-17'
$env:ANDROID_HOME = Join-Path $tools 'sdk'
$env:ANDROID_USER_HOME = Join-Path $tools 'android-home'
$env:GRADLE_USER_HOME = Join-Path $tools 'gradle'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:TEMP = Join-Path $tools 'java-tmp'
$env:TMP = $env:TEMP
$env:CI = '1'
$env:EXPO_NO_TELEMETRY = '1'
$env:NODE_ENV = 'production'
$buildTools = Join-Path $env:ANDROID_HOME 'build-tools\36.0.0'
$keys = Join-Path $tools 'signing'
$store = Join-Path $keys 'k3rn.p12'
$password = Join-Path $keys 'k3rn.pass'
$version = (Get-Content -Raw app.json | ConvertFrom-Json).expo.version
$apk = Join-Path $PWD "releases\k3rn-$version-arm64.apk"
function Assert-Success([string] $label) {
  if ($LASTEXITCODE -ne 0) { throw "$label failed with exit code $LASTEXITCODE" }
}
if (!(Test-Path -LiteralPath 'android\gradlew.bat')) {
  & '.\node_modules\.bin\expo.cmd' prebuild --platform android --no-install
  Assert-Success 'Expo prebuild'
}
# Keep prebuilt .so files for other ABIs out of this single-architecture APK.
$projectFile = Join-Path $PWD 'android\app\build.gradle'
$project = [IO.File]::ReadAllText($projectFile)
if (!$project.Contains("abiFilters 'arm64-v8a'")) {
  if (!$project.Contains('    defaultConfig {') -or $project.Contains('abiFilters')) {
    throw 'Check Android ABI settings before building this package.'
  }
  $project = $project.Replace('    defaultConfig {', "    defaultConfig {`n        ndk { abiFilters 'arm64-v8a' }")
  [IO.File]::WriteAllText($projectFile, $project, [Text.UTF8Encoding]::new($false))
}
$gradleOptions = @('-p','android',':app:assembleRelease','-PreactNativeArchitectures=arm64-v8a','--max-workers=2','--console=plain')
if ($ReuseNativeCore) {
  $core = 'node_modules\expo-modules-core\android\build\intermediates\cxx\RelWithDebInfo'
  $lib = Get-ChildItem -LiteralPath $core -Recurse -Filter 'libexpo-modules-core.so' |
    Where-Object { $_.Directory.Name -eq 'arm64-v8a' -and $_.Length -gt 0 }
  if (!$lib) { throw 'A complete native core build is required first.' }
  $gradleOptions += @('-x',':expo-modules-core:buildCMakeRelWithDebInfo[arm64-v8a]')
}
& '.\android\gradlew.bat' @gradleOptions
Assert-Success 'Gradle'
New-Item -Path 'releases' -ItemType Directory -Force | Out-Null
New-Item -Path $keys -ItemType Directory -Force | Out-Null
if (!(Test-Path -LiteralPath $store) -and !(Test-Path -LiteralPath $password)) {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  [IO.File]::WriteAllText($password, [Convert]::ToBase64String($bytes), [Text.Encoding]::ASCII)
  & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $store -storetype PKCS12 -alias k3rn -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=k3rn" -storepass:file $password -noprompt
  Assert-Success 'Key generation'
}
if (!(Test-Path -LiteralPath $store) -or !(Test-Path -LiteralPath $password)) {
  throw 'Restore the existing signing files before building an update.'
}
& "$buildTools\apksigner.bat" sign --ks $store --ks-pass "file:$password" --ks-key-alias k3rn --v4-signing-enabled false --out $apk 'android\app\build\outputs\apk\release\app-release.apk'
Assert-Success 'Signing'
& "$buildTools\apksigner.bat" verify --verbose $apk
Assert-Success 'APK verification'
& "$buildTools\zipalign.exe" -c -P 16 4 $apk
Assert-Success 'APK alignment'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($apk)
try {
  $bundle = $zip.GetEntry('assets/index.android.bundle')
  if (!$bundle -or $bundle.Length -lt 100000) { throw 'Standalone Android bundle is missing' }
  foreach ($name in @('libexpo-modules-core.so','libhermes.so','libreactnative.so')) {
    if (!$zip.GetEntry("lib/arm64-v8a/$name")) { throw "Missing ARM64 library $name" }
  }
  if ($zip.Entries.FullName -match '^lib/(?!arm64-v8a/)') { throw 'Unexpected native architecture' }
} finally { $zip.Dispose() }
Get-FileHash -Algorithm SHA256 -LiteralPath $apk | Format-List
