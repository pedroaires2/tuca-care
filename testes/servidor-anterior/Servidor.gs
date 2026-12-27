// Tuca Care, etapa 1: único caminho de leitura e gravação da planilha.
// Todo pedido chega pelo porteiro (Cloudflare) e traz o código do endereço. Aqui fica só a impressão digital dele.

var FUSO = 'America/Sao_Paulo';
var LIMITE_FOTO = 10 * 1024 * 1024;

var _props = null; // lidas de uma vez; refeitas a cada pedido e dentro da trava
function prop(k, v) {
  var p = PropertiesService.getScriptProperties();
  if (!_props) _props = p.getProperties();
  if (v === undefined) return k in _props ? _props[k] : null;
  p.setProperty(k, String(v)); _props[k] = String(v);
}
function hojeAqui() { return Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd'); }
function agora() { return new Date().toISOString(); }
function sha256(dados) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, dados).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// ---------- Planilha ----------
var _livro, _lidas = {};
function livro() { return _livro || (_livro = SpreadsheetApp.openById(prop('PLANILHA'))); }

function paraCelula(v) {
  v = v === undefined || v === null ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'nao') : String(v);
  return /^[='+]/.test(v) ? "'" + v : v; // texto que começa com = nunca vira fórmula
}
function deCelula(v, tipo) {
  if (v instanceof Date) v = Utilities.formatDate(v, FUSO, 'yyyy-MM-dd');
  if (tipo === 'b') return v === true || v === 'sim';
  if (v === '' || v === null) return '';
  if (typeof v === 'string' && /^'[='+]/.test(v)) v = v.slice(1); // apóstrofo de proteção posto por paraCelula
  return tipo === 'n' ? Number(v) : String(v);
}
function ler(tabela) {
  if (_lidas[tabela]) return _lidas[tabela];
  var v = livro().getSheetByName(tabela).getDataRange().getValues(), cab = v[0], cols = colunas(tabela);
  var r = v.slice(1).map(function (l) { var o = {}; cab.forEach(function (c, i) { if (cols[c]) o[c] = deCelula(l[i], cols[c]); }); return o; });
  return _lidas[tabela] = r;
}
function linha(tabela, o) { return Object.keys(colunas(tabela)).map(function (c) { return paraCelula(o[c]); }); }
function acrescentar(tabela, objs) {
  if (!objs.length) return;
  var aba = livro().getSheetByName(tabela), ini = aba.getLastRow() + 1, falta = ini + objs.length - 1 - aba.getMaxRows();
  if (falta > 0) aba.insertRowsAfter(aba.getMaxRows(), falta + 200);
  var dados = objs.map(function (o) { return linha(tabela, o); });
  aba.getRange(ini, 1, dados.length, dados[0].length).setNumberFormat('@').setValues(dados);
  if (_lidas[tabela]) _lidas[tabela] = _lidas[tabela].concat(objs);
}
function substituir(tabela, o) {
  var t = ler(tabela), i = t.map(function (x) { return x.id; }).indexOf(o.id);
  livro().getSheetByName(tabela).getRange(i + 2, 1, 1, Object.keys(colunas(tabela)).length).setValues([linha(tabela, o)]);
  t[i] = o;
}
// Uma gravação por vez. A leitura é refeita dentro da trava, para enxergar o que o outro acabou de gravar
function travado(fn) {
  var trava = LockService.getScriptLock();
  trava.waitLock(25000);
  try { _lidas = {}; _props = null; var r = fn(); SpreadsheetApp.flush(); prop('VERSAO_DADOS', Utilities.getUuid()); return r; } finally { trava.releaseLock(); }
}
function historico(quem, tabela, id, acao, antes, depois) {
  return { id: Utilities.getUuid(), at: agora(), actor: quem, table_name: tabela, record_id: id, action: acao, before: antes ? JSON.stringify(antes) : '', after: JSON.stringify(depois) };
}

// ---------- Entrada ----------
function doPost(e) {
  var r;
  try {
    var d = JSON.parse(e.postData.contents), marca = prop('IMPRESSAO');
    r = marca && typeof d.codigo === 'string' && sha256(d.codigo) === marca ? atender(d) : { situacao: 'recusado' };
  } catch (erro) {
    console.error(erro && erro.stack || erro); // o detalhe fica só no registro do Google
    r = { situacao: 'erro' };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function atender(d) {
  _livro = null; _lidas = {}; _props = null;
  var hoje = hojeAqui();
  if (d.acao === 'tudo') return tudo(hoje);
  if (d.acao === 'chave_push') return { situacao: 'ok', chave: chavesPush().publica };
  if (d.acao === 'foto') return verFoto(d.id);
  if (d.acao === 'historico') return { situacao: 'ok', itens: ler('audit_log').filter(function (h) { return !d.id || h.record_id === d.id; }).slice(-200).reverse() };
  if (d.acao === 'exportar') { var x = {}; Object.keys(ESQUEMA).concat(['audit_log']).forEach(function (n) { x[n] = ler(n); }); return { situacao: 'ok', tabelas: x, gerado_em: agora() }; }
  if (PESSOAS.indexOf(d.quem) < 0) return { situacao: 'sem-pessoa' };
  if (d.acao === 'gravar') return gravar(d, hoje);
  if (d.acao === 'excluir' || d.acao === 'restaurar') return lixeira(d);
  if (d.acao === 'enviar_foto') return guardarFoto(d);
  if (d.acao === 'aparelho') return aparelho(d);
  if (d.acao === 'testar_aviso') return testarAviso(d);
  if (d.acao === 'reserva_feita') { prop('ULTIMA_RESERVA', hoje); return { situacao: 'ok' }; }
  return { situacao: 'desconhecido' };
}

// Cópia rápida da leitura completa. A versão é lida ANTES da planilha e muda a cada gravação:
// quem leu no meio de uma gravação guarda sob a versão antiga, que ninguém mais consulta.
function tudo(hoje) {
  var chave = 'tudo:' + hoje + ':' + prop('VERSAO_DADOS'), cache = CacheService.getScriptCache(), pronto = cache.get(chave), r;
  if (pronto) r = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(pronto), 'application/x-gzip')).getDataAsString('UTF-8'));
  else {
    r = lerTudo(hoje);
    try { cache.put(chave, Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(r), 'application/json')).getBytes()), 1800); } catch (e) { console.warn('Cópia rápida não guardada: ' + e.message); }
  }
  r.lido_em = agora();
  r.sistema = { ultimo_backup: prop('ULTIMO_BACKUP') || '', ultima_reserva: prop('ULTIMA_RESERVA') || '', instalado_em: prop('INSTALADO_EM') || '', por_fora: Number(prop('POR_FORA') || 0), falha_aviso: prop('FALHA_AVISO') || '', aparelhos: r.aparelhos };
  delete r.aparelhos;
  return r;
}
function lerTudo(hoje) {
  var t = {}, lixo = [], corte = somarDias(hoje, -30);
  Object.keys(ESQUEMA).forEach(function (n) {
    t[n] = ler(n).filter(function (l) { if (l.deleted_at && l.deleted_at.slice(0, 10) >= corte) lixo.push({ tabela: n, reg: l }); return !l.deleted_at; });
  });
  return { situacao: 'ok', hoje: hoje, tabelas: t, lixeira: lixo, aparelhos: ler('push_device').map(function (a) { return a.person; }) };
}

// d: { tabela, reg, novo, versao, visto:[ids dos avisos que a pessoa leu] }
function gravar(d, hoje) {
  var tab = d.tabela;
  if (!ESQUEMA[tab] || tab === 'document' || !d.reg || !/^[\w-]{8,64}$/.test(d.reg.id || '')) return { situacao: 'invalido', erros: {} };
  var v = validar(tab, d.reg, hoje);
  if (!v.ok) return { situacao: 'invalido', erros: v.erros };
  return travado(function () {
    var antigo = ler(tab).filter(function (l) { return l.id === d.reg.id; })[0];
    if (antigo && d.novo) return { situacao: 'gravada', reg: antigo }; // reenvio após queda de internet: não duplica
    if (!antigo && !d.novo) return { situacao: 'inexistente' };
    if (antigo && (antigo.deleted_at || antigo.updated_at !== d.versao)) return { situacao: 'mudou', reg: antigo }; // a outra pessoa editou antes
    if (tab === 'plan_usage' && !ativos(ler('plan_procedure')).some(function (p) { return p.id === v.valor.procedure_id; })) return { situacao: 'invalido', erros: { procedure_id: 'Escolha um procedimento.' } };
    if (v.valor.document_id && !ler('document').some(function (x) { return x.id === v.valor.document_id; })) v.valor.document_id = '';

    var dados = {}; dados[tab] = ler(tab);
    if (tab === 'plan_usage') dados.plan_procedure = ler('plan_procedure');
    var novo = v.valor; novo.id = d.reg.id;
    var visto = d.visto || [], pend = conferir(tab, novo, dados, hoje);
    // Editar só uma observação não repete o aviso; mudar data, tipo ou valor repete
    var mudouChave = !antigo || ['category', 'product', 'given_on', 'applied_on', 'vaccine', 'measured_on', 'kg', 'used_on', 'procedure_id', 'competence'].some(function (k) { return novo[k] !== undefined && novo[k] !== antigo[k]; });
    if (mudouChave && pend.some(function (a) { return visto.indexOf(a.id) < 0; })) return { situacao: 'conferir', avisos: pend };
    if (tab === 'administration') novo.off_schedule = pend.length > 0; // RN24
    if (!novo.origin && ESQUEMA[tab].origin) novo.origin = 'manual';

    var t = agora();
    novo.created_at = antigo ? antigo.created_at : t; novo.created_by = antigo ? antigo.created_by : d.quem;
    novo.updated_at = t; novo.updated_by = d.quem; novo.deleted_at = '';
    acrescentar('audit_log', [historico(d.quem, tab, novo.id, antigo ? 'alterou' : 'criou', antigo, novo)]);
    if (antigo) substituir(tab, novo); else acrescentar(tab, [novo]);
    return { situacao: 'gravada', reg: novo };
  });
}

function lixeira(d) {
  if (!ESQUEMA[d.tabela] || d.tabela === 'pet' || d.tabela === 'plan_contract') return { situacao: 'invalido', erros: {} };
  return travado(function () {
    var antigo = ler(d.tabela).filter(function (l) { return l.id === d.id; })[0];
    if (!antigo) return { situacao: 'inexistente' };
    var apagar = d.acao === 'excluir';
    if (!!antigo.deleted_at === apagar) return { situacao: 'gravada', reg: antigo };
    var novo = JSON.parse(JSON.stringify(antigo)); novo.deleted_at = apagar ? agora() : ''; novo.updated_at = agora(); novo.updated_by = d.quem;
    acrescentar('audit_log', [historico(d.quem, d.tabela, d.id, apagar ? 'excluiu' : 'restaurou', antigo, novo)]);
    substituir(d.tabela, novo);
    return { situacao: 'gravada', reg: novo };
  });
}

// ---------- Fotos e documentos ----------
function guardarFoto(d) {
  if (!/^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/.test(d.mime || '') || typeof d.dados !== 'string') return { situacao: 'invalido', erros: { foto: 'Use uma foto ou um PDF.' } };
  if (d.dados.length * 0.75 > LIMITE_FOTO) return { situacao: 'invalido', erros: { foto: 'O arquivo passa de 10 MB.' } };
  var bytes = Utilities.base64Decode(d.dados), marca = sha256(bytes);
  return travado(function () {
    var igual = ativos(ler('document')).filter(function (x) { return x.sha256 === marca; })[0];
    if (igual) return { situacao: 'gravada', reg: igual, repetida: true }; // RN06
    var nome = String(d.nome || 'foto').replace(/[\\\/:*?"<>|\x00-\x1f]/g, '-').slice(-80);
    var arq = DriveApp.getFolderById(prop('DOCUMENTOS')).createFile(Utilities.newBlob(bytes, d.mime, hojeAqui() + ' ' + nome));
    var t = agora(), reg = { id: Utilities.getUuid(), title: String(d.titulo || 'Documento').slice(0, 200), name: nome, file_id: arq.getId(), sha256: marca, mime: d.mime, bytes: bytes.length, created_at: t, created_by: d.quem, updated_at: t, updated_by: d.quem, deleted_at: '' };
    acrescentar('audit_log', [historico(d.quem, 'document', reg.id, 'criou', null, reg)]);
    acrescentar('document', [reg]);
    return { situacao: 'gravada', reg: reg };
  });
}
// Só abre o que está cadastrado: o aplicativo nunca informa um arquivo do Drive diretamente
function verFoto(id) {
  var doc = ler('document').filter(function (x) { return x.id === id; })[0];
  if (!doc) return { situacao: 'inexistente' };
  return { situacao: 'ok', mime: doc.mime, nome: doc.name, dados: Utilities.base64Encode(DriveApp.getFileById(doc.file_id).getBlob().getBytes()) };
}

// ---------- Notificações ----------
function rele(rota, corpo) {
  var r = UrlFetchApp.fetch(prop('PORTEIRO') + '/rele/' + rota, { method: 'post', contentType: 'application/json', headers: { 'x-rele': prop('RELE') }, payload: JSON.stringify(corpo), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Porteiro respondeu ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}
// O par de chaves nasce no primeiro uso e fica só nas propriedades deste projeto
function chavesPush() {
  var c = prop('VAPID');
  if (c) return JSON.parse(c);
  return travado(function () {
    if (!prop('VAPID')) prop('VAPID', JSON.stringify(rele('chaves', {})));
    return JSON.parse(prop('VAPID'));
  });
}
function aparelho(d) {
  var a = d.aparelho || {};
  if (!/^https:\/\/[\w.-]+\//.test(a.endpoint || '') || !/^[\w-]{80,100}$/.test(a.p256dh || '') || !/^[\w-]{20,30}$/.test(a.auth || '')) return { situacao: 'invalido', erros: {} };
  return travado(function () {
    var velho = ler('push_device').filter(function (x) { return x.endpoint === a.endpoint; })[0];
    var reg = { id: velho ? velho.id : Utilities.getUuid(), person: d.quem, endpoint: a.endpoint, p256dh: a.p256dh, auth: a.auth, last_ok: velho ? velho.last_ok : '' };
    if (velho) substituir('push_device', reg); else acrescentar('push_device', [reg]);
    return { situacao: 'gravada' };
  });
}
function enviarPush(aparelhos, aviso) {
  if (!aparelhos.length) return 0;
  var res = rele('enviar', { vapid: chavesPush(), aparelhos: aparelhos.map(function (a) { return { endpoint: a.endpoint, p256dh: a.p256dh, auth: a.auth }; }), aviso: aviso }).respostas, ok = 0;
  travado(function () {
    aparelhos.forEach(function (a, i) {
      var atual = ler('push_device').filter(function (x) { return x.id === a.id; })[0];
      if (!atual) return;
      if (res[i] >= 200 && res[i] < 300) { ok++; atual.last_ok = agora(); substituir('push_device', atual); }
      if (res[i] === 404 || res[i] === 410) { // aparelho cancelou a permissão
        livro().getSheetByName('push_device').deleteRow(ler('push_device').indexOf(atual) + 2); _lidas.push_device = null;
      }
    });
  });
  return ok;
}
function testarAviso(d) {
  var meus = ler('push_device').filter(function (a) { return a.endpoint === d.endpoint; });
  if (!meus.length) return { situacao: 'inexistente' };
  return { situacao: enviarPush(meus, { titulo: 'Tuca Care', corpo: 'As notificações deste aparelho estão funcionando.', tela: 'inicio' }) ? 'ok' : 'falhou' };
}

// ---------- Tarefa diária, às 8h (RN70 a RN73) ----------
function tarefaDiaria() {
  _livro = null; _lidas = {}; _props = null;
  var falhas = [];
  [enviarAvisos, copiaDiaria, verificarPorFora].forEach(function (f) { try { f(); } catch (e) { falhas.push(f.name + ': ' + e.message); console.error(e.stack || e); } });
  prop('FALHA_AVISO', falhas.length ? hojeAqui() : '');
}
function enviarAvisos() {
  var hoje = hojeAqui();
  // Reserva a chave sob a trava antes de enviar: duas execuções juntas não mandam em dobro
  var lista = travado(function () {
    var t = {}; ['bill', 'vaccination', 'administration', 'plan_procedure', 'event'].forEach(function (n) { t[n] = ler(n); });
    var av = avisosDoDia(t, hoje, ler('reminder').map(function (r) { return r.key; }));
    acrescentar('reminder', av.map(function (a) { a.id = Utilities.getUuid(); return { id: a.id, key: a.chave, sent_on: hoje, title: a.titulo, result: 'enviando' }; }));
    return av;
  });
  lista.forEach(function (a) {
    var res = '';
    try { var n = enviarPush(ler('push_device'), { titulo: a.titulo, corpo: a.corpo, tela: a.tela }); if (n) res = 'notificação em ' + n; } catch (e) { console.error(e); }
    if (!res) try { MailApp.sendEmail(prop('EMAILS') || Session.getEffectiveUser().getEmail(), 'Tuca Care: ' + a.titulo, a.corpo + '\n\nAbra o aplicativo do Tuca para ver os detalhes.'); res = 'e-mail'; } catch (e2) { res = 'falhou: ' + e2.message; }
    travado(function () { var r = ler('reminder').filter(function (x) { return x.id === a.id; })[0]; r.result = res; substituir('reminder', r); });
    if (res.indexOf('falhou') === 0) throw new Error('Aviso não enviado');
  });
}

// ---------- Cópias de segurança ----------
function copiaDiaria() {
  var hoje = hojeAqui(), pasta = DriveApp.getFolderById(prop('BACKUP')), nome = 'Registros ' + hoje;
  if (!pasta.getFilesByName(nome).hasNext()) DriveApp.getFileById(prop('PLANILHA')).makeCopy(nome, pasta);
  var porData = {}, it = pasta.getFiles();
  while (it.hasNext()) { var a = it.next(), m = /^Registros (\d{4}-\d{2}-\d{2})$/.exec(a.getName()); if (m) porData[m[1]] = a; }
  var manter = copiasParaManter(Object.keys(porData));
  Object.keys(porData).forEach(function (d) { if (manter.indexOf(d) < 0) porData[d].setTrashed(true); });
  prop('ULTIMO_BACKUP', hoje);
}
function verificarPorFora() {
  _lidas = {};
  var t = {}; Object.keys(ESQUEMA).forEach(function (n) { t[n] = ler(n); });
  var r = alteradosPorFora(t, ler('audit_log'));
  prop('POR_FORA', r.length);
  if (r.length) console.warn('Alterações feitas direto na planilha: ' + JSON.stringify(r.slice(0, 20)));
}
// Chamada por restaurar(), em Instalar.gs: volta todas as tabelas para a cópia do dia informado. Guarda antes uma cópia do estado atual.
function restaurarCopia(dia) {
  if (!dataValida(String(dia))) throw new Error('Informe o dia da cópia, no formato AAAA-MM-DD.');
  var pasta = DriveApp.getFolderById(prop('BACKUP')), it = pasta.getFilesByName('Registros ' + dia);
  if (!it.hasNext()) throw new Error('Não há cópia de ' + dia + '.');
  var copia = SpreadsheetApp.openById(it.next().getId());
  travado(function () {
    DriveApp.getFileById(prop('PLANILHA')).makeCopy('Antes da restauração ' + agora().replace(/:/g, '-'), pasta);
    Object.keys(ESQUEMA).concat(['audit_log', 'reminder']).forEach(function (n) {
      var v = copia.getSheetByName(n).getDataRange().getValues().map(function (l) { return l.map(function (c) { return paraCelula(c instanceof Date ? Utilities.formatDate(c, FUSO, 'yyyy-MM-dd') : c); }); });
      var aba = livro().getSheetByName(n);
      aba.clearContents();
      if (v.length > aba.getMaxRows()) aba.insertRowsAfter(aba.getMaxRows(), v.length - aba.getMaxRows());
      aba.getRange(1, 1, v.length, v[0].length).setNumberFormat('@').setValues(v);
    });
  });
}
