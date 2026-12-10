# PULSO: configuración única del certificado de firma. Ejecutar en el PC del propietario.
param(
    [ValidatePattern('^[A-Za-z0-9._/-]+$')]
    [string]$VerifyRef = "main"
)
$ErrorActionPreference = "Stop"
$repo = "estructura2500-ship-it/Mi-Ecosistema"
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "Instala GitHub CLI con: winget install --id GitHub.cli -e. Luego abre otra terminal." }
$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytool -and $env:JAVA_HOME) {
    $candidate = Join-Path $env:JAVA_HOME "bin\keytool.exe"
    if (Test-Path $candidate) { $keytool = $candidate }
}
if (-not $keytool) { throw "Instala JDK 17 con: winget install --id EclipseAdoptium.Temurin.17.JDK -e. Luego abre otra terminal." }
$keytoolExe = if ($keytool -is [string]) { $keytool } else { $keytool.Source }
gh auth status --hostname github.com
if ($LASTEXITCODE -ne 0) {
    gh auth login --hostname github.com --web
    if ($LASTEXITCODE -ne 0) { throw "No se pudo iniciar sesión en GitHub." }
}
$names = gh secret list --repo $repo --json name --jq '.[].name'
if ($LASTEXITCODE -ne 0) { throw "No se pudieron consultar los secretos del repositorio. Verifica que eres su propietario." }
$hasKey = $names -contains "PULSO_SIGNING_KEY_B64"
$hasPassword = $names -contains "PULSO_SIGNING_PASSWORD"
if ($hasKey -xor $hasPassword) {
    throw "Veo solo uno de los dos secretos. No se sobrescribira ninguno: identifica primero la clave original y el motivo de la configuracion parcial."
}
# Do not dispatch an older workflow that publishes by default.
$checkedWorkflow = gh api -H "Accept: application/vnd.github.raw+json" "repos/$repo/contents/.github/workflows/pulso-android-stable.yml?ref=$VerifyRef"
if ($LASTEXITCODE -ne 0 -or ($checkedWorkflow -join "`n") -notmatch '(?m)^        default: verify$') {
    throw "La referencia indicada no tiene el modo de verificacion sin publicar. No se ha enviado ningun secreto."
}
function Start-SigningVerification {
    gh workflow run pulso-android-stable.yml --repo $repo --ref $VerifyRef -f mode=verify
    if ($LASTEXITCODE -ne 0) { throw "No se inicio la verificacion. Si ya subiste los secretos, conserva la clave y vuelve a ejecutar este configurador." }
    Write-Host "Verificacion solicitada (no publica): https://github.com/$repo/actions/workflows/pulso-android-stable.yml"
}
if ($hasKey -and $hasPassword) {
    Write-Host "Ambos secretos ya existen. No se reemplazaran."
    Start-SigningVerification
    return
}
$folder = Join-Path $env:USERPROFILE "PULSO-CLAVE-PRIVADA"
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$key = Join-Path $folder "pulso-signing.p12"
if (-not (Test-Path -LiteralPath $key)) {
    Write-Warning "Solo genera una clave si realmente es la primera firma estable. Una clave nueva no puede reemplazar una instalacion firmada con otra clave, incluida una APK de prueba."
    if ((Read-Host "Escribe NUEVA solo si nunca creaste una clave estable; Enter para salir") -cne "NUEVA") { return }
}
Write-Host "La clave se guardará fuera de GitHub: $key"
Write-Host "Conserva una copia privada del archivo y recuerda su contraseña."
$secret = Read-Host "Contraseña de la clave (mínimo 12 caracteres, sin saltos de línea)" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
if ($password.Length -lt 12 -or $password -match '[\r\n]') { throw "Contraseña no válida." }
function Set-GitHubSecret([string]$name,[string]$value) {
    $p = New-Object System.Diagnostics.ProcessStartInfo
    $p.FileName = (Get-Command gh).Source
    $p.Arguments = "secret set $name --repo $repo"
    $p.UseShellExecute = $false
    $p.RedirectStandardInput = $true
    $process = [Diagnostics.Process]::Start($p)
    $process.StandardInput.Write($value)
    $process.StandardInput.Close()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "No se pudo configurar $name." }
}
try {
    $env:PULSO_LOCAL_KEY_PASSWORD = $password
    if (-not (Test-Path $key)) {
        & $keytoolExe -genkeypair -alias pulso -keyalg RSA -keysize 3072 -validity 10000 -storetype PKCS12 -keystore $key -storepass:env PULSO_LOCAL_KEY_PASSWORD -keypass:env PULSO_LOCAL_KEY_PASSWORD -dname "CN=PULSO Android"
        if ($LASTEXITCODE -ne 0) { throw "No se pudo generar la clave." }
    }
    & $keytoolExe -list -keystore $key -storetype PKCS12 -storepass:env PULSO_LOCAL_KEY_PASSWORD -alias pulso
    if ($LASTEXITCODE -ne 0) { throw "La clave o contraseña no es correcta." }
    if ((Read-Host "Escribe SI para configurar los dos secretos privados en GitHub") -ne "SI") { return }
    Set-GitHubSecret "PULSO_SIGNING_KEY_B64" ([Convert]::ToBase64String([IO.File]::ReadAllBytes($key)))
    Set-GitHubSecret "PULSO_SIGNING_PASSWORD" $password
    Start-SigningVerification
    Write-Host "Espera a que la verificacion genere la APK antes de instalar. No desinstales la version de prueba si tienes datos por respaldar."
} finally {
    Remove-Item Env:PULSO_LOCAL_KEY_PASSWORD -ErrorAction SilentlyContinue
    $password = $null
}
