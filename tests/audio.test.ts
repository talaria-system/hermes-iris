import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { duracaoWav, montarMp3, audioDoEpisodio, type BlocoFalado } from "../src/audio.ts";
import type { Sintetizar } from "../src/voz.ts";
import { lerEpisodio, palavrasDe, type Episodio, type Fala } from "../src/episodio.ts";
import { exemplo } from "./apoio.ts";

// Usa ffmpeg e ffprobe do PATH. Nenhum teste acessa a rede.
const HZ = 24000;
const pastas: string[] = [];
const pastaNova = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-iris-audio-")); pastas.push(p); return p; };
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });
const semEspera = async () => {};

/** WAV de 24 kHz, mono, 16 bits, montado à mão. */
function wav(x: ArrayLike<number>): Buffer {
  const n = x.length, b = Buffer.alloc(44 + 2 * n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + 2 * n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(HZ, 24); b.writeUInt32LE(2 * HZ, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(x[i] * 32767), 44 + 2 * i);
  return b;
}
const seno = (segundos: number, hz: number, amp = 0.3) => Float32Array.from({ length: Math.round(segundos * HZ) }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / HZ));
/** Imita uma fala: sílabas de 0,2 s separadas por 0,05 s, e 0,4 s de pausa a cada 2 s. */
function vozFalsa(segundos: number, hz = 180): Buffer {
  return wav(Float32Array.from({ length: Math.round(segundos * HZ) }, (_, i) => {
    const t = i / HZ, silaba = (t % 0.25) / 0.2;
    return t % 2 > 1.6 || silaba > 1 ? 0 : 0.3 * Math.sin(Math.PI * silaba) * Math.sin(2 * Math.PI * hz * t);
  }));
}
/** Voz com a duração que o Gemini daria: 168 palavras por minuto. */
const vozCerta: Sintetizar = async (falas) => vozFalsa(palavrasDe(falas) / 168 * 60);

// Vinhetas sintéticas com os nomes do programa e uma mixagem.json com os mesmos campos da real.
const VINHETAS = pastaNova();
const DURACOES = { abertura: 3, destaque: 1.5, rapida: 0.8, curiosidade: 1.2, encerramento: 2.5, cama: 4, "cama-final": 3 };
Object.entries(DURACOES).forEach(([nome, s], k) => fs.writeFileSync(path.join(VINHETAS, nome + ".wav"), wav(seno(s, 330 + 110 * k))));
fs.writeFileSync(path.join(VINHETAS, "mixagem.json"), JSON.stringify({
  origem: "senoides de teste", compasso: 2.1818181818181817, sobraAbertura: 0.9, cama: 0.2, camaFinal: 0.36,
  sobrepoe: { destaque: 0.2, rapida: 0.15, curiosidade: 0.3 },
}));

function sondar(mp3: string) {
  const r = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate,bit_rate:format=duration", "-of", "json", mp3], { encoding: "utf8" }));
  return { ...r.streams[0], duracao: Number(r.format.duration) };
}
/** Volume integrado (LUFS) e pico real (dBTP), medidos pelo ffmpeg. */
function medir(mp3: string): { input_i: string; input_tp: string } {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", mp3, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { encoding: "utf8" });
  return JSON.parse(r.stderr.slice(r.stderr.lastIndexOf("{"), r.stderr.lastIndexOf("}") + 1));
}

const FALA: Fala[] = [{ apresentador: "hermes", texto: "Bom dia, hoje tem muita coisa para contar sobre inteligência artificial." }];
const v1 = vozFalsa(4), v2 = vozFalsa(4, 220);

test("duracaoWav de 24000 amostras é 1 segundo", () => {
  assert.equal(duracaoWav(wav(new Float32Array(24000))), 1);
});

test("duracaoWav recusa o que não é WAV de 24 kHz, mono, 16 bits", () => {
  const b = wav(new Float32Array(100)); b.writeUInt32LE(44100, 24);
  assert.throws(() => duracaoWav(b), /formato/);
  assert.throws(() => duracaoWav(Buffer.from("isto não é áudio")), /WAV/);
});

test("montarMp3 inclui vozes e vinhetas", async () => {
  const pasta = pastaNova(), comSons = path.join(pasta, "episodio.mp3"), soVozes = path.join(pasta, "vozes.mp3");
  const r = await montarMp3([
    { titulo: "Abertura", trechos: [{ vinheta: "abertura" }, { trilha: "cama" }, { voz: [{ wav: v1, falas: FALA }] }] },
    { titulo: "Destaque", trechos: [{ vinheta: "destaque" }, { voz: [{ wav: v2, falas: FALA }] }] },
  ], VINHETAS, comSons);
  const s = await montarMp3([
    { titulo: "Abertura", trechos: [{ voz: [{ wav: v1, falas: FALA }] }] },
    { titulo: "Destaque", trechos: [{ voz: [{ wav: v2, falas: FALA }] }] },
  ], VINHETAS, soVozes);
  // Tempos do montador: abertura de 3 s com 0,9 s sob a cama (2,1) + entrada da cama colada (0,45)
  // + fecho da trilha (0,3) + destaque de 1,5 s com 0,2 s sob a voz (1,3) = 4,15 s a mais que só as vozes.
  assert.ok(Math.abs(r.segundos - s.segundos - 4.15) < 0.02, `${r.segundos} s com os sons, ${s.segundos} s só com as vozes`);
  const info = sondar(comSons);
  assert.deepEqual([info.codec_name, info.channels, info.sample_rate, info.bit_rate], ["mp3", 1, "24000", "96000"]);
  assert.equal(r.bytes, fs.statSync(comSons).size);
  assert.ok(Math.abs(r.segundos - info.duracao) < 0.01);
});

test("montarMp3 não estoura o volume e deixa o episódio em -16 LUFS", async () => {
  const saida = path.join(pastaNova(), "episodio.mp3");
  const blocos: BlocoFalado[] = [
    { titulo: "Abertura", trechos: [{ vinheta: "abertura" }, { trilha: "cama" }, { voz: [{ wav: v1, falas: FALA }, { wav: v2, falas: FALA }] }] },
    { titulo: "Rápida", trechos: [{ vinheta: "rapida" }, { voz: [{ wav: v2, falas: FALA }] }] },
    { titulo: "Encerramento", trechos: [{ trilha: "cama-final" }, { voz: [{ wav: v1, falas: FALA }] }, { vinheta: "encerramento" }] },
  ];
  await montarMp3(blocos, VINHETAS, saida);
  const m = medir(saida);
  assert.ok(Number(m.input_tp) < 0, `pico de ${m.input_tp} dBTP`);
  assert.ok(Math.abs(Number(m.input_i) + 16) <= 1, `volume de ${m.input_i} LUFS`);
});

test("montarMp3 informa o som que falta e não grava nada", async () => {
  const pasta = pastaNova(), saida = path.join(pasta, "episodio.mp3");
  fs.copyFileSync(path.join(VINHETAS, "mixagem.json"), path.join(pasta, "mixagem.json"));
  await assert.rejects(montarMp3([{ titulo: "Curiosidade: robôs", trechos: [{ vinheta: "curiosidade" }, { voz: [{ wav: v1, falas: FALA }] }] }], pasta, saida),
    { message: /^Curiosidade: robôs: .*curiosidade/ });
  assert.equal(fs.existsSync(saida), false);
});

/** Episódio curto: abertura com cama, um destaque e o encerramento com falas antes e depois da cama final. */
function miniEpisodio(): Episodio {
  const ep = exemplo(), n = ep.noticias[0];
  ep.abertura = [{ vinheta: "abertura" }, { trilha: "cama" }, { apresentador: "hermes", texto: "Bom dia, eu sou o Hermes." }, { apresentador: "iris", texto: "E eu sou a Íris." }];
  n.chamada = [{ apresentador: "hermes", texto: "Hoje tem modelo novo." }];
  ep.chamadaParaNoticias = [{ apresentador: "iris", texto: "Agora, vamos às notícias." }];
  n.roteiro = [{ vinheta: "destaque" }, { apresentador: "hermes", texto: "O modelo novo escreve rascunhos." }, { apresentador: "iris", texto: "E revisa sozinho." }];
  ep.noticias = [n];
  ep.passagemRapidas = [];
  ep.encerramento = [{ apresentador: "iris", texto: "Por hoje é isso." }, { trilha: "cama-final" }, { apresentador: "hermes", texto: "Até amanhã." }, { vinheta: "encerramento" }];
  return lerEpisodio(ep);
}

test("audioDoEpisodio gera a voz de cada trecho entre marcas de som e monta o MP3", async () => {
  const pedidos: string[][] = [];
  const sintetizar: Sintetizar = async (falas) => { pedidos.push(falas.map((f) => f.texto)); return vozCerta(falas); };
  const saida = path.join(pastaNova(), "episodio.mp3");
  const r = await audioDoEpisodio(miniEpisodio(), sintetizar, VINHETAS, saida, semEspera);
  assert.deepEqual(pedidos, [
    ["Bom dia, eu sou o Hermes.", "E eu sou a Íris.", "Hoje tem modelo novo.", "Agora, vamos às notícias."],
    ["O modelo novo escreve rascunhos.", "E revisa sozinho."],
    ["Por hoje é isso."],
    ["Até amanhã."],
  ]);
  assert.equal(r.bytes, fs.statSync(saida).size);
  assert.ok(r.segundos > 31 / 168 * 60, `${r.segundos} s`); // mais que as 31 palavras faladas
});

test("falha na voz não grava nada e diz o bloco", async () => {
  const saida = path.join(pastaNova(), "episodio.mp3");
  const sintetizar: Sintetizar = async (falas) => {
    if (falas.some((f) => f.texto === "Até amanhã.")) throw new Error("conexão caiu");
    return vozCerta(falas);
  };
  await assert.rejects(audioDoEpisodio(miniEpisodio(), sintetizar, VINHETAS, saida, semEspera), { message: /^Encerramento: .*conexão caiu/ });
  assert.equal(fs.existsSync(saida), false);
});
