// Tuca Care, etapa 1: telas. As regras vêm de regras.js, o mesmo arquivo que roda no servidor.
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const guarda = {
  ler(k, v) { try { const x = localStorage.getItem('tuca.' + k); return x === null ? v : JSON.parse(x); } catch { return v; } },
  por(k, v) { try { localStorage.setItem('tuca.' + k, JSON.stringify(v)); return true; } catch { return false; } }
};
const E = { dados: guarda.ler('dados', null), fila: guarda.ler('fila', []), quem: guarda.ler('quem', ''), tela: 'inicio', filtro: '', mes: '', busca: '', rede: '', leitor: false, doc: { texto: '', tipo: '', ano: '' } };
const CODIGO = (/\/c\/([\w-]{32})/.exec(location.pathname) || [])[1] || '';
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const horaAgora = () => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const novoId = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const quando = iso => iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ehIPhone = () => /iPhone|iPad/.test(navigator.userAgent);

// ---------- Comunicação ----------
class SemRede extends Error {}
async function api(acao, extra = {}) {
  const corpo = { codigo: CODIGO, quem: E.quem, acao, ...extra };
  if (window.TUCA_API) return window.TUCA_API(corpo);
  const c = new AbortController(), t = setTimeout(() => c.abort(), 45000); andando++;
  try {
    const r = await fetch('api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: c.signal });
    const o = await r.json();
    if (o.situacao === 'indisponivel' || o.situacao === 'erro') throw new SemRede(o.situacao);
    return o;
  } catch (x) { throw new SemRede(x.message); } finally { clearTimeout(t); andando--; }
}
let lendo = null, andando = 0;
function atualizar() {
  return lendo = lendo || (async () => {
    try {
      const r = await api('tudo');
      if (r.situacao !== 'ok') throw new SemRede(r.situacao);
      E.dados = r; guarda.por('dados', r); E.rede = '';
    } catch { E.rede = E.dados ? 'Sem conexão. Dados de ' + quando(E.dados.lido_em) : 'Sem conexão'; }
    lendo = null; desenhar();
  })();
}
// Registros que ainda não chegaram ao servidor aparecem na tela, marcados
function tabelas() {
  const t = {};
  for (const k in ESQUEMA) t[k] = [...(E.dados?.tabelas[k] || [])];
  for (const f of E.fila) if (!t[f.tabela].some(x => x.id === f.reg.id)) t[f.tabela].push({ ...validar(f.tabela, f.reg, hoje()).valor, id: f.reg.id, created_by: f.quem, _pendente: true });
  return t;
}
function aplicar(tabela, reg) {
  const l = E.dados.tabelas[tabela] = (E.dados.tabelas[tabela] || []).filter(x => x.id !== reg.id);
  if (!reg.deleted_at) l.push(reg);
  guarda.por('dados', E.dados);
}
const tirarDaFila = id => { E.fila = E.fila.filter(f => f.reg.id !== id); guarda.por('fila', E.fila); };

// Grava com conferência dupla: primeiro no aparelho, para avisar logo; depois no servidor, sob trava
async function salvar(tabela, reg, { novo = true, versao = '', visto = [], quem = E.quem } = {}) {
  const v = validar(tabela, reg, hoje());
  if (!v.ok) return { situacao: 'invalido', erros: v.erros };
  const limpo = { ...v.valor, id: reg.id };
  if (novo && !visto.length) {
    const a = conferir(tabela, limpo, tabelas(), hoje());
    if (a.length) { if (!await confirmarAvisos(tabela, a)) return { situacao: 'desistiu' }; visto = a.map(x => x.id); }
  }
  for (;;) {
    let r;
    try { r = await api('gravar', { tabela, reg: limpo, novo, versao, visto, quem }); }
    catch {
      if (!novo) return { situacao: 'sem-rede' };
      if (!E.fila.some(f => f.reg.id === limpo.id)) E.fila.push({ tabela, reg: limpo, visto, quem });
      if (!guarda.por('fila', E.fila)) { tirarDaFila(limpo.id); return { situacao: 'sem-rede' }; }
      return { situacao: 'guardada', reg: limpo };
    }
    if (r.situacao === 'conferir') { if (!await confirmarAvisos(tabela, r.avisos)) return { situacao: 'desistiu' }; visto = r.avisos.map(x => x.id); continue; }
    if (r.situacao === 'gravada') { tirarDaFila(limpo.id); aplicar(tabela, r.reg); }
    return r;
  }
}
let enviando = false;
async function enviarFila() {
  if (enviando || !E.fila.length) return;
  enviando = true;
  for (const f of [...E.fila]) {
    if (f.avisos) continue; // espera a pessoa decidir
    try {
      const r = await api('gravar', { tabela: f.tabela, reg: f.reg, novo: true, visto: f.visto, quem: f.quem });
      if (r.situacao === 'gravada') { tirarDaFila(f.reg.id); aplicar(f.tabela, r.reg); }
      else if (r.situacao === 'conferir') { f.avisos = r.avisos; guarda.por('fila', E.fila); }
      else { f.avisos = [{ id: 'erro', texto: 'Este registro não foi aceito. Descarte e registre de novo.' }]; guarda.por('fila', E.fila); }
    } catch { break; }
  }
  enviando = false; desenhar();
}

// ---------- Janelas ----------
function abrir(html, larga) { const d = $('#j'); d.className = larga ? 'larga' : ''; d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; return d; }
const fechar = () => $('#j').close();
function perguntar(html, botoes) {
  return new Promise(ok => {
    const d = $('#p'); let r = '';
    d.innerHTML = html + botoes.map(([v, t, c]) => `<button class="btn full ${c || ''}" value="${v}">${t}</button>`).join('');
    d.onclick = e => { const b = e.target.closest('button'); if (b) { r = b.value; d.close(); } };
    d.onclose = () => ok(r);
    d.showModal();
  });
}
async function confirmarAvisos(tabela, avisos) {
  const lista = `<ul class="avisos">${avisos.map(a => `<li>${esc(a.texto)}</li>`).join('')}</ul>`;
  if (tabela === 'treatment_dose') {
    if (avisos.some(a => a.tipo === 'mesma')) { await perguntar(`<span class="tag bad">Não dê de novo</span><h2 id="pt" style="margin-top:10px">Esta dose já foi marcada</h2>${lista}`, [['', 'Entendi', 'pri']]); return false; }
    return await perguntar(`<span class="tag bad">Espere</span><h2 id="pt" style="margin-top:10px">Outra dose foi dada há pouco</h2>${lista}<p class="note" style="margin-top:12px">Se ainda não deu, fale com o veterinário antes. Se já deu, registre e avise-o.</p>`, [['nao', 'Não dei', 'pri'], ['sim', 'Já dei, registrar mesmo assim']]) === 'sim';
  }
  if (tabela === 'administration') {
    const n = avisos[0].data ? diasEntre(avisos[0].data, hoje()) : 0;
    const t = n <= 0 ? 'Já existe uma dose de hoje' : n === 1 ? 'Já existe uma dose de ontem' : `Já existe uma dose de ${n} dias atrás`;
    return await perguntar(`<span class="tag bad">Espere</span><h2 id="pt" style="margin-top:10px">${t}</h2>${lista}<p class="note" style="margin-top:12px">Se ainda não deu, fale com o veterinário antes. Se já deu, registre e avise-o.</p>`, [['nao', 'Não dei', 'pri'], ['sim', 'Já dei, registrar mesmo assim']]) === 'sim';
  }
  return await perguntar(`<span class="tag warn">Confira</span><h2 id="pt" style="margin-top:10px">Está certo?</h2>${lista}`, [['nao', 'Voltar e corrigir', 'pri'], ['sim', 'Está certo, gravar']]) === 'sim';
}
let relogio;
function avisar(texto, acao, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(texto)}</span>${acao ? `<button>${esc(acao)}</button>` : ''}`;
  if (acao) $('button', t).onclick = () => { t.hidden = true; fn(); };
  t.hidden = false; if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // aparece por cima da janela aberta
  clearTimeout(relogio); relogio = setTimeout(() => t.hidden = true, acao ? 9000 : 5000);
}
const MOTIVO = { 'sem-rede': 'Sem conexão. Nada foi alterado; tente de novo com internet.', mudou: 'A outra pessoa mudou este registro agora há pouco. Abra de novo para ver.', inexistente: 'Este registro não existe mais.', desistiu: 'Certo. Nada foi registrado.' };
function depoisDeGravar(tabela, r, texto) {
  desenhar();
  if (r.situacao === 'guardada') return avisar('Sem conexão. Ficou guardado neste aparelho e será enviado depois. Não deu para conferir com a família.');
  if (r.situacao === 'gravada') return avisar(texto, 'Desfazer', async () => { await excluir(tabela, r.reg.id, true); });
  if (r.situacao === 'mudou') atualizar();
  avisar(MOTIVO[r.situacao] || 'Não consegui gravar. Tente de novo.');
}
async function excluir(tabela, id, desfazendo) {
  try {
    const r = await api('excluir', { tabela, id });
    if (r.situacao !== 'gravada') return avisar(MOTIVO[r.situacao] || 'Não consegui apagar.');
    aplicar(tabela, r.reg); await atualizar();
    avisar(desfazendo ? 'Desfeito.' : 'Foi para a lixeira. Dá para restaurar por 30 dias, em Ajustes.');
  } catch { avisar(MOTIVO['sem-rede']); }
}

// ---------- Formulários ----------
const F = {
  administration: { nome: 'Dose', titulo: 'Registrar dose', feito: 'Dose registrada.',
    campos: [['category', 'Tipo', 'escolha', () => Object.entries(CATEGORIAS)], ['product', 'Produto', 'texto', 'Se não souber, deixe vazio.'], ['given_on', 'Data', 'date'], ['given_by', 'Quem deu', 'escolha', () => [['', 'Não informado'], ...PESSOAS.map(p => [p, p]), ['Outra pessoa', 'Outra pessoa']]], ['next_due_on', 'Reforço indicado', 'date', 'Só se o veterinário ou a embalagem informar.']],
    mais: [['given_time', 'Hora', 'time'], ['quantity', 'Quantidade', 'texto'], ['note', 'Observação', 'texto'], ['foto', 'Foto', 'foto']] },
  vaccination: { nome: 'Vacina', titulo: 'Registrar vacina', feito: 'Vacina registrada.',
    campos: [['vaccine', 'Vacina', 'texto', 'Como está escrito na carteira.'], ['applied_on', 'Data da aplicação', 'date'], ['repeat_on', 'Repetir em', 'date'], ['lot', 'Lote', 'texto', 'Se não der para ler, deixe vazio.'], ['vet', 'Veterinário', 'texto']],
    mais: [['lot_status', 'Leitura do lote', 'escolha', () => [['', 'Não informado'], ['read', 'Legível'], ['partial', 'Lido em parte'], ['illegible', 'Ilegível']]], ['product_expiry', 'Validade do produto', 'texto'], ['note', 'Observação', 'texto'], ['foto', 'Foto da carteira', 'foto']] },
  weight: { nome: 'Peso', titulo: 'Registrar peso', feito: 'Peso registrado.', campos: [['kg', 'Peso, em kg', 'numero', 'Exemplo: 4,6'], ['measured_on', 'Data', 'date']], mais: [['note', 'Observação', 'texto']] },
  event: { nome: 'Compromisso', titulo: 'Novo compromisso', feito: 'Compromisso na agenda.', campos: [['title', 'O que é', 'texto'], ['kind', 'Tipo', 'escolha', () => ['Compromisso', 'Consulta', 'Exame', 'Banho e tosa', 'Creche', 'Passeio'].map(x => [x, x])], ['starts_on', 'Data', 'date'], ['time', 'Hora', 'time'], ['note', 'Observação', 'texto']], mais: [] },
  plan_usage: { nome: 'Uso do plano', titulo: 'Registrar uso do plano', feito: 'Uso registrado.', campos: [['procedure_id', 'Procedimento', 'escolha', () => [['', 'Escolha'], ...tabelas().plan_procedure.filter(p => !p.not_applicable).sort((a, b) => a.name.localeCompare(b.name)).map(p => [p.id, p.name])]], ['used_on', 'Data do uso', 'date'], ['note', 'Observação', 'texto']], mais: [] },
  bill: { nome: 'Mensalidade', titulo: 'Mensalidade do plano', feito: 'Mensalidade registrada.', campos: [['competence', 'Mês', 'month'], ['due_on', 'Vencimento', 'date'], ['amount', 'Valor, em reais', 'numero'], ['paid_on', 'Paga em', 'date', 'Deixe vazio se ainda não foi paga.']], mais: [] },
  pet: { nome: 'Perfil', titulo: 'Perfil do Tuca', feito: 'Perfil atualizado.', campos: [['name', 'Nome', 'texto'], ['breed', 'Raça', 'texto'], ['birth_date', 'Nascimento', 'date'], ['sex', 'Sexo', 'escolha', () => [['', 'Não informado'], ['Macho', 'Macho'], ['Fêmea', 'Fêmea']]], ['neutered', 'Castrado', 'escolha', () => [['', 'Não informado'], ['Sim', 'Sim'], ['Não', 'Não']]]], mais: [['species', 'Espécie', 'texto'], ['coat', 'Pelagem', 'texto'], ['microchip', 'Microchip', 'texto'], ['allergies', 'Alergias', 'texto'], ['note', 'Observação', 'texto']] }
};
F.document = { nome: 'Documento', titulo: 'Guardar documento', feito: 'Documento guardado.', campos: [['title', 'Título', 'texto'], ['kind', 'Tipo', 'escolha', () => [['', 'Escolha'], ...Object.entries(TIPOS_DOC)]], ['doc_date', 'Data do documento', 'date', 'A data escrita nele, se houver.'], ['note', 'O que está escrito', 'longo']], mais: [] };
// Têm telas próprias, em remedios.js. Aqui ficam só os nomes, para o histórico e a lixeira
F.treatment = { nome: 'Remédio com horário', campos: [['product', 'Remédio'], ['dose', 'Quanto dar'], ['instruction', 'No papel'], ['bought', 'Comprado'], ['every_hours', 'Intervalo em horas'], ['first_time', 'Hora da primeira dose'], ['starts_on', 'Começo'], ['doses', 'Total de doses'], ['ended_on', 'Parado em'], ['ended_time', 'Hora em que parou']], mais: [] };
F.treatment_dose = { nome: 'Dose com horário', campos: [['due_on', 'Prevista para'], ['due_time', 'Hora prevista'], ['status', 'Situação'], ['given_on', 'Dada em'], ['given_time', 'Hora'], ['given_by', 'Quem deu']], mais: [] };
// Tuca Food tem telas próprias, em racao.js
F.food_purchase = { nome: 'Compra de ração', campos: [['name', 'Marca'], ['bought_on', 'Dia da compra'], ['kg', 'Quilos'], ['days', 'Duração prevista, em dias'], ['amount', 'Valor pago'], ['opened_on', 'Aberto em'], ['note', 'Observação']], mais: [] };
F.food_adjustment = { nome: 'Estoque de ração', campos: [['on_date', 'Dia'], ['kind', 'O que mudou'], ['kg', 'Quilos que restavam']], mais: [] };
const PADRAO = {
  administration: () => ({ category: 'dewormer', given_on: hoje(), given_time: horaAgora(), given_by: E.quem }), vaccination: () => ({ applied_on: hoje() }), weight: () => ({ measured_on: hoje() }),
  event: () => ({ kind: 'Compromisso' }), plan_usage: () => ({ used_on: hoje() }), pet: () => ({ name: 'Tuca' }),
  bill: () => { const u = tabelas().bill.filter(b => !b.cancelled).sort((a, b) => a.due_on < b.due_on ? 1 : -1)[0], c = tabelas().plan_contract[0]; return u ? { competence: proximoMes(u.competence + '-01').slice(0, 7), due_on: proximoMes(u.due_on), amount: u.amount } : { amount: c?.monthly_amount }; }
};
function campo([n, rotulo, tipo, extra], v) {
  const id = 'f-' + n, ajuda = typeof extra === 'string' ? extra : '', desc = `aria-describedby="${id}-a"`;
  let i;
  if (tipo === 'escolha') i = `<select id="${id}" name="${n}" ${desc}>${extra().map(([a, b]) => `<option value="${esc(a)}"${String(v ?? '') === a ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  else if (tipo === 'foto') i = `<input type="file" id="${id}" name="foto" accept="image/*,application/pdf" ${desc}>`;
  else if (tipo === 'longo') i = `<textarea id="${id}" name="${n}" rows="4" ${desc}>${esc(v)}</textarea>`;
  else i = `<input id="${id}" name="${n}" type="${{ texto: 'text', numero: 'text' }[tipo] || tipo}"${tipo === 'numero' ? ' inputmode="decimal"' : ''} value="${esc(tipo === 'numero' && v ? String(v).replace('.', ',') : v)}" autocomplete="off" ${desc}>`;
  return `<div class="field"><label for="${id}">${rotulo}</label>${i}<p class="help" id="${id}-a" data-ajuda="${esc(ajuda)}">${esc(ajuda)}</p></div>`;
}
// docs: documentos que comprovam o registro novo e serão ligados a ele
function formulario(tabela, reg, inicial, docs = []) {
  const f = F[tabela], v = reg || { ...PADRAO[tabela](), ...inicial }, id = reg ? reg.id : novoId();
  const d = abrir(`<form novalidate><h2 id="jt">${reg ? 'Editar: ' + f.nome.toLowerCase() : f.titulo}</h2>${f.campos.map(c => campo(c, v[c[0]])).join('')}${f.mais.length ? `<details><summary></summary>${f.mais.map(c => campo(c, v[c[0]])).join('')}</details>` : ''}<button class="btn pri full">${reg ? 'Salvar' : 'Registrar'}</button><button type="button" class="btn full" data-a="fechar">Cancelar</button></form>`);
  const form = $('form', d), bot = $('.pri', d);
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const novo = { ...(reg || inicial || {}), id }; let arq = null;
    for (const c of [...f.campos, ...f.mais]) { if (c[2] === 'foto') arq = form.elements.foto.files[0]; else novo[c[0]] = form.elements[c[0]].value.trim(); }
    const rotulo = bot.textContent; bot.disabled = true; bot.textContent = arq ? 'Enviando foto...' : 'Registrando...';
    try {
      const val = validar(tabela, novo, hoje());
      if (val.ok && arq) { const r = await enviarFoto(arq, f.nome + ' de ' + br(novo.applied_on || novo.given_on)); if (r.erro) return mostrarErros(form, { foto: r.erro }); novo.document_id = r.id; }
      const r = val.ok ? await salvar(tabela, novo, { novo: !reg, versao: reg?.updated_at }) : { situacao: 'invalido', erros: val.erros };
      if (r.situacao === 'invalido') return mostrarErros(form, r.erros);
      if (r.situacao === 'desistiu' && tabela !== 'administration') return;
      let ligou = r.situacao === 'gravada';
      if (ligou) for (const x of docs) if (!await ligarDoc(x, [{ tabela, id }], []).then(y => y.situacao === 'gravada', () => false)) ligou = false;
      fechar(); depoisDeGravar(tabela, r, reg ? 'Alteração salva.' : f.feito);
      if (docs.length && !ligou && r.situacao !== 'desistiu') avisar('Registro salvo, mas falta ligar o documento a ele. Faça isso na tela do documento.');
      if (reg && r.situacao === 'gravada') avisar('Alteração salva.');
    } finally { bot.disabled = false; bot.textContent = rotulo; }
  };
}
function mostrarErros(form, erros) {
  $$('.help', form).forEach(p => { p.textContent = p.dataset.ajuda; p.classList.remove('err'); });
  $$('[aria-invalid]', form).forEach(i => i.removeAttribute('aria-invalid'));
  let primeiro;
  for (const k in erros) {
    const i = form.elements[k]; if (!i) continue;
    i.setAttribute('aria-invalid', 'true'); const a = $('#f-' + k + '-a', form); a.textContent = erros[k]; a.classList.add('err');
    const det = i.closest('details'); if (det) det.open = true;
    primeiro = primeiro || i;
  }
  if (primeiro) primeiro.focus(); else avisar('Não consegui gravar. Confira os campos.');
}
const emBase64 = b => new Promise((ok, ruim) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.onerror = ruim; l.readAsDataURL(b); });
async function enviarFoto(arq, titulo) {
  if (arq.size > 10 * 1024 * 1024) return { erro: 'O arquivo passa de 10 MB.' };
  try {
    const r = await api('enviar_foto', { nome: arq.name, mime: tipoDoArquivo(arq), titulo, dados: await emBase64(arq) });
    if (r.situacao !== 'gravada') return { erro: r.erros?.foto || 'Não consegui guardar a foto.' };
    aplicar('document', r.reg); return { id: r.reg.id };
  } catch { return { erro: 'Sem conexão. Tire a foto do campo para registrar agora e anexe depois.' }; }
}

// O Windows não informa o tipo de alguns arquivos, como o HEIC do iPhone
const tipoDoArquivo = a => a.type || { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' }[a.name.split('.').pop().toLowerCase()] || '';
const ACEITOS = /^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/;

// ---------- Documentos ----------
const DATA_DE = { vaccination: 'applied_on', administration: 'given_on', weight: 'measured_on', plan_usage: 'used_on', bill: 'due_on', event: 'starts_on' };
const nomesLigados = (d, t) => registrosDoDocumento(d.id, t).map(x => resumo(x.tabela, x.reg)).join(' ');
const podeLer = docs => E.leitor && docs.some(d => (/^image\//.test(d.mime) || d.mime === 'application/pdf') && d.kind !== 'contrato'); // contrato nunca vai para a IA
const dataEscrita = d => d.doc_date ? br(d.doc_date) : 'guardado em ' + br(dataDoDocumento(d)); // sem data informada, diz que é a do envio
const linhaDoc = (d, t) => { const n = registrosDoDocumento(d.id, t).length; return `<button class="row" data-a="documento" data-id="${esc(d.id)}"><div><strong>${esc(d.title)}</strong><p class="mut">${esc(TIPOS_DOC[d.kind || 'outro'])}, ${dataEscrita(d)}. ${n ? plural(n, 'registro', 'registros') : ''}</p></div>${d.mime === 'application/pdf' ? tag('PDF', 'wait') : ''}</button>`; };
function listaDocs(t) {
  const l = buscarDocumentos(t.document, E.doc, d => nomesLigados(d, t)), n = E.todosDocs ? l.length : 20, filtrando = E.doc.texto || E.doc.tipo || E.doc.ano;
  return (l.slice(0, n).map(d => linhaDoc(d, t)).join('') || vazio(filtrando ? 'Nada encontrado. Tente outra palavra ou tire os filtros.' : 'Nenhum documento guardado ainda.')) + (l.length > n ? `<button class="btn mais" data-a="todosdocs">Ver todos os ${l.length}</button>` : '');
}
// ligarA: { tabela, id } do registro que o documento comprova. Papel solto entra por comecarPapel, em leitura.js
function formDocumento(ligarA) {
  const f = F.document, ajuda = 'Até 10 MB cada. Pode escolher várias páginas. Não guarde contratos nem papéis com CPF.';
  const d = abrir(`<form novalidate><h2 id="jt">${f.titulo}</h2><div class="field"><label for="f-foto">Foto ou PDF</label><input type="file" id="f-foto" name="foto" accept="image/*,application/pdf" multiple aria-describedby="f-foto-a"><p class="help" id="f-foto-a" data-ajuda="${ajuda}">${ajuda}</p></div>${f.campos.map(c => campo(c, '')).join('')}<button class="btn pri full">Guardar</button><button type="button" class="btn full" data-a="fechar">Cancelar</button></form>`);
  const form = $('form', d), bot = $('.pri', d), ent = form.elements.foto, feitos = new Map();

  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const arqs = [...ent.files], v = n => form.elements[n].value.trim(), erros = {};
    if (!arqs.length) erros.foto = 'Escolha uma foto ou um PDF.';
    const ruim = arqs.find(a => !ACEITOS.test(tipoDoArquivo(a))), grande = arqs.find(a => a.size > 10 * 1024 * 1024);
    if (ruim) erros.foto = ruim.name + ' não é foto nem PDF.'; else if (grande) erros.foto = grande.name + ' passa de 10 MB.';
    if (v('doc_date') > hoje()) erros.doc_date = 'Esta data ainda não chegou.';
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    const base = v('title') || (v('kind') && v('kind') !== 'outro' ? TIPOS_DOC[v('kind')] : 'Documento') + (v('doc_date') ? ', ' + br(v('doc_date')) : '');
    bot.disabled = true;
    try {
      for (const [i, a] of arqs.entries()) {
        if (feitos.has(a)) continue; // numa nova tentativa, só envia o que faltou
        bot.textContent = arqs.length > 1 ? `Enviando ${i + 1} de ${arqs.length}...` : 'Enviando...';
        const r = await api('enviar_foto', { nome: a.name, mime: tipoDoArquivo(a), titulo: base + (arqs.length > 1 ? `, página ${i + 1}` : ''), tipo: v('kind'), data: v('doc_date'), nota: v('note'), dados: await emBase64(a) });
        if (r.situacao !== 'gravada') return mostrarErros(form, r.erros && Object.keys(r.erros).length ? r.erros : { foto: 'Não consegui guardar ' + a.name + '.' });
        feitos.set(a, r); aplicar('document', r.reg);
      }
      const rs = arqs.map(a => feitos.get(a));
      for (const r of rs) if ((await ligarDoc(r.reg.id, [ligarA], [])).situacao !== 'gravada') return mostrarErros(form, { foto: 'O arquivo foi guardado, mas não consegui ligar ao registro. Tente de novo.' });
      fechar(); desenhar();
      const rep = rs.filter(r => r.repetida).length, novos = rs.length - rep;
      const feito = !novos ? (rep === 1 ? 'Este arquivo já estava guardado' : 'Estes arquivos já estavam guardados') : (novos === 1 ? 'Documento guardado' : novos + ' documentos guardados') + (rep ? `. ${plural(rep, 'já estava guardado', 'já estavam guardados')}` : '');
      avisar(feito + '.', 'Abrir', () => abrirDocumento(rs[0].reg.id));
    } catch { mostrarErros(form, { foto: feitos.size ? `A conexão caiu. Arquivos guardados: ${feitos.size} de ${arqs.length}. Tente de novo para enviar o que faltou.` : 'Sem conexão. Nada foi guardado; tente de novo com internet.' }); desenhar(); }
    finally { bot.disabled = false; bot.textContent = 'Guardar'; }
  };
}
async function ligarDoc(id, por, tirar) {
  const r = await api('ligar_documento', { id, por, tirar });
  if (r.situacao === 'gravada') r.mudou.forEach(m => aplicar(m.tabela, m.reg));
  return r;
}
// Arquivos já buscados ficam na memória enquanto o aplicativo está aberto
const baixados = new Map();
async function arquivoDoDoc(id) {
  if (!baixados.has(id)) {
    const r = await api('foto', { id }); if (r.situacao !== 'ok') throw new Error('arquivo');
    const blob = new Blob([Uint8Array.from(atob(r.dados), c => c.charCodeAt(0))], { type: r.mime });
    if (baixados.size >= 8) { const [k, x] = baixados.entries().next().value; URL.revokeObjectURL(x.url); baixados.delete(k); }
    baixados.set(id, { blob, nome: r.nome, mime: r.mime, url: URL.createObjectURL(blob) });
  }
  return baixados.get(id);
}
const quemFez = n => PESSOAS.includes(n) ? 'por ' + n : 'no primeiro cadastro';
async function abrirDocumento(id) {
  const t = tabelas(), d = t.document.find(x => x.id === id); if (!d) return avisar('Este documento não existe mais.');
  const regs = registrosDoDocumento(id, t), pdf = d.mime === 'application/pdf', itens = itensReceita(d.note), livre = String(d.note || '').split('•')[0].trim(), cru = !regs.length && !itens.length && !livre && !['plano', 'exame', 'nota', 'pedigree', 'contrato', 'registro'].includes(d.kind), ler = podeLer([d]);
  const j = abrir(`<h2 id="jt">${esc(d.title)}</h2><p class="mut">${esc(TIPOS_DOC[d.kind || 'outro'])}, ${dataEscrita(d)}</p>${livre ? `<p class="livre">${esc(livre)}</p>` : ''}<div id="arq"><p role="status">Abrindo...</p></div>
${itens.length ? `<h3>Remédios da receita</h3>${itens.map((x, i) => { const tr = tratamentoDoItem(x.nome, id, t); return tr ? linhaTratamento(tr, t) : linhaBotao(x.nome, x.uso || 'Sem instrução anotada', 'Lembrar', `data-a="lembrar" data-id="${esc(id)}" data-n="${i}"`); }).join('')}` : ''}${regs.length ? '<h3>Registros deste papel</h3>' + regs.map(x => linhaReg(x.tabela, x.reg, resumo(x.tabela, x.reg), F[x.tabela].nome, '', '')).join('') : ''}${cru ? `<p>Só ${pdf ? 'o PDF' : 'a foto'} está guardad${pdf ? 'o' : 'a'}. O que está escrito ainda não foi registrado.</p>${ler ? `<button class="btn pri full" data-a="lerdoc" data-id="${esc(id)}">Ler o papel</button>` : ''}<button class="btn ${ler ? '' : 'pri '}full" data-a="escreverdoc" data-id="${esc(id)}">Preencher manualmente</button>` : ''}
<details class="opcoes"><summary></summary><div id="arqops"></div>${cru ? '' : `${ler ? `<button class="btn full" data-a="lerdoc" data-id="${esc(id)}">Ler de novo</button>` : ''}<button class="btn full" data-a="escreverdoc" data-id="${esc(id)}">Preencher manualmente</button>`}<button class="btn full" data-a="ligardoc" data-id="${esc(id)}">${regs.length ? 'Mudar registros deste papel' : 'Juntar a um registro que já existe'}</button><button class="btn full" data-a="preencher" data-id="${esc(id)}">Fazer outro registro com este papel</button><button class="btn full" data-a="editar" data-t="document" data-id="${esc(id)}">Mudar nome e tipo</button><button class="btn full" data-a="historico" data-id="${esc(id)}">Ver alterações</button><button class="btn full danger" data-a="excluir" data-t="document" data-id="${esc(id)}">Excluir</button><p class="mut" style="margin-top:12px">Guardado ${quemFez(d.created_by)} em ${quando(d.created_at)}.</p></details><button class="btn full quiet" data-a="fechar">Fechar</button>`, true);
  const alvo = $('#arq', j);
  try {
    const a = await arquivoDoDoc(id); if (!alvo.isConnected) return; // a pessoa já saiu daqui
    if (pdf) mostrarPdf(alvo, a.blob, d.title); else alvo.innerHTML = `<img class="foto" src="${a.url}" alt="Foto do documento: ${esc(d.title)}">`;
    if (!pdf) $('img', alvo).onerror = () => { $('img', alvo).outerHTML = vazio('Este navegador não consegue mostrar a foto. Salve o arquivo para abrir em outro programa.'); };
    $('#arqops', j).insertAdjacentHTML('beforeend', `${ehIPhone() ? '' : `<a class="btn full link" href="${a.url}" target="_blank" rel="noopener">${pdf ? 'Abrir PDF' : 'Abrir em tamanho real'}</a>`}<button class="btn full" data-a="salvararq" data-id="${esc(id)}">Salvar arquivo</button>`);
  } catch { if (alvo.isConnected) alvo.innerHTML = `${vazio('Não consegui buscar o arquivo. Confira a conexão.')}<button class="btn full" data-a="documento" data-id="${esc(id)}">Tentar de novo</button>`; }
}
// Escolhe com caixas de seleção. itens: [{ v, texto, sub, marcado }]
function escolher(titulo, texto, itens, botao, fn, extra = '') {
  const d = abrir(`<form novalidate><h2 id="jt">${titulo}</h2><p class="mut">${texto}</p>${extra}${itens.length > 8 ? '<label for="f-ache">Procurar</label><input type="search" id="f-ache" autocomplete="off">' : ''}<fieldset class="escolhas"><legend class="sr">${titulo}</legend>${itens.map((x, i) => `<label class="escolha"><input type="checkbox" value="${i}"${x.marcado ? ' checked' : ''}><span><strong>${esc(x.texto)}</strong><span class="mut">${esc(x.sub)}</span></span></label>`).join('') || vazio('Nada para escolher ainda.')}</fieldset><button class="btn pri full">${botao}</button><button type="button" class="btn full" data-a="fechar">Cancelar</button></form>`);
  const form = $('form', d), bot = $('.pri', d), ache = $('#f-ache', d);
  if (ache) ache.oninput = () => { const q = normal(ache.value).split(' '); $$('.escolha', d).forEach((l, i) => l.hidden = !q.every(p => normal(itens[i].texto + ' ' + itens[i].sub).includes(p))); };
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const m = $$('.escolha input', d).map(x => x.checked), por = itens.filter((x, i) => m[i] && !x.marcado), tirar = itens.filter((x, i) => !m[i] && x.marcado);
    if (!por.length && !tirar.length) return fechar();
    bot.disabled = true; bot.textContent = 'Salvando...';
    try { await fn(por.map(x => x.v), tirar.map(x => x.v)); } catch { avisar(MOTIVO['sem-rede']); } finally { bot.disabled = false; bot.textContent = botao; }
  };
}

// ---------- Detalhe de um registro ----------
const ROTULOS = { category: 'Tipo', lot_status: 'Leitura do lote', product_expiry: 'Validade do produto', off_schedule: 'Fora do previsto', origin: 'Origem', competence: 'Mês' };
function valorLegivel(k, v) {
  if (v === '' || v === undefined || v === null) return 'Não informado';
  if (k === 'category') return CATEGORIAS[v] || v;
  if (k === 'origin') return ORIGENS[v] || v;
  if (k === 'document_id') return 'juntada';
  if (k === 'kg') return quilos(v);
  if (k === 'kind') return { set: 'Corrigida', confirm: 'Conferida', ended: 'Acabou' }[v] || v;
  if (k === 'status') return { given: 'Dada', skipped: 'Não dada' }[v] || v;
  if (k === 'amount') return reais(v);
  if (k === 'competence') return mesNome(v);
  if (k === 'lot_status') return { read: 'Legível', partial: 'Lido em parte', illegible: 'Ilegível' }[v] || v;
  if (k === 'procedure_id') return tabelas().plan_procedure.find(p => p.id === v)?.name || v;
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  return dataValida(String(v)) ? br(v) : v;
}
function detalhe(tabela, id) {
  if (tabela === 'document') return abrirDocumento(id);
  if (tabela === 'treatment') return verTratamento(id);
  if (tabela === 'food_purchase') return verPacote(id);
  if (tabela === 'food_adjustment') return verAjuste(id);
  const r = tabelas()[tabela].find(x => x.id === id); if (!r) return;
  const f = F[tabela], linhas = [...f.campos, ...f.mais].filter(c => c[2] !== 'foto' && !['', undefined, null].includes(r[c[0]])).map(c => [c[1].replace(', em kg', '').replace(', em reais', ''), valorLegivel(c[0], r[c[0]])]);
  for (const k of ['off_schedule', 'origin']) if (r[k] && (k !== 'origin' || r[k] === 'reported')) linhas.push([ROTULOS[k], valorLegivel(k, r[k])]);
  let plano = ''; const t = tabelas(), docs = documentosDoRegistro(tabela, r, t);
  if (tabela === 'vaccination') { const p = vacinaNoPlano(r.vaccine, tabelas().plan_procedure); if (p) { const s = situacaoProcedimento(p, tabelas().plan_usage, hoje()); plano = `<p class="note" style="margin-top:12px">No plano: ${esc(p.name)}, ${esc(s.texto)}${s.saldo === null ? '' : ', saldo ' + s.saldo}. Confirme com o plano se este produto é o coberto.</p>`; } }
  abrir(`<h2 id="jt">${f.nome}</h2><dl>${linhas.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${plano}<p class="mut" style="margin-top:12px">${r._pendente ? 'Ainda não enviado. Guardado neste aparelho.' : `Registrado ${quemFez(r.created_by)} em ${quando(r.created_at)}${r.updated_at !== r.created_at ? `. Alterado ${quemFez(r.updated_by)} em ${quando(r.updated_at)}` : ''}.`}</p>
${docs.length ? '<h3>Documentos</h3>' + docs.map(d => linhaDoc(d, t)).join('') : ''}${r._pendente ? `<button class="btn full danger" data-a="descartar" data-id="${esc(id)}">Descartar</button>` : `<button class="btn pri full" data-a="editar" data-t="${tabela}" data-id="${esc(id)}">Editar</button><details class="opcoes"><summary></summary>${LIGAVEIS.includes(tabela) ? `<button class="btn full" data-a="ligarreg" data-t="${tabela}" data-id="${esc(id)}">${docs.length ? 'Mudar fotos' : 'Juntar uma foto'}</button>` : ''}<button class="btn full" data-a="historico" data-id="${esc(id)}">Ver alterações</button><button class="btn full danger" data-a="excluir" data-t="${tabela}" data-id="${esc(id)}">Excluir</button></details>`}<button class="btn full quiet" data-a="fechar">Fechar</button>`);
}

// ---------- Peças de tela ----------
const tag = (t, c) => t ? `<span class="tag ${c}">${esc(t)}</span>` : '';
const linhaTxt = (a, b, t, c) => `<div class="row"><div><strong>${esc(a)}</strong><p class="mut">${esc(b)}</p></div>${tag(t, c)}</div>`;
const linhaReg = (tabela, r, a, b, t, c) => `<button class="row" data-a="ver" data-t="${tabela}" data-id="${esc(r.id)}"><div><strong>${esc(a)}</strong><p class="mut">${esc(b)}</p></div>${r._pendente ? tag('Não enviado', 'warn') : tag(t, c)}</button>`;
const linhaBotao = (a, b, rotulo, atr) => `<div class="row"><div><strong>${esc(a)}</strong><p class="mut">${esc(b)}</p></div><button class="btn" ${atr}>${rotulo}</button></div>`;
const maiuscula = s => s[0].toUpperCase() + s.slice(1);
const vazio = t => `<p class="vazio">${t}</p>`;
const doseTexto = d => [d.product || 'Produto não informado', d.given_by && 'por ' + d.given_by, d.next_due_on && 'reforço indicado: ' + br(d.next_due_on)].filter(Boolean).join(', ');
const vacinaTexto = v => `${br(v.applied_on)}.${v.repeat_on ? ' Repetir em ' + br(v.repeat_on) + '.' : ''}`; // lote fica ao abrir a vacina

function atencao(t, h) {
  const r = [], s = E.dados.sistema;
  E.fila.forEach(f => r.push(f.avisos ? linhaBotao(F[f.tabela].nome + ' para conferir', 'Não foi enviado: ' + f.avisos[0].texto, 'Resolver', `data-a="resolver" data-id="${esc(f.reg.id)}"`) : linhaTxt('Ainda não enviado: ' + F[f.tabela].nome.toLowerCase(), 'Será enviado quando houver conexão', 'Aguardando', 'warn')));
  r.push(...linhasCompra(t));
  if (temRemedio(t) && ehIPhone() && instalado() && !avisosLigados()) r.push(linhaBotao('Avisos desligados', 'Este celular não vai avisar sobre os remédios', 'Ligar', 'data-a="ligar"'));
  // Doses fora do previsto até alguém dizer que falou com o veterinário
  const conv = t.event.filter(e => e.kind === 'Doses conferidas' && e.done_on).map(e => e.created_at || '9').sort().pop() || '';
  const fora = t.administration.filter(d => d.off_schedule && (d.created_at || '8') > conv);
  if (fora.length) r.push(linhaBotao('Falar com o veterinário', plural(fora.length, 'dose fora do previsto', 'doses fora do previsto') + ' desde ' + br(fora.map(d => d.given_on).sort()[0]), 'Já falei', 'data-a="jafalei"'));
  agenda(t, h).forEach(a => {
    const n = diasEntre(h, a.data), ate = a.tipo === 'bill' ? 15 : a.tipo === 'vaccination' ? 30 : 7;
    if (a.tipo === 'checkpoint' || n > ate) return;
    const sit = n < 0 ? ['Atrasado', 'bad'] : n === 0 ? ['Hoje', 'warn'] : ['Em ' + plural(n, 'dia', 'dias'), 'warn'];
    if (a.tipo === 'bill') r.push(linhaBotao(a.titulo, (n < 0 ? 'Venceu em ' : 'Vence em ') + br(a.data), 'Já paguei', `data-a="pagar" data-id="${esc(a.id)}"`));
    else if (a.tipo === 'event') r.push(linhaBotao(a.titulo, br(a.data) + (a.detalhe ? '. ' + a.detalhe : ''), 'Concluir', `data-a="concluir" data-id="${esc(a.id)}"`));
    else r.push(linhaReg(a.tipo, { id: a.id }, a.titulo, br(a.data) + '. ' + a.detalhe, ...sit));
  });
  if (s.instalado_em && diasEntre(s.ultimo_backup || s.instalado_em, h) > 2) r.push(linhaBotao('A cópia automática dos dados parou', s.ultimo_backup ? 'Última em ' + br(s.ultimo_backup) + '. Salve uma cópia agora' : 'Salve uma cópia agora', 'Salvar', 'data-a="reserva"'));
  if (s.instalado_em && diasEntre(s.ultima_reserva || s.instalado_em, h) > 35) r.push(linhaBotao('Salvar uma cópia dos dados', s.ultima_reserva ? 'Última em ' + br(s.ultima_reserva) : 'Uma vez por mês, para guardar com vocês', 'Salvar', 'data-a="reserva"'));
  if (s.falha_aviso) r.push(linhaBotao('Um aviso pode não ter chegado', 'Em ' + br(s.falha_aviso) + '. Confira os remédios e a agenda', 'Ver agenda', 'data-go="agenda"'));
  return r;
}
function grafico(pesos) {
  const p = [...pesos].sort((a, b) => a.measured_on < b.measured_on ? -1 : 1).slice(-24); if (p.length < 2) return '';
  const x0 = utc(p[0].measured_on), dx = utc(p.at(-1).measured_on) - x0 || 1, ks = p.map(q => q.kg), mn = Math.min(...ks), dk = Math.max(...ks) - mn || 1;
  const X = q => 50 + 250 * (utc(q.measured_on) - x0) / dx, Y = q => 112 - 60 * (q.kg - mn) / dk, pontas = [p[0], p.at(-1)];
  return `<svg class="chart" viewBox="0 0 360 170" role="img" aria-label="Peso do Tuca: ${pontas.map(q => quilos(q.kg) + ' em ' + br(q.measured_on)).join(' e ')}"><path class="axis" d="M20 136h320"/><path class="ln" d="M${p.map(q => X(q).toFixed(1) + ' ' + Y(q).toFixed(1)).join('L')}"/>${p.map(q => `<circle class="pt" cx="${X(q).toFixed(1)}" cy="${Y(q).toFixed(1)}" r="${p.length > 10 ? 4 : 7}"><title>${br(q.measured_on)}: ${quilos(q.kg)}</title></circle>`).join('')}${pontas.map(q => `<text class="val" x="${X(q)}" y="${Y(q) - 16}" text-anchor="middle">${quilos(q.kg)}</text><text x="${X(q)}" y="158" text-anchor="middle">${br(q.measured_on)}</text>`).join('')}</svg>`;
}
function linhaDoTempo(t) {
  const r = [
    ...t.vaccination.map(v => ['vaccination', v, v.applied_on, 'Vacina: ' + v.vaccine, 'Vacinas']), ...t.administration.map(d => ['administration', d, d.given_on, CATEGORIAS[d.category] + ': ' + (d.product || 'produto não informado'), 'Doses']),
    ...t.weight.map(p => ['weight', p, p.measured_on, 'Peso: ' + quilos(p.kg), 'Pesos']), ...t.plan_usage.map(u => ['plan_usage', u, u.used_on, 'Plano: ' + valorLegivel('procedure_id', u.procedure_id), 'Plano']),
    ...t.treatment.filter(x => x.starts_on && x.starts_on <= hoje()).map(x => ['treatment', x, x.starts_on, 'Remédio com horário: ' + x.product, 'Doses']),
    ...t.event.filter(e => e.done_on).map(e => ['event', e, e.done_on, e.title, 'Compromissos'])
  ].filter(x => !E.filtro || x[4] === E.filtro).sort((a, b) => a[2] < b[2] ? 1 : -1);
  const n = E.tudoTempo ? r.length : 5;
  return (r.slice(0, n).map(([tb, reg, d, tit]) => linhaReg(tb, reg, tit, br(d) + (documentosDoRegistro(tb, reg, t).length ? '. Com foto' : '') + (reg.origin === 'reported' ? '. Relatado' : ''), '', '')).join('') || vazio('Nada por aqui ainda.')) + (r.length > n ? `<button class="btn mais" data-a="tudotempo">Ver todos os ${r.length}</button>` : '');
}

// ---------- Telas ----------
const TELAS = {
  inicio(t, h) {
    const pet = t.pet[0] || { name: 'Tuca' }, peso = [...t.weight].sort((a, b) => a.measured_on < b.measured_on ? 1 : -1)[0], cp = checkpoints(t.plan_procedure, h).find(c => c.data), at = atencao(t, h);
    const emDia = vacinas(t.vaccination, h).filter(v => v.atual && v.sit.codigo === 'em-dia').reverse(), ult = ultimasDoses(t.administration);
    const falta = racaoPedeAtencao(t, h), pendente = at.length ? `<div class="bloco"><h2>Precisa de atenção</h2>${at.join('')}</div>` : falta ? '' : `<div class="bloco"><h2>Precisa de atenção</h2>${vazio('Nada pendente. O Tuca agradece.')}</div>`;
    return `<header><h1 class="sr">Início</h1><p class="mut">${esc([pet.breed, peso && quilos(peso.kg) + ' em ' + br(peso.measured_on)].filter(Boolean).join(', '))}</p></header>
${ehIPhone() && !instalado() ? `<p class="note" style="margin-bottom:28px">Para receber avisos, coloque o Tuca Care na Tela de Início. <button class="btn quiet" data-go="ajustes">Ver como</button></p>` : ''}${blocoRemedios(t, h)}
<div class="grid two">${at.length ? pendente : ''}${cartaoRacao(t, h)}<div class="next prox"><div>${cp ? `<p>Próxima liberação do plano</p><p class="big">${plural(cp.dias, 'dia', 'dias')}</p><p style="margin:6px 0 16px">${br(cp.data)}: ${esc(cp.itens[0].name.toLowerCase())}${cp.itens.length > 1 ? ' e mais ' + plural(cp.itens.length - 1, 'procedimento', 'procedimentos') : ''}</p><button class="btn" data-go="plano">Ver o que libera</button>` : `<p>Plano</p><p class="big">Tudo liberado</p><p style="margin:6px 0 16px">Consulte limites e saldos antes de usar.</p><button class="btn" data-go="plano">Ver plano</button>`}</div><img class="masc" src="imagens/tuca.webp" width="391" height="640" alt=""></div>
<div class="bloco"><h2>Registrar</h2><div class="acoes"><button class="btn full" data-a="dose">Dei vermífugo agora</button><button class="btn full" data-a="novo" data-t="weight">Registrar peso</button></div>${ult[0] ? `<p class="mut" style="margin-top:12px">Última dose: ${esc(CATEGORIAS[ult[0].category].toLowerCase())} em ${br(ult[0].given_on)}</p>` : ''}</div>
${at.length ? '' : pendente}<div class="bloco"><h2>Em dia</h2>${emDia.map(v => linhaReg('vaccination', v.reg, v.reg.vaccine, 'Repetir em ' + br(v.reg.repeat_on), 'Em dia', 'ok')).join('') || vazio('Nenhuma vacina com próxima data em dia.')}</div></div>`;
  },
  saude(t, h) {
    const pesos = [...t.weight].sort((a, b) => a.measured_on < b.measured_on ? 1 : -1), doses = [...t.administration].sort((a, b) => a.given_on + a.given_time < b.given_on + b.given_time ? 1 : -1), ult = ultimasDoses(t.administration).map(d => d.id);
    return `<header><h1>Saúde</h1></header>${temRemedio(t) ? blocoTratamentos(t).replace('"bloco"', '"bloco remedios"') : ''}<div class="grid two">
<div class="bloco"><h2>Vacinas</h2>${vacinas(t.vaccination, h).map(v => linhaReg('vaccination', v.reg, v.reg.vaccine, vacinaTexto(v.reg), v.sit.texto, v.sit.cor)).join('') || vazio('Nenhuma vacina registrada.')}<button class="btn mais" data-a="novo" data-t="vaccination">Registrar vacina</button></div>
<div class="grid"><div class="bloco"><h2>Vermífugos e outras doses</h2>${doses.slice(0, E.todasDoses ? 999 : 6).map(d => { const s = ult.includes(d.id) && d.next_due_on ? situacaoPrazo(d.next_due_on, h, 7) : null; return linhaReg('administration', d, br(d.given_on) + (d.category === 'dewormer' ? '' : ', ' + CATEGORIAS[d.category].toLowerCase()), doseTexto(d), d.off_schedule ? 'Fora do previsto' : s && s.codigo !== 'em-dia' ? 'Reforço: ' + s.texto.toLowerCase() : d.origin === 'reported' ? 'Relatado' : '', d.off_schedule ? 'bad' : s && s.codigo !== 'em-dia' ? s.cor : d.origin === 'reported' ? 'wait' : 'ok'); }).join('') || vazio('Nenhuma dose registrada.')}<div class="botoes">${doses.length > 6 && !E.todasDoses ? `<button class="btn" data-a="todasdoses">Ver todas as ${doses.length}</button>` : ''}<button class="btn" data-a="novo" data-t="administration">Registrar dose</button></div></div>
${temRemedio(t) ? '' : blocoTratamentos(t)}
<div class="bloco"><h2>Peso</h2>${grafico(pesos)}${pesos.slice(0, 5).map(p => linhaReg('weight', p, quilos(p.kg), br(p.measured_on), '', '')).join('') || vazio('Nenhum peso registrado.')}<button class="btn mais" data-a="novo" data-t="weight">Registrar peso</button></div></div></div>
<div class="bloco" style="margin-top:44px"><h2>Documentos</h2>${buscarDocumentos(t.document, {}).slice(0, 3).map(d => linhaDoc(d, t)).join('') || vazio('Toque em Adicionar para guardar a carteira, receitas, pedigree e outros papéis.')}${t.document.length ? '<div class="botoes"><button class="btn" data-go="documentos">Buscar documentos</button></div>' : ''}</div>
<div class="bloco" style="margin-top:44px"><h2>Linha do tempo</h2><label for="filtro">Mostrar</label><select id="filtro" style="max-width:320px">${['', 'Vacinas', 'Doses', 'Pesos', 'Plano', 'Compromissos'].map(x => `<option value="${x}"${E.filtro === x ? ' selected' : ''}>${x || 'Tudo'}</option>`).join('')}</select><div id="tempo" style="margin-top:8px">${linhaDoTempo(t)}</div></div>`;
  },
  racao: telaRacao,
  documentos(t) {
    const anos = [...new Set(t.document.map(d => dataDoDocumento(d).slice(0, 4)))].sort().reverse(), op = (l, v) => l.map(([a, b]) => `<option value="${a}"${v === a ? ' selected' : ''}>${b}</option>`).join('');
    return `<header><h1>Documentos</h1><p class="mut">${plural(t.document.length, 'documento guardado', 'documentos guardados')}</p></header><div class="bloco"><div class="filtros"><div><label for="qd">Procurar</label><input type="search" id="qd" placeholder="Ex.: carteira" value="${esc(E.doc.texto)}" autocomplete="off"></div><div><label for="dtipo">Tipo</label><select id="dtipo">${op([['', 'Todos'], ...Object.entries(TIPOS_DOC)], E.doc.tipo)}</select></div><div><label for="dano">Ano</label><select id="dano">${op([['', 'Todos'], ...anos.map(a => [a, a])], E.doc.ano)}</select></div></div><div id="docs" aria-live="polite">${listaDocs(t)}</div><p class="mut" style="margin-top:18px">Para guardar um papel, toque em Adicionar.</p><p class="mut so-pc">No computador, também dá para arrastar os arquivos para esta tela.</p></div>`;
  },
  plano(t, h) {
    const c = t.plan_contract[0], cps = checkpoints(t.plan_procedure, h), prox = cps.findIndex(x => x.data), usos = [...t.plan_usage].sort((a, b) => a.used_on < b.used_on ? 1 : -1), contas = [...t.bill].sort((a, b) => a.due_on < b.due_on ? 1 : -1), fora = t.plan_procedure.filter(p => p.not_applicable);
    return `<header><h1>Plano ${c ? esc(c.operator + ' ' + c.plan_name) : ''}</h1><p class="mut">${c ? `Desde ${br(c.joined_on)}. Cobertura conferida em ${br(c.captured_on)}.` : 'Nenhum plano cadastrado.'}</p>${(x => x ? `<button class="btn" data-a="documento" data-id="${esc(x.id)}" style="margin-top:12px">Abrir a carteirinha</button>` : '')(buscarDocumentos(t.document, { tipo: 'plano' }).find(d => /carteirinha/i.test(d.title)))}</header>
<div class="bloco busca"><h2><label for="q">O plano cobre?</label></h2><input type="search" id="q" placeholder="Ex.: raio x" value="${esc(E.busca)}" autocomplete="off"><div id="res" aria-live="polite" style="margin-top:8px">${cobertura(t, h)}</div><p class="mut" style="margin-top:8px">Confirme com o plano antes do atendimento.</p></div><div class="grid wide">
<div class="bloco"><h2>O que libera e quando</h2><ol class="cp">${cps.map((x, i) => `<li class="${x.data ? i === prox ? 'soon' : '' : 'done'}"><details${i === prox ? ' open' : ''}><summary><strong>${x.data ? br(x.data) : 'Já liberado'}</strong> ${x.data ? tag('em ' + plural(x.dias, 'dia', 'dias'), i === prox ? 'warn' : 'wait') : ''}<br><span class="mut">${plural(x.itens.length, 'procedimento', 'procedimentos')}: ${esc(x.itens.slice(0, 2).map(p => p.name).join(', '))}${x.itens.length > 2 ? '...' : ''}</span></summary><ul>${x.itens.map(p => `<li>${esc(p.name)}</li>`).join('')}</ul></details></li>`).join('')}</ol>${fora.length ? `<p class="mut" style="margin-top:14px">${plural(fora.length, 'item marcado', 'itens marcados')} como "não se aplica". Procure pelo nome para trazer de volta.</p>` : ''}</div>
<div class="grid"><div class="bloco"><h2>Usos do plano</h2>${usos.map(u => linhaReg('plan_usage', u, valorLegivel('procedure_id', u.procedure_id), br(u.used_on) + (u.note ? '. ' + u.note : ''), '', '')).join('') || vazio('Nenhum uso até agora.')}<button class="btn mais" data-a="novo" data-t="plan_usage">Registrar uso</button></div>
<div class="bloco"><h2>Mensalidades</h2>${contas.slice(0, 13).map(b => { const s = situacaoConta(b, h); return s.codigo === 'aberta' || s.codigo === 'atrasada' ? linhaBotao(maiuscula(mesNome(b.competence)), `${reais(b.amount)}, ${s.codigo === 'atrasada' ? 'venceu' : 'vence'} em ${br(b.due_on)}`, 'Já paguei', `data-a="pagar" data-id="${esc(b.id)}"`) : linhaReg('bill', b, maiuscula(mesNome(b.competence)), b.paid_on ? `${reais(b.amount)}, paga em ${br(b.paid_on)}` : reais(b.amount), s.texto, s.cor); }).join('') || vazio('Nenhuma mensalidade.')}<button class="btn mais" data-a="novo" data-t="bill">Nova mensalidade</button></div></div></div>`;
  },
  agenda(t, h) {
    const ev = agenda(t, h), mes = E.mes || h.slice(0, 7), ini = mes + '-01', desl = new Date(utc(ini)).getUTCDay(), fim = diasEntre(ini, proximoMes(ini)), cel = [];
    for (let i = 0; i < Math.ceil((desl + fim) / 7) * 7; i++) { const d = i - desl; cel.push(d < 0 || d >= fim ? '<td></td>' : (() => { const dt = somarDias(ini, d); return `<td${dt === h ? ' class="hoje" aria-current="date"' : ''}>${d + 1}${ev.filter(e => e.data === dt).map(e => `<span${e.atrasado ? ' class="atrasado"' : ''} title="${esc(e.titulo)}">${esc(e.titulo)}</span>`).join('')}</td>`; })()); }
    const semanas = []; while (cel.length) semanas.push('<tr>' + cel.splice(0, 7).join('') + '</tr>');
    const nome = mesNome(mes); // tabela nativa: dias da semana lidos como cabeçalho
    return `<header><h1>Agenda</h1></header><div class="grid ag"><div class="bloco cal"><div class="cab"><button class="btn" data-a="mes" data-n="-1" aria-label="Mês anterior">Anterior</button><h2 aria-live="polite">${nome[0].toUpperCase() + nome.slice(1).replace('/', ' de ')}</h2><button class="btn" data-a="mes" data-n="1" aria-label="Próximo mês">Próximo</button></div><table><thead><tr>${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${semanas.join('')}</tbody></table></div>
<div class="bloco"><h2>Próximos</h2>${ev.map(e => e.tipo === 'checkpoint' ? linhaTxt(br(e.data), e.titulo + ': ' + e.detalhe, e.etiqueta, 'wait') : e.tipo === 'event' ? linhaReg('event', { id: e.id }, br(e.data), e.titulo + (e.detalhe ? '. ' + e.detalhe : ''), e.atrasado ? 'Atrasado' : e.etiqueta, e.atrasado ? 'bad' : 'info') : linhaReg(e.tipo, { id: e.id }, br(e.data), e.titulo, e.atrasado ? 'Atrasado' : e.etiqueta, e.atrasado ? 'bad' : e.tipo === 'bill' ? 'warn' : 'ok')).join('') || vazio('Nada marcado.')}<button class="btn mais" data-a="novo" data-t="event">Novo compromisso</button></div></div>`;
  },
  ajustes(t) {
    const pet = t.pet[0] || {}, s = E.dados.sistema, lig = avisosLigados(), bloq = 'Notification' in window && Notification.permission === 'denied';
    const inst = ehIPhone() ? 'No Safari, toque em Compartilhar e em Adicionar à Tela de Início. Depois abra pelo ícone.' : 'No menu do navegador, escolha Instalar ou Adicionar à tela inicial.';
    return `<header><h1>Ajustes</h1></header><div class="grid two">
<div class="bloco"><h2>Este aparelho</h2>${linhaBotao(E.quem, 'Aparece em tudo que for registrado aqui', 'Trocar', 'data-a="trocar"')}${linhaBotao('Notificações', lig ? 'Ligadas neste aparelho' : bloq ? 'Bloqueadas neste aparelho' : 'Desligadas neste aparelho', lig ? 'Desligar' : 'Ligar', `data-a="${lig ? 'desligar' : 'ligar'}"`)}${lig ? linhaBotao('Testar notificação', 'Chega neste aparelho em alguns segundos', 'Testar', 'data-a="testar"') : ''}${instalado() ? '' : linhaTxt('Tela de Início', inst)}${linhaBotao('Aparência', { light: 'Clara', dark: 'Escura' }[guarda.ler('tema', '')] || 'Igual à do aparelho', 'Mudar', 'data-a="tema"')}</div>
<div class="bloco"><h2>Perfil do Tuca</h2><dl class="perfil">${[...F.pet.campos, ...F.pet.mais].filter(c => pet[c[0]]).map(c => `<div class="row"><dt>${c[1]}</dt><dd>${esc(valorLegivel(c[0], pet[c[0]]))}</dd></div>`).join('')}</dl><button class="btn mais" data-a="perfil">Editar perfil</button></div>
<div class="bloco"><h2>Seus dados</h2>${linhaTxt('Cópia automática, todo dia', s.ultimo_backup ? 'Última em ' + br(s.ultimo_backup) : 'A primeira vez é às 8h', '', '')}<details class="opcoes"><summary></summary>${linhaBotao('Salvar uma cópia', 'Com senha, para guardar com vocês', 'Salvar', 'data-a="reserva"')}${linhaBotao('Abrir uma cópia salva', 'Pede a senha que vocês criaram', 'Abrir', 'data-a="abrirreserva"')}</details></div>
<div class="bloco"><h2>Lixeira</h2>${(E.dados.lixeira || []).filter(x => F[x.tabela] && x.tabela !== 'treatment_dose').map(x => linhaBotao(resumo(x.tabela, x.reg), 'Excluído em ' + quando(x.reg.deleted_at), 'Restaurar', `data-a="restaurar" data-t="${x.tabela}" data-id="${esc(x.reg.id)}"`)).join('') || vazio('Vazia. O que for excluído fica aqui por 30 dias.')}<button class="btn mais" data-a="historico">Ver últimas alterações</button></div></div>`;
  }
};
const resumo = (tb, r) => ({ food_purchase: () => 'Ração: ' + r.name + ', ' + quilos(r.kg), food_adjustment: () => 'Estoque de ração, ' + br(r.on_date), treatment: () => 'Remédio com horário: ' + r.product, treatment_dose: () => 'Dose de ' + ((E.dados.tabelas.treatment || []).find(x => x.id === r.treatment_id)?.product || 'remédio') + ', ' + br(r.due_on) + ' às ' + r.due_time, vaccination: () => 'Vacina: ' + r.vaccine + ', ' + br(r.applied_on), administration: () => CATEGORIAS[r.category] + ' de ' + br(r.given_on), weight: () => 'Peso: ' + quilos(r.kg) + ', ' + br(r.measured_on), event: () => r.title, plan_usage: () => 'Uso do plano em ' + br(r.used_on), bill: () => 'Mensalidade de ' + mesNome(r.competence), plan_procedure: () => 'Plano: ' + r.name, pet: () => 'Perfil do Tuca', plan_contract: () => 'Contrato do plano', document: () => 'Documento: ' + r.title, document_link: () => 'Foto juntada: ' + (E.dados.tabelas.document.find(d => d.id === r.document_id)?.title || 'excluído') }[tb]?.() || tb);

function cobertura(t, h) {
  const q = normal(E.busca); if (q.length < 2) return '';
  const achados = t.plan_procedure.filter(p => q.split(' ').every(x => normal(p.name).includes(x))), r = achados.slice(0, 8);
  if (!r.length) return vazio('Não encontrei na tabela do plano. Tente outro nome ou pergunte ao plano.');
  return r.map(p => {
    const s = situacaoProcedimento(p, t.plan_usage, h), l = [limites(p), s.saldo === null ? '' : 'Saldo ' + s.saldo].filter(Boolean).join('. ') + '.';
    return `<div class="row"><div><strong>${esc(p.name)}</strong><p class="mut">${s.livre_em ? 'Libera em ' + br(s.livre_em) + '. ' : ''}${esc(l[0].toUpperCase() + l.slice(1))}</p><button class="btn quiet" style="padding-left:0" data-a="aplica" data-id="${esc(p.id)}">${p.not_applicable ? 'Voltar a mostrar' : 'Não se aplica ao Tuca'}</button></div>${tag({ liberado: 'Liberado', aguardando: 'Ainda não', proximo: 'Quase', 'sem-saldo': 'Sem saldo', 'em-intervalo': 'Em intervalo', 'nao-se-aplica': 'Oculto' }[s.codigo], s.codigo === 'aguardando' ? 'warn' : s.cor)}</div>`;
  }).join('') + (achados.length > 8 ? vazio(`E mais ${achados.length - 8}. Escreva um pouco mais do nome.`) : '');
}

function desenhar() {
  const m = $('#tela'), nav = $('.nav');
  $('#rede').textContent = E.rede && E.dados ? E.rede : '';
  nav.hidden = !E.quem || !E.dados; $('.top .iconbtn').hidden = nav.hidden;
  document.body.classList.toggle('semnav', nav.hidden);
  if (!E.quem) {
    m.innerHTML = `<section class="boasvindas"><img class="masc" src="imagens/tuca.webp" width="391" height="640" alt="Tuca, um Chihuahua preto"><header><h1>Quem está usando?</h1><p class="mut">Seu nome aparece nas doses e nos registros feitos neste aparelho.</p></header><div class="acoes">${PESSOAS.map(p => `<button class="btn pri full" data-a="sou" data-n="${p}">${p}</button>`).join('')}</div></section>`;
    return;
  }
  if (!E.dados) { m.innerHTML = `<section class="boasvindas"><img class="masc" src="imagens/tuca.webp" width="391" height="640" alt=""><header><h1>${E.rede ? 'Sem conexão' : 'Buscando os dados'}</h1><p class="mut" role="status">${E.rede ? 'Confira a internet e tente de novo.' : 'Isso leva alguns segundos na primeira vez.'}</p></header>${E.rede ? '<button class="btn pri" data-a="tentar">Tentar de novo</button>' : ''}</section>`; return; }
  // Não redesenha por cima de quem está digitando na busca
  if (document.activeElement?.id === 'q' && E.tela === 'plano') { $('#res').innerHTML = cobertura(tabelas(), hoje()); return; }
  if (document.activeElement?.id === 'qd' && E.tela === 'documentos') { $('#docs').innerHTML = listaDocs(tabelas()); return; }
  const abertos = $$('details', m).map(d => d.open), mesma = m.dataset.tela === E.tela;
  m.innerHTML = `<section>${TELAS[E.tela](tabelas(), hoje())}</section>`; m.dataset.tela = E.tela;
  if (mesma) $$('details', m).forEach((d, i) => { if (abertos[i] !== undefined) d.open = abertos[i]; });
  $$('.nav [data-go]').forEach(b => b.dataset.go === ({ documentos: 'saude', racao: 'inicio' }[E.tela] || E.tela) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}
function ir(tela, foco = true) { E.tela = TELAS[tela] ? tela : 'inicio'; if (location.hash.slice(1) !== E.tela) history.pushState(null, '', '#' + E.tela); desenhar(); scrollTo(0, 0); if (foco) $('#tela').focus({ preventScroll: true }); }

// ---------- Ações dos botões ----------
const A = {
  sou(b) { E.quem = b.dataset.n; guarda.por('quem', E.quem); desenhar(); atualizar(); },
  async trocar() { const r = await perguntar('<h2 id="pt">Quem usa este aparelho?</h2>', [...PESSOAS.map(p => [p, p, p === E.quem ? 'pri' : '']), ['', 'Cancelar', 'quiet']]); if (r) { E.quem = r; guarda.por('quem', r); desenhar(); if (guarda.ler('push', false)) registrarAparelho().catch(() => {}); } },
  tentar: () => { E.rede = ''; desenhar(); atualizar(); },
  fechar,
  adicionar() { const bot = ([t, n]) => `<button class="btn full" data-a="novo" data-t="${t}">${n}</button>`; abrir(`<h2 id="jt">Adicionar</h2><button class="btn pri full" data-a="papel">Foto ou PDF de um papel</button><p class="mut" style="margin-top:8px">Receita, carteira, etiqueta ou exame.${E.leitor ? ' O sistema lê e você confere.' : ''}</p><h3>Ou escreva você</h3><button class="btn full" data-a="novoremedio">Lembrete de remédio</button><button class="btn full" data-a="racao">Compra de ração</button>${(l => l.slice(0, 4).map(bot).join('') + `<details class="opcoes"><summary></summary>${l.slice(4).map(bot).join('')}</details>`)([['administration', 'Vermífugo ou antipulgas'], ['vaccination', 'Vacina'], ['weight', 'Peso'], ['event', 'Compromisso'], ['plan_usage', 'Uso do plano'], ['bill', 'Mensalidade do plano']])}<button class="btn full quiet" data-a="fechar">Cancelar</button>`); },
  novo: b => formulario(b.dataset.t),
  ver: b => detalhe(b.dataset.t, b.dataset.id),
  editar: b => formulario(b.dataset.t, tabelas()[b.dataset.t].find(x => x.id === b.dataset.id)),
  perfil: () => formulario('pet', tabelas().pet[0]),
  async dose() { // dois toques: abrir e confirmar
    const reg = { ...PADRAO.administration(), id: novoId() }, conf = conferir('administration', { ...validar('administration', reg, hoje()).valor, id: reg.id }, tabelas(), hoje());
    if (!conf.length) { const r = await perguntar(`<h2 id="pt">Vermífugo dado agora</h2><p>Dado por <strong>${esc(E.quem)}</strong>, hoje, às ${reg.given_time}.</p>`, [['sim', 'Registrar', 'pri'], ['mais', 'Informar produto e reforço'], ['', 'Cancelar', 'quiet']]); if (r === 'mais') return formulario('administration'); if (r !== 'sim') return; }
    depoisDeGravar('administration', await salvar('administration', reg), 'Dose registrada.');
  },
  async excluir(b) { if (await perguntar('<h2 id="pt">Excluir este registro?</h2><p>Ele vai para a lixeira e pode ser restaurado por 30 dias.</p>', [['', 'Manter', 'pri'], ['sim', 'Excluir', 'danger']]) === 'sim') { fechar(); await excluir(b.dataset.t, b.dataset.id); } },
  async restaurar(b) { try { const r = await api('restaurar', { tabela: b.dataset.t, id: b.dataset.id }); await atualizar(); avisar(r.situacao === 'gravada' ? 'Restaurado.' : 'Não consegui restaurar.'); } catch { avisar(MOTIVO['sem-rede']); } },
  descartar(b) { tirarDaFila(b.dataset.id); fechar(); desenhar(); avisar('Descartado.'); },
  async resolver(b) {
    const f = E.fila.find(x => x.reg.id === b.dataset.id); if (!f) return;
    if (f.avisos[0].id === 'erro' || !await confirmarAvisos(f.tabela, f.avisos)) { if (f.avisos[0].id === 'erro' || await perguntar('<h2 id="pt">Descartar o registro?</h2><p>Ele está só neste aparelho.</p>', [['', 'Manter por enquanto', 'pri'], ['sim', 'Descartar', 'danger']]) === 'sim') { tirarDaFila(f.reg.id); desenhar(); } return; }
    f.visto = f.avisos.map(x => x.id); delete f.avisos; guarda.por('fila', E.fila); await enviarFila();
  },
  async pagar(b) {
    const c = tabelas().bill.find(x => x.id === b.dataset.id); if (!c || c._pendente) return avisar('Espere este registro ser enviado.');
    if (await perguntar(`<h2 id="pt">Mensalidade paga?</h2><p>${esc(mesNome(c.competence))}, ${reais(c.amount)}. Marca como paga hoje, para todos.</p>`, [['sim', 'Já paguei', 'pri'], ['data', 'Paguei em outro dia'], ['', 'Cancelar', 'quiet']]).then(r => r === 'data' ? (formulario('bill', c), '') : r) !== 'sim') return;
    const r = await salvar('bill', { ...c, paid_on: hoje() }, { novo: false, versao: c.updated_at }); desenhar();
    if (r.situacao !== 'gravada') return depoisDeGravar('bill', r);
    const p = PADRAO.bill();
    if (tabelas().bill.some(x => !x.paid_on && !x.cancelled)) return avisar('Mensalidade paga.');
    avisar('Mensalidade paga.', 'Criar a de ' + mesNome(p.competence), () => formulario('bill', null, p));
  },
  async concluir(b) { const c = tabelas().event.find(x => x.id === b.dataset.id); if (!c || c._pendente) return avisar('Espere este registro ser enviado.'); const r = await salvar('event', { ...c, done_on: hoje() }, { novo: false, versao: c.updated_at }); desenhar(); avisar(r.situacao === 'gravada' ? 'Concluído.' : MOTIVO[r.situacao] || 'Não consegui concluir.'); },
  async jafalei() { if (await perguntar('<h2 id="pt">Já falou com o veterinário?</h2><p>O aviso some para todos. As doses continuam no histórico.</p>', [['sim', 'Já falei', 'pri'], ['', 'Ainda não', '']]) === 'sim') depoisDeGravar('event', await salvar('event', { id: novoId(), title: 'Conversa com o veterinário sobre as doses', kind: 'Doses conferidas', starts_on: hoje(), done_on: hoje() }), 'Registrado.'); },
  async aplica(b) { const p = tabelas().plan_procedure.find(x => x.id === b.dataset.id), r = await salvar('plan_procedure', { ...p, not_applicable: !p.not_applicable }, { novo: false, versao: p.updated_at }); document.activeElement?.blur(); desenhar(); avisar(r.situacao === 'gravada' ? (p.not_applicable ? 'Voltou para a lista.' : 'Saiu das contagens.') : MOTIVO[r.situacao] || 'Não consegui mudar.'); },
  remsim() { const x = rem.itens[rem.i]; formTratamento({ ...x, docId: rem.docId }, proximoRemedio); },
  async remnao(b) {
    const x = rem.itens[rem.i]; if (b.disabled) return; b.disabled = true;
    const r = x.reg ? { situacao: 'gravada' } : await salvar('treatment', regCompra(x, rem.docId)); b.disabled = false; // receita nova: já estava anotado
    if (r.situacao !== 'gravada' && r.situacao !== 'guardada') return r.situacao === 'desistiu' ? undefined : avisar(MOTIVO[r.situacao] || 'Não consegui gravar. Tente de novo.');
    desenhar(); proximoRemedio(x.nome + ': falta comprar. Avisamos todo dia às 18h, até a compra.');
  },
  async rempular(b) {
    const x = rem.itens[rem.i]; if (b.disabled) return; b.disabled = true;
    const ok = !x.reg || await tirarDaCompra(x.reg.id); b.disabled = false;
    if (ok) proximoRemedio(x.nome + ': sem lembrete');
  },
  async semcompra(b) {
    const x = tabelas().treatment.find(y => y.id === b.dataset.id); if (!x) return;
    if (await perguntar(`<h2 id="pt">Tirar da lista de compra?</h2><p>O aviso das 18h de ${esc(x.product)} para. A receita continua guardada.</p><p class="note">Para não fazer o tratamento, fale com o veterinário.</p>`, [['', 'Deixar na lista', 'pri'], ['sim', 'Tirar da lista', 'danger']]) !== 'sim') return;
    if (await tirarDaCompra(x.id)) { fechar(); avisar('Saiu da lista. Dá para restaurar por 30 dias, em Ajustes.'); }
  },
  lembrar(b) { const d = tabelas().document.find(x => x.id === b.dataset.id), x = d && itensReceita(d.note)[b.dataset.n]; if (x) lembretesDe([x], d.id, prontoRemedio); },
  comprei(b) { const x = tabelas().treatment.find(y => y.id === b.dataset.id); if (!x || x._pendente) return avisar('Espere este registro ser enviado.'); formTratamento({ nome: x.product, uso: x.instruction, reg: x }, y => prontoRemedio([y])); },
  novoremedio: () => formTratamento({}, x => prontoRemedio([x])),
  mudarhora: b => formTratamento({ antigo: tabelas().treatment.find(x => x.id === b.dataset.id) }, x => prontoRemedio([x])),
  async pararremedio(b) {
    const x = tabelas().treatment.find(y => y.id === b.dataset.id);
    if (await perguntar(`<h2 id="pt">Parar os lembretes?</h2><p>Os avisos de ${esc(x.product)} param para todos. O histórico continua.</p><p class="note">Isto só desliga os avisos. Para interromper o remédio antes do fim, fale com o veterinário.</p>`, [['', 'Continuar avisando', 'pri'], ['sim', 'Parar lembretes', 'danger']]) !== 'sim') return;
    const ok = await encerrar(x); desenhar(); fechar(); if (!ok) atualizar(); avisar(ok ? 'Lembretes parados.' : 'Não consegui parar. Confira a conexão e tente de novo.');
  },
  jadei: b => darAgora(b),
  dardose: b => marcarDose(b.dataset.id, b.dataset.d, b.dataset.h),
  async desmarcar(b) { fechar(); await excluir('treatment_dose', b.dataset.id, true); },
  papel() { const c = $('#camera'); c.value = ''; c.click(); },
  documento: b => abrirDocumento(b.dataset.id),
  todosdocs() { E.todosDocs = true; $('#docs').innerHTML = listaDocs(tabelas()); },
  async salvararq(b) { try { const a = await arquivoDoDoc(b.dataset.id); await entregar(a.blob, a.nome); } catch { avisar('Não consegui salvar o arquivo. Confira a conexão.'); } },
  lerdoc: b => comecarDoDocumento(b.dataset.id, false), escreverdoc: b => comecarDoDocumento(b.dataset.id, true),
  lertipo: b => escolherTipo(b.dataset.t), lergirar: () => girarFoto(), lerenviar: () => { leitura.tipo = ''; enviarLeitura(); }, lervoltar: () => desenharRecorte(),
  lermao: () => escreverPapel(), lermanual: b => { leitura.tipo = b.dataset.t; escreverPapel(); }, lersoguardar: () => soGuardar(), lerproxima: () => { leitura.i++; leitura.mao = leitura.semLer = false; abrirPagina(); },
  lerguardarpdf: () => telaGuardarPdf(), lerguardarcomo: b => { leitura.semLer = true; soGuardar(b.dataset.t); }, lernaocontrato: () => { itemAtual().contrato = false; desenharRecorte(); }, lerpagina: b => trocarPagina(+b.dataset.n), virarpdf: b => { $$('#j .paginas button').forEach(x => x.disabled = true); virarPdf(+b.dataset.n); },
  leroutrapag: () => { itemAtual().pag++; leitura.mao = false; abrirPagina(); },
  lertrocar: () => { leitura.tipo = ''; telaTipo(); }, lerparar: () => { fechar(); avisar(`Parei a leitura. ${leitura.ehPdf ? 'O PDF' : 'A foto'} fica em Saúde, Documentos.`); },
  lerzoom(b) { const g = b.classList.toggle('grande'); b.setAttribute('aria-pressed', g); b.setAttribute('aria-label', g ? 'Reduzir a foto' : 'Ampliar a foto'); },
  preencher(b) { abrir(`<h2 id="jt">O que você quer registrar?</h2>${LIGAVEIS.map(t => `<button class="btn full" data-a="novodedoc" data-t="${t}" data-id="${esc(b.dataset.id)}">${F[t].nome}</button>`).join('')}<button class="btn full quiet" data-a="fechar">Cancelar</button>`); },
  // A data fica em branco: a de hoje, já preenchida, passaria despercebida ao copiar de um papel
  novodedoc(b) { const t = b.dataset.t; formulario(t, null, t === 'bill' ? {} : { [DATA_DE[t]]: '' }, b.dataset.id.split(',')); },
  ligardoc(b) {
    const t = tabelas(), ids = b.dataset.id.split(','), ja = ids.length > 1 ? [] : registrosDoDocumento(ids[0], t).map(x => x.reg.id);
    const itens = LIGAVEIS.flatMap(tb => t[tb].filter(r => !r._pendente).map(r => ({ v: { tabela: tb, id: r.id }, texto: resumo(tb, r), sub: F[tb].nome + ', ' + br(r[DATA_DE[tb]]), marcado: ja.includes(r.id), data: r[DATA_DE[tb]] }))).sort((x, y) => y.marcado - x.marcado || (x.data < y.data ? 1 : -1));
    escolher('Este papel é de qual registro?', 'Pode marcar mais de um.', itens, 'Salvar', async (por, tirar) => {
      for (const id of ids) { const r = await ligarDoc(id, por, tirar); if (r.situacao !== 'gravada') { desenhar(); atualizar(); return avisar(MOTIVO[r.situacao] || 'Não consegui ligar.'); } }
      desenhar(); if (ids.length > 1) fechar(); else abrirDocumento(ids[0]);
      avisar('Salvo.');
    });
  },
  ligarreg(b) {
    const t = tabelas(), v = { tabela: b.dataset.t, id: b.dataset.id }, reg = t[v.tabela].find(x => x.id === v.id), ja = documentosDoRegistro(v.tabela, reg, t).map(d => d.id);
    const itens = buscarDocumentos(t.document, {}).map(d => ({ v: d.id, texto: d.title, sub: TIPOS_DOC[d.kind || 'outro'] + ', ' + dataEscrita(d), marcado: ja.includes(d.id) })).sort((x, y) => y.marcado - x.marcado);
    escolher('Qual foto é deste registro?', esc(resumo(v.tabela, reg)), itens, 'Salvar', async (por, tirar) => {
      for (const [id, p, q] of [...por.map(d => [d, [v], []]), ...tirar.map(d => [d, [], [v]])]) {
        const r = await ligarDoc(id, p, q);
        if (r.situacao !== 'gravada') { desenhar(); atualizar(); return avisar(MOTIVO[r.situacao] || 'Não consegui ligar.'); }
      }
      desenhar(); detalhe(v.tabela, v.id); avisar('Salvo.');
    }, `<button type="button" class="btn full" data-a="docnovoreg" data-t="${v.tabela}" data-id="${esc(v.id)}">Usar uma foto nova</button>`);
  },
  docnovoreg: b => formDocumento({ tabela: b.dataset.t, id: b.dataset.id }),
  tudotempo() { E.tudoTempo = true; desenhar(); }, todasdoses() { E.todasDoses = true; desenhar(); },
  mes(b) { const m = E.mes || hoje().slice(0, 7); E.mes = b.dataset.n === '1' ? proximoMes(m + '-01').slice(0, 7) : somarDias(m + '-01', -1).slice(0, 7); desenhar(); $(`[data-a=mes][data-n="${b.dataset.n}"]`).focus(); },
  tema() { const o = ['', 'light', 'dark'], n = o[(o.indexOf(guarda.ler('tema', '')) + 1) % 3]; guarda.por('tema', n); aplicarTema(); desenhar(); },
  async historico(b) {
    abrir('<h2 id="jt">Alterações</h2><p role="status">Buscando...</p>', true);
    try {
      const r = await api('historico', { id: b.dataset.id || '' });
      abrir(`<h2 id="jt">Alterações</h2>${r.itens.map(i => { const d = JSON.parse(i.after), a = i.before ? JSON.parse(i.before) : null, mud = a ? Object.keys(ESQUEMA[i.table_name]).filter(k => rotuloCampo(i.table_name, k) && String(a[k] ?? '') !== String(d[k] ?? '')).map(k => `${rotuloCampo(i.table_name, k)}: ${valorLegivel(k, a[k])} → ${valorLegivel(k, d[k])}`) : []; return linhaTxt(PESSOAS.includes(i.actor) ? `${i.actor} ${i.action}` : 'Primeiro cadastro', `${resumo(i.table_name, d)}. ${quando(i.at)}${mud.length ? '. ' + mud.join('; ') : ''}`); }).join('') || vazio('Nenhuma alteração.')}<button class="btn full" data-a="fechar">Fechar</button>`, true);
    } catch { fechar(); avisar(MOTIVO['sem-rede']); }
  },
  async ligar() {
    if (ehIPhone() && !instalado()) return avisar('No iPhone, primeiro coloque na Tela de Início e abra pelo ícone.');
    if (!('PushManager' in window) || !('Notification' in window)) return avisar('Este navegador não oferece notificações.');
    if (await Notification.requestPermission() !== 'granted') { desenhar(); return void perguntar(`<h2 id="pt">Os avisos estão bloqueados</h2><p>${ehIPhone() ? 'Abra os Ajustes do iPhone, toque em Notificações e em Tuca Care. Ligue Permitir Notificações, volte aqui e toque em Ligar.' : 'Permita as notificações deste site nas configurações do navegador e toque em Ligar.'}</p>`, [['', 'Entendi', 'pri']]); }
    try { avisar('Ligando...'); await registrarAparelho(); guarda.por('push', true); desenhar(); await A.testar(); } catch { avisar('Não consegui ligar. Confira a conexão e tente de novo.'); }
  },
  async desligar() {
    if (await perguntar('<h2 id="pt">Desligar as notificações?</h2><p>Este aparelho não vai mais avisar a hora do remédio, as vacinas e as contas. Só muda aqui.</p>', [['', 'Manter ligadas', 'pri'], ['sim', 'Desligar', 'danger']]) !== 'sim') return;
    try {
      const s = await (await prontoPush()).pushManager.getSubscription(), r = await api('desligar_aparelho', { endpoint: s?.endpoint || '' }); if (r.situacao !== 'ok') throw new Error('aparelho');
      guarda.por('push', false); desenhar(); await s?.unsubscribe().catch(() => {}); avisar('Notificações desligadas neste aparelho.');
    } catch { avisar('Não consegui desligar. Confira a conexão e tente de novo.'); }
  },
  async testar() { try { const s = await (await prontoPush()).pushManager.getSubscription(), r = await api('testar_aviso', { endpoint: s?.endpoint || '' }); if (r.situacao === 'inexistente') { guarda.por('push', false); desenhar(); } avisar(r.situacao === 'ok' ? 'Teste enviado. Deve chegar em alguns segundos.' : 'O aviso não saiu. Ligue as notificações de novo.'); } catch { avisar(MOTIVO['sem-rede']); } },
  reserva: () => janelaSenha('Salvar uma cópia', 'Crie uma senha e guarde com vocês dois. Sem ela, a cópia não abre.', true, async s => { const z = await cifrarReserva(await pacote(), s); if (await entregar(z, 'tuca-reserva-' + hoje() + '.tuca')) { await api('reserva_feita'); await atualizar(); } fechar(); avisar('Cópia pronta. Guarde em um lugar seguro.'); }),
  abrirreserva: () => janelaSenha('Abrir uma cópia salva', 'Escolha o arquivo e informe a senha.', false, async (s, arq) => { const z = await abrirReserva(arq, s); await entregar(z, arq.name.replace(/\.tuca$/, '') + '.zip'); fechar(); avisar('A senha está certa. Os arquivos foram salvos.'); })
};
Object.assign(A, ACOES_RACAO);
const rotuloCampo = (t, k) => ([...(F[t]?.campos || []), ...(F[t]?.mais || [])].find(c => c[0] === k)?.[1]) || ROTULOS[k] || { done_on: 'Concluído em', not_applicable: 'Não se aplica', document_id: 'Foto' }[k] || '';

// ---------- Cópia reserva e exportação ----------
function janelaSenha(titulo, texto, criar, fn) {
  const d = abrir(`<form novalidate><h2 id="jt">${titulo}</h2><p>${texto}</p>${criar ? '' : '<div class="field"><label for="f-arq">Arquivo</label><input type="file" id="f-arq" name="arq" accept=".tuca"></div>'}<div class="field"><label for="f-s1">Senha</label><input type="password" id="f-s1" name="s1" autocomplete="${criar ? 'new-password' : 'off'}" aria-describedby="f-s1-a"><p class="help" id="f-s1-a" data-ajuda="">${criar ? 'Pelo menos 10 caracteres.' : ''}</p></div>${criar ? '<div class="field"><label for="f-s2">Repita a senha</label><input type="password" id="f-s2" name="s2" autocomplete="new-password"></div>' : ''}<button class="btn pri full">${criar ? 'Criar cópia' : 'Abrir'}</button><button type="button" class="btn full" data-a="fechar">Cancelar</button></form>`), f = $('form', d), b = $('.pri', d);
  f.onsubmit = async e => {
    e.preventDefault(); const s = f.elements.s1.value, arq = f.elements.arq?.files[0], erro = criar ? s.length < 10 ? 'Use pelo menos 10 caracteres.' : s !== f.elements.s2.value ? 'As senhas são diferentes.' : '' : !arq ? 'Escolha o arquivo.' : '';
    if (erro) return mostrarErros(f, { s1: erro });
    const rotulo = b.textContent; b.disabled = true; b.textContent = 'Aguarde...';
    try { await fn(s, arq); } catch (x) { mostrarErros(f, { s1: x.senha ? 'Senha errada ou arquivo danificado.' : 'Não consegui. Confira a conexão e tente de novo.' }); } finally { b.disabled = false; b.textContent = rotulo; }
  };
}
async function chaveDaSenha(senha, sal) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
async function cifrarReserva(blob, senha) { const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)); return new Blob(['TUCA1', sal, iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveDaSenha(senha, sal), await blob.arrayBuffer())]); }
async function abrirReserva(blob, senha) {
  const b = new Uint8Array(await blob.arrayBuffer());
  try { if (new TextDecoder().decode(b.slice(0, 5)) !== 'TUCA1') throw 0; return new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(21, 33) }, await chaveDaSenha(senha, b.slice(5, 21)), b.slice(33))], { type: 'application/zip' }); }
  catch { throw Object.assign(new Error('senha'), { senha: true }); }
}
const csv = (t, l) => { const c = Object.keys(colunas(t)); return '\ufeff' + [c, ...l.map(r => c.map(k => r[k]))].map(x => x.map(v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(';')).join('\r\n'); };
async function pacote() {
  const r = await api('exportar'); if (r.situacao !== 'ok') throw new Error('exportar');
  const arqs = [['registros.json', JSON.stringify({ gerado_em: r.gerado_em, tabelas: r.tabelas }, null, 1)]];
  for (const t in r.tabelas) arqs.push(['csv/' + t + '.csv', csv(t, r.tabelas[t])]);
  for (const d of r.tabelas.document) { const f = await api('foto', { id: d.id }); if (f.situacao !== 'ok') throw new Error('foto'); arqs.push([`documentos/${d.created_at.slice(0, 10)}-${d.id.slice(0, 8)}-${d.name}`, Uint8Array.from(atob(f.dados), c => c.charCodeAt(0))]); }
  return zipar(arqs);
}
// .zip simples, sem compressão: abre no Windows e no iPhone sem programa extra
const TAB_CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zipar(arqs) {
  const enc = new TextEncoder(), partes = [], central = []; let pos = 0;
  for (const [nome, dado] of arqs) {
    const n = enc.encode(nome), d = typeof dado === 'string' ? enc.encode(dado) : dado; let crc = ~0;
    for (const x of d) crc = TAB_CRC[(crc ^ x) & 255] ^ (crc >>> 8);
    const cab = new DataView(new ArrayBuffer(26)); // campos comuns aos dois cabeçalhos
    cab.setUint16(0, 20, true); cab.setUint16(2, 0x800, true); cab.setUint16(8, 0x21, true); cab.setUint32(10, ~crc >>> 0, true); cab.setUint32(14, d.length, true); cab.setUint32(18, d.length, true); cab.setUint16(22, n.length, true);
    partes.push(new Uint8Array([80, 75, 3, 4]), cab.buffer, n, d);
    const fim = new DataView(new ArrayBuffer(14)); fim.setUint32(10, pos, true);
    central.push(new Uint8Array([80, 75, 1, 2, 20, 0]), cab.buffer, fim.buffer, n); pos += 30 + n.length + d.length;
  }
  const tam = central.reduce((s, x) => s + x.byteLength, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, arqs.length, true); f.setUint16(10, arqs.length, true); f.setUint32(12, tam, true); f.setUint32(16, pos, true);
  return new Blob([...partes, ...central, f.buffer], { type: 'application/zip' });
}
async function entregar(blob, nome) {
  const arq = new File([blob], nome, { type: blob.type || 'application/octet-stream' });
  if (ehIPhone() && navigator.canShare?.({ files: [arq] })) {
    // O iPhone só abre o compartilhamento logo após um toque
    if (await perguntar('<h2 id="pt">Arquivo pronto</h2><p>Escolha "Salvar em Arquivos" na próxima tela.</p>', [['sim', 'Salvar', 'pri'], ['', 'Cancelar', 'quiet']]) !== 'sim') return false;
    try { await navigator.share({ files: [arq] }); return true; } catch { return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}

// ---------- Notificações ----------
const avisosLigados = () => !!guarda.ler('push', false) && 'Notification' in window && Notification.permission === 'granted';
const prontoPush = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, nao) => setTimeout(() => nao(new Error('push')), 10000))]); // ready nunca responde se o registro falhou
// O celular pode trocar ou perder o cadastro sozinho. Confere uma vez por dia; se perdeu de vez, o Início mostra "Avisos desligados"
async function manterAvisos() {
  if (!CODIGO || !E.quem || !avisosLigados() || guarda.ler('pushdia', '') === hoje()) return;
  try { await registrarAparelho(); guarda.por('pushdia', hoje()); }
  catch { try { if (!await (await prontoPush()).pushManager.getSubscription()) { guarda.por('push', false); desenhar(); } } catch { /* tenta de novo depois */ } }
}
async function registrarAparelho() {
  const r = await api('chave_push'); if (r.situacao !== 'ok') throw new Error('chave');
  const reg = await prontoPush(), pm = reg.pushManager, chave = Uint8Array.from(atob(r.chave.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let s = await pm.getSubscription();
  if (s && String(new Uint8Array(s.options.applicationServerKey || [])) !== String(chave)) { await s.unsubscribe(); s = null; }
  s = s || await pm.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  const j = s.toJSON(), g = await api('aparelho', { aparelho: { endpoint: s.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } });
  if (g.situacao !== 'gravada') throw new Error('aparelho');
}

// ---------- Início ----------
function aplicarTema() { const t = guarda.ler('tema', ''); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return;
  if (b.dataset.go) return ir(b.dataset.go);
  if (b.dataset.a && A[b.dataset.a]) A[b.dataset.a](b);
});
// Tocar fora fecha, menos em formulário ou no meio de uma tarefa, para não perder nada
$('#j').addEventListener('click', e => { const d = e.currentTarget, r = d.getBoundingClientRect(); if (e.target === d && !$('form,.recorte,[role=status]', d) && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) fechar(); });
document.addEventListener('input', e => { if (e.target.id === 'q') { E.busca = e.target.value; $('#res').innerHTML = cobertura(tabelas(), hoje()); } if (e.target.id === 'qd') { E.doc.texto = e.target.value; $('#docs').innerHTML = listaDocs(tabelas()); } });
document.addEventListener('change', e => { const f = { dtipo: 'tipo', dano: 'ano' }[e.target.id]; if (f) { E.doc[f] = e.target.value; $('#docs').innerHTML = listaDocs(tabelas()); } if (e.target.id === 'filtro') { E.filtro = e.target.value; E.tudoTempo = false; $('#tempo').innerHTML = linhaDoTempo(tabelas()); } });
// Arrastar e soltar, no computador
addEventListener('dragover', e => { if (E.tela === 'documentos' && e.dataTransfer?.types.includes('Files') && !e.target.closest?.('input[type=file]')) e.preventDefault(); });
addEventListener('drop', e => { if (E.tela !== 'documentos' || !e.dataTransfer?.files.length || e.target.closest?.('input[type=file]')) return; e.preventDefault(); if (!$('#j').open && !$('#p').open) comecarPapel(e.dataTransfer.files); });
$('#camera').onchange = e => comecarPapel(e.target.files);
addEventListener('popstate', () => { E.tela = TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio'; desenhar(); });
const sincronizar = async () => { if (!E.quem || document.hidden) return; await enviarFila(); await atualizar(); await manterAvisos(); recarregar(); };
// Versão nova do aplicativo: troca sozinha, sem interromper quem está com uma janela aberta, digitando ou gravando
let versaoNova = false;
const recarregar = () => { if (versaoNova && !andando && !$('#j').open && !$('#p').open && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) location.reload(); };
// O botão "Ler com IA" só aparece se o porteiro disser que a leitura está ligada
const verLeitor = async () => { if (window.TUCA_LEITOR) E.leitor = true; else if (CODIGO) try { E.leitor = (await (await fetch('leitor')).json()).ligado === true; } catch { /* sem internet: tenta depois */ } };
addEventListener('online', sincronizar); addEventListener('online', verLeitor);
document.addEventListener('visibilitychange', sincronizar);
setInterval(sincronizar, 120000);
if ('serviceWorker' in navigator && CODIGO) {
  const sw = navigator.serviceWorker, tinha = !!sw.controller; sw.register('sw.js').catch(() => {});
  sw.addEventListener('controllerchange', () => { versaoNova = tinha; recarregar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sw.getRegistration().then(r => r?.update()).catch(() => {}); });  sw.addEventListener('message', e => { if (e.data?.tela) ir(e.data.tela); });
}
aplicarTema();
E.tela = TELAS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
desenhar();
sincronizar();
verLeitor();
