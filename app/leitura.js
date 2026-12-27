// Tuca Care, bloco 2B: leitura por IA. A primeira parte são funções puras, cobertas pelos testes.
// Regra central: só vem preenchido o que os dois leitores leram igual. Nada é gravado sem uma pessoa tocar em "Está certo, guardar".
'use strict';

const LEITURAS = {
  vacinas: { nome: 'Vacinas', tabela: 'vaccination', campos: ['product', 'date', 'next', 'lot'] },
  vermifugo: { nome: 'Vermífugo', tabela: 'administration', categoria: 'dewormer', campos: ['product', 'date', 'next', 'kg'] },
  antipulgas: { nome: 'Antipulgas e carrapatos', tabela: 'administration', categoria: 'ectoparasite', campos: ['product', 'date', 'next', 'kg'] },
  etiqueta: { nome: 'Etiqueta de vacina ou remédio', tabela: '', campos: ['product', 'lot', 'expiry'], inteira: true },
  receita: { nome: 'Receita', tabela: '', campos: ['product', 'qty', 'freq', 'dur'], inteira: true }
};
const CAMPOS_LIDOS = { product: 'produto', date: 'data', next: 'proxima', kg: 'peso_kg', lot: 'lote', expiry: 'validade', qty: 'quantidade', freq: 'frequencia', dur: 'duracao' };

// ---------- Limpeza e combinação ----------
// Devolve AAAA-MM-DD, '' se ausente, ou null se veio algo que não é data possível
function dataLida(v) {
  if (v === null || v === undefined || String(v).trim() === '') return '';
  const m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})$/.exec(String(v).trim());
  if (!m) return null;
  const d = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return dataValida(d) ? d : null;
}
function textoLido(v) {
  if (v === null || v === undefined || typeof v === 'object') return '';
  const t = String(v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return /^(null|undefined|n\/?a|ileg[ií]vel|n[aã]o informado|-+|\?+)$/i.test(t) ? '' : t;
}
// texto: resposta crua do leitor. O que não seguir o formato é descartado
function limparLeitura(texto, tipo) {
  let o = texto;
  if (typeof texto === 'string') {
    const a = texto.indexOf('{'), b = texto.lastIndexOf('}');
    try { o = JSON.parse(texto.slice(a, b + 1)); } catch { return { ok: false, linhas: [], impossivel: false }; }
  }
  if (!o || !Array.isArray(o.registros)) return { ok: false, linhas: [], impossivel: false };
  let impossivel = false;
  const linhas = o.registros.slice(0, 30).filter(r => r && typeof r === 'object').map(r => {
    const l = {};
    for (const c of LEITURAS[tipo].campos) {
      const v = r[CAMPOS_LIDOS[c]];
      if (c === 'date' || c === 'next') { const d = dataLida(v); if (d === null) impossivel = true; l[c] = d || ''; }
      else if (c === 'kg') { const t = textoLido(v), n = t && numero(t); l[c] = n > 0 && n < 100 ? String(n) : ''; }
      else l[c] = textoLido(v);
    }
    return l;
  }).filter(l => Object.values(l).some(Boolean));
  if (tipo === 'receita') { // retorno, exames e data vão junto com a lista de remédios
    const p = lerExtras(o); linhas.papel = p.papel; impossivel = impossivel || p.impossivel;
  }
  return { ok: true, linhas, impossivel };
}
function horaLida(v) { const m = /^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)\s*(?:min|hs?)?$/i.exec(textoLido(v)); return m && +m[1] < 24 && +(m[2] || 0) < 60 ? m[1].padStart(2, '0') + ':' + (m[2] || '00') : ''; }
// Leitor costuma devolver um retorno vazio quando não há nada no papel: sem data nem prazo, não existe
function lerExtras(o) {
  let impossivel = false; const dia = v => { const d = dataLida(v); if (d === null) impossivel = true; return d || ''; };
  const agenda = (Array.isArray(o.compromissos) ? o.compromissos : []).slice(0, 10).filter(c => c && typeof c === 'object').map(c => {
    const exame = /exame/i.test(textoLido(c.tipo)), nome = textoLido(c.nome);
    return { tipo: exame ? 'Exame' : 'Consulta', titulo: exame ? nome && 'Exame: ' + nome.replace(/^exames?\s*(?:de|:)?\s+/i, '') : 'Retorno', date: dia(c.data), hora: horaLida(c.hora), prazo: textoLido(c.prazo) };
  }).filter(c => c.date || c.prazo || (c.tipo === 'Exame' && c.titulo));
  return { papel: { data: dia(o.data_receita), agenda }, impossivel };
}
// Mesma regra dos remédios: só vem preenchido o que os dois leram igual. O que só um viu aparece para conferir, nunca some
function combinarExtras(a, b, hoje) {
  const campos = ['titulo', 'date', 'hora', 'prazo'], junta = (c, x, y) => mesmoValor(c, x, y) ? [x, 'igual'] : ['', x || y ? 'confira' : 'ausente'];
  let [data, estado] = junta('date', a.data, b.data); if (data > hoje) { data = ''; estado = 'confira'; }
  const agenda = ['Consulta', 'Exame'].flatMap(tipo => alinhar(a.agenda.filter(x => x.tipo === tipo), b.agenda.filter(x => x.tipo === tipo), campos).map(([x, y]) => {
    const l = { tipo, valor: {}, estado: {} };
    for (const c of campos) [l.valor[c], l.estado[c]] = junta(c, x ? x[c] : '', y ? y[c] : '');
    if (tipo === 'Consulta') { l.valor.titulo = 'Retorno'; l.estado.titulo = 'igual'; }
    // Prazo escrito e data junto: o leitor pode ter feito a conta. A pessoa decide o dia
    const conta = /\d+\s*(?:dia|semana|m[eê]s)/i.test([x?.prazo, y?.prazo].join(' '));
    if (l.valor.date && (conta || (data && l.valor.date <= data))) { l.valor.date = ''; l.estado.date = 'confira'; }
    return l;
  }));
  return { data, estado, agenda };
}
// Quantidade e frequência: só ignora acento, espaço entre número e unidade e "1x ao dia" contra "1x dia". 1/2 nunca vira 12, nem 2,5 vira 25
const chaveUso = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/×/g, 'x').replace(/(\d),(\d)/g, '$1.$2').replace(/\s*\/\s*dia\b/g, ' dia').replace(/\b(ao|por) dia\b/g, 'dia').replace(/(\d)\s+(?=[a-z])/g, '$1').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
const chaveLida = (c, v) => ['qty', 'freq', 'dur'].includes(c) ? chaveUso(v) : c === 'prazo' ? chaveUso(v) : c === 'product' || c === 'titulo' ? normal(v) : c === 'lot' || c === 'expiry' ? String(v).toUpperCase().replace(/\s/g, '') : v;
const mesmoValor = (c, a, b) => !!a && !!b && chaveLida(c, a) === chaveLida(c, b);

// Emparelha as linhas dos dois leitores sem trocar a ordem, mesmo se um deles pulou alguma
function alinhar(a, b, campos) {
  const nota = (x, y) => campos.reduce((s, c) => s + (mesmoValor(c, x[c], y[c]) ? (c === 'date' ? 3 : 2) : x[c] && y[c] ? -0.5 : 0), 0);
  const n = a.length, m = b.length, T = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  // Sem nada em comum, só emparelha quando os dois viram a mesma quantidade de linhas
  const vale = (i, j) => { const s = nota(a[i], b[j]); return s > 0 ? s : n === m && i === j ? 0.1 : -9; };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = Math.max(T[i + 1][j], T[i][j + 1], T[i + 1][j + 1] + vale(i, j));
  const r = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && vale(i, j) > 0 && T[i][j] === T[i + 1][j + 1] + vale(i, j)) r.push([a[i++], b[j++]]);
    else if (j >= m || (i < n && T[i][j] === T[i + 1][j])) r.push([a[i++], null]);
    else r.push([null, b[j++]]);
  }
  return r;
}
// Cada campo sai como 'igual' (preenchido), 'confira' (vazio, houve divergência) ou 'ausente' (nenhum dos dois viu)
function combinarLeituras(a, b, tipo, hoje) {
  const campos = LEITURAS[tipo].campos;
  return alinhar(a, b, campos).map(([x, y]) => {
    const l = { valor: {}, estado: {} };
    for (const c of campos) {
      const va = x ? x[c] : '', vb = y ? y[c] : '', ok = mesmoValor(c, va, vb);
      l.valor[c] = ok ? va : ''; l.estado[c] = ok ? 'igual' : va || vb ? 'confira' : 'ausente';
    }
    const duvida = c => { if (l.valor[c]) { l.valor[c] = ''; l.estado[c] = 'confira'; } };
    if (l.valor.date > hoje) duvida('date'); // o que já aconteceu não tem data futura
    if (l.valor.next && l.valor.date && l.valor.next <= l.valor.date) { duvida('next'); duvida('date'); }
    return l;
  });
}
// A foto é lida em duas partes, com uma faixa repetida no meio. Só une linhas da faixa com mesma data, mesmo produto e nada em conflito
function juntarPartes(p, q) {
  const igual = (x, y) => x.valor.date && x.valor.date === y.valor.date && mesmoValor('product', x.valor.product, y.valor.product) && Object.keys(x.valor).every(c => !x.valor[c] || !y.valor[c] || mesmoValor(c, x.valor[c], y.valor[c]));
  for (let k = Math.min(3, p.length, q.length); k > 0; k--) {
    const fim = p.slice(-k);
    if (!fim.every((x, i) => igual(x, q[i]))) continue;
    const meio = fim.map((x, i) => { const y = q[i], l = { valor: {}, estado: {} }; for (const c in x.valor) { const z = x.valor[c] ? x : y.valor[c] ? y : x.estado[c] === 'confira' ? x : y; l.valor[c] = z.valor[c]; l.estado[c] = z.estado[c]; } return l; });
    return [...p.slice(0, -k), ...meio, ...q.slice(k)];
  }
  return [...p, ...q];
}
// RN07, mais cautelosa que a do cadastro manual: qualquer vacina, ou dose do mesmo tipo, a até 3 dias
function parecidos(tabela, reg, dados) {
  const c = { vaccination: 'applied_on', administration: 'given_on' }[tabela];
  if (!c || !dataValida(reg[c] || '')) return [];
  return ativos(dados[tabela]).filter(r => r.id !== reg.id && (tabela !== 'administration' || r.category === reg.category) && Math.abs(diasEntre(r[c], reg[c])) <= 3);
}

// O que o papel completa num registro que já existe. Só campo vazio; o que está preenchido nunca é trocado
function completar(tabela, atual, lido, dia) {
  const novo = { ...atual }, nomes = [], c = tabela === 'vaccination' ? { repeat_on: 'próxima data', lot: 'lote' } : { product: 'produto', next_due_on: 'reforço' };
  for (const k in c) if (!atual[k] && lido[k]) { novo[k] = lido[k]; nomes.push(c[k]); if (k === 'lot') novo.lot_status = 'read'; }
  return nomes.length && validar(tabela, novo, dia).ok ? { novo, nomes } : { novo: atual, nomes: [] };
}

// ---------- Leitores ----------
async function pedirLeitura(leitor, tipo, imagem, parte) {
  if (window.TUCA_LEITOR) return window.TUCA_LEITOR({ leitor, tipo, imagem, parte });
  const c = new AbortController(), t = setTimeout(() => c.abort(), 60000);
  try { return await (await fetch('ler', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ leitor, tipo, imagem }), signal: c.signal })).json(); }
  catch { return { situacao: 'sem-rede' }; } finally { clearTimeout(t); }
}
class FalhaLeitura extends Error {}
// Data impossível: relê uma vez. Se repetir, o campo fica vazio
async function lerCom(leitor, tipo, imagem, parte) {
  let melhor = null;
  for (let vez = 0; vez < 2; vez++) {
    const r = await pedirLeitura(leitor, tipo, imagem, parte);
    if (r.situacao !== 'ok') { if (melhor) return melhor.linhas; throw new FalhaLeitura(r.situacao); }
    const l = limparLeitura(r.texto, tipo);
    if (l.ok && !l.impossivel) return l.linhas;
    if (l.ok) melhor = l;
  }
  if (melhor) return melhor.linhas;
  throw new FalhaLeitura('formato');
}
// Um leitor só basta para reconhecer o papel: a pessoa vê o resultado e pode trocar. '' quando não reconhece
async function reconhecerPapel(imagem) {
  const r = await pedirLeitura(0, 'papel', imagem, 0); if (r.situacao !== 'ok') throw new FalhaLeitura(r.situacao);
  const m = /"papel"\s*:\s*"([a-z]+)"/.exec(r.texto); return m && Object.hasOwn(PAPEIS, m[1]) ? m[1] : '';
}
// A lista de remédios fica na observação do documento, no formato: texto livre • Remédio: como usar • Remédio: como usar
const semMarca = s => String(s).replace(/•/g, ' ').replace(/\s+/g, ' ').trim();
const notaReceita = (nota, itens) => [String(nota || '').split('•')[0].trim(), ...itens.map(x => '• ' + semMarca(x.nome.replace(/:/g, ' ')) + (x.uso ? ': ' + semMarca(x.uso) : ''))].filter(Boolean).join(' ');
const itensReceita = nota => String(nota || '').split('•').slice(1).map(x => { const i = x.indexOf(':'); return i < 0 ? { nome: x.trim(), uso: '' } : { nome: x.slice(0, i).trim(), uso: x.slice(i + 1).trim() }; }).filter(x => x.nome);
// Sem os dois leitores, nada é preenchido
async function lerPagina(tipo, partes, hoje) {
  const r = await Promise.all(partes.map((p, i) => Promise.all([lerCom(0, tipo, p, i), lerCom(1, tipo, p, i)])));
  const linhas = r.map(([a, b]) => combinarLeituras(a, b, tipo, hoje)).reduce(juntarPartes);
  if (tipo === 'receita') linhas.papel = combinarExtras(r[0][0].papel, r[0][1].papel, hoje);
  return linhas;
}
// O mesmo compromisso, já posto à mão ou por outra foto
const jaNaAgenda = (eventos, x) => ativos(eventos).find(y => y.starts_on === x.starts_on && (normal(y.title) === normal(x.title) || (y.kind === 'Consulta' && x.kind === 'Consulta')));
// Sem dia não vai para a Agenda; fica na observação, antes da lista de remédios
function anotarSemDia(nota, itens, comDia = []) {
  let livre = String(nota || '').split('•')[0].trim();
  for (const nome of comDia) for (let i; (i = livre.indexOf(nome)) >= 0;) { // ganhou dia: a anotação antiga sai
    const m = /^(?: \([^)]*\))?: sem dia marcado\./.exec(livre.slice(i + nome.length)); if (!m) break;
    livre = (livre.slice(0, i).trim() + ' ' + livre.slice(i + nome.length + m[0].length).trim()).trim();
  }
  for (const x of itens) { const s = semMarca(`${x.titulo}${x.prazo ? ' (' + x.prazo + ')' : ''}: sem dia marcado.`); if (!livre.includes(s)) livre = (livre + ' ' + s).trim(); }
  return livre;
}

// ---------- PDF ----------
// A biblioteca (PDF.js, da Mozilla, licença Apache 2.0, na pasta pdf) só é buscada quando alguém abre um PDF. Tudo acontece no aparelho.
let motorPdf = null, pdfVisto = null;
const buscarMotor = () => motorPdf = motorPdf || import('./pdf/pdf.js').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('pdf/pdf.worker.js', document.baseURI).href; return m; }).catch(x => { motorPdf = null; throw x; });
async function lerPdf(blob) { const [m, dados] = await Promise.all([buscarMotor(), blob.arrayBuffer()]); return m.getDocument({ data: new Uint8Array(dados), isEvalSupported: false }).promise; }
async function folhaPdf(doc, n, max = 2600) {
  const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: Math.min(4, max / Math.max(v.width, v.height)) }), c = document.createElement('canvas');
  c.width = Math.round(viewport.width); c.height = Math.round(viewport.height); await p.render({ canvasContext: c.getContext('2d'), viewport }).promise; p.cleanup(); return c;
}
async function textoPdf(doc) { let t = ''; for (let n = 1; n <= Math.min(3, doc.numPages); n++) t += ' ' + (await (await doc.getPage(n)).getTextContent()).items.map(x => x.str || '').join(' '); return t; }
// Contrato tem dados pessoais e nunca vai para a IA. Na dúvida, considera contrato; a pessoa pode dizer que não é
const pareceContrato = texto => /\bcontrato\b|\bcontratante\b|\bcontratad[oa]\b|\bclausulas?\b/.test(normal(texto));
const FALHA_PDF = x => x?.name === 'PasswordException' ? 'Este PDF tem senha. Dá para guardar, mas não consigo mostrar.' : 'Não consegui mostrar este PDF aqui, mas dá para guardar.';
const navPdf = (acao, n, total) => total > 1 ? `<div class="paginas"><button type="button" class="btn" data-a="${acao}" data-n="${n - 1}"${n === 1 ? ' disabled' : ''}>Anterior</button><span role="status"><span class="sr">Página </span>${n} de ${total}</span><button type="button" class="btn" data-a="${acao}" data-n="${n + 1}"${n === total ? ' disabled' : ''}>Próxima</button></div>` : '';
// Mostra o PDF dentro do aplicativo, uma página por vez
async function mostrarPdf(alvo, blob, titulo) {
  pdfVisto?.doc.destroy(); pdfVisto = null;
  try { const doc = await lerPdf(blob); if (!alvo.isConnected) return void doc.destroy(); pdfVisto = { doc, alvo, titulo }; await virarPdf(1); }
  catch (x) { if (alvo.isConnected) alvo.innerHTML = `<p class="mut">${FALHA_PDF(x).replace('Dá para guardar, mas não', 'Não').replace(', mas dá para guardar', '')} Salve o arquivo para abrir em outro programa.</p>`; }
}
async function virarPdf(n) {
  const { doc, alvo, titulo } = pdfVisto, folha = await folhaPdf(doc, n, 2000); if (!alvo.isConnected || pdfVisto?.doc !== doc) return;
  alvo.innerHTML = `<button type="button" class="lupa" data-a="lerzoom" aria-pressed="false" aria-label="Ampliar a página"><img src="${folha.toDataURL('image/jpeg', 0.88)}" alt="Página ${n} de ${doc.numPages}: ${esc(titulo)}"></button>${navPdf('virarpdf', n, doc.numPages)}`;
}
// PDF com várias páginas: cada página acrescenta remédios à lista, sem apagar os das outras
const juntarItens = (antes, novos) => [...antes.filter(x => !novos.some(y => normal(y.nome) === normal(x.nome))), ...novos];

// ---------- O caminho do papel ----------
// Um começo só: a foto. Depois: enquadrar, ler, conferir, pronto. Título e tipo saem da leitura, não de um formulário.
// A foto só é guardada quando a pessoa segue adiante; cancelar no enquadramento não deixa nada para trás.
const PAPEIS = {
  vacinas: { nome: 'Página de vacinas', um: 'uma página de vacinas', kind: 'carteira' }, vermifugo: { nome: 'Página de vermífugo', um: 'uma página de vermífugo', kind: 'carteira' },
  antipulgas: { nome: 'Página de antipulgas', um: 'uma página de antipulgas', kind: 'carteira' }, receita: { nome: 'Receita', um: 'uma receita', kind: 'receita' },
  etiqueta: { nome: 'Etiqueta', um: 'uma etiqueta', kind: 'etiqueta' }, exame: { nome: 'Exame', um: 'um exame', kind: 'exame', soGuarda: true },
  carteirinha: { nome: 'Carteirinha do plano', um: 'a carteirinha do plano', kind: 'plano', soGuarda: true },
  pedigree: { nome: 'Pedigree', um: 'um pedigree', kind: 'pedigree', soGuarda: true }, contrato: { nome: 'Contrato', um: 'um contrato', kind: 'contrato', soGuarda: true },
  registro: { nome: 'Registro ou certificado', um: 'um registro ou certificado', kind: 'registro', soGuarda: true },
  nota: { nome: 'Nota ou recibo', um: 'uma nota ou um recibo', kind: 'nota', soGuarda: true }, outro: { nome: 'Outro papel', um: 'outro papel', kind: 'outro', soGuarda: true }
};
const CAMPOS_TELA = {
  vacinas: [['product', 'Vacina', 'texto'], ['date', 'Data da aplicação', 'date'], ['next', 'Repetir em', 'date'], ['lot', 'Lote', 'texto']],
  receita: [['product', 'Remédio', 'texto'], ['qty', 'Quantidade', 'texto'], ['freq', 'Quando dar', 'texto'], ['dur', 'Por quanto tempo', 'texto']]
};
CAMPOS_TELA.vermifugo = CAMPOS_TELA.antipulgas = [['product', 'Produto', 'texto'], ['date', 'Data da dose', 'date'], ['next', 'Reforço indicado', 'date'], ['kg', 'Peso, em kg', 'numero']];
const SEM_NOME = 'Foto de papel', SEM_NOME_PDF = 'Documento em PDF';
const MOTIVO_LEITURA = {
  cota: 'O limite de leituras de hoje acabou. Tente amanhã ou preencha manualmente.', ocupado: 'A leitura está ocupada agora. Tente de novo em alguns minutos.',
  desligada: 'A leitura não está disponível agora.', 'sem-rede': 'Sem conexão. Tente de novo com internet.', vazia: 'Não encontrei nada escrito. Enquadre mais de perto ou tire outra foto.'
};
let leitura = null; // { itens: [{ arq, docId, envio, pdf, pag, contrato }], i, tipo, mao, foto, corte, vista, ehPdf }
const oArquivo = () => leitura?.ehPdf ? 'o PDF' : 'a foto', arquivoGuardado = () => leitura?.ehPdf ? 'PDF guardado' : 'Foto guardada';
const soltarPdfs = () => leitura?.itens.forEach(x => { x.pdf?.destroy(); x.pdf = null; });
const itemAtual = () => leitura.itens[leitura.i];
const passoLeitura = () => leitura.itens.length > 1 ? `<p class="mut">Foto ${leitura.i + 1} de ${leitura.itens.length}</p>` : '';
const MANUAL = '<button type="button" class="btn full" data-a="lermao">Preencher manualmente</button>';
const SO_GUARDAR = () => `<button type="button" class="btn full quiet" data-a="${leitura?.ehPdf ? 'lerguardarpdf' : 'lersoguardar'}">Só guardar ${oArquivo()}</button>`;

function comecarPapel(arquivos) {
  const l = [...arquivos]; if (!l.length) return;
  const ruim = l.find(a => !ACEITOS.test(tipoDoArquivo(a))), grande = l.find(a => a.size > 10 * 1024 * 1024);
  if (ruim || grande) return void abrir(`<h2 id="jt">Não dá para usar este arquivo</h2><p>${esc((ruim || grande).name)} ${ruim ? 'não é foto nem PDF' : 'passa de 10 MB'}.</p><button class="btn pri full" data-a="papel">Escolher outro</button><button class="btn full quiet" data-a="fechar">Cancelar</button>`);
  soltarPdfs(); leitura = { itens: l.map(arq => ({ arq })), i: 0 }; abrirPagina();
}
function comecarDoDocumento(id, mao) { soltarPdfs(); leitura = { itens: [{ docId: id }], i: 0, mao }; abrirPagina(); }
async function abrirPagina() {
  const minha = leitura, item = itemAtual(); Object.assign(leitura, { tipo: '', foto: null, vista: '', ehPdf: false });
  abrir('<h2 id="jt">Abrindo o papel</h2><p role="status">Um instante...</p><button class="btn full quiet" data-a="fechar">Cancelar</button>');
  const espera = $('#j h2'); let falta = '', url = '';
  try {
    const a = item.arq ? { mime: tipoDoArquivo(item.arq), blob: item.arq, url: url = URL.createObjectURL(item.arq) } : await arquivoDoDoc(item.docId);
    if (a.mime === 'application/pdf') {
      leitura.ehPdf = true;
      try {
        item.pdf = item.pdf || await lerPdf(a.blob); item.pag = item.pag || 1;
        if (item.contrato === undefined) item.contrato = tabelas().document.find(x => x.id === item.docId)?.kind === 'contrato' || pareceContrato(await textoPdf(item.pdf));
        leitura.foto = await folhaPdf(item.pdf, item.pag); leitura.corte = { x: 0.02, y: 0.02, w: 0.96, h: 0.96 };
      } catch (x) { console.warn('PDF:', x?.name || x); leitura.foto = null; falta = FALHA_PDF(x); }
    } else {
      const img = new Image(); img.src = a.url; await img.decode();
      const k = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      leitura.foto = c; leitura.corte = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
    }
  } catch { falta = 'Não consegui mostrar esta foto aqui, mas dá para guardar.'; } finally { if (url) URL.revokeObjectURL(url); }
  if (!espera.isConnected || !$('#j').open || leitura !== minha) return;
  if (item.contrato && E.leitor && !leitura.mao) return telaContrato();
  if (leitura.foto && E.leitor && !leitura.mao) return desenharRecorte();
  if (leitura.foto) leitura.vista = pedaco(leitura.foto, { x: 0, y: 0, w: 1, h: 1 }, 0, 1); else leitura.mao = true;
  telaTipo(falta);
}
function telaContrato() {
  abrir(`<h2 id="jt">Parece um contrato</h2>${passoLeitura()}<p>Contratos têm dados pessoais. Só guardo o arquivo, sem passar pela IA.</p><button class="btn pri full" data-a="lerguardarcomo" data-t="contrato">Guardar como contrato</button><button class="btn full" data-a="lernaocontrato">Não é contrato</button><button class="btn full quiet" data-a="fechar">Cancelar</button>`);
}
// Guardar o PDF sem ler: um toque diz o que é, para achar depois
function telaGuardarPdf() {
  const antes = ['contrato', 'pedigree', 'registro', 'exame', 'receita', 'nota', 'carteirinha'], l = [...antes, ...Object.keys(PAPEIS).filter(k => !antes.includes(k) && k !== 'outro'), 'outro'];
  abrir(`<h2 id="jt">O que é este PDF?</h2><p>Só guardo o arquivo. Ele não passa pela IA.</p>${l.map(k => `<button class="btn full" data-a="lerguardarcomo" data-t="${k}">${PAPEIS[k].nome}</button>`).join('')}<button class="btn full quiet" data-a="fechar">Cancelar</button>`);
}
async function trocarPagina(n) {
  const minha = leitura, item = itemAtual(); $$('#j .paginas button').forEach(b => b.disabled = true);
  try { const c = await folhaPdf(item.pdf, n); if (leitura !== minha || !$('#j').open) return; item.pag = n; leitura.foto = c; desenharRecorte(); } catch { avisar('Não consegui abrir esta página.'); desenharRecorte(); }
}
function telaTipo(texto = '') {
  const bot = ([k, p]) => `<button class="btn full" data-a="lertipo" data-t="${k}">${p.nome}</button>`, l = Object.entries(PAPEIS), cabe = t => `<h2 id="jt">${t}</h2>${passoLeitura()}${texto ? `<p>${texto}</p>` : ''}`;
  // Sem leitura, tudo é preenchido à mão. Com leitura, cada grupo diz o que vai acontecer
  abrir((leitura.mao || !E.leitor ? cabe('O que você quer preencher?') + l.map(bot).join('')
    : `${cabe('Que papel é este?')}${MANUAL.replace('btn full', 'btn pri full')}<h3>Ler o papel</h3>${l.filter(x => !x[1].soGuarda).map(bot).join('')}<h3>Só guardar a foto</h3>${l.filter(x => x[1].soGuarda).map(bot).join('')}`) + '<button type="button" class="btn full quiet" data-a="fechar">Cancelar</button>');
}
function escolherTipo(t) {
  leitura.tipo = t;
  if (PAPEIS[t].soGuarda && !leitura.mao && E.leitor) return soGuardar(t);
  leitura.mao || !E.leitor || !leitura.foto ? escreverPapel() : enviarLeitura();
}

// Guarda o arquivo uma vez só, mesmo que a leitura seja refeita
function guardarArquivo(item) {
  if (item.docId) return Promise.resolve(item.docId);
  return item.envio = item.envio || (async () => {
    try {
      const r = await api('enviar_foto', { nome: item.arq.name, mime: tipoDoArquivo(item.arq), titulo: tipoDoArquivo(item.arq) === 'application/pdf' ? SEM_NOME_PDF : SEM_NOME, tipo: '', data: '', nota: '', dados: await emBase64(item.arq) });
      if (r.situacao !== 'gravada') throw new Error(r.erros?.foto || 'Não consegui guardar a foto.');
      aplicar('document', r.reg); desenhar(); return item.docId = r.reg.id;
    } catch (x) { item.envio = null; throw x instanceof SemRede ? new Error('Sem conexão. A foto ainda não foi guardada; tente de novo com internet.') : x; }
  })();
}
// Nome e tipo só entram onde ninguém escreveu nada ainda. Nome padrão conta como não escrito, para dar para trocar o tipo
const nomePadrao = s => !s || s === SEM_NOME || s === SEM_NOME_PDF || s === 'Documento' || Object.values(PAPEIS).some(p => p.nome === s);
async function marcarDocumento(id, tipo, titulo, nota, data) {
  const d = tabelas().document.find(x => x.id === id); if (!d) return { situacao: 'inexistente' };
  const novo = { ...d, title: nomePadrao(d.title) ? titulo.slice(0, 120) : d.title, kind: !d.kind || d.kind === 'outro' || (d.title !== 'Documento' && nomePadrao(d.title)) ? PAPEIS[tipo].kind : d.kind, note: nota === undefined ? d.note : nota, doc_date: data || d.doc_date };
  if (novo.title === d.title && novo.kind === d.kind && novo.note === d.note && novo.doc_date === d.doc_date) return { situacao: 'gravada' };
  return salvar('document', novo, { novo: false, versao: d.updated_at });
}
// sozinho: a IA classificou e não há o que atualizar. Guarda sem perguntar e deixa a troca à mão
async function soGuardar(tipo, sozinho) {
  const minha = leitura; abrir(`<h2 id="jt">Guardando ${oArquivo()}</h2><p role="status">Leva alguns segundos.</p>`); const espera = $('#j h2');
  try {
    const id = await guardarArquivo(itemAtual()); if (tipo) await marcarDocumento(id, tipo, PAPEIS[tipo].nome);
    desenhar(); if (!espera.isConnected || leitura !== minha) return;
    const feito = [tipo === 'carteirinha' ? 'Carteirinha guardada. Abra pela tela Plano.' : `${tipo && tipo !== 'outro' && leitura.ehPdf ? PAPEIS[tipo].nome + ': guardado' : arquivoGuardado()} em Saúde, Documentos.`];
    if (!sozinho) return telaPronto(feito);
    const nao = tipo === 'outro'; if (nao) leitura.tipo = '';
    telaPronto(feito, nao ? 'Não reconheci este papel. Nada mais foi atualizado.' : `Reconheci como <strong>${PAPEIS[tipo].um}</strong>. Só guardei ${oArquivo()}.`,
      `${nao ? MANUAL : `<button class="btn full" data-a="lermanual" data-t="${tipo}">Preencher manualmente</button>`}<button class="btn full" data-a="lertrocar">${nao ? 'Dizer o que é' : 'Não é isso'}</button>`);
  } catch (x) { if (espera.isConnected) abrir(`<h2 id="jt">Não consegui guardar</h2><p>${esc(x.message)}</p><button class="btn pri full" data-a="${tipo ? 'lerguardarcomo' : 'lersoguardar'}" data-t="${tipo || ''}">Tentar de novo</button><button class="btn full quiet" data-a="fechar">Cancelar</button>`); }
}
function telaPronto(feito, nota = '', extra = '') {
  const mais = leitura.i + 1 < leitura.itens.length, it = itemAtual();
  if (it.pag < it.pdf?.numPages && !leitura.semLer) extra = `<button class="btn full" data-a="leroutrapag">Ler a página ${it.pag + 1} de ${it.pdf.numPages}</button>${extra}`;
  abrir(`<h2 id="jt">Pronto</h2><ul class="avisos">${feito.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${nota ? `<p class="note" style="margin-top:12px">${nota}</p>` : ''}${mais ? '<button class="btn pri full" data-a="lerproxima">Ir para a próxima foto</button>' : '<button class="btn pri full" data-a="fechar">Concluir</button>'}${extra}${mais ? '' : '<button class="btn full quiet" data-a="papel">Adicionar outro papel</button>'}`);
}

// ---------- Enquadrar ----------
function desenharRecorte() {
  const cantos = [['nw', 'superior esquerdo'], ['ne', 'superior direito'], ['sw', 'inferior esquerdo'], ['se', 'inferior direito']];
  const d = abrir(`<h2 id="jt">Enquadre o que está escrito</h2>${passoLeitura()}<p>Arraste os cantos. Deixe fora nomes e endereço. Contrato? Use Só guardar.</p>${navPdf('lerpagina', itemAtual().pag, itemAtual().pdf?.numPages || 0)}
<div class="recorte"><div class="quadro">${cantos.map(([c, n]) => `<button type="button" class="canto ${c}" data-c="${c}" aria-label="Canto ${n}. Use as setas para mover"></button>`).join('')}</div></div>
<button type="button" class="btn pri full" data-a="lerenviar">${itemAtual().pdf?.numPages > 1 ? 'Ler esta página' : 'Ler o papel'}</button>${MANUAL}${SO_GUARDAR()}<details class="opcoes"><summary></summary><button type="button" class="btn full" data-a="lergirar">Girar a ${leitura.ehPdf ? 'página' : 'foto'}</button></details><button type="button" class="btn full quiet" data-a="fechar">Cancelar</button>`, true);
  const caixa = $('.recorte', d), q = $('.quadro', d), r = leitura.corte, MIN = 0.08; caixa.prepend(leitura.foto);
  const pinta = () => { q.style.left = r.x * 100 + '%'; q.style.top = r.y * 100 + '%'; q.style.width = r.w * 100 + '%'; q.style.height = r.h * 100 + '%'; };
  const mexe = (c, dx, dy) => {
    const lim = (v, a, b) => Math.min(b, Math.max(a, v)); let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
    if (!c) { dx = lim(dx, -x1, 1 - x2); dy = lim(dy, -y1, 1 - y2); x1 += dx; x2 += dx; y1 += dy; y2 += dy; }
    else { if (c[1] === 'w') x1 = lim(x1 + dx, 0, x2 - MIN); else x2 = lim(x2 + dx, x1 + MIN, 1); if (c[0] === 'n') y1 = lim(y1 + dy, 0, y2 - MIN); else y2 = lim(y2 + dy, y1 + MIN, 1); }
    r.x = x1; r.y = y1; r.w = x2 - x1; r.h = y2 - y1; pinta();
  };
  let px, py, qual = null;
  q.onpointerdown = e => { qual = e.target.dataset.c || ''; px = e.clientX; py = e.clientY; q.setPointerCapture(e.pointerId); e.preventDefault(); };
  q.onpointermove = e => { if (qual === null) return; const b = caixa.getBoundingClientRect(); mexe(qual, (e.clientX - px) / b.width, (e.clientY - py) / b.height); px = e.clientX; py = e.clientY; };
  q.onpointerup = q.onpointercancel = () => { qual = null; };
  q.onkeydown = e => { const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!s || !e.target.dataset.c) return; e.preventDefault(); mexe(e.target.dataset.c, s[0] * 0.02, s[1] * 0.02); };
  pinta();
}
function girarFoto() {
  const a = leitura.foto, c = document.createElement('canvas'), r = leitura.corte; c.width = a.height; c.height = a.width;
  const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(a, 0, 0);
  leitura.foto = c; leitura.corte = { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w };
  desenharRecorte(); $('#j .opcoes').open = true; $('#j [data-a=lergirar]').focus();
}
// Corta o pedaço [y1, y2] do recorte e amplia: letra pequena é a maior causa de erro
function pedaco(foto, r, y1, y2, max = 1600) {
  const w = r.w * foto.width, h = r.h * foto.height * (y2 - y1), k = Math.min(3, max / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(foto, r.x * foto.width, (r.y + r.h * y1) * foto.height, w, h, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

// ---------- Ler ----------
async function enviarLeitura() {
  const minha = leitura, { foto, corte } = leitura; leitura.mao = false;
  leitura.vista = pedaco(foto, corte, 0, 1);
  guardarArquivo(itemAtual()).catch(() => {}); // vai adiantando; se falhar, tenta de novo ao gravar
  abrir('<h2 id="jt">Lendo o papel</h2><p role="status">Reconhecendo o que é...</p><p class="mut">Costuma levar menos de um minuto.</p><button class="btn full quiet" data-a="lerparar">Parar</button>');
  const espera = $('#j h2'), valendo = () => espera.isConnected && $('#j').open && leitura === minha;
  try {
    if (!leitura.tipo) {
      const t = await reconhecerPapel(pedaco(foto, corte, 0, 1, 1000).split(',')[1]); if (!valendo()) return;
      leitura.tipo = t || 'outro';
      if (PAPEIS[leitura.tipo].soGuarda) return void await soGuardar(leitura.tipo, true);
    }
    const tipo = leitura.tipo; $('#j [role=status]').textContent = `Lendo ${PAPEIS[tipo].um}...`;
    // Receita e etiqueta vão inteiras: sem data, não dá para saber se uma linha repetida é a mesma
    const partes = (LEITURAS[tipo].inteira ? [[0, 1]] : [[0, 0.56], [0.44, 1]]).map(([a, b]) => pedaco(foto, corte, a, b).split(',')[1]);
    const linhas = await lerPagina(tipo, partes, hoje());
    if (!valendo()) return;
    if (!linhas.length && !linhas.papel?.agenda.length) throw new FalhaLeitura('vazia');
    tipo === 'etiqueta' ? conferirEtiqueta(linhas[0]) : conferirPagina(linhas);
  } catch (x) {
    if (!(x instanceof FalhaLeitura)) console.error(x);
    if (!valendo()) return;
    abrir(`<h2 id="jt">Não deu para ler</h2><p>${MOTIVO_LEITURA[x.message] || 'A leitura falhou.'}</p>${['cota', 'desligada', 'demo'].includes(x.message) ? '' : '<button class="btn pri full" data-a="lervoltar">Enquadrar de novo</button>'}${MANUAL}${SO_GUARDAR()}`);
  }
}
const linhaVazia = () => ({ valor: {}, estado: {} });
function escreverPapel() {
  leitura.mao = true; if (leitura.foto && !leitura.vista) leitura.vista = pedaco(leitura.foto, leitura.corte, 0, 1);
  if (!leitura.tipo) return telaTipo();
  if (PAPEIS[leitura.tipo].soGuarda) return anotarPapel();
  leitura.tipo === 'etiqueta' ? conferirEtiqueta(linhaVazia()) : conferirPagina([linhaVazia()]);
}

// Papel sem campos próprios: nome, data e o que está escrito, em texto livre
function anotarPapel() {
  const tipo = leitura.tipo, item = itemAtual(), ja = tabelas().document.find(x => x.id === item.docId) || {}, L = linhaVazia();
  L.valor = { title: nomePadrao(ja.title) ? PAPEIS[tipo].nome : ja.title, doc_date: ja.doc_date || '', note: ja.note || '' };
  const d = abrir(`<form novalidate>${cabecalho()}<div class="conferir">${fotoConferir()}<div>${campoLido('title', 'Nome', 'texto', L, 'title')}${campo(['doc_date', 'Data escrita no papel', 'date', 'Se houver.'], L.valor.doc_date)}${campo(['note', 'O que está escrito', 'longo', EXEMPLO_NOTA[tipo] || 'Escreva só o que quiser encontrar depois.'], L.valor.note)}</div></div><button class="btn pri full">Guardar</button>${SO_GUARDAR()}</form>`, true), form = $('form', d), bot = $('.btn.pri', form);
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const v = n => form.elements[n].value.trim(), erros = {};
    if (!v('title')) erros.title = 'Dê um nome.';
    if (v('doc_date') > hoje()) erros.doc_date = 'Esta data ainda não chegou.';
    if (v('note').length > 1000) erros.note = 'Passou de 1.000 letras. Encurte um pouco.';
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    bot.disabled = true; bot.textContent = 'Guardando...';
    try {
      const id = await guardarArquivo(item), doc = tabelas().document.find(x => x.id === id), r = await salvar('document', { ...doc, title: v('title'), kind: PAPEIS[tipo].kind, doc_date: v('doc_date'), note: v('note') }, { novo: false, versao: doc.updated_at });
      if (r.situacao !== 'gravada') { if (r.situacao === 'mudou') atualizar(); return avisar(MOTIVO[r.situacao] || 'Não consegui guardar. Tente de novo.'); }
      desenhar(); telaPronto([v('title') + (tipo === 'carteirinha' ? ': guardada. Abra pela tela Plano.' : ': em Saúde, Documentos.')]);
    } catch (x) { avisar(x.message); } finally { bot.disabled = false; bot.textContent = 'Guardar'; }
  };
}
const EXEMPLO_NOTA = { pedigree: 'Exemplo: número do pedigree e nome dos pais.', contrato: 'Exemplo: com quem é e até quando vale.', registro: 'Exemplo: número do registro ou do microchip.', carteirinha: 'Exemplo: plano, data de adesão, código do pet.', exame: 'Exemplo: nome do exame, clínica e resultado, como está escrito.', nota: 'Exemplo: loja, o que foi comprado e valor.' };

// ---------- Conferir ----------
const AJUDA_LIDO = { confira: 'Não tive certeza. Veja na foto.', ausente: '', igual: '' };
const campoLido = (n, rotulo, tipo, l, c) => campo([n, rotulo + (l.estado[c] === 'confira' ? ' ' + tag('Confira', 'warn') : ''), tipo, AJUDA_LIDO[l.estado[c]]], l.valor[c]);
const fotoConferir = () => leitura.vista ? `<div class="vista"><button type="button" class="lupa" data-a="lerzoom" aria-pressed="false" aria-label="Ampliar a foto"><img src="${leitura.vista}" alt="Foto do papel"></button></div>` : '';
const cabecalho = () => `<h2 id="jt">${leitura.mao ? 'Escreva o que está no papel' : leitura.ehPdf ? 'Confira com o papel' : 'Confira com a foto'}</h2>${passoLeitura()}<p>${leitura.mao ? '' : 'Li como '}<strong>${leitura.mao ? PAPEIS[leitura.tipo].nome : PAPEIS[leitura.tipo].um}</strong>. <button type="button" class="btn quiet trocar" data-a="lertrocar">Não é isso</button></p>`;
const resumoLinha = (tipo, v) => tipo === 'receita' ? [v.qty, v.freq, v.dur].filter(Boolean).join(', ') : [v.date && br(v.date), v.next && 'repetir em ' + br(v.next), v.lot && 'lote ' + v.lot, v.kg && String(v.kg).replace('.', ',') + ' kg'].filter(Boolean).join(', ');
function cartao(i, l, tipo) {
  const duvidas = Object.values(l.estado).filter(x => x === 'confira').length, falta = !l.valor.product || (tipo !== 'receita' && !l.valor.date);
  return `<fieldset class="lido" data-i="${i}"><legend class="sr">Item ${i + 1}</legend><p class="res"><strong></strong><span></span></p>${duvidas ? tag(plural(duvidas, 'campo para conferir', 'campos para conferir'), 'warn') : ''}<details class="corrigir"${duvidas || falta ? ' open' : ''}><summary></summary>${CAMPOS_TELA[tipo].map(([c, r, t]) => campoLido(`l${i}-${c}`, r, t, l, c)).join('')}</details><label class="escolha"><input type="checkbox" name="l${i}-ok"${duvidas || falta ? '' : ' checked'}><span><strong>Guardar este</strong></span></label></fieldset>`;
}
function cartaoAgenda(i, l) {
  const duvidas = Object.values(l.estado).filter(x => x === 'confira').length, abre = duvidas || !l.valor.date || !l.valor.titulo, passou = l.valor.date && l.valor.date < hoje();
  return `<fieldset class="lido" data-g="${i}"><legend class="sr">Compromisso ${i + 1}</legend><p class="res"><strong></strong><span></span></p>${l.valor.prazo ? `<p class="mut">No papel: ${esc(l.valor.prazo)}</p>` : ''}${duvidas ? tag(plural(duvidas, 'campo para conferir', 'campos para conferir'), 'warn') : ''}<details class="corrigir"${abre ? ' open' : ''}><summary></summary>${campoLido(`a${i}-titulo`, 'O que é', 'texto', l, 'titulo')}${campoLido(`a${i}-date`, 'Dia', 'date', l, 'date')}${campoLido(`a${i}-hora`, 'Hora, se houver', 'time', l, 'hora')}</details><label class="escolha"><input type="checkbox" name="a${i}-ok"${duvidas || passou || !l.valor.titulo ? '' : ' checked'}><span><strong>Guardar este</strong></span></label></fieldset>`;
}
const limparErros = form => { $$('.help.err', form).forEach(p => { p.textContent = p.dataset.ajuda; p.classList.remove('err'); }); $$('[aria-invalid]', form).forEach(i => i.removeAttribute('aria-invalid')); };
function marcarFeita(form, i) { const f = $(`.lido[data-i="${i}"]`, form); f.disabled = true; $('.escolha strong', f).textContent = 'Gravado'; }

function conferirPagina(linhas) {
  const tipo = leitura.tipo, L = LEITURAS[tipo], vac = tipo === 'vacinas', receita = tipo === 'receita', item = itemAtual(), papel = linhas.papel || { data: '', estado: 'ausente', agenda: [] }, ag = papel.agenda, idsAg = ag.map(novoId), feitoAg = [];
  const dataDoc = tabelas().document.find(x => x.id === item.docId)?.doc_date || '', pedeData = receita && (leitura.mao || papel.estado !== 'ausente');
  const d = abrir(`<form novalidate>${cabecalho()}<div class="conferir">${fotoConferir()}<div>${pedeData ? campoLido('docdata', 'Data da receita', 'date', { valor: { d: papel.data || dataDoc }, estado: { d: papel.estado } }, 'd') : ''}<div class="lidos"><div id="itens">${linhas.map((l, i) => cartao(i, l, tipo)).join('')}</div><div id="itensag">${ag.map((l, i) => cartaoAgenda(i, l)).join('')}</div></div><button type="button" class="btn full" id="maislinha">${receita ? 'Falta um remédio' : 'Falta uma linha'}</button>${receita ? '<button type="button" class="btn full" id="maisagenda">Falta um retorno ou exame</button>' : ''}</div></div><button class="btn pri full">Guardar</button>${SO_GUARDAR()}</form>`, true), form = $('form', d), bot = $('.btn.pri', form);
  const ids = linhas.map(() => ({ reg: novoId(), peso: novoId(), feito: false })), conta = { feito: [], ids: [] };
  const v = (i, c) => form.elements[`l${i}-${c}`]?.value.trim() || '', vazia = i => CAMPOS_TELA[tipo].every(([c]) => !v(i, c)), ok = i => form.elements[`l${i}-ok`].checked;
  const va = (i, c) => form.elements[`a${i}-${c}`].value.trim(), okAg = i => form.elements[`a${i}-ok`].checked, vaziaAg = i => !va(i, 'titulo') && !va(i, 'date');
  const pintar = () => {
    linhas.forEach((_, i) => { const p = $(`.lido[data-i="${i}"] .res`, form), x = {}; CAMPOS_TELA[tipo].forEach(([c]) => x[c] = v(i, c)); p.firstChild.textContent = x.product || (receita ? 'Remédio sem nome' : 'Sem nome'); p.lastChild.textContent = resumoLinha(tipo, x) || 'Nada mais foi encontrado neste item'; });
    // Um item só: o botão já é a confirmação. Vários: os que têm dúvida entram desmarcados
    ag.forEach((_, i) => { const p = $(`.lido[data-g="${i}"] .res`, form), dia = va(i, 'date'); p.firstChild.textContent = va(i, 'titulo') || 'Sem nome'; p.lastChild.textContent = !dia ? 'Sem dia: fica anotado na receita, fora da Agenda' : dia < hoje() ? `${br(dia)}: este dia já passou` : `Vai para a Agenda: ${br(dia)}${va(i, 'hora') ? ' às ' + va(i, 'hora') : ''}`; });
    const total = linhas.length + ag.length, um = total === 1; $('.lidos', form).classList.toggle('um', um); if (um) form.elements[linhas.length ? 'l0-ok' : 'a0-ok'].checked = true;
    const n = linhas.filter((_, i) => ok(i)).length + ag.filter((_, i) => okAg(i)).length; bot.textContent = leitura.mao ? 'Guardar' : um ? 'Está certo, guardar' : `Está certo, guardar ${n} de ${total}`;
  };
  // Quem corrigiu um item já olhou para ele
  form.addEventListener('input', e => { if (e.target.type !== 'checkbox') { const m = /^([la]\d+)-/.exec(e.target.name); if (m) form.elements[m[1] + '-ok'].checked = true; } pintar(); });
  $('#maislinha', form).onclick = () => { const i = linhas.push(linhaVazia()) - 1; ids.push({ reg: novoId(), peso: novoId(), feito: false }); $('#itens', form).insertAdjacentHTML('beforeend', cartao(i, linhas[i], tipo)); pintar(); form.elements[`l${i}-product`].focus(); };
  if (receita) $('#maisagenda', form).onclick = () => { const i = ag.push(linhaVazia()) - 1; idsAg.push(novoId()); $('#itensag', form).insertAdjacentHTML('beforeend', cartaoAgenda(i, ag[i])); pintar(); form.elements[`a${i}-titulo`].focus(); };
  pintar();
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const marcAg = ag.map((_, i) => i).filter(i => okAg(i) && !vaziaAg(i)), marcadas = linhas.map((_, i) => i).filter(i => !ids[i].feito && ok(i) && !(marcAg.length && vazia(i)));
    if (!marcadas.length && !marcAg.length) return avisar('Marque pelo menos um item para guardar.');
    const regs = {}, erros = {}, dataReceita = pedeData ? form.elements.docdata.value : '';
    if (dataReceita > hoje()) erros.docdata = 'Esta data ainda não chegou.';
    for (const i of marcAg) {
      if (!va(i, 'titulo')) erros[`a${i}-titulo`] = 'Escreva o que é. Exemplo: Retorno.';
      if (va(i, 'date') && va(i, 'date') < hoje() && !feitoAg[i]) erros[`a${i}-date`] = 'Este dia já passou. Corrija ou apague.';
    }
    for (const i of marcadas) {
      if (receita) { if (!v(i, 'product')) erros[`l${i}-product`] = 'Escreva o nome do remédio.'; continue; }
      const base = { origin: 'documented', document_id: '' }, m = vac ? { vaccine: 'product', applied_on: 'date', repeat_on: 'next', lot: 'lot' } : { product: 'product', given_on: 'date', next_due_on: 'next' };
      const reg = { ...base, id: ids[i].reg, ...(vac ? { lot_status: v(i, 'lot') ? 'read' : '' } : { category: L.categoria, given_by: '', given_time: '' }) };
      for (const k in m) reg[k] = v(i, m[k]);
      const x = validar(L.tabela, reg, hoje()); for (const k in x.erros) if (m[k]) erros[`l${i}-${m[k]}`] = x.erros[k];
      regs[i] = { reg };
      if (!vac && v(i, 'kg')) { const p = { ...base, id: ids[i].peso, kg: v(i, 'kg'), measured_on: v(i, 'date') }, y = validar('weight', p, hoje()); if (y.erros.kg) erros[`l${i}-kg`] = y.erros.kg; regs[i].peso = { ...p, kg: y.valor.kg }; }
    }
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    limparErros(form);
    const fora = linhas.filter((_, i) => !ids[i].feito && !marcadas.includes(i) && !vazia(i)).length + ag.filter((_, i) => !okAg(i) && !vaziaAg(i)).length;
    if (fora && await perguntar(`<h2 id="pt">${plural(fora, 'item não foi marcado', 'itens não foram marcados')}</h2><p>${fora === 1 ? 'Ele não será guardado' : 'Eles não serão guardados'}. O papel continua guardado.</p>`, [['sim', 'Guardar só os marcados', 'pri'], ['', 'Voltar e conferir', '']]) !== 'sim') return;
    bot.disabled = true; bot.textContent = 'Guardando...'; let parou = '', docId = '';
    try {
      docId = await guardarArquivo(item);
      if (receita) {
        const itens = marcadas.map(i => ({ nome: v(i, 'product'), uso: resumoLinha(tipo, { qty: v(i, 'qty'), freq: v(i, 'freq'), dur: v(i, 'dur') }) })), doc = tabelas().document.find(x => x.id === docId), semDia = marcAg.filter(i => !va(i, 'date')).map(i => ({ titulo: va(i, 'titulo'), prazo: ag[i].valor.prazo }));
        const nota = notaReceita(anotarSemDia(doc?.note, semDia, marcAg.filter(i => va(i, 'date')).map(i => semMarca(va(i, 'titulo')))), itens.length ? item.pdf?.numPages > 1 ? juntarItens(itensReceita(doc?.note), itens) : itens : itensReceita(doc?.note)); // só retorno: a lista que já existia fica
        if (nota.length > 1000) return avisar('A lista ficou longa demais. Encurte os textos ou guarde em duas partes.');
        const r = await marcarDocumento(docId, tipo, itens.length ? 'Receita: ' + itens.map(x => x.nome).join(', ') : 'Receita', nota, dataReceita);
        if (r.situacao !== 'gravada') parou = MOTIVO[r.situacao] || 'Não consegui guardar. Tente de novo.';
        // A Agenda vem antes das perguntas de remédio: sair no meio delas não perde o retorno
        for (const i of marcAg) { if (parou) break; if (!va(i, 'date') || feitoAg[i]) continue; const titulo = va(i, 'titulo'); parou = await gravarCompromisso({ id: idsAg[i], title: titulo, kind: ag[i].tipo || (/retorno|consulta/i.test(titulo) ? 'Consulta' : 'Exame'), starts_on: va(i, 'date'), time: va(i, 'hora'), done_on: '', note: ag[i].valor.prazo ? 'No papel: ' + ag[i].valor.prazo : '' }, docId, x => { feitoAg[i] = x; }); }
        if (!parou) { desenhar(); const base = ['Receita guardada em Saúde, Documentos.', ...feitoAg.filter(Boolean), ...semDia.map(x => `Fora da Agenda, falta o dia: ${x.titulo}${x.prazo ? ', ' + x.prazo : ''}`)]; return await lembretesDe(itens, docId, feito => telaPronto([...base, ...feito], itens.length || feitoAg.some(Boolean) ? notaAvisos() : ''), true); }
      } else {
        for (const i of marcadas) { regs[i].reg.document_id = docId; if (regs[i].peso) regs[i].peso.document_id = docId; parou = await gravarLida(L.tabela, regs[i], docId, conta, ids[i]); if (parou) break; ids[i].feito = true; marcarFeita(form, i); }
        if (!parou) await marcarDocumento(docId, tipo, PAPEIS[tipo].nome).catch(() => {});
      }
    } catch (x) { parou = x.message; } finally { bot.disabled = false; pintar(); }
    desenhar();
    if (parou) return avisar(parou);
    // Só diz que está na agenda o que de fato aparece lá: dose antiga não gera lembrete
    const datas = agenda(tabelas(), hoje()).filter(x => conta.ids.includes(x.id));
    telaPronto([...conta.feito, ...datas.map(x => `Agenda: ${x.titulo} em ${br(x.data)}`)]);
  };
}

// Retorno ou exame na Agenda, com a foto junto. Repetir não duplica: o que já está lá só recebe a foto
async function gravarCompromisso(reg, docId, feito) {
  const ja = jaNaAgenda(tabelas().event, reg), quando = `${br(reg.starts_on)}${reg.time ? ' às ' + reg.time : ''}`;
  if (!ja) {
    const s = await salvar('event', reg, { novo: true });
    if (s.situacao === 'guardada') { feito(`Agenda: ${reg.title} em ${quando}`); return ''; }
    if (s.situacao !== 'gravada') return MOTIVO[s.situacao] || 'Não consegui pôr na Agenda. Tente de novo.';
  }
  if (!ja?._pendente && (await ligarDoc(docId, [{ tabela: 'event', id: ja ? ja.id : reg.id }], []).catch(() => ({}))).situacao !== 'gravada') return 'Está na Agenda, mas falta juntar a foto. Tente de novo.';
  feito(ja && ja.id !== reg.id ? `Já estava na Agenda: ${ja.title} em ${br(ja.starts_on)}${ja.time ? ' às ' + ja.time : ''}` : `Agenda: ${reg.title} em ${quando}`); return '';
}

// Grava uma linha. Devolve '' se deu certo ou o motivo da parada. Pode ser repetida sem duplicar
async function gravarLida(tabela, { reg, peso }, docId, conta, passo) {
  if (!passo.principal) {
    const iguais = parecidos(tabela, reg, tabelas()); let r = 'novo';
    if (iguais.length) {
      const mostra = x => `<li><strong>${esc(resumo(tabela, x))}</strong><br><span class="mut">${esc(tabela === 'vaccination' ? `Repetir em ${br(x.repeat_on) || 'não informado'}. Lote ${x.lot || 'não informado'}` : `${x.product || 'Produto não informado'}. Reforço ${br(x.next_due_on) || 'não informado'}`)}</span></li>`;
      r = await perguntar(`<h2 id="pt">Isto já está registrado?</h2><p>No papel:</p><ul class="avisos">${mostra(reg)}</ul><p>No sistema:</p><ul class="avisos">${iguais.map(mostra).join('')}</ul>`, [...iguais.map(x => { const f = x._pendente ? [] : completar(tabela, x, reg, hoje()).nomes; return [x.id, (iguais.length > 1 ? 'É o mesmo: ' + esc(resumo(tabela, x)) + '. ' : 'É o mesmo. ') + (f.length ? `Completar ${f.join(' e ')} e juntar a foto` : 'Só juntar a foto'), '']; }), ['novo', 'É outro. Registrar também', ''], ['', 'Voltar e conferir', 'quiet']]);
      if (!r) return 'Nada foi gravado neste item.';
    }
    if (r !== 'novo') {
      const atual = iguais.find(x => x.id === r), { novo, nomes } = atual._pendente ? { nomes: [] } : completar(tabela, atual, reg, hoje());
      if (nomes.length) { const s = await salvar(tabela, novo, { novo: false, versao: atual.updated_at }); if (s.situacao !== 'gravada') { if (s.situacao === 'mudou') atualizar(); return MOTIVO[s.situacao] || 'Não consegui completar o registro. Tente de novo.'; } }
      const l = await ligarDoc(docId, [{ tabela, id: r }], []).catch(() => ({ situacao: 'sem-rede' }));
      if (l.situacao !== 'gravada') return 'Não consegui juntar a foto. Confira a conexão e tente de novo.';
      conta.ids.push(r); conta.feito.push(`${resumo(tabela, atual)}: já existia, ${nomes.length ? 'completei ' + nomes.join(' e ') + ' e ' : ''}juntei a foto`);
    } else {
      // Vacina parecida já foi mostrada acima. Em dose, o aviso de segurança aparece sempre
      const s = await salvar(tabela, reg, { novo: true, visto: tabela === 'vaccination' ? iguais.map(x => x.id) : [] });
      if (s.situacao === 'desistiu') return 'Esta dose não foi gravada.';
      if (s.situacao !== 'gravada' && s.situacao !== 'guardada') return MOTIVO[s.situacao] || 'Não consegui gravar. Tente de novo.';
      conta.ids.push(reg.id); conta.feito.push(`${resumo(tabela, reg)}: registro novo`);
    }
    passo.principal = true;
  }
  if (peso && !passo.pesou) {
    const ja = ativos(tabelas().weight).filter(p => p.measured_on === peso.measured_on && Number(p.kg) === Number(peso.kg))[0]; // mesmo peso no mesmo dia: só liga
    if (ja) { if (!ja._pendente) { const l = await ligarDoc(docId, [{ tabela: 'weight', id: ja.id }], []).catch(() => ({})); if (l.situacao !== 'gravada') return 'Não consegui juntar o peso à foto. Tente de novo.'; } }
    else {
      const s = await salvar('weight', peso, { novo: true });
      if (s.situacao !== 'gravada' && s.situacao !== 'guardada') return s.situacao === 'desistiu' ? 'A dose foi gravada, o peso não. Corrija o peso ou apague o campo.' : MOTIVO[s.situacao] || 'A dose foi gravada, o peso não. Tente de novo.';
      conta.feito.push(`${resumo('weight', peso)}: registro novo`);
    }
    passo.pesou = true;
  }
  return '';
}

function conferirEtiqueta(l) {
  const t = tabelas(), item = itemAtual();
  const op = [...t.vaccination.map(r => ['vaccination', r, r.applied_on]), ...t.administration.map(r => ['administration', r, r.given_on])].filter(x => !x[1]._pendente).sort((a, b) => a[2] < b[2] ? 1 : -1);
  const d = abrir(`<form novalidate>${cabecalho()}<div class="conferir">${fotoConferir()}<div>${campoLido('product', 'Produto', 'texto', l, 'product')}${campoLido('lot', 'Lote', 'texto', l, 'lot')}${campoLido('expiry', 'Validade do produto', 'texto', l, 'expiry')}${campo(['alvo', 'Esta etiqueta é de', 'escolha', () => [['', 'Escolha'], ...op.map(([tb, r]) => [tb + ':' + r.id, resumo(tb, r)]), ['nova', 'Uma vacina que ainda não registrei']]], '')}</div></div><button class="btn pri full">${leitura.mao ? 'Guardar' : 'Está certo, guardar'}</button>${SO_GUARDAR()}</form>`, true), form = $('form', d), bot = $('.btn.pri', form), rot = bot.textContent;
  form.onsubmit = async e => {
    e.preventDefault(); if (bot.disabled) return;
    const v = n => form.elements[n].value.trim();
    if (!v('alvo')) return mostrarErros(form, { alvo: 'Escolha o registro.' });

    bot.disabled = true; bot.textContent = 'Guardando...';
    try {
      const docId = await guardarArquivo(item); await marcarDocumento(docId, 'etiqueta', 'Etiqueta' + (v('product') ? ': ' + v('product') : '')).catch(() => {});
      if (v('alvo') === 'nova') return formulario('vaccination', null, { applied_on: '', vaccine: v('product'), lot: v('lot'), lot_status: v('lot') ? 'read' : '', product_expiry: v('expiry'), origin: 'documented' }, [docId]);
      const [tb, id] = v('alvo').split(':'), reg = tabelas()[tb].find(x => x.id === id), { novo, mudancas, nomeDiferente } = aplicarEtiqueta(tb, reg, { product: v('product'), lot: v('lot'), expiry: v('expiry') });
      if ((mudancas.some(m => m[1]) || nomeDiferente) && await perguntar(`<h2 id="pt">Confira antes de trocar</h2>${nomeDiferente ? `<p>Na etiqueta está <strong>${esc(v('product'))}</strong>; no registro, <strong>${esc(reg.vaccine)}</strong>. O nome do registro não será trocado.</p>` : ''}${mudancas.length ? `<ul class="avisos">${mudancas.map(([n, a, b]) => `<li>${n}: ${esc(a || 'vazio')} → <strong>${esc(b)}</strong></li>`).join('')}</ul>` : ''}`, [['sim', 'Está certo, gravar', 'pri'], ['', 'Voltar e conferir', '']]) !== 'sim') return;
      if (mudancas.length) { const r = await salvar(tb, novo, { novo: false, versao: reg.updated_at }); if (r.situacao !== 'gravada') { if (r.situacao === 'mudou') atualizar(); return avisar(MOTIVO[r.situacao] || 'Não consegui gravar. Tente de novo.'); } }
      if ((await ligarDoc(docId, [{ tabela: tb, id }], []).catch(() => ({}))).situacao !== 'gravada') return avisar('Dados gravados, mas falta juntar a foto. Tente de novo.');
      desenhar(); telaPronto([resumo(tb, novo) + (mudancas.length ? ': dados completados e foto junto.' : ': foto junto.')]);
    } catch (x) { avisar(x.message); } finally { bot.disabled = false; bot.textContent = rot; }
  };
}
// Vacina tem lote e validade próprios. Em dose, eles entram na observação. mudancas: [rótulo, antes, depois]
function aplicarEtiqueta(tabela, reg, e) {
  const novo = { ...reg }, mudancas = [], troca = (k, rotulo, x) => { if (x && String(reg[k] || '') !== x) { mudancas.push([rotulo, reg[k] || '', x]); novo[k] = x; } };
  if (tabela === 'vaccination') {
    troca('lot', 'Lote', e.lot); if (novo.lot !== reg.lot) novo.lot_status = 'read';
    troca('product_expiry', 'Validade', e.expiry);
    return { novo, mudancas, nomeDiferente: !!e.product && normal(e.product) !== normal(reg.vaccine) };
  }
  troca('product', 'Produto', e.product);
  const extra = [e.lot && 'Lote ' + e.lot, e.expiry && 'Validade ' + e.expiry].filter(Boolean).join('. ');
  if (extra && !String(reg.note || '').includes(extra)) { novo.note = [reg.note, extra].filter(Boolean).join('. '); mudancas.push(['Observação', '', extra]); }
  return { novo, mudancas, nomeDiferente: false };
}
