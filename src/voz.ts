// Voz: as falas viram WAV no Gemini, com tentativas, conferência da duração e cache compatível com o montador da skill.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { palavrasDe, type Apresentador, type Fala } from "./episodio.ts";
import type { Config } from "./config.ts";
import { duracaoWav } from "./wav.ts";

/** Gera a voz das falas: WAV de 24 kHz, mono, 16 bits. */
export type Sintetizar = (falas: Fala[]) => Promise<Buffer>;

/** Junta falas seguidas em partes de até maxPalavras. Nunca corta uma fala: a que passa do limite vai sozinha. */
export function partes(falas: Fala[], maxPalavras = 300): Fala[][] {
  const saida: Fala[][] = [];
  for (const f of falas) {
    const atual = saida.at(-1);
    if (atual && palavrasDe([...atual, f]) <= maxPalavras) atual.push(f);
    else saida.push([f]);
  }
  return saida;
}

// ---------- pedido ao Gemini (igual a pedirVoz do montador) ----------
const LOCUTOR: Record<Apresentador, string> = { hermes: "Hermes", iris: "Iris" };
type ErroDaVoz = Error & { status?: number; pausa?: number };
type Resposta = { steps?: { type?: string; content?: { type?: string; data?: string }[] }[] };

/** Sintetizador do Gemini pela API REST de interações. Uma voz só quando só um apresentador fala na parte. */
export function criarSintetizador(config: Config, chave: string, buscar: typeof fetch = fetch): Sintetizar {
  const api = process.env.GEMINI_API_BASE ?? "https://generativelanguage.googleapis.com";
  return async (falas) => {
    const quem = [...new Set(falas.map((f) => f.apresentador))];
    const corpo = {
      model: config.modeloDeVoz,
      input: [{ type: "user_input", content: falas.map((f) => ({
        type: "text", text: f.texto,
        annotations: [{ type: "speech_metadata", ...(quem.length > 1 ? { speaker: LOCUTOR[f.apresentador] } : {}), ...(f.estilo ? { style: f.estilo } : {}) }],
      })) }],
      response_format: { type: "audio" },
      generation_config: { speech_config: quem.length > 1
        ? { speakers: quem.map((q) => ({ speaker: LOCUTOR[q], voice: config.vozes[q] })) }
        : [{ voice: config.vozes[quem[0]] }] },
    };
    const r = await buscar(api + "/v1beta/interactions", {
      method: "POST", headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify(corpo), signal: AbortSignal.timeout(300_000),
    });
    const texto = await r.text();
    if (!r.ok) {
      let msg = texto; try { msg = (JSON.parse(texto) as { error?: { message?: string } }).error?.message ?? texto; } catch {}
      throw Object.assign(new Error(`HTTP ${r.status}: ${msg.slice(0, 400)}`), { status: r.status, pausa: Number(r.headers.get("retry-after")) || 0 });
    }
    const audio = (JSON.parse(texto) as Resposta).steps?.filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((c) => c.type === "audio").at(-1);
    if (!audio?.data) throw new Error("a resposta veio sem áudio");
    return Buffer.from(audio.data, "base64");
  };
}

// ---------- duração ----------
const RITMO_GEMINI = 168; // palavras por minuto, como o Gemini entrega (medido com as vozes reais em 22/12/2026)

/** Recusa o áudio que não é WAV válido ou cuja duração não combina com o texto. */
function conferirDuracao(wav: Buffer, falas: Fala[]): void {
  const s = duracaoWav(wav), esperado = palavrasDe(falas) / RITMO_GEMINI * 60;
  if (s < 0.6 * esperado - 1.5 || s > 1.7 * esperado + 1.5) throw new Error(`duração estranha: ${s.toFixed(1)} s para ${esperado.toFixed(1)} s esperados`);
}
const passa = (wav: Buffer, falas: Fala[]) => { try { conferirDuracao(wav, falas); return true; } catch { return false; } };

// ---------- tentativas ----------
const ESPERAS = [2000, 8000];             // antes da segunda e da terceira tentativa
const RECUSAS = [400, 401, 402, 403, 404]; // pedido ou chave errados, ou crédito esgotado: tentar de novo não adianta
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A voz das falas, uma parte por vez, até 3 tentativas por parte. Devolve um WAV por parte, na ordem de partes(falas). */
export async function gerarBloco(falas: Fala[], sintetizar: Sintetizar, esperar: (ms: number) => Promise<void> = dormir): Promise<Buffer[]> {
  const lista = partes(falas), saida: Buffer[] = [];
  for (const [n, parte] of lista.entries()) {
    const qual = lista.length > 1 ? ` (parte ${n + 1} de ${lista.length})` : "";
    for (let t = 1; ; t++) {
      try {
        const wav = await sintetizar(parte);
        conferirDuracao(wav, parte);
        saida.push(wav);
        break;
      } catch (e) {
        const { status, pausa = 0 } = (e ?? {}) as ErroDaVoz;
        if (status !== undefined && RECUSAS.includes(status)) throw new Error(`o Gemini recusou o pedido${qual}. ${motivo(e)}`, { cause: e });
        if (t > ESPERAS.length) throw new Error(`a voz falhou em 3 tentativas${qual}. ${motivo(e)}`, { cause: e });
        const padrao = ESPERAS[t - 1];
        await esperar(status === 429 ? Math.min(60_000, Math.max(pausa * 1000, padrao)) : padrao);
      }
    }
  }
  return saida;
}

// ---------- cache ----------
/** Nome da parte igual ao do montador da skill, para reaproveitar o que o Hivan já gerou. */
function idDaParte(config: Config, falas: Fala[]): string {
  const vozes = { Hermes: config.vozes.hermes, "Íris": config.vozes.iris };
  const roteiro = falas.map((f) => ({ quem: f.apresentador === "hermes" ? "Hermes" : "Íris", estilo: f.estilo, texto: f.texto }));
  return createHash("sha256").update(JSON.stringify([config.modeloDeVoz, vozes, roteiro])).digest("hex").slice(0, 16);
}

/** Guarda cada parte em <pasta>/<id>.wav. Só guarda, e só reaproveita, áudio com duração aceita. */
export function comCache(sintetizar: Sintetizar, pasta: string, config: Config): Sintetizar {
  return async (falas) => {
    const arquivo = path.join(pasta, idDaParte(config, falas) + ".wav");
    if (fs.existsSync(arquivo)) {
      const guardado = fs.readFileSync(arquivo);
      if (passa(guardado, falas)) return guardado;
    }
    const wav = await sintetizar(falas);
    if (passa(wav, falas)) { fs.mkdirSync(pasta, { recursive: true }); fs.writeFileSync(arquivo, wav); }
    return wav;
  };
}
