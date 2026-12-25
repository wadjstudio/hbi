# Run from PowerShell after placing the official JDK 17, Android command-line tools,
# and Gradle 8.11.1 ZIPs in dist-android.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root 'dist-android'
$env:TEMP = Join-Path $tools 'tmp'
$env:TMP = $env:TEMP
$env:JAVA_HOME = Join-Path $tools 'jdk'
$env:ANDROID_HOME = Join-Path $tools 'sdk'
$env:ANDROID_USER_HOME = Join-Path $tools 'android-user'
$env:GRADLE_USER_HOME = Join-Path $tools 'gradle-cache'
$gradle = Join-Path $tools 'gradle'
$commandTools = Join-Path $env:ANDROID_HOME 'cmdline-tools/latest'
$sdkProxy = @()
if ($env:HTTPS_PROXY) {
    $proxy = [Uri] $env:HTTPS_PROXY
    if ($proxy.Scheme -eq 'http' -and !$proxy.UserInfo) {
        $sdkProxy = @('--proxy=http', "--proxy_host=$($proxy.Host)", "--proxy_port=$($proxy.Port)")
        $env:GRADLE_OPTS = "$env:GRADLE_OPTS -Dhttps.proxyHost=$($proxy.Host) -Dhttps.proxyPort=$($proxy.Port) -Dhttp.proxyHost=$($proxy.Host) -Dhttp.proxyPort=$($proxy.Port)"
    }
}

function Assert-AndroidCommand {
    param([string]$Operation)
    if ($LASTEXITCODE -ne 0) { throw "$Operation failed (exit $LASTEXITCODE)." }
}

function Expand-AndroidTool {
    param([string]$ArchiveName, [string]$Destination, [string]$ExpectedFile)
    if (Test-Path -LiteralPath (Join-Path $Destination $ExpectedFile)) { return }
    $archive = Join-Path $tools $ArchiveName
    if (!(Test-Path -LiteralPath $archive -PathType Leaf)) { throw "Missing $archive" }
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    tar.exe -xf $archive -C $Destination --strip-components 1
    Assert-AndroidCommand "Extract $ArchiveName"
    if (!(Test-Path -LiteralPath (Join-Path $Destination $ExpectedFile))) {
        throw "Expected file $ExpectedFile missing after extracting $ArchiveName."
    }
}

New-Item -ItemType Directory -Force -Path $env:TEMP, $env:ANDROID_USER_HOME, $env:GRADLE_USER_HOME | Out-Null
Expand-AndroidTool 'jdk17.zip' $env:JAVA_HOME 'bin/java.exe'
Expand-AndroidTool 'android-tools.zip' $commandTools 'bin/sdkmanager.bat'
$gradleArchive = if (Test-Path -LiteralPath (Join-Path $tools 'gradle-verified.zip')) { 'gradle-verified.zip' } else { 'gradle.zip' }
if ($gradleArchive -eq 'gradle-verified.zip') {
    $digest = (Get-Content -LiteralPath (Join-Path $tools 'gradle.sha256') -Raw).Trim()
    if ($digest -notmatch '^[a-fA-F0-9]{64}$' -or
        (Get-FileHash -LiteralPath (Join-Path $tools $gradleArchive) -Algorithm SHA256).Hash -ne $digest) {
        throw 'The resumed Gradle archive does not match the official checksum.'
    }
}
Expand-AndroidTool $gradleArchive $gradle 'bin/gradle.bat'
$env:Path = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:Path
$sdkManager = Join-Path $commandTools 'bin/sdkmanager.bat'
$buildTools = Join-Path $env:ANDROID_HOME 'build-tools/35.0.0'
$platform = Join-Path $env:ANDROID_HOME 'platforms/android-36'
$platformTools = Join-Path $env:ANDROID_HOME 'platform-tools'
$localPackages = @(
    @{ Name = 'build-tools-35.zip'; Destination = $buildTools; File = 'apksigner.bat'; Digest = 'af059bb67cf7786f45ee0db85e2d24985df1b4b6' },
    @{ Name = 'adb-tools.zip'; Destination = $platformTools; File = 'adb.exe'; Digest = '1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8' }
)
foreach ($package in $localPackages) {
    $archive = Join-Path $tools $package.Name
    if (!(Test-Path -LiteralPath (Join-Path $package.Destination $package.File)) -and
        (Test-Path -LiteralPath $archive -PathType Leaf)) {
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA1).Hash -ne $package.Digest) {
            throw "The Android SDK archive is incomplete or differs from Google's repository index: $($package.Name)"
        }
        Expand-AndroidTool $package.Name $package.Destination $package.File
    }
}
if (!(Test-Path -LiteralPath (Join-Path $buildTools 'apksigner.bat')) -or
    !(Test-Path -LiteralPath (Join-Path $platform 'android.jar'))) {
    & $sdkManager "--sdk_root=$env:ANDROID_HOME" @sdkProxy 'platforms;android-36' 'build-tools;35.0.0' 'platform-tools'
    Assert-AndroidCommand 'Install Android SDK packages'
}

& (Join-Path $gradle 'bin/gradle.bat') --project-dir (Join-Path $root 'android') --no-daemon --max-workers=2 :app:assembleRelease
Assert-AndroidCommand 'Build APK'
$unsigned = Join-Path $root 'android/app/build/outputs/apk/release/app-release-unsigned.apk'
$aligned = Join-Path $tools 'SESEN-aligned.apk'
& (Join-Path $buildTools 'zipalign.exe') -f -p 4 $unsigned $aligned
Assert-AndroidCommand 'Align APK'
& (Join-Path $PSScriptRoot 'sign-android.ps1') -AlignedApk $aligned -SignerJar (Join-Path $buildTools 'lib/apksigner.jar')
