import { test } from "node:test";
import assert from "node:assert/strict";
import { lerEpisodio } from "../src/episodio.ts";
import { lerConfig } from "../src/config.ts";
import { paginaEpisodio, paginaInicial, type Publicado } from "../src/paginas.ts";
import { exemplo } from "./apoio.ts";

const config = { ...lerConfig(), publico: true };
const pub = (o: Partial<Publicado> = {}): Publicado => ({
  data: "2026-01-15", titulo: "Título do dia", resumo: "Resumo do dia", segundos: 1260, bytes: 12_096_000,
  audio: "2026-01-15/audio-a1b2c3d4.mp3", conteudo: "a1b2c3d4e5f6", publicadoEm: "2026-01-15T09:00:00-03:00", ...o,
});
const pagina = (mexer?: (ep: any) => void, c = config) => {
  const j = exemplo(); mexer?.(j);
  const ep = lerEpisodio(j);
  return paginaEpisodio(ep, pub({ titulo: ep.titulo, resumo: ep.resumo }), c);
};

test("título com HTML aparece como texto", () => {
  const ruim = "<img src=x onerror=alert(1)>";
  const html = pagina((j) => { j.titulo = ruim; j.noticias[0].titulo = ruim; j.noticias[0].fontes[0].nome = ruim; });
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img src=x"));
  const inicial = paginaInicial([pub({ titulo: ruim, resumo: ruim })], config);
  assert.ok(inicial.includes("&lt;img") && !inicial.includes("<img src=x"));
});

test("aspas e símbolos no atributo não quebram a marcação", () => {
  const html = pagina((j) => { j.noticias[0].fontes[0].url = 'https://example.com/a?x="1"&y=<2>'; });
  assert.ok(!html.includes('x="1"'));
  assert.ok(html.includes("x=&quot;1&quot;&amp;y=&lt;2&gt;") || html.includes("x=%22"));
});

test("página traz player, resumo, por que importa, fontes, transcrição e aviso de IA", () => {
  const html = pagina();
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /<audio controls preload="none" src="\/2026-01-15\/audio-a1b2c3d4\.mp3">/);
  assert.ok(html.includes('<a href="/2026-01-15/audio-a1b2c3d4.mp3" download>'));
  assert.ok(html.includes("Por que importa"));
  assert.ok(html.includes("Quem usa IA em decisões precisa saber"));
  assert.match(html, /<a href="https:\/\/example\.com\/nimbo\/modelo-claro" rel="noopener noreferrer"/);
  assert.ok(html.includes("Transcrição"));
  assert.ok(html.includes("Bom dia! Hoje é quinta-feira"));
  assert.equal(html.match(/Texto e vozes gerados por inteligência artificial\. Confira as fontes\./g)?.length, 1);
  assert.match(html, /<header class="miolo cabecalho">\s*<a class="voltar" href="\/">/);
  assert.ok(html.includes("quinta-feira, 15 de janeiro de 2026"));
  assert.ok(html.includes("21 min"));
  assert.ok(html.includes('href="/"'));
  assert.ok(html.includes('href="#conteudo"') && html.includes('id="conteudo"'));
  assert.ok(html.includes("Hermes") && html.includes("Íris"));
});

test("páginas não mostram link para o feed, mas o anunciam aos apps", () => {
  for (const html of [pagina(), paginaInicial([pub()], config), paginaInicial([], config)]) {
    assert.doesNotMatch(html, /<a\b[^>]*href="\/feed\.xml"/);
    assert.doesNotMatch(html, /RSS<\/a>/);
    assert.match(html, /<link rel="alternate" type="application\/rss\+xml" title="Hermes &amp; Íris" href="\/feed\.xml">/);
  }
});

test("transcrição não mostra marcas de voz", () => {
  const html = pagina((j) => { j.abertura[2].texto += " <short pause> e |aham| ok"; });
  assert.ok(!html.includes("short pause") && !html.includes("&lt;short") && !html.includes("|aham|") && !html.includes("&lt;chuckle"));
  assert.ok(!html.includes("<chuckle>") && !html.includes("<laugh>"));
});

test("página informa as fontes que não abriram", () => {
  const html = pagina();
  assert.ok(html.includes("Portal Exemplo de Tecnologia"));
  assert.ok(html.includes("não abriu (erro 503)"));
  assert.ok(!pagina((j) => { j.fontesIndisponiveis = []; }).includes("não abriram"));
});

test("anúncio do fabricante é identificado", () => {
  const html = pagina();
  assert.equal(html.match(/Anúncio do fabricante/g)?.length, 3);
});

test("link que não é http ou https aparece como texto, sem href", () => {
  const ep = lerEpisodio(exemplo());
  ep.noticias[0].fontes[0].url = "javascript:alert(1)";
  const html = paginaEpisodio(ep, pub(), config);
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes("javascript:alert(1)"));
});

test("publico false inclui noindex; publico true não inclui", () => {
  const ep = lerEpisodio(exemplo());
  for (const f of [(c: typeof config) => paginaEpisodio(ep, pub(), c), (c: typeof config) => paginaInicial([pub()], c)]) {
    assert.ok(f({ ...config, publico: false }).includes('<meta name="robots" content="noindex, nofollow">'));
    assert.ok(!f({ ...config, publico: true }).includes("noindex"));
  }
});

test("metadados de prévia usam endereço absoluto", () => {
  const html = pagina();
  assert.ok(html.includes('<meta property="og:image" content="https://hermes-iris.talariasystems.com.br/previa.png">'));
  assert.ok(html.includes('<link rel="canonical" href="https://hermes-iris.talariasystems.com.br/2026-01-15/">'));
  assert.ok(html.includes('rel="alternate" type="application/rss+xml"'));
  assert.ok(html.includes('<link rel="stylesheet" href="/estilo.css">'));
  assert.ok(!/<script/i.test(html));
});

test("página inicial destaca o mais recente e lista só os anteriores", () => {
  const html = paginaInicial([pub({ data: "2026-01-14", titulo: "Antigo" }), pub({ data: "2026-01-16", titulo: "Novo" }), pub({ data: "2026-01-15", titulo: "Meio" })], config);
  const destaque = html.match(/<article class="destaque"[\s\S]*?<\/article>/)?.[0] ?? "";
  assert.ok(destaque.includes("Novo") && destaque.includes("Ouvir o episódio") && destaque.includes('href="/2026-01-16/"') && destaque.includes("21 min"));
  assert.match(html, /href="\/2026-01-16\/">[\s\S]*?Ouvir a última edição<\/a>/);
  assert.ok(html.includes("Notícias em áudio"));
  assert.ok(html.includes('src="/talaria-trajetorias.webp" alt=""'));
  assert.ok(!destaque.includes("Antigo") && !destaque.includes("Meio"));
  const anteriores = html.match(/<ol class="episodios"[\s\S]*?<\/ol>/)?.[0] ?? "";
  assert.ok(anteriores.includes("Meio") && anteriores.includes("Antigo") && !anteriores.includes("Novo"));
  assert.ok(anteriores.indexOf("Meio") < anteriores.indexOf("Antigo"));
});

test("página inicial com um só episódio não mostra a lista de anteriores", () => {
  const html = paginaInicial([pub()], config);
  assert.ok(html.includes('<article class="destaque"') && !html.includes("<ol") && !html.includes("Episódios anteriores"));
});

test("inicial e episódio usam o favicon da Talaria e a assinatura leva ao site da marca", () => {
  const html = paginaInicial([pub()], config);
  for (const tela of [html, pagina(), paginaInicial([], config)]) {
    assert.ok(tela.includes('<link rel="icon" href="/favicon.ico" sizes="any">'));
  }
  assert.match(html, /<a class="marca" href="https:\/\/talariasystems\.com\.br" aria-label="Talaria Systems, página inicial"><img src="\/talaria-assinatura-fundo-escuro\.svg" alt=""/);
  assert.ok(!html.includes('src="/capa.png"') && !html.includes('href="/capa.png"'));
});

test("página inicial sem episódios mostra um aviso e continua válida", () => {
  const html = paginaInicial([], config);
  assert.ok(html.includes("Ainda não há episódios"));
  assert.ok(!html.includes("Ouvir a última edição"));
  assert.match(html, /^<!doctype html>/);
  assert.ok(html.includes("</html>") && html.includes('<main id="conteudo"'));
});
