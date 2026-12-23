# Envia o servidor da dublagem (esta pasta) para o Space Relssi/VipsClub no Hugging Face.
# Rode:  powershell -ExecutionPolicy Bypass -File "<caminho>\services\vipsclub\enviar-para-o-space.ps1"
# O Windows vai pedir seu login do Hugging Face (usuario Relssi e um token com permissao de escrita) na primeira vez.
$ErrorActionPreference = "Stop"
function Passo($texto) { Write-Host ""; Write-Host "== $texto" }
function Confere($texto) { if ($LASTEXITCODE -ne 0) { throw "Falhou: $texto (codigo $LASTEXITCODE)" } }

$origem = $PSScriptRoot
$destino = Join-Path $env:TEMP "vipsclub-space-envio"
if (Test-Path $destino) { Remove-Item -Recurse -Force $destino }

Passo "Baixando o Space"
git clone https://huggingface.co/spaces/Relssi/VipsClub $destino
Confere "baixar o Space"

foreach ($arquivo in "app.py", "audio_probe.py", "dubsync.py", "dubmap.py", "remux.py", "eternaldub_detect.py", "ETERNALDUB-LICENSE.txt", "requirements.txt") {
  Copy-Item (Join-Path $origem $arquivo) $destino -Force
}
Set-Location $destino
# O README do Space tem o cabecalho de configuracao do Hugging Face (sdk, app_file...).
# Se uma versao anterior o apagou, volta o ultimo que tinha o cabecalho. Nunca copiamos o README do projeto.
$primeira = (Get-Content README.md -TotalCount 1)
if ($primeira -ne "---") {
  foreach ($commit in (git log --format=%H -- README.md)) {
    $abre = git show "${commit}:README.md" | Select-Object -First 1
    if ($abre -eq "---") {
      # Pelo proprio Git, sem passar o texto pelo PowerShell (que estraga o emoji do cabecalho).
      git checkout $commit -- README.md
      Confere "restaurar o README"
      Write-Host "README do Space restaurado (cabecalho de configuracao)."
      break
    }
  }
}
# Identidade so para este envio (nao mexe na configuracao do seu Git).
git config user.name "Relssi"
git config user.email "relssi@users.noreply.huggingface.co"

Passo "Preparando o envio"
git add -A
Confere "git add"
if (-not (git status --porcelain)) {
  Write-Host ""
  Write-Host "O Space ja esta com a versao mais nova. Nada para enviar."
  exit 0
}
git commit -m "Atualizacao do servidor de dublagem"
Confere "git commit"

Passo "Enviando"
git push
Confere "git push"

Write-Host ""
Write-Host "Pronto. O Space reinicia sozinho em ate 2 minutos."
