# Envia o servidor da dublagem (esta pasta) para o Space Relssi/VipsClub no Hugging Face.
# Rode na pasta services\vipsclub:   powershell -ExecutionPolicy Bypass -File .\enviar-para-o-space.ps1
# O Windows vai pedir seu login do Hugging Face (usuario Relssi e um token com permissao de escrita) na primeira vez.
$ErrorActionPreference = "Stop"
$origem = $PSScriptRoot
$destino = Join-Path $env:TEMP "vipsclub-space-envio"
if (Test-Path $destino) { Remove-Item -Recurse -Force $destino }
git clone https://huggingface.co/spaces/Relssi/VipsClub $destino
foreach ($arquivo in "app.py", "dubsync.py", "remux.py", "eternaldub_detect.py", "ETERNALDUB-LICENSE.txt", "requirements.txt", "README.md") {
  Copy-Item (Join-Path $origem $arquivo) $destino -Force
}
Set-Location $destino
git add -A
git commit -m "Dublagem pelo servidor (experimento iPhone): junta video e voz em um stream, so para o site"
git push
Write-Host "Pronto. O Space reinicia sozinho em ate 2 minutos."
