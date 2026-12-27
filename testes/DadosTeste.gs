// DADOS INVENTADOS, só para os testes automáticos. A tabela de coberturas é um exemplo.
function carregarDadosIniciais() { carregar(dadosIniciais(), 'Carga inicial'); }
function dadosIniciais() {
  function vac(nome, em, repetir) { return { vaccine: nome, applied_on: em, repeat_on: repetir, lot: 'TESTE', lot_status: 'read', vet: 'Veterinário de teste', origin: 'documented' }; }
  function dose(em, produto, reforco) { return { category: 'dewormer', product: produto, given_on: em, next_due_on: reforco, origin: 'manual' }; }
  return {
    pet: [{ name: 'Teste', species: 'Cachorro', breed: 'Raça de teste' }],
    vaccination: [vac('Vanguard Plus', '2026-05-02', '2026-05-23'), vac('Vanguard Plus', '2026-05-23', '2026-06-13'), vac('Vanguard Plus', '2026-06-13', '2026-07-04'), vac('Vanguard Plus', '2026-07-30', '2027-07-30'), vac('Antirrábica', '2026-09-01', '2027-09-01')],
    administration: [dose('2026-07-01', 'Produto A', '2026-08-01'), dose('2026-10-22', 'Produto B', '2026-11-07'), dose('2026-10-25', '', ''), dose('2026-10-29', '', ''), dose('2026-12-24', '', '')],
    weight: [{ measured_on: '2026-07-01', kg: 4 }, { measured_on: '2026-10-01', kg: 4.5 }],
    plan_contract: [{ operator: 'Plano', plan_name: 'de teste', joined_on: '2026-11-14', monthly_amount: 100, captured_on: '2026-12-26' }],
    plan_procedure: TABELA_PLANO.map(function (p) { return { category: p[0], name: p[1], waiting_days: p[2], release_on: p[3], release_source: 'teste', post_use_days: p[4], total_limit: p[5], monthly_limit: p[6] }; }),
    bill: [{ competence: '2026-12', due_on: '2026-12-10', amount: 100, paid_on: '2026-12-10' }, { competence: '2027-01', due_on: '2027-01-13', amount: 100 }]
  };
}
var TABELA_PLANO = [
  ['Nível 02', 'Anestesia inalatória', 120, '2027-03-14', 180, 2, 1],
  ['Nível 02', 'Anestesia geral injetável', 120, '2027-03-14', null, 1, 1],
  ['Nível 01', 'Aplicação de medicamentos injetáveis', 30, null, null, 10, null],
  ['Exames Laboratoriais', 'AST (TGO)', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Biópsia simples', 120, '2027-03-14', 30, 1, null],
  ['Exames Laboratoriais', 'Teste de cinomose', 90, '2027-02-12', null, 1, 1],
  ['Exames Laboratoriais', 'Urinálise', 30, null, 30, 2, null],
  ['Consulta', 'Consulta clínica geral', 0, null, 30, 12, 1],
  ['Consulta', 'Consulta de urgência ou emergência', 2, null, null, 3, null],
  ['Exames Laboratoriais', 'Creatinina', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Cultura bacteriológica e antibiograma', 30, null, 30, 2, 1],
  ['Nível 01', 'Curativo completo', 30, null, null, 2, null],
  ['Nível 01', 'Curativo simples', 30, null, null, 4, null],
  ['Nível 01', 'Drenagem de abscesso (ferida)', 30, null, null, 1, null],
  ['Exames de Imagem', 'Ecocardiograma', 120, '2027-03-14', 30, 2, 1],
  ['Exames de Imagem', 'Eletrocardiograma', 120, '2027-03-14', 30, 2, 1],
  ['Exames Laboratoriais', 'Parasitológico de pele', 30, null, 30, 2, null],
  ['Exames Laboratoriais', 'Parasitológico de fezes (amostra única)', 30, null, 30, 2, null],
  ['Consulta', 'Consulta com especialista', 60, '2027-01-13', 30, 3, 1],
  ['Exames Laboratoriais', 'FIV + FELV', 90, '2027-02-12', 30, 1, null],
  ['Exames Laboratoriais', 'Fosfatase alcalina', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Glicemia', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'GGT', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Hemograma com pesquisa de hematozoários', 30, null, null, 5, null],
  ['Nível 01', 'Imobilização simples', 30, null, 30, 2, null],
  ['Nível 02', 'Internação (diária)', 120, '2027-03-14', 1, 5, null],
  ['Nível 01', 'Oxigenoterapia', 30, null, null, 3, 1],
  ['Exames Laboratoriais', 'Teste de parvovirose', 90, '2027-02-12', 365, 1, null],
  ['Exames Laboratoriais', 'Citologia de pele (simples)', 120, '2027-03-14', 30, 4, 1],
  ['Exames Laboratoriais', 'PPT', 30, null, 30, 2, null],
  ['Exames de Imagem', 'Raio X simples (sem contraste)', 90, '2027-02-12', 30, 3, 1],
  ['Nível 02', 'Tratamento cirúrgico de miíase', 30, null, 180, 2, 1],
  ['Nível 01', 'Sedação', 30, null, 30, 3, 1],
  ['Nível 01', 'Fluidoterapia', 30, null, null, 3, null],
  ['Nível 01', 'Sutura de pele (simples)', 30, null, 30, 2, 1],
  ['Nível 02', 'Sutura de pele (complexo)', 30, null, 30, 1, null],
  ['Exames Laboratoriais', 'TGP (ALT)', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Ureia', 30, null, null, 4, null],
  ['Exames de Imagem', 'Ultrassonografia simples', 120, '2027-03-14', 30, 2, 1],
  ['Exames Laboratoriais', 'Sorológico 4DX', 120, '2027-03-14', 30, 2, null],
  ['Vacinas', 'Vacina da giárdia', 0, null, null, 2, null],
  ['Vacinas', 'Vacina da gripe', 0, null, null, 2, null],
  ['Vacinas', 'Vacina da leptospirose', 0, null, null, 1, null],
  ['Vacinas', 'Vacina da raiva', 0, null, null, 1, null],
  ['Vacinas', 'Vacina polivalente', 0, null, null, 3, null],
  ['Cirurgias', 'Parto assistido', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Castração (fêmea)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Cesariana', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Cesariana com castração', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Cistotomia (cirurgia de bexiga)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Hérnia inguinal', 365, '2027-11-14', null, 1, null],
  ['Cirurgias', 'Hérnia perineal', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Hérnia umbilical', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Nefrectomia (retirada de um rim, com laudo)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia perineal', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia de pele P', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia mamária cadeia bilateral', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia mamária cadeia unilateral', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia mamária individual', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia peniana', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia vulvar retal', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia vulvo-vaginal', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Penectomia (retirada do pênis)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Prostatectomia (retirada da próstata)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Uretrostomia (cirurgia de uretra)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Amputação de membros G', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Luxação de patela', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Osteossíntese com pino', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Osteossíntese com placa e parafuso', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Rompimento de ligamento bilateral', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Rompimento de ligamento unilateral', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Entrópio e ectrópio unilateral (pálpebra)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Enucleação bilateral (retirada dos globos oculares)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Enucleação unilateral (retirada do globo ocular)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Prolapso da terceira pálpebra (sepultamento)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Redução de prolapso do globo ocular', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Otohematoma (cirurgia na orelha)', 365, '2027-11-14', 0, 2, null],
  ['Nível 03', 'Acupuntura', 90, '2027-02-12', 1, 3, null],
  ['Cirurgias', 'Enterectomia (cirurgia no intestino)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Esofagotomia', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Esplenectomia (cirurgia no baço)', 365, '2027-11-14', 0, 1, null],
  ['Nível 03', 'Fisioterapia', 90, '2027-02-12', 1, 5, null],
  ['Cirurgias', 'Gastrostomia', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Laparotomia exploratória (abertura da cavidade abdominal)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Traqueostomia', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Extração de dentes de leite', 180, '2027-05-13', 0, 3, null],
  ['Cirurgias', 'Extração de dentes permanentes', 365, '2027-11-14', 0, 3, null],
  ['Cirurgias', 'Extração molar', 365, '2027-11-14', 0, 3, null],
  ['Cirurgias', 'Limpeza de tártaro', 365, '2027-11-14', null, 1, null],
  ['Cirurgias', 'Neoplasia gengival (câncer de gengiva)', 365, '2027-11-14', 0, 1, null],
  ['Exames Laboratoriais', 'Colesterol', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Cálcio', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Potássio', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Fósforo', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Triglicerídeos', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Amilase', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Hemograma simples', 30, null, null, 5, null],
  ['Nível 02', 'Enfermaria', 120, '2027-03-14', null, 5, null],
  ['Exames Laboratoriais', 'Albumina', 30, null, null, 4, null],
  ['Nível 02', 'Teste de fluoresceína', 60, '2027-01-13', null, 2, null],
  ['Cirurgias', 'Flap da terceira pálpebra', 365, '2027-11-14', 0, 1, null],
  ['Exames Laboratoriais', 'Cultura fúngica', 60, '2027-01-13', 30, 2, null],
  ['Exames Laboratoriais', 'Citologia de ouvido', 120, '2027-03-14', 30, 4, null],
  ['Nível 01', 'Chip', 0, null, null, 1, null],
  ['Cirurgias', 'Extração canino', 365, '2027-11-14', 0, 3, null],
  ['Exames Laboratoriais', 'Sódio', 30, null, null, 4, null],
  ['Exames Laboratoriais', 'Magnésio', 30, null, 0, 5, null],
  ['Nível 01', 'Coleta por cistocentese', 30, null, 30, 3, 3],
  ['Cirurgias', 'Castração (macho)', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia de pele M', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Neoplasia de pele G', 365, '2027-11-14', 0, 1, null],
  ['Cirurgias', 'Entrópio e ectrópio bilateral (pálpebra)', 365, '2027-11-14', 0, 1, 1],
  ['Nível 02', 'Sondagem uretral', 90, '2027-02-12', 0, null, null],
  ['Nível 03', 'Pressão arterial', 60, '2027-01-13', 180, 2, null],
  ['Exames de Imagem', 'Risco cirúrgico', 120, '2027-03-14', 30, 2, 1],
  ['Exames Laboratoriais', 'Parasitológico de fezes (3 amostras)', 30, null, 30, 2, null],
  ['Cirurgias', 'Piometra', 365, '2027-11-14', 0, 1, null],
  ['Teleorientação', 'Teleorientação', 0, null, 0, null, null]
];

// ---------- Carga, fora do servidor publicado ----------
function carregar(dados, autor) {
  _livro = null;
  var hoje = hojeAqui(), t = agora(), total = 0;
  travado(function () {
    if (ler('pet').length) throw new Error('A planilha já tem dados. Nada foi carregado.');
    Object.keys(dados).forEach(function (n) {
      var regs = dados[n].map(function (bruto) {
        var v = validar(n, bruto, hoje);
        if (!v.ok) throw new Error(n + ': ' + JSON.stringify(v.erros));
        var r = v.valor; r.id = bruto.id || Utilities.getUuid(); r.created_at = r.updated_at = t; r.created_by = r.updated_by = autor; r.deleted_at = '';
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
function carregarFicticios() { carregar(dadosFicticios(), AUTOR_FICTICIO); exemploRacao('normal'); }
// Troca só a ração inventada, para ver cada situação na prévia
function exemploRacao(qual) {
  if (!ESQUEMA.food_purchase) return;
  var h = hojeAqui(), t = agora(), p = [], a = [];
  function pac(id, nome, compra, kg, dias, valor, aberto) { p.push({ id: id, name: nome, bought_on: somarDias(h, compra), kg: kg, days: dias, amount: valor, opened_on: aberto === '' ? '' : somarDias(h, aberto), note: '' }); }
  function aj(id, dia, tipo, kg) { a.push({ id: 'ajuste-' + a.length + id, purchase_id: id, on_date: somarDias(h, dia), kind: tipo, kg: kg }); }
  if (qual !== 'vazio') {
    var usado = { normal: 34, acabando: 85, zero: 92, acabou: 88, guardado: 85 }[qual];
    pac('pacote-antigo', 'Ração Fictícia', -usado - 84, 12, 90, 300, -usado - 84); aj('pacote-antigo', -usado, 'ended', 0);
    pac('pacote-em-uso', 'Ração Fictícia', -usado, 12, 90, 312, -usado);
    if (qual === 'acabou') aj('pacote-em-uso', 0, 'ended', 0);
    if (qual === 'guardado') pac('pacote-guardado', 'Ração Fictícia', -1, 12, 84, 320, '');
  }
  travado(function () {
    [['food_purchase', p], ['food_adjustment', a], ['reminder', []]].forEach(function (x) {
      var aba = livro().getSheetByName(x[0]), cab = Object.keys(colunas(x[0]));
      aba.clearContents(); aba.getRange(1, 1, 1, cab.length).setValues([cab]); _lidas[x[0]] = null;
      x[1].forEach(function (r) { r.created_at = r.updated_at = t; r.created_by = r.updated_by = AUTOR_FICTICIO; r.deleted_at = ''; });
      acrescentar(x[0], x[1]); if (x[1].length) acrescentar('audit_log', x[1].map(function (r) { return historico(AUTOR_FICTICIO, x[0], r.id, 'criou', null, r); }));
    });
  });
}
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