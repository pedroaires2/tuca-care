// SÓ NA PRÉVIA: troca o exemplo de ração e simula o aviso das 18h. Não entra no pacote publicado.
{
  const caixa = document.querySelector('#exemplos'), quais = { normal: 'Normal', acabando: 'Acabando', zero: 'Chegou a zero', acabou: 'Acabou', guardado: 'Com pacote guardado', vazio: 'Sem ração' };
  caixa.innerHTML = ` <label style="display:inline-flex;align-items:center;gap:8px;margin:0">Ração: <select style="width:auto;min-height:36px;padding:4px 8px">${Object.entries(quais).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label> <button class="btn quiet" style="min-height:36px;padding:4px 8px">Ver o aviso das 18h</button>`;
  caixa.querySelector('select').onchange = async e => { _s.exemploRacao(e.target.value); E.todaRacao = false; await atualizar(); };
  caixa.querySelector('button').onclick = () => {
    document.querySelector('#falso-aviso')?.remove();
    const a = [...avisosDeCompra(tabelas(), somarDias(hoje(), 1), '18:00', []), ...avisosDeRacao(tabelas(), hoje(), '18:00', [])][0], n = document.createElement('button');
    if (!a) return avisar('Nesta situação, o aviso das 18h não sai.');
    n.id = 'falso-aviso'; n.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);width:min(380px,calc(100vw - 24px));z-index:99;display:flex;gap:12px;align-items:center;text-align:left;padding:14px;border:0;border-radius:18px;background:#f4f4f6;color:#111;box-shadow:0 8px 30px rgba(0,0,0,.35);font:15px/1.35 system-ui';
    n.innerHTML = `<img src="imagens/tuca-192.png" alt="" style="width:44px;height:44px;border-radius:10px;flex:none"><span><strong style="display:block">${esc(a.titulo)}</strong>${esc(a.corpo)}</span>`;
    n.onclick = () => { n.remove(); ir(a.tela); }; document.body.append(n); setTimeout(() => n.remove(), 12000);
  };
}
