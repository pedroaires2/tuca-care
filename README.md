# Tuca Care

Aplicativo web para cuidar da saúde do Tuca, o cachorro da minha família. Ele reúne vacinas, remédios, documentos, plano de saúde e ração em um só lugar, e mostra a todos da casa o que já foi feito e o que falta fazer.

Funciona no celular e no computador, pode ser instalado na tela de início e envia notificações. Foi projetado para rodar inteiro em planos gratuitos.

> **Situação:** em uso pela família desde 27/12/2026. O código deste repositório é uma cópia sem dados reais: nomes, datas, plano e registros são exemplos.

## O problema

Quando mais de uma pessoa cuida do mesmo animal, a informação se espalha: a carteira de vacinação fica na gaveta, a receita vira foto no celular e o "já dei o remédio" se perde na conversa. O risco é concreto: repetir uma dose, esquecer uma vacina ou não saber o que o plano cobre.

## O que o aplicativo faz

| Área | Funções |
|---|---|
| **Saúde** | Vacinas com data de repetição, vermífugos, antipulgas, peso e linha do tempo com filtros |
| **Remédios** | Lembrete no horário, segundo aviso se ninguém marcar a dose e cobrança dos remédios que faltam comprar |
| **Documentos** | Guarda fotos e PDFs, reconhece arquivos repetidos e liga um documento a vários registros |
| **Leitura por IA** | Lê a foto de receitas, carteiras de vacinação e etiquetas e sugere os dados para conferência |
| **Plano de saúde** | Busca "O plano cobre?", datas em que cada procedimento é liberado, uso e mensalidades |
| **Ração** | Estima quanto resta no pacote e avisa antes de acabar |
| **Segurança dos dados** | Histórico de alterações, lixeira de 30 dias, cópia diária e exportação protegida por senha |

## Como funciona

```mermaid
flowchart LR
  APP[Aplicativo web - PWA] --> W[Cloudflare Worker<br/>confere o acesso]
  W --> IA[Workers AI<br/>dois modelos de leitura]
  W <--> GAS[Google Apps Script<br/>regras e tarefas]
  GAS --> P[(Google Planilhas<br/>registros)]
  GAS --> D[Google Drive<br/>documentos e cópias]
  W --> N[Notificações push]
```

1. O **aplicativo** é JavaScript puro, sem framework nem etapa de compilação.
2. O **Worker** confere o acesso de cada pedido, esconde o endereço do servidor, chama a IA e envia as notificações.
3. O **Apps Script** é o único caminho de gravação. Ele valida os dados e executa os lembretes e as cópias.
4. Os dados ficam na conta Google da própria família, em formatos que ela consegue abrir sem o aplicativo.

| Camada | Tecnologia |
|---|---|
| Interface | HTML, CSS e JavaScript, como PWA com Service Worker |
| Acesso, IA e notificações | Cloudflare Pages, com Worker, e Workers AI |
| Regras e tarefas automáticas | Google Apps Script |
| Dados e arquivos | Google Planilhas e Google Drive |
| Leitura de PDF no aparelho | PDF.js |
| Montagem e testes | PowerShell e Microsoft Edge sem janela |

## Decisões técnicas

### Duas IAs precisam concordar

Uma IA sozinha às vezes erra uma data com total confiança. Por isso, dois modelos (Gemma 4 26B e Qwen 3.8 27B) leem a mesma imagem, e só o que os dois leem igual vem preenchido. Onde discordam, o campo fica vazio e marcado como "Confira".

No teste inicial, com fotos reais de uma carteira e de uma etiqueta:

| Leitura das páginas da carteira | Campos certos, de 28 | Valores errados |
|---|---|---|
| Gemma sozinho | 21 a 28 | Sim, em 3 de 7 rodadas |
| Qwen sozinho | 25 a 26 | Sim, em todas as rodadas |
| **Só o que os dois leem igual** | 22 a 27 | **Nenhum, em 7 rodadas** |

A amostra é pequena, e as regras foram ajustadas nessas mesmas fotos. O resultado orientou a escolha, mas não garante a mesma precisão em outros documentos. Por isso, nada vira registro sem a confirmação de uma pessoa, com a foto ao lado.

### Avisar sem impedir

Se uma dose parece repetida, o aplicativo avisa quem deu a anterior e quando. Ainda assim, permite registrar, porque uma dose que já foi dada precisa aparecer no histórico. A exceção são os remédios com horário: a mesma dose não pode ser marcada duas vezes.

### A mesma regra nos dois lados

O arquivo de regras é um só e roda tanto no aplicativo quanto no servidor. O aparelho avisa na hora, e o servidor confere de novo antes de gravar, uma gravação por vez. Na prova inicial, duas pessoas registraram a mesma dose ao mesmo tempo 10 vezes. Nas 10, uma gravou e a outra foi avisada.

### Uma planilha como banco de dados

Para uma família, a planilha é suficiente, gratuita e fácil de recuperar. Os pontos fracos são tratados no servidor, com validação, trava de gravação, histórico e verificação diária de mudanças feitas por fora. As gravações levaram 1,7 segundo em média no teste inicial, com poucas linhas.

### Funcionar mesmo quando algo falha

- Sem internet, o registro fica no aparelho como "Ainda não enviado" e segue depois, sem duplicar.
- Se a notificação falha, o aviso vai por e-mail.
- Se um dos leitores de IA falha, nada é preenchido automaticamente, e dá para digitar.
- Um erro no controle de ração não atrasa o lembrete de remédio.

## Privacidade

- A IA só lê quando alguém pede, e recebe apenas o trecho recortado da imagem.
- Em PDFs com texto, o próprio aparelho reconhece contratos e não os envia para a IA. Em fotos e PDFs escaneados, isso depende de a pessoa escolher só guardar.
- O texto de um documento é tratado como dado, nunca como instrução para a IA.
- Os documentos são abertos pelo aplicativo, sem link público do Drive.
- A cópia exportada é cifrada com AES-256-GCM, com chave derivada da senha.
- Não há login: o acesso usa um endereço secreto e longo, e o servidor guarda só a impressão digital dele. É uma troca consciente por praticidade, adequada a uma família, mas não a um serviço público: quem recebe o endereço tem acesso a tudo.

## Como experimentar

No Windows, com o Microsoft Edge. Não precisa instalar nada nem criar contas. Na pasta do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File .\montar.ps1
```

Isso gera `demonstracao.html`, o aplicativo completo com dados inventados. Abra o arquivo no navegador: tudo roda na memória e some ao recarregar. A leitura por IA é simulada.

Depois de montar, rode os testes:

```powershell
powershell -ExecutionPolicy Bypass -File .\testes\testar.ps1
```

## Estrutura

| Pasta ou arquivo | Conteúdo |
|---|---|
| `app/` | Telas, Service Worker, Worker da Cloudflare e imagens |
| `servidor/` | Regras, gravação, avisos, cópias e instalação no Apps Script |
| `design/` | Cores, componentes e fontes |
| `testes/` | Testes, simulação dos serviços do Google e uma versão antiga do servidor, usada para testar a atualização |
| `montar.ps1` | Junta as partes e gera a demonstração e os pacotes de publicação |
| `ambientes.exemplo.json` | Modelo dos endereços de publicação |

Para publicar uma instalação própria, copie `ambientes.exemplo.json` para `ambientes.json` e preencha os endereços e as impressões digitais. A ordem da instalação está no início de `servidor/Instalar.gs`. **Nunca publique o `ambientes.json` nem a pasta gerada `publicar/`.** Os nomes de quem usa ficam em `PESSOAS`, em `servidor/Regras.gs`.

## Testes

São **311 testes automáticos**, todos passando em 27/12/2026. Eles rodam em um navegador real, contra uma simulação dos serviços do Google, e cobrem regras, gravações simultâneas, notificações, leitura de documentos, atualização da planilha e restauração de cópias.

## Limites

- O aplicativo **não substitui o veterinário**. Ele não diagnostica, não calcula dose e não sugere tratamento.
- Foi feito para uma família e um animal.
- A precisão da leitura por IA ainda não foi medida campo a campo com documentos novos.
- No iPhone, as notificações exigem iOS 16.4 ou superior e o aplicativo na tela de início.

## Próximos passos

- [ ] Medir a leitura por IA com documentos novos
- [ ] Buscar arquivos novos em uma pasta do Drive
- [ ] Importar só as novidades de uma conversa exportada do WhatsApp
- [ ] Registrar consultas, exames e despesas
- [ ] Gerar um resumo para levar ao veterinário

## Licenças de terceiros

- PDF.js, da Mozilla: Apache 2.0, em `app/pdf/LICENCA.txt`
- Fontes Fraunces e Figtree: SIL Open Font License 1.1, em `design/fontes/`
