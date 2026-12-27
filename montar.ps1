# Tuca Care: junta as partes. Não publica nada.
#   publicar\            pasta pronta para a Cloudflare Pages (com _worker.js)
#   publicar-google\     servidor em um arquivo só, para o Apps Script (sem dados reais)
#   demonstracao.html    o aplicativo com o servidor real rodando em memória, para ver sem publicar
#
# Uso normal:  montar.ps1 -Ambiente dev        sai em dev\        (dados inventados)
#              montar.ps1 -Ambiente producao   sai em publicar\   (sistema em uso)
# Os endereços de cada um ficam em ambientes.json. O código secreto nunca fica lá, só a impressão digital.
param([ValidateSet('', 'dev', 'producao')][string]$Ambiente = '', [string]$Impressao = '', [string]$Script = '', [string]$Rele = '', [string]$Endereco = '', [switch]$Leitura)
$ErrorActionPreference = 'Stop'
$r = $PSScriptRoot; $d = $r; $e = New-Object Text.UTF8Encoding $false
$dev = $Ambiente -eq 'dev'; $saida = if ($dev) { "$r\dev" } else { $r }
if ($Ambiente) {
  $todos = [IO.File]::ReadAllText("$r\ambientes.json", $e) | ConvertFrom-Json; $a = $todos.$Ambiente
  foreach ($c in 'impressao', 'script', 'rele', 'endereco') { if ($todos.dev.$c -and $todos.dev.$c -eq $todos.producao.$c) { throw "Dev e produção estão com o mesmo valor em '$c'. Nada foi montado." } }
  $Impressao = $a.impressao; $Script = $a.script; $Rele = $a.rele; $Endereco = $a.endereco; $Leitura = $true
}
# Troca obrigatória: se o texto mudou no aplicativo, para em vez de publicar dev com cara de produção
function Set-Marca($t, $de, $para) { if (-not $t.Contains($de)) { throw "Marca de dev não encontrada: $de" }; $t.Replace($de, $para) }
function Read-Texto($p) { [IO.File]::ReadAllText($p, $e) }
function Save-Texto($p, $t) { [IO.File]::WriteAllText($p, $t, $e) }
function Get-Base64($p) { [Convert]::ToBase64String([IO.File]::ReadAllBytes($p)) }

$css = (Read-Texto "$d\design\tokens.css") + "`n" + (Read-Texto "$d\design\componentes.css") + "`n" + (Read-Texto "$r\app\extra.css")
$html = (Read-Texto "$r\app\index.html").Replace('<!--SPRITE-->', (Read-Texto "$r\app\simbolos.svg"))
# As anotações de quem constrói ficam só no projeto: a versão publicada sai sem elas
function Remove-Anotacao($t) { ($t -replace "`r`n", "`n") -replace '(?m)^[ \t]*//.*\n', '' }
$css = $css -replace '(?s)/\*.*?\*/', ''
if ($dev) {
  $html = Set-Marca $html '<title>Tuca Care</title>' '<title>Tuca Care DEV</title>'
  $html = Set-Marca $html 'apple-mobile-web-app-title" content="Tuca Care"' 'apple-mobile-web-app-title" content="Tuca DEV"'
  $html = Set-Marca $html '<div class="tile"></div>' '<div class="tile"></div><div class="faixa-dev">DEV: dados inventados</div>'
  $css += "`n.faixa-dev{background:#B3261E;color:#fff;text-align:center;font-weight:600;font-size:14px;padding:4px 8px}`n"
}
$regras = Remove-Anotacao (Read-Texto "$r\servidor\Regras.gs"); $app = Remove-Anotacao (Read-Texto "$r\app\app.js"); $leituraJs = Remove-Anotacao (Read-Texto "$r\app\leitura.js"); $remediosJs = Remove-Anotacao (Read-Texto "$r\app\remedios.js"); $racaoJs = Remove-Anotacao (Read-Texto "$r\app\racao.js")

# ---------- publicar ----------
$p = "$saida\publicar"
New-Item -ItemType Directory -Force "$p\fontes", "$p\imagens", "$p\pdf" | Out-Null
Copy-Item "$r\app\pdf\*" "$p\pdf" -Force
Copy-Item "$d\design\fontes\*" "$p\fontes" -Force
Copy-Item "$r\app\imagens\*" "$p\imagens" -Force
Copy-Item "$r\app\manifesto.json" $p -Force
if ($dev) { Save-Texto "$p\manifesto.json" (Set-Marca (Read-Texto "$r\app\manifesto.json") '"name":"Tuca Care","short_name":"Tuca Care"' '"name":"Tuca Care DEV","short_name":"Tuca DEV"') }
Save-Texto "$p\index.html" $html; Save-Texto "$p\estilo.css" $css; Save-Texto "$p\regras.js" $regras; Save-Texto "$p\app.js" $app; Save-Texto "$p\leitura.js" $leituraJs; Save-Texto "$p\remedios.js" $remediosJs; Save-Texto "$p\racao.js" $racaoJs
$sw = Remove-Anotacao (Read-Texto "$r\app\sw.js")
if ($dev) { $sw = Set-Marca $sw "a.titulo || 'Tuca Care'" "'DEV: ' + (a.titulo || 'Tuca Care')" }
$sha = [Security.Cryptography.SHA256]::Create()
$versao = 'tuca-' + ([BitConverter]::ToString($sha.ComputeHash($e.GetBytes($html + $css + $regras + $leituraJs + $remediosJs + $racaoJs + $app + $sw))) -replace '-').Substring(0, 12).ToLower()
Save-Texto "$p\sw.js" $sw.Replace("'desenvolvimento'", "'$versao'")
Save-Texto "$p\_worker.js" (Read-Texto "$r\app\_worker.js").Replace("{ IMPRESSAO: '', SCRIPT: '', RELE: '', LEITURA: false }", "{ IMPRESSAO: '$Impressao', SCRIPT: '$Script', RELE: '$Rele', LEITURA: $(if ($Leitura) { 'true' } else { 'false' }) }")

# ---------- Google ----------
New-Item -ItemType Directory -Force "$saida\publicar-google" | Out-Null
$gs = ('Regras', 'Servidor', 'Instalar' | ForEach-Object { Read-Texto "$r\servidor\$_.gs" }) -join "`n"
$gs = $gs.Replace("IMPRESSAO_DO_ENDERECO = ''", "IMPRESSAO_DO_ENDERECO = '$Impressao'").Replace("ENDERECO_DO_PORTEIRO = ''", "ENDERECO_DO_PORTEIRO = '$Endereco'")
if ($dev) {
  $gs = Set-Marca $gs "createFolder('Tuca Care')" "createFolder('Tuca Care DEV')"
  $gs = Set-Marca $gs "SpreadsheetApp.create('Registros')" "SpreadsheetApp.create('Registros DEV')"
  $gs = Set-Marca $gs "'Tuca Care: ' + a.titulo" "'Tuca Care DEV: ' + a.titulo"
  $gs = "// AMBIENTE DE DESENVOLVIMENTO: só dados inventados`n" + $gs + "`n" + (Read-Texto "$r\testes\DadosTeste.gs") + "`n" + (Read-Texto "$r\testes\Dev.gs")
}
Save-Texto "$saida\publicar-google\Codigo.gs" $gs

if ($Ambiente) {
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  if (Test-Path "$saida\publicar.zip") { Remove-Item "$saida\publicar.zip" }
  $z = [IO.Compression.ZipFile]::Open("$saida\publicar.zip", 'Create')
  try { Get-ChildItem $p -Recurse -File | ForEach-Object { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $_.FullName, $_.FullName.Substring($p.Length + 1).Replace('\', '/')) } } finally { $z.Dispose() }
}
if ($dev) { "Versão $versao, ambiente dev, em dev\"; return }

# ---------- demonstração ----------
$fecha = '<' + '/script>'
$cssDemo = $css
foreach ($f in 'fraunces-variavel', 'figtree-variavel') { $cssDemo = $cssDemo.Replace("fontes/$f.woff2", 'data:font/woff2;base64,' + (Get-Base64 "$d\design\fontes\$f.woff2")) }
$tuca = 'data:image/webp;base64,' + (Get-Base64 "$r\app\imagens\tuca.webp")
function Get-Servidor($pasta) { (('Regras', 'Servidor', 'Instalar' | ForEach-Object { Read-Texto "$pasta\$_.gs" }) + (Read-Texto "$r\testes\DadosTeste.gs")) -join "`n" }
$servidor = Get-Servidor "$r\servidor"
$montaServidor = (Read-Texto "$r\testes\falso-google.js") + "`nfunction servidorEmMemoria(G) {`nconst { " + 'PropertiesService, LockService, CacheService, Utilities, SpreadsheetApp, DriveApp, ContentService, UrlFetchApp, MailApp, Session, ScriptApp' + " } = G.servicos;`n$servidor`nreturn { atender, doPost, instalar, atualizarEstrutura, ligar, carregarDadosIniciais, dadosIniciais, carregarFicticios, limparFicticios, exemploRacao, tarefaDiaria, enviarAvisos, lembrarRemedios, ligarLembretes, copiaDiaria, verificarPorFora, restaurarCopia, prop, sha256, ler, configurar(i, u) { IMPRESSAO_DO_ENDERECO = i; ENDERECO_DO_PORTEIRO = u; } };`n}"
$liga = "const _s = servidorEmMemoria(falsoGoogle()); _s.instalar(); _s.carregarFicticios(); _s.copiaDiaria();`nwindow.TUCA_API = async c => { await new Promise(ok => setTimeout(ok, 250)); return JSON.parse(JSON.stringify(_s.atender(JSON.parse(JSON.stringify(c))))); };`n" + (Read-Texto "$r\testes\leitor-falso.js") + "`nwindow.TUCA_LEITOR = leitorFalso(paginaInventada(c => _s.atender(c)));"
$demo = $html -replace '<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\r?\n', ''
$demo = $demo.Replace('<link rel="stylesheet" href="estilo.css">', "<style>`n$cssDemo`n</style>")
$demo = $demo.Replace('<div class="tile"></div>', '<div class="tile"></div><div class="demo">Prévia com dados inventados. Tudo some ao fechar.<span id="exemplos"></span></div>')
$demo = $demo.Replace('<script src="regras.js">' + $fecha, "<script>`n$regras`n$fecha`n<script>`n$montaServidor`n$liga`n$fecha")
$demo = $demo.Replace('<script src="leitura.js">' + $fecha, "<script>`n$leituraJs`n$fecha")
$demo = $demo.Replace('<script src="remedios.js">' + $fecha, "<script>`n$remediosJs`n$fecha")
$bolsas = (0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100 | ForEach-Object { "$_`:'data:image/webp;base64,$(Get-Base64 "$r\app\imagens\racao-$_.webp")'" }) -join ','
$demo = $demo.Replace('<script src="racao.js">' + $fecha, "<script>`nwindow.TUCA_IMAGENS={$bolsas};`n$racaoJs`n$fecha")
$demo = $demo.Replace('</body>', "<script>`n" + (Read-Texto "$r\testes\exemplos-racao.js") + "`n$fecha`n</body>")
$demo = $demo.Replace('<script src="app.js">' + $fecha, "<script>`n" + $app.Replace('imagens/tuca.webp', $tuca) + "`n$fecha")
$demo = $demo.Replace('imagens/tuca-192.png', 'data:image/png;base64,' + (Get-Base64 "$r\app\imagens\tuca-192.png"))
Save-Texto "$r\demonstracao.html" $demo
Save-Texto "$r\testes\servidor-montado.js" $montaServidor
# O servidor em uso hoje, com dados inventados, para testar a atualização por cima dele
$i = $montaServidor.IndexOf("`nfunction servidorEmMemoria(")
Save-Texto "$r\testes\servidor-etapa1.js" $montaServidor.Substring($i).Replace($servidor, (Get-Servidor "$r\testes\servidor-anterior")).Replace('servidorEmMemoria', 'servidorEtapa1').Replace('instalar, atualizarEstrutura,', 'instalar,').Replace('lembrarRemedios, ligarLembretes,', '')

"Versão $versao"
Get-ChildItem $p -Recurse -File | ForEach-Object { '{0,8} {1}' -f $_.Length, $_.FullName.Substring($p.Length + 1) }
'{0,8} demonstracao.html' -f (Get-Item "$r\demonstracao.html").Length
