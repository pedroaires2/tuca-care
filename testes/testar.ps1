# Roda testes.js no Edge sem janela, em http://localhost. Uso: montar.ps1 e depois testes\testar.ps1
$ErrorActionPreference = 'Stop'
$r = Split-Path $PSScriptRoot; $e = New-Object Text.UTF8Encoding $false; $x = '<' + '/script>'
$perfil = Join-Path ([IO.Path]::GetTempPath()) 'tuca-testes-edge'
function Read-Texto($p) { [IO.File]::ReadAllText($p, $e) }
$w = (Read-Texto "$r\app\_worker.js").Replace('export default {', 'const padrao = {') -replace '(?m)^export ', ''
$h = '<!DOCTYPE html><meta charset="utf-8"><body><script>window.onerror=(m,u,l)=>fetch("/r",{method:"POST",body:"ERRO "+m+" linha "+l})' + $x
$partes = @((Read-Texto "$r\servidor\Regras.gs"), (Read-Texto "$PSScriptRoot\servidor-montado.js"), (Read-Texto "$PSScriptRoot\servidor-etapa1.js"), "const W=(()=>{$w`nreturn {default:padrao,deB64,paraB64,cifrar,gerarChaves,assinar,destinoPermitido,lerImagem};})();", (Read-Texto "$r\app\leitura.js"), (Read-Texto "$r\app\remedios.js"), (Read-Texto "$r\app\racao.js"), (Read-Texto "$PSScriptRoot\testes.js"), "window.rodar().catch(q=>'ERRO '+q.stack).then(t=>fetch('/r',{method:'POST',body:t}))")
foreach ($p in $partes) { $h += "<script>`n$p`n$x" }
$l = New-Object Net.HttpListener; $l.Prefixes.Add('http://localhost:8792/'); $l.Start()
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
Start-Process $edge -ArgumentList '--headless=new', '--disable-gpu', '--no-first-run', "--user-data-dir=`"$perfil`"", 'http://localhost:8792/'
try {
  $fim = (Get-Date).AddSeconds(50); $texto = 'Sem resposta em 50 segundos'
  while ((Get-Date) -lt $fim) {
    $a = $l.GetContextAsync(); if (-not $a.Wait(50000)) { break }
    $c = $a.Result; $b = $e.GetBytes('ok')
    if ($c.Request.HttpMethod -eq 'POST') { $texto = (New-Object IO.StreamReader($c.Request.InputStream, $e)).ReadToEnd() }
    elseif ($c.Request.Url.AbsolutePath -eq '/') { $c.Response.ContentType = 'text/html;charset=utf-8'; $b = $e.GetBytes($h) } else { $c.Response.StatusCode = 404 }
    $c.Response.OutputStream.Write($b, 0, $b.Length); $c.Response.Close()
    if ($c.Request.HttpMethod -eq 'POST') { break }
  }
} finally {
  $l.Stop()
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*tuca-testes-edge*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
$texto
