# Endereço local para ver o aplicativo: só atende este computador e só arquivos da montagem.
#   http://localhost:8796/            demonstração
#   http://localhost:8796/c/CODIGO/   pacote de publicação com o servidor em memória (testa o modo sem internet)
$r = Split-Path $PSScriptRoot; $e = New-Object Text.UTF8Encoding $false; $x = '<' + '/script>'
$tipos = @{ '.html' = 'text/html;charset=utf-8'; '.css' = 'text/css;charset=utf-8'; '.js' = 'text/javascript;charset=utf-8'; '.json' = 'application/json'; '.woff2' = 'font/woff2'; '.webp' = 'image/webp'; '.png' = 'image/png' }
$l = New-Object Net.HttpListener; $l.Prefixes.Add('http://localhost:8796/'); $l.Start(); 'Pronto em http://localhost:8796/'
while ($true) {
  $c = $l.GetContext(); $p = $c.Request.Url.AbsolutePath; $b = $null; $t = '.html'
  try {
    if ($p -eq '/') { $b = [IO.File]::ReadAllBytes("$r\demonstracao.html") }
    elseif ($p -match '^/pdf/(pdf(\.worker)?\.js)$') { $t = '.js'; $b = [IO.File]::ReadAllBytes("$r\publicar\pdf\$($Matches[1])") }
    elseif ($p -match '^/c/[A-Z0-9]{32}/([\w./-]*)$' -and $p -notmatch '\.\.|_worker') {
      $n = $Matches[1]
      if ($n -eq '') {
        $h = [IO.File]::ReadAllText("$r\publicar\index.html", $e).Replace('<script src="app.js">', "<script src=`"servidor-demo.js`">$x<script src=`"app.js`">")
        $b = $e.GetBytes($h)
      }
      elseif ($n -eq 'servidor-demo.js') { $t = '.js'; $b = $e.GetBytes([IO.File]::ReadAllText("$PSScriptRoot\servidor-montado.js", $e) + "`nconst _s=servidorEmMemoria(falsoGoogle());_s.instalar();_s.carregarFicticios();window.TUCA_API=async c=>{const r=await fetch('ping.json',{method:'POST'});if(!r.ok)throw 0;return JSON.parse(JSON.stringify(_s.atender(JSON.parse(JSON.stringify(c)))))};") }
      elseif ($n -eq 'ping.json') { $t = '.json'; $b = $e.GetBytes('{}') }
      elseif (Test-Path "$r\publicar\$n" -PathType Leaf) { $t = [IO.Path]::GetExtension($n); $b = [IO.File]::ReadAllBytes("$r\publicar\$n") }
    }
    if ($p -like '/c/*') { $c.Response.Headers['Content-Security-Policy'] = [regex]::Match([IO.File]::ReadAllText("$r\app\_worker.js", $e), "'content-security-policy': `"([^`"]+)`"").Groups[1].Value } # a mesma proteção do site em uso
    if ($b) { $c.Response.ContentType = $tipos[$t]; $c.Response.Headers['Cache-Control'] = 'no-store'; $c.Response.OutputStream.Write($b, 0, $b.Length) } else { $c.Response.StatusCode = 404 }
  } catch { } finally { try { $c.Response.Close() } catch { } }
}
