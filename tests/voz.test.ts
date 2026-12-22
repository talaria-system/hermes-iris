import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { partes, criarSintetizador, comCache, gerarBloco, type Sintetizar } from "../src/voz.ts";
import { lerConfig, type Config } from "../src/config.ts";
import type { Fala } from "../src/episodio.ts";

// Nenhum teste acessa a rede: o fetch é sempre falso.
const config: Config = { ...lerConfig(), modeloDeVoz: "gemini-3.8-flash-lite-tts", vozes: { hermes: "Charon", iris: "Sulafat" } };

/** WAV de silêncio, 24 kHz, mono, 16 bits, montado à mão. */
function wav(segundos: number): Buffer {
  const n = Math.round(segundos * 24000), b = Buffer.alloc(44 + 2 * n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * n, 40);
  return b;
}
const fala = (palavras: number, apresentador: Fala["apresentador"] = "hermes"): Fala => ({ apresentador, texto: Array(palavras).fill("palavra").join(" ") });
const semEspera = async () => {};
// 100 palavras a 168 por minuto: 35,7 s esperados; aceita de 19,93 s a 62,21 s.
const CEM = 36;

const pastas: string[] = [];
const pastaNova = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-iris-voz-")); pastas.push(p); return p; };
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });

function buscarFalso(respostas: (() => Response)[]) {
  const pedidos: { url: string; init: RequestInit }[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({ url: String(url), init: init ?? {} });
    return respostas[Math.min(pedidos.length, respostas.length) - 1]();
  }) as typeof fetch;
  return { buscar, pedidos, corpo: (i = 0) => JSON.parse(String(pedidos[i].init.body)) };
}
const comAudio = (...audios: Buffer[]) => () => new Response(JSON.stringify({
  steps: [{ type: "model_output", content: [{ type: "text", text: "pronto" }, ...audios.map((a) => ({ type: "audio", mime_type: "audio/wav", data: a.toString("base64") }))] }],
}));
const erro = (status: number, cabecalhos: Record<string, string> = {}) => () =>
  new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status, headers: cabecalhos });
/** Roda sem GEMINI_API_BASE, ou com o valor dado, e devolve o ambiente como estava. */
async function comBase<T>(valor: string | undefined, fn: () => Promise<T>): Promise<T> {
  const antes = process.env.GEMINI_API_BASE;
  if (valor === undefined) delete process.env.GEMINI_API_BASE; else process.env.GEMINI_API_BASE = valor;
  try { return await fn(); } finally { if (antes === undefined) delete process.env.GEMINI_API_BASE; else process.env.GEMINI_API_BASE = antes; }
}

test("partes respeita 300 palavras e não corta falas", () => {
  const falas = Array.from({ length: 10 }, (_, i) => fala(70, i % 2 ? "iris" : "hermes"));
  const p = partes(falas);
  assert.deepEqual(p.map((x) => x.length), [4, 4, 2]); // 4 × 70 = 280; a quinta passaria de 300
  assert.deepEqual(p.flat(), falas);
});

test("fala única acima do limite vira uma parte sozinha", () => {
  const falas = [fala(10), fala(400, "iris"), fala(10)];
  assert.deepEqual(partes(falas), [[falas[0]], [falas[1]], [falas[2]]]);
});

test("partes aceita outro limite", () => {
  const falas = [fala(10), fala(10), fala(10)];
  assert.deepEqual(partes(falas, 20).map((x) => x.length), [2, 1]);
});

test("tenta de novo e aceita na terceira vez", async () => {
  let chamadas = 0; const esperas: number[] = [], bom = wav(CEM);
  const sintetizar: Sintetizar = async () => { if (++chamadas < 3) throw new Error("conexão caiu"); return bom; };
  const saida = await gerarBloco([fala(100)], sintetizar, async (ms) => { esperas.push(ms); });
  assert.equal(chamadas, 3);
  assert.deepEqual(esperas, [2000, 8000]);
  assert.deepEqual(saida, [bom]);
});

test("desiste depois de 3 falhas", async () => {
  let chamadas = 0;
  await assert.rejects(gerarBloco([fala(100)], async () => { chamadas++; throw new Error("conexão caiu"); }, semEspera), /3 tentativas.*conexão caiu/);
  assert.equal(chamadas, 3);
});

test("áudio curto demais conta como falha", async () => {
  const respostas = [wav(1), wav(CEM)]; let chamadas = 0;
  const saida = await gerarBloco([fala(100)], async () => respostas[chamadas++], semEspera);
  assert.equal(chamadas, 2);
  assert.deepEqual(saida, [respostas[1]]);
  await assert.rejects(gerarBloco([fala(100)], async () => wav(1), semEspera), /duração/);
});

test("aceita a duração só perto do ritmo do Gemini", async () => {
  for (const [segundos, aceita] of [[19.8, false], [20.1, true], [62.0, true], [62.4, false]] as const) {
    let chamadas = 0;
    const tentativa = gerarBloco([fala(100)], async () => { chamadas++; return wav(segundos); }, semEspera);
    if (aceita) { await tentativa; assert.equal(chamadas, 1, `${segundos} s deveria passar`); }
    else { await assert.rejects(tentativa, /duração/, `${segundos} s deveria falhar`); assert.equal(chamadas, 3); }
  }
});

test("cada parte tem as suas tentativas e o erro diz qual falhou", async () => {
  let chamadas = 0;
  const sintetizar: Sintetizar = async (falas) => { chamadas++; if (falas[0].apresentador === "iris") throw new Error("conexão caiu"); return wav(80); };
  await assert.rejects(gerarBloco([fala(200), fala(200, "iris")], sintetizar, semEspera), /parte 2 de 2/);
  assert.equal(chamadas, 4);
});

test("monta o pedido de voz como o montador e devolve o último áudio", async () => {
  const primeiro = wav(0.5), ultimo = wav(1);
  const f = buscarFalso([comAudio(primeiro, ultimo)]);
  const falas: Fala[] = [{ apresentador: "hermes", texto: "Bom dia!", estilo: "animado" }, { apresentador: "iris", texto: "Oi, gente! <short pause> Tudo bem?" }];
  const audio = await comBase(undefined, () => criarSintetizador(config, "chave-de-teste", f.buscar)(falas));
  assert.deepEqual(audio, ultimo);
  assert.equal(f.pedidos.length, 1);
  assert.equal(f.pedidos[0].url, "https://generativelanguage.googleapis.com/v1beta/interactions");
  assert.equal(f.pedidos[0].init.method, "POST");
  assert.equal(new Headers(f.pedidos[0].init.headers).get("x-goog-api-key"), "chave-de-teste");
  assert.ok(f.pedidos[0].init.signal, "o pedido tem tempo limite");
  assert.deepEqual(f.corpo(), {
    model: "gemini-3.8-flash-lite-tts",
    input: [{ type: "user_input", content: [
      { type: "text", text: "Bom dia!", annotations: [{ type: "speech_metadata", speaker: "Hermes", style: "animado" }] },
      { type: "text", text: "Oi, gente! <short pause> Tudo bem?", annotations: [{ type: "speech_metadata", speaker: "Iris" }] },
    ] }],
    response_format: { type: "audio" },
    generation_config: { speech_config: { speakers: [{ speaker: "Hermes", voice: "Charon" }, { speaker: "Iris", voice: "Sulafat" }] } },
  });
});

test("bloco com um só apresentador usa uma única voz", async () => {
  const f = buscarFalso([comAudio(wav(1))]);
  await criarSintetizador(config, "k", f.buscar)([{ apresentador: "iris", texto: "Primeira.", estilo: "calma" }, { apresentador: "iris", texto: "Segunda." }]);
  const corpo = f.corpo();
  assert.deepEqual(corpo.generation_config, { speech_config: [{ voice: "Sulafat" }] });
  assert.deepEqual(corpo.input[0].content.map((c: { annotations: unknown }) => c.annotations), [
    [{ type: "speech_metadata", style: "calma" }],
    [{ type: "speech_metadata" }],
  ]);
});

test("usa o endereço de GEMINI_API_BASE quando existe", async () => {
  const f = buscarFalso([comAudio(wav(1))]);
  await comBase("http://127.0.0.1:9", () => criarSintetizador(config, "k", f.buscar)([fala(3)]));
  assert.equal(f.pedidos[0].url, "http://127.0.0.1:9/v1beta/interactions");
});

test("resposta sem áudio conta como falha", async () => {
  const f = buscarFalso([() => new Response(JSON.stringify({ steps: [{ type: "model_output", content: [] }] })), comAudio(wav(CEM))]);
  await gerarBloco([fala(100)], criarSintetizador(config, "k", f.buscar), semEspera);
  assert.equal(f.pedidos.length, 2);
});

test("limite de uso (429) espera o retry-after, até 60 s", async () => {
  const f = buscarFalso([erro(429, { "retry-after": "30" }), erro(429, { "retry-after": "120" }), comAudio(wav(CEM))]);
  const esperas: number[] = [];
  await gerarBloco([fala(100)], criarSintetizador(config, "k", f.buscar), async (ms) => { esperas.push(ms); });
  assert.deepEqual(esperas, [30_000, 60_000]);

  const g = buscarFalso([erro(429, { "retry-after": "1" }), comAudio(wav(CEM))]);
  const curtas: number[] = [];
  await gerarBloco([fala(100)], criarSintetizador(config, "k", g.buscar), async (ms) => { curtas.push(ms); });
  assert.deepEqual(curtas, [2000], "retry-after menor que o padrão: vale o padrão");
});

test("recusa do Gemini (400, 401, 402, 403, 404) falha na hora", async () => {
  for (const status of [400, 401, 402, 403, 404]) {
    const f = buscarFalso([erro(status), comAudio(wav(CEM))]);
    const esperas: number[] = [];
    await assert.rejects(gerarBloco([fala(100)], criarSintetizador(config, "k", f.buscar), async (ms) => { esperas.push(ms); }), new RegExp(`HTTP ${status}: API key not valid`));
    assert.equal(f.pedidos.length, 1, `status ${status} não tenta de novo`);
    assert.deepEqual(esperas, []);
  }
});

test("erro do servidor (500) tenta de novo", async () => {
  const f = buscarFalso([erro(500), comAudio(wav(CEM))]);
  await gerarBloco([fala(100)], criarSintetizador(config, "k", f.buscar), semEspera);
  assert.equal(f.pedidos.length, 2);
});

// Caso calculado à mão com a fórmula do montador: sha256 de
// ["gemini-3.8-flash-lite-tts",{"Hermes":"Charon","Íris":"Sulafat"},[{"quem":"Hermes","estilo":"animado","texto":"Bom dia! Eu sou o Hermes."},{"quem":"Íris","texto":"E eu sou a Íris."}]]
const FALAS_CONHECIDAS: Fala[] = [{ apresentador: "hermes", texto: "Bom dia! Eu sou o Hermes.", estilo: "animado" }, { apresentador: "iris", texto: "E eu sou a Íris." }];
const ID_CONHECIDO = "86b50d72bd543971";
// 11 palavras: 3,9 s esperados; aceita de 0,86 s a 8,18 s.

test("comCache grava a parte com o mesmo nome do montador e não pede de novo", async () => {
  const pasta = pastaNova(), audio = wav(3); let chamadas = 0;
  const sintetizar: Sintetizar = async () => { chamadas++; return audio; };
  assert.deepEqual(await comCache(sintetizar, pasta, config)(FALAS_CONHECIDAS), audio);
  assert.deepEqual(fs.readdirSync(pasta), [ID_CONHECIDO + ".wav"]);
  assert.deepEqual(await comCache(sintetizar, pasta, config)(FALAS_CONHECIDAS), audio);
  assert.equal(chamadas, 1);
});

test("comCache não guarda áudio recusado pela duração", async () => {
  const curto = wav(0.1), vazia = pastaNova();
  assert.deepEqual(await comCache(async () => curto, vazia, config)(FALAS_CONHECIDAS), curto, "devolve o áudio para gerarBloco recusar");
  assert.deepEqual(fs.readdirSync(vazia), []);

  const pasta = pastaNova(), respostas = [curto, wav(3)]; let chamadas = 0;
  const saida = await gerarBloco(FALAS_CONHECIDAS, comCache(async () => respostas[chamadas++], pasta, config), semEspera);
  assert.equal(chamadas, 2);
  assert.deepEqual(saida, [respostas[1]]);
  assert.deepEqual(fs.readFileSync(path.join(pasta, ID_CONHECIDO + ".wav")), respostas[1]);
});

test("comCache refaz a parte guardada com duração fora da faixa", async () => {
  const pasta = pastaNova(), novo = wav(3); let chamadas = 0;
  fs.writeFileSync(path.join(pasta, ID_CONHECIDO + ".wav"), wav(0.1));
  assert.deepEqual(await comCache(async () => { chamadas++; return novo; }, pasta, config)(FALAS_CONHECIDAS), novo);
  assert.equal(chamadas, 1);
  assert.deepEqual(fs.readFileSync(path.join(pasta, ID_CONHECIDO + ".wav")), novo);
});
