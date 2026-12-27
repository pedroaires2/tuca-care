// Tuca Care: instalação. Rodar uma vez, pelo editor, com a conta do Tuca.
// Ordem: instalar > implantar como aplicativo da Web > publicar o porteiro > ligar

// Preenchido na publicação. Só a impressão digital do código do endereço, nunca o código.
var IMPRESSAO_DO_ENDERECO = '';
var ENDERECO_DO_PORTEIRO = ''; // sem o código, por exemplo https://meu-aplicativo.pages.dev

var DIA_PARA_RESTAURAR = ''; // AAAA-MM-DD. Preencher e rodar restaurar() para voltar a uma cópia
function restaurar() { restaurarCopia(DIA_PARA_RESTAURAR); console.log('Restaurado para ' + DIA_PARA_RESTAURAR); }

function instalar() {
  if (prop('PLANILHA')) return console.log('Já instalado.');
  var raiz = DriveApp.createFolder('Tuca Care');
  prop('RAIZ', raiz.getId());
  prop('ENTRADA', raiz.createFolder('Entrada').getId());
  prop('DOCUMENTOS', raiz.createFolder('Documentos').getId());
  prop('BACKUP', raiz.createFolder('Backup').getId());
  var livroNovo = SpreadsheetApp.create('Registros'), registros = raiz.createFolder('Registros');
  DriveApp.getFileById(livroNovo.getId()).moveTo(registros);
  var primeira = livroNovo.getSheets()[0];
  Object.keys(ESQUEMA).concat(Object.keys(INTERNAS)).forEach(function (n) {
    var cab = Object.keys(colunas(n)), aba = livroNovo.insertSheet(n);
    aba.getRange(1, 1, aba.getMaxRows(), cab.length).setNumberFormat('@'); // texto puro: a planilha não reinterpreta datas
    aba.getRange(1, 1, 1, cab.length).setValues([cab]);
    aba.setFrozenRows(1);
  });
  livroNovo.deleteSheet(primeira);
  prop('PLANILHA', livroNovo.getId());
  prop('RELE', Utilities.getUuid() + Utilities.getUuid());
  prop('INSTALADO_EM', hojeAqui());
  console.log('Instalado. Impressão da chave do relé: ' + sha256(prop('RELE')));
}

// Rodar ANTES de publicar uma versão nova do servidor. Só acrescenta tabelas e colunas que faltam; a versão anterior continua funcionando depois disso.
function atualizarEstrutura() {
  _livro = null; _props = null;
  travado(function () {
    var todas = Object.keys(ESQUEMA).concat(Object.keys(INTERNAS)), feito = [];
    var plano = todas.map(function (n) {
      var aba = livro().getSheetByName(n), cols = Object.keys(colunas(n)), cab = aba ? aba.getDataRange().getValues()[0] : [];
      if (cab.some(function (c, i) { return c !== cols[i]; })) throw new Error('Colunas inesperadas em ' + n + '. Nada foi alterado.');
      return { n: n, aba: aba, cols: cols, tem: cab.length };
    }).filter(function (x) { return !x.aba || x.tem < x.cols.length; });
    if (!plano.length) return console.log('A estrutura já está atualizada.');
    DriveApp.getFileById(prop('PLANILHA')).makeCopy('Antes da atualização ' + agora().replace(/:/g, '-'), DriveApp.getFolderById(prop('BACKUP')));
    plano.forEach(function (x) {
      var aba = x.aba || livro().insertSheet(x.n), novas = x.cols.slice(x.tem);
      aba.getRange(1, x.tem + 1, aba.getMaxRows(), novas.length).setNumberFormat('@');
      aba.getRange(1, x.tem + 1, 1, novas.length).setValues([novas]);
      if (!x.aba) aba.setFrozenRows(1);
      feito.push(x.n + ': ' + novas.join(', '));
    });
    console.log('Acrescentado. ' + feito.join('; '));
  });
}

function ligar() {
  if (!/^[0-9a-f]{64}$/.test(IMPRESSAO_DO_ENDERECO) || !/^https:\/\/[\w.-]+$/.test(ENDERECO_DO_PORTEIRO)) throw new Error('Preencha as duas linhas do início deste arquivo.');
  prop('IMPRESSAO', IMPRESSAO_DO_ENDERECO);
  prop('PORTEIRO', ENDERECO_DO_PORTEIRO);
  chavesPush();
  ScriptApp.getProjectTriggers().forEach(function (g) { if (g.getHandlerFunction() === 'tarefaDiaria') ScriptApp.deleteTrigger(g); });
  ScriptApp.newTrigger('tarefaDiaria').timeBased().everyDays(1).atHour(8).inTimezone(FUSO).create();
  ligarLembretes();
  console.log('Ligado. Tarefa diária às 8h, horário de Brasília.');
}
// Rodar uma vez depois de atualizarEstrutura, na publicação dos remédios com horário. Pode repetir: não duplica
function ligarLembretes() {
  ScriptApp.getProjectTriggers().forEach(function (g) { if (g.getHandlerFunction() === 'lembrarRemedios') ScriptApp.deleteTrigger(g); });
  ScriptApp.newTrigger('lembrarRemedios').timeBased().everyMinutes(1).create();
  console.log('Lembretes de remédio ligados: confere a cada minuto.');
}
