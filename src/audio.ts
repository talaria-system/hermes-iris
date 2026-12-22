// Áudio: encaixa vozes, vinhetas e trilhas como o montador da skill (som aprovado pelo Hivan) e grava o MP3 em -16 LUFS.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { blocos, ehFala, type Episodio, type Fala, type Item, type Trilha, type Vinheta } from "./episodio.ts";
import { gerarBloco, partes, type Sintetizar } from "./voz.ts";
import { HZ, lerWav, wavDe } from "./wav.ts";
import { ajustarRitmo } from "./ritmo.ts";

export { duracaoWav } from "./wav.ts";

/** Um trecho do bloco, na ordem em que é ouvido. A voz traz um WAV por parte, com as falas dele. */
export type Trecho = { vinheta: Vinheta } | { trilha: Trilha } | { voz: { wav: Buffer; falas: Fala[] }[] };
export type BlocoFalado = { titulo: string; trechos: Trecho[] };

const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------- som (amostras mono de 24 kHz, entre -1 e 1) ----------
// Volume médio só dos trechos com som, para igualar vozes e vinhetas.
function nivelar(x: Float32Array, alvo: number): Float32Array {
  const J = 1200, rms: number[] = [];
  for (let i = 0; i + J <= x.length; i += J) { let s = 0; for (let k = i; k < i + J; k++) s += x[k] * x[k]; rms.push(Math.sqrt(s / J)); }
  const max = Math.max(...rms, 1e-6), ativos = rms.filter((r) => r > max * 0.1);
  const g = alvo / Math.max(1e-6, Math.sqrt(ativos.reduce((s, r) => s + r * r, 0) / Math.max(1, ativos.length)));
  return x.map((v) => limitar(v * g));
}
// Segura os picos sem estourar.
function limitar(y: number): number { const a = Math.abs(y); return a < 0.48 ? y : Math.sign(y) * (0.48 + 0.18 * Math.tanh((a - 0.48) / 0.18)); }

class Fita {
  x = new Float32Array(HZ * 60); fim = 0;
  colocar(y: Float32Array, em: number): void {
    const i0 = Math.max(0, Math.round(em * HZ));
    while (i0 + y.length > this.x.length) { const n = new Float32Array(this.x.length * 2); n.set(this.x); this.x = n; }
    for (let i = 0; i < y.length; i++) this.x[i0 + i] += y[i];
    this.fim = Math.max(this.fim, (i0 + y.length) / HZ);
  }
}

// As vinhetas já vêm niveladas entre si; mixagem.json diz como encaixá-las.
const esquemaMixagem = z.object({
  compasso: z.number().positive(), sobraAbertura: z.number(), cama: z.number(), camaFinal: z.number(), sobrepoe: z.record(z.string(), z.number()),
});
function lerMixagem(pasta: string): z.infer<typeof esquemaMixagem> {
  const arquivo = path.join(pasta, "mixagem.json");
  if (!fs.existsSync(arquivo)) throw new Error("não achei as vinhetas: falta " + arquivo);
  const r = esquemaMixagem.safeParse(JSON.parse(fs.readFileSync(arquivo, "utf8")));
  if (!r.success) throw new Error(`mixagem.json inválida: ${r.error.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ")}`);
  return r.data;
}

type Ativa = { nome: string; ini: number; entrada: [number, number][] };

/** A fita do episódio antes do volume final. Segue a montagem do montador passo a passo, com os mesmos tempos. */
function mixar(falados: BlocoFalado[], pasta: string): Float32Array {
  const MIX = lerMixagem(pasta);
  const vinheta = (nome: string) => {
    const arquivo = path.join(pasta, nome + ".wav");
    if (!fs.existsSync(arquivo)) throw new Error(`não achei o som "${nome}" em ${pasta}`);
    return lerWav(fs.readFileSync(arquivo));
  };
  // Trilha em laço. O volume segue pontos [segundo, ganho], com passagem suave entre eles.
  function trilha(nome: string, pontos: [number, number][]): Float32Array {
    const laco = vinheta(nome), n = Math.round(pontos[pontos.length - 1][0] * HZ), y = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) {
      const t = i / HZ; while (k < pontos.length - 2 && t >= pontos[k + 1][0]) k++;
      const [t0, g0] = pontos[k], [t1, g1] = pontos[k + 1], a = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0)));
      y[i] = laco[i % laco.length] * (g0 + (g1 - g0) * (0.5 - 0.5 * Math.cos(Math.PI * a)));
    }
    return y;
  }

  const VOZ = 0.13, fita = new Fita(); let agora = 0, ativa: Ativa | null = null, ultima: string | null = null;
  const volume = (nome: string) => ({ cama: MIX.cama, "cama-final": MIX.camaFinal } as Record<string, number>)[nome] ?? 0.2;
  function fecharTrilha() {
    if (!ativa) return;
    const fim = agora - ativa.ini, v = volume(ativa.nome);
    fita.colocar(trilha(ativa.nome, [...ativa.entrada, [Math.max(fim - 0.1, ativa.entrada[ativa.entrada.length - 1][0] + 0.01), v], [fim + 0.5, 0]]), ativa.ini);
    ativa = null; agora += 0.3;
  }
  function tocar(nome: Vinheta) {
    if (ativa && nome === "encerramento") {                  // a trilha cresce e o final entra na cabeça do compasso
      const fim = agora - ativa.ini, v = volume(ativa.nome), virada = Math.ceil((fim + 0.5) / MIX.compasso) * MIX.compasso;
      fita.colocar(trilha(ativa.nome, [...ativa.entrada, [fim, v], [virada - 0.1, 1], [virada, 1]]), ativa.ini);
      agora = ativa.ini + virada; ativa = null;
    } else fecharTrilha();
    const y = vinheta(nome); fita.colocar(y, agora);
    agora += y.length / HZ - (nome === "abertura" ? MIX.sobraAbertura : MIX.sobrepoe[nome] ?? 0);
  }
  function abrirTrilha(nome: Trilha) {
    fecharTrilha(); if (nome === "fim") return;
    const v = volume(nome), colada = ultima === "abertura";  // depois da abertura, continua no mesmo compasso
    ativa = { nome, ini: agora + (colada ? 0 : 0.2), entrada: colada ? [[0, 0], [0.7, v]] : [[0, 0], [0.6, 0.8], [1.3, v]] };
    agora = ativa.ini + (colada ? 0.45 : 1.3);
  }
  function falar(voz: { wav: Buffer; falas: Fala[] }[]) {
    for (const p of voz) { const v = nivelar(ajustarRitmo(lerWav(p.wav), p.falas), VOZ); fita.colocar(v, agora); agora += v.length / HZ + 0.2; }
    agora -= 0.2;
  }

  for (const b of falados.filter((b) => b.trechos.length)) {
    try {
      for (const t of b.trechos) {
        if ("voz" in t) { if (t.voz.length) { falar(t.voz); ultima = "fala"; } }
        else if ("vinheta" in t) { tocar(t.vinheta); ultima = t.vinheta; }
        else { abrirTrilha(t.trilha); ultima = "trilha"; }
      }
      fecharTrilha(); agora += 0.9;
    } catch (e) {
      throw new Error(`${b.titulo}: ${motivo(e)}`, { cause: e });
    }
  }
  return fita.x.subarray(0, Math.ceil(fita.fim * HZ)).map(limitar);
}

// ---------- MP3 ----------
const rodar = promisify(execFile);
const LOUDNORM = "loudnorm=I=-16:TP=-1.5:LRA=11";

/** Monta a fita e grava o MP3 (mono, 24 kHz, 96 kbps) em -16 LUFS, em duas passadas. Só escreve em saida no fim. */
export async function montarMp3(falados: BlocoFalado[], pastaVinhetas: string, saida: string): Promise<{ segundos: number; bytes: number }> {
  const fita = mixar(falados, pastaVinhetas);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-iris-mp3-"));
  try {
    const wav = path.join(tmp, "fita.wav"), mp3 = path.join(tmp, "episodio.mp3");
    fs.writeFileSync(wav, wavDe(fita));
    const { stderr } = await rodar("ffmpeg", ["-hide_banner", "-nostats", "-i", wav, "-af", LOUDNORM + ":print_format=json", "-f", "null", "-"], { maxBuffer: 1 << 24 });
    const m = JSON.parse(stderr.slice(stderr.lastIndexOf("{"), stderr.lastIndexOf("}") + 1)) as Record<string, string>;
    const medido = `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
    await rodar("ffmpeg", ["-v", "error", "-y", "-i", wav, "-af", `${LOUDNORM}:${medido}`, "-ar", String(HZ), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", mp3]);
    const { stdout } = await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]);
    fs.mkdirSync(path.dirname(path.resolve(saida)), { recursive: true });
    fs.copyFileSync(mp3, saida);
    return { segundos: Number(stdout.trim()), bytes: fs.statSync(saida).size };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- episódio ----------
/** Os trechos de um bloco. As falas seguidas, até a próxima marca de som, viram uma voz só (a "fila" do montador). */
async function trechosDe(itens: Item[], sintetizar: Sintetizar, esperar?: (ms: number) => Promise<void>): Promise<Trecho[]> {
  const trechos: Trecho[] = [];
  let fila: Fala[] = [];
  const soltar = async () => {
    if (!fila.length) return;
    const wavs = await gerarBloco(fila, sintetizar, esperar);   // um WAV por parte, na ordem de partes(fila)
    trechos.push({ voz: partes(fila).map((falas, i) => ({ wav: wavs[i], falas })) });
    fila = [];
  };
  for (const item of itens) {
    if (ehFala(item)) { fila.push(item); continue; }
    await soltar();
    trechos.push("vinheta" in item ? { vinheta: item.vinheta } : { trilha: item.trilha });
  }
  await soltar();
  return trechos;
}

/** Gera toda a voz do episódio e só então monta o MP3: uma falha no meio não grava nada em saida. */
export async function audioDoEpisodio(ep: Episodio, sintetizar: Sintetizar, pastaVinhetas: string, saida: string, esperar?: (ms: number) => Promise<void>): Promise<{ segundos: number; bytes: number }> {
  const falados: BlocoFalado[] = [];
  for (const b of blocos(ep)) {
    try {
      falados.push({ titulo: b.titulo, trechos: await trechosDe(b.itens, sintetizar, esperar) });
    } catch (e) {
      throw new Error(`${b.titulo}: ${motivo(e)}`, { cause: e });
    }
  }
  return montarMp3(falados, pastaVinhetas, saida);
}
