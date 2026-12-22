# Onde o projeto está

Atualizado em 22/12/2026, na passagem do chat para o VS Code. Complementa a spec e o plano. Onde houver diferença, vale o que está aqui, até os dois serem atualizados.

## Situação

- Design aprovado. Do plano, só a **Tarefa 1 (voz)** está em andamento.
- `prototipo/` é descartável e serve para ouvir o episódio. Já tem roteiro real, vinhetas e a chave do Gemini, que o Hivan colocou no `.env` da raiz do projeto.
- **A voz real funciona.** Em 22/12/2026, o Hivan gerou a abertura e o destaque 1 com Charon e Sulafat. Ele aprovou as vozes. Pediu menos espera entre palavras e falas, um pouco mais de velocidade e o mesmo ritmo do começo ao fim (a Íris acelerava na segunda parte). O montador corrige isso, e ele escolheu a versão suave, que é o padrão, para os dois apresentadores.
- **A skill `hermes-iris-roteiro`** (em `skill/hermes-iris-roteiro/`; para o Claude Code carregá-la sozinho, o Hivan precisa copiá-la para `.claude/skills/`) pesquisa, escreve o roteiro com as marcas de som e monta o áudio. `prototipo/ouvir.mjs` é uma cópia do montador dela.
- **Episódio inteiro ouvido em 22/12/2026.** O Hivan achou massante e robótico o destaque da lei de IA, e se perdeu no assunto. O bloco foi reescrito em torno de um exemplo (um programa que recusa um currículo) e a skill ganhou as seções "Um fio por bloco" e "Conversa, não leitura dividida". Falta ele ouvir a nova versão.
- Git ainda não iniciado. Nenhum código da V1 escrito.

## Próximo passo

Gerar de novo com o destaque 2 reescrito: dentro de `prototipo`, `node ouvir.mjs --tudo`. O áudio sai em `prototipo/saida/`. Só o bloco novo é cobrado.

- Erro 400: comparar o pedido feito em `pedirVoz` com a [documentação de voz](https://ai.google.dev/gemini-api/docs/speech-generation).
- Erro 429: limite do nível gratuito. O programa espera e tenta de novo; o que já saiu fica guardado.
- Erro 401 ou 403: chave. Nunca mostrar o conteúdo do `.env`.

O Hivan ainda vai avaliar, ouvindo: o destaque 2 reescrito, os outros blocos, o volume da trilha e se o ritmo se mantém no episódio inteiro. Se variar, testar um estilo curto e fixo por apresentador no roteiro: a documentação do Gemini recomenda isso, e hoje a abertura muda de estilo em quase toda fala. Exige gerar as vozes de novo.

## Decidido no chat e ainda fora do plano

- **Vinhetas:** saem de `prototipo/musica/Primary_Evidence.mp3`, 110 BPM, gerada no app do Gemini e aprovada pelo Hivan. `prototipo/vinhetas/gerar.py` faz os cortes, e `mixagem.json` guarda os encaixes. Reprovadas antes: lira ("asiático"), sintetizador ("toque de celular antigo") e bossa ("lounge de prédio"). A pasta `vinhetas-brasileira` pode ser apagada.
- **Mixagem:** a trilha da abertura continua a música no mesmo compasso, baixa sob as vozes. No encerramento, a trilha `cama-final` sobe depois da última fala e entra no final no início de um compasso. A Tarefa 5 deve preservar isso.
- **Marcas de som no roteiro:** `[vinheta: nome]` e `[trilha: nome]`, em linhas próprias, dizem o que toca e onde. O contrato do episódio (Tarefa 3) deve guardar essa ordem dentro de cada bloco, em vez de deduzir o som pelo tipo do bloco.
- **Ritmo da fala:** o Gemini entrega cerca de 169 palavras por minuto, com pausas longas e velocidade diferente em cada parte. O montador encurta as pausas e leva todas as partes a 7,25 sílabas por segundo (`ajustarRitmo`), o que dá cerca de 186 palavras por minuto. O plano supõe 150. Um episódio de 15 a 19 minutos pede de 2.800 a 3.500 palavras, mas não vale esticar bloco para chegar lá. A Tarefa 5 deve incluir esse ajuste e o novo cálculo de duração; o custo da voz continua calculado pelo ritmo do Gemini.
- **MP3 a 96 kbps:** a 64 kbps, a conversão levava os picos ao limite de volume.
- **Passagem entre notícias:** o Hivan achou os destaques 1 e 2 grudados. A vinheta agora toca quase inteira antes da voz, com pausa maior antes dela (3,7 s entre um destaque e outro). A primeira fala de cada bloco anuncia o novo assunto, sem citar o anterior, e quem abre não é quem fechou o bloco anterior; `--conferir` avisa. No piloto, as rápidas 2 e 5 e a curiosidade ainda abrem com a mesma voz que fechou o bloco anterior.
- **Regras do roteiro:** estão na skill, que é a base da Tarefa 10.
- **Encerramento fixo:** o Hivan aprovou o do piloto como padrão, com a frase "Até amanhã. E confira o que os seus agentes fizeram durante a noite." O texto está na skill. Só muda o dia do reencontro.
- **Fontes:** em 22/12/2026, The Verge e The Decoder não abriram para o Claude, e o Tecnoblog trouxe quase só ofertas e guias. Acrescentar Agência Brasil e fazer sempre uma busca própria por notícias do Brasil.

## Pendências

- **Direitos da música:** o Google não reivindica a propriedade, mas não achamos página que autorize claramente o uso comercial do que é gerado no app. Decidir antes de publicar o programa ou de incluir a música e os cortes no repositório público. Os sons dentro da skill também ficam fora do Git.
- **GitHub e Claude:** confirmar na Tarefa 2 que a tarefa agendada consegue gravar no repositório.
- **Hermes Agent** já existe como agente de IA. Usar sempre "Hermes & Íris" completo.
