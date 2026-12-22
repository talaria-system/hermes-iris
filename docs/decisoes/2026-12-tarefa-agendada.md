# Decisão: tarefa agendada do Claude (Tarefa 2)

Data: 22/12/2026. Prova feita com uma tarefa agendada única do Claude Code na nuvem, no repositório `talaria-system/hermes-iris`, com o modelo Sonnet e sem conectores.

## O que precisou ser configurado

- **GitHub ligado ao Claude:**
  - na organização Team "Talaria Systems" do claude.ai, em Organization settings > Git providers;
  - o app Claude instalado na organização `talaria-system` do GitHub.
- **Conta do Claude:** a tarefa tem de ser criada pela mesma organização do claude.ai em que o GitHub está ligado. Pela conta Pro pessoal, o agendador recusava com `github_token_missing`.
- **Ambiente próprio, `hermes-iris`, com acesso total à rede.** O ambiente "Default" só libera alguns domínios: na primeira prova, nenhuma matéria nem feed abriu. O ambiente é criado na edição de uma tarefa agendada (Cloud environment > Add cloud environment), com Network access em Full, sem segredos e sem variáveis.

## Resultado

| | 1ª prova (Default) | 2ª prova (`hermes-iris`) |
|---|---|---|
| Duração | 38 s | 42 s |
| Clonar o repositório e dar push numa branch fora de `claude/` | Sim | Sim |
| Busca na web | Sim | Sim |
| Abrir a matéria | Não | Sim: The Decoder, 22/12/2026 |
| openai.com/news/rss.xml | Não | Sim |
| tecnoblog.net/feed | Não | Não (403: o site bloqueia robôs) |
| aws.amazon.com/about-aws/whats-new/recent/feed/ | Não | Sim |
| the-decoder.com/feed/ | Não | Sim |
| `node -v` | v22.24.0 | v22.24.0 |
| `npm ping` | Sim | Sim |

Nenhuma das execuções pediu aprovação. O push sai em nome do app Claude, o que dispara os workflows do GitHub normalmente.

## Consequências

- O ambiente da nuvem tem Node 22. A rotina diária roda o validador com `npx -y -p node@24`, e o `npm` funciona.
- O Tecnoblog e o TechCrunch respondem 403 a robôs, mas os links funcionam para quem lê. O validador trata 403 como aviso e mantém a notícia (`src/validacao.ts`). Só 404, 410 e domínio inexistente a removem. Como a rotina não consegue abrir essas matérias, ela não deve afirmar nada que só elas sustentem.
- A rotina diária ficou às 4h17 de São Paulo, em dias úteis, com o modelo Opus, sem conectores e no ambiente `hermes-iris`. A prova levou menos de 1 minuto, mas a rotina pesquisa e escreve o episódio inteiro. Com a publicação (cerca de 3 minutos), o episódio deve estar no ar bem antes das 6h. O tempo real será medido na primeira execução, em 23/12/2026.
