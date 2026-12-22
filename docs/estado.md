# Onde o projeto está

Atualizado em 22/12/2026, durante a construção da V1. Complementa a spec e o plano. Onde houver diferença, vale o que está aqui, até os dois serem atualizados.

## Situação

- **Repositório público:** `talaria-system/hermes-iris`, transferido da conta pessoal do Hivan em 22/12/2026. Licença Apache 2.0.
- **Na `main`, com testes passando:** contrato e configuração (Tarefa 3), validação (4), voz e MP3 (5), páginas e feed (6), publicar e retirar (7) e rotina diária (10). O episódio de 22/12/2026 já está em `episodios/2026-12-22/episodio.json`, convertido do piloto.
- **Em revisão:** modelo da AWS (`infra/podcast.yaml`), `docs/infra.md` e os workflows `receber`, `publicar`, `retirar` e `vigia` (Tarefas 8 e 9).
- **AWS (conta 583928386677, us-east-1):** a pilha `hermes-iris` está criada. Bucket privado, CloudFront com certificado emitido, função para o GitHub por OIDC, confiando só em `repo:talaria-system/hermes-iris:environment:producao`. As vinhetas estão em `recursos/vinhetas/` no bucket, fora do Git, e o CloudFront responde 404 nesse caminho.
- **DNS na HostGator:** o CNAME de validação do certificado e o CNAME `hermes-iris` → `d2dlahvvis3czp.cloudfront.net` estão criados. `https://hermes-iris.talariasystems.com.br` responde 403 enquanto o bucket estiver vazio.
- **GitHub:** ambiente `producao` restrito à `main`, com o segredo `GEMINI_API_KEY` e as variáveis `BUCKET` e `AWS_ROLE_ARN`.
- **Ensaio local (22/12/2026):** o episódio de 22/12 foi montado com as vozes já geradas. Saíram 708 s, 8,5 MB, −16,4 LUFS, MP3 mono a 96 kbps.

## Próximo passo

1. Concluir a revisão das Tarefas 8 e 9, levar os workflows para a `main` e publicar o episódio de 22/12 pela automação: enviar a branch `episodio/2026-12-22` só com o arquivo do episódio.
2. **Tarefa 2, bloqueada:** criar a tarefa agendada de prova e a rotina diária. O agendador do Claude recusa com `github_token_missing`: falta ligar o GitHub ao Claude Code na web (Claude GitHub App no repositório e autorização em claude.ai/code). O conector do GitHub que aparece em Plugins não conta.

## Decisões tomadas em 22/12/2026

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
- **Alerta de gasto de US$ 5 por mês na AWS:** falta o Hivan dizer para qual e-mail.
- **Créditos do Gemini (Tarefa 9, Passo 2, do Hivan):** comprar o mínimo, deixar a recarga automática desligada e limitar a US$ 15 por mês. Sem isso, a voz depende do nível gratuito.
- **Hermes Agent** já existe como agente de IA. Usar sempre "Hermes & Íris" completo.
