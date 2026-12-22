# Hermes & Íris V1: design

**Data:** 22/12/2026
**Status:** aprovado por Hivan em 22/12/2026
**Empresa:** Talaria Systems
**Marcação:** itens com **[minha escolha]** foram decididos por Claude e podem ser mudados. O restante veio do Hivan ou das opções que ele escolheu.

## 1. O que é e por quê

Um podcast diário em português, gerado por IA. Hermes e Íris conversam sobre novidades de IA, mercado, ferramentas de trabalho, novas tecnologias e curiosidades. Cada episódio tem uma página com texto, áudio e referências.

O objetivo é que Hivan se mantenha atualizado sem ler dezenas de sites e possa se aprofundar quando quiser. O código é aberto para que outras pessoas rodem a própria versão, com as próprias fontes.

## 2. Objetivos e limites

**A V1 precisa:**
1. Colocar um episódio no ar às 6h, em dias úteis, sem ação manual.
2. Ter de 15 a 20 minutos em dia normal.
3. Ligar toda notícia falada a pelo menos uma fonte.
4. Funcionar com o computador do Hivan desligado.
5. Custar até US$ 10 por mês em serviços pagos, fora o plano do Claude. **[minha escolha]**

**Fica fora da V1:** newsletters por e-mail, Spotify e Apple Podcasts, episódios em outros idiomas, busca e comentários na página, painel de administração e a migração do site da Talaria.

**Seria um fracasso mesmo funcionando:**
- publicar notícia inventada ou sem fonte;
- copiar matérias em vez de resumir com texto próprio;
- encher o tempo em dia fraco de notícia;
- virar uma entrevista em que Íris só pergunta e Hermes só explica;
- derrubar ou alterar o site ou o e-mail da Talaria.

## 3. Como funciona

```
~4h20  Tarefa agendada no Claude
         lê as fontes, escolhe, confere, escreve
              |
              v  grava episodio.json em uma branch do GitHub
~5h10  Automação do GitHub
         valida -> gera a voz (Gemini) -> monta MP3, página e feed
              |
              v  envia para a AWS
até 6h  Episódio no ar: hermes-iris.talariasystems.com.br
```

Os horários de início são estimativas. O teste da etapa 2 mede a duração real e define a folga.

### 3.1 Tarefa agendada no Claude

Roda em dias úteis, no horário de São Paulo. As instruções ficam no repositório, e a tarefa só manda segui-las. Assim, mudar o programa não exige recriar a tarefa.

1. Lê a configuração: fontes, assuntos, duração e tom.
2. Consulta as fontes e reúne o que saiu desde o último episódio publicado. Na segunda-feira, isso inclui o fim de semana.
3. Descarta repetições e assuntos já tratados nos últimos 5 episódios, salvo se houver fato novo.
4. Escolhe 2 destaques, 4 ou 5 rápidas e 1 curiosidade.
5. Abre a matéria de cada notícia escolhida. O que não conseguir abrir não entra.
6. Escreve o resumo e o diálogo com texto próprio.
7. Relê cada afirmação ao lado da fonte. Remove ou corrige o que a fonte não sustenta.
8. Grava o episódio em uma branch própria.

Limite de 80 consultas à web por execução, para caber no tempo e no plano. **[minha escolha]**

### 3.2 O arquivo do episódio

`episodios/AAAA-MM-DD/episodio.json` é o único ponto de contato entre o Claude e o restante. Contém:

- data, título, resumo curto e janela de tempo coberta;
- notícias: identificador, tipo (destaque, rápida ou curiosidade), assunto, título, resumo, por que importa, se é anúncio do próprio fabricante e fontes com nome, link e data;
- blocos do diálogo: tipo, notícias citadas e falas, cada uma com apresentador, texto e estilo opcional;
- fontes que não puderam ser lidas.

### 3.3 Automação do GitHub

Dispara quando chega um episódio novo.

**Valida antes de gastar com voz:**

| Verificação | Se falhar |
|---|---|
| Arquivo completo e no formato certo | Não publica |
| Só há falas de Hermes e Íris | Não publica |
| Toda notícia tem fonte com link e data | Remove a notícia e os trechos dela |
| Link inexistente (404 ou 410) | Remove a notícia e os trechos dela |
| Link bloqueado para robôs (401, 403 ou 429) | Mantém e registra aviso |
| Data fora da janela coberta (ferramentas: até 7 dias) | Remove a notícia e os trechos dela |
| Restam menos de 3 notícias ou menos de 1.000 palavras | Não publica |
| Mais de 3.300 palavras | Não publica |

Cada bloco trata de uma só notícia, exceto a abertura e o encerramento. Por isso é possível remover uma notícia sem quebrar o resto. A abertura só cita títulos que passaram na validação e é montada depois dela. **[minha escolha]**

**Depois de validar:**
1. Gera a voz bloco a bloco com `gemini-3.8-flash-lite-tts`, em até 3 tentativas por bloco.
2. Confere se a duração do áudio é compatível com o tamanho do texto.
3. Junta os blocos em um MP3 mono de 64 kbps, com volume uniforme.
4. Gera a página do episódio, a página inicial e o feed.
5. Envia para a AWS nesta ordem: áudio, página do episódio, página inicial e feed. Assim, nada aponta para um arquivo que ainda não existe.
6. Integra o episódio à branch principal.

Rodar de novo a mesma data não duplica o episódio nem gera a voz outra vez, a menos que isso seja pedido.

### 3.4 Páginas e feed

- **Página inicial:** episódio mais recente em destaque e lista dos anteriores.
- **Página do episódio** (`/AAAA-MM-DD/`): título, data, duração, player, resumo, notícias com "por que importa", referências com links e transcrição.
- **Aviso visível:** "Texto e vozes gerados por inteligência artificial. Confira as fontes."
- **Feed** (`/feed.xml`): permite adicionar o programa em apps de podcast que aceitam endereço próprio.
- Título, descrição e imagem para a prévia no LinkedIn.
- Funciona bem no celular, com teclado e com leitor de tela.
- Usa a identidade visual da Talaria. O visual passa por uma maquete aprovada pelo Hivan antes de ser construído.

### 3.5 Hospedagem

- Bucket S3 privado, acessível só pelo CloudFront.
- Certificado do AWS Certificate Manager, na região `us-east-1`.
- Endereço provisório `hermes-iris.talariasystems.com.br`, com dois registros CNAME na HostGator: o do endereço e o da validação do certificado. Nenhum outro registro muda.
- O endereço fica na configuração, por causa da migração futura.
- A infraestrutura é descrita em código no repositório, para que outras pessoas possam recriá-la. **[minha escolha]**

## 4. O programa

| Bloco | Tempo | Conteúdo |
|---|---|---|
| Abertura | 1 min | As manchetes do dia |
| Destaques | 8 a 10 min | 2 assuntos com contexto, impacto e o que observar |
| Rápidas | 4 a 6 min | 4 ou 5 notícias, cerca de 1 min cada |
| Curiosidade | 1 a 2 min | Algo leve para fechar |
| Encerramento | 30 s | Convite para ver as referências |

**Sons:** cada bloco abre com uma vinheta curta, e uma trilha baixa acompanha a abertura e o encerramento. Os sons são originais, criados para o programa. A abertura termina com a chamada "agora, vamos às notícias", e as rápidas têm uma passagem própria.

Um episódio normal tem de 2.250 a 3.000 palavras, a 150 palavras por minuto. Em dia fraco, sai mais curto.

| Hermes | Íris |
|---|---|
| Analítico | Investigativa |
| Apresenta acontecimentos | Explora suas implicações |
| Explica aspectos técnicos | Questiona e contextualiza |
| Objetivo | Comunicativa |

**Regras do roteiro:**
- Íris também traz fatos próprios e pode discordar. Hermes também tem dúvidas.
- Frases curtas, linguagem falada e humor sutil, conforme a Identidade Verbal da Talaria. Sem clichê, exagero ou promessa.
- Anúncio de fabricante é apresentado como tal: "segundo a empresa".
- Incerteza é dita com clareza. Os apresentadores não inventam opinião de terceiros nem experiência pessoal.
- Ferramentas só aparecem quando há novidade relevante.
- Citação literal só quando for indispensável, curta e com autoria.

**Fontes iniciais:**

| Assunto | Fontes |
|---|---|
| IA | OpenAI, Anthropic, Google DeepMind, Hugging Face, The Verge, The Decoder |
| Ferramentas | AWS, Datadog, Dynatrace, Grafana e k6, JMeter, PostgreSQL, Node.js, Claude |
| Mercado | TechCrunch, Crunchbase News, NeoFeed |
| Brasil e novas tecnologias | Tecnoblog, Canaltech |
| Curiosidades | MIT News e o que houver de curioso nas demais |

O Claude pode buscar uma segunda fonte fora da lista para confirmar uma notícia. Só entram páginas abertas.

## 5. Quando algo dá errado

| Situação | O que acontece |
|---|---|
| Uma fonte não abre | O episódio sai e a página informa qual faltou |
| Poucas notícias válidas | Não há episódio; Hivan recebe um aviso |
| Um bloco de voz falha 3 vezes | O episódio não é publicado; Hivan recebe um aviso |
| Acabou o crédito do Gemini | O mesmo: nada é publicado pela metade |
| O Claude não gravou o episódio até 5h30 | Uma verificação do GitHub avisa |
| Um erro foi ao ar | Uma ação manual no GitHub, que funciona pelo celular, tira o episódio do ar ou publica a versão corrigida |

Os avisos chegam por e-mail, pelas notificações de falha do próprio GitHub. **[minha escolha]**

**Limite conhecido:** ninguém revisa antes de publicar. As verificações reduzem o risco de erro, mas não o eliminam.

## 6. Segurança

- A chave do Gemini fica nos segredos do GitHub, nunca no código.
- O GitHub acessa a AWS com credencial temporária (OIDC), sem chave guardada, e só escreve no bucket do podcast.
- A automação com segredos só roda para gravações no próprio repositório, nunca para contribuições de terceiros.
- Texto encontrado nas fontes é tratado como conteúdo, nunca como instrução para o Claude.
- O projeto do Gemini tem limite mensal de US$ 15 e recarga automática desligada.

## 7. Custos

| Item | Estimativa por mês |
|---|---|
| Voz, 22 episódios de 15 a 20 min | US$ 5,94 a 7,92 |
| AWS | Próximo de zero no plano gratuito do CloudFront |
| GitHub | Zero para repositório público, a confirmar |
| Claude | Sem cobrança à parte; consome os limites do plano |

A voz usa o preço que vale a partir de 01/01/2027. Não inclui impostos, câmbio nem blocos gerados de novo. A compra mínima de créditos costuma ser de US$ 5.

## 8. Caminhos avaliados

| Decisão | Escolhido | Alternativas e motivo |
|---|---|---|
| Quem lê as fontes | O Claude, na mesma tarefa que escreve | O GitHub coletar antes seria mais previsível, mas teria uma peça a mais. Hivan preferiu o caminho mais simples |
| Como o roteiro vira áudio | Pelo GitHub | Pelo computador exigiria a máquina ligada às 4h |
| Voz | Gemini Flash-Lite | O Claude não gera áudio; os modelos de voz atuais da OpenAI serão desligados em 06/01/2027; o Flash custa 50% a mais e fica como reserva se a qualidade não agradar |
| Hospedagem | AWS, em subdomínio provisório | Publicar todo dia pela Netlify esgotaria os créditos gratuitos e pausaria o site |
| Linguagem | Node.js com TypeScript | Python perdeu a vantagem quando a voz passou a ser do Gemini **[minha escolha]** |

## 9. Repositório

- Nome `hermes-iris`, público, com licença Apache 2.0. Usar sempre "Hermes & Íris" completo, porque já existe um agente de IA chamado Hermes Agent.
- Separa o que é do programa (fontes, tom, vozes, endereço) do que é código. Quem copiar muda só a configuração.
- O README explica como rodar com as próprias contas e deixa claro que a tarefa diária exige um plano do Claude com tarefas agendadas.
- Inclui um episódio de exemplo fictício, para testar sem gastar créditos.
- Os áudios ficam na AWS, não no Git.

## 10. Ordem de construção

Cada etapa valida um risco antes de investir na seguinte.

1. **Voz:** gerar 1 minuto de diálogo em pt-BR no Google AI Studio. Hivan ouve e escolhe as duas vozes. Se o Flash-Lite não agradar, testar o Flash.
2. **Tarefa agendada:** confirmar, em uma execução real, que ela pesquisa na web, abre as fontes e grava no GitHub. Medir o tempo. Se não gravar, rever o caminho antes de continuar.
3. **Do arquivo ao MP3:** validação, voz e montagem, com o episódio de exemplo.
4. **Páginas:** maquete, aprovação e construção.
5. **AWS:** bucket, CloudFront, certificado e endereço.
6. **Rotina completa:** 5 dias úteis de ensaio, com os episódios em um endereço não divulgado e fora dos buscadores.
7. **Abertura:** revisar o repositório, divulgar o endereço e colocar o link no site da Talaria.

## 11. Quando a V1 está pronta

- 5 dias úteis seguidos com episódio no ar até as 6h, sem ação manual.
- Toda notícia desses episódios tem fonte que abre e sustenta o que foi dito, conferida por Hivan.
- O gasto projetado fica dentro de US$ 10 por mês.
- Tirar um episódio do ar pelo celular funciona.
- Uma pessoa consegue gerar o episódio de exemplo seguindo só o README.
- Hivan ouviu os 5 e quer ouvir o próximo.

## 12. O que fica para quem construir

Bibliotecas, organização interna do código, ferramenta de infraestrutura, formato exato do JSON, parâmetros de áudio e estratégia de testes, desde que respeitem este documento. O código segue as regras do site da Talaria: testes antes da implementação e commits pequenos e validados.

## Fontes

- [Flow #627, trecho do Guanabara](https://www.youtube.com/watch?v=tAVQ0WD0dVc&t=5152s)
- [Gemini: geração de voz](https://aistudio.google.com/docs/speech-generation) · [preços](https://aistudio.google.com/docs/pricing) · [cobrança](https://aistudio.google.com/docs/billing)
- [OpenAI: voz](https://developers.openai.com/api/docs/guides/text-to-speech)
- [Netlify: créditos](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/)
- [AWS: domínio no CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-procedures.html)
