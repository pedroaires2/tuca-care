// LEITOR SIMULADO, só para a demonstração e os testes de tela. Não há IA aqui: as respostas são fixas e combinam
// apenas com a página inventada desenhada abaixo. Serve para ver as telas, não para medir a qualidade da leitura.
addEventListener('load', () => { MOTIVO_LEITURA.demo = 'Esta demonstração só lê as duas páginas inventadas, em Saúde, Documentos.'; });
function paginaInventada(api) {
  const t = api({ acao: 'tudo', quem: 'Ana' }).tabelas, v = t.vaccination.find(x => /B$/.test(x.vaccine)), hoje = new Date(Date.now() - 108e5).toISOString().slice(0, 10);
  const linhas = [
    { produto: v.vaccine, data: br(v.applied_on), proxima: br(v.repeat_on), lote: v.lot },
    { produto: 'Vacina fictícia C', data: br(somarDias(hoje, -150)), proxima: br(somarDias(hoje, 215)), lote: 'INV-77' },
    { produto: 'Vacina fictícia D', data: br(somarDias(hoje, -120)), proxima: br(somarDias(hoje, 245)), lote: '' }
  ];
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1200; c.height = 900;
  x.fillStyle = '#fdfaf0'; x.fillRect(0, 0, 1200, 900); x.fillStyle = '#234'; x.font = 'bold 40px sans-serif'; x.fillText('PÁGINA INVENTADA: vacinas', 60, 80);
  x.font = '26px sans-serif'; ['Vacina', 'Data', 'Repetir em', 'Lote'].forEach((s, i) => x.fillText(s, [60, 470, 700, 950][i], 150));
  linhas.forEach((l, i) => { const y = 260 + i * 220; x.strokeStyle = '#9ab'; x.strokeRect(40, y - 80, 1120, 180); x.fillStyle = '#1a3d8f'; x.font = 'italic 36px cursive'; [l.produto, l.data, l.proxima, l.lote || '(borrado)'].forEach((s, k) => x.fillText(s, [60, 470, 700, 950][k], y + 20)); });
  api({ acao: 'enviar_foto', quem: 'Ana', nome: 'pagina-inventada.jpg', mime: 'image/jpeg', titulo: 'Página inventada, para testar a leitura', tipo: 'carteira', dados: c.toDataURL('image/jpeg', 0.9).split(',')[1] });
  x.fillStyle = '#fdfaf0'; x.fillRect(0, 0, 1200, 900); x.fillStyle = '#234'; x.font = 'bold 40px sans-serif'; x.fillText('RECEITA INVENTADA', 60, 80); x.fillStyle = '#1a3d8f'; x.font = 'italic 40px cursive';
  ['Remédio inventado A   1/2 comprimido   1x ao dia   5 dias', 'Remédio inventado B   2 gotas   2x ao dia', 'Remédio inventado C   (borrado)', `Retorno: ${br(somarDias(hoje, 19))} às 14:30`, 'Hemograma em 15 dias', `Data: ${br(somarDias(hoje, -1))}`].forEach((s, i) => x.fillText(s, 60, 190 + i * 125));
  api({ acao: 'enviar_foto', quem: 'Ana', nome: 'receita-inventada.jpg', mime: 'image/jpeg', titulo: 'Receita inventada, para testar a leitura', tipo: '', dados: c.toDataURL('image/jpeg', 0.9).split(',')[1] });
  const R = (nome, titulo, paginas) => api({ acao: 'enviar_foto', quem: 'Ana', nome, mime: 'application/pdf', titulo, tipo: '', dados: btoa(pdfInventado(paginas)) });
  R('receita-inventada-pdf.pdf', 'Receita inventada em PDF, 2 páginas', [['RECEITA INVENTADA', 'Remédio inventado A   1/2 comprimido   1x ao dia   5 dias', 'Remédio inventado B   2 gotas   2x ao dia', 'Remédio inventado C', `Retorno: ${br(somarDias(hoje, 19))} às 14:30`, 'Hemograma em 15 dias'], ['RECEITA INVENTADA, página 2', 'Remédio inventado D   1 comprimido   1x ao dia   3 dias']]);
  R('pedigree-inventado.pdf', 'Pedigree inventado em PDF', [['PEDIGREE INVENTADO', 'Raça: Chihuahua', 'Pai: Fulano Fictício', 'Mãe: Beltrana Fictícia', 'Número: 000000']]);
  R('contrato-inventado.pdf', 'Documento inventado em PDF', [['CONTRATO INVENTADO', 'Cláusula primeira: este texto é fictício.']]);
  return linhas;
}
// PDF mínimo, com letra comum, só para a prévia e os testes
function pdfInventado(paginas) {
  const o = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]/Count ${paginas.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  paginas.forEach((l, i) => { const s = `BT /F1 17 Tf 50 770 Td 38 TL ${l.map(x => `(${x.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`; o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R >> >>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`); });
  let t = '%PDF-1.4\n'; const pos = o.map((x, i) => { const p = t.length; t += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }), x = t.length;
  return t + `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
}
function leitorFalso(linhas) {
  return async ({ leitor, tipo, parte }) => {
    await new Promise(r => setTimeout(r, 900));
    let r; const nome = tabelas().document.find(d => d.id === itemAtual()?.docId)?.name || '';
    if (!/inventad/.test(nome)) return { situacao: 'demo' };
    if (tipo === 'papel') return { situacao: 'ok', texto: `{"papel":"${/pedigree/.test(nome) ? 'pedigree' :/carteirinha/.test(nome) ? 'carteirinha' : /desconhecida/.test(nome) ? 'outro' : /vermifugo/.test(nome) ? 'vermifugo' : /^receita/.test(nome) ? 'receita' : 'vacinas'}"}` };
    if (tipo === 'receita' && itemAtual().pag === 2) return { situacao: 'ok', texto: JSON.stringify({ registros: [{ produto: 'Remédio inventado D', quantidade: '1 comprimido', frequencia: '1x ao dia', duracao: '3 dias' }] }) };
    if (tipo === 'receita') r = [{ produto: 'Remédio inventado A', quantidade: '1/2 comprimido', frequencia: leitor ? '1x dia' : '1x ao dia', duracao: '5 dias' }, { produto: 'Remédio inventado B', quantidade: leitor ? '2 gotas' : '7 gotas', frequencia: '2x ao dia', duracao: null }, { produto: 'Remédio inventado C', quantidade: null, frequencia: null, duracao: null }];
    else if (tipo === 'etiqueta') r = [{ produto: 'Vacina fictícia A', lote: leitor ? 'INV-08' : 'INV-88', validade: '05/2028' }];
    else if (tipo === 'vacinas') { // a linha do meio aparece nas duas partes; um leitor erra o lote dela e a repetição da última
      r = (parte ? linhas.slice(1) : linhas.slice(0, 2)).map(l => ({ ...l, lote: l.lote || null, peso_kg: null }));
      if (leitor) r = r.map(l => /C$/.test(l.produto) ? { ...l, lote: 'INV-71' } : /D$/.test(l.produto) ? { ...l, proxima: l.data } : l);
    } else r = parte ? [] : [{ produto: 'Produto fictício', data: linhas[2].data, proxima: null, peso_kg: leitor ? 3.1 : '3,1' }];
    const mais = tipo !== 'receita' ? {} : { data_receita: br(somarDias(hoje(), -1)), compromissos: [{ tipo: 'retorno', nome: null, data: br(somarDias(hoje(), 19)), hora: leitor ? '14h30' : '14:30', prazo: null }, { tipo: 'exame', nome: 'Hemograma', data: null, hora: null, prazo: '15 dias' }] };
    return { situacao: 'ok', texto: '```json\n' + JSON.stringify({ registros: r, ...mais }) + '\n```' };
  };
}
