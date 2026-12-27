
// ---------- Só no ambiente de desenvolvimento ----------
// Ordem: prepararDev > implantar > publicar o site de dev > ligarDev
function prepararDev() {
  instalar();
  if (!ler('pet').length) carregarFicticios();
  console.log('Dev preparado. Impressão da chave do relé: ' + sha256(prop('RELE')));
}
// As tarefas automáticas ficam paradas: o limite diário do Google é dividido com o sistema em uso.
// Para testar aviso de remédio: ligarLembretes e, no fim, pausarDev
function ligarDev() { ligar(); pausarDev(); }
function pausarDev() {
  ScriptApp.getProjectTriggers().forEach(function (g) { ScriptApp.deleteTrigger(g); });
  console.log('Tarefas automáticas de dev paradas.');
}
// Volta aos dados inventados do começo
function recomecarDev() { limparFicticios(); carregarFicticios(); }
