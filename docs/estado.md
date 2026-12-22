# Onde o projeto está

Atualizado em 22/12/2026, durante a construção da V1. Complementa a spec e o plano. Onde houver diferença, vale o que está aqui, até os dois serem atualizados.

## Situação

- **Sem link para o feed no site, 22/12/2026.** A pedido do Hivan, as páginas não mostram mais "Assinar pelo RSS" nem "Feed RSS" (menu, rodapé, página inicial e player). Quem abria o link via o XML cru. O `/feed.xml` continua sendo gerado e anunciado no cabeçalho das páginas, para os apps de podcast o acharem. O README agora explica como assinar por URL. Vale a partir da próxima publicação; a página de 22/12 já no ar só perde os links se for publicada de novo.
- **Ícone da aba.** A página inicial e as páginas de episódio do Hermes & Íris usam o mesmo arquivo `favicon.ico` do site da Talaria.
- **Identidade visual e acesso pela Talaria, 22/12/2026.** Hivan aprovou a maquete e pediu a publicação. A página inicial e a edição de 22/12 do Hermes & Íris usam a assinatura, a arte orbital e as fontes locais da Talaria. O botão “Ouvir o giro de IA” está nas 10 páginas da Talaria, com traduções nos quatro idiomas. Fonte da Talaria em `content/link-hermes-iris`, commit `412e580`, e publicação `cf9fd4e`. Conferimos os dois domínios por HTTPS, o player e a transcrição por teclado em larguras de 390 e 1440 px. O link já está público. A indexação e a inclusão em diretórios seguem a configuração do ensaio (`publico: false`).
- **No ar:** o episódio de 22/12/2026 foi publicado pela automação em https://hermes-iris.talariasystems.com.br/2026-12-22/. A branch `episodio/2026-12-22` passou pelo `receber`, e o `publicar` gerou as vozes, montou o MP3 e publicou em 2 min 55 s. Depois gravou o episódio na `main` e apagou a branch.
- **Repositório público:** `talaria-system/hermes-iris`, transferido da conta pessoal do Hivan em 22/12/2026. Licença Apache 2.0.
- **Na `main`, com testes passando:** Tarefas 3 a 10. São o contrato, a validação, a voz e o MP3, as páginas e o feed, publicar e retirar, a infraestrutura (`infra/podcast.yaml`, `docs/infra.md`), os workflows `receber`, `publicar`, `retirar` e `vigia` e a rotina diária.
- **AWS (conta 583928386677, us-east-1):** a pilha `hermes-iris` está criada:
  - bucket privado e CloudFront com certificado emitido;
  - função para o GitHub por OIDC. O GitHub da `talaria-system` usa o sujeito imutável, por isso a confiança é só `repo:talaria-system@345479514/hermes-iris@1506734184:environment:producao` (parâmetro `SujeitoOidc`);
  - as vinhetas ficam em `recursos/vinhetas/` no bucket, fora do Git, e o CloudFront responde 404 nesse caminho.
- **DNS na HostGator:** estão criados o CNAME de validação do certificado e o CNAME `hermes-iris` → `d2dlahvvis3czp.cloudfront.net`.
- **GitHub:** ambiente `producao` restrito à `main`, com o segredo `GEMINI_API_KEY` e as variáveis `BUCKET` e `AWS_ROLE_ARN`. O `vigia` avisa às 5h59 se a branch do dia não chegou, e às 6h30 se o episódio não foi publicado.
- **Claude:** o GitHub está ligado à organização Team "Talaria Systems" do claude.ai. O Claude Code deste computador agora entra por ela.
- **Tarefa 2 concluída:** a tarefa agendada clona o repositório, dá push e, no ambiente `hermes-iris` (rede total), abre as matérias e os feeds. O resultado está em `docs/decisoes/2026-12-tarefa-agendada.md`.
- **Rotina diária criada:** "Hermes & Íris — episódio do dia", em dias úteis às 5h30 de São Paulo desde 22/12/2026 (antes, 4h17; ver as decisões abaixo). Roda com Opus 5.6, sem conectores, no ambiente `hermes-iris`, e segue `rotina/diaria.md`. A primeira execução é em 23/12/2026.
- A tarefa "Roteiro diário Hermes & Íris", do app do Claude (4h15, só roteiro), foi desativada a pedido do Hivan.

## Próximo passo

1. Acompanhar a primeira execução da rotina, em 23/12. É o Passo 4 da Tarefa 10: medir quanto tempo leva e conferir se o episódio sai às 5h59. O `vigia` avisa às 5h59 e às 6h30 se algo falhar.
2. **Tarefa 11:** ensaio de 5 dias úteis com `"publico": false`, anotando cada dia em `docs/decisoes/ensaio.md`.
3. Revisão final de todo o código (Superpowers), com a lista de pequenos ajustes adiados que está no registro da execução.

## Decisões tomadas em 22/12/2026

- **Horário fixo: geração às 5h30, publicação às 5h59.** O Hivan decidiu que a rotina começa às 5h30, e não às 4h17, e que o episódio vai ao ar às 5h59 de São Paulo, mesmo pronto antes. O `publicar` gera a voz e monta tudo assim que a branch chega, espera as 5h59 (`node src/cli.ts esperar`) e então envia, reaproveitando a voz do cache. A montagem com a voz pronta leva cerca de 30 segundos. Episódio que chega depois das 5h59, ou de data passada, sai na hora; se faltar mais de 90 minutos, o `publicar` falha antes de gastar com voz. A primeira conferência do `vigia` passou de 5h30 para 5h59. Isso substitui o "~4h20" e o "até 6h" da spec e do plano.
- **Agentes em paralelo:** o Hivan pediu para dividir as tarefas entre agentes. Cada tarefa passa por um implementador, uma revisão e, se preciso, uma rodada de correção antes de entrar na `main`.
- **Episódio fictício:** fica só como dado de teste. As provas reais usam o episódio de 22/12.
- **Vinhetas atuais:** o Hivan decidiu publicar com elas e assumir o risco dos direitos por enquanto. Ficam só no bucket.
- **Tarefas agendadas:** sem conectores. A rotina diária usa o Opus; a prova, o Sonnet.
- **Voz pela REST do Gemini** (`/v1beta/interactions`), sem o pacote `@google/genai`. Erros 400 a 404 param na hora; 429 espera e tenta de novo.
- **Tamanho:** o máximo é de 3.700 palavras faladas.

## Decidido antes e ainda fora do plano

- **Vinhetas:** saem de `prototipo/musica/Primary_Evidence.mp3`, 110 BPM, gerada no app do Gemini e aprovada pelo Hivan. `prototipo/vinhetas/gerar.py` faz os cortes, e `mixagem.json` guarda os encaixes.
- **Mixagem:** a trilha da abertura continua a música no mesmo compasso, baixa sob as vozes. No encerramento, a trilha `cama-final` sobe depois da última fala e entra no final no início de um compasso.
- **Ritmo da fala:** o montador encurta as pausas e leva todas as partes a 7,25 sílabas por segundo, cerca de 186 palavras por minuto. O custo da voz continua calculado pelo ritmo do Gemini.
- **MP3 a 96 kbps:** a 64 kbps, a conversão levava os picos ao limite de volume.
- **Encerramento fixo:** "Até amanhã. E confira o que os seus agentes fizeram durante a noite." Só muda o dia do reencontro.
- **Fontes:** The Verge e The Decoder não abriram para o Claude em 22/12/2026, e o TechCrunch responde 403 a robôs, mas os links funcionam. A Agência Brasil entrou na lista, e a rotina faz sempre uma busca própria por notícias do Brasil.

## Pendências

- **Direitos da música:** o Google não reivindica a propriedade, mas não achamos página que autorize claramente o uso comercial. O Hivan decidiu publicar assim por enquanto.
- **Plano de US$ 0 do CloudFront (Tarefa 8, Passo 5):** falta conferir as condições e decidir se vale aderir. O alerta de gasto da mesma etapa já existe: o orçamento `hermes-iris-5-usd`, criado em 22/12/2026, avisa por e-mail o Hivan quando o gasto real ou o previsto do mês passa de US$ 5. Ele vale para a conta AWS inteira.
- **Créditos do Gemini (Tarefa 9, Passo 2, do Hivan):** o Hivan comprou R$ 30 em créditos em 22/12/2026, no projeto da chave que a automação usa. Falta confirmar que a recarga automática está desligada e que o limite mensal é de US$ 15. Pela estimativa da spec (US$ 5,94 a 7,92 por mês), o crédito dura cerca de três semanas. Quando acabar, a voz falha, nada é publicado e o `vigia` avisa às 5h30 e às 6h30.
- **Hermes Agent** já existe como agente de IA. Usar sempre "Hermes & Íris" completo.
