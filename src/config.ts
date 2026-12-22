// Configuração do programa: o que muda para quem copia o projeto.
import fs from "node:fs";
import { z } from "zod";
import { ASSUNTOS, type Apresentador } from "./episodio.ts";

export type Config = {
  nome: string;
  descricao: string;
  autor: string;
  site: string;
  /** Endereço público, com https e sem barra no fim. */
  enderecoBase: string;
  /** false: páginas com noindex, para o ensaio. */
  publico: boolean;
  modeloDeVoz: string;
  vozes: Record<Apresentador, string>;
  assuntos: string[];
  fontes: { nome: string; assunto: string; url: string }[];
};

const https = z.string().refine((u) => {
  try { return new URL(u).protocol === "https:"; } catch { return false; }
}, "precisa começar com https://");
const web = z.string().refine((u) => {
  try { return ["http:", "https:"].includes(new URL(u).protocol); } catch { return false; }
}, "precisa começar com http:// ou https://");
const nome = z.string().trim().min(1);

const esquema = z.strictObject({
  nome,
  descricao: nome,
  autor: nome,
  site: https,
  enderecoBase: https.refine((u) => !u.endsWith("/"), "sem barra no fim"),
  publico: z.boolean(),
  modeloDeVoz: nome,
  vozes: z.strictObject({ hermes: nome, iris: nome }),
  assuntos: z.array(z.enum(ASSUNTOS)).min(1),
  fontes: z.array(z.strictObject({ nome, assunto: z.enum(ASSUNTOS), url: web })).min(1),
});

/** Confere uma configuração já lida. O erro diz o caminho de cada campo errado. */
export function configDe(json: unknown): Config {
  const r = esquema.safeParse(json);
  if (!r.success) throw new Error("configuração inválida\n" + r.error.issues.map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`).join("\n"));
  return r.data;
}

/** Lê config/programa.json, ou o arquivo indicado. */
export function lerConfig(caminho?: string): Config {
  const arquivo = caminho ?? new URL("../config/programa.json", import.meta.url);
  return configDe(JSON.parse(fs.readFileSync(arquivo, "utf8")));
}
