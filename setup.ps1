$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Run([string] $command, [string[]] $arguments) {
    & $command @arguments
    if ($LASTEXITCODE -ne 0) { throw "$command failed with exit code $LASTEXITCODE" }
}
if (-not (Test-Path .env)) {
    $buf = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($buf)
    $rng.Dispose()
    $password = [BitConverter]::ToString($buf).Replace('-','').ToLowerInvariant()
    $config = (Get-Content .env.example -Raw).Replace('REPLACE_WITH_RANDOM_HEX',$password)
    [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot '.env'),$config)
}
Run docker @('compose','version')
Run docker @('compose','up','--build','-d')
Write-Host 'Check http://localhost:8000/api/health then open http://localhost:8000'
