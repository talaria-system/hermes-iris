// Publica um episódio, ou o tira do ar. O índice (indice.json) é a lista oficial do que está no ar.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Armazenamento } from "./armazenamento.ts";
import { audioDoEpisodio } from "./audio.ts";
import type { Config } from "./config.ts";
import type { Episodio } from "./episodio.ts";
import { gerarFeed } from "./feed.ts";
import { paginaEpisodio, paginaInicial, type Publicado } from "./paginas.ts";
import { validar, type Relatorio, type VerificarLink } from "./validacao.ts";
import type { Sintetizar } from "./voz.ts";

export type Dependencias = {
  armazenamento: Armazenamento;
  sintetizar: Sintetizar;
  verificar: VerificarLink;
  config: Config;
  agora: () => Date;
  pastaVinhetas: string;
  /** Para os testes rodarem rápido. Padrão: audioDoEpisodio. */
  gerarAudio?: typeof audioDoEpisodio;
};

/** Falha de publicação com o motivo em uma linha; leva o relatório quando a validação já rodou. */
export class ErroDePublicacao extends Error {
  relatorio?: Relatorio;
  constructor(mensagem: string, relatorio?: Relatorio) { super(mensagem); this.relatorio = relatorio; }
}

const CACHE_AUDIO = "public, max-age=31536000, immutable";
const CACHE_CURTO = "public, max-age=60";
const HTML = "text/html; charset=utf-8";
const ESTATICOS = [
  ["fontes/dm-sans.woff2", "font/woff2"],
  ["fontes/michroma.woff2", "font/woff2"],
  ["talaria-assinatura-fundo-escuro.svg", "image/svg+xml"],
  ["talaria-trajetorias.webp", "image/webp"],
  ["estilo.css", "text/css; charset=utf-8"],
  ["favicon.ico", "image/vnd.microsoft.icon"],
  ["icone.png", "image/png"],
  ["capa.png", "image/png"],
  ["previa.png", "image/png"],
] as const;
const PASTA_SITE = new URL("../site/", import.meta.url);

async function lerIndice(a: Armazenamento): Promise<Publicado[]> {
  const bruto = await a.ler("indice.json");
  if (bruto === null) return [];
  let lista: unknown;
  try { lista = JSON.parse(bruto.toString("utf8")); } catch { throw new ErroDePublicacao("indice.json existe, mas não é um JSON válido."); }
  if (!Array.isArray(lista)) throw new ErroDePublicacao("indice.json existe, mas não é uma lista.");
  return lista as Publicado[];
}

const ordenar = (lista: Publicado[]): Publicado[] => [...lista].sort((a, b) => b.data.localeCompare(a.data));

/** Índice, página inicial e feed, nesta ordem. */
async function enviarListas(lista: Publicado[], deps: Dependencias): Promise<void> {
  const { armazenamento: a, config } = deps;
  await a.enviar("indice.json", Buffer.from(JSON.stringify(lista, null, 2) + "\n"), "application/json; charset=utf-8", CACHE_CURTO);
  await a.enviar("index.html", Buffer.from(paginaInicial(lista, config)), HTML, CACHE_CURTO);
  await a.enviar("feed.xml", Buffer.from(gerarFeed(lista, config)), "application/rss+xml; charset=utf-8", CACHE_CURTO);
}

export async function publicar(ep: Episodio, deps: Dependencias, opcoes: { forcar?: boolean } = {}): Promise<{ publicado: Publicado; relatorio: Relatorio; conteudo: string }> {
  const { armazenamento: a, config } = deps;
  const r = await validar(ep, deps.verificar);
  if (!r.publicavel) throw new ErroDePublicacao(r.motivo, r.relatorio);
  const validado = r.episodio;
  const conteudo = createHash("sha256").update(JSON.stringify(validado)).digest("hex");
  const audio = `${validado.data}/audio-${conteudo.slice(0, 8)}.mp3`;

  const indice = await lerIndice(a);
  const existente = indice.find((p) => p.data === validado.data);
  if (existente && existente.conteudo !== conteudo && !opcoes.forcar) {
    throw new ErroDePublicacao(`Já há um episódio diferente de ${validado.data} no ar. Use --forcar para substituí-lo.`, r.relatorio);
  }

  let publicado: Publicado;
  let mp3: Buffer | null = null;
  if (existente && existente.conteudo === conteudo) {
    publicado = existente; // mesmo conteúdo: sem voz, e o publicadoEm original fica
  } else {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-iris-pub-"));
    try {
      const arquivo = path.join(pasta, "episodio.mp3");
      const { segundos, bytes } = await (deps.gerarAudio ?? audioDoEpisodio)(validado, deps.sintetizar, deps.pastaVinhetas, arquivo);
      mp3 = fs.readFileSync(arquivo);
      publicado = { data: validado.data, titulo: validado.titulo, resumo: validado.resumo, segundos, bytes, audio, conteudo, publicadoEm: deps.agora().toISOString() };
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  }

  for (const [nome, tipo] of ESTATICOS) await a.enviar(nome, fs.readFileSync(new URL(nome, PASTA_SITE)), tipo, CACHE_CURTO);
  if (mp3) await a.enviar(publicado.audio, mp3, "audio/mpeg", CACHE_AUDIO);
  await a.enviar(`${validado.data}/index.html`, Buffer.from(paginaEpisodio(validado, publicado, config)), HTML, CACHE_CURTO);
  await enviarListas(ordenar([...indice.filter((p) => p.data !== validado.data), publicado]), deps);
  if (existente && existente.audio !== publicado.audio) await a.remover(existente.audio);
  return { publicado, relatorio: r.relatorio, conteudo };
}

export async function retirar(data: string, deps: Dependencias): Promise<void> {
  const indice = await lerIndice(deps.armazenamento);
  const alvo = indice.find((p) => p.data === data);
  if (!alvo) throw new ErroDePublicacao(`não há episódio de ${data} no ar`);
  await enviarListas(ordenar(indice.filter((p) => p.data !== data)), deps);
  await deps.armazenamento.remover(`${data}/index.html`);
  await deps.armazenamento.remover(alvo.audio);
}
