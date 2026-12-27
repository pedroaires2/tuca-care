// Tuca Care, etapa 1: instalação e carga inicial. Rodar uma vez, pelo editor, com a conta do Tuca.
// Ordem: instalar > implantar como aplicativo da Web > publicar o porteiro > ligar > carregarFicticios > testes > limparFicticios > carregarDadosIniciais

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

function ligar() {
  if (!/^[0-9a-f]{64}$/.test(IMPRESSAO_DO_ENDERECO) || !/^https:\/\/[\w.-]+$/.test(ENDERECO_DO_PORTEIRO)) throw new Error('Preencha as duas linhas do início deste arquivo.');
  prop('IMPRESSAO', IMPRESSAO_DO_ENDERECO);
  prop('PORTEIRO', ENDERECO_DO_PORTEIRO);
  chavesPush();
  ScriptApp.getProjectTriggers().forEach(function (g) { if (g.getHandlerFunction() === 'tarefaDiaria') ScriptApp.deleteTrigger(g); });
  ScriptApp.newTrigger('tarefaDiaria').timeBased().everyDays(1).atHour(8).inTimezone(FUSO).create();
  console.log('Ligado. Tarefa diária às 8h, horário de Brasília.');
}

function carregar(dados, autor) {
  _livro = null;
  var hoje = hojeAqui(), t = agora(), total = 0;
  travado(function () {
    if (ler('pet').length) throw new Error('A planilha já tem dados. Nada foi carregado.');
    Object.keys(dados).forEach(function (n) {
      var regs = dados[n].map(function (bruto) {
        var v = validar(n, bruto, hoje);
        if (!v.ok) throw new Error(n + ': ' + JSON.stringify(v.erros));
        var r = v.valor; r.id = Utilities.getUuid(); r.created_at = r.updated_at = t; r.created_by = r.updated_by = autor; r.deleted_at = '';
        return r;
      });
      // Marca as doses que ficaram fora do previsto, com a mesma regra do dia a dia
      if (n === 'administration') regs.forEach(function (r) { r.off_schedule = dosesProximas(regs.filter(function (x) { return x.given_on < r.given_on; }), r).length > 0; });
      acrescentar(n, regs);
      acrescentar('audit_log', regs.map(function (r) { return historico(autor, n, r.id, 'criou', null, r); }));
      total += regs.length;
    });
  });
  console.log('Carregados ' + total + ' registros.');
}

// ---------- Teste com dados inventados ----------
var AUTOR_FICTICIO = 'Dados fictícios';
function dadosFicticios() {
  var h = hojeAqui();
  function proc(cat, nome, dias, intervalo, total, mes) { return { category: cat, name: nome, waiting_days: '', release_on: dias ? somarDias(h, dias) : '', release_source: 'teste', post_use_days: intervalo, total_limit: total, monthly_limit: mes }; }
  return {
    pet: [{ name: 'Teste', species: 'Cachorro', breed: 'Raça de teste' }],
    vaccination: [
      { vaccine: 'Vacina fictícia A', applied_on: somarDias(h, -200), repeat_on: somarDias(h, 165), lot: 'TESTE-1', vet: 'Veterinário de teste', origin: 'manual' },
      { vaccine: 'Vacina fictícia B', applied_on: somarDias(h, -340), repeat_on: somarDias(h, 25), lot: 'TESTE-2', vet: 'Veterinário de teste', origin: 'manual' }
    ],
    administration: [{ category: 'dewormer', product: 'Produto fictício', given_on: somarDias(h, -3), next_due_on: somarDias(h, 12), given_by: 'Outra pessoa', origin: 'manual' }],
    weight: [{ measured_on: somarDias(h, -90), kg: 3 }, { measured_on: somarDias(h, -30), kg: 3.2 }],
    plan_contract: [{ operator: 'Plano', plan_name: 'de teste', joined_on: somarDias(h, -60), monthly_amount: 10, captured_on: h }],
    plan_procedure: [proc('Consulta', 'Consulta fictícia', 0, '', 12, 1), proc('Exames', 'Exame fictício', 0, 30, 3, 1), proc('Exames', 'Imagem fictícia', 5, '', '', ''), proc('Cirurgias', 'Cirurgia fictícia', 60, '', 1, '')],
    bill: [{ competence: h.slice(0, 7), due_on: somarDias(h, 5), amount: 10 }]
  };
}
function carregarFicticios() { carregar(dadosFicticios(), AUTOR_FICTICIO); }
// Apaga tudo antes da carga real. Só funciona se a planilha estiver com os dados inventados.
function limparFicticios() {
  _livro = null;
  travado(function () {
    var p = ler('pet')[0];
    if (!p || p.created_by !== AUTOR_FICTICIO) throw new Error('A planilha não está com dados fictícios. Nada foi apagado.');
    Object.keys(ESQUEMA).concat(['reminder', 'audit_log']).forEach(function (n) {
      var aba = livro().getSheetByName(n), cab = Object.keys(colunas(n));
      aba.clearContents(); aba.getRange(1, 1, 1, cab.length).setValues([cab]);
    });
  });
  _lidas = {};
  console.log('Dados fictícios apagados. Aparelhos cadastrados foram mantidos.');
}