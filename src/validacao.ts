// Decide, antes de gastar com voz, o que do episódio pode ir ao ar.
import { blocos, contarPalavras, noticiasEmOrdem } from "./episodio.ts";
import type { Episodio, Noticia } from "./episodio.ts";

export type SituacaoLink = "ok" | "inexistente" | "aviso";
export type VerificarLink = (url: string) => Promise<SituacaoLink>;
export type Relatorio = { removidas: { id: string; motivo: string }[]; avisos: string[]; palavras: number };
export type Resultado =
  | { publicavel: true; episodio: Episodio; relatorio: Relatorio }
  | { publicavel: false; motivo: string; relatorio: Relatorio };

const MIN_NOTICIAS = 3;
const MIN_PALAVRAS = 1000;
const MAX_PALAVRAS = 3700;
const LINKS_SIMULTANEOS = 5;
const LIMITE_DO_LINK_MS = 15_000;
const FOLGA_FERRAMENTAS_DIAS = 7;
const NAVEGADOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

/** Confere se o link responde. Só 404, 410 e domínio inexistente contam como inexistente. */
export async function verificarLink(url: string, buscar: typeof fetch = fetch): Promise<SituacaoLink> {
  try {
    const res = await buscar(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(LIMITE_DO_LINK_MS),
      headers: { "user-agent": NAVEGADOR, accept: "text/html,*/*;q=0.8" },
    });
    await res.body?.cancel().catch(() => {});
    if (res.status >= 200 && res.status < 300) return "ok";
    return res.status === 404 || res.status === 410 ? "inexistente" : "aviso";
  } catch (erro) {
    const causa = (erro as { cause?: { code?: string } } | null)?.cause;
    return causa?.code === "ENOTFOUND" ? "inexistente" : "aviso";
  }
}

/** Dia (AAAA-MM-DD) deslocado em `dias`, sem depender de fuso. */
function deslocar(dia: string, dias: number): string {
  const d = new Date(dia + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Verifica cada URL distinta uma só vez, com no máximo `LINKS_SIMULTANEOS` ao mesmo tempo. */
async function verificarTodas(urls: string[], verificar: VerificarLink): Promise<Map<string, SituacaoLink>> {
  const fila = [...new Set(urls)];
  const situacoes = new Map<string, SituacaoLink>();
  const trabalhador = async () => {
    for (let url = fila.shift(); url !== undefined; url = fila.shift()) situacoes.set(url, await verificar(url));
  };
  await Promise.all(Array.from({ length: Math.min(LINKS_SIMULTANEOS, fila.length) }, trabalhador));
  return situacoes;
}

export async function validar(original: Episodio, verificar: VerificarLink): Promise<Resultado> {
  const ep = structuredClone(original);
  const situacoes = await verificarTodas(ep.noticias.flatMap((n) => n.fontes.map((f) => f.url)), verificar);
  const relatorio: Relatorio = { removidas: [], avisos: [], palavras: 0 };

  const diaInicio = ep.janela.inicio.slice(0, 10);
  const diaFim = ep.janela.fim.slice(0, 10);
  const aceitaData = (n: Noticia, dia: string) =>
    dia <= diaFim && dia >= (n.assunto === "ferramentas" ? deslocar(diaFim, -FOLGA_FERRAMENTAS_DIAS) : deslocar(diaInicio, -1));

  const mantidas: Noticia[] = [];
  for (const n of ep.noticias) {
    for (const f of n.fontes) {
      if (situacoes.get(f.url) === "aviso") relatorio.avisos.push(`Notícia ${n.id}: não deu para confirmar o link ${f.url} (bloqueio, limite de acessos, erro do servidor ou demora). Mantida.`);
    }
    n.fontes = n.fontes.filter((f) => situacoes.get(f.url) !== "inexistente");
    if (n.fontes.length === 0) {
      relatorio.removidas.push({ id: n.id, motivo: `Notícia ${n.id}: nenhuma fonte existe mais (links inexistentes).` });
    } else if (!n.fontes.some((f) => aceitaData(n, f.publicadoEm))) {
      relatorio.removidas.push({ id: n.id, motivo: `Notícia ${n.id}: nenhuma fonte com data dentro da janela (${n.fontes.map((f) => `${f.publicadoEm} em ${f.url}`).join("; ")}).` });
    } else mantidas.push(n);
  }
  ep.noticias = mantidas;

  if (relatorio.removidas.length > 0) {
    const restantes = noticiasEmOrdem(ep);
    const destaques = restantes.filter((n) => n.tipo === "destaque");
    ep.titulo = (destaques.length > 0 ? destaques : restantes.slice(0, 1)).map((n) => n.titulo).join(" e ");
    ep.resumo = restantes.map((n) => n.titulo).join("; ");
    if (!restantes.some((n) => n.tipo === "rapida")) ep.passagemRapidas = [];
  }

  relatorio.palavras = contarPalavras(ep);
  const recusar = (motivo: string): Resultado => ({ publicavel: false, motivo, relatorio });
  if (ep.noticias.length < MIN_NOTICIAS) return recusar(`Só sobraram ${ep.noticias.length} notícias; o mínimo é ${MIN_NOTICIAS}.`);
  if (relatorio.palavras < MIN_PALAVRAS) return recusar(`O episódio tem ${relatorio.palavras} palavras; o mínimo é ${MIN_PALAVRAS}.`);
  if (relatorio.palavras > MAX_PALAVRAS) return recusar(`O episódio tem ${relatorio.palavras} palavras; o máximo é ${MAX_PALAVRAS}.`);
  return { publicavel: true, episodio: ep, relatorio };
}
