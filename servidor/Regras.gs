// Tuca Care, etapa 1: regras de negócio. Funções puras: não acessam planilha, rede nem tela.
// O MESMO arquivo roda no Apps Script e no aplicativo (como regras.js), para os dois avisarem igual.
// Datas são sempre texto AAAA-MM-DD. Os códigos RNxx identificam as regras de negócio.

// ---------- Estrutura das tabelas ----------
// s texto, d data, h hora, n número, b sim/não. "!" = obrigatório. "+" = criado depois: fica no fim da planilha, sem mexer nas colunas antigas.
var ESQUEMA = {
  pet: { name: 's!', species: 's', breed: 's', sex: 's', birth_date: 'd', coat: 's', neutered: 's', microchip: 's', allergies: 's', note: 's' },
  vaccination: { vaccine: 's!', applied_on: 'd!', repeat_on: 'd', lot: 's', lot_status: 's', product_expiry: 's', vet: 's', origin: 's', note: 's', document_id: 's' },
  administration: { category: 's!', product: 's', given_on: 'd!', given_time: 'h', quantity: 's', given_by: 's', next_due_on: 'd', off_schedule: 'b', origin: 's', note: 's', document_id: 's' },
  weight: { measured_on: 'd!', kg: 'n!', origin: 's', note: 's', document_id: 's' },
  plan_contract: { operator: 's!', plan_name: 's!', joined_on: 'd!', monthly_amount: 'n', captured_on: 'd!' },
  plan_procedure: { category: 's', name: 's!', waiting_days: 'n', release_on: 'd', release_source: 's', post_use_days: 'n', total_limit: 'n', monthly_limit: 'n', not_applicable: 'b' },
  plan_usage: { procedure_id: 's!', used_on: 'd!', note: 's' },
  bill: { competence: 's!', due_on: 'd!', amount: 'n!', paid_on: 'd', cancelled: 'b' },
  event: { title: 's!', kind: 's', starts_on: 'd!', time: 'h', done_on: 'd', note: 's' },
  document: { title: 's!', name: 's', file_id: 's!', sha256: 's!', mime: 's', bytes: 'n', kind: 's+', doc_date: 'd+', note: 's+' },
  document_link: { document_id: 's!', record_table: 's!', record_id: 's!' }, // RN08: um documento, vários registros, e o contrário
  // RF29. Remédio com horário: a primeira dose e o intervalo definem todas as outras. doses vazio = sem data de fim
  treatment: { product: 's!', dose: 's', instruction: 's', bought: 'b', every_hours: 'n', first_time: 'h', starts_on: 'd', doses: 'n', ended_on: 'd', ended_time: 'h', origin: 's', note: 's', document_id: 's' },
  treatment_dose: { treatment_id: 's!', due_on: 'd!', due_time: 'h!', status: 's!', given_on: 'd', given_time: 'h', given_by: 's', note: 's' },
  // Tuca Food. opened_on vazio = pacote guardado. days = quanto a pessoa acha que dura. O resto é calculado, nunca gravado
  food_purchase: { name: 's!', bought_on: 'd!', kg: 'n!', days: 'n!', amount: 'n', opened_on: 'd', note: 's' },
  food_adjustment: { purchase_id: 's!', on_date: 'd!', kind: 's!', kg: 'n!', note: 's' } // set corrigiu, confirm confirmou, ended acabou
};
var INTERVALOS = { 6: '4 vezes por dia, a cada 6 horas', 8: '3 vezes por dia, a cada 8 horas', 12: '2 vezes por dia, a cada 12 horas', 24: '1 vez por dia, a cada 24 horas', 48: 'Dia sim, dia não', 168: '1 vez por semana' };
var COMUNS = { id: 's', created_at: 's', created_by: 's', updated_at: 's', updated_by: 's', deleted_at: 's' };
// Tabelas internas, sem edição pelo aplicativo
var INTERNAS = {
  push_device: { person: 's', endpoint: 's', p256dh: 's', auth: 's', last_ok: 's' },
  reminder: { key: 's', sent_on: 's', title: 's', result: 's' },
  audit_log: { at: 's', actor: 's', table_name: 's', record_id: 's', action: 's', before: 's', after: 's' }
};
var PESSOAS = ['Ana', 'Bruno'];
var CATEGORIAS = { dewormer: 'Vermífugo', ectoparasite: 'Antipulgas e carrapatos', medicine: 'Outro remédio' };
var ORIGENS = { documented: 'Documento', reported: 'Relatado', manual: 'Cadastro manual' };
var TIPOS_DOC = { carteira: 'Carteira', etiqueta: 'Etiqueta', receita: 'Receita', exame: 'Exame', nota: 'Nota ou recibo', plano: 'Plano', pedigree: 'Pedigree', contrato: 'Contrato', registro: 'Registro ou certificado', outro: 'Outro' };
var LIGAVEIS = ['vaccination', 'administration', 'weight', 'plan_usage', 'bill', 'event'];
var JANELA_DOSE = 15; // RN22, em dias. A validar com o veterinário

function colunas(tabela) {
  var c = ESQUEMA[tabela] || INTERNAS[tabela], r = {}, k;
  r.id = 's';
  for (k in c) if (c[k].charAt(1) !== '+') r[k] = c[k].charAt(0);
  if (ESQUEMA[tabela]) for (k in COMUNS) r[k] = 's';
  for (k in c) if (c[k].charAt(1) === '+') r[k] = c[k].charAt(0);
  return r;
}

// ---------- Datas e textos ----------
function utc(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
function diasEntre(a, b) { return Math.round((utc(b) - utc(a)) / 864e5); }
function somarDias(d, n) { return new Date(utc(d) + n * 864e5).toISOString().slice(0, 10); }
function dataValida(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(utc(d)) && somarDias(d, 0) === d && d >= '2000-01-01' && d <= '2100-12-31'; }
function br(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
function reais(n) { return 'R$\u00a0' + Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function quilos(n) { return String(Math.round(n * 100) / 100).replace('.', ',') + ' kg'; }
function normal(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
function proximoMes(d) {
  var a = +d.slice(0, 4), m = +d.slice(5, 7) + 1, dia = +d.slice(8, 10);
  if (m > 12) { m = 1; a++; }
  var ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return a + '-' + ('0' + m).slice(-2) + '-' + ('0' + Math.min(dia, ultimo)).slice(-2);
}

// ---------- Validação de campos ----------
function validar(tabela, reg, hoje) {
  var esq = ESQUEMA[tabela], valor = {}, erros = {};
  for (var k in esq) {
    var tipo = esq[k].charAt(0), v = reg[k];
    if (v === undefined || v === null || v === '') {
      if (esq[k].charAt(1) === '!') erros[k] = 'Preencha este campo.';
      valor[k] = tipo === 'b' ? false : '';
      continue;
    }
    if (tipo === 's') { valor[k] = String(v).trim().slice(0, 1000); if (!valor[k] && esq[k].charAt(1) === '!') erros[k] = 'Preencha este campo.'; }
    if (tipo === 'd') { valor[k] = String(v); if (!dataValida(valor[k])) erros[k] = 'Data inválida.'; }
    if (tipo === 'h') { valor[k] = String(v).slice(0, 5); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valor[k])) erros[k] = 'Hora inválida.'; }
    if (tipo === 'b') valor[k] = v === true || v === 'true' || v === 'sim';
    if (tipo === 'n') { valor[k] = typeof v === 'number' ? v : numero(v); if (!isFinite(valor[k]) || valor[k] < 0) erros[k] = 'Número inválido.'; }
  }
  // O que já aconteceu não pode ter data futura
  var feito = { vaccination: 'applied_on', administration: 'given_on', weight: 'measured_on', plan_usage: 'used_on', bill: 'paid_on', event: 'done_on', treatment_dose: 'given_on', food_purchase: 'bought_on', food_adjustment: 'on_date' }[tabela];
  if (feito && valor[feito] && !erros[feito] && valor[feito] > hoje) erros[feito] = 'Esta data ainda não chegou.';
  if (tabela === 'administration') {
    if (!CATEGORIAS[valor.category]) erros.category = 'Escolha o tipo.';
    if (valor.category === 'medicine' && !valor.product) erros.product = 'Informe o nome do remédio.';
    if (valor.next_due_on && !erros.next_due_on && valor.next_due_on <= valor.given_on) erros.next_due_on = 'O reforço precisa ser depois da dose.';
  }
  if (tabela === 'treatment') {
    if (valor.doses !== '' && !erros.doses && !(valor.doses >= 1 && valor.doses <= 1500 && valor.doses % 1 === 0)) erros.doses = 'Número de doses inválido.';
    if (valor.bought) {
      if (!INTERVALOS[valor.every_hours]) erros.every_hours = 'Escolha de quanto em quanto tempo.';
      if (!valor.first_time) erros.first_time = 'Escolha a hora.';
      if (!valor.starts_on) erros.starts_on = 'Escolha o dia.';
    }
  }
  if (tabela === 'treatment_dose') {
    if (valor.status !== 'given' && valor.status !== 'skipped') erros.status = 'Escolha se a dose foi dada.';
    if (valor.status === 'given' && !valor.given_on) erros.given_on = 'Informe o dia.';
    if (valor.status === 'given' && !valor.given_time) erros.given_time = 'Informe a hora.';
  }
  if (tabela === 'food_purchase') {
    if (!erros.kg && !(valor.kg > 0 && valor.kg <= 100)) erros.kg = 'Informe quantos quilos, até 100.';
    if (!erros.days && !(valor.days >= 1 && valor.days <= 1095)) erros.days = 'Informe uma duração de 1 dia a 3 anos.';
    if (valor.opened_on && !erros.opened_on && valor.opened_on > hoje) erros.opened_on = 'Esta data ainda não chegou.';
    if (valor.opened_on && !erros.opened_on && !erros.bought_on && valor.opened_on < valor.bought_on) erros.opened_on = 'O pacote não pode ter sido aberto antes da compra.';
  }
  if (tabela === 'food_adjustment' && ['set', 'confirm', 'ended'].indexOf(valor.kind) < 0) erros.kind = 'Escolha uma opção.';
  if (tabela === 'vaccination' && valor.repeat_on && !erros.repeat_on && valor.repeat_on <= valor.applied_on) erros.repeat_on = 'A repetição precisa ser depois da aplicação.';
  if (tabela === 'document' && valor.kind && !TIPOS_DOC[valor.kind]) erros.kind = 'Escolha o tipo.';
  if (tabela === 'document' && valor.doc_date && !erros.doc_date && valor.doc_date > hoje) erros.doc_date = 'Esta data ainda não chegou.';
  if (tabela === 'weight' && !erros.kg && !(valor.kg > 0)) erros.kg = 'Informe um peso maior que zero.';
  if (tabela === 'bill' && !erros.amount && !(valor.amount > 0)) erros.amount = 'Informe um valor maior que zero.';
  return { valor: valor, erros: erros, ok: Object.keys(erros).length === 0 };
}

// Aceita 4,6 e 4.6; com vírgula, o ponto é separador de milhar
function numero(v) { v = String(v).replace(/\s|kg|R\$/gi, ''); if (v.indexOf(',') >= 0) v = v.replace(/\./g, '').replace(',', '.'); return v === '' ? NaN : Number(v); }

function ativos(linhas) { return (linhas || []).filter(function (l) { return !l.deleted_at; }); }

// ---------- Conferências antes de gravar ----------
// Cada item: { id, tipo, texto }. A pessoa precisa ver TODOS para confirmar (RN24: avisa, não bloqueia).
function dosesProximas(doses, nova) {
  return ativos(doses).filter(function (d) {
    if (d.id === nova.id || d.category !== nova.category) return false;
    if (nova.category === 'medicine' && normal(d.product) !== normal(nova.product)) return false;
    var dist = diasEntre(d.given_on, nova.given_on);
    if (dist < 0) return -dist <= JANELA_DOSE || (nova.next_due_on && nova.next_due_on > d.given_on); // registrada com atraso
    if (d.next_due_on) return nova.given_on < d.next_due_on; // RN21
    return dist <= JANELA_DOSE; // RN22
  }).sort(function (a, b) { return a.given_on < b.given_on ? 1 : -1; });
}

function conferir(tabela, reg, dados, hoje) {
  var r = [];
  if (tabela === 'administration') {
    dosesProximas(dados.administration, reg).forEach(function (d) {
      r.push({ id: d.id, tipo: 'dose', data: d.given_on, por: d.given_by || '', texto: (d.product || CATEGORIAS[d.category]) + ' em ' + br(d.given_on) + (d.given_by ? ', dado por ' + d.given_by : PESSOAS.indexOf(d.created_by) >= 0 ? ', registrado por ' + d.created_by : '') + '. ' + (d.next_due_on ? 'Reforço indicado para ' + br(d.next_due_on) + '.' : 'Não há data de reforço registrada.') });
    });
  }
  if (tabela === 'treatment' && !reg.ended_on) {
    ativos(dados.treatment).forEach(function (x) {
      var f = fimDoTratamento(x);
      if (x.id !== reg.id && !x.ended_on && (!f || f >= hoje) && normal(x.product) === normal(reg.product)) r.push({ id: x.id, tipo: 'parecido', texto: x.product + (x.bought ? ' já tem lembretes, às ' + x.first_time + ', desde ' + br(x.starts_on) + '.' : ' já está na lista para comprar.') });
    });
  }
  if (tabela === 'treatment_dose') {
    var tr = ativos(dados.treatment).filter(function (x) { return x.id === reg.treatment_id; })[0];
    ativos(dados.treatment_dose).forEach(function (x) {
      if (x.id === reg.id || x.treatment_id !== reg.treatment_id) return;
      // A mesma dose nunca é gravada duas vezes, nem com confirmação
      if (x.due_on === reg.due_on && x.due_time === reg.due_time) r.push({ id: x.id, tipo: 'mesma', texto: x.status === 'given' ? 'Dada em ' + br(x.given_on) + ', às ' + x.given_time + (x.given_by ? ', por ' + x.given_by : '') + '.' : 'Marcada como não dada' + (x.created_by ? ', por ' + x.created_by : '') + '.' });
      else if (tr && reg.status === 'given' && x.status === 'given' && Math.abs(momento(x.given_on, x.given_time) - momento(reg.given_on, reg.given_time)) < tr.every_hours * 30) r.push({ id: 'perto:' + x.id, tipo: 'perto', texto: 'Outra dose foi dada em ' + br(x.given_on) + ', às ' + x.given_time + (x.given_by ? ', por ' + x.given_by : '') + '. O intervalo é de ' + tr.every_hours + ' horas.' });
    });
  }
  if (tabela === 'food_purchase') {
    ativos(dados.food_purchase).forEach(function (x) {
      if (x.id !== reg.id && normal(x.name) === normal(reg.name) && Math.abs(diasEntre(x.bought_on, reg.bought_on)) <= 3) r.push({ id: x.id, tipo: 'parecido', texto: x.name + ', ' + quilos(x.kg) + ', já foi registrado, com compra em ' + br(x.bought_on) + '.' });
    });
    var rac = estadoRacao(dados, hoje);
    if (reg.opened_on && rac.atual && rac.atual.reg.id !== reg.id && reg.opened_on >= rac.atual.inicio && rac.estoque.kg > 0) r.push({ id: 'troca:' + rac.atual.reg.id, tipo: 'troca', texto: 'O pacote em uso ainda tem cerca de ' + quilos(Math.round(rac.estoque.kg * 10) / 10) + '. Ele será encerrado e o novo passa a contar.' });
  }
  if (tabela === 'vaccination') { // RN07
    ativos(dados.vaccination).forEach(function (v) {
      if (v.id !== reg.id && normal(v.vaccine) === normal(reg.vaccine) && Math.abs(diasEntre(v.applied_on, reg.applied_on)) <= 3) r.push({ id: v.id, tipo: 'parecido', texto: v.vaccine + ' em ' + br(v.applied_on) + ' já está na carteira.' });
    });
  }
  if (tabela === 'weight') { // RN40 e RN41
    if (reg.kg < 0.1 || reg.kg > 15) r.push({ id: 'faixa:' + reg.kg, tipo: 'peso', texto: quilos(reg.kg) + ' está fora do esperado para o Tuca.' });
    var antes = ativos(dados.weight).filter(function (p) { return p.id !== reg.id && p.measured_on <= reg.measured_on; }).sort(function (a, b) { return a.measured_on < b.measured_on ? 1 : -1; })[0];
    if (antes && Math.abs(reg.kg - antes.kg) / antes.kg > 0.1 + 1e-9) r.push({ id: antes.id + ':' + reg.kg, tipo: 'peso', texto: 'O peso anterior era ' + quilos(antes.kg) + ', em ' + br(antes.measured_on) + '. Confira se digitou certo.' });
  }
  if (tabela === 'plan_usage') {
    var p = ativos(dados.plan_procedure).filter(function (x) { return x.id === reg.procedure_id; })[0];
    if (p) {
      var s = situacaoProcedimento(p, ativos(dados.plan_usage).filter(function (u) { return u.id !== reg.id && u.used_on <= reg.used_on; }), reg.used_on);
      if (s.codigo !== 'liberado') r.push({ id: p.id + ':' + s.codigo, tipo: 'plano', texto: 'Nessa data, a tabela do plano indicava: ' + s.texto + '.' });
    }
  }
  if (tabela === 'bill') {
    ativos(dados.bill).forEach(function (b) { if (b.id !== reg.id && !b.cancelled && b.competence === reg.competence) r.push({ id: b.id, tipo: 'parecido', texto: 'Já existe uma mensalidade de ' + mesNome(b.competence) + '.' }); });
  }
  return r;
}

// ---------- Documentos ----------
function diaDe(iso) { return iso ? new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(0, 10) : ''; } // Brasília, UTC-3
function dataDoDocumento(d) { return d.doc_date || diaDe(d.created_at); }
// A ligação pode estar na tabela própria ou no campo antigo document_id, da foto enviada junto com o registro
function registrosDoDocumento(id, t) {
  var r = [];
  LIGAVEIS.forEach(function (tb) {
    var por = {}; ativos(t.document_link).forEach(function (l) { if (l.document_id === id && l.record_table === tb) por[l.record_id] = 1; });
    ativos(t[tb]).forEach(function (x) { if (por[x.id] || x.document_id === id) r.push({ tabela: tb, reg: x }); });
  });
  return r;
}
function documentosDoRegistro(tabela, reg, t) {
  var por = {}; if (reg.document_id) por[reg.document_id] = 1;
  ativos(t.document_link).forEach(function (l) { if (l.record_table === tabela && l.record_id === reg.id) por[l.document_id] = 1; });
  return ativos(t.document).filter(function (d) { return por[d.id]; });
}
// f: { texto, tipo, ano }. extra(d) devolve texto a mais para a busca, como o nome dos registros ligados
function buscarDocumentos(docs, f, extra) {
  var q = normal(f.texto).split(' ').filter(Boolean);
  return ativos(docs).filter(function (d) {
    if (f.tipo && (d.kind || 'outro') !== f.tipo) return false;
    if (f.ano && dataDoDocumento(d).slice(0, 4) !== f.ano) return false;
    var alvo = normal([d.title, d.name, d.note, TIPOS_DOC[d.kind || 'outro'], br(dataDoDocumento(d)), extra ? extra(d) : ''].join(' '));
    var soltas = alvo.split(' ');
    return q.every(function (p) { return /^\d{1,2}$/.test(p) ? soltas.indexOf(p) >= 0 : alvo.indexOf(p) >= 0; }); // "página 2" não casa com 2026
  }).sort(function (a, b) { var x = dataDoDocumento(a) + a.created_at, y = dataDoDocumento(b) + b.created_at; return x < y ? 1 : x > y ? -1 : 0; });
}

// ---------- Situações calculadas ----------
function situacaoPrazo(data, hoje, aviso) { // RN31
  if (!data) return { codigo: 'sem-data', texto: 'Sem próxima data', cor: 'wait' };
  var n = diasEntre(hoje, data);
  if (n < 0) return { codigo: 'atrasada', texto: 'Atrasada', cor: 'bad', dias: n };
  if (n <= aviso) return { codigo: 'proxima', texto: n === 0 ? 'É hoje' : 'Em ' + plural(n, 'dia', 'dias'), cor: 'warn', dias: n };
  return { codigo: 'em-dia', texto: 'Em dia', cor: 'ok', dias: n };
}

// Só a aplicação mais recente de cada vacina define a próxima data
function vacinas(linhas, hoje) {
  var vistas = {};
  return ativos(linhas).sort(function (a, b) { return a.applied_on < b.applied_on ? 1 : -1; }).map(function (v) {
    var k = normal(v.vaccine), atual = !vistas[k]; vistas[k] = 1;
    return { reg: v, atual: atual, sit: atual ? situacaoPrazo(v.repeat_on, hoje, 30) : { codigo: 'aplicada', texto: 'Aplicada', cor: 'wait' } };
  });
}
function ultimasDoses(linhas) {
  var vistas = {};
  return ativos(linhas).sort(function (a, b) { return a.given_on + a.given_time < b.given_on + b.given_time ? 1 : -1; }).filter(function (d) {
    var k = d.category + (d.category === 'medicine' ? normal(d.product) : ''); if (vistas[k]) return false; return vistas[k] = 1;
  });
}
// RN32: qual item do plano corresponde à vacina. Só aponta; a pessoa confirma com o plano
function vacinaNoPlano(nome, procs) {
  var n = normal(nome), alvo = /raiva|antirrab|defensor/.test(n) ? 'raiva' : /vanguard|polivalente|v8|v10/.test(n) ? 'polivalente' : /gripe/.test(n) ? 'gripe' : /giardia/.test(n) ? 'giardia' : /lepto/.test(n) ? 'leptospirose' : '';
  return alvo ? ativos(procs).filter(function (p) { return p.category === 'Vacinas' && normal(p.name).indexOf(alvo) >= 0; })[0] : undefined;
}

// RN52 a RN54
function situacaoProcedimento(p, usos, hoje) {
  var meus = usos.filter(function (u) { return u.procedure_id === p.id; }).sort(function (a, b) { return a.used_on < b.used_on ? 1 : -1; });
  var r = { usados: meus.length, saldo: p.total_limit === '' ? null : Math.max(0, p.total_limit - meus.length), livre_em: '' };
  function sit(c, t, cor) { r.codigo = c; r.texto = t; r.cor = cor; return r; }
  if (p.not_applicable) return sit('nao-se-aplica', 'não se aplica', 'wait');
  if (p.release_on && p.release_on > hoje) {
    r.livre_em = p.release_on;
    var n = diasEntre(hoje, p.release_on);
    return n <= 7 ? sit('proximo', 'libera em ' + plural(n, 'dia', 'dias'), 'warn') : sit('aguardando', 'libera em ' + br(p.release_on), 'wait');
  }
  if (r.saldo === 0) return sit('sem-saldo', 'sem saldo', 'bad');
  var livre = '';
  if (meus[0] && p.post_use_days > 0) livre = somarDias(meus[0].used_on, p.post_use_days);
  if (p.monthly_limit !== '' && meus[0]) { // limite por mês do calendário
    var mes = meus[0].used_on.slice(0, 7);
    if (meus.filter(function (u) { return u.used_on.slice(0, 7) === mes; }).length >= p.monthly_limit) { var ini = proximoMes(mes + '-01'); if (ini > livre) livre = ini; }
  }
  r.proxima = livre;
  if (livre && livre > hoje) { r.livre_em = livre; return sit('em-intervalo', 'pode usar de novo em ' + br(livre), 'warn'); }
  return sit('liberado', 'liberado', 'ok');
}
function limites(p) {
  return (p.total_limit === '' ? 'Limite total não informado' : 'Limite ' + p.total_limit) + (p.monthly_limit === '' ? '' : ', ' + p.monthly_limit + ' por mês') + (p.post_use_days > 0 ? ', intervalo de ' + plural(p.post_use_days, 'dia', 'dias') : '');
}

// RN51: consulta calculada, nunca uma tabela à parte
function checkpoints(procs, hoje) {
  var g = {};
  ativos(procs).forEach(function (p) { if (p.not_applicable) return; var k = p.release_on && p.release_on > hoje ? p.release_on : ''; (g[k] = g[k] || []).push(p); });
  return Object.keys(g).sort().map(function (k) { return { data: k, itens: g[k], dias: k ? diasEntre(hoje, k) : 0 }; });
}

function mesNome(c) { return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][+c.slice(5, 7) - 1] + '/' + c.slice(0, 4); }
function situacaoConta(b, hoje) { // RN61
  if (b.cancelled) return { codigo: 'cancelada', texto: 'Cancelada', cor: 'wait' };
  if (b.paid_on) return { codigo: 'paga', texto: 'Paga', cor: 'ok' };
  return b.due_on < hoje ? { codigo: 'atrasada', texto: 'Atrasada', cor: 'bad' } : { codigo: 'aberta', texto: 'Em aberto', cor: 'warn' };
}

// Tudo que tem data pela frente ou ficou para trás sem conclusão
function agenda(t, hoje) {
  var r = [];
  function por(tipo, id, data, titulo, detalhe, etiqueta) { r.push({ tipo: tipo, id: id, data: data, titulo: titulo, detalhe: detalhe || '', etiqueta: etiqueta, atrasado: data < hoje }); }
  ativos(t.bill).forEach(function (b) { if (!b.paid_on && !b.cancelled) por('bill', b.id, b.due_on, 'Mensalidade do plano, ' + reais(b.amount), 'Referente a ' + mesNome(b.competence), 'Pagamento'); });
  vacinas(t.vaccination, hoje).forEach(function (v) { if (v.atual && v.reg.repeat_on) por('vaccination', v.reg.id, v.reg.repeat_on, 'Repetir ' + v.reg.vaccine, 'Última em ' + br(v.reg.applied_on), 'Vacina'); });
  ultimasDoses(t.administration).forEach(function (d) { if (d.next_due_on) por('administration', d.id, d.next_due_on, 'Reforço: ' + (d.product || CATEGORIAS[d.category]), 'Última dose em ' + br(d.given_on), 'Dose'); });
  checkpoints(t.plan_procedure, somarDias(hoje, -1)).forEach(function (c) { if (c.data) por( /* desde ontem: o dia da liberação ainda aparece */'checkpoint', c.data, c.data, 'Plano libera ' + plural(c.itens.length, 'procedimento', 'procedimentos'), c.itens.slice(0, 2).map(function (p) { return p.name; }).join(', ') + (c.itens.length > 2 ? ' e mais ' + (c.itens.length - 2) : ''), 'Plano'); });
  ativos(t.event).forEach(function (e) { if (!e.done_on) por('event', e.id, e.starts_on, e.title, e.time ? 'Às ' + e.time : '', e.kind || 'Compromisso'); });
  return r.sort(function (a, b) { return a.data === b.data ? (a.titulo < b.titulo ? -1 : 1) : a.data < b.data ? -1 : 1; });
}

// RN71. Reforço de dose e compromissos não tinham prazo definido: 7 e 1 dia antes, e no dia
var ANTECEDENCIA = { vaccination: [30, 7, 0], checkpoint: [7, 0], bill: [5, 1, 0], administration: [7, 1, 0], event: [1, 0] };
function avisosDoDia(t, hoje, enviados) {
  var ja = {}; (enviados || []).forEach(function (k) { ja[k] = 1; });
  var r = [];
  agenda(t, hoje).forEach(function (a) {
    if (a.atrasado) return;
    var n = diasEntre(hoje, a.data);
    // O mais próximo que já deveria ter saído. Até 2 dias de atraso são recuperados
    var alvo = ANTECEDENCIA[a.tipo].filter(function (o) { return o >= n && o - n <= 2; }).sort(function (x, y) { return x - y; })[0];
    if (alvo === undefined) return;
    var chave = [a.tipo, a.id, a.data, alvo].join(':');
    if (ja[chave]) return;
    r.push({ chave: chave, titulo: n === 0 ? 'Hoje: ' + a.titulo : n === 1 ? 'Amanhã: ' + a.titulo : 'Em ' + n + ' dias: ' + a.titulo, corpo: a.detalhe, tela: a.tipo === 'checkpoint' || a.tipo === 'bill' ? 'plano' : a.tipo === 'event' ? 'agenda' : 'saude' });
  });
  return r;
}

// ---------- Remédios com horário (RF29) ----------
// Contas em minutos, no horário de Brasília. Dose atrasada não empurra as seguintes
function momento(d, h) { return utc(d) / 6e4 + +h.slice(0, 2) * 60 + +h.slice(3, 5); }
function deMomento(m) { var x = new Date(m * 6e4).toISOString(); return { dia: x.slice(0, 10), hora: x.slice(11, 16) }; }
function horarioCompleto(x) { return !!(x.bought && x.starts_on && x.first_time && INTERVALOS[x.every_hours]); }
function fimDoTratamento(x) { return horarioCompleto(x) && x.doses !== '' && x.doses !== undefined ? deMomento(momento(x.starts_on, x.first_time) + (x.doses - 1) * x.every_hours * 60).dia : ''; }
function dosesPrevistas(x, de, ate) {
  if (!horarioCompleto(x)) return [];
  var ini = momento(x.starts_on, x.first_time), passo = x.every_hours * 60, total = x.doses === '' ? Infinity : x.doses, para = x.ended_on ? momento(x.ended_on, x.ended_time || '00:00') : Infinity, r = [];
  for (var i = Math.max(0, Math.ceil((de - ini) / passo)); i < total && ini + i * passo <= ate && ini + i * passo <= para; i++) r.push(ini + i * passo);
  return r;
}
function estadoDaDose(x, m, doses, agora) {
  var p = deMomento(m), reg = ativos(doses).filter(function (d) { return d.treatment_id === x.id && d.due_on === p.dia && d.due_time === p.hora; })[0];
  return { trat: x, m: m, dia: p.dia, hora: p.hora, reg: reg, passou: agora >= m + x.every_hours * 60, sit: reg ? (reg.status === 'given' ? 'dada' : 'pulada') : m > agora ? 'depois' : agora - m >= 60 ? 'atrasada' : 'agora' };
}
// Doses de hoje e as de ontem que ninguém marcou
function dosesDoDia(t, hoje, hora) {
  var agora = momento(hoje, hora), zero = momento(hoje, '00:00'), r = [];
  ativos(t.treatment).forEach(function (x) {
    dosesPrevistas(x, zero - 1440, zero + 1439).forEach(function (m) { var d = estadoDaDose(x, m, t.treatment_dose, agora); if (m >= zero ? d.reg || !x.ended_on : !d.reg && !x.ended_on) r.push(d); });
  });
  return r.sort(function (a, b) { return a.m - b.m || (a.trat.product < b.trat.product ? -1 : 1); });
}
function dosesDoTratamento(x, doses, hoje, hora) {
  var agora = momento(hoje, hora);
  return dosesPrevistas(x, -Infinity, agora).map(function (m) { return estadoDaDose(x, m, doses, agora); });
}
function situacaoTratamento(x, doses, hoje, hora) {
  var agora = momento(hoje, hora), passadas = dosesDoTratamento(x, doses, hoje, hora), total = x.doses === '' || x.doses === undefined ? Infinity : x.doses, minhas = ativos(doses).filter(function (d) { return d.treatment_id === x.id; });
  var r = { dadas: minhas.filter(function (d) { return d.status === 'given'; }).length, total: total, restam: 0 }, adiantadas = minhas.filter(function (d) { return momento(d.due_on, d.due_time) > agora; }).length;
  r.restam = total - passadas.length - adiantadas;
  function sit(c, texto, cor) { r.codigo = c; r.texto = texto; r.cor = cor; return r; }
  if (x.ended_on) return sit('parado', 'Parado', 'wait');
  if (!x.bought) return sit('comprar', 'Falta comprar', 'warn');
  return r.restam <= 0 ? sit('terminado', 'Terminado', 'ok') : sit('ativo', isFinite(total) ? 'Até ' + br(fimDoTratamento(x)) : 'Em uso', 'info');
}
// No horário e de novo 1 hora depois, se ninguém marcou. Passadas 3 horas, não toca mais: fica como atrasada no aplicativo
function avisosDeDose(t, hoje, hora, enviados) {
  var ja = {}, agora = momento(hoje, hora), r = []; (enviados || []).forEach(function (k) { ja[k] = 1; });
  ativos(t.treatment).forEach(function (x) {
    if (x.ended_on) return;
    dosesPrevistas(x, agora - 180, agora).forEach(function (m) {
      var d = estadoDaDose(x, m, t.treatment_dose, agora), vez = agora - m >= 60 ? 1 : 0, marca = ['dose', x.id, d.dia, d.hora].join(':');
      if (d.reg || ja[marca + ':' + vez]) return;
      r.push({ chave: marca + ':' + vez, titulo: (vez ? 'Ainda não marcado: ' : 'Hora do remédio: ') + x.product, corpo: (x.dose ? x.dose + '. ' : '') + 'Previsto para ' + d.hora + (vez ? '. Já deram?' : '. Toque para marcar.'), tela: 'inicio', urgente: true, marca: marca });
    });
  });
  return r;
}

// Remédio de receita que ainda não foi comprado: um aviso só por dia, às 18h, até comprar. O tratamento só começa na compra.
// O que foi anotado depois das 18h espera o dia seguinte: a pessoa acabou de responder no aplicativo
var HORA_COMPRA = '18:00';
function faltaComprar(t) { return ativos(t.treatment).filter(function (x) { return !x.bought && !x.ended_on; }); }
function avisosDeCompra(t, hoje, hora, enviados) {
  var chave = 'compra:' + hoje, corte = momento(hoje, HORA_COMPRA);
  if (hora < HORA_COMPRA || hora >= '19:00' || (enviados || []).indexOf(chave) >= 0) return [];
  var nomes = faltaComprar(t).filter(function (x) { return !x.created_at || Date.parse(x.created_at) / 6e4 - 180 < corte; }).map(function (x) { return x.product; }), n = nomes.length;
  if (!n) return [];
  return [{ chave: chave, titulo: n === 1 ? 'Falta comprar um remédio do Tuca' : 'Faltam comprar ' + n + ' remédios do Tuca', corpo: (n > 3 ? nomes.slice(0, 3).join(', ') + ' e mais ' + (n - 3) : n > 1 ? nomes.slice(0, -1).join(', ') + ' e ' + nomes[n - 1] : nomes[0]) + '. O tratamento começa quando vocês confirmarem a compra.', tela: 'inicio', marca: 'compra' }];
}

// ---------- Tuca Food: estoque de ração ----------
// Conta simples, sem IA: consumo = quilos / dias. O que resta sai do último ponto conferido, sem arredondar no meio.
var NIVEIS_RACAO = [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
var RACAO_DIAS = 7, RACAO_PORCENTO = 5, HORA_RACAO = '18:00'; // avisa com 7 dias ou 5%, o que vier primeiro
var FOLGA = 1e-6; // sobra das contas do computador: 18,0000001 dia é 18

function nivelRacao(p) { return NIVEIS_RACAO.filter(function (n) { return n >= p - FOLGA; })[0]; }
function estoqueRacao(c, dia) {
  var p = c.reg, porDia = p.kg / p.days, ref = { kg: p.kg, dia: c.inicio };
  c.ajustes.forEach(function (a) { if (a.kind !== 'ended' && a.on_date <= dia) ref = { kg: a.kg, dia: a.on_date }; });
  var kg = Math.min(p.kg, Math.max(0, ref.kg - porDia * diasEntre(ref.dia, dia))); if (kg < FOLGA) kg = 0;
  return medidaRacao(p, kg, dia);
}
// Tudo que se mostra de uma quantidade. A mesma conta serve para o estoque de hoje e para a correção que a pessoa está fazendo
function medidaRacao(p, kg, dia) {
  var pct = kg / p.kg * 100, dias = kg / (p.kg / p.days), cheios = Math.floor(dias + FOLGA);
  var s = pct > 20 + FOLGA ? ['normal', 'Em dia', 'ok'] : pct > RACAO_PORCENTO + FOLGA ? ['atencao', 'Atenção', 'warn'] : pct > 0 ? ['critico', 'Quase no fim', 'bad'] : ['esgotado', 'Esgotada', 'bad'];
  return { kg: kg, pct: pct, mostra: Math.ceil(pct - FOLGA), dias: dias, cheios: cheios, acaba: somarDias(dia, cheios), nivel: nivelRacao(pct), codigo: s[0], texto: s[1], cor: s[2], pouco: pct <= RACAO_PORCENTO + FOLGA || dias <= RACAO_DIAS + FOLGA };
}
// Um pacote em uso por vez. O seguinte começa quando é aberto; o que estava guardado começa sozinho quando o anterior acaba
function pacotesRacao(t) {
  var aj = {}, r = [], c = null, prox, fim, i;
  function ordem(d, x) { return d + (x.created_at || '9'); }
  ativos(t.food_adjustment).sort(function (a, b) { return ordem(a.on_date, a) < ordem(b.on_date, b) ? -1 : 1; }).forEach(function (a) { (aj[a.purchase_id] = aj[a.purchase_id] || []).push(a); });
  var ps = ativos(t.food_purchase).sort(function (a, b) { return ordem(a.opened_on || a.bought_on, a) < ordem(b.opened_on || b.bought_on, b) ? -1 : 1; });
  var abertos = ps.filter(function (p) { return p.opened_on; }), guardados = ps.filter(function (p) { return !p.opened_on; });
  function abre(p, dia) { c = { reg: p, inicio: dia, ajustes: aj[p.id] || [], fim: '', como: '', sobra: 0 }; r.push(c); }
  for (;;) {
    prox = abertos[0];
    if (c) {
      fim = c.ajustes.filter(function (a) { return a.kind === 'ended'; })[0];
      if (fim && (!prox || fim.on_date <= prox.opened_on)) {
        c.fim = fim.on_date; c.como = 'acabou'; c = null;
        for (i = 0; i < guardados.length && guardados[i].bought_on > fim.on_date; i++);
        if (i < guardados.length && !(prox && prox.opened_on === fim.on_date)) abre(guardados.splice(i, 1)[0], fim.on_date);
        continue;
      }
      if (!prox) break;
      c.fim = prox.opened_on; c.como = 'trocado'; c.sobra = estoqueRacao(c, prox.opened_on).kg;
    }
    if (!prox) break;
    abertos.shift(); abre(prox, prox.opened_on);
  }
  return { atual: c, usados: r.filter(function (x) { return x.fim; }), guardados: guardados };
}
function estadoRacao(t, hoje) {
  var r = pacotesRacao(t), ult = r.atual && r.atual.ajustes[r.atual.ajustes.length - 1];
  r.codigo = r.atual ? 'ativo' : r.guardados.length ? 'guardado' : r.usados.length ? 'acabou' : 'nenhum';
  r.estoque = r.atual ? estoqueRacao(r.atual, hoje) : null;
  // Pacote novo guardado: não falta comprar, só avisar o aplicativo quando o atual acabar
  r.falta = !!r.atual && r.estoque.pouco && !r.guardados.length;
  r.confirmado = ult && ult.kind === 'confirm' ? ult.on_date : '';
  r.avisar = r.falta && !r.confirmado;
  return r;
}
// Só pacotes que acabaram de verdade entram nas médias; pacote trocado com sobra ficaria chute
function mediasRacao(r) {
  var v = r.usados.filter(function (c) { return c.como === 'acabou' && diasEntre(c.inicio, c.fim) > 0; }), pagos = v.filter(function (c) { return c.reg.amount !== '' && c.reg.amount > 0; });
  function soma(l, f) { return l.reduce(function (s, c) { return s + f(c); }, 0); }
  function dias(c) { return diasEntre(c.inicio, c.fim); }
  return { pacotes: v.length, porDia: v.length ? soma(v, function (c) { return c.reg.kg; }) / soma(v, dias) : null, pagos: pagos.length, porMes: pagos.length ? soma(pagos, function (c) { return c.reg.amount; }) / soma(pagos, dias) * 30 : null, ultimo: v.length ? { kg: v[v.length - 1].reg.kg, dias: dias(v[v.length - 1]) } : null };
}
// Uma vez por dia, às 18h, para a casa toda. A chave é do dia: dois celulares ou duas execuções não repetem
function avisosDeRacao(t, hoje, hora, enviados) {
  var chave = 'racao:' + hoje;
  if (hora < HORA_RACAO || hora >= '19:00' || (enviados || []).indexOf(chave) >= 0) return [];
  var r = estadoRacao(t, hoje), e = r.estoque; if (!r.avisar) return [];
  return [{ chave: chave, titulo: e.kg ? 'A ração do Tuca está acabando! 🐾' : 'A ração do Tuca deve ter acabado 🐾', corpo: e.kg ? 'Restam cerca de ' + e.mostra + '%, ' + (e.cheios ? 'para mais ' + plural(e.cheios, 'dia', 'dias') : 'só para hoje') + '. Toque para escolher o que fazer.' : 'Acabou mesmo? Toque para confirmar.', tela: 'racao', marca: 'racao' }];
}

// ---------- Cópias de segurança: 7 diárias, 4 semanais e 12 mensais ----------
function copiasParaManter(datas) {
  var ord = datas.slice().sort().reverse(), manter = {}, sem = {}, mes = {}, ns = 0, nm = 0;
  ord.forEach(function (d, i) {
    if (i < 7) manter[d] = 1;
    var s = somarDias(d, -((new Date(utc(d)).getUTCDay() + 6) % 7)), m = d.slice(0, 7);
    if (!sem[s] && ns < 4) { sem[s] = 1; ns++; manter[d] = 1; }
    if (!mes[m] && nm < 12) { mes[m] = 1; nm++; manter[d] = 1; }
  });
  return ord.filter(function (d) { return manter[d]; });
}

// Compara cada registro com a última versão do histórico: acusa mudança feita direto na planilha
function alteradosPorFora(tabelas, historico) {
  var ult = {}, r = [];
  historico.forEach(function (h) { ult[h.table_name + '/' + h.record_id] = h.after; });
  Object.keys(ESQUEMA).forEach(function (t) {
    var vistos = {};
    (tabelas[t] || []).forEach(function (l) {
      var k = t + '/' + l.id; vistos[k] = 1;
      if (ult[k] === undefined) r.push({ tabela: t, id: l.id, tipo: 'incluído por fora' });
      else if (retrato(t, l) !== retrato(t, JSON.parse(ult[k]))) r.push({ tabela: t, id: l.id, tipo: 'alterado por fora' });
    });
    Object.keys(ult).forEach(function (k) { if (k.indexOf(t + '/') === 0 && !vistos[k]) r.push({ tabela: t, id: k.split('/')[1], tipo: 'apagado por fora' }); });
  });
  return r;
}
function retrato(t, l) { return Object.keys(colunas(t)).map(function (c) { return l[c] === undefined || l[c] === null ? '' : String(l[c]); }).join('\u0001'); }
