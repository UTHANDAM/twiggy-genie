param([switch]$Gemini,[string]$Model)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$previousKey=$env:LLM_API_KEY
$previousModel=$env:LLM_MODEL
try {
  if ($Gemini) {
    $secret=Read-Host 'Paste a fresh Gemini API key (hidden)' -AsSecureString
    if ($secret.Length -lt 10) {throw 'No usable key entered.'}
    $env:LLM_API_KEY=[System.Net.NetworkCredential]::new('', $secret).Password
    if ($Model) { $env:LLM_MODEL=$Model }
  }
  & .\setup.ps1
  for ($n=0; $n -lt 60; $n++) {
    try {
      $health=Invoke-RestMethod -Uri 'http://localhost:8000/api/health' -TimeoutSec 3
    } catch { $health=$null }
    if ($health.ok) {
      Start-Process 'http://localhost:8000'
      if ($Gemini) {
        $out=Invoke-RestMethod -Method Post -Uri 'http://localhost:8000/api/eval/token' -ContentType 'application/json' -Body '{"diet":"veg","city":"Bengaluru","allergens":["peanut"],"budget":500}'
        $headers=@{Authorization="Bearer $($out.token)"}
        $stream=Invoke-WebRequest -UseBasicParsing -Method Post -Headers $headers -Uri 'http://localhost:8000/api/chat' -ContentType 'application/json' -Body '{"text":"Show me masala dosa"}' -TimeoutSec 45
        $events=$stream.Content -split "\r?\n" | Where-Object { $_.StartsWith('data: ') } | ForEach-Object { $_.Substring(6) | ConvertFrom-Json }
        if (($events.mode -contains 'llm') -and ($events.name -contains 'search_restaurants') -and ($events.action -contains 'options')) {
          Write-Host 'Model responded and MCP returned dish options.'
        } else {
          Write-Warning 'Live discovery not verified. Check model availability, key, quotas and network.'
        }
      }
      return
    }
    Start-Sleep -Seconds 2
  }
  throw 'App did not become ready. Check docker compose logs app and docker compose ps.'
} finally {
  $env:LLM_API_KEY=$previousKey
  $env:LLM_MODEL=$previousModel
  if ($secret) { $secret.Dispose() }
}
