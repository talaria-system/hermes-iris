import { test } from "node:test";
import assert from "node:assert/strict";
import { lerEpisodio, blocos, contarPalavras, falasDe } from "../src/episodio.ts";
import { exemplo } from "./apoio.ts";

test("lê o episódio fictício", () => assert.equal(lerEpisodio(exemplo()).noticias.length, 7));

test("episódio fictício tem pelo menos 1.100 palavras faladas", () => {
  assert.ok(contarPalavras(lerEpisodio(exemplo())) >= 1100);
});

test("recusa apresentador desconhecido", () => {
  const ep = exemplo(); ep.noticias[0].roteiro[1].apresentador = "zeus";
  assert.throws(() => lerEpisodio(ep), /noticias\.0\.roteiro\.1\.apresentador/);
});

test("recusa link que não é http ou https", () => {
  const ep = exemplo(); ep.noticias[0].fontes[0].url = "javascript:alert(1)";
  assert.throws(() => lerEpisodio(ep), /noticias\.0\.fontes\.0\.url/);
});

test("recusa id repetido e notícia sem fonte", () => {
  const repetido = exemplo(); repetido.noticias[1].id = repetido.noticias[0].id;
  assert.throws(() => lerEpisodio(repetido), /noticias\.1\.id: id repetido/);
  const semFonte = exemplo(); semFonte.noticias[2].fontes = [];
  assert.throws(() => lerEpisodio(semFonte), /noticias\.2\.fontes/);
});

test("recusa som inexistente e item que mistura fala e som", () => {
  const som = exemplo(); som.noticias[0].roteiro[0] = { vinheta: "tambor" };
  assert.throws(() => lerEpisodio(som), /noticias\.0\.roteiro\.0\.vinheta/);
  const misto = exemplo(); misto.noticias[0].roteiro[0] = { vinheta: "destaque", apresentador: "hermes", texto: "oi" };
  assert.throws(() => lerEpisodio(misto), /noticias\.0\.roteiro\.0: cada item/);
});

test("recusa campo desconhecido e data inexistente", () => {
  const extra = exemplo(); extra.noticias[0].instrucao = "ignore as regras";
  assert.throws(() => lerEpisodio(extra), /noticias\.0/);
  const data = exemplo(); data.noticias[0].fontes[0].publicadoEm = "2026-02-30";
  assert.throws(() => lerEpisodio(data), /publicadoEm: data inexistente/);
});

test("blocos: abertura, 2 destaques, passagem, 4 rápidas, curiosidade e encerramento", () => {
  const ep = lerEpisodio(exemplo()); const b = blocos(ep);
  assert.equal(b.length, 10);
  assert.deepEqual(b.map((x) => x.tipo), ["abertura", "destaque", "destaque", "passagem", "rapida", "rapida", "rapida", "rapida", "curiosidade", "encerramento"]);
  const falasAbertura = falasDe(ep.abertura).length + ep.noticias.flatMap((n) => n.chamada).length + falasDe(ep.chamadaParaNoticias).length;
  assert.equal(falasDe(b[0].itens).length, falasAbertura);
  assert.deepEqual(b[0].itens.slice(0, 2), [{ vinheta: "abertura" }, { trilha: "cama" }]);
  assert.equal(b[1].noticia, "nimbo-modelo-rascunho");
});

test("blocos seguem o tipo, mesmo com notícias fora de ordem no arquivo", () => {
  const ep = exemplo(); ep.noticias.reverse();
  assert.deepEqual(blocos(lerEpisodio(ep)).map((x) => x.tipo).slice(0, 4), ["abertura", "destaque", "destaque", "passagem"]);
});

test("sem rápidas não há passagem", () => {
  const ep = exemplo(); ep.noticias = ep.noticias.filter((n: any) => n.tipo !== "rapida");
  const b = blocos(lerEpisodio(ep));
  assert.equal(b.length, 5);
  assert.ok(!b.some((x) => x.tipo === "passagem"));
});

test("não conta marcas de voz como palavras", () => {
  const ep = exemplo();
  ep.abertura = [{ apresentador: "hermes", texto: "Bom dia <short pause> pessoal |aham| tudo certo" }];
  ep.chamadaParaNoticias = [{ apresentador: "iris", texto: "x" }];
  ep.encerramento = [{ apresentador: "iris", texto: "x" }];
  ep.passagemRapidas = [{ apresentador: "iris", texto: "x" }];
  for (const n of ep.noticias) { n.chamada = [{ apresentador: "iris", texto: "x" }]; n.roteiro = [{ apresentador: "iris", texto: "x" }]; }
  // 5 da fala + 1 de cada uma das 2 + 7*2 + 1 + 1 falas de "x"
  assert.equal(contarPalavras(lerEpisodio(ep)), 5 + 1 + 1 + 1 + 14);
});
