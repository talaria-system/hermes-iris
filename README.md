# Hermes & Íris

Podcast em português, gerado por IA, com uma edição por dia útil. Hermes e Íris conversam sobre inteligência artificial, ferramentas de trabalho, mercado, tecnologia no Brasil e curiosidades. Cada episódio tem página própria, com áudio, resumo das notícias, transcrição e links para as fontes.

Um projeto da [Talaria Systems](https://talariasystems.com.br/).

## Ouvir

- **No site:** https://hermes-iris.talariasystems.com.br
- **Em um app de podcast:** adicione o endereço `https://hermes-iris.talariasystems.com.br/feed.xml` em um app que aceite assinar por URL, como Pocket Casts, Overcast, AntennaPod ou Apple Podcasts. O programa ainda não está nos diretórios do Apple Podcasts nem do Spotify.

**Estado:** no ar desde 22/12/2026, em período de ensaio. Enquanto `"publico"` for `false` em [config/programa.json](config/programa.json), as páginas ficam fora dos buscadores e o feed pede para não ser listado em diretórios.

## Como funciona

```
5h30   Rotina agendada no Claude   pesquisa as fontes, abre cada matéria, escreve o roteiro
                                   e grava episodios/AAAA-MM-DD/episodio.json em uma branch
       GitHub Actions: receber     valida o arquivo
       GitHub Actions: publicar    gera as vozes no Gemini e monta o MP3, as páginas e o feed;
                                   espera as 5h59
5h59   GitHub Actions: publicar    envia para a AWS e grava o episódio na main
       S3 + CloudFront             episódio no ar em menos de 1 minuto
```

- Toda notícia precisa de fonte com link e data. A validação tira do episódio a notícia com link quebrado ou data fora da janela, e não publica se sobrar pouco.
- Se a rotina atrasar e o episódio ficar pronto depois das 5h59, ele sai na hora.
- O workflow `vigia` avisa às 5h59 se o episódio do dia não chegou e às 6h30 se não foi publicado.
- O workflow `retirar` tira um episódio do ar ou o publica de novo.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| [config/](config/) | Nome, descrição, fontes, vozes e a chave `publico` |
| [rotina/](rotina/) | Instruções que a rotina diária do Claude segue |
| [skill/](skill/) | Skill que pesquisa as notícias e escreve o roteiro |
| [episodios/](episodios/) | Um `episodio.json` por edição publicada |
| [src/](src/) | Validação, voz, áudio, páginas, feed e publicação. [src/cli.ts](src/cli.ts) é a linha de comando usada pelos workflows |
| [site/](site/) | Estilo, fontes e imagens das páginas |
| [infra/](infra/) | Pilha do CloudFormation: bucket S3 privado e CloudFront |
| [.github/workflows/](.github/workflows/) | `receber`, `publicar`, `retirar`, `vigia` e `testes` |
| [tests/](tests/) | Testes automatizados |

## Rodar localmente

Precisa do Node 24 ou mais novo e do `ffmpeg`, usado na montagem do áudio.

```
npm ci
npm test
npm run tipos
node src/cli.ts validar exemplos/episodio-ficticio.json --sem-rede
```

`node src/cli.ts publicar <arquivo> --pasta saida` monta o episódio em uma pasta local, sem enviar para a AWS. Ele precisa de uma chave do Gemini em `GEMINI_API_KEY`, que gera custo, e das vinhetas, que não ficam no repositório.

## Documentos

- [Onde o projeto está](docs/estado.md)
- [Design da V1](docs/superpowers/specs/2026-12-22-hermes-iris-v1-design.md)
- [Plano de implementação](docs/superpowers/plans/2026-12-22-hermes-iris-v1.md)
- [Infraestrutura e automação](docs/infra.md)
- [Decisões registradas](docs/decisoes/)
- [Teste de voz](docs/teste-de-voz.md)
- [Instruções para agentes](AGENTS.md)

## Licença

[Apache 2.0](LICENSE).
