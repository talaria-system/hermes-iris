// Páginas estáticas do site: a inicial e a de cada episódio. Sem JavaScript e sem recursos de terceiros.
import { blocos, falasDe, limparFala, noticiasEmOrdem, type Episodio, type Noticia } from "./episodio.ts";
import type { Config } from "./config.ts";

export type Publicado = {
  data: string; titulo: string; resumo: string; segundos: number; bytes: number;
  /** Caminho relativo: AAAA-MM-DD/audio-<8 dígitos do hash>.mp3 */
  audio: string;
  /** Hash do episódio validado. */
  conteudo: string;
  publicadoEm: string;
};

const NOMES = { hermes: "Hermes", iris: "Íris" } as const;
const GRUPOS = [
  { tipo: "destaque", titulo: "Destaques" },
  { tipo: "rapida", titulo: "Notícias rápidas" },
  { tipo: "curiosidade", titulo: "Curiosidade" },
] as const;
const AVISO_IA = "Texto e vozes gerados por inteligência artificial. Confira as fontes.";

/** A única função de escape: todo valor externo (texto ou atributo) passa por ela. */
export function esc(valor: unknown): string {
  return String(valor).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const ehWeb = (url: string): boolean => {
  try { return ["http:", "https:"].includes(new URL(url).protocol); } catch { return false; }
};
/** Link externo só se for http ou https; caso contrário, o endereço aparece como texto. */
function ligacao(url: string, rotulo: string): string {
  return ehWeb(url) ? `<a href="${esc(url)}" rel="noopener noreferrer">${esc(rotulo)}</a>` : `${esc(rotulo)} (${esc(url)})`;
}

const dataLonga = (data: string): string =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" }).format(new Date(data + "T12:00:00Z"));
const dataCurta = (data: string): string => data.split("-").reverse().join("/");
const minutos = (segundos: number): string => `${Math.max(1, Math.round(segundos / 60))} min`;
const maisNovoPrimeiro = (lista: Publicado[]): Publicado[] => [...lista].sort((a, b) => b.data.localeCompare(a.data));

type Pagina = { titulo: string; descricao: string; caminho: string; corpo: string };

function documento(config: Config, p: Pagina): string {
  const url = config.enderecoBase + p.caminho;
  const previa = `${config.enderecoBase}/previa.png`;
  const inicial = p.caminho === "/";
  const talaria = config.autor === "Talaria Systems";
  const icone = talaria
    ? '<link rel="icon" href="/favicon.ico" sizes="any">'
    : '<link rel="icon" href="/icone.png" type="image/png">';
  const marca = talaria
    ? `<a class="marca" href="${esc(config.site)}" aria-label="Talaria Systems, página inicial"><img src="/talaria-assinatura-fundo-escuro.svg" alt="" width="618" height="157" class="assinatura"></a>`
    : `<a class="marca" href="/"><img src="/icone.png" alt="" width="40" height="40"><span>${esc(config.nome)}</span></a>`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.titulo)}</title>
<meta name="description" content="${esc(p.descricao)}">
${config.publico ? "" : '<meta name="robots" content="noindex, nofollow">\n'}<link rel="canonical" href="${esc(url)}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.nome)}" href="/feed.xml">
${icone}
<meta name="theme-color" content="#151022">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.nome)}">
<meta property="og:title" content="${esc(p.titulo)}">
<meta property="og:description" content="${esc(p.descricao)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(previa)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/estilo.css">
</head>
<body>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
<header class="topo">
<div class="largura topo-miolo">
${marca}
<nav aria-label="Principal"><ul class="menu">
<li><a href="/"${inicial ? ' aria-current="page"' : ""}>Episódios</a></li>
<li><a href="/feed.xml">Feed RSS</a></li>
</ul></nav>
</div>
</header>
<main id="conteudo" class="conteudo" tabindex="-1">
${p.corpo}
</main>
<footer class="rodape">
<div class="largura">
${inicial ? `<p class="aviso">${esc(AVISO_IA)}</p>\n` : ""}<p>${esc(config.nome)} · Uma produção de <a href="${esc(config.site)}" rel="noopener noreferrer">${esc(config.autor)}</a></p>
<a href="/feed.xml">Feed RSS</a>
</div>
</footer>
</body>
</html>
`;
}

function noticiaHtml(n: Noticia): string {
  const fontes = n.fontes.map((f) => `<li>${ligacao(f.url, f.nome)} <span class="data">(${esc(dataCurta(f.publicadoEm))})</span></li>`).join("\n");
  return `<article class="noticia" id="${esc(n.id)}" aria-labelledby="t-${esc(n.id)}">
<h4 id="t-${esc(n.id)}">${esc(n.titulo)}</h4>
${n.anuncioDoFabricante ? '<p><span class="selo">Anúncio do fabricante</span></p>\n' : ""}<p>${esc(n.resumo)}</p>
<p class="importa"><strong>Por que importa.</strong> ${esc(n.porQueImporta)}</p>
<p class="rotulo" id="f-${esc(n.id)}">Fontes</p>
<ul class="fontes" aria-labelledby="f-${esc(n.id)}">
${fontes}
</ul>
</article>`;
}

function transcricao(ep: Episodio): string {
  return blocos(ep).map((b) => {
    const falas = falasDe(b.itens).map((f) => `<p><strong>${NOMES[f.apresentador]}:</strong> ${esc(limparFala(f.texto))}</p>`).join("\n");
    return falas ? `<h4>${esc(b.titulo)}</h4>\n${falas}` : "";
  }).filter(Boolean).join("\n");
}

export function paginaEpisodio(ep: Episodio, pub: Publicado, config: Config): string {
  const noticias = noticiasEmOrdem(ep);
  const grupos = GRUPOS.map((g) => ({ ...g, itens: noticias.filter((n) => n.tipo === g.tipo) })).filter((g) => g.itens.length > 0)
    .map((g) => `<section aria-labelledby="g-${g.tipo}">\n<h3 id="g-${g.tipo}">${g.titulo}</h3>\n${g.itens.map(noticiaHtml).join("\n")}\n</section>`).join("\n");
  const indisponiveis = ep.fontesIndisponiveis.length === 0 ? "" : `<section class="indisponiveis" aria-labelledby="g-indisponiveis">
<h3 id="g-indisponiveis">Fontes que não abriram</h3>
<p>Estas fontes não puderam ser lidas na preparação deste episódio, então nada do que elas publicaram entrou aqui.</p>
<ul>
${ep.fontesIndisponiveis.map((f) => `<li><strong>${esc(f.nome)}</strong>: ${esc(f.motivo)}</li>`).join("\n")}
</ul>
</section>
`;
  const audio = "/" + pub.audio;
  const corpo = `<article>
<div class="cabecalho-faixa">
<header class="miolo cabecalho">
<a class="voltar" href="/">&larr; Todos os episódios</a>
<p class="data"><time datetime="${esc(pub.data)}">${esc(dataLonga(pub.data))}</time> · ${esc(minutos(pub.segundos))}</p>
<h1>${esc(ep.titulo)}</h1>
<p class="resumo">${esc(ep.resumo)}</p>
</header>
</div>
<div class="miolo artigo-miolo">
<section class="player" aria-label="Ouvir o episódio">
<audio controls preload="none" src="${esc(audio)}">Seu navegador não toca áudio. <a href="${esc(audio)}" download>Baixe o episódio</a>.</audio>
<p><a href="${esc(audio)}" download>Baixar o MP3</a> · <a href="/feed.xml">Assinar pelo feed RSS</a></p>
</section>
<section aria-labelledby="g-noticias">
<h2 id="g-noticias">Notícias do episódio</h2>
${grupos}
</section>
${indisponiveis}<section aria-labelledby="g-transcricao">
<h2 id="g-transcricao">Transcrição</h2>
<details class="transcricao">
<summary>Mostrar a transcrição completa</summary>
${transcricao(ep)}
</details>
</section>
<p class="aviso">${esc(AVISO_IA)}</p>
</div>
</article>`;
  return documento(config, { titulo: `${ep.titulo} | ${config.nome}`, descricao: pub.resumo || ep.resumo, caminho: `/${pub.data}/`, corpo });
}

function resumoEpisodio(p: Publicado): string {
  return `<p class="data"><time datetime="${esc(p.data)}">${esc(dataLonga(p.data))}</time> · ${esc(minutos(p.segundos))}</p>`;
}

export function paginaInicial(lista: Publicado[], config: Config): string {
  const [recente, ...anteriores] = maisNovoPrimeiro(lista);
  const destaque = recente ? `<article class="destaque" aria-labelledby="g-recente">
<h2 id="g-recente">Episódio mais recente</h2>
${resumoEpisodio(recente)}
<h3><a href="/${esc(recente.data)}/">${esc(recente.titulo)}</a></h3>
<p>${esc(recente.resumo)}</p>
<p><a class="botao" href="/${esc(recente.data)}/">Ouvir o episódio</a></p>
</article>` : '<section aria-labelledby="g-episodios">\n<h2 id="g-episodios">Episódios</h2>\n<p class="vazio">Ainda não há episódios. O primeiro aparece aqui assim que for publicado.</p>\n</section>';
  const itens = anteriores.map((p) => `<li class="episodio">
${resumoEpisodio(p)}
<h3><a href="/${esc(p.data)}/">${esc(p.titulo)}</a></h3>
<p>${esc(p.resumo)}</p>
</li>`).join("\n");
  const lista_ = anteriores.length === 0 ? "" : `
<section class="arquivo" aria-labelledby="g-anteriores">
<h2 id="g-anteriores">Episódios anteriores</h2>
<ol class="episodios">
${itens}
</ol>
</section>`;
  const nome = esc(config.nome).replace(/ &amp; (.+)$/, " <span>&amp; $1</span>");
  const ouvir = recente ? `<a class="botao" href="/${esc(recente.data)}/"><span aria-hidden="true">&#9656;</span> Ouvir a última edição</a>` : "";
  const corpo = `<section class="apresentacao" aria-labelledby="programa">
<img class="orbital" src="/talaria-trajetorias.webp" alt="" width="1536" height="1024" fetchpriority="high">
<div class="largura apresentacao-miolo">
<div class="apresentacao-texto">
<p class="sobretitulo">Notícias em áudio</p>
<h1 id="programa">${nome}</h1>
<p class="resumo">${esc(config.descricao)}</p>
<p class="acoes">${ouvir}<a class="botao botao-secundario" href="/feed.xml">Assinar pelo RSS</a></p>
</div>
</div>
</section>
<div class="miolo area-episodios">
${destaque}${lista_}
</div>`;
  return documento(config, { titulo: config.nome, descricao: config.descricao, caminho: "/", corpo });
}
