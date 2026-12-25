param(
    [Parameter(Mandatory)][string]$AlignedApk,
    [Parameter(Mandatory)][string]$SignerJar,
    [string]$VersionName = '1.0.0',
    [string]$OutputDir = '',
    [switch]$UpdateAssetLinks
)

$ErrorActionPreference = 'Stop'
if ($VersionName -notmatch '^[0-9A-Za-z._-]+$') {
    throw "Invalid VersionName: $VersionName"
}
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root 'dist-android'
$javaBin = Join-Path $tools 'jdk/bin'
$AlignedApk = (Resolve-Path -LiteralPath $AlignedApk).Path
$SignerJar = (Resolve-Path -LiteralPath $SignerJar).Path
$outRoot = if ($OutputDir) { $OutputDir } else { $tools }
New-Item -ItemType Directory -Force -Path $outRoot | Out-Null
$signed = Join-Path $outRoot "SESEN-$VersionName.apk"
$staged = Join-Path $outRoot "SESEN-$VersionName.pending.apk"
$keystore = Join-Path $tools 'sesen-signing.p12'
$privatePassword = Join-Path $tools 'sesen-signing.dpapi'

function Assert-SigningCommand {
    param([string]$Operation)
    if ($LASTEXITCODE -ne 0) { throw "$Operation failed (exit $LASTEXITCODE)." }
}

if ((Test-Path -LiteralPath $keystore) -ne (Test-Path -LiteralPath $privatePassword)) {
    throw 'Incomplete signing files. Restore the existing keystore and encrypted password together.'
}
if (Test-Path -LiteralPath $privatePassword) {
    $password = (Get-Content -LiteralPath $privatePassword -Raw).Trim() | ConvertTo-SecureString
} else {
    $secret = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    $password = ConvertTo-SecureString $secret -AsPlainText -Force
}
try {
    $env:SESEN_SIGNING_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
    if (!(Test-Path -LiteralPath $keystore)) {
        & (Join-Path $javaBin 'keytool.exe') -genkeypair -storetype PKCS12 -keystore $keystore -alias sesen -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=SESEN Android' -storepass:env SESEN_SIGNING_PASSWORD -keypass:env SESEN_SIGNING_PASSWORD
        Assert-SigningCommand 'Create the Android signing key'
        $password | ConvertFrom-SecureString | Set-Content -LiteralPath $privatePassword -Encoding ascii
    }
    $java = Join-Path $javaBin 'java.exe'
    & $java -jar $SignerJar sign --ks $keystore --ks-key-alias sesen --ks-pass env:SESEN_SIGNING_PASSWORD --out $staged $AlignedApk
    Assert-SigningCommand 'Sign APK'
    $cert = & $java -jar $SignerJar verify --verbose --print-certs $staged
    Assert-SigningCommand 'Verify signed APK'
    $matches = @($cert | Select-String 'certificate SHA-256 digest: ([a-f0-9]{64})')
    if ($matches.Count -ne 1) { throw 'Expected exactly one signing certificate.' }
    $fingerprint = $matches[0].Matches[0].Groups[1].Value
    $androidFingerprint = ($fingerprint.ToUpperInvariant() -replace '(.{2})(?!$)', '$1:')
    $digitalLink = @(@{
        relation = @('delegate_permission/common.handle_all_urls')
        target = @{
            namespace = 'android_app'
            package_name = 'online.wadj.hbi'
            sha256_cert_fingerprints = @($androidFingerprint)
        }
    })
    $digitalDir = Join-Path $root 'public/.well-known'
    $digitalPath = Join-Path $digitalDir 'assetlinks.json'
    if ($UpdateAssetLinks -or !(Test-Path -LiteralPath $digitalPath)) {
        New-Item -ItemType Directory -Force -Path $digitalDir | Out-Null
        $json = ConvertTo-Json -InputObject $digitalLink -Depth 5
        [System.IO.File]::WriteAllText($digitalPath, $json, [System.Text.UTF8Encoding]::new($false))
    } else {
        $existing = Get-Content -LiteralPath $digitalPath -Raw | ConvertFrom-Json
        $existingFps = @($existing | ForEach-Object { $_.target.sha256_cert_fingerprints })
        if ($existingFps -notcontains $androidFingerprint) {
            throw "Signing certificate fingerprint $androidFingerprint does not match $digitalPath."
        }
    }
    Move-Item -LiteralPath $staged -Destination $signed -Force
    $idsig = "$staged.idsig"
    if (Test-Path -LiteralPath $idsig) { Move-Item -LiteralPath $idsig -Destination "$signed.idsig" -Force }
    Get-FileHash -Algorithm SHA256 -LiteralPath $signed
} finally {
    [Environment]::SetEnvironmentVariable('SESEN_SIGNING_PASSWORD', $null, 'Process')
}
