import { test } from "node:test";
import assert from "node:assert/strict";
import { lerEpisodio, blocos, contarPalavras, falasDe } from "../src/episodio.ts";
import type { Episodio } from "../src/episodio.ts";
import { validar, verificarLink } from "../src/validacao.ts";
import type { SituacaoLink, VerificarLink } from "../src/validacao.ts";
import { exemplo } from "./apoio.ts";

const todosOk: VerificarLink = async () => "ok";
/** Verificador falso: as URLs listadas têm a situação dada; as demais estão ok. */
const com = (situacoes: Record<string, SituacaoLink>): VerificarLink => async (url) => situacoes[url] ?? "ok";
// O exemplo tem pouco mais de 1.000 palavras; o enchimento evita que remover notícias o deixe curto demais.
const ENCHIMENTO = " palavra".repeat(300);
const episodio = (alterar?: (ep: any) => void): Episodio => {
  const ep = exemplo();
  for (const fala of ep.encerramento.filter((i: any) => i.texto).slice(-2)) fala.texto += ENCHIMENTO;
  alterar?.(ep);
  return lerEpisodio(ep);
};
const noticia = (ep: Episodio, id: string) => ep.noticias.find((n) => n.id === id)!;
const url = (ep: Episodio, id: string, i = 0) => noticia(ep, id).fontes[i]!.url;
/** Ajusta as falas para o episódio ter exatamente `alvo` palavras. */
function comPalavras(ep: Episodio, alvo: number): Episodio {
  const falas = blocos(ep).flatMap((b) => falasDe(b.itens));
  falas.forEach((f, i) => { f.texto = i === 0 ? Array(alvo).fill("palavra").join(" ") : "..."; });
  assert.equal(contarPalavras(ep), alvo);
  return ep;
}

test("episódio íntegro passa sem mudanças", async () => {
  const ep = episodio();
  const r = await validar(ep, todosOk);
  assert.ok(r.publicavel);
  assert.deepEqual(r.episodio, ep);
  assert.deepEqual(r.relatorio.removidas, []);
  assert.deepEqual(r.relatorio.avisos, []);
  assert.equal(r.relatorio.palavras, contarPalavras(ep));
});

test("não altera o episódio recebido", async () => {
  const ep = episodio();
  const antes = structuredClone(ep);
  await validar(ep, com({ [url(ep, "pyxis-painel-compartilhado")]: "inexistente" }));
  assert.deepEqual(ep, antes);
});

test("remove a notícia cuja única fonte não existe", async () => {
  const ep = episodio();
  const alvo = noticia(ep, "ferrovia-compra-trilho");
  const r = await validar(ep, com({ [url(ep, alvo.id)]: "inexistente" }));
  assert.ok(r.publicavel);
  assert.equal(r.episodio.noticias.length, 6);
  assert.equal(r.relatorio.removidas.length, 1);
  assert.equal(r.relatorio.removidas[0]!.id, alvo.id);
  assert.match(r.relatorio.removidas[0]!.motivo, /fonte/);
  assert.ok(!r.episodio.noticias.some((n) => n.id === alvo.id));
});

test("mantém a notícia quando outra fonte dela existe", async () => {
  const ep = episodio();
  const alvo = noticia(ep, "nimbo-modelo-rascunho");
  assert.equal(alvo.fontes.length, 2);
  const r = await validar(ep, com({ [alvo.fontes[0]!.url]: "inexistente" }));
  assert.ok(r.publicavel);
  assert.equal(r.episodio.noticias.length, 7);
  assert.deepEqual(noticia(r.episodio, alvo.id).fontes, [alvo.fontes[1]]);
  assert.deepEqual(r.relatorio.removidas, []);
});

test("link bloqueado para robôs mantém a notícia e gera aviso", async () => {
  const ep = episodio();
  const alvo = noticia(ep, "jandaia-modelo-aberto");
  const r = await validar(ep, com({ [url(ep, alvo.id)]: "aviso" }));
  assert.ok(r.publicavel);
  assert.equal(r.episodio.noticias.length, 7);
  assert.equal(r.relatorio.avisos.length, 1);
  assert.ok(r.relatorio.avisos[0]!.includes(alvo.id));
  assert.ok(r.relatorio.avisos[0]!.includes(url(ep, alvo.id)));
});

test("remove notícia fora da janela e aceita a véspera do início", async () => {
  // janela: 14/01 a 15/01; a véspera do início (13/01) vale, 12/01 não.
  const vespera = await validar(episodio((e) => { e.noticias[3].fontes[0].publicadoEm = "2026-01-13"; }), todosOk);
  assert.ok(vespera.publicavel);
  assert.equal(vespera.episodio.noticias.length, 7);

  const antes = episodio((e) => { e.noticias[3].fontes[0].publicadoEm = "2026-01-12"; });
  const velha = await validar(antes, todosOk);
  assert.ok(velha.publicavel);
  assert.equal(velha.episodio.noticias.length, 6);
  assert.equal(velha.relatorio.removidas[0]!.id, antes.noticias[3]!.id);
  assert.match(velha.relatorio.removidas[0]!.motivo, /janela/);

  const depois = await validar(episodio((e) => { e.noticias[3].fontes[0].publicadoEm = "2026-01-16"; }), todosOk);
  assert.ok(depois.publicavel);
  assert.equal(depois.relatorio.removidas.length, 1);
  const fimDoDia = await validar(episodio((e) => { e.noticias[3].fontes[0].publicadoEm = "2026-01-15"; }), todosOk);
  assert.ok(fimDoDia.publicavel);
  assert.equal(fimDoDia.relatorio.removidas.length, 0);
});

test("a data só conta em fonte que existe", async () => {
  // a única fonte no prazo não existe; a que sobra é antiga demais
  const ep = episodio((e) => { e.noticias[0].fontes[1].publicadoEm = "2026-01-01"; });
  const r = await validar(ep, com({ [ep.noticias[0]!.fontes[0]!.url]: "inexistente" }));
  assert.ok(r.publicavel);
  assert.equal(r.relatorio.removidas[0]!.id, ep.noticias[0]!.id);
});

test("aceita ferramenta de 7 dias e remove a de 8", async () => {
  const sete = await validar(episodio((e) => { e.noticias[2].fontes[0].publicadoEm = "2026-01-08"; }), todosOk);
  assert.ok(sete.publicavel);
  assert.equal(sete.relatorio.removidas.length, 0);

  const oito = episodio((e) => { e.noticias[2].fontes[0].publicadoEm = "2026-01-07"; });
  const r = await validar(oito, todosOk);
  assert.ok(r.publicavel);
  assert.deepEqual(r.relatorio.removidas.map((x) => x.id), [oito.noticias[2]!.id]);

  // a folga de 7 dias é só das ferramentas
  const outra = await validar(episodio((e) => { e.noticias[3].fontes[0].publicadoEm = "2026-01-08"; }), todosOk);
  assert.ok(outra.publicavel);
  assert.equal(outra.relatorio.removidas.length, 1);
});

test("título e resumo não citam notícia removida", async () => {
  const ep = episodio();
  const primeiro = ep.noticias[0]!;
  const r = await validar(ep, com({ [primeiro.fontes[0]!.url]: "inexistente", [primeiro.fontes[1]!.url]: "inexistente" }));
  assert.ok(r.publicavel);
  assert.ok(!r.episodio.titulo.includes(primeiro.titulo));
  assert.ok(!r.episodio.resumo.includes(primeiro.titulo));
  assert.equal(r.episodio.titulo, ep.noticias[1]!.titulo);
  assert.equal(r.episodio.resumo, ep.noticias.slice(1).map((n) => n.titulo).join("; "));
});

test("título junta os destaques que sobram com ' e '", async () => {
  const ep = episodio();
  const r = await validar(ep, com({ [url(ep, "ferrovia-compra-trilho")]: "inexistente" }));
  assert.ok(r.publicavel);
  assert.equal(r.episodio.titulo, `${ep.noticias[0]!.titulo} e ${ep.noticias[1]!.titulo}`);
});

test("sem destaque restante, o título é o da primeira notícia", async () => {
  const ep = episodio();
  const ruins = Object.fromEntries(ep.noticias.slice(0, 2).flatMap((n) => n.fontes.map((f) => [f.url, "inexistente" as const])));
  const r = await validar(ep, com(ruins));
  assert.ok(r.publicavel);
  assert.equal(r.episodio.titulo, ep.noticias[2]!.titulo);
});

test("chamada da notícia removida some da abertura", async () => {
  const ep = episodio();
  const alvo = noticia(ep, "cervo-dados-energia");
  const antes = falasDe(blocos(ep)[0]!.itens).map((f) => f.texto);
  assert.ok(alvo.chamada.every((f) => antes.includes(f.texto)));
  const r = await validar(ep, com({ [url(ep, alvo.id)]: "inexistente" }));
  assert.ok(r.publicavel);
  const depois = falasDe(blocos(r.episodio)[0]!.itens).map((f) => f.texto);
  assert.ok(alvo.chamada.every((f) => !depois.includes(f.texto)));
  assert.equal(depois.length, antes.length - alvo.chamada.length);
});

test("a passagem das rápidas some quando não sobra rápida", async () => {
  const ep = episodio();
  const ruins = Object.fromEntries(ep.noticias.filter((n) => n.tipo === "rapida").flatMap((n) => n.fontes.map((f) => [f.url, "inexistente" as const])));
  const r = await validar(ep, com(ruins));
  assert.ok(r.publicavel);
  assert.ok(!blocos(r.episodio).some((b) => b.tipo === "passagem"));
  assert.doesNotThrow(() => lerEpisodio(r.episodio));
});

test("verifica cada URL distinta uma vez e no máximo 5 ao mesmo tempo", async () => {
  const ep = episodio((e) => { e.noticias[1].fontes[0].url = e.noticias[0].fontes[0].url; });
  const chamadas: string[] = [];
  let ativas = 0, pico = 0;
  const verificar: VerificarLink = async (u) => {
    chamadas.push(u); ativas++; pico = Math.max(pico, ativas);
    await new Promise((r) => setTimeout(r, 5));
    ativas--; return "ok";
  };
  await validar(ep, verificar);
  assert.equal(chamadas.length, new Set(chamadas).size);
  assert.equal(chamadas.length, new Set(ep.noticias.flatMap((n) => n.fontes.map((f) => f.url))).size);
  assert.ok(pico > 1 && pico <= 5, `pico de ${pico}`);
});

test("não publica com 2 notícias, 999 palavras ou 3701 palavras", async () => {
  const duas = episodio((e) => { e.noticias = e.noticias.slice(0, 2); });
  const r2 = await validar(comPalavras(duas, 1500), todosOk);
  assert.equal(r2.publicavel, false);
  assert.match((r2 as { motivo: string }).motivo, /notícias/);

  const poucas = await validar(comPalavras(episodio(), 999), todosOk);
  assert.equal(poucas.publicavel, false);
  assert.match((poucas as { motivo: string }).motivo, /999/);
  assert.equal(poucas.relatorio.palavras, 999);

  const muitas = await validar(comPalavras(episodio(), 3701), todosOk);
  assert.equal(muitas.publicavel, false);
  assert.match((muitas as { motivo: string }).motivo, /3701|3\.701/);

  for (const alvo of [1000, 3700]) assert.equal((await validar(comPalavras(episodio(), alvo), todosOk)).publicavel, true);
});

test("a contagem de notícias vale depois das remoções", async () => {
  const ep = episodio();
  const ruins = Object.fromEntries(ep.noticias.slice(0, 5).flatMap((n) => n.fontes.map((f) => [f.url, "inexistente" as const])));
  const r = await validar(ep, com(ruins));
  assert.equal(r.publicavel, false);
  assert.equal(r.relatorio.removidas.length, 5);
});

// verificarLink: fetch falso, sem rede
const resposta = (status: number) => {
  let cancelado = false;
  const res = { status, ok: status >= 200 && status < 300, body: { cancel: async () => { cancelado = true; } } };
  return { res: res as unknown as Response, cancelado: () => cancelado };
};
const buscaCom = (status: number): typeof fetch => async () => resposta(status).res;

test("verificarLink traduz 200, 404, 410, 403, 429, 500, ENOTFOUND e demora", async () => {
  const esperado: [number, SituacaoLink][] = [[200, "ok"], [404, "inexistente"], [410, "inexistente"], [403, "aviso"], [401, "aviso"], [429, "aviso"], [500, "aviso"], [503, "aviso"], [400, "aviso"]];
  for (const [status, situacao] of esperado) assert.equal(await verificarLink("https://exemplo.com.br/a", buscaCom(status)), situacao, `status ${status}`);

  const semDominio: typeof fetch = async () => { throw new TypeError("fetch failed", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }) }); };
  assert.equal(await verificarLink("https://nao-existe.example", semDominio), "inexistente");

  const demorou: typeof fetch = async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };
  assert.equal(await verificarLink("https://lento.example", demorou), "aviso");
  const recusou: typeof fetch = async () => { throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }); };
  assert.equal(await verificarLink("https://cai.example", recusou), "aviso");
});

test("verificarLink usa GET com redirecionamento, tempo limite de 15 s e cancela o corpo", async () => {
  let init: RequestInit | undefined;
  const r = resposta(200);
  const buscar: typeof fetch = async (_url, opcoes) => { init = opcoes; return r.res; };
  await verificarLink("https://exemplo.com.br/a", buscar);
  assert.equal(init?.method ?? "GET", "GET");
  assert.equal(init?.redirect, "follow");
  assert.ok(init?.signal instanceof AbortSignal);
  assert.ok(new Headers(init?.headers).get("user-agent"));
  assert.ok(r.cancelado());
});
