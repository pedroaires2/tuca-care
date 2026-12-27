// Tuca Care, etapa 1: regras de negócio. Funções puras: não acessam planilha, rede nem tela.
// O MESMO arquivo roda no Apps Script e no aplicativo (como regras.js), para os dois avisarem igual.
// Datas são sempre texto AAAA-MM-DD. Os códigos RNxx identificam as regras de negócio.

// ---------- Estrutura das tabelas ----------
// s texto, d data, h hora, n número, b sim/não. "!" = obrigatório.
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
  document: { title: 's!', name: 's', file_id: 's!', sha256: 's!', mime: 's', bytes: 'n' }
};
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
var JANELA_DOSE = 15; // RN22, em dias. A validar com o veterinário

function colunas(tabela) {
  var c = ESQUEMA[tabela] || INTERNAS[tabela], r = {}, k;
  r.id = 's';
  for (k in c) r[k] = c[k].charAt(0);
  if (ESQUEMA[tabela]) for (k in COMUNS) r[k] = 's';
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
  var feito = { vaccination: 'applied_on', administration: 'given_on', weight: 'measured_on', plan_usage: 'used_on', bill: 'paid_on', event: 'done_on' }[tabela];
  if (feito && valor[feito] && !erros[feito] && valor[feito] > hoje) erros[feito] = 'Esta data ainda não chegou.';
  if (tabela === 'administration') {
    if (!CATEGORIAS[valor.category]) erros.category = 'Escolha o tipo.';
    if (valor.category === 'medicine' && !valor.product) erros.product = 'Informe o nome do remédio.';
    if (valor.next_due_on && !erros.next_due_on && valor.next_due_on <= valor.given_on) erros.next_due_on = 'O reforço precisa ser depois da dose.';
  }
  if (tabela === 'vaccination' && valor.repeat_on && !erros.repeat_on && valor.repeat_on <= valor.applied_on) erros.repeat_on = 'A repetição precisa ser depois da aplicação.';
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
  checkpoints(t.plan_procedure, somarDias(hoje, -1)).forEach(function (c) { if (c.data) por( /* desde ontem: o dia da liberação ainda aparece */'checkpoint', c.data, c.data, 'Plano libera ' + plural(c.itens.length, 'procedimento', 'procedimentos'), c.itens.slice(0, 2).map(function (p) { return p.name; }).join(', ') + (c.itens.length > 2 ? ' e mais ' + (c.itens.length - 2) : ''), 'Checkpoint'); });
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
