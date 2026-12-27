// Tuca Care, bloco 2B: remédios com horário. As regras de horário e de dose repetida ficam em regras.js, iguais no servidor.
'use strict';

// ---------- Entender o que está escrito ----------
// Só sugere o que está claro no papel; a pessoa sempre confere. Na dúvida, devolve vazio. Nunca calcula dose.
function interpretarUso(uso) {
  const texto = String(uso || '').normalize('NFC'); let s = [...texto].map(c => c.normalize('NFD')[0]).join('').toLowerCase(); // mesmo tamanho do original
  const N = { uma: 1, duas: 2, tres: 3, quatro: 4 }, usados = [], achados = new Set();
  const incerto = /\d\s*(?:a|-|ou|ate)\s*\d+\s*(?:x|vez|h|dia|semana)|se necess|se houver|se dor|em caso|se precis/.test(s);
  const cada = (re, fn) => { s = s.replace(re, (m, ...g) => { const h = fn(g); if (h) achados.add(h); usados.push([g.find(x => typeof x === 'number'), m.length]); return ' '.repeat(m.length); }); };
  cada(/(?:\ba cada|\bde)\s*(\d+)\s*(?:em\s*\1\s*)?(?:hs?|hrs?|horas?)\b/g, g => +g[0]);
  cada(/\b(\d+)\s*(?:\/|em)\s*\1\s*(?:hs?|hrs?|horas?)\b/g, g => +g[0]);
  cada(/\b(\d+|uma|duas|tres|quatro)\s*(?:x|vez(?:es)?)\s*(?:ao|por|\/|a)?\s*dia\b/g, g => 24 / (N[g[0]] || +g[0]));
  cada(/\b(sid|bid|tid|qid)\b/g, g => ({ sid: 24, bid: 12, tid: 8, qid: 6 }[g[0]]));
  cada(/\bdia sim,? (?:e )?(?:outro|dia) nao\b|\b(?:em )?dias alternados\b|\ba cada (?:2|dois) dias\b/g, () => 48);
  cada(/\b(?:a cada (?:7|sete) dias|(?:1|uma)\s*(?:x|vez) (?:por|na) semana|semanalmente)\b/g, () => 168);
  cada(/\b(?:diariamente|todos os dias|todo dia)\b/g, () => 24);
  const dias = new Set(), nao = /(?:apos|depois de|a cada|em|ha)\s*\d+\s*(?:dias?|semanas?)/.test(s);
  if (!nao) s = s.replace(/(?:\b(?:por|durante)\s*)?\b(\d+)\s*(dias?|semanas?)\b/g, (m, n, u, i) => { dias.add(+n * (u[0] === 's' ? 7 : 1)); usados.push([i, m.length]); return ' '.repeat(m.length); });
  const e = [...achados], d = [...dias], l = [...texto];
  usados.forEach(([i, n]) => { for (let k = i; k < i + n; k++) l[k] = ' '; });
  const dose = l.join('').replace(/\s+/g, ' ').replace(/(?:\s*[,;.]\s*)+$|^(?:\s*[,;.]\s*)+/g, '').replace(/\s*[,;]\s*[,;]\s*/g, ', ').trim();
  return { cada: !incerto && e.length === 1 && INTERVALOS[e[0]] ? e[0] : '', dias: !incerto && d.length === 1 && d[0] >= 1 && d[0] <= 365 ? d[0] : '', dose };
}

// ---------- Textos ----------
const agoraMin = () => momento(hoje(), horaAgora());
function textoHorarios(x) {
  if (!x.first_time || !x.every_hours) return '';
  if (+x.every_hours >= 24) return { 24: 'Todo dia', 48: 'Dia sim, dia não', 168: 'Uma vez por semana' }[x.every_hours] + ' às ' + x.first_time;
  const h = []; for (let i = 0; i < 24 / x.every_hours; i++) h.push(deMomento(momento('2026-01-01', x.first_time) + i * x.every_hours * 60).hora);
  h.sort(); return 'Todo dia às ' + h.slice(0, -1).join(', ') + ' e ' + h.at(-1);
}
const periodo = x => { const f = fimDoTratamento(x); return f ? `De ${br(x.starts_on)} a ${br(f)}, ${plural(+x.doses, 'dose', 'doses')}` : `A partir de ${br(x.starts_on)}, até vocês pararem`; };
const tratamentoDoItem = (nome, docId, t) => ativos(t.treatment).filter(x => x.document_id === docId && normal(x.product) === normal(nome)).sort((a, b) => !!a.ended_on - !!b.ended_on)[0]; // o que está valendo vem antes do parado
const notaAvisos = () => avisosLigados() ? '' : 'Os avisos estão desligados neste aparelho. <button type="button" class="btn quiet" data-a="ligar">Ligar avisos</button>';

// ---------- Perguntas depois da receita ----------
let rem = null; // { itens: [{ nome, uso, reg }], i, docId, feito, fim }
// anotar: receita nova. Cada remédio já entra como "falta comprar" antes da pergunta: fechar o aplicativo no meio não perde nada
async function lembretesDe(itens, docId, fim, anotar) {
  const t = tabelas(), faltam = itens.filter(x => !tratamentoDoItem(x.nome, docId, t));
  if (anotar && faltam.length) { await Promise.all(faltam.map(x => anotarCompra(x, docId))); desenhar(); }
  rem = { itens: faltam, i: 0, docId, fim, feito: itens.filter(x => !faltam.includes(x)).map(x => x.nome + ': já está nos lembretes') };
  faltam.length ? telaCompra() : fim(rem.feito);
}
const regCompra = (x, docId) => ({ id: x.id ||= novoId(), product: x.nome, dose: interpretarUso(x.uso).dose, instruction: x.uso, bought: false, document_id: docId, origin: 'documented' });
// Sem conexão ou com remédio parecido já na lista, não anota sozinho: a resposta da pessoa grava, como sempre
async function anotarCompra(x, docId) {
  const reg = regCompra(x, docId), v = validar('treatment', reg, hoje());
  if (!v.ok || conferir('treatment', { ...v.valor, id: reg.id }, tabelas(), hoje()).length) return;
  try { const r = await api('gravar', { tabela: 'treatment', reg: { ...v.valor, id: reg.id }, novo: true, versao: '', visto: [], quem: E.quem }); if (r.situacao === 'gravada') { aplicar('treatment', r.reg); x.reg = r.reg; } } catch { /* sem conexão */ }
}
async function tirarDaCompra(id) {
  try { const r = await api('excluir', { tabela: 'treatment', id }); if (r.situacao === 'gravada') { aplicar('treatment', r.reg); desenhar(); return true; } avisar(MOTIVO[r.situacao] || 'Não consegui tirar da lista. Tente de novo.'); } catch { avisar(MOTIVO['sem-rede']); }
  return false;
}
function telaCompra() {
  const x = rem.itens[rem.i];
  abrir(`<h2 id="jt">Já foi comprado?</h2>${rem.itens.length > 1 ? `<p class="mut">Remédio ${rem.i + 1} de ${rem.itens.length}</p>` : ''}<div class="remedio"><strong>${esc(x.nome)}</strong><span class="mut">${esc(x.uso || 'Sem instrução anotada')}</span></div><button class="btn pri full" data-a="remsim">Sim, já tenho</button><button class="btn full" data-a="remnao">Ainda não</button><button class="btn full quiet" data-a="rempular">Não quero lembrete</button>`);
}
function proximoRemedio(texto) { rem.feito.push(texto); rem.i++; rem.i < rem.itens.length ? telaCompra() : rem.fim(rem.feito); }
const prontoRemedio = feito => { const n = notaAvisos(); abrir(`<h2 id="jt">Pronto</h2><ul class="avisos">${feito.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${n ? `<p class="note" style="margin-top:12px">${n}</p>` : ''}<button class="btn pri full" data-a="fechar">Concluir</button>`); };

// base: { nome, uso, reg, docId, antigo }. reg = já cadastrado, faltava comprar. antigo = troca de horário de um lembrete em andamento
function formTratamento(base, feito) {
  const s = interpretarUso(base.uso), a = base.antigo, id = base.reg?.id || novoId(), resta = a ? situacaoTratamento(a, tabelas().treatment_dose, hoje(), horaAgora()).restam : null;
  const v = a ? { product: a.product, dose: a.dose, every_hours: a.every_hours } : { product: base.nome || '', dose: base.reg?.dose || s.dose, every_hours: s.cada };
  // Com tudo claro no papel, só falta a hora: o resto fica no resumo e abre para mudar. Se algo não foi entendido, já aparece aberto
  const nome = a ? a.product : base.nome, uso = a ? a.instruction : base.uso, claro = a || (nome && v.dose && s.cada && s.dias), hora = campo(['first_time', nome ? 'Hora da primeira dose' : 'Que horas você vai dar?', 'time'], a ? a.first_time : '');
  const resto = `${campo(['product', 'Remédio', 'texto'], v.product)}${campo(['dose', 'Quanto dar', 'texto', 'Como o veterinário escreveu.'], v.dose)}${campo(['every_hours', 'De quanto em quanto tempo', 'escolha', () => [['', 'Escolha'], ...Object.entries(INTERVALOS)]], v.every_hours)}${nome ? '' : hora}${a ? '' : campo(['dias', 'Por quantos dias', 'numero', 'Já começou? Conte só os que faltam. Vazio: até vocês pararem.'], s.dias)}${campo(['starts_on', 'Começar em', 'date'], hoje())}`;
  const d = abrir(`<form novalidate><h2 id="jt">${nome ? 'Que horas você vai dar?' : 'Lembrete de remédio'}</h2>${nome ? `<div class="remedio"><strong>${esc(nome)}</strong>${uso ? `<span class="mut">No papel: ${esc(uso)}</span>` : ''}</div>${hora}` : ''}${claro ? `<p class="resumo" role="status"></p><details class="ajuste"><summary></summary>${resto}</details>` : `${resto}<p class="resumo" role="status"></p>`}<button class="btn pri full">${a ? 'Mudar horário' : 'Ligar lembretes'}</button><button type="button" class="btn full quiet" data-a="fechar">Cancelar</button></form>`), form = $('form', d), bot = $('.btn.pri', form), el = form.elements;
  let escolheuDia = false; const folga = a ? 0 : 59; // está dando agora: a dose da última hora ainda vale. Na troca de horário não, para não repetir dose
  const montar = () => {
    const n = el.dias ? el.dias.value.trim() : '', dias = n === '' ? '' : numero(n), h = +el.every_hours.value;
    const ini = a && !escolheuDia ? proximaTroca(el.starts_on.value, el.first_time.value, h, agoraMin()) : { dia: el.starts_on.value, hora: el.first_time.value };
    return { dias, reg: { ...(base.reg || {}), id, product: el.product.value.trim(), dose: el.dose.value.trim(), instruction: a ? a.instruction : base.uso || '', bought: true, every_hours: el.every_hours.value, first_time: ini.hora, starts_on: ini.dia, doses: a ? (isFinite(resta) ? resta : '') : dias === '' || !h ? '' : Math.max(1, Math.ceil(dias * 24 / h)), ended_on: '', ended_time: '', document_id: a ? a.document_id : base.docId || base.reg?.document_id || '', origin: base.docId || base.reg?.document_id || a?.document_id ? 'documented' : 'manual' } };
  };
  const pintar = () => {
    if (!escolheuDia && el.first_time.value) el.starts_on.value = momento(hoje(), el.first_time.value) + folga <= agoraMin() && !(a && +el.every_hours.value < 24) ? somarDias(hoje(), 1) : hoje(); // hora que já passou: começa amanhã
    const { reg } = montar(); $('.resumo', form).textContent = reg.first_time && reg.every_hours && reg.starts_on ? resumoTratamento(reg) : '';
  };
  form.oninput = e => { if (e.target.name === 'starts_on') escolheuDia = true; limparErros(form); pintar(); }; pintar();
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const { reg, dias } = montar(), val = validar('treatment', reg, hoje()), erros = val.erros;
    if (dias !== '' && !(Number.isInteger(dias) && dias >= 1 && dias <= 365)) erros.dias = 'Escreva um número de dias, de 1 a 365.';
    if (!erros.first_time && !erros.starts_on && momento(reg.starts_on, reg.first_time) + folga <= agoraMin()) erros.starts_on = 'Este dia e horário já passaram. Escolha o próximo.';
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    const rot = bot.textContent; bot.disabled = true; bot.textContent = 'Gravando...';
    try {
      const r = await salvar('treatment', reg, { novo: !base.reg, versao: base.reg?.updated_at, visto: a ? [a.id] : [] });
      if (r.situacao === 'desistiu') return;
      if (r.situacao !== 'gravada' && r.situacao !== 'guardada') { if (r.situacao === 'mudou') atualizar(); return r.erros ? mostrarErros(form, r.erros) : avisar(MOTIVO[r.situacao] || 'Não consegui gravar. Tente de novo.'); }
      if (a && !await encerrar(a)) { desenhar(); return avisar('O horário novo foi gravado, mas o antigo continua. Abra o antigo em Saúde e toque em Parar lembretes.'); }
      desenhar(); feito(`${reg.product}: ${textoHorarios(reg).toLowerCase()}. ${periodo(reg)}.${r.situacao === 'guardada' ? ' Sem conexão: os avisos começam quando este aparelho voltar à internet.' : ''}`);
    } finally { bot.disabled = false; bot.textContent = rot; }
  };
}
// Ao mudar o horário no meio do dia, segue da próxima dose, sem pular a da noite
function proximaTroca(dia, hora, cada, agora) {
  if (!dia || !hora || !cada || cada >= 24) return { dia, hora };
  let m = momento(dia, hora); while (m <= agora) m += cada * 60;
  return deMomento(m);
}
function resumoTratamento(x) {
  const h = hoje(), f = fimDoTratamento(x), ini = x.starts_on === h ? 'hoje' : x.starts_on === somarDias(h, 1) ? 'amanhã' : 'em ' + br(x.starts_on);
  return `${x.dose ? x.dose + '. ' : ''}${textoHorarios(x)}. Começa ${ini}${+x.every_hours < 24 ? ', às ' + x.first_time + ',' : ''} e ${f ? `vai até ${br(f)}: ${plural(+x.doses, 'dose', 'doses')}` : 'segue até vocês pararem'}.`;
}
async function encerrar(x) { return (await salvar('treatment', { ...x, ended_on: hoje(), ended_time: horaAgora() }, { novo: false, versao: x.updated_at })).situacao === 'gravada'; }

// ---------- Doses na tela ----------
const COR_DOSE = { dada: 'ok', pulada: 'wait', atrasada: 'bad', agora: 'warn', depois: 'info' };
const textoDose = d => d.sit === 'dada' ? 'Dada às ' + d.reg.given_time + (d.reg.given_on !== d.dia ? ' de ' + br(d.reg.given_on) : '') + (d.reg.given_by ? ' por ' + d.reg.given_by : '') : d.sit === 'pulada' ? 'Não foi dada' : d.trat.dose || 'Veja a quantidade na receita';
function linhaDose(d, h) {
  const at = `data-a="dardose" data-id="${esc(d.trat.id)}" data-d="${d.dia}" data-h="${d.hora}"`, titulo = `${d.dia === h ? '' : d.dia === somarDias(h, -1) ? 'Ontem, ' : br(d.dia) + ', '}${d.hora}: ${d.trat.product}`;
  if (d.reg || d.sit === 'depois') return `<button class="row" ${at}><div><strong>${esc(titulo)}</strong><p class="mut">${esc(textoDose(d))}</p></div>${d.reg?._pendente ? tag('Não enviado', 'warn') : tag({ dada: 'Dada', pulada: 'Não dada', depois: 'Mais tarde' }[d.sit], COR_DOSE[d.sit])}</button>`;
  // Na hora certa, um toque resolve; o aviso na tela permite desfazer. Atrasada abre a janela, que orienta antes
  if (d.sit === 'agora') return `<div class="row"><div><strong>${esc(titulo)}</strong><p class="mut">${esc(textoDose(d))}</p><button class="btn quiet sob" ${at}>Outra hora ou não dei</button></div><button class="btn pri" ${at.replace('dardose', 'jadei')}>Já dei</button></div>`;
  return linhaBotao(titulo, textoDose(d) + '. Ainda não marcada', 'Marcar', at);
}
async function darAgora(b) {
  if (b.disabled) return; b.disabled = true; const { id, d, h } = b.dataset;
  const r = await salvar('treatment_dose', { id: novoId(), treatment_id: id, due_on: d, due_time: h, status: 'given', given_on: hoje(), given_time: horaAgora(), given_by: E.quem });
  b.disabled = false;
  if (r.situacao === 'desistiu') { desenhar(); atualizar(); return avisar('Nada foi marcado.'); }
  depoisDeGravar('treatment_dose', r, 'Dose marcada.');
}
const temRemedio = t => ativos(t.treatment).some(x => ['ativo', 'comprar'].includes(situacaoTratamento(x, t.treatment_dose, hoje(), horaAgora()).codigo));
function blocoRemedios(t, h) {
  const ds = dosesDoDia(t, h, horaAgora());
  return !ds.length ? '' : `<div class="bloco remedios"><h2>Remédios de hoje</h2>${ds.map(d => linhaDose(d, h)).join('')}</div>`;
}
// Fica em "Precisa de atenção" até a compra. O que ainda não foi enviado já aparece lá como "Ainda não enviado"
const linhasCompra = t => faltaComprar(t).filter(x => !x._pendente).map(x => `<div class="row"><div><strong>${esc('Falta comprar: ' + x.product)}</strong><p class="mut">${esc(x.instruction || 'Sem instrução anotada')}</p><button class="btn quiet sob" data-a="semcompra" data-id="${esc(x.id)}">Não vamos comprar</button></div><button class="btn pri" data-a="comprei" data-id="${esc(x.id)}">Já comprei</button></div>`);
function linhaTratamento(x, t) {
  const s = situacaoTratamento(x, t.treatment_dose, hoje(), horaAgora());
  return linhaReg('treatment', x, x.product, s.codigo === 'comprar' ? x.instruction || 'Sem instrução anotada' : `${textoHorarios(x)}. ${s.dadas}${isFinite(s.total) ? ' de ' + s.total : ''} ${s.dadas === 1 && !isFinite(s.total) ? 'dose dada' : 'doses dadas'}`, s.texto, s.cor);
}
function blocoTratamentos(t) {
  const l = ativos(t.treatment).map(x => [x, situacaoTratamento(x, t.treatment_dose, hoje(), horaAgora()).codigo]), vivos = l.filter(x => x[1] === 'ativo' || x[1] === 'comprar'), velhos = l.filter(x => !vivos.includes(x)).sort((a, b) => a[0].starts_on < b[0].starts_on ? 1 : -1);
  return `<div class="bloco"><h2>Remédios com horário</h2>${[...vivos, ...velhos.slice(0, 3)].map(x => linhaTratamento(x[0], t)).join('') || vazio('Nenhum.')}<button class="btn mais" data-a="novoremedio">Criar lembrete</button></div>`;
}
function verTratamento(id) {
  const t = tabelas(), x = t.treatment.find(y => y.id === id); if (!x) return avisar('Este lembrete não existe mais.');
  const s = situacaoTratamento(x, t.treatment_dose, hoje(), horaAgora()), passadas = dosesDoTratamento(x, t.treatment_dose, hoje(), horaAgora()).reverse(), doc = t.document.find(d => d.id === x.document_id), dl = (a, b) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`;
  abrir(`<h2 id="jt">${esc(x.product)}</h2>${tag(s.texto, s.cor)}<dl>${dl('Quanto dar', x.dose || 'Não informado')}${x.bought ? dl('Horários', textoHorarios(x)) + dl('Período', periodo(x)) + dl('Doses dadas', s.dadas + (isFinite(s.total) ? ' de ' + s.total : '')) : ''}${x.instruction ? dl('No papel', x.instruction) : ''}</dl>
${x._pendente ? `<p class="note">Ainda não enviado. Guardado neste aparelho.</p><button class="btn full danger" data-a="descartar" data-id="${esc(id)}">Descartar</button>` : `${s.codigo === 'comprar' ? `<button class="btn pri full" data-a="comprei" data-id="${esc(id)}">Já comprei</button><button class="btn full" data-a="semcompra" data-id="${esc(id)}">Não vamos comprar</button>` : ''}${s.codigo === 'ativo' ? `<button class="btn full" data-a="mudarhora" data-id="${esc(id)}">Mudar horário</button><button class="btn full" data-a="pararremedio" data-id="${esc(id)}">Parar lembretes</button>` : ''}
${passadas.length ? `<h3>Doses</h3>${passadas.slice(0, 14).map(d => linhaDose(d, hoje())).join('')}${passadas.length > 14 ? `<p class="mut">Mostrando as 14 últimas de ${passadas.length}.</p>` : ''}` : ''}
<details class="opcoes"><summary></summary>${doc ? `<button class="btn full" data-a="documento" data-id="${esc(doc.id)}">Ver a receita</button>` : ''}<button class="btn full" data-a="historico" data-id="${esc(id)}">Ver alterações</button><button class="btn full danger" data-a="excluir" data-t="treatment" data-id="${esc(id)}">Excluir</button></details>`}<button class="btn full quiet" data-a="fechar">Fechar</button>`);
}
// Marcar uma dose. "Dei agora" some quando a dose seguinte já chegou, para não induzir duas de uma vez
function marcarDose(id, dia, hora) {
  const t = tabelas(), x = t.treatment.find(y => y.id === id), h = hoje(), a = agoraMin(); if (!x) return avisar('Este lembrete não existe mais.');
  const d = estadoDaDose(x, momento(dia, hora), t.treatment_dose, a), quandoDose = (dia === h ? 'hoje' : br(dia)) + ', às ' + hora;
  if (d.reg) return void abrir(`<h2 id="jt">${esc(x.product)}</h2><p>Prevista para ${quandoDose}.</p><p><strong>${esc(textoDose(d))}</strong>${d.reg.created_by === d.reg.given_by ? '' : ', marcado por ' + esc(d.reg.created_by)}.</p>${d.reg._pendente ? '' : `<button class="btn full" data-a="desmarcar" data-id="${esc(d.reg.id)}">Marquei errado</button>`}<button class="btn pri full" data-a="fechar">Fechar</button>`);
  const falta = momento(dia, hora) - a, aviso = d.sit === 'atrasada' ? 'Esta dose está atrasada. Na dúvida se ainda deve dar, fale com o veterinário. Não dê duas de uma vez.' : falta > 60 ? `Ainda não está na hora: é às ${hora}.` : '';
  const j = abrir(`<form novalidate><h2 id="jt">${esc(x.product)}</h2><p><strong>${esc(x.dose || 'Veja a quantidade na receita')}</strong>. Prevista para ${quandoDose}.</p>${aviso ? `<p class="note">${aviso}</p>` : ''}${d.passou ? '' : '<button class="btn pri full" value="agora">Dei agora</button>'}<details class="outrahora"${d.passou ? ' open' : ''}><summary></summary>${campo(['given_on', 'Dia', 'date'], dia > h ? h : dia)}${campo(['given_time', 'Hora', 'time'], falta > 0 ? horaAgora() : hora)}<button class="btn full" value="outra">Gravar esta hora</button></details><button class="btn full" value="nao">Não foi dada</button><button type="button" class="btn full quiet" data-a="fechar">Voltar</button></form>`), form = $('form', j);
  form.onsubmit = async e => {
    e.preventDefault(); const b = e.submitter, qual = b?.value || (d.passou ? 'outra' : 'agora'), reg = { id: novoId(), treatment_id: id, due_on: dia, due_time: hora, status: qual === 'nao' ? 'skipped' : 'given', given_on: '', given_time: '', given_by: '' };
    if (form.dataset.indo) return;
    if (qual !== 'nao') { reg.given_on = qual === 'agora' ? hoje() : form.elements.given_on.value; reg.given_time = qual === 'agora' ? horaAgora() : form.elements.given_time.value; reg.given_by = E.quem; }
    const v = validar('treatment_dose', reg, hoje()); if (v.ok && qual === 'outra' && momento(reg.given_on, reg.given_time) > agoraMin()) { v.ok = false; v.erros.given_time = 'Esta hora ainda não chegou.'; }
    if (!v.ok) return mostrarErros(form, v.erros);
    form.dataset.indo = '1'; const bots = $$('button', form); bots.forEach(y => y.disabled = true);
    const r = await salvar('treatment_dose', reg); fechar();
    if (r.situacao === 'desistiu') { desenhar(); atualizar(); return avisar('Nada foi marcado.'); }
    depoisDeGravar('treatment_dose', r, qual === 'nao' ? 'Marcado: não foi dada.' : 'Dose marcada.');
  };
}
