// Linha de comando usada pelos workflows: validar, esperar, publicar e retirar.
import fs from "node:fs";
import path from "node:path";
import { emPasta, emS3 } from "./armazenamento.ts";
import { lerConfig } from "./config.ts";
import { lerEpisodio } from "./episodio.ts";
import { esperaAtePublicar, horaDePublicar } from "./horario.ts";
import { ErroDePublicacao, publicar, retirar, type Dependencias } from "./publicacao.ts";
import { validar, verificarLink, type Relatorio } from "./validacao.ts";
import { comCache, criarSintetizador, type Sintetizar } from "./voz.ts";

const RAIZ = new URL("../", import.meta.url);
const USO = "uso: node src/cli.ts validar <arquivo> [--sem-rede] | esperar <data> [--conferir] | publicar <arquivo> [--forcar] [--pasta <dir>] [--vinhetas <dir>] [--cache-voz <dir>] | retirar <data> [--pasta <dir>]";

function argumentos(lista: string[], comValor: string[], booleanas: string[]) {
  const posicionais: string[] = [];
  const opcoes = new Map<string, string | true>();
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (comValor.includes(a)) {
      const v = lista[++i];
      if (v === undefined || v.startsWith("--")) throw new ErroDePublicacao(`${a} precisa de um valor`);
      opcoes.set(a, v);
    } else if (booleanas.includes(a)) opcoes.set(a, true);
    else if (a.startsWith("--")) throw new ErroDePublicacao(`opção desconhecida: ${a}`);
    else posicionais.push(a);
  }
  return { posicionais, opcoes };
}

const lerJson = (arquivo: string): unknown => {
  try { return JSON.parse(fs.readFileSync(arquivo, "utf8")); } catch (e) {
    throw new ErroDePublicacao(`não consegui ler ${arquivo}: ${(e as Error).message.split("\n")[0]}`);
  }
};
const episodioDe = (arquivo: string) => {
  try { return lerEpisodio(lerJson(arquivo)); } catch (e) {
    if (e instanceof ErroDePublicacao) throw e;
    throw new ErroDePublicacao(`${(e as Error).message.replace(/\s*\n\s*/g, "; ")}`);
  }
};

function chaveDoGemini(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  try {
    const linha = fs.readFileSync(new URL(".env", RAIZ), "utf8").split(/\r?\n/).find((l) => l.startsWith("GEMINI_API_KEY="));
    const valor = linha?.slice("GEMINI_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
    if (valor) return valor;
  } catch { /* sem .env */ }
  throw new ErroDePublicacao("falta a chave da voz: defina GEMINI_API_KEY (variável de ambiente ou linha no .env).");
}

function pastaDeVinhetas(escolhida?: string): string {
  const candidatas = escolhida ? [escolhida] : [path.resolve("vinhetas"), new URL("skill/hermes-iris-roteiro/assets/vinhetas/", RAIZ).pathname.replace(/^\/([A-Za-z]:)/, "$1")];
  const achada = candidatas.find((p) => fs.existsSync(path.join(p, "abertura.wav")));
  if (!achada) throw new ErroDePublicacao(`não achei as vinhetas (procurei em ${candidatas.join(" e ")}). Use --vinhetas <dir>.`);
  return achada;
}

function mostrarRelatorio(r: Relatorio): void {
  console.log(`palavras: ${r.palavras}`);
  console.log(`removidas: ${r.removidas.length}`);
  for (const x of r.removidas) console.log(`  - ${x.motivo}`);
  console.log(`avisos: ${r.avisos.length}`);
  for (const x of r.avisos) console.log(`  - ${x}`);
}

async function comandoValidar(args: string[]): Promise<void> {
  const { posicionais, opcoes } = argumentos(args, [], ["--sem-rede"]);
  if (posicionais.length !== 1) throw new ErroDePublicacao(USO);
  const ep = episodioDe(posicionais[0]);
  const r = await validar(ep, opcoes.has("--sem-rede") ? async () => "ok" : verificarLink);
  mostrarRelatorio(r.relatorio);
  if (!r.publicavel) throw new ErroDePublicacao(r.motivo);
  console.log("publicável: sim");
}

async function comandoPublicar(args: string[]): Promise<void> {
  const { posicionais, opcoes } = argumentos(args, ["--pasta", "--vinhetas", "--cache-voz"], ["--forcar"]);
  if (posicionais.length !== 1) throw new ErroDePublicacao(USO);
  const arquivo = posicionais[0];
  const ep = episodioDe(arquivo);
  const config = lerConfig();
  const pasta = opcoes.get("--pasta") as string | undefined;
  const bucket = process.env.BUCKET;
  if (!pasta && !bucket) throw new ErroDePublicacao("indique --pasta <dir> ou defina a variável BUCKET.");

  const real = (): Sintetizar => {
    let s: Sintetizar | undefined;
    return (falas) => (s ??= comCache(criarSintetizador(config, chaveDoGemini()), (opcoes.get("--cache-voz") as string | undefined) ?? ".cache/voz", config))(falas);
  };
  const deps: Dependencias = {
    armazenamento: pasta ? emPasta(pasta) : emS3(bucket!),
    sintetizar: real(),
    verificar: verificarLink,
    config,
    agora: () => new Date(),
    pastaVinhetas: pastaDeVinhetas(opcoes.get("--vinhetas") as string | undefined),
  };
  const gravar = (conteudo: object) => fs.writeFileSync(path.join(path.dirname(arquivo), "validacao.json"), JSON.stringify(conteudo, null, 2) + "\n");
  try {
    const { publicado, relatorio, conteudo } = await publicar(ep, deps, { forcar: opcoes.has("--forcar") });
    gravar({ publicavel: true, conteudo, relatorio });
    mostrarRelatorio(relatorio);
    console.log(`${config.enderecoBase}/${publicado.data}/`);
  } catch (e) {
    if (e instanceof ErroDePublicacao && e.relatorio) gravar({ publicavel: false, motivo: e.message, relatorio: e.relatorio });
    throw e;
  }
}

async function comandoRetirar(args: string[]): Promise<void> {
  const { posicionais, opcoes } = argumentos(args, ["--pasta"], []);
  if (posicionais.length !== 1) throw new ErroDePublicacao(USO);
  const pasta = opcoes.get("--pasta") as string | undefined;
  const bucket = process.env.BUCKET;
  if (!pasta && !bucket) throw new ErroDePublicacao("indique --pasta <dir> ou defina a variável BUCKET.");
  await retirar(posicionais[0], {
    armazenamento: pasta ? emPasta(pasta) : emS3(bucket!),
    sintetizar: async () => { throw new Error("retirar não gera voz"); },
    verificar: async () => "ok",
    config: lerConfig(),
    agora: () => new Date(),
    pastaVinhetas: "",
  });
  console.log(`episódio de ${posicionais[0]} retirado`);
}

/** Espera a hora de publicar o episódio da data. Com --conferir, só diz quanto falta. */
async function comandoEsperar(args: string[]): Promise<void> {
  const { posicionais, opcoes } = argumentos(args, [], ["--conferir"]);
  if (posicionais.length !== 1) throw new ErroDePublicacao(USO);
  const espera = esperaAtePublicar(posicionais[0], new Date());
  if (espera === 0) {
    console.log(`já são ${horaDePublicar()} em São Paulo ou mais: publica agora`);
    return;
  }
  console.log(`publica às ${horaDePublicar()} de São Paulo, daqui a ${Math.ceil(espera / 60_000)} min`);
  if (!opcoes.has("--conferir")) await new Promise((fim) => setTimeout(fim, espera));
}

const [comando, ...resto] = process.argv.slice(2);
try {
  if (comando === "validar") await comandoValidar(resto);
  else if (comando === "esperar") await comandoEsperar(resto);
  else if (comando === "publicar") await comandoPublicar(resto);
  else if (comando === "retirar") await comandoRetirar(resto);
  else throw new ErroDePublicacao(USO);
} catch (e) {
  console.error(`erro: ${(e instanceof Error ? e.message : String(e)).replace(/\s*\n\s*/g, " ")}`);
  process.exitCode = 1;
}
