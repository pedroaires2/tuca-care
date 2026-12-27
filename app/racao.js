// Tuca Care: Tuca Food, o estoque de ração. As contas ficam em regras.js, iguais no servidor. Nada aqui usa IA.
'use strict';

// ---------- Textos e figura ----------
const gramas = porDia => Math.round(porDia * 1000) + ' g por dia';
const peso = kg => kg >= 1 ? quilos(Math.round(kg * 10) / 10) : Math.max(10, Math.round(kg * 100) * 10) + ' g'; // estimativa: sem casas a mais
const diaMes = d => br(d).slice(0, 5);
const textoEstoque = e => !e.kg ? 'Pela conta, a ração já acabou.' : `Cerca de ${peso(e.kg)}, ${e.cheios ? `acaba em ${plural(e.cheios, 'dia', 'dias')} (${diaMes(e.acaba)})` : 'acaba hoje'}`;
const imagemRacao = n => window.TUCA_IMAGENS?.[n] || `imagens/racao-${n}.webp`;
const bolsa = (mostra, nivel) => `<span class="bolsa"><strong class="pct">${mostra}%</strong><img src="${imagemRacao(nivel)}" width="330" height="384" alt=""></span>`;
const duracao = c => plural(diasEntre(c.inicio, c.fim), 'dia', 'dias');

// ---------- Início ----------
function cartaoRacao(t, h) {
  const r = estadoRacao(t, h), e = r.estoque, g = r.guardados[0], cartao = (mostra, nivel, texto, marca) => `<button class="racao" data-go="racao">${bolsa(mostra, nivel)}<span class="txt"><span>${esc(texto)}</span>${marca}<span class="ver">Ver detalhes</span></span></button>`;
  let c;
  if (r.codigo === 'nenhum') c = `<p class="mut">Registre o pacote e veja quando a ração vai acabar.</p><button class="btn mais" data-a="racao">Registrar ração</button>`;
  else if (r.codigo === 'guardado') c = linhaBotao(g.name, quilos(g.kg) + ', guardado', 'Abri hoje', `data-a="abrirpacote" data-id="${esc(g.id)}"`);
  else if (r.codigo === 'acabou') c = cartao(0, 0, 'A ração acabou em ' + br(r.usados.at(-1).fim) + '.', tag('Esgotada', 'bad')) + '<button class="btn pri full" data-a="racao">Comprei ração</button>';
  else c = cartao(e.mostra, e.nivel, textoEstoque(e), tag(e.texto, e.cor)) + (!e.kg || r.avisar ? `<button class="btn pri full" data-go="racao">${e.kg ? 'Está acabando: o que fazer' : 'Acabou mesmo?'}</button>` : r.falta ? '<button class="btn pri full" data-a="racao">Comprei ração</button>' : '') + (g ? `<p class="mut" style="margin-top:10px">Já tem um pacote guardado.</p>` : r.falta && r.confirmado ? `<p class="mut" style="margin-top:10px">Falta comprar. Estoque conferido em ${br(r.confirmado)}.</p>` : '');
  return `<div class="bloco"><h2>Tuca Food</h2>${c}</div>`;
}
const racaoPedeAtencao = (t, h) => { const r = estadoRacao(t, h); return r.falta || r.codigo === 'acabou' || !!r.estoque && !r.estoque.kg; };

// ---------- Tela ----------
function telaRacao(t, h) {
  const r = estadoRacao(t, h), c = r.atual, e = r.estoque, m = mediasRacao(r), topo = sub => `<header><h1>Tuca Food</h1><p class="mut">${esc(sub)}</p></header>`, comprar = (p = 'pri ') => `<button class="btn ${p}full" data-a="racao">Comprei ração</button>`;
  if (r.codigo === 'nenhum') return topo('Quanto falta para a ração acabar') + '<div class="bloco"><h2>Nenhum pacote ainda</h2><p>Informe os quilos e quanto tempo costuma durar. O aplicativo faz a conta e avisa antes de acabar.</p><div class="acoes" style="margin-top:16px"><button class="btn pri full" data-a="racao">Registrar ração</button></div></div>';
  const op = (a, n, k = '') => `<button class="btn ${k}full" data-a="${a}">${n}</button>`;
  let agora;
  if (c) {
    const pergunta = !e.kg ? ['Acabou mesmo?', op('racaoacabou', 'Sim, acabou', 'pri ') + op('corrigirracao', 'Ainda tem') + (r.guardados.length ? '' : comprar(''))]
      : r.avisar ? ['Está acabando', '<p class="mut">Olhe o pacote e escolha:</p>' + comprar() + op('confirmarracao', 'A conta está certa, vou comprar') + op('corrigirracao', 'Tem outra quantidade') + op('racaoacabou', 'Já acabou')]
        : ['', (r.falta ? comprar() : '') + op('corrigirracao', 'Corrigir quantidade') + op('racaoacabou', 'Acabou') + (r.falta ? '' : comprar(''))];
    agora = `<div class="bloco"><h2>${esc(c.reg.name)}</h2><div class="racao grande">${bolsa(e.mostra, e.nivel)}<span class="txt"><span>${esc(textoEstoque(e))}</span>${tag(e.texto, e.cor)}</span></div>${r.falta && r.confirmado ? `<p class="mut">Falta comprar. Estoque conferido em ${br(r.confirmado)}.</p>` : ''}${pergunta[0] ? `<h3 style="margin-top:20px">${pergunta[0]}</h3>` : ''}<div class="acoes" style="margin-top:12px">${pergunta[1]}</div></div>`;
  } else agora = r.codigo === 'acabou' ? `<div class="bloco"><h2>Acabou</h2><div class="racao grande">${bolsa(0, 0)}<span class="txt"><span>O último pacote acabou em ${br(r.usados.at(-1).fim)}.</span>${tag('Esgotada', 'bad')}</span></div><div class="acoes" style="margin-top:12px">${comprar()}</div></div>` : '';
  const guardados = r.guardados.map(p => linhaBotao(p.name, quilos(p.kg) + ', comprado em ' + br(p.bought_on), 'Abri hoje', `data-a="abrirpacote" data-id="${esc(p.id)}"`)).join('');
  const dl = (a, b) => `<div class="row"><dt>${a}</dt><dd>${esc(b)}</dd></div>`, hist = historicoRacao(t, r), n = E.todaRacao ? hist.length : 6;
  return `${topo('Estoque de ração do Tuca')}<div class="grid two">${agora}<div class="grid">${guardados ? `<div class="bloco"><h2>Guardado</h2>${guardados}<p class="mut">Começa a contar quando o pacote em uso acabar.</p></div>` : ''}
${c ? `<div class="bloco"><h2>Este pacote</h2><dl class="perfil">${dl('Tamanho', quilos(c.reg.kg))}${dl('Compra', br(c.reg.bought_on))}${dl('Aberto em', br(c.inicio))}${dl('Consumo', gramas(c.reg.kg / c.reg.days))}${c.reg.amount === '' ? '' : dl('Valor pago', reais(c.reg.amount))}</dl><button class="btn mais" data-a="pacote" data-id="${esc(c.reg.id)}">Ver ou corrigir a compra</button></div>` : ''}
${m.pacotes ? `<div class="bloco"><h2>Na prática</h2><dl class="perfil">${dl('Consumo médio', gramas(m.porDia))}${dl('Último pacote durou', plural(m.ultimo.dias, 'dia', 'dias'))}${m.porMes === null ? '' : dl('Custo médio por mês', reais(m.porMes))}</dl><p class="mut">Média de ${plural(m.pacotes, 'pacote que já acabou', 'pacotes que já acabaram')}.</p></div>` : ''}</div>
<div class="bloco"><h2>Histórico</h2>${hist.slice(0, n).map(x => x.html).join('')}${hist.length > n ? `<button class="btn mais" data-a="todaracao">Ver todos os ${hist.length}</button>` : ''}</div></div>`;
}
const NOME_AJUSTE = (a, p) => a.kind === 'ended' ? 'Acabou' : (a.kind === 'confirm' ? 'Estoque conferido: ' : 'Quantidade corrigida: ') + (p ? Math.ceil(a.kg / p.kg * 100 - FOLGA) + '%' : quilos(a.kg));
function historicoRacao(t, r) {
  const l = [], por = (data, ordem, html) => l.push({ k: data + ordem, html }), onde = {};
  [...r.usados, ...(r.atual ? [r.atual] : [])].forEach(c => onde[c.reg.id] = c);
  t.food_purchase.forEach(p => {
    const c = onde[p.id], fim = c?.fim ? (c.como === 'acabou' ? `. Durou ${duracao(c)}, previsto ${plural(Math.round(p.days), 'dia', 'dias')}` : `. Trocado em ${br(c.fim)}, com cerca de ${peso(c.sobra)}`) : '';
    por(p.bought_on, p.created_at || '9', linhaReg('food_purchase', p, 'Compra: ' + p.name, `${br(p.bought_on)}. ${quilos(p.kg)}${p.amount === '' ? '' : ', ' + reais(p.amount)}${fim}`, '', ''));
  });
  t.food_adjustment.forEach(a => { const p = t.food_purchase.find(x => x.id === a.purchase_id); if (p) por(a.on_date, a.created_at || '9', linhaReg('food_adjustment', a, NOME_AJUSTE(a, p), br(a.on_date) + (PESSOAS.includes(a.created_by) ? ', por ' + a.created_by : ''), '', '')); });
  (E.dados.avisos_racao || []).forEach(a => por(a.dia, 'a', linhaTxt('Aviso das 18h', `${br(a.dia)}. ${a.titulo}`, a.ok ? '' : 'Não chegou', 'bad')));
  return l.sort((a, b) => a.k < b.k ? 1 : -1);
}
function verPacote(id) {
  const t = tabelas(), p = t.food_purchase.find(x => x.id === id); if (!p) return avisar('Este pacote não existe mais.');
  const r = estadoRacao(t, hoje()), c = [...r.usados, r.atual].find(x => x?.reg.id === id), dl = (a, b) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`;
  abrir(`<h2 id="jt">${esc(p.name)}</h2><dl>${dl('Tamanho', quilos(p.kg))}${dl('Compra', br(p.bought_on))}${p.amount === '' ? '' : dl('Valor pago', reais(p.amount))}${dl('Aberto em', c ? br(c.inicio) : 'Ainda guardado')}${dl('Duração prevista', plural(Math.round(p.days), 'dia', 'dias'))}${c?.fim ? dl(c.como === 'acabou' ? 'Durou' : 'Usado por', duracao(c)) : ''}${c?.como === 'trocado' ? dl('Sobra ao trocar', 'cerca de ' + peso(c.sobra)) : ''}${p.note ? dl('Observação', p.note) : ''}</dl><p class="mut" style="margin-top:12px">${p._pendente ? 'Ainda não enviado. Guardado neste aparelho.' : `Registrado ${quemFez(p.created_by)} em ${quando(p.created_at)}.`}</p>
${p._pendente ? `<button class="btn full danger" data-a="descartar" data-id="${esc(id)}">Descartar</button>` : `<button class="btn pri full" data-a="mudarpacote" data-id="${esc(id)}">Corrigir a compra</button><details class="opcoes"><summary></summary><button class="btn full" data-a="historico" data-id="${esc(id)}">Ver alterações</button><button class="btn full danger" data-a="excluir" data-t="food_purchase" data-id="${esc(id)}">Excluir</button></details>`}<button class="btn full quiet" data-a="fechar">Fechar</button>`);
}
function verAjuste(id) {
  const t = tabelas(), a = t.food_adjustment.find(x => x.id === id); if (!a) return;
  const p = t.food_purchase.find(x => x.id === a.purchase_id);
  abrir(`<h2 id="jt">${esc(NOME_AJUSTE(a, p))}</h2><p>${esc(p?.name || 'Pacote excluído')}, em ${br(a.on_date)}.</p><p class="mut" style="margin-top:12px">${a._pendente ? 'Ainda não enviado. Guardado neste aparelho.' : `Registrado ${quemFez(a.created_by)} em ${quando(a.created_at)}.`}</p><button class="btn full danger" data-a="${a._pendente ? 'descartar' : 'excluir'}" data-t="food_adjustment" data-id="${esc(id)}">${a._pendente ? 'Descartar' : 'Excluir'}</button><button class="btn pri full" data-a="fechar">Fechar</button>`);
}

// ---------- Compra ----------
function formRacao(reg) {
  const t = tabelas(), r = estadoRacao(t, hoje()), ant = [...t.food_purchase].sort((a, b) => a.bought_on < b.bought_on ? 1 : -1)[0], ult = mediasRacao(r).ultimo, id = reg?.id || novoId();
  const aberto = reg ? campo(['opened_on', 'Aberto em', 'date', 'Vazio: ainda está guardado.'], reg.opened_on) : campo(['aberto', 'Já abriu o pacote?', 'escolha', () => [['', 'Escolha'], ['hoje', 'Sim, hoje'], ['outro', 'Sim, em outro dia'], ['nao', 'Ainda não']]], '') + `<div data-outro hidden>${campo(['opened_on', 'Aberto em', 'date'], '')}</div>`;
  const d = abrir(`<form novalidate><h2 id="jt">${reg ? 'Corrigir a compra' : 'Compra de ração'}</h2>${campo(['name', 'Marca', 'texto'], reg ? reg.name : ant?.name)}${campo(['kg', 'Quantos quilos', 'numero', 'Exemplo: 12 ou 2,5'], reg?.kg)}${campo(['bought_on', 'Dia da compra', 'date'], reg ? reg.bought_on : hoje())}${aberto}
<div class="field"><label for="f-dura">Quanto tempo deve durar</label><div class="par"><input type="text" id="f-dura" name="dura" inputmode="decimal" autocomplete="off" aria-describedby="f-dura-a" value="${reg ? esc(String(reg.days).replace('.', ',')) : ''}"><select name="un" aria-label="Dias, semanas ou meses">${[[1, 'dias'], [7, 'semanas'], [30, 'meses']].map(([v, n]) => `<option value="${v}"${v === (reg ? 1 : 30) ? ' selected' : ''}>${n}</option>`).join('')}</select></div><p class="help" id="f-dura-a" data-ajuda="Um palpite já serve. Dá para corrigir depois.">Um palpite já serve. Dá para corrigir depois.</p><button type="button" class="btn quiet sugestao" hidden></button></div>
${campo(['amount', 'Valor pago, em reais', 'numero', 'Se quiser.'], reg?.amount)}${campo(['note', 'Observação', 'texto', 'Se quiser.'], reg?.note)}<p class="resumo" role="status"></p><button class="btn pri full">${reg ? 'Salvar' : 'Registrar'}</button><button type="button" class="btn full quiet" data-a="fechar">Cancelar</button></form>`);
  const form = $('form', d), el = form.elements, bot = $('.btn.pri', form), sug = $('.sugestao', form); let palpite = 0;
  const montar = () => {
    const v = n => el[n].value.trim(), dias = v('dura') === '' ? '' : numero(v('dura')) * el.un.value, abriu = reg ? v('opened_on') : { hoje: hoje(), outro: v('opened_on') }[v('aberto')] || '';
    return { ...(reg || {}), id, name: v('name'), bought_on: v('bought_on'), kg: v('kg'), days: dias, amount: v('amount'), opened_on: abriu, note: v('note') };
  };
  const pintar = () => {
    if (!reg) $('[data-outro]', form).hidden = el.aberto.value !== 'outro';
    const x = montar(), kg = numero(x.kg); palpite = !reg && ult && kg > 0 ? Math.round(ult.dias * kg / ult.kg) : 0; // no ritmo real do último pacote que acabou
    sug.hidden = !palpite || x.days === palpite; if (palpite) sug.textContent = `Pelo último pacote, dura ${plural(palpite, 'dia', 'dias')}. Usar`;
    const v = validar('food_purchase', x, hoje()), pronto = v.ok && (reg || el.aberto.value && !(el.aberto.value === 'outro' && !x.opened_on));
    $('.resumo', form).textContent = pronto ? textoCompra({ ...v.valor, id, created_at: reg?.created_at }) : '';
  };
  sug.onclick = () => { el.dura.value = palpite; el.un.value = '1'; limparErros(form); pintar(); };
  form.oninput = () => { limparErros(form); pintar(); }; pintar();
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const x = montar(), v = validar('food_purchase', x, hoje()), erros = { ...v.erros };
    if (erros.days) { erros.dura = x.days === '' ? 'Informe quanto tempo deve durar.' : erros.days; delete erros.days; }
    if (!reg && !el.aberto.value) erros.aberto = 'Escolha uma opção.';
    if (!reg && el.aberto.value === 'outro' && !x.opened_on) erros.opened_on = 'Informe o dia.';
    if (erros.opened_on && el.aberto?.value === 'hoje') { erros.bought_on = 'A compra não pode ser depois de hoje.'; delete erros.opened_on; }
    // As duas datas estão na tela: mostra o conflito nas duas, porque a errada pode ser qualquer uma
    if (erros.opened_on && dataValida(x.bought_on) && dataValida(x.opened_on) && x.opened_on < x.bought_on) { erros.bought_on = `O pacote foi aberto em ${br(x.opened_on)}, antes desta data. Confira o dia da compra.`; erros.opened_on = `A compra está em ${br(x.bought_on)}. Confira as duas datas.`; }
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    const rot = bot.textContent; bot.disabled = true; bot.textContent = 'Gravando...';
    try {
      const g = await salvar('food_purchase', x, { novo: !reg, versao: reg?.updated_at });
      if (g.situacao === 'desistiu') return;
      if (g.situacao === 'invalido') return mostrarErros(form, g.erros);
      fechar(); depoisDeGravar('food_purchase', g, 'Compra registrada. ' + textoCompra(g.reg || v.valor).replace(/^.*? por dia\. /, ''));
      if (reg && g.situacao === 'gravada') avisar('Compra corrigida.');
    } finally { bot.disabled = false; bot.textContent = rot; }
  };
}
// Diz o que vai acontecer com este pacote, usando as mesmas regras do estoque
function textoCompra(p) {
  const t = tabelas(), r = estadoRacao({ ...t, food_purchase: [...t.food_purchase.filter(x => x.id !== p.id), p] }, hoje()), dia = `São cerca de ${gramas(p.kg / p.days)}.`;
  if (r.atual?.reg.id === p.id) return `${dia} ${!r.estoque.kg ? 'Pela conta, já teria acabado.' : 'Deve acabar em ' + br(r.estoque.acaba) + '.'}`;
  if (r.guardados.some(x => x.id === p.id)) return `${dia} Fica guardado${r.atual ? ' e começa a contar quando o atual acabar' : '. Quando abrir, toque em Abri hoje'}.`;
  return dia + ' Entra no histórico: já há um pacote mais novo em uso.';
}

// ---------- Corrigir, confirmar e acabar ----------
async function ajustarRacao(kind, kg, texto) {
  const c = estadoRacao(tabelas(), hoje()).atual; if (!c) { atualizar(); return avisar('Este pacote já foi encerrado.'); }
  const g = await salvar('food_adjustment', { id: novoId(), purchase_id: c.reg.id, on_date: hoje(), kind, kg });
  fechar(); depoisDeGravar('food_adjustment', g, texto());
}
function corrigirRacao() {
  const c = estadoRacao(tabelas(), hoje()), p = c.atual?.reg; if (!p) return avisar('Não há pacote em uso.');
  const d = abrir(`<form novalidate><h2 id="jt">Quanto ainda tem?</h2><p class="mut">Arraste até a figura ficar parecida com o pacote.</p><div class="bolsa medir"><strong class="pct"></strong><div class="pilha">${NIVEIS_RACAO.map(n => `<img src="${imagemRacao(n)}" width="330" height="384" alt="" data-n="${n}">`).join('')}</div></div><input type="range" min="0" max="100" step="1" value="${c.estoque.mostra}" aria-label="Quanto resta no pacote, em porcentagem"><p class="resumo" role="status"></p><button class="btn pri full">Salvar</button><button type="button" class="btn full quiet" data-a="fechar">Cancelar</button></form>`), form = $('form', d), barra = $('input[type=range]', d), bot = $('.btn.pri', d);
  const medida = () => medidaRacao(p, p.kg * barra.value / 100, hoje());
  const pintar = () => {
    const m = medida(); $('.pct', d).textContent = m.mostra + '%'; $$('.pilha img', d).forEach(i => i.classList.toggle('on', +i.dataset.n === m.nivel));
    $('.resumo', d).textContent = m.kg ? textoEstoque(m) + '.' : 'O pacote será encerrado.'; bot.textContent = m.kg ? 'Salvar' : 'Marcar que acabou'; barra.setAttribute('aria-valuetext', m.mostra + '%'); barra.style.setProperty('--p', barra.value + '%');
  };
  barra.oninput = pintar; pintar();
  form.onsubmit = async e => { e.preventDefault(); if (bot.disabled) return; bot.disabled = true; const m = medida(); m.kg ? await ajustarRacao('set', m.kg, () => 'Quantidade corrigida.') : await ajustarRacao('ended', 0, textoAcabou); bot.disabled = false; };
}
const textoAcabou = () => { const r = estadoRacao(tabelas(), hoje()); return r.atual ? 'Encerrado. O pacote guardado começou hoje.' : 'Encerrado. Registre a próxima compra quando chegar.'; };
const ACOES_RACAO = {
  racao: () => formRacao(),
  pacote: b => verPacote(b.dataset.id),
  mudarpacote: b => formRacao(tabelas().food_purchase.find(x => x.id === b.dataset.id)),
  corrigirracao: () => corrigirRacao(),
  async confirmarracao(b) { if (b.disabled) return; b.disabled = true; const e = estadoRacao(tabelas(), hoje()).estoque; await ajustarRacao('confirm', e?.kg || 0, () => 'Certo. O aviso das 18h para; o lembrete fica no Início até a compra.'); b.disabled = false; },
  async racaoacabou() { if (await perguntar('<h2 id="pt">A ração acabou?</h2><p>O pacote é encerrado para todos e fica no histórico.</p>', [['sim', 'Sim, acabou', 'pri'], ['', 'Ainda não', 'quiet']]) === 'sim') await ajustarRacao('ended', 0, textoAcabou); },
  async abrirpacote(b) {
    const p = tabelas().food_purchase.find(x => x.id === b.dataset.id), r = estadoRacao(tabelas(), hoje()); if (!p || p._pendente) return avisar('Espere este registro ser enviado.');
    if (r.atual && await perguntar(`<h2 id="pt">Começar este pacote?</h2><p>O que está em uso ${r.estoque.kg ? `ainda tem cerca de ${peso(r.estoque.kg)}. Ele` : ''} será encerrado.</p>`, [['sim', 'Começar hoje', 'pri'], ['', 'Cancelar', 'quiet']]) !== 'sim') return;
    const g = await salvar('food_purchase', { ...p, opened_on: hoje() }, { novo: false, versao: p.updated_at }); desenhar(); if (g.situacao === 'mudou') atualizar();
    avisar(g.situacao === 'gravada' ? 'Pacote em uso desde hoje.' : MOTIVO[g.situacao] || 'Não consegui gravar. Tente de novo.');
  },
  todaracao() { E.todaRacao = true; desenhar(); }
};
