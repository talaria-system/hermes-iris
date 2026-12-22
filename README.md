# Hermes & Íris

Podcast diário em português, gerado por IA. Hermes e Íris conversam sobre novidades de IA, mercado, ferramentas de trabalho, novas tecnologias e curiosidades. Cada episódio tem página própria, com texto, áudio e referências para se aprofundar.

Um projeto da [Talaria Systems](https://talariasystems.com.br/).

**Estado:** design aprovado, construção não iniciada.

## Como vai funcionar

```
Tarefa agendada no Claude  ->  episodio.json no GitHub
GitHub Actions             ->  valida, gera a voz no Gemini, monta MP3 e páginas
AWS (S3 + CloudFront)      ->  episódio no ar até as 6h, em dias úteis
```

## Documentos

- [Design da V1](docs/superpowers/specs/2026-12-22-hermes-iris-v1-design.md)
- [Plano de implementação](docs/superpowers/plans/2026-12-22-hermes-iris-v1.md)
- [Teste de voz](docs/teste-de-voz.md), a primeira tarefa do plano
- [Instruções para agentes](AGENTS.md)
