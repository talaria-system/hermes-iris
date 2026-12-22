// Contrato do episódio: o único ponto de contato entre a rotina do Claude e a publicação.
import { z } from "zod";

export const APRESENTADORES = ["hermes", "iris"] as const;
export const VINHETAS = ["abertura", "destaque", "rapida", "curiosidade", "encerramento"] as const;
export const TRILHAS = ["cama", "cama-final", "fim"] as const;
export const TIPOS = ["destaque", "rapida", "curiosidade"] as const;
export const ASSUNTOS = ["ia", "ferramentas", "mercado", "brasil-tecnologia", "curiosidades"] as const;

export type Apresentador = (typeof APRESENTADORES)[number];
export type Vinheta = (typeof VINHETAS)[number];
export type Trilha = (typeof TRILHAS)[number];
export type Fala = { apresentador: Apresentador; texto: string; estilo?: string };
export type Som = { vinheta: Vinheta } | { trilha: Trilha };
/** Um item do roteiro: uma fala ou uma marca de som, na ordem em que são ouvidos. */
export type Item = Fala | Som;
export type Fonte = { nome: string; url: string; publicadoEm: string };
export type Noticia = {
  id: string;
  tipo: (typeof TIPOS)[number];
  assunto: (typeof ASSUNTOS)[number];
  titulo: string;
  resumo: string;
  porQueImporta: string;
  anuncioDoFabricante: boolean;
  fontes: Fonte[];
  /** Manchete dita na abertura. Some junto com a notícia. */
  chamada: Fala[];
  /** Conversa sobre a notícia, começando pela vinheta. */
  roteiro: Item[];
};
export type Episodio = {
  versao: 1;
  data: string;
  titulo: string;
  resumo: string;
  janela: { inicio: string; fim: string };
  /** Vinheta, trilha e cumprimento. As manchetes vêm das notícias. */
  abertura: Item[];
  /** Depois das manchetes: o recado e "agora, vamos às notícias". */
  chamadaParaNoticias: Item[];
  /** Apresenta as rápidas, sem dizer quantas são. */
  passagemRapidas: Item[];
  noticias: Noticia[];
  encerramento: Item[];
  fontesIndisponiveis: { nome: string; motivo: string }[];
};
export type TipoBloco = "abertura" | "destaque" | "passagem" | "rapida" | "curiosidade" | "encerramento";
export type Bloco = { tipo: TipoBloco; titulo: string; noticia?: string; itens: Item[] };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ISO_COM_FUSO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const texto = (max: number) => z.string().trim().min(1, "não pode ficar vazio").max(max, `até ${max} caracteres`);
const dataValida = z.string().regex(DATA, "use AAAA-MM-DD").refine((d) => !Number.isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().startsWith(d), "data inexistente");
const link = z.string().refine((u) => {
  try { return ["http:", "https:"].includes(new URL(u).protocol); } catch { return false; }
}, "o link precisa começar com http:// ou https://");

const esquemaFala = z.strictObject({
  apresentador: z.enum(APRESENTADORES, { error: "só hermes ou iris" }),
  texto: texto(3000),
  estilo: texto(80).optional(),
});
// Um objeto só, para que o erro aponte o campo exato (uma união de esquemas perde o caminho).
const esquemaItem = z.strictObject({
  apresentador: z.enum(APRESENTADORES, { error: "só hermes ou iris" }).optional(),
  texto: texto(3000).optional(),
  estilo: texto(80).optional(),
  vinheta: z.enum(VINHETAS, { error: `vinhetas: ${VINHETAS.join(", ")}` }).optional(),
  trilha: z.enum(TRILHAS, { error: `trilhas: ${TRILHAS.join(", ")}` }).optional(),
}).superRefine((i, ctx) => {
  const fala = i.apresentador !== undefined || i.texto !== undefined || i.estilo !== undefined;
  const tipos = [fala, i.vinheta !== undefined, i.trilha !== undefined].filter(Boolean).length;
  if (tipos !== 1) ctx.addIssue({ code: "custom", message: "cada item é uma fala, uma vinheta ou uma trilha" });
  else if (fala && (!i.apresentador || !i.texto)) ctx.addIssue({ code: "custom", message: "fala precisa de apresentador e texto" });
});
const comFala = (itens: Item[]) => itens.some((i) => "texto" in i);

const esquemaNoticia = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "minúsculas, números e hífen"),
  tipo: z.enum(TIPOS),
  assunto: z.enum(ASSUNTOS),
  titulo: texto(200),
  resumo: texto(1500),
  porQueImporta: texto(800),
  anuncioDoFabricante: z.boolean(),
  fontes: z.array(z.strictObject({ nome: texto(100), url: link, publicadoEm: dataValida })).min(1, "a notícia precisa de pelo menos uma fonte"),
  chamada: z.array(esquemaFala).min(1, "a notícia precisa de uma manchete na abertura"),
  roteiro: z.array(esquemaItem).refine((x) => comFala(x as Item[]), "o roteiro precisa de pelo menos uma fala"),
});

const esquemaEpisodio = z.strictObject({
  versao: z.literal(1),
  data: dataValida,
  titulo: texto(200),
  resumo: texto(600),
  janela: z.strictObject({ inicio: z.string().regex(ISO_COM_FUSO, "ISO com fuso"), fim: z.string().regex(ISO_COM_FUSO, "ISO com fuso") }),
  abertura: z.array(esquemaItem).refine((x) => comFala(x as Item[]), "a abertura precisa de pelo menos uma fala"),
  chamadaParaNoticias: z.array(esquemaItem).refine((x) => comFala(x as Item[]), "falta a chamada para as notícias"),
  passagemRapidas: z.array(esquemaItem),
  noticias: z.array(esquemaNoticia).min(1),
  encerramento: z.array(esquemaItem).refine((x) => comFala(x as Item[]), "o encerramento precisa de pelo menos uma fala"),
  fontesIndisponiveis: z.array(z.strictObject({ nome: texto(100), motivo: texto(300) })),
}).superRefine((ep, ctx) => {
  const vistos = new Set<string>();
  ep.noticias.forEach((n, i) => {
    if (vistos.has(n.id)) ctx.addIssue({ code: "custom", path: ["noticias", i, "id"], message: `id repetido: ${n.id}` });
    vistos.add(n.id);
  });
  if (Date.parse(ep.janela.inicio) >= Date.parse(ep.janela.fim)) ctx.addIssue({ code: "custom", path: ["janela"], message: "o início precisa ser antes do fim" });
  if (ep.noticias.some((n) => n.tipo === "rapida") && !comFala(ep.passagemRapidas as Item[])) ctx.addIssue({ code: "custom", path: ["passagemRapidas"], message: "há rápidas e falta a passagem" });
});

/** Lê e confere um episódio. O erro diz o caminho de cada campo errado. */
export function lerEpisodio(json: unknown): Episodio {
  const r = esquemaEpisodio.safeParse(json);
  if (!r.success) {
    const linhas = r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`);
    throw new Error("episódio inválido\n" + linhas.join("\n"));
  }
  return limpar(r.data) as Episodio;
}
// Tira os campos opcionais ausentes, para que o JSON gravado fique igual ao lido.
function limpar<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

export const ehFala = (i: Item): i is Fala => "texto" in i;
export const falasDe = (itens: Item[]): Fala[] => itens.filter(ehFala);
const ORDEM = { destaque: 0, rapida: 1, curiosidade: 2 } as const;
export const noticiasEmOrdem = (ep: Episodio): Noticia[] =>
  ep.noticias.map((n, i) => ({ n, i })).sort((a, b) => ORDEM[a.n.tipo] - ORDEM[b.n.tipo] || a.i - b.i).map((x) => x.n);

/** Ordem: abertura com as manchetes; destaques; passagem (só se houver rápidas); rápidas; curiosidade; encerramento. */
export function blocos(ep: Episodio): Bloco[] {
  const noticias = noticiasEmOrdem(ep);
  const saida: Bloco[] = [{ tipo: "abertura", titulo: "Abertura", itens: [...ep.abertura, ...noticias.flatMap((n) => n.chamada), ...ep.chamadaParaNoticias] }];
  const rotulo = { destaque: "Destaque", rapida: "Rápida", curiosidade: "Curiosidade" } as const;
  for (const n of noticias) {
    if (n.tipo === "rapida" && !saida.some((b) => b.tipo === "passagem")) saida.push({ tipo: "passagem", titulo: "Passagem: rápidas", itens: ep.passagemRapidas });
    saida.push({ tipo: n.tipo, titulo: `${rotulo[n.tipo]}: ${n.titulo}`, noticia: n.id, itens: n.roteiro });
  }
  saida.push({ tipo: "encerramento", titulo: "Encerramento", itens: ep.encerramento });
  return saida;
}

/** Palavras faladas, sem marcas de voz <...> nem reações |...|. */
export function palavrasDe(falas: Fala[]): number {
  return falas.map((f) => limparFala(f.texto)).join(" ").split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
}
export const limparFala = (t: string): string => t.replace(/<[^>]+>|\|[^|]*\|/g, " ").replace(/\s+/g, " ").trim();
export function contarPalavras(ep: Episodio): number {
  return palavrasDe(blocos(ep).flatMap((b) => falasDe(b.itens)));
}
