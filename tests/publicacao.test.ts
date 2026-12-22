import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { emPasta, type Armazenamento } from "../src/armazenamento.ts";
import { lerConfig } from "../src/config.ts";
import { lerEpisodio } from "../src/episodio.ts";
import { publicar, retirar, type Dependencias } from "../src/publicacao.ts";
import type { Publicado } from "../src/paginas.ts";
import type { Sintetizar } from "../src/voz.ts";
import { exemplo } from "./apoio.ts";

// Nenhum teste acessa a rede, o Gemini ou a AWS.
const config = { ...lerConfig(), publico: true };
const pastas: string[] = [];
const pastaNova = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-iris-pub-")); pastas.push(p); return p; };
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });

/** Armazenamento em memória que registra cada operação. */
function memoria() {
  const arquivos = new Map<string, { conteudo: Buffer; tipo: string; cache: string }>();
  const log: string[] = [];
  const a: Armazenamento = {
    async ler(c) { return arquivos.get(c)?.conteudo ?? null; },
    async enviar(c, conteudo, tipo, cache) { log.push(`enviar ${c}`); arquivos.set(c, { conteudo, tipo, cache }); },
    async remover(c) { log.push(`remover ${c}`); arquivos.delete(c); },
  };
  return { a, arquivos, log };
}

let chamadasDeAudio = 0;
const gerarAudioFalso: Dependencias["gerarAudio"] = async (_ep, _s, _v, saida) => {
  chamadasDeAudio++;
  fs.writeFileSync(saida, Buffer.from("mp3 de mentira " + chamadasDeAudio));
  return { segundos: 600.4, bytes: 18 };
};
const semVoz: Sintetizar = async () => { throw new Error("a voz não devia ser chamada"); };
const deps = (a: Armazenamento, o: Partial<Dependencias> = {}): Dependencias => ({
  armazenamento: a, sintetizar: semVoz, verificar: async () => "ok", config,
  agora: () => new Date("2026-12-22T09:00:00Z"), pastaVinhetas: "", gerarAudio: gerarAudioFalso, ...o,
});
const episodio = (mexer?: (j: any) => void) => { const j = exemplo(); mexer?.(j); return lerEpisodio(j); };
const lerIndice = (m: ReturnType<typeof memoria>): Publicado[] => JSON.parse(m.arquivos.get("indice.json")!.conteudo.toString());

test("primeiro episódio cria índice, página, áudio, página inicial e feed", async () => {
  const m = memoria();
  const ep = episodio();
  const { publicado, relatorio } = await publicar(ep, deps(m.a));
  assert.ok(relatorio.palavras > 1000);
  assert.match(publicado.audio, new RegExp(`^${ep.data}/audio-[0-9a-f]{8}\\.mp3$`));
  assert.ok(publicado.conteudo.startsWith(publicado.audio.slice(-12, -4)));
  assert.equal(publicado.publicadoEm, "2026-12-22T09:00:00.000Z");
  for (const c of ["estilo.css", "icone.png", "capa.png", "previa.png", publicado.audio, `${ep.data}/index.html`, "indice.json", "index.html", "feed.xml"]) {
    assert.ok(m.arquivos.has(c), `falta ${c}`);
  }
  assert.deepEqual(lerIndice(m).map((p) => p.data), [ep.data]);
  assert.ok(m.arquivos.get("feed.xml")!.conteudo.toString().includes(publicado.audio));
});

test("tipos e cache de cada arquivo", async () => {
  const m = memoria();
  const { publicado } = await publicar(episodio(), deps(m.a));
  const de = (c: string) => m.arquivos.get(c)!;
  assert.deepEqual([de(publicado.audio).tipo, de(publicado.audio).cache], ["audio/mpeg", "public, max-age=31536000, immutable"]);
  assert.deepEqual([de("feed.xml").tipo, de("feed.xml").cache], ["application/rss+xml; charset=utf-8", "public, max-age=60"]);
  assert.equal(de("indice.json").tipo, "application/json; charset=utf-8");
  assert.equal(de("index.html").tipo, "text/html; charset=utf-8");
  assert.equal(de("estilo.css").tipo, "text/css; charset=utf-8");
  assert.equal(de("fontes/dm-sans.woff2").tipo, "font/woff2");
  assert.equal(de("fontes/michroma.woff2").tipo, "font/woff2");
  assert.equal(de("talaria-assinatura-fundo-escuro.svg").tipo, "image/svg+xml");
  assert.equal(de("talaria-trajetorias.webp").tipo, "image/webp");
  assert.equal(de("favicon.ico").tipo, "image/vnd.microsoft.icon");
  assert.equal(de("capa.png").tipo, "image/png");
  assert.equal(de("capa.png").cache, "public, max-age=60");
});

test("o áudio é enviado antes da página e o feed por último", async () => {
  const m = memoria();
  const { publicado } = await publicar(episodio(), deps(m.a));
  const data = publicado.data;
  assert.deepEqual(m.log, [
    "fontes/dm-sans.woff2", "fontes/michroma.woff2", "talaria-assinatura-fundo-escuro.svg", "talaria-trajetorias.webp",
    "estilo.css", "favicon.ico", "icone.png", "capa.png", "previa.png", publicado.audio, `${data}/index.html`, "indice.json", "index.html", "feed.xml",
  ].map((c) => `enviar ${c}`));
});

test("publicar duas vezes não duplica nem chama a voz de novo", async () => {
  const m = memoria();
  const antes = chamadasDeAudio;
  const primeira = await publicar(episodio(), deps(m.a));
  const segunda = await publicar(episodio(), deps(m.a, { agora: () => new Date("2027-01-01T00:00:00Z") }));
  assert.equal(chamadasDeAudio - antes, 1);
  assert.equal(lerIndice(m).length, 1);
  assert.equal(segunda.publicado.publicadoEm, primeira.publicado.publicadoEm);
  assert.ok(m.log.slice(m.log.indexOf("enviar feed.xml") + 1).includes("enviar feed.xml"), "refez o feed");
  assert.equal(m.log.filter((l) => l.endsWith(".mp3")).length, 1);
});

test("conteúdo diferente na mesma data exige forcar e remove o áudio antigo", async () => {
  const m = memoria();
  const primeira = await publicar(episodio(), deps(m.a));
  const outro = episodio((j) => { j.titulo = "Outro título do mesmo dia"; });
  await assert.rejects(publicar(outro, deps(m.a)), /--forcar/);
  assert.equal(lerIndice(m)[0].conteudo, primeira.publicado.conteudo);
  const forcada = await publicar(outro, deps(m.a), { forcar: true });
  assert.notEqual(forcada.publicado.audio, primeira.publicado.audio);
  assert.ok(!m.arquivos.has(primeira.publicado.audio));
  assert.ok(m.arquivos.has(forcada.publicado.audio));
  assert.equal(lerIndice(m).length, 1);
  assert.equal(lerIndice(m)[0].titulo, "Outro título do mesmo dia");
});

test("falha na voz não envia nada", async () => {
  const m = memoria();
  const falha: Dependencias["gerarAudio"] = async () => { throw new Error("Encerramento: a voz caiu"); };
  await assert.rejects(publicar(episodio(), deps(m.a, { gerarAudio: falha })), /a voz caiu/);
  assert.deepEqual(m.log, []);
});

test("episódio não publicável não envia nada nem gera voz", async () => {
  const m = memoria();
  const antes = chamadasDeAudio;
  await assert.rejects(publicar(episodio(), deps(m.a, { verificar: async () => "inexistente" })), (e: any) => /notícias|fonte/.test(e.message) && e.relatorio.removidas.length > 0);
  assert.deepEqual(m.log, []);
  assert.equal(chamadasDeAudio, antes);
});

test("os episódios ficam do mais novo ao mais antigo, sem datas repetidas", async () => {
  const m = memoria();
  await publicar(episodio((j) => { j.data = "2026-12-23"; }), deps(m.a));
  await publicar(episodio((j) => { j.data = "2026-12-22"; }), deps(m.a));
  await publicar(episodio((j) => { j.data = "2026-12-24"; }), deps(m.a));
  assert.deepEqual(lerIndice(m).map((p) => p.data), ["2026-12-24", "2026-12-23", "2026-12-22"]);
});

test("retirar o único episódio deixa página inicial e feed vazios válidos", async () => {
  const m = memoria();
  const { publicado } = await publicar(episodio(), deps(m.a));
  m.log.length = 0;
  await retirar(publicado.data, deps(m.a));
  assert.deepEqual(m.log, ["enviar indice.json", "enviar index.html", "enviar feed.xml", `remover ${publicado.data}/index.html`, `remover ${publicado.audio}`]);
  assert.deepEqual(lerIndice(m), []);
  assert.ok(!m.arquivos.has(publicado.audio) && !m.arquivos.has(`${publicado.data}/index.html`));
  const feed = m.arquivos.get("feed.xml")!.conteudo.toString();
  assert.ok(feed.startsWith("<?xml") && feed.includes("</rss>") && !feed.includes("<item>"));
  assert.ok(m.arquivos.get("index.html")!.conteudo.toString().includes("</html>"));
});

test("retirar data inexistente informa e falha", async () => {
  const m = memoria();
  await assert.rejects(retirar("2026-01-01", deps(m.a)), /não há episódio de 2026-01-01 no ar/);
  assert.deepEqual(m.log, []);
});

test("emPasta lê null para arquivo inexistente, grava, remove e recusa sair da pasta", async () => {
  const raiz = pastaNova();
  const a = emPasta(raiz);
  assert.equal(await a.ler("x/y.txt"), null);
  await a.enviar("x/y.txt", Buffer.from("oi"), "text/plain", "public");
  assert.equal((await a.ler("x/y.txt"))!.toString(), "oi");
  await a.remover("x/y.txt");
  await a.remover("x/y.txt");
  assert.equal(await a.ler("x/y.txt"), null);
  await assert.rejects(a.ler("../fora.txt"), /fora da pasta/);
});

test("caminho real: episódio fictício com voz falsa e vinhetas sintéticas gera MP3 de verdade", async () => {
  const vinhetas = pastaNova();
  const HZ = 24000;
  const wav = (s: number, hz: number) => {
    const n = Math.round(s * HZ), b = Buffer.alloc(44 + 2 * n);
    b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(HZ, 24); b.writeUInt32LE(2 * HZ, 28);
    b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * n, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(0.3 * 32767 * Math.sin(2 * Math.PI * hz * i / HZ)), 44 + 2 * i);
    return b;
  };
  const dur = { abertura: 3, destaque: 1.5, rapida: 0.8, curiosidade: 1.2, encerramento: 2.5, cama: 4, "cama-final": 3 };
  Object.entries(dur).forEach(([nome, s], k) => fs.writeFileSync(path.join(vinhetas, nome + ".wav"), wav(s, 330 + 110 * k)));
  fs.writeFileSync(path.join(vinhetas, "mixagem.json"), JSON.stringify({
    origem: "senoides de teste", compasso: 2.1818181818181817, sobraAbertura: 0.9, cama: 0.2, camaFinal: 0.36,
    sobrepoe: { destaque: 0.2, rapida: 0.15, curiosidade: 0.3 },
  }));
  const voz: Sintetizar = async (falas) => {
    const palavras = falas.reduce((n, f) => n + f.texto.split(/\s+/).length, 0);
    return wav(Math.max(1, palavras / 168 * 60), 180);
  };
  const raiz = pastaNova();
  const { publicado } = await publicar(episodio(), deps(emPasta(raiz), { sintetizar: voz, pastaVinhetas: vinhetas, gerarAudio: undefined }));
  const mp3 = fs.readFileSync(path.join(raiz, publicado.audio));
  assert.equal(mp3.length, publicado.bytes);
  assert.ok(publicado.segundos > 60);
  assert.ok(fs.existsSync(path.join(raiz, "feed.xml")) && fs.existsSync(path.join(raiz, "capa.png")));
});

test("CLI: validar --sem-rede, publicar sem destino e retirar data inexistente", () => {
  const cli = (...a: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...a], { encoding: "utf8", env: { ...process.env, BUCKET: "" } });
  const ok = cli("validar", "exemplos/episodio-ficticio.json", "--sem-rede");
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /palavras: \d+/);
  const ruim = pastaNova() + "/ruim.json";
  fs.writeFileSync(ruim, "{}");
  const falha = cli("validar", ruim, "--sem-rede");
  assert.equal(falha.status, 1);
  assert.equal(falha.stderr.trim().split("\n").length, 1);
  assert.match(falha.stderr, /^erro: /);
  const vazia = cli("retirar", "2026-01-01", "--pasta", pastaNova());
  assert.equal(vazia.status, 1);
  assert.match(vazia.stderr, /não há episódio de 2026-01-01 no ar/);
  assert.equal(cli("publicar", "exemplos/episodio-ficticio.json").status, 1);
});
