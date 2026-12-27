// Imitação em memória dos serviços do Google usados pelo servidor. Serve à demonstração e aos testes.
// Copia de propósito os hábitos do Sheets: célula sem formato de texto converte datas e números; apóstrofo inicial some.
function falsoGoogle() {
  const G = { props: {}, arquivos: {}, emails: [], pedidos: [], responder: null, gatilhos: [], presa: false };
  let cont = 0;
  const novo = p => (p + ++cont).padEnd(12, '0');

  function sha(bytes) { // SHA-256 síncrono
    const K = [], H = [], fr = x => (x - Math.floor(x)) * 4294967296 | 0;
    for (let n = 2; K.length < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) { if (H.length < 8) H.push(fr(Math.sqrt(n))); K.push(fr(Math.cbrt(n))); } }
    const l = bytes.length, m = new Uint8Array(((l + 8 >> 6) + 1) * 64); m.set(bytes); m[l] = 128;
    new DataView(m.buffer).setUint32(m.length - 4, l * 8); const v = new DataView(m.buffer), r = (x, n) => x >>> n | x << 32 - n;
    for (let o = 0; o < m.length; o += 64) {
      const w = []; for (let i = 0; i < 64; i++) w[i] = i < 16 ? v.getInt32(o + i * 4) : (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10) + w[i - 7] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 16] | 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t1 = h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & b ^ a & c ^ b & c) | 0; h = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0; }
      [a, b, c, d, e, f, g, h].forEach((x, i) => H[i] = H[i] + x | 0);
    }
    const s = new Uint8Array(32), sv = new DataView(s.buffer); H.forEach((x, i) => sv.setInt32(i * 4, x)); return [...new Int8Array(s.buffer)];
  }

  // ---------- Planilha ----------
  function guardar(v, texto) {
    if (typeof v !== 'string') return v;
    if (v[0] === "'") return v.slice(1);
    if (v[0] === '=') return '#FORMULA!';
    if (texto) return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(v + 'T03:00:00Z');
    return v !== '' && !isNaN(v) ? Number(v) : v;
  }
  function Aba(nome) {
    let cel = [], fmt = [], max = 1000;
    const cheio = l => (l || []).some(v => v !== '' && v !== undefined);
    const aba = {
      getLastRow: () => { let n = cel.length; while (n && !cheio(cel[n - 1])) n--; return n; },
      getMaxRows: () => max, setFrozenRows() {}, insertRowsAfter: (_, n) => { max += n; }, clearContents: () => { cel = []; },
      deleteRow: n => { cel.splice(n - 1, 1); fmt.splice(n - 1, 1); max--; },
      getDataRange: () => ({ getValues: () => { const n = Math.max(1, aba.getLastRow()), c = Math.max(1, ...cel.map(l => l ? l.length : 0)); return Array.from({ length: n }, (_, i) => Array.from({ length: c }, (_, j) => cel[i]?.[j] ?? '')); } }),
      getRange: (l, c, nl, nc) => {
        if (l + nl - 1 > max) throw new Error('Fora da planilha');
        const r = {
          setNumberFormat: f => { for (let i = 0; i < nl; i++) { const x = fmt[l - 1 + i] = fmt[l - 1 + i] || []; for (let j = 0; j < nc; j++) x[c - 1 + j] = f === '@'; } return r; },
          setValues: v => { if (v.length !== nl || v[0].length !== nc) throw new Error('Tamanho diferente do intervalo'); v.forEach((x, i) => { const y = cel[l - 1 + i] = cel[l - 1 + i] || []; x.forEach((z, j) => y[c - 1 + j] = guardar(z, fmt[l - 1 + i]?.[c - 1 + j])); }); return r; }
        };
        return r;
      },
      copia: n => { const a = Aba(n || nome); a.receber(cel.map(x => x && [...x]), fmt.map(x => x && [...x]), max); return a; },
      receber: (a, b, m) => { cel = a; fmt = b; max = m; }, cru: () => cel
    };
    return aba;
  }
  function Livro(id) { const abas = { 'Página1': Aba('Página1') }; return { id, abas, getId: () => id, getSheetByName: n => abas[n] || null, getSheets: () => Object.values(abas), insertSheet: n => abas[n] = Aba(n), deleteSheet: a => { for (const k in abas) if (abas[k] === a) delete abas[k]; } }; }

  // ---------- Drive ----------
  const vivos = (pasta, f) => { const l = Object.values(G.arquivos).filter(a => a.pasta === pasta && !a.lixo && f(a)); return { hasNext: () => l.length > 0, next: () => l.shift() }; };
  function Arquivo(id, nome, extra) {
    return G.arquivos[id] = { id, nome, pasta: '', lixo: false, ...extra, getId: () => id, getName() { return this.nome; }, setTrashed(v) { this.lixo = v; }, moveTo(p) { this.pasta = p.getId(); return this; },
      getBlob() { return { getBytes: () => this.bytes }; },
      makeCopy(n, p) { const i = novo('arq'), o = this.livro, l = o && Livro(i); if (l) { delete l.abas['Página1']; for (const k in o.abas) l.abas[k] = o.abas[k].copia(k); } const a = Arquivo(i, n, { livro: l, bytes: this.bytes }); a.pasta = p.getId(); return a; } };
  }
  function Pasta(id) { return { getId: () => id, createFolder: () => Pasta(novo('pasta')), createFile: b => { const a = Arquivo(novo('arq'), b.nome, { bytes: b.bytes }); a.pasta = id; return a; }, getFiles: () => vivos(id, () => true), getFilesByName: n => vivos(id, a => a.nome === n) }; }

  const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  G.servicos = {
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...G.props }), setProperty: (k, v) => { G.props[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ waitLock() { if (G.presa) throw new Error('Trava pedida dentro da trava'); G.presa = true; }, releaseLock() { G.presa = false; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, computeDigest: (_, d) => sha(typeof d === 'string' ? new TextEncoder().encode(d) : Uint8Array.from(d)), getUuid: () => [...crypto.getRandomValues(new Uint8Array(16))].map((b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join(''),
      formatDate: (d, tz, f) => f === 'HH:mm' ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d) : new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
      base64Decode: s => [...new Int8Array(bin(s).buffer)], newBlob: (bytes, mime, nome) => { if (typeof bytes === 'string') bytes = [...new TextEncoder().encode(bytes)]; return { bytes, mime, nome, getBytes: () => bytes, getDataAsString: () => new TextDecoder().decode(Uint8Array.from(bytes)) }; },
      gzip: b => b, ungzip: b => b, // aqui não comprime: só transporta
      base64Encode: b => { let s = ''; for (const x of b) s += String.fromCharCode(x & 255); return btoa(s); }
    },
    CacheService: { getScriptCache: () => ({ get: k => { if (G.cache?.[k]) G.acertos = (G.acertos || 0) + 1; return G.cache?.[k] || null; }, put: (k, v) => { (G.cache = G.cache || {})[k] = v; } }) },
    SpreadsheetApp: { create: n => { const id = novo('livro'), l = Livro(id); Arquivo(id, n, { livro: l }); return l; }, openById: id => { if (!G.arquivos[id]) throw new Error('Planilha não encontrada'); return G.arquivos[id].livro; }, flush() {} },
    DriveApp: { createFolder: () => Pasta(novo('pasta')), getFolderById: Pasta, getFileById: id => G.arquivos[id] },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ texto: t, setMimeType() { return this; } }) },
    UrlFetchApp: { fetch: (url, o) => { const corpo = JSON.parse(o.payload); G.pedidos.push({ url, corpo, chave: o.headers['x-rele'] }); const r = G.responder ? G.responder(url, corpo) : url.endsWith('/chaves') ? { publica: 'demonstracao', privada: {} } : { respostas: corpo.aparelhos.map(() => 201) }; return { getResponseCode: () => r === null ? 500 : 200, getContentText: () => JSON.stringify(r) }; } },
    MailApp: { sendEmail: (para, titulo, corpo) => { G.emails.push({ para, titulo, corpo }); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'conta@exemplo.test' }) },
    ScriptApp: { getProjectTriggers: () => [...G.gatilhos], deleteTrigger: g => { G.gatilhos = G.gatilhos.filter(x => x !== g); }, newTrigger: f => { const c = { timeBased: () => c, everyDays: () => c, everyMinutes: () => c, atHour: () => c, inTimezone: () => c, create: () => G.gatilhos.push({ getHandlerFunction: () => f }) }; return c; } }
  };
  return G;
}
